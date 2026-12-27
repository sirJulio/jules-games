// Hangman: which badges (public/shared/badge-list.mjs) seat i earned in the round that just ended. bot is the other
// seat's level, or "" for a person.
import { LIVES, misses, status } from "./engine.js";
export function earned(g, i, bot) {
  const mine = g.boards[i], theirs = g.boards[1 - i], saved = status(mine) === "saved", won = g.winner === i;
  return [
    won && "hm-first",
    saved && misses(mine) === 0 && "hm-clean",
    saved && misses(mine) === LIVES - 1 && "hm-thread",
    g.mode === "swap" && bot !== "easy" && status(theirs) === "hanged" && "hm-stump",
    won && g.score[1 - i] === 0 && bot !== "easy" && "hm-nil",
  ].filter(Boolean);
}
