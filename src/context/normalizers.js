/**
 * Pure normalization, deduplication, provenance, and compactness helpers
 * for the central AI Developer Teammate Context Engine.
 */

import { detectDiscussionSignals } from '../slack/mappers.js';

const MAX_DESCRIPTION_LENGTH = 800;
const MAX_TEXT_LENGTH = 500;
const MAX_PULL_REQUESTS = 25;
const MAX_DISCUSSIONS = 30;
const MAX_SIGNAL_ITEMS = 10;

// Matches ASCII control characters except tab (\x09) and newline (\x0A).
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_PATTERN = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

/**
 * Strips non-printable control characters, collapses excessive whitespace,
 * and caps length so external content stays safe and compact for LLMs.
 *
 * @param {string | null | undefined} value
 * @param {number} [maxLength=500]
 * @returns {string}
 */
export function sanitizeUntrustedText(value, maxLength = MAX_TEXT_LENGTH) {
  if (typeof value !== 'string') {
    return '';
  }

  const cleaned = value
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_CHAR_PATTERN, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  if (cleaned.length <= maxLength) {
    return cleaned;
  }

  return `${cleaned.slice(0, maxLength).trimEnd()}... [truncated]`;
}

/**
 * Normalizes a Jira issue payload into a compact, LLM-friendly fact object
 * (omitting raw ADF AST JSON to keep token usage low).
 *
 * @param {object} jiraData - `data` returned by src/jira/issues.js getIssueContext().
 * @returns {object}
 */
export function normalizeIssue(jiraData) {
  const issue = jiraData?.issue ?? {};
  const pagination = jiraData?.pagination ?? {};

  return {
    key: issue.key ?? null,
    summary: sanitizeUntrustedText(issue.summary, 300),
    description: sanitizeUntrustedText(issue.description?.text, MAX_DESCRIPTION_LENGTH),
    status: issue.status ?? null,
    statusCategory: issue.statusCategory ?? null,
    priority: issue.priority ?? null,
    issueType: issue.issueType ?? null,
    assignee: issue.assignee?.displayName ?? null,
    reporter: issue.reporter?.displayName ?? null,
    project: issue.project
      ? {
          key: issue.project.key ?? null,
          name: issue.project.name ?? null,
        }
      : null,
    created: issue.created ?? null,
    updated: issue.updated ?? null,
    commentCount: Number.isInteger(pagination.total)
      ? pagination.total
      : Array.isArray(jiraData?.comments)
        ? jiraData.comments.length
        : 0,
    kind: 'fact',
    source: 'jira',
  };
}

/**
 * Normalizes and deduplicates GitHub pull requests, preserving source URLs.
 *
 * @param {Array<object>} pullRequests
 * @returns {Array<object>}
 */
export function normalizePullRequests(pullRequests) {
  if (!Array.isArray(pullRequests)) {
    return [];
  }

  const seen = new Set();
  const normalized = [];

  for (const pr of pullRequests) {
    if (!pr) {
      continue;
    }

    const dedupeKey = pr.url || `${pr.repository ?? 'unknown'}#${pr.number ?? ''}`;
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);

    normalized.push({
      number: pr.number ?? null,
      title: sanitizeUntrustedText(pr.title, 250),
      description: sanitizeUntrustedText(pr.description, MAX_TEXT_LENGTH),
      repository: pr.repository ?? null,
      author: pr.author ?? null,
      status: pr.status ?? (pr.merged ? 'merged' : pr.state ?? null),
      url: pr.url ?? null,
      createdAt: pr.createdAt ?? null,
      updatedAt: pr.updatedAt ?? null,
      kind: 'fact',
      source: 'github',
    });

    if (normalized.length >= MAX_PULL_REQUESTS) {
      break;
    }
  }

  return normalized;
}

/**
 * Combines Jira comments and Slack messages into one deduplicated, compact
 * discussion timeline while preserving origin provenance.
 *
 * @param {Array<object>} jiraComments
 * @param {Array<object>} slackMessages
 * @returns {Array<object>}
 */
export function normalizeDiscussions(jiraComments, slackMessages) {
  const seen = new Set();
  const items = [];

  const pushUnique = (entry, dedupeKey) => {
    if (!entry.text || seen.has(dedupeKey)) {
      return;
    }
    seen.add(dedupeKey);
    items.push(entry);
  };

  for (const comment of Array.isArray(jiraComments) ? jiraComments : []) {
    const text = sanitizeUntrustedText(comment?.body?.text, MAX_TEXT_LENGTH);
    const id = comment?.id ? `jira:${comment.id}` : `jira:${text.toLowerCase()}`;
    pushUnique(
      {
        id,
        source: 'jira',
        author: comment?.author?.displayName ?? null,
        timestamp: comment?.created ?? null,
        channel: null,
        text,
        url: null,
        signals: detectDiscussionSignals(text),
        kind: 'fact',
      },
      id
    );
  }

  for (const message of Array.isArray(slackMessages) ? slackMessages : []) {
    const text = sanitizeUntrustedText(message?.text, MAX_TEXT_LENGTH);
    const channelName = message?.channel?.name ?? message?.channel?.id ?? null;
    const dedupeKey =
      message?.permalink ||
      (message?.ts
        ? `slack:${message?.channel?.id ?? ''}:${message.ts}`
        : `slack:${channelName ?? ''}:${text.toLowerCase()}`);

    const signals = Array.isArray(message?.signals)
      ? message.signals
      : detectDiscussionSignals(text);

    pushUnique(
      {
        id: message?.ts ? `slack:${message.ts}` : dedupeKey,
        source: 'slack',
        author: message?.author?.username ?? message?.author?.id ?? null,
        timestamp: message?.timestamp ?? message?.ts ?? null,
        channel: channelName,
        text,
        url: message?.permalink ?? null,
        signals,
        kind: 'fact',
      },
      dedupeKey
    );
  }

  // Sort newest first when timestamps are available, then cap for LLM compactness.
  items.sort((a, b) => {
    const timeA = a.timestamp ? Date.parse(a.timestamp) : 0;
    const timeB = b.timestamp ? Date.parse(b.timestamp) : 0;
    return (Number.isFinite(timeB) ? timeB : 0) - (Number.isFinite(timeA) ? timeA : 0);
  });

  return items.slice(0, MAX_DISCUSSIONS);
}

/**
 * Surfaces candidate technical decisions or potential blockers solely from
 * retrieved discussion messages that matched explicit keyword rules.
 * Never fabricates entries and clearly labels each item as `inferred_signal`.
 *
 * @param {Array<object>} discussions
 * @param {'technical_decision' | 'blocker'} signalKey
 * @returns {Array<object>}
 */
export function extractSignalCandidates(discussions, signalKey) {
  const seen = new Set();
  const candidates = [];

  for (const item of Array.isArray(discussions) ? discussions : []) {
    if (!item?.signals?.includes(signalKey)) {
      continue;
    }

    const dedupeKey = `${item.source}:${item.url ?? item.id}`;
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);

    candidates.push({
      statement: item.text,
      source: item.source,
      sourceId: item.id,
      author: item.author ?? null,
      channel: item.channel ?? null,
      timestamp: item.timestamp ?? null,
      url: item.url ?? null,
      kind: 'inferred_signal',
      basis: 'keyword_match',
    });

    if (candidates.length >= MAX_SIGNAL_ITEMS) {
      break;
    }
  }

  return candidates;
}

/**
 * Builds a flat, deduplicated list of source references across all integrations.
 *
 * @param {{
 *   issueKey: string,
 *   pullRequests: Array<object>,
 *   discussions: Array<object>
 * }} params
 * @returns {Array<{ source: string, type: string, ref: string, url: string | null }>}
 */
export function buildSources({ issueKey, pullRequests, discussions }) {
  const seen = new Set();
  const sources = [];

  const addSource = (entry) => {
    const key = `${entry.source}:${entry.type}:${entry.url ?? entry.ref}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    sources.push(entry);
  };

  addSource({
    source: 'jira',
    type: 'issue',
    ref: issueKey,
    url: null,
  });

  for (const pr of pullRequests) {
    addSource({
      source: 'github',
      type: 'pull_request',
      ref: `${pr.repository ?? 'github'}#${pr.number ?? ''}`,
      url: pr.url ?? null,
    });
  }

  for (const discussion of discussions) {
    if (discussion.source === 'slack') {
      addSource({
        source: 'slack',
        type: 'message',
        ref: discussion.channel ? `#${discussion.channel}` : discussion.id,
        url: discussion.url ?? null,
      });
    } else if (discussion.source === 'jira') {
      addSource({
        source: 'jira',
        type: 'comment',
        ref: discussion.id,
        url: discussion.url ?? null,
      });
    }
  }

  return sources;
}

/**
 * Identifies missing data or unavailable integrations so downstream callers
 * can transparently communicate gaps to users.
 *
 * @param {{
 *   issue: object,
 *   relatedPullRequests: Array<object>,
 *   discussions: Array<object>,
 *   githubOk: boolean,
 *   slackOk: boolean
 * }} params
 * @returns {Array<string>}
 */
export function identifyMissingInformation({
  issue,
  relatedPullRequests,
  discussions,
  githubOk,
  slackOk,
}) {
  const missing = [];

  if (!issue?.description) {
    missing.push('issue_description');
  }

  if (!issue?.assignee) {
    missing.push('assignee');
  }

  if (!githubOk) {
    missing.push('github_context_unavailable');
  } else if (relatedPullRequests.length === 0) {
    missing.push('github_pull_requests');
  }

  if (!slackOk) {
    missing.push('slack_context_unavailable');
  } else if (!discussions.some((d) => d.source === 'slack')) {
    missing.push('slack_discussions');
  }

  return missing;
}
