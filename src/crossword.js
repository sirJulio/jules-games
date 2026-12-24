import { nameTaken } from "./players.js";
import { withPins } from "./badges.js";
// Daily crossword: one 11x11 quick crossword a day, the same for everyone, changing at midnight Perth time.
// Puzzles come from the bank in src/crossword-puzzles.js; the Worker only serves today's and earlier ones,
// so nobody can peek ahead. Scores live in D1 (binding DB), table "crossword_scores", created on first use.
// GET  /api/crossword/puzzle[?date=YYYY-MM-DD]   → that day's puzzle (default today)
// GET  /api/crossword/scores?date=YYYY-MM-DD[&player=<id>] → top 20 for that day, quickest first
// POST /api/crossword/score {player,name,date,secs,checks}  → first finish of the day counts
// Players sign in once for every game (src/players.js, public/shared/player.js): an id kept in the browser and a name,
// optionally kept with a PIN. A name kept with someone else's PIN is refused.

import { PUZZLES } from "./crossword-puzzles.js";

export const FIRST = "2026-12-08";          // puzzle No. 1
const TZ = "Australia/Perth";
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY = 86400000;

export const perthDate = (d = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const dayNo = (date) => Math.round((Date.parse(date + "T00:00:00Z") - Date.parse(FIRST + "T00:00:00Z")) / DAY);

// The answers go to the browser lightly scrambled, so they aren't sitting in plain sight in the page source.
function scramble(text, date) {
  let s = 0;
  for (const ch of "cw" + date) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  let out = "";
  for (let i = 0; i < text.length; i++) {
    s = (s * 1103515245 + 12345) >>> 0;
    out += String.fromCharCode(text.charCodeAt(i) ^ ((s >>> 16) & 31));
  }
  return btoa(out);
}

export function puzzleFor(date) {
  const n = dayNo(date);
  const p = PUZZLES[((n % PUZZLES.length) + PUZZLES.length) % PUZZLES.length];
  const solution = p.grid.join("").replace(/#/g, ".");
  return {
    date, no: n + 1, first: FIRST, today: perthDate(),
    grid: p.grid.map((row) => row.replace(/[A-Z]/g, ".")),
    words: p.words.map(([d, r, c, a, clue]) => ({ d, r, c, len: a.length, clue })),
    key: scramble(solution, date),
  };
}

const json = (x, status = 200, cache = "no-store") => Response.json(x, { status, headers: { "cache-control": cache } });

let ready = false;
async function setup(db) {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS crossword_scores (
      id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, player TEXT NOT NULL, name TEXT NOT NULL,
      secs INTEGER NOT NULL, checks INTEGER NOT NULL, at INTEGER NOT NULL, UNIQUE (date, player))`),
    db.prepare("CREATE INDEX IF NOT EXISTS crossword_scores_date ON crossword_scores (date, secs)"),
  ]);
  ready = true;
}

export async function crosswordRoute(req, env, url) {
  const today = perthDate();
  if (url.pathname === "/api/crossword/puzzle" && req.method === "GET") {
    const date = url.searchParams.get("date") || today;
    if (!DATE.test(date) || date < FIRST) return json({ error: "no puzzle for that day" }, 404);
    if (date > today) return json({ error: "not out yet", today }, 404);
    return json(puzzleFor(date));
  }
  if (!url.pathname.startsWith("/api/crossword/score")) return null;
  if (!env.DB) return json({ error: "no scoreboard here" }, 503);
  await setup(env.DB);
  if (url.pathname === "/api/crossword/scores" && req.method === "GET") return board(env.DB, url, today);
  if (url.pathname === "/api/crossword/score" && req.method === "POST") return submit(env.DB, req, today);
  return null;
}

// Quickest first; fewer checks breaks a tie.
const ORDER = "ORDER BY secs ASC, checks ASC, at ASC";
async function board(db, url, today) {
  const date = url.searchParams.get("date") || today, player = url.searchParams.get("player") || "";
  if (!DATE.test(date)) return json({ error: "bad date" }, 400);
  const { results } = await db.prepare(`SELECT player, name, secs, checks FROM crossword_scores WHERE date = ?1 ${ORDER} LIMIT 20`).bind(date).all();
  const out = { date, top: (await withPins(db, results)).map(({ player: p, ...r }, i) => ({ rank: i + 1, ...r, me: !!player && p === player })) };
  if (player && !out.top.some((r) => r.me)) {
    const mine = await db.prepare("SELECT name, secs, checks, at FROM crossword_scores WHERE date = ?1 AND player = ?2").bind(date, player).first();
    if (mine) {
      const ahead = await db.prepare("SELECT COUNT(*) AS n FROM crossword_scores WHERE date = ?1 AND (secs < ?2 OR (secs = ?2 AND (checks < ?3 OR (checks = ?3 AND at < ?4))))")
        .bind(date, mine.secs, mine.checks, mine.at).first();
      out.mine = { rank: ahead.n + 1, name: mine.name, secs: mine.secs, checks: mine.checks, me: true };
      const [{ pins }] = await withPins(db, [{ player }]); if (pins) out.mine.pins = pins;
    }
  }
  out.players = (await db.prepare("SELECT COUNT(*) AS n FROM crossword_scores WHERE date = ?1").bind(date).first()).n;
  return json(out);
}

async function submit(db, req, today) {
  let b;
  try { b = await req.json(); } catch { return json({ error: "bad request" }, 400); }
  const player = typeof b.player === "string" && /^[A-Za-z0-9-]{8,64}$/.test(b.player) ? b.player : "";
  const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ").slice(0, 20) : "";
  const date = typeof b.date === "string" && DATE.test(b.date) && b.date >= FIRST && b.date <= today ? b.date : "";
  const secs = Number.isInteger(b.secs) && b.secs >= 15 && b.secs <= 7 * 86400 ? b.secs : -1;
  const checks = Number.isInteger(b.checks) && b.checks >= 0 && b.checks <= 999 ? b.checks : -1;
  if (!player || !name || !date || secs < 0 || checks < 0) return json({ error: "bad score" }, 400);
  if (await nameTaken(db, name, player)) return json({ error: "name taken" }, 409);
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO crossword_scores (date, player, name, secs, checks, at) VALUES (?,?,?,?,?,?)").bind(date, player, name, secs, checks, Date.now()),
    db.prepare("UPDATE crossword_scores SET name = ? WHERE player = ?").bind(name, player),
  ]);
  return json({ ok: true });
}
