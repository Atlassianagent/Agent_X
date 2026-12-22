/**
 * Pure mapping and pagination helpers for GitHub REST API responses.
 */

/**
 * Extracts `owner` and `owner/repo` name from a GitHub repository API URL
 * (for example, `https://api.github.com/repos/example/backend`), falling back
 * to the PR HTML URL if needed.
 *
 * @param {object} item - Raw GitHub search item.
 * @returns {{ owner: string | null, repo: string | null, repository: string | null }}
 */
export function parseRepositoryInfo(item) {
  const repositoryUrl = typeof item?.repository_url === 'string' ? item.repository_url : '';
  const apiMatch = repositoryUrl.match(/\/repos\/([^/]+)\/([^/]+)$/);

  if (apiMatch) {
    const [, owner, repo] = apiMatch;
    return { owner, repo, repository: `${owner}/${repo}` };
  }

  const htmlUrl = typeof item?.html_url === 'string' ? item.html_url : '';
  const htmlMatch = htmlUrl.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/\d+/);

  if (htmlMatch) {
    const [, owner, repo] = htmlMatch;
    return { owner, repo, repository: `${owner}/${repo}` };
  }

  return { owner: null, repo: null, repository: null };
}

/**
 * Checks whether a GitHub `Link` response header contains a `rel="next"` page.
 *
 * @param {string | null | undefined} linkHeader
 * @returns {boolean}
 */
export function hasNextPage(linkHeader) {
  if (typeof linkHeader !== 'string' || linkHeader.length === 0) {
    return false;
  }

  return /;\s*rel="next"/.test(linkHeader);
}

/**
 * Normalizes a GitHub Search Issues & Pull Requests item into our PR schema.
 *
 * @param {object} item - Raw item returned by GET /search/issues.
 * @param {boolean} merged - Whether the PR has been merged.
 * @returns {{
 *   number: number,
 *   title: string,
 *   description: string,
 *   repository: string | null,
 *   owner: string | null,
 *   url: string | null,
 *   author: string | null,
 *   state: string | null,
 *   merged: boolean,
 *   createdAt: string | null,
 *   updatedAt: string | null
 * }}
 */
export function mapPullRequest(item, merged) {
  const { owner, repository } = parseRepositoryInfo(item);

  return {
    number: item?.number ?? null,
    title: item?.title ?? '',
    description: item?.body ?? '',
    repository,
    owner,
    url: item?.html_url ?? item?.pull_request?.html_url ?? null,
    author: item?.user?.login ?? null,
    state: item?.state ?? null,
    merged: Boolean(merged),
    createdAt: item?.created_at ?? null,
    updatedAt: item?.updated_at ?? null,
  };
}
