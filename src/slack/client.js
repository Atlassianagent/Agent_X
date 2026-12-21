/**
 * Shared Slack Web API client for Forge backend functions.
 *
 * Uses @forge/api's fetch() (requiring `slack.com` under
 * permissions.external.fetch.backend in manifest.yml) and authenticates
 * with the encrypted Forge environment variable SLACK_TOKEN.
 *
 * Note: Slack's `search.messages` requires a User OAuth Token (`xoxp-...`)
 * with the `search:read` scope; bot tokens (`xoxb-...`) are rejected by Slack.
 */

import { fetch as forgeFetch } from '@forge/api';
import { setTimeout as delay } from 'node:timers/promises';

export const SLACK_API_BASE_URL = 'https://slack.com/api';
const MAX_RETRIES = 2;
const BASE_RETRY_DELAY_MS = 500;
const MAX_RETRY_WAIT_SECONDS = 10;

const UNAUTHORIZED_ERRORS = new Set([
  'invalid_auth',
  'not_authed',
  'token_revoked',
  'token_expired',
  'account_inactive',
]);

const FORBIDDEN_ERRORS = new Set([
  'missing_scope',
  'not_allowed_token_type',
  'restricted_action',
  'no_permission',
]);

/**
 * Structured error returned/thrown by Slack integration helpers.
 */
export class SlackIntegrationError extends Error {
  /**
   * @param {{
   *   code: string,
   *   status: number,
   *   message: string,
   *   slackError?: string,
   *   needed?: string,
   *   retryAfter?: number
   * }} details
   */
  constructor({ code, status, message, slackError, needed, retryAfter }) {
    super(message);
    this.name = 'SlackIntegrationError';
    this.code = code;
    this.status = status;
    if (slackError !== undefined) {
      this.slackError = slackError;
    }
    if (needed !== undefined) {
      this.needed = needed;
    }
    if (retryAfter !== undefined) {
      this.retryAfter = retryAfter;
    }
  }
}

/**
 * Reads a numeric Retry-After header (in seconds) if Slack provided one.
 *
 * @param {Headers | { get?: Function } | undefined} headers
 * @returns {number | null}
 */
function getRetryAfterSeconds(headers) {
  const raw = headers?.get?.('retry-after');
  if (!raw) {
    return null;
  }

  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

/**
 * Resolves the Slack token from Forge's encrypted environment variable.
 *
 * @param {object} [deps={}]
 * @returns {string}
 */
export function getSlackToken(deps = {}) {
  const rawToken = deps.token !== undefined ? deps.token : process.env.SLACK_TOKEN;
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';

  if (!token) {
    throw new SlackIntegrationError({
      code: 'MISSING_TOKEN',
      status: 500,
      message: 'SLACK_TOKEN environment variable is not configured.',
    });
  }

  return token;
}

/**
 * Maps a Slack API error payload (`{ ok: false, error, needed?, provided? }`)
 * into a structured SlackIntegrationError.
 *
 * @param {object} data
 * @param {number} httpStatus
 * @param {number | null} retryAfterSeconds
 * @returns {SlackIntegrationError}
 */
function mapSlackErrorPayload(data, httpStatus, retryAfterSeconds) {
  const slackError = data?.error || 'unknown_error';

  if (slackError === 'ratelimited') {
    return new SlackIntegrationError({
      code: 'RATE_LIMITED',
      status: 429,
      message: 'Slack API rate limit exceeded. Please try again shortly.',
      slackError,
      retryAfter: retryAfterSeconds ?? undefined,
    });
  }

  if (UNAUTHORIZED_ERRORS.has(slackError)) {
    return new SlackIntegrationError({
      code: 'UNAUTHORIZED',
      status: 401,
      message: `Slack authentication failed (${slackError}). Verify the configured SLACK_TOKEN.`,
      slackError,
    });
  }

  if (FORBIDDEN_ERRORS.has(slackError)) {
    let message = `Slack denied access (${slackError}).`;
    if (slackError === 'missing_scope' && data?.needed) {
      message = `Slack token is missing required scope: ${data.needed}.`;
    } else if (slackError === 'not_allowed_token_type') {
      message =
        'Slack search.messages requires a User OAuth Token (xoxp-) with search:read scope; bot tokens (xoxb-) are not supported.';
    }

    return new SlackIntegrationError({
      code: 'FORBIDDEN',
      status: 403,
      message,
      slackError,
      needed: data?.needed,
    });
  }

  return new SlackIntegrationError({
    code: 'SLACK_API_ERROR',
    status: httpStatus >= 400 ? httpStatus : 502,
    message: `Slack API error: ${slackError}.`,
    slackError,
  });
}

/**
 * Performs an authenticated GET request to Slack's Web API, handling both
 * HTTP errors and Slack's `{ ok: false, error: "..." }` envelope.
 *
 * @param {string} url
 * @param {object} [deps={}] - Optional overrides for unit tests (fetch, token, sleep).
 * @returns {Promise<object>} Parsed Slack JSON response with `ok: true`.
 */
export async function requestSlackJson(url, deps = {}) {
  const token = getSlackToken(deps);
  const executeFetch = deps.fetch || forgeFetch;
  const sleep = deps.sleep || delay;

  const headers = {
    Accept: 'application/json',
    Authorization: `Bearer ${token}`,
  };

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let response;
    try {
      response = await executeFetch(url, {
        method: 'GET',
        headers,
      });
    } catch (error) {
      throw new SlackIntegrationError({
        code: 'NETWORK_ERROR',
        status: 500,
        message: error?.message || 'Failed to communicate with Slack.',
      });
    }

    if (response.status === 429) {
      const retryAfterSeconds = getRetryAfterSeconds(response.headers);
      const waitTooLong =
        retryAfterSeconds !== null && retryAfterSeconds > MAX_RETRY_WAIT_SECONDS;

      if (attempt === MAX_RETRIES || waitTooLong) {
        throw new SlackIntegrationError({
          code: 'RATE_LIMITED',
          status: 429,
          message: 'Slack API rate limit exceeded. Please try again shortly.',
          slackError: 'ratelimited',
          retryAfter: retryAfterSeconds ?? undefined,
        });
      }

      const waitMs =
        retryAfterSeconds !== null
          ? retryAfterSeconds * 1000
          : BASE_RETRY_DELAY_MS * 2 ** attempt;
      await sleep(waitMs);
      continue;
    }

    let data;
    try {
      data = await response.json();
    } catch {
      throw new SlackIntegrationError({
        code: 'INVALID_RESPONSE',
        status: response.status,
        message: 'Slack returned a response that could not be parsed as JSON.',
      });
    }

    if (!response.ok) {
      if (data && data.ok === false && data.error) {
        throw mapSlackErrorPayload(data, response.status, getRetryAfterSeconds(response.headers));
      }

      if (response.status === 401) {
        throw new SlackIntegrationError({
          code: 'UNAUTHORIZED',
          status: 401,
          message: 'Slack authentication failed. Verify the configured SLACK_TOKEN.',
        });
      }

      if (response.status === 403) {
        throw new SlackIntegrationError({
          code: 'FORBIDDEN',
          status: 403,
          message: 'Slack token does not have permission to perform this request.',
        });
      }

      throw new SlackIntegrationError({
        code: 'SLACK_API_ERROR',
        status: response.status,
        message: `Slack API request failed with HTTP status ${response.status}.`,
      });
    }

    if (data?.ok === false) {
      const retryAfterSeconds = getRetryAfterSeconds(response.headers);
      if (data.error === 'ratelimited' && attempt < MAX_RETRIES) {
        const waitTooLong =
          retryAfterSeconds !== null && retryAfterSeconds > MAX_RETRY_WAIT_SECONDS;
        if (!waitTooLong) {
          const waitMs =
            retryAfterSeconds !== null
              ? retryAfterSeconds * 1000
              : BASE_RETRY_DELAY_MS * 2 ** attempt;
          await sleep(waitMs);
          continue;
        }
      }

      throw mapSlackErrorPayload(data, response.status, retryAfterSeconds);
    }

    return data;
  }

  throw new SlackIntegrationError({
    code: 'RATE_LIMITED',
    status: 429,
    message: 'Slack API rate limit exceeded. Please try again shortly.',
    slackError: 'ratelimited',
  });
}
