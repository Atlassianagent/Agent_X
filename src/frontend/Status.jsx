import React, { useEffect, useState } from 'react';
import { Box, Button, Inline, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { accessLost, freshness } from './display.js';

export function Loading({ label = 'Checking linked work…' }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 1200);
    return () => clearTimeout(timer);
  }, []);
  return (
    <Box role="status" paddingBlock="space.300">
      <Inline alignBlock="center" space="space.150">
        <Spinner size="small" />
        <Text>{slow ? 'The first check can take a few seconds.' : label}</Text>
      </Inline>
    </Box>
  );
}

export function Problem({ result, retry }) {
  return (
    <Box role="alert" paddingBlock="space.100">
      <SectionMessage
        appearance={accessLost(result) ? 'warning' : 'error'}
        title={accessLost(result) ? 'Access unavailable' : 'Couldn’t complete the check'}
      >
        <Stack space="space.100" alignInline="start">
          <Text>{result.error}</Text>
          <Button onClick={retry}>Retry</Button>
        </Stack>
      </SectionMessage>
    </Box>
  );
}

export function useClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function CheckStatus({ check, now }) {
  const { result, phase, message, load, refresh } = check;
  const { label, exact, stale } = freshness(result, now);
  const [expanded, setExpanded] = useState(false);
  const delayed = phase === 'delayed';
  return (
    <Stack space="space.100">
      <Inline alignBlock="center" spread="space-between" shouldWrap space="space.100">
        <Inline alignBlock="center" space="space.100" shouldWrap>
          <Text color="color.text.subtle" size="small">
            {label}
          </Text>
          {exact && (
            <Button spacing="compact" appearance="subtle" onClick={() => setExpanded(!expanded)}>
              {expanded ? 'Hide time' : 'Show time'}
            </Button>
          )}
        </Inline>
        <Button
          spacing="compact"
          appearance="subtle"
          iconBefore="refresh"
          isDisabled={phase === 'queued'}
          onClick={delayed ? load : refresh}
        >
          {delayed ? 'Check again' : phase === 'queued' ? 'Checking…' : 'Refresh'}
        </Button>
      </Inline>
      {expanded && exact && <Text size="small">{exact}</Text>}
      {message && (
        <Box role="status">
          <Text>{message}</Text>
        </Box>
      )}
      {(result.partial || stale) && (
        <SectionMessage
          appearance="warning"
          title={result.partial ? 'Partial result' : 'Check the latest dates'}
        >
          <Text>
            {result.partial ? 'Some work could not be checked. ' : ''}
            {stale ? 'These dates may be out of date. ' : ''}Refresh to get a complete check.
          </Text>
        </SectionMessage>
      )}
    </Stack>
  );
}
