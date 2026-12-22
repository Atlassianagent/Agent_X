export const isIssue = (key) => typeof key === 'string' && /^[A-Z][A-Z0-9_]*-\d+$/.test(key);
const messages = {
  FORBIDDEN: 'You don’t have access to this Jira action.',
  UNAUTHORIZED: 'Reconnect your Jira account and try again.',
  NOT_FOUND: 'Jira couldn’t find this item or you don’t have permission to see it.',
  RATE_LIMITED: 'Jira is busy. Wait a moment before trying again.',
  VALIDATION_ERROR: 'Check the issue key and your input.',
  INVALID_RESPONSE: 'Jira returned an incomplete response.',
  UNAVAILABLE: 'Couldn’t reach DevMate. Try again in a moment.',
};
function failure(code) {
  return {
    ok: false,
    code,
    error: Object.hasOwn(messages, code) ? messages[code] : messages.UNAVAILABLE,
  };
}
export function createTools(invoke, timeoutMs = 22000) {
  async function call(name, payload, valid) {
    let timer;
    try {
      const reply = await Promise.race([
        invoke(name, payload),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error('Timeout')), timeoutMs);
        }),
      ]);
      if (reply?.ok === false) return failure(reply.error?.code || 'UNAVAILABLE');
      if (reply?.ok !== true || !reply.data || !valid(reply.data))
        return failure('INVALID_RESPONSE');
      return { ok: true, data: reply.data };
    } catch {
      return failure('UNAVAILABLE');
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    issue(issueKey, forceRefresh = false) {
      if (!isIssue(issueKey)) return Promise.resolve(failure('VALIDATION_ERROR'));
      return call(
        'get-issue-context',
        { issueKey, ...(forceRefresh ? { forceRefresh: true } : {}) },
        (d) =>
          d.issue?.key === issueKey &&
          typeof d.issue.summary === 'string' &&
          Array.isArray(d.relatedPullRequests) &&
          Array.isArray(d.discussions) &&
          !!d.metadata,
      );
    },
    list(projectKey = '', token = '') {
      return call(
        projectKey ? 'get-project-issues' : 'get-assigned-issues',
        {
          ...(projectKey ? { projectKey } : {}),
          maxResults: 20,
          ...(token ? { nextPageToken: token } : {}),
        },
        (d) =>
          Array.isArray(d.issues) && (!projectKey || projectKey === d.projectKey) && !!d.pagination,
      );
    },
    post(issueId, comment) {
      if (!isIssue(issueId) || typeof comment !== 'string' || !comment.trim())
        return Promise.resolve(failure('VALIDATION_ERROR'));
      return call(
        'add-comment',
        { issueId, comment: comment.trim() },
        (d) => d.issueKey === issueId && !!d.commentId,
      );
    },
  };
}
