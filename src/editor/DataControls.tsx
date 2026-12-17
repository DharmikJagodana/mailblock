import React from 'react';
import type { AggregateFn, Condition, ConditionOp, DataSource, FieldRenderer, RepeatSpec, RepeaterColumn, SortSpec } from '../schema/types';
import { defaultRepeaterColumn } from '../schema/defaults';
import { useEditor } from './context';
import { useIcon, useT } from './config';
import { Field, NumberInput, Select, TextInput, Toggle } from './controls';
import { CurrencyInput, TimeZoneInput } from './inputs';
import { DateFormatInput } from './formats';
import { autoRenderer } from '../data/format';
import type { FieldType } from '../data/types';
import { PathOption, sourceKey, sourceOptions, sourcePathOptions } from './dataOptions';

export const RENDERERS: { value: FieldRenderer; label: string }[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'text', label: 'Plain text' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'dateRange', label: 'Date range' },
  { value: 'pill', label: 'Coloured label' },
  { value: 'chips', label: 'Chips' },
  { value: 'link', label: 'Link' },
  { value: 'person', label: 'People' },
  { value: 'rating', label: 'Stars' },
  { value: 'progress', label: 'Progress bar' },
  { value: 'boolean', label: 'Yes / No' },
  { value: 'image', label: 'Image' },
  { value: 'address', label: 'Address' },
  { value: 'color', label: 'Colour swatch' },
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
  { value: 'eq', label: 'is' },
  { value: 'neq', label: 'is not' },
  { value: 'contains', label: 'contains' },
  { value: 'notContains', label: 'does not contain' },
  { value: 'empty', label: 'is empty', noValue: true },
  { value: 'notEmpty', label: 'is not empty', noValue: true },
  { value: 'gt', label: '>' },
  { value: 'gte', label: '≥' },
  { value: 'lt', label: '<' },
  { value: 'lte', label: '≤' },
  { value: 'isDone', label: 'is done', noValue: true },
  { value: 'isNotDone', label: 'is not done', noValue: true },
];

export function ConditionEditor({ value, onChange, options, emptyLabel = 'Always show' }: { value: Condition | null | undefined; onChange: (c: Condition | null) => void; options: PathOption[]; emptyLabel?: string }) {
  const icon = useIcon();
  const t = useT();
  const cond = value ?? { match: 'all' as const, rules: [] };
  const set = (c: Condition) => onChange(c.rules.length ? c : null);
  return (
    <div className="mb-condition">
      {!cond.rules.length && <div className="mb-muted">{t(emptyLabel)}</div>}
      {cond.rules.length > 1 && (
        <Select
          value={cond.match}
          onChange={(match) => set({ ...cond, match })}
          options={[
            { value: 'all', label: 'All rules match' },
            { value: 'any', label: 'Any rule matches' },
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
              {icon('close')}
            </button>
          </div>
        );
      })}
      <button type="button" className="mb-btn" onClick={() => set({ ...cond, rules: [...cond.rules, { path: options[0]?.value ?? 'name', op: 'notEmpty', value: '' }] })}>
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
  const sort: SortSpec = value.sort ?? { path: '', dir: 'asc' };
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
            <Select value={sort.dir} onChange={(dir) => onChange({ sort: { ...sort, dir } })} options={[{ value: 'asc', label: 'Ascending' }, { value: 'desc', label: 'Descending' }]} />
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
  { value: 'sum', label: 'Sum' },
  { value: 'avg', label: 'Average' },
  { value: 'min', label: 'Min' },
  { value: 'max', label: 'Max' },
  { value: 'count', label: 'Count' },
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
              <button type="button" className="mb-icon-btn" title={t('Move up')} aria-label={t('Move up')} onClick={(e) => (e.preventDefault(), move(i, -1))}>{icon('moveUp')}</button>
              <button type="button" className="mb-icon-btn" title={t('Move down')} aria-label={t('Move down')} onClick={(e) => (e.preventDefault(), move(i, 1))}>{icon('moveDown')}</button>
              <button type="button" className="mb-icon-btn" title={t('Remove column')} aria-label={t('Remove column')} onClick={(e) => (e.preventDefault(), onChange(columns.filter((_, j) => j !== i)))}>{icon('close')}</button>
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
              <Select value={c.align} onChange={(align) => patch(i, { align })} options={[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Center' }, { value: 'right', label: 'Right' }]} />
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
  const renderer = given === 'auto' && type ? autoRenderer(type as FieldType) : given;
  if (renderer === 'number' || renderer === 'auto') {
    const style = format.numberStyle ?? (format.currency ? 'currency' : 'number');
    return (
      <>
        <Field label="Number format">
          <Select
            value={style}
            onChange={(numberStyle) => set({ numberStyle: numberStyle === 'number' ? undefined : numberStyle, ...(numberStyle === 'currency' || numberStyle === 'accounting' ? {} : { currency: undefined }) })}
            options={[
              { value: 'number', label: 'Number' },
              { value: 'currency', label: 'Currency' },
              { value: 'percent', label: 'Percent (25 → 25%)' },
              { value: 'compact', label: 'Compact (12K)' },
              { value: 'accounting', label: 'Accounting ((50.00))' },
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
          {(style === 'currency' || style === 'accounting') && (
            <Field label="Currency">
              <CurrencyInput value={format.currency ?? ''} onChange={(currency) => set({ currency: currency || undefined })} placeholder={t('Email default')} />
            </Field>
          )}
        </div>
      </>
    );
  }
  if (renderer === 'date' || renderer === 'dateRange')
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
  if (renderer === 'link')
    return (
      <Field label="Link text">
        <TextInput value={format.linkText ?? ''} onChange={(linkText) => set({ linkText })} placeholder="Use the value" />
      </Field>
    );
  if (renderer === 'boolean')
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
  if (renderer === 'chips' || renderer === 'person')
    return (
      <Field label="Show at most" hint="0 shows all">
        <NumberInput value={format.maxItems ?? 0} min={0} onChange={(maxItems) => set({ maxItems })} />
      </Field>
    );
  return null;
}
