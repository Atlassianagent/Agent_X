# DevMate for Jira

Open **DevMate** on a Jira issue to see its description, related pull requests and recent discussions. A link takes you back to the original PR, Slack message or Jira comment when available. The Jira issue remains the source of truth for its status, priority and assignee.

![Sample DevMate panel for CLSD-1 with a possible blocker and its Slack source](docs/devmate-preview.png)

*Local rendering with sample data based on the team's [agent test fixtures](../../tests/agent-harness/index.js). Jira supplies the surrounding issue page in the installed app. The sample controls and sidebar are outside the production panel.*

## Try the flow

1. Open an issue with a pull request and a Slack discussion mentioning its key. Compare **All**, **Jira**, **GitHub** and **Slack** in Source activity. A possible blocker or decision is a keyword match. Check the source before acting.
2. Use **Show time** to see when DevMate fetched the context. **Refresh** bypasses the cache. **Not connected** means setup is required. **Unavailable** means the source failed to load. Neither counts as zero results.
3. Check **My work** or **Project** to find a related issue. Filters apply to one Jira page of up to 20 results. Follow an issue key to open it in Jira.
4. Choose **Add comment** and type an update. Review the exact text and key, then cancel or post. Cancelling preserves the draft while the panel stays open. A confirmed comment triggers a fresh read. Check Jira Activity if the outcome is uncertain.

## Local checks

From the repository root, use a Forge-compatible Node version such as Node 24.24.0. The UI dependencies are isolated in this directory.

```sh
npm ci
npm ci --prefix src/frontend
npm run check --prefix src/frontend
npm test --prefix src/frontend
node --test "test/*.test.js"
```

The suite renders the native component tree, exercises the agent's CLSD fixtures and calls the real handler code with isolated Jira, Slack, GitHub and storage substitutes. It sends no external requests and does not run the Rovo agent. To try the panel and the Rovo agent with sample data on your own site, run the [agent harness](../../tests/agent-harness/deploy.sh). It needs no tokens or Jira permissions.

## Integration

The [manifest](../../manifest.yml) registers the native issue panel and its server entry, [resolver.js](resolver.js). The [bindings](bindings.js) call the same [handlers](../index.js) as [DevMate](../../prompts/agent-prompt/prompt.md). No issue text is interpreted as an instruction. The UI sends no user ID or credentials.

| Interaction | Action |
| --- | --- |
| Open the issue or refresh | `get-issue-context` with the current key and optional `forceRefresh` |
| Filter the source list | Local filtering of the combined response |
| Browse assigned or project issues | `get-assigned-issues` or `get-project-issues` with token pagination |
| Confirm a user-written update | `add-comment` with `issueId` and trimmed `comment` |

The resolver also binds the dedicated GitHub and Slack actions. Opening the panel uses a single combined read. The [context engine](../context/normalizers.js) caps returned PRs and messages. The source cards show returned counts for GitHub and Slack, and Jira's total comment count when present.

Panel cache entries are scoped to the Forge principal. The backend checks Jira access on every read. GitHub and Slack use service credentials. Before a live demo, ensure the configured organization and Slack search scope only expose material appropriate for the Jira audience.

## Installed check

With an authorized Forge development site, configure the backend's `GITHUB_ORG`, `GITHUB_TOKEN` and `SLACK_TOKEN` in Forge. Keep secrets out of the repository. Run `forge lint` and validate the installed panel with an editable Jira issue. Check native keyboard focus, narrow layouts, warm and cold loading, an unavailable integration, and a user without comment access. Confirm that posting once creates one Jira comment and does not change issue fields. Compare the returned sources with DevMate in Rovo.
