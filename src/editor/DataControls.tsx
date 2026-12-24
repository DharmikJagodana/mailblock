import type { FieldType } from "../types/data";
import type { Condition, DataSource, RepeatSpec, RepeaterColumn, SortSpec } from "../types/design";
import type { PathOption } from '../types/internal';
import React from 'react';
import { defaultRepeaterColumn } from '../schema/defaults';
import { useEditor } from './context';
import { useIcon, useT } from './config';
import { Field, NumberInput, Select, TextInput, Toggle } from './controls';
import { CurrencyInput, TimeZoneInput } from './inputs';
import { DateFormatInput } from './formats';
import { autoRenderer } from '../data/format';
import { sourceKey, sourceOptions, sourcePathOptions } from './dataOptions';
import { AggregateFn, Align, ConditionMatch, ConditionOp, EditorIcon, FieldRenderer, NumberStyle, SortDirection } from '../types/enums';

export const RENDERERS: { value: FieldRenderer; label: string }[] = [
  { value: FieldRenderer.Auto, label: 'Automatic' },
  { value: FieldRenderer.Text, label: 'Plain text' },
  { value: FieldRenderer.Number, label: 'Number' },
  { value: FieldRenderer.Date, label: 'Date' },
  { value: FieldRenderer.DateRange, label: 'Date range' },
  { value: FieldRenderer.Pill, label: 'Coloured label' },
  { value: FieldRenderer.Chips, label: 'Chips' },
  { value: FieldRenderer.Link, label: 'Link' },
  { value: FieldRenderer.Person, label: 'People' },
  { value: FieldRenderer.Rating, label: 'Stars' },
  { value: FieldRenderer.Progress, label: 'Progress bar' },
  { value: FieldRenderer.Boolean, label: 'Yes / No' },
  { value: FieldRenderer.Image, label: 'Image' },
  { value: FieldRenderer.Address, label: 'Address' },
  { value: FieldRenderer.Color, label: 'Colour swatch' },
];

export function PathPicker({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: PathOption[] }) {
  const t = useT();
  const known = options.some((o) => o.value === value);
  return (
    <div className="mb-path">
      <Select
        value={known ? value : '__custom'}
        onChange={(v) => onChange(v === '__custom' ? value : v)}
        options={[...options.map((o) => ({ value: o.value, label: o.label, raw: true })), { value: '__custom', label: 'Custom path…' }]}
      />
      {!known && <TextInput value={value} onChange={onChange} placeholder="field id or company.name" />}
    </div>
  );
}

const OPS: { value: ConditionOp; label: string; noValue?: boolean }[] = [
  { value: ConditionOp.Eq, label: 'is' },
  { value: ConditionOp.Neq, label: 'is not' },
  { value: ConditionOp.Contains, label: 'contains' },
  { value: ConditionOp.NotContains, label: 'does not contain' },
  { value: ConditionOp.Empty, label: 'is empty', noValue: true },
  { value: ConditionOp.NotEmpty, label: 'is not empty', noValue: true },
  { value: ConditionOp.Gt, label: '>' },
  { value: ConditionOp.Gte, label: '≥' },
  { value: ConditionOp.Lt, label: '<' },
  { value: ConditionOp.Lte, label: '≤' },
  { value: ConditionOp.IsDone, label: 'is done', noValue: true },
  { value: ConditionOp.IsNotDone, label: 'is not done', noValue: true },
];

export function ConditionEditor({ value, onChange, options, emptyLabel = 'Always show' }: { value: Condition | null | undefined; onChange: (c: Condition | null) => void; options: PathOption[]; emptyLabel?: string }) {
  const icon = useIcon();
  const t = useT();
  const cond = value ?? { match: ConditionMatch.All, rules: [] };
  const set = (c: Condition) => onChange(c.rules.length ? c : null);
  return (
    <div className="mb-condition">
      {!cond.rules.length && <div className="mb-muted">{t(emptyLabel)}</div>}
      {cond.rules.length > 1 && (
        <Select
          value={cond.match}
          onChange={(match) => set({ ...cond, match })}
          options={[
            { value: ConditionMatch.All, label: 'All rules match' },
            { value: ConditionMatch.Any, label: 'Any rule matches' },
          ]}
        />
      )}
      {cond.rules.map((r, i) => {
        const op = OPS.find((o) => o.value === r.op);
        const patch = (p: Partial<typeof r>) => set({ ...cond, rules: cond.rules.map((x, j) => (j === i ? { ...x, ...p } : x)) });
        return (
          <div className="mb-rule" key={i}>
            <PathPicker value={r.path} onChange={(path) => patch({ path })} options={options} />
            <Select value={r.op} onChange={(o) => patch({ op: o })} options={OPS} />
            {!op?.noValue && <TextInput value={String(r.value ?? '')} onChange={(v) => patch({ value: v })} placeholder="value" />}
            <button type="button" className="mb-icon-btn" title={t('Remove rule')} aria-label={t('Remove rule')} onClick={() => set({ ...cond, rules: cond.rules.filter((_, j) => j !== i) })}>
              {icon(EditorIcon.Close)}
            </button>
          </div>
        );
      })}
      <button type="button" className="mb-btn" aria-label={t('Add rule')} onClick={() => set({ ...cond, rules: [...cond.rules, { path: options[0]?.value ?? 'name', op: ConditionOp.NotEmpty, value: '' }] })}>
        + {t('Add rule')}
      </button>
    </div>
  );
}

/** Source, filter, sort and limit for a repeater or a repeated row. */
export function RepeatEditor({ value, onChange }: { value: RepeatSpec; onChange: (patch: Partial<RepeatSpec>) => void }) {
  const { schema } = useEditor();
  const t = useT();
  const sources = sourceOptions(schema, t);
  const current = sourceKey(value.source);
  const options = sourcePathOptions(schema, value.source);
  const sort: SortSpec = value.sort ?? { path: '', dir: SortDirection.Asc };
  return (
    <>
      <Field label="Repeat for each">
        <Select
          value={current}
          onChange={(k) => {
            const s = sources.find((x) => x.value === k);
            if (s) onChange({ source: s.source as DataSource });
          }}
          options={sources.some((s) => s.value === current) ? sources : [{ value: current, label: current, source: value.source, raw: true as const }, ...sources]}
        />
      </Field>
      <Field label="Only include items where">
        <ConditionEditor value={value.filter} onChange={(filter) => onChange({ filter })} options={options} emptyLabel="All items" />
      </Field>
      <Field label="Sort by">
        <div className="mb-inline">
          <Select value={sort.path} onChange={(path) => onChange({ sort: path ? { ...sort, path } : null })} options={[{ value: '', label: 'Source order' }, ...options]} />
          {sort.path && (
            <Select value={sort.dir} onChange={(dir) => onChange({ sort: { ...sort, dir } })} options={[{ value: SortDirection.Asc, label: 'Ascending' }, { value: SortDirection.Desc, label: 'Descending' }]} />
          )}
        </div>
      </Field>
      <Field label="Show at most" hint="0 shows all items">
        <NumberInput value={value.limit} min={0} onChange={(limit) => onChange({ limit })} />
      </Field>
      <Field label="Text when cut" hint="{{count}} is the number not shown">
        <TextInput value={value.moreText} onChange={(moreText) => onChange({ moreText })} />
      </Field>
    </>
  );
}

const AGGS: { value: AggregateFn | ''; label: string }[] = [
  { value: '', label: 'No total' },
  { value: AggregateFn.Sum, label: 'Sum' },
  { value: AggregateFn.Avg, label: 'Average' },
  { value: AggregateFn.Min, label: 'Min' },
  { value: AggregateFn.Max, label: 'Max' },
  { value: AggregateFn.Count, label: 'Count' },
];

export function RepeaterColumnsEditor({ columns, onChange, options }: { columns: RepeaterColumn[]; onChange: (c: RepeaterColumn[]) => void; options: PathOption[] }) {
  const t = useT();
  const icon = useIcon();
  const patch = (i: number, p: Partial<RepeaterColumn>) => onChange(columns.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= columns.length) return;
    const next = [...columns];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <div className="mb-columns-editor">
      {columns.map((c, i) => (
        <details key={c.id} className="mb-col-card">
          <summary>
            <span>{c.header || c.path}</span>
            <span className="mb-col-actions">
              <button type="button" className="mb-icon-btn" title={t('Move up')} aria-label={t('Move up')} onClick={(e) => (e.preventDefault(), move(i, -1))}>{icon(EditorIcon.MoveUp)}</button>
              <button type="button" className="mb-icon-btn" title={t('Move down')} aria-label={t('Move down')} onClick={(e) => (e.preventDefault(), move(i, 1))}>{icon(EditorIcon.MoveDown)}</button>
              <button type="button" className="mb-icon-btn" title={t('Remove column')} aria-label={t('Remove column')} onClick={(e) => (e.preventDefault(), onChange(columns.filter((_, j) => j !== i)))}>{icon(EditorIcon.Close)}</button>
            </span>
          </summary>
          <Field label="Header">
            <TextInput value={c.header} onChange={(header) => patch(i, { header })} />
          </Field>
          <Field label="Value">
            <PathPicker
              value={c.path}
              options={options}
              onChange={(path) => {
                const o = options.find((x) => x.value === path);
                patch(i, { path, header: c.header === '' || options.some((x) => x.label === c.header) ? o?.label ?? c.header : c.header });
              }}
            />
          </Field>
          <Field label="Show as">
            <Select value={c.renderer} onChange={(renderer) => patch(i, { renderer })} options={RENDERERS} />
          </Field>
          <FormatFields renderer={c.renderer} type={options.find((o) => o.value === c.path)?.type} format={c.format} onChange={(format) => patch(i, { format })} />
          <div className="mb-inline">
            <Field label="Align">
              <Select value={c.align} onChange={(align) => patch(i, { align })} options={[{ value: Align.Left, label: 'Left' }, { value: Align.Center, label: 'Center' }, { value: Align.Right, label: 'Right' }]} />
            </Field>
            <Field label="Width %">
              <NumberInput value={c.width} min={0} max={100} onChange={(width) => patch(i, { width })} />
            </Field>
          </div>
          <Field label="Total row">
            <Select value={c.aggregate ?? ''} onChange={(a) => patch(i, { aggregate: (a || null) as AggregateFn | null })} options={AGGS} />
          </Field>
          <Toggle value={!!c.hideOnMobile} onChange={(hideOnMobile) => patch(i, { hideOnMobile })} label="Hide on mobile" />
        </details>
      ))}
      <button type="button" className="mb-btn" onClick={() => onChange([...columns, defaultRepeaterColumn(options[1]?.value ?? 'name', options[1]?.label ?? 'Column')])}>
        + {t('Add column')}
      </button>
    </div>
  );
}

export function FormatFields({ renderer: given, type, format, onChange }: { renderer: FieldRenderer; type?: string; format: RepeaterColumn['format']; onChange: (f: RepeaterColumn['format']) => void }) {
  const t = useT();
  const set = (p: Partial<RepeaterColumn['format']>) => onChange({ ...format, ...p });
  const renderer = given === FieldRenderer.Auto && type ? autoRenderer(type as FieldType) : given;
  if (renderer === FieldRenderer.Number || renderer === FieldRenderer.Auto) {
    const style = format.numberStyle ?? (format.currency ? NumberStyle.Currency : NumberStyle.Number);
    return (
      <>
        <Field label="Number format">
          <Select
            value={style}
            onChange={(numberStyle) => set({ numberStyle: numberStyle === NumberStyle.Number ? undefined : numberStyle, ...(numberStyle === NumberStyle.Currency || numberStyle === 'accounting' ? {} : { currency: undefined }) })}
            options={[
              { value: NumberStyle.Number, label: 'Number' },
              { value: NumberStyle.Currency, label: 'Currency' },
              { value: NumberStyle.Percent, label: 'Percent (25 → 25%)' },
              { value: NumberStyle.Compact, label: 'Compact (12K)' },
              { value: NumberStyle.Accounting, label: 'Accounting ((50.00))' },
            ]}
          />
        </Field>
        <div className="mb-inline">
          <Field label="Decimals">
            <Select
              value={format.decimals === undefined || format.decimals === null ? '' : String(format.decimals)}
              onChange={(d) => set({ decimals: d === '' ? undefined : Number(d) })}
              options={[{ value: '', label: 'Automatic' }, ...['0', '1', '2', '3', '4'].map((d) => ({ value: d, label: d }))]}
            />
          </Field>
          {(style === NumberStyle.Currency || style === 'accounting') && (
            <Field label="Currency">
              <CurrencyInput value={format.currency ?? ''} onChange={(currency) => set({ currency: currency || undefined })} placeholder={t('Email default')} />
            </Field>
          )}
        </div>
      </>
    );
  }
  if (renderer === FieldRenderer.Date || renderer === FieldRenderer.DateRange)
    return (
      <>
        <Field label="Date format">
          <DateFormatInput value={format.dateFormat ?? ''} onChange={(dateFormat) => set({ dateFormat: dateFormat || undefined })} emptyLabel="Email default" />
        </Field>
        {renderer === 'date' && (
          <Field label="Time zone" hint="For values with a time. Empty uses the reader's or the email's time zone.">
            <TimeZoneInput value={format.timezone ?? ''} onChange={(timezone) => set({ timezone: timezone || undefined })} placeholder={t('Email default')} />
          </Field>
        )}
      </>
    );
  if (renderer === FieldRenderer.Link)
    return (
      <Field label="Link text">
        <TextInput value={format.linkText ?? ''} onChange={(linkText) => set({ linkText })} placeholder="Use the value" />
      </Field>
    );
  if (renderer === FieldRenderer.Boolean)
    return (
      <div className="mb-inline">
        <Field label="Yes text">
          <TextInput value={format.trueText ?? ''} onChange={(trueText) => set({ trueText })} placeholder="Yes" />
        </Field>
        <Field label="No text">
          <TextInput value={format.falseText ?? ''} onChange={(falseText) => set({ falseText })} placeholder="No" />
        </Field>
      </div>
    );
  if (renderer === FieldRenderer.Chips || renderer === FieldRenderer.Person)
    return (
      <Field label="Show at most" hint="0 shows all">
        <NumberInput value={format.maxItems ?? 0} min={0} onChange={(maxItems) => set({ maxItems })} />
      </Field>
    );
  return null;
}
