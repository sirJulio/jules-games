// Badges in the browser: keeps what this player has earned, tells them about new ones, and draws the shelf.
// player.js loads this on every page that has the sign-in button, and holds calls made before it arrives.
//
//   JGBadges.finish(game, facts)  a game ended (won or not). What each game sends is in badge-list.mjs, under RULES
//   JGBadges.past(game, list)     once per device: finished games from before badges existed
//   JGBadges.sync()               ask the server for anything new
//   JGBadges.show(ids)            badges the server just awarded (Heaps Dodgy Can't)
//   JGBadges.pins(ids)            small badges to put beside a name, as HTML
//   JGBadges.open()               the shelf
import { GROUPS, BADGES, earnedBy } from "./badge-list.mjs";
import { badgeSvg } from "./badge-art.mjs";

const KEY = "jg.badges", P = window.JGPlayer;
const da = () => P.lang?.() === "da";
const T = {
  fresh: ["New badge", "Nyt mærke"], many: [(n) => `${n} new badges`, (n) => `${n} nye mærker`], already: ["You'd already earned these. They're on your shelf.", "Dem havde du allerede fortjent. De ligger på din hylde."],
  title: ["badges", "mærker"], mine: ["My badges", "Mine mærker"], count: [(a, b) => `${a} of ${b} earned`, (a, b) => `${a} af ${b} opnået`],
  not: ["Not earned yet", "Ikke opnået endnu"], on: ["Earned", "Opnået"], pin: ["Pin to my name", "Fastgør til mit navn"], unpin: ["Unpin", "Fjern"], full: ["Three pinned already", "Tre er allerede fastgjort"],
  hint: ["Tap a badge to see how it's earned. Pin up to three to show beside your name.", "Tryk på et mærke for at se, hvordan du får det. Fastgør op til tre ved dit navn."],
  keep: ["These live on this device only. Add a PIN to your name to keep them.", "De findes kun på denne enhed. Tilføj en PIN til dit navn for at beholde dem."],
  close: ["Close", "Luk"], offline: ["Couldn't reach the server. Try again in a moment.", "Kunne ikke nå serveren. Prøv igen om lidt."],
  bronze: ["Bronze", "Bronze"], silver: ["Silver", "Sølv"], gold: ["Gold", "Guld"],
};
const t = (k, ...a) => { const v = T[k][da() ? 1 : 0]; return typeof v === "function" ? v(...a) : v; };
const esc = (x) => String(x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------- What this device knows, per player: {have:{id:time}, unsent:[ids], marks:{key:[values]}, pins:[ids], hidden:[groups], synced}
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
let all = load();
const blank = () => ({ have: {}, unsent: [], marks: {}, pins: [], hidden: ["dodgy"], synced: 0 });
const me = (id = P.id()) => (all[id] = Object.assign(blank(), all[id]));
function save() {
  const ids = Object.keys(all), keep = P.id();
  if (ids.length > 6) for (const id of ids.filter((x) => x !== keep).slice(0, ids.length - 6)) delete all[id];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch {}
}
addEventListener("storage", (e) => { if (e.key === KEY) all = load(); });
const marker = (m) => (key, value) => {
  const list = m.marks[key] ||= [];
  if (value != null && !list.includes(value)) { list.push(value); if (list.length > 120) list.shift(); }
  return list;
};

// Signing in to a kept name brings this device's progress along, by the same rule player.js uses for scores
let last = P.get();
P.onChange((p) => {
  if (p.id !== last.id && p.pinned && !last.pinned && (!last.name || last.name.toLowerCase() === p.name.toLowerCase()) && all[last.id]) {
    const from = all[last.id], to = me(p.id);
    for (const [k, list] of Object.entries(from.marks)) for (const v of list) marker(to)(k, v);
    to.have = { ...from.have, ...to.have }; to.unsent = [...new Set([...to.unsent, ...from.unsent])];
    delete all[last.id]; save();
  }
  const moved = p.id !== last.id; last = p;
  if (moved) sync();
});

// ---------- Earning
function finish(game, facts) {
  const m = me(), ids = earnedBy(game, facts, marker(m)).filter((id) => !m.have[id]);
  gain(m, ids); save();
  if (ids.length) toast(ids);
  // even with nothing new to send, the saved results may add up to something (25 games together, a streak on two devices)
  return sync(1500);
}
function gain(m, ids) { for (const id of ids) { m.have[id] = Date.now(); m.unsent.push(id); } }
function past(game, list) {
  const flag = "jg.badges.past." + game;
  try { if (localStorage.getItem(flag)) return; localStorage.setItem(flag, "1"); } catch { return; }
  const m = me(), got = new Set(list.flatMap((facts) => earnedBy(game, facts, marker(m))));
  const ids = [...got].filter((id) => !m.have[id]);
  gain(m, ids); save();
  if (ids.length) { toast(ids, true); sync(); }
}

let timer = 0, waiting = null;
function sync(wait = 0) {
  clearTimeout(timer);
  waiting ||= {}; waiting.p ||= new Promise((r) => (waiting.r = r));
  const w = waiting;
  timer = setTimeout(async () => { waiting = null; w.r(await send()); }, wait);
  return w.p;
}
async function send() {
  const id = P.id(), sent = [...me(id).unsent];
  let d;
  try {
    const r = await fetch("/api/badges", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ player: id, earned: sent }), keepalive: true });
    if (!r.ok) return false;
    d = await r.json();
  } catch { return false; }
  const m = me(id), first = !m.synced, news = d.fresh.filter((x) => !m.have[x] && BADGES.has(x));
  m.unsent = m.unsent.filter((x) => !sent.includes(x));
  m.have = { ...Object.fromEntries(m.unsent.map((x) => [x, m.have[x]])), ...d.badges };
  m.pins = d.pins; m.hidden = d.hidden; m.synced = Date.now();
  save();
  if (id === P.id()) { if (news.length) toast(news, first); if (dlg) draw(); }
  return true;
}
function show(ids) {
  const m = me(), news = ids.filter((id) => BADGES.has(id) && !m.have[id]);
  for (const id of news) m.have[id] = Date.now();
  save(); if (news.length) toast(news);
}

// ---------- Its own corner of the page, so a game's styles and these can't upset each other
const host = document.createElement("div"), root = host.attachShadow({ mode: "open" });
root.innerHTML = `<style>
:host{all:initial}*{box-sizing:border-box}
.toast,dialog{font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:left}
.toast{all:unset;box-sizing:border-box;position:fixed;inset:auto auto max(16px,env(safe-area-inset-bottom)) 50%;transform:translateX(-50%);width:min(400px,calc(100vw - 24px));margin:0;padding:12px 16px;border-radius:16px;background:#1d2420;color:#fff;box-shadow:0 12px 40px #0008;display:none;gap:14px;align-items:center;cursor:pointer;z-index:9999;font:16px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.toast.on{display:flex;animation:up .45s cubic-bezier(.3,1.5,.5,1)}
.toast svg{width:72px;height:72px;display:block}.toast .row{display:flex;flex:none}.toast .row svg+svg{margin-left:-34px}
.toast small{display:block;font-size:14px;color:#cfe3d7}.toast b{display:block;font-size:18px;line-height:1.25}
@keyframes up{from{transform:translate(-50%,120%)}}
@media(prefers-reduced-motion:reduce){.toast.on{animation:none}}
dialog{border:0;padding:0;border-radius:18px;width:min(640px,calc(100vw - 20px));max-height:min(860px,calc(100dvh - 24px));background:#fffdf7;color:#1d2420;box-shadow:0 18px 60px #0007;overflow:hidden;color-scheme:light}
dialog[open]{display:flex;flex-direction:column}dialog::backdrop{background:#0008}
header{display:flex;gap:12px;align-items:center;padding:14px 16px 10px}
h2,h3,p{margin:0}h2{font-size:20px;line-height:1.2}h3{font-size:16px;display:flex;justify-content:space-between;gap:10px;padding:14px 0 2px}h3 span,.sub{font-size:14px;font-weight:400;color:#4f5c54}
.pins{margin-left:auto;display:flex;gap:2px}.pins svg{width:38px;height:38px}
.shelf{overflow-y:auto;padding:0 12px 14px 16px;flex:1;overscroll-behavior:contain;border-top:1px solid #dde3de}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(68px,1fr));gap:4px}
button{font:inherit;color:inherit;cursor:pointer}
.b{border:0;background:none;padding:4px 2px;border-radius:12px}.b svg{display:block;width:100%;max-width:84px;margin:auto}
.b.no svg{filter:grayscale(1);opacity:.3}.b[aria-pressed=true]{background:#dfeae3}
button:focus-visible{outline:3px solid #2f5d4a;outline-offset:1px}
footer{background:#e3ece6;padding:12px 16px max(12px,env(safe-area-inset-bottom));display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center}
footer div{flex:1 1 210px;min-height:66px}footer p{font-size:15px}footer .sub{font-size:14px}
.btn{min-height:44px;border-radius:999px;border:1px solid #9fb0a5;background:none;padding:0 18px;font-weight:600;font-size:15px}
.btn.go{background:#2f5d4a;border-color:#2f5d4a;color:#fff}.btn:disabled{background:#cfd8d2;border-color:#cfd8d2;color:#4a554e;cursor:default}
</style><button type="button" class="toast" role="status" popover="manual"></button>`;
document.body.append(host);

// ---------- "New badge"
const box = root.querySelector(".toast"), queue = [];
let showing = false;
function toast(ids, already) {
  if (ids.length > 2) queue.push({ ids, already }); else for (const id of ids) queue.push({ ids: [id], already });
  if (!showing) { showing = true; setTimeout(nextToast, 900); }           // let the game's own "you won" appear first
}
function nextToast() {
  const n = queue.shift();
  box.classList.remove("on"); try { box.hidePopover(); } catch {}
  if (!n) { showing = false; return; }
  const bs = n.ids.map((id) => BADGES.get(id));
  box.innerHTML = `<span class="row">${bs.slice(0, 3).map((b) => badgeSvg(b, b.colour)).join("")}</span><span>${bs.length === 1
    ? `<small>${t("fresh")}</small><b>${esc(bs[0].name)}</b><small>${esc(bs[0].quip)}</small>`
    : `<b>${t("many", bs.length)}</b><small>${n.already ? t("already") : esc(bs.map((b) => b.name).join(", "))}</small>`}</span>`;
  try { box.showPopover(); } catch {}                                     // on top of any open dialog
  box.classList.add("on");
  setTimeout(nextToast, 5200);
}
box.onclick = () => open();

// ---------- The shelf
let dlg = null, cur = null;
function open() {
  if (dlg) return;
  dlg = document.createElement("dialog"); dlg.setAttribute("aria-labelledby", "t");
  dlg.innerHTML = `<header><div><h2 id="t"></h2><p class="sub" id="n"></p></div><span class="pins"></span></header><div class="shelf"></div><footer></footer>`;
  root.append(dlg);
  dlg.addEventListener("close", () => { dlg.remove(); dlg = null; cur = null; });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  // games listen for keys on the whole page; the shelf keeps its own
  dlg.addEventListener("keydown", (e) => e.stopPropagation());
  draw(); dlg.showModal(); sync();
}
function draw() {
  const m = me(), q = (s) => dlg.querySelector(s), groups = GROUPS.filter((g) => !m.hidden.includes(g.id)), total = groups.reduce((n, g) => n + g.badges.length, 0);
  const focus = root.activeElement?.dataset?.id;
  const got = groups.reduce((n, g) => n + g.badges.filter((b) => m.have[b.id]).length, 0), name = P.name();
  q("#t").textContent = name ? `${name}${/s$/i.test(name) && da() ? "'" : da() ? "s" : "'s"} ${t("title")}` : t("mine");
  q("#n").textContent = t("count", got, total);
  q(".pins").innerHTML = m.pins.map((id) => BADGES.get(id)).filter(Boolean).map((b) => badgeSvg(b, b.colour)).join("");
  q(".shelf").innerHTML = groups.map((g) => `<h3>${esc(g.name)}<span>${g.badges.filter((b) => m.have[b.id]).length} / ${g.badges.length}</span></h3><div class="grid">${g.badges.map((b) =>
    `<button type="button" class="b ${m.have[b.id] ? "" : "no"}" data-id="${b.id}" aria-pressed="${cur === b.id}" aria-label="${esc(b.name)}, ${m.have[b.id] ? t("on") : t("not")}">${badgeSvg(b, g.colour)}</button>`).join("")}</div>`).join("");
  for (const x of dlg.querySelectorAll(".b")) x.onclick = () => { cur = x.dataset.id; const top = q(".shelf").scrollTop; draw(); q(".shelf").scrollTop = top; };
  if (focus) q(`[data-id="${focus}"]`)?.focus({ preventScroll: true });
  const b = BADGES.get(cur), at = b && m.have[cur], pinned = m.pins.includes(cur);
  q("footer").innerHTML = (b ? `<div><b>${esc(b.name)}</b> <span class="sub">${t(b.tier)}</span><p>${esc(b.how)}</p><p class="sub">${at ? `${t("on")} ${new Date(at).toLocaleDateString(da() ? "da-DK" : "en-AU", { day: "numeric", month: "long", year: "numeric" })}` : t("not")}</p></div>` +
      (at ? `<button type="button" class="btn go" id="pin" ${!pinned && m.pins.length > 2 ? "disabled" : ""}>${pinned ? t("unpin") : m.pins.length > 2 ? t("full") : t("pin")}</button>` : "")
    : `<div><p>${t("hint")}</p>${P.pinned() ? "" : `<p class="sub">${t("keep")}</p>`}</div>`) + `<button type="button" class="btn" id="x">${t("close")}</button>`;
  q("#x").onclick = () => dlg.close();
  if (q("#pin")) q("#pin").onclick = () => pinTo(pinned ? m.pins.filter((x) => x !== cur) : [...m.pins, cur]);
}
async function pinTo(pins) {
  const id = P.id(), btn = dlg.querySelector("#pin"); btn.disabled = true;
  try {
    if (me(id).unsent.length) await send();                               // the server only pins what it knows was earned
    const r = await fetch("/api/badges/pins", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ player: id, pins }) });
    if (!r.ok) throw 0;
    me(id).pins = (await r.json()).pins; save();
    if (dlg) { const s = dlg.querySelector(".shelf"), top = s.scrollTop; draw(); s.scrollTop = top; }
  } catch { if (dlg) { draw(); dlg.querySelector("footer .sub:last-child").textContent = t("offline"); } }
}

// ---------- Beside a name
const pins = (ids) => (ids || []).map((id) => BADGES.get(id)).filter(Boolean)
  .map((b) => `<span role="img" aria-label="${esc(b.name)}" title="${esc(b.name)}" style="display:inline-block;width:22px;height:22px;vertical-align:middle;margin-left:3px">${badgeSvg(b, b.colour).replace("<svg ", '<svg style="display:block;width:22px;height:22px" ')}</span>`).join("");

const early = window.JGBadges?.early || [];
window.JGBadges = { finish, past, sync, show, pins, open };
for (const [fn, args] of early) window.JGBadges[fn](...args);
// the first visit picks up what was already earned; after that a quiet check now and then keeps devices in step
if (!me().synced || me().unsent.length || Date.now() - me().synced > 6 * 3600000) sync(1200);
