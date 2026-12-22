import test from 'node:test';
import assert from 'node:assert/strict';
import { getIssueContext } from '../src/context/getIssueContext.js';
import { sanitizeUntrustedText } from '../src/context/normalizers.js';
import { GitHubIntegrationError } from '../src/github/client.js';

const FIXED_AS_OF = '2026-12-21T18:30:00.000Z';

const sampleJiraSuccess = {
  ok: true,
  data: {
    issue: {
      key: 'ABC-104',
      summary: 'Add JWT authentication',
      description: {
        text: 'Implement JWT middleware for API routes.',
        raw: { type: 'doc', version: 1, content: [] },
      },
      status: 'In Progress',
      priority: 'High',
      assignee: { accountId: 'acc-1', displayName: 'Ada Lovelace' },
      reporter: { accountId: 'acc-2', displayName: 'Grace Hopper' },
      project: { id: '10000', key: 'ABC', name: 'Backend' },
      issueType: 'Story',
      created: '2026-12-19T10:00:00.000+0000',
      updated: '2026-12-21T10:00:00.000+0000',
    },
    comments: [
      {
        id: 'c1',
        author: { accountId: 'acc-2', displayName: 'Grace Hopper' },
        body: { text: 'We decided to use HS256 for the MVP.', raw: { type: 'doc' } },
        created: '2026-12-20T09:00:00.000Z',
        updated: '2026-12-20T09:00:00.000Z',
      },
    ],
    pagination: { maxResults: 50, startAt: 0, total: 1, isLast: true },
  },
};

const sampleGitHubPR = {
  number: 12,
  title: 'Add authentication middleware',
  description: 'ABC-104 Implement JWT authentication',
  repository: 'example/backend',
  owner: 'example',
  author: 'developer',
  url: 'https://github.com/example/backend/pull/12',
  status: 'merged',
  state: 'closed',
  merged: true,
  createdAt: '2026-12-20T10:00:00Z',
  updatedAt: '2026-12-21T10:00:00Z',
};

const sampleSlackResult = {
  ok: true,
  data: {
    issueKey: 'ABC-104',
    discussions: [
      {
        ts: '1766318400.000000',
        timestamp: '2025-12-21T12:00:00.000Z',
        text: 'ABC-104 is blocked waiting on staging secrets.',
        author: { id: 'U1', username: 'alice' },
        channel: { id: 'C1', name: 'backend-dev', isPrivate: false },
        permalink: 'https://workspace.slack.com/archives/C1/p1766318400000000',
        signals: ['blocker'],
      },
    ],
  },
};

test('Context Engine combines Jira, GitHub, and Slack with facts vs inferred signals', async () => {
  const result = await getIssueContext(
    ' abc-104 ',
    { maxResults: 20, startAt: 0, perPage: 15, slackCount: 10, slackPage: 1 },
    {
      now: () => FIXED_AS_OF,
      getJiraIssueContext: async () => sampleJiraSuccess,
      getGitHubContext: async () => ({
        issueKey: 'ABC-104',
        pullRequests: [sampleGitHubPR, { ...sampleGitHubPR }], // Duplicate PR should be removed.
        metadata: { partial: false, asOf: FIXED_AS_OF },
      }),
      getSlackDiscussions: async () => ({
        ok: true,
        data: {
          issueKey: 'ABC-104',
          discussions: [
            sampleSlackResult.data.discussions[0],
            sampleSlackResult.data.discussions[0], // Duplicate Slack message should be removed.
          ],
        },
      }),
    }
  );

  assert.equal(result.ok, true);
  assert.equal(result.data.issue.key, 'ABC-104');
  assert.equal(result.data.issue.kind, 'fact');
  assert.equal('raw' in result.data.issue, false);
  assert.equal(result.data.relatedPullRequests.length, 1);
  assert.equal(result.data.relatedPullRequests[0].url, 'https://github.com/example/backend/pull/12');
  assert.equal(result.data.discussions.length, 2);

  // Decisions/blockers must come strictly from matched retrieved messages and be tagged inferred_signal.
  assert.equal(result.data.technicalDecisions.length, 1);
  assert.equal(result.data.technicalDecisions[0].kind, 'inferred_signal');
  assert.equal(result.data.technicalDecisions[0].basis, 'keyword_match');
  assert.equal(result.data.technicalDecisions[0].source, 'jira');
  assert.equal(result.data.technicalDecisions[0].sourceId, 'jira:c1');

  assert.equal(result.data.potentialBlockers.length, 1);
  assert.equal(result.data.potentialBlockers[0].kind, 'inferred_signal');
  assert.equal(result.data.potentialBlockers[0].source, 'slack');
  assert.equal(
    result.data.potentialBlockers[0].url,
    'https://workspace.slack.com/archives/C1/p1766318400000000'
  );

  assert.deepEqual(result.data.sources, [
    { source: 'jira', type: 'issue', ref: 'ABC-104', url: null },
    {
      source: 'github',
      type: 'pull_request',
      ref: 'example/backend#12',
      url: 'https://github.com/example/backend/pull/12',
    },
    {
      source: 'jira',
      type: 'comment',
      ref: 'jira:c1',
      url: null,
    },
    {
      source: 'slack',
      type: 'message',
      ref: '#backend-dev',
      url: 'https://workspace.slack.com/archives/C1/p1766318400000000',
    },
  ]);

  assert.equal(result.data.metadata.partial, false);
  assert.equal(result.data.metadata.asOf, FIXED_AS_OF);
  assert.equal(result.data.metadata.trust, 'untrusted_external_data');
  assert.deepEqual(result.data.metadata.missingInformation, []);
  assert.equal('warnings' in result.data.metadata, false);
});

test('Context Engine does not invent decisions or blockers and flags missing info', async () => {
  const result = await getIssueContext(
    'ABC-104',
    {},
    {
      now: () => FIXED_AS_OF,
      getJiraIssueContext: async () => ({
        ok: true,
        data: {
          issue: {
            key: 'ABC-104',
            summary: 'Simple update',
            description: { text: '', raw: null },
            assignee: null,
          },
          comments: [
            {
              id: 'c2',
              author: { displayName: 'Ada' },
              body: { text: 'Looks good, thanks!' },
              created: '2026-12-20T09:00:00.000Z',
            },
          ],
          pagination: { total: 1 },
        },
      }),
      getGitHubContext: async () => ({
        issueKey: 'ABC-104',
        pullRequests: [],
        metadata: { partial: false, asOf: FIXED_AS_OF },
      }),
      getSlackDiscussions: async () => ({
        ok: true,
        data: { issueKey: 'ABC-104', discussions: [] },
      }),
    }
  );

  assert.equal(result.ok, true);
  assert.deepEqual(result.data.technicalDecisions, []);
  assert.deepEqual(result.data.potentialBlockers, []);
  assert.equal(result.data.metadata.partial, false);
  assert.deepEqual(result.data.metadata.missingInformation, [
    'issue_description',
    'assignee',
    'github_pull_requests',
    'slack_discussions',
  ]);
});

test('Context Engine returns partial result when GitHub fails while preserving Jira and Slack', async () => {
  const result = await getIssueContext(
    'ABC-104',
    {},
    {
      now: () => FIXED_AS_OF,
      getJiraIssueContext: async () => sampleJiraSuccess,
      getGitHubContext: async () => ({
        issueKey: 'ABC-104',
        pullRequests: [],
        metadata: {
          partial: true,
          asOf: FIXED_AS_OF,
          error: { code: 'RATE_LIMITED', status: 429, message: 'GitHub rate limit exceeded.' },
        },
      }),
      getSlackDiscussions: async () => sampleSlackResult,
    }
  );

  assert.equal(result.ok, true);
  assert.equal(result.data.issue.key, 'ABC-104');
  assert.deepEqual(result.data.relatedPullRequests, []);
  assert.equal(result.data.discussions.length, 2);
  assert.equal(result.data.metadata.partial, true);
  assert.equal(result.data.metadata.integrationStatus.github.ok, false);
  assert.equal(result.data.metadata.integrationStatus.slack.ok, true);
  assert.ok(result.data.metadata.missingInformation.includes('github_context_unavailable'));
  assert.equal(result.data.metadata.warnings.length, 1);
});

test('Context Engine returns partial result when Slack fails or GitHub throws unexpectedly', async () => {
  const result = await getIssueContext(
    'ABC-104',
    {},
    {
      now: () => FIXED_AS_OF,
      getJiraIssueContext: async () => sampleJiraSuccess,
      getGitHubContext: async () => {
        throw new GitHubIntegrationError({
          code: 'MISSING_TOKEN',
          status: 500,
          message: 'GITHUB_TOKEN missing.',
        });
      },
      getSlackDiscussions: async () => ({
        ok: false,
        error: {
          code: 'FORBIDDEN',
          status: 403,
          message: 'Slack token is missing required scope: search:read.',
        },
      }),
    }
  );

  assert.equal(result.ok, true);
  assert.equal(result.data.issue.key, 'ABC-104');
  assert.equal(result.data.metadata.partial, true);
  assert.deepEqual(result.data.metadata.integrationStatus, {
    jira: { ok: true },
    github: { ok: false, error: 'MISSING_TOKEN' },
    slack: { ok: false, error: 'FORBIDDEN' },
  });
  assert.equal(result.data.metadata.warnings.length, 2);
  assert.ok(result.data.metadata.missingInformation.includes('github_context_unavailable'));
  assert.ok(result.data.metadata.missingInformation.includes('slack_context_unavailable'));
});

test('Context Engine returns Jira error immediately without calling GitHub or Slack', async () => {
  let externalCalled = false;

  const result = await getIssueContext(
    'ABC-404',
    {},
    {
      getJiraIssueContext: async () => ({
        ok: false,
        error: { code: 'NOT_FOUND', status: 404, message: 'Issue not found.' },
      }),
      getGitHubContext: async () => {
        externalCalled = true;
        throw new Error('Should not be called');
      },
      getSlackDiscussions: async () => {
        externalCalled = true;
        throw new Error('Should not be called');
      },
    }
  );

  assert.deepEqual(result, {
    ok: false,
    error: { code: 'NOT_FOUND', status: 404, message: 'Issue not found.' },
  });
  assert.equal(externalCalled, false);
});

test('Context Engine rejects invalid issue keys without calling any integration', async () => {
  let called = false;

  const result = await getIssueContext(
    'invalid',
    {},
    {
      getJiraIssueContext: async () => {
        called = true;
        return sampleJiraSuccess;
      },
      getGitHubContext: async () => {
        called = true;
        return { issueKey: 'INVALID', pullRequests: [], metadata: { partial: false } };
      },
      getSlackDiscussions: async () => {
        called = true;
        return { ok: true, data: { discussions: [] } };
      },
    }
  );

  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'VALIDATION_ERROR');
  assert.equal(result.error.status, 400);
  assert.equal(called, false);
});

test('sanitizeUntrustedText strips control chars and truncates long text', () => {
  assert.equal(sanitizeUntrustedText('Hello\x00   world\n\n\n\nline 2'), 'Hello world\n\nline 2');
  const longText = 'a'.repeat(100);
  assert.equal(sanitizeUntrustedText(longText, 20), `${'a'.repeat(20)}... [truncated]`);
});
