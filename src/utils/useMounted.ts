import { useCallback, useEffect, useRef } from 'react';

/** Async event handlers may finish after navigation has removed their screen. */
export function useMounted(): () => boolean {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  return useCallback(() => mounted.current, []);
}
