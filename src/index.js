import api, { route } from '@forge/api';
import {
  getAssignedIssues,
  getProjectIssues,
} from './jira/issues.js';
import { requestJiraWithHandling } from './jira/client.js';
import { validateIssueKey } from './jira/validation.js';
import { getGitHubContext } from './github/context.js';
import { GitHubIntegrationError } from './github/client.js';
import { getSlackDiscussions } from './slack/discussions.js';
import { getCachedIssueContext, verifyIssueAccess } from './storage/cache.js';

/**
 * Rovo action handler for `add-comment`.
 * Posts one plain-text comment as the requesting user and reports the outcome,
 * so the agent never claims a comment was added when Jira refused it.
 * Never log the comment text: it is user content.
 */
export async function addComment(payload = {}, _context = {}, deps = {}) {
  const input = payload ?? {};
  // The manifest input is named issueId, but the agent sends a key like ABC-123.
  const keyResult = validateIssueKey(input.issueId);
  if (!keyResult.ok) {
    return keyResult;
  }

  const text = typeof input.comment === 'string' ? input.comment.trim() : '';
  if (!text) {
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', status: 400, message: 'comment must be a non-empty string.' },
    };
  }

  const result = await requestJiraWithHandling(
    route`/rest/api/3/issue/${keyResult.value}/comment`,
    {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        body: {
          type: 'doc',
          version: 1,
          content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
        },
      }),
    },
    deps
  );
  if (!result.ok) {
    return result;
  }

  return { ok: true, data: { issueKey: keyResult.value, commentId: result.data?.id ?? null } };
}

export async function fetchComments(payload) {
  const issueId = payload.issueId;
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueId}/comment`, {
    headers: {
      'Accept': 'application/json'
    }
  });
  return response.json();
}

/**
 * Checks whether an optional action input was actually supplied.
 * Rovo agents may omit optional fields or send null/empty strings.
 *
 * @param {any} value
 * @returns {boolean}
 */
function hasInput(value) {
  return value !== undefined && value !== null && value !== '';
}

/**
 * Extracts optional token-based pagination inputs for Jira JQL search actions.
 *
 * @param {object | null | undefined} payload
 * @returns {{ maxResults?: number, nextPageToken?: string }}
 */
function buildSearchOptions(payload) {
  const input = payload ?? {};
  const options = {};

  if (hasInput(input.maxResults)) {
    options.maxResults = input.maxResults;
  }

  if (hasInput(input.nextPageToken)) {
    options.nextPageToken = input.nextPageToken;
  }

  return options;
}

/**
 * Extracts optional offset-based pagination inputs for Jira comment retrieval.
 *
 * @param {object | null | undefined} payload
 * @returns {{ maxResults?: number, startAt?: number }}
 */
function buildCommentOptions(payload) {
  const input = payload ?? {};
  const options = {};

  if (hasInput(input.maxResults)) {
    options.maxResults = input.maxResults;
  }

  if (hasInput(input.startAt)) {
    options.startAt = input.startAt;
  }

  if (typeof input.forceRefresh === 'boolean') {
    options.forceRefresh = input.forceRefresh;
  }

  return options;
}

/**
 * Extracts optional pagination inputs for GitHub pull request lookup.
 *
 * @param {object | null | undefined} payload
 * @returns {{ perPage?: number }}
 */
function buildGitHubOptions(payload) {
  const input = payload ?? {};
  const options = {};

  if (hasInput(input.perPage)) {
    options.perPage = input.perPage;
  }

  return options;
}

/**
 * Extracts optional pagination inputs for Slack discussion lookup.
 *
 * @param {object | null | undefined} payload
 * @returns {{ count?: number, page?: number }}
 */
function buildSlackOptions(payload) {
  const input = payload ?? {};
  const options = {};

  if (hasInput(input.count)) {
    options.count = input.count;
  }

  if (hasInput(input.page)) {
    options.page = input.page;
  }

  return options;
}

/**
 * Rovo action handler for `get-assigned-issues`.
 * Delegates to getAssignedIssues(), which uses api.asUser() and validates inputs.
 */
export async function getAssignedIssuesHandler(payload = {}, _context = {}, deps = {}) {
  return getAssignedIssues(buildSearchOptions(payload), deps);
}

/**
 * Rovo action handler for `get-issue-context`.
 * Uses read-through KVS caching backed by the central Context Engine and
 * verifies the requesting user's Jira issue permission on every read.
 */
export async function getIssueContextHandler(payload = {}, _context = {}, deps = {}) {
  const input = payload ?? {};
  return getCachedIssueContext(input.issueKey, buildCommentOptions(input), deps);
}

/**
 * Rovo action handler for `get-project-issues`.
 * Delegates to getProjectIssues(), which validates projectKey and pagination inputs.
 */
export async function getProjectIssuesHandler(payload = {}, _context = {}, deps = {}) {
  const input = payload ?? {};
  return getProjectIssues(input.projectKey, buildSearchOptions(input), deps);
}

/**
 * Rovo action handler for `get-related-pull-requests`.
 * Verifies the requesting user's Jira access to issueKey before calling GitHub.
 */
export async function getRelatedPullRequestsHandler(payload = {}, _context = {}, deps = {}) {
  const input = payload ?? {};
  const keyResult = validateIssueKey(input.issueKey);
  if (!keyResult.ok) {
    return keyResult;
  }

  const accessResult = await verifyIssueAccess(keyResult.value, deps);
  if (!accessResult.ok) {
    return accessResult;
  }

  const fetchGitHub = deps.getGitHubContext || getGitHubContext;
  try {
    const context = await fetchGitHub(keyResult.value, buildGitHubOptions(input), deps);
    return {
      ok: true,
      data: context,
    };
  } catch (error) {
    if (error instanceof GitHubIntegrationError) {
      return {
        ok: false,
        error: {
          code: error.code,
          status: error.status,
          message: error.message,
          ...(error.retryAfter !== undefined ? { retryAfter: error.retryAfter } : {}),
        },
      };
    }

    return {
      ok: false,
      error: {
        code: 'GITHUB_ERROR',
        status: 500,
        message: error instanceof Error ? error.message : 'Failed to retrieve GitHub PRs.',
      },
    };
  }
}

/**
 * Rovo action handler for `get-slack-discussions`.
 * Verifies the requesting user's Jira access to issueKey before calling Slack.
 */
export async function getSlackDiscussionsHandler(payload = {}, _context = {}, deps = {}) {
  const input = payload ?? {};
  const keyResult = validateIssueKey(input.issueKey);
  if (!keyResult.ok) {
    return keyResult;
  }

  const accessResult = await verifyIssueAccess(keyResult.value, deps);
  if (!accessResult.ok) {
    return accessResult;
  }

  const fetchSlack = deps.getSlackDiscussions || getSlackDiscussions;
  return fetchSlack(keyResult.value, buildSlackOptions(input), deps);
}
