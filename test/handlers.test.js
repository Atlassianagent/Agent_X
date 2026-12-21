import test from 'node:test';
import assert from 'node:assert/strict';
import * as indexHandlers from '../src/index.js';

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

test('src/index.js exports all existing and new Forge function handlers', () => {
  for (const name of [
    'fetchComments',
    'addComment',
    'getAssignedIssuesHandler',
    'getIssueContextHandler',
    'getProjectIssuesHandler',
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

test('getIssueContextHandler validates missing issueKey and forwards valid inputs', async () => {
  let called = false;
  const failingMock = async () => {
    called = true;
    throw new Error('Should not be called');
  };

  const missingResult = await indexHandlers.getIssueContextHandler(
    {},
    {},
    { requestJira: failingMock }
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
    { issueKey: 'dev-12', maxResults: 10, startAt: 5 },
    {},
    {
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
    }
  );

  assert.equal(result.ok, true);
  assert.equal(result.data.issueKey, 'DEV-12');
  assert.equal(result.data.jira.issue.key, 'DEV-12');
  assert.equal(result.data.github.pullRequests.length, 1);
  assert.equal(result.data.metadata.partial, false);
  assert.deepEqual(result.data.sources.github.urls, [
    'https://github.com/example/backend/pull/7',
  ]);
  assert.equal(
    calls[1],
    '/rest/api/3/issue/DEV-12/comment?startAt=5&maxResults=10&orderBy=created'
  );
});

test('getIssueContextHandler treats null/empty optional pagination fields as defaults', async () => {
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
      requestJira: mockRequestJira,
      getGitHubContext: async (issueKey) => ({
        issueKey,
        pullRequests: [],
        metadata: { partial: false, asOf: '2026-12-21T00:00:00.000Z' },
      }),
    }
  );

  assert.equal(result.ok, true);
  assert.equal(result.data.jira.issue.key, 'DEV-1');
  assert.deepEqual(result.data.github.pullRequests, []);
  assert.equal(
    calls[1],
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
