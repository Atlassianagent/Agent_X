/**
 * Input validation helpers for Jira backend requests.
 * Keeping validation in one place ensures bad inputs fail fast
 * before we spend a Forge invocation calling Jira's REST API.
 */

export const DEFAULT_MAX_RESULTS = 50;
export const MAX_RESULTS_LIMIT = 100;

// Jira project keys start with an uppercase letter followed by uppercase letters, digits, or underscores.
const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9_]*$/;

// Jira issue keys follow PROJECT_KEY-NUMBER format (e.g. DEV-123, CORE_2-45).
const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]*-\d+$/;

/**
 * Validates the shared maxResults page size bound (1-100).
 *
 * @param {number} maxResults
 * @returns {{ ok: true } | { ok: false, error: { code: string, status: number, message: string } }}
 */
function validateMaxResults(maxResults) {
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

  return { ok: true };
}

/**
 * Validates and normalizes a Jira issue key before making API requests.
 *
 * @param {string} issueKey
 * @returns {{ ok: true, value: string }
 *   | { ok: false, error: { code: string, status: number, message: string } }}
 */
export function validateIssueKey(issueKey) {
  if (typeof issueKey !== 'string') {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        status: 400,
        message: 'issueKey must be a non-empty string.',
      },
    };
  }

  const normalized = issueKey.trim().toUpperCase();
  if (!ISSUE_KEY_PATTERN.test(normalized)) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        status: 400,
        message: 'issueKey must match Jira key format (for example, PROJ-123).',
      },
    };
  }

  return { ok: true, value: normalized };
}

/**
 * Validates and normalizes a Jira project key before inserting it into JQL.
 *
 * @param {string} projectKey
 * @returns {{ ok: true, value: string }
 *   | { ok: false, error: { code: string, status: number, message: string } }}
 */
export function validateProjectKey(projectKey) {
  if (typeof projectKey !== 'string') {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        status: 400,
        message: 'projectKey must be a non-empty string.',
      },
    };
  }

  const normalized = projectKey.trim().toUpperCase();
  if (!PROJECT_KEY_PATTERN.test(normalized)) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        status: 400,
        message: 'projectKey must match Jira project key format (for example, PROJ).',
      },
    };
  }

  return { ok: true, value: normalized };
}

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
  const maxResultsValidation = validateMaxResults(maxResults);
  if (!maxResultsValidation.ok) {
    return maxResultsValidation;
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

/**
 * Validates offset-based pagination options for Jira's issue comments endpoint
 * (/rest/api/3/issue/{issueKey}/comment).
 *
 * @param {object} [options={}]
 * @param {number} [options.maxResults=50] - Number of comments per page (1-100).
 * @param {number} [options.startAt=0] - Zero-based index of the first comment to return.
 * @returns {{ ok: true, value: { maxResults: number, startAt: number } }
 *   | { ok: false, error: { code: string, status: number, message: string } }}
 */
export function validateCommentPagination(options = {}) {
  const { maxResults = DEFAULT_MAX_RESULTS, startAt = 0 } = options;

  const maxResultsValidation = validateMaxResults(maxResults);
  if (!maxResultsValidation.ok) {
    return maxResultsValidation;
  }

  if (!Number.isInteger(startAt) || startAt < 0) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        status: 400,
        message: 'startAt must be a non-negative integer.',
      },
    };
  }

  return {
    ok: true,
    value: { maxResults, startAt },
  };
}
