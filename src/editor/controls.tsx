import type { Border, Padding } from "../types/design";
import React, { useContext, useLayoutEffect, useRef, useState } from 'react';
import { FONT_STACKS } from '../schema/defaults';
import { SectionStripContext, useEditor } from './context';
import { useConfig, useIcon, useT } from './config';
import { FieldOptionsContext, useFieldOptions } from './fields';
import { Align, BorderStyle, EditorErrorSource, EditorIcon, FormatKind, RepeaterLayout } from '../types/enums';
import { onTop } from './floating';

/** `aliases` are earlier titles of the same section, so `hiddenSections` written for them keep working. */
/** A part of a settings panel that the strip on small screens can show on its own. */
export function useStripSection(title: string, on = true) {
  const strip = useContext(SectionStripContext);
  const ref = useRef<HTMLDivElement>(null);
  const register = strip?.register;
  useLayoutEffect(() => (on && register && ref.current ? register(title, ref.current) : undefined), [register, title, on]);
  return { ref, alone: !!strip, shown: !strip || strip.only === title };
}

export function Section({ title, children, defaultOpen = true, aliases }: { title: string; children: React.ReactNode; defaultOpen?: boolean; aliases?: string[] }) {
  const [open, setOpen] = useState(defaultOpen);
  const t = useT();
  const icon = useIcon();
  const config = useConfig();
  const hidden = config.inspector ? config.inspector.hiddenSections : undefined;
  const left = !!hidden && (hidden.includes(title) || !!aliases?.some((a) => hidden.includes(a)));
  const strip = useStripSection(title, !left);
  if (left) return null;
  if (strip.alone) return (
    <div className="mb-section is-alone" data-mb-section={title} ref={strip.ref} hidden={!strip.shown}>
      <div className="mb-section-body">{children}</div>
    </div>
  );
  return (
    <div className="mb-section" data-mb-section={title}>
      <button type="button" className="mb-section-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>{t(title)}</span>
        <span className="mb-chevron">{open ? icon(EditorIcon.Collapse) : icon(EditorIcon.Expand)}</span>
      </button>
      {open && <div className="mb-section-body">{children}</div>}
    </div>
  );
}

/** The id of the enclosing Field's label, for inputs that a <label> can't name (contenteditable, comboboxes). */
export const FieldLabelContext = React.createContext<string | undefined>(undefined);

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  const t = useT();
  const labelId = React.useId();
  const options = useFieldOptions(label);
  if (options.hidden) return null;
  const shownHint = options.hint === false ? undefined : (options.hint ?? hint);
  return (
    <label
      className="mb-field"
      data-mb-field={label}
      onClick={(e) => {
        const target = e.target as HTMLElement;
        // Clicks inside the large field editor (rendered elsewhere, but inside this label in React) are its own.
        if (!e.currentTarget.contains(target)) return;
        // A <label> forwards clicks on anything that isn't a form control to its first
        // control, which for a merge-tag field or a number stepper is a button. A click in
        // the text of a merge-tag field would open the tag picker and take the caret away.
        if (!target.closest('.mb-label, .mb-hint')) {
          if (!target.closest('input, select, textarea, button, a[href]')) e.preventDefault();
          return;
        }
        e.preventDefault();
        (e.currentTarget.querySelector('input:not([type=hidden]), select, textarea, [contenteditable=true], [role=combobox]') as HTMLElement | null)?.focus();
      }}
    >
      <span className="mb-label" id={labelId}>{t(options.label ?? label)}</span>
      <FieldOptionsContext.Provider value={options}>
        <FieldLabelContext.Provider value={labelId}>{children}</FieldLabelContext.Provider>
      </FieldOptionsContext.Provider>
      {shownHint && <span className="mb-hint">{t(shownHint)}</span>}
    </label>
  );
}

/** A text field. Its placeholder is translated, unless `example` says it is a sample value (a date, a code, a URL). */
export function TextInput({ value, onChange, placeholder: rawPlaceholder, example, multiline, readOnly }: { value: string; onChange: (v: string) => void; placeholder?: string; example?: boolean; multiline?: boolean; readOnly?: boolean }) {
  const t = useT();
  const placeholder = rawPlaceholder && !example ? t(rawPlaceholder) : rawPlaceholder;
  return multiline ? (
    <textarea className="mb-input mb-textarea" value={value ?? ''} placeholder={placeholder} readOnly={readOnly} onChange={(e) => onChange(e.target.value)} />
  ) : (
    <input className="mb-input" value={value ?? ''} placeholder={placeholder} readOnly={readOnly} onChange={(e) => onChange(e.target.value)} />
  );
}

export function NumberInput({ value, onChange, min, max, step = 1, unit }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; unit?: string }) {
  const icon = useIcon();
  const { theme } = useEditor();
  const t = useT();
  const tok = typeof value === 'string' ? TOKEN.exec(value) : null;
  if (tok) {
    const n = Number(theme?.tokens[tok[1]]?.[tok[2]]);
    return (
      <div className="mb-color">
        <span className="mb-token-chip" title={t('Follows the theme')}>{tok[1]}.{tok[2]}{Number.isFinite(n) ? ` · ${n}${unit ?? ''}` : ''}</span>
        <button type="button" className="mb-icon-btn" title={t('Use a fixed value')} aria-label={t('Use a fixed value')} onClick={() => onChange(Number.isFinite(n) ? n : 0)}>{icon(EditorIcon.Close)}</button>
      </div>
    );
  }
  return (
    <div className="mb-number">
      <button type="button" onClick={() => onChange(clamp((value || 0) - step, min, max))} aria-label={t('Decrease')}>{icon(EditorIcon.Minus)}</button>
      <NumberDraft value={value} min={min} max={max} step={step} onChange={onChange} />
      {unit && <span className="mb-unit">{unit}</span>}
      <button type="button" onClick={() => onChange(clamp((value || 0) + step, min, max))} aria-label={t('Increase')}>{icon(EditorIcon.Plus)}</button>
    </div>
  );
}

/**
 * The number box itself. Typing is free (no jumps to the minimum while you
 * type); the value is checked when you press Enter or leave the box. Arrow
 * keys step, Shift+Arrow steps by ten.
 */
export function NumberDraft({ value, onChange, min, max, step = 1, ariaLabel }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; ariaLabel?: string }) {
  // Named by the field's label: a <label> would otherwise name the Decrease button before it.
  const fieldLabel = React.useContext(FieldLabelContext);
  const shown = Number.isFinite(value) ? String(value) : '0';
  const [draft, setDraft] = React.useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = parseFloat(draft);
    if (Number.isFinite(n)) onChange(clamp(n, min, max));
    setDraft(null);
  };
  return (
    <input
      type={FormatKind.Text}
      inputMode="decimal"
      dir="ltr"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabel ? undefined : fieldLabel}
      value={draft ?? shown}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = parseFloat(e.target.value);
        // Apply right away when the value is already valid, so the canvas follows.
        if (Number.isFinite(n) && (min === undefined || n >= min) && (max === undefined || n <= max)) onChange(clamp(n, min, max));
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const d = (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
          setDraft(null);
          onChange(clamp((Number.isFinite(value) ? value : 0) + d, min, max));
        } else if (e.key === 'Escape') setDraft(null);
      }}
    />
  );
}

function clamp(n: number, min?: number, max?: number) {
  if (min !== undefined && n < min) return min;
  if (max !== undefined && n > max) return max;
  return Math.round(n * 100) / 100;
}

const TOKEN = /^\{([a-zA-Z][\w-]*)\.([\w-]+)\}$/;

/**
 * Colour picker. With a theme, it also offers the theme's colour tokens:
 * picking one stores "{color.primary}", so the value follows the theme.
 */
export function ColorInput({ value, onChange, allowEmpty = true, noTokens }: { value: string; onChange: (v: string) => void; allowEmpty?: boolean; noTokens?: boolean }) {
  const icon = useIcon();
  const { theme } = useEditor();
  const t = useT();
  const tok = TOKEN.exec(value || '');
  const resolved = tok && theme ? String(theme.tokens[tok[1]]?.[tok[2]] ?? '') : value;
  const shown = resolved && TOKEN.test(resolved) && theme ? String(theme.tokens.color[TOKEN.exec(resolved)![2]] ?? '') : resolved;
  const hex = /^#[0-9a-f]{6}$/i.test(shown || '') ? shown : '#ffffff';
  const colors = !noTokens && theme ? Object.keys(theme.tokens.color) : [];
  const fieldLabel = React.useContext(FieldLabelContext);
  const pickId = React.useId();
  const colorOf = (name: string) => {
    const v = String(theme?.tokens.color[name] ?? '');
    const m = TOKEN.exec(v);
    return m ? String(theme?.tokens.color[m[2]] ?? '') : v;
  };
  return (
    <div className="mb-color-wrap">
      <div className="mb-color">
        <input type="color" id={pickId} value={hex} onChange={(e) => onChange(e.target.value)} aria-label={t('Pick colour')} aria-labelledby={fieldLabel ? `${fieldLabel} ${pickId}` : undefined} />
        {tok ? (
          <span className="mb-token-chip" title={t('Theme colour: {value}', { value: shown })}>
            <span className="mb-token-dot" style={{ background: shown }} />
            {tok[2]}
          </span>
        ) : (
          <input className="mb-input" dir="ltr" aria-labelledby={fieldLabel} value={value ?? ''} placeholder={allowEmpty ? (theme ? t('theme') : t('none')) : '#000000'} onChange={(e) => onChange(e.target.value)} />
        )}
        {(allowEmpty || tok) && value && (
          <button type="button" className="mb-icon-btn" onClick={() => onChange(allowEmpty ? '' : shown || '#000000')} title={tok ? t('Use a fixed colour') : t('Clear')} aria-label={tok ? t('Use a fixed colour') : t('Clear')}>{icon(EditorIcon.Close)}</button>
        )}
      </div>
      {colors.length > 0 && (
        <div className="mb-token-swatches" role={RepeaterLayout.List} aria-label={t('Theme colours')}>
          {colors.map((name) => (
            <button
              key={name}
              type="button"
              role="listitem"
              className={`mb-swatch${tok?.[2] === name ? ' is-active' : ''}`}
              translate="no"
              style={{ background: colorOf(name) }}
              title={`${name} (${colorOf(name)})`}
              onClick={() => onChange(`{color.${name}}`)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Option labels are translated unless the option is data (raw: names, fonts, versions) or has no words (400, H1, ⟸). */
const optionText = (t: (s: string) => string, label: string, raw?: boolean) => (raw || !/\p{L}{2}/u.test(label) ? label : t(label));

export function Select<T extends string | number>({ value, onChange, options, ariaLabel }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; raw?: boolean }[]; ariaLabel?: string }) {
  const t = useT();
  return (
    <select
      className="mb-input"
      aria-label={ariaLabel}
      value={String(value)}
      onChange={(e) => {
        const o = options.find((x) => String(x.value) === e.target.value);
        if (o) onChange(o.value);
      }}
    >
      {options.map((o) => (
        <option key={String(o.value)} value={String(o.value)}>
          {optionText(t, o.label, o.raw)}
        </option>
      ))}
    </select>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const t = useT();
  return (
    <label className="mb-toggle">
      <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
      <span className="mb-toggle-track" />
      <span>{t(label)}</span>
    </label>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode; title?: string; raw?: boolean }[] }) {
  const t = useT();
  const fieldLabel = React.useContext(FieldLabelContext);
  // Each option names itself: inside a Field's <label>, the first button would otherwise take the field label as its name.
  return (
    <div className="mb-segmented" role="radiogroup" aria-labelledby={fieldLabel}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} title={o.title ? t(o.title) : undefined} aria-label={typeof o.label === 'string' ? optionText(t, o.label, o.raw) : o.title ? t(o.title) : undefined} className={value === o.value ? 'is-active' : ''} onClick={() => onChange(o.value)}>
          {typeof o.label === 'string' ? optionText(t, o.label, o.raw) : o.label}
        </button>
      ))}
    </div>
  );
}

export function AlignInput({ value, onChange, justify }: { value: string; onChange: (v: Align) => void; justify?: boolean }) {
  const icon = useIcon();
  const opts: { value: Align; label: React.ReactNode; title: string }[] = [
    { value: Align.Left, label: icon(EditorIcon.AlignLeft), title: 'Left' },
    { value: Align.Center, label: icon(EditorIcon.AlignCenter), title: 'Center' },
    { value: Align.Right, label: icon(EditorIcon.AlignRight), title: 'Right' },
  ];
  if (justify) opts.push({ value: 'justify' as Align, label: icon(EditorIcon.AlignJustify), title: 'Justify' });
  return <Segmented value={value as Align} onChange={onChange} options={opts} />;
}

/** CSS padding shorthand editor: all sides, or each side. */
export function PaddingInput({ value, onChange }: { value: Padding; onChange: (v: Padding) => void }) {
  const tr = useT();
  const parts = String(value || '0px').trim().split(/\s+/).map((p) => parseFloat(p) || 0);
  const [t, r, b, l] =
    parts.length === 1 ? [parts[0], parts[0], parts[0], parts[0]] : parts.length === 2 ? [parts[0], parts[1], parts[0], parts[1]] : parts.length === 3 ? [parts[0], parts[1], parts[2], parts[1]] : parts;
  const same = t === r && r === b && b === l;
  const [more, setMore] = useState(!same);
  const set = (v: number[]) => onChange(v.every((x) => x === v[0]) ? `${v[0]}px` : v.map((x) => `${x}px`).join(' '));
  return (
    <div className="mb-padding">
      {!more ? (
        <NumberInput value={t} min={0} onChange={(n) => set([n, n, n, n])} unit="px" />
      ) : (
        <div className="mb-padding-grid">
          {(['Top', 'Right', 'Bottom', 'Left'] as const).map((side, i) => (
            <label key={side}>
              <span>{tr(side)}</span>
              <input
                type={FormatKind.Number}
                min={0}
                value={[t, r, b, l][i]}
                onChange={(e) => {
                  const v = [t, r, b, l];
                  v[i] = Math.max(0, parseFloat(e.target.value) || 0);
                  set(v);
                }}
              />
            </label>
          ))}
        </div>
      )}
      <button type="button" className="mb-link-btn" onClick={() => setMore(!more)}>
        {more ? tr('Same on all sides') : tr('Each side')}
      </button>
    </div>
  );
}

export function BorderInput({ value, onChange }: { value: Border | null; onChange: (v: Border | null) => void }) {
  const b = value ?? { width: 0, style: BorderStyle.Solid, color: '#d9dce1' };
  return (
    <div className="mb-border">
      <NumberInput value={b.width} min={0} max={20} unit="px" onChange={(width) => onChange(width ? { ...b, width } : null)} />
      <Select value={b.style} onChange={(style) => onChange({ ...b, style })} options={[{ value: BorderStyle.Solid, label: 'Solid' }, { value: BorderStyle.Dashed, label: 'Dashed' }, { value: BorderStyle.Dotted, label: 'Dotted' }]} />
      <ColorInput value={b.color} onChange={(color) => onChange({ ...b, color })} allowEmpty={false} />
    </div>
  );
}

/** The first font of a font list, without quotes. */
const fontName = (stack: string) => stack.split(',')[0].replace(/['"]/g, '').trim();

export function FontSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { fonts, update, design } = useEditor();
  const options: { value: string; label: string; raw?: boolean }[] = [{ value: '', label: 'Email default' }, ...fonts.map((f) => ({ value: f.value, label: f.label, raw: true })), ...FONT_STACKS.filter((s) => !fonts.some((f) => f.value === s.value)).map((s) => ({ ...s, raw: true }))];
  if (value && !options.some((o) => o.value === value)) options.push({ value, label: value.split(',')[0], raw: true });
  // Fonts added under Web fonts, unless the list has that font already.
  for (const w of design.body.webFonts ?? []) {
    const name = fontName(w.name);
    if (name && w.url && !options.some((o) => fontName(o.value).toLowerCase() === name.toLowerCase())) options.push({ value: `'${name}', Arial, Helvetica, sans-serif`, label: name, raw: true });
  }
  return (
    <Select
      value={value || ''}
      onChange={(v) => {
        const f = fonts.find((x) => x.value === v);
        if (f?.url) {
          const name = fontName(f.value);
          update((d) => {
            const list = d.body.webFonts ?? [];
            if (list.some((w) => w.url === f.url)) return d;
            return { ...d, body: { ...d.body, webFonts: [...list, { name, url: f.url! }] } };
          });
        }
        onChange(v);
      }}
      options={options}
    />
  );
}

const ASPECTS: { value: string; label: string; ratio: number | null }[] = [
  { value: 'free', label: 'Original', ratio: null },
  { value: '1', label: '1:1', ratio: 1 },
  { value: '4/3', label: '4:3', ratio: 4 / 3 },
  { value: '3/2', label: '3:2', ratio: 3 / 2 },
  { value: '16/9', label: '16:9', ratio: 16 / 9 },
  { value: '3/1', label: 'Banner 3:1', ratio: 3 },
];

/** Crop to an aspect ratio and scale down before upload, so emails don't carry 4000 px photos. */
export function CropModal({ file, onDone, onCancel, maxWidth = 1200 }: { file: File; onDone: (f: File) => void; onCancel: () => void; maxWidth?: number }) {
  const t = useT();
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [aspect, setAspect] = useState('free');
  const [zoom, setZoom] = useState(1);
  const [x, setX] = useState(50);
  const [y, setY] = useState(50);
  const [width, setWidth] = useState(maxWidth);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  React.useEffect(() => {
    const url = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => {
      setImg(i);
      setWidth(Math.min(maxWidth, i.naturalWidth));
    };
    i.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file, maxWidth]);

  const box = React.useMemo(() => {
    if (!img) return null;
    const W = img.naturalWidth;
    const H = img.naturalHeight;
    const ratio = ASPECTS.find((a) => a.value === aspect)?.ratio ?? W / H;
    let cw = W;
    let ch = W / ratio;
    if (ch > H) {
      ch = H;
      cw = H * ratio;
    }
    cw /= zoom;
    ch /= zoom;
    const sx = ((W - cw) * x) / 100;
    const sy = ((H - ch) * y) / 100;
    const outW = Math.round(Math.min(width, cw));
    const outH = Math.round((outW * ch) / cw);
    return { sx, sy, cw, ch, outW, outH };
  }, [img, aspect, zoom, x, y, width]);

  React.useEffect(() => {
    const c = canvasRef.current;
    if (!c || !img || !box) return;
    c.width = box.outW;
    c.height = box.outH;
    const g = c.getContext('2d');
    if (!g) return;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, box.sx, box.sy, box.cw, box.ch, 0, 0, box.outW, box.outH);
  }, [img, box]);

  const save = () => {
    const c = canvasRef.current;
    if (!c) return;
    const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    c.toBlob(
      (blob) => {
        if (!blob) return onDone(file);
        const name = file.name.replace(/\.[^.]+$/, '') + (type === 'image/png' ? '.png' : '.jpg');
        onDone(new File([blob], name, { type }));
      },
      type,
      0.85
    );
  };

  return (
    <div className="mb-modal" ref={onTop} role="dialog" aria-modal="true" aria-label={t('Crop image')} onClick={onCancel}>
      <div className="mb-modal-panel mb-crop" onClick={(e) => e.stopPropagation()}>
        <div className="mb-modal-head">
          <strong>{t('Crop and resize')}</strong>
          <span className="mb-spacer-flex" />
          {img && box && (
            <span className="mb-muted">
              {img.naturalWidth}×{img.naturalHeight} → {box.outW}×{box.outH}
            </span>
          )}
        </div>
        <div className="mb-crop-body">
          <div className="mb-crop-stage">{img ? <canvas ref={canvasRef} /> : <div className="mb-muted">{t('Loading…')}</div>}</div>
          <div className="mb-crop-controls">
            <Field label="Shape">
              <Select value={aspect} onChange={setAspect} options={ASPECTS.map((a) => ({ value: a.value, label: a.label }))} />
            </Field>
            <Field label="Zoom">
              <input type="range" min={1} max={4} step={0.05} value={zoom} onChange={(e) => setZoom(+e.target.value)} />
            </Field>
            <Field label="Horizontal position">
              <input type="range" min={0} max={100} value={x} onChange={(e) => setX(+e.target.value)} />
            </Field>
            <Field label="Vertical position">
              <input type="range" min={0} max={100} value={y} onChange={(e) => setY(+e.target.value)} />
            </Field>
            <Field label="Max width" hint="Twice the shown width looks sharp on retina screens">
              <NumberInput value={width} min={100} max={img?.naturalWidth ?? 4000} step={50} unit="px" onChange={setWidth} />
            </Field>
          </div>
        </div>
        <div className="mb-modal-foot">
          <button type="button" className="mb-btn" onClick={() => onDone(file)}>
            {t('Use original')}
          </button>
          <span className="mb-spacer-flex" />
          <button type="button" className="mb-btn" onClick={onCancel}>
            {t('Cancel')}
          </button>
          <button type="button" className="mb-btn mb-btn-primary" onClick={save} disabled={!img}>
            {t('Crop and upload')}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ImageInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { uploadImage, reportError } = useEditor();
  const ref = useRef<HTMLInputElement>(null);
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<File | null>(null);
  const upload = async (f: File) => {
    setPending(null);
    if (!uploadImage) return;
    setBusy(true);
    setError('');
    try {
      onChange(await uploadImage(f));
    } catch (err) {
      reportError?.(EditorErrorSource.Upload, err);
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mb-image-input">
      <TextInput value={value} onChange={onChange} placeholder="https://… or {{item.photo}}" />
      {uploadImage && (
        <>
          <button type="button" className="mb-btn" disabled={busy} onClick={() => ref.current?.click()}>
            {busy ? t('Uploading…') : t('Upload image')}
          </button>
          <input
            ref={ref}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              // Animated GIFs and SVGs would lose animation or vectors on a canvas.
              if (f.type === 'image/gif' || f.type === 'image/svg+xml') upload(f);
              else setPending(f);
            }}
          />
        </>
      )}
      {pending && <CropModal file={pending} onDone={upload} onCancel={() => setPending(null)} />}
      {error && <span className="mb-error">{error}</span>}
    </div>
  );
}
