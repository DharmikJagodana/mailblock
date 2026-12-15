import { useCallback, useRef, useState } from 'react';

export interface History<T> {
  value: T;
  /** Replace the value. `mergeKey` groups rapid edits (typing) into one undo step. */
  set: (next: T | ((prev: T) => T), mergeKey?: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  reset: (value: T) => void;
}

const LIMIT = 100;
const MERGE_MS = 800;

export function useHistory<T>(initial: T, onChange?: (v: T) => void): History<T> {
  const [state, setState] = useState({ past: [] as T[], present: initial, future: [] as T[] });
  const last = useRef<{ key?: string; at: number }>({ at: 0 });
  const cb = useRef(onChange);
  cb.current = onChange;

  const set = useCallback((next: T | ((prev: T) => T), mergeKey?: string) => {
    setState((s) => {
      const value = typeof next === 'function' ? (next as (p: T) => T)(s.present) : next;
      if (value === s.present) return s;
      const now = Date.now();
      const merge = !!mergeKey && last.current.key === mergeKey && now - last.current.at < MERGE_MS;
      last.current = { key: mergeKey, at: now };
      queueMicrotask(() => cb.current?.(value));
      return {
        past: merge ? s.past : [...s.past, s.present].slice(-LIMIT),
        present: value,
        future: [],
      };
    });
  }, []);

  const undo = useCallback(() => {
    setState((s) => {
      if (!s.past.length) return s;
      const prev = s.past[s.past.length - 1];
      last.current = { at: 0 };
      queueMicrotask(() => cb.current?.(prev));
      return { past: s.past.slice(0, -1), present: prev, future: [s.present, ...s.future] };
    });
  }, []);

  const redo = useCallback(() => {
    setState((s) => {
      if (!s.future.length) return s;
      const next = s.future[0];
      last.current = { at: 0 };
      queueMicrotask(() => cb.current?.(next));
      return { past: [...s.past, s.present], present: next, future: s.future.slice(1) };
    });
  }, []);

  const reset = useCallback((value: T) => setState({ past: [], present: value, future: [] }), []);

  return {
    value: state.present,
    set,
    undo,
    redo,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    reset,
  };
}
