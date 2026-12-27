// Hangman, the page. The server (src/hangman/room.js) runs the game; this draws what it sends and sends back taps.
(function () {
"use strict";
const $ = (s, el = document) => el.querySelector(s), app = $("#app"), P = window.JGPlayer;
const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = { get(k, d) { try { return localStorage.getItem("hangman." + k) || d; } catch { return d; } }, set(k, v) { try { localStorage.setItem("hangman." + k, v); } catch {} } };
const LEVELS = [["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]], MODES = [["same", "Same word"], ["swap", "Swap words"]];
const ABOUT = { same: "You both guess the same hidden word. Fewest wrong guesses wins the round.", swap: "You each set a word for the other to guess, then race to solve them." };

let ws = null, room = null, code = "", create = null, tries = 0, notice = "";
let mode = store.get("mode", "same") === "swap" ? "swap" : "same", level = LEVELS.some(([l]) => l === store.get("level")) ? store.get("level") : "medium";
let startAt = 0, draft = { word: "", hint: "" }, seen = {}, sent = new Set(), roundKey = "";

P.mount($("#playerChip"));
$("#rulesBtn").onclick = () => $("#rules").showModal();
let lastId = P.id(), was = "";
P.onChange((p) => {
  // signing out hands this seat to nobody; signing in to a kept name carries the seat along
  if (p.id !== lastId) { was = lastId; lastId = p.id; }
  if (code && p.name) hello();
});

let toastT;
function toast(t) { const el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), 3500); }
function announce(t) { const el = $("#say"); if (el.textContent !== t) el.textContent = t; }

// ---------- Getting into a game
const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => "bcdfghjkmnpqrstvwxz"[n % 19]).join("");
async function enter(c, make) {
  if (!(await P.ensure({ help: "Shown to whoever you're playing." }))) { home(); return; }
  code = c; create = make || null; room = null; notice = ""; seen = {}; roundKey = ""; draft = { word: "", hint: "" };
  history.replaceState(null, "", "?room=" + c.toUpperCase());
  app.innerHTML = `<p class="front note">Finding a clean page…</p>`;
  connect();
}
function leave(why) { const s = ws; ws = null; if (s) s.close(); code = ""; room = null; create = null; history.replaceState(null, "", location.pathname); home(why); }
function hello() { send({ type: "hello", player: P.id(), name: P.name(), ...(create ? { create } : {}), ...(was ? { was } : {}) }); }
function connect() {
  const old = ws; ws = null; if (old) try { old.close(); } catch {}
  const s = ws = new WebSocket(`${location.protocol === "http:" ? "ws" : "wss"}://${location.host}/api/hangman/${code}/ws`);
  s.onopen = () => { tries = 0; sent.clear(); hello(); };
  s.onmessage = (e) => { if (s === ws) got(JSON.parse(e.data)); };
  s.onclose = () => {
    if (s !== ws) return;
    if (tries++ > 0) toast("Lost the connection. Trying again…");
    setTimeout(() => { if (s === ws && code) connect(); }, Math.min(8000, 400 * 2 ** tries));
  };
}
function send(m) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } if (m.type !== "ping" && m.type !== "hello") toast("Reconnecting. Try that again in a second."); return false; }
setInterval(() => send({ type: "ping" }), 25000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && code && ws && ws.readyState > 1) connect(); });

async function got(m) {
  if (m.type === "idea") { draft.word = m.word.toLowerCase(); draw(); const i = $("#wordIn"); if (i) i.focus(); return; }
  if (m.type === "error") {
    if (m.fatal === "taken") { code = newCode(); history.replaceState(null, "", "?room=" + code.toUpperCase()); connect(); }
    else if (m.fatal === "name") { if (await P.ask({ message: m.text })) hello(); else leave(); }
    else if (m.fatal) leave(m.text);
    else { notice = m.text; sent.clear(); draw(); toast(m.text); }
    return;
  }
  if (m.type !== "room") return;
  room = m; create = null; was = ""; notice = "";
  const g = m.game;
  if (g) {
    const key = g.round + g.phase + g.score;
    if (g.phase === "play") startAt = performance.now() + g.wait;
    if (key !== roundKey) { roundKey = key; sent.clear(); if (g.phase === "words" && !g.set[0]) draft = { word: "", hint: "" }; }
    if (g.me) for (const c of g.me.guessed) sent.delete(c);
  }
  if (m.badges) JGBadges.show(m.badges);
  draw();
}

// ---------- The drawing: seven strokes, one per wrong guess
const face = (d) => `<path class="s" style="stroke-width:3" d="${d}"/>`;
const PARTS = [
  `<path class="s" pathLength="1" d="M14 203q34-4 78 0M40 202q-3-92 1-187"/>`,
  `<path class="s" pathLength="1" d="M33 17q50-4 107-1M42 52q17-15 35-35"/>`,
  `<path class="s" pathLength="1" d="M134 17q2 14 0 31"/>`,
  `<path class="s" pathLength="1" d="M135 48c-13-1-21 8-20 20 0 12 9 20 20 20 12 0 20-9 20-20 0-13-8-21-22-20"/>`,
  `<path class="s" pathLength="1" d="M135 89q-3 24 0 49"/>`,
  `<path class="s" pathLength="1" d="M134 101q-13 9-23 24M135 101q13 8 24 22"/>`,
  `<path class="s" pathLength="1" d="M135 138q-8 19-20 35M135 138q9 20 21 34"/>`,
];
const FACES = { calm: "M128 64v3M142 64v3M129 78q6 2 12 0", worried: "M128 64v3M142 64v3M128 80q7-7 14 0", out: "M125 62l6 6M131 62l-6 6M139 62l6 6M145 62l-6 6M129 80q6-4 13 0" };
const FREE = `<g class="free"><path class="s" d="M135 80c-13-1-21 8-20 20 0 12 9 20 20 20 12 0 20-9 20-20 0-13-8-21-22-20M135 121q-2 20 0 42M134 133q-14-9-24-25M135 133q14-10 24-26M135 163q-7 18-15 38M135 163q8 18 17 38"/>${face("M128 96v3M142 96v3M126 105q9 9 18 0")}</g>`;
function figure(who, b, name) {
  const n = b.misses, saved = b.status === "saved", from = seen[who] ?? n; seen[who] = n;
  const parts = PARTS.map((p, i) => (saved && i > 2 ? "" : i < n ? `<g class="${i >= from ? "new" : ""}">${p}</g>` : saved ? "" : p.replace(/class="s"/, 'class="s ghost"').replace(' pathLength="1"', ""))).join("");
  const f = saved ? FREE : n > 3 ? face(FACES[b.status === "hanged" ? "out" : n > 5 ? "worried" : "calm"]) : "";
  return `<svg class="fig" viewBox="0 0 176 210" role="img" aria-label="${esc(name)}: ${n} wrong of ${PARTS.length}">${parts}${f}</svg>`;
}

// ---------- Screens
const seg = (k, list, cur) => `<div class="seg">${list.map(([v, l]) => `<button type="button" data-k="${k}" data-v="${v}" aria-pressed="${v === cur}">${l}</button>`).join("")}</div>`;
function home(why) {
  document.title = "Hangman · Games";
  put(`<div class="front">
    <div class="title"><h1>Hang<wbr>man</h1>${figure("front", { misses: 5, status: "" }, "Drawing")}</div>
    ${why ? `<p class="note" role="alert"><b>${esc(why)}</b></p>` : ""}
    <fieldset class="pick"><legend>What are you guessing?</legend>${seg("mode", MODES, mode)}<p class="note">${ABOUT[mode]}</p></fieldset>
    <button class="btn go" data-k="friend">Invite a friend</button>
    <fieldset class="pick"><legend>Or play the bot</legend>${seg("level", LEVELS, level)}<button class="btn" data-k="solo">Play the bot</button></fieldset>
    <form class="code" data-k="join"><label class="field">Been given a code?<input id="codeIn" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD"></label><button class="btn">Join</button></form>
  </div>`);
}
const link = () => location.origin + location.pathname + "?room=" + code.toUpperCase();
function lobby() {
  put(`<div class="front">
    <h1 class="big">Send this link to whoever you're playing</h1>
    <p class="url">${esc(link())}</p>
    <div class="row"><button class="btn go" data-k="share">Send the link</button></div>
    <p class="note">Or tell them the code: <b>${code.toUpperCase()}</b>. The game starts by itself when they join.</p>
    <p class="note">You're playing ${room.mode === "swap" ? "swap words" : "same word"}, first to three rounds.</p>
    <fieldset class="pick"><legend>Nobody around?</legend>${seg("level", LEVELS, level)}<button class="btn" data-k="bot">Play the bot instead</button></fieldset>
    <div><button class="link" data-k="leave">Back</button></div>
  </div>`);
}
const them = () => esc(room.them.name);
function scoreBar(g) {
  const pips = (n) => `<span class="pips" aria-label="${n} ${n === 1 ? "round" : "rounds"} won">${Array.from({ length: g.wins }, (_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")}</span>`;
  return `<div class="score"><div class="side"><span class="nm">You</span>${pips(g.score[0])}</div><span class="rnd">Round ${g.round}</span><div class="side them">${pips(g.score[1])}<span class="nm">${them()}</span></div></div>`;
}
const gone = () => {
  const t = room.them;
  if (t.cover) return `<p class="note">The bot is filling in for ${them()} until they're back.</p>`;
  if (t.on) return "";
  return t.away ? `<div class="row"><p class="note">${them()} has dropped out.</p><button class="btn" data-k="cover">Let the bot fill in</button></div>` : `<p class="note">${them()} has lost their connection. They can come back with the same link.</p>`;
};
function words(g) {
  if (g.set[0]) return put(`${scoreBar(g)}<div class="front"><h1 class="big">${esc(g.yourWord)}</h1><p class="note">That's the word ${them()} has to guess. Waiting for theirs…</p>${gone()}</div>`);
  put(`${scoreBar(g)}<form class="front" data-k="word"><h1 class="big">Set a word for ${them()}</h1>
    <label class="field">Your word or phrase<input id="wordIn" maxlength="40" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="done"></label>
    <div><button type="button" class="link" data-k="idea">Pick one for me</button></div>
    <label class="field">Hint, if you're feeling kind<input id="hintIn" maxlength="40" autocomplete="off" enterkeyhint="done"></label>
    ${notice ? `<p class="note" role="alert"><b>${esc(notice)}</b></p>` : ""}
    <button class="btn go">Set the word</button>
    <p class="note">${g.set[1] ? `${them()} has set yours.` : `${them()} is still thinking of yours.`} Short words with odd letters are the hardest.</p>${gone()}</form>`);
}

const secs = (ms) => (ms < 60000 ? (ms / 1000).toFixed(1) + " s" : Math.floor(ms / 60000) + " min " + Math.round((ms % 60000) / 1000) + " s");
const wrong = (n) => (n === 0 ? "no wrong guesses" : n === 1 ? "1 wrong guess" : n + " wrong guesses");
function letters(b) {
  const parts = b.mask.split(" "), full = b.word ? b.word.split(" ") : parts, long = Math.max(...parts.map((p) => p.length)), old = seen.mask || "";
  let at = 0;
  const html = parts.map((p, i) => { const h = [...p].map((c, j) => { const k = at + j; return /[A-Z_]/.test(c) ? `<span class="c ${c === "_" && b.word ? "miss" : c !== "_" && old[k] === "_" ? "pop" : ""}">${c === "_" ? (b.word ? full[i][j] : "") : c}</span>` : `<span class="p">${esc(c)}</span>`; }).join(""); at += p.length + 1; return `<span class="w">${h}</span>`; }).join("");
  seen.mask = b.mask;
  const label = (b.word || b.mask).replace(/_/g, " blank ");
  return `<div class="letters" role="img" aria-label="Word: ${esc(label)}" style="--sz:min(2.5rem,${(80 / long).toFixed(1)}vw);--szb:${long > 10 ? "2.3rem" : "3rem"}">${html}</div>${b.hint ? `<p class="hint"><span>Hint: ${esc(b.hint)}</span></p>` : ""}`;
}
function play(g) {
  if (!$(".game")) { app.innerHTML = `<div id="top"></div><div class="game"><div id="mine"></div><div id="theirs"></div><div id="word"></div><div id="foot"></div></div>`; htmlNow = ""; panels = {}; }
  if (seen.round !== g.round + "/" + g.score) { if (g.phase === "play") seen = { round: g.round + "/" + g.score }; }
  const me = g.me, t = g.them, wait = startAt - performance.now(), over = g.phase === "result";
  panel("top", scoreBar(g));
  const leftN = g.lives - me.misses;
  panel("mine", figure("me", me, "You") + `<p class="left"><span>${me.status === "saved" ? "Saved!" : me.status === "hanged" ? "Out of guesses" : leftN === 1 ? "Last chance" : leftN + " wrong guesses left"}</span></p>`);
  let theirLine;
  if (t.mask && (g.mode === "swap" || t.status || over)) {
    const tried = [...t.guessed].filter((c) => !t.word.includes(c));
    theirLine = `<span class="mini">${[...t.word].map((c) => (!/[A-Z]/.test(c) || t.guessed.includes(c) ? `<b>${esc(c)}</b>` : `<u>${c}</u>`)).join("")}</span>${tried.length ? `<br><span class="tried" aria-label="Wrong letters">${tried.map((c) => `<s>${c}</s>`).join("")}</span>` : ""}`;
  } else theirLine = `<span>${t.status === "saved" ? "Solved it" : t.status === "hanged" ? "Out of guesses" : `${t.found} of ${t.total} letters`}</span>`;
  panel("theirs", figure("them", t, room.them.name) + `<p class="left">${theirLine}</p>`);
  panel("word", !over && wait > 0 ? `<p class="count">${Math.min(3, Math.ceil(wait / 1000))}</p>` : letters(me));
  if (!over && wait > 0) { clearTimeout(play.t); play.t = setTimeout(draw, 100); }
  if (over) return panel("foot", ending(g));
  if (me.status) return panel("foot", `<div class="end"><p class="big ${me.status === "hanged" ? "lose" : ""}">${me.status === "saved" ? "Got it!" : "Hanged!"}</p><p>${me.status === "saved" ? `${wrong(me.misses)[0].toUpperCase() + wrong(me.misses).slice(1)}, in ${secs(me.ms)}.` : `The word was ${esc(me.word)}.`} ${them()} is still going.</p>${gone()}</div>`);
  panel("foot", `<div class="keys ${wait > 0 ? "hold" : ""}">${["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"].map((r) => `<div>${[...r].map((c) => {
    const used = me.guessed.includes(c), hit = used && me.mask.includes(c);
    return `<button type="button" class="key ${used ? (hit ? "yes" : "no") : ""}" data-k="key" data-v="${c}" ${used || wait > 0 ? "disabled" : ""} aria-label="${c}${used ? (hit ? ", in the word" : ", not in the word") : ""}">${c}</button>`; }).join("")}</div>`).join("")}</div>${gone()}`);
}
function ending(g) {
  const { won, by } = g.last, me = g.me, t = g.them, n = them();
  const why = by === "none" ? (me.status === "saved" ? "Dead level, right down to the clock. Nobody scores." : "Neither of you got it. Nobody scores.")
    : by === "saved" ? (won ? `You got yours and ${n} didn't.` : `${n} got it and you didn't.`)
    : by === "misses" ? `${wrong(me.misses)[0].toUpperCase() + wrong(me.misses).slice(1)} to ${n}'s ${t.misses || "none"}.`
    : `Level on wrong guesses, but ${won ? "you were" : n + " was"} ${secs(Math.abs(me.ms - t.ms))} faster.`;
  const head = g.won != null ? (g.won ? "You win the match!" : `${n} wins the match`) : won == null ? "No winner" : won ? "Your round!" : `${n}'s round`;
  announce(`${head.replace(/&#39;/g, "'")}. ${me.word}`);
  const other = g.mode === "swap" ? "same" : "swap";
  return `<div class="end"><p class="big ${won === false ? "lose" : ""}">${head}</p><p>${why}${g.won != null ? ` Final score ${g.score[0]} to ${g.score[1]}.` : ""}</p>
    <div class="row">${g.ready[0] ? `<p class="note">Waiting for ${n}…</p>` : g.won != null
      ? `<button class="btn go" data-k="next">Rematch</button><button class="btn" data-k="other" data-v="${other}">Rematch with ${other === "swap" ? "swapped words" : "the same word"}</button>` : `<button class="btn go" data-k="next">Next round</button>`}</div>
    ${!g.ready[0] && g.ready[1] && !room.them.bot && !room.them.cover ? `<p class="note">${n} is ready.</p>` : ""}${gone()}
    ${g.won != null ? `<button class="link" data-k="leave">Leave this game</button>` : ""}</div>`;
}

// ---------- Putting it on the page. Parts that haven't changed are left alone, so typing and animations aren't interrupted.
let htmlNow = "", panels = {};
function panel(id, html) { if (panels[id] === html) return; keepFocus(() => { panels[id] = html; $("#" + id).innerHTML = html; }); }
function put(html) {
  if (htmlNow !== html || $(".game")) keepFocus(() => { htmlNow = html; app.innerHTML = html; });
  for (const [id, k] of [["wordIn", "word"], ["hintIn", "hint"]]) { const el = $("#" + id); if (el) { if (el.value !== draft[k]) el.value = draft[k]; el.oninput = () => { draft[k] = el.value; }; } }
}
function keepFocus(fn) {
  const a = document.activeElement, inside = app.contains(a), id = a?.id, k = a?.dataset?.k, v = a?.dataset?.v, code = $("#codeIn")?.value, at = inside && a.selectionStart;
  fn();
  if (code && $("#codeIn")) $("#codeIn").value = code;
  if (!inside || app.contains(document.activeElement)) return;
  const el = id ? document.getElementById(id) : k ? [...app.querySelectorAll("[data-k]")].find((x) => x.dataset.k === k && x.dataset.v === v) : null;
  if (el && !el.disabled) { if (id && id in { wordIn: 1, hintIn: 1 }) el.value = draft[id === "wordIn" ? "word" : "hint"]; el.focus({ preventScroll: true }); if (typeof at === "number") try { el.setSelectionRange(at, at); } catch {} }
}
function draw() {
  if (!code) return;
  if (!room) return;
  const g = room.game;
  document.title = (room.them ? `Hangman with ${room.them.name}` : "Hangman") + " · Games";
  if (!g) lobby(); else if (g.phase === "words") words(g); else play(g);
}

// ---------- Taps and keys
function letter(c) {
  const g = room?.game;
  if (!g || g.phase !== "play" || g.me.status || performance.now() < startAt || g.me.guessed.includes(c) || sent.has(c)) return;
  if (send({ type: "guess", letter: c })) sent.add(c);
}
app.addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-k]"); if (!b) return;
  const { k, v } = b.dataset;
  if (k === "key") letter(v);
  else if (k === "mode") { mode = v; store.set("mode", v); home(); }
  else if (k === "level") { level = v; store.set("level", v); room ? lobby() : home(); }
  else if (k === "friend") enter(newCode(), { mode });
  else if (k === "solo") enter(newCode(), { mode, bot: level });
  else if (k === "bot") send({ type: "bot", level });
  else if (k === "leave") leave();
  else if (k === "idea" || k === "next" || k === "cover") send({ type: k });
  else if (k === "other") send({ type: "mode", mode: v });
  else if (k === "share") {
    if (navigator.share && matchMedia("(pointer:coarse)").matches) { try { await navigator.share({ title: "Hangman", text: `${P.name()} wants a game of hangman.`, url: link() }); } catch {} return; }
    try { await navigator.clipboard.writeText(link()); toast("Link copied."); } catch { prompt("Copy this link:", link()); }
  }
});
app.addEventListener("submit", (e) => {
  e.preventDefault();
  if (e.target.dataset.k === "join") { const c = $("#codeIn").value.trim().toLowerCase(); if (/^[a-z]{4}$/.test(c)) enter(c); else toast("Codes are four letters."); }
  else if (e.target.dataset.k === "word") send({ type: "word", word: draft.word, hint: draft.hint });
});
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || document.querySelector("dialog[open]") || e.target.closest?.("input")) return;
  if (/^[a-z]$/i.test(e.key)) letter(e.key.toUpperCase());
});

const asked = (new URLSearchParams(location.search).get("room") || "").toLowerCase();
if (/^[a-z]{4}$/.test(asked)) enter(asked); else home();
})();
