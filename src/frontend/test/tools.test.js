import test from 'node:test';
import assert from 'node:assert/strict';
import { createTools } from '../tools.js';
import { alternatives, calendarDate, canPost, freshness, visibleRows } from '../display.js';

const now = Date.parse('2026-12-21T12:00:00Z');
const ok = (data) => ({
  ok: true,
  data,
  source: 'live',
  summary: 'Checked',
  partial: false,
  asOf: new Date(now).toISOString(),
});

test('all six tools use the shared resolver names and send only contract inputs', async () => {
  const calls = [];
  const data = [
    { projectKey: 'PAY', issueKey: 'PAY-1' },
    { issueKey: 'PAY-1', level: 'high', reasons: ['Due soon'] },
    { projectKey: 'PAY', counts: {}, top: [] },
    { items: [], total: 0 },
    { queued: true, scope: 'item' },
    { queued: true, scope: 'project' },
    { issueKey: 'PAY-1', changed: ['comment'], auditId: 'a', commentId: 'c' },
  ];
  const tools = createTools(async (...args) => {
    calls.push(args);
    return ok(data.shift());
  });
  assert.ok((await tools.context()).ok);
  assert.ok((await tools.insight('PAY-1')).ok);
  assert.ok((await tools.project('PAY')).ok);
  assert.ok((await tools.search('PAY', '  code  ')).ok);
  assert.ok((await tools.refresh('PAY', 'PAY-1')).ok);
  assert.ok((await tools.refresh('PAY')).ok);
  assert.ok((await tools.post('PAY-1', 'token')).ok);
  assert.deepEqual(calls, [
    ['get-context'],
    ['get-item-insight', { issueKey: 'PAY-1' }],
    ['get-project-summary', { projectKey: 'PAY' }],
    ['search-items', { projectKey: 'PAY', query: 'code', limit: 20 }],
    ['refresh-insight', { projectKey: 'PAY', issueKey: 'PAY-1' }],
    ['refresh-insight', { projectKey: 'PAY' }],
    ['apply-change', { issueKey: 'PAY-1', proposalId: 'token' }],
  ]);
});

test('reject missing context, cross-issue reads, malformed lists and incomplete receipts', async () => {
  const tools = createTools(async () => ok({ issueKey: 'PAY-2' }));
  assert.equal((await tools.context()).ok, false);
  assert.equal((await tools.insight('PAY-1')).ok, false);
  assert.equal((await tools.project('PAY')).ok, false);
  assert.equal((await tools.search('PAY', 'x')).ok, false);
  assert.equal((await tools.refresh('PAY')).ok, false);
  assert.equal((await tools.post('PAY-2', 'token')).ok, false);
  assert.equal((await createTools(async () => ok({ issueKey: null })).context()).code, 'NO_ISSUE');
});

test('keep safe handled errors but hide exceptions and internal transport details', async () => {
  const message = 'Choose another project.';
  assert.equal(
    (await createTools(async () => ({ ok: false, error: message })).context()).error,
    message,
  );
  for (const invoke of [
    async () => {
      throw Error('private');
    },
    async () => ({ ok: false, error: { message: 'private' } }),
    async () => null,
  ]) {
    const result = await createTools(invoke).context();
    assert.equal(result.ok, false);
    assert.doesNotMatch(result.error, /private/);
  }
});

test('a hanging write times out without replay', async () => {
  let calls = 0;
  const tools = createTools(() => {
    calls++;
    return new Promise(() => {});
  }, 10);
  assert.equal((await tools.post('PAY-1', 'token')).ok, false);
  assert.equal(calls, 1);
});

test('calendar dates do not shift across timezones or roll invalid dates', () => {
  assert.equal(calendarDate('2027-01-13'), '13 Jan 2027');
  assert.equal(calendarDate('2027-02-29'), '');
  assert.equal(calendarDate('invalid'), '');
});

test('mark stale after 24 hours, or on unverifiable timestamps', () => {
  const result = ok({});
  assert.equal(freshness(result, now + 86400000).stale, false);
  assert.equal(freshness(result, now + 86400001).stale, true);
  for (const asOf of [null, '', '2027-02-31T12:00:00Z', '2027-01-04T10:00:00Z'])
    assert.equal(freshness({ ...result, asOf }, now).stale, true);
});

test('respect ranking, deduplicate, and cap visible evidence at twenty', () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({ issueKey: 'PAY-' + (i + 1) }));
  assert.deepEqual(
    visibleRows([null, { issueKey: '../../x' }, rows[0], ...rows]),
    rows.slice(0, 20),
  );
});

test('only complete, fresh responses with authorized previews can enable posting', () => {
  const option = { date: '2027-01-13', remaining: 0, proposalId: 'p', preview: 'Request' };
  const data = {
    canComment: true,
    dueDate: '2027-01-19',
    conflictCount: 1,
    conflicts: [{ issueKey: 'PAY-2', dueDate: '2027-01-14', gapDays: 5 }],
    options: [null, { date: 'invalid' }, option, option, { ...option, date: '2027-01-20' }],
  };
  assert.deepEqual(alternatives(ok(data), now), [option]);
  assert.deepEqual(alternatives(ok(data), now + 86400001), []);
  assert.deepEqual(alternatives({ ...ok(data), partial: true }, now), []);
  assert.deepEqual(alternatives(ok({ ...data, conflicts: [] }), now), []);
  assert.equal(canPost(data, option), true);
  assert.equal(canPost(data, { ...option, preview: '' }), false);
  assert.equal(canPost({ ...data, canComment: false }, option), false);
});
