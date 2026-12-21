import test from 'node:test';
import assert from 'node:assert/strict';
import { getIssueContext } from '../src/context/getIssueContext.js';
import { GitHubIntegrationError } from '../src/github/client.js';

const FIXED_AS_OF = '2026-12-21T18:30:00.000Z';

const sampleJiraSuccess = {
  ok: true,
  data: {
    issue: {
      key: 'ABC-104',
      summary: 'Add JWT authentication',
      description: { text: 'Implement JWT middleware', raw: { type: 'doc', version: 1, content: [] } },
      status: 'In Progress',
      priority: 'High',
      assignee: { accountId: 'acc-1', displayName: 'Ada Lovelace' },
      reporter: { accountId: 'acc-2', displayName: 'Grace Hopper' },
      project: { id: '10000', key: 'ABC', name: 'Backend' },
      issueType: 'Story',
      created: '2026-12-19T10:00:00.000+0000',
      updated: '2026-12-21T10:00:00.000+0000',
    },
    comments: [],
    pagination: { maxResults: 50, startAt: 0, total: 0, isLast: true },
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

test('Context Engine combines Jira issue context and GitHub PRs with source URLs', async () => {
  let jiraArgs;
  let githubArgs;

  const result = await getIssueContext(
    ' abc-104 ',
    { maxResults: 25, startAt: 0, perPage: 20 },
    {
      now: () => FIXED_AS_OF,
      getJiraIssueContext: async (key, opts) => {
        jiraArgs = { key, opts };
        return sampleJiraSuccess;
      },
      getGitHubContext: async (key, opts) => {
        githubArgs = { key, opts };
        return {
          issueKey: key,
          pullRequests: [sampleGitHubPR],
          metadata: { partial: false, asOf: FIXED_AS_OF },
        };
      },
    }
  );

  assert.deepEqual(jiraArgs, { key: 'ABC-104', opts: { maxResults: 25, startAt: 0 } });
  assert.deepEqual(githubArgs, { key: 'ABC-104', opts: { perPage: 20 } });

  assert.deepEqual(result, {
    ok: true,
    data: {
      issueKey: 'ABC-104',
      jira: sampleJiraSuccess.data,
      github: {
        pullRequests: [sampleGitHubPR],
        metadata: { partial: false, asOf: FIXED_AS_OF },
      },
      sources: {
        jira: { ok: true },
        github: {
          ok: true,
          urls: ['https://github.com/example/backend/pull/12'],
        },
      },
      metadata: {
        partial: false,
        asOf: FIXED_AS_OF,
      },
    },
  });
});

test('Context Engine marks partial true and preserves Jira data on GitHub partial response', async () => {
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
          error: {
            code: 'RATE_LIMITED',
            status: 429,
            message: 'GitHub API rate limit exceeded. Please try again shortly.',
          },
        },
      }),
    }
  );

  assert.equal(result.ok, true);
  assert.deepEqual(result.data.jira, sampleJiraSuccess.data);
  assert.deepEqual(result.data.github.pullRequests, []);
  assert.equal(result.data.sources.jira.ok, true);
  assert.equal(result.data.sources.github.ok, false);
  assert.deepEqual(result.data.sources.github.urls, []);
  assert.equal(result.data.metadata.partial, true);
  assert.deepEqual(result.data.metadata.warnings, [
    'GitHub context unavailable: GitHub API rate limit exceeded. Please try again shortly.',
  ]);
});

test('Context Engine preserves Jira data even if GitHub context throws unexpectedly', async () => {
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
          message: 'GITHUB_TOKEN environment variable is not configured.',
        });
      },
    }
  );

  assert.equal(result.ok, true);
  assert.deepEqual(result.data.jira, sampleJiraSuccess.data);
  assert.equal(result.data.github.metadata.partial, true);
  assert.equal(result.data.github.metadata.error.code, 'MISSING_TOKEN');
  assert.equal(result.data.sources.github.ok, false);
  assert.equal(result.data.metadata.partial, true);
});

test('Context Engine returns partial false when GitHub succeeds with zero PRs', async () => {
  const result = await getIssueContext(
    'ABC-104',
    {},
    {
      now: () => FIXED_AS_OF,
      getJiraIssueContext: async () => sampleJiraSuccess,
      getGitHubContext: async () => ({
        issueKey: 'ABC-104',
        pullRequests: [],
        metadata: { partial: false, asOf: FIXED_AS_OF },
      }),
    }
  );

  assert.equal(result.ok, true);
  assert.equal(result.data.metadata.partial, false);
  assert.equal(result.data.sources.github.ok, true);
  assert.deepEqual(result.data.sources.github.urls, []);
  assert.equal('warnings' in result.data.metadata, false);
});

test('Context Engine returns Jira error immediately without calling GitHub', async () => {
  let githubCalled = false;

  const result = await getIssueContext(
    'ABC-404',
    {},
    {
      getJiraIssueContext: async () => ({
        ok: false,
        error: { code: 'NOT_FOUND', status: 404, message: 'Issue not found.' },
      }),
      getGitHubContext: async () => {
        githubCalled = true;
        throw new Error('Should not be called');
      },
    }
  );

  assert.deepEqual(result, {
    ok: false,
    error: { code: 'NOT_FOUND', status: 404, message: 'Issue not found.' },
  });
  assert.equal(githubCalled, false);
});

test('Context Engine rejects invalid issue keys without calling Jira or GitHub', async () => {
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
        return { issueKey: 'INVALID', pullRequests: [], metadata: { partial: false, asOf: FIXED_AS_OF } };
      },
    }
  );

  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'VALIDATION_ERROR');
  assert.equal(result.error.status, 400);
  assert.equal(called, false);
});
