import api, { route } from '@forge/api';
import {
  getAssignedIssues,
  getProjectIssues,
} from './jira/issues.js';
import { getIssueContext } from './context/getIssueContext.js';

const addJiraCommentInternal = async (issueId, commentText) => {
  try {
    const bodyData = {
      body: {
        type: "doc",
        version: 1,
        content: [
          {
            type: "paragraph",
            content: [{
              text: commentText,
              type: "text"
            }]
          }
        ]
      }
    };
    const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueId}/comment`, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(bodyData)
    });

    if(response.ok){
      console.log(`Added comment '${commentText}' to issueId: ${issueId}`);
    }
    else{
      console.log(`Failed to add comment '${commentText}' '${await response.text()}' to issueId: ${issueId}`);
    }
  }
  catch(error){
    console.log(error);
  }
};

export async function addComment(payload) {
  const issueId = payload.issueId;
  const comment = payload.comment;

  await addJiraCommentInternal(issueId, comment);
}

export async function fetchComments(payload) {
  const issueId = payload.issueId;
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueId}/comment`, {
    headers: {
      'Accept': 'application/json'
    }
  });
  return response.json();
}

/**
 * Checks whether an optional action input was actually supplied.
 * Rovo agents may omit optional fields or send null/empty strings.
 *
 * @param {any} value
 * @returns {boolean}
 */
function hasInput(value) {
  return value !== undefined && value !== null && value !== '';
}

/**
 * Extracts optional token-based pagination inputs for Jira JQL search actions.
 *
 * @param {object | null | undefined} payload
 * @returns {{ maxResults?: number, nextPageToken?: string }}
 */
function buildSearchOptions(payload) {
  const input = payload ?? {};
  const options = {};

  if (hasInput(input.maxResults)) {
    options.maxResults = input.maxResults;
  }

  if (hasInput(input.nextPageToken)) {
    options.nextPageToken = input.nextPageToken;
  }

  return options;
}

/**
 * Extracts optional offset-based pagination inputs for Jira comment retrieval.
 *
 * @param {object | null | undefined} payload
 * @returns {{ maxResults?: number, startAt?: number }}
 */
function buildCommentOptions(payload) {
  const input = payload ?? {};
  const options = {};

  if (hasInput(input.maxResults)) {
    options.maxResults = input.maxResults;
  }

  if (hasInput(input.startAt)) {
    options.startAt = input.startAt;
  }

  return options;
}

/**
 * Rovo action handler for `get-assigned-issues`.
 * Delegates to getAssignedIssues(), which uses api.asUser() and validates inputs.
 */
export async function getAssignedIssuesHandler(payload = {}, _context = {}, deps = {}) {
  return getAssignedIssues(buildSearchOptions(payload), deps);
}

/**
 * Rovo action handler for `get-issue-context`.
 * Delegates to the central Context Engine (Jira issue/comments + related GitHub PRs).
 */
export async function getIssueContextHandler(payload = {}, _context = {}, deps = {}) {
  const input = payload ?? {};
  return getIssueContext(input.issueKey, buildCommentOptions(input), deps);
}

/**
 * Rovo action handler for `get-project-issues`.
 * Delegates to getProjectIssues(), which validates projectKey and pagination inputs.
 */
export async function getProjectIssuesHandler(payload = {}, _context = {}, deps = {}) {
  const input = payload ?? {};
  return getProjectIssues(input.projectKey, buildSearchOptions(input), deps);
}
