/**
 * User-scoped preference storage backed by Forge KVS.
 *
 * Uses the `user:{accountId}:prefs` namespace so personal preferences stay
 * strictly separate from shared `cache:project:...` issue context entries.
 */

import { kvs } from '@forge/kvs';
import { buildUserPreferencesKey } from './keys.js';

/**
 * Reads stored preferences for a specific user account.
 *
 * @param {string} accountId
 * @param {object} [deps={}] - Optional test overrides (`kvs`).
 * @returns {Promise<{ ok: true, data: { accountId: string, preferences: object, updatedAt: string | null } }
 *   | { ok: false, error: object }>}
 */
export async function getUserPreferences(accountId, deps = {}) {
  const keyResult = buildUserPreferencesKey(accountId);
  if (!keyResult.ok) {
    return keyResult;
  }

  const store = deps.kvs || kvs;

  try {
    const stored = await store.get(keyResult.value);
    return {
      ok: true,
      data: {
        accountId: keyResult.accountId,
        preferences: stored?.preferences ?? {},
        updatedAt: stored?.updatedAt ?? null,
      },
    };
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'STORAGE_ERROR',
        status: 500,
        message: error?.message || 'Failed to read user preferences.',
      },
    };
  }
}

/**
 * Saves preferences for a specific user account under their isolated key.
 *
 * @param {string} accountId
 * @param {object} preferences
 * @param {object} [deps={}] - Optional test overrides (`kvs`, `nowMs`).
 * @returns {Promise<{ ok: true, data: { accountId: string, preferences: object, updatedAt: string } }
 *   | { ok: false, error: object }>}
 */
export async function setUserPreferences(accountId, preferences, deps = {}) {
  const keyResult = buildUserPreferencesKey(accountId);
  if (!keyResult.ok) {
    return keyResult;
  }

  if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences)) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        status: 400,
        message: 'preferences must be a plain object.',
      },
    };
  }

  const store = deps.kvs || kvs;
  const nowMs = deps.nowMs ? deps.nowMs() : Date.now();
  const updatedAt = new Date(nowMs).toISOString();

  try {
    await store.set(keyResult.value, {
      version: 1,
      accountId: keyResult.accountId,
      preferences,
      updatedAt,
    });

    return {
      ok: true,
      data: {
        accountId: keyResult.accountId,
        preferences,
        updatedAt,
      },
    };
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'STORAGE_ERROR',
        status: 500,
        message: error?.message || 'Failed to save user preferences.',
      },
    };
  }
}
