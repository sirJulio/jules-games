import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { GROUPS, BADGES, earnedBy, siteBadges, run } from "../public/shared/badge-list.mjs";
import { hasArt, badgeSvg } from "../public/shared/badge-art.mjs";
import { badgesRoute, award, withPins } from "../src/badges.js";
import { mergeScores } from "../src/players.js";
import { earned } from "../src/dodgy/badges.js";
import { play } from "./dodgy.test.mjs";

const marks = () => { const m = {}; return (k, v) => { const l = (m[k] ||= []); if (!l.includes(v)) l.push(v); return l; }; };
const day = (n) => new Date(Date.UTC(2026, 11, 1 + n)).toISOString().slice(0, 10);

// Enough of D1 for these tests, on Node's own SQLite
function d1() {
  const s = new DatabaseSync(":memory:");
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    all: async () => { const q = s.prepare(sql), named = /\?\d/.test(sql) ? [Object.fromEntries(args.map((v, i) => ["?" + (i + 1), v]))] : args; return { results: q.all(...named).map((r) => ({ ...r })) }; },
    async run() { return this.all(); }, async first() { return (await this.all()).results[0] ?? null; },
  });
  return { prepare: (q) => stmt(q), batch: async (l) => { const o = []; for (const x of l) o.push(await x.all()); return o; }, raw: s };
}
const shared = d1();   // src/badges.js makes its tables once, so these tests share a database and use different players
const call = async (env, path, body) => (await badgesRoute(new Request("https://x" + path, { method: "POST", body: JSON.stringify(body) }), env, new URL("https://x" + path))).json();

test("56 badges, each with a drawing", () => {
  assert.equal(BADGES.size, 56);
  assert.equal(new Set(GROUPS.flatMap((g) => g.badges.map((b) => b.name))).size, 56);
  for (const b of BADGES.values()) { assert.ok(hasArt(b.art), b.id); assert.ok(!badgeSvg(b, b.colour).includes("undefined"), b.id); }
});

test("rules give what the list promises", () => {
  const got = (g, f, m = marks()) => earnedBy(g, f, m).sort();
  assert.deepEqual(got("minesweeper", { won: false }), []);
  assert.deepEqual(got("minesweeper", { won: true, level: "beginner", secs: 9, flagged: false }), ["ms-easy"]);
  assert.deepEqual(got("minesweeper", { won: true, level: "expert", secs: 149, flagged: false }), ["ms-expert", "ms-noflag", "ms-quick"]);
  assert.deepEqual(got("minesweeper", { won: true, level: "expert", secs: 150, flagged: true }), ["ms-expert"]);
  assert.deepEqual(got("sudoku", { won: true, level: "medium", mistakes: 0, hints: 0 }), ["su-first"]);
  assert.deepEqual(got("sudoku", { won: true, level: "ecapeca", mistakes: 2, hints: 0 }), ["su-divine", "su-first"]);
  assert.deepEqual(got("solitaire", { won: true, draw: 3, secs: 179, helped: false, streak: 5 }), ["so-fast", "so-first", "so-noundo", "so-streak", "so-three"]);
  assert.deepEqual(got("mahjong", { won: true, mode: "classic", helped: true, board: 1 }), ["mj-classic"]);
  assert.deepEqual(got("words", { won: true, mistakes: 3, date: day(0) }), ["wg-close", "wg-first"]);
  assert.deepEqual(got("words", { won: false, mistakes: 4, date: day(0) }), []);
  assert.deepEqual(got("crossword", { won: true, reveals: 1, checks: 0, secs: 100, date: day(0), onDay: true }), []);
  assert.deepEqual(got("backgammon", { won: true, bot: true, kind: "backgammon" }), ["bg-bot", "bg-triple", "bg-win"]);
  const ch = (f, m) => got("chess", { won: true, bot: null, helped: false, how: "checkmate", moves: 40, mateBy: "q", under: false, ...f }, m);
  assert.deepEqual(ch({}), ["ch-first"]); assert.deepEqual(ch({ won: false }), []); assert.deepEqual(ch({ how: "resign", moves: 1 }), []);
  assert.deepEqual(ch({ mateBy: "n", under: true }), ["ch-first", "ch-knight", "ch-under"]); assert.deepEqual(ch({ how: "resign", mateBy: "n" }), ["ch-first"]);
  assert.deepEqual(ch({ bot: "tempest" }), ["ch-first", "ch-tempest"]); assert.deepEqual(ch({ bot: "tempest", helped: true }), ["ch-first"]);
  const cm = marks(); assert.deepEqual(["biscuit", "snags", "snags", "doris", "kev"].map((bot) => ch({ bot }, cm).includes("ch-regulars")), [false, false, false, false, true]);
  const ec = (f) => got("sudoku", { won: true, level: "medium", mistakes: 0, hints: 0, slips: 0, noted: false, ...f }).includes("su-ecapeca");
  assert.ok(ec({})); assert.ok(ec({ level: "ecapeca" }));
  for (const f of [{ level: "easy" }, { slips: 1 }, { hints: 1 }, { noted: true }, { slips: undefined, noted: undefined }]) assert.ok(!ec(f), JSON.stringify(f));
  let m = marks(), l; for (const lv of ["easy", "medium", "hard", "expert", "ecapeca"]) l = got("sudoku", { won: true, level: lv, mistakes: 1, hints: 1 }, m);
  assert.ok(l.includes("su-set"));
  m = marks(); for (let i = 0; i < 25; i++) { l = got("mahjong", { won: true, mode: "quick", board: i }, m); assert.equal(l.includes("mj-many"), i === 24); }
  m = marks(); for (let i = 0; i < 30; i++) { l = got("crossword", { won: true, reveals: 1, date: day(i), onDay: true }, m); assert.equal(l.includes("cw-week"), i >= 6); assert.equal(l.includes("cw-month"), i === 29); }
  m = marks(); for (let i = 0; i < 9; i++) l = got("words", { won: true, mistakes: 0, date: day(i), onDay: false }, m);
  assert.ok(!l.includes("wg-streak"), "the archive can't make a streak");
  m = marks(); got("sudoku", {}, m); got("mahjong", {}, m); assert.deepEqual(got("words", {}, m), ["all-look"]);
  assert.equal(run([day(0), day(1), day(3)], day(3)), 1);
});

test("site badges", () => {
  const one = GROUPS.filter((g) => g.id !== "site").map((g) => g.badges[0].id);
  assert.deepEqual(siteBadges(new Set(one.slice(0, 2))), []);
  assert.deepEqual(siteBadges(new Set(one)), ["all-look", "all-round"]);
  assert.ok(siteBadges(new Set([...BADGES.keys()].filter((id) => !id.startsWith("all-")))).includes("all-sweep"));
});

test("server: keeps claims, refuses server-only badges, and reads saved scores", async () => {
  const db = shared, env = { DB: db }, p = "player-0001";
  let r = await call(env, "/api/badges", { player: p, earned: ["ms-easy", "dodgy-x", "all-sweep", "nope", 7] });
  assert.deepEqual(r.fresh, ["ms-easy"]);
  assert.deepEqual((await call(env, "/api/badges", { player: p, earned: ["ms-easy"] })).fresh, []);
  db.raw.exec(`CREATE TABLE sudoku_scores (id INTEGER PRIMARY KEY, board, player, name, score, secs, mistakes, hints, puzzle, at, UNIQUE(board,player,puzzle));
    CREATE TABLE crossword_scores (id INTEGER PRIMARY KEY, date, player, name, secs, checks, at, UNIQUE(date,player));
    CREATE TABLE games (id, white_id, black_id, winner, result);`);
  for (let i = 0; i < 7; i++) {
    db.raw.prepare("INSERT INTO sudoku_scores (board,player,mistakes,hints,puzzle) VALUES (?,?,1,0,?)").run("daily:" + day(i), p, "p" + i);
    db.raw.prepare("INSERT INTO crossword_scores (date,player,secs,checks,at) VALUES (?,?,400,2,?)").run(day(i), p, Date.parse(day(20)));   // all filled in weeks later
  }
  for (let i = 0; i < 25; i++) db.raw.prepare("INSERT INTO games VALUES (?,?,?,?,?)").run("g" + i, i % 2 ? p : "anne-00001", i % 2 ? "anne-00001" : p, i === 3 ? "white" : "x", "gammon");
  r = await call(env, "/api/badges", { player: p, earned: [] });
  assert.deepEqual(r.fresh.sort(), ["all-look", "bg-gammon", "bg-mates", "bg-win", "cw-first", "su-first", "su-week"]);
  assert.deepEqual(await award(env, p, ["dodgy-x"]), ["dodgy-x"]);
  assert.deepEqual(await award(env, p, ["dodgy-x"]), []);
});

test("pins: three at most, only earned ones, shown on rows without giving anything else away", async () => {
  const db = shared, env = { DB: db }, p = "player-0002";
  assert.deepEqual(await withPins(d1(), [{ player: p }]), [{ player: p }], "no table yet");
  await call(env, "/api/badges", { player: p, earned: ["ms-easy", "ms-mid", "su-first", "so-first"] });
  assert.deepEqual((await call(env, "/api/badges/pins", { player: p, pins: ["dodgy-x", "ms-easy", "ms-easy", "ms-mid", "su-first", "so-first"] })).pins, ["ms-easy", "ms-mid", "su-first"]);
  assert.deepEqual(await withPins(db, [{ player: p, secs: 1 }, { player: "other-0001", secs: 2 }]), [{ player: p, secs: 1, pins: ["ms-easy", "ms-mid", "su-first"] }, { player: "other-0001", secs: 2 }]);
});

test("badges follow a player who signs in on another device", async () => {
  const db = shared, env = { DB: db };
  db.raw.exec("CREATE TABLE players (player_id, name)"); db.raw.prepare("INSERT INTO players VALUES (?,?)").run("kept-00001", "Jules");
  await call(env, "/api/badges", { player: "phone-0001", earned: ["ms-easy", "su-first"] });
  await call(env, "/api/badges/pins", { player: "phone-0001", pins: ["su-first"] });
  await call(env, "/api/badges", { player: "kept-00001", earned: ["ms-easy", "cw-first"] });
  assert.equal(await mergeScores(db, "phone-0001", "kept-00001"), true);
  const r = await call(env, "/api/badges", { player: "kept-00001", earned: [] });
  assert.deepEqual(Object.keys(r.badges).sort(), ["all-look", "cw-first", "ms-easy", "su-first"]);
  assert.deepEqual(r.pins, ["su-first"]);
  assert.deepEqual(Object.keys((await call(env, "/api/badges", { player: "phone-0001", earned: [] })).badges), []);
});

test("Heaps Dodgy Can't: badges fit the ending and the role", () => {
  const seen = new Set();
  for (let k = 0; k < 400; k++) {
    const g = play(5 + (k % 6), 9000 + k), e = earned(g), how = g.result.how;
    e.forEach((ids, i) => { for (const id of ids) {
      seen.add(id); assert.equal(BADGES.get(id).group, "dodgy");
      const role = g.seats[i].role, cans = ["dodgy-clean", "dodgy-fired", "dodgy-nose", "dodgy-unfair"].includes(id);
      assert.equal(role === "can", cans);
      if (cans) assert.equal(g.result.side, "cans"); else assert.equal(g.result.side, "cants");
    } });
    if (how === "rebrand") assert.equal(e.flat().filter((x) => x === "dodgy-x").length, 1);
  }
  assert.ok(seen.size >= 7, [...seen].join());
});
