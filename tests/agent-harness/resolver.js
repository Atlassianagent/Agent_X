// Panel entry for the test app: the real panel bindings over canned tool data.
// Replaces src/frontend/resolver.js so the test app needs no storage or Jira permissions.
import { makeResolver } from '@forge/resolver';
import * as actions from '../index.js';
import { makePanelHandlers } from './bindings.js';

const noStore = { get: async () => undefined, set: async () => {}, delete: async () => {} };

export const handler = makeResolver(makePanelHandlers(actions, noStore, async () => {}));
