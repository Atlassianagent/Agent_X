import React, { useState, useCallback } from 'react';
import {
  Box,
  Inline,
  Stack,
  Heading,
  Text,
  Link,
  Button,
  Textfield,
  Label,
  Lozenge,
  xcss,
} from '@forge/react';
import { Loading, Problem } from './Status.jsx';
import { useCheck } from './useCheck.js';
import { isText, rows } from './display.js';
import { isIssue } from './tools.js';

const rowStyle = xcss({
  borderTopWidth: 'border.width',
  borderTopStyle: 'solid',
  borderTopColor: 'color.border',
});
function Page({ tools, projectKey, pages, setPages, query }) {
  const index = pages.length - 1;
  const token = pages[index];
  const read = useCallback(() => tools.list(projectKey, token), [tools, projectKey, token]);
  const { result, pending, load } = useCheck(read);
  if (!result) return <Loading label="Loading Jira issues…" />;
  if (!result.ok)
    return (
      <Stack space="space.100">
        <Problem result={result} retry={() => load()} />
        {index > 0 && <Button onClick={() => setPages([''])}>Back to first page</Button>}
      </Stack>
    );
  const { issues, pagination } = result.data;
  const items = rows(issues)
    .filter((i) => isIssue(i.key))
    .slice(0, 20);
  const filtered = items.filter((i) =>
    [i.key, i.summary, i.status, i.assignee?.displayName]
      .filter(isText)
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const next = pagination.nextPageToken;
  const more = isText(next) && !pagination.isLast && !pages.includes(next);
  return (
    <Stack space="space.100">
      <Inline alignBlock="center" spread="space-between" space="space.100" shouldWrap>
        <Text color="color.text.subtle" size="small">
          Page {index + 1} · {filtered.length} of {items.length} shown · Recently updated first
        </Text>
        <Button
          iconBefore="refresh"
          appearance="subtle"
          isDisabled={pending}
          onClick={() => (index ? setPages(['']) : load())}
        >
          {pending ? 'Refreshing…' : 'Refresh'}
        </Button>
      </Inline>
      {filtered.map((i) => (
        <Box key={i.key} paddingBlock="space.100" xcss={rowStyle}>
          <Stack space="space.050">
            <Inline spread="space-between" space="space.100" alignBlock="center" shouldWrap>
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Link href={'/browse/' + i.key}>{i.key}</Link>
                {isText(i.summary) && (
                  <Text weight="medium" maxLines={1}>
                    {i.summary}
                  </Text>
                )}
              </Inline>
              {isText(i.status) && <Lozenge>{i.status}</Lozenge>}
            </Inline>
            <Text size="small" color="color.text.subtle">
              {[
                isText(i.assignee?.displayName) ? i.assignee.displayName : 'Unassigned',
                isText(i.priority) && i.priority + ' priority',
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </Stack>
        </Box>
      ))}
      {!filtered.length && (
        <Text>
          {items.length
            ? 'No matches on this page. Try another key, title or owner.'
            : projectKey
              ? 'No issues are visible in this project.'
              : 'No issues are assigned to you.'}
        </Text>
      )}
      {(index > 0 || more) && (
        <Inline space="space.100">
          {index > 0 && <Button onClick={() => setPages(pages.slice(0, -1))}>Previous</Button>}
          {more && <Button onClick={() => setPages([...pages, next])}>Next page</Button>}
        </Inline>
      )}
    </Stack>
  );
}
export function WorkList({ tools, projectKey = '' }) {
  const [query, setQuery] = useState('');
  const [pages, setPages] = useState(['']);
  const id = projectKey ? 'project-filter' : 'my-filter';
  return (
    <Stack space="space.150">
      <Heading size="medium">{projectKey ? 'Issues in ' + projectKey : 'Assigned to me'}</Heading>
      <Box>
        <Label labelFor={id}>Filter this page</Label>
        <Textfield
          name={id}
          id={id}
          value={query}
          placeholder="Issue key, title, status or owner"
          maxLength={150}
          onChange={(e) => setQuery(e.target.value)}
        />
      </Box>
      <Page
        key={pages.length}
        tools={tools}
        projectKey={projectKey}
        pages={pages}
        setPages={setPages}
        query={query}
      />
    </Stack>
  );
}
