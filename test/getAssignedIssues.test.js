import test from 'node:test';
import assert from 'node:assert/strict';
import { getAssignedIssues } from '../src/jira/issues.js';

function createMockResponse({ ok, status, body, headers = {} }) {
  return {
    ok,
    status,
    headers: {
      get(name) {
        const match = Object.keys(headers).find(
          (key) => key.toLowerCase() === name.toLowerCase()
        );
        return match ? headers[match] : null;
      },
    },
    async json() {
      return body;
    },
    async text() {
      return typeof body === 'string' ? body : JSON.stringify(body);
    },
  };
}

test('getAssignedIssues returns mapped issues and default pagination', async () => {
  let capturedRoute;
  let capturedOptions;

  const mockRequestJira = async (jiraRoute, options) => {
    capturedRoute = jiraRoute;
    capturedOptions = options;
    return createMockResponse({
      ok: true,
      status: 200,
      body: {
        issues: [
          {
            key: 'DEV-1',
            fields: {
              summary: 'Build Jira integration',
              status: { name: 'In Progress' },
              priority: { name: 'High' },
              assignee: { accountId: 'acc-1', displayName: 'Ada Lovelace' },
            },
          },
          {
            key: 'DEV-2',
            fields: {
              summary: 'Handle missing fields safely',
              status: { name: 'To Do' },
              priority: null,
              assignee: null,
            },
          },
        ],
        isLast: true,
      },
    });
  };

  const result = await getAssignedIssues({}, { requestJira: mockRequestJira });

  assert.equal(capturedRoute.value, '/rest/api/3/search/jql');
  assert.equal(capturedOptions.method, 'POST');

  const requestBody = JSON.parse(capturedOptions.body);
  assert.equal(requestBody.jql, 'assignee = currentUser() ORDER BY updated DESC');
  assert.deepEqual(requestBody.fields, ['summary', 'status', 'priority', 'assignee']);
  assert.equal(requestBody.maxResults, 50);
  assert.equal('nextPageToken' in requestBody, false);

  assert.deepEqual(result, {
    ok: true,
    data: {
      issues: [
        {
          key: 'DEV-1',
          summary: 'Build Jira integration',
          status: 'In Progress',
          priority: 'High',
          assignee: { accountId: 'acc-1', displayName: 'Ada Lovelace' },
        },
        {
          key: 'DEV-2',
          summary: 'Handle missing fields safely',
          status: 'To Do',
          priority: null,
          assignee: null,
        },
      ],
      pagination: {
        maxResults: 50,
        isLast: true,
        nextPageToken: null,
      },
    },
  });
});

test('getAssignedIssues forwards maxResults and nextPageToken', async () => {
  let sentBody;

  const mockRequestJira = async (_jiraRoute, options) => {
    sentBody = JSON.parse(options.body);
    return createMockResponse({
      ok: true,
      status: 200,
      body: {
        issues: [],
        isLast: false,
        nextPageToken: 'token-page-3',
      },
    });
  };

  const result = await getAssignedIssues(
    { maxResults: 25, nextPageToken: '  token-page-2  ' },
    { requestJira: mockRequestJira }
  );

  assert.equal(sentBody.maxResults, 25);
  assert.equal(sentBody.nextPageToken, 'token-page-2');
  assert.deepEqual(result, {
    ok: true,
    data: {
      issues: [],
      pagination: {
        maxResults: 25,
        isLast: false,
        nextPageToken: 'token-page-3',
      },
    },
  });
});

test('getAssignedIssues rejects invalid pagination without calling Jira', async () => {
  let called = false;
  const mockRequestJira = async () => {
    called = true;
    throw new Error('Should not be called');
  };

  const badMax = await getAssignedIssues({ maxResults: 0 }, { requestJira: mockRequestJira });
  assert.equal(badMax.ok, false);
  assert.equal(badMax.error.code, 'VALIDATION_ERROR');
  assert.equal(badMax.error.status, 400);

  const tooHighMax = await getAssignedIssues(
    { maxResults: 101 },
    { requestJira: mockRequestJira }
  );
  assert.equal(tooHighMax.ok, false);
  assert.equal(tooHighMax.error.code, 'VALIDATION_ERROR');

  const badToken = await getAssignedIssues(
    { nextPageToken: '   ' },
    { requestJira: mockRequestJira }
  );
  assert.equal(badToken.ok, false);
  assert.equal(badToken.error.code, 'VALIDATION_ERROR');

  assert.equal(called, false);
});

for (const [status, expectedCode] of [
  [401, 'UNAUTHORIZED'],
  [403, 'FORBIDDEN'],
  [404, 'NOT_FOUND'],
]) {
  test(`getAssignedIssues maps HTTP ${status} to ${expectedCode}`, async () => {
    const mockRequestJira = async () =>
      createMockResponse({
        ok: false,
        status,
        body: { errorMessages: ['Simulated error'] },
      });

    const result = await getAssignedIssues({}, { requestJira: mockRequestJira });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, expectedCode);
    assert.equal(result.error.status, status);
  });
}

test('getAssignedIssues retries on 429 using Retry-After and succeeds', async () => {
  let attempts = 0;
  const delays = [];

  const mockRequestJira = async () => {
    attempts += 1;
    if (attempts === 1) {
      return createMockResponse({
        ok: false,
        status: 429,
        body: '',
        headers: { 'Retry-After': '2' },
      });
    }
    return createMockResponse({
      ok: true,
      status: 200,
      body: { issues: [], isLast: true },
    });
  };

  const result = await getAssignedIssues(
    {},
    {
      requestJira: mockRequestJira,
      sleep: async (ms) => {
        delays.push(ms);
      },
    }
  );

  assert.equal(result.ok, true);
  assert.equal(attempts, 2);
  assert.deepEqual(delays, [2000]);
});

test('getAssignedIssues returns RATE_LIMITED immediately when Retry-After exceeds cap', async () => {
  let attempts = 0;

  const mockRequestJira = async () => {
    attempts += 1;
    return createMockResponse({
      ok: false,
      status: 429,
      body: '',
      headers: { 'Retry-After': '30' },
    });
  };

  const result = await getAssignedIssues(
    {},
    {
      requestJira: mockRequestJira,
      sleep: async () => {
        throw new Error('Should not sleep when Retry-After exceeds cap');
      },
    }
  );

  assert.equal(attempts, 1);
  assert.deepEqual(result, {
    ok: false,
    error: {
      code: 'RATE_LIMITED',
      status: 429,
      message: 'Jira API rate limit exceeded. Please try again shortly.',
      retryAfter: 30,
    },
  });
});

test('getAssignedIssues returns RATE_LIMITED after exhausting retries', async () => {
  let attempts = 0;
  const delays = [];

  const mockRequestJira = async () => {
    attempts += 1;
    return createMockResponse({
      ok: false,
      status: 429,
      body: '',
    });
  };

  const result = await getAssignedIssues(
    {},
    {
      requestJira: mockRequestJira,
      sleep: async (ms) => {
        delays.push(ms);
      },
    }
  );

  assert.equal(attempts, 3);
  assert.deepEqual(delays, [500, 1000]);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'RATE_LIMITED');
  assert.equal(result.error.status, 429);
});
