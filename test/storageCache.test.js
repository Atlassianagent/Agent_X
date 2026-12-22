import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIssueContextCacheKey,
  buildProjectCacheKey,
  buildUserPreferencesKey,
} from '../src/storage/keys.js';
import {
  DEFAULT_CACHE_TTL_MS,
  getCachedIssueContext,
  invalidateIssueContextCache,
  resolveCacheTtlMs,
} from '../src/storage/cache.js';
import {
  getUserPreferences,
  setUserPreferences,
} from '../src/storage/preferences.js';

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

function makeLiveContext({ partial = false, summary = 'Live summary' } = {}) {
  return {
    ok: true,
    data: {
      issue: { key: 'ABC-104', summary },
      relatedPullRequests: [],
      discussions: [],
      technicalDecisions: [],
      potentialBlockers: [],
      sources: [],
      metadata: { partial, asOf: '2026-12-21T18:00:00.000Z' },
    },
  };
}

test('storage key builders isolate project cache, issue cache, and user preferences', () => {
  const issueKey = buildIssueContextCacheKey(' abc-104 ');
  assert.equal(issueKey.ok, true);
  assert.equal(issueKey.value, 'cache:project:ABC:issue:ABC-104');

  const movedIssueKey = buildIssueContextCacheKey('ABC-104', 'xyz');
  assert.equal(movedIssueKey.ok, true);
  assert.equal(movedIssueKey.value, 'cache:project:XYZ:issue:ABC-104');

  const projectKey = buildProjectCacheKey('abc');
  assert.equal(projectKey.ok, true);
  assert.equal(projectKey.value, 'cache:project:ABC:meta');

  const userKey = buildUserPreferencesKey('712020:abc-123');
  assert.equal(userKey.ok, true);
  assert.equal(userKey.value, 'user:712020:abc-123:prefs');
  assert.notEqual(userKey.value.startsWith('cache:project:'), true);

  assert.equal(buildIssueContextCacheKey('bad').ok, false);
  assert.equal(buildUserPreferencesKey('bad key!').ok, false);
});

test('resolveCacheTtlMs honors options, env seconds, and default TTL', () => {
  assert.equal(resolveCacheTtlMs({ ttlMs: 10000 }, {}), 10000);
  assert.equal(resolveCacheTtlMs({}, { envTtlSeconds: '120' }), 120000);
  assert.equal(resolveCacheTtlMs({}, { envTtlSeconds: 'invalid' }), DEFAULT_CACHE_TTL_MS);
  assert.equal(resolveCacheTtlMs({}, { envTtlSeconds: '' }), DEFAULT_CACHE_TTL_MS);
});

test('getCachedIssueContext performs read-through caching (miss then hit)', async () => {
  const store = createMemoryKvs();
  let liveCalls = 0;
  let permChecks = 0;
  const startMs = Date.parse('2026-12-21T18:00:00.000Z');

  const deps = {
    kvs: store,
    nowMs: () => startMs,
    checkIssueAccess: async () => {
      permChecks += 1;
      return { ok: true, data: { key: 'ABC-104' } };
    },
    getIssueContext: async () => {
      liveCalls += 1;
      return makeLiveContext({ summary: 'Fetched live' });
    },
  };

  // Cache miss: fetches live and stores result with timestamps.
  const first = await getCachedIssueContext('ABC-104', { ttlMs: 60000 }, deps);
  assert.equal(first.ok, true);
  assert.equal(liveCalls, 1);
  assert.equal(permChecks, 1);
  assert.equal(first.data.metadata.cache.hit, false);
  assert.equal(first.data.metadata.cache.stale, false);
  assert.equal(first.data.metadata.cache.stored, true);
  assert.equal(first.data.metadata.cache.cachedAt, '2026-12-21T18:00:00.000Z');
  assert.equal(first.data.metadata.cache.expiresAt, '2026-12-21T18:01:00.000Z');

  // Cache hit: still verifies user permission, skips live fetch.
  const second = await getCachedIssueContext(
    'ABC-104',
    { ttlMs: 60000 },
    { ...deps, nowMs: () => startMs + 30000 }
  );
  assert.equal(second.ok, true);
  assert.equal(liveCalls, 1);
  assert.equal(permChecks, 2);
  assert.equal(second.data.metadata.cache.hit, true);
  assert.equal(second.data.metadata.cache.stale, false);
  assert.equal(second.data.issue.summary, 'Fetched live');
});

test('getCachedIssueContext refreshes expired entries and skips caching partial results', async () => {
  const store = createMemoryKvs();
  let currentMs = Date.parse('2026-12-21T18:00:00.000Z');
  let liveCalls = 0;

  const deps = {
    kvs: store,
    nowMs: () => currentMs,
    checkIssueAccess: async () => ({ ok: true, data: { key: 'ABC-104' } }),
    getIssueContext: async () => {
      liveCalls += 1;
      return makeLiveContext({ summary: `Version ${liveCalls}` });
    },
  };

  await getCachedIssueContext('ABC-104', { ttlMs: 60000 }, deps);
  assert.equal(liveCalls, 1);

  // Advance past expiry.
  currentMs += 61000;
  const refreshed = await getCachedIssueContext('ABC-104', { ttlMs: 60000 }, deps);
  assert.equal(liveCalls, 2);
  assert.equal(refreshed.data.metadata.cache.hit, false);
  assert.equal(refreshed.data.issue.summary, 'Version 2');

  // Partial results should NOT overwrite the cache.
  const partialStore = createMemoryKvs();
  const partialResult = await getCachedIssueContext(
    'ABC-104',
    { ttlMs: 60000 },
    {
      kvs: partialStore,
      nowMs: () => currentMs,
      checkIssueAccess: async () => ({ ok: true, data: { key: 'ABC-104' } }),
      getIssueContext: async () => makeLiveContext({ partial: true }),
    }
  );
  assert.equal(partialResult.data.metadata.cache.stored, false);
  assert.equal(partialStore.map.size, 0);
});

test('getCachedIssueContext returns marked stale data when refresh fails, or error with no cache', async () => {
  const store = createMemoryKvs();
  let currentMs = Date.parse('2026-12-21T18:00:00.000Z');

  // Seed cache.
  await getCachedIssueContext(
    'ABC-104',
    { ttlMs: 1000 },
    {
      kvs: store,
      nowMs: () => currentMs,
      checkIssueAccess: async () => ({ ok: true, data: { key: 'ABC-104' } }),
      getIssueContext: async () => makeLiveContext({ summary: 'Cached version' }),
    }
  );

  // Expire cache and simulate live API failure.
  currentMs += 5000;
  const staleResult = await getCachedIssueContext(
    'ABC-104',
    { ttlMs: 1000 },
    {
      kvs: store,
      nowMs: () => currentMs,
      checkIssueAccess: async () => ({ ok: true, data: { key: 'ABC-104' } }),
      getIssueContext: async () => ({
        ok: false,
        error: { code: 'RATE_LIMITED', status: 429, message: 'Jira rate limit.' },
      }),
    }
  );

  assert.equal(staleResult.ok, true);
  assert.equal(staleResult.data.issue.summary, 'Cached version');
  assert.equal(staleResult.data.metadata.partial, true);
  assert.equal(staleResult.data.metadata.cache.hit, true);
  assert.equal(staleResult.data.metadata.cache.stale, true);
  assert.ok(staleResult.data.metadata.warnings[0].includes('stale cached context'));

  // With empty cache, live failure returns safe error.
  const emptyStore = createMemoryKvs();
  const errorResult = await getCachedIssueContext(
    'ABC-104',
    { ttlMs: 1000 },
    {
      kvs: emptyStore,
      nowMs: () => currentMs,
      checkIssueAccess: async () => ({ ok: true, data: { key: 'ABC-104' } }),
      getIssueContext: async () => ({
        ok: false,
        error: { code: 'RATE_LIMITED', status: 429, message: 'Jira rate limit.' },
      }),
    }
  );

  assert.deepEqual(errorResult, {
    ok: false,
    error: { code: 'RATE_LIMITED', status: 429, message: 'Jira rate limit.' },
  });
});

test('getCachedIssueContext NEVER returns cached data when user lacks permission', async () => {
  const store = createMemoryKvs();
  let kvsGetCalled = false;

  await store.set('cache:project:ABC:issue:ABC-104', {
    version: 1,
    projectKey: 'ABC',
    issueKey: 'ABC-104',
    cachedAt: '2026-12-21T18:00:00.000Z',
    expiresAt: '2099-01-01T00:00:00.000Z',
    data: makeLiveContext({ summary: 'Secret issue data' }).data,
  });

  const denied = await getCachedIssueContext(
    'ABC-104',
    {},
    {
      kvs: {
        ...store,
        async get(key) {
          kvsGetCalled = true;
          return store.get(key);
        },
      },
      checkIssueAccess: async () => ({
        ok: false,
        error: { code: 'FORBIDDEN', status: 403, message: 'Access denied.' },
      }),
      getIssueContext: async () => {
        throw new Error('Should not fetch live data when denied');
      },
    }
  );

  assert.equal(kvsGetCalled, false);
  assert.deepEqual(denied, {
    ok: false,
    error: { code: 'FORBIDDEN', status: 403, message: 'Access denied.' },
  });
});

test('invalidateIssueContextCache deletes the scoped cache entry and forces refresh', async () => {
  const store = createMemoryKvs();
  let liveCalls = 0;

  const deps = {
    kvs: store,
    nowMs: () => Date.parse('2026-12-21T18:00:00.000Z'),
    checkIssueAccess: async () => ({ ok: true, data: { key: 'ABC-104' } }),
    getIssueContext: async () => {
      liveCalls += 1;
      return makeLiveContext({ summary: `Load ${liveCalls}` });
    },
  };

  await getCachedIssueContext('ABC-104', { ttlMs: 60000 }, deps);
  assert.equal(store.map.has('cache:project:ABC:issue:ABC-104'), true);

  const invalidated = await invalidateIssueContextCache('abc-104', {}, { kvs: store });
  assert.deepEqual(invalidated, {
    ok: true,
    data: { key: 'cache:project:ABC:issue:ABC-104', invalidated: true },
  });
  assert.equal(store.map.has('cache:project:ABC:issue:ABC-104'), false);

  const afterInvalidation = await getCachedIssueContext('ABC-104', { ttlMs: 60000 }, deps);
  assert.equal(liveCalls, 2);
  assert.equal(afterInvalidation.data.metadata.cache.hit, false);
  assert.equal(afterInvalidation.data.issue.summary, 'Load 2');
});

test('user preferences remain strictly separated per user and from project cache', async () => {
  const store = createMemoryKvs();
  const deps = { kvs: store, nowMs: () => Date.parse('2026-12-21T18:00:00.000Z') };

  await store.set('cache:project:ABC:issue:ABC-104', { data: { shared: true } });
  await setUserPreferences('acc-1', { compactMode: true }, deps);
  await setUserPreferences('acc-2', { compactMode: false }, deps);

  const p1 = await getUserPreferences('acc-1', deps);
  const p2 = await getUserPreferences('acc-2', deps);
  const missing = await getUserPreferences('acc-3', deps);

  assert.equal(p1.data.preferences.compactMode, true);
  assert.equal(p2.data.preferences.compactMode, false);
  assert.deepEqual(missing.data.preferences, {});
  assert.equal(store.map.has('cache:project:ABC:issue:ABC-104'), true);

  const badPrefs = await setUserPreferences('acc-1', ['not', 'an', 'object'], deps);
  assert.equal(badPrefs.ok, false);
  assert.equal(badPrefs.error.code, 'VALIDATION_ERROR');
});
