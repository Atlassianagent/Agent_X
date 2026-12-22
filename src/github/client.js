/**
 * Shared GitHub REST API client for Forge backend functions.
 *
 * Uses @forge/api's fetch() (requiring `api.github.com` under
 * permissions.external.fetch.backend in manifest.yml) and authenticates
 * with the encrypted Forge environment variable GITHUB_TOKEN.
 */

import { fetch as forgeFetch } from '@forge/api';
import { setTimeout as delay } from 'node:timers/promises';

export const GITHUB_API_BASE_URL = 'https://api.github.com';
const GITHUB_API_VERSION = '2022-11-28';
const USER_AGENT = 'ai-developer-teammate-forge-app';
const MAX_RETRIES = 2;
const BASE_RETRY_DELAY_MS = 500;
const MAX_RETRY_WAIT_SECONDS = 10;

/**
 * Structured error thrown by GitHub integration functions so callers
 * can handle validation, auth, rate-limit, and API failures consistently.
 */
export class GitHubIntegrationError extends Error {
  /**
   * @param {{ code: string, status: number, message: string, retryAfter?: number }} details
   */
  constructor({ code, status, message, retryAfter }) {
    super(message);
    this.name = 'GitHubIntegrationError';
    this.code = code;
    this.status = status;
    if (retryAfter !== undefined) {
      this.retryAfter = retryAfter;
    }
  }
}

/**
 * Reads a numeric Retry-After header (in seconds) when GitHub provides one.
 *
 * @param {Headers | { get?: Function } | undefined} headers
 * @returns {number | null}
 */
function getRetryAfterSeconds(headers) {
  const retryAfter = headers?.get?.('retry-after');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return seconds;
    }
  }

  return null;
}

/**
 * Determines whether a GitHub response represents a primary or secondary rate limit.
 * GitHub returns HTTP 429 or HTTP 403 with `x-ratelimit-remaining: 0` / `Retry-After`.
 *
 * @param {Response} response
 * @returns {boolean}
 */
function isRateLimitedResponse(response) {
  if (response.status === 429) {
    return true;
  }

  if (response.status === 403) {
    const remaining = response.headers?.get?.('x-ratelimit-remaining');
    const retryAfter = response.headers?.get?.('retry-after');
    return remaining === '0' || Boolean(retryAfter);
  }

  return false;
}

/**
 * Extracts a readable message from a GitHub API error body without throwing.
 *
 * @param {Response} response
 * @returns {Promise<string>}
 */
async function readGitHubErrorMessage(response) {
  try {
    const text = await response.text();
    if (!text) {
      return '';
    }

    try {
      const parsed = JSON.parse(text);
      if (parsed?.message) {
        return parsed.message;
      }
    } catch {
      return text.slice(0, 200);
    }

    return text.slice(0, 200);
  } catch {
    return '';
  }
}

/**
 * Resolves the GitHub token from Forge's encrypted environment variable.
 *
 * @param {object} [deps={}]
 * @returns {string}
 */
export function getGitHubToken(deps = {}) {
  const rawToken = deps.token !== undefined ? deps.token : process.env.GITHUB_TOKEN;
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';

  if (!token) {
    throw new GitHubIntegrationError({
      code: 'MISSING_TOKEN',
      status: 500,
      message: 'GITHUB_TOKEN environment variable is not configured.',
    });
  }

  return token;
}

/**
 * Resolves which GitHub organization to search. Without this limit an issue key
 * like ABC-1 matches pull requests from strangers' repositories.
 *
 * @param {object} [deps={}]
 * @returns {string}
 */
export function getGitHubOrg(deps = {}) {
  const rawOrg = deps.org !== undefined ? deps.org : process.env.GITHUB_ORG;
  const org = typeof rawOrg === 'string' ? rawOrg.trim() : '';

  // GitHub names only contain letters, digits and hyphens; anything else could alter the query.
  if (!/^[A-Za-z0-9-]+$/.test(org)) {
    throw new GitHubIntegrationError({
      code: 'MISSING_ORG',
      status: 500,
      message: 'GITHUB_ORG environment variable is not set to a valid GitHub organization name.',
    });
  }

  return org;
}

/**
 * Maps a non-OK GitHub HTTP response into a GitHubIntegrationError.
 *
 * @param {number} status
 * @param {string} detail
 * @param {number | null} retryAfterSeconds
 * @param {boolean} rateLimited
 * @returns {GitHubIntegrationError}
 */
function buildHttpError(status, detail, retryAfterSeconds, rateLimited) {
  if (rateLimited) {
    return new GitHubIntegrationError({
      code: 'RATE_LIMITED',
      status,
      message: 'GitHub API rate limit exceeded. Please try again shortly.',
      retryAfter: retryAfterSeconds ?? undefined,
    });
  }

  if (status === 401) {
    return new GitHubIntegrationError({
      code: 'UNAUTHORIZED',
      status,
      message: 'GitHub authentication failed. Verify the configured GITHUB_TOKEN.',
    });
  }

  if (status === 403) {
    return new GitHubIntegrationError({
      code: 'FORBIDDEN',
      status,
      message: detail || 'GitHub token does not have permission to access this resource.',
    });
  }

  if (status === 404) {
    return new GitHubIntegrationError({
      code: 'NOT_FOUND',
      status,
      message: detail || 'The requested GitHub resource was not found.',
    });
  }

  return new GitHubIntegrationError({
    code: 'GITHUB_API_ERROR',
    status,
    message: detail || `GitHub API request failed with HTTP status ${status}.`,
  });
}

/**
 * Performs an authenticated GET request to GitHub's REST API with bounded
 * rate-limit retries and structured error handling.
 *
 * @param {string} url - Full GitHub REST API URL.
 * @param {object} [deps={}] - Optional test overrides (fetch, token, sleep).
 * @returns {Promise<{ data: any, headers: Headers | object }>}
 */
export async function requestGitHubJson(url, deps = {}) {
  const token = getGitHubToken(deps);
  const executeFetch = deps.fetch || forgeFetch;
  const sleep = deps.sleep || delay;

  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': GITHUB_API_VERSION,
    'User-Agent': USER_AGENT,
  };

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let response;
    try {
      response = await executeFetch(url, {
        method: 'GET',
        headers,
      });
    } catch (error) {
      throw new GitHubIntegrationError({
        code: 'NETWORK_ERROR',
        status: 500,
        message: error?.message || 'Failed to communicate with GitHub.',
      });
    }

    if (response.ok) {
      try {
        const data = await response.json();
        return { data, headers: response.headers };
      } catch {
        throw new GitHubIntegrationError({
          code: 'INVALID_RESPONSE',
          status: response.status,
          message: 'GitHub returned a response that could not be parsed as JSON.',
        });
      }
    }

    const rateLimited = isRateLimitedResponse(response);
    if (rateLimited) {
      const retryAfterSeconds = getRetryAfterSeconds(response.headers);
      const waitTooLong =
        retryAfterSeconds !== null && retryAfterSeconds > MAX_RETRY_WAIT_SECONDS;

      if (attempt === MAX_RETRIES || waitTooLong) {
        throw buildHttpError(response.status, '', retryAfterSeconds, true);
      }

      const waitMs =
        retryAfterSeconds !== null
          ? retryAfterSeconds * 1000
          : BASE_RETRY_DELAY_MS * 2 ** attempt;
      await sleep(waitMs);
      continue;
    }

    const detail = await readGitHubErrorMessage(response);
    throw buildHttpError(response.status, detail, null, false);
  }

  throw buildHttpError(429, '', null, true);
}
