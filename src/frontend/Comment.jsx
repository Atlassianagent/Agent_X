import React, { useRef, useState } from 'react';
import {
  Box,
  Button,
  Inline,
  Label,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  SectionMessage,
  Stack,
  Text,
  TextArea,
  xcss,
} from '@forge/react';
import { accessLost } from './display.js';
const paper = xcss({ backgroundColor: 'color.background.neutral', borderRadius: 'radius.medium' });

export function Comment({ tools, issueKey, suggestion = '', onAccessLost, pending, refresh }) {
  const [stage, setStage] = useState('closed');
  const [draft, setDraft] = useState('');
  const [receipt, setReceipt] = useState(null);
  const locked = useRef(false);
  const sending = stage === 'posting';
  const editing = stage === 'edit';
  const text = draft.trim();
  function cancel() {
    if (!locked.current) setStage('closed');
  }
  async function send() {
    if (stage !== 'review' || locked.current || !text || pending) return;
    locked.current = true;
    setStage('posting');
    const result = await tools.post(issueKey, text);
    setStage('closed');
    if (accessLost(result)) {
      onAccessLost();
      return;
    }
    if (['RATE_LIMITED', 'VALIDATION_ERROR'].includes(result.code)) locked.current = false;
    setReceipt(result);
    if (result.ok) {
      setDraft('');
      refresh();
    }
  }
  const rejected = ['RATE_LIMITED', 'VALIDATION_ERROR'].includes(receipt?.code);
  return (
    <Stack space="space.100">
      {receipt?.ok ? (
        <Box role="status">
          <SectionMessage appearance="success" title={'Comment posted on ' + issueKey}>
            <Text>Jira confirmed your comment. The issue fields are unchanged.</Text>
          </SectionMessage>
        </Box>
      ) : receipt && !rejected ? (
        <Box role="alert">
          <SectionMessage appearance="warning" title="Couldn’t confirm the comment">
            <Text>
              Check Jira activity before trying again. DevMate won’t resend it automatically.
            </Text>
          </SectionMessage>
        </Box>
      ) : (
        <Stack space="space.100">
          {rejected && <Text>{receipt.error}</Text>}
          <Inline space="space.100" alignBlock="center" shouldWrap spread="space-between">
            <Text color="color.text.subtle" size="small">
              {suggestion && !text
                ? 'Start from a suggested question. Nothing is posted until you confirm.'
                : 'Share an update on ' + issueKey + '. Nothing is posted until you confirm.'}
            </Text>
            <Button
              appearance="primary"
              iconBefore="comment"
              isDisabled={pending}
              onClick={() => {
                if (!text) setDraft(suggestion);
                setStage('edit');
                setReceipt(null);
              }}
            >
              {text ? 'Continue draft' : suggestion ? 'Draft a comment' : 'Add comment'}
            </Button>
          </Inline>
        </Stack>
      )}
      <ModalTransition>
        {stage !== 'closed' && (
          <Modal width="small" onClose={cancel}>
            <ModalHeader>
              <ModalTitle>
                {(editing ? 'Add a comment to ' : 'Review comment for ') + issueKey}
              </ModalTitle>
            </ModalHeader>
            <ModalBody>
              <Stack space="space.150">
                {editing ? (
                  <Box>
                    <Label labelFor="devmate-comment">Your Jira comment</Label>
                    <TextArea
                      id="devmate-comment"
                      name="comment"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder="Write a project update…"
                    />
                  </Box>
                ) : (
                  <Box padding="space.200" xcss={paper}>
                    <Stack>
                      {text.split('\n').map((line, i) => (
                        <Text key={i}>{line || ' '}</Text>
                      ))}
                    </Stack>
                  </Box>
                )}
                <Text color="color.text.subtle">
                  Anyone who can read this issue may see your comment. No fields will change.
                </Text>
              </Stack>
            </ModalBody>
            <ModalFooter>
              <Button appearance="subtle" isDisabled={sending} onClick={cancel}>
                Cancel
              </Button>
              {!editing && (
                <Button isDisabled={sending} onClick={() => setStage('edit')}>
                  Edit
                </Button>
              )}
              {editing ? (
                <Button appearance="primary" isDisabled={!text} onClick={() => setStage('review')}>
                  Review comment
                </Button>
              ) : (
                <Button appearance="primary" isDisabled={sending || pending} onClick={send}>
                  {sending ? 'Posting…' : 'Post comment'}
                </Button>
              )}
            </ModalFooter>
          </Modal>
        )}
      </ModalTransition>
    </Stack>
  );
}
