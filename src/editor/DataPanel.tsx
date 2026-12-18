/**
 * "Data this email needs": the data contract worked out from the email's merge
 * tags, field blocks, repeaters and conditions. Authors mark values required or
 * optional and describe them; developers copy the JSON Schema; anyone can check
 * sample data before a send.
 */
import type { ContractField, DataIssue, DataSchema, EmailDesign, RenderData } from '../types';
import React, { useMemo, useState } from 'react';
import { contractJsonSchema, dataContract, setDataRequirements, validateData } from '../data/contract';
import { useIcon, useT, useTx } from './config';
import { Field, TextInput, Toggle } from './controls';
import { useEditor } from './context';
import { EditorIcon } from '../types/enums';

/** Readable names of data field types. */
const FIELD_TYPE_LABELS: Record<string, string> = {
  text: 'text',
  long_text: 'long text',
  rich_text: 'rich text',
  number: 'number',
  status: 'status',
  date: 'date',
  datetime: 'date and time',
  date_range: 'date range',
  time: 'time',
  boolean: 'yes / no',
  rating: 'rating',
  progress: 'progress',
  breakdown: 'breakdown',
  email: 'email address',
  phone: 'phone number',
  link: 'link',
  location: 'location',
  country: 'country',
  color: 'colour',
  id: 'ID',
  audit: 'date and person',
  duration: 'duration',
  people: 'people',
  tags: 'tags',
  files: 'files',
  relation: 'linked items',
  lookup: 'lookup',
};

export function DataPanel({
  design,
  change,
  schema,
  tokenPrefix,
  knownTags,
  sample,
  onClose,
  readOnly = false,
}: {
  design: EmailDesign;
  change: (fn: (d: EmailDesign) => EmailDesign, mergeKey?: string) => void;
  schema: DataSchema | null;
  tokenPrefix: string;
  knownTags: string[];
  sample: RenderData | null;
  onClose: () => void;
  readOnly?: boolean;
}) {
  const t = useT();
  const tx = useTx();
  const icon = useIcon();
  const { select } = useEditor();
  const opts = useMemo(() => ({ schema, tokenPrefix, knownTags }), [schema, tokenPrefix, knownTags]);
  const contract = useMemo(() => dataContract(design, opts), [design, opts]);
  const [open, setOpen] = useState<string | null>(null);
  const [pasted, setPasted] = useState('');
  const [result, setResult] = useState<{ issues: DataIssue[]; ok: boolean } | { error: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const sampleCheck = useMemo(() => (sample ? validateData(design, sample, opts) : null), [design, sample, opts]);

  const groups = useMemo(() => {
    const record: ContractField[] = [];
    const lists: ContractField[] = [];
    const shared: ContractField[] = [];
    for (const f of contract.fields) {
      if (f.list || f.path.endsWith('[]')) lists.push(f);
      else if (f.path.startsWith('item.')) record.push(f);
      else shared.push(f);
    }
    return [
      { title: t('From the record'), fields: record },
      { title: t('Lists'), fields: lists },
      { title: t('Shared values'), fields: shared },
    ].filter((g) => g.fields.length);
  }, [contract, t]);

  const note = (path: string, patch: { required?: boolean; description?: string; example?: string }) =>
    change((d) => setDataRequirements(d, { fields: { [path]: patch } }).design, `contract:${path}:${Object.keys(patch)[0]}`);
  const schemaText = () => JSON.stringify(contractJsonSchema(contract), null, 2);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(schemaText());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      download();
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([schemaText()], { type: 'application/schema+json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'email-data.schema.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const check = () => {
    try {
      const data = JSON.parse(pasted);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(t('Expected an object like { "item": { ... } }.'));
      const r = validateData(design, data, opts);
      setResult({ ok: r.ok, issues: r.issues });
    } catch (e) {
      setResult({ error: (e as Error).message });
    }
  };
  const jump = (f: ContractField) => {
    const id = f.usedIn.find((u) => u.nodeId)?.nodeId;
    if (!id) return select({ kind: 'body' });
    const isRow = design.rows.some((r) => r.id === id);
    select(isRow ? { kind: 'row', id } : { kind: 'block', id });
    document.querySelector(`.mb-canvas [data-node-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const required = contract.fields.filter((f) => f.required).length;

  return (
    <aside className="mb-inspector mb-data-panel" aria-label={t('Data this email needs')}>
      <div className="mb-inspector-head">
        <span>{t('Data this email needs')}</span>
        <button type="button" className="mb-link-btn" onClick={onClose}>{t('Close')}</button>
      </div>
      <div className="mb-inspector-body">
        {!contract.fields.length ? (
          <p className="mb-muted">{t('This email uses no data yet. Merge tags, data fields and repeated rows you add show up here.')}</p>
        ) : (
          <>
            <p className="mb-hint">
              {t('{n} values, {r} required. Worked out from the merge tags, data fields, repeated rows and conditions in this email.', { n: contract.fields.length, r: required })}
            </p>
            <div className="mb-lang-file">
              <button type="button" className="mb-btn" onClick={copy}>{copied ? t('Copied') : t('Copy JSON Schema')}</button>
              <button type="button" className="mb-btn" onClick={download}>{t('Download')}</button>
            </div>
            {groups.map((g) => (
              <section key={g.title}>
                <h4 className="mb-quality-sub">{g.title}</h4>
                <ul className="mb-contract">
                  {g.fields.map((f) => {
                    const expanded = open === f.path;
                    const isList = f.path.endsWith('[]');
                    const extra = f.usedIn.length - 1;
                    return (
                      <li key={f.path} className={`mb-contract-field${f.list && !isList ? ' is-nested' : ''}`}>
                        <div className="mb-contract-top">
                          <button type="button" className="mb-contract-name" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : f.path)}>
                            <code>{f.path}</code>
                            <span className="mb-lang-code">{isList ? t('list') : f.type === 'unknown' ? t('any') : FIELD_TYPE_LABELS[f.type] ? t(FIELD_TYPE_LABELS[f.type]) : f.type}</span>
                          </button>
                          <span className="mb-contract-req" title={t('Required values must be present for the email to send')}>
                            <Toggle value={f.required} label="Required" onChange={(required) => !readOnly && note(f.path, { required })} />
                          </span>
                        </div>
                        <button type="button" className="mb-link-btn mb-contract-used" onClick={() => jump(f)}>
                          {f.usedIn[0] ? tx(f.usedIn[0].whereText, f.usedIn[0].where) : t('Email settings')}
                          {extra > 0 ? ` ${t('and {n} more', { n: extra })}` : ''}
                        </button>
                        {f.description && !expanded && <div className="mb-hint">{f.description}</div>}
                        {expanded && (
                          <div className="mb-contract-notes">
                            <Field label="Description">
                              <TextInput value={f.description ?? ''} readOnly={readOnly} onChange={(description) => note(f.path, { description })} placeholder="What this value is, for whoever sends the email" />
                            </Field>
                            <Field label="Example">
                              <TextInput value={f.example ?? ''} readOnly={readOnly} onChange={(example) => note(f.path, { example })} placeholder="e.g. Ada" />
                            </Field>
                            {f.usedIn.length > 1 && (
                              <ul className="mb-changes">
                                {f.usedIn.map((u, i) => <li key={i}><span className="mb-change-kind">·</span>{tx(u.whereText, u.where)}</li>)}
                              </ul>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            <h4 className="mb-quality-sub">{t('Check data')}</h4>
            {sampleCheck && (
              <div className="mb-data-check">
                <strong>{t('Sample data')}: </strong>
                {sampleCheck.ok && !sampleCheck.issues.length ? <span>{icon(EditorIcon.Check)} {t('everything this email needs is there.')}</span> : <IssueList issues={sampleCheck.issues} />}
              </div>
            )}
            <label className="mb-field">
              <span className="mb-label">{t('Paste data to check (JSON)')}</span>
              <textarea className="mb-input mb-textarea" value={pasted} onChange={(e) => { setPasted(e.target.value); setResult(null); }} placeholder='{ "item": { "name": "…" } }' spellCheck={false} />
            </label>
            <div className="mb-issue-actions">
              <button type="button" className="mb-btn" onClick={check} disabled={!pasted.trim()}>{t('Check')}</button>
            </div>
            {result && (
              <div className="mb-data-check" role="status">
                {'error' in result ? (
                  <span className="mb-lang-message is-error">{result.error}</span>
                ) : result.ok && !result.issues.length ? (
                  <span>{icon(EditorIcon.Check)} {t('Everything this email needs is there.')}</span>
                ) : (
                  <IssueList issues={result.issues} />
                )}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}

function IssueList({ issues }: { issues: DataIssue[] }) {
  const t = useT();
  const tx = useTx();
  const icon = useIcon();
  const level = (l: DataIssue['level']) => (l === 'error' ? 'error' : 'warning');
  return (
    <ul className="mb-issues">
      {issues.map((i, k) => (
        <li key={k} className={`is-${level(i.level)}`}>
          <div className="mb-compat">
            <span className={`mb-issue-icon is-${level(i.level)}`} aria-label={t(i.level === 'error' ? 'Error' : 'Warning')}>{icon(level(i.level))}</span>
            <span>{tx(i.text, i.message)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}
