import test from 'node:test';
import assert from 'node:assert/strict';
import * as indexHandlers from '../src/index.js';
import { GitHubIntegrationError } from '../src/github/client.js';

function createMockResponse({ ok, status, body }) {
  return {
    ok,
    status,
    headers: { get: () => null },
    async json() {
      return body;
    },
    async text() {
      return typeof body === 'string' ? body : JSON.stringify(body);
    },
  };
}

function createMemoryKvs() {
  const map = new Map();
  return {
    map,
    async get(key) {
      return map.get(key);
    },
    async set(key, value) {
      map.set(key, structuredClone(value));
    },
    async delete(key) {
      map.delete(key);
    },
  };
}

test('src/index.js exports all existing and new Forge function handlers', () => {
  for (const name of [
    'fetchComments',
    'addComment',
    'getAssignedIssuesHandler',
    'getIssueContextHandler',
    'getProjectIssuesHandler',
    'getRelatedPullRequestsHandler',
    'getSlackDiscussionsHandler',
  ]) {
    assert.equal(typeof indexHandlers[name], 'function');
  }
});

test('getAssignedIssuesHandler ignores null/empty optional inputs and forwards valid ones', async () => {
  const bodies = [];
  const mockRequestJira = async (_jiraRoute, options) => {
    bodies.push(JSON.parse(options.body));
    return createMockResponse({
      ok: true,
      status: 200,
      body: { issues: [], isLast: true },
    });
  };

  const defaultResult = await indexHandlers.getAssignedIssuesHandler(
    { maxResults: '', nextPageToken: null },
    {},
    { requestJira: mockRequestJira }
  );
  assert.equal(defaultResult.ok, true);
  assert.equal(bodies[0].maxResults, 50);
  assert.equal('nextPageToken' in bodies[0], false);

  const nullPayloadResult = await indexHandlers.getAssignedIssuesHandler(
    null,
    {},
    { requestJira: mockRequestJira }
  );
  assert.equal(nullPayloadResult.ok, true);
  assert.equal(bodies[1].maxResults, 50);

  const pagedResult = await indexHandlers.getAssignedIssuesHandler(
    { maxResults: 10, nextPageToken: 'page-2' },
    {},
    { requestJira: mockRequestJira }
  );
  assert.equal(pagedResult.ok, true);
  assert.equal(bodies[2].maxResults, 10);
  assert.equal(bodies[2].nextPageToken, 'page-2');
});

test('getIssueContextHandler validates missing issueKey and caches permitted reads', async () => {
  const store = createMemoryKvs();
  let called = false;

  const missingResult = await indexHandlers.getIssueContextHandler(
    {},
    {},
    {
      kvs: store,
      requestJira: async () => {
        called = true;
        throw new Error('Should not be called');
      },
    }
  );
  assert.equal(missingResult.ok, false);
  assert.equal(missingResult.error.code, 'VALIDATION_ERROR');
  assert.equal(called, false);

  const calls = [];
  const mockRequestJira = async (jiraRoute) => {
    calls.push(jiraRoute.value);
    if (jiraRoute.value.includes('/comment')) {
      return createMockResponse({
        ok: true,
        status: 200,
        body: { startAt: 5, maxResults: 10, total: 5, comments: [] },
      });
    }
    return createMockResponse({
      ok: true,
      status: 200,
      body: { key: 'DEV-12', fields: { summary: 'Handler wiring test' } },
    });
  };

  const result = await indexHandlers.getIssueContextHandler(
    { issueKey: 'dev-12', maxResults: 10, startAt: 5, forceRefresh: false },
    {},
    {
      kvs: store,
      nowMs: () => Date.parse('2026-12-21T18:00:00.000Z'),
      requestJira: mockRequestJira,
      getGitHubContext: async (issueKey) => ({
        issueKey,
        pullRequests: [
          {
            number: 7,
            title: 'Fix DEV-12',
            description: 'DEV-12 patch',
            repository: 'example/backend',
            owner: 'example',
            author: 'dev',
            url: 'https://github.com/example/backend/pull/7',
            status: 'open',
            state: 'open',
            merged: false,
            createdAt: '2026-12-20T00:00:00Z',
            updatedAt: '2026-12-21T00:00:00Z',
          },
        ],
        metadata: { partial: false, asOf: '2026-12-21T00:00:00.000Z' },
      }),
      getSlackDiscussions: async (issueKey) => ({
        ok: true,
        data: { issueKey, discussions: [] },
      }),
    }
  );

  assert.equal(result.ok, true);
  assert.equal(result.data.issue.key, 'DEV-12');
  assert.equal(result.data.relatedPullRequests.length, 1);
  assert.equal(result.data.metadata.partial, false);
  assert.equal(result.data.metadata.cache.stored, true);
  assert.equal(
    calls[0],
    '/rest/api/3/issue/DEV-12?fields=key'
  );
  assert.equal(
    calls[2],
    '/rest/api/3/issue/DEV-12/comment?startAt=5&maxResults=10&orderBy=created'
  );
});

test('getIssueContextHandler treats null/empty optional pagination fields as defaults', async () => {
  const store = createMemoryKvs();
  const calls = [];
  const mockRequestJira = async (jiraRoute) => {
    calls.push(jiraRoute.value);
    if (jiraRoute.value.includes('/comment')) {
      return createMockResponse({
        ok: true,
        status: 200,
        body: { startAt: 0, maxResults: 50, total: 0, comments: [] },
      });
    }
    return createMockResponse({
      ok: true,
      status: 200,
      body: { key: 'DEV-1', fields: { summary: 'Defaults test' } },
    });
  };

  const result = await indexHandlers.getIssueContextHandler(
    { issueKey: 'DEV-1', maxResults: null, startAt: '' },
    {},
    {
      kvs: store,
      nowMs: () => Date.parse('2026-12-21T18:00:00.000Z'),
      requestJira: mockRequestJira,
      getGitHubContext: async (issueKey) => ({
        issueKey,
        pullRequests: [],
        metadata: { partial: false, asOf: '2026-12-21T00:00:00.000Z' },
      }),
      getSlackDiscussions: async (issueKey) => ({
        ok: true,
        data: { issueKey, discussions: [] },
      }),
    }
  );

  assert.equal(result.ok, true);
  assert.equal(result.data.issue.key, 'DEV-1');
  assert.equal(
    calls[2],
    '/rest/api/3/issue/DEV-1/comment?startAt=0&maxResults=50&orderBy=created'
  );
});

test('getProjectIssuesHandler validates missing projectKey and forwards pagination', async () => {
  let called = false;
  const failingMock = async () => {
    called = true;
    throw new Error('Should not be called');
  };

  const missingResult = await indexHandlers.getProjectIssuesHandler(
    null,
    {},
    { requestJira: failingMock }
  );
  assert.equal(missingResult.ok, false);
  assert.equal(missingResult.error.code, 'VALIDATION_ERROR');
  assert.equal(called, false);

  let sentBody;
  const mockRequestJira = async (_jiraRoute, options) => {
    sentBody = JSON.parse(options.body);
    return createMockResponse({
      ok: true,
      status: 200,
      body: { issues: [], isLast: false, nextPageToken: 'tok-2' },
    });
  };

  const result = await indexHandlers.getProjectIssuesHandler(
    { projectKey: 'abc', maxResults: 15, nextPageToken: 'tok-1' },
    {},
    { requestJira: mockRequestJira }
  );

  assert.equal(result.ok, true);
  assert.equal(result.data.projectKey, 'ABC');
  assert.equal(sentBody.jql, 'project = "ABC" ORDER BY updated DESC');
  assert.equal(sentBody.maxResults, 15);
  assert.equal(sentBody.nextPageToken, 'tok-1');
});

test('getRelatedPullRequestsHandler enforces Jira permission check and returns structured errors', async () => {
  let githubCalled = false;
  const denied = await indexHandlers.getRelatedPullRequestsHandler(
    { issueKey: 'ABC-104' },
    {},
    {
      checkIssueAccess: async () => ({
        ok: false,
        error: { code: 'FORBIDDEN', status: 403, message: 'No access.' },
      }),
      getGitHubContext: async () => {
        githubCalled = true;
        return { issueKey: 'ABC-104', pullRequests: [], metadata: { partial: false } };
      },
    }
  );
  assert.equal(githubCalled, false);
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'FORBIDDEN');

  const badInput = await indexHandlers.getRelatedPullRequestsHandler(
    { issueKey: 'ABC-104', perPage: 500 },
    {},
    {
      checkIssueAccess: async () => ({ ok: true, data: { key: 'ABC-104' } }),
      getGitHubContext: async () => {
        throw new GitHubIntegrationError({
          code: 'VALIDATION_ERROR',
          status: 400,
          message: 'perPage must be an integer between 1 and 100.',
        });
      },
    }
  );
  assert.equal(badInput.ok, false);
  assert.equal(badInput.error.code, 'VALIDATION_ERROR');

  let receivedOptions;
  const okResult = await indexHandlers.getRelatedPullRequestsHandler(
    { issueKey: 'abc-104', perPage: 20 },
    {},
    {
      checkIssueAccess: async () => ({ ok: true, data: { key: 'ABC-104' } }),
      getGitHubContext: async (issueKey, options) => {
        receivedOptions = options;
        return { issueKey, pullRequests: [], metadata: { partial: false, asOf: '2026-12-21T18:00:00.000Z' } };
      },
    }
  );
  assert.deepEqual(receivedOptions, { perPage: 20 });
  assert.equal(okResult.ok, true);
  assert.equal(okResult.data.issueKey, 'ABC-104');
});

test('getSlackDiscussionsHandler enforces Jira permission check and forwards pagination', async () => {
  let slackCalled = false;
  const denied = await indexHandlers.getSlackDiscussionsHandler(
    { issueKey: 'ABC-104' },
    {},
    {
      checkIssueAccess: async () => ({
        ok: false,
        error: { code: 'NOT_FOUND', status: 404, message: 'Issue not found.' },
      }),
      getSlackDiscussions: async () => {
        slackCalled = true;
        return { ok: true, data: { discussions: [] } };
      },
    }
  );
  assert.equal(slackCalled, false);
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'NOT_FOUND');

  let receivedOptions;
  const okResult = await indexHandlers.getSlackDiscussionsHandler(
    { issueKey: 'abc-104', count: 10, page: 2 },
    {},
    {
      checkIssueAccess: async () => ({ ok: true, data: { key: 'ABC-104' } }),
      getSlackDiscussions: async (issueKey, options) => {
        receivedOptions = options;
        return { ok: true, data: { issueKey, discussions: [] } };
      },
    }
  );
  assert.deepEqual(receivedOptions, { count: 10, page: 2 });
  assert.equal(okResult.ok, true);
  assert.equal(okResult.data.issueKey, 'ABC-104');
});

test('addComment posts the comment and reports the new comment id', async () => {
  const calls = [];
  const requestJira = async (_jiraRoute, options) => {
    calls.push(options);
    return createMockResponse({ ok: true, status: 201, body: { id: '10042' } });
  };

  const result = await indexHandlers.addComment(
    { issueId: 'abc-1', comment: ' Deploying at 5pm ' },
    {},
    { requestJira }
  );

  assert.deepEqual(result, { ok: true, data: { issueKey: 'ABC-1', commentId: '10042' } });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'POST');
  assert.equal(JSON.parse(calls[0].body).body.content[0].content[0].text, 'Deploying at 5pm');
});

test('addComment returns a structured error when Jira refuses the comment', async () => {
  const requestJira = async () => createMockResponse({ ok: false, status: 403, body: {} });

  const result = await indexHandlers.addComment(
    { issueId: 'ABC-1', comment: 'hello' },
    {},
    { requestJira }
  );

  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'FORBIDDEN');
});

test('addComment rejects a bad key or empty comment without calling Jira', async () => {
  let calls = 0;
  const requestJira = async () => {
    calls += 1;
    return createMockResponse({ ok: true, status: 201, body: { id: '1' } });
  };

  for (const payload of [
    { issueId: 'not a key', comment: 'hello' },
    { issueId: 'ABC-1', comment: '   ' },
    { issueId: 'ABC-1' },
  ]) {
    const result = await indexHandlers.addComment(payload, {}, { requestJira });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'VALIDATION_ERROR');
  }
  assert.equal(calls, 0);
});
