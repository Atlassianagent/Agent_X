import test from 'node:test';
import assert from 'node:assert/strict';
import { getRelatedPRs } from '../src/github/pullRequests.js';
import { GitHubIntegrationError } from '../src/github/client.js';

process.env.GITHUB_ORG = 'acme';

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

function makeSearchItem(overrides = {}) {
  return {
    number: 12,
    title: 'Add authentication middleware',
    body: 'ABC-104 Implement JWT authentication',
    repository_url: 'https://api.github.com/repos/example/backend',
    html_url: 'https://github.com/example/backend/pull/12',
    user: { login: 'developer' },
    state: 'open',
    created_at: '2026-12-20T10:00:00Z',
    updated_at: '2026-12-21T10:00:00Z',
    pull_request: {
      url: 'https://api.github.com/repos/example/backend/pulls/12',
      html_url: 'https://github.com/example/backend/pull/12',
    },
    ...overrides,
  };
}

test('getRelatedPRs returns normalized matching PRs and resolves merged status for closed PRs', async () => {
  const calls = [];

  const mockFetch = async (url, options) => {
    calls.push({ url, options });

    if (url.startsWith('https://api.github.com/search/issues')) {
      return createMockResponse({
        ok: true,
        status: 200,
        body: {
          total_count: 4,
          items: [
            makeSearchItem(),
            makeSearchItem({
              number: 15,
              title: 'Merged fix',
              state: 'closed',
              html_url: 'https://github.com/example/backend/pull/15',
              pull_request: {
                url: 'https://api.github.com/repos/example/backend/pulls/15',
              },
            }),
            makeSearchItem({
              number: 18,
              title: 'Closed with merged_at already present',
              state: 'closed',
              html_url: 'https://github.com/example/backend/pull/18',
              pull_request: {
                url: 'https://api.github.com/repos/example/backend/pulls/18',
                merged_at: null,
              },
            }),
            {
              // Non-PR issue item should be filtered out defensively.
              number: 99,
              title: 'Regular issue mentioning ABC-104',
            },
          ],
        },
      });
    }

    if (url === 'https://api.github.com/repos/example/backend/pulls/15') {
      return createMockResponse({
        ok: true,
        status: 200,
        body: { merged: true, merged_at: '2026-12-21T09:00:00Z' },
      });
    }

    throw new Error(`Unexpected URL: ${url}`);
  };

  const result = await getRelatedPRs(
    ' abc-104 ',
    {},
    { fetch: mockFetch, token: 'test-token' }
  );

  assert.equal(calls.length, 2);
  assert.equal(
    calls[0].url,
    'https://api.github.com/search/issues?q=%22ABC-104%22%20is%3Apr%20org%3Aacme&per_page=100&page=1'
  );
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer test-token');
  assert.equal(calls[0].options.headers.Accept, 'application/vnd.github+json');
  assert.equal(calls[0].options.headers['X-GitHub-Api-Version'], '2022-11-28');

  assert.deepEqual(result, [
    {
      number: 12,
      title: 'Add authentication middleware',
      description: 'ABC-104 Implement JWT authentication',
      repository: 'example/backend',
      owner: 'example',
      url: 'https://github.com/example/backend/pull/12',
      author: 'developer',
      state: 'open',
      merged: false,
      createdAt: '2026-12-20T10:00:00Z',
      updatedAt: '2026-12-21T10:00:00Z',
    },
    {
      number: 15,
      title: 'Merged fix',
      description: 'ABC-104 Implement JWT authentication',
      repository: 'example/backend',
      owner: 'example',
      url: 'https://github.com/example/backend/pull/15',
      author: 'developer',
      state: 'closed',
      merged: true,
      createdAt: '2026-12-20T10:00:00Z',
      updatedAt: '2026-12-21T10:00:00Z',
    },
    {
      number: 18,
      title: 'Closed with merged_at already present',
      description: 'ABC-104 Implement JWT authentication',
      repository: 'example/backend',
      owner: 'example',
      url: 'https://github.com/example/backend/pull/18',
      author: 'developer',
      state: 'closed',
      merged: false,
      createdAt: '2026-12-20T10:00:00Z',
      updatedAt: '2026-12-21T10:00:00Z',
    },
  ]);
});

test('getRelatedPRs returns an empty array when no related PRs are found', async () => {
  const mockFetch = async () =>
    createMockResponse({
      ok: true,
      status: 200,
      body: { total_count: 0, items: [] },
    });

  const result = await getRelatedPRs(
    'ABC-404',
    {},
    { fetch: mockFetch, token: 'test-token' }
  );

  assert.deepEqual(result, []);
});

test('getRelatedPRs follows pagination via Link header', async () => {
  const urls = [];

  const mockFetch = async (url) => {
    urls.push(url);

    const page = new URL(url).searchParams.get('page');
    if (page === '1') {
      return createMockResponse({
        ok: true,
        status: 200,
        body: {
          total_count: 2,
          items: [makeSearchItem({ number: 1, title: 'PR on page 1' })],
        },
        headers: {
          Link: '<https://api.github.com/search/issues?q=%22ABC-104%22%20is%3Apr%20org%3Aacme&per_page=1&page=2>; rel="next"',
        },
      });
    }

    return createMockResponse({
      ok: true,
      status: 200,
      body: {
        total_count: 2,
        items: [makeSearchItem({ number: 2, title: 'PR on page 2' })],
      },
      headers: {
        Link: '<https://api.github.com/search/issues?q=%22ABC-104%22%20is%3Apr%20org%3Aacme&per_page=1&page=1>; rel="prev"',
      },
    });
  };

  const result = await getRelatedPRs(
    'ABC-104',
    { perPage: 1 },
    { fetch: mockFetch, token: 'test-token' }
  );

  assert.deepEqual(urls, [
    'https://api.github.com/search/issues?q=%22ABC-104%22%20is%3Apr%20org%3Aacme&per_page=1&page=1',
    'https://api.github.com/search/issues?q=%22ABC-104%22%20is%3Apr%20org%3Aacme&per_page=1&page=2',
  ]);
  assert.equal(result.length, 2);
  assert.deepEqual(
    result.map((pr) => pr.number),
    [1, 2]
  );
});

test('getRelatedPRs validates issueKey and perPage without calling GitHub', async () => {
  let called = false;
  const mockFetch = async () => {
    called = true;
    throw new Error('Should not be called');
  };

  for (const badKey of ['', '   ', 'ABC', '123-1', 'ABC-XYZ', null, undefined]) {
    await assert.rejects(
      () => getRelatedPRs(badKey, {}, { fetch: mockFetch, token: 'test-token' }),
      (error) =>
        error instanceof GitHubIntegrationError &&
        error.code === 'VALIDATION_ERROR' &&
        error.status === 400
    );
  }

  await assert.rejects(
    () => getRelatedPRs('ABC-104', { perPage: 101 }, { fetch: mockFetch, token: 'test-token' }),
    (error) =>
      error instanceof GitHubIntegrationError &&
      error.code === 'VALIDATION_ERROR' &&
      error.status === 400
  );

  assert.equal(called, false);
});

test('getRelatedPRs throws MISSING_TOKEN when GITHUB_TOKEN is not set', async () => {
  let called = false;
  const mockFetch = async () => {
    called = true;
    throw new Error('Should not be called');
  };

  await assert.rejects(
    () => getRelatedPRs('ABC-104', {}, { fetch: mockFetch, token: '' }),
    (error) =>
      error instanceof GitHubIntegrationError &&
      error.code === 'MISSING_TOKEN' &&
      error.status === 500
  );

  assert.equal(called, false);
});

test('getRelatedPRs maps 401 unauthorized and 403 forbidden errors', async () => {
  await assert.rejects(
    () =>
      getRelatedPRs(
        'ABC-104',
        {},
        {
          token: 'bad-token',
          fetch: async () =>
            createMockResponse({
              ok: false,
              status: 401,
              body: { message: 'Bad credentials' },
            }),
        }
      ),
    (error) =>
      error instanceof GitHubIntegrationError &&
      error.code === 'UNAUTHORIZED' &&
      error.status === 401
  );

  await assert.rejects(
    () =>
      getRelatedPRs(
        'ABC-104',
        {},
        {
          token: 'limited-token',
          fetch: async () =>
            createMockResponse({
              ok: false,
              status: 403,
              body: { message: 'Resource not accessible by personal access token' },
              headers: { 'x-ratelimit-remaining': '25' },
            }),
        }
      ),
    (error) =>
      error instanceof GitHubIntegrationError &&
      error.code === 'FORBIDDEN' &&
      error.status === 403
  );
});

test('getRelatedPRs retries on 429 and handles 403 rate limits', async () => {
  let attempts = 0;
  const delays = [];

  const result = await getRelatedPRs(
    'ABC-104',
    {},
    {
      token: 'test-token',
      sleep: async (ms) => {
        delays.push(ms);
      },
      fetch: async () => {
        attempts += 1;
        if (attempts === 1) {
          return createMockResponse({
            ok: false,
            status: 429,
            body: { message: 'Secondary rate limit' },
            headers: { 'retry-after': '2' },
          });
        }
        return createMockResponse({
          ok: true,
          status: 200,
          body: { total_count: 0, items: [] },
        });
      },
    }
  );

  assert.deepEqual(result, []);
  assert.equal(attempts, 2);
  assert.deepEqual(delays, [2000]);

  await assert.rejects(
    () =>
      getRelatedPRs(
        'ABC-104',
        {},
        {
          token: 'test-token',
          sleep: async () => {},
          fetch: async () =>
            createMockResponse({
              ok: false,
              status: 403,
              body: { message: 'API rate limit exceeded' },
              headers: { 'x-ratelimit-remaining': '0', 'retry-after': '30' },
            }),
        }
      ),
    (error) =>
      error instanceof GitHubIntegrationError &&
      error.code === 'RATE_LIMITED' &&
      error.status === 403 &&
      error.retryAfter === 30
  );
});

test('getRelatedPRs maps 422 validation errors and network failures', async () => {
  await assert.rejects(
    () =>
      getRelatedPRs(
        'ABC-104',
        {},
        {
          token: 'test-token',
          fetch: async () =>
            createMockResponse({
              ok: false,
              status: 422,
              body: { message: 'Validation Failed' },
            }),
        }
      ),
    (error) =>
      error instanceof GitHubIntegrationError &&
      error.code === 'GITHUB_API_ERROR' &&
      error.status === 422 &&
      error.message === 'Validation Failed'
  );

  await assert.rejects(
    () =>
      getRelatedPRs(
        'ABC-104',
        {},
        {
          token: 'test-token',
          fetch: async () => {
            throw new Error('ECONNRESET');
          },
        }
      ),
    (error) =>
      error instanceof GitHubIntegrationError &&
      error.code === 'NETWORK_ERROR' &&
      error.status === 500
  );
});

test('getRelatedPRs refuses to search all of GitHub when GITHUB_ORG is missing or malformed', async () => {
  let calls = 0;
  const mockFetch = async () => {
    calls += 1;
  };

  for (const org of ['', '  ', 'acme is:public']) {
    await assert.rejects(
      () => getRelatedPRs('ABC-104', {}, { fetch: mockFetch, token: 'test-token', org }),
      (error) => error.code === 'MISSING_ORG'
    );
  }
  assert.equal(calls, 0);
});
