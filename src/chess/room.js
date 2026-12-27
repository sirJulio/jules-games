// Julio's Chess online: one Durable Object per room code. It holds the moves and the clocks, and checks every move itself.
// Nothing in chess is secret, so anyone with the link can watch once both seats are taken.
//
// GET /api/chess/<code>/ws             → WebSocket
// GET /api/chess/<code>/peek?player=id → { them, turn: is it my move, over } for the "your games" list
// In:  {type:"hello",player,name,create?:{colour,time},was?} {type:"move",move,at} {type:"resign"} {type:"draw"} {type:"nodraw"}
//      {type:"abort"} {type:"rematch"} {type:"ping"}
// Out: {type:"room",…} {type:"error",text,fatal?:"none"|"taken"|"name"}
import { Game } from "../../public/chess/engine.mjs";
import { nameTaken } from "../players.js";
import { withPins } from "../badges.js";

const CODE = /^[a-z]{5}$/, ID = /^[A-Za-z0-9-]{8,64}$/, KEEP = 60 * 86400000;
export const TIMES = { none: null, blitz: [180, 2], quick: [300, 3], rapid: [600, 0], long: [900, 10] };

export async function chessRoute(req, env, url) {
  const m = url.pathname.match(/^\/api\/chess\/([^/]+)\/(ws|peek)$/);
  if (!m) return null;
  const code = m[1].toLowerCase();
  if (!CODE.test(code)) return new Response("Bad room code", { status: 400 });
  return env.CHESS.get(env.CHESS.idFromName(code)).fetch(req);
}

class Stop extends Error { constructor(text, fatal) { super(text); this.fatal = fatal; } }

// ---------- One game: seats are 0 and 1, white says which seat has the white pieces
export const newGame = (white, time) => ({ white, moves: [], end: null, draw: null, again: [false, false], left: time ? [time[0] * 1000, time[0] * 1000] : null, since: 0 });
const turnSeat = (g) => (g.moves.length % 2 ? 1 - g.white : g.white);
// Clocks start once both sides have made a move. What each side has left right now:
export function clocks(g, now) { if (!g.left) return null; const l = [...g.left]; if (g.since && !g.end) l[turnSeat(g)] = Math.max(0, l[turnSeat(g)] - (now - g.since)); return l; }
const stop = (g, now, end) => { g.left = clocks(g, now); g.since = 0; g.end = end; g.draw = null; };
// Out of time loses, unless the other side has too little left on the board to ever checkmate
export function flag(g, board, now) {
  if (g.end || !g.since || clocks(g, now)[turnSeat(g)] > 0) return false;
  const win = 1 - turnSeat(g);
  stop(g, now, { win: board.pos.canMate(win === g.white ? 0 : 1) ? win : null, how: "time" });
  return true;
}
export function move(g, board, seat, text, time, now) {
  if (g.end || turnSeat(g) !== seat || flag(g, board, now)) return;
  if (!board.play(text)) throw new Stop("That move isn't legal.");
  g.left = clocks(g, now);
  g.moves.push(text);
  if (g.draw === 1 - seat) g.draw = null;                  // playing on turns down the other side's offer
  if (g.left && g.since) g.left[seat] += time[1] * 1000;
  g.since = g.left && g.moves.length >= 2 ? now : 0;
  const o = board.over();
  if (o) stop(g, now, { win: o.winner ? seat : null, how: o.how });
}

export class ChessRoom {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
  async load() { return (this.r ||= (await this.ctx.storage.get("room")) || null); }
  board(g) { if (this.b?.g !== g || this.b.board.log.length !== g.moves.length) this.b = { g, board: Game.from(g.moves) }; return this.b.board; }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname.endsWith("/peek")) {
      const r = await this.load(), id = url.searchParams.get("player"), i = r && id ? r.seats.findIndex((s) => s.id === id) : -1;
      if (i < 0) return Response.json({ gone: true }, { headers: { "cache-control": "no-store" } });
      return Response.json({ them: r.seats[1 - i]?.name || null, over: !!r.g?.end, turn: !!r.g && !r.g.end && turnSeat(r.g) === i, moves: r.g?.moves.length || 0 }, { headers: { "cache-control": "no-store" } });
    }
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    if (this.ctx.getWebSockets().length >= 30) return new Response("Room is full", { status: 503 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  who(ws) { return (ws.deserializeAttachment() || {}).player; }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 1000) return;
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "ping") { ws.send('{"type":"pong"}'); return; }
    let r = await this.load();
    try {
      if (msg.type === "hello") r = await this.hello(ws, r, msg);
      else {
        const seat = r ? r.seats.findIndex((s) => s.id === this.who(ws)) : -1;
        if (seat < 0 || !r.g) return;
        this.handle(r, seat, msg);
      }
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      ws.send(JSON.stringify({ type: "error", text: e.message, ...(e.fatal ? { fatal: e.fatal } : {}) }));
      if (!e.fatal && r) this.send(ws, r);
      return;
    }
    r.last = Date.now();
    await this.after(r);
  }

  async hello(ws, r, msg) {
    const id = typeof msg.player === "string" && ID.test(msg.player) ? msg.player : "";
    const name = String(msg.name || "").trim().replace(/\s+/g, " ").slice(0, 20);
    if (!id || !name) throw new Stop("Choose a name first.", "name");
    if (this.env.DB && await nameTaken(this.env.DB, name, id)) throw new Stop("That name is kept with someone else's PIN. Choose another.", "name");
    const pins = this.env.DB ? (await withPins(this.env.DB, [{ player: id }]))[0].pins || null : null;
    r = await this.load();                                  // someone else may have sat down while we checked the name
    let seat = r ? r.seats.find((s) => s.id === id) : null;
    // signed in to a kept name part-way: the same person carries on under their new id
    if (r && !seat && typeof msg.was === "string" && msg.was) { seat = r.seats.find((s) => s.id === msg.was); if (seat) seat.id = id; }
    if (!r) {
      if (!msg.create) throw new Stop("There's no game with that code. It may have finished a while ago.", "none");
      const c = msg.create, colour = c.colour === "w" || c.colour === "b" ? c.colour : Math.random() < 0.5 ? "w" : "b";
      r = this.r = { seats: [{ id, name, pins }], colour, time: Object.hasOwn(TIMES, c.time) ? c.time : "none", g: null, score: [0, 0], n: 0 };
    } else if (!seat) {
      if (msg.create) throw new Stop("That code is in use.", "taken");
      if (r.seats.length < 2) { r.seats.push({ id, name, pins }); r.g = newGame(r.colour === "w" ? 0 : 1, TIMES[r.time]); r.n = 1; }
    } else { seat.name = name; seat.pins = pins; }
    ws.serializeAttachment({ player: id });
    return r;
  }

  handle(r, seat, msg) {
    const g = r.g, now = Date.now(), board = this.board(g), was = g.end;
    if (msg.type === "move") { if (msg.at === g.moves.length) move(g, board, seat, String(msg.move || ""), TIMES[r.time], now); }
    else if (msg.type === "resign") { if (!g.end && !flag(g, board, now)) stop(g, now, { win: 1 - seat, how: "resign" }); }
    else if (msg.type === "abort") { if (!g.end && g.moves.length < 2) stop(g, now, { win: null, how: "abort" }); }
    else if (msg.type === "draw") { if (!g.end && !flag(g, board, now)) { if (g.draw === 1 - seat) stop(g, now, { win: null, how: "agreed" }); else g.draw = seat; } }
    else if (msg.type === "nodraw") { if (g.draw === 1 - seat) g.draw = null; }
    else if (msg.type === "rematch" && g.end) { g.again[seat] = true; if (g.again[0] && g.again[1]) { r.g = newGame(1 - g.white, TIMES[r.time]); r.n++; } }
    if (!was) this.tally(r, g);
  }
  tally(r, g) { if (g.end && g.end.how !== "abort") { if (g.end.win == null) { r.score[0] += 0.5; r.score[1] += 0.5; } else r.score[g.end.win]++; } }

  // Save, tell everyone, and wake up when a clock would run out (or, much later, to clear an abandoned room)
  async after(r) {
    if (!r) return;
    const now = Date.now(), g = r.g;
    await this.ctx.storage.put("room", r);
    await this.ctx.storage.setAlarm(g && g.since && !g.end ? now + clocks(g, now)[turnSeat(g)] + 40 : (r.last || now) + KEEP);
    for (const s of this.ctx.getWebSockets()) this.send(s, r);
  }
  async alarm() {
    const r = await this.load(), now = Date.now();
    if (!r) return;
    if (r.g && flag(r.g, this.board(r.g), now)) this.tally(r, r.g);
    else if (now - (r.last || 0) >= KEEP - 60000) { for (const s of this.ctx.getWebSockets()) try { s.close(1000); } catch {} await this.ctx.storage.deleteAll(); this.r = null; return; }
    await this.after(r);
  }
  async webSocketClose(ws, code) { try { ws.close(code); } catch {} await this.gone(ws); }
  async webSocketError(ws) { await this.gone(ws); }
  async gone(ws) { const r = await this.load(); if (r) for (const s of this.ctx.getWebSockets()) if (s !== ws) this.send(s, r); }

  send(ws, r) {
    if (ws.readyState !== 1 || !this.who(ws)) return;
    const here = new Set(this.ctx.getWebSockets().filter((s) => s.readyState === 1).map((s) => this.who(s)).filter(Boolean)), g = r.g;
    const me = r.seats.findIndex((s) => s.id === this.who(ws));
    const out = { type: "room", me, time: r.time, n: r.n, score: r.score, seats: r.seats.map((s) => ({ name: s.name, pins: s.pins || null, on: here.has(s.id) })) };
    if (g) out.game = { white: g.white, moves: g.moves, end: g.end, draw: g.draw, again: g.again, left: clocks(g, Date.now()), ticking: !!g.since && !g.end };
    try { ws.send(JSON.stringify(out)); } catch {}
  }
}
