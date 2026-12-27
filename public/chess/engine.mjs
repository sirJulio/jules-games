// The rules of chess, plus the search the bots think with. Used by the page, by its background thread (thinker.mjs)
// and by the Worker (src/chess/room.js), so everyone always agrees on what's legal.
//
//   const g = new Game(fen?)      a game in progress
//   g.legal()                     every legal move, as "e2e4" / "e7e8q"
//   g.play("e2e4")                makes a move; returns { san, from, to, piece, captured, promo, castle, ep, check } or null if it isn't legal
//   g.over()                      null, or { winner: "w" | "b" | null, how: "checkmate" | "stalemate" | "repetition" | "fifty" | "material" }
//   search(g.pos, opts)           → { move, score, depth }, score in hundredths of a pawn for the side to move
//
// The board is "0x88": square = rank * 16 + file, so stepping off an edge always sets a bit in 0x88.
export const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;            // a black piece has 8 added
export const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const LETTERS = ".pnbrqk";
const KNIGHT = [31, 33, 14, 18, -31, -33, -14, -18], DIAG = [15, 17, -15, -17], LINE = [1, -1, 16, -16], ALL = [...DIAG, ...LINE];
const CAPTURE = 1 << 17, DOUBLE = 1 << 18, EP = 1 << 19, CASTLE = 1 << 20;
// castling rights: 1 white short, 2 white long, 4 black short, 8 black long. Moving from or to these squares loses them.
const RIGHTS = new Uint8Array(128).fill(15);
RIGHTS[4] = 12; RIGHTS[7] = 14; RIGHTS[0] = 13; RIGHTS[0x74] = 3; RIGHTS[0x77] = 11; RIGHTS[0x70] = 7;

export const sq = (name) => (name.charCodeAt(1) - 49) * 16 + name.charCodeAt(0) - 97;
export const nameOf = (s) => String.fromCharCode(97 + (s & 7)) + ((s >> 4) + 1);
const from = (m) => m & 127, to = (m) => (m >> 7) & 127, promo = (m) => (m >> 14) & 7;
export const uci = (m) => nameOf(from(m)) + nameOf(to(m)) + (promo(m) ? LETTERS[promo(m)] : "");

// Random numbers that give each position a fingerprint (always the same ones, so results can be repeated)
let seed = 20261227;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return t ^ (t >>> 14); };
const table = (n) => Int32Array.from({ length: n }, rnd);
const Z1 = table(16 * 128), Z2 = table(16 * 128), C1 = table(16), C2 = table(16), E1 = table(128), E2 = table(128), T1 = rnd(), T2 = rnd();

export class Position {
  constructor(fen = START) {
    this.b = new Uint8Array(128); this.kings = [0, 0]; this.h1 = this.h2 = 0; this.stack = [];
    const [rows, turn, castle = "-", ep = "-", half = "0", full = "1"] = fen.trim().split(/\s+/);
    rows.split("/").forEach((row, i) => { let f = 0; for (const c of row) { if (c > "0" && c < "9") f += +c; else this.put((7 - i) * 16 + f++, LETTERS.indexOf(c.toLowerCase()) + (c === c.toLowerCase() ? 8 : 0)); } });
    this.turn = turn === "b" ? 1 : 0;
    this.castle = [..."KQkq"].reduce((n, c, i) => n | (castle.includes(c) ? 1 << i : 0), 0);
    this.ep = ep === "-" ? -1 : sq(ep); this.half = +half; this.full = +full;
    if (this.turn) { this.h1 ^= T1; this.h2 ^= T2; }
    this.h1 ^= C1[this.castle]; this.h2 ^= C2[this.castle];
    if (this.ep >= 0) { this.h1 ^= E1[this.ep]; this.h2 ^= E2[this.ep]; }
  }
  put(s, p) { this.b[s] = p; this.h1 ^= Z1[(p << 7) | s]; this.h2 ^= Z2[(p << 7) | s]; if ((p & 7) === K) this.kings[p >> 3] = s; }
  lift(s) { const p = this.b[s]; this.h1 ^= Z1[(p << 7) | s]; this.h2 ^= Z2[(p << 7) | s]; this.b[s] = 0; return p; }

  attacked(s, by) {
    const b = this.b, side = by << 3, down = by ? 16 : -16;
    for (const d of [down - 1, down + 1]) if (!((s + d) & 0x88) && b[s + d] === side + P) return true;
    for (let i = 0; i < 8; i++) { const t = s + KNIGHT[i]; if (!(t & 0x88) && b[t] === side + N) return true; }
    for (let i = 0; i < 8; i++) {
      const d = ALL[i], slider = i < 4 ? B : R;
      for (let t = s + d, n = 1; !(t & 0x88); t += d, n++) {
        const p = b[t]; if (!p) continue;
        if (p >> 3 === by) { const k = p & 7; if (k === slider || k === Q || (k === K && n === 1)) return true; }
        break;
      }
    }
    return false;
  }
  inCheck(side = this.turn) { return this.attacked(this.kings[side], side ^ 1); }

  // Moves that follow how pieces move, before asking whether they leave the king in check
  moves(capturesOnly = false) {
    const out = [], b = this.b, me = this.turn, fwd = me ? -16 : 16, last = me ? 0 : 7, home = me ? 6 : 1;
    const pawn = (f, t, flag) => { if (t >> 4 === last) for (const k of [Q, N, R, B]) out.push(f | (t << 7) | (k << 14) | flag); else out.push(f | (t << 7) | flag); };
    for (let s = 0; s < 120; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = b[s]; if (!p || p >> 3 !== me) continue;
      const k = p & 7;
      if (k === P) {
        const t = s + fwd;
        if (!b[t] && (!capturesOnly || t >> 4 === last)) { pawn(s, t, 0); if (s >> 4 === home && !b[t + fwd] && !capturesOnly) out.push(s | ((t + fwd) << 7) | DOUBLE); }
        for (let d = -1; d < 2; d += 2) { const c = t + d; if (c & 0x88) continue; if (b[c] && b[c] >> 3 !== me) pawn(s, c, CAPTURE); else if (c === this.ep && !b[c]) out.push(s | (c << 7) | CAPTURE | EP); }
        continue;
      }
      const dirs = k === N ? KNIGHT : k === B ? DIAG : k === R ? LINE : ALL, slide = k !== N && k !== K;
      for (let i = 0; i < dirs.length; i++) {
        for (let t = s + dirs[i]; !(t & 0x88); t += dirs[i]) {
          if (b[t]) { if (b[t] >> 3 !== me) out.push(s | (t << 7) | CAPTURE); break; }
          if (!capturesOnly) out.push(s | (t << 7));
          if (!slide) break;
        }
      }
      if (k === K && !capturesOnly) {
        const mine = me ? this.castle >> 2 : this.castle, base = me ? 0x70 : 0, foe = me ^ 1;
        if (mine & 3 && s === base + 4 && !this.attacked(s, foe)) {
          if (mine & 1 && !b[base + 5] && !b[base + 6] && !this.attacked(base + 5, foe)) out.push(s | ((base + 6) << 7) | CASTLE);
          if (mine & 2 && !b[base + 3] && !b[base + 2] && !b[base + 1] && !this.attacked(base + 3, foe)) out.push(s | ((base + 2) << 7) | CASTLE);
        }
      }
    }
    return out;
  }
  // Makes the move and returns true, or puts everything back and returns false if it leaves the king in check
  make(m) {
    const f = from(m), t = to(m), me = this.turn, capAt = m & EP ? t + (me ? 16 : -16) : t;
    const cap = m & CAPTURE ? this.b[capAt] : 0;
    this.stack.push(m, cap, this.castle, this.ep, this.half, this.h1, this.h2);
    if (cap) this.lift(capAt);
    const p = this.lift(f);
    this.put(t, promo(m) ? promo(m) | (me << 3) : p);
    if (m & CASTLE) { const short = (t & 7) === 6; this.put(short ? t - 1 : t + 1, this.lift(short ? t + 1 : t - 2)); }
    if (this.ep >= 0) { this.h1 ^= E1[this.ep]; this.h2 ^= E2[this.ep]; }
    this.ep = -1;
    if (m & DOUBLE) {   // only remembered when a pawn is there to take it, so repeated positions match
      const foe = P | ((me ^ 1) << 3);
      if ((!((t + 1) & 0x88) && this.b[t + 1] === foe) || (!((t - 1) & 0x88) && this.b[t - 1] === foe)) { this.ep = (f + t) >> 1; this.h1 ^= E1[this.ep]; this.h2 ^= E2[this.ep]; }
    }
    const c = this.castle & RIGHTS[f] & RIGHTS[t];
    if (c !== this.castle) { this.h1 ^= C1[this.castle] ^ C1[c]; this.h2 ^= C2[this.castle] ^ C2[c]; this.castle = c; }
    this.half = cap || (p & 7) === P ? 0 : this.half + 1;
    if (me) this.full++;
    this.turn ^= 1; this.h1 ^= T1; this.h2 ^= T2;
    if (this.inCheck(me)) { this.undo(); return false; }
    return true;
  }
  undo() {
    const s = this.stack, h2 = s.pop(), h1 = s.pop(), half = s.pop(), ep = s.pop(), castle = s.pop(), cap = s.pop(), m = s.pop();
    this.turn ^= 1;
    const f = from(m), t = to(m), me = this.turn;
    if (me) this.full--;
    if (m & CASTLE) { const short = (t & 7) === 6; this.put(short ? t + 1 : t - 2, this.lift(short ? t - 1 : t + 1)); }
    const p = this.lift(t); this.put(f, promo(m) ? P | (me << 3) : p);
    if (cap) this.put(m & EP ? t + (me ? 16 : -16) : t, cap);
    this.half = half; this.ep = ep; this.castle = castle; this.h1 = h1; this.h2 = h2;
  }
  legal() { return this.moves().filter((m) => { if (!this.make(m)) return false; this.undo(); return true; }); }
  // Can this side still possibly checkmate? A lone king, or a king with one knight or bishop, can't.
  canMate(side) {
    let minor = 0;
    for (let s = 0; s < 120; s++) { if (s & 0x88) { s += 7; continue; } const p = this.b[s]; if (!p || p >> 3 !== side) continue; const k = p & 7; if (k === P || k === R || k === Q) return true; if (k !== K) minor++; }
    return minor > 1;
  }
  // Neither side can ever checkmate: bare kings, one lone knight or bishop, or only bishops that all stand on one colour
  deadDraw() {
    let count = 0, bishops = true; const shades = new Set();
    for (let s = 0; s < 120; s++) {
      if (s & 0x88) { s += 7; continue; }
      const k = this.b[s] & 7; if (!k || k === K) continue;
      if (k !== N && k !== B) return false;
      count++; if (k === N) bishops = false; shades.add(((s >> 4) + s) & 1);
    }
    return count < 2 || (bishops && shades.size === 1);
  }
  fen() {
    const rows = [];
    for (let r = 7; r >= 0; r--) { let row = "", gap = 0; for (let f = 0; f < 8; f++) { const p = this.b[r * 16 + f]; if (!p) { gap++; continue; } if (gap) { row += gap; gap = 0; } const c = LETTERS[p & 7]; row += p > 8 ? c : c.toUpperCase(); } rows.push(row + (gap || "")); }
    return `${rows.join("/")} ${this.turn ? "b" : "w"} ${[..."KQkq"].filter((_, i) => this.castle & (1 << i)).join("") || "-"} ${this.ep < 0 ? "-" : nameOf(this.ep)} ${this.half} ${this.full}`;
  }
}

export class Game {
  constructor(fen = START) { this.start = fen; this.pos = new Position(fen); this.log = []; this.keys = [this.key()]; }
  static from(moves, fen) { const g = new Game(fen); for (const m of moves) if (!g.play(m)) throw new Error("Illegal move " + m); return g; }
  get turn() { return this.pos.turn ? "b" : "w"; }
  key() { return this.pos.h1 + "/" + this.pos.h2; }
  legal() { return this.pos.legal().map(uci); }
  at(name) { const p = this.pos.b[sq(name)]; return p ? (p > 8 ? "b" : "w") + LETTERS[p & 7] : null; }
  pieces() { const o = {}; for (let s = 0; s < 120; s++) { if (s & 0x88) { s += 7; continue; } if (this.pos.b[s]) o[nameOf(s)] = this.at(nameOf(s)); } return o; }
  play(text) {
    const list = this.pos.legal(), m = list.find((x) => uci(x) === text);
    if (!m) return null;
    const p = this.pos.b[from(m)] & 7, ep = !!(m & EP), cap = ep ? P : this.pos.b[to(m)] & 7;
    let san;
    if (m & CASTLE) san = (to(m) & 7) === 6 ? "O-O" : "O-O-O";
    else if (p === P) san = (cap ? text[0] + "x" : "") + text.slice(2, 4) + (promo(m) ? "=" + LETTERS[promo(m)].toUpperCase() : "");
    else {
      const twins = list.filter((x) => x !== m && to(x) === to(m) && (this.pos.b[from(x)] & 7) === p);
      const file = twins.some((x) => (from(x) & 7) === (from(m) & 7)), rank = twins.some((x) => from(x) >> 4 === from(m) >> 4);
      san = LETTERS[p].toUpperCase() + (!twins.length ? "" : !file ? text[0] : !rank ? text[1] : text.slice(0, 2)) + (cap ? "x" : "") + text.slice(2, 4);
    }
    this.pos.make(m); this.keys.push(this.key());
    const check = this.pos.inCheck(), stuck = !this.pos.legal().length;
    const e = { uci: text, san: san + (check ? (stuck ? "#" : "+") : ""), from: text.slice(0, 2), to: text.slice(2, 4), piece: LETTERS[p], captured: cap ? LETTERS[cap] : null, promo: promo(m) ? LETTERS[promo(m)] : null, castle: !!(m & CASTLE), ep, check };
    this.log.push(e);
    return e;
  }
  back() { if (!this.log.length) return false; this.pos.undo(); this.keys.pop(); this.log.pop(); return true; }
  inCheck() { return this.pos.inCheck(); }
  over() {
    if (!this.pos.legal().length) return this.pos.inCheck() ? { winner: this.pos.turn ? "w" : "b", how: "checkmate" } : { winner: null, how: "stalemate" };
    if (this.pos.deadDraw()) return { winner: null, how: "material" };
    if (this.keys.filter((k) => k === this.keys.at(-1)).length >= 3) return { winner: null, how: "repetition" };
    if (this.pos.half >= 100) return { winner: null, how: "fifty" };
    return null;
  }
}

// ---------- Judging a position: material, plus where each piece likes to stand, from the opening to the endgame
const VALUE = [0, 100, 320, 335, 500, 950, 0], PHASE = [0, 0, 1, 1, 2, 4, 0];
const centre = (r, f) => 3.5 - Math.max(Math.abs(r - 3.5), Math.abs(f - 3.5));       // 0 on the rim, 3 in the middle
const MID = [], END = [];
for (let k = 0; k <= 6; k++) {
  MID.push(new Int16Array(128)); END.push(new Int16Array(128));
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const c = centre(r, f), mid = f === 3 || f === 4, s = r * 16 + f; let m = 0, e = 0;
    if (k === P) { m = [0, 0, 2, 8, 18, 34, 60, 0][r] + (mid ? [0, -16, 6, 20, 16, 8, 0, 0][r] : 0) - (f === 0 || f === 7 ? 4 : 0); e = [0, 0, 6, 16, 34, 62, 100, 0][r]; }
    if (k === N) { m = c * 14 - 24 + (r === 0 ? -8 : 0) + (r > 3 && r < 6 ? 6 : 0); e = c * 11 - 18; }
    if (k === B) { m = c * 6 - 6 + (r === 0 ? -10 : 0) + ((f === 1 || f === 6) && r === 1 ? 12 : 0); e = c * 5 - 6; }
    if (k === R) { m = (r === 6 ? 18 : 0) + (r === 0 && f > 2 && f < 6 ? 6 : 0); e = r === 6 ? 14 : 0; }
    if (k === Q) { m = c * 2 + (r === 0 ? 0 : -3); e = c * 9 - 10; }
    if (k === K) { m = r === 0 ? (f === 6 || f === 2 || f === 1 ? 30 : f === 7 || f === 0 ? 18 : f === 4 ? 0 : -6) : -22 * Math.min(r, 3); e = c * 14 - 20; }
    MID[k][s] = m; END[k][s] = e;
  }
}
const wFile = new Int8Array(10), bFile = new Int8Array(10), wBack = new Int8Array(10), bBack = new Int8Array(10);
export function evaluate(pos) {
  const b = pos.b; let mid = 0, end = 0, phase = 0, wb = 0, bb = 0;
  wFile.fill(0); bFile.fill(0); wBack.fill(8); bBack.fill(-1);
  for (let s = 0; s < 120; s++) {
    if (s & 0x88) { s += 7; continue; }
    const p = b[s]; if (!p) continue;
    const k = p & 7, black = p > 8, at = black ? s ^ 0x70 : s, sign = black ? -1 : 1;
    let m = VALUE[k] + MID[k][at], e = VALUE[k] + END[k][at];
    phase += PHASE[k];
    if (k === P) { const f = (s & 7) + 1, r = s >> 4; if (black) { bFile[f]++; if (r > bBack[f]) bBack[f] = r; } else { wFile[f]++; if (r < wBack[f]) wBack[f] = r; } }
    else if (k === B || k === R || k === Q) {
      if (k === B) black ? bb++ : wb++;
      let n = 0; const dirs = k === B ? DIAG : k === R ? LINE : ALL;
      for (let i = 0; i < dirs.length; i++) for (let t = s + dirs[i]; !(t & 0x88); t += dirs[i]) { n++; if (b[t]) break; }
      const w = k === Q ? 1 : k === R ? 2 : 4; m += (n - 6) * w; e += (n - 6) * (k === Q ? 3 : w + 1);
    }
    mid += sign * m; end += sign * e;
  }
  for (let f = 1; f < 9; f++) {
    if (wFile[f] > 1) { mid -= 12; end -= 22; } if (bFile[f] > 1) { mid += 12; end += 22; }
    if (wFile[f] && !wFile[f - 1] && !wFile[f + 1]) { mid -= 12; end -= 14; } if (bFile[f] && !bFile[f - 1] && !bFile[f + 1]) { mid += 12; end += 14; }
  }
  for (let s = 16; s < 104; s++) {      // passed pawns: nothing in front of them on their file or the ones beside it
    if (s & 0x88) { s += 7; continue; }
    const p = b[s], f = (s & 7) + 1, r = s >> 4;
    if (p === P && r >= Math.max(bBack[f - 1], bBack[f], bBack[f + 1])) { mid += r * 5; end += r * r * 3; }
    else if (p === P + 8 && r <= Math.min(wBack[f - 1], wBack[f], wBack[f + 1])) { const q = 7 - r; mid -= q * 5; end -= q * q * 3; }
  }
  for (const [side, files, sign] of [[0, wFile, 1], [1, bFile, -1]]) {     // pawns in front of a castled king
    const k = pos.kings[side], f = (k & 7) + 1; let open = 0;
    if (f !== 4 && f !== 5) for (let i = f - 1; i <= f + 1; i++) if (i > 0 && i < 9 && !files[i]) open++;
    mid -= sign * open * 16;
  }
  if (wb > 1) { mid += 28; end += 42; } if (bb > 1) { mid -= 28; end -= 42; }
  phase = Math.min(24, phase);
  let v = (mid * phase + end * (24 - phase)) / 24;
  if (phase < 8 && Math.abs(v) > 300) {        // winning an ending: push the other king to the rim and bring ours up
    const a = pos.kings[0], z = pos.kings[1], lose = v > 0 ? z : a, near = Math.max(Math.abs((a >> 4) - (z >> 4)), Math.abs((a & 7) - (z & 7)));
    v += Math.sign(v) * ((3 - centre(lose >> 4, lose & 7)) * 12 + (7 - near) * 6);
  }
  return Math.round(pos.turn ? -v : v) + 8;
}

// ---------- Looking ahead (alpha-beta, deepening one move at a time, with a memory of positions already seen)
export const MATE = 30000;
const SIZE = 1 << 18, ttKey = new Int32Array(SIZE), ttMove = new Int32Array(SIZE), ttInfo = new Int32Array(SIZE);
// The positions leading here, from the game so far and then this line of thought: coming back to one counts as a draw
const past1 = new Int32Array(4096), past2 = new Int32Array(4096);
let killers, history, nodes, most, stopAt, past;
const clock = () => performance.now();
class Halt extends Error {}

function order(pos, list, best, ply) {
  const s = list.map((m) => {
    if (m === best) return 1e9;
    if (m & CAPTURE) return 1e7 + VALUE[m & EP ? P : pos.b[to(m)] & 7] * 16 - VALUE[pos.b[from(m)] & 7];
    if (promo(m) === Q) return 9e6;
    if (killers[ply * 2] === m || killers[ply * 2 + 1] === m) return 8e6;
    return history[((pos.b[from(m)] & 15) << 7) | to(m)];
  });
  return list.map((m, i) => [m, s[i]]).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
}
function tick() { if (++nodes > most || ((nodes & 1023) === 0 && clock() > stopAt)) throw new Halt(); }

function quiet(pos, alpha, beta, ply) {
  tick();
  const still = evaluate(pos);
  if (still >= beta || ply > 60) return still;
  if (still > alpha) alpha = still;
  for (const m of order(pos, pos.moves(true), 0, 0)) {
    if (m & CAPTURE && !promo(m) && still + VALUE[m & EP ? P : pos.b[to(m)] & 7] + 180 < alpha) continue;
    if (!pos.make(m)) continue;
    let v;
    try { v = -quiet(pos, -beta, -alpha, ply + 1); } finally { pos.undo(); }      // put back even when time runs out in there
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

function look(pos, depth, alpha, beta, ply, nulled) {
  const check = pos.inCheck();
  if (check) depth++;
  if (depth <= 0) return quiet(pos, alpha, beta, ply);
  tick();
  if (ply > 60) return evaluate(pos);
  if (pos.half >= 100) return 0;
  const key = pos.h1;
  for (let i = past - 3, end = Math.max(0, past - 1 - pos.half); i >= end; i--) if (past1[i] === key && past2[i] === pos.h2) return 0;
  const slot = pos.h2 & (SIZE - 1), hit = ttKey[slot] === key; let best = 0;
  if (hit) {
    best = ttMove[slot];
    const info = ttInfo[slot], d = info & 63, kind = (info >> 6) & 3; let v = (info >> 8);
    if (d >= depth && Math.abs(v) < MATE - 200) { if (kind === 0 || (kind === 1 && v >= beta) || (kind === 2 && v <= alpha)) return v; }
  }
  const wide = beta - alpha > 1;
  if (!wide && !check && !nulled && depth > 2 && Math.abs(beta) < MATE - 200 && bigPiece(pos) && evaluate(pos) >= beta) {
    const { ep, h1, h2 } = pos; let v;        // what if we did nothing at all? If that's still good enough, stop here
    try { pass(pos); v = -look(pos, depth - 3, -beta, -beta + 1, ply + 1, true); } finally { pos.turn ^= 1; pos.ep = ep; pos.h1 = h1; pos.h2 = h2; }
    if (v >= beta) return beta;
  }
  const a0 = alpha; let top = -MATE * 2, n = 0, move = 0;
  for (const m of order(pos, pos.moves(), best, ply)) {
    if (!pos.make(m)) continue;
    n++; remember(pos);
    let v;
    try {
      if (n === 1) v = -look(pos, depth - 1, -beta, -alpha, ply + 1, false);
      else {
        const less = depth > 2 && n > 4 && !(m & CAPTURE) && !promo(m) && !check ? (n > 12 ? 2 : 1) : 0;
        v = -look(pos, depth - 1 - less, -alpha - 1, -alpha, ply + 1, false);
        if (v > alpha && less) v = -look(pos, depth - 1, -alpha - 1, -alpha, ply + 1, false);
        if (v > alpha && v < beta) v = -look(pos, depth - 1, -beta, -alpha, ply + 1, false);
      }
    } finally { past--; pos.undo(); }
    if (v > top) { top = v; move = m; }
    if (v > alpha) alpha = v;
    if (alpha >= beta) {
      if (!(m & CAPTURE)) { if (killers[ply * 2] !== m) { killers[ply * 2 + 1] = killers[ply * 2]; killers[ply * 2] = m; } history[((pos.b[from(m)] & 15) << 7) | to(m)] += depth * depth; }
      break;
    }
  }
  if (!n) return check ? -MATE + ply : 0;
  ttKey[slot] = key; ttMove[slot] = move; ttInfo[slot] = (top << 8) | ((top >= beta ? 1 : top <= a0 ? 2 : 0) << 6) | Math.min(63, depth);
  return top;
}
const bigPiece = (pos) => { const me = pos.turn; for (let s = 0; s < 120; s++) { if (s & 0x88) { s += 7; continue; } const p = pos.b[s]; if (p && p >> 3 === me && (p & 7) > P && (p & 7) < K) return true; } return false; };
function pass(pos) { if (pos.ep >= 0) { pos.h1 ^= E1[pos.ep]; pos.h2 ^= E2[pos.ep]; pos.ep = -1; } pos.turn ^= 1; pos.h1 ^= T1; pos.h2 ^= T2; }
function remember(pos) { past1[past] = pos.h1; past2[past++] = pos.h2; }

// opts: depth (most moves to look ahead), ms (most time to take), keys (game.keys), all (score every move, for bots that pick a lesser one),
// stopAfter (most positions to look at, so tests can stop it at an exact spot)
export function search(pos, { depth = 64, ms = 1000, keys = [], all = false, stopAfter = Infinity } = {}) {
  killers = new Int32Array(160); history = new Int32Array(16 * 128); nodes = 0; past = 0; most = Infinity;
  for (const k of keys.slice(-200)) { const [a, b] = k.split("/"); past1[past] = +a; past2[past++] = +b; }
  if (!past) remember(pos);
  let list = pos.legal(), done = null;
  if (!list.length) return { move: null, score: pos.inCheck() ? -MATE : 0, depth: 0, moves: [] };
  list = order(pos, list, ttKey[pos.h2 & (SIZE - 1)] === pos.h1 ? ttMove[pos.h2 & (SIZE - 1)] : 0, 0);
  const saved = pos.stack.length, was = past, begin = clock();
  for (let d = 1; d <= depth; d++) {
    if (d > 1) most = stopAfter;
    stopAt = d === 1 ? Infinity : begin + ms;               // always finish the first look, however short the time
    let alpha = -MATE * 2; const scored = [];
    try {
      for (const m of list) {
        pos.make(m); remember(pos);
        let v;
        if (all || !scored.length) v = -look(pos, d - 1, -MATE * 2, MATE * 2, 1, false);
        else { v = -look(pos, d - 1, -alpha - 1, -alpha, 1, false); if (v > alpha) v = -look(pos, d - 1, -MATE * 2, -alpha, 1, false); }
        past--; pos.undo();
        scored.push([m, v]); if (v > alpha) alpha = v;
      }
    } catch (e) {
      if (!(e instanceof Halt)) throw e;
      while (pos.stack.length > saved) pos.undo();
      past = was;
      // the best move so far is searched first, so an unfinished look can still have found something better
      if (!all && scored.length) { const b = scored.reduce((x, y) => (y[1] > x[1] ? y : x)); done = { ...done, move: b[0], score: b[1] }; }
      break;
    }
    scored.sort((x, y) => y[1] - x[1]);
    list = scored.map((x) => x[0]);
    done = { move: scored[0][0], score: scored[0][1], depth: d, moves: scored };
    if (Math.abs(done.score) > MATE - 200 && MATE - Math.abs(done.score) <= d) break;
    if (list.length === 1 && d > 5) break;
    if (clock() - begin > ms * 0.6) break;
  }
  return { ...done, move: uci(done.move), moves: (done.moves || []).map(([m, v]) => [uci(m), v]), nodes };
}
