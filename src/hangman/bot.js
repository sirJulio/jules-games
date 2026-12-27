// Hangman: how the bot plays. It only gets what a person would see: the blanks, the letters found and the wrong guesses.
//
// It lists the dictionary words that still fit and guesses the letter most of them have, commoner words counting for more.
// Each level now and then ignores that and goes by gut feel instead ("slip"); tests/hangman-sim.mjs shows how that plays out.
import { DICT } from "./dictionary.js";
import { WORDS } from "./words.js";

export const LEVELS = {
  easy: { slip: 0.44, pace: [3200, 7600] },
  medium: { slip: 0.3, pace: [2300, 5800] },
  hard: { slip: 0.12, pace: [1500, 3600] },
};
const COMMON = "ESIARNTOLCDUPMGHBYFVKWZXQJ";
let byLength = null;
function fits() {
  if (byLength) return byLength;
  byLength = new Map();
  const list = [...new Set([...DICT.split(" ").map((w) => w.toUpperCase()), ...WORDS])], n = list.length;
  list.forEach((w, i) => { if (!byLength.has(w.length)) byLength.set(w.length, []); byLength.get(w.length).push([w, 1 / (1 + (6 * i) / n)]); });
  return byLength;
}

export function decide(mask, guessed, level = "medium", rnd = Math.random) {
  const left = [...COMMON].filter((c) => !guessed.includes(c)), { slip } = LEVELS[level] || LEVELS.medium;
  if (rnd() < slip) return gut(left, mask, rnd);
  const score = {}, out = `[^${guessed || "0"}]`;
  for (const part of new Set(mask.split(/[ -]/))) {
    if (!part.includes("_")) continue;
    const re = new RegExp("^" + [...part].map((c) => (c === "_" ? out : c)).join("") + "$"), here = {};
    let all = 0;
    for (const [w, weight] of fits().get(part.length) || []) if (re.test(w)) { all += weight; for (const c of new Set(w)) here[c] = (here[c] || 0) + weight; }
    if (all) for (const c in here) score[c] = (score[c] || 0) + here[c] / all;
  }
  const best = left.filter((c) => score[c]).sort((a, b) => score[b] - score[a])[0];
  return best || gut(left, mask, () => 0);
}
// Common letters first, roughly
function gut(left, mask, rnd) { return left[Math.floor(rnd() ** 1.6 * Math.min(8, left.length))]; }

export function delay(level, rnd = Math.random) { const [a, b] = (LEVELS[level] || LEVELS.medium).pace; return a + rnd() * (b - a); }
