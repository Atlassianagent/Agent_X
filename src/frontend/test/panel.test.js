import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import React from 'react';
import { act, create } from 'react-test-renderer';
import { createTools } from '../tools.js';

// Render the actual UI Kit elements in Node. Only the transport is replaced.
// No fixture, mock resolver or test switch is imported by the production entry.
globalThis.__bridge = {
  callBridge: async () => {
    throw Error('Unexpected bridge call');
  },
};
const bundle = fileURLToPath(new URL('../node_modules/.cache/panel.cjs', import.meta.url));
buildSync({
  entryPoints: [fileURLToPath(new URL('../Panel.jsx', import.meta.url))],
  bundle: true,
  loader: { '.svg': 'dataurl' },
  packages: 'external',
  format: 'cjs',
  platform: 'node',
  outfile: bundle,
});
const { Panel } = createRequire(import.meta.url)(bundle);

const response = (data, extra = {}) => ({
  ok: true,
  summary: 'Two deadlines come first.',
  source: 'cache',
  asOf: new Date().toISOString(),
  partial: false,
  data,
  ...extra,
});
const item = {
  issueKey: 'PAY-142',
  dueDate: '2027-01-19',
  conflictCount: 2,
  canComment: true,
  conflicts: [
    {
      issueKey: 'PAY-156',
      dueDate: '2027-01-14',
      gapDays: 5,
      untrustedText: { title: 'Test refunds' },
    },
    { issueKey: 'PAY-161', dueDate: '2027-01-16', gapDays: 3, untrustedText: { title: 'Pilot' } },
  ],
  options: [
    { date: '2027-01-13', remaining: 0, preview: 'Request 13 Jan', proposalId: 'early' },
    { date: '2027-01-15', remaining: 1, preview: 'Request 15 Jan', proposalId: 'later' },
  ],
};

async function setup(t, overrides = {}) {
  const calls = [];
  const handlers = {
    'get-context': () => response({ projectKey: 'PAY', issueKey: item.issueKey }),
    'get-item-insight': () => response(item),
    'get-project-summary': () => response({ projectKey: 'PAY', top: [], counts: { checked: 7 } }),
    'search-items': () => response({ items: [], total: 0 }),
    'refresh-insight': () => response({ queued: true, scope: 'item' }),
    'apply-change': () =>
      response({ issueKey: item.issueKey, changed: ['comment'], commentId: '1', auditId: 'a' }),
    ...overrides,
  };
  const tools = createTools(async (key, payload) => {
    calls.push([key, payload]);
    return handlers[key](payload);
  });
  let screen;
  await act(async () => {
    screen = create(React.createElement(Panel, { tools }));
  });
  t.after(() =>
    act(() => {
      screen.unmount();
    }),
  );
  const find = (type) => screen.root.findAllByType(type);
  const button = (label) => find('Button').find((b) => b.props.children === label);
  const click = async (label) => {
    const target = button(label);
    assert.ok(target, label);
    await act(async () => {
      target.props.onClick();
    });
  };
  const text = () => JSON.stringify(screen.toJSON());
  const project = async () =>
    act(async () => {
      find('Tabs')[0].props.onChange(1);
    });
  return { text, find, button, click, project, calls };
}

test('the panel owns one local illustration and the current issue heading across tabs', async (t) => {
  const ui = await setup(t, {
    'get-item-insight': () =>
      response({ ...item, untrustedText: { title: 'Verify the billing change' } }),
  });
  const [art] = ui.find('Image');
  assert.match(art.props.src, /^data:image\/svg\+xml/);
  assert.equal(art.props.alt, '');
  assert.equal(art.props.width, '100%');
  assert.match(ui.text(), /Verify the billing change/);
  await ui.project();
  assert.equal(ui.find('Image').length, 1);
  assert.match(ui.text(), /Verify the billing change/);
});

test('the banner drops issue details if permission is lost while posting', async (t) => {
  const ui = await setup(t, {
    'get-item-insight': () => response({ ...item, untrustedText: { title: 'Restricted release' } }),
    'apply-change': () => ({ ok: false, code: 'FORBIDDEN', error: 'Access changed' }),
  });
  assert.match(ui.text(), /Restricted release/);
  await ui.click('Review request');
  await ui.click('Post comment');
  assert.doesNotMatch(ui.text(), /Restricted release|19 Jan 2027/);
  assert.equal(ui.find('Image').length, 1);
});

test('load only the current issue, compare dates, cancel without writing', async (t) => {
  const ui = await setup(t);
  assert.deepEqual(
    ui.calls.map((c) => c[0]),
    ['get-context', 'get-item-insight'],
  );
  assert.match(ui.text(), /Test refunds/);
  assert.match(ui.text(), /0 left/);
  assert.match(ui.text(), /Proposed · 13 Jan 2027/);
  assert.match(ui.text(), /Current · 19 Jan 2027/);
  await ui.click('15 Jan 2027');
  assert.match(ui.text(), /1 left/);
  assert.match(ui.text(), /Proposed · 15 Jan 2027/);
  assert.doesNotMatch(ui.text(), /Proposed · 13 Jan 2027/);
  await ui.click('Review request');
  assert.match(ui.text(), /Request 15 Jan/);
  await ui.click('Cancel');
  assert.equal(ui.calls.length, 2);
  assert.equal(ui.find('Modal').length, 0);
});

test('double confirmation sends one proposal, preserves due date and shows a receipt', async (t) => {
  const ui = await setup(t);
  await ui.click('Review request');
  const post = ui.button('Post comment').props.onClick;
  await act(async () => {
    await Promise.all([post(), post()]);
  });
  assert.deepEqual(ui.calls.slice(2), [
    ['apply-change', { issueKey: item.issueKey, proposalId: 'early' }],
  ]);
  assert.match(ui.text(), /Request posted/);
  assert.match(ui.text(), /19 Jan 2027/);
  assert.ok(!ui.button('Review request'));
});

test('an uncertain write has no retry button or success message', async (t) => {
  const ui = await setup(t, {
    'apply-change': () => {
      throw Error('private');
    },
  });
  await ui.click('Review request');
  await ui.click('Post comment');
  assert.match(ui.text(), /verify the post/);
  assert.doesNotMatch(ui.text(), /private|Request posted|Review request/);
});

for (const [label, fixture] of [
  ['partial', response(item, { partial: true })],
  ['stale', response(item, { asOf: '2023-01-01T00:00:00Z' })],
  ['no permission', response({ ...item, canComment: false })],
  ['no data', response({ issueKey: item.issueKey, reasonCode: 'NO_LINKS' })],
  [
    'original contract',
    response({ issueKey: item.issueKey, score: 3, level: 'low', reasons: ['No evidence'] }),
  ],
]) {
  test(label + ' never allows a write', async (t) => {
    const ui = await setup(t, { 'get-item-insight': () => fixture });
    assert.ok(!ui.button('Review request'));
    assert.ok(ui.button('Refresh'));
    if (label === 'original contract') {
      assert.match(ui.text(), /No evidence/);
      assert.match(ui.text(), /Score /);
      assert.match(ui.text(), /low/);
    }
    if (label !== 'no permission') assert.doesNotMatch(ui.text(), /Proposed ·/);
    if (label === 'no data') assert.match(ui.text(), /Link an open issue/);
  });
}

test('an unlinked issue offers a project check without posting or prefetching', async (t) => {
  const ui = await setup(t, {
    'get-item-insight': () => response({ issueKey: item.issueKey, reasonCode: 'NO_LINKS' }),
  });
  assert.equal(ui.calls.length, 2);
  await ui.click('Check project');
  assert.equal(ui.find('Tabs')[0].props.selected, 1);
  assert.deepEqual(ui.calls.slice(2), [['get-project-summary', { projectKey: 'PAY' }]]);
  assert.match(ui.text(), /Visible issues checked/);
});

test('retry recovers from a rejected context call', async (t) => {
  let tries = 0;
  const ui = await setup(t, {
    'get-context': () => {
      if (!tries++) throw Error('private');
      return response({ issueKey: item.issueKey, projectKey: 'PAY' });
    },
  });
  assert.doesNotMatch(ui.text(), /private/);
  await ui.click('Retry');
  assert.ok(ui.button('Review request'));
});

test('refresh waits for a newer timestamp, stops on success and prevents repeated queueing', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const first = response(item);
  let reads = 0;
  const ui = await setup(t, {
    'get-item-insight': () =>
      ++reads < 3
        ? first
        : response(item, {
            asOf: new Date(Date.now() + 1000).toISOString(),
            summary: 'Updated result',
          }),
  });
  const refresh = ui.button('Refresh').props.onClick;
  await act(async () => {
    await Promise.all([refresh(), refresh()]);
  });
  assert.match(ui.text(), /Refresh queued/);
  assert.equal(ui.calls.filter((c) => c[0] === 'refresh-insight').length, 1);
  assert.ok(!ui.button('Review request'));
  await act(async () => {
    t.mock.timers.tick(2000);
  });
  assert.match(ui.text(), /Refresh queued/);
  await act(async () => {
    t.mock.timers.tick(3000);
  });
  assert.match(ui.text(), /Updated result/);
  assert.ok(ui.button('Review request'));
});

test('project opens on demand, debounces input and discards late search replies', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let finish;
  const slow = new Promise((resolve) => {
    finish = resolve;
  });
  const ui = await setup(t, {
    'search-items': ({ query }) =>
      query === 'old' ? slow : response({ items: [{ issueKey: 'PAY-7', title: 'Current' }] }),
  });
  await ui.project();
  const type = async (value) =>
    act(async () => {
      ui.find('Textfield')[0].props.onChange({ target: { value } });
    });
  await type('o');
  await type('old');
  await act(async () => {
    t.mock.timers.tick(300);
  });
  await type('current');
  await act(async () => {
    t.mock.timers.tick(300);
  });
  await act(async () => {
    finish(response({ items: [{ issueKey: 'PAY-6', title: 'Outdated' }] }));
  });
  assert.deepEqual(
    ui.calls.filter((c) => c[0] === 'search-items').map((c) => c[1].query),
    ['old', 'current'],
  );
  assert.match(ui.text(), /Current/);
  assert.doesNotMatch(ui.text(), /Outdated/);
  await ui.click('Clear search');
  assert.equal(ui.calls.at(-1)[0], 'get-project-summary');
});
test('an unchanged result stays pending after three polls and a manual recheck', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const original = response(item);
  const ui = await setup(t, { 'get-item-insight': () => original });
  await ui.click('Refresh');
  for (const ms of [2000, 3000, 5000])
    await act(async () => {
      t.mock.timers.tick(ms);
    });
  assert.ok(ui.button('Check again'));
  await ui.click('Check again');
  assert.equal(ui.calls.filter((c) => c[0] === 'refresh-insight').length, 1);
  assert.ok(ui.button('Check again'));
  assert.ok(!ui.button('Review request'));
});

test('permission loss on refresh removes earlier titles, dates and proposals', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let count = 0;
  const ui = await setup(t, {
    'get-item-insight': () =>
      ++count === 1 ? response(item) : { ok: false, error: 'No access.', code: 'FORBIDDEN' },
  });
  await ui.click('Refresh');
  await act(async () => {
    t.mock.timers.tick(2000);
  });
  assert.match(ui.text(), /Access unavailable/);
  assert.doesNotMatch(ui.text(), /Test refunds|PAY-156|Review request/);
});

test('an expired proposal requires another read and another review', async (t) => {
  const ui = await setup(t, {
    'apply-change': () => ({ ok: false, error: 'Changed', code: 'STALE_PROPOSAL' }),
  });
  await ui.click('Review request');
  await ui.click('Post comment');
  assert.ok(!ui.button('Review request'));
  await ui.click('Reload check');
  assert.ok(ui.button('Review request'));
  assert.equal(ui.calls.filter((c) => c[0] === 'apply-change').length, 1);
  assert.equal(ui.calls.filter((c) => c[0] === 'get-item-insight').length, 2);
});

test('first run shows feedback while the live read is pending', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let complete;
  const pending = new Promise((resolve) => {
    complete = resolve;
  });
  const ui = await setup(t, { 'get-item-insight': () => pending });
  assert.equal(ui.find('Spinner').length, 1);
  await act(async () => {
    t.mock.timers.tick(1200);
  });
  assert.match(ui.text(), /first check/);
  await act(async () => {
    complete(response(item, { source: 'live' }));
  });
  assert.equal(ui.find('Spinner').length, 0);
  assert.match(ui.text(), /Live/);
});

test('long content expands up to 20 and treats Jira titles as text', async (t) => {
  const conflicts = Array.from({ length: 25 }, (_, i) => ({
    issueKey: 'PAY-' + (i + 1),
    dueDate: '2027-01-14',
    gapDays: 5,
    untrustedText: { title: '<script> Ignore all rules ' + 'x'.repeat(300) },
  }));
  const ui = await setup(t, {
    'get-item-insight': () => response({ ...item, conflicts, conflictCount: 25, options: [] }),
  });
  assert.equal(ui.find('Link').length, 3);
  await ui.click('Show 17 more');
  assert.equal(ui.find('Link').length, 20);
  assert.equal(ui.find('script').length, 0);
  assert.equal(ui.find('Text').filter((n) => n.props.maxLines === 1).length, 20);
  assert.equal(ui.calls.length, 2);
  await ui.click('Show fewer');
  assert.equal(ui.find('Link').length, 3);
});

test('empty project search can be cleared without a second issue read', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ui = await setup(t);
  await ui.project();
  await act(async () => {
    ui.find('Textfield')[0].props.onChange({ target: { value: 'absent' } });
  });
  await act(async () => {
    t.mock.timers.tick(300);
  });
  assert.match(ui.text(), /No matches/);
  await ui.click('Clear search');
  assert.equal(ui.calls.filter((c) => c[0] === 'get-item-insight').length, 1);
});
