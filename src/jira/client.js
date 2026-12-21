/**
 * Shared Jira REST API client wrapper for Forge backend functions.
 *
 * Uses Forge's api.asUser().requestJira() so Jira automatically applies
 * the logged-in user's permissions without any custom authentication logic.
 */

import api from '@forge/api';
import { setTimeout as delay } from 'node:timers/promises';

const MAX_RETRIES = 2;
const BASE_RETRY_DELAY_MS = 500;
const MAX_RETRY_WAIT_SECONDS = 10;

/**
 * Reads a numeric Retry-After header (in seconds) if Jira provided one.
 *
 * @param {Headers | { get?: Function } | undefined} headers
 * @returns {number | null}
 */
function getRetryAfterSeconds(headers) {
  const rawValue = headers?.get?.('Retry-After');
  if (!rawValue) {
    return null;
  }

  const seconds = Number(rawValue);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

/**
 * Extracts a short, readable error message from a non-OK Jira response
 * without crashing if the body is empty or not valid JSON.
 *
 * @param {Response} response
 * @returns {Promise<string>}
 */
async function readErrorDetail(response) {
  try {
    const text = await response.text();
    if (!text) {
      return '';
    }

    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed.errorMessages) && parsed.errorMessages.length > 0) {
        return parsed.errorMessages.join('; ');
      }
      if (parsed.message) {
        return parsed.message;
      }
    } catch {
      // Response body was plain text rather than JSON; return a short snippet.
      return text.slice(0, 200);
    }

    return text.slice(0, 200);
  } catch {
    return '';
  }
}

/**
 * Converts Jira HTTP error statuses into consistent structured error objects.
 *
 * @param {number} status
 * @param {string} detail
 * @param {number | null} retryAfterSeconds
 * @returns {{ code: string, status: number, message: string, retryAfter?: number }}
 */
function mapHttpError(status, detail, retryAfterSeconds) {
  if (status === 401) {
    return {
      code: 'UNAUTHORIZED',
      status,
      message: 'Jira authentication failed. Please ensure the user session is valid.',
    };
  }

  if (status === 403) {
    return {
      code: 'FORBIDDEN',
      status,
      message: 'You do not have permission to access this Jira resource.',
    };
  }

  if (status === 404) {
    return {
      code: 'NOT_FOUND',
      status,
      message: 'The requested Jira resource was not found or is not accessible.',
    };
  }

  if (status === 429) {
    const error = {
      code: 'RATE_LIMITED',
      status,
      message: 'Jira API rate limit exceeded. Please try again shortly.',
    };
    if (retryAfterSeconds !== null) {
      error.retryAfter = retryAfterSeconds;
    }
    return error;
  }

  return {
    code: 'JIRA_API_ERROR',
    status,
    message: detail || `Jira API request failed with HTTP status ${status}.`,
  };
}

/**
 * Calls Jira via api.asUser().requestJira() with simple 429 retry handling
 * and normalized JSON responses.
 *
 * @param {object} jiraRoute - Route created with Forge's `route` template tag.
 * @param {object} [options={}] - Standard fetch options (method, headers, body).
 * @param {object} [deps={}] - Optional overrides for unit testing (requestJira, sleep).
 * @returns {Promise<{ ok: true, data: any } | { ok: false, error: object }>}
 */
export async function requestJiraWithHandling(jiraRoute, options = {}, deps = {}) {
  // Resolve api.asUser() lazily so importing this module in tests never requires Forge runtime context.
  const executeRequest =
    deps.requestJira ||
    ((targetRoute, fetchOptions) => api.asUser().requestJira(targetRoute, fetchOptions));
  const sleep = deps.sleep || delay;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let response;
    try {
      response = await executeRequest(jiraRoute, options);
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'NETWORK_ERROR',
          status: 500,
          message: error?.message || 'Failed to communicate with Jira.',
        },
      };
    }

    if (response.ok) {
      try {
        const data = await response.json();
        return { ok: true, data };
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            status: response.status,
            message: 'Jira returned a response that could not be parsed as JSON.',
          },
        };
      }
    }

    // Handle Jira rate limiting (429) with a small bounded retry.
    if (response.status === 429) {
      const retryAfterSeconds = getRetryAfterSeconds(response.headers);
      const waitTooLong =
        retryAfterSeconds !== null && retryAfterSeconds > MAX_RETRY_WAIT_SECONDS;

      // Return immediately if we've exhausted retries or Jira asks us to wait too long
      // for a single Forge function invocation.
      if (attempt === MAX_RETRIES || waitTooLong) {
        return {
          ok: false,
          error: mapHttpError(429, '', retryAfterSeconds),
        };
      }

      const waitMs =
        retryAfterSeconds !== null
          ? retryAfterSeconds * 1000
          : BASE_RETRY_DELAY_MS * 2 ** attempt;
      await sleep(waitMs);
      continue;
    }

    const detail = await readErrorDetail(response);
    return {
      ok: false,
      error: mapHttpError(response.status, detail, null),
    };
  }

  return {
    ok: false,
    error: mapHttpError(429, '', null),
  };
}
