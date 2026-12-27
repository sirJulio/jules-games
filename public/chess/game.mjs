// Julio's Chess, the page. Games against the regulars run entirely here (and are kept on this device); games against
// people are run by the server (src/chess/room.js), and this draws what it sends and sends back moves.
import { Game } from "./engine.mjs";
import { BOTS, botById } from "./bots.mjs";
import { accuracy, chance, judge, turningPoint } from "./review.mjs";
import { bookLength, openingName } from "./openings.mjs";
import { pieceSvg, botFace } from "./art.mjs";

const $ = (s, el = document) => el.querySelector(s), app = $("#app"), P = window.JGPlayer;
const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem("chess." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { v == null ? localStorage.removeItem("chess." + k) : localStorage.setItem("chess." + k, JSON.stringify(v)); } catch {} },
};
const TIMES = [["none", "No clock"], ["blitz", "3 min + 2 s"], ["quick", "5 min + 3 s"], ["rapid", "10 min"], ["long", "15 min + 10 s"]];
const COLOURS = [["r", "Either"], ["w", "White"], ["b", "Black"]];
const NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" }, WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const other = (c) => (c === "w" ? "b" : "w"), said = (c) => (c === "w" ? "White" : "Black");

let time = store.get("time", "none"), colour = store.get("colour", "r"), pal = botById(store.get("pal", "biscuit")).id;
// The game on the table. kind: "bot" or "online". me: "w", "b", or null when watching. end: null or { win: "w" | "b" | null, how }
let T = null;
let view = null, sel = null, flip = false, asking = null, look = null, confirming = "";     // view: how many moves in we're looking at, or null for now

P.mount($("#playerChip"));
$("#rulesBtn").onclick = () => $("#rules").showModal();

let toastT;
function toast(t) { const el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), 3500); }
function announce(t) { const el = $("#say"); if (el.textContent !== t) el.textContent = t; }

// ---------- Sound: wooden knocks made on the spot
let sound = store.get("sound", true), ac = null;
const soundBtn = $("#soundBtn");
soundBtn.setAttribute("aria-pressed", sound);
soundBtn.onclick = () => { sound = !sound; store.set("sound", sound); soundBtn.setAttribute("aria-pressed", sound); if (sound) knock("move"); };
function knock(kind) {
  if (!sound) return;
  try {
    ac ||= new AudioContext(); if (ac.state === "suspended") ac.resume();
    const hit = (at, hz, len, vol, type = "triangle") => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(hz * 0.55, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len); };
    if (kind === "move") hit(0, 260, 0.09, 0.35);
    else if (kind === "take") { hit(0, 330, 0.07, 0.4); hit(0.06, 190, 0.12, 0.4); }
    else if (kind === "check") { hit(0, 260, 0.09, 0.35); hit(0.08, 620, 0.16, 0.16, "sine"); }
    else if (kind === "won") [392, 494, 587, 784].forEach((f, i) => hit(i * 0.11, f * 1.3, 0.3, 0.18, "sine"));
    else if (kind === "over") [330, 262].forEach((f, i) => hit(i * 0.17, f, 0.35, 0.2, "sine"));
  } catch {}
}

// ---------- The bots think in the background
let worker = null, job = 0;
const waiting = new Map();
function think(msg, cb) {
  if (!worker) {
    worker = new Worker(new URL("./thinker.mjs", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => { const f = waiting.get(data.id); if (f) { if (data.move !== undefined || data.done) waiting.delete(data.id); f(data); } };
    worker.onerror = () => { toast("The bot got stuck. Reload the page to carry on."); };
  }
  const id = ++job; waiting.set(id, cb); worker.postMessage({ id, ...msg }); return id;
}
function hush() { if (worker && waiting.size) { worker.terminate(); worker = null; } waiting.clear(); }

// ---------- Playing a regular
const saveBot = () => store.set("bot", { bot: T.bot, me: T.me, moves: T.g.log.map((x) => x.uci), end: T.end, helped: T.helped, on: T.on });
function startBot(id, col) { sit({ kind: "bot", bot: id, me: col === "r" ? (Math.random() < 0.5 ? "w" : "b") : col, g: new Game(), end: null, helped: false }); saveBot(); draw(); botTurn(); }
function resumeBot() { const s = store.get("bot"); if (!s) return home(); try { sit({ kind: "bot", bot: botById(s.bot).id, me: s.me, g: Game.from(s.moves), end: s.end, helped: s.helped, on: s.on }); } catch { store.set("bot", null); return home(); } draw(); botTurn(); }
function botTurn() {
  if (T?.kind !== "bot" || T.end || T.g.turn === T.me || T.thinking) return;
  const table = T, at = T.g.log.length, began = performance.now();
  T.thinking = true;
  think({ kind: "bot", moves: T.g.log.map((x) => x.uci), bot: T.bot }, ({ move }) => setTimeout(() => {
    if (T !== table || T.g.log.length !== at || T.end) return;
    T.thinking = false; made(T.g.play(move));
  }, Math.max(0, 500 + Math.random() * 500 - (performance.now() - began))));
}
function takeBack() {
  if (!T.g.log.length) return;
  hush(); T.thinking = false; T.helped = true; T.end = T.on = null; look = null;
  do T.g.back(); while (T.g.log.length && T.g.turn !== T.me);
  view = sel = T.hint = null; saveBot(); draw(); botTurn();
}

// After any move on the table: sound, and see whether that's the game
function made(e) {
  if (!e) return;
  view = null; sel = null; T.hint = null; confirming = "";
  knock(e.check ? "check" : e.captured ? "take" : "move");
  announce(`${T.me && T.g.turn === T.me ? "They play" : "You play"} ${speak(e)}`);
  if (T.kind === "bot") {
    const o = T.g.over(); if (o) ended({ win: o.winner, how: o.how });
    saveBot(); draw(); botTurn();
  } else draw();
}
const speak = (e) => e.castle ? "castles" + (e.check ? ", check" : "") : `${NAMES[e.piece]} ${e.captured ? "takes " + NAMES[e.captured] + " on " : "to "}${e.to}${e.promo ? ", becomes a " + NAMES[e.promo] : ""}${e.san.endsWith("#") ? ", checkmate" : e.check ? ", check" : ""}`;
function ended(end) {
  T.end = end; T.on = new Date().toLocaleDateString("en-CA").replaceAll("-", "."); sel = null; T.hint = null; asking = null;
  if (end.how === "abort") return;
  const won = !!T.me && end.win === T.me; setTimeout(() => knock(won ? "won" : "over"), 250);
  if (T.me) {
    const mine = T.g.log.filter((_, i) => (i % 2 ? "b" : "w") === T.me), last = T.g.log.at(-1);
    JGBadges.finish("chess", { won, bot: T.bot || null, helped: !!T.helped, how: end.how, moves: T.g.log.length, mateBy: last ? last.promo || last.piece : null, under: mine.some((e) => e.promo && e.promo !== "q") });
  }
}

// ---------- Playing a person
let ws = null, code = "", create = null, tries = 0, lastId = P.id(), was = "";
P.onChange((p) => { if (p.id !== lastId) { was = lastId; lastId = p.id; } if (code && p.name) hello(); });   // signing in to a kept name carries the seat along
const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(5)), (n) => "bcdfghjkmnpqrstvwxz"[n % 19]).join("");
const link = () => location.origin + location.pathname + "?game=" + code.toUpperCase();
async function enter(c, make) {
  if (!(await P.ensure({ help: "Shown to whoever you're playing." }))) { home(); return; }
  hush(); T = null; code = c; create = make || null; tries = 0;
  history.replaceState(null, "", "?game=" + c.toUpperCase());
  app.innerHTML = `<div class="lobby card"><p class="note">Setting up the board…</p></div>`;
  connect();
}
function leave(why) { const s = ws; ws = null; if (s) s.close(); code = ""; create = null; T = null; hush(); history.replaceState(null, "", location.pathname); home(why); }
function hello() { send({ type: "hello", player: P.id(), name: P.name(), ...(create ? { create } : {}), ...(was ? { was } : {}) }); }
function connect() {
  const old = ws; ws = null; if (old) try { old.close(); } catch {}
  const s = ws = new WebSocket(`${location.protocol === "http:" ? "ws" : "wss"}://${location.host}/api/chess/${code}/ws`);
  s.onopen = () => { tries = 0; hello(); };
  s.onmessage = (e) => { if (s === ws) got(JSON.parse(e.data)); };
  s.onclose = () => { if (s !== ws) return; if (tries++ > 0) toast("Lost the connection. Trying again…"); setTimeout(() => { if (s === ws && code) connect(); }, Math.min(8000, 400 * 2 ** tries)); };
}
function send(m) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } if (m.type !== "ping" && m.type !== "hello") toast("Reconnecting. Try that again in a second."); return false; }
setInterval(() => code && send({ type: "ping" }), 25000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && code && ws && ws.readyState > 1) connect(); });

async function got(m) {
  if (m.type === "error") {
    if (m.fatal === "taken") { code = newCode(); history.replaceState(null, "", "?game=" + code.toUpperCase()); connect(); }
    else if (m.fatal === "name") { if (await P.ask({ message: m.text })) hello(); else leave(); }
    else if (m.fatal) { store.set("rooms", store.get("rooms", []).filter((x) => x !== code)); leave(m.text); }
    else toast(m.text);
    return;
  }
  if (m.type !== "room") return;
  create = null; was = "";
  if (m.me >= 0) store.set("rooms", [code, ...store.get("rooms", []).filter((x) => x !== code)].slice(0, 12));
  if (!m.game) { lobby(m.time); return; }
  const g = m.game, seatOf = (i) => (i === g.white ? "w" : "b"), me = m.me >= 0 ? seatOf(m.me) : null;
  const same = T?.kind === "online" && T.code === code && T.n === m.n, first = !same;
  if (!same) sit({ kind: "online", code, n: m.n, me, g: new Game(), end: null });
  const white = g.white, side = (x) => ({ w: x[white], b: x[1 - white] });
  Object.assign(T, { me, time: m.time, seats: side(m.seats), score: side(m.score), draw: g.draw == null ? null : seatOf(g.draw), again: side(g.again), left: g.left && side(g.left), ticking: g.ticking, asOf: performance.now() });
  // line our board up with the server's
  const log = T.g.log; let k = 0; while (k < log.length && log[k].uci === g.moves[k]) k++;
  while (log.length > k) T.g.back();
  let last = null; for (const u of g.moves.slice(k)) last = T.g.play(u);
  if (first) last = null;
  if (last) made(last);
  if (g.end && !T.end) {
    const end = { win: g.end.win == null ? null : seatOf(g.end.win), how: g.end.how }, key = code + m.n;
    if (store.get("done", []).includes(key)) T.end = end; else { store.set("done", [key, ...store.get("done", [])].slice(0, 40)); ended(end); }
  }
  draw();
}

// ---------- Screens
const seg = (k, list, cur) => `<div class="seg">${list.map(([v, l]) => `<button type="button" data-k="${k}" data-v="${v}" aria-pressed="${v === cur}">${l}</button>`).join("")}</div>`;
let peeks = {};
function home(why) {
  document.title = "Julio's Chess · Games";
  const saved = store.get("bot"), rooms = store.get("rooms", []), b = botById(pal), typed = $("#codeIn")?.value || "";
  const list = [saved && !saved.end && `<li><button data-k="resume"><b>${botById(saved.bot).name}</b><span class="tagged ${(saved.moves.length % 2 ? "b" : "w") === saved.me ? "yours" : ""}">Carry on</span></button></li>`,
    ...rooms.filter((c) => peeks[c] && !peeks[c].gone).map((c) => { const p = peeks[c]; return `<li><button data-k="room" data-v="${c}"><b>${p.them ? esc(p.them) : "Waiting for someone to join"}</b><span class="tagged ${p.turn ? "yours" : ""}">${p.over ? "Finished" : p.turn ? "Your move" : p.them ? "Their move" : c.toUpperCase()}</span></button></li>`; })].filter(Boolean);
  app.innerHTML = `<div class="front">
    <div class="title"><h1>Julio's<br>Chess</h1><div class="pair" aria-hidden="true">${pieceSvg("wk")}${pieceSvg("bn")}</div></div>
    ${why ? `<p role="alert"><b>${esc(why)}</b></p>` : ""}
    ${list.length ? `<section class="card"><h2>Your games</h2><ul class="games">${list.join("")}</ul></section>` : ""}
    <div class="two">
      <section class="card"><h2>Play a friend</h2>
        <fieldset class="pick"><legend>Clock, each</legend>${seg("time", TIMES, time)}</fieldset>
        <fieldset class="pick"><legend>You play</legend>${seg("colour", COLOURS, colour)}</fieldset>
        <button class="btn go" data-k="friend">Get an invite link</button>
        <form class="code" data-k="join"><label>Been given a code?<input id="codeIn" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCDE" value="${esc(typed)}"></label><button class="btn">Join</button></form>
      </section>
      <section class="card"><h2>Play one of the regulars</h2>
        <div class="bots">${BOTS.map((x) => `<button type="button" class="bot" data-k="pal" data-v="${x.id}" aria-pressed="${x.id === pal}">${botFace(x.id)}<b>${x.name}</b><span>${x.tier}</span></button>`).join("")}</div>
        <p class="says">${b.name} the ${b.what.toLowerCase()}. ${b.says}</p>
        <fieldset class="pick"><legend>You play</legend>${seg("colour", COLOURS, colour)}</fieldset>
        <button class="btn go" data-k="bot">Play ${b.name}</button>
      </section>
    </div></div>`;
}
async function peekAll() {
  await Promise.all(store.get("rooms", []).map(async (c) => { try { const r = await fetch(`/api/chess/${c}/peek?player=${encodeURIComponent(P.id())}`); if (r.ok) peeks[c] = await r.json(); } catch {} }));
  if (!T && !code) redrawHome();
}
function redrawHome() { const a = document.activeElement, k = a?.dataset?.k, v = a?.dataset?.v, typing = a?.id === "codeIn"; home(); const el = typing ? $("#codeIn") : k && [...app.querySelectorAll("[data-k]")].find((x) => x.dataset.k === k && x.dataset.v === v); if (el) el.focus({ preventScroll: true }); }
function lobby(t) {
  T = null;
  app.innerHTML = `<div class="lobby card"><h2>Send this link to whoever you're playing</h2><p class="url">${esc(link())}</p>
    <div class="row"><button class="btn go" data-k="share">Send the link</button><button class="btn" data-k="leave">Back</button></div>
    <p class="note">Or tell them the code: <b>${code.toUpperCase()}</b>. ${TIMES.find(([k]) => k === t)?.[1] || ""}${t === "none" ? ", so take as long as you like. The game keeps for 60 days between moves." : " each."}</p><p class="note">The game starts by itself when they join. You can leave this page and find it again under Your games.</p></div>`;
}

// ---------- The table
function sit(table) { hush(); T = { thinking: false, hint: null, ...table }; view = sel = asking = look = null; confirming = ""; flip = T.me === "b"; }
const shown = () => { if (look?.instead && verdict(view)) return better(view); const n = T.g.log.length; if (view == null || view >= n) return T.g; return Game.from(T.g.log.slice(0, view).map((x) => x.uci)); };
const live = () => view == null || view >= T.g.log.length;
const myTurn = () => T.me && !T.end && live() && T.g.turn === T.me && !asking;
const ICON = { first: "M17 5l-7 7 7 7M7 5v14", prev: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7", last: "M7 5l7 7-7 7M17 5v14" };
const FILES = "abcdefgh";
let spots = [], men = [];

function table() {
  app.innerHTML = `<div class="table"><div class="play"><div class="who" id="top"></div>
    <div class="boardwrap"><div class="evalbar" id="evalbar" hidden><i></i></div><div class="board" id="board"><div class="squares" role="group" aria-label="Chess board"></div><div class="men"></div><svg class="arrow" viewBox="0 0 8 8" aria-hidden="true"></svg></div></div>
    <div class="who" id="bottom"></div></div><div class="side" id="side"></div></div>`;
  const box = $(".squares"); spots = []; men = []; panels = {};
  for (let i = 0; i < 64; i++) { const b = document.createElement("button"); b.type = "button"; box.append(b); spots.push(b); }
  touch($("#board"));
}
const at = (i) => (flip ? FILES[7 - (i % 8)] + (1 + (i >> 3)) : FILES[i % 8] + (8 - (i >> 3)));
const spot = (s) => { const f = FILES.indexOf(s[0]), r = +s[1] - 1; return flip ? [7 - f, r] : [f, 7 - r]; };
const put = (el, s) => { const [x, y] = spot(s); el.style.transform = `translate(${x * 100}%,${y * 100}%)`; };

let panels = {};
function panel(id, html) { if (panels[id] === html) return; panels[id] = html; const el = $("#" + id), a = document.activeElement, k = el.contains(a) && a.dataset.k, v = a?.dataset?.v; el.innerHTML = html; if (k) [...el.querySelectorAll("[data-k]")].find((x) => x.dataset.k === k && x.dataset.v === v)?.focus({ preventScroll: true }); }

function draw() {
  if (!T) return;
  if (!$(".table")) table();
  const g = shown(), now = live(), last = g.log.at(-1), pcs = g.pieces(), can = sel && myTurn() ? T.g.legal().filter((m) => m.startsWith(sel)).map((m) => m.slice(2, 4)) : [];
  const king = g.inCheck() && Object.keys(pcs).find((s) => pcs[s] === g.turn + "k");
  $("#board").classList.toggle("can", !!myTurn());
  spots.forEach((b, i) => {
    const s = at(i), dark = (FILES.indexOf(s[0]) + +s[1]) % 2 === 1, p = pcs[s], take = can.includes(s) && (p || (T.g.at(sel)?.[1] === "p" && s[0] !== sel[0]));
    b.className = `sq${dark ? " dk" : ""}${last && (last.from === s || last.to === s) ? " last" : ""}${sel === s ? " sel" : ""}${s === king ? " chk" : ""}${can.includes(s) ? " can" : ""}${take ? " cap" : ""}`;
    b.dataset.s = s;
    b.setAttribute("aria-label", `${s}${p ? `, ${said(p[0]).toLowerCase()} ${NAMES[p[1]]}` : ""}${can.includes(s) ? ", can move here" : ""}`);
    const label = (i % 8 === 0 ? `<i class="r">${s[1]}</i>` : "") + (i > 55 ? `<i class="f">${s[0]}</i>` : "");
    if (b.innerHTML !== label) b.innerHTML = label;
  });
  arrange(pcs, last);
  arrow(g, last);
  const down = flip ? "b" : "w";
  panel("top", person(other(down), g)); panel("bottom", person(down, g));
  sidePanel(g, now);
  if (asking) promo(); else $(".promo")?.remove();
  document.title = `${T.kind === "bot" ? botById(T.bot).name : T.seats[other(T.me || "w")]?.name || "Julio's Chess"}${T.me && !T.end && T.g.turn === T.me ? " · your move" : ""} · Julio's Chess`;
  tickClocks();
}
// Slide pieces to where they belong rather than drawing the board again
function arrange(pcs, last) {
  const free = [], need = { ...pcs };
  for (const m of men) if (need[m.s] === m.code) { delete need[m.s]; put(m.el, m.s); } else free.push(m);
  if (last && need[last.to] && last.promo) { const pawn = free.find((m) => m.s === last.from); if (pawn) { pawn.code = need[last.to]; pawn.el.innerHTML = pieceSvg(pawn.code); } }
  for (const [s, c] of Object.entries(need)) {
    let i = free.findIndex((m) => m.code === c && last && m.s === last.from && s === last.to); if (i < 0) i = free.findIndex((m) => m.code === c);
    let m = i >= 0 ? free.splice(i, 1)[0] : null;
    if (!m) { m = { el: document.createElement("div"), code: c }; m.el.className = "man"; m.el.innerHTML = pieceSvg(c); m.el.style.transition = "none"; $(".men").append(m.el); men.push(m); put(m.el, s); m.el.offsetWidth; m.el.style.transition = ""; }
    m.s = s; put(m.el, s);
  }
  for (const m of free) { men.splice(men.indexOf(m), 1); m.el.classList.add("go"); setTimeout(() => m.el.remove(), 220); }
}
function arrow(g, last) {
  let m = T.hint && live() ? T.hint : null;
  if (look && !look.instead && view > 0) { const w = verdict(view); if (w && w.best) m = w.best; }
  const box = $(".arrow"); if (!m) { box.innerHTML = ""; return; }
  const [a, b] = [spot(m.slice(0, 2)), spot(m.slice(2, 4))].map(([x, y]) => [x + 0.5, y + 0.5]), d = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / d, (b[1] - a[1]) / d], e = [b[0] - u[0] * 0.42, b[1] - u[1] * 0.42], n = [-u[1] * 0.26, u[0] * 0.26];
  box.innerHTML = `<g opacity=".88" fill="#0e8f7e" stroke="#0e8f7e"><path d="M${a}L${e}" stroke-width=".17" stroke-linecap="round" fill="none"/><path stroke="none" d="M${b[0] - u[0] * 0.06} ${b[1] - u[1] * 0.06}L${e[0] + n[0]} ${e[1] + n[1]}L${e[0] - n[0]} ${e[1] - n[1]}Z"/></g>`;
}
function person(c, g) {
  const bot = T.kind === "bot" && c !== T.me ? botById(T.bot) : null, seat = T.kind === "online" ? T.seats[c] : null;
  const name = bot ? bot.name : seat ? seat.name : P.name() || "You";
  const took = g.log.filter((e, i) => e.captured && (i % 2 ? "b" : "w") === c).map((e) => e.captured);
  const have = { w: 0, b: 0 }; for (const p of Object.values(g.pieces())) have[p[0]] += WORTH[p[1]] || 0;
  const up = have[c] - have[other(c)], order = "pnbrq";
  took.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const pins = seat?.pins ? JGBadges.pins(seat.pins) : "";
  const note = bot ? (T.thinking && !T.end ? "Thinking…" : bot.tier) : seat && !seat.on && !T.end ? "Not here right now" : seat && T.n > 1 ? `${T.score[c]} so far` : said(c);
  return `${bot ? botFace(bot.id) : `<span class="dot" aria-hidden="true">${esc([...name][0]?.toUpperCase())}</span>`}<div class="nm"><b>${esc(name)} ${pins}</b>${took.length ? `<div class="took" aria-label="Taken: ${took.map((x) => NAMES[x]).join(", ")}">${took.map((x) => pieceSvg(other(c) + x)).join("")}${up > 0 ? `<span>+${up}</span>` : ""}</div>` : `<small>${note}</small>`}</div>
    ${T.left ? `<span class="clock" data-c="${c}"></span>` : !T.end && T.g.turn === c ? `<span class="turn">${c === T.me ? "Your move" : T.kind === "bot" ? "Thinking…" : "To move"}</span>` : ""}`;
}
function tickClocks() {
  if (!T?.left) return;
  const on = T.ticking && !T.end;
  for (const el of document.querySelectorAll(".clock")) {
    const c = el.dataset.c, mine = on && T.g.turn === c, ms = Math.max(0, T.left[c] - (mine ? performance.now() - T.asOf : 0)), s = Math.ceil(ms / 1000);
    el.textContent = ms < 20000 && on ? (ms / 1000).toFixed(1) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    el.classList.toggle("on", mine); el.classList.toggle("low", mine && ms < 20000);
  }
}
setInterval(tickClocks, 100);

const HOW = { checkmate: "by checkmate", resign: "by resignation", time: "on time" };
const DRAWN = { stalemate: "Stalemate: no legal move, and no check.", repetition: "The same position came up three times.", fifty: "50 moves each without a capture or a pawn move.", material: "Not enough pieces left for a checkmate.", agreed: "You agreed to a draw.", time: "The clock ran out, but there weren't enough pieces left to mate.", abort: "Nobody loses a game that barely started." };
function sidePanel(g, now) {
  const n = T.g.log.length, cur = view == null ? n : view, out = [], result = [], them = T.kind === "bot" ? botById(T.bot).name : T.me ? esc(T.seats[other(T.me)].name) : "";
  if (T.end) {
    const { win, how } = T.end, won = T.me && win === T.me;
    const head = how === "abort" ? "Game called off" : win == null ? "It's a draw" : won ? "You win!" : T.me ? `${them} wins` : `${esc(T.seats[win].name)} wins`;
    const why = win == null ? DRAWN[how] : `${said(win)} won ${HOW[how]}, in ${Math.ceil(n / 2)} moves.`;
    announce(`${head}. ${why}`);
    const again = !T.me ? "" : T.kind === "bot" ? `<button class="btn go" data-k="again">Play again</button>` : T.again[T.me] ? `<span class="note">Waiting for ${them}…</span>` : `<button class="btn go" data-k="rematch">${T.again[other(T.me)] ? "Accept rematch" : "Rematch"}</button>`;
    result.push(`<div class="end ${won ? "won" : ""}"><h2>${head}</h2><p>${why}</p><div class="row">${again}${n > 3 && !look ? `<button class="btn" data-k="review">Look back over it</button>` : ""}<button class="btn" data-k="leave">Leave</button></div></div>`);
  } else if (T.kind === "online" && T.me && T.draw === other(T.me)) out.push(`<div class="end"><p><b>${them} offers a draw.</b></p><div class="row"><button class="btn go" data-k="draw">Accept</button><button class="btn" data-k="nodraw">Play on</button></div></div>`);
  const tools = `<div class="tools">${[["first", 0, "Start"], ["prev", cur - 1, "Back a move"], ["next", cur + 1, "Forward a move"], ["last", n, "Latest move"]].map(([k, v, l]) => `<button class="btn" data-k="go" data-v="${v}" data-b="${k}" aria-label="${l}" ${v < 0 || v > n || v === cur ? "disabled" : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg></button>`).join("")}</div>`;
  // looking back, stepping through comes first, right under the board on a phone, and the result goes last
  if (look) out.push(tools, reviewPanel()); else out.push(...result);
  const name = openingName(T.g.log.slice(0, Math.max(cur, 1)).map((x) => x.san));
  out.push(`<p class="opening">${T.kind === "online" && !T.me ? "You're watching. " : ""}${name}</p>`);
  const pair = []; for (let i = 0; i < n; i += 2) pair.push(`<li><span>${i / 2 + 1}.</span>${[i, i + 1].filter((k) => k < n).map((k) => { const w = look && verdict(k + 1); return `<button data-k="go" data-v="${k + 1}" ${cur === k + 1 ? 'aria-current="true"' : ""}>${T.g.log[k].san}${w ? `<em class="g${w.missed ? 3 : w.grade}" title="${label(w)}">${w.missed ? "#?" : MARK[w.grade]}</em>` : ""}</button>`; }).join("")}</li>`);
  out.push(`<div class="list ${T.end ? "tall" : ""}">${T.end && n ? `<div class="listhead"><b>Moves</b><button class="btn" data-k="copy">Copy game</button></div>` : ""}<ol class="moves" id="moves">${pair.join("") || `<p>${T.me === "w" ? "You're white, so you go first." : T.me ? `You're black. ${them} goes first.` : "No moves yet."}</p>`}</ol></div>`);
  if (look) out.push(...result); else out.push(tools);
  const act = [`<button class="btn" data-k="flip">Flip board</button>`];
  if (T.me && !T.end) {
    if (T.kind === "bot") act.push(`<button class="btn" data-k="hint" ${myTurn() ? "" : "disabled"}>Hint</button>`, `<button class="btn" data-k="undo" ${T.g.log.some((_, i) => (i % 2 ? "b" : "w") === T.me) ? "" : "disabled"}>Take back</button>`);
    else act.push(T.draw === T.me ? `<button class="btn" disabled>Draw offered</button>` : `<button class="btn" data-k="draw">Offer draw</button>`);
    act.push(T.kind === "online" && n < 2 ? `<button class="btn" data-k="abort">Call it off</button>` : confirming === "resign" ? `<button class="btn go" data-k="resign">Yes, resign</button><button class="btn" data-k="noresign">Keep playing</button>` : `<button class="btn" data-k="resign">Resign</button>`);
  }
  if (!T.end) act.push(`<button class="btn" data-k="leave">Leave</button>`);
  out.push(`<div class="row">${act.join("")}</div>`);
  const before = $("#moves"), keep = before && [before.scrollLeft, before.scrollTop], html = out.join("");
  if (panels.side !== html) { panel("side", html); const box = $("#moves"); if (keep) [box.scrollLeft, box.scrollTop] = keep; const c = $("[aria-current]", box); if (c) { const li = c.closest("li"); box.scrollLeft = li.offsetLeft - box.offsetLeft - box.clientWidth / 2 + li.clientWidth / 2; box.scrollTop = li.offsetTop - box.offsetTop - box.clientHeight / 2; } else if (!cur) box.scrollLeft = box.scrollTop = 0; }
  const bar = $("#evalbar"), v = look?.score[cur]; bar.hidden = !look; bar.classList.toggle("flip", flip); if (v != null) $("i", bar).style.height = chance(v) + "%";
}
function promo() {
  if ($(".promo")) return;
  const el = document.createElement("div"); el.className = "promo";
  el.innerHTML = `<div role="group" aria-label="Turn the pawn into">${["q", "r", "b", "n"].map((p) => `<button data-k="promo" data-v="${p}" aria-label="${NAMES[p]}">${pieceSvg(T.me + p)}</button>`).join("")}</div>`;
  $("#board").append(el); $("button", el).focus({ preventScroll: true });
}

// ---------- Looking back: how each move changed the chance of winning
const GRADE = { 1: "Slip", 2: "Mistake", 3: "Howler" }, MARK = { 1: "?!", 2: "?", 3: "??" };
const ucis = () => T.g.log.map((x) => x.uci);
const verdict = (k) => { const j = look && judge(look, ucis(), k); return j && j.best ? j : null; };          // null when there's nothing to say
const label = (w) => (w.missed ? "Missed checkmate" : GRADE[w.grade]);
const better = (k) => { const g = Game.from(ucis().slice(0, k - 1)); g.play(look.best[k - 1]); return g; };      // the game as it could have gone
const moveNo = (k) => `${Math.ceil(k / 2)}${k % 2 ? "." : "..."} ${T.g.log[k - 1].san}`;
function review() {
  look = { score: [], best: [], done: false, instead: false, book: bookLength(T.g.log.map((x) => x.san)) }; const mine = look, moves = ucis();
  view = 0; draw();
  think({ kind: "review", moves }, (m) => { if (look !== mine) return; if (m.done) mine.done = true; else { mine.score[m.at] = m.score; mine.best[m.at] = m.best; } draw(); });
}
function reviewPanel() {
  const n = T.g.log.length, got = look.score.length, cur = view == null ? n : view, w = cur > 0 && verdict(cur), e = cur > 0 && T.g.log[cur - 1];
  const x = (i) => ((i / n) * 300).toFixed(1), y = (v) => (80 - chance(v) * 0.76 - 2).toFixed(1);
  const line = look.score.map((v, i) => `${x(i)} ${y(v)}`).join("L");
  const dots = look.score.map((v, i) => { const q = i && verdict(i); return q && (q.grade > 1 || q.missed) ? `<circle cx="${x(i)}" cy="${y(v)}" r="3.500" fill="#ff8b7b"/>` : ""; }).join("");
  const count = (c, gr) => look.score.filter((_, i) => { const q = i && (i % 2 ? "w" : "b") === c && verdict(i); return q && (gr === "mate" ? q.missed : !q.missed && q.grade === gr); }).length;
  let text = `Step through with the arrows. The line shows who was ahead: up for white, down for black.`;
  if (w) {
    const san = better(cur).log.at(-1).san;
    text = w.missed === 1 ? `<b>Missed checkmate.</b> ${san} ended it on the spot.` : w.missed ? `<b>Missed checkmate.</b> There was one in ${w.missed} moves, starting with ${san}.` : `<b>${GRADE[w.grade]}.</b> ${e.san} gave away ground. ${san} was better.`;
    text += ` <button class="link" data-k="instead">${look.instead ? `Back to ${e.san}` : `Show me ${san}`}</button>`;
  }
  else if (e && cur <= look.book) text = `<b>${e.san}</b> is a standard opening move.`;
  else if (e && look.best[cur - 1] === e.uci) text = `<b>${e.san}</b> was the best move here.`;
  else if (e && look.score[cur] != null) text = `<b>${e.san}</b> was fine.`;
  return `<svg class="graph" data-k="graph" viewBox="0 0 300 80" preserveAspectRatio="none" role="img" aria-label="Who was ahead through the game"><path d="M0 40H300" stroke="#43507a" stroke-width="1" vector-effect="non-scaling-stroke"/>${line ? `<path d="M0 80L${line}L${x(got - 1)} 80Z" fill="#fffaf0" opacity=".9"/>` : ""}${dots}<path d="M${x(cur)} 0V80" stroke="#4cc9b4" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
    <p style="min-height:2.9em">${text}</p>
    ${look.done ? moments() + `<table class="tally"><thead><tr><th></th><th>White</th><th>Black</th></tr></thead><tbody><tr><th scope="row">Accuracy</th>${["w", "b"].map((c) => `<td>${accuracy(look, ucis(), c)}%</td>`).join("")}</tr>${[[1, "Slips"], [2, "Mistakes"], [3, "Howlers"], ["mate", "Missed checkmates"]].map(([gr, l]) => `<tr><th scope="row">${l}</th><td>${count("w", gr)}</td><td>${count("b", gr)}</td></tr>`).join("")}</tbody></table>` : `<p class="note">Looked at ${Math.max(0, got - 1)} of ${n} moves so far.</p>`}`;
}

// Worth another look: where the game turned, then the missed checkmates and the biggest howlers, in the order they were played
function moments() {
  const turn = turningPoint(look, ucis(), T.end?.win), rest = [];
  for (let k = 1; k <= T.g.log.length; k++) { const w = verdict(k); if (w && k !== turn && (w.missed || w.grade === 3)) rest.push([k, w]); }
  const keep = rest.sort((a, b) => !!b[1].missed - !!a[1].missed || b[1].drop - a[1].drop).slice(0, 4).sort((a, b) => a[0] - b[0]);
  const list = [...(turn ? [[turn, "Turning point"]] : []), ...keep.map(([k, w]) => [k, label(w)])];
  return list.length ? `<div class="moments">${list.map(([k, l]) => `<button class="btn" data-k="go" data-v="${k}" data-b="m${k}" ${view === k ? 'aria-current="true"' : ""}><b>${moveNo(k)}</b><span>${l}</span></button>`).join("")}</div>` : "";
}

// The game as text in PGN, the format other chess sites and apps can read
function pgn() {
  const who = (c) => (T.kind === "online" ? T.seats[c].name : c === T.me ? P.name() || "Me" : botById(T.bot).name).replace(/["\\]/g, "");
  const { win, how } = T.end, score = how === "abort" ? "*" : win === "w" ? "1-0" : win === "b" ? "0-1" : "1/2-1/2";
  const tags = { Event: "Julio's Chess", Site: location.host, Date: T.on || "????.??.??", Round: "-", White: who("w"), Black: who("b"), Result: score };
  const words = [...T.g.log.flatMap((e, i) => (i % 2 ? [e.san] : [`${i / 2 + 1}.`, e.san])), score], lines = [""];
  for (const w of words) { if ((lines.at(-1) + " " + w).length > 78) lines.push(w); else lines[lines.length - 1] = (lines.at(-1) + " " + w).trim(); }
  return Object.entries(tags).map(([k, v]) => `[${k} "${v}"]`).join("\n") + "\n\n" + lines.join("\n") + "\n";
}

// ---------- Moving the pieces: tap then tap, or drag
function tryMove(a, b) {
  const list = T.g.legal().filter((m) => m.startsWith(a + b)); if (!list.length) return false;
  if (list.length > 1) { asking = a + b; sel = null; draw(); return true; }
  commit(list[0]); return true;
}
function commit(m) {
  asking = null;
  if (T.kind === "online" && !send({ type: "move", move: m, at: T.g.log.length })) { sel = null; draw(); return; }
  if (T.kind === "online" && T.left) { const now = performance.now(), c = T.me; if (T.ticking) T.left[c] -= now - T.asOf; T.asOf = now; }
  made(T.g.play(m));
}
function tap(s) {
  if (!live()) { view = null; draw(); return; }
  if (!myTurn()) return;
  if (sel && sel !== s && tryMove(sel, s)) return;
  sel = sel !== s && T.g.at(s)?.[0] === T.me ? s : null; draw();
}
function touch(board) {
  let drag = null;
  const under = (e) => { const r = board.getBoundingClientRect(), x = Math.floor(((e.clientX - r.left) / r.width) * 8), y = Math.floor(((e.clientY - r.top) / r.height) * 8); return x < 0 || y < 0 || x > 7 || y > 7 ? null : at(y * 8 + x); };
  const clear = () => board.querySelector(".over")?.classList.remove("over");
  board.addEventListener("pointerdown", (e) => {
    if (e.button || drag || e.target.closest(".promo")) return;
    const s = under(e); if (!s) return;
    e.preventDefault();
    if (!myTurn() || T.g.at(s)?.[0] !== T.me) { tap(s); return; }
    const had = sel === s; sel = s; draw();
    drag = { id: e.pointerId, s, had, x: e.clientX, y: e.clientY, man: men.find((m) => m.s === s), moved: false };
    try { board.setPointerCapture(e.pointerId); } catch {}
  });
  board.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    drag.moved = true; const r = board.getBoundingClientRect(), z = r.width / 8, lift = e.pointerType === "touch" ? 0.95 : 0.5;    // on a phone, keep it out from under the finger
    drag.man.el.classList.add("drag");
    drag.man.el.style.transform = `translate(${e.clientX - r.left - z / 2}px,${e.clientY - r.top - z * lift}px)`;
    clear(); const s = under(e); if (s && s !== drag.s) spots.find((b) => b.dataset.s === s)?.classList.add("over");
  });
  const drop = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag, s = e.type === "pointerup" ? under(e) : null; drag = null; clear();
    d.man.el.classList.remove("drag");
    if (!d.moved) { if (d.had) { sel = null; draw(); } return; }
    if (myTurn() && s && s !== d.s && tryMove(d.s, s)) return;
    put(d.man.el, d.man.s); draw();
  };
  board.addEventListener("pointerup", drop); board.addEventListener("pointercancel", drop);
  board.addEventListener("click", (e) => { if (e.detail === 0) { const b = e.target.closest(".sq"); if (b) tap(b.dataset.s); } });   // keyboard and screen readers
}
const go = (v) => { const n = T.g.log.length; v = Math.max(0, Math.min(n, v)); view = v === n && !look ? null : v; sel = null; if (look) look.instead = false; draw(); };

app.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-k]"); if (!b || b.tagName === "FORM") return;
  const { k, v } = b.dataset;
  if (k === "time") { time = v; store.set("time", v); redrawHome(); }
  else if (k === "colour") { colour = v; store.set("colour", v); redrawHome(); }
  else if (k === "pal") { pal = v; store.set("pal", v); redrawHome(); }
  else if (k === "friend") enter(newCode(), { colour, time });
  else if (k === "room") enter(v);
  else if (k === "resume") resumeBot();
  else if (k === "bot") startBot(pal, colour);
  else if (k === "again") startBot(T.bot, other(T.me));
  else if (k === "leave") { leave(); peekAll(); }
  else if (k === "share") {
    if (navigator.share && matchMedia("(pointer:coarse)").matches) { try { await navigator.share({ title: "Julio's Chess", text: `${P.name()} wants a game of chess.`, url: link() }); } catch {} return; }
    try { await navigator.clipboard.writeText(link()); toast("Link copied."); } catch { prompt("Copy this link:", link()); }
  }
  else if (!T) return;
  else if (k === "go") go(+v);
  else if (k === "graph") { const r = b.getBoundingClientRect(); go(Math.round(((e.clientX - r.left) / r.width) * T.g.log.length)); }
  else if (k === "flip") { flip = !flip; draw(); }
  else if (k === "promo") commit(asking + v);
  else if (k === "copy") { try { await navigator.clipboard.writeText(pgn()); toast("Game copied. Paste it into any chess site or app."); } catch { prompt("Copy this game:", pgn()); } }
  else if (k === "instead") { look.instead = !look.instead; draw(); }
  else if (k === "review") review();
  else if (k === "undo") takeBack();
  else if (k === "hint") { const table = T, n = T.g.log.length; T.helped = true; saveBot(); think({ kind: "hint", moves: T.g.log.map((x) => x.uci) }, ({ move }) => { if (T === table && T.g.log.length === n) { T.hint = move; draw(); } }); }
  else if (k === "resign") {
    if (confirming !== "resign") { confirming = "resign"; draw(); return; }
    confirming = "";
    if (T.kind === "online") send({ type: "resign" }); else { hush(); T.thinking = false; ended({ win: other(T.me), how: "resign" }); saveBot(); }
    draw();
  }
  else if (k === "noresign") { confirming = ""; draw(); }
  else if (["draw", "nodraw", "abort", "rematch"].includes(k)) send({ type: k });
});
app.addEventListener("submit", (e) => { e.preventDefault(); const c = $("#codeIn").value.trim().toLowerCase(); if (/^[a-z]{5}$/.test(c)) enter(c); else toast("Codes are five letters."); });
addEventListener("keydown", (e) => {
  if (!T || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]") || e.target.closest?.("input")) return;
  const cur = view == null ? T.g.log.length : view, onBoard = e.target.closest?.(".sq");
  if (e.key === "Escape") { asking = sel = null; confirming = ""; draw(); return; }
  if (onBoard) {              // arrows walk around the board
    const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key], i = spots.indexOf(onBoard);
    if (d) { e.preventDefault(); if (Math.abs(d) === 8 || (i + d) >> 3 === i >> 3) spots[i + d]?.focus(); } return;
  }
  const to = { ArrowLeft: cur - 1, ArrowRight: cur + 1, Home: 0, End: T.g.log.length }[e.key];
  if (to != null) { e.preventDefault(); go(to); }
});

const asked = (new URLSearchParams(location.search).get("game") || "").toLowerCase();
if (/^[a-z]{5}$/.test(asked)) enter(asked); else { home(); peekAll(); }
