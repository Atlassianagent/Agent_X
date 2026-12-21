import test from 'node:test';
import assert from 'node:assert/strict';
import { getProjectIssues } from '../src/jira/issues.js';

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

test('getProjectIssues returns mapped project issues, JQL, fields, and default pagination', async () => {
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
            key: 'ABC-10',
            fields: {
              summary: 'Implement project issue listing',
              status: { name: 'In Review' },
              priority: { name: 'Medium' },
              assignee: { accountId: 'acc-1', displayName: 'Ada Lovelace' },
            },
          },
          {
            key: 'ABC-11',
            fields: {
              summary: 'Unassigned backlog task',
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

  const result = await getProjectIssues(' abc ', {}, { requestJira: mockRequestJira });

  assert.equal(capturedRoute.value, '/rest/api/3/search/jql');
  assert.equal(capturedOptions.method, 'POST');

  const requestBody = JSON.parse(capturedOptions.body);
  assert.equal(requestBody.jql, 'project = "ABC" ORDER BY updated DESC');
  assert.deepEqual(requestBody.fields, ['summary', 'status', 'priority', 'assignee']);
  assert.equal(requestBody.maxResults, 50);
  assert.equal('nextPageToken' in requestBody, false);

  assert.deepEqual(result, {
    ok: true,
    data: {
      projectKey: 'ABC',
      issues: [
        {
          key: 'ABC-10',
          summary: 'Implement project issue listing',
          status: 'In Review',
          priority: 'Medium',
          assignee: { accountId: 'acc-1', displayName: 'Ada Lovelace' },
        },
        {
          key: 'ABC-11',
          summary: 'Unassigned backlog task',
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

test('getProjectIssues forwards maxResults and trimmed nextPageToken', async () => {
  let sentBody;

  const mockRequestJira = async (_jiraRoute, options) => {
    sentBody = JSON.parse(options.body);
    return createMockResponse({
      ok: true,
      status: 200,
      body: {
        issues: [],
        isLast: false,
        nextPageToken: 'next-page-token-3',
      },
    });
  };

  const result = await getProjectIssues(
    'CORE_2',
    { maxResults: 20, nextPageToken: '  next-page-token-2  ' },
    { requestJira: mockRequestJira }
  );

  assert.equal(sentBody.jql, 'project = "CORE_2" ORDER BY updated DESC');
  assert.equal(sentBody.maxResults, 20);
  assert.equal(sentBody.nextPageToken, 'next-page-token-2');
  assert.deepEqual(result, {
    ok: true,
    data: {
      projectKey: 'CORE_2',
      issues: [],
      pagination: {
        maxResults: 20,
        isLast: false,
        nextPageToken: 'next-page-token-3',
      },
    },
  });
});

test('getProjectIssues rejects invalid project keys without calling Jira', async () => {
  let called = false;
  const mockRequestJira = async () => {
    called = true;
    throw new Error('Should not be called');
  };

  for (const badKey of ['', '   ', '123', 'ABC-1', 'AB CD', 'ABC" OR 1=1', null, undefined]) {
    const result = await getProjectIssues(badKey, {}, { requestJira: mockRequestJira });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'VALIDATION_ERROR');
    assert.equal(result.error.status, 400);
  }

  assert.equal(called, false);
});

test('getProjectIssues rejects invalid pagination without calling Jira', async () => {
  let called = false;
  const mockRequestJira = async () => {
    called = true;
    throw new Error('Should not be called');
  };

  for (const badOptions of [{ maxResults: 0 }, { maxResults: 101 }, { nextPageToken: '   ' }]) {
    const result = await getProjectIssues('ABC', badOptions, { requestJira: mockRequestJira });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'VALIDATION_ERROR');
    assert.equal(result.error.status, 400);
  }

  assert.equal(called, false);
});

for (const [status, expectedCode] of [
  [401, 'UNAUTHORIZED'],
  [403, 'FORBIDDEN'],
  [404, 'NOT_FOUND'],
]) {
  test(`getProjectIssues maps HTTP ${status} to ${expectedCode}`, async () => {
    const mockRequestJira = async () =>
      createMockResponse({
        ok: false,
        status,
        body: { errorMessages: ['Simulated error'] },
      });

    const result = await getProjectIssues('ABC', {}, { requestJira: mockRequestJira });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, expectedCode);
    assert.equal(result.error.status, status);
  });
}

test('getProjectIssues returns RATE_LIMITED after exhausting 429 retries', async () => {
  let attempts = 0;

  const mockRequestJira = async () => {
    attempts += 1;
    return createMockResponse({
      ok: false,
      status: 429,
      body: '',
    });
  };

  const result = await getProjectIssues(
    'ABC',
    {},
    {
      requestJira: mockRequestJira,
      sleep: async () => {},
    }
  );

  assert.equal(attempts, 3);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'RATE_LIMITED');
  assert.equal(result.error.status, 429);
});
