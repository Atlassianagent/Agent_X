export const isText = (v) => typeof v === 'string' && !!v.trim();
export const accessLost = (result) =>
  ['FORBIDDEN', 'NOT_FOUND', 'UNAUTHORIZED'].includes(result?.code);
export const rows = (value) =>
  Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [];
export function localDate(value) {
  if (!isText(value) || !Number.isFinite(Date.parse(value))) return '';
  return new Date(value).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function freshness(meta, now = Date.now()) {
  const age = now - Date.parse(meta.asOf);
  const known = Number.isFinite(age) && age >= -60000;
  const stale = meta.cache?.stale === true || !known || age > 86400000;
  const time = !known
    ? 'Time unavailable'
    : age < 60000
      ? 'just now'
      : age < 3600000
        ? Math.floor(age / 60000) + ' min ago'
        : age < 86400000
          ? Math.floor(age / 3600000) + ' h ago'
          : Math.floor(age / 86400000) + ' d ago';
  return {
    stale,
    label: (meta.cache?.hit ? 'Cached' : 'Fetched') + ' · ' + time,
    exact: localDate(meta.asOf),
  };
}

export function needsSetup(meta, source) {
  const status = meta.integrationStatus?.[source];
  return status?.ok === false && ['MISSING_ORG', 'MISSING_TOKEN'].includes(status.error);
}

export function unavailable(meta, source) {
  return (
    meta.integrationStatus?.[source]?.ok === false ||
    (Array.isArray(meta.missingInformation) &&
      meta.missingInformation.includes(source + '_context_unavailable')) ||
    (Array.isArray(meta.warnings) &&
      meta.warnings.some(
        (w) => isText(w) && w.toLowerCase().startsWith(source + ' context unavailable'),
      ))
  );
}

// Source URLs come from external messages. Keep links on the expected service.
export function linkFor(source, value) {
  if (!isText(value)) return '';
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
    if (
      source === 'github' &&
      url.hostname === 'github.com' &&
      /^\/[^/]+\/[^/]+\/pull\/\d+\/?$/.test(url.pathname)
    )
      return url.href;
    if (
      source === 'slack' &&
      url.hostname.endsWith('.slack.com') &&
      url.pathname.startsWith('/archives/')
    )
      return url.href;
  } catch {}
  return '';
}
export function signalGroups(data) {
  const groups = new Map();
  for (const [name, items] of [
    ['Possible blocker', data.potentialBlockers],
    ['Possible decision', data.technicalDecisions],
  ]) {
    for (const item of rows(items)) {
      if (!isText(item.statement)) continue;
      const key = JSON.stringify([item.sourceId, item.url, item.statement, item.author]);
      if (!groups.has(key)) groups.set(key, { ...item, labels: new Set() });
      groups.get(key).labels.add(name);
    }
  }
  return [...groups.values()].slice(0, 20);
}

export const pullRequestLabel = (pr) =>
  [isText(pr.repository) && pr.repository.split('/').pop(), Number.isInteger(pr.number) && '#' + pr.number]
    .filter(isText)
    .join(' ') || 'GitHub';

const MISMATCH_COPY = {
  merged_but_not_done: {
    message:
      'The code is merged, but the issue isn’t closed. Either the status is out of date or work remains.',
    draft: (code, status) =>
      `${code} is merged, but this issue is still "${status}". Is there more to do, or can it be closed?`,
  },
  not_started_but_pr_open: {
    message: 'Code is in review, but the issue hasn’t been started in Jira.',
    draft: (code, status) =>
      `${code} is open for review, but this issue is still "${status}". Should the status move forward?`,
  },
  done_but_pr_open: {
    message: 'The issue is done, but code is still waiting to be merged.',
    draft: (code, status) =>
      `This issue is "${status}", but ${code} is still open. Is that pull request still needed?`,
  },
};

// The backend decides whether there is a mismatch. This only words it for the panel.
export function mismatchFor(data) {
  const found = rows(data.mismatches)[0];
  if (!found || !Object.hasOwn(MISMATCH_COPY, found.type)) return null;
  const pullRequests = rows(data.relatedPullRequests)
    .filter((pr) => linkFor('github', pr.url) && Array.isArray(found.urls) && found.urls.includes(pr.url))
    .slice(0, 3)
    .map((pr) => ({ url: pr.url, status: pr.status, label: pullRequestLabel(pr) }));
  if (!pullRequests.length) return null;
  const { message, draft } = MISMATCH_COPY[found.type];
  const { status } = data.issue;
  return { status, pullRequests, message, draft: draft(pullRequests[0].label, status) };
}
