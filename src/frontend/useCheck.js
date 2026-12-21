import { useEffect, useRef, useState } from 'react';
import { timestamp } from './display.js';

const waitingMessage =
  'Still waiting for a newer result. Check again without queuing another refresh.';

// Initial read, manual retry and queued refresh share one request generation.
// The caller remounts this hook for a new issue/project. Never let a response
// from an earlier screen replace its successor.
export function useCheck(read, queue) {
  const [state, setState] = useState({ result: null, phase: 'loading', message: '' });
  const version = useRef(0);
  const timer = useRef(null);
  const locked = useRef(false);
  const pendingSince = useRef(null);

  function isNewCheck(next) {
    const time = timestamp(next.asOf);
    return (
      Number.isFinite(time) &&
      (!Number.isFinite(pendingSince.current) || time > pendingSince.current)
    );
  }

  function update(id, result, phase = 'ready', message = '') {
    if (id !== version.current) return;
    locked.current = phase === 'queued' || phase === 'loading';
    setState({ result, phase, message });
  }

  async function load() {
    if (locked.current) return;
    const id = ++version.current;
    update(id, null, 'loading');
    const next = await read();
    if (id !== version.current) return;
    if (pendingSince.current !== null && next.ok) {
      if (!isNewCheck(next)) {
        update(id, next, 'delayed', waitingMessage);
        return;
      }
      pendingSince.current = null;
    }
    update(id, next);
  }

  useEffect(() => {
    load();
    return () => {
      ++version.current;
      locked.current = false;
      clearTimeout(timer.current);
    };
  }, []);

  async function refresh() {
    if (locked.current || !state.result?.ok) return;
    const previous = state.result;
    const id = ++version.current;
    update(id, previous, 'queued', 'Requesting a fresh check…');
    const ack = await queue();
    if (id !== version.current) return;
    if (!ack.ok) {
      update(id, ack);
      return;
    }
    update(id, previous, 'queued', 'Refresh queued. Showing the previous check.');
    pendingSince.current = timestamp(previous.asOf);
    const delays = [2000, 3000, 5000];
    function poll(step) {
      timer.current = setTimeout(async () => {
        const next = await read();
        if (id !== version.current) return;
        // Fail closed on a failed read. Previously visible issues may now be restricted.
        if (!next.ok) {
          update(id, next);
          return;
        }
        if (isNewCheck(next)) {
          pendingSince.current = null;
          update(id, next);
          return;
        }
        if (step + 1 < delays.length) poll(step + 1);
        else update(id, next, 'delayed', waitingMessage);
      }, delays[step]);
    }
    poll(0);
  }

  return { ...state, load, refresh };
}
