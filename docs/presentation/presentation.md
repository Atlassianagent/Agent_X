# Presentation: brief

| | |
| --- | --- |
| Owner | Teammate C |
| Branch | `docs/presentation` |
| Read first | [plan.md](../plan.md), [shared.md](../shared.md) §10, [onboarding.md](../onboarding.md) "How we get judged" |

## What this workstream is

Presentation is 20% of the score on its own, and it shapes how judges see the other 80%. You own everything a judge reads or watches: the README, the setup guide, the Devpost text and the video. You are also the team's **first outside user**: you install the app on a fresh site exactly as a judge would, and report what breaks.

## You own

```text
README.md                  # what the app does, how it works, how to install
docs/judge-setup.md        # step-by-step for judges, zero manual setup as the goal
docs/devpost.md            # draft of every Devpost field, ready to paste
docs/video-script.md       # script + shot list, under 5 minutes
docs/assets/               # screenshots and diagrams for README and Devpost
```

Plus: the clean-site install test, the backup pre-recorded demo clip, and the final Devpost submission.

## Tasks, in order

### 1. Skeletons (Dec 21, before the code exists)
- [ ] `README.md` outline: problem → who it is for → what it does → how it works (the 4 layers) → install → limits.
- [ ] `docs/judge-setup.md` outline: install link → open this issue → ask the agent these prompts → (bonus) MCP steps.
- [ ] `docs/devpost.md`: every Devpost field, with placeholders. Check the form early, because it always takes longer than expected.
- [ ] `docs/video-script.md`: a 4:30 structure. Hook (0:00–0:20, the problem) → panel (0:20–1:20) → agent chat with a read and a confirmed write (1:20–3:00) → MCP from a Rovo Studio agent (3:00–3:45) → how it works and the speed number (3:45–4:30).

### 2. Demo story and data (Dec 21 evening)
- [ ] Write the demo story: which user, which project, which issues.
- [ ] Send Teammate A the list of issues and projects the video needs, so the demo data matches.

### 3. Fill in as features land (Dec 22 morning)
- [ ] Screenshots of every panel state (from B).
- [ ] 3–4 reliable chat prompts and the MCP setup steps (from Rahul).
- [ ] The scopes list with a one-line reason each, and the production install link (from A).
- [ ] Category paragraph, plus the "Best Agents" and "Best Atlassian MCP" bonus write-ups (with Rahul).
- [ ] The pitch number from the logs ("0.2 s from cache vs 6 s live").

### 4. Clean-site install test (Dec 22, by 16:00)
- [ ] On a fresh site, follow `judge-setup.md` word for word. Do not use any knowledge that isn't written in it.
- [ ] Report every gap in team chat; fix the guide or ask the owner to fix the app.

### 5. Record and submit (after the 18:00 freeze)
- [ ] Record on the `staging` environment, following the script. No copyrighted music. Keep it under 5:00.
- [ ] Record a **backup clip** of the main flow in case live parts fail.
- [ ] Upload to YouTube as public; check that it plays logged out.
- [ ] Submit on Devpost by **Dec 22, 23:00 IST**. Rahul checks the submission before the deadline.

## What you need from others

| From | What | By (IST) |
| --- | --- | --- |
| All | The idea, target user and category | Dec 21 morning |
| Frontend (B) | Screenshots of every state; the opening shot | Dec 22 12:00 |
| AI agent (Rahul) | Demo prompts, MCP setup steps, bonus write-ups | Dec 22 15:00 |
| Backend (A) | Scopes list and the production install link | Dec 22 15:00 |

## What others need from you

| To | What | By (IST) |
| --- | --- | --- |
| Backend (A) | Issues and projects the video needs | Dec 21 evening |
| Everyone | Clean-site install test results | Dec 22 16:00 |
| Everyone | A video review copy before upload | Dec 22 21:00 |

## Done when

- [ ] README and judge guide match the shipped app exactly.
- [ ] A clean-site install following only the guide works.
- [ ] The video is under 5:00, public on YouTube and shows the panel, a read, a confirmed write and MCP.
- [ ] Devpost is submitted, with every required field and both bonus write-ups.
