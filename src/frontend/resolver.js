// Server entry only. Keep API clients, credentials and storage out of the panel bundle.
import { makeResolver } from '@forge/resolver';
import { kvs } from '@forge/kvs';
import * as actions from '../index.js';
import { invalidateIssueContextCache } from '../storage/cache.js';
import { makePanelHandlers } from './bindings.js';

export const handler = makeResolver(makePanelHandlers(actions, kvs, invalidateIssueContextCache));
