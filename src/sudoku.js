import { nameTaken } from "./players.js";
import { withPins } from "./badges.js";
// Sudoku scoreboards, kept in the D1 database (binding DB), table "sudoku_scores".
// GET  /api/sudoku/scores?board=hard          → top 20 for a level (each player's best)
// GET  /api/sudoku/scores?board=daily:2026-12-03 → top 20 for that day's puzzle
//      &player=<id> also returns that player's own best and rank on the board
// POST /api/sudoku/score  {player,name,level,daily,puzzle,score,secs,mistakes,hints}
//      A finished game goes on its level's board, and on the day's board if it was the daily puzzle.
//      The first finish of a given puzzle counts; replaying the same puzzle doesn't add another.
// Players sign in once for every game (src/players.js, public/shared/player.js): an id kept in the browser and a name,
// optionally kept with a PIN. A name kept with someone else's PIN is refused.

const LEVELS = { easy: 10, medium: 20, hard: 35, expert: 50, ecapeca: 75 };     // base points, as in public/sudoku/index.html
const BOARD = /^(easy|medium|hard|expert|ecapeca|daily:\d{4}-\d{2}-\d{2})$/;
let ready = false;

async function setup(db) {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS sudoku_scores (
      id INTEGER PRIMARY KEY AUTOINCREMENT, board TEXT NOT NULL, player TEXT NOT NULL, name TEXT NOT NULL,
      score INTEGER NOT NULL, secs INTEGER NOT NULL, mistakes INTEGER NOT NULL, hints INTEGER NOT NULL,
      puzzle TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE (board, player, puzzle))`),
    db.prepare("CREATE INDEX IF NOT EXISTS sudoku_scores_board ON sudoku_scores (board, score DESC)"),
  ]);
  ready = true;
}

const json = (x, status = 200) => Response.json(x, { status, headers: { "cache-control": "no-store" } });

export async function sudokuRoute(req, env, url) {
  if (!env.DB) return json({ error: "no scoreboard here" }, 503);
  await setup(env.DB);
  if (url.pathname === "/api/sudoku/scores" && req.method === "GET") return board(env.DB, url);
  if (url.pathname === "/api/sudoku/score" && req.method === "POST") return submit(env.DB, req);
  return null;
}

// Each player's best on the board, highest score first (ties: quicker time first).
const BEST = `SELECT player, name, score, secs, mistakes, hints, at FROM (
    SELECT *, ROW_NUMBER() OVER (PARTITION BY player ORDER BY score DESC, secs ASC) AS n FROM sudoku_scores WHERE board = ?1
  ) WHERE n = 1`;

async function board(db, url) {
  const b = url.searchParams.get("board") || "";
  if (!BOARD.test(b)) return json({ error: "bad board" }, 400);
  const { results } = await db.prepare(`${BEST} ORDER BY score DESC, secs ASC LIMIT 20`).bind(b).all();
  const out = { board: b, top: (await withPins(db, results)).map(({ player, ...r }, i) => ({ rank: i + 1, ...r, me: player === url.searchParams.get("player") })) };
  const player = url.searchParams.get("player");
  if (player && !out.top.some((r) => r.me)) {
    const mine = await db.prepare(`${BEST} AND player = ?2`).bind(b, player).first();
    if (mine) {
      const ahead = await db.prepare(`SELECT COUNT(*) AS n FROM (${BEST}) WHERE score > ?2 OR (score = ?2 AND secs < ?3)`).bind(b, mine.score, mine.secs).first();
      const { player: _, ...r } = (await withPins(db, [mine]))[0];
      out.mine = { rank: ahead.n + 1, ...r, me: true };
    }
  }
  const count = await db.prepare("SELECT COUNT(DISTINCT player) AS n FROM sudoku_scores WHERE board = ?1").bind(b).first();
  out.players = count.n;
  return json(out);
}

async function submit(db, req) {
  let b;
  try { b = await req.json(); } catch { return json({ error: "bad request" }, 400); }
  const player = typeof b.player === "string" && /^[A-Za-z0-9-]{8,64}$/.test(b.player) ? b.player : "";
  const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ").slice(0, 20) : "";
  const level = LEVELS[b.level] ? b.level : "";
  const puzzle = typeof b.puzzle === "string" && /^[0-9]{81}$/.test(b.puzzle) ? b.puzzle : "";
  const int = (x, max) => (Number.isInteger(x) && x >= 0 && x <= max ? x : -1);
  const score = int(b.score, LEVELS[level] * 300 || 0), secs = int(b.secs, 30 * 86400);
  const mistakes = int(b.mistakes, 9999), hints = int(b.hints, 81);
  if (!player || !name || !level || !puzzle || score < 0 || secs < 0 || mistakes < 0 || hints < 0) return json({ error: "bad score" }, 400);
  if (await nameTaken(db, name, player)) return json({ error: "name taken" }, 409);
  const boards = [level];
  if (typeof b.daily === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.daily)) boards.push("daily:" + b.daily);
  const now = Date.now();
  await db.batch([
    ...boards.map((bd) => db.prepare("INSERT OR IGNORE INTO sudoku_scores (board, player, name, score, secs, mistakes, hints, puzzle, at) VALUES (?,?,?,?,?,?,?,?,?)")
      .bind(bd, player, name, score, secs, mistakes, hints, puzzle, now)),
    db.prepare("UPDATE sudoku_scores SET name = ? WHERE player = ?").bind(name, player),   // a new name shows on all their scores
  ]);
  return json({ ok: true, boards });
}
