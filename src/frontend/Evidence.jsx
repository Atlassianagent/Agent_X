import React, { useState } from 'react';
import { Box, Button, Heading, Inline, Link, Lozenge, Stack, Text, xcss } from '@forge/react';
import { isText, linkFor, localDate, needsSetup, rows, signalGroups, unavailable } from './display.js';

const rule = xcss({
  borderTopWidth: 'border.width',
  borderTopStyle: 'solid',
  borderTopColor: 'color.border',
});
const note = xcss({
  backgroundColor: 'color.background.accent.yellow.subtlest',
  borderRadius: 'radius.medium',
});
const decision = xcss({
  backgroundColor: 'color.background.accent.teal.subtlest',
  borderRadius: 'radius.medium',
});
const sources = ['All', 'Jira', 'GitHub', 'Slack'];

function Attribution({ item, issueKey }) {
  const slack = item.source === 'slack' || (!item.source && isText(item.channel));
  const ref = slack ? linkFor('slack', item.url) : '';
  const id =
    typeof (item.sourceId ?? item.id) === 'string' && /^jira:(\d+)$/.exec(item.sourceId ?? item.id);
  const target = slack ? ref : id ? '/browse/' + issueKey + '?focusedCommentId=' + id[1] : '';
  const label = slack
    ? isText(item.channel)
      ? 'Slack · #' + item.channel
      : 'Slack'
    : item.source === 'jira'
      ? 'Jira'
      : 'Source';
  return (
    <Inline space="space.100" alignBlock="center" shouldWrap>
      {target ? (
        <Link href={target}>{label}</Link>
      ) : (
        <Text size="small" weight="medium">
          {label}
        </Text>
      )}
      <Text size="small" color="color.text.subtle">
        {[item.author, localDate(item.timestamp)].filter(isText).join(' · ')}
      </Text>
    </Inline>
  );
}

function Excerpt({ text }) {
  const [open, setOpen] = useState(false);
  if (!isText(text)) return null;
  return (
    <Stack alignInline="start" space="space.050">
      <Text>{!open && text.length > 205 ? text.slice(0, 205) + '…' : text}</Text>
      {text.length > 205 && (
        <Button appearance="subtle" spacing="compact" onClick={() => setOpen(!open)}>
          {open ? 'Show less' : 'Read more'}
        </Button>
      )}
    </Stack>
  );
}

export function Signals({ data }) {
  const groups = signalGroups(data);
  const [all, setAll] = useState(false);
  if (!groups.length) return null;
  return (
    <Stack space="space.100">
      {groups.slice(0, all ? 20 : 2).map((item, index) => (
        <Box
          key={index}
          padding="space.150"
          xcss={item.labels.has('Possible blocker') ? note : decision}
        >
          <Stack space="space.100">
            <Inline space="space.100" alignBlock="center" spread="space-between" shouldWrap>
              <Inline space="space.050" shouldWrap>
                {[...item.labels].map((label) => (
                  <Lozenge
                    key={label}
                    appearance={label === 'Possible blocker' ? 'warning' : 'success'}
                  >
                    {label}
                  </Lozenge>
                ))}
              </Inline>
              <Attribution item={item} issueKey={data.issue.key} />
            </Inline>
            <Excerpt text={item.statement} />
          </Stack>
        </Box>
      ))}
      <Inline alignBlock="center" spread="space-between" shouldWrap>
        <Text size="small" color="color.text.subtle">
          Flagged by keyword. Confirm with the author.
        </Text>
        {groups.length > 2 && (
          <Button spacing="compact" appearance="subtle" onClick={() => setAll(!all)}>
            {all ? 'Show fewer' : 'Show ' + (groups.length - 2) + ' more'}
          </Button>
        )}
      </Inline>
    </Stack>
  );
}

function PullRequest({ pr }) {
  const href = linkFor('github', pr.url);
  const status = isText(pr.status) ? pr.status.toLowerCase() : '';
  const label =
    [pr.repository, Number.isInteger(pr.number) && '#' + pr.number].filter(isText).join(' ') ||
    'GitHub';
  return (
    <Stack space="space.075">
      <Inline alignBlock="center" space="space.100" shouldWrap>
        {href ? <Link href={href}>{label}</Link> : <Text weight="medium">{label}</Text>}
        {status && (
          <Lozenge
            appearance={status === 'merged' ? 'new' : status === 'open' ? 'success' : 'default'}
          >
            {status}
          </Lozenge>
        )}
        <Text size="small" color="color.text.subtle">
          {[pr.author, localDate(pr.updatedAt)].filter(isText).join(' · ')}
        </Text>
      </Inline>
      <Excerpt text={pr.title} />
    </Stack>
  );
}

export function Evidence({ data }) {
  const [source, setSource] = useState('All');
  const [limit, setLimit] = useState(3);
  const [page, setPage] = useState(0);
  const code = rows(data.relatedPullRequests).map((pr) => ({ ...pr, source: 'github' }));
  const items = [...code, ...rows(data.discussions)].filter(
    (item) => source === 'All' || item.source === source.toLowerCase(),
  );
  const offset = page * 20;
  const section = items.slice(offset, offset + 20);
  const missing = source !== 'All' && unavailable(data.metadata, source.toLowerCase());
  function emptyMessage() {
    if (missing) {
      if (needsSetup(data.metadata, source.toLowerCase())) {
        return source + ' is not connected. Ask your app admin to connect it for this environment.';
      }
      return source + ' is unavailable. Refresh to try again.';
    }
    if (source === 'GitHub') return 'No matching pull requests found.';
    if (source === 'Slack') return 'No matching Slack messages found.';
    if (source === 'Jira') return 'No Jira comments in this context.';
    const incomplete = data.metadata.partial ||
      ['github', 'slack'].some((key) => unavailable(data.metadata, key));
    return incomplete ? 'No activity from the available sources.' : 'No pull requests or discussions returned.';
  }
  return (
    <Stack space="space.100">
      <Inline alignBlock="center" spread="space-between" space="space.100" shouldWrap>
        <Heading size="small">Source activity</Heading>
        <Inline space="space.050" shouldWrap>
          {sources.map((s) => (
            <Button
              key={s}
              spacing="compact"
              appearance="subtle"
              isSelected={s === source}
              onClick={() => {
                setSource(s);
                setPage(0);
                setLimit(3);
              }}
            >
              {s}
            </Button>
          ))}
        </Inline>
      </Inline>
      {section.slice(0, limit).map((item, index) => (
        <Box key={source + ':' + (index + offset)} xcss={rule} paddingBlock="space.100">
          {item.source === 'github' ? (
            <PullRequest pr={item} />
          ) : (
            <Stack space="space.075">
              <Attribution item={item} issueKey={data.issue.key} />
              <Excerpt text={item.text} />
            </Stack>
          )}
        </Box>
      ))}
      {!items.length && <Text color="color.text.subtle">{emptyMessage()}</Text>}
      {items.length > 3 && (
        <Inline space="space.100" shouldWrap alignBlock="center">
          {page > 0 && <Button onClick={() => setPage(page - 1)}>Previous sources</Button>}
          {section.length > 3 && (
            <Button appearance="subtle" onClick={() => setLimit(limit === 3 ? 20 : 3)}>
              {limit === 3 ? 'Show ' + (section.length - 3) + ' more' : 'Show fewer'}
            </Button>
          )}
          {items.length > offset + 20 && (
            <Button
              onClick={() => {
                setLimit(20);
                setPage(page + 1);
              }}
            >
              Next sources
            </Button>
          )}
        </Inline>
      )}
      {data.issue.commentCount >
        rows(data.discussions).filter((i) => i.source === 'jira').length && (
        <Link href={'/browse/' + data.issue.key}>
          View all {data.issue.commentCount} comments in Jira
        </Link>
      )}
    </Stack>
  );
}
