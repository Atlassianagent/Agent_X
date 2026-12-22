/**
 * Key builders for Forge Key-Value Storage (KVS).
 *
 * Enforces strict separation between:
 * - Shared project/issue cache data: `cache:project:{PROJECT_KEY}:issue:{ISSUE_KEY}`
 * - Project-scoped data:             `cache:project:{PROJECT_KEY}:meta`
 * - Per-user preferences:            `user:{ACCOUNT_ID}:prefs`
 *
 * All generated keys conform to Forge KVS key restrictions:
 * length 2-500 and pattern `/^(?!\s+$)[a-zA-Z0-9:._\s-#]+$/`.
 */

import { validateIssueKey, validateProjectKey } from '../jira/validation.js';

const ACCOUNT_ID_PATTERN = /^[a-zA-Z0-9:._-]+$/;
const MAX_KVS_KEY_LENGTH = 500;

/**
 * Checks that a built KVS key respects Forge's maximum length limit.
 *
 * @param {string} key
 * @returns {{ ok: true, value: string } | { ok: false, error: object }}
 */
function assertKeyLength(key) {
  if (key.length < 2 || key.length > MAX_KVS_KEY_LENGTH) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        status: 400,
        message: `Cache key length must be between 2 and ${MAX_KVS_KEY_LENGTH} characters.`,
      },
    };
  }

  return { ok: true, value: key };
}

/**
 * Builds a project- and issue-scoped cache key for processed issue context.
 * Defaults `projectKey` to the prefix of `issueKey` (e.g. `ABC-104` -> `ABC`).
 *
 * @param {string} issueKey
 * @param {string} [projectKey]
 * @returns {{ ok: true, value: string, projectKey: string, issueKey: string }
 *   | { ok: false, error: object }}
 */
export function buildIssueContextCacheKey(issueKey, projectKey) {
  const issueResult = validateIssueKey(issueKey);
  if (!issueResult.ok) {
    return issueResult;
  }

  const normalizedIssueKey = issueResult.value;
  const derivedProjectKey = normalizedIssueKey.split('-')[0];
  const rawProjectKey = projectKey !== undefined ? projectKey : derivedProjectKey;

  const projectResult = validateProjectKey(rawProjectKey);
  if (!projectResult.ok) {
    return projectResult;
  }

  const normalizedProjectKey = projectResult.value;
  const key = `cache:project:${normalizedProjectKey}:issue:${normalizedIssueKey}`;
  const lengthCheck = assertKeyLength(key);
  if (!lengthCheck.ok) {
    return lengthCheck;
  }

  return {
    ok: true,
    value: key,
    projectKey: normalizedProjectKey,
    issueKey: normalizedIssueKey,
  };
}

/**
 * Builds a project-scoped cache key for shared project metadata.
 *
 * @param {string} projectKey
 * @returns {{ ok: true, value: string, projectKey: string } | { ok: false, error: object }}
 */
export function buildProjectCacheKey(projectKey) {
  const projectResult = validateProjectKey(projectKey);
  if (!projectResult.ok) {
    return projectResult;
  }

  const normalizedProjectKey = projectResult.value;
  const key = `cache:project:${normalizedProjectKey}:meta`;
  const lengthCheck = assertKeyLength(key);
  if (!lengthCheck.ok) {
    return lengthCheck;
  }

  return {
    ok: true,
    value: key,
    projectKey: normalizedProjectKey,
  };
}

/**
 * Builds a user-scoped key for personal preferences, keeping them strictly
 * isolated from shared project and issue cache entries.
 *
 * @param {string} accountId - Atlassian account ID of the requesting user.
 * @returns {{ ok: true, value: string, accountId: string } | { ok: false, error: object }}
 */
export function buildUserPreferencesKey(accountId) {
  if (typeof accountId !== 'string') {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        status: 400,
        message: 'accountId must be a non-empty string.',
      },
    };
  }

  const normalized = accountId.trim();
  if (!normalized || !ACCOUNT_ID_PATTERN.test(normalized)) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        status: 400,
        message: 'accountId contains invalid characters for storage.',
      },
    };
  }

  const key = `user:${normalized}:prefs`;
  const lengthCheck = assertKeyLength(key);
  if (!lengthCheck.ok) {
    return lengthCheck;
  }

  return {
    ok: true,
    value: key,
    accountId: normalized,
  };
}
