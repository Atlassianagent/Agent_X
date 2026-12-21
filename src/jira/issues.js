/**
 * Jira issue operations for our AI Developer Teammate backend.
 *
 * Increment 1: getAssignedIssues()
 */

import { route } from '@forge/api';
import { requestJiraWithHandling } from './client.js';
import { mapIssueSummary } from './mappers.js';
import { validatePagination } from './validation.js';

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
