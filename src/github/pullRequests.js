/**
 * GitHub pull request lookup for our AI Developer Teammate backend.
 */

import { validateIssueKey } from '../jira/validation.js';
import {
  GITHUB_API_BASE_URL,
  GitHubIntegrationError,
  getGitHubOrg,
  requestGitHubJson,
} from './client.js';
import { hasNextPage, mapPullRequest, parseRepositoryInfo } from './mappers.js';

const DEFAULT_PER_PAGE = 100;
// GitHub Search API caps total accessible results at 1,000 items (10 pages of 100).
const MAX_SEARCH_PAGES = 10;

/**
 * Determines whether a pull request search item has been merged.
 * - Open PRs are never merged (no extra API call).
 * - If GitHub includes `pull_request.merged_at` in the search result, reuse it directly.
 * - Otherwise, fetch GET /repos/{owner}/{repo}/pulls/{pull_number} for closed PRs.
 *
 * @param {object} item
 * @param {object} deps
 * @returns {Promise<boolean>}
 */
async function resolveMergedStatus(item, deps) {
  if (item?.state !== 'closed') {
    return false;
  }

  // Search API payloads omit `merged_at` in some responses, so only trust it when explicitly present.
  if (item?.pull_request && Object.hasOwn(item.pull_request, 'merged_at')) {
    return Boolean(item.pull_request.merged_at);
  }

  const { owner, repo } = parseRepositoryInfo(item);
  if (!owner || !repo || !Number.isInteger(item?.number)) {
    return false;
  }

  const pullUrl = `${GITHUB_API_BASE_URL}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${item.number}`;
  const { data } = await requestGitHubJson(pullUrl, deps);
  return Boolean(data?.merged ?? data?.merged_at);
}

/**
 * Retrieves GitHub pull requests that mention the given Jira issue key.
 * Uses GET /search/issues restricted to pull requests (`is:pr`) and traverses
 * pagination using GitHub's `Link` header (up to GitHub's 1,000-result cap).
 *
 * @param {string} issueKey - Jira issue key (for example, ABC-104).
 * @param {object} [options={}]
 * @param {number} [options.perPage=100] - Results per search page (1-100).
 * @param {object} [deps={}] - Optional overrides for unit tests (fetch, token, sleep).
 * @returns {Promise<Array<{
 *   number: number,
 *   title: string,
 *   description: string,
 *   repository: string | null,
 *   owner: string | null,
 *   url: string | null,
 *   author: string | null,
 *   state: string | null,
 *   merged: boolean,
 *   createdAt: string | null,
 *   updatedAt: string | null
 * }>>}
 */
export async function getRelatedPRs(issueKey, options = {}, deps = {}) {
  // Reuse the shared Jira issue-key validator so both integrations enforce identical rules.
  const keyResult = validateIssueKey(issueKey);
  if (!keyResult.ok) {
    throw new GitHubIntegrationError(keyResult.error);
  }

  const perPage = options?.perPage ?? DEFAULT_PER_PAGE;
  if (!Number.isInteger(perPage) || perPage < 1 || perPage > DEFAULT_PER_PAGE) {
    throw new GitHubIntegrationError({
      code: 'VALIDATION_ERROR',
      status: 400,
      message: `perPage must be an integer between 1 and ${DEFAULT_PER_PAGE}.`,
    });
  }

  const normalizedKey = keyResult.value;
  // Quote the issue key so GitHub searches for the exact key token rather than splitting it.
  const query = encodeURIComponent(`"${normalizedKey}" is:pr org:${getGitHubOrg(deps)}`);
  const matchingItems = [];

  for (let page = 1; page <= MAX_SEARCH_PAGES; page += 1) {
    const searchUrl = `${GITHUB_API_BASE_URL}/search/issues?q=${query}&per_page=${perPage}&page=${page}`;
    const { data, headers } = await requestGitHubJson(searchUrl, deps);

    const items = Array.isArray(data?.items) ? data.items : [];
    for (const item of items) {
      // Defensive guard: only keep pull requests (items that include `pull_request`).
      if (item?.pull_request) {
        matchingItems.push(item);
      }
    }

    const linkHeader = headers?.get?.('link');
    const morePages = hasNextPage(linkHeader);
    if (!morePages || items.length === 0) {
      break;
    }
  }

  if (matchingItems.length === 0) {
    return [];
  }

  const pullRequests = [];
  for (const item of matchingItems) {
    const merged = await resolveMergedStatus(item, deps);
    pullRequests.push(mapPullRequest(item, merged));
  }

  return pullRequests;
}
