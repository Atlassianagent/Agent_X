import { isIssue } from './tools.js';

export const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
export const isText = (value) => typeof value === 'string' && !!value.trim();
export const accessLost = (result) =>
  ['FORBIDDEN', 'NOT_FOUND', 'UNAUTHORIZED'].includes(result?.code);

// Jira due dates are calendar dates. Parsing in the viewer's timezone can
// move a deadline a day earlier, especially west of UTC.
export function calendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const day = new Date(value);
  if (!Number.isFinite(day.valueOf()) || day.toISOString().slice(0, 10) !== value) return '';
  return day.toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
export function timestamp(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value) ||
    !calendarDate(value.slice(0, 10))
  )
    return NaN;
  return Date.parse(value);
}

export function freshness(result, now = Date.now()) {
  const time = timestamp(result.asOf);
  const diff = now - time;
  const known = Number.isFinite(time) && diff >= -60000;
  const minutes = Math.floor(diff / 60000);
  const age = !known
    ? 'Check time unknown'
    : minutes < 1
      ? 'Checked just now'
      : minutes < 60
        ? 'Checked ' + minutes + ' min ago'
        : 'Checked ' + Math.floor(minutes / 60) + ' h ago';
  const exact = known
    ? new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'long' })
    : '';
  const source = result.source === 'cache' ? 'Cached' : result.source === 'live' ? 'Live' : '';
  return {
    label: [source, age].filter(Boolean).join(' · '),
    exact,
    stale: !known || diff > 86400000 || !source,
  };
}

export function visibleRows(items) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  return items
    .filter((item) => {
      if (!isIssue(item?.issueKey) || seen.has(item.issueKey)) return false;
      seen.add(item.issueKey);
      return true;
    })
    .slice(0, 20);
}

// Only show alternatives provided by the tool. Ranking, permissions, remaining
// conflicts and the exact comment preview are not calculations for the panel.
export function alternatives(result, now = Date.now()) {
  const { data } = result;
  if (
    result.partial !== false ||
    freshness(result, now).stale ||
    !Array.isArray(data.options) ||
    !calendarDate(data.dueDate) ||
    !isCount(data.conflictCount) ||
    !data.conflictCount ||
    !Array.isArray(data.conflicts) ||
    data.conflicts.some((row) => !calendarDate(row?.dueDate) || !isCount(row?.gapDays)) ||
    visibleRows(data.conflicts).length !== Math.min(20, data.conflictCount)
  )
    return [];
  const dates = new Set();
  return data.options
    .filter((option) => {
      if (
        !calendarDate(option?.date) ||
        option.date >= data.dueDate ||
        dates.has(option.date) ||
        !isCount(option.remaining) ||
        option.remaining > data.conflictCount
      )
        return false;
      dates.add(option.date);
      return true;
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 2);
}
export function canPost(data, option) {
  return data.canComment === true && isText(option?.proposalId) && isText(option?.preview);
}
export function titleOf(row) {
  const title = row.untrustedText?.title ?? row.title;
  return isText(title) ? title : '';
}

// The strip is supplemental. Keep the dated list instead of cropping evidence
// when the comparison won't fit in the seven days ending on the due date.
export function handoffWeek(data, choices) {
  if (!choices.length || data.conflicts.length !== data.conflictCount) return [];
  const last = Date.parse(data.dueDate);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(last - (6 - i) * 86400000);
    const iso = date.toISOString().slice(0, 10);
    return {
      iso,
      weekday: date.toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short' }),
      day: String(date.getUTCDate()),
      blocked: data.conflicts.some((row) => row.dueDate === iso),
    };
  });
  const landmarks = new Set([data.dueDate, ...choices.map((c) => c.date)]);
  if (
    [...landmarks].some((date) => date < days[0].iso) ||
    data.conflicts.some(
      (row) =>
        row.dueDate < days[0].iso || row.dueDate > data.dueDate || landmarks.has(row.dueDate),
    )
  )
    return [];
  return days;
}
