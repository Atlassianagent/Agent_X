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

/**
 * Extracts basic project info from a Jira project field object.
 *
 * @param {object | null | undefined} project
 * @returns {{ id: string | null, key: string | null, name: string | null } | null}
 */
export function mapProject(project) {
  if (!project) {
    return null;
  }

  return {
    id: project.id ?? null,
    key: project.key ?? null,
    name: project.name ?? null,
  };
}

// Block-level ADF nodes should be separated by newlines when flattened to plain text.
const BLOCK_NODE_TYPES = new Set([
  'doc',
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'codeBlock',
  'panel',
  'table',
  'tableRow',
]);

/**
 * Recursively collects plain text from an Atlassian Document Format (ADF) node.
 *
 * @param {object | string | null | undefined} node
 * @returns {string}
 */
function collectAdfText(node) {
  if (!node) {
    return '';
  }

  if (typeof node === 'string') {
    return node;
  }

  if (node.type === 'text') {
    return node.text ?? '';
  }

  if (node.type === 'hardBreak') {
    return '\n';
  }

  if (node.type === 'mention') {
    return node.attrs?.text ?? '';
  }

  if (node.type === 'emoji') {
    return node.attrs?.text ?? node.attrs?.shortName ?? '';
  }

  if (node.type === 'inlineCard') {
    return node.attrs?.url ?? '';
  }

  if (!Array.isArray(node.content)) {
    return '';
  }

  // Table rows contain cells; join cells on the same line with a space separator.
  if (node.type === 'tableRow') {
    return node.content
      .map((cell) => collectAdfText(cell).trim())
      .filter(Boolean)
      .join(' | ');
  }

  // Join child blocks with newlines while keeping inline children flush together.
  const hasBlockChildren = node.content.some((child) => BLOCK_NODE_TYPES.has(child?.type));
  const separator = hasBlockChildren ? '\n' : '';

  return node.content.map(collectAdfText).join(separator);
}

/**
 * Converts an Atlassian Document Format (ADF) document into readable plain text.
 *
 * @param {object | string | null | undefined} adf
 * @returns {string}
 */
export function extractAdfText(adf) {
  return collectAdfText(adf)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Preserves both extracted plain text and raw ADF JSON for descriptions and comments.
 *
 * @param {object | string | null | undefined} content
 * @returns {{ text: string, raw: object | string | null }}
 */
export function mapRichContent(content) {
  if (content === null || content === undefined) {
    return {
      text: '',
      raw: null,
    };
  }

  return {
    text: extractAdfText(content),
    raw: content,
  };
}

/**
 * Maps a raw Jira comment object into a structured format with plain text and raw ADF.
 *
 * @param {object} comment
 * @returns {{
 *   id: string | null,
 *   author: { accountId: string | null, displayName: string | null } | null,
 *   body: { text: string, raw: object | string | null },
 *   created: string | null,
 *   updated: string | null
 * }}
 */
export function mapComment(comment) {
  return {
    id: comment?.id ?? null,
    author: mapUser(comment?.author),
    body: mapRichContent(comment?.body),
    created: comment?.created ?? null,
    updated: comment?.updated ?? null,
  };
}

/**
 * Maps a raw Jira issue payload from /rest/api/3/issue/{issueKey} into full context shape.
 *
 * @param {object} issue
 * @returns {{
 *   key: string | null,
 *   summary: string,
 *   description: { text: string, raw: object | string | null },
 *   status: string | null,
 *   statusCategory: string | null,
 *   priority: string | null,
 *   assignee: { accountId: string | null, displayName: string | null } | null,
 *   reporter: { accountId: string | null, displayName: string | null } | null,
 *   project: { id: string | null, key: string | null, name: string | null } | null,
 *   issueType: string | null,
 *   created: string | null,
 *   updated: string | null
 * }}
 */
export function mapIssueDetails(issue) {
  const fields = issue?.fields ?? {};

  return {
    key: issue?.key ?? null,
    summary: fields.summary ?? '',
    description: mapRichContent(fields.description),
    status: fields.status?.name ?? null,
    statusCategory: fields.status?.statusCategory?.key ?? null,
    priority: fields.priority?.name ?? null,
    assignee: mapUser(fields.assignee),
    reporter: mapUser(fields.reporter),
    project: mapProject(fields.project),
    issueType: fields.issuetype?.name ?? null,
    created: fields.created ?? null,
    updated: fields.updated ?? null,
  };
}
