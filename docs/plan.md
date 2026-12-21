# Team plan: 4 people, 4 branches, one Forge app

> The overall plan. Read this first, then your own brief, then [shared.md](shared.md) (the contracts between us).
> The idea is still **TBD**, so tool names below are the generic ones from [system-design.md](system-design.md). When we pick the idea, we rename tools in [shared.md](shared.md) first and everyone follows.

## Goal

Ship a working Forge app with a Rovo agent and a Jira panel, built on one shared tool layer, plus a video under 5 minutes and a judge setup guide. The submission deadline is **Dec 23, 01:30 IST**.

What "done" looks like on demo day:

1. A judge installs from our link and opens a Jira issue. Our panel shows a useful answer, even on an empty cache.
2. The judge asks our Rovo agent a question. It calls our tools and answers with real Jira data.
3. The judge asks the agent to make one change. Rovo shows a confirmation, the judge clicks it, and Jira updates.
4. A Rovo Studio custom agent (and, as a bonus, an outside MCP client) can call our read-only tools through `rovo:mcp`.

## The four workstreams

| Workstream | Owner | Branch | Brief | One-line job |
| --- | --- | --- | --- | --- |
| AI agent | Rahul | `feat/ai-agent-layer` | [ai-agent/ai-agent.md](ai-agent/ai-agent.md) | Agent prompt, skills, action definitions, rovo:mcp, golden test prompts |
| Backend | Teammate A | `feat/backend` | [backend/backend.md](backend/backend.md) | toolRouter, the 6 tools, Jira and KVS access, cache, queue, jobs, demo data |
| Frontend | Teammate B | `feat/frontend` | [frontend/frontend.md](frontend/frontend.md) | The UI Kit panel inside Jira with every state handled |
| Presentation | Teammate C | `docs/presentation` | [presentation/presentation.md](presentation/presentation.md) | README, judge setup guide, Devpost text, video, clean-site install test |

The contracts between these branches (tool names, inputs, return shape, resolver names, manifest ownership) are in **[shared.md](shared.md)**. If your work touches another person's folder, read that first.

## How the pieces fit

```text
 Frontend (B)            AI agent (Rahul)                     Presentation (C)
 UI Kit panel            prompt + skills + actions + rovo:mcp  README, judge guide, video
      │ invoke(...)            │ Rovo calls action                 uses everything below
      ▼                        ▼
 ┌───────────────────────────────────────────────┐
 │ Backend (A): toolRouter → src/tools/<key>.js   │  ← one tool, many doors
 │ src/core · src/data · src/jobs · src/lib       │
 └───────────────────────────────────────────────┘
      │ asUser                 │ asApp (background only)
      ▼                        ▼
   Jira / Confluence        KVS cache + auditEvent
```

## Timeline (IST)

| When | Milestone | Who |
| --- | --- | --- |
| Dec 21, morning | Everyone: Forge set up, hello-world agent working ([onboarding.md](onboarding.md)) | All |
| Dec 21, morning | **Decide the idea** and close the open decisions below | All, Rahul has the final call |
| Dec 21, 13:00 | **Checkpoint 1:** backend scaffold merged to `main` (manifest skeleton, toolRouter, 6 stub tools returning fixtures) | A |
| Dec 21, 13:00 | Rovo write-action check done (does Rovo call an UPDATE action?) | Rahul |
| Dec 21, evening | Each branch rebased on `main` and working against the stubs; first real read tool live | All |
| Dec 21, 23:00 | **Checkpoint 2:** agent answers one real question end to end; panel shows real data | Rahul, A, B |
| Dec 22, 12:00 | **Checkpoint 3: integration.** agent, frontend and backend merged to `main`, deployed to `development`, tested together | All |
| Dec 22, 15:00 | Golden-prompt run (target 13/15); clean-site install test | Rahul, C |
| Dec 22, 18:00 | **Feature freeze.** Only bug fixes after this | All |
| Dec 22, 18:00–21:00 | Record the video on `staging`, final README and judge guide | C (all help) |
| Dec 22, 23:00 | **Submit on Devpost** (2.5 h buffer before the deadline) | C, Rahul checks |
| Dec 23, 01:30 | Hard deadline | — |

## Merge order

1. **Backend scaffold first** (Checkpoint 1). It creates `manifest.yml`, `src/index.js` and stub tools, which every other branch builds on.
2. Every other branch then runs `git pull origin main` (or rebases) onto it.
3. Small PRs merge to `main` as soon as they work; don't save everything for one big merge. Target: each person merges at least twice before Checkpoint 3.
4. Presentation merges last and often (README and guide follow the features).

Every merge to `main` goes through a PR. After merging, whoever merged runs `forge lint` and `forge deploy -e development` and checks the panel and the agent still work.

## Definition of done (any feature)

From [CLAUDE.md](../CLAUDE.md) §11:

- [ ] `forge lint` clean, deployed to `development`, tested on the dev site
- [ ] Works with an empty cache and with a warm cache
- [ ] Same result from panel, Rovo chat and (if exposed) MCP
- [ ] Bad input returns a helpful error, not a crash
- [ ] One structured log line per call, no secrets or issue text in logs
- [ ] README / judge guide updated

## Open decisions

| Decision | Who decides | Needed by | Blocks |
| --- | --- | --- | --- |
| Idea, target user, category | All; Rahul has the final call | Dec 21 morning | Everything below |
| Primary product (Jira / Confluence / JSM) | All | Dec 21 morning | Frontend module, backend scopes |
| The one insight we precompute and its staleness rule | A + Rahul | Dec 21 midday | Backend `core/`, agent prompt |
| The single write action the demo needs | Rahul + A | Dec 21 midday | `apply-change`, the write-action check |
| Which 3 tools go on `rovo:mcp` | Rahul | Dec 21 evening | MCP bonus write-up |
| 15 golden prompts | Rahul | Dec 22 morning | Golden-prompt run |

When a decision is made, tick it in [CLAUDE.md](../CLAUDE.md) §12 in the same PR.

## Rules for working in parallel

- Edit only the folders your brief says you own. To change someone else's folder, ask them or open a PR and tag them.
- A contract change (tool name, input, return field, resolver name) edits [shared.md](shared.md) **first**, in its own PR, and tags everyone it affects.
- Stuck for more than 20 minutes? Post the exact error in the team chat.
- Nothing new after Dec 22, 18:00 IST.
