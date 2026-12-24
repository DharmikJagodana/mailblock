/**
 * Phone behaviour: a "Done" bar above the on-screen keyboard while a field or text block is being typed in.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';

const isTypingTarget = (el: Element | null): el is HTMLElement =>
  !!el && ((el as HTMLElement).isContentEditable || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'color', 'button', 'submit'].includes((el as HTMLInputElement).type)) || el.tagName === 'TEXTAREA');

/**
 * While someone types inside the editor on a narrow, touch screen: where to
 * show the Done bar (px from the bottom of the layout viewport, so it sits on
 * top of the keyboard), or null when not typing.
 */
export function useTypingBar(root: React.RefObject<HTMLElement | null>, maxWidth: number): { bottom: number; done: () => void } | null {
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
