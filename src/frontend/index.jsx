import React from 'react';
import ForgeReconciler, { useProductContext } from '@forge/react';
import { invoke } from '@forge/bridge';
import { createTools } from './tools.js';
import { Panel } from './Panel.jsx';

const tools = createTools(invoke);
function App() {
  // The host key is only a navigation guard. The resolver supplies authoritative context.
  const context = useProductContext();
  const issueKey = context?.extension?.issue?.key;
  return <Panel tools={tools} expectedKey={issueKey} />;
}
ForgeReconciler.render(<App />);
