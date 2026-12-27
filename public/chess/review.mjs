// Looking back over a game: what each move did to the chance of winning, and the moments worth another look.
// score[k] is how the position stood after k moves, in hundredths of a pawn from white's side; best[k] is the best move from there.
import { MATE } from "./engine.mjs";
// for white, in percent
export const chance = (cp) => (Math.abs(cp) > MATE - 200 ? (cp > 0 ? 100 : 0) : 100 / (1 + Math.exp(-0.0037 * cp)));
const mateIn = (cp) => (cp > MATE - 200 ? Math.ceil((MATE - cp) / 2) : null);            // moves until the side it's good for gives mate

// Move number k (1 is white's first): { drop, grade: 0 fine, 1 slip, 2 mistake, 3 howler, missed: a checkmate in this many moves, best }
// look.book: how many moves at the start are standard opening moves, which are never marked down
export function judge({ score, best, book = 0 }, moves, k) {
  const a = score[k - 1], b = score[k]; if (a == null || b == null) return null;
  const side = k % 2 ? 1 : -1, drop = Math.max(0, (chance(a) - chance(b)) * side);
  if (k <= book || best[k - 1] === moves[k - 1]) return { drop: 0, grade: 0, missed: 0, best: null };
  // only short checkmates count, and only when the move played lets it go or takes at least two moves longer
  const had = mateIn(a * side), still = mateIn(b * side), missed = had && had <= 3 && (still == null || still > had) ? had : 0;
  const grade = drop >= 25 ? 3 : drop >= 13 ? 2 : drop >= 7 ? 1 : 0;
  return { drop, grade, missed, best: grade || missed ? best[k - 1] : null };
}
// How close to the best move this side played on average, in percent
export function accuracy(look, moves, side) {
  let sum = 0, n = 0;
  for (let k = side === "w" ? 1 : 2; k <= moves.length; k += 2) { const j = judge(look, moves, k); if (j) { sum += Math.exp(-0.05 * j.drop); n++; } }
  return n ? Math.round((100 * sum) / n) : null;
}
// The loser's costliest move (either side's in a draw), if any was at least a mistake
export function turningPoint(look, moves, winner) {
  let top = null, most = 13;
  for (let k = 1; k <= moves.length; k++) { if (winner && (k % 2 ? "w" : "b") === winner) continue; const j = judge(look, moves, k); if (j && j.drop >= most) { most = j.drop + 1e-9; top = k; } }
  return top;
}
