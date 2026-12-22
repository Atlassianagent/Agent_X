import test from 'node:test';
import assert from 'node:assert/strict';
import { getGitHubContext } from '../src/github/context.js';
import { GitHubIntegrationError } from '../src/github/client.js';

process.env.GITHUB_ORG = 'acme';

const FIXED_TIMESTAMP = '2026-12-21T18:00:00.000Z';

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

test('getGitHubContext normalizes open, closed, and merged PRs and preserves URLs', async () => {
  const samplePRs = [
    {
      number: 10,
      title: 'Open feature PR',
      description: 'ABC-104 Work in progress',
      repository: 'example/backend',
      owner: 'example',
      url: 'https://github.com/example/backend/pull/10',
      author: 'alice',
      state: 'open',
      merged: false,
      createdAt: '2026-12-19T10:00:00Z',
      updatedAt: '2026-12-20T10:00:00Z',
    },
    {
      number: 11,
      title: 'Closed unmerged PR',
      description: 'ABC-104 Abandoned spike',
      repository: 'example/backend',
      owner: 'example',
      url: 'https://github.com/example/backend/pull/11',
      author: 'bob',
      state: 'closed',
      merged: false,
      createdAt: '2026-12-18T10:00:00Z',
      updatedAt: '2026-12-19T12:00:00Z',
    },
    {
      number: 12,
      title: 'Merged implementation PR',
      description: 'ABC-104 Final implementation',
      repository: 'example/frontend',
      owner: 'example',
      url: 'https://github.com/example/frontend/pull/12',
      author: 'carol',
      state: 'closed',
      merged: true,
      createdAt: '2026-12-20T10:00:00Z',
      updatedAt: '2026-12-21T10:00:00Z',
    },
  ];

  let receivedKey;
  const result = await getGitHubContext(
    ' abc-104 ',
    {},
    {
      now: () => FIXED_TIMESTAMP,
      getRelatedPRs: async (key) => {
        receivedKey = key;
        return samplePRs;
      },
    }
  );

  assert.equal(receivedKey, 'ABC-104');
  assert.deepEqual(result, {
    issueKey: 'ABC-104',
    pullRequests: [
      { ...samplePRs[0], status: 'open' },
      { ...samplePRs[1], status: 'closed' },
      { ...samplePRs[2], status: 'merged' },
    ],
    metadata: {
      partial: false,
      asOf: FIXED_TIMESTAMP,
    },
  });
});

test('getGitHubContext returns empty pullRequests with partial false when no PRs match', async () => {
  const result = await getGitHubContext(
    'ABC-999',
    {},
    {
      now: () => FIXED_TIMESTAMP,
      getRelatedPRs: async () => [],
    }
  );

  assert.deepEqual(result, {
    issueKey: 'ABC-999',
    pullRequests: [],
    metadata: {
      partial: false,
      asOf: FIXED_TIMESTAMP,
    },
  });
});

test('getGitHubContext returns partial metadata on API failures', async () => {
  const result = await getGitHubContext(
    'ABC-104',
    {},
    {
      now: () => FIXED_TIMESTAMP,
      getRelatedPRs: async () => {
        throw new GitHubIntegrationError({
          code: 'RATE_LIMITED',
          status: 429,
          message: 'GitHub API rate limit exceeded. Please try again shortly.',
          retryAfter: 30,
        });
      },
    }
  );

  assert.deepEqual(result, {
    issueKey: 'ABC-104',
    pullRequests: [],
    metadata: {
      partial: true,
      asOf: FIXED_TIMESTAMP,
      error: {
        code: 'RATE_LIMITED',
        status: 429,
        message: 'GitHub API rate limit exceeded. Please try again shortly.',
        retryAfter: 30,
      },
    },
  });
});

test('getGitHubContext handles unexpected errors gracefully as partial context', async () => {
  const result = await getGitHubContext(
    'ABC-104',
    {},
    {
      now: () => FIXED_TIMESTAMP,
      getRelatedPRs: async () => {
        throw new Error('Unexpected failure');
      },
    }
  );

  assert.deepEqual(result, {
    issueKey: 'ABC-104',
    pullRequests: [],
    metadata: {
      partial: true,
      asOf: FIXED_TIMESTAMP,
      error: {
        code: 'GITHUB_ERROR',
        status: 500,
        message: 'Unexpected failure',
      },
    },
  });
});

test('getGitHubContext rejects invalid issue keys without calling getRelatedPRs', async () => {
  let called = false;

  await assert.rejects(
    () =>
      getGitHubContext(
        'not-a-key',
        {},
        {
          getRelatedPRs: async () => {
            called = true;
            return [];
          },
        }
      ),
    (error) =>
      error instanceof GitHubIntegrationError &&
      error.code === 'VALIDATION_ERROR' &&
      error.status === 400
  );

  assert.equal(called, false);
});

test('getGitHubContext rethrows validation errors from getRelatedPRs', async () => {
  await assert.rejects(
    () =>
      getGitHubContext(
        'ABC-104',
        { perPage: 999 },
        {
          token: 'test-token',
          fetch: async () => {
            throw new Error('Should not be called');
          },
        }
      ),
    (error) =>
      error instanceof GitHubIntegrationError &&
      error.code === 'VALIDATION_ERROR' &&
      error.status === 400
  );
});

test('getGitHubContext delegates to real getRelatedPRs without extra search calls', async () => {
  let fetchCalls = 0;

  const mockFetch = async () => {
    fetchCalls += 1;
    return createMockResponse({
      ok: true,
      status: 200,
      body: {
        total_count: 1,
        items: [
          {
            number: 42,
            title: 'Wire GitHub context',
            body: 'ABC-104 integration',
            repository_url: 'https://api.github.com/repos/example/backend',
            html_url: 'https://github.com/example/backend/pull/42',
            user: { login: 'dev' },
            state: 'open',
            created_at: '2026-12-20T00:00:00Z',
            updated_at: '2026-12-21T00:00:00Z',
            pull_request: {
              url: 'https://api.github.com/repos/example/backend/pulls/42',
            },
          },
        ],
      },
    });
  };

  const result = await getGitHubContext(
    'ABC-104',
    {},
    {
      token: 'test-token',
      fetch: mockFetch,
      now: () => FIXED_TIMESTAMP,
    }
  );

  assert.equal(fetchCalls, 1);
  assert.equal(result.issueKey, 'ABC-104');
  assert.equal(result.metadata.partial, false);
  assert.equal(result.pullRequests.length, 1);
  assert.equal(result.pullRequests[0].status, 'open');
  assert.equal(result.pullRequests[0].url, 'https://github.com/example/backend/pull/42');
});
