/**
 * Compares a Jira issue's status with its GitHub pull requests.
 *
 * Plain rules, no AI. Only PRs with the issue key in their title count: the
 * GitHub search also returns PRs that merely mention the key in passing. Even
 * so, each result is labelled `inferred_signal`: worth checking, not a fact.
 */

const describe = (pullRequests) =>
  pullRequests.map((pr) => `${pr.repository ?? 'github'}#${pr.number ?? '?'}`).join(', ');

// Whole key only, so ABC-1 does not match ABC-10.
const titleHasKey = (title, key) =>
  new RegExp(`(^|[^A-Z0-9])${key}(?![0-9])`, 'i').test(title ?? '');

/**
 * @param {{ key: string, status: string | null, statusCategory: string | null }} issue
 *   statusCategory is Jira's fixed key (`new`, `indeterminate` or `done`), so
 *   the rules hold whatever a team names its statuses.
 * @param {Array<object>} pullRequests - Output of normalizePullRequests().
 * @returns {Array<{ type: string, statement: string, urls: Array<string>, kind: string, basis: string }>}
 */
export function findStatusMismatches(issue, pullRequests) {
  const { key, status, statusCategory } = issue;
  if (!key || !statusCategory) {
    return [];
  }

  const own = pullRequests.filter((pr) => titleHasKey(pr.title, key));
  const open = own.filter((pr) => pr.status === 'open');
  const merged = own.filter((pr) => pr.status === 'merged');
  const mismatch = (type, prs, statement) => [
    {
      type,
      statement,
      urls: prs.map((pr) => pr.url).filter(Boolean),
      kind: 'inferred_signal',
      basis: 'status_comparison',
    },
  ];

  if (statusCategory === 'done' && open.length > 0) {
    return mismatch('done_but_pr_open', open, `Issue status is "${status}", but still open: ${describe(open)}.`);
  }
  if (statusCategory === 'new' && open.length > 0) {
    return mismatch('not_started_but_pr_open', open, `Issue status is "${status}", but work is in review: ${describe(open)}.`);
  }
  if (statusCategory !== 'done' && open.length === 0 && merged.length > 0) {
    return mismatch('merged_but_not_done', merged, `Issue status is "${status}", but already merged: ${describe(merged)}. Either the status is out of date or work remains.`);
  }
  return [];
}
