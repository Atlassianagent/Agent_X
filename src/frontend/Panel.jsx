import React, { useState } from 'react';
import { Box, Stack, Tab, TabList, TabPanel, Tabs, xcss } from '@forge/react';
import { IssueBanner } from './IssueBanner.jsx';
import { Loading, Problem } from './Status.jsx';
import { Insight } from './Insight.jsx';
import { Project } from './Project.jsx';
import { useCheck } from './useCheck.js';

const body = xcss({ width: '100%', minWidth: '0px' });

function Workspace({ tools, context }) {
  const [tab, setTab] = useState(0);
  const [accessLost, setAccessLost] = useState(false);
  const { projectKey, issueKey } = context;
  const check = useCheck(
    () => tools.insight(issueKey),
    () => tools.refresh(projectKey, issueKey),
  );
  return (
    <Stack space="space.150">
      <IssueBanner
        projectKey={projectKey}
        data={!accessLost && check.result?.ok ? check.result.data : null}
      />
      <Tabs
        id="handoff"
        selected={tab}
        onChange={(index) => setTab(index)}
        shouldUnmountTabPanelOnChange={false}
      >
        <TabList>
          <Tab>This issue</Tab>
          <Tab>Project</Tab>
        </TabList>
        <TabPanel>
          <Box xcss={body} paddingBlock="space.200">
            <Insight
              tools={tools}
              check={check}
              openProject={() => setTab(1)}
              onAccessLost={() => setAccessLost(true)}
            />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={body} paddingBlock="space.200">
            {tab === 1 && <Project tools={tools} projectKey={projectKey} />}
          </Box>
        </TabPanel>
      </Tabs>
    </Stack>
  );
}

export function Panel({ tools, expectedKey = undefined }) {
  const context = useCheck(tools.context, undefined);
  if (!context.result?.ok)
    return (
      <Stack space="space.150">
        <IssueBanner />
        {context.result ? (
          <Problem result={context.result} retry={context.load} />
        ) : (
          <Loading label="Opening Handoff Check…" />
        )}
      </Stack>
    );
  const data = context.result.data;
  if (expectedKey && data.issueKey !== expectedKey) {
    return (
      <Problem
        result={{ error: 'The current issue changed. Reopen the panel to continue.' }}
        retry={context.load}
      />
    );
  }
  return <Workspace key={data.issueKey} context={data} tools={tools} />;
}
