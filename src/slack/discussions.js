/**
 * Slack discussion retrieval for our AI Developer Teammate backend.
 *
 * Uses Slack's official Web API `GET https://slack.com/api/search.messages`
 * to find messages mentioning a Jira issue key, returning structured JSON
 * with lightweight rule-based discussion signals.
 */

import { validateIssueKey } from '../jira/validation.js';
import {
  SLACK_API_BASE_URL,
  SlackIntegrationError,
  requestSlackJson,
} from './client.js';
import { mapSlackMessage, summarizeSignals } from './mappers.js';

const DEFAULT_COUNT = 20;
const MAX_COUNT = 100;

/**
 * Converts a caught SlackIntegrationError or unexpected error into our standard
 * structured failure envelope.
 *
 * @param {unknown} error
 * @returns {{ ok: false, error: object }}
 */
function formatErrorResponse(error) {
  if (error instanceof SlackIntegrationError) {
    const formatted = {
      code: error.code,
      status: error.status,
      message: error.message,
    };
    if (error.slackError !== undefined) {
      formatted.slackError = error.slackError;
    }
    if (error.needed !== undefined) {
      formatted.needed = error.needed;
    }
    if (error.retryAfter !== undefined) {
      formatted.retryAfter = error.retryAfter;
    }
    return { ok: false, error: formatted };
  }

  return {
    ok: false,
    error: {
      code: 'SLACK_ERROR',
      status: 500,
      message: error instanceof Error ? error.message : 'Failed to retrieve Slack discussions.',
    },
  };
}

/**
 * Searches Slack messages mentioning a Jira issue key and returns normalized
 * discussion records with channel, author, timestamp, permalink, and signals.
 *
 * @param {string} issueKey - Jira issue key (for example, ABC-104).
 * @param {object} [options={}]
 * @param {number} [options.count=20] - Results per page (1-100).
 * @param {number} [options.page=1] - One-based page number.
 * @param {object} [deps={}] - Optional overrides for unit tests (fetch, token, sleep, now).
 * @returns {Promise<{
 *   ok: true,
 *   data: {
 *     issueKey: string,
 *     discussions: Array<object>,
 *     pagination: { page: number, count: number, total: number, pageCount: number, hasMore: boolean },
 *     summary: { total: number, bySignal: Record<string, number> },
 *     metadata: { asOf: string }
 *   }
 * } | { ok: false, error: object }>}
 */
export async function getSlackDiscussions(issueKey, options = {}, deps = {}) {
  const keyResult = validateIssueKey(issueKey);
  if (!keyResult.ok) {
    return keyResult;
  }

  const count = options?.count ?? DEFAULT_COUNT;
  if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        status: 400,
        message: `count must be an integer between 1 and ${MAX_COUNT}.`,
      },
    };
  }

  const page = options?.page ?? 1;
  if (!Number.isInteger(page) || page < 1) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        status: 400,
        message: 'page must be a positive integer.',
      },
    };
  }

  const normalizedKey = keyResult.value;
  const now = deps.now || (() => new Date().toISOString());
  // Quote the issue key so Slack searches for the exact key token.
  const query = encodeURIComponent(`"${normalizedKey}"`);
  const url = `${SLACK_API_BASE_URL}/search.messages?query=${query}&sort=timestamp&sort_dir=desc&count=${count}&page=${page}`;

  try {
    const data = await requestSlackJson(url, deps);
    const messages = data?.messages ?? {};
    const matches = Array.isArray(messages.matches) ? messages.matches : [];
    const discussions = matches.map(mapSlackMessage);

    const paginationData = messages.pagination ?? {};
    const total = Number.isInteger(messages.total)
      ? messages.total
      : Number.isInteger(paginationData.total_count)
        ? paginationData.total_count
        : discussions.length;
    const currentPage = Number.isInteger(paginationData.page) ? paginationData.page : page;
    const pageCount = Number.isInteger(paginationData.page_count)
      ? paginationData.page_count
      : total > 0
        ? Math.ceil(total / count)
        : 0;

    return {
      ok: true,
      data: {
        issueKey: normalizedKey,
        discussions,
        pagination: {
          page: currentPage,
          count,
          total,
          pageCount,
          hasMore: currentPage < pageCount,
        },
        summary: summarizeSignals(discussions),
        metadata: {
          asOf: now(),
        },
      },
    };
  } catch (error) {
    return formatErrorResponse(error);
  }
}
