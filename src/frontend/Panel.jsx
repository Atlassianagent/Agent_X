import React, { useCallback, useState } from 'react';
import { Box, Stack, Tabs, TabList, Tab, TabPanel, SectionMessage, Text, xcss } from '@forge/react';
import { IssueBanner } from './IssueBanner.jsx';
import { Insight } from './Insight.jsx';
import { WorkList } from './Project.jsx';
import { Loading, Problem } from './Status.jsx';
import { useCheck } from './useCheck.js';
import { isIssue } from './tools.js';
const body = xcss({ width: '100%', minWidth: '0px' });

function Workspace({ tools, issueKey }) {
  const [tab, setTab] = useState(0);
  const [denied, setDenied] = useState(false);
  const projectKey = issueKey.split('-')[0];
  const read = useCallback((fresh) => tools.issue(issueKey, fresh), [issueKey, tools]);
  const check = useCheck(read);
  const { result } = check;
  const data = !denied && result?.ok ? result.data : null;
  return (
    <Stack space="space.150">
      <IssueBanner projectKey={projectKey} data={data?.issue} />
      <Tabs id="devmate" selected={tab} onChange={setTab} shouldUnmountTabPanelOnChange={false}>
        <TabList>
          <Tab>This issue</Tab>
          <Tab>My work</Tab>
          <Tab>Project</Tab>
        </TabList>
        <TabPanel>
          <Box xcss={body} paddingBlock="space.200">
            {denied ? (
              <SectionMessage appearance="warning" title="Access changed">
                <Text>Reopen the issue to check your Jira access.</Text>
              </SectionMessage>
            ) : !result ? (
              <Loading />
            ) : !result.ok ? (
              <Problem result={result} retry={() => check.load(true)} />
            ) : (
              <Insight tools={tools} check={check} onAccessLost={() => setDenied(true)} />
            )}
          </Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={body} paddingBlock="space.200">
            {tab === 1 && <WorkList tools={tools} />}
          </Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={body} paddingBlock="space.200">
            {tab === 2 && <WorkList tools={tools} projectKey={projectKey} />}
          </Box>
        </TabPanel>
      </Tabs>
    </Stack>
  );
}
export function Panel({ tools, issueKey, loading = false }) {
  if (loading) return <Loading label="Opening DevMate…" />;
  if (!isIssue(issueKey))
    return (
      <SectionMessage title="Open a Jira issue">
        <Text>DevMate needs the current issue key to gather context.</Text>
      </SectionMessage>
    );
  return <Workspace key={issueKey} tools={tools} issueKey={issueKey} />;
}
