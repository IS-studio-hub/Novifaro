import test from 'node:test';
import assert from 'node:assert/strict';
import { dashFilter, plainDashes } from '../server/dashes.mjs';

const CASES = [
  ['We build sites — fast ones — for shops.', 'We build sites, fast ones, for shops.'],
  ['sites—fast', 'sites, fast'],
  ['About 2–4 weeks, 10 – 12 pages', 'About 2-4 weeks, 10-12 pages'],
  ['Yes. — Sure', 'Yes. Sure'],
  ['Options:\n— one\n— two', 'Options:\n- one\n- two'],
  ['Trailing —', 'Trailing'],
  ['Trailing —\nnext', 'Trailing\nnext'],
  ['a well-built [site](https://novifaro.ca/a-b.html), 24 pages\n\n- ok', 'a well-built [site](https://novifaro.ca/a-b.html), 24 pages\n\n- ok'],
  ['אנחנו בונים אתרים — מהר', 'אנחנו בונים אתרים, מהר'],
];
test('dashes: whole text', () => { for (const [a, b] of CASES) assert.equal(plainDashes(a), b); });
test('dashes: same result however the stream is split', () => {
  for (const [a, b] of CASES) for (let i = 0; i <= a.length; i++) for (let j = i; j <= a.length; j++) {
    let out = ''; const f = dashFilter((t) => { out += t; });
    for (const p of [a.slice(0, i), a.slice(i, j), a.slice(j)]) f.write(p);
    f.end(); assert.equal(out, b, `${i}/${j}`);
  }
  for (const [a, b] of CASES) { let out = ''; const f = dashFilter((t) => { out += t; }); for (const c of a) f.write(c); f.end(); assert.equal(out, b); }
});
