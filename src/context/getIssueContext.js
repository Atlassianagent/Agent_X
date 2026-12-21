/**
 * Central Context Engine for the AI Developer Teammate.
 *
 * Combines Jira issue context (details + comments) with related GitHub pull
 * requests into a single structured response. Reuses existing Jira and GitHub
 * modules without duplicating API logic, and degrades gracefully if GitHub fails
 * so Jira data is never lost.
 */

import { getIssueContext as getJiraIssueContext } from '../jira/issues.js';
import { validateIssueKey } from '../jira/validation.js';
import { getGitHubContext } from '../github/context.js';

/**
 * Builds a fallback partial GitHub context object if an unexpected error escapes
 * the GitHub context layer.
 *
 * @param {string} issueKey
 * @param {unknown} error
 * @param {string} asOf
 * @returns {object}
 */
function buildFallbackGitHubContext(issueKey, error, asOf) {
  return {
    issueKey,
    pullRequests: [],
    metadata: {
      partial: true,
      asOf,
      error: {
        code: error?.code || 'GITHUB_ERROR',
        status: error?.status || 500,
        message:
          error instanceof Error
            ? error.message
            : 'Failed to retrieve GitHub context.',
      },
    },
  };
}

/**
 * Retrieves unified development context for a Jira issue from Jira and GitHub.
 *
 * - Fetches Jira issue details and comments first; if Jira fails (for example,
 *   invalid key, 401, 403, 404, or 429), returns that error immediately without
 *   calling GitHub.
 * - Fetches GitHub pull request context next; if GitHub fails, preserves all
 *   Jira data and marks the response as partial (`metadata.partial: true`).
 *
 * @param {string} issueKey - Jira issue key (for example, ABC-104).
 * @param {object} [options={}]
 * @param {number} [options.maxResults=50] - Max Jira comments per page (1-100).
 * @param {number} [options.startAt=0] - Zero-based Jira comment offset.
 * @param {number} [options.perPage] - Optional GitHub search page size (1-100).
 * @param {object} [deps={}] - Optional overrides for unit testing.
 * @returns {Promise<{
 *   ok: true,
 *   data: {
 *     issueKey: string,
 *     jira: { issue: object, comments: Array<object>, pagination: object },
 *     github: { pullRequests: Array<object>, metadata: object },
 *     sources: {
 *       jira: { ok: true },
 *       github: { ok: boolean, urls: Array<string> }
 *     },
 *     metadata: { partial: boolean, asOf: string, warnings?: Array<string> }
 *   }
 * } | { ok: false, error: object }>}
 */
export async function getIssueContext(issueKey, options = {}, deps = {}) {
  const keyResult = validateIssueKey(issueKey);
  if (!keyResult.ok) {
    return keyResult;
  }

  const normalizedKey = keyResult.value;
  const fetchJiraContext = deps.getJiraIssueContext || getJiraIssueContext;
  const fetchGitHubContext = deps.getGitHubContext || getGitHubContext;
  const now = deps.now || (() => new Date().toISOString());

  const jiraOptions = {};
  if (options?.maxResults !== undefined) {
    jiraOptions.maxResults = options.maxResults;
  }
  if (options?.startAt !== undefined) {
    jiraOptions.startAt = options.startAt;
  }

  const jiraResult = await fetchJiraContext(normalizedKey, jiraOptions, deps);
  if (!jiraResult.ok) {
    return jiraResult;
  }

  const githubOptions = {};
  if (options?.perPage !== undefined) {
    githubOptions.perPage = options.perPage;
  }

  let githubResult;
  try {
    githubResult = await fetchGitHubContext(normalizedKey, githubOptions, deps);
  } catch (error) {
    // Keep Jira data intact even if GitHub throws unexpectedly.
    githubResult = buildFallbackGitHubContext(normalizedKey, error, now());
  }

  const pullRequests = Array.isArray(githubResult?.pullRequests)
    ? githubResult.pullRequests
    : [];
  const githubMetadata = githubResult?.metadata ?? {
    partial: false,
    asOf: now(),
  };
  const githubPartial = Boolean(githubMetadata.partial);
  const pullRequestUrls = pullRequests.map((pr) => pr?.url).filter(Boolean);

  const metadata = {
    partial: githubPartial,
    asOf: now(),
  };

  if (githubPartial) {
    const reason =
      githubMetadata.error?.message || 'GitHub pull request context could not be retrieved.';
    metadata.warnings = [`GitHub context unavailable: ${reason}`];
  }

  return {
    ok: true,
    data: {
      issueKey: normalizedKey,
      jira: jiraResult.data,
      github: {
        pullRequests,
        metadata: githubMetadata,
      },
      sources: {
        jira: {
          ok: true,
        },
        github: {
          ok: !githubPartial,
          urls: pullRequestUrls,
        },
      },
      metadata,
    },
  };
}
