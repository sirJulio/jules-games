// Heaps Dodgy Can't: who earned which badge (public/shared/badge-list.mjs). earned(finished game) → a list of badge ids per seat.
export function earned(g) {
  const { side, how } = g.result;
  return g.seats.map((s, i) => {
    const out = [], yes = (ok, id) => { if (ok) out.push(id); };
    if (s.role === "can") {
      const chaired = g.history.filter((h) => h.chair === i && h.passed);
      yes(side === "cans" && chaired.length >= 2 && chaired.every((h) => h.passed.d < 0), "dodgy-clean");
      yes(how === "sacked" && g.spill?.by === i, "dodgy-fired");
      yes(how === "agm" && g.seats[g.finalVotes?.[i]]?.role === "heaps", "dodgy-nose");
      yes(side === "cans" && s.out, "dodgy-unfair");
    } else {
      yes(how === "rebrand", s.role === "heaps" ? "dodgy-x" : "dodgy-silent");
      yes(how === "takeover", "dodgy-sink");
      yes(how === "agm-missed" && s.role === "heaps", "dodgy-hide");
    }
    return out;
  });
}
