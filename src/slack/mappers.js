/**
 * Pure mapping and lightweight signal-tagging helpers for Slack messages.
 *
 * Uses simple, transparent keyword matching (no AI model) to flag messages
 * that may contain technical decisions, unresolved questions, blockers, or
 * implementation discussions.
 */

export const SIGNAL_KEYS = [
  'technical_decision',
  'unresolved_question',
  'blocker',
  'implementation_discussion',
];

const SIGNAL_PATTERNS = [
  {
    key: 'technical_decision',
    pattern:
      /\b(decided|decision|agreed\s+to|approved|we'?ll\s+go\s+with|let'?s\s+use|chosen\s+approach|architecture|trade-?off|finalized)\b/i,
  },
  {
    key: 'unresolved_question',
    pattern:
      /\?|\b(not\s+sure|unclear|open\s+question|should\s+we|can\s+we|wondering|tbd|to\s+be\s+decided|need\s+clarification)\b/i,
  },
  {
    key: 'blocker',
    pattern:
      /\b(blocked|blocker|blocking|stuck|waiting\s+on|waiting\s+for|dependency|failing|broken|cannot|can'?t\s+proceed)\b/i,
  },
  {
    key: 'implementation_discussion',
    pattern:
      /\b(implement|implementation|endpoint|api|schema|migration|database|query|bug|fix|refactor|pull\s+request|\bpr\b|branch|deploy|middleware|config)\b/i,
  },
];

/**
 * Flags lightweight discussion categories that a message may relate to.
 *
 * @param {string} text
 * @returns {Array<string>}
 */
export function detectDiscussionSignals(text) {
  if (typeof text !== 'string' || text.trim().length === 0) {
    return [];
  }

  return SIGNAL_PATTERNS.filter(({ pattern }) => pattern.test(text)).map(({ key }) => key);
}

/**
 * Converts a Slack timestamp string (Unix seconds, e.g. `"1766318400.025669"`)
 * into an ISO-8601 UTC string. Returns null if the input cannot be parsed.
 *
 * @param {string | null | undefined} ts
 * @returns {string | null}
 */
export function formatSlackTimestamp(ts) {
  if (typeof ts !== 'string' && typeof ts !== 'number') {
    return null;
  }

  const seconds = Number(ts);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }

  return new Date(seconds * 1000).toISOString();
}

/**
 * Normalizes a single match object returned by Slack's `search.messages` API.
 *
 * @param {object} match
 * @returns {{
 *   ts: string | null,
 *   timestamp: string | null,
 *   text: string,
 *   author: { id: string | null, username: string | null },
 *   channel: { id: string | null, name: string | null, isPrivate: boolean },
 *   permalink: string | null,
 *   signals: Array<string>
 * }}
 */
export function mapSlackMessage(match) {
  const text = typeof match?.text === 'string' ? match.text : '';

  return {
    ts: match?.ts ?? null,
    timestamp: formatSlackTimestamp(match?.ts),
    text,
    author: {
      id: match?.user ?? null,
      username: match?.username ?? null,
    },
    channel: {
      id: match?.channel?.id ?? null,
      name: match?.channel?.name ?? null,
      isPrivate: Boolean(match?.channel?.is_private),
    },
    permalink: match?.permalink ?? null,
    signals: detectDiscussionSignals(text),
  };
}

/**
 * Counts how many returned discussions matched each lightweight signal category.
 *
 * @param {Array<{ signals: Array<string> }>} discussions
 * @returns {{ total: number, bySignal: Record<string, number> }}
 */
export function summarizeSignals(discussions) {
  const bySignal = Object.fromEntries(SIGNAL_KEYS.map((key) => [key, 0]));

  for (const discussion of discussions) {
    for (const signal of discussion.signals ?? []) {
      if (signal in bySignal) {
        bySignal[signal] += 1;
      }
    }
  }

  return {
    total: discussions.length,
    bySignal,
  };
}
