/** npm run strings (check) and npm run strings:fix (STRINGS_FIX=1). See check-strings.ts. */
import { findStrings, fixStrings } from './check-strings';

const fix = process.env.STRINGS_FIX === '1';
let found = findStrings();
if (fix && found.length) {
  console.log(`Fixed ${fixStrings(found)} strings.`);
  found = findStrings();
}
for (const f of found) console.log(`${f.file}:${f.line}  ${f.text}  →  ${f.suggestion}${f.kind === 'not-an-enum' ? '  (not an enum here)' : ''}`);
console.log(found.length ? `\n${found.length} hard-coded strings. Run npm run strings:fix, or fix them by hand.` : 'No hard-coded enum strings.');
process.exit(found.length ? 1 : 0);
