// Plays each Julio's Chess bot against the next one up, to check the ladder really is a ladder. node tests/chess-sim.mjs [games] [ms for Tempest]
import { Game } from "../public/chess/engine.mjs";
import { BOTS, choose } from "../public/chess/bots.mjs";
const N = +process.argv[2] || 20, ms = +process.argv[3] || 250;
export function match(a, b, n = N) {
  let points = 0, plies = 0;
  for (let i = 0; i < n; i++) {
    const g = new Game(), aWhite = i % 2 === 0; let end;
    while (!(end = g.over()) && g.log.length < 300) g.play(choose(g, (g.turn === "w") === aWhite ? a : b, { ms }));
    plies += g.log.length;
    points += !end || !end.winner ? 0.5 : (end.winner === "w") === aWhite ? 1 : 0;
  }
  return { points, plies: plies / n };
}
for (let i = 1; i < BOTS.length; i++) { const r = match(BOTS[i], BOTS[i - 1]); console.log(`${BOTS[i].name} ${r.points} of ${N} against ${BOTS[i - 1].name}, about ${Math.round(r.plies / 2)} moves a game`); }
