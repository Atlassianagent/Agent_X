/**
 * Input validation helpers for Jira backend requests.
 * Keeping validation in one place ensures bad inputs fail fast
 * before we spend a Forge invocation calling Jira's REST API.
 */

export const DEFAULT_MAX_RESULTS = 50;
export const MAX_RESULTS_LIMIT = 100;

/**
 * Validates pagination options for Jira's enhanced JQL search endpoint
 * (/rest/api/3/search/jql), which uses token-based pagination.
 *
 * @param {object} [options={}]
 * @param {number} [options.maxResults=50] - Number of issues per page (1-100).
 * @param {string} [options.nextPageToken] - Continuation token from a previous page.
 * @returns {{ ok: true, value: { maxResults: number, nextPageToken?: string } }
 *   | { ok: false, error: { code: string, status: number, message: string } }}
 */
export function validatePagination(options = {}) {
  const { maxResults = DEFAULT_MAX_RESULTS, nextPageToken } = options;

  // Enforce integer bounds that match Jira Cloud's standard page size limit.
  if (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > MAX_RESULTS_LIMIT) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        status: 400,
        message: `maxResults must be an integer between 1 and ${MAX_RESULTS_LIMIT}.`,
      },
    };
  }

  // Jira rejects non-string or empty tokens, so omit the field unless a valid token is passed.
  if (nextPageToken !== undefined) {
    if (typeof nextPageToken !== 'string' || nextPageToken.trim().length === 0) {
      return {
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          status: 400,
          message: 'nextPageToken must be a non-empty string when provided.',
        },
      };
    }

    return {
      ok: true,
      value: {
        maxResults,
        nextPageToken: nextPageToken.trim(),
      },
    };
  }

  return {
    ok: true,
    value: { maxResults },
  };
}
