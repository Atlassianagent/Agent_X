import React, { useState } from 'react';
import { Box, Button, Inline, Link, Lozenge, Stack, Text, xcss } from '@forge/react';
import { calendarDate, isCount, isText, titleOf, visibleRows } from './display.js';

const rowStyle = xcss({
  borderTopWidth: 'border.width',
  borderTopColor: 'color.border',
  borderTopStyle: 'solid',
});

function Difference({ item }) {
  const due = calendarDate(item.dueDate);
  const gap = item.gapDays;
  const days = gap === 1 ? 'day' : 'days';
  return (
    <Inline space="space.100" alignBlock="center" shouldWrap>
      <Text size="small">{due ? 'Due ' + due : 'No due date'}</Text>
      {due && isCount(gap) && (
        <Lozenge appearance="warning">
          {gap ? gap + ' ' + days + ' earlier' : 'Same day · no buffer'}
        </Lozenge>
      )}
    </Inline>
  );
}

function ProjectBadge({ item }) {
  if (isCount(item.conflictCount)) {
    const count = item.conflictCount;
    return (
      <Lozenge appearance={count ? 'warning' : 'default'}>
        {count === 0 ? 'No conflicts' : count === 1 ? '1 conflict' : count + ' conflicts'}
      </Lozenge>
    );
  }
  return (
    <Inline space="space.100" alignBlock="center" shouldWrap>
      {isText(item.status) && <Lozenge>{item.status}</Lozenge>}
      {Number.isFinite(item.score) && <Text size="small">Score {item.score}</Text>}
    </Inline>
  );
}

export function IssueRows({ items, total = undefined, evidence = false }) {
  const [expanded, setExpanded] = useState(false);
  const rows = visibleRows(items);
  const visible = expanded ? rows : rows.slice(0, 3);
  return (
    <Stack space="space.050">
      {visible.map((item) => (
        <Box key={item.issueKey} xcss={rowStyle} paddingBlock="space.150">
          <Inline alignBlock="center" space="space.100" shouldWrap spread="space-between">
            <Inline alignBlock="center" space="space.150" shouldWrap>
              <Link href={'/browse/' + item.issueKey}>{item.issueKey}</Link>
              {titleOf(item) && <Text maxLines={1}>{titleOf(item)}</Text>}
            </Inline>
            {evidence ? <Difference item={item} /> : <ProjectBadge item={item} />}
          </Inline>
        </Box>
      ))}
      {rows.length > 3 && (
        <Button appearance="subtle" onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show fewer' : 'Show ' + (rows.length - 3) + ' more'}
        </Button>
      )}
      {isCount(total) && total > rows.length && (
        <Text size="small" color="color.text.subtle">
          Showing {visible.length} of {total}.{' '}
          {evidence
            ? 'Open the linked work in Jira for more.'
            : 'Narrow your search to see other results.'}
        </Text>
      )}
    </Stack>
  );
}
