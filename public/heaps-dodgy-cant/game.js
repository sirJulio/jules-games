// Heaps Dodgy Can't, the page. The server (src/dodgy/room.js) runs the game; this draws what it sends and sends back taps.
(function () {
"use strict";
const $ = (s, el = document) => el.querySelector(s), app = $("#app"), P = window.JGPlayer;
const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const COLOURS = ["#2b6cb0", "#8a4b08", "#6b3fa0", "#0f766e", "#a3341f", "#3f6212", "#9d2470", "#374a9c", "#7a5c00", "#4b5563"];
const good = (c) => c.d < 0;
let ws = null, room = null, code = "", solo = false, tries = 0, dead = false;
let ui = { key: "", pick: [], power: null, card: null }, endAt = 0, showRole = false, lineWaiting = null, stopped = "";

P.mount($("#playerChip"));
$("#rulesBtn").onclick = () => $("#rules").showModal();
let lastId = P.id();
P.onChange((p) => { if (!code) return; if (p.id !== lastId) { lastId = p.id; connect(); } else if (p.name) send({ type: "hello", player: p.id, name: p.name }); });

let toastT;
function toast(t) { const el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), 3200); }

// ---------- Getting into a room
const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => "bcdfghjkmnpqrstvwxz"[n % 19]).join("");
async function enter(c, bots) {
  if (!(await P.ensure({ help: "Shown to everyone else on the board." }))) { if (!room) home(); return; }
  code = c; solo = !!bots; stopped = ""; room = null; lastId = P.id();
  history.replaceState(null, "", "?room=" + c.toUpperCase());
  app.innerHTML = `<p class="lobby">Finding the boardroom…</p>`;
  connect();
}
function leave() { dead = true; if (ws) ws.close(); ws = null; code = ""; room = null; history.replaceState(null, "", location.pathname); home(); }
function connect() {
  dead = true; if (ws) try { ws.close(); } catch {}
  dead = false;
  const s = ws = new WebSocket(`${location.protocol === "http:" ? "ws" : "wss"}://${location.host}/api/dodgy/${code}/ws`);
  s.onopen = () => { tries = 0; send({ type: "hello", player: P.id(), name: P.name() }); };
  s.onmessage = (e) => { if (s !== ws) return; const m = JSON.parse(e.data); if (m.type === "room") got(m); else if (m.type === "error") { toast(m.text); if (!room) { stopped = m.text; draw(); } } };
  s.onclose = (e) => {
    if (s !== ws || dead) return;
    if (e.code === 4001) { toast("The host removed you from the room."); leave(); return; }
    if (tries++ > 0) toast("Lost the connection. Trying again…");
    setTimeout(() => { if (s === ws && code) connect(); }, Math.min(8000, 500 * 2 ** tries));
  };
}
function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); else if (m.type !== "ping" && m.type !== "hello") toast("Reconnecting. Try that again in a second."); }
const act = (a) => send({ type: "act", a });
setInterval(() => send({ type: "ping" }), 25000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && code && ws && ws.readyState > 1) connect(); });

function got(m) {
  room = m; stopped = "";
  if (solo && m.host && !m.game) { solo = false; send({ type: "seats", n: 7 }); send({ type: "start" }); return; }
  endAt = m.left != null ? Date.now() + m.left : 0;
  const g = m.game, key = g ? [g.phase, g.meeting, g.chair].join() : "lobby";
  if (key !== ui.key) ui = { key, pick: [], power: null, card: null };
  if (m.badges) JGBadges.show(m.badges);
  draw();
}

// ---------- Drawing. Everything is redrawn from the last message; focus and scroll are put back.
function draw() {
  const f = document.activeElement?.dataset?.k, list = $(".minutes ol"), top = list ? list.scrollTop : 0;
  if (stopped && !room) { app.innerHTML = `<div class="lobby"><div class="card"><h2>${esc(stopped)}</h2><button class="btn go" data-k="rename">Change my name</button><button class="btn" data-k="leave">Back</button></div></div>`; }
  else if (!room) return;
  else if (room.game) table(room, room.game); else lobby(room);
  const again = f && $(`[data-k="${CSS.escape(f)}"]`); if (again) again.focus({ preventScroll: true });
  const l2 = $(".minutes ol"); if (l2) l2.scrollTop = top;
  tick();
}

function home() {
  app.innerHTML = `<div class="home">
    <h1 class="logo"><span>Heaps</span><span>Dodgy</span><span>Can'<i>t</i></span></h1>
    <p>You're all on the board. Some of you can do the right thing. Some of you can't, and they won't say so.</p>
    <div class="card"><button class="btn go wide" data-k="create">Start a boardroom</button>
      <form class="join"><input id="codeIn" aria-label="Room code" placeholder="Room code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="btn">Join</button></form>
      <button class="btn wide" data-k="solo">Play with bots</button></div>
    <button class="link" data-k="rules">How to play</button></div>`;
  $(".join").onsubmit = (e) => { e.preventDefault(); const c = $("#codeIn").value.trim().toLowerCase(); if (/^[a-z]{4}$/.test(c)) enter(c); else toast("Room codes are four letters."); };
}

function lobby(m) {
  const n = Math.max(m.seats, m.people.length), bots = Math.max(0, n - m.people.filter((p) => p.on).length);
  app.innerHTML = `<div class="lobby"><div class="card">
      <span class="small">Room code</span><div class="code">${esc(code)}</div>
      <button class="btn go" data-k="share">Send an invite link</button></div>
    <div class="card"><h2>In the room</h2><ul class="people">${m.people.map((p, i) => `<li class="${p.on ? "" : "off"}"><b>${esc(p.name)}${i === m.you ? " (you)" : ""}</b>${JGBadges.pins(p.pins)}${p.host ? `<span class="small">host</span>` : ""}${p.on ? "" : `<span class="small">away</span>`}${m.host && i !== m.you ? `<button class="link" data-k="kick" data-i="${i}">Remove</button>` : ""}</li>`).join("")}</ul>
      ${m.host ? `<div class="step"><span>Seats</span><button class="btn" data-k="fewer" aria-label="Fewer seats" ${m.seats <= 5 ? "disabled" : ""}>−</button><b>${n}</b><button class="btn" data-k="more" aria-label="More seats" ${m.seats >= 10 ? "disabled" : ""}>+</button></div>` : ""}
      <p class="small">${bots ? `${bots} ${bots === 1 ? "seat" : "seats"} will be filled by bots.` : "Every seat is taken by a person."}</p>
      ${m.host ? `<button class="btn go" data-k="start">Call the meeting to order</button>` : `<p>Waiting for the host to start.</p>`}</div>
    <div class="row"><button class="link" data-k="rules">How to play</button><button class="link" data-k="leave">Leave</button></div></div>`;
}

const nm = (g, i) => esc(g.seats[i].name), names = (g, a) => a.map((i) => nm(g, i)).join(" and ");
const ROLE = { can: "Can", cant: "Dodgy can't", heaps: "Heaps grubby" };

function table(m, g) {
  const over = g.phase === "over", me = g.seats[g.me];
  const sel = selectable(g), last = [...g.feed].reverse().find((f) => f.t !== "news");
  const cols = g.n === 5 || g.n > 8 ? 5 : g.n === 6 ? 3 : 4, wide = innerWidth >= 860 ? Math.min(g.n, 5) : g.n === 6 ? 6 : cols;
  app.innerHTML = `<div class="table"><div class="left">
    <div class="sign"><h1>${esc(over && g.result.x ? "X" : g.company)}</h1>${me && !over ? `<button class="rolebtn" data-k="role" aria-expanded="${showRole}">${showRole ? ROLE[me.role] + (me.role === "heaps" ? " can't" : "") + ". Hide" : "Show my role"}</button>` : ""}</div>
    <div class="ticker"><div class="price">$${g.price}<small>share price</small></div>${chart(g)}${brand(g)}</div>
    <div class="tracks">${pips(g.good, g.win, "g", "Good policies", "✓")}${pips(g.bad, g.limit, "d", "Dodgy policies", "✗")}</div>
    <div class="seats" style="--cols:${wide}">${g.seats.map((s, i) => seat(g, s, i, sel)).join("")}</div>
    ${g.seats.some((s) => s.out) ? `<div class="protest" aria-label="Protesting outside">${g.seats.map((s, i) => s.out ? `<div class="protester"><div class="placard">${esc(sign(m, s.placard))}</div><div class="stick"></div>${nm(g, i)}, outside</div>` : "").join("")}</div>` : ""}
    <div class="heard" aria-live="polite">${last && !over ? said(g, last) : ""}</div>
    <section class="stage ${g.waiting.includes(g.me) ? "mine" : ""}" aria-label="What's happening">${stage(m, g)}</section></div>
    <section class="minutes"><header><h2>Minutes</h2>${me && !over ? `<button class="btn" data-k="talk">${me.out ? "Hold up a sign" : "Say something"}</button>` : over ? "" : `<span>Watching</span>`}</header><ol tabindex="0" aria-label="Minutes, newest first">${minutes(g)}</ol></section></div>`;
}
const sign = (m, id) => (m.placards.find((p) => p.id === id) || {}).text || "";
const said = (g, f) => `<b>${nm(g, f.seat)}${f.t === "placard" ? "'s sign" : ""}:</b> <span>${esc(f.t === "placard" ? f.text : `“${f.text}”`)}</span>`;
function minutes(g) {
  let out = "", m = null;
  for (const f of [...g.feed].reverse()) {
    if (m !== null && f.m !== m) out += `<li class="mt">Meeting ${m}</li>`;
    m = f.m; out += f.t === "news" ? `<li class="${f.tone || ""}">${esc(f.text)}</li>` : `<li>${said(g, f)}</li>`;
  }
  return out;
}
const pips = (n, max, k, label, mark) => `<div class="track"><span>${label}: ${n} of ${max}</span><div class="pips ${k}" style="--n:${max}" aria-hidden="true">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? "on" : ""}">${i < n ? mark : ""}</i>`).join("")}</div></div>`;

const FEEL = ["Boycott!", "On the nose", "Iffy", "Not bad", "Pretty good", "Loved", "National treasure"];
const brand = (g) => `<div class="brand ${g.mood ? "" : "boycott"}"><span>Brand sentiment: <b>${g.mood} of ${g.moodMax}</b></span><span class="dots" aria-hidden="true">${Array.from({ length: g.moodMax }, (_, i) => `<i class="${i < g.mood ? "on" : ""}"></i>`).join("")}</span><span>${FEEL[g.mood]}${g.mood ? "" : ` Shares drop $${g.boycott} a meeting.`}</span></div>`;

function chart(g) {
  const W = innerWidth >= 860 ? 540 : Math.max(180, Math.min(620, innerWidth - 150)), H = 62, max = Math.max(g.line + 1, ...g.prices), pts = g.prices.slice(-16), E = W - 74, x = (i) => 4 + i * ((E - 12) / Math.max(7, pts.length - 1)), y = (v) => H - 5 - (v / max) * (H - 14);
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Share price. Too big to fail at $${g.line} once ${g.xAfter} dodgy policies have passed, taken over at $0.">
    <g opacity="${g.bad >= g.xAfter ? 1 : 0.55}"><line x1="0" x2="${E}" y1="${y(g.line)}" y2="${y(g.line)}" stroke="#ffc62b" stroke-dasharray="4 3"/><text x="${E + 5}" y="${y(g.line) - 6}">$${g.line} too big</text><text x="${E + 5}" y="${y(g.line) + 4}">to fail</text></g>
    <line x1="0" x2="${E}" y1="${y(0)}" y2="${y(0)}" stroke="#ff7ba4"/><text x="${E + 5}" y="${y(0) + 3}">$0 taken over</text>
    <polyline fill="none" stroke="#fff" stroke-width="2.5" stroke-linejoin="round" points="${pts.map((p, i) => x(i) + "," + y(p)).join(" ")}"/><circle cx="${x(pts.length - 1)}" cy="${y(pts[pts.length - 1])}" r="4.5" fill="#fff"/></svg>`;
}

// Which seats can be tapped right now, and how many to choose
function selectable(g) {
  const none = { list: [], max: 0 }, others = g.seats.map((_, i) => i).filter((i) => i !== g.me && !g.seats[i].out);
  if (!g.waiting.includes(g.me)) return none;
  if (g.phase === "pick") return { list: others, max: 2 };
  if (g.phase === "spend" && ui.power) return { list: g.canSpend[ui.power], max: 1 };
  if (g.phase === "agm") return { list: others, max: 1 };
  if (g.phase === "runoff") return { list: g.finalists, max: 1 };
  return none;
}
function seat(g, s, i, sel) {
  const can = sel.list.includes(i), on = ui.pick.includes(i), over = g.phase === "over", out = s.out;
  const secret = s.role && !over && !out, show = s.role && (over || out || (showRole && secret));
  const job = over || out ? "" : i === g.chair ? `<span class="job">Chair</span>` : g.movers.includes(i) || (g.phase === "pick" && on) ? ((g.movers.length ? g.movers : ui.pick)[0] === i ? `<span class="job mv">Mover</span>` : `<span class="job sh">Shaker</span>`) : "";
  let vote = "";
  const r = g.reveal;
  if (r && r.votes && i in r.votes) vote = r.votes[i] ? `<span class="vote y">For</span>` : `<span class="vote n">Against</span>`;
  else if ((r && r.names && i in r.names) || (g.finalVotes && i in g.finalVotes)) vote = `<span class="vote t">→ ${nm(g, r && r.names ? r.names[i] : g.finalVotes[i])}</span>`;
  const waiting = g.waiting.includes(i), tag = out ? "sacked" : g.away && g.away[i] ? "away" : s.bot ? "bot" : i === g.me ? "you" : "";
  const cls = ["seat", i === g.me && "me", can && "can-pick", on && "picked", waiting && !over && "wait", g.away && g.away[i] && "away"].filter(Boolean).join(" ");
  const inner = `${job}<span class="face" style="--c:${COLOURS[i]}" aria-hidden="true">${esc([...s.name][0] || "?").toUpperCase()}</span><span class="nm">${nm(g, i)}</span>${g.pins && g.pins[i] ? `<span class="badges">${JGBadges.pins(g.pins[i])}</span>` : ""}${show ? `<span class="role ${s.role}">${ROLE[s.role]}</span>` : `<span class="tag">${tag}</span>`}${vote}`;
  return can ? `<button type="button" class="${cls}" data-k="seat${i}" data-seat="${i}" aria-pressed="${on}">${inner}</button>` : `<div class="${cls}">${inner}</div>`;
}

// What this meeting's movers and chair have claimed so far
const claims = (g) => { const c = g.feed.filter((f) => f.t === "claim" && f.m === g.meeting); return c.length ? `<ul class="claims">${c.map((f) => `<li>${said(g, f)}</li>`).join("")}</ul>` : ""; };
const money = (d, via) => (via === "mood" ? `brand ${d < 0 ? "+" : "−"}${Math.abs(d)}` : d < 0 ? `costs $${-d}` : `makes $${d}`);
const memo = (c, o = {}) => {
  const tag = o.i != null ? "button" : "div";
  return `<${tag} class="memo ${good(c) ? "g" : "d"} ${o.sel ? "sel" : ""} ${o.one ? "one" : ""}" ${o.i != null ? `type="button" data-k="card${o.i}" data-card="${o.i}" aria-pressed="${!!o.sel}"` : ""}><span class="kind"><span>${good(c) ? "✓ Good" : "✗ Dodgy"}</span><span>${money(c.d, o.via)}</span></span><span class="txt">${esc(c.text)}</span>${o.from ? `<span class="from">from ${o.from}</span>` : ""}</${tag}>`;
};
const head = (t, sub) => `<div class="top"><h2>${t}</h2><span class="clock" aria-label="Time left"></span></div>${sub ? `<p>${sub}</p>` : ""}`;
const wait = (g) => { const w = g.waiting.filter((i) => i !== g.me); return w.length ? (w.length > 3 ? `Waiting on ${w.length} people.` : `Waiting on ${names(g, w).replace(/ and (?=.* and )/g, ", ")}.`) : ""; };

function stage(m, g) {
  const mine = g.waiting.includes(g.me), me = g.seats[g.me], chair = nm(g, g.chair), two = g.movers.length ? names(g, g.movers) : "", job = g.movers.indexOf(g.me), myVia = job === 1 ? "mood" : "price";
  switch (g.phase) {
    case "roles": {
      if (!me) return head("Handing out the envelopes", wait(g));
      const mates = g.seats.map((s, i) => [s, i]).filter(([s, i]) => i !== g.me && s.role);
      const others = g.cants - 1;
      const text = {
        can: `<h2 class="goodtext">You're a can.</h2><p>Pass seven good policies, or get the heaps grubby can't sacked. There ${g.cants === 1 ? "is" : "are"} ${g.cants} can'ts among the ${g.n} of you.</p><p>Once ${g.xAfter} dodgy policies have passed, don't let the heaps grubby can't take the chair with shares at $${g.line} or more.</p>`,
        cant: `<h2 class="dodgytext">You're a dodgy can't.</h2><p>Pretend to be a can. Your people: ${mates.map(([s, i]) => `<b>${nm(g, i)}</b>${s.role === "heaps" ? " (the heaps grubby can't, who doesn't know you're helping)" : ""}`).join(", ")}.</p><p>Once ${g.xAfter} dodgy policies have passed, the heaps grubby can't can win from the chair if shares are at $${g.line} or more. Help get them there without giving them away.</p>`,
        heaps: `<h2 class="dodgytext">You're the heaps grubby can't.</h2><p>Don't get caught. ${others === 1 ? "One dodgy can't is" : others + " dodgy can'ts are"} on your side and know who you are, but you don't know them. An audit will show you as a can.</p><p><b>Your big move:</b> once ${g.xAfter} dodgy policies have passed, take the chair with shares at $${g.line} or more and you can rename the company "X" and win.</p>`,
      }[me.role];
      return text + (mine ? `<button class="btn go" data-k="ready">Take my seat</button>` : `<p class="small">${wait(g)}</p>`);
    }
    case "pick":
      if (!mine) return head(`${chair} is in the chair`, g.xReady ? `If they're the heaps grubby can't, they can become X and win right now.` : "They're choosing a mover and a shaker to bring policies to the table.");
      return head("You're in the chair", "Tap a mover, then a shaker. The mover's policy moves the share price. The shaker's shakes up brand sentiment." + (me.role === "heaps" && !g.canRebrand && g.bad >= g.xAfter ? ` Shares need to be at $${g.line} before you can become X.` : "")) + (g.canRebrand ? `<button class="btn bad" data-k="rebrand">Rename the company "X" and win</button>` : "") + `<button class="btn go" data-k="movers" ${ui.pick.length === 2 ? "" : "disabled"}>${ui.pick.length === 2 ? `${nm(g, ui.pick[0])} to move, ${nm(g, ui.pick[1])} to shake` : ui.pick.length ? "Now a shaker" : "Choose a mover"}</button>` + (ui.pick.length === 2 ? `<button class="btn" data-k="swap">Swap them</button>` : "");
    case "vote":
      return head(`${nm(g, g.movers[0])} to move, ${nm(g, g.movers[1])} to shake?`, `${chair}'s pick. ` + (mine ? `Do you back them?${g.failed ? " If this fails, shares drop $1." : ""}` : me && !me.out ? `You voted ${g.myVote ? "for" : "against"}. ${wait(g)}` : wait(g))) + (mine ? yesNo() : "");
    case "spill": {
      const t = nm(g, g.spill.target);
      return head(`Should ${t} resign?`, mine ? `${nm(g, g.spill.by)} called the vote. More than half must agree. If ${t} is a can, sacking them passes a dodgy policy.` : wait(g)) + (mine ? yesNo("Sack them", "Keep them") : "");
    }
    case "reveal": {
      const r = g.reveal;
      if (r.kind === "agm") return head("No clear answer", `It's down to ${names(g, r.top)}.`);
      return head(r.kind === "vote" ? (r.ok ? "Vote passed" : "Vote failed") : r.ok ? `${nm(g, g.spill.target)} is out` : `${nm(g, g.spill.target)} survives`, `${r.yes} for, ${r.no} against.`);
    }
    case "movers":
      if (g.mySent) return head("Sent to the chair", wait(g)) + memo(g.mySent, { one: true, via: myVia });
      if (!mine) return head(`${two} are choosing`, "Each was dealt two secret policies and sends one to the chair.");
      return head("Send one to the chair", `You're the ${job ? "shaker, so yours would change brand sentiment" : "mover, so yours would change the share price"}. The other goes in the bin. Only you see these.`) + cards(g.myHand, "Send this one", null, g.myHand.map(() => myVia));
    case "chair":
      if (!mine) return head(`${chair} is deciding`, `They have one policy from the mover and one from the shaker. One will pass.`) + (g.mySent ? `<p class="small">You sent: ${esc(g.mySent.text)}</p>` : "");
      return head("Pass one of these", `Shares are at $${g.price} and brand sentiment is ${g.mood}. The other goes in the bin.`) + cards(g.myOptions.map((o) => o.card), "Pass this one", g.myOptions.map((o) => nm(g, o.from)), g.myOptions.map((o) => o.via));
    case "explain": {
      const passed = memo(g.passed, { one: true, via: g.via, from: nm(g, g.movers[g.via === "mood" ? 1 : 0]) });
      if (!mine) return head("Explain yourselves", wait(g)) + passed + claims(g);
      const opts = g.me === g.chair
        ? [["gg", "Both policies I got were good."], ["gd", "I got one good and one dodgy."], ["dd", "Both policies I got were dodgy."], ["none", "No comment."]]
        : [["gg-g", "I was dealt two good ones, and sent one up."], ["gd-g", "I was dealt one of each. I sent the good one."], ["gd-d", `One of each. I sent the dodgy one. ${job === 1 ? "No such thing as bad publicity." : "We needed the money."}`], ["dd-d", "I was dealt two dodgy ones. My hands were tied."], ["none", "No comment."]];
      const real = g.me === g.chair ? `You got ${g.myOptions.map((o) => (good(o.card) ? "a good one" : "a dodgy one")).join(" and ")}.` : `You were dealt ${g.myHand.map((c) => (good(c) ? "a good one" : "a dodgy one")).join(" and ")}, and sent the ${good(g.mySent) ? "good" : "dodgy"} one.`;
      return head("Explain yourself", `${real} You can tell the board anything.`) + passed + `<div class="lines">${opts.map(([k, t]) => `<button class="btn" data-k="claim-${k}" data-claim="${k}">${t}</button>`).join("")}</div>`;
    }
    case "spend": {
      if (!mine) return head(`${chair} can spend`, "An audit, a press leak or a forced resignation.") + claims(g);
      const c = g.canSpend, info = { audit: ["Audit, $1", "Tap someone to secretly check their books."], leak: ["Press leak, $1", "Tap the mover or the shaker to show everyone what they were dealt."], spill: ["Force out, $2", "Tap someone. The board votes on whether they go. Sack a can and a dodgy policy passes by itself."] };
      return head(`Spend some of the $${g.price}?`, ui.power ? info[ui.power][1] : "Or save it for a good policy.") + claims(g) +
        `<div class="row">${Object.keys(info).map((k) => `<button class="btn ${ui.power === k ? "go" : ""}" data-k="power-${k}" data-power="${k}" aria-pressed="${ui.power === k}" ${c[k].filter((i) => i !== g.me).length ? "" : "disabled"}>${info[k][0]}</button>`).join("")}</div>` +
        (ui.power ? `<button class="btn go" data-k="buy" ${ui.pick.length ? "" : "disabled"}>${ui.pick.length ? { audit: "Audit ", leak: "Leak on ", spill: "Call for the head of " }[ui.power] + nm(g, ui.pick[0]) : "Choose someone"}</button>` : "") + `<button class="btn" data-k="skip">Save the money</button>`;
    }
    case "announce": {
      if (!mine) return head(`${chair} is reading the audit`, "They can tell you anything.");
      const a = g.auditResult, t = nm(g, a.target);
      return head(`${t} is ${a.result === "cant" ? "a dodgy can't" : "a can, on paper"}`, a.result === "can" ? "The heaps grubby can't would look exactly the same. What will you tell the board?" : "What will you tell the board?") + `<div class="row"><button class="btn" data-k="ann-can" data-said="can">They're a can</button><button class="btn" data-k="ann-cant" data-said="cant">They're a can't</button><button class="btn" data-k="ann-none" data-said="none">No comment</button></div>`;
    }
    case "agm": case "runoff": {
      const title = g.phase === "agm" ? "Emergency AGM" : `${names(g, g.finalists)}: which one?`;
      if (!mine) return head(title, me && "myVote" in g ? `You named ${nm(g, g.myVote)}. ${wait(g)}` : wait(g));
      return head(title, "Last chance. Tap the person you think is the heaps grubby can't.") + `<button class="btn go" data-k="name" ${ui.pick.length ? "" : "disabled"}>${ui.pick.length ? `Name ${nm(g, ui.pick[0])}` : "Choose someone"}</button>`;
    }
    case "over": return ending(m, g);
  }
  return "";
}
const yesNo = (y = "For", n = "Against") => `<div class="row"><button class="btn go" data-k="yes">${y}</button><button class="btn" data-k="no">${n}</button></div>`;
const cards = (list, label, from, via) => `<div class="memos">${list.map((c, i) => memo(c, { i, sel: ui.card === i, from: from && from[i], via: via[i] })).join("")}</div><button class="btn go" data-k="usecard" ${ui.card == null ? "disabled" : ""}>${ui.card == null ? "Tap a policy" : label}</button>`;

let endSeen = "";
function ending(m, g) {
  const r = g.result, me = g.seats[g.me], won = me && (me.role === "can") === (r.side === "cans");
  const title = r.side === "cans" ? "The cans win" : "The can'ts win", heaps = g.seats.findIndex((s) => s.role === "heaps");
  const letters = [...g.company].map((c, i) => `<i style="--i:${i}">${c === " " ? "&nbsp;" : esc(c)}</i>`).join("");
  const key = code + g.feed[g.feed.length - 1].n, replay = endSeen !== key; endSeen = key;
  return `<h2 class="${r.side === "cans" ? "goodtext" : "dodgytext"}">${title}${me ? (won ? ", and so do you" : ". You don't") : ""}</h2>
    ${r.x ? `<div class="xsign" aria-label="The company is now called X">${replay ? `<span class="old" aria-hidden="true">${letters}</span>` : ""}<span class="new" ${replay ? "" : `style="animation:none;opacity:1"`} aria-hidden="true">X</span></div>` : ""}
    <p>${esc(r.text)}${r.how === "takeover" || r.how === "rebrand" || r.how === "policies" ? ` ${nm(g, heaps)} was the heaps grubby can't.` : ""}</p>
    <ul class="news">${r.headlines.slice(0, 4).map((h) => `<li>${esc(h)}</li>`).join("")}</ul>
    <details ${ui.truth ? "open" : ""} data-truth><summary>What really happened</summary><ol class="truth">${g.history.map((h) => truth(g, h)).join("")}</ol></details>
    <div class="row">${m.host ? `<button class="btn go" data-k="again">Play again</button>` : `<p>The host can start another.</p>`}<button class="btn" data-k="leave">Leave</button></div>`;
}
function truth(g, h) {
  const w = (c) => `<span class="${good(c) ? "goodtext" : "dodgytext"}">${good(c) ? "good" : "dodgy"}</span>`, fib = `<span class="fib">Lied about it.</span>`;
  const bits = h.movers.map((i) => {
    const n = h.hands[i].filter(good).length, real = ["dd", "gd", "gg"][n] + (good(h.sent[i]) ? "-g" : "-d"), c = h.claims[i];
    return `${nm(g, i)} had ${w(h.hands[i][0])} and ${w(h.hands[i][1])}, sent ${w(h.sent[i])}. ${c && c !== "none" && c !== real ? fib : ""}`;
  });
  const n = h.options.filter((o) => good(o.card)).length, c = h.claims[h.chair];
  bits.push(`${nm(g, h.chair)} passed ${w(h.passed)} from ${nm(g, h.movers[h.via === "mood" ? 1 : 0])}. ${c && c !== "none" && c !== ["dd", "gd", "gg"][n] ? fib : ""}`);
  if (h.audit) { const a = h.audit; bits.push(`${nm(g, a.by)} audited ${nm(g, a.target)}. ${a.said !== "none" && a.said !== a.result ? fib : ""}`); }
  if (h.backfire) bits.push(`The board sacked ${nm(g, h.backfire.target)}, who was a can, so a ${w(h.backfire.card)} policy passed by itself.`);
  return `<li><b>Meeting ${h.meeting}</b><br>${bits.join("<br>")}</li>`;
}

function tick() {
  const el = $(".clock"); if (!el) return;
  if (!endAt) { el.textContent = ""; return; }
  const s = Math.max(0, Math.ceil((endAt - Date.now()) / 1000)); el.textContent = s + "s"; el.classList.toggle("hurry", s <= 10);
}
setInterval(tick, 500);

// ---------- Table talk
function openTalk() {
  const g = room.game, me = g.seats[g.me], body = $("#talkBody"); $("#talkT").textContent = me.out ? "Pick a sign" : lineWaiting ? "Who?" : "Approved phrases";
  if (me.out) body.innerHTML = `<div class="lines">${room.placards.map((p) => `<button class="btn" data-sign="${p.id}">${esc(p.text)}</button>`).join("")}</div>`;
  else if (lineWaiting) body.innerHTML = `<div class="lines">${g.seats.map((s, i) => (i === g.me ? "" : `<button class="btn" data-who="${i}">${esc(lineWaiting.text.replace("{}", s.name))}</button>`)).join("")}</div>`;
  else body.innerHTML = `<div class="lines">${room.lines.map((l) => `<button class="btn" data-line="${l.id}">${esc(l.text.replace(/\{\}\.?/, "…"))}</button>`).join("")}</div>`;
  if (!$("#talk").open) $("#talk").showModal();
  $("#talk").scrollTop = 0;
}
$("#talk").addEventListener("close", () => (lineWaiting = null));
$("#talkBody").onclick = (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.line) { const l = room.lines.find((x) => x.id === b.dataset.line); if (l.text.includes("{}")) { lineWaiting = l; openTalk(); return; } act({ do: "say", line: l.id }); }
  else if (b.dataset.who) act({ do: "say", line: lineWaiting.id, target: +b.dataset.who });
  else if (b.dataset.sign) act({ do: "placard", sign: b.dataset.sign });
  $("#talk").close();
};

// ---------- Taps
app.addEventListener("toggle", (e) => { if (e.target.matches("[data-truth]")) ui.truth = e.target.open; }, true);
app.addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b || b.disabled) return;
  const k = b.dataset.k, d = b.dataset, g = room && room.game;
  if (d.seat) {
    const i = +d.seat, max = selectable(g).max;
    ui.pick = ui.pick.includes(i) ? ui.pick.filter((x) => x !== i) : [...ui.pick, i].slice(-max);
    return draw();
  }
  if (d.card) { ui.card = +d.card; return draw(); }
  if (d.claim) return act({ do: "claim", claim: d.claim });
  if (d.power) { ui.power = ui.power === d.power ? null : d.power; ui.pick = []; return draw(); }
  if (d.said) return act({ do: "announce", said: d.said });
  switch (k) {
    case "create": return enter(newCode());
    case "solo": return enter(newCode(), true);
    case "rules": return $("#rules").showModal();
    case "leave": return leave();
    case "rename": { const p = await P.ask(); if (p) enter(code); return; }
    case "share": {
      const url = location.origin + location.pathname + "?room=" + code.toUpperCase();
      if (navigator.share && matchMedia("(pointer:coarse)").matches) { try { await navigator.share({ title: "Heaps Dodgy Can't", text: "You're on the board. Room " + code.toUpperCase(), url }); } catch {} return; }
      try { await navigator.clipboard.writeText(url); toast("Link copied."); } catch { prompt("Copy this link:", url); }
      return;
    }
    case "kick": return send({ type: "kick", i: +d.i });
    case "fewer": return send({ type: "seats", n: room.seats - 1 });
    case "more": return send({ type: "seats", n: room.seats + 1 });
    case "start": return send({ type: "start" });
    case "again": return send({ type: "again" });
    case "role": showRole = !showRole; return draw();
    case "talk": return openTalk();
    case "ready": return act({ do: "ready" });
    case "movers": return act({ do: "movers", movers: ui.pick });
    case "rebrand": return act({ do: "rebrand" });
    case "yes": return act({ do: "vote", yes: true });
    case "no": return act({ do: "vote", yes: false });
    case "usecard": return act({ do: g.phase === "movers" ? "send" : "pass", card: ui.card });
    case "swap": ui.pick.reverse(); return draw();
    case "buy": return act({ do: "buy", power: ui.power, target: ui.pick[0] });
    case "skip": return act({ do: "skip" });
    case "name": return act({ do: "name", target: ui.pick[0] });
  }
});
const asked = (new URLSearchParams(location.search).get("room") || "").toLowerCase();
home();
if (/^[a-z]{4}$/.test(asked)) enter(asked);
})();
