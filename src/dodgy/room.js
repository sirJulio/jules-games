// Heaps Dodgy Can't: online boardrooms. One Durable Object per room code; it runs the rules (engine.js) and the bots (bots.js).
// GET /api/dodgy/<code>/ws → WebSocket. Every message out is one player's own view, so nobody's phone holds secrets.
//
// In:  {type:"hello",player,name} then {type:"seats",n} {type:"start"} {type:"again"} {type:"kick",i} {type:"act",a:{do:…}} {type:"ping"}
// Out: {type:"room",…} (lobby and who's here) with .game = view(g, seat) once it has started, or {type:"error",text}
import { newGame, act, next, pending, isAuto, view, RULES } from "./engine.js";
import { decide, chatter } from "./bots.js";
import { BOTS, LINES, PLACARDS } from "./words.js";
import { nameTaken } from "../players.js";
import { award, withPins } from "../badges.js";
import { earned } from "./badges.js";

const CODE = /^[a-z]{4}$/;
const DAY = 86400000;
const MAX_WATCHERS = 30;
const AWAY = 25000;                 // a bot covers for someone who has been gone this long
const REVEAL = 4500;                // how long a vote result stays up
const TIMES = { roles: 45, pick: 75, vote: 60, movers: 60, chair: 60, explain: 60, spend: 60, announce: 45, spill: 60, agm: 90, runoff: 75 };   // seconds, only with 2+ people

export async function dodgyRoute(req, env, url) {
  const m = url.pathname.match(/^\/api\/dodgy\/([^/]+)\/ws$/);
  if (!m) return null;
  const code = m[1].toLowerCase();
  if (!CODE.test(code)) return new Response("Bad room code", { status: 400 });
  return env.BOARDROOMS.get(env.BOARDROOMS.idFromName(code)).fetch(req);
}

export class BoardRoom {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }

  async load() {
    if (!this.r) this.r = (await this.ctx.storage.get("room")) || { people: [], seats: 5, game: null, ids: [], botAt: 0, phaseKey: "", deadline: 0, chatAt: 0, seenFeed: 0 };
    if (this.r.game && this.r.game.rules !== RULES) { this.r.game = null; this.r.ids = []; }   // saved under older rules: back to the lobby
    return this.r;
  }

  async fetch(req) {
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    if (this.ctx.getWebSockets().length >= MAX_WATCHERS) return new Response("Room is full", { status: 503 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  here() { return new Set(this.ctx.getWebSockets().filter((s) => s.readyState === 1).map((s) => (s.deserializeAttachment() || {}).player).filter(Boolean)); }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 2000) return;
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "ping") { ws.send('{"type":"pong"}'); return; }
    const r = await this.load();
    try {
      if (msg.type === "hello") await this.hello(ws, r, msg);
      else {
        const id = (ws.deserializeAttachment() || {}).player;
        if (!id) return;
        this.handle(r, id, msg);
      }
    } catch (e) { ws.send(JSON.stringify({ type: "error", text: e.message })); this.send(ws, r); return; }
    await this.after(r);
  }

  async hello(ws, r, msg) {
    const id = typeof msg.player === "string" ? msg.player.slice(0, 64) : "";
    const name = String(msg.name || "").trim().replace(/\s+/g, " ").slice(0, 20);
    if (!id || !name) throw new Error("Choose a name first.");
    if (this.env.DB && await nameTaken(this.env.DB, name, id)) throw new Error("That name is kept with someone else's PIN. Choose another.");
    ws.serializeAttachment({ player: id });
    const p = r.people.find((x) => x.id === id);
    const free = (n) => !r.people.some((x) => x.id !== id && x.name.toLowerCase() === n.toLowerCase());
    let nm = name; for (let k = 2; !free(nm); k++) nm = name.slice(0, 17) + " " + k;
    const pins = this.env.DB ? (await withPins(this.env.DB, [{ player: id }]))[0].pins : null;
    if (p) p.pins = pins;
    if (p) { p.goneAt = 0; if (!r.game || r.game.phase === "over") p.name = nm; }
    else if (r.people.length < MAX_WATCHERS) r.people.push({ id, name: nm, goneAt: 0, pins });
  }

  host(r) { const on = this.here(); return (r.people.find((p) => on.has(p.id)) || r.people[0] || {}).id; }

  handle(r, id, msg) {
    const g = r.game, playing = g && g.phase !== "over";
    if (msg.type === "act") {
      if (!g) throw new Error("The meeting hasn't started.");
      const seat = r.ids.indexOf(id);
      if (seat < 0) throw new Error("You're watching this one.");
      const talk = msg.a && (msg.a.do === "say" || msg.a.do === "placard");
      if (talk) {
        this.talked ||= {};
        if (Date.now() - (this.talked[id] || 0) < 1200) throw new Error("One at a time, please.");
        this.talked[id] = Date.now();
      }
      act(g, seat, msg.a || {});
      return;
    }
    if (id !== this.host(r)) throw new Error("Only the host can do that.");
    if (playing) throw new Error("There's a meeting on.");
    if (msg.type === "seats") { const n = Math.round(+msg.n); if (n >= 5 && n <= 10) r.seats = n; }
    else if (msg.type === "kick") { if (msg.i > 0 || r.people[0]?.id !== id) { const p = r.people[msg.i]; if (p && p.id !== id) this.remove(r, p.id, true); } }
    else if (msg.type === "start") this.start(r);
    else if (msg.type === "again") { r.game = null; r.ids = []; r.phaseKey = ""; r.deadline = 0; }
  }

  remove(r, id, shut) {
    r.people = r.people.filter((p) => p.id !== id);
    if (shut) for (const s of this.ctx.getWebSockets()) if ((s.deserializeAttachment() || {}).player === id) { try { s.close(4001, "Removed by the host"); } catch {} }
  }

  start(r) {
    const on = this.here(), people = r.people.filter((p) => on.has(p.id)).slice(0, 10), n = Math.max(r.seats, people.length, 5);
    const taken = new Set(people.map((p) => p.name.toLowerCase())), names = BOTS.filter((b) => !taken.has(b.toLowerCase())).sort(() => Math.random() - 0.5);
    const list = people.map((p) => ({ id: p.id, name: p.name }));
    while (list.length < n) list.push({ id: null, name: names.pop() || "Temp " + list.length, bot: true });
    list.sort(() => Math.random() - 0.5);
    r.game = newGame(list); r.ids = list.map((p) => p.id); r.badged = null; r.phaseKey = ""; r.seenFeed = r.game.feedN; r.chatAt = 0; r.botAt = 0;
  }

  // Once per game: hand out badges, and remember which were new so each player's page can say so.
  // Rooms saved before badges existed have no r.badged, so a game that was already over gets them too.
  async badges(r) {
    r.badged = {};
    const list = earned(r.game);
    await Promise.all(r.ids.map(async (id, i) => {
      if (!id || !list[i].length) return;
      try { r.badged[id] = await award(this.env, id, list[i]); } catch (e) { console.error("badges", e); }
    }));
  }

  // Seats a bot should act for: real bots, plus people who've been gone a while
  covered(r) {
    const on = this.here(), now = Date.now();
    return r.ids.map((id) => { if (!id) return true; if (on.has(id)) return false; const p = r.people.find((x) => x.id === id); return !p || (p.goneAt && now - p.goneAt > AWAY); });
  }

  // Save, tell everyone, and set the next alarm
  async after(r) {
    const g = r.game, now = Date.now(), on = this.here();
    for (const p of r.people) { if (on.has(p.id)) p.goneAt = 0; else p.goneAt ||= now; }
    if (!g || g.phase === "over") r.people = r.people.filter((p) => !p.goneAt || now - p.goneAt < 60000);
    if (g && g.phase === "over" && !r.badged) await this.badges(r);
    const playing = g && g.phase !== "over", humans = r.ids.filter((id) => id && on.has(id)).length;
    let at = now + DAY;                                    // nobody here: tidy up in a day
    if (playing && humans) {
      const key = g.phase + ":" + g.meeting + ":" + g.chair;
      if (key !== r.phaseKey) {
        r.phaseKey = key;
        r.timeFrom = now; r.botAt = 0;
        if (isAuto(g)) r.nextAt = now + REVEAL;
      }
      r.deadline = !isAuto(g) && humans > 1 && TIMES[g.phase] ? r.timeFrom + TIMES[g.phase] * 1000 : 0;
      if (isAuto(g)) at = r.nextAt;
      else {
        const cov = this.covered(r), who = pending(g);
        if (who.some((i) => cov[i])) { r.botAt ||= now + 1300 + Math.random() * 1500; at = r.botAt; }
        else r.botAt = 0;
        if (r.deadline) at = Math.min(at, r.deadline);
        for (const i of who) { const p = r.people.find((x) => x.id === r.ids[i]); if (p && p.goneAt && !cov[i]) at = Math.min(at, p.goneAt + AWAY + 100); }
      }
      if (r.seenFeed < g.feedN && !r.chatAt) r.chatAt = now + 1500 + Math.random() * 2500;
      if (r.chatAt) at = Math.min(at, r.chatAt);
    } else { r.deadline = 0; r.phaseKey = ""; r.botAt = 0; r.chatAt = 0; }
    await this.ctx.storage.put("room", r);
    await this.ctx.storage.setAlarm(Math.max(at, now + 50));
    for (const s of this.ctx.getWebSockets()) this.send(s, r);
  }

  async alarm() {
    const r = await this.load(), g = r.game, now = Date.now(), on = this.here();
    if (!on.size) {
      if (r.people.some((p) => p.goneAt && now - p.goneAt < DAY - 60000)) { await this.ctx.storage.setAlarm(now + DAY); return; }
      await this.ctx.storage.deleteAll(); this.r = null; return;
    }
    if (g && g.phase !== "over") {
      if (isAuto(g)) { if (now >= r.nextAt - 20) next(g); }
      else {
        const cov = this.covered(r), late = r.deadline && now >= r.deadline - 20, who = pending(g).filter((i) => cov[i] || late);
        if (who.length && (late || (r.botAt && now >= r.botAt - 20))) {
          // secret votes go in together; everything else happens one at a time so people can follow it
          const batch = late || ["roles", "vote", "spill", "agm", "runoff", "movers"].includes(g.phase) ? who : who.slice(0, 1), phase = g.phase;
          for (const i of batch) if (g.phase === phase && pending(g).includes(i)) act(g, i, decide(view(g, i)));
          r.botAt = 0;
        }
      }
      if (g.phase !== "over" && r.chatAt && now >= r.chatAt - 20) this.banter(r);
    }
    await this.after(r);
  }

  // Bots chip in after something happens, and usually answer when they're named
  banter(r) {
    const g = r.game, fresh = g.feed.filter((f) => f.n > r.seenFeed);
    r.seenFeed = g.feedN; r.chatAt = 0;
    const named = fresh.filter((f) => f.t === "say" && r.ids[f.seat] && f.target != null && !r.ids[f.target] && !g.seats[f.target].out).pop();
    const bots = g.seats.map((s, i) => i).filter((i) => !r.ids[i]), up = bots.filter((i) => !g.seats[i].out), sacked = bots.filter((i) => g.seats[i].out);
    const passed = fresh.some((f) => f.t === "claim" || (f.t === "news" && f.tone));
    let who = null, trigger = null;
    if (named && Math.random() < 0.8) { who = named.target; trigger = named; }
    else if (passed && Math.random() < 0.45 && up.length) who = up[Math.floor(Math.random() * up.length)];
    if (who != null) { const a = chatter(view(g, who), trigger); if (a) act(g, who, a); }
    if (passed) for (const i of sacked) if (Math.random() < 0.6) { const a = chatter(view(g, i), null); if (a) act(g, i, a); }
    r.seenFeed = g.feedN;                                    // don't let bots set each other off
  }

  async webSocketClose(ws, code) { try { ws.close(code); } catch {} await this.after(await this.load()); }
  async webSocketError() { await this.after(await this.load()); }

  send(ws, r) {
    const id = (ws.deserializeAttachment() || {}).player;
    if (!id || ws.readyState !== 1) return;
    const on = this.here(), g = r.game, host = this.host(r);
    const out = { type: "room", seats: r.seats, host: id === host, you: r.people.findIndex((p) => p.id === id),
      people: r.people.map((p) => ({ name: p.name, on: on.has(p.id), host: p.id === host, ...(p.pins ? { pins: p.pins } : {}) })), lines: LINES, placards: PLACARDS };
    if (g) {
      out.game = view(g, r.ids.indexOf(id));
      out.game.away = r.ids.map((x) => !!x && !on.has(x));
      out.game.pins = r.ids.map((x) => (x && r.people.find((p) => p.id === x)?.pins) || null);
      if (g.phase === "over" && r.badged?.[id]?.length) out.badges = r.badged[id];
      if (r.deadline) out.left = Math.max(0, r.deadline - Date.now());
    }
    try { ws.send(JSON.stringify(out)); } catch {}
  }
}
