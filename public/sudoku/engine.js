// Sudoku engine: solver, puzzle generator and difficulty rater.
// Plain script (no build step). In the browser it defines window.SudokuEngine; in Node it exports the same object.
// A grid is 81 numbers, row by row, 0 for an empty cell.
(function (root) {
  'use strict';

  const ALL = 0x1ff;                       // bits 0..8 stand for digits 1..9
  const R = [], C = [], B = [];
  for (let i = 0; i < 81; i++) { R[i] = (i / 9) | 0; C[i] = i % 9; B[i] = ((R[i] / 3) | 0) * 3 + ((C[i] / 3) | 0); }
  const ROWS = [], COLS = [], BOXES = [];
  for (let k = 0; k < 9; k++) { ROWS.push([]); COLS.push([]); BOXES.push([]); }
  for (let i = 0; i < 81; i++) { ROWS[R[i]].push(i); COLS[C[i]].push(i); BOXES[B[i]].push(i); }
  const UNITS = ROWS.concat(COLS, BOXES);
  const PEERS = [];
  for (let i = 0; i < 81; i++) {
    const s = new Set([...ROWS[R[i]], ...COLS[C[i]], ...BOXES[B[i]]]); s.delete(i); PEERS.push([...s]);
  }
  const bit = d => 1 << (d - 1);
  const digitOf = m => 32 - Math.clz32(m);          // lowest set bit only when m has one bit
  function pop(m) { let n = 0; while (m) { m &= m - 1; n++; } return n; }

  // Seeded random numbers, so a seed (such as the day's date) always gives the same puzzle.
  function rng(seed) {
    let a = typeof seed === 'number' ? seed >>> 0 : hash(String(seed));
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function shuffle(a, rand) { for (let i = a.length - 1; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // Backtracking search. Counts solutions up to `limit`; copies the first into `out` when given.
  // With `rand`, digits are tried in random order (used to make a random full grid).
  function search(grid, limit, out, rand) {
    const g = Int8Array.from(grid);
    const rm = new Int16Array(9), cm = new Int16Array(9), bm = new Int16Array(9);
    for (let i = 0; i < 81; i++) {
      const d = g[i]; if (!d) continue;
      const b = bit(d);
      if ((rm[R[i]] | cm[C[i]] | bm[B[i]]) & b) return 0;   // clash in the givens
      rm[R[i]] |= b; cm[C[i]] |= b; bm[B[i]] |= b;
    }
    let count = 0;
    function rec() {
      let best = -1, bestMask = 0, bestN = 10;
      for (let i = 0; i < 81; i++) {
        if (g[i]) continue;
        const m = ALL & ~(rm[R[i]] | cm[C[i]] | bm[B[i]]);
        const n = pop(m);
        if (n === 0) return false;
        if (n < bestN) { best = i; bestMask = m; bestN = n; if (n === 1) break; }
      }
      if (best < 0) { count++; if (out && count === 1) for (let i = 0; i < 81; i++) out[i] = g[i]; return count >= limit; }
      const ds = [];
      for (let m = bestMask; m; m &= m - 1) ds.push(digitOf(m & -m));
      if (rand) shuffle(ds, rand);
      const r = R[best], c = C[best], x = B[best];
      for (const d of ds) {
        const b = bit(d);
        g[best] = d; rm[r] |= b; cm[c] |= b; bm[x] |= b;
        if (rec()) return true;
        g[best] = 0; rm[r] &= ~b; cm[c] &= ~b; bm[x] &= ~b;
      }
      return false;
    }
    rec();
    return count;
  }

  const countSolutions = (grid, limit = 2) => search(grid, limit, null, null);
  function solve(grid) { const out = new Array(81).fill(0); return search(grid, 2, out, null) === 1 ? out : null; }
  function randomFull(rand) { const out = new Array(81).fill(0); search(new Array(81).fill(0), 1, out, rand); return out; }

  // ---- Difficulty rating: solve the way a person would, and note the hardest technique needed.
  // Levels are listed just above the main loop at the end of this function.
  function rate(puzzle) {
    const val = Int8Array.from(puzzle);
    const cand = new Uint16Array(81);
    for (let i = 0; i < 81; i++) {
      if (val[i]) continue;
      let m = ALL; for (const p of PEERS[i]) if (val[p]) m &= ~bit(val[p]);
      cand[i] = m;
    }
    const place = (i, d) => { val[i] = d; cand[i] = 0; for (const p of PEERS[i]) cand[p] &= ~bit(d); };
    const elim = (i, mask) => { if (!val[i] && (cand[i] & mask)) { cand[i] &= ~mask; return true; } return false; };

    function singles() {
      let any = false;
      for (let i = 0; i < 81; i++) if (!val[i] && pop(cand[i]) === 1) { place(i, digitOf(cand[i])); any = true; }
      if (any) return true;
      for (const u of UNITS) for (let d = 1; d <= 9; d++) {
        const b = bit(d); let at = -1, n = 0;
        for (const i of u) if (!val[i] && (cand[i] & b)) { at = i; n++; }
        if (n === 1) { place(at, d); any = true; }
      }
      return any;
    }
    function pointing() {
      let any = false;
      for (let x = 0; x < 9; x++) for (let d = 1; d <= 9; d++) {          // box → row/col
        const b = bit(d); const cells = BOXES[x].filter(i => !val[i] && (cand[i] & b));
        if (cells.length < 2) continue;
        if (cells.every(i => R[i] === R[cells[0]])) for (const i of ROWS[R[cells[0]]]) if (B[i] !== x) any = elim(i, b) || any;
        if (cells.every(i => C[i] === C[cells[0]])) for (const i of COLS[C[cells[0]]]) if (B[i] !== x) any = elim(i, b) || any;
      }
      for (const line of ROWS.concat(COLS)) for (let d = 1; d <= 9; d++) {  // row/col → box
        const b = bit(d); const cells = line.filter(i => !val[i] && (cand[i] & b));
        if (cells.length < 2 || !cells.every(i => B[i] === B[cells[0]])) continue;
        for (const i of BOXES[B[cells[0]]]) if (!line.includes(i)) any = elim(i, b) || any;
      }
      return any;
    }
    function nakedSubsets(k) {
      let any = false;
      for (const u of UNITS) {
        const open = u.filter(i => !val[i] && pop(cand[i]) >= 2 && pop(cand[i]) <= k);
        const combos = combos_(open, k);
        for (const set of combos) {
          let m = 0; for (const i of set) m |= cand[i];
          if (pop(m) !== k) continue;
          for (const i of u) if (!set.includes(i)) any = elim(i, m) || any;
        }
      }
      return any;
    }
    function hiddenPairs() {
      let any = false;
      for (const u of UNITS) {
        const where = [];
        for (let d = 1; d <= 9; d++) where[d] = u.filter(i => !val[i] && (cand[i] & bit(d)));
        for (let a = 1; a <= 9; a++) for (let b = a + 1; b <= 9; b++) {
          const A = where[a], Bw = where[b];
          if (A.length !== 2 || Bw.length !== 2 || A[0] !== Bw[0] || A[1] !== Bw[1]) continue;
          const keep = bit(a) | bit(b);
          for (const i of A) if (cand[i] & ~keep) { cand[i] &= keep; any = true; }
        }
      }
      return any;
    }
    function xwing() {
      let any = false;
      for (const [lines, cross] of [[ROWS, C], [COLS, R]]) for (let d = 1; d <= 9; d++) {
        const b = bit(d); const pos = lines.map(l => l.filter(i => !val[i] && (cand[i] & b)));
        for (let p = 0; p < 9; p++) for (let q = p + 1; q < 9; q++) {
          if (pos[p].length !== 2 || pos[q].length !== 2) continue;
          const a0 = cross[pos[p][0]], a1 = cross[pos[p][1]];
          if (cross[pos[q][0]] !== a0 || cross[pos[q][1]] !== a1) continue;
          for (let i = 0; i < 81; i++) if ((cross[i] === a0 || cross[i] === a1) && !pos[p].includes(i) && !pos[q].includes(i)) any = elim(i, b) || any;
        }
      }
      return any;
    }

    function hiddenTriples() {
      let any = false;
      for (const u of UNITS) {
        const where = [];
        for (let d = 1; d <= 9; d++) where[d] = u.filter(i => !val[i] && (cand[i] & bit(d)));
        const ds = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => where[d].length >= 2 && where[d].length <= 3);
        for (const tri of combos_(ds, 3)) {
          const cells = new Set(tri.flatMap(d => where[d]));
          if (cells.size !== 3) continue;
          const keep = bit(tri[0]) | bit(tri[1]) | bit(tri[2]);
          for (const i of cells) if (cand[i] & ~keep) { cand[i] &= keep; any = true; }
        }
      }
      return any;
    }
    function swordfish() {
      let any = false;
      for (const [lines, cross] of [[ROWS, C], [COLS, R]]) for (let d = 1; d <= 9; d++) {
        const b = bit(d);
        const pos = lines.map(l => l.filter(i => !val[i] && (cand[i] & b)));
        const ok = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter(k => pos[k].length >= 2 && pos[k].length <= 3);
        for (const trio of combos_(ok, 3)) {
          const xs = new Set(trio.flatMap(k => pos[k].map(i => cross[i])));
          if (xs.size !== 3) continue;
          const inFish = new Set(trio.flatMap(k => pos[k]));
          for (let i = 0; i < 81; i++) if (xs.has(cross[i]) && !inFish.has(i)) any = elim(i, b) || any;
        }
      }
      return any;
    }
    function xyWing() {
      const two = [];
      for (let i = 0; i < 81; i++) if (!val[i] && pop(cand[i]) === 2) two.push(i);
      const sees = (a, b) => a !== b && (R[a] === R[b] || C[a] === C[b] || B[a] === B[b]);
      for (const p of two) for (const a of two) {
        if (!sees(p, a) || cand[a] === cand[p] || pop(cand[a] & cand[p]) !== 1) continue;
        for (const c of two) {
          if (c === a || !sees(p, c) || cand[c] === cand[p] || cand[c] === cand[a] || pop(cand[c] & cand[p]) !== 1) continue;
          const z = cand[a] & cand[c] & ~cand[p];
          if (pop(z) !== 1 || ((cand[a] & cand[p]) | (cand[c] & cand[p])) !== cand[p]) continue;
          let any = false;
          for (let i = 0; i < 81; i++) if (i !== p && sees(i, a) && sees(i, c)) any = elim(i, z) || any;
          if (any) return true;
        }
      }
      return false;
    }

    // 1 singles, 2 pointing / naked pairs, 3 hidden pairs / naked triples / X-wing,
    // 4 hidden triples / naked quads / swordfish / XY-wing, 5 needs more than all of these (chains or trial and error)
    let level = 1;
    for (;;) {
      if (val.every(v => v)) return level;
      if (singles()) continue;
      for (let i = 0; i < 81; i++) if (!val[i] && !cand[i]) return 5;   // stuck; treat as hardest
      if (pointing() || nakedSubsets(2)) { level = Math.max(level, 2); continue; }
      if (hiddenPairs() || nakedSubsets(3) || xwing()) { level = Math.max(level, 3); continue; }
      if (hiddenTriples() || nakedSubsets(4) || swordfish() || xyWing()) { level = Math.max(level, 4); continue; }
      return 5;
    }
  }
  function combos_(a, k, start = 0, pre = [], out = []) {
    if (pre.length === k) { out.push(pre); return out; }
    for (let i = start; i < a.length; i++) combos_(a, k, i + 1, pre.concat(a[i]), out);
    return out;
  }
  function pairs(a) { const out = []; for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) out.push([a[i], a[j]]); return out; }
  function triples(a) { const out = []; for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) for (let k = j + 1; k < a.length; k++) out.push([a[i], a[j], a[k]]); return out; }

  // ---- Generator
  // minClues: stop taking numbers away at this many. want: acceptable ratings, best first.
  const LEVELS = {
    easy:   { name: 'Easy',   minClues: 38, want: [1],    tries: 20 },
    medium: { name: 'Medium', minClues: 30, want: [2, 1], tries: 40 },
    hard:   { name: 'Hard',   minClues: 0,  want: [3, 2], tries: 250 },
    expert: { name: 'Expert', minClues: 0,  want: [4, 5, 3], tries: 200 },
    ecapeca: { name: 'Ecapeca', minClues: 0, want: [5], tries: 400, maxClues: 25 },
  };

  // Make one candidate puzzle: a random full grid, then remove numbers in symmetric pairs while the answer stays unique.
  function carve(rand, minClues) {
    const solution = randomFull(rand);
    const puzzle = solution.slice();
    let clues = 81;
    const order = shuffle([...Array(41).keys()], rand);            // cell i pairs with 80 - i; 40 is the centre
    for (const i of order) {
      const j = 80 - i, n = i === j ? 1 : 2;
      if (clues - n < minClues) continue;
      const a = puzzle[i], b = puzzle[j];
      puzzle[i] = 0; puzzle[j] = 0;
      if (countSolutions(puzzle, 2) !== 1) { puzzle[i] = a; puzzle[j] = b; } else clues -= n;
    }
    return { puzzle, solution, clues };
  }

  // Synchronous generator. `onTry` (optional) is called after each attempt and may return a promise (see generateAsync).
  function generate(levelKey, seed) {
    const L = LEVELS[levelKey] || LEVELS.medium;
    const rand = rng(seed == null ? (Math.random() * 2 ** 32) >>> 0 : seed);
    let best = null, bestScore = -1;
    for (let t = 0; t < L.tries; t++) {
      const c = carve(rand, L.minClues);
      c.rating = rate(c.puzzle);
      const score = fit(L, c);
      if (score === L.want.length * 2) return finish(c, levelKey);
      if (score > bestScore) { best = c; bestScore = score; }
    }
    return finish(best, levelKey);
  }
  // Same result as generate(), but yields to the browser between attempts so the page stays responsive.
  async function generateAsync(levelKey, seed) {
    const L = LEVELS[levelKey] || LEVELS.medium;
    const rand = rng(seed == null ? (Math.random() * 2 ** 32) >>> 0 : seed);
    let best = null, bestScore = -1;
    for (let t = 0; t < L.tries; t++) {
      const c = carve(rand, L.minClues);
      c.rating = rate(c.puzzle);
      const score = fit(L, c);
      if (score === L.want.length * 2) return finish(c, levelKey);
      if (score > bestScore) { best = c; bestScore = score; }
      await new Promise(r => setTimeout(r, 0));
    }
    return finish(best, levelKey);
  }
  // How well a candidate suits a level: higher is better; want[0] within the clue limit scores highest.
  function fit(L, c) {
    const idx = L.want.indexOf(c.rating);
    if (idx < 0) return 0;
    return (L.want.length - idx) * 2 - (L.maxClues && c.clues > L.maxClues ? 1 : 0);
  }
  function finish(c, levelKey) { return { puzzle: c.puzzle, solution: c.solution, clues: c.clues, rating: c.rating, level: levelKey }; }

  const api = { LEVELS, PEERS, ROWS, COLS, BOXES, R, C, B, rng, hash, solve, countSolutions, rate, generate, generateAsync };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SudokuEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
