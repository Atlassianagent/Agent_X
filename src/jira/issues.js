/**
 * Jira issue operations for our AI Developer Teammate backend.
 *
 * Increment 1: getAssignedIssues()
 * Increment 2: getIssueContext()
 * Increment 3: getProjectIssues()
 */

import { route } from '@forge/api';
import { requestJiraWithHandling } from './client.js';
import { mapComment, mapIssueDetails, mapIssueSummary } from './mappers.js';
import {
  validateCommentPagination,
  validateIssueKey,
  validatePagination,
  validateProjectKey,
} from './validation.js';

// Only request the fields we actually return; /rest/api/3/search/jql returns IDs only by default.
const ASSIGNED_ISSUES_FIELDS = ['summary', 'status', 'priority', 'assignee'];

// currentUser() resolves to the logged-in user when called with api.asUser().requestJira().
const ASSIGNED_ISSUES_JQL = 'assignee = currentUser() ORDER BY updated DESC';

/**
 * Fetches one page of Jira issues assigned to the currently logged-in user.
 *
 * @param {object} [options={}]
 * @param {number} [options.maxResults=50] - Maximum number of issues to return (1-100).
 * @param {string} [options.nextPageToken] - Token returned by a previous page.
 * @param {object} [deps={}] - Optional dependency overrides for unit tests.
 * @returns {Promise<{
 *   ok: true,
 *   data: {
 *     issues: Array<object>,
 *     pagination: { maxResults: number, isLast: boolean, nextPageToken: string | null }
 *   }
 * } | { ok: false, error: object }>}
 */
export async function getAssignedIssues(options = {}, deps = {}) {
  const paginationResult = validatePagination(options);
  if (!paginationResult.ok) {
    return paginationResult;
  }

  const { maxResults, nextPageToken } = paginationResult.value;

  const body = {
    jql: ASSIGNED_ISSUES_JQL,
    fields: ASSIGNED_ISSUES_FIELDS,
    maxResults,
  };

  // Omit nextPageToken on the first page rather than sending null.
  if (nextPageToken) {
    body.nextPageToken = nextPageToken;
  }

  const response = await requestJiraWithHandling(
    route`/rest/api/3/search/jql`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    deps
  );

  if (!response.ok) {
    return response;
  }

  const rawIssues = Array.isArray(response.data?.issues) ? response.data.issues : [];

  return {
    ok: true,
    data: {
      issues: rawIssues.map(mapIssueSummary),
      pagination: {
        maxResults,
        isLast: Boolean(response.data?.isLast),
        nextPageToken: response.data?.nextPageToken ?? null,
      },
    },
  };
}

/**
 * Fetches full context for a single Jira issue along with one page of comments.
 * Requests the issue first so invalid/missing/unauthorized keys fail fast without
 * spending a second API call on comments.
 *
 * @param {string} issueKey - Jira issue key (for example, DEV-123).
 * @param {object} [options={}]
 * @param {number} [options.maxResults=50] - Maximum number of comments to return (1-100).
 * @param {number} [options.startAt=0] - Zero-based comment offset for pagination.
 * @param {object} [deps={}] - Optional dependency overrides for unit tests.
 * @returns {Promise<{
 *   ok: true,
 *   data: {
 *     issue: object,
 *     comments: Array<object>,
 *     pagination: { maxResults: number, startAt: number, total: number, isLast: boolean }
 *   }
 * } | { ok: false, error: object }>}
 */
export async function getIssueContext(issueKey, options = {}, deps = {}) {
  const keyResult = validateIssueKey(issueKey);
  if (!keyResult.ok) {
    return keyResult;
  }

  const paginationResult = validateCommentPagination(options);
  if (!paginationResult.ok) {
    return paginationResult;
  }

  const normalizedKey = keyResult.value;
  const { maxResults, startAt } = paginationResult.value;

  // Keep the comma-separated fields literal inside the route tag so commas are not URL-encoded.
  const issueResponse = await requestJiraWithHandling(
    route`/rest/api/3/issue/${normalizedKey}?fields=summary,description,status,priority,assignee,reporter,project,issuetype,created,updated`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    },
    deps
  );

  if (!issueResponse.ok) {
    return issueResponse;
  }

  const commentsResponse = await requestJiraWithHandling(
    route`/rest/api/3/issue/${normalizedKey}/comment?startAt=${startAt}&maxResults=${maxResults}&orderBy=created`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    },
    deps
  );

  if (!commentsResponse.ok) {
    return commentsResponse;
  }

  const rawComments = Array.isArray(commentsResponse.data?.comments)
    ? commentsResponse.data.comments
    : [];
  const returnedStartAt = Number.isInteger(commentsResponse.data?.startAt)
    ? commentsResponse.data.startAt
    : startAt;
  const returnedMaxResults = Number.isInteger(commentsResponse.data?.maxResults)
    ? commentsResponse.data.maxResults
    : maxResults;
  const total = Number.isInteger(commentsResponse.data?.total)
    ? commentsResponse.data.total
    : rawComments.length;

  return {
    ok: true,
    data: {
      issue: mapIssueDetails(issueResponse.data),
      comments: rawComments.map(mapComment),
      pagination: {
        maxResults: returnedMaxResults,
        startAt: returnedStartAt,
        total,
        isLast: returnedStartAt + rawComments.length >= total,
      },
    },
  };
}

// Keep the same minimal field set as assigned issues when listing a project's issues.
const PROJECT_ISSUES_FIELDS = ['summary', 'status', 'priority', 'assignee'];

/**
 * Fetches one page of Jira issues belonging to a specific project.
 *
 * @param {string} projectKey - Jira project key (for example, ABC).
 * @param {object} [options={}]
 * @param {number} [options.maxResults=50] - Maximum number of issues to return (1-100).
 * @param {string} [options.nextPageToken] - Token returned by a previous page.
 * @param {object} [deps={}] - Optional dependency overrides for unit tests.
 * @returns {Promise<{
 *   ok: true,
 *   data: {
 *     projectKey: string,
 *     issues: Array<object>,
 *     pagination: { maxResults: number, isLast: boolean, nextPageToken: string | null }
 *   }
 * } | { ok: false, error: object }>}
 */
export async function getProjectIssues(projectKey, options = {}, deps = {}) {
  const keyResult = validateProjectKey(projectKey);
  if (!keyResult.ok) {
    return keyResult;
  }

  const paginationResult = validatePagination(options);
  if (!paginationResult.ok) {
    return paginationResult;
  }

  const normalizedKey = keyResult.value;
  const { maxResults, nextPageToken } = paginationResult.value;

  // projectKey is strictly validated against PROJECT_KEY_PATTERN before interpolating into JQL.
  const body = {
    jql: `project = "${normalizedKey}" ORDER BY updated DESC`,
    fields: PROJECT_ISSUES_FIELDS,
    maxResults,
  };

  if (nextPageToken) {
    body.nextPageToken = nextPageToken;
  }

  const response = await requestJiraWithHandling(
    route`/rest/api/3/search/jql`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    deps
  );

  if (!response.ok) {
    return response;
  }

  const rawIssues = Array.isArray(response.data?.issues) ? response.data.issues : [];

  return {
    ok: true,
    data: {
      projectKey: normalizedKey,
      issues: rawIssues.map(mapIssueSummary),
      pagination: {
        maxResults,
        isLast: Boolean(response.data?.isLast),
        nextPageToken: response.data?.nextPageToken ?? null,
      },
    },
  };
}
