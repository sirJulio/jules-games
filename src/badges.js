// Achievement badges, kept in the D1 database (binding DB): "badges" (who earned what, and when) and "badge_pins"
// (up to three to show beside a player's name). Both are created on first use. What exists is in public/shared/badge-list.mjs.
//
// POST /api/badges       {player,earned:[ids]} → stores what the page says was earned, adds whatever the saved scores prove,
//                        and returns {badges:{id:time},pins:[ids],fresh:[ids new just now],hidden:[groups not on this site]}
// POST /api/badges/pins  {player,pins:[ids]}   → which earned badges show beside the name
//
// Solo games run in the browser, so those badges are taken on trust, like the scoreboards. "server" badges are refused here
// and only come from award() (Heaps Dodgy Can't) or from saved results.
import { BADGES, siteBadges, run } from "../public/shared/badge-list.mjs";

const json = (x, status = 200) => Response.json(x, { status, headers: { "cache-control": "no-store" } });
const ID = /^[A-Za-z0-9-]{8,64}$/;
const DAY = 86400000;
const perthDay = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));

let ready = false;
async function setup(db) {
  if (ready) return;
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS badges (player TEXT NOT NULL, badge TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player, badge))"),
    db.prepare("CREATE TABLE IF NOT EXISTS badge_pins (player TEXT PRIMARY KEY, pins TEXT NOT NULL)"),
  ]);
  ready = true;
}

export async function badgesRoute(req, env, url) {
  if (!env.DB) return json({ error: "no badges here" }, 503);
  if (req.method !== "POST") return null;
  let b;
  try { b = await req.json(); } catch { return json({ error: "bad request" }, 400); }
  const player = b && typeof b.player === "string" && ID.test(b.player) ? b.player : "";
  if (!player) return json({ error: "bad request" }, 400);
  await setup(env.DB);
  if (url.pathname === "/api/badges") {
    const claimed = (Array.isArray(b.earned) ? b.earned : []).filter((id) => BADGES.get(id)?.by === "game");
    const hidden = hiddenGroups(env), fresh = await store(env.DB, player, [...claimed, ...(await proven(env.DB, player))], hidden);
    return json({ ...(await mine(env.DB, player)), fresh, hidden });
  }
  if (url.pathname === "/api/badges/pins") {
    const have = (await mine(env.DB, player)).badges;
    const pins = [...new Set(Array.isArray(b.pins) ? b.pins : [])].filter((id) => typeof id === "string" && Object.hasOwn(have, id)).slice(0, 3);
    await env.DB.prepare("INSERT INTO badge_pins (player, pins) VALUES (?1, ?2) ON CONFLICT (player) DO UPDATE SET pins=excluded.pins").bind(player, JSON.stringify(pins)).run();
    return json({ pins });
  }
  return null;
}

// Heaps Dodgy Can't counts only where the game itself is on the site
export const hiddenGroups = (env) => (env.BOARDROOMS ? [] : ["dodgy"]);

// For games the server runs: give a player badges, and get back the ones that were new
export async function award(env, player, ids) {
  if (!env.DB || !ID.test(player || "") || !ids.length) return [];
  await setup(env.DB);
  return store(env.DB, player, ids.filter((id) => BADGES.has(id)), hiddenGroups(env));
}

async function add(db, player, ids) {
  if (!ids.length) return [];
  const { results } = await db.prepare("INSERT OR IGNORE INTO badges (player, badge, at) SELECT ?1, value, ?2 FROM json_each(?3) RETURNING badge")
    .bind(player, Date.now(), JSON.stringify([...new Set(ids)])).all();
  return results.map((r) => r.badge);
}
async function store(db, player, ids, hidden) {
  const fresh = await add(db, player, ids);
  const have = new Set(Object.keys((await mine(db, player)).badges));
  return [...fresh, ...(await add(db, player, siteBadges(have, hidden).filter((id) => !have.has(id))))];
}
async function mine(db, player) {
  const [a, p] = await db.batch([
    db.prepare("SELECT badge, at FROM badges WHERE player=?").bind(player),
    db.prepare("SELECT pins FROM badge_pins WHERE player=?").bind(player),
  ]);
  return { badges: Object.fromEntries(a.results.map((r) => [r.badge, r.at])), pins: p.results[0] ? JSON.parse(p.results[0].pins) : [] };
}

// What the saved scores and finished backgammon games already show this player has done
export async function proven(db, player) {
  const out = [], yes = (ok, id) => { if (ok) out.push(id); };
  const rows = async (sql) => { try { return (await db.prepare(sql).bind(player).all()).results; } catch { return []; } };   // table not created yet
  const [su, ms, cw, bg] = await Promise.all([
    rows("SELECT board, mistakes, hints FROM sudoku_scores WHERE player=?1"),
    rows("SELECT board, secs FROM minesweeper_scores WHERE player=?1"),
    rows("SELECT date, secs, checks, at FROM crossword_scores WHERE player=?1"),      // only solves without reveals are kept here
    rows("SELECT white_id, black_id, winner, result FROM games WHERE white_id=?1 OR black_id=?1"),
  ]);
  const levels = su.filter((r) => !r.board.startsWith("daily:")), has = (l) => levels.some((r) => r.board === l);
  yes(su.length, "su-first");
  yes(levels.some((r) => ["hard", "expert", "ecapeca"].includes(r.board) && !r.mistakes && !r.hints), "su-clean");
  yes(["easy", "medium", "hard", "expert", "ecapeca"].every(has), "su-set");
  yes(levels.some((r) => r.board === "ecapeca" && !r.hints), "su-divine");
  yes(longest(su.filter((r) => r.board.startsWith("daily:")).map((r) => r.board.slice(6))) >= 7, "su-week");

  for (const r of ms) { yes(r.board === "beginner", "ms-easy"); yes(r.board === "intermediate", "ms-mid"); yes(r.board === "expert", "ms-expert"); yes(r.board === "expert" && r.secs < 150, "ms-quick"); }

  yes(cw.length, "cw-first"); yes(cw.some((r) => r.secs < 300), "cw-fast"); yes(cw.some((r) => !r.checks), "cw-clean");
  // on the day itself, or sent the next day because the phone was offline
  const days = longest(cw.filter((r) => perthDay(r.at - DAY) <= r.date).map((r) => r.date));
  yes(days >= 7, "cw-week"); yes(days >= 30, "cw-month");

  const met = {};
  for (const r of bg) {
    const white = r.white_id === player, other = white ? r.black_id : r.white_id;
    if (!other || other === player) continue;
    const bot = other.startsWith("bot:"), won = r.winner === (white ? "white" : "black");
    yes(won, "bg-win"); yes(won && bot, "bg-bot"); yes(won && r.result === "gammon", "bg-gammon"); yes(won && r.result === "backgammon", "bg-triple");
    if (!bot) yes((met[other] = (met[other] || 0) + 1) >= 25, "bg-mates");
  }
  return [...new Set(out)];
}
const longest = (days) => days.reduce((n, d) => Math.max(n, run(days, d)), 0);

// Adds pins:[ids] to scoreboard rows that carry a player id. The id itself must still be taken off before a row is sent out.
export async function withPins(db, rows) {
  if (!rows.length) return rows;
  try {
    const { results } = await db.prepare("SELECT player, pins FROM badge_pins WHERE player IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(rows.map((r) => r.player))).all();
    const by = new Map(results.map((r) => [r.player, JSON.parse(r.pins)]));
    return rows.map((r) => (by.get(r.player)?.length ? { ...r, pins: by.get(r.player) } : r));
  } catch { return rows; }                                                             // nobody has pinned anything yet
}
