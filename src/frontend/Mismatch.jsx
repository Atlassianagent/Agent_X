import React from 'react';
import { Box, Heading, Image, Inline, Link, Lozenge, Stack, Text, xcss } from '@forge/react';
import { linkFor } from './display.js';
import mismatchIcon from './assets/mismatch.svg';

const card = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border.warning',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.large',
  boxShadow: 'elevation.shadow.raised',
  overflow: 'hidden',
});
const header = xcss({ backgroundColor: 'color.background.warning' });
const icon = xcss({ width: '40px', minWidth: '40px' });
const side = { flexGrow: 1, width: '0px', minWidth: '0px', borderRadius: 'radius.medium' };
const jira = xcss({ ...side, backgroundColor: 'color.background.accent.blue.subtlest' });
const github = xcss({ ...side, backgroundColor: 'color.background.accent.purple.subtlest' });

// Jira and GitHub tell different stories. Show both sides and let a person decide.
export function Mismatch({ mismatch, issueKey, children }) {
  const { status, pullRequests, message } = mismatch;
  return (
    <Box xcss={card}>
      <Box xcss={header} padding="space.200">
        <Inline space="space.150" alignBlock="center">
          <Box xcss={icon}>
            <Image src={mismatchIcon} alt="" width="40px" />
          </Box>
          <Stack space="space.050">
            <Heading size="medium">Jira and GitHub disagree</Heading>
            <Text>{message}</Text>
          </Stack>
        </Inline>
      </Box>
      <Box padding="space.200">
        <Stack space="space.200">
          <Inline space="space.150" alignBlock="stretch">
            <Box xcss={jira} padding="space.150">
              <Stack space="space.100">
                <Text weight="bold">Jira says</Text>
                <Inline space="space.100" alignBlock="center" shouldWrap>
                  <Text>{issueKey}</Text>
                  <Lozenge appearance="inprogress" isBold>
                    {status}
                  </Lozenge>
                </Inline>
              </Stack>
            </Box>
            <Box xcss={github} padding="space.150">
              <Stack space="space.100">
                <Text weight="bold">GitHub says</Text>
                {pullRequests.map((pr) => (
                  <Inline key={pr.url} space="space.100" alignBlock="center" shouldWrap>
                    <Link href={linkFor('github', pr.url)}>{pr.label}</Link>
                    <Lozenge appearance={pr.status === 'merged' ? 'new' : 'success'} isBold>
                      {pr.status}
                    </Lozenge>
                  </Inline>
                ))}
              </Stack>
            </Box>
          </Inline>
          {children}
        </Stack>
      </Box>
    </Box>
  );
}
