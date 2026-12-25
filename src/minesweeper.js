import { nameTaken } from "./players.js";
import { withPins } from "./badges.js";
// Minesweeper scoreboards, kept in the D1 database (binding DB), table "minesweeper_scores" (created on first use).
// GET  /api/minesweeper/scores?board=expert&player=<id> → top 20 fastest for a level (each player's best),
//      plus that player's own best and rank if they're outside the top 20
// POST /api/minesweeper/score {player,name,level,secs} → records a cleared field; only a player's quickest time per level is kept
// Players sign in once for every game (src/players.js, public/shared/player.js): an id kept in the browser and a name,
// optionally kept with a PIN. A name kept with someone else's PIN is refused.

const LEVELS = { beginner: 1, intermediate: 5, expert: 15 };   // quickest believable clear, in seconds
let ready = false;

async function setup(db) {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS minesweeper_scores (
      board TEXT NOT NULL, player TEXT NOT NULL, name TEXT NOT NULL, secs INTEGER NOT NULL,
      games INTEGER NOT NULL DEFAULT 1, at INTEGER NOT NULL, PRIMARY KEY (board, player))`),
    db.prepare("CREATE INDEX IF NOT EXISTS minesweeper_scores_board ON minesweeper_scores (board, secs)"),
  ]);
  ready = true;
}

const json = (x, status = 200) => Response.json(x, { status, headers: { "cache-control": "no-store" } });

export async function minesweeperRoute(req, env, url) {
  if (!env.DB) return json({ error: "no scoreboard here" }, 503);
  await setup(env.DB);
  if (url.pathname === "/api/minesweeper/scores" && req.method === "GET") return board(env.DB, url);
  if (url.pathname === "/api/minesweeper/score" && req.method === "POST") return submit(env.DB, req);
  return null;
}

async function board(db, url) {
  const b = url.searchParams.get("board") || "";
  if (!LEVELS[b]) return json({ error: "bad board" }, 400);
  const player = url.searchParams.get("player") || "";
  const { results } = await db.prepare("SELECT player, name, secs, at FROM minesweeper_scores WHERE board = ?1 ORDER BY secs ASC, at ASC LIMIT 20").bind(b).all();
  const out = { board: b, top: (await withPins(db, results)).map(({ player: p, ...r }, i) => ({ rank: i + 1, ...r, me: p === player })) };
  if (player && !out.top.some((r) => r.me)) {
    const mine = await db.prepare("SELECT name, secs, at FROM minesweeper_scores WHERE board = ?1 AND player = ?2").bind(b, player).first();
    if (mine) {
      const ahead = await db.prepare("SELECT COUNT(*) AS n FROM minesweeper_scores WHERE board = ?1 AND (secs < ?2 OR (secs = ?2 AND at < ?3))").bind(b, mine.secs, mine.at).first();
      const [{ player: _, ...r }] = await withPins(db, [{ player, ...mine }]);
      out.mine = { rank: ahead.n + 1, ...r, me: true };
    }
  }
  out.players = (await db.prepare("SELECT COUNT(*) AS n FROM minesweeper_scores WHERE board = ?1").bind(b).first()).n;
  return json(out);
}

async function submit(db, req) {
  let b;
  try { b = await req.json(); } catch { return json({ error: "bad request" }, 400); }
  const player = typeof b.player === "string" && /^[A-Za-z0-9-]{8,64}$/.test(b.player) ? b.player : "";
  const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ").slice(0, 20) : "";
  const level = LEVELS[b.level] ? b.level : "";
  const secs = Number.isInteger(b.secs) && b.secs >= (LEVELS[level] || 1) && b.secs <= 86400 ? b.secs : -1;
  if (!player || !name || !level || secs < 0) return json({ error: "bad score" }, 400);
  if (await nameTaken(db, name, player)) return json({ error: "name taken" }, 409);
  const now = Date.now();
  await db.batch([
    db.prepare(`INSERT INTO minesweeper_scores (board, player, name, secs, at) VALUES (?1, ?2, ?3, ?4, ?5)
      ON CONFLICT (board, player) DO UPDATE SET games = games + 1,
        at = CASE WHEN excluded.secs < secs THEN excluded.at ELSE at END,
        secs = MIN(secs, excluded.secs)`).bind(level, player, name, secs, now),
    db.prepare("UPDATE minesweeper_scores SET name = ?1 WHERE player = ?2").bind(name, player),   // a new name shows on all their times
  ]);
  return json({ ok: true });
}
