import React, { useState } from 'react';
import { Box, Tab, TabList, TabPanel, Tabs, xcss } from '@forge/react';
import { Loading, Problem } from './Status.jsx';
import { Insight } from './Insight.jsx';
import { Project } from './Project.jsx';
import { useCheck } from './useCheck.js';

const body = xcss({ width: '100%', minWidth: '0px' });

function Workspace({ tools, context }) {
  const [tab, setTab] = useState(0);
  const { projectKey, issueKey } = context;
  const check = useCheck(
    () => tools.insight(issueKey),
    () => tools.refresh(projectKey, issueKey),
  );
  return (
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
          <Insight tools={tools} check={check} openProject={() => setTab(1)} />
        </Box>
      </TabPanel>
      <TabPanel>
        <Box xcss={body} paddingBlock="space.200">
          {tab === 1 && <Project tools={tools} projectKey={projectKey} />}
        </Box>
      </TabPanel>
    </Tabs>
  );
}

export function Panel({ tools, expectedKey = undefined }) {
  const context = useCheck(tools.context, undefined);
  if (!context.result) return <Loading label="Opening Handoff Check…" />;
  if (!context.result.ok) return <Problem result={context.result} retry={context.load} />;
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
