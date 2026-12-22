import test from 'node:test';
import assert from 'node:assert/strict';
import { getSlackDiscussions } from '../src/slack/discussions.js';
import { detectDiscussionSignals, formatSlackTimestamp } from '../src/slack/mappers.js';

const FIXED_AS_OF = '2026-12-21T18:30:00.000Z';

function createMockResponse({ ok = true, status = 200, body, headers = {} }) {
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
  };
}

test('getSlackDiscussions returns mapped messages, permalinks, pagination, and signals', async () => {
  let capturedUrl;
  let capturedHeaders;

  const mockFetch = async (url, options) => {
    capturedUrl = url;
    capturedHeaders = options.headers;

    return createMockResponse({
      body: {
        ok: true,
        query: '"ABC-104"',
        messages: {
          total: 3,
          pagination: {
            total_count: 3,
            page: 1,
            per_page: 2,
            page_count: 2,
          },
          matches: [
            {
              user: 'U001',
              username: 'ada',
              ts: '1766318400.000000',
              text: 'ABC-104: Decided to use JWT middleware for the auth endpoint.',
              channel: { id: 'C001', name: 'backend-dev', is_private: false },
              permalink: 'https://workspace.slack.com/archives/C001/p1766318400000000',
            },
            {
              user: 'U002',
              username: 'grace',
              ts: '1766318460.000000',
              text: 'ABC-104 is blocked waiting on schema migration. Should we split the PR?',
              channel: { id: 'C002', name: 'platform', is_private: true },
              permalink: 'https://workspace.slack.com/archives/C002/p1766318460000000',
            },
          ],
        },
      },
    });
  };

  const result = await getSlackDiscussions(
    ' abc-104 ',
    { count: 2, page: 1 },
    { fetch: mockFetch, token: 'xoxp-test-token', now: () => FIXED_AS_OF }
  );

  assert.equal(
    capturedUrl,
    'https://slack.com/api/search.messages?query=%22ABC-104%22&sort=timestamp&sort_dir=desc&count=2&page=1'
  );
  assert.equal(capturedHeaders.Authorization, 'Bearer xoxp-test-token');

  assert.deepEqual(result, {
    ok: true,
    data: {
      issueKey: 'ABC-104',
      discussions: [
        {
          ts: '1766318400.000000',
          timestamp: '2025-12-21T12:00:00.000Z',
          text: 'ABC-104: Decided to use JWT middleware for the auth endpoint.',
          author: { id: 'U001', username: 'ada' },
          channel: { id: 'C001', name: 'backend-dev', isPrivate: false },
          permalink: 'https://workspace.slack.com/archives/C001/p1766318400000000',
          signals: ['technical_decision', 'implementation_discussion'],
        },
        {
          ts: '1766318460.000000',
          timestamp: '2025-12-21T12:01:00.000Z',
          text: 'ABC-104 is blocked waiting on schema migration. Should we split the PR?',
          author: { id: 'U002', username: 'grace' },
          channel: { id: 'C002', name: 'platform', isPrivate: true },
          permalink: 'https://workspace.slack.com/archives/C002/p1766318460000000',
          signals: ['unresolved_question', 'blocker', 'implementation_discussion'],
        },
      ],
      pagination: {
        page: 1,
        count: 2,
        total: 3,
        pageCount: 2,
        hasMore: true,
      },
      summary: {
        total: 2,
        bySignal: {
          technical_decision: 1,
          unresolved_question: 1,
          blocker: 1,
          implementation_discussion: 2,
        },
      },
      metadata: {
        asOf: FIXED_AS_OF,
      },
    },
  });
});

test('getSlackDiscussions returns empty array when no messages match', async () => {
  const result = await getSlackDiscussions(
    'ABC-999',
    {},
    {
      token: 'xoxp-test-token',
      now: () => FIXED_AS_OF,
      fetch: async () =>
        createMockResponse({
          body: {
            ok: true,
            messages: {
              total: 0,
              pagination: { total_count: 0, page: 1, per_page: 20, page_count: 0 },
              matches: [],
            },
          },
        }),
    }
  );

  assert.deepEqual(result, {
    ok: true,
    data: {
      issueKey: 'ABC-999',
      discussions: [],
      pagination: {
        page: 1,
        count: 20,
        total: 0,
        pageCount: 0,
        hasMore: false,
      },
      summary: {
        total: 0,
        bySignal: {
          technical_decision: 0,
          unresolved_question: 0,
          blocker: 0,
          implementation_discussion: 0,
        },
      },
      metadata: {
        asOf: FIXED_AS_OF,
      },
    },
  });
});

test('getSlackDiscussions validates issueKey, count, and page without calling Slack', async () => {
  let called = false;
  const mockFetch = async () => {
    called = true;
    throw new Error('Should not be called');
  };

  for (const [key, opts] of [
    ['invalid', {}],
    ['', {}],
    ['ABC-1', { count: 0 }],
    ['ABC-1', { count: 101 }],
    ['ABC-1', { page: 0 }],
  ]) {
    const result = await getSlackDiscussions(key, opts, {
      token: 'xoxp-test-token',
      fetch: mockFetch,
    });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'VALIDATION_ERROR');
    assert.equal(result.error.status, 400);
  }

  assert.equal(called, false);
});

test('getSlackDiscussions reports missing SLACK_TOKEN without calling Slack', async () => {
  let called = false;
  const result = await getSlackDiscussions(
    'ABC-104',
    {},
    {
      token: '',
      fetch: async () => {
        called = true;
        throw new Error('Should not be called');
      },
    }
  );

  assert.equal(called, false);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'MISSING_TOKEN');
  assert.equal(result.error.status, 500);
});

test('getSlackDiscussions maps Slack missing_scope, bot token, and invalid_auth errors', async () => {
  const missingScope = await getSlackDiscussions(
    'ABC-104',
    {},
    {
      token: 'xoxp-test-token',
      fetch: async () =>
        createMockResponse({
          body: {
            ok: false,
            error: 'missing_scope',
            needed: 'search:read',
            provided: 'channels:read',
          },
        }),
    }
  );
  assert.deepEqual(missingScope, {
    ok: false,
    error: {
      code: 'FORBIDDEN',
      status: 403,
      message: 'Slack token is missing required scope: search:read.',
      slackError: 'missing_scope',
      needed: 'search:read',
    },
  });

  const botToken = await getSlackDiscussions(
    'ABC-104',
    {},
    {
      token: 'xoxb-bot-token',
      fetch: async () =>
        createMockResponse({
          body: { ok: false, error: 'not_allowed_token_type' },
        }),
    }
  );
  assert.equal(botToken.ok, false);
  assert.equal(botToken.error.code, 'FORBIDDEN');
  assert.equal(botToken.error.slackError, 'not_allowed_token_type');

  const badAuth = await getSlackDiscussions(
    'ABC-104',
    {},
    {
      token: 'xoxp-bad',
      fetch: async () =>
        createMockResponse({
          body: { ok: false, error: 'invalid_auth' },
        }),
    }
  );
  assert.equal(badAuth.ok, false);
  assert.equal(badAuth.error.code, 'UNAUTHORIZED');
  assert.equal(badAuth.error.status, 401);
});

test('getSlackDiscussions retries on HTTP 429 and handles Slack ratelimited errors', async () => {
  let attempts = 0;
  const delays = [];

  const recovered = await getSlackDiscussions(
    'ABC-104',
    {},
    {
      token: 'xoxp-test-token',
      sleep: async (ms) => delays.push(ms),
      fetch: async () => {
        attempts += 1;
        if (attempts === 1) {
          return createMockResponse({
            ok: false,
            status: 429,
            body: { ok: false, error: 'ratelimited' },
            headers: { 'retry-after': '1' },
          });
        }
        return createMockResponse({
          body: { ok: true, messages: { total: 0, matches: [] } },
        });
      },
    }
  );

  assert.equal(recovered.ok, true);
  assert.equal(attempts, 2);
  assert.deepEqual(delays, [1000]);

  let exhaustedAttempts = 0;
  const failed = await getSlackDiscussions(
    'ABC-104',
    {},
    {
      token: 'xoxp-test-token',
      sleep: async () => {},
      fetch: async () => {
        exhaustedAttempts += 1;
        return createMockResponse({
          body: { ok: false, error: 'ratelimited' },
        });
      },
    }
  );

  assert.equal(exhaustedAttempts, 3);
  assert.equal(failed.ok, false);
  assert.equal(failed.error.code, 'RATE_LIMITED');
  assert.equal(failed.error.status, 429);
});

test('getSlackDiscussions handles generic Slack API and network errors', async () => {
  const apiError = await getSlackDiscussions(
    'ABC-104',
    {},
    {
      token: 'xoxp-test-token',
      fetch: async () =>
        createMockResponse({
          body: { ok: false, error: 'internal_error' },
        }),
    }
  );
  assert.equal(apiError.ok, false);
  assert.equal(apiError.error.code, 'SLACK_API_ERROR');
  assert.equal(apiError.error.slackError, 'internal_error');

  const networkError = await getSlackDiscussions(
    'ABC-104',
    {},
    {
      token: 'xoxp-test-token',
      fetch: async () => {
        throw new Error('ECONNRESET');
      },
    }
  );
  assert.equal(networkError.ok, false);
  assert.equal(networkError.error.code, 'NETWORK_ERROR');
  assert.equal(networkError.error.status, 500);
});

test('detectDiscussionSignals and formatSlackTimestamp handle edge cases', () => {
  assert.deepEqual(detectDiscussionSignals(''), []);
  assert.deepEqual(detectDiscussionSignals('Thanks everyone!'), []);
  assert.deepEqual(detectDiscussionSignals('We decided to postpone this?'), [
    'technical_decision',
    'unresolved_question',
  ]);
  assert.equal(formatSlackTimestamp('invalid'), null);
  assert.equal(formatSlackTimestamp(null), null);
});
