import React, { useEffect, useRef } from 'react';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [contenteditable=true], [tabindex]:not([tabindex="-1"])';

/** The visible, focusable elements inside an element, in tab order. */
export function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
}

/** Keeps Tab and Shift+Tab inside `root`. */
export function trapTab(e: React.KeyboardEvent<HTMLElement> | KeyboardEvent, root: HTMLElement): void {
  if (e.key !== 'Tab') return;
  const items = focusables(root);
  if (!items.length) return;
  const [first, last] = [items[0], items[items.length - 1]];
  const active = document.activeElement as HTMLElement | null;
  if (e.shiftKey && (active === first || !root.contains(active))) (e.preventDefault(), last.focus());
  else if (!e.shiftKey && (active === last || !root.contains(active))) (e.preventDefault(), first.focus());
}

/**
 * Modal dialog focus: moves focus into the dialog when it opens (to `initial`
 * if given, else its first control), keeps Tab inside it, and gives focus
 * back to whatever had it when the dialog closes. Spread the returned
 * props on the dialog element.
 */
export function useDialogFocus<T extends HTMLElement>(initial?: string) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const id = setTimeout(() => {
      const root = ref.current;
      if (!root || root.contains(document.activeElement)) return;
      const target = (initial ? root.querySelector<HTMLElement>(initial) : null) ?? focusables(root)[0] ?? root;
      if (target === root && !root.hasAttribute('tabindex')) root.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }, 0);
    return () => {
      clearTimeout(id);
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const onKeyDown = (e: React.KeyboardEvent<T>) => {
    if (ref.current) trapTab(e, ref.current);
  };
  return { ref, onKeyDown };
}
