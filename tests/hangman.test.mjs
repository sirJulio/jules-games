import test from "node:test";
import assert from "node:assert/strict";
import { LIVES, WINS, newGame, startRound, setWord, guess, view, status, misses, judge, clean } from "../src/hangman/engine.js";
import { decide } from "../src/hangman/bot.js";
import { earned } from "../src/hangman/badges.js";
import { WORDS } from "../src/hangman/words.js";
import { BADGES } from "../public/shared/badge-list.mjs";
import { match, person, bot } from "./hangman-sim.mjs";

const b = (word, guessed, ms = 0) => ({ word, guessed, ms, hint: "" });
const start = (word) => { const g = newGame("same"); startRound(g, 0, () => word); return g; };
const type = (g, seat, s, at = 9000) => [...s].map((c) => guess(g, seat, c, at));

test("the word list is everyday-sized, clean and has no repeats", () => {
  assert.ok(WORDS.length > 550);
  assert.equal(new Set(WORDS).size, WORDS.length);
  for (const w of WORDS) assert.match(w, /^[A-Z]{6,8}$/);
});

test("who wins a round: solving, then fewest wrong, then time", () => {
  assert.deepEqual(judge([b("CAT", "CATXYZ"), b("CAT", "XYZQWVB")]), { seat: 0, by: "saved" });
  assert.deepEqual(judge([b("CAT", "CATXY", 1), b("CAT", "CATX", 99)]), { seat: 1, by: "misses" });
  assert.deepEqual(judge([b("CAT", "CATX", 5), b("CAT", "CATY", 4)]), { seat: 1, by: "time" });
  assert.deepEqual(judge([b("CAT", "QWXYZVB"), b("CAT", "QWXYZVB")]), { seat: null, by: "none" });
});

test("a match in same-word mode, and what each player can see", () => {
  const g = start("BANANA");
  assert.equal(guess(g, 0, "A", 100), false, "not before the countdown ends");
  type(g, 0, "AX"); type(g, 1, "BAQ");
  assert.equal(guess(g, 0, "A", 9000), false, "no second go at a letter");
  const v = view(g, 0, 9000);
  assert.equal(v.me.mask, "_A_A_A"); assert.deepEqual([v.them.found, v.them.misses], [4, 1]);
  assert.ok(!/BANANA|BAQ/.test(JSON.stringify(v)), "neither the word nor their letters get out");
  type(g, 0, "BN");
  assert.equal(view(g, 0, 9000).them.word, "BANANA"); assert.ok(!JSON.stringify(view(g, 1, 9000)).includes("BANANA"));
  type(g, 1, "N", 9500);
  assert.equal(g.phase, "result"); assert.deepEqual(g.last, { seat: 0, by: "time" }); assert.deepEqual(g.score, [1, 0]);
  for (let i = 1; i < WINS; i++) { startRound(g, 0, () => "PIANOS"); type(g, 0, "PIANOS"); type(g, 1, "XPIANOS"); }
  assert.equal(g.winner, 0); assert.deepEqual(g.score, [WINS, 0]);
  startRound(g, 0, () => "PIANOS"); assert.deepEqual([g.round, g.score, g.winner], [1, [0, 0], null]);
});

test("running out of guesses", () => {
  const g = start("BANANA"); type(g, 0, "QWXYZVKB");
  assert.equal(misses(g.boards[0]), LIVES); assert.equal(status(g.boards[0]), "hanged"); assert.ok(!g.boards[0].guessed.includes("B"));
});

test("swap words", () => {
  const g = newGame("swap"); startRound(g, 0);
  setWord(g, 0, " crème  brûlée ", "Pudding", 0);
  assert.throws(() => setWord(g, 0, "again", "", 0));
  assert.ok(!JSON.stringify(view(g, 1, 0)).includes("BRULEE")); assert.equal(view(g, 0, 0).yourWord, "CREME BRULEE");
  setWord(g, 1, "She'll be right", "", 0);
  assert.equal(view(g, 1, 0).me.mask, "_____ ______"); assert.equal(view(g, 1, 0).me.hint, "Pudding"); assert.equal(view(g, 0, 0).me.mask, "___'__ __ _____");
  assert.equal(view(g, 0, 0).them.word, "CREME BRULEE");
  for (const bad of ["", "ab", "h4x", "a".repeat(15), "abcdefgh abcdefgh abcdefgh a", "🙂🙂🙂", null]) assert.throws(() => clean(bad), String(bad));
});

test("the bot only guesses fresh letters and copes with words it doesn't know", () => {
  for (const word of ["QUOKKA", "XYZZYX", "SHE'LL BE RIGHT", "WOOLLOOMOOLOO"]) for (const level of ["easy", "medium", "hard"]) for (let k = 0; k < 5; k++) {
    const x = b(word, "");
    while (x.guessed.length < 26 && [...word].some((c) => /[A-Z]/.test(c) && !x.guessed.includes(c))) {
      const c = decide([...word].map((d) => (/[A-Z]/.test(d) && !x.guessed.includes(d) ? "_" : d)).join(""), x.guessed, level);
      assert.match(c, /^[A-Z]$/); assert.ok(!x.guessed.includes(c)); x.guessed += c;
    }
  }
});

test("bot levels stay in order, with medium close to even against the model of a typical player", () => {
  const rate = (l, n = 120) => { let w = 0; for (let i = 0; i < n; i++) w += match(person("typical"), bot(l)).g.winner === 0; return w / n; };
  const e = rate("easy"), m = rate("medium"), h = rate("hard");
  assert.ok(e > m && m > h, [e, m, h].join()); assert.ok(m > 0.3 && m < 0.7, "medium " + m);
});

test("badges", () => {
  const over = (mode, w, x, score, winner) => ({ mode, boards: [b("CAT", w), b("CAT", x)], score, winner });
  assert.deepEqual(earned(over("same", "CAT", "QWXYZVB", [3, 0], 0), 0, ""), ["hm-first", "hm-clean", "hm-nil"]);
  assert.deepEqual(earned(over("swap", "CATQWXYZV", "QWXYZVB", [3, 0], 0), 0, "easy"), ["hm-first", "hm-thread"]);
  assert.deepEqual(earned(over("swap", "CATQ", "QWXYZVB", [1, 0], null), 0, "hard"), ["hm-stump"]);
  assert.deepEqual(earned(over("same", "QWXYZVB", "CATQ", [0, 3], 1), 0, ""), []);
  for (const id of ["hm-first", "hm-clean", "hm-thread", "hm-stump", "hm-nil"]) assert.equal(BADGES.get(id).by, "server");
});
