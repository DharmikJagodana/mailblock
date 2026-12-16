/** Small pieces of the demo app's own interface (not part of the editor). */
import React, { useEffect, useRef } from 'react';

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input, textarea, button:not(.d-x)')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, []);
  return (
    <div className="d-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`d-modal${wide ? ' is-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="d-modal-head">
          <h2>{title}</h2>
          <button type="button" className="d-x" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="d-modal-body">{children}</div>
        {footer && <div className="d-modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 3200);
    return () => clearTimeout(t);
  }, [text]);
  return (
    <div className="d-toast" role="status">
      {text}
    </div>
  );
}

export const Logo = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
    <rect x="2" y="4" width="20" height="16" rx="3" fill="#4f46e5" />
    <path d="m3.5 6.5 8.5 6 8.5-6" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="13" y="13" width="7" height="5" rx="1.2" fill="#a5b4fc" />
  </svg>
);
