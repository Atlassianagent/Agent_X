import React from 'react';
import { Box, Heading, Image, Inline, Stack, Text, xcss } from '@forge/react';
import flight from './assets/handoff-flight.svg';
import { isText } from './display.js';

const banner = xcss({
  backgroundColor: 'color.background.accent.blue.subtlest',
  borderRadius: 'radius.large',
  overflow: 'hidden',
});
const details = xcss({ flexGrow: 1, minWidth: '0px', width: '0px' });
const art = xcss({ width: '34%', maxWidth: '370px' });
const statusBadge = xcss({ backgroundColor: 'elevation.surface', borderRadius: 'radius.small' });

export function IssueBanner({ data = null, projectKey = '' }) {
  const title = isText(data?.summary) ? data.summary : '';
  const status = data?.status;
  const project = isText(data?.project?.name) ? data.project.name : projectKey;
  const path = data ? [project, data.issueType, data.key].filter(isText).join('  /  ') : 'Agent X';
  const context = [
    isText(data?.priority) && data.priority + ' priority',
    data && (isText(data.assignee) ? data.assignee : 'Unassigned'),
  ]
    .filter(isText)
    .join('  ·  ');
  return (
    <Box xcss={banner}>
      <Inline alignBlock="center" spread="space-between">
        <Box xcss={details} paddingBlock="space.200" paddingInlineStart="space.300">
          <Stack space="space.100">
            <Text color="color.text.information" weight="medium" maxLines={2}>
              {path}
            </Text>
            {title && title.length > 60 ? (
              <Text size="large" weight="bold" maxLines={2}>
                {title}
              </Text>
            ) : (
              <Heading size="xlarge">{title || 'DevMate'}</Heading>
            )}
            {(isText(status) || context) && (
              <Inline space="space.100" shouldWrap alignBlock="center">
                {isText(status) && (
                  <Box xcss={statusBadge} paddingInline="space.100" paddingBlock="space.025">
                    <Text size="small" weight="bold" color="color.text.information" maxLines={1}>
                      {status}
                    </Text>
                  </Box>
                )}
                {context && (
                  <Text color="color.text.subtle" maxLines={2}>
                    {context}
                  </Text>
                )}
              </Inline>
            )}
          </Stack>
        </Box>
        <Box xcss={art}>
          <Image src={flight} alt="" width="100%" />
        </Box>
      </Inline>
    </Box>
  );
}
