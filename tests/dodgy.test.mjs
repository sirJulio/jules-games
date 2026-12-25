import test from "node:test";
import assert from "node:assert/strict";
import * as E from "../src/dodgy/engine.js";
import { decide, chatter } from "../src/dodgy/bots.js";
import { GOOD, DODGY, LINES, PLACARDS } from "../src/dodgy/words.js";

const rng = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const people = (n) => Array.from({ length: n }, (_, i) => ({ name: "P" + i, bot: true }));

export function play(n, seed, onStep) {
  const r = rng(seed), g = E.newGame(people(n), r); g.seats.forEach((s) => { s.ready = false; });
  let steps = 0;
  while (g.phase !== "over") {
    assert.ok(++steps < 3000, "game never ends");
    if (onStep) onStep(g, r);
    if (E.isAuto(g)) { E.next(g, r); continue; }
    const p = E.pending(g); assert.ok(p.length, "nobody to act in " + g.phase);
    const s = p[Math.floor(r() * p.length)];
    E.act(g, s, decide(E.view(g, s), r), r);
  }
  return g;
}

test("bots finish legal games at every board size", () => {
  for (let n = 5; n <= 10; n++) for (let k = 0; k < 12; k++) {
    const g = play(n, n * 1000 + k, (g) => {
      const inHands = g.phase === "movers" ? g.cur.movers.reduce((x, i) => x + (g.cur.sent[i] ? 1 : 2), 0) : g.phase === "chair" ? 2 : 0;
      assert.equal(g.deck.length + g.binned.length + inHands + g.good + g.bad, 25, "a policy went missing in " + g.phase);
      assert.ok(g.price > 0);
    });
    assert.ok(g.result.side === "cans" || g.result.side === "cants");
    assert.equal(g.seats.filter((s) => s.role !== "can").length, E.CANTS[n]);
    assert.equal(g.seats.filter((s) => s.role === "heaps").length, 1);
  }
});

test("a seat never sees what it shouldn't", () => {
  for (let k = 0; k < 25; k++) play(5 + (k % 6), 77 + k, (g) => {
    for (let i = -1; i < g.n; i++) {
      const v = E.view(g, i), role = g.seats[i]?.role;
      v.seats.forEach((s, j) => {
        if (g.seats[j].out) return;
        const may = i === j || (role === "cant" && g.seats[j].role !== "can");
        assert.equal(s.role, may ? g.seats[j].role : null);
      });
      if (g.cur && g.phase === "movers") for (const m of g.cur.movers) if (m !== i) for (const c of g.cur.hands[m]) assert.ok(!JSON.stringify({ ...v, myHand: 0, history: 0, feed: 0 }).includes(JSON.stringify(c.text)), "leaked a hand");
      if (g.phase === "chair" && g.chair !== i) assert.equal(v.myOptions, undefined);
      for (const h of v.history) { assert.equal(h.hands, undefined); assert.equal(h.sent, undefined); if (h.audit && h.audit.by !== i) assert.equal(h.audit.result, undefined); }
      if (g.phase === "vote" || g.phase === "spill") assert.equal(v.votes, undefined);
    }
  });
});

test("the ringleader doesn't know the can'ts, but they know the ringleader; audits clear the ringleader", () => {
  const g = E.newGame(people(9), rng(5)), heaps = g.seats.findIndex((s) => s.role === "heaps"), cant = g.seats.findIndex((s) => s.role === "cant");
  assert.equal(E.view(g, heaps).seats.filter((s) => s.role).length, 1);
  assert.equal(E.view(g, cant).seats.filter((s) => s.role).length, 4);
  g.chair = cant; g.phase = "spend"; g.cur = { movers: [0, 1], hands: {}, sent: {}, claims: {} }; g.history = [{ movers: [0, 1], hands: {}, sent: {}, claims: {} }]; g.price = 5;
  E.act(g, cant, { do: "buy", power: "audit", target: heaps });
  assert.equal(E.view(g, cant).auditResult.result, "can");
});

test("becoming X: only the ringleader, in the chair, at the line, after three dodgy policies", () => {
  const g = E.newGame(people(5), rng(9)); g.phase = "pick";
  const can = g.seats.findIndex((s) => s.role === "can"), cant = g.seats.findIndex((s) => s.role === "cant"), heaps = g.seats.findIndex((s) => s.role === "heaps");
  const no = (i) => { g.chair = i; assert.throws(() => E.act(g, i, { do: "rebrand" })); };
  g.price = g.line; g.bad = E.X_AFTER; no(can); no(cant);
  g.price = g.line - 1; no(heaps); g.price = g.line; g.bad = E.X_AFTER - 1; no(heaps);
  g.bad = E.X_AFTER; E.act(g, heaps, { do: "rebrand" }); assert.equal(g.result.how, "rebrand"); assert.ok(g.result.x);
});

test("sacked people can only hold up signs", () => {
  const g = E.newGame(people(6), rng(3)); g.phase = "pick"; g.seats[2].out = true;
  assert.throws(() => E.act(g, 2, { do: "say", line: "energy" }));
  E.act(g, 2, { do: "placard", sign: "mug" }); assert.equal(g.seats[2].placard, "mug");
  assert.throws(() => E.act(g, 1, { do: "placard", sign: "mug" }));
});

test("the winning good policy wins even at $0, and any earlier $0 loses", () => {
  for (const [good, side] of [[E.WIN - 1, "cans"], [E.WIN - 2, "cants"]]) {
    const g = E.newGame(people(5), rng(1)); g.phase = "chair"; g.chair = 0; g.good = good; g.price = 1;
    const c = { text: "x", d: -1, kind: "move" }; g.cur = { movers: [1, 2], hands: {}, sent: {}, claims: {}, options: [{ from: 1, card: c }, { from: 2, card: { text: "y", d: 1, kind: "shake" } }] };
    E.act(g, 0, { do: "pass", card: 0 }); assert.equal(g.result.side, side);
  }
});

test("sacking a can passes a dodgy policy; sacking a dodgy can't doesn't", () => {
  for (const [role, bad0, phase] of [["can", 1, "pick"], ["can", 4, "agm"], ["cant", 1, "pick"]]) {
    const g = E.newGame(people(7), rng(4)), t = g.seats.findIndex((s) => s.role === role);
    g.bad = bad0; g.price = 5; g.mood = 3; g.history = [{}]; g.spill = { by: 0, target: t }; g.phase = "spill"; g.chair = (t + 1) % 7; g.votes = {};
    for (const i of E.alive(g)) E.act(g, i, { do: "vote", yes: true });
    E.next(g, rng(1));
    assert.equal(g.phase, phase); assert.equal(g.bad, bad0 + (role === "can" ? 1 : 0)); assert.equal(g.price > 5 || g.mood < 3, role === "can");
    assert.equal(g.deck.length + g.binned.length, role === "can" ? 24 : 25);
  }
});

test("a move changes the share price, a shake changes brand sentiment", () => {
  for (const [kind, d, price, mood] of [["move", -2, 3, 3], ["move", 2, 7, 3], ["shake", -2, 5, 5], ["shake", 2, 5, 1]]) {
    const g = E.newGame(people(5), rng(1)); g.phase = "chair"; g.chair = 0; g.price = 5; g.mood = 3;
    const c = { text: "x", d, kind }, o = [{ from: 1, card: c }, { from: 2, card: c }];
    g.cur = { movers: [1, 2], hands: {}, sent: {}, claims: {}, options: o };
    E.act(g, 0, { do: "pass", card: 0 }); assert.deepEqual([g.price, g.mood], [price, mood]);
  }
});

test("a boycott drops the price every meeting until sentiment recovers, and can sink the company", () => {
  const g = E.newGame(people(5), rng(1)), skip = () => { g.phase = "spend"; g.cur = { movers: [1, 2] }; E.act(g, g.chair, { do: "skip" }); };
  g.price = 5; g.mood = 1; skip(); assert.equal(g.price, 5);
  g.mood = 0; skip(); assert.equal(g.price, 4); skip(); assert.equal(g.price, 3);
  g.mood = 1; skip(); assert.equal(g.price, 3);
  g.price = 1; g.mood = 0; skip(); assert.equal(g.result.how, "takeover");
});

test("nobody but the chair and the senders can tell who sent the policy that passed", () => {
  for (let k = 0; k < 15; k++) play(5 + (k % 6), 300 + k, (g) => {
    if (g.phase !== "explain") return;
    const watcher = g.seats.findIndex((s, i) => i !== g.chair && !g.cur.movers.includes(i)), v = E.view(g, watcher);
    for (const x of ["options", "sent", "hands", "myOptions", "mySent"]) assert.equal(v[x], undefined);
    const news = v.feed.filter((f) => f.t === "news" && f.text.startsWith("Passed:")).at(-1).text.replace(g.cur.passed.text, "");
    for (const i of g.cur.movers) assert.ok(!news.includes(g.seats[i].name));
  });
});

test("bad messages are refused without breaking the game", () => {
  const g = E.newGame(people(5), rng(2)); g.phase = "pick"; const before = JSON.stringify(g);
  for (const a of [{}, { do: "movers" }, { do: "movers", movers: [g.chair, 1] }, { do: "movers", movers: ["0", "1"] }, { do: "pass", card: 0 }, { do: "say", line: "nope" }, { do: "say", line: "cant", target: 99 }, { do: "__proto__" }]) assert.throws(() => E.act(g, g.chair, a));
  assert.equal(JSON.stringify(g), before);
});

test("chatter is always allowed", () => {
  for (let k = 0; k < 10; k++) play(7, 900 + k, (g, r) => { const i = Math.floor(r() * g.n), a = chatter(E.view(g, i), null, r); if (a) E.act(g, i, a, r); });
});

test("there are enough policies, and words are unique", () => {
  for (const [list, counts] of [[GOOD, E.DECK.good], [DODGY, E.DECK.dodgy]]) for (const kind of ["move", "shake"]) counts[kind].forEach((many, i) =>
    assert.ok(list.filter((p) => p[2] === kind && Math.abs(p[1]) === i + 1).length >= many));
  for (const l of [LINES, PLACARDS]) assert.equal(new Set(l.map((x) => x.id)).size, l.length);
});
