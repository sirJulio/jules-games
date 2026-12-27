// Thinks in the background, so the board never freezes.
// In:  {id, kind:"bot", moves, bot} · {id, kind:"hint", moves} · {id, kind:"review", moves}
// Out: {id, move} · {id, at, score, best} for each position in turn (score from white's side), then {id, done:true}
import { Game, search, MATE } from "./engine.mjs";
import { botById, choose } from "./bots.mjs";
onmessage = ({ data: { id, kind, moves, bot } }) => {
  if (kind === "bot") { postMessage({ id, move: choose(Game.from(moves), botById(bot)) }); return; }
  if (kind === "hint") { const g = Game.from(moves); postMessage({ id, move: search(g.pos, { ms: 700, keys: g.keys }).move }); return; }
  const g = new Game();
  for (let at = 0; at <= moves.length; at++) {
    const over = g.over(), side = g.turn === "w" ? 1 : -1;
    const r = over ? { score: over.winner ? -MATE : 0, move: null } : search(g.pos, { ms: 260, keys: g.keys });
    postMessage({ id, at, score: r.score * side, best: r.move });
    if (at < moves.length) g.play(moves[at]);
  }
  postMessage({ id, done: true });
};
