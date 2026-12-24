import { useCallback, useRef, type MutableRefObject } from 'react';

const GAP = 4;
const EDGE = 8;

const canPopover = (el: HTMLElement) => typeof el.showPopover === 'function';

/**
 * Lifts a popover or dialog into the browser's top layer, above everything
 * on the page: no parent's overflow can clip it and no z-index can cover it.
 * The element keeps its place in the DOM, so styles, focus and events work
 * as before; only where it is drawn changes.
 */
export function showOnTop(el: HTMLElement) {
  if (!canPopover(el)) return;
  if (!el.hasAttribute('popover')) el.setAttribute('popover', 'manual');
  try {
    if (!el.matches(':popover-open')) el.showPopover();
  } catch {
    // Not connected yet, or already shown by the browser: nothing to do.
  }
}

/**
 * A ref for a menu, list or panel that CSS places next to its anchor
 * (position: absolute against its offset parent). It is drawn on top of
 * everything at that same spot, follows the anchor when anything scrolls
 * or resizes, opens upward when there isn't room below, and stays inside
 * the window.
 */
export function useFloating<T extends HTMLElement>(also?: MutableRefObject<T | null>): (el: T | null) => void {
  const cleanup = useRef<(() => void) | null>(null);
  return useCallback((el: T | null) => {
    if (also) also.current = el;
    cleanup.current?.();
    cleanup.current = null;
    if (!el) return;
    const anchor = (el.offsetParent as HTMLElement | null) ?? el.parentElement;
    if (!anchor) return;

    // Where CSS put it, relative to the anchor, before it leaves the layout.
    const start = el.getBoundingClientRect();
    const a0 = anchor.getBoundingClientRect();
    const dx = start.left - a0.left;
    const dy = start.top - a0.top;
    const below = dy >= a0.height - 1; // placed under the anchor, so it may flip above it

    el.classList.add('mb-floating');
    const s = el.style;
    s.position = 'fixed';
    s.margin = '0';
    s.right = s.bottom = 'auto';
    s.insetInlineEnd = s.insetInlineStart = 'auto';
    s.width = `${start.width}px`;
    s.boxSizing = 'border-box';
    if (!canPopover(el)) s.zIndex = '2147483000';
    showOnTop(el);
    const cssMax = parseFloat(getComputedStyle(el).maxHeight) || Infinity;

    const place = () => {
      const a = anchor.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      s.maxHeight = '';
      const h = Math.min(el.offsetHeight, cssMax);
      const w = el.offsetWidth;
      let top = a.top + dy;
      let maxH: number | null = null;
      if (top + h > vh - EDGE) {
        const above = a.top - GAP - h;
        if (below && above >= EDGE) top = above;
        else if (below && a.top - GAP - EDGE > vh - EDGE - top) {
          // More room above than below: open upward and scroll inside.
          maxH = a.top - GAP - EDGE;
          top = EDGE;
        } else maxH = Math.max(120, vh - EDGE - top);
      }
      if (maxH !== null) {
        s.maxHeight = `${maxH}px`;
        s.overflowY = 'auto';
      }
      const left = Math.min(Math.max(EDGE, a.left + dx), Math.max(EDGE, vw - EDGE - w));
      s.top = `${Math.round(top)}px`;
      s.left = `${Math.round(left)}px`;
    };
    place();

    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    window.addEventListener('scroll', later, true);
    window.addEventListener('resize', later);
    // The on-screen keyboard only changes the visual viewport.
    window.visualViewport?.addEventListener('resize', later);
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(later) : null;
    resize?.observe(el);
    resize?.observe(anchor);
    cleanup.current = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', later, true);
      window.removeEventListener('resize', later);
      window.visualViewport?.removeEventListener('resize', later);
      resize?.disconnect();
    };
  }, [also]);
}

/** A ref for a full-screen dialog backdrop (.mb-modal): drawn above everything on the page. */
export function onTop(el: HTMLElement | null) {
  if (el) showOnTop(el);
}
