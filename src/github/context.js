/**
 * Aggregates and normalizes GitHub pull request context for a Jira issue.
 *
 * Calls getRelatedPRs() without making additional GitHub API requests and
 * converts failures into a partial context response so callers (such as an
 * AI teammate combining Jira + GitHub) can still degrade gracefully.
 */

import { validateIssueKey } from '../jira/validation.js';
import { GitHubIntegrationError } from './client.js';
import { getRelatedPRs } from './pullRequests.js';

/**
 * Derives a single clear lifecycle status (`open`, `closed`, or `merged`)
 * from a normalized pull request object.
 *
 * @param {object} pr
 * @returns {string | null}
 */
function derivePullRequestStatus(pr) {
  if (pr?.merged) {
    return 'merged';
  }

  if (pr?.state === 'open') {
    return 'open';
  }

  if (pr?.state === 'closed') {
    return 'closed';
  }

  return pr?.state ?? null;
}

/**
 * Normalizes a pull request object returned by getRelatedPRs() into the
 * context shape consumed by downstream orchestrators and agents.
 *
 * @param {object} pr
 * @returns {{
 *   number: number | null,
 *   title: string,
 *   description: string,
 *   repository: string | null,
 *   owner: string | null,
 *   author: string | null,
 *   url: string | null,
 *   status: string | null,
 *   state: string | null,
 *   merged: boolean,
 *   createdAt: string | null,
 *   updatedAt: string | null
 * }}
 */
function normalizeContextPullRequest(pr) {
  return {
    number: pr?.number ?? null,
    title: pr?.title ?? '',
    description: pr?.description ?? '',
    repository: pr?.repository ?? null,
    owner: pr?.owner ?? null,
    author: pr?.author ?? null,
    url: pr?.url ?? null,
    status: derivePullRequestStatus(pr),
    state: pr?.state ?? null,
    merged: Boolean(pr?.merged),
    createdAt: pr?.createdAt ?? null,
    updatedAt: pr?.updatedAt ?? null,
  };
}

/**
 * Converts an error from getRelatedPRs() into a clean serializable metadata object.
 *
 * @param {unknown} error
 * @returns {{ code: string, status: number, message: string, retryAfter?: number }}
 */
function formatContextError(error) {
  if (error instanceof GitHubIntegrationError) {
    const formatted = {
      code: error.code,
      status: error.status,
      message: error.message,
    };
    if (error.retryAfter !== undefined) {
      formatted.retryAfter = error.retryAfter;
    }
    return formatted;
  }

  return {
    code: 'GITHUB_ERROR',
    status: 500,
    message: error instanceof Error ? error.message : 'Failed to retrieve GitHub context.',
  };
}

/**
 * Retrieves normalized GitHub context for a Jira issue key.
 *
 * @param {string} issueKey - Jira issue key (for example, ABC-104).
 * @param {object} [options={}] - Options forwarded to getRelatedPRs().
 * @param {object} [deps={}] - Optional test overrides (getRelatedPRs, fetch, token, sleep, now).
 * @returns {Promise<{
 *   issueKey: string,
 *   pullRequests: Array<object>,
 *   metadata: {
 *     partial: boolean,
 *     asOf: string,
 *     error?: { code: string, status: number, message: string, retryAfter?: number }
 *   }
 * }>}
 */
export async function getGitHubContext(issueKey, options = {}, deps = {}) {
  // Validate upfront so invalid keys fail fast rather than being reported as a GitHub outage.
  const keyResult = validateIssueKey(issueKey);
  if (!keyResult.ok) {
    throw new GitHubIntegrationError(keyResult.error);
  }

  const normalizedKey = keyResult.value;
  const fetchRelatedPRs = deps.getRelatedPRs || getRelatedPRs;
  const now = deps.now || (() => new Date().toISOString());

  try {
    const relatedPRs = await fetchRelatedPRs(normalizedKey, options, deps);
    const items = Array.isArray(relatedPRs) ? relatedPRs : [];

    return {
      issueKey: normalizedKey,
      pullRequests: items.map(normalizeContextPullRequest),
      metadata: {
        partial: false,
        asOf: now(),
      },
    };
  } catch (error) {
    if (error instanceof GitHubIntegrationError && error.code === 'VALIDATION_ERROR') {
      throw error;
    }

    return {
      issueKey: normalizedKey,
      pullRequests: [],
      metadata: {
        partial: true,
        asOf: now(),
        error: formatContextError(error),
      },
    };
  }
}
