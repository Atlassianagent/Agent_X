# Backend: brief

| | |
| --- | --- |
| Owner | Teammate A |
| Branch | `feat/backend` |
| Read first | [plan.md](../plan.md), [shared.md](../shared.md), [system-design.md](../system-design.md) "Data", "Performance" and "Platform limits" |

## What this layer is

The backend is the kitchen: one router that checks every request, six small tools that do the real work, and the storage and background jobs that keep answers ready. The panel, the Rovo agent and MCP all call **the same tool functions**, so everyone else depends on this layer.

## You own

```text
package.json
src/index.js            # thin: toolRouter, resolvers, queue consumer, triggers
src/tools/<key>.js      # one file per tool: validate → core → format
src/tools/__fixtures__/ # one valid response per tool (see shared.md §9)
src/core/               # pure logic, NO Forge imports, testable with plain Node
src/data/               # keys.js, Jira API wrappers, KVS helpers
src/jobs/               # event trigger, queue consumer, scheduled rebuild
src/lib/                # log.js, deadline.js, retry.js, idempotency.js
manifest.yml → function, trigger, consumer, scheduledTrigger, permissions, entities, app
```

Also: realistic demo data on the dev site (projects and issues the video needs).

## Tasks, in order

### 1. Scaffold (this unblocks everyone, by Dec 21 13:00)
- [ ] `manifest.yml` skeleton with every section and an owner comment ([shared.md §2](../shared.md#2-manifestyml-is-one-file-with-four-owners)). Generate the real syntax with `forge module add`; check with `forge lint`.
- [ ] `src/index.js`: one `toolRouter` function handler for actions, plus resolvers named after the tool keys.
- [ ] `toolRouter`: build `ctx` from the platform context only (`accountId`, `caller`, `deadline`, `traceId`), call `src/tools/<key>.js#run`, write the one log line ([shared.md §7](../shared.md#7-contract-5-one-log-line-per-call)).
- [ ] 6 stub tools that validate input and return the fixture from `__fixtures__/`.
- [ ] `src/data/keys.js` with the helpers in [shared.md §8](../shared.md#8-contract-6-storage-keys-and-the-audit-entity).
- [ ] PR to `main`, merge, then tell the team in chat.

### 2. Real tools (read tools first)
- [ ] `get-context`: read the product, project and issue from the invocation context.
- [ ] `search-items`: JQL through `api.asUser().requestJira`, only the fields needed, paginated, max 20, ranked.
- [ ] `get-item-insight`: cache lookup, live compute on a miss (read-through), 24 h staleness rule.
- [ ] `get-project-summary`: cached roll-up; live fallback on a cold cache.
- [ ] `apply-change`: the one write, `asUser`, writes an `auditEvent` row. Build this **early**, right after the agent owner's write-action check.
- [ ] `refresh-insight`: push to the queue and return `{ queued: true }` immediately.
- [ ] Every tool: bad input returns `{ ok:false, error }` with a fix hint; never throw.

### 3. Precompute (fan-out on write)
- [ ] Jira issue event trigger → mark `dirty:{projectKey}` → push the issue key to the queue. Nothing else in the trigger.
- [ ] Queue consumer (`asApp`): rescore the item, rebuild the project roll-up, **batch** KVS writes, idempotent via `job:{eventId}`.
- [ ] Scheduled rebuild for dirty projects (handles bulk edits above the 50-per-push / 500-per-minute limits).
- [ ] Results from `asApp` jobs are permission-checked against the asking user before they are returned.

### 4. Hardening
- [ ] `lib/deadline.js`: return `partial: true` before 20 s (UI) or 45 s (actions).
- [ ] `lib/retry.js`: on Jira 429 retry after 1 s / 2 s / 4 s, then serve the cached answer with its age.
- [ ] `core/` unit tests with plain Node for the scoring logic (the only tests we commit to).

### 5. Demo data
- [ ] A script or checklist that creates the demo project and issues on the dev site, so the video and the judge guide use the same data.

## What you need from others

| From | What | By (IST) |
| --- | --- | --- |
| All | The idea, the product and the insight we precompute | Dec 21 morning |
| AI agent (Rahul) | Final tool inputs, the write action's fields and the result of the write-action check | Dec 21 13:00 |
| Presentation (C) | Which issues and projects the video needs | Dec 21 evening |

## What others need from you

| To | What | By (IST) |
| --- | --- | --- |
| Everyone | Scaffold on `main` with stubs and fixtures | Dec 21 13:00 |
| AI agent, Frontend | First real read tools | Dec 21 evening |
| Everyone | An announcement in chat when the `data` shape or a scope changes | When it happens |
| Presentation (C) | Scopes list (with a one-line reason each) and the production install link | Dec 22 15:00 |

## Done when

- [ ] All 6 tools work from the panel, from Rovo and (the 3 read ones) from MCP, with identical results.
- [ ] Every read tool works on an **empty cache** and on a warm cache.
- [ ] One log line per call; no issue text or secrets in logs.
- [ ] A bulk edit of 100+ issues does not overflow the queue.
- [ ] `forge lint` clean; deployed to `development`.
