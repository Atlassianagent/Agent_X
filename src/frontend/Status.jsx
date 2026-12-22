import React, { useEffect, useState } from 'react';
import { Box, Button, Inline, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { accessLost } from './display.js';

export function Loading({ label = 'Gathering Jira, GitHub and Slack context…' }) {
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
        title={accessLost(result) ? 'Access unavailable' : 'Couldn’t load this view'}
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
