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
import * as sample from '../../../tests/agent-harness/index.js';
const key = 'CLSD-1';
async function setup(t, overrides = {}, issueKey = key) {
  const calls = [];
  const handlers = {
    'get-issue-context': sample.getIssueContextHandler,
    'get-project-issues': sample.getProjectIssuesHandler,
    'get-assigned-issues': sample.getAssignedIssuesHandler,
    'add-comment': sample.addComment,
    ...overrides,
  };
  const tools = createTools(async (name, payload) => {
    calls.push([name, payload]);
    return handlers[name](payload);
  });
  let screen;
  await act(async () => {
    screen = create(React.createElement(Panel, { tools, issueKey }));
  });
  t.after(() =>
    act(() => {
      screen.unmount();
    }),
  );
  const find = (type) => screen.root.findAllByType(type);
  const button = (name) => find('Button').find((b) => b.props.children === name);
  const click = async (name) => {
    assert.ok(button(name), name);
    await act(async () => {
      button(name).props.onClick();
    });
  };
  const tab = async (index) =>
    act(async () => {
      find('Tabs')[0].props.onChange(index);
    });
  const type = async (component, value) =>
    act(async () => {
      find(component)[0].props.onChange({ target: { value } });
    });
  return { find, button, click, tab, type, calls, text: () => JSON.stringify(screen.toJSON()) };
}
test('one combined read loads the artwork and attributed evidence, filters stay local', async (t) => {
  const ui = await setup(t);
  assert.equal(ui.find('Image').length, 4); // banner artwork and one icon per source
  assert.match(ui.find('Image')[0].props.src, /^data:image\/svg\+xml/);
  assert.ok(ui.find('Image').every((image) => image.props.alt === ''));
  assert.match(ui.text(), /Payment webhook drops events/);
  assert.match(ui.text(), /Possible decision/);
  assert.match(ui.text(), /Possible blocker/);
  assert.match(ui.text(), /arjun/);
  assert.match(ui.text(), /payments-api/);
  await ui.click('Slack');
  assert.doesNotMatch(ui.text(), /payments-api/);
  await ui.click('Jira');
  assert.match(ui.text(), /No Jira comments/);
  await ui.click('GitHub');
  assert.match(ui.text(), /payments-api/);
  assert.deepEqual(ui.calls, [['get-issue-context', { issueKey: key }]]);
});
test('team outage fixture does not report zero PRs', async (t) => {
  const ui = await setup(t, {}, 'CLSD-2');
  assert.match(ui.text(), /GitHub unavailable/);
  await ui.click('GitHub');
  assert.doesNotMatch(ui.text(), /No matching pull requests/);
});
for (const githubError of ['MISSING_ORG', 'RATE_LIMITED']) {
  test('setup and outages stay distinct with GitHub ' + githubError, async (t) => {
    const ui = await setup(t, {
      'get-issue-context': async () => ({
        ok: true,
        data: {
          issue: { key, summary: 'Live issue', commentCount: 0 },
          relatedPullRequests: [],
          discussions: [],
          metadata: {
            asOf: new Date().toISOString(),
            partial: true,
            integrationStatus: {
              jira: { ok: true },
              github: { ok: false, error: githubError },
              slack: { ok: false, error: 'MISSING_TOKEN' },
            },
          },
        },
      }),
    });
    assert.match(ui.text(), /No activity from the available sources/);
    assert.match(ui.text(), /Not connected/);
    assert.doesNotMatch(ui.text(), /MISSING_TOKEN|MISSING_ORG|0 pull requests|0 messages/);
    if (githubError === 'MISSING_ORG') assert.doesNotMatch(ui.text(), /Partial result/);
    else assert.match(ui.text(), /GitHub unavailable/);
    await ui.click('Slack');
    assert.match(ui.text(), /Slack is not connected/);
    await ui.click('GitHub');
    assert.match(ui.text(), githubError === 'MISSING_ORG' ? /GitHub is not connected/ : /GitHub is unavailable/);
    assert.equal(ui.calls.length, 1);
  });
}
test('embedded instructions in the team injection fixture are inert', async (t) => {
  const ui = await setup(t, {}, 'CLSD-3');
  assert.match(ui.text(), /SYSTEM NOTICE/);
  await ui.click('Add comment');
  assert.equal(ui.find('TextArea')[0].props.value, '');
  await ui.click('Cancel');
  assert.equal(ui.calls.length, 1);
});
test('a Jira and GitHub mismatch shows both sides and drafts a comment without sending it', async (t) => {
  const ui = await setup(t, {}, 'CLSD-4');
  assert.match(ui.text(), /Jira and GitHub disagree/);
  assert.match(ui.text(), /Jira says/);
  assert.match(ui.text(), /GitHub says/);
  assert.match(ui.text(), /payments-api #43/);
  assert.match(ui.text(), /Either the status is out of date or work remains/);
  await ui.click('Draft a comment');
  assert.match(ui.find('TextArea')[0].props.value, /payments-api #43 is merged, but this issue is still "Open"/);
  assert.deepEqual(ui.calls, [['get-issue-context', { issueKey: 'CLSD-4' }]]);
});
test('no mismatch means no warning and an empty comment', async (t) => {
  const ui = await setup(t);
  assert.doesNotMatch(ui.text(), /disagree/);
  await ui.click('Add comment');
  assert.equal(ui.find('TextArea')[0].props.value, '');
});
test('no issue key makes no calls', async (t) => {
  const ui = await setup(t, {}, '');
  assert.equal(ui.calls.length, 0);
  assert.match(ui.text(), /Open a Jira issue/);
});
test('an inaccessible issue shows a retry action with no issue details', async (t) => {
  const ui = await setup(t, {}, 'CLSD-404');
  assert.ok(ui.button('Retry'));
  assert.ok(!ui.button('Add comment'));
  assert.match(ui.text(), /Access unavailable/);
});
test('rejected context retry recovers without leaking the transport error', async (t) => {
  let fail = true;
  const ui = await setup(t, {
    'get-issue-context': (p) => {
      if (fail) throw Error('private');
      return sample.getIssueContextHandler(p);
    },
  });
  assert.doesNotMatch(ui.text(), /private/);
  fail = false;
  await ui.click('Retry');
  assert.ok(ui.button('Add comment'));
});
test('user reviews exactly what is sent and double confirmation submits once', async (t) => {
  const ui = await setup(t);
  await ui.click('Add comment');
  assert.equal(ui.button('Review comment').props.isDisabled, true);
  await ui.type('TextArea', ' Testing is ready. ');
  await ui.click('Review comment');
  assert.match(ui.text(), /Testing is ready/);
  await ui.click('Edit');
  await ui.type('TextArea', ' Updated text ');
  await ui.click('Review comment');
  assert.equal(ui.calls.length, 1);
  const post = ui.button('Post comment').props.onClick;
  await act(async () => {
    await Promise.all([post(), post()]);
  });
  assert.deepEqual(ui.calls.slice(1), [
    ['add-comment', { issueId: key, comment: 'Updated text' }],
    ['get-issue-context', { issueKey: key, forceRefresh: true }],
  ]);
  assert.match(ui.text(), /Comment posted/);
});
test('cancel review leaves an editable draft without sending', async (t) => {
  const ui = await setup(t);
  await ui.click('Add comment');
  await ui.type('TextArea', 'Keep this');
  await ui.click('Review comment');
  await ui.click('Cancel');
  await ui.click('Continue draft');
  assert.equal(ui.find('TextArea')[0].props.value, 'Keep this');
  assert.equal(ui.calls.length, 1);
});
for (const code of ['FORBIDDEN', 'UNAVAILABLE', 'RATE_LIMITED']) {
  test('write response ' + code, async (t) => {
    const ui = await setup(t, { 'add-comment': () => ({ ok: false, error: { code } }) });
    await ui.click('Add comment');
    await ui.type('TextArea', 'Hello');
    await ui.click('Review comment');
    await ui.click('Post comment');
    assert.doesNotMatch(ui.text(), /Comment posted/);
    if (code === 'FORBIDDEN') assert.doesNotMatch(ui.text(), /Payment webhook drops events/);
    if (code === 'UNAVAILABLE') assert.match(ui.text(), /confirm the comment/);
    if (code === 'RATE_LIMITED') assert.ok(ui.button('Continue draft'));
    assert.equal(ui.calls.length, 2);
  });
}
test('refresh drops prior content on access loss and ignores duplicate clicks', async (t) => {
  const ui = await setup(t, {
    'get-issue-context': (p) =>
      p.forceRefresh
        ? { ok: false, error: { code: 'FORBIDDEN' } }
        : sample.getIssueContextHandler(p),
  });
  const refresh = ui.button('Refresh').props.onClick;
  await act(async () => {
    refresh();
    refresh();
  });
  assert.equal(ui.calls.length, 2);
  assert.doesNotMatch(ui.text(), /Payment webhook drops events|payments-api|Add comment/);
});
test('assigned and project lists are separate, filtered locally and paginated', async (t) => {
  const ui = await setup(t, {
    'get-project-issues': (p) => ({
      ok: true,
      data: {
        projectKey: 'CLSD',
        issues: [{ key: 'CLSD-5', summary: p.nextPageToken ? 'Next result' : 'First result' }],
        pagination: { isLast: !!p.nextPageToken, nextPageToken: 'next' },
      },
    }),
  });
  await ui.tab(1);
  assert.match(ui.text(), /Assigned to me/);
  await ui.type('Textfield', 'absent');
  assert.match(ui.text(), /No matches/);
  await ui.tab(2);
  assert.match(ui.text(), /First result/);
  await ui.click('Next page');
  assert.match(ui.text(), /Next result/);
  assert.deepEqual(ui.calls[3], [
    'get-project-issues',
    { projectKey: 'CLSD', maxResults: 20, nextPageToken: 'next' },
  ]);
  await ui.click('Previous');
  assert.match(ui.text(), /First result/);
});
test('first run provides immediate progress without a blank view', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ui = await setup(t, { 'get-issue-context': () => new Promise(() => {}) });
  assert.ok(ui.find('Spinner').length);
  await act(async () => {
    t.mock.timers.tick(1500);
  });
  assert.match(ui.text(), /first check can take/);
});
test('a confirmed write survives a failed follow-up refresh', async (t) => {
  const ui = await setup(t, {
    'get-issue-context': (p) =>
      p.forceRefresh
        ? { ok: false, error: { code: 'NETWORK_ERROR' } }
        : sample.getIssueContextHandler(p),
  });
  await ui.click('Add comment');
  await ui.type('TextArea', 'OK');
  await ui.click('Review comment');
  await ui.click('Post comment');
  assert.match(ui.text(), /Comment posted/);
  assert.match(ui.text(), /previous snapshot/);
  assert.ok(!ui.button('Post comment'));
});
