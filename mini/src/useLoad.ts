import { useEffect, useState } from 'react';

/** Loads something when `key` changes, and ignores an answer that arrives after it changed again. */
export function useLoad<T>(key: string, load: () => Promise<T>): { data?: T; problem?: string; again: () => void } {
  const [state, setState] = useState<{ data?: T; problem?: string }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setState({});
    load().then(
      (data) => current && setState({ data }),
      (error: Error) => current && setState({ problem: error.message }),
    );
    return () => void (current = false);
    // `load` is a new function on every render. `key` says when it really changed.
  }, [key, attempt]);
  return { ...state, again: () => setAttempt((n) => n + 1) };
}
