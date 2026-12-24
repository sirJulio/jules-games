import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { problems, sameGrouping, toPuzzle, queuedDays, missingDates } from '../scripts/word-groups/checks.mjs';
import { attempt, fill, LIMITS } from '../scripts/word-groups/generate.mjs';

const bank = JSON.parse(readFileSync(new URL('../public/word-groups/puzzles.json', import.meta.url), 'utf8')).slice(0, 7);
const good = () => [
  { title: 'Planets', words: ['Mars', 'Venus', 'Saturn', 'Neptune'] },
  { title: 'Parts of a tree', words: ['Bark', 'Branch', 'Root', 'Twig'] },
  { title: 'Brass instruments', words: ['Tuba', 'Cornet', 'Bugle', 'Trombone'] },
  { title: '___ paper', words: ['Wall', 'News', 'Sand', 'Wrapping'] }];
const date = '2026-12-21', quiet = { log() {} };
const edit = f => { const g = good(); f(g); return problems(toPuzzle(date, g), bank); };

test('a sound puzzle passes, and the published ones do too', () => {
  assert.deepEqual(problems(toPuzzle(date, good()), bank), []);
  for (const p of bank) assert.deepEqual(problems(p, []), []);
});
test('repeats, giveaways and reuse are rejected', () => {
  assert.match(edit(g => { g[0].words[0] = 'tuba'; })[0], /duplicate word/);
  assert.match(edit(g => { g[0].words.pop(); })[0], /Invalid group/);
  assert.match(edit(g => { g[0].words[0] = 'Paper'; })[0], /given away/);
  assert.match(edit(g => { g[0].title = 'Cloud genera'; })[0], /was used on/);
  assert.match(edit(g => { g[0].words = ['CIRRUS', 'CUMULUS', 'STRATUS', 'FOG']; }).join(), /repeats a group/);
  assert.match(edit(g => { g[0].words[0] = 'KETTLE'; g[1].words[0] = 'MUG'; g[2].words[0] = 'COMMA'; }).join(), /too many recent words/);
  assert.match(problems(toPuzzle(bank[0].date, good()), bank).join(), /already a puzzle/);
});
test('groupings match in any order, and a swap is noticed', () => {
  const p = toPuzzle(date, good()), g = good().reverse();
  assert.equal(sameGrouping(p, g), true);
  [g[0].words[0], g[1].words[0]] = [g[1].words[0], g[0].words[0]];
  assert.equal(sameGrouping(p, g), false);
  assert.equal(sameGrouping(p, null), false);
});
test('the queue is counted from today, and gaps come after upcoming days', () => {
  assert.equal(queuedDays(bank, '2026-12-19'), 2);
  assert.equal(queuedDays(bank, '2026-12-21'), 0);
  assert.deepEqual(missingDates(bank, '2026-12-23', 2), ['2026-12-23', '2026-12-24', '2026-12-22', '2026-12-21']);
});

// A stand-in for Claude: a draft, then solver answers, then the final check.
const fake = (solve = good, audit = { problems: [] }) => async (_model, prompt) =>
  prompt.startsWith('Write') ? { groups: good() } : prompt.startsWith('Sort') ? { groups: solve() } : audit;
test('a puzzle is kept only if every solver agrees and the final check is clean', async () => {
  assert.equal((await attempt(fake(), date, bank)).rejected, undefined);
  const swapped = () => { const g = good(); [g[0].words[0], g[1].words[0]] = [g[1].words[0], g[0].words[0]]; return g; };
  assert.match((await attempt(fake(swapped), date, bank)).rejected, /different grouping/);
  let n = 0;
  assert.match((await attempt(fake(() => ++n === LIMITS.solvers ? swapped() : good()), date, bank)).rejected, /different grouping/);
  assert.match((await attempt(fake(good, { problems: [{ kind: 'wrong_fact', detail: 'x' }] }), date, bank)).rejected, /wrong_fact/);
  assert.match((await attempt(async () => null, date, bank)).rejected, /no usable draft/);
  assert.match((await attempt(fake(good, null), date, bank)).rejected, /no usable answer/);
});
test('a run stops at its limits, saves as it goes and never touches existing puzzles', async () => {
  let drafts = 0, saved;
  const none = async () => { drafts++; return null; };
  assert.deepEqual(await fill(none, [date], bank, quiet), []);
  assert.equal(drafts, LIMITS.attempts);
  const dear = fake(); dear.usd = LIMITS.usd;
  assert.deepEqual(await fill(dear, [date], bank, quiet), []);
  const added = await fill(fake(), [date, '2026-12-22'], bank, { ...quiet, onAccept: (_p, all) => { saved = all; } });
  assert.equal(added.length, 1); // the stand-in repeats itself, so the second day is refused
  assert.deepEqual(saved.filter(p => p.date !== date), bank);
});
