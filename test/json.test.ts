import { exportJson, importJson } from '../src/schema/json';
import { createDesign } from '../src/schema/defaults';
import { addRow } from '../src/api';

describe('exportJson / importJson', () => {
  it('round-trips a design', () => {
    const d = addRow(createDesign(), { row: { blocks: [[{ type: 'heading', props: { html: 'Hi' } }]] } }).design;
    const json = exportJson(d);
    expect(json).toContain('\n  ');
    expect(exportJson(d, { pretty: false })).not.toContain('\n');
    const back = importJson(json);
    expect(back.issues).toEqual([]);
    expect(back.design).toEqual(JSON.parse(json));
    expect(importJson(JSON.parse(json)).design.rows[0].id).toBe(d.rows[0].id);
  });

  it('repairs what it can and reports the rest', () => {
    const r = importJson({ rows: [] });
    expect(r.design.schemaVersion).toBe(1);
    expect(r.issues).toEqual([]);
    expect(() => importJson('{not json')).toThrow(SyntaxError);
  });
});
