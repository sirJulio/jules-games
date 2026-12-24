// Checks on a candidate Word Groups puzzle that need no model: shape, repeats and reuse of older puzzles.
import { validatePuzzles } from '../../public/word-groups/engine.mjs';

const DAY = 86400000;
export const NEARBY_DAYS = 14;      // words are kept fresh across this many days either side
export const MAX_NEARBY_WORDS = 2;  // how many words may also appear in those nearby puzzles
export const TITLE_DAYS = 180;      // a category title isn't reused within this many days

export const addDays = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const daysApart = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;
const titleKey = t => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const tokens = t => t.toUpperCase().match(/[A-Z0-9]+/g) ?? [];
const wordsOf = p => p.groups.flatMap(g => g.words);

// Tidy a model's reply into the shape stored in puzzles.json.
export function toPuzzle(date, groups) {
  const text = v => String(v ?? '').trim().replace(/\s+/g, ' ');
  return { date, groups: (groups ?? []).map(g => ({ title: text(g?.title), words: (g?.words ?? []).map(w => text(w).toUpperCase()) })) };
}

// Returns the reasons to reject a candidate; an empty list means it passed.
export function problems(puzzle, bank) {
  try { validatePuzzles([puzzle]); } catch (e) { return [e.message]; }
  const found = [], words = wordsOf(puzzle);
  for (const w of words) if (w.length > 14 || !/^[A-Z][A-Z' -]*$/.test(w)) found.push(`"${w}" won't fit or has odd characters`);
  for (const g of puzzle.groups) {
    if (g.title.length > 60) found.push(`title too long: "${g.title}"`);
    for (const w of words) if (tokens(g.title).includes(w)) found.push(`"${w}" is given away by the title "${g.title}"`);
  }
  const nearby = new Set();
  for (const old of bank) {
    const apart = daysApart(old.date, puzzle.date);
    if (apart === 0) found.push('there is already a puzzle on ' + puzzle.date);
    if (apart <= NEARBY_DAYS) wordsOf(old).forEach(w => nearby.add(w.toUpperCase()));
    for (const g of puzzle.groups) for (const o of old.groups) {
      if (apart <= TITLE_DAYS && titleKey(g.title) === titleKey(o.title)) found.push(`"${g.title}" was used on ${old.date}`);
      if (g.words.filter(w => o.words.includes(w)).length >= 3) found.push(`"${g.title}" repeats a group from ${old.date}`);
    }
  }
  const reused = words.filter(w => nearby.has(w));
  if (reused.length > MAX_NEARBY_WORDS) found.push('too many recent words: ' + reused.join(', '));
  return found;
}

// True when a solver's four groups are exactly the puzzle's four groups, in any order.
export function sameGrouping(puzzle, groups) {
  const key = ws => (ws ?? []).map(w => String(w).trim().toUpperCase()).sort().join('|');
  const a = puzzle.groups.map(g => key(g.words)).sort(), b = (groups ?? []).map(g => key(g?.words)).sort();
  return a.length === b.length && a.every((k, i) => k === b[i]);
}

// How many days in a row, starting today, already have a puzzle.
export function queuedDays(bank, today) {
  const dates = new Set(bank.map(p => p.date));
  let n = 0;
  while (dates.has(addDays(today, n))) n++;
  return n;
}

// Days still needing a puzzle: today onwards first, then any gaps in the archive, newest first.
export function missingDates(bank, today, target) {
  const dates = new Set(bank.map(p => p.date)), first = bank.map(p => p.date).sort()[0] ?? today, out = [];
  for (let n = 0; n < target; n++) if (!dates.has(addDays(today, n))) out.push(addDays(today, n));
  for (let d = addDays(today, -1); d >= first; d = addDays(d, -1)) if (!dates.has(d)) out.push(d);
  return out;
}
