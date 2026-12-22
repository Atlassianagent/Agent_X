import { useState, useEffect, useRef, useCallback } from 'react';
import { accessLost } from './display.js';

// The parent keys each view by the Jira issue or list scope. Keep only the
// latest read and never replay a write when the component mounts again.
export function useCheck(read) {
  const [state, setState] = useState({ result: null, pending: true, failedRefresh: false });
  const generation = useRef(0);
  const reading = useRef(false);
  const load = useCallback(
    async (fresh = false) => {
      if (reading.current) return;
      const ticket = ++generation.current;
      reading.current = true;
      setState((prev) => ({ ...prev, pending: true }));
      const result = await read(fresh);
      if (generation.current === ticket) {
        reading.current = false;
        setState((prev) =>
          fresh && prev.result?.ok && !result.ok && !accessLost(result)
            ? { ...prev, pending: false, failedRefresh: true }
            : { result, pending: false, failedRefresh: false },
        );
      }
    },
    [read],
  );
  useEffect(() => {
    load();
    return () => {
      generation.current++;
      reading.current = false;
    };
  }, [load]);
  return { ...state, load };
}
