import React, { useState, useEffect } from 'react';
import { Box, Button, Heading, Inline, Label, Stack, Text, Textfield } from '@forge/react';
import { isCount, visibleRows } from './display.js';
import { CheckStatus, Loading, Problem, useClock } from './Status.jsx';
import { IssueRows } from './IssueRows.jsx';
import { useCheck } from './useCheck.js';

function SearchResults({ query, projectKey, tools }) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  // Keyed by query in Project. A slow reply cannot repopulate an older search.
  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      const next = await tools.search(projectKey, query);
      if (active) setResult(next);
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, projectKey, tools, attempt]);
  if (!result) return <Loading label="Searching this project…" />;
  if (!result.ok)
    return (
      <Problem
        result={result}
        retry={() => {
          setResult(null);
          setAttempt(attempt + 1);
        }}
      />
    );
  const rows = visibleRows(result.data.items);
  return (
    <Stack space="space.100">
      {result.partial && <Text>Partial results. Narrow your search.</Text>}
      {rows.length ? (
        <IssueRows items={rows} total={result.data.total} />
      ) : (
        <Text>No matches. Try another issue key or title.</Text>
      )}
    </Stack>
  );
}

function Summary({ projectKey, tools }) {
  const now = useClock();
  const check = useCheck(
    () => tools.project(projectKey),
    () => tools.refresh(projectKey),
  );
  const { result } = check;
  if (!result) return <Loading label="Checking the project…" />;
  if (!result.ok) return <Problem result={result} retry={check.load} />;
  const { counts, top } = result.data;
  return (
    <Stack space="space.150">
      <Heading size="medium">{result.summary}</Heading>
      {isCount(counts?.checked) && (
        <Text color="color.text.subtle">Visible issues checked · {counts.checked}</Text>
      )}
      {visibleRows(top).length ? <IssueRows items={top} /> : <Text>No ranked issues to show.</Text>}
      <CheckStatus check={check} now={now} />
    </Stack>
  );
}

export function Project({ projectKey, tools }) {
  const [search, setSearch] = useState('');
  const query = search.trim();
  return (
    <Stack space="space.200">
      <Box>
        <Label labelFor="handoff-search">Find an issue in {projectKey}</Label>
        <Textfield
          id="handoff-search"
          name="query"
          placeholder="Issue key or title"
          value={search}
          maxLength={200}
          onChange={(event) => setSearch(event.target.value.slice(0, 200))}
        />
      </Box>
      {query ? (
        <Stack space="space.100">
          <Inline alignBlock="center" spread="space-between">
            <Heading size="small">Search results</Heading>
            <Button appearance="subtle" spacing="compact" onClick={() => setSearch('')}>
              Clear search
            </Button>
          </Inline>
          <SearchResults key={query} query={query} projectKey={projectKey} tools={tools} />
        </Stack>
      ) : (
        <Summary tools={tools} projectKey={projectKey} />
      )}
    </Stack>
  );
}
