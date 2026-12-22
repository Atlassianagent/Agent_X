// Bind the issue panel to the same action handlers as DevMate. Only Forge
// supplies identity and the open issue. Never forward arbitrary client input.
export function makePanelHandlers(actions, store, invalidate) {
  const deny = {
    ok: false,
    error: { code: 'FORBIDDEN', message: 'Reopen the Jira issue to continue.' },
  };
  function bind(run) {
    return async ({ context, payload = {} }) => {
      const key = context?.extension?.issue?.key;
      const account = context?.accountId;
      if (!account || typeof key !== 'string' || !/^[A-Z][A-Z0-9_]*-\d+$/.test(key)) return deny;
      // A Jira issue can contain comments restricted to a subset of its viewers.
      const scoped = (name) => 'panel:' + account + ':' + name;
      const deps = {
        kvs: {
          get: (name) => store.get(scoped(name)),
          set: (name, value) => store.set(scoped(name), value),
          delete: (name) => store.delete(scoped(name)),
        },
      };
      return run(payload, key, deps);
    };
  }
  const page = ({ nextPageToken }) => ({
    maxResults: 20,
    ...(nextPageToken ? { nextPageToken } : {}),
  });
  return {
    'get-issue-context': bind((p, key, deps) =>
      p.issueKey === key
        ? actions.getIssueContextHandler(
            { issueKey: key, forceRefresh: p.forceRefresh === true },
            {},
            deps,
          )
        : deny,
    ),
    'get-assigned-issues': bind((p) => actions.getAssignedIssuesHandler(page(p))),
    'get-project-issues': bind((p, key) =>
      p.projectKey === key.split('-')[0]
        ? actions.getProjectIssuesHandler({ ...page(p), projectKey: p.projectKey })
        : deny,
    ),
    'get-related-pull-requests': bind((p, key) =>
      p.issueKey === key ? actions.getRelatedPullRequestsHandler({ issueKey: key }) : deny,
    ),
    'get-slack-discussions': bind((p, key) =>
      p.issueKey === key ? actions.getSlackDiscussionsHandler({ issueKey: key }) : deny,
    ),
    'add-comment': bind(async (p, key, deps) => {
      if (p.issueId !== key) return deny;
      const result = await actions.addComment({ issueId: key, comment: p.comment });
      if (result?.ok) await invalidate(key, {}, deps);
      return result;
    }),
  };
}
