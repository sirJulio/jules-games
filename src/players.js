// One sign-in for every game: a player is an id kept in their browser (public/shared/player.js), with a name.
// A name can be kept with a 4-digit PIN (D1 table "players"); after that, the same name and PIN on any device
// signs in as that player, and nobody else can use the name on a scoreboard.
//
// POST /api/player        {name,pin,player,merge} → claim a name with a PIN, sign in to it, or move my PIN to a new name
// GET  /api/player/name?name=<n>&player=<id> → {taken}: is this name kept with someone else's PIN?
// POST /api/player/merge  {from,to}           → move scores from an old id (never one with a PIN) to my id
// GET  /api/player/<id>/games                 → that player's finished backgammon games, across all rooms (newest first)

const json = (x, status = 200) => Response.json(x, { status, headers: { "cache-control": "no-store" } });
export const cleanName = (n) => (typeof n === "string" ? n.trim().replace(/\s+/g, " ").slice(0, 20) : "");
const ID = /^[A-Za-z0-9-]{8,64}$/;

let ready = false;
async function setup(db) {
  if (ready) return;
  // Production and sandbox already have these tables; this only matters for a fresh database (local dev).
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS players (player_id TEXT PRIMARY KEY, name_key TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      salt TEXT NOT NULL, pin_hash TEXT NOT NULL, created_at INTEGER, last_login INTEGER, fails INTEGER NOT NULL DEFAULT 0, lock_until INTEGER NOT NULL DEFAULT 0)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, room TEXT, finished TEXT, white_id TEXT, black_id TEXT,
      white_name TEXT, black_name TEXT, winner TEXT, result TEXT, points INTEGER, has_file INTEGER)`),
  ]);
  ready = true;
}

// The id of whoever keeps this name with a PIN, or null.
export async function nameOwner(db, name) {
  try {
    const r = await db.prepare("SELECT player_id FROM players WHERE name_key=?").bind(cleanName(name).toLowerCase()).first();
    return r ? r.player_id : null;
  } catch { return null; }
}
// For the scoreboards: a name kept with someone else's PIN can't be used.
export async function nameTaken(db, name, player) {
  const owner = await nameOwner(db, name);
  return !!owner && owner !== player;
}

export async function playerRoute(req, env, url) {
  if (!env.DB) return json({ error: "no players here" }, 503);
  await setup(env.DB);
  const db = env.DB;
  if (url.pathname === "/api/player" && req.method === "POST") return claim(req, db);
  if (url.pathname === "/api/player/name" && req.method === "GET") {
    return json({ taken: await nameTaken(db, url.searchParams.get("name") || "", url.searchParams.get("player") || "") });
  }
  if (url.pathname === "/api/player/merge" && req.method === "POST") {
    let b;
    try { b = await req.json(); } catch { return json({ error: "bad" }, 400); }
    const from = typeof b.from === "string" && ID.test(b.from) ? b.from : "", to = typeof b.to === "string" && ID.test(b.to) ? b.to : "";
    if (!from || !to || from === to) return json({ error: "bad" }, 400);
    return json({ ok: await mergeScores(db, from, to) });
  }
  const pg = url.pathname.match(/^\/api\/player\/([A-Za-z0-9-]{2,64})\/games$/);
  if (pg && req.method === "GET") {
    const { results } = await db.prepare("SELECT * FROM games WHERE white_id=?1 OR black_id=?1 ORDER BY finished DESC LIMIT 500").bind(pg[1]).all();
    return json(results);
  }
  return null;
}

// Move everything recorded under an old id to the player's id. Never moves away from an id that has a PIN,
// so nobody can take scores that belong to a kept name. Tables that don't exist yet are skipped.
export async function mergeScores(db, from, to) {
  if (await db.prepare("SELECT 1 FROM players WHERE player_id=?").bind(from).first()) return false;
  const name = (await db.prepare("SELECT name FROM players WHERE player_id=?").bind(to).first())?.name;
  const steps = [
    // Sudoku and Crossword: the first finish of a puzzle counts, so where both ids finished it, keep the one already on "to"
    ["UPDATE OR IGNORE sudoku_scores SET player=?2 WHERE player=?1", "DELETE FROM sudoku_scores WHERE player=?1"],
    ["UPDATE OR IGNORE crossword_scores SET player=?2 WHERE player=?1", "DELETE FROM crossword_scores WHERE player=?1"],
    // Minesweeper: one row per level, keep the quicker time and add up the games
    [`UPDATE minesweeper_scores AS t SET secs=MIN(t.secs, f.secs), games=t.games+f.games, at=CASE WHEN f.secs<t.secs THEN f.at ELSE t.at END
        FROM (SELECT board, secs, games, at FROM minesweeper_scores WHERE player=?1) AS f WHERE t.player=?2 AND t.board=f.board`,
     "UPDATE OR IGNORE minesweeper_scores SET player=?2 WHERE player=?1", "DELETE FROM minesweeper_scores WHERE player=?1"],
    // SmukkeGammon's game list
    ["UPDATE games SET white_id=?2 WHERE white_id=?1", "UPDATE games SET black_id=?2 WHERE black_id=?1"],
    // Badges (src/badges.js): keep the earlier date where both have one, and the pins already on "to"
    ["UPDATE badges AS t SET at=MIN(t.at, f.at) FROM (SELECT badge, at FROM badges WHERE player=?1) AS f WHERE t.player=?2 AND t.badge=f.badge",
     "UPDATE OR IGNORE badges SET player=?2 WHERE player=?1", "DELETE FROM badges WHERE player=?1"],
    ["UPDATE OR IGNORE badge_pins SET player=?2 WHERE player=?1", "DELETE FROM badge_pins WHERE player=?1"],
  ];
  for (const sqls of steps) {
    // D1 wants exactly as many values as the statement uses
    try { for (const s of sqls) await db.prepare(s).bind(...(s.includes("?2") ? [from, to] : [from])).run(); } catch {}   // table not created yet: nothing to move
  }
  if (name) await renameScores(db, to, name);
  return true;
}

// A player's new name shows on all their scores.
async function renameScores(db, player, name) {
  for (const t of ["sudoku_scores", "crossword_scores", "minesweeper_scores"]) {
    try { await db.prepare(`UPDATE ${t} SET name=?1 WHERE player=?2`).bind(name, player).run(); } catch {}
  }
}

// Name + 4-digit PIN. The first person to save a name with a PIN owns it; anyone who later gives the same name and PIN
// gets that player's id back, so seats, scores and history follow them to any device. 5 wrong PINs lock the name for 10 minutes.
// merge: true when this device's scores were made under the same name (or no name), so they move to the signed-in player.
async function claim(req, db) {
  let b;
  try { b = await req.json(); } catch { return json({ error: "bad" }, 400); }
  const name = cleanName(b.name);
  const pin = String(b.pin || "");
  const player = typeof b.player === "string" ? b.player.slice(0, 64) : "";
  if (!name || !/^\d{4}$/.test(pin) || !player) return json({ error: "bad" }, 400);
  const key = name.toLowerCase(), now = Date.now();
  const hash = async (salt) => {
    const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + ":" + pin));
    return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
  };
  // check a PIN against a stored player, counting wrong tries (5 wrong: locked 10 minutes)
  const check = async (a) => {
    if (a.lock_until > now) return json({ error: "locked", wait: Math.ceil((a.lock_until - now) / 60000) }, 429);
    if ((await hash(a.salt)) !== a.pin_hash) {
      await db.prepare("UPDATE players SET fails=CASE WHEN fails+1>=5 THEN 0 ELSE fails+1 END, lock_until=CASE WHEN fails+1>=5 THEN ? ELSE lock_until END WHERE player_id=?")
        .bind(now + 10 * 60000, a.player_id).run();
      return json({ error: "wrong" }, 403);
    }
    return null;
  };
  // 1. the name belongs to someone: the right PIN signs this device in as them
  const owner = await db.prepare("SELECT * FROM players WHERE name_key=?").bind(key).first();
  if (owner) {
    const bad = await check(owner); if (bad) return bad;
    await db.prepare("UPDATE players SET fails=0, last_login=? WHERE player_id=?").bind(now, owner.player_id).run();
    const merged = b.merge === true && player !== owner.player_id && ID.test(player) ? await mergeScores(db, player, owner.player_id) : false;
    return json({ player: owner.player_id, name: owner.name, created: false, merged });
  }
  // 2. this player already has a name and the name is free: their PIN renames them (same id, same PIN)
  const self = await db.prepare("SELECT * FROM players WHERE player_id=?").bind(player).first();
  if (self) {
    const bad = await check(self); if (bad) return bad;
    const up = await db.prepare("UPDATE OR IGNORE players SET name_key=?, name=?, fails=0, last_login=? WHERE player_id=?").bind(key, name, now, player).run();
    if (!up.meta.changes) return json({ error: "busy" }, 409);
    await renameScores(db, player, name);
    return json({ player, name, created: false, renamed: true });
  }
  // 3. a new player with a new name
  const salt = crypto.randomUUID();
  const ins = await db.prepare("INSERT OR IGNORE INTO players (player_id,name_key,name,salt,pin_hash,created_at,last_login) VALUES (?,?,?,?,?,?,?)")
    .bind(player, key, name, salt, await hash(salt), now, now).run();
  if (!ins.meta.changes) return json({ error: "busy" }, 409);
  await renameScores(db, player, name);
  return json({ player, name, created: true });
}
