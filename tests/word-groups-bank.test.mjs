import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addDays, problems, sameGrouping, toPuzzle } from '../scripts/word-groups/checks.mjs';

const bank = JSON.parse(readFileSync(new URL('../public/word-groups/puzzles.json', import.meta.url), 'utf8'));
const FROM = '2026-12-21'; // the starter week before this was written without these checks
const good = () => [
  { title: 'Planets', words: ['Mars', 'Venus', 'Saturn', 'Neptune'] },
  { title: 'Parts of a tree', words: ['Bark', 'Branch', 'Root', 'Twig'] },
  { title: 'Brass instruments', words: ['Tuba', 'Cornet', 'Bugle', 'Trombone'] },
  { title: '___ paper', words: ['Wall', 'News', 'Sand', 'Wrapping'] }];
const starter = bank.slice(0, 7);
const edit = f => { const g = good(); f(g); return problems(toPuzzle(FROM, g), starter).join(); };

test('there is one puzzle for every day, in order', () => {
  bank.forEach((p, i) => assert.equal(p.date, addDays(bank[0].date, i)));
});
test('every puzzle from the first batch on passes the checks', () => {
  bank.forEach((p, i) => { if (p.date >= FROM) assert.deepEqual(problems(p, bank.slice(0, i)), [], p.date); });
});
test('repeats, giveaways and reuse are rejected', () => {
  assert.equal(edit(() => {}), '');
  assert.match(edit(g => { g[0].words[0] = 'tuba'; }), /duplicate word/);
  assert.match(edit(g => { g[0].words[0] = 'Paper'; }), /given away/);
  assert.match(edit(g => { g[0].title = 'Cloud genera'; }), /was used on/);
  assert.match(edit(g => { g[0].words = ['CIRRUS', 'CUMULUS', 'STRATUS', 'FOG']; }), /repeats a group/);
  assert.match(edit(g => { g[0].words[0] = 'KETTLE'; g[1].words[0] = 'MUG'; g[2].words[0] = 'COMMA'; }), /too many recent words/);
});
test('groupings match in any order, and a swap is noticed', () => {
  const p = toPuzzle(FROM, good()), g = good().reverse();
  assert.equal(sameGrouping(p, g), true);
  [g[0].words[0], g[1].words[0]] = [g[1].words[0], g[0].words[0]];
  assert.equal(sameGrouping(p, g), false);
});
