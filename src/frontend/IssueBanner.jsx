import React from 'react';
import { Box, Heading, Image, Inline, Stack, Text, xcss } from '@forge/react';
import flight from './assets/handoff-flight.svg';
import { isText } from './display.js';

const banner = xcss({
  backgroundColor: 'color.background.brand.bold',
  borderRadius: 'radius.large',
  boxShadow: 'elevation.shadow.raised',
  overflow: 'hidden',
});
const details = xcss({ flexGrow: 1, minWidth: '0px', width: '0px' });
const art = xcss({ width: '34%', maxWidth: '370px' });
const statusBadge = xcss({ backgroundColor: 'elevation.surface', borderRadius: 'radius.small' });

export function IssueBanner({ data = null, projectKey = '' }) {
  const title = isText(data?.summary) ? data.summary : '';
  const status = data?.status;
  const project = isText(data?.project?.name) ? data.project.name : projectKey;
  const path = data ? [project, data.issueType, data.key].filter(isText).join('  /  ') : '';
  const context = [
    isText(data?.priority) && data.priority + ' priority',
    data && (isText(data.assignee) ? data.assignee : 'Unassigned'),
  ]
    .filter(isText)
    .join('  ·  ') || (!data && 'Catches you up from Jira, GitHub and Slack');
  return (
    <Box xcss={banner}>
      <Inline alignBlock="center" spread="space-between">
        <Box xcss={details} paddingBlock="space.200" paddingInlineStart="space.300">
          <Stack space="space.100">
            {path && (
              <Text color="color.text.inverse" weight="medium" maxLines={2}>
                {path}
              </Text>
            )}
            {title && title.length > 60 ? (
              <Text size="large" weight="bold" color="color.text.inverse" maxLines={2}>
                {title}
              </Text>
            ) : (
              <Heading size="xlarge" color="color.text.inverse">{title || 'DevMate'}</Heading>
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
                  <Text color="color.text.inverse" maxLines={2}>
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
