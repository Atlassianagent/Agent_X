// The panel uses the same six tools as Rovo. Never send an identity or Jira text
// with a write. The server is responsible for permissions and proposal validation.
const ISSUE = /^[A-Z][A-Z0-9]+-\d+$/;
const PROJECT = /^[A-Z][A-Z0-9]+$/;
export const isIssue = (key) => typeof key === 'string' && ISSUE.test(key);
const failure = (error, code = 'UNAVAILABLE') => ({ ok: false, error, code });
const unavailable = () => failure('Couldn’t reach Handoff Check. Try again in a moment.');
const invalid = () =>
  failure('The response was incomplete. Reload to check this issue again.', 'INVALID_RESPONSE');

export function createTools(invoke, timeoutMs = 22000) {
  async function call(name, payload) {
    // Stop waiting before the Forge invocation deadline. A timed-out write may
    // still commit, so the panel must never automatically replay it.
    let timer;
    try {
      const response = await Promise.race([
        payload === undefined ? invoke(name) : invoke(name, payload),
        new Promise((resolve) => {
          timer = setTimeout(() => resolve(unavailable()), timeoutMs);
        }),
      ]);
      if (response?.ok === false) {
        const { error, code } = response;
        if (typeof error === 'string' && error.trim()) return failure(error, code || 'HANDLED');
        if (error?.code === 'FORBIDDEN' || error?.code === 'NOT_FOUND')
          return failure('This issue isn’t available. Check your Jira access.', error.code);
        if (error?.code === 'RATE_LIMITED')
          return failure('Jira is busy. Wait a moment and retry.', error.code);
        return unavailable();
      }
      if (
        response?.ok !== true ||
        !response.data ||
        typeof response.data !== 'object' ||
        Array.isArray(response.data)
      )
        return invalid();
      return response;
    } catch {
      return unavailable();
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async context() {
      const result = await call('get-context', undefined);
      if (!result.ok) return result;
      const { projectKey, issueKey } = result.data;
      if (!issueKey) return failure('Open a Jira issue to check its handoff.', 'NO_ISSUE');
      if (!isIssue(issueKey) || !PROJECT.test(projectKey) || issueKey.split('-')[0] !== projectKey)
        return invalid();
      return result;
    },
    async insight(issueKey) {
      const result = await call('get-item-insight', { issueKey });
      if (result.ok && (result.data.issueKey !== issueKey || !hasSummary(result))) return invalid();
      return result;
    },
    async project(projectKey) {
      const result = await call('get-project-summary', { projectKey });
      if (
        result.ok &&
        (result.data.projectKey !== projectKey ||
          !hasSummary(result) ||
          !Array.isArray(result.data.top))
      )
        return invalid();
      return result;
    },
    async search(projectKey, query) {
      const result = await call('search-items', {
        projectKey,
        query: query.trim().slice(0, 200),
        limit: 20,
      });
      if (result.ok && !Array.isArray(result.data.items)) return invalid();
      return result;
    },
    async refresh(projectKey, issueKey = undefined) {
      const payload = issueKey ? { projectKey, issueKey } : { projectKey };
      const result = await call('refresh-insight', payload);
      if (
        result.ok &&
        (result.data.queued !== true || result.data.scope !== (issueKey ? 'item' : 'project'))
      )
        return invalid();
      return result;
    },
    async post(issueKey, proposalId) {
      if (!isIssue(issueKey) || typeof proposalId !== 'string' || !proposalId.trim())
        return invalid();
      const result = await call('apply-change', { issueKey, proposalId });
      if (!result.ok) return result;
      const { data } = result;
      if (
        result.partial ||
        data.issueKey !== issueKey ||
        !Array.isArray(data.changed) ||
        !data.changed.length ||
        !data.auditId ||
        !data.commentId
      )
        return invalid();
      return result;
    },
  };
}
function hasSummary(response) {
  return typeof response.summary === 'string' && !!response.summary.trim();
}
