import type { ToolbarMenuItem } from "../types/editor";
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

export function ToolbarMenu({
  icon,
  label,
  showLabel = false,
  badge,
  items,
  className = '',
  active = false,
  title,
}: {
  icon: React.ReactNode;
  /** Accessible name and tooltip; shown next to the icon when showLabel is set. */
  label: string;
  showLabel?: boolean;
  /** Small text after the icon, e.g. the language code. */
  badge?: React.ReactNode;
  items: ToolbarMenuItem[];
  className?: string;
  active?: boolean;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const id = useId();
  const entries = () => [...(root.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])') ?? [])].filter((el) => el.offsetParent !== null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', onDown, true);
    const t = setTimeout(() => (entries().find((el) => el.getAttribute('aria-checked') === 'true') ?? entries()[0])?.focus());
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      clearTimeout(t);
    };
  }, [open]);

  // Keep the open menu inside the editor and the screen: move it sideways, and let it scroll when it is too tall.
  useLayoutEffect(() => {
    const el = pop.current;
    if (!open || !el) return;
    const fit = () => {
      el.style.translate = '';
      el.style.maxHeight = '';
      const r = el.getBoundingClientRect();
      const box = el.closest('.mb-editor')?.getBoundingClientRect();
      const left = Math.max(0, box?.left ?? 0) + 8;
      const right = Math.min(document.documentElement.clientWidth, box?.right ?? Infinity) - 8;
      const bottom = Math.min(window.innerHeight, box?.bottom ?? Infinity) - 8;
      const dx = r.left < left ? left - r.left : r.right > right ? Math.max(right - r.right, left - r.left) : 0;
      if (dx) el.style.translate = `${dx}px 0`;
      if (r.bottom > bottom) el.style.maxHeight = `${Math.max(120, bottom - r.top)}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [open]);

  const close = (focusButton = true) => {
    setOpen(false);
    if (focusButton) button.current?.focus();
  };
  const onKey = (e: React.KeyboardEvent) => {
    const list = entries();
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      list[e.key === 'Home' ? 0 : list.length - 1]?.focus();
    } else if (e.key === 'Tab') setOpen(false);
  };

  return (
    <div className={`mb-menu ${className}`} ref={root} onKeyDown={open ? onKey : undefined}>
      <button
        ref={button}
        type="button"
        className={`mb-btn mb-btn-ghost mb-menu-btn${open || active ? ' is-active' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        title={title ?? label}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        {icon}
        {showLabel && <span className="mb-btn-label">{label}</span>}
        {badge}
      </button>
      {open && (
        <div className="mb-menu-pop" ref={pop} role="menu" id={id} aria-label={label}>
          {items.map((it, k) => {
            const cls = it.className ? ` ${it.className}` : '';
            if (it.kind === 'separator') return <div key={k} className={`mb-menu-sep${cls}`} role="separator" />;
            if (it.kind === 'heading') return <div key={k} className={`mb-menu-heading${cls}`} role="presentation">{it.label}</div>;
            if (it.kind === 'check')
              return (
                <button key={k} type="button" role="menuitemcheckbox" aria-checked={it.checked} tabIndex={-1} className={`mb-menu-item${cls}`} onClick={() => it.onChange(!it.checked)}>
                  <span className="mb-menu-icon">{it.icon}</span>
                  <span className="mb-menu-label">{it.label}</span>
                  <span className={`mb-menu-switch${it.checked ? ' is-on' : ''}`} aria-hidden="true" />
                </button>
              );
            if (it.kind === 'radio')
              return (
                <button key={k} type="button" role="menuitemradio" aria-checked={it.checked} tabIndex={-1} className={`mb-menu-item${cls}`} onClick={() => { it.onSelect(); close(); }}>
                  <span className="mb-menu-icon mb-menu-radio" aria-hidden="true">{it.checked ? '✓' : ''}</span>
                  <span className="mb-menu-label">{it.label}</span>
                  {it.hint && <span className="mb-menu-hint">{it.hint}</span>}
                </button>
              );
            return (
              <button key={k} type="button" role="menuitem" tabIndex={-1} disabled={it.disabled} className={`mb-menu-item${cls}`} onClick={() => { close(false); it.onSelect(); }}>
                <span className="mb-menu-icon">{it.icon}</span>
                <span className="mb-menu-label">{it.label}</span>
                {it.hint && <span className="mb-menu-hint">{it.hint}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
