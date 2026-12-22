import test from 'node:test';
import assert from 'node:assert/strict';
import { findStatusMismatches } from '../src/context/mismatches.js';
import { getIssueContext } from '../src/context/getIssueContext.js';

const issue = (status, statusCategory) => ({ key: 'ABC-1', status, statusCategory });
const pr = (number, status, title = 'ABC-1 Add login') => ({
  number,
  status,
  title,
  repository: 'example/backend',
  url: `https://github.com/example/backend/pull/${number}`,
});

test('merged PR with an unfinished issue is reported with its evidence', () => {
  const result = findStatusMismatches(issue('Open', 'new'), [pr(2, 'merged')]);

  assert.equal(result.length, 1);
  assert.equal(result[0].type, 'merged_but_not_done');
  assert.match(result[0].statement, /example\/backend#2/);
  assert.match(result[0].statement, /"Open"/);
  assert.match(result[0].statement, /status is out of date or work remains/);
  assert.deepEqual(result[0].urls, ['https://github.com/example/backend/pull/2']);
  assert.equal(result[0].kind, 'inferred_signal');
});

test('a merged PR is not a mismatch while another PR is still open', () => {
  const result = findStatusMismatches(issue('In Progress', 'indeterminate'), [pr(2, 'merged'), pr(3, 'open')]);
  assert.deepEqual(result, []);
});

test('open PR on a finished issue is reported', () => {
  const result = findStatusMismatches(issue('Done', 'done'), [pr(2, 'merged'), pr(3, 'open')]);
  assert.deepEqual(result.map((m) => m.type), ['done_but_pr_open']);
  assert.deepEqual(result[0].urls, ['https://github.com/example/backend/pull/3']);
});

test('open PR on a not-started issue is reported', () => {
  const result = findStatusMismatches(issue('To Do', 'new'), [pr(3, 'open')]);
  assert.deepEqual(result.map((m) => m.type), ['not_started_but_pr_open']);
});

test('nothing is reported when statuses agree or cannot be compared', () => {
  assert.deepEqual(findStatusMismatches(issue('Done', 'done'), [pr(2, 'merged')]), []);
  assert.deepEqual(findStatusMismatches(issue('In Progress', 'indeterminate'), [pr(3, 'open')]), []);
  assert.deepEqual(findStatusMismatches(issue('Open', 'new'), [pr(4, 'closed')]), []);
  assert.deepEqual(findStatusMismatches(issue('Open', 'new'), []), []);
  assert.deepEqual(findStatusMismatches(issue('Open', null), [pr(2, 'merged')]), []);
});

test('a PR that only mentions the key outside its title does not count', () => {
  const open = issue('Open', 'new');
  assert.deepEqual(findStatusMismatches(open, [pr(2, 'merged', 'ABC-6 Add golden tests')]), []);
  assert.deepEqual(findStatusMismatches(open, [pr(2, 'merged', 'ABC-10 Add logout')]), []);
  assert.equal(findStatusMismatches(open, [pr(2, 'merged', 'fix(auth): add login [abc-1]')]).length, 1);
});

test('issue context carries the mismatch from a raw Jira response through to the agent', async () => {
  const jiraResponses = (url) =>
    url.includes('/comment')
      ? { comments: [], startAt: 0, maxResults: 50, total: 0 }
      : { key: 'ABC-1', fields: { summary: 'Add login', status: { name: 'Open', statusCategory: { key: 'new' } } } };
  const deps = {
    requestJira: async (url) => {
      const body = jiraResponses(String(url?.value ?? url));
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) };
    },
    getGitHubContext: async () => ({ pullRequests: [pr(2, 'merged')], metadata: { partial: false } }),
    getSlackDiscussions: async () => ({ ok: true, data: { discussions: [] } }),
  };

  const result = await getIssueContext('ABC-1', {}, deps);

  assert.equal(result.ok, true);
  assert.equal(result.data.issue.statusCategory, 'new');
  assert.deepEqual(result.data.mismatches.map((m) => m.type), ['merged_but_not_done']);
});
