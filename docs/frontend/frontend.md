# Frontend: brief

| | |
| --- | --- |
| Owner | Teammate B |
| Branch | `feat/frontend` |
| Read first | [plan.md](../plan.md), [shared.md](../shared.md) §5–§6 and §9 |

## What this layer is

The panel is the screen a judge sees in the first 10 seconds after installing, and **Design** is 20% of the score. It is built with UI Kit (`@forge/react`) so it looks like Jira. It calls the same tools as the Rovo agent through `invoke('<tool-key>', input)`, so the panel and chat always agree.

## You own

```text
src/frontend/index.jsx         # the panel (split into components if it grows past ~300 lines)
manifest.yml → the UI module (jira:issuePanel, or the one we pick) and its resources entry
```

You do not write backend logic. If you need data the tools don't return, ask Teammate A and update [shared.md](../shared.md).

## Tasks, in order

### 1. Panel against stubs (as soon as the scaffold lands, Dec 21 13:00)
- [ ] Add the UI module (`forge module add`, default `jira:issuePanel`). Agree on the module with the team once the product is chosen.
- [ ] On open: `invoke('get-context')`, then `invoke('get-item-insight', { issueKey })`.
- [ ] Render the [shared.md §5](../shared.md#5-contract-3-return-shape) shape: show `summary` prominently, then `data`, then a small "as of …" line from `asOf` and `source`.
- [ ] Never send `accountId` or other identity in `invoke` payloads.

### 2. Every state (a component is not done without these)
- [ ] **Loading:** a spinner or skeleton within 100 ms; no blank panel.
- [ ] **Empty / cold cache:** "First run takes a few seconds" message while live compute runs, never an error.
- [ ] **Error:** `ok: false` shows the `error` text and a Retry button; a thrown `invoke` shows a friendly message.
- [ ] **Partial:** `partial: true` shows a small "partial result" note.
- [ ] **Stale:** if `asOf` is older than 24 h, show the age and a Refresh button.
- [ ] **Long content:** long titles truncate cleanly; lists cap at 20 items.
- [ ] **No permission / no data:** a clear sentence, not an empty box.

### 3. Actions in the panel
- [ ] **Refresh** button → `invoke('refresh-insight', { projectKey, issueKey })`, then show "queued" and re-fetch.
- [ ] **Write fallback** button → `invoke('apply-change', …)` behind a confirmation step. This is the backup if Rovo refuses to call the write action, so it must work on its own.
- [ ] Debounce buttons (no double submits).

### 4. Polish and accessibility
- [ ] Use UI Kit components and tokens only; no hard-coded colours.
- [ ] Every action reachable by keyboard, with a visible focus.
- [ ] Wording matches the agent's summaries (agree on it with Rahul).
- [ ] Screenshots of every state for Teammate C by Dec 22 12:00.

## What you need from others

| From | What | By (IST) |
| --- | --- | --- |
| Backend (A) | Scaffold with resolvers + fixtures | Dec 21 13:00 |
| Backend (A) | Real `get-context` and `get-item-insight` | Dec 21 evening |
| AI agent (Rahul) | Final wording of tool summaries | Dec 21 evening |
| All | The product (Jira / Confluence / JSM), which decides the UI module | Dec 21 morning |

## What others need from you

| To | What | By (IST) |
| --- | --- | --- |
| Presentation (C) | Screenshots of every state; the opening shot for the video | Dec 22 12:00 |
| Backend (A) | Any data the panel needs that the tools don't return (as a `shared.md` PR) | As early as possible |

## Done when

- [ ] Panel opens in under 1.5 s on a warm cache; never crashes on a cold one.
- [ ] Loading, empty, error, partial, stale and long-content states all checked on the dev site.
- [ ] Refresh and the write fallback both work.
- [ ] Keyboard-only use works, with a visible focus.
- [ ] `forge lint` clean; deployed to `development`.
