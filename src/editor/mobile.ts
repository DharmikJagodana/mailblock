/**
 * Phone behaviour: bottom sheets that close with a swipe down, and a "Done"
 * bar above the on-screen keyboard while a field or text block is being typed in.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';

/** Pixels a sheet must travel (or a quick flick) before letting go closes it. */
const CLOSE_DISTANCE = 90;
const FLICK_SPEED = 0.6; // px per ms
/** Only touches that start this close to the sheet's top edge drag it (the grip and heading). */
const GRIP_HEIGHT = 56;

/** True when the drawer is laid out as a bottom sheet (the 600px container query sets --mb-sheet). */
const isSheet = (el: HTMLElement) => getComputedStyle(el).getPropertyValue('--mb-sheet').trim() === '1';

/** Touch handlers for a drawer: drag it down by its top edge, release past the threshold to close. */
export function useSheetSwipe(onClose: () => void) {
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  const onTouchStart = useCallback((e: React.TouchEvent<HTMLElement>) => {
    const sheet = e.currentTarget;
    if (e.touches.length !== 1 || !isSheet(sheet)) return;
    const top = sheet.getBoundingClientRect().top;
    const y = e.touches[0].clientY;
    if (y - top > GRIP_HEIGHT) return;
    drag.current = { y, t: Date.now(), dy: 0 };
  }, []);
  const onTouchMove = useCallback((e: React.TouchEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    d.dy = Math.max(0, e.touches[0].clientY - d.y);
    e.currentTarget.style.transition = 'none';
    e.currentTarget.style.transform = `translateY(${d.dy}px)`;
  }, []);
  const onTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      const d = drag.current;
      drag.current = null;
      if (!d) return;
      const el = e.currentTarget;
      el.style.transition = '';
      el.style.transform = '';
      const speed = d.dy / Math.max(1, Date.now() - d.t);
      if (d.dy > CLOSE_DISTANCE || (d.dy > 24 && speed > FLICK_SPEED)) onClose();
    },
    [onClose]
  );
  return { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: onTouchEnd };
}

const isTypingTarget = (el: Element | null): el is HTMLElement =>
  !!el && ((el as HTMLElement).isContentEditable || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'color', 'button', 'submit'].includes((el as HTMLInputElement).type)) || el.tagName === 'TEXTAREA');

/**
 * While someone types inside the editor on a narrow, touch screen: where to
 * show the Done bar (px from the bottom of the layout viewport, so it sits on
 * top of the keyboard), or null when not typing.
 */
export function useTypingBar(root: React.RefObject<HTMLElement | null>, maxWidth = 600): { bottom: number; done: () => void } | null {
  const [bottom, setBottom] = useState<number | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const coarse = window.matchMedia?.('(pointer: coarse)');
    const vv = window.visualViewport;
    const update = () => {
      const el = document.activeElement;
      const r = root.current;
      const on = !!r && isTypingTarget(el) && r.contains(el) && !!coarse?.matches && r.offsetWidth <= maxWidth;
      if (!on) return setBottom(null);
      const kb = vv ? Math.max(0, window.innerHeight - (vv.height + vv.offsetTop)) : 0;
      setBottom(Math.round(kb));
    };
    const later = () => setTimeout(update, 0);
    // A field that gets focus while the keyboard is up is scrolled into the
    // part of the screen the keyboard and the Done bar leave free.
    const reveal = () => {
      update();
      const el = document.activeElement as HTMLElement | null;
      const r = root.current;
      if (!el || !r || !r.contains(el) || !isTypingTarget(el) || !coarse?.matches) return;
      setTimeout(() => {
        const visible = vv ? vv.height + vv.offsetTop : window.innerHeight;
        const box = el.getBoundingClientRect();
        if (box.bottom > visible - 64 || box.top < 0) el.scrollIntoView({ block: 'center' });
      }, 250);
    };
    document.addEventListener('focusin', reveal);
    document.addEventListener('focusout', later);
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    return () => {
      document.removeEventListener('focusin', reveal);
      document.removeEventListener('focusout', later);
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
    };
  }, [root, maxWidth]);
  const done = useCallback(() => {
    const el = document.activeElement as HTMLElement | null;
    el?.blur();
    setBottom(null);
  }, []);
  return bottom === null ? null : { bottom, done };
}
