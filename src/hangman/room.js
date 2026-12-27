// Hangman online: one Durable Object per room code, holding the whole game. Pages are only sent what their own seat may see
// (view() in engine.js), so the hidden word never reaches the browser of someone still guessing it.
//
// GET /api/hangman/<code>/ws → WebSocket
// In:  {type:"hello",player,name,create?:{mode,bot},was?} {type:"bot",level} {type:"word",word,hint} {type:"guess",letter}
//      {type:"next"} {type:"mode",mode} {type:"cover"} {type:"ping"}
// Out: {type:"room",…} {type:"idea",word} {type:"error",text,fatal?:"none"|"full"|"taken"|"name"}
import { newGame, startRound, setWord, guess, view, status } from "./engine.js";
import { decide, delay, LEVELS } from "./bot.js";
import { WORDS } from "./words.js";
import { earned } from "./badges.js";
import { nameTaken } from "../players.js";
import { award, withPins } from "../badges.js";

const CODE = /^[a-z]{4}$/, KEEP = 14 * 86400000, AWAY = 20000, BOT = "Doodlebot";

export async function hangmanRoute(req, env, url) {
  const m = url.pathname.match(/^\/api\/hangman\/([^/]+)\/ws$/);
  if (!m) return null;
  const code = m[1].toLowerCase();
  if (!CODE.test(code)) return new Response("Bad room code", { status: 400 });
  return env.HANGMAN.get(env.HANGMAN.idFromName(code)).fetch(req);
}

class Stop extends Error { constructor(text, fatal) { super(text); this.fatal = fatal; } }

export class HangRoom {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
  async load() { return (this.r ||= (await this.ctx.storage.get("room")) || null); }

  async fetch(req) {
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    if (this.ctx.getWebSockets().length >= 12) return new Response("Room is full", { status: 503 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  who(ws) { return (ws.deserializeAttachment() || {}).player; }
  here() { return new Set(this.ctx.getWebSockets().filter((s) => s.readyState === 1).map((s) => this.who(s)).filter(Boolean)); }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 1000) return;
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "ping") { ws.send('{"type":"pong"}'); return; }
    let r = await this.load();
    try {
      if (msg.type === "hello") r = await this.hello(ws, r, msg);
      else {
        const seat = r ? r.seats.findIndex((s) => s.id && s.id === this.who(ws)) : -1;
        if (seat < 0) return;
        if (msg.type === "idea") { ws.send(JSON.stringify({ type: "idea", word: this.pick(r) })); return; }
        this.handle(r, seat, msg);
      }
    } catch (e) { ws.send(JSON.stringify({ type: "error", text: e.message, ...(e.fatal ? { fatal: e.fatal } : {}) })); return; }
    await this.after(r);
  }

  async hello(ws, r, msg) {
    const id = typeof msg.player === "string" && /^[A-Za-z0-9-]{8,64}$/.test(msg.player) ? msg.player : "";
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
      const c = msg.create, bot = Object.hasOwn(LEVELS, c.bot) ? c.bot : null;
      r = this.r = { seats: [{ id, name, pins }], g: newGame(c.mode), used: [], botAt: 0, badged: null };
      if (bot) this.seatBot(r, bot);
    } else if (!seat) {
      if (msg.create) throw new Stop("That code is in use.", "taken");
      if (r.seats.length >= 2) throw new Stop("This game already has two players.", "full");
      r.seats.push({ id, name, pins });
      this.deal(r);
    } else { seat.name = name; seat.pins = pins; }
    ws.serializeAttachment({ player: id });
    return r;
  }

  seatBot(r, level) { r.seats.push({ id: null, bot: level, name: BOT }); this.deal(r); }
  pick(r) {
    const fresh = WORDS.filter((w) => !r.used.includes(w)), w = fresh[Math.floor(Math.random() * fresh.length)];
    r.used.push(w); if (r.used.length > 300) r.used.shift();
    return w;
  }
  deal(r) { startRound(r.g, Date.now(), () => this.pick(r)); r.botAt = 0; r.badged = null; }

  handle(r, seat, msg) {
    const g = r.g, now = Date.now(), them = r.seats[1 - seat];
    if (msg.type === "bot") { if (!them) this.seatBot(r, Object.hasOwn(LEVELS, msg.level) ? msg.level : "medium"); return; }
    if (!them) return;
    if (msg.type === "word") setWord(g, seat, msg.word, msg.hint, now);
    else if (msg.type === "guess") guess(g, seat, String(msg.letter || "").toUpperCase(), now);
    else if (msg.type === "cover") { if (them.id && this.away(them)) them.cover = true; }
    else if (g.phase === "result" && !g.ready[seat]) {
      if (msg.type === "mode" && g.winner != null) g.mode = msg.mode === "swap" ? "swap" : "same";   // between matches only
      if (msg.type === "next" || msg.type === "mode") g.ready[seat] = true;
    }
  }

  away(s) { return !!s.id && !!s.goneAt && Date.now() - s.goneAt >= AWAY - 100; }
  level(s) { return s.bot || (s.cover ? "medium" : null); }

  // Which seats the bot still has something to do for
  botJobs(r) {
    const g = r.g;
    return r.seats.map((s, i) => i).filter((i) => this.level(r.seats[i]) &&
      (g.phase === "words" ? !g.boards[1 - i] : g.phase === "play" ? !status(g.boards[i]) : !g.ready[i]));
  }

  // Tidy up after any change: let the bot say it's ready, start the next round, hand out badges, save, tell everyone, set the alarm
  async after(r) {
    if (!r) return;
    const now = Date.now(), on = this.here(), g = r.g;
    for (const s of r.seats) if (s.id) { if (on.has(s.id)) { s.goneAt = 0; s.cover = false; } else s.goneAt ||= now; }
    if (r.seats.length === 2) {
      if (g.phase === "result") {
        r.badged ||= {};
        for (const [i, s] of r.seats.entries()) if (s.id && !s.cover && !r.badged[g.round + s.id]) {
          r.badged[g.round + s.id] = [];                     // set first, so nothing can award it twice
          try { r.badged[g.round + s.id] = await award(this.env, s.id, earned(g, i, r.seats[1 - i].bot || "")); } catch (e) { console.error("badges", e); }
        }
        r.seats.forEach((s, i) => { if (this.level(s)) g.ready[i] = true; });
        if (g.ready[0] && g.ready[1]) this.deal(r);
      }
    }
    let at = now + KEEP;
    if (on.size && r.seats.length === 2) {
      const jobs = this.botJobs(r);
      if (jobs.length) {
        if (!r.botAt) {
          const s = r.seats[jobs[0]], alone = g.phase === "play" && !!status(g.boards[1 - jobs[0]]);
          // no need to make someone who has finished sit through the bot thinking
          r.botAt = Math.max(now, g.startAt || 0) + (alone ? 550 : delay(this.level(s)));
        }
        at = r.botAt;
      } else r.botAt = 0;
      for (const s of r.seats) if (s.id && s.goneAt && !s.cover && s.goneAt + AWAY > now) at = Math.min(at, s.goneAt + AWAY + 50);
    } else r.botAt = 0;
    await this.ctx.storage.put("room", r);
    await this.ctx.storage.setAlarm(Math.max(at, now + 30));
    for (const s of this.ctx.getWebSockets()) this.send(s, r);
  }

  async alarm() {
    const r = await this.load(), now = Date.now();
    if (!r) return;
    if (!this.here().size) {
      const last = Math.max(0, ...r.seats.map((s) => s.goneAt || 0));
      if (now - last >= KEEP - 60000) { await this.ctx.storage.deleteAll(); this.r = null; return; }
      await this.ctx.storage.setAlarm(last + KEEP); return;
    }
    if (r.botAt && now >= r.botAt - 20) {
      const g = r.g, i = this.botJobs(r)[0];
      r.botAt = 0;
      if (i != null && g.phase === "words") setWord(g, i, this.pick(r), "", now);
      else if (i != null && g.phase === "play") { const { me } = view(g, i, now); guess(g, i, decide(me.mask, me.guessed, this.level(r.seats[i])), now); }
    }
    await this.after(r);
  }

  async webSocketClose(ws, code) { try { ws.close(code); } catch {} await this.after(await this.load()); }
  async webSocketError() { await this.after(await this.load()); }

  send(ws, r) {
    const i = r.seats.findIndex((s) => s.id && s.id === this.who(ws));
    if (i < 0 || ws.readyState !== 1) return;
    const on = this.here(), them = r.seats[1 - i], g = r.g;
    const out = { type: "room", mode: g.mode, me: { name: r.seats[i].name, pins: r.seats[i].pins || null } };
    if (them) {
      out.them = { name: them.name, bot: them.bot || null, pins: them.pins || null, on: !them.id || on.has(them.id), cover: !!them.cover, away: this.away(them) };
      out.game = view(g, i, Date.now());
      const b = r.badged?.[g.round + r.seats[i].id];
      if (g.phase === "result" && b?.length) out.badges = b;
    }
    try { ws.send(JSON.stringify(out)); } catch {}
  }
}
