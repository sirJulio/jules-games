import test from "node:test";
import assert from "node:assert/strict";
import { Game, Position, search, START, MATE } from "../public/chess/engine.mjs";
import { LINES, bookLength, openingName } from "../public/chess/openings.mjs";
import { BOTS, choose } from "../public/chess/bots.mjs";
import { accuracy, judge, turningPoint } from "../public/chess/review.mjs";
import { newGame, move, clocks, flag } from "../src/chess/room.js";

// Counting every possible line of play to a set depth is the standard check of a chess rulebook: the right totals are well known
const count = (p, d) => { let n = 0; for (const m of p.moves()) if (p.make(m)) { n += d > 1 ? count(p, d - 1) : 1; p.undo(); } return n; };
const KNOWN = [
  [START, 4, 197281],
  ["r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", 3, 97862],
  ["8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 5, 674624],
  ["r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", 4, 422333],
  ["rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", 3, 62379],
];
test("finds exactly the legal moves", () => { for (const [fen, d, n] of KNOWN) { const p = new Position(fen); assert.equal(count(p, d), n, fen); assert.equal(p.fen(), fen); } });

const play = (moves, fen) => Game.from(moves.split(" "), fen);
test("how games end", () => {
  assert.deepEqual(play("f2f3 e7e5 g2g4 d8h4").over(), { winner: "b", how: "checkmate" });
  assert.deepEqual(new Game("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1").over(), { winner: null, how: "stalemate" });
  assert.equal(play("g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1").over(), null);
  assert.equal(play("g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8").over().how, "repetition");
  assert.equal(new Game("8/8/4k3/8/8/3K4/8/R7 w - - 100 90").over().how, "fifty");
  for (const [fen, dead] of [["8/8/4k3/8/8/3K4/8/8", 1], ["8/8/4k3/8/8/3K4/8/N7", 1], ["8/8/4k1b1/8/8/3K4/8/1B6", 1], ["8/8/4k1b1/8/8/3K4/8/B7", 0], ["8/8/4k1n1/8/8/3K4/8/B7", 0], ["8/8/4k3/7p/8/3K4/8/8", 0]])
    assert.equal(new Position(fen + " w - - 0 1").deadDraw(), !!dead, fen);
});
test("move names", () => {
  const san = (fen, m) => new Game(fen).play(m)?.san;
  assert.equal(san("4k3/8/8/8/8/8/4K3/R6R w - - 0 1", "a1d1"), "Rad1");
  assert.equal(san("4k3/8/R7/8/8/8/4K3/R7 w - - 0 1", "a1a3"), "R1a3");
  assert.equal(san("4k3/P7/8/8/8/8/8/4K3 w - - 0 1", "a7a8q"), "a8=Q+");
  assert.equal(san("rnbqkbnr/ppp1pppp/8/8/3pP3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 3", "d4e3"), "dxe3");
  assert.equal(san(START, "e2e5"), undefined);
  assert.deepEqual(play("e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 e1g1").log.map((x) => x.san).join(" "), "e4 e5 Nf3 Nc6 Bc4 Nf6 O-O");
});
test("taking a move back leaves everything as it was", () => {
  const g = new Game(KNOWN[1][0]), fen = g.pos.fen(), key = g.key();
  for (const m of g.legal()) { g.play(m); g.back(); assert.equal(g.pos.fen(), fen); assert.equal(g.key(), key); }
});
test("the search finds mates, takes free pieces and leaves the board alone", () => {
  // the finish on the landing page box
  const g = new Game("3r1r1k/pb4pp/1p2Q2N/2q5/8/8/5PPP/6K1 w - - 0 1"), fen = g.pos.fen();
  const r = search(g.pos, { depth: 5, ms: 5000 });
  assert.equal(r.move, "e6g8"); assert.ok(r.score > MATE - 10); assert.equal(g.pos.fen(), fen);
  g.play("e6g8"); assert.deepEqual(g.legal(), ["f8g8"]); g.play("f8g8"); assert.equal(g.play("h6f7").san, "Nf7#");
  assert.equal(search(new Position("4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1"), { depth: 3 }).move, "e4d5");
  const p = new Position(KNOWN[1][0]), before = p.fen(); for (let i = 0; i < 20; i++) { search(p, { ms: 7 + i }); assert.equal(p.fen(), before); }
});
test("openings: every line is legal and names itself", () => {
  for (const [name, line] of LINES) {
    const g = new Game();
    for (const san of line) { const m = g.legal().find((x) => { const e = g.play(x); g.back(); return e.san.replace(/[+#]/, "") === san; }); assert.ok(m, `${name}: ${san}`); g.play(m); }
    assert.equal(openingName(g.log.map((x) => x.san)), name);
  }
});
test("every bot always plays a legal move and never misses mate in one", () => {
  for (const bot of BOTS) {
    const g = new Game();
    for (let i = 0; i < 40 && !g.over(); i++) assert.ok(g.play(choose(g, bot, { ms: 15 })), bot.id);
    if (!bot.daft) assert.equal(choose(new Game("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1"), bot, { ms: 50 }), "a1a8");
  }
});
test("online: clocks, increments and running out of time", () => {
  const time = [180, 2], start = (moves, white = 0) => { const g = newGame(white, time), b = new Game(); let t = 1000; for (const m of moves) { move(g, b, g.moves.length % 2 ? 1 - white : white, m, time, t); t += 10000; } return { g, b, t }; };
  let { g, b, t } = start(["e2e4", "e7e5", "g1f3"], 1);
  assert.deepEqual(g.left, [180000, 172000]);              // no time off for the first move each; 10 s used and 2 s back after that
  assert.deepEqual(clocks(g, t), [170000, 172000]);
  move(g, b, 1, "f3e5", time, t); assert.equal(g.moves.length, 3, "not their turn");
  assert.throws(() => move(g, b, 0, "e5e4", time, t));
  assert.equal(flag(g, b, t + 160000), false);              // the clock went on at t - 10000 with 180 s on it
  assert.equal(flag(g, b, t + 170000), true);
  assert.deepEqual(g.end, { win: 1, how: "time" });
  ({ g, b } = start(["f2f3", "e7e5", "g2g4", "d8h4"]));
  assert.deepEqual(g.end, { win: 1, how: "checkmate" });
  const lone = new Game("8/8/4k3/8/8/3K4/8/R7 w - - 0 1"), h = { ...newGame(0, time), since: 1, moves: [] };
  assert.equal(flag(h, lone, 999999), true); assert.equal(h.end.win, null, "a bare king can't win on time");
});
test("running out of time at any point leaves the board exactly as it was", () => {
  for (const [fen] of [KNOWN[1], KNOWN[3], ["r1bq1rk1/pp3ppp/2n1pn2/2bp4/2B5/P1N1PN2/1P3PPP/R1BQ1RK1 w - - 0 10"]]) for (let n = 100; n < 60000; n = Math.ceil(n * 1.02)) {
    const p = new Position(fen); search(p, { depth: 8, ms: 1e6, stopAfter: n });
    assert.equal(p.fen(), fen, `stopped after ${n}`); assert.equal(p.stack.length, 0);
  }
});
test("looking back: turning point, missed checkmates and accuracy", () => {
  const line = "d4 d5 c4 c6 Nc3 e6 Nf3 f5 Bg5 Be7 Bf4 b6 e3 Bd7 Be2 Bb4 O-O Bd6 Bxd6 g5 Be5 Nf6 Nxg5 Qe7 Bh5+ Kf8 Bf3 dxc4 e4 Na6 exf5 exf5 Re1 Rg8 Bxf6 Qb4 Be7+ Ke8 Bxb4+ Kd8 Nf7+ Kc7 Bd6+ Kc8 Qa4 Nb8 Bxc6 Bxc6 Qxc4 Rxg2+ Kf1 Rg7 Re8+ Kb7 Nd8+ Kc8 Nxc6+ Kd7 Rxb8 Rxb8".split(" ");
  const g = new Game(), look = { score: [], best: [], book: bookLength(line) };
  const note = () => { const r = search(g.pos, { depth: 5, ms: 5000, keys: g.keys }); look.score.push(r.score * (g.turn === "w" ? 1 : -1)); look.best.push(r.move); };
  note(); for (const san of line) { g.play(g.legal().find((m) => { const e = g.play(m); g.back(); return e.san === san; })); note(); }
  const moves = g.log.map((x) => x.uci);
  assert.equal(turningPoint(look, moves, "w"), 18, "9...Bd6 lost a bishop");
  assert.equal(look.book, 4); assert.equal(judge(look, moves, 3).grade, 0, "2. c4 is a standard opening move");
  const j = judge(look, moves, 59); assert.equal(j.missed, 1); assert.equal(j.best, "e8d8", "30. Rd8 was mate");
  assert.ok(accuracy(look, moves, "w") > accuracy(look, moves, "b"));
  // playing the mate, or a different one just as quick, isn't a miss
  const mate = { score: [MATE - 1, MATE], best: ["a1a8"] };
  assert.equal(judge(mate, ["a1a8"], 1).missed, 0); assert.equal(judge(mate, ["b1b8"], 1).missed, 0);
  assert.equal(judge({ score: [MATE - 1, 900], best: ["a1a8"] }, ["b1b7"], 1).missed, 1);
});
