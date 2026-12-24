// One name + PIN sign-in for every game on games.jdunne.au. Load with <script src="/shared/player.js"></script>.
//
// A player is a random id kept in this browser, with a name. A name can be kept with a 4-digit PIN (src/players.js):
// then the same name and PIN on any device signs in as that player, scores and all, and nobody else can use the name.
//
//   JGPlayer.get()          → { id, name, pinned }
//   JGPlayer.ask(opts)      → opens the sign-in box; resolves to the player, or null if cancelled
//                             opts.message: a line to show first (e.g. why we're asking)
//   JGPlayer.signOut()      → a fresh id with no name, on this device only
//   JGPlayer.onChange(fn)   → fn(player) whenever the name, PIN or id changes (also from another tab)
//   JGPlayer.mount(el, o)   → the round name button with its menu (change name, PIN, sign out, plus o.extra items)
//   JGPlayer.setLang("da")  → Danish wording (SmukkeGammon); English otherwise
//
// Before this file, SmukkeGammon kept bg-player/bg-name/bg-pinned and Sudoku, Minesweeper and Crossword kept
// sudoku.player.v1/sudoku.name.v1. Those are read once and folded into "jg.player", and still written alongside it
// so pages that haven't moved over yet see the same player.
(function () {
  "use strict";
  if (window.JGPlayer) return;
  const KEY = "jg.player";
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} },
  };
  const json = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
  const newId = () => (crypto.randomUUID ? crypto.randomUUID() : "p" + Math.random().toString(36).slice(2, 12) + Date.now().toString(36));
  const clean = (n) => String(n || "").trim().replace(/\s+/g, " ").slice(0, 20);
  const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();

  // ---------- Strings
  const STR = {
    en: {
      title: "Your name", help: "Shown on the scoreboards and to other players, in every game on this site.",
      name: "Name", pin: "PIN (4 digits, optional)",
      pinHelp: "Add a PIN to keep your name. Enter the same name and PIN on any device to get your scores back.",
      pinHelpOn: "Your name is kept with a PIN. Enter it to change your name.",
      save: "Save", cancel: "Cancel", notYou: "Not you? Sign out on this device",
      needName: "Type a name first.", pinBad: "The PIN is 4 digits.",
      pinWrong: "That name is kept with a PIN, and this PIN doesn't match.",
      pinLocked: (n) => `Too many wrong PINs. Try again in ${n} min.`,
      pinOffline: "Couldn't check the PIN just now. Try again.",
      taken: "That name is kept with a PIN. Enter its PIN to sign in, or choose another name.",
      pinRename: "Enter your PIN to move it to the new name, or sign out if you're someone else.",
      busy: "Someone just took that name. Try another.",
      signIn: "Sign in", changeName: "Change my name", setPin: "Keep my name with a PIN", other: "Sign in as someone else",
      signOut: "Sign out on this device",
      pinOn: "PIN set: sign in on any device with your name and PIN.", pinOff: "No PIN yet: your name lives only on this device.",
      badges: "My badges",
      none: "Not signed in. Sign in to put your name on the scoreboards.",
    },
    da: {
      title: "Dit navn", help: "Vises på resultatlisterne og for andre spillere i alle spil på siden.",
      name: "Navn", pin: "PIN (4 cifre, valgfri)",
      pinHelp: "Tilføj en PIN for at beholde dit navn. Skriv samme navn og PIN på enhver enhed for at få dine point tilbage.",
      pinHelpOn: "Dit navn er låst med en PIN. Skriv den for at skifte navn.",
      save: "Gem", cancel: "Annuller", notYou: "Ikke dig? Log ud på denne enhed",
      needName: "Skriv et navn først.", pinBad: "PIN-koden skal være 4 cifre.",
      pinWrong: "Navnet er låst med en PIN, og PIN-koden passer ikke.",
      pinLocked: (n) => `For mange forkerte PIN-koder. Prøv igen om ${n} min.`,
      pinOffline: "Kunne ikke tjekke PIN-koden. Prøv igen.",
      taken: "Navnet er låst med en PIN. Skriv PIN-koden for at logge ind, eller vælg et andet navn.",
      pinRename: "Skriv din PIN for at flytte den til det nye navn, eller log ud, hvis du er en anden.",
      busy: "En anden har lige taget navnet. Prøv et andet.",
      signIn: "Log ind", changeName: "Skift mit navn", setPin: "Behold mit navn med en PIN", other: "Log ind som en anden",
      signOut: "Log ud på denne enhed",
      pinOn: "PIN sat: log ind på enhver enhed med navn og PIN.", pinOff: "Ingen PIN endnu: dit navn findes kun på denne enhed.",
      badges: "Mine mærker",
      none: "Ikke logget ind. Log ind for at komme på resultatlisterne.",
    },
  };
  let lang = "en";
  const t = (k, ...a) => { const v = (STR[lang] || STR.en)[k] ?? STR.en[k]; return typeof v === "function" ? v(...a) : v; };

  // ---------- The stored player, and the one-time move from the old keys
  let P = json(ls.get(KEY));
  if (!P || !P.id) P = migrate();
  function migrate() {
    const bgId = ls.get("bg-player"), bgName = ls.get("bg-name") || "", bgPin = ls.get("bg-pinned") || "";
    const suId = json(ls.get("sudoku.player.v1")) || "", suName = json(ls.get("sudoku.name.v1")) || "";
    // SmukkeGammon's id wins if it was used (its rooms keep scores by id); the other id's scores are moved to it on the server
    let id, other;
    if (bgId && (bgName || bgPin)) { id = bgId; other = suId; }
    else if (suId) { id = suId; other = bgId; }
    else { id = bgId || newId(); other = ""; }
    const name = clean((id === bgId ? bgName : suName) || bgName || suName);
    const p = { id, name, pinned: !!(id === bgId && bgPin && same(bgPin, name)) };
    if (other && other !== id) p.mergeFrom = other;
    write(p, true);
    return p;
  }
  function write(p, quiet) {
    P = { id: p.id, name: clean(p.name), pinned: !!p.pinned };
    if (p.mergeFrom) P.mergeFrom = p.mergeFrom;
    ls.set(KEY, JSON.stringify(P));
    // keep the old keys in step for pages that still read them
    ls.set("bg-player", P.id); ls.set("bg-name", P.name || null); ls.set("bg-pinned", P.pinned ? P.name : null);
    ls.set("sudoku.player.v1", JSON.stringify(P.id)); ls.set("sudoku.name.v1", JSON.stringify(P.name));
    if (!quiet) changed();
  }
  // Scores made under an old id on this device move to this player (the server refuses ids with a PIN).
  async function finishMerge() {
    if (!P.mergeFrom) return;
    try {
      const r = await fetch("/api/player/merge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from: P.mergeFrom, to: P.id }) });
      if (r.ok || r.status === 400) { delete P.mergeFrom; ls.set(KEY, JSON.stringify(P)); }
    } catch {}
  }
  setTimeout(finishMerge, 1500);

  const listeners = [];
  function changed() { const p = get(); for (const fn of listeners) { try { fn(p); } catch (e) { console.error(e); } } renderChips(); }
  addEventListener("storage", (e) => { if (e.key === KEY) { const n = json(e.newValue); if (n && n.id) { P = n; changed(); } } });
  const get = () => ({ id: P.id, name: P.name, pinned: P.pinned });

  // ---------- Signing in
  async function save(name, pin) {
    name = clean(name); pin = String(pin || "").trim();
    if (!name) return t("needName");
    if (pin) {
      if (!/^\d{4}$/.test(pin)) return t("pinBad");
      // scores made on this device under the same name (or no name yet) come along when signing in to a kept name
      const merge = !P.pinned && (!P.name || same(P.name, name));
      let r, j;
      try {
        r = await fetch("/api/player", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, pin, player: P.id, merge }) });
        j = await r.json();
      } catch { return t("pinOffline"); }
      if (r.status === 403) return t("pinWrong");
      if (r.status === 429) return t("pinLocked", j.wait || 10);
      if (r.status === 409) return t("busy");
      if (!r.ok || !j.player) return t("pinOffline");
      write({ id: j.player, name: j.name || name, pinned: true });
      return null;
    }
    if (P.pinned) {
      if (!same(P.name, name)) return t("pinRename");
      write({ ...P, name });                      // same name, new capitals
      return null;
    }
    try {
      const r = await fetch(`/api/player/name?name=${encodeURIComponent(name)}&player=${encodeURIComponent(P.id)}`);
      if (r.ok && (await r.json()).taken) return t("taken");
    } catch {}                                     // offline: the scoreboard checks again when a score is sent
    write({ ...P, name });
    return null;
  }
  function signOut() { write({ id: newId(), name: "", pinned: false }); }

  // ---------- The sign-in box
  // Colours come from the page's own --panel/--fg/--muted/--line/--accent/--onAccent, or --jgp-* to set them here only.
  const CSS = `
.jgp-dlg,.jgp-menu,.jgp-chip{--jb:var(--jgp-bg,var(--panel,#fff));--jf:var(--jgp-fg,var(--fg,#1d2420));--jm:var(--jgp-muted,var(--muted,#5d6a62));--jl:var(--jgp-line,var(--line,#c4c7cc));--ja:var(--jgp-accent,var(--accent,#2f5d4a));--jo:var(--jgp-on,var(--onAccent,#fff));--jfield:var(--jgp-field,var(--bg,#fff))}
.jgp-dlg{border:0;border-radius:14px;padding:20px;width:min(360px,calc(100vw - 32px));box-sizing:border-box;background:var(--jb);color:var(--jf);box-shadow:0 18px 50px rgba(0,0,0,.3);font:16px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:left}
.jgp-dlg::backdrop{background:rgba(0,0,0,.45)}
.jgp-dlg h2{margin:0 0 4px;font-size:1.2rem;color:var(--jf)}
.jgp-dlg p{margin:6px 0;font-size:.88rem;color:var(--jm)}
.jgp-dlg label{display:block;margin:12px 0 4px;font-size:.85rem;font-weight:600}
.jgp-dlg input{box-sizing:border-box;width:100%;font:inherit;font-size:1.05rem;padding:10px 12px;border-radius:8px;border:1px solid var(--jl);background:var(--jfield);color:var(--jf)}
.jgp-dlg input.jgp-pin{width:7.5em;letter-spacing:.3em}
.jgp-dlg .jgp-msg{color:var(--jgp-err,#d93025);font-weight:600}
.jgp-dlg .jgp-row{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}
.jgp-dlg button{font:inherit;font-size:.95rem;padding:9px 16px;border-radius:999px;border:1px solid var(--jl);background:transparent;color:var(--jf);cursor:pointer}
.jgp-dlg button.jgp-go{background:var(--ja);border-color:transparent;color:var(--jo);font-weight:600}
.jgp-dlg button.jgp-link{border:0;padding:4px 0;margin-top:8px;color:var(--jf);text-decoration:underline;font-size:.85rem}
.jgp-wrap{position:relative;display:inline-block;vertical-align:middle}
.jgp-chip{display:grid;place-items:center;width:36px;height:36px;padding:0;border-radius:999px;border:0;background:var(--ja);color:var(--jo);font:700 1rem system-ui,sans-serif;cursor:pointer}
.jgp-chip.jgp-out{background:transparent;color:inherit;border:1.5px solid currentColor;opacity:.8}
.jgp-chip[aria-expanded="true"]{outline:2px solid currentColor;outline-offset:2px}
.jgp-menu{position:absolute;right:0;top:100%;margin-top:8px;z-index:60;width:min(280px,calc(100vw - 32px));box-sizing:border-box;background:var(--jb);color:var(--jf);border-radius:12px;padding:12px 14px;box-shadow:0 10px 30px rgba(0,0,0,.25);display:grid;gap:6px;text-align:left;font:15px/1.35 system-ui,sans-serif;white-space:normal}
.jgp-menu[hidden]{display:none}
.jgp-mh{margin:0;font-weight:700}
.jgp-mn{margin:0 0 4px;font-size:.78rem;color:var(--jm)}
.jgp-mi{font:inherit;text-align:left;padding:8px 10px;border-radius:8px;border:0;background:transparent;color:inherit;cursor:pointer}
.jgp-mi:hover,.jgp-mi:focus-visible{background:rgba(127,127,127,.15)}`;
  let styled = false;
  function style() {
    if (styled) return; styled = true;
    const s = document.createElement("style"); s.textContent = CSS; document.head.append(s);
  }
  const esc = (x) => String(x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let open = null;
  function ask(opts = {}) {
    if (open) return open;
    style();
    const d = document.createElement("dialog");
    d.className = "jgp-dlg";
    d.setAttribute("aria-labelledby", "jgpTitle");
    d.innerHTML = `<form method="dialog" novalidate>
      <h2 id="jgpTitle">${esc(t("title"))}</h2>
      <p>${esc(opts.help || t("help"))}</p>
      <p class="jgp-msg" role="alert" ${opts.message ? "" : "hidden"}>${esc(opts.message || "")}</p>
      <label for="jgpName">${esc(t("name"))}</label>
      <input id="jgpName" maxlength="20" autocomplete="nickname" value="${esc(P.name)}">
      <label for="jgpPin">${esc(t("pin"))}</label>
      <input id="jgpPin" class="jgp-pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off">
      <p class="jgp-pinhelp">${esc(P.pinned ? t("pinHelpOn") : t("pinHelp"))}</p>
      ${P.pinned ? `<button type="button" class="jgp-link" data-out>${esc(t("notYou"))}</button>` : ""}
      <div class="jgp-row"><button type="button" data-cancel>${esc(t("cancel"))}</button><button class="jgp-go" type="submit">${esc(t("save"))}</button></div>
    </form>`;
    document.body.append(d);
    const msg = d.querySelector(".jgp-msg"), nameEl = d.querySelector("#jgpName"), pinEl = d.querySelector("#jgpPin"), go = d.querySelector(".jgp-go");
    open = new Promise((resolve) => {
      let result = null;
      const finish = () => { d.close(); };
      d.addEventListener("close", () => { d.remove(); open = null; resolve(result); });
      d.querySelector("[data-cancel]").onclick = finish;
      const out = d.querySelector("[data-out]");
      // someone else on this device: start them afresh in the same box
      if (out) out.onclick = () => {
        signOut(); out.remove(); nameEl.value = ""; pinEl.value = ""; msg.hidden = true;
        d.querySelector(".jgp-pinhelp").textContent = t("pinHelp"); nameEl.focus();
      };
      d.querySelector("form").onsubmit = async (e) => {
        e.preventDefault();
        go.disabled = true;
        const err = await save(nameEl.value, pinEl.value);
        go.disabled = false;
        if (err) { msg.textContent = err; msg.hidden = false; (err === t("pinBad") || err === t("pinWrong") || err === t("taken") || err === t("pinRename") ? pinEl : nameEl).focus(); return; }
        result = get(); finish();
      };
    });
    d.showModal();
    (opts.focusPin ? pinEl : nameEl).focus();
    if (!opts.focusPin) nameEl.select();
    return open;
  }

  // ---------- The round name button and its menu
  const chips = [];
  function mount(el, o = {}) {
    if (!el) return;
    style();
    const wrap = document.createElement("span"); wrap.className = "jgp-wrap";
    const btn = document.createElement("button"); btn.type = "button"; btn.className = "jgp-chip " + (o.buttonClass || "");
    btn.setAttribute("aria-haspopup", "true"); btn.setAttribute("aria-expanded", "false");
    const menu = document.createElement("div"); menu.className = "jgp-menu " + (o.menuClass || ""); menu.setAttribute("role", "menu"); menu.hidden = true;
    wrap.append(btn, menu); el.append(wrap);
    const chip = { btn, menu, o };
    const close = () => { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); };
    chip.close = close;
    btn.onclick = (e) => {
      e.stopPropagation();
      if (!P.name) { close(); ask(); return; }
      const show = menu.hidden;
      for (const c of chips) c.close();
      if (show && o.onOpen) o.onOpen();
      menu.hidden = !show; btn.setAttribute("aria-expanded", String(show));
      if (show) {
        // keep the menu on screen when the button sits near the left edge
        menu.style.right = ""; const r = menu.getBoundingClientRect();
        if (r.left < 8) menu.style.right = (r.left - 8) + "px";
        menu.querySelector("button")?.focus();
      }
    };
    document.addEventListener("click", (e) => { if (!menu.hidden && !wrap.contains(e.target)) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { close(); btn.focus(); } });
    chips.push(chip);
    renderChip(chip);
    return { close };
  }
  function renderChip({ btn, menu, o }) {
    const p = get();
    btn.textContent = p.name ? p.name[0].toUpperCase() : "?";
    btn.classList.toggle("jgp-out", !p.name);
    const label = p.name || t("signIn");
    btn.title = label; btn.setAttribute("aria-label", p.name ? `${p.name}: ${t("changeName")}` : t("signIn"));
    const ic = o.itemClass || "", items = [
      ["badges", t("badges")],
      ["rename", t("changeName")],
      ["pin", p.pinned ? t("other") : t("setPin")],
      ...(o.extra || []).map((x, i) => ["x" + i, typeof x.label === "function" ? x.label() : x.label]),
      ["out", t("signOut")],
    ];
    menu.innerHTML = `<p class="jgp-mh ${o.headClass || ""}">${esc(p.name)}</p><p class="jgp-mn ${o.noteClass || ""}">${esc(p.pinned ? t("pinOn") : t("pinOff"))}</p>` +
      items.map(([k, l]) => `<button type="button" role="menuitem" class="jgp-mi ${ic}" data-k="${k}">${esc(l)}</button>`).join("");
    for (const b of menu.querySelectorAll("button")) b.onclick = () => {
      menu.hidden = true; btn.setAttribute("aria-expanded", "false");
      const k = b.dataset.k;
      if (k === "badges") window.JGBadges.open();
      else if (k === "rename") ask();
      else if (k === "pin") { if (p.pinned) { signOut(); ask(); } else ask({ focusPin: true }); }
      else if (k === "out") { signOut(); if (!o.quietSignOut) ask(); }
      else o.extra[+k.slice(1)].onClick();
    };
  }
  function renderChips() { for (const c of chips) renderChip(c); }

  window.JGPlayer = {
    get, id: () => P.id, name: () => P.name, pinned: () => P.pinned,
    ask, signOut, mount,
    onChange(fn) { listeners.push(fn); },
    lang: () => lang,
    setLang(l) { lang = STR[l] ? l : "en"; renderChips(); },
    closeMenus() { for (const c of chips) c.close(); },
    // Sign in if needed, then hand back the player (or null if they cancelled).
    async ensure(opts) { return P.name ? get() : ask(opts); },
  };

  // ---------- Badges (/shared/badges.mjs) load by themselves after the page; calls made before then wait in "early"
  const early = [], later = (fn) => (...args) => { early.push([fn, args]); };
  window.JGBadges = { early, finish: later("finish"), past: later("past"), sync: later("sync"), show: later("show"), open: later("open"), pins: () => "" };
  const s = document.createElement("script"); s.type = "module"; s.src = "/shared/badges.mjs"; document.head.append(s);
})();
