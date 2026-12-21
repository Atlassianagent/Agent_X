/**
 * Data mapping helpers that convert raw Jira REST API payloads
 * into clean, compact JSON objects for our app and AI teammate.
 */

/**
 * Extracts basic user info from a Jira user object.
 * Returns null for unassigned fields instead of crashing on missing properties.
 *
 * @param {object | null | undefined} user
 * @returns {{ accountId: string | null, displayName: string | null } | null}
 */
export function mapUser(user) {
  if (!user) {
    return null;
  }

  return {
    accountId: user.accountId ?? null,
    displayName: user.displayName ?? null,
  };
}

/**
 * Maps a raw Jira search issue into the summary shape needed by list views.
 *
 * @param {object} issue - Raw issue object from /rest/api/3/search/jql.
 * @returns {{
 *   key: string | null,
 *   summary: string,
 *   status: string | null,
 *   priority: string | null,
 *   assignee: { accountId: string | null, displayName: string | null } | null
 * }}
 */
export function mapIssueSummary(issue) {
  const fields = issue?.fields ?? {};

  return {
    key: issue?.key ?? null,
    summary: fields.summary ?? '',
    status: fields.status?.name ?? null,
    priority: fields.priority?.name ?? null,
    assignee: mapUser(fields.assignee),
  };
}
