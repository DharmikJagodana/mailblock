/** No hard-coded string where the code expects an enum (and no enum member where it doesn't). See scripts/check-strings.ts. */
import { findStrings } from '../scripts/check-strings';

describe('hard-coded strings', () => {
  it('uses enum members wherever the code expects an enum', () => {
    const found = findStrings().map((f) => `${f.file}:${f.line}  ${f.text}  →  ${f.suggestion}`);
    expect(found, 'Run npm run strings:fix, or write the suggested member').toEqual([]);
  }, 60_000);
});
