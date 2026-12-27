// Hangman: the rules, with no networking. Two seats, 0 and 1.
//
// mode "same": both guess the same hidden word, each on their own board. mode "swap": each sets a word for the other.
// Round: solving beats being hanged, then fewer wrong guesses wins, then the faster solve. First to WINS takes the match.
// phase: "words" (swap only: waiting for words) → "play" → "result" (g.winner is set if that ended the match) → …
export const LIVES = 7, WINS = 3, COUNTDOWN = 3500;
const MIN = 3, MAX = 24, LONGEST = 14;

const lettersOf = (word) => new Set(word.replace(/[^A-Z]/g, ""));
export const misses = (b) => { const l = lettersOf(b.word); return [...b.guessed].filter((c) => !l.has(c)).length; };
export function status(b) {
  if (misses(b) >= LIVES) return "hanged";
  return [...lettersOf(b.word)].every((c) => b.guessed.includes(c)) ? "saved" : "";
}
export const mask = (b, all) => [...b.word].map((c) => (all || !/[A-Z]/.test(c) || b.guessed.includes(c) ? c : "_")).join("");

// What someone typed → the word to play, or an Error saying what to change
export function clean(text) {
  const w = String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2018\u2019]/g, "'").replace(/[\u2013\u2014]/g, "-").replace(/\s+/g, " ").trim().toUpperCase();
  const n = w.replace(/[^A-Z]/g, "").length;
  if (/[^A-Z '-]/.test(w)) throw new Error("Letters only, please. Spaces, hyphens and apostrophes are fine.");
  if (n < MIN) throw new Error(`Use at least ${MIN} letters.`);
  if (n > MAX) throw new Error(`That's too long. ${MAX} letters at most.`);
  if (w.split(" ").some((p) => p.length > LONGEST)) throw new Error(`Each word can be ${LONGEST} letters at most.`);
  return w;
}

export function newGame(mode) { return { mode: mode === "swap" ? "swap" : "same", phase: "words", round: 0, score: [0, 0], boards: [null, null], ready: [false, false], winner: null, startAt: 0, last: null }; }

// pick() gives a word for "same" rounds
export function startRound(g, now, pick) {
  if (g.winner != null || !g.round) { g.score = [0, 0]; g.round = 0; g.winner = null; g.misses = [0, 0]; }
  g.round++; g.ready = [false, false]; g.last = null; g.boards = [null, null];
  if (g.mode === "swap") { g.phase = "words"; g.startAt = 0; return; }
  const word = pick();
  g.boards = [board(word), board(word)]; begin(g, now);
}
const board = (word, hint = "") => ({ word, hint, guessed: "", ms: 0 });
function begin(g, now) { g.phase = "play"; g.startAt = now + COUNTDOWN; }

export function setWord(g, seat, text, hint, now) {
  if (g.phase !== "words" || g.mode !== "swap") throw new Error("It's not time to pick a word.");
  if (g.boards[1 - seat]) throw new Error("Your word's already in.");
  g.boards[1 - seat] = board(clean(text), String(hint || "").replace(/\s+/g, " ").trim().slice(0, 40));
  if (g.boards[0] && g.boards[1]) begin(g, now);
}

export function guess(g, seat, letter, now) {
  const b = g.boards[seat];
  if (g.phase !== "play" || !b || now < g.startAt - 250) return false;
  if (!/^[A-Z]$/.test(letter) || b.guessed.includes(letter) || status(b)) return false;
  b.guessed += letter;
  if (status(b)) b.ms = Math.max(0, now - g.startAt);
  if (g.boards.every(status)) finish(g);
  return true;
}

// Which seat won the round and why: {seat: 0|1|null, by: "saved"|"misses"|"time"|"none"}
export function judge([a, b]) {
  const A = status(a) === "saved", B = status(b) === "saved", d = misses(a) - misses(b);
  if (!A && !B) return { seat: null, by: "none" };
  if (A !== B) return { seat: A ? 0 : 1, by: "saved" };
  if (d) return { seat: d < 0 ? 0 : 1, by: "misses" };
  if (a.ms === b.ms) return { seat: null, by: "none" };
  return { seat: a.ms < b.ms ? 0 : 1, by: "time" };
}
function finish(g) {
  g.last = judge(g.boards); g.phase = "result"; g.ready = [false, false];
  if (g.last.seat != null && ++g.score[g.last.seat] >= WINS) g.winner = g.last.seat;
}

// Everything seat i is allowed to know. In "same" rounds the other board would give letters away, so until i has
// finished it shows only how many were found and how many were wrong.
export function view(g, i, now) {
  const mine = g.boards[i], theirs = g.boards[1 - i], over = g.phase === "result", done = !!mine && !!status(mine);
  const out = { mode: g.mode, phase: g.phase, round: g.round, score: [g.score[i], g.score[1 - i]], lives: LIVES, wins: WINS, ready: [g.ready[i], g.ready[1 - i]] };
  if (g.phase === "words") { out.set = [!!theirs, !!mine]; if (theirs) out.yourWord = theirs.word; return out; }
  out.wait = Math.max(0, g.startAt - now);
  const show = (b, open, full) => ({
    misses: misses(b), status: status(b), ms: b.ms, total: b.word.replace(/[^A-Z]/g, "").length, found: [...b.word].filter((c) => /[A-Z]/.test(c) && b.guessed.includes(c)).length,
    ...(open ? { mask: mask(b, false), guessed: b.guessed, hint: b.hint } : {}), ...(full ? { word: b.word } : {}),
  });
  out.me = show(mine, true, done || over);
  out.them = show(theirs, g.mode === "swap" || done || over, g.mode === "swap" || done || over);
  if (over) { out.last = { won: g.last.seat == null ? null : g.last.seat === i, by: g.last.by }; if (g.winner != null) out.won = g.winner === i; }
  return out;
}
