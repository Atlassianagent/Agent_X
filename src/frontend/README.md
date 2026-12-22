# Handoff Check

Native Forge UI Kit panel for an editable Jira issue. The issue view loads first. Project ranking and search start only when someone opens the Project tab.

The timeline shows the seven calendar days ending on the issue due date. It highlights the selected suggestion, the current due date and the blocked deadlines. If dates would overlap, fall outside that window or omit evidence, the panel uses the dated list alone. Selecting a date previews the tool's conflict count. It never changes a Jira date.

The illustrated header uses a locally bundled SVG through UI Kit Image. It reads the issue title from `untrustedText.title` and falls back to the panel name. If supplied, `status` and the optional display labels `projectName`, `component`, `teamName` and `sprintName` under `untrustedText` add context. No extra API call or image host is required.

## Local verification

Use Node 22.23.4+ or a current Node 24 release. From the Forge app root, install the panel separately so the backend lockfile stays untouched.

```sh
npm ci --prefix src/frontend
npm run check --prefix src/frontend
npm test --prefix src/frontend
```

The component suite renders the UI Kit tree with React Test Renderer and injects an isolated transport. All example issues and proposals live in the tests. Tests do not connect to a Jira tenant. Native appearance, keyboard focus and timing still require the installed app.

## Integration boundary

The app snapshot at `d599157` has sample Rovo actions but no registered UI resolver. When the backend registers its shared function, enable the commented `resolver` mapping on `jira:issuePanel` in `manifest.yml` using the actual function key. Until then the panel cannot load live data. No development responses are served to users.

See [shared contracts](../../docs/shared.md) for the six tool names and success/error envelopes. The original issue response works in read-only mode. The following optional handoff fields support the proposed experience and need agreement in the shared contract before backend adoption.

| Tool | Panel behavior |
| --- | --- |
| `get-context` | Called with no arguments. A matching project and issue key are required. |
| `get-item-insight` | Renders the shared summary and reasons. For date comparison, add `dueDate`, `conflictCount`, `conflicts[]`, `options[]` and `canComment`. See [the test example](test/panel.test.js). |
| `get-project-summary` | Shows the summary, optional `counts.checked` and ranked `top` results. |
| `search-items` | Sends a project key, trimmed query up to 200 characters and limit 20. Titles can be under `untrustedText.title` or the original `title` field. |
| `refresh-insight` | Expects `queued: true` and scope `item` or `project`. The next check needs a newer ISO timestamp. |
| `apply-change` | After review, sends only `issueKey` and `proposalId`. A confirmed comment needs the matching key, a nonempty `changed` list, `auditId` and `commentId`. An uncertain outcome is never automatically retried. |

Each conflict carries `issueKey`, date-only `dueDate`, numeric `gapDays` and an optional plain title. Each option carries a date-only `date` and numeric `remaining`. Posting also requires explicit permission and an exact `preview` paired with an opaque `proposalId`. The server supplies the dates and counts, filters unauthorized dependencies, checks the proposal belongs to the current user and issue, revalidates it before posting, and deduplicates repeated requests. Return a safe user-facing error and an optional code such as `STALE_PROPOSAL` or `FORBIDDEN`.

## Installed smoke test

1. With the shared resolver bound, lint and deploy to development with the team. Open an editable Jira issue and choose **Handoff Check**. Verify the first live read, then a cached read. Check the exact timestamp.
2. Use an open issue due in ten days blocking two open issues due in five and seven days. Compare both suggestions. Cancel the preview and confirm Activity is unchanged. Review again and submit once. Check for one comment and unchanged dates.
3. Open Project and search rapidly. Check that only the latest results remain. Verify missing dates, long titles, restricted issues and a user without comment access. Confirm the panel and Rovo agree.
4. Compare light and dark themes, a narrow issue view and 200% zoom. Verify keyboard order, dialog focus, Escape and focus return. Measure warm opening time on the installed site, targeting p95 under 1.5 seconds.
