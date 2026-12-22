import test from 'node:test';
import assert from 'node:assert/strict';
import { getIssueContext } from '../src/jira/issues.js';
import { extractAdfText } from '../src/jira/mappers.js';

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

const sampleDescriptionAdf = {
  type: 'doc',
  version: 1,
  content: [
    {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'Bug Summary' }],
    },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Login fails for ' },
        { type: 'mention', attrs: { text: '@Ada' } },
        { type: 'text', text: ' when clicking submit.' },
      ],
    },
  ],
};

const sampleCommentAdf = {
  type: 'doc',
  version: 1,
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Reproduced on staging.' }],
    },
  ],
};

test('getIssueContext returns structured issue details, comments, and default pagination', async () => {
  const calls = [];

  const mockRequestJira = async (jiraRoute, options) => {
    calls.push({ url: jiraRoute.value, method: options.method });

    if (jiraRoute.value.includes('/comment')) {
      return createMockResponse({
        ok: true,
        status: 200,
        body: {
          startAt: 0,
          maxResults: 50,
          total: 1,
          comments: [
            {
              id: '1001',
              author: { accountId: 'acc-2', displayName: 'Grace Hopper' },
              body: sampleCommentAdf,
              created: '2026-12-20T10:00:00.000+0000',
              updated: '2026-12-20T10:05:00.000+0000',
            },
          ],
        },
      });
    }

    return createMockResponse({
      ok: true,
      status: 200,
      body: {
        key: 'DEV-42',
        fields: {
          summary: 'Fix login redirect loop',
          description: sampleDescriptionAdf,
          status: { name: 'In Progress' },
          priority: { name: 'High' },
          assignee: { accountId: 'acc-1', displayName: 'Ada Lovelace' },
          reporter: { accountId: 'acc-2', displayName: 'Grace Hopper' },
          project: { id: '10000', key: 'DEV', name: 'Developer Platform' },
          issuetype: { name: 'Bug' },
          created: '2026-12-19T08:00:00.000+0000',
          updated: '2026-12-20T12:00:00.000+0000',
        },
      },
    });
  };

  const result = await getIssueContext(' dev-42 ', {}, { requestJira: mockRequestJira });

  assert.deepEqual(calls, [
    {
      url: '/rest/api/3/issue/DEV-42?fields=summary,description,status,priority,assignee,reporter,project,issuetype,created,updated',
      method: 'GET',
    },
    {
      url: '/rest/api/3/issue/DEV-42/comment?startAt=0&maxResults=50&orderBy=created',
      method: 'GET',
    },
  ]);

  assert.deepEqual(result, {
    ok: true,
    data: {
      issue: {
        key: 'DEV-42',
        summary: 'Fix login redirect loop',
        description: {
          text: 'Bug Summary\nLogin fails for @Ada when clicking submit.',
          raw: sampleDescriptionAdf,
        },
        status: 'In Progress',
        statusCategory: null,
        priority: 'High',
        assignee: { accountId: 'acc-1', displayName: 'Ada Lovelace' },
        reporter: { accountId: 'acc-2', displayName: 'Grace Hopper' },
        project: { id: '10000', key: 'DEV', name: 'Developer Platform' },
        issueType: 'Bug',
        created: '2026-12-19T08:00:00.000+0000',
        updated: '2026-12-20T12:00:00.000+0000',
      },
      comments: [
        {
          id: '1001',
          author: { accountId: 'acc-2', displayName: 'Grace Hopper' },
          body: {
            text: 'Reproduced on staging.',
            raw: sampleCommentAdf,
          },
          created: '2026-12-20T10:00:00.000+0000',
          updated: '2026-12-20T10:05:00.000+0000',
        },
      ],
      pagination: {
        maxResults: 50,
        startAt: 0,
        total: 1,
        isLast: true,
      },
    },
  });
});

test('getIssueContext forwards comment pagination and computes isLast accurately', async () => {
  const calls = [];

  const mockRequestJira = async (jiraRoute) => {
    calls.push(jiraRoute.value);

    if (jiraRoute.value.includes('/comment')) {
      return createMockResponse({
        ok: true,
        status: 200,
        body: {
          startAt: 2,
          maxResults: 2,
          total: 5,
          comments: [
            { id: 'c3', author: null, body: sampleCommentAdf, created: null, updated: null },
            { id: 'c4', author: null, body: sampleCommentAdf, created: null, updated: null },
          ],
        },
      });
    }

    return createMockResponse({
      ok: true,
      status: 200,
      body: { key: 'DEV-7', fields: { summary: 'Paginated comments' } },
    });
  };

  const result = await getIssueContext(
    'DEV-7',
    { startAt: 2, maxResults: 2 },
    { requestJira: mockRequestJira }
  );

  assert.equal(
    calls[1],
    '/rest/api/3/issue/DEV-7/comment?startAt=2&maxResults=2&orderBy=created'
  );
  assert.equal(result.ok, true);
  assert.equal(result.data.comments.length, 2);
  assert.deepEqual(result.data.pagination, {
    maxResults: 2,
    startAt: 2,
    total: 5,
    isLast: false,
  });
});

test('getIssueContext handles missing description, optional fields, and missing comments', async () => {
  const mockRequestJira = async (jiraRoute) => {
    if (jiraRoute.value.includes('/comment')) {
      return createMockResponse({
        ok: true,
        status: 200,
        body: {},
      });
    }

    return createMockResponse({
      ok: true,
      status: 200,
      body: {
        key: 'DEV-9',
        fields: {
          summary: 'Minimal issue',
          description: null,
        },
      },
    });
  };

  const result = await getIssueContext('DEV-9', {}, { requestJira: mockRequestJira });

  assert.deepEqual(result, {
    ok: true,
    data: {
      issue: {
        key: 'DEV-9',
        summary: 'Minimal issue',
        description: { text: '', raw: null },
        status: null,
        statusCategory: null,
        priority: null,
        assignee: null,
        reporter: null,
        project: null,
        issueType: null,
        created: null,
        updated: null,
      },
      comments: [],
      pagination: {
        maxResults: 50,
        startAt: 0,
        total: 0,
        isLast: true,
      },
    },
  });
});

test('extractAdfText converts nested ADF nodes into readable plain text', () => {
  const adf = {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Line 1' },
          { type: 'hardBreak' },
          { type: 'text', text: 'Line 2 ' },
          { type: 'emoji', attrs: { shortName: ':rocket:' } },
          { type: 'text', text: ' ' },
          { type: 'inlineCard', attrs: { url: 'https://example.com/pr/1' } },
        ],
      },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'First item' }] }],
          },
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Second item' }] }],
          },
        ],
      },
      {
        type: 'codeBlock',
        content: [{ type: 'text', text: 'const ok = true;' }],
      },
      {
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [
              {
                type: 'tableCell',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Key' }] }],
              },
              {
                type: 'tableCell',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Value' }] }],
              },
            ],
          },
        ],
      },
    ],
  };

  assert.equal(
    extractAdfText(adf),
    [
      'Line 1',
      'Line 2 :rocket: https://example.com/pr/1',
      'First item',
      'Second item',
      'const ok = true;',
      'Key | Value',
    ].join('\n')
  );
  assert.equal(extractAdfText(null), '');
  assert.equal(extractAdfText('Plain fallback'), 'Plain fallback');
});

test('getIssueContext rejects invalid issue keys without calling Jira', async () => {
  let called = false;
  const mockRequestJira = async () => {
    called = true;
    throw new Error('Should not be called');
  };

  for (const badKey of ['', '   ', 'DEV', '123-1', 'DEV-ABC', 'DEV-1; DROP', null, undefined]) {
    const result = await getIssueContext(badKey, {}, { requestJira: mockRequestJira });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'VALIDATION_ERROR');
    assert.equal(result.error.status, 400);
  }

  assert.equal(called, false);
});

test('getIssueContext rejects invalid comment pagination without calling Jira', async () => {
  let called = false;
  const mockRequestJira = async () => {
    called = true;
    throw new Error('Should not be called');
  };

  for (const badOptions of [{ startAt: -1 }, { startAt: 1.5 }, { maxResults: 0 }, { maxResults: 101 }]) {
    const result = await getIssueContext('DEV-1', badOptions, { requestJira: mockRequestJira });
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
  test(`getIssueContext maps HTTP ${status} on issue lookup to ${expectedCode} without fetching comments`, async () => {
    let calls = 0;
    const mockRequestJira = async () => {
      calls += 1;
      return createMockResponse({
        ok: false,
        status,
        body: { errorMessages: ['Simulated error'] },
      });
    };

    const result = await getIssueContext('DEV-404', {}, { requestJira: mockRequestJira });
    assert.equal(calls, 1);
    assert.equal(result.ok, false);
    assert.equal(result.error.code, expectedCode);
    assert.equal(result.error.status, status);
  });
}

test('getIssueContext maps HTTP 429 on comments fetch after retries', async () => {
  let commentAttempts = 0;

  const mockRequestJira = async (jiraRoute) => {
    if (jiraRoute.value.includes('/comment')) {
      commentAttempts += 1;
      return createMockResponse({
        ok: false,
        status: 429,
        body: '',
      });
    }

    return createMockResponse({
      ok: true,
      status: 200,
      body: { key: 'DEV-429', fields: { summary: 'Rate limited comments' } },
    });
  };

  const result = await getIssueContext(
    'DEV-429',
    {},
    {
      requestJira: mockRequestJira,
      sleep: async () => {},
    }
  );

  assert.equal(commentAttempts, 3);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'RATE_LIMITED');
  assert.equal(result.error.status, 429);
});
