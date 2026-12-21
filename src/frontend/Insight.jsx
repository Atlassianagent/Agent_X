import React, { useRef, useState } from 'react';
import {
  Box,
  Button,
  Heading,
  Icon,
  Inline,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  SectionMessage,
  Stack,
  Text,
  xcss,
} from '@forge/react';
import { alternatives, calendarDate, canPost, isText, titleOf, visibleRows } from './display.js';
import { Timeline } from './Timeline.jsx';
import { IssueRows } from './IssueRows.jsx';
import { CheckStatus, Loading, Problem, useClock } from './Status.jsx';

const comparison = xcss({
  backgroundColor: 'color.background.accent.blue.subtlest',
  borderRadius: 'radius.large',
});
const preview = xcss({
  backgroundColor: 'color.background.neutral',
  borderRadius: 'radius.medium',
});
const hints = {
  NO_LINKS:
    'Link an open issue using “blocks” and set a due date on each issue. Refresh here to compare their deadlines.',
  MISSING_DUE_DATE: 'Set the missing due date in Jira, then refresh this check.',
  UNSUPPORTED_LINKS:
    'This check needs a supported “blocks” relationship. Check issue linking with your Jira admin.',
  COMPLETED: 'This issue is complete. Open an active issue to check its handoff.',
  CLEAR:
    'We compared deadlines for directly blocked issues you can see. Closed issues are excluded.',
  NO_FUTURE_DATE:
    'The affected deadlines are too close for an earlier handoff. Agree on a revised plan with the team.',
};

function Review({ issueKey, option, pending, close, confirm }) {
  return (
    <ModalTransition>
      {option && (
        <Modal width="small" onClose={close}>
          <ModalHeader>
            <ModalTitle>Post a comment on {issueKey}?</ModalTitle>
          </ModalHeader>
          <ModalBody>
            <Stack space="space.150">
              <Text>
                People who can read {issueKey} may see this request. The due date and status will
                stay the same.
              </Text>
              <Box padding="space.200" xcss={preview}>
                <Text>{option.preview}</Text>
              </Box>
            </Stack>
          </ModalBody>
          <ModalFooter>
            <Button autoFocus onClick={close} isDisabled={pending}>
              Cancel
            </Button>
            <Button appearance="primary" onClick={confirm} isDisabled={pending}>
              {pending ? 'Posting…' : 'Post comment'}
            </Button>
          </ModalFooter>
        </Modal>
      )}
    </ModalTransition>
  );
}

function Compare({ result, choices, selected, setDate, onReview }) {
  const { data } = result;
  const allowed = canPost(data, selected);
  return (
    <Box padding="space.200" xcss={comparison}>
      <Stack space="space.150">
        <Inline alignBlock="center" spread="space-between" space="space.100" shouldWrap>
          <Inline alignBlock="center" space="space.100">
            <Icon glyph="calendar" label="" size="small" />
            <Heading size="small">Try an earlier handoff</Heading>
          </Inline>
          <Inline space="space.100" shouldWrap>
            {choices.map((choice) => (
              <Button
                key={choice.date}
                isSelected={choice === selected}
                onClick={() => setDate(choice.date)}
              >
                {calendarDate(choice.date)}
              </Button>
            ))}
          </Inline>
        </Inline>
        <Box role="status">
          <Inline alignBlock="center" space="space.100" shouldWrap>
            <Lozenge appearance="warning">
              {data.conflictCount + (data.conflictCount === 1 ? ' conflict now' : ' conflicts now')}
            </Lozenge>
            <Icon glyph="arrow-right" label="would become" size="small" />
            <Lozenge appearance={selected.remaining ? 'warning' : 'success'} isBold>
              {selected.remaining + ' left'}
            </Lozenge>
            <Text>
              {selected.remaining
                ? selected.remaining === 1
                  ? 'One deadline would still be at risk.'
                  : 'Some deadlines would still be at risk.'
                : 'This date works for all checked deadlines.'}
            </Text>
          </Inline>
        </Box>
        <Inline alignBlock="center" space="space.100" shouldWrap spread="space-between">
          <Text size="small" color="color.text.subtle">
            {allowed
              ? 'Send a comment without changing due dates.'
              : data.canComment === false
                ? 'You need permission to comment on this issue.'
                : 'A comment preview isn’t available.'}
          </Text>
          {allowed && (
            <Button appearance="primary" iconBefore="comment" onClick={() => onReview(selected)}>
              Review request
            </Button>
          )}
        </Inline>
      </Stack>
    </Box>
  );
}

function Evidence({ data, openProject }) {
  const rows = visibleRows(data.conflicts);
  const reasons = Array.isArray(data.reasons) ? data.reasons.filter(isText).slice(0, 20) : [];
  const hint = Object.hasOwn(hints, data.reasonCode) ? hints[data.reasonCode] : null;
  const guide = !rows.length && hint && data.reasonCode !== 'NO_FUTURE_DATE';
  return (
    <Stack space="space.100">
      {rows.length > 0 && (
        <Stack space="space.100">
          <Heading size="xsmall">Blocked work</Heading>
          <IssueRows items={rows} total={data.conflictCount} evidence />
        </Stack>
      )}
      {reasons.map((reason, i) => (
        <Text key={i}>{reason}</Text>
      ))}
      {guide ? (
        <Box padding="space.200" xcss={comparison}>
          <Stack space="space.150" alignInline="start">
            <Heading size="small">
              {data.reasonCode === 'CLEAR' ? 'What we checked' : 'Next step'}
            </Heading>
            <Text>{hint}</Text>
            <Button appearance="primary" onClick={openProject}>
              Check project
            </Button>
          </Stack>
        </Box>
      ) : (
        hint && <Text color="color.text.subtle">{hint}</Text>
      )}
      {!rows.length && !hint && !reasons.length && (
        <Text color="color.text.subtle">No linked deadlines were returned for comparison.</Text>
      )}
    </Stack>
  );
}

export function Insight({ check, tools, openProject }) {
  const now = useClock();
  const [selection, setSelection] = useState(null);
  const [review, setReview] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const { result, phase } = check;
  if (!result) return <Loading />;
  if (!result.ok) return <Problem result={result} retry={check.load} />;
  const { data } = result;
  const choices = phase === 'ready' ? alternatives(result, now) : [];
  const selected =
    choices.find((choice) => selection?.result === result && choice.date === selection.date) ||
    choices[0];
  const due = calendarDate(data.dueDate);

  function close() {
    if (!submitting.current) setReview(null);
  }
  async function confirm() {
    if (submitting.current || !review || receipt) return;
    // Recheck at click time, including when a dialog has sat open overnight.
    if (!alternatives(result).includes(review) || !canPost(data, review)) {
      setReview(null);
      setReceipt({ ok: false, code: 'EXPIRED' });
      return;
    }
    submitting.current = true;
    setPending(true);
    const answer = await tools.post(data.issueKey, review.proposalId);
    setReceipt(answer);
    setReview(null);
    setPending(false);
    submitting.current = false;
  }
  const expired = ['EXPIRED', 'STALE_PROPOSAL', 'PROPOSAL_EXPIRED'].includes(receipt?.code);
  const denied = ['FORBIDDEN', 'UNAUTHORIZED', 'NOT_FOUND'].includes(receipt?.code);
  if (denied)
    return (
      <SectionMessage appearance="warning" title="Request unavailable">
        <Text>Check your Jira permissions and reopen this issue.</Text>
      </SectionMessage>
    );

  return (
    <Stack space="space.200">
      <Stack space="space.075">
        <Heading size="medium">{result.summary}</Heading>
        {isText(data.level) || Number.isFinite(data.score) ? (
          <Inline alignBlock="center" space="space.100" shouldWrap>
            {['low', 'medium', 'high'].includes(data.level) && (
              <Lozenge
                appearance={
                  data.level === 'high'
                    ? 'removed'
                    : data.level === 'medium'
                      ? 'warning'
                      : 'default'
                }
              >
                {data.level}
              </Lozenge>
            )}
            {Number.isFinite(data.score) && <Text>Score {data.score}</Text>}
            {titleOf(data) && <Text maxLines={1}>{titleOf(data)}</Text>}
          </Inline>
        ) : null}
        {due && (
          <Text color="color.text.subtle">
            {data.issueKey} · Due {due}
          </Text>
        )}
      </Stack>
      {selected && !receipt && <Timeline data={data} choices={choices} selected={selected} />}
      <Evidence data={data} openProject={openProject} />
      {choices.length > 0 && !receipt && (
        <Compare
          result={result}
          choices={choices}
          selected={selected}
          setDate={(date) => setSelection({ result, date })}
          onReview={setReview}
        />
      )}
      {receipt?.ok && (
        <Box role="status">
          <SectionMessage appearance="success" title={'Request posted on ' + data.issueKey}>
            <Text>The due date is unchanged. See the comment in Activity.</Text>
          </SectionMessage>
        </Box>
      )}
      {expired && (
        <SectionMessage appearance="warning" title="Review the latest dates">
          <Text>
            The proposal has expired or the issue changed. Check the current handoff before posting.
          </Text>
          <Button
            onClick={() => {
              setReceipt(null);
              check.load();
            }}
          >
            Reload check
          </Button>
        </SectionMessage>
      )}
      {receipt && !receipt.ok && !expired && (
        <Box role="alert">
          <SectionMessage appearance="warning" title="We couldn’t verify the post">
            <Text>
              Check Activity in Jira before sending another request. We won’t automatically try
              again.
            </Text>
          </SectionMessage>
        </Box>
      )}
      <CheckStatus check={check} now={now} />
      <Review
        issueKey={data.issueKey}
        option={review}
        pending={pending}
        close={close}
        confirm={confirm}
      />
    </Stack>
  );
}
