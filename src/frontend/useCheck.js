import { useEffect, useRef, useState } from 'react';
import { timestamp } from './display.js';

// Initial read, manual retry and queued refresh share one request generation.
// The caller remounts this hook for a new issue/project. Never let a response
// from an earlier screen replace its successor.
export function useCheck(read, queue) {
  const [state, setState] = useState({ result: null, phase: 'loading', message: '' });
  const version = useRef(0);
  const timer = useRef(null);
  const locked = useRef(false);

  function update(id, result, phase = 'ready', message = '') {
    if (id !== version.current) return;
    locked.current = phase === 'queued' || phase === 'loading';
    setState({ result, phase, message });
  }

  async function load() {
    if (locked.current) return;
    const id = ++version.current;
    update(id, null, 'loading');
    update(id, await read());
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
    const baseline = timestamp(previous.asOf);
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
        const current = timestamp(next.asOf);
        if (Number.isFinite(current) && (!Number.isFinite(baseline) || current > baseline)) {
          update(id, next);
          return;
        }
        if (step + 1 < delays.length) poll(step + 1);
        else
          update(
            id,
            next,
            'delayed',
            'Still waiting for a newer result. Check again without queuing another refresh.',
          );
      }, delays[step]);
    }
    poll(0);
  }

  return { ...state, load, refresh };
}
