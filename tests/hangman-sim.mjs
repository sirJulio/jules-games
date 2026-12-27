// Plays a lot of hangman matches to see how close they are: node tests/hangman-sim.mjs [matches]
//
// The "person" is a guess at a typical player, not a measured one: they can bring a few fitting words to mind, guess the
// letter most of those share, and go by gut feel some of the time. "careful" and "casual" are either side of that.
// If real games come out lopsided, change slip or pace in src/hangman/bot.js and run this again.
import { newGame, startRound, guess, view, status, misses, LIVES } from "../src/hangman/engine.js";
import { decide, delay, LEVELS } from "../src/hangman/bot.js";
import { WORDS } from "../src/hangman/words.js";
import { DICT } from "../src/hangman/dictionary.js";

const PEOPLE = { casual: [0.4, 3], typical: [0.25, 5], careful: [0.12, 12] };   // [gut feel, words brought to mind]
const VOCAB = [...new Set([...WORDS, ...DICT.toUpperCase().split(" ").slice(0, 9000)])];
const COMMON = "EATIONSRLHDCUMPGBYFWKVXJQZ";
export function person(kind) {
  const [gut, k] = PEOPLE[kind];
  return { next: () => 2600 + Math.random() * 4400, pick(mask, guessed) {
    const left = [...COMMON].filter((c) => !guessed.includes(c));
    const seen = {}, re = new RegExp("^" + mask.replace(/_/g, `[^${guessed || "0"}]`) + "$");
    if (Math.random() >= gut) {
      const at = Math.floor(Math.random() * VOCAB.length); let n = 0;
      for (let i = 0; i < VOCAB.length && n < k; i++) { const w = VOCAB[(at + i * 7919) % VOCAB.length]; if (re.test(w)) { n++; for (const c of new Set(w)) if (!guessed.includes(c)) seen[c] = (seen[c] || 0) + 1; } }
      const best = left.filter((c) => seen[c]).sort((a, b) => seen[b] - seen[a])[0]; if (best) return best;
    }
    return left[Math.floor(Math.random() ** 1.6 * Math.min(8, left.length))];
  } };
}
export const bot = (level) => ({ next: () => delay(level), pick: (mask, guessed) => decide(mask, guessed, level) });

export function match(a, b) {
  const g = newGame("same"), who = [a, b], by = [], hanged = [0, 0], wrong = [0, 0];
  while (g.winner == null && g.round < 40) {
    startRound(g, 0, () => WORDS[Math.floor(Math.random() * WORDS.length)]);
    const t = who.map((p) => g.startAt + p.next());
    while (g.phase === "play") {
      const i = status(g.boards[0]) ? 1 : status(g.boards[1]) ? 0 : t[0] <= t[1] ? 0 : 1, v = view(g, i, t[i]);
      if (!guess(g, i, who[i].pick(v.me.mask, v.me.guessed), t[i])) throw new Error("bad guess");
      t[i] += who[i].next();
    }
    by.push(g.last.by); g.boards.forEach((x, i) => { hanged[i] += status(x) === "hanged"; wrong[i] += misses(x); });
  }
  return { g, by, hanged, wrong };
}

if (import.meta.url === "file://" + process.argv[1]) {
  const N = +process.argv[2] || 1000, pc = (x) => String(Math.round(x * 100)).padStart(4) + "%";
  console.log(`${LIVES} wrong guesses allowed, ${WORDS.length} words, ${N} matches each`);
  const line = (name, A, B) => {
    let w = 0, full = 0, rounds = 0, h = [0, 0], m = [0, 0]; const by = {};
    for (let i = 0; i < N; i++) { const r = match(A, B); w += r.g.winner === 0; full += Math.min(...r.g.score) === 2; rounds += r.g.round; r.hanged.forEach((x, k) => (h[k] += x)); r.wrong.forEach((x, k) => (m[k] += x)); for (const x of r.by) by[x] = (by[x] || 0) + 1; }
    console.log(`${name.padEnd(22)} wins${pc(w / N)}  went to 3-2${pc(full / N)}  rounds ${(rounds / N).toFixed(1)}  hanged${pc(h[0] / rounds)} v${pc(h[1] / rounds)}  wrong ${(m[0] / rounds).toFixed(1)} v ${(m[1] / rounds).toFixed(1)}  decided by: saved${pc((by.saved || 0) / rounds)} misses${pc((by.misses || 0) / rounds)} time${pc((by.time || 0) / rounds)} nobody${pc((by.none || 0) / rounds)}`);
  };
  line("typical v typical", person("typical"), person("typical"));
  line("careful v casual", person("careful"), person("casual"));
  for (const p of Object.keys(PEOPLE)) for (const l of Object.keys(LEVELS)) line(`${p} v ${l} bot`, person(p), bot(l));
}
