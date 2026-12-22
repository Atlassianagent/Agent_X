import React from 'react';
import ForgeReconciler, { useProductContext } from '@forge/react';
import { invoke } from '@forge/bridge';
import { createTools } from './tools.js';
import { Panel } from './Panel.jsx';

const tools = createTools(invoke);
function App() {
  // The resolver checks the supplied key against the host on every issue call.
  const context = useProductContext();
  const issueKey = context?.extension?.issue?.key;
  return <Panel tools={tools} issueKey={issueKey} loading={!context} />;
}
ForgeReconciler.render(<App />);
