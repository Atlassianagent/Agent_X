import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTools, isIssue } from '../tools.js';
import { freshness, signalGroups, linkFor, unavailable } from '../display.js';
import { makePanelHandlers } from '../bindings.js';
import { handler } from '../resolver.js';
import * as team from '../../../tests/agent-harness/index.js';
import * as backend from '../../index.js';

const context = { accountId: 'viewer', extension: { issue: { key: 'CLSD-1' } } };
const handlers = makePanelHandlers(team, {}, async () => {});
test('all six action keys match the DevMate harness', async () => {
  for (const [name, payload] of [
    ['get-issue-context', { issueKey: 'CLSD-1' }],
    ['get-related-pull-requests', { issueKey: 'CLSD-1' }],
    ['get-slack-discussions', { issueKey: 'CLSD-1' }],
    ['get-assigned-issues', {}],
    ['get-project-issues', { projectKey: 'CLSD' }],
    ['add-comment', { issueId: 'CLSD-1', comment: 'Reviewed' }],
  ])
    assert.equal((await handlers[name]({ payload, context })).ok, true, name);
});
test('the real resolver rejects a mismatched issue before any network access', async () => {
  const result = await handler(
    {
      call: { functionKey: 'add-comment', payload: { issueId: 'CLSD-2', comment: 'wrong target' } },
      context,
    },
    { principal: { accountId: 'viewer' } },
  );
  assert.equal(result.error.code, 'FORBIDDEN');
});
test('ignore client identity and restrict both issue and project', async () => {
  const calls = [];
  const fake = { getAssignedIssuesHandler: (p) => calls.push(p) };
  const bound = makePanelHandlers(fake, {}, null);
  const payload = {
    accountId: 'other',
    issueKey: 'CLSD-2',
    projectKey: 'OTHER',
    maxResults: 1000,
    nextPageToken: 'abc',
  };
  for (const key of [
    'get-issue-context',
    'get-project-issues',
    'get-related-pull-requests',
    'get-slack-discussions',
  ]) {
    const answer = await bound[key]({ payload, context });
    assert.equal(answer.error.code, 'FORBIDDEN');
  }
  await bound['get-assigned-issues']({ payload, context });
  assert.deepEqual(calls, [{ maxResults: 20, nextPageToken: 'abc' }]);
});

test('real backend action and context engine isolate cached replies and honor forceRefresh', async () => {
  let reads = 0,
    access = 0;
  const db = new Map();
  const store = { get: (k) => db.get(k), set: (k, v) => db.set(k, v), delete: (k) => db.delete(k) };
  const calls = {
    getIssueContextHandler: (p, c, deps) =>
      backend.getIssueContextHandler(p, c, {
        ...deps,
        checkIssueAccess: async () => {
          access++;
          return { ok: true };
        },
        getJiraIssueContext: async () => {
          reads++;
          return {
            ok: true,
            data: { issue: { key: 'CLSD-1', summary: 'A', status: 'Open' }, comments: [] },
          };
        },
        getGitHubContext: async () => ({ pullRequests: [] }),
        getSlackDiscussions: async () => ({ ok: true, data: { discussions: [] } }),
      }),
    addComment: (p, c) =>
      backend.addComment(p, c, {
        requestJira: async () => ({ ok: true, status: 201, json: async () => ({ id: '123' }) }),
      }),
  };
  const { invalidateIssueContextCache } = await import('../../storage/cache.js');
  const bridge = makePanelHandlers(calls, store, invalidateIssueContextCache);
  const client = (accountId) =>
    createTools((key, payload) => bridge[key]({ payload, context: { ...context, accountId } }));
  const a = client('a'),
    b = client('b');
  assert.equal((await a.issue('CLSD-1')).data.metadata.cache.hit, false);
  assert.equal((await a.issue('CLSD-1')).data.metadata.cache.hit, true);
  assert.equal((await b.issue('CLSD-1')).data.metadata.cache.hit, false);
  assert.equal((await a.issue('CLSD-1', true)).data.metadata.cache.hit, false);
  assert.equal(reads, 3);
  assert.equal(access, 4);
  assert.equal((await a.post('CLSD-1', 'Confirmed')).ok, true);
  assert.equal((await a.issue('CLSD-1')).data.metadata.cache.hit, false);
  assert.equal((await b.issue('CLSD-1')).data.metadata.cache.hit, true);
});
test('reject malformed keys, mismatched replies and unconfirmed writes', async () => {
  assert.equal(isIssue('A_1-4'), true);
  const tools = createTools(async () => ({ ok: true, data: { issueKey: 'CLSD-1' } }));
  assert.equal((await tools.issue('../bad')).ok, false);
  assert.equal((await tools.issue('CLSD-1')).ok, false);
  assert.equal((await tools.post('CLSD-1', '  ')).ok, false);
  assert.equal((await tools.post('CLSD-1', 'text')).ok, false);
  assert.equal((await tools.list('CLSD')).ok, false);
});
test('no raw transport error or automatic write retry', async () => {
  let calls = 0;
  const tools = createTools(async () => {
    calls++;
    return new Promise(() => {});
  }, 5);
  assert.equal((await tools.post('CLSD-1', 'text')).ok, false);
  assert.equal(calls, 1);
  const bad = await createTools(async () => {
    throw Error('sensitive');
  }).issue('CLSD-1');
  assert.doesNotMatch(bad.error, /sensitive/);
});
test('only direct first-party source links are clickable', () => {
  for (const url of [
    'javascript:alert(0)',
    'https://github.com.attacker.tld/x/y/pull/5',
    'https://github.com/x/y/settings',
    'http://github.com/a/b/pull/42',
    'https://a@github.com/a/b/pull/42',
  ])
    assert.equal(linkFor('github', url), '');
  assert.ok(linkFor('slack', 'https://example.slack.com/archives/C1/p1'));
  assert.ok(linkFor('github', 'https://github.com/a/b/pull/42'));
  assert.equal(linkFor('slack', 'https://fakeslack.com/archives/x/y'), '');
});
test('stale responses and unavailable integrations are explicit', () => {
  const now = Date.now();
  for (const meta of [
    { asOf: 'x' },
    { asOf: new Date(now - 86400001).toISOString() },
    { asOf: new Date(now).toISOString(), cache: { stale: true } },
  ])
    assert.equal(freshness(meta, now).stale, true);
  assert.equal(unavailable({ integrationStatus: { slack: { ok: false } } }, 'slack'), true);
  assert.equal(
    unavailable({ warnings: ['GitHub context unavailable: rate limit'] }, 'github'),
    true,
  );
  assert.equal(unavailable({ missingInformation: ['github_pull_requests'] }, 'github'), false);
});
test('one Slack message can carry both signal labels', () => {
  const signal = { sourceId: 'slack:1', statement: 'We decided to wait' };
  const groups = signalGroups({ technicalDecisions: [signal], potentialBlockers: [signal] });
  assert.equal(groups.length, 1);
  assert.equal(groups[0].labels.size, 2);
});
