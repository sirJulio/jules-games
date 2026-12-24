// Checks the daily crossword bank: grids, answers and clues all line up, and no clue is reused or gives its answer away.
// Run with: node --test tests/crossword-bank.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { PUZZLES } from "../src/crossword-puzzles.js";

const N = 11;
// Puzzles 1 to 30 went live before these clue checks existed; live puzzles are left as they are.
const CHECK_CLUES_FROM = 30;

// Every run of two or more white squares, as "A,row,col,WORD" or "D,row,col,WORD".
function runs(grid) {
  const out = [];
  for (const d of ["A", "D"]) for (let a = 0; a < N; a++) {
    const line = d === "A" ? grid[a] : grid.map((row) => row[a]).join("");
    for (const m of line.matchAll(/[A-Z]{2,}/g)) out.push([d, d === "A" ? a : m.index, d === "A" ? m.index : a, m[0]].join());
  }
  return out;
}

test("every grid is 11x11, symmetrical, and matches its word list", () => {
  PUZZLES.forEach((p, i) => {
    const no = `No. ${i + 1}`;
    assert.equal(p.grid.length, N, no);
    for (const row of p.grid) assert.match(row, /^[A-Z#]{11}$/, no);
    const shape = p.grid.join("").replace(/[A-Z]/g, ".");
    assert.equal(shape, [...shape].reverse().join(""), `${no} symmetry`);
    assert.deepEqual(p.words.map((w) => w.slice(0, 4).join()).sort(), runs(p.grid).sort(), no);
  });
});

test("no answer appears twice in one puzzle, and longer answers don't recur within 60 puzzles", () => {
  const last = new Map();
  PUZZLES.forEach((p, i) => {
    const answers = p.words.map((w) => w[3]);
    assert.equal(new Set(answers).size, answers.length, `No. ${i + 1}`);
    for (const a of answers) if (a.length > 3) {
      assert.ok(!last.has(a) || i - last.get(a) >= 60, `${a} in No. ${last.get(a) + 1} and No. ${i + 1}`);
      last.set(a, i);
    }
  });
});

test("clues are present, original to the bank, and don't contain the answer", () => {
  const seen = new Map();
  PUZZLES.forEach((p, i) => {
    for (const [, , , answer, clue] of p.words) {
      const where = `No. ${i + 1} ${answer}: ${clue}`;
      assert.ok(clue && clue.trim() === clue, where);
      const key = `${answer}|${clue.toLowerCase()}`;
      if (i >= CHECK_CLUES_FROM) {
        assert.ok(!seen.has(key), `${where} (already used in No. ${seen.get(key)})`);
        const words = clue.toUpperCase().split(/[^A-Z]+/);
        assert.ok(!words.some((w) => w === answer || (answer.length > 3 && w.startsWith(answer))), where);
      }
      seen.set(key, i + 1);
    }
  });
});
