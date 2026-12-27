// The six regulars you can play. Each looks a set number of moves ahead, then picks from its list of moves with some
// wobble: a small wobble plays nearly the best move every time, a big one plays whatever takes its fancy.
import { search, uci, MATE } from "./engine.mjs";
import { bookMoves } from "./openings.mjs";

export const BOTS = [
  { id: "biscuit", name: "Biscuit", what: "Kelpie pup", tier: "Beginner", says: "Learned the rules this morning. Mostly wants to chase the horsey.", depth: 1, wobble: 100, daft: 0.12, book: 0 },
  { id: "snags", name: "Snags", what: "Magpie", tier: "Easy", says: "If it's shiny and it's loose, it's his. Rarely checks who's watching it.", depth: 1, wobble: 35, daft: 0.02, greed: 30, book: 0 },
  { id: "doris", name: "Doris", what: "Wombat", tier: "Casual", says: "Slow, solid and hard to shift. Misses the odd clever trick.", depth: 2, wobble: 45, daft: 0.03, book: 4 },
  { id: "kev", name: "Kev", what: "Lace monitor", tier: "Club night", says: "Sits dead still, then your bishop's gone.", depth: 3, wobble: 45, daft: 0, book: 6 },
  { id: "quill", name: "Quill", what: "Echidna", tier: "Tough", says: "Has read every book on it and will bring them up.", depth: 4, wobble: 12, daft: 0, book: 10 },
  { id: "tempest", name: "Tempest", what: "Cassowary", tier: "Good luck", says: "No small talk. No mistakes she can help.", depth: 64, ms: 1500, wobble: 0, daft: 0, book: 10 },
];
export const botById = (id) => BOTS.find((b) => b.id === id) || BOTS[2];

// The bot's move for this Game. random and ms can be passed in for testing.
export function choose(game, bot, { random = Math.random, ms = bot.ms || 1500 } = {}) {
  const legal = game.legal();
  if (legal.length < 2) return legal[0] || null;
  if (game.start.startsWith("rnbqkbnr/pppppppp/8") && game.log.length < bot.book) {
    const next = bookMoves(game.log.map((x) => x.san));
    if (next.length) { const san = next[Math.floor(random() * next.length)]; for (const m of legal) { const e = game.play(m); game.back(); if (e.san.replace(/[+#]/, "") === san) return m; } }
  }
  if (random() < bot.daft) return legal[Math.floor(random() * legal.length)];
  const found = search(game.pos, { depth: bot.depth, ms, keys: game.keys, all: bot.wobble > 0 });
  if (!bot.wobble || found.score > MATE - 200) return found.move;
  // wobble: bell-shaped, so most picks are close to the best and a few are well off
  const shake = () => (random() + random() + random() - 1.5) * 2 * bot.wobble;
  const taking = new Set(bot.greed ? game.pos.moves(true).map(uci) : []);
  let best = null, top = -Infinity;
  for (const [m, v] of found.moves) { const s = v + shake() + (taking.has(m) ? bot.greed : 0); if (s > top) { top = s; best = m; } }
  return best;
}
