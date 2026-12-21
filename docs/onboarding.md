# Codegeist 2026 — Start here: team onboarding

> Markdown export of the [live onboarding doc](https://claude.ai/artifact/UpJgffGWZFX4epCGEmjdH5) (Dec 19, 2026). Diagrams live in the doc.

## The project in one minute

We are four people building one small AI-powered app that lives inside Atlassian’s work tools, and we must submit it by **Dec 23, 1:30 AM IST**.

| Question | Answer |
| --- | --- |
| What is the event? | Codegeist 2026, an online hackathon run by Atlassian on Devpost ([official page](https://codegeist2026.devpost.com/)) |
| What do we build? | An app built with Atlassian’s toolkit, called Forge, that adds a feature inside Jira or Confluence |
| Where does the AI come in? | Atlassian’s built-in AI assistant, Rovo, uses small tools we write to answer questions and take actions |
| Deadline | Dec 22, 12:00 PM Pacific time = **Dec 23, 1:30 AM India time** |
| Prizes | $15,000 / $8,000 / $5,000 for the top 3 in each of 3 categories, plus $1,500 bonus prizes, e.g. for the best AI agent |
| What exactly we build | Not decided yet. This doc explains the parts that stay the same whatever we choose |

**One sentence to remember:** companies use Jira and Confluence to organise work, and our app gives their teams an AI helper that understands that work.

## The Atlassian tools, explained from zero

Atlassian is a company that sells software for teams to organise work, the way Google sells Gmail and Docs. There are five products to know.

**Why they exist.** Picture a 400-person company running every project on WhatsApp. Nobody knows who is doing what, whether a task is finished, or where the plan was written down. These tools fix that.

| Product | Plain meaning | It answers | College example |
| --- | --- | --- | --- |
| **Jira** | A shared task board. Each task is a card called an *issue* | Who is doing what, and is it done? | A fest committee’s board: “Book the stage — Ravi — In progress” |
| **Confluence** | A shared notebook of documents called *pages* | Where is the information written down? | The fest’s planning document everyone can edit |
| **Jira Service Management (JSM)** | A help desk built on Jira | Someone needs help — who is handling it? | The college IT help desk ticket for “Wi-Fi not working” |
| **Bitbucket** | Atlassian’s version of GitHub | Where is our code? | The repo for the fest website |
| **Rovo** | An AI assistant, like ChatGPT, that can read the company’s Jira and Confluence | Can an AI answer questions about all of this? | “Rovo, which fest tasks are overdue?” |

### What a Jira board looks like

```text
  TO DO               IN PROGRESS          DONE
┌────────────────┐  ┌────────────────┐  ┌────────────────┐
│ Record demo     │  │ Build panel     │  │ Install Forge   │
│ video           │  │ screen          │  │ tools           │
│ Owner: C        │  │ Owner: B        │  │ Owner: A        │
└────────────────┘  └────────────────┘  └────────────────┘
```

Each card (issue) holds a title, an owner, a status, a priority, a due date and comments. A card moves left to right as work progresses.

**Best way to learn:** once your free dev site exists (first-hour checklist below), spend 15 minutes in it. Create an issue, drag it to Done, write a Confluence page, and ask Rovo a question.

## What Forge is

Forge is like Chrome extensions, but for Jira and Confluence. Chrome can’t do everything you want, so you install an extension that adds a button. Forge lets us add our own features inside Jira, and Atlassian hosts our code, so we never rent or run a server.

*Diagram: Our app plugs into Jira; Atlassian runs it for us (how a Forge app sits inside Jira · what users see vs what runs behind the scenes) — see the [live doc](https://claude.ai/artifact/UpJgffGWZFX4epCGEmjdH5) for the drawing.*

The highlighted boxes are what we build and users see: a panel on an issue page and an AI agent in Rovo chat. They call our functions, which read Jira’s data with the asking person’s permissions and keep small results in our storage. We write code on our laptops and upload it with `forge deploy`.

## How the AI agent works

Rovo is the brain and our tools are its hands. Rovo understands the question and decides which tool to use; our tool fetches the real facts from Jira; Rovo turns those facts into a friendly answer.

*Diagram: One question travels to our tool and back in six steps (one chat question, step by step · solid = request, dashed = reply) — see the [live doc](https://claude.ai/artifact/UpJgffGWZFX4epCGEmjdH5) for the drawing.*

We never write the AI itself. We write three things: the agent’s instructions (a short text telling Rovo its job), the list of tools it may use, and each tool’s description, which is how Rovo knows when to call it. Good descriptions are the difference between an agent that works and one that guesses.

## Our system in simple words

Our app has four layers, and the easiest way to remember them is a restaurant.

| Layer | Restaurant version | In our app | Why it exists |
| --- | --- | --- | --- |
| **Interface** | The doors and the waiters | A screen (panel) inside Jira, the Rovo chat, and an MCP connection for other AI tools | Different people arrive in different ways |
| **Orchestration** | The order desk that checks each order | One function, `toolRouter`, that checks every request, watches the clock and writes a log line | So every request is checked the same way, whoever sent it |
| **Tools** | The cooks, each with one dish | About six small functions, e.g. “get project summary” or “add a comment” | The real work; written once, used by every door |
| **Data** | The fridge and the pantry | Jira itself (the real data) plus our small store of precomputed answers | Some answers are cooked in advance so they’re served instantly |

### Three ideas that make it reliable

1. **One kitchen, many doors.** The screen, the Rovo chat and other AI tools all call the *same* tool functions. Fix a bug once and it is fixed everywhere.
2. **Cook ahead.** When a Jira issue changes, a background worker recalculates the answer and stores it. When someone asks, the answer is ready in a fraction of a second. If nothing is stored yet, the tool calculates it live.
3. **The AI never gets a master key.** Every tool runs with the permissions of the person asking. If you can’t see an issue in Jira, the AI can’t show it to you either. Anything that changes data asks a human to click Confirm first.

The full engineering version, with every limit and table, is in the team’s system design doc. This page is the friendly version.

## How we get judged and what we must submit

Judges score five things equally, so the video and the look of the app count as much as the code ([rules](https://codegeist2026.devpost.com/rules)).

| Criterion (20% each) | What the judge asks | What it means for us |
| --- | --- | --- |
| Technical implementation | Is this real, working and non-trivial? | No fake or hardcoded demo; real Jira data |
| Design | Does it feel like a finished product? | Clean screen, sensible empty states, no crashes |
| Potential impact | Does it solve a real problem for real people? | Name the user and their pain clearly |
| Innovation | Is it new or clever? | Something Jira can’t already do with a setting |
| Presentation | Does the video show it working end to end? | A tight video under 5 minutes |

### Submission checklist

- [ ] Demo video under 5 minutes, public on YouTube, no copyrighted music
- [ ] Installation link that judges can use
- [ ] Step-by-step setup instructions for judges
- [ ] Written description: features, and how we meet the Forge requirement
- [ ] Category chosen (Software Teams, Business Teams or Specialized Industries)
- [ ] Bonus prizes chosen, with the extra write-ups they need
- [ ] Devpost form fully submitted before Dec 23, 1:30 AM IST

**Bonus prizes we aim for:** “Best Agents” (our app includes a Rovo agent) and “Best app with Atlassian MCP” (our tools can be used by other AI agents). Each pays $1,500 to six teams ([prize details](https://codegeist2026.devpost.com/)).

## Your first hour: setup and your role

In your first hour, get Forge running on your own laptop and talk to a hello-world AI agent on your own free Jira site. If that works, you can build anything in this project.

### Setup checklist (Windows: do all of this inside WSL Ubuntu)

- [ ] Install Node.js 22 using nvm: `nvm install 22` (Forge needs Node 22 or 24)
- [ ] Install the Forge command-line tool: `npm install -g @forge/cli`. Never use `sudo`
- [ ] Create an API token at id.atlassian.com (choose Forge), then run `forge login`
- [ ] Create your free Jira + Confluence + Rovo site: `forge site provision` (lasts 90 days)
- [ ] Make the sample agent: `forge create --template rovo-agent-rovo`, then `cd` into the folder
- [ ] `forge deploy`, then `forge install` and pick your site
- [ ] Open your site, open Rovo chat, talk to the hello-world agent
- [ ] Run `forge logs` and see your agent’s log line. **Done!**

Commands come from Forge’s [getting started guide](https://developer.atlassian.com/platform/forge/getting-started/) and the [hello world agent tutorial](https://developer.atlassian.com/platform/forge/build-a-hello-world-rovo-agent/). Stuck for more than 20 minutes? Post the exact error in the team chat; don’t struggle alone.

### Who owns what

| Role | Owner | Your main job |
| --- | --- | --- |
| Data | Teammate A | Reading Jira data, the background worker, the stored answers, realistic demo data |
| Agent | Rahul | The AI agent’s instructions, the tools’ descriptions, the MCP connection |
| Interface | Teammate B | The screen inside Jira: clean, clear, never crashing |
| Presentation | Teammate C | Video, Devpost text, judge setup guide, testing the install on a fresh site |

The code is written in JavaScript. You don’t need to be fluent: our coding assistant reads the project’s CLAUDE.md file and explains each change step by step.

## Plan to the deadline

The heavy building happens over the weekend, because Monday and Tuesday are college days with less free time.

*Diagram: Four days: build over the weekend, freeze Tuesday evening (plan to the deadline · 4 days, 2 gates) — see the [live doc](https://claude.ai/artifact/UpJgffGWZFX4epCGEmjdH5) for the drawing.*

The one rule: nothing new gets added after Tuesday 6 PM. The last hours go to the video, testing the install on a fresh site, and submitting with time to spare. Devpost forms always take longer than expected.

## Glossary and where to read more

| Word | Meaning |
| --- | --- |
| Issue | One task card in Jira |
| Page | One document in Confluence |
| Forge | Atlassian’s toolkit for building apps that run inside their products |
| Module | A slot where our app shows up: a panel, a page, an AI agent |
| manifest.yml | The app’s settings file: which modules, which permissions |
| Function / resolver | A small piece of our code that Atlassian runs when needed |
| UI Kit | Ready-made screen components that look like Jira |
| Rovo agent | Atlassian’s AI plus our instructions and tools |
| Action / tool | One function the AI agent is allowed to call |
| MCP | A standard plug that lets other AI tools use our tools |
| KVS | Forge’s simple storage: save a value under a name, get it back by that name |
| Cache | A stored answer we reuse so we don’t recalculate |
| Queue | A waiting line for slow background jobs |
| Deploy / install | Upload our code to Atlassian / add the app to a Jira site |

### Read more

- Engineering details (limits, data, tools, failure plans): [docs/system-design.md](system-design.md)
- Hackathon page: [codegeist2026.devpost.com](https://codegeist2026.devpost.com/)
- Forge getting started: [developer.atlassian.com](https://developer.atlassian.com/platform/forge/getting-started/)
- Example Rovo agent apps: [Forge Rovo examples](https://developer.atlassian.com/platform/forge/example-apps-rovo/)
- Questions to Atlassian: the Developer Community with the tag `codegeist-2026`
