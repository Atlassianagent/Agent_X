import React, { useState } from 'react';
import { Box, Button, Heading, Inline, SectionMessage, Stack, Text, xcss } from '@forge/react';
import { isText, freshness, needsSetup, rows, unavailable } from './display.js';
import { Signals, Evidence } from './Evidence.jsx';
import { Comment } from './Comment.jsx';
import { useClock } from './Status.jsx';

const card = {
  flexGrow: 1,
  width: '0px',
  minWidth: '0px',
  borderRadius: 'radius.medium',
  alignSelf: 'stretch',
};
const jira = xcss({ ...card, backgroundColor: 'color.background.accent.blue.subtlest' });
const github = xcss({ ...card, backgroundColor: 'color.background.accent.purple.subtlest' });
const slack = xcss({ ...card, backgroundColor: 'color.background.accent.teal.subtlest' });

function Source({ name, style, count, unit, status = '' }) {
  return (
    <Box xcss={style} padding="space.150">
      <Stack space="space.050">
        <Text size="small" color="color.text.subtle" weight="medium">
          {name}
        </Text>
        <Text weight="bold">
          {status || count + ' ' + unit + (count === 1 ? '' : 's')}
        </Text>
      </Stack>
    </Box>
  );
}

export function Insight({ tools, check, onAccessLost }) {
  const { result, pending, load } = check;
  const { data } = result;
  const { issue, metadata } = data;
  const now = useClock();
  const [exact, setExact] = useState(false);
  const [details, setDetails] = useState(false);
  const time = freshness(metadata, now);
  const missing = ['GitHub', 'Slack'].filter((name) => unavailable(metadata, name.toLowerCase()));
  const disconnected = missing.filter((name) => needsSetup(metadata, name.toLowerCase()));
  const outages = missing.filter((name) => !disconnected.includes(name));
  const statusFor = (name) =>
    disconnected.includes(name) ? 'Not connected' : outages.includes(name) ? 'Unavailable' : '';
  const partial = metadata.partial && !missing.length;
  const discussion = rows(data.discussions);
  const description = isText(issue.description)
    ? issue.description
    : 'No description yet. Ask the reporter for more context.';
  const comments = Number.isInteger(issue.commentCount)
    ? issue.commentCount
    : discussion.filter((d) => d.source === 'jira').length;
  const refresh = () => load(true);
  return (
    <Stack space="space.200">
      <Stack space="space.100">
        <Inline alignBlock="center" spread="space-between" space="space.100" shouldWrap>
          <Heading size="medium">Issue brief</Heading>
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Text color="color.text.subtle" size="small">
              {time.label}
            </Text>
            {time.exact && (
              <Button appearance="subtle" spacing="compact" onClick={() => setExact(!exact)}>
                {exact ? 'Hide time' : 'Show time'}
              </Button>
            )}
            <Button iconBefore="refresh" spacing="compact" isDisabled={pending} onClick={refresh}>
              {pending ? 'Refreshing…' : 'Refresh'}
            </Button>
          </Inline>
        </Inline>
        {exact && <Text size="small">{time.exact}</Text>}
        {check.failedRefresh && (
          <SectionMessage appearance="warning" title="Refresh failed">
            <Text>Showing the previous snapshot. Refresh to try again.</Text>
          </SectionMessage>
        )}
        <Text>
          {!details && description.length > 200 ? description.slice(0, 200) + '…' : description}
        </Text>
        {description.length > 200 && (
          <Button appearance="subtle" spacing="compact" onClick={() => setDetails(!details)}>
            {details ? 'Collapse description' : 'Read description'}
          </Button>
        )}
      </Stack>
      {(partial || outages.length > 0 || time.stale) && (
        <SectionMessage
          appearance="warning"
          title={time.stale ? 'Check the latest activity' : 'Partial result'}
        >
          <Text>
            {[
              outages.length
                ? outages.join(' and ') + ' unavailable.'
                : partial
                  ? 'Some context could not be loaded.'
                  : '',
              time.stale ? 'This snapshot may be out of date.' : '',
              'Refresh to check again.',
            ]
              .filter(Boolean)
              .join(' ')}
          </Text>
        </SectionMessage>
      )}
      <Inline space="space.100">
        <Source name="Jira" style={jira} count={comments} unit="comment" />
        <Source
          name="GitHub"
          style={github}
          status={statusFor('GitHub')}
          count={rows(data.relatedPullRequests).length}
          unit="pull request"
        />
        <Source
          name="Slack"
          style={slack}
          status={statusFor('Slack')}
          count={discussion.filter((d) => d.source === 'slack').length}
          unit="message"
        />
      </Inline>
      <Signals key={metadata.asOf} data={data} />
      <Comment
        tools={tools}
        issueKey={issue.key}
        pending={pending}
        refresh={refresh}
        onAccessLost={onAccessLost}
      />
      <Evidence key={'items-' + metadata.asOf} data={data} />
    </Stack>
  );
}
