# DevMate for Jira

**[Browse the frontend](src/frontend/) · [Open the panel entry point](src/frontend/index.jsx) · [Read the integration guide](src/frontend/README.md)**

DevMate helps a developer pick up a Jira issue. It brings the issue, its comments, related pull requests and Slack discussions together, in a panel on the issue and in Rovo chat. Both use the same backend.

AI summaries rarely tell you what they missed. DevMate does:

- **It spots when Jira and GitHub disagree**, such as a merged pull request on an issue that is still open. Plain rules find these, not AI.
- **It says which sources it checked** and which it could not reach. A failed source is never reported as "nothing found".
- **It never writes to Jira without your approval**, and it treats text inside issues as data, not instructions.

The panel runs inside Jira using Forge UI Kit. You can read all the source and run the tests without Jira access.

![DevMate issue brief and source activity with sample data](src/frontend/docs/devmate-preview.png)

*Sample data from the [agent test fixtures](tests/agent-harness/index.js). The installed panel reads the issue open in Jira. GitHub and Slack require separate connections.*

## Find the code

| Area | Files |
| --- | --- |
| Panel and navigation | [Panel](src/frontend/Panel.jsx) · [Issue banner](src/frontend/IssueBanner.jsx) · [Artwork](src/frontend/assets/) |
| Issue brief and evidence | [Issue brief](src/frontend/Insight.jsx) · [Mismatch card](src/frontend/Mismatch.jsx) · [Source activity](src/frontend/Evidence.jsx) · [Display helpers](src/frontend/display.js) |
| My work, Project and comments | [Work lists](src/frontend/Project.jsx) · [Review and post](src/frontend/Comment.jsx) |
| Forge integration | [Client calls](src/frontend/tools.js) · [Resolver](src/frontend/resolver.js) · [Issue and user checks](src/frontend/bindings.js) · [Manifest](manifest.yml) |
| Team backend and Rovo | [Action handlers](src/index.js) · [Context engine](src/context/) · [Agent prompt](prompts/agent-prompt/prompt.md) |
| Tests | [Frontend](src/frontend/test/) · [Backend](test/) · [Rovo scenarios](tests/golden-prompts.md) |

## Run the checks

Use Node.js 24 and npm. The frontend has its own lockfile. Run these commands from the repository root.

```sh
git clone https://github.com/Atlassianagent/Agent_X.git
cd Agent_X
npm ci
npm ci --prefix src/frontend
npm run check --prefix src/frontend
node --test "test/*.test.js" "src/frontend/test/*.test.js"
```

## Try it in Jira

On a Jira site with the app installed, open an issue and select **View app actions → DevMate**. Compare the issue brief with the original comment under **Source activity**. Open **Ask Rovo**, choose **DevMate**, and ask “What changed on this issue, and which sources could you verify?”

The project view supports filtering and pagination. **Add comment** shows the exact text and issue key for review before posting. The panel labels disconnected sources separately from temporary outages.

See the [frontend guide](src/frontend/README.md) for installation checks and the [privacy policy](PRIVACY.md) for data handling.
