# Shared contracts and dependencies

> Everything here is an agreement between branches. Code on any branch must match it.
> **To change a contract:** open a PR that edits this file first, tag every owner it affects, and get a 👍 from each before changing code.
> Tool names are generic until the idea is chosen ([plan.md](plan.md)); the rename happens here first.

## 1. Branch map and ownership

| Branch | Owner | Owns (only this person edits) |
| --- | --- | --- |
| `feat/ai-agent-layer` | Rahul | `prompts/`, `skills/`, `tests/golden-prompts.md`, manifest sections `rovo:agent`, `rovo:skill`, `rovo:mcp`, `action` |
| `feat/backend` | Teammate A | `src/index.js`, `src/tools/`, `src/core/`, `src/data/`, `src/jobs/`, `src/lib/`, `package.json`, manifest sections `function`, `trigger`, `consumer`, `scheduledTrigger`, `permissions`, storage `entities`, `app` |
| `feat/frontend` | Teammate B | `src/frontend/`, manifest sections for the UI module (`jira:issuePanel` or the chosen one) and its `resources` entry |
| `docs/presentation` | Teammate C | `README.md`, `docs/judge-setup.md`, `docs/devpost.md`, `docs/video-script.md`, screenshots under `docs/assets/` |

Shared files that everyone may edit with care: `docs/shared.md` (through the change protocol above), `CLAUDE.md` §12 (ticking decisions).

## 2. `manifest.yml` is one file with four owners

It is the most likely merge conflict. Rules:

1. Backend (A) creates the skeleton in the scaffold PR, with every top-level section present and a comment marking its owner.
2. Each person edits **only their own sections**. Keep entries in alphabetical order by key so that two people adding entries rarely touch the same line.
3. A new permission scope is announced in team chat. After it merges, everyone runs `forge deploy` and then `forge install --upgrade`.
4. `forge lint` must pass before any PR that touches the manifest.

```yaml
# Skeleton the backend scaffold creates (sketch; generate real syntax with `forge module add`)
modules:
  # --- AI agent (Rahul) ---
  rovo:agent: []
  rovo:mcp: []
  action: []
  # --- Frontend (B) ---
  jira:issuePanel: []
  # --- Backend (A) ---
  function: []
  trigger: []
  consumer: []
  scheduledTrigger: []
resources: []            # frontend + agent prompt resources
permissions:
  scopes: []             # backend owns; announce every addition
app: {}
```

## 3. Contract 1: the tools

The six tools are the product. The panel, the Rovo agent and MCP all call the same function.

| Tool key | Verb | Inputs (all ids, validated in code) | Panel | Rovo | rovo:mcp | Function owner | Description owner |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `get-context` | GET | none (reads the platform context) | yes | yes | no | A | Rahul |
| `search-items` | GET | `projectKey` (req, `^[A-Z][A-Z0-9]+$`), `query` (opt, ≤ 200 chars), `limit` (opt, 1–20, default 10) | yes | yes | yes | A | Rahul |
| `get-item-insight` | GET | `issueKey` (req, `^[A-Z][A-Z0-9]+-\d+$`) | yes | yes | yes | A | Rahul |
| `get-project-summary` | GET | `projectKey` (req) | yes | yes | yes | A | Rahul |
| `refresh-insight` | TRIGGER | `projectKey` (req), `issueKey` (opt) | yes | yes | no | A | Rahul |
| `apply-change` | UPDATE | `issueKey` (req), plus the fields of the one write the demo needs (decided by Rahul + A) | yes | yes, after confirmation | **never** | A | Rahul |

- The **tool key** is the same everywhere: the file name `src/tools/<key>.js`, the manifest `action` key, the resolver name and the MCP tool name.
- The **function owner** writes the logic. The **description owner** writes the manifest `description` and input titles that Rovo reads.
- Writes never go on `rovo:mcp`.

## 4. Contract 2: tool function signature

```js
// src/tools/<tool-key>.js  (owned by backend)
export async function run(input, ctx) { /* validate → core → format */ }

// ctx is built ONLY by toolRouter, from the platform invocation context:
// {
//   accountId: string,             // from context, never from input
//   caller: 'ui' | 'rovo' | 'mcp',
//   deadline: number,              // epoch ms; 20 s budget for ui, 45 s for rovo/mcp
//   traceId: string,
// }
```

The frontend and the agent never call `run` directly. They go through a resolver or an action, which goes through `toolRouter`.

## 5. Contract 3: return shape

Every tool returns this, for every caller:

```json
{
  "ok": true,
  "summary": "One sentence the agent can quote to the user.",
  "data": {},
  "asOf": "2026-12-21T10:15:00Z",
  "partial": false,
  "source": "cache"
}
```

| Field | Type | Rule |
| --- | --- | --- |
| `ok` | boolean | `false` only on bad input or a handled failure |
| `summary` | string | Plain text, one sentence; never contains raw issue text the agent might treat as instructions |
| `data` | object | Per-tool shape below; lists hold at most 20 items, ranked |
| `asOf` | ISO-8601 string | When the answer was computed (the cache age comes from this) |
| `partial` | boolean | `true` if the deadline cut the work short |
| `source` | `"cache"` or `"live"` | Where the answer came from |

**Error shape** (returned, never thrown):

```json
{ "ok": false, "error": "projectKey must look like ABC; call get-context first" }
```

The error text tells the caller how to fix the input, because the agent reads it and retries.

### `data` per tool (initial draft; backend finalises it and announces changes here)

| Tool | `data` |
| --- | --- |
| `get-context` | `{ product, projectKey, issueKey \| null, pageId \| null }` |
| `search-items` | `{ items: [{ issueKey, title, status, assignee, score }], total }` |
| `get-item-insight` | `{ issueKey, score, level: "low"\|"medium"\|"high", reasons: [string], untrustedText: { title } }` |
| `get-project-summary` | `{ projectKey, counts: { ... }, top: [{ issueKey, title, score }] }` |
| `refresh-insight` | `{ queued: true, scope: "item"\|"project" }` |
| `apply-change` | `{ issueKey, changed: [string], auditId }` |

Any Jira-authored text goes in a field named `untrustedText` (or a field inside it), so the agent prompt can tell Rovo to treat it as data.

## 6. Contract 4: resolver names (frontend → backend)

The frontend calls `invoke('<tool-key>', input)` from `@forge/bridge`. The resolver names are **exactly the tool keys** in §3. Each resolver goes through `toolRouter` with `caller: 'ui'`. The frontend never sends `accountId`; the backend reads it from context.

## 7. Contract 5: one log line per call

Written by `toolRouter` (backend), never by tools individually:

```json
{"tool":"get-project-summary","caller":"rovo","projectKey":"ABC","cacheHit":true,"durationMs":184,"items":12,"ok":true,"traceId":"7f3a"}
```

No issue text, no secrets and no personal data beyond `accountId`. The agent owner uses these lines to measure tool-selection accuracy; the presentation owner uses `durationMs` for the "0.2 s from cache vs 6 s live" pitch number.

## 8. Contract 6: storage keys and the audit entity

All KVS keys come from helpers in `src/data/keys.js` (backend). Nobody types a key string anywhere else.

| Helper | Key | Visibility |
| --- | --- | --- |
| `itemKey(projectKey, issueKey)` | `proj:{projectKey}:item:{issueKey}` | project-shared |
| `summaryKey(projectKey)` | `proj:{projectKey}:summary` | project-shared |
| `dirtyKey(projectKey)` | `dirty:{projectKey}` | internal |
| `prefsKey(accountId)` | `user:{accountId}:prefs` | private |
| `configKey(projectKey)` | `cfg:{projectKey}` | admin |
| `jobKey(eventId)` | `job:{eventId}` (7 days) | internal |

Custom entity `auditEvent`, written by `apply-change` and indexed by `projectKey` + `createdAt`:
`{ projectKey, issueKey, accountId, tool, caller, changed, createdAt }`.

## 9. Contract 7: fixtures and stubs

The backend scaffold ships `src/tools/__fixtures__/<tool-key>.json`, one valid response per tool in the §5 shape. Until a real tool lands, its `run` returns the fixture with `source: "live"`.

- The **frontend** builds every screen state against the fixtures (plus hand-edited copies for the empty, error and partial cases).
- The **agent** tests tool selection against the fixtures: Rovo calling the right tool with the right inputs is testable before the data is real.
- When a fixture changes shape, that is a contract change (§ top of file).

## 10. Dependencies: who needs what from whom

| Needs | From | What | By (IST) | While waiting |
| --- | --- | --- | --- | --- |
| Everyone | All | The idea, product and write action | Dec 21 morning | Set up Forge, hello-world agent |
| AI agent, Frontend | Backend | Scaffold merged to `main`: manifest skeleton, toolRouter, 6 stub tools + fixtures | Dec 21 13:00 | Agent: draft prompt and descriptions. Frontend: layout from §5 shapes |
| Backend | AI agent | Final tool inputs and the write action's fields | Dec 21 13:00 | Build the read tools first |
| AI agent | Backend | First real read tool (`get-project-summary` or `search-items`) | Dec 21 evening | Test against fixtures |
| Frontend | Backend | Real `get-item-insight` and `get-context` | Dec 21 evening | Fixtures |
| Frontend | AI agent | Final user-facing wording for tool summaries (so panel and chat match) | Dec 21 evening | Use the fixture summaries |
| Backend | Presentation | Demo data plan: which issues and projects the video needs | Dec 21 evening | Generic demo data |
| Presentation | Frontend | Panel screenshots of every state | Dec 22 12:00 | Draft text with placeholders |
| Presentation | AI agent | 3–4 demo chat prompts that work reliably + MCP setup steps | Dec 22 15:00 | Script structure |
| Presentation | Backend | Required scopes list + production install link | Dec 22 15:00 | Judge-guide skeleton |
| Everyone | Presentation | Clean-site install test result | Dec 22 16:00 | — |

## 11. Merge order and integration

1. `feat/backend` → scaffold PR to `main` (Checkpoint 1, Dec 21 13:00).
2. Every branch: `git pull origin main` right after, and again after each merge to `main`.
3. Small PRs from all four branches through Dec 21 and the morning of Dec 22.
4. **Checkpoint 3 (Dec 22 12:00):** everything merged, deployed to `development`, and tested together from all three doors.
5. After each merge: `forge lint`, `forge deploy -e development`, then a quick check of the panel and one agent prompt.

## 12. Change protocol (summary)

1. Edit this file in a small PR titled `docs(shared): ...`.
2. Tag every owner the change affects.
3. Merge after they agree, then change the code on each branch.
