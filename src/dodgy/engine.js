// Heaps Dodgy Can't: the rules. No network, no clock, no bots. The room (room.js) owns the state and calls act().
// Only view() may leave the server: it holds back everything a seat isn't allowed to know.
import { GOOD, DODGY, LINES, PLACARDS, COMPANIES, HEADLINES } from "./words.js";

export const CANTS = { 5: 2, 6: 2, 7: 3, 8: 3, 9: 4, 10: 4 };          // can'ts in total, ringleader included
export const START = { 5: 7, 6: 6, 7: 8, 8: 8, 9: 12, 10: 10 };         // starting share price
export const X_LINE = { 5: 3, 6: 2, 7: 5, 8: 3, 9: 8, 10: 5 };         // "too big to fail": the ringleader can become X from this price
export const X_AFTER = 3;                                               // ...once this many dodgy policies have passed
export const WIN = 7;                                                   // good policies for the cans to win
export const LIMIT = 5;                                                 // dodgy policies before the emergency AGM
export const MOOD = { start: 1, max: 6 };                               // brand sentiment
export const BOYCOTT = 1;                                               // at 0 sentiment, shares drop this much every meeting
export const RULES = 2;                                                 // change this when saved games from before can't carry on
export const DECK = { good: 9, dearGood: 3, dodgy: 16, richDodgy: 4 };  // "dear" and "rich" ones move things by 2, not 1
export const COST = { audit: 1, leak: 1, spill: 2 };
export const MIN_TO_SPEND = 3;

const shuffle = (a, rnd) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pickSome = (list, n, rnd) => shuffle([...list], rnd).slice(0, n);
const fail = (m) => { throw new Error(m); };
const isGood = (c) => c.d < 0;
const VIA = ["price", "mood"];                                          // what the mover's and the shaker's policies move

export function newGame(people, rnd = Math.random) {
  const n = people.length;
  if (!CANTS[n]) fail("A board has 5 to 10 seats.");
  const order = shuffle([...Array(n).keys()], rnd);
  const deal = (list, dear, cheap) => [
    ...pickSome(list.filter((p) => Math.abs(p[1]) === 2), dear, rnd),
    ...pickSome(list.filter((p) => Math.abs(p[1]) === 1), cheap, rnd),
  ].map(([text, d]) => ({ text, d }));
  const g = {
    rules: RULES, n, company: pickSome(COMPANIES, 1, rnd)[0],
    seats: people.map((p) => ({ name: p.name, bot: !!p.bot, role: "can", out: false, placard: null, ready: !!p.bot })),
    phase: "roles", meeting: 1, chair: Math.floor(rnd() * n), price: START[n], line: X_LINE[n], prices: [START[n]], mood: MOOD.start,
    good: 0, bad: 0, failed: 0, lastMovers: [], sacked: 0, cleared: [],
    deck: shuffle([...deal(GOOD, DECK.dearGood, DECK.good - DECK.dearGood), ...deal(DODGY, DECK.richDodgy, DECK.dodgy - DECK.richDodgy)], rnd), binned: [],
    cur: null, votes: {}, history: [], feed: [], feedN: 0, result: null,
  };
  order.slice(0, CANTS[n]).forEach((s, i) => { g.seats[s].role = i === 0 ? "heaps" : "cant"; });
  news(g, `Welcome to the board of ${g.company}. Shares open at $${g.price}, and brand sentiment is ${g.mood} out of ${MOOD.max}.`);
  return g;
}

export const alive = (g) => g.seats.map((_, i) => i).filter((i) => !g.seats[i].out);
const nm = (g, i) => g.seats[i].name;
function news(g, text, tone = "") { push(g, { t: "news", text, tone }); }
function push(g, e) { g.feed.push({ n: ++g.feedN, m: g.meeting, ...e }); if (g.feed.length > 150) g.feed.shift(); }
// Who sent a policy decides what it moves. A mover's: good costs money, dodgy makes it. A shaker's: good lifts the brand, dodgy hurts it.
function apply(g, card, via) {
  if (via === "price") { setPrice(g, card.d); return `shares ${card.d < 0 ? "drop" : "rise"} $${Math.abs(card.d)}`; }
  const was = g.mood; g.mood = Math.min(MOOD.max, Math.max(0, was - card.d));
  return g.mood === was ? `brand sentiment stays at ${was}` : `brand sentiment ${g.mood > was ? "rises" : "drops"} to ${g.mood}`;
}
function setPrice(g, by) { g.price = Math.max(0, g.price + by); g.prices.push(g.price); }

// Who the game is waiting for
export function pending(g) {
  switch (g.phase) {
    case "roles": return g.seats.map((s, i) => (s.ready ? -1 : i)).filter((i) => i >= 0);
    case "pick": case "chair": case "spend": case "announce": return [g.chair];
    case "vote": case "spill": case "agm": case "runoff": return alive(g).filter((i) => !(i in g.votes));
    case "movers": return g.cur.movers.filter((i) => !g.cur.sent[i]);
    case "explain": return [...g.cur.movers, g.chair].filter((i) => !(i in g.cur.claims));
    default: return [];
  }
}
export const isAuto = (g) => g.phase === "reveal";   // shows a vote result for a few seconds, then next()

export function canSpend(g) {
  if (g.phase !== "spend") return {};
  const spillsLeft = (g.n < 7 ? 1 : 2) - g.sacked;
  return { audit: alive(g).filter((i) => i !== g.chair), leak: [...g.cur.movers], spill: spillsLeft > 0 ? alive(g).filter((i) => i !== g.chair) : [] };
}
export const xReady = (g) => g.bad >= X_AFTER && g.price >= g.line;
export const canRebrand = (g) => g.phase === "pick" && xReady(g) && g.seats[g.chair].role === "heaps";

export function act(g, seat, a, rnd = Math.random) {
  if (!g.seats[seat]) fail("You're not on this board.");
  if (g.phase === "over") fail("The game is over.");
  if (a.do === "say") return say(g, seat, a);
  if (a.do === "placard") return placard(g, seat, a);
  if (!pending(g).includes(seat)) fail("It's not your turn for that.");
  const others = alive(g).filter((i) => i !== seat);
  switch (g.phase + ":" + a.do) {
    case "roles:ready":
      g.seats[seat].ready = true;
      if (!pending(g).length) startPick(g);
      return;
    case "pick:rebrand":
      if (!canRebrand(g)) fail("You can't rename the company right now.");
      return end(g, "cants", "rebrand", `${nm(g, seat)} renames the company "X" and lands the fat government contracts. Too big to fail.`);
    case "pick:movers": {
      const m = [...new Set(Array.isArray(a.movers) ? a.movers : [])];       // [mover, shaker]
      if (m.length !== 2 || !m.every((i) => others.includes(i))) fail("Pick a mover and a shaker.");
      if (blocked(g, m)) fail("Those two did it last time. Swap at least one.");
      if (xReady(g) && !g.cleared.includes(seat)) { g.cleared.push(seat); news(g, `${nm(g, seat)} didn't rename the company. Either they're not the heaps grubby can't, or they're playing it cool.`); }
      g.cur = { movers: m, sent: {}, hands: {}, claims: {}, before: g.price };
      g.votes = {}; g.phase = "vote";
      return;
    }
    case "vote:vote": case "spill:vote":
      g.votes[seat] = !!a.yes;
      if (!pending(g).length) countYesNo(g);
      return;
    case "movers:send": {
      const h = g.cur.hands[seat]; if (!h[a.card]) fail("Pick one of your two policies.");
      g.cur.sent[seat] = h[a.card]; g.binned.push(h[1 - a.card]);
      if (!pending(g).length) { g.cur.options = g.cur.movers.map((i, k) => ({ from: i, via: VIA[k], card: g.cur.sent[i] })); g.phase = "chair"; }
      return;
    }
    case "chair:pass": {
      const o = g.cur.options[a.card]; if (!o) fail("Pick one of the two policies.");
      g.binned.push(g.cur.options[1 - a.card].card);
      return pass(g, o);
    }
    case "explain:claim": {
      const ok = seat === g.chair ? ["gg", "gd", "dd", "none"] : ["gg-g", "gd-g", "gd-d", "dd-d", "none"];
      if (!ok.includes(a.claim)) fail("Pick one of the lines.");
      g.cur.claims[seat] = a.claim;
      push(g, { t: "claim", seat, text: claimText(seat === g.chair ? "chair" : seat === g.cur.movers[0] ? "mover" : "shaker", a.claim) });
      if (!pending(g).length) {
        g.history.push(record(g, {}));
        if (g.price >= MIN_TO_SPEND) g.phase = "spend"; else nextChair(g);
      }
      return;
    }
    case "spend:skip": return nextChair(g);
    case "spend:buy": {
      const can = canSpend(g)[a.power];
      if (!can || !can.includes(a.target)) fail("You can't buy that right now.");
      setPrice(g, -COST[a.power]);
      const h = g.history[g.history.length - 1], t = a.target;
      if (a.power === "leak") {
        h.leak = { seat: t, hand: g.cur.hands[t] };
        news(g, `Press leak! ${nm(g, t)} was dealt: ${g.cur.hands[t].map((c) => `"${c.text}" (${isGood(c) ? "good" : "dodgy"})`).join(" and ")}.`, "alert");
        return nextChair(g);
      }
      if (a.power === "audit") {
        h.audit = { by: seat, target: t, result: g.seats[t].role === "cant" ? "cant" : "can", said: null };
        g.phase = "announce";
        news(g, `${nm(g, seat)} paid $1 to audit ${nm(g, t)}.`);
        return;
      }
      g.spill = { by: seat, target: t }; g.votes = {}; g.phase = "spill";
      news(g, `${nm(g, seat)} paid $2 to call for ${nm(g, t)} to resign.`, "alert");
      return;
    }
    case "announce:announce": {
      const h = g.history[g.history.length - 1];
      h.audit.said = ["can", "cant"].includes(a.said) ? a.said : "none";
      push(g, { t: "claim", seat, text: { can: `${nm(g, h.audit.target)}'s books are clean. They're a can.`, cant: `${nm(g, h.audit.target)} is a can't. It's all in the books.`, none: `No comment on ${nm(g, h.audit.target)}'s books.` }[h.audit.said] });
      return nextChair(g);
    }
    case "agm:name": case "runoff:name": {
      const ok = g.phase === "agm" ? others : g.finalists;
      if (!ok.includes(a.target)) fail("Pick someone on the list.");
      if (a.target === seat && !g.finalists?.includes(seat)) fail("You can't name yourself.");
      g.votes[seat] = a.target;
      if (!pending(g).length) countNames(g, rnd);
      return;
    }
  }
  fail("That's not on the agenda right now.");
}

export const blocked = (g, m) => alive(g).length > 3 && m.every((i) => g.lastMovers.includes(i));
export function claimText(job, c) {
  if (job === "shaker" && c === "gd-d") return "I was dealt one of each. I sent the dodgy one. No such thing as bad publicity.";
  return job === "chair"
    ? { gg: "Both policies I got were good.", gd: "I got one good and one dodgy.", dd: "Both policies I got were dodgy.", none: "No comment." }[c]
    : { "gg-g": "I was dealt two good ones, and sent one up.", "gd-g": "I was dealt one of each. I sent the good one.", "gd-d": "I was dealt one of each. I sent the dodgy one. We needed the money.", "dd-d": "I was dealt two dodgy ones. My hands were tied.", none: "No comment." }[c];
}

function startPick(g) {
  g.phase = "pick"; g.cur = null; g.votes = {}; g.spill = null;
  if (g.mood <= 0) {
    setPrice(g, -BOYCOTT);
    news(g, `Customer boycott! Nobody wants to be seen with ${g.company}. Shares drop $${BOYCOTT} every meeting until brand sentiment recovers.`, "alert");
    if (g.price <= 0) return end(g, "cants", "takeover", "The boycott sent the share price to $0 and the company was taken over.");
  }
  if (xReady(g)) news(g, `Shares are at $${g.price}: too big to fail. If ${nm(g, g.chair)} is the heaps grubby can't, they can rename the company right now and win.`, "alert");
}
function nextChair(g) {
  do { g.chair = (g.chair + 1) % g.n; } while (g.seats[g.chair].out);
  g.meeting++; startPick(g);
}
function record(g, more) {
  const c = g.cur;
  return { meeting: g.meeting, chair: g.chair, movers: c.movers, before: c.before, passed: c.passed || null, via: c.via, claims: { ...c.claims }, hands: c.hands, sent: c.sent, options: c.options, votes: c.votes, ...more };
}

function countYesNo(g) {
  const yes = Object.values(g.votes).filter(Boolean).length, ok = yes * 2 > alive(g).length;
  g.reveal = { kind: g.phase, votes: { ...g.votes }, ok, yes, no: alive(g).length - yes };
  if (g.phase === "vote") g.cur.votes = { ...g.votes };
  g.phase = "reveal";
}
export function next(g, rnd = Math.random) {
  if (g.phase !== "reveal") return;
  const r = g.reveal; g.reveal = null;
  if (r.kind === "vote") {
    const names = `${nm(g, g.cur.movers[0])} to move and ${nm(g, g.cur.movers[1])} to shake`;
    if (!r.ok) {
      g.failed++;
      if (g.failed > 1) setPrice(g, -1);
      news(g, `The board knocked back ${names}, ${r.no} to ${r.yes}.${g.failed > 1 ? " The market hates dithering: shares drop $1." : ""}`);
      if (g.price <= 0) return end(g, "cants", "takeover", "The share price hit $0 and the company was taken over.");
      return nextChair(g);
    }
    g.failed = 0; g.lastMovers = g.cur.movers;
    news(g, `The board backed ${names}, ${r.yes} to ${r.no}.`);
    if (g.deck.length < 4) { g.deck.push(...g.binned); g.binned = []; shuffle(g.deck, rnd); }
    for (const i of g.cur.movers) g.cur.hands[i] = [g.deck.pop(), g.deck.pop()];
    g.phase = "movers"; return;
  }
  if (r.kind === "spill") {
    const t = g.spill.target;
    if (!r.ok) { news(g, `${nm(g, t)} survives, ${r.no} to ${r.yes}. The money's still gone.`); return nextChair(g); }
    g.seats[t].out = true; g.sacked++; g.seats[t].placard = "suck";
    if (g.seats[t].role === "heaps") return end(g, "cans", "sacked", `${nm(g, t)} was forced to resign, and was the heaps grubby can't all along.`);
    news(g, `${nm(g, t)} is out, ${r.yes} to ${r.no}. They were a ${g.seats[t].role === "can" ? "can. Awkward." : "dodgy can't!"} They're now protesting outside.`, "alert");
    if (g.seats[t].role === "can") return backfire(g, rnd);
    return nextChair(g);
  }
  if (r.kind === "agm") { g.finalists = r.top; g.votes = {}; g.phase = "runoff"; return; }
}

// The board sacked a can: in the chaos, the next dodgy policy in the pile passes by itself
function backfire(g, rnd) {
  if (!g.deck.some((c) => !isGood(c))) { g.deck.push(...g.binned); g.binned = []; shuffle(g.deck, rnd); }
  let i = g.deck.length - 1; while (i >= 0 && isGood(g.deck[i])) i--;
  if (i < 0) return nextChair(g);
  const card = g.deck.splice(i, 1)[0];
  g.bad++; setPrice(g, card.d);
  g.history[g.history.length - 1].backfire = { target: g.spill.target, card };
  news(g, `Sacking a can backfires. While everyone's distracted, "${card.text}" passes by itself, and shares rise $${card.d}.`, "dodgy");
  if (g.bad >= LIMIT) return callAgm(g);
  nextChair(g);
}
function callAgm(g) {
  g.votes = {}; g.phase = "agm";
  news(g, "Five dodgy policies. An emergency AGM is called: name the heaps grubby can't, or it's all over.", "alert");
}

function pass(g, { card, via, from }) {
  g.cur.passed = card; g.cur.via = via;
  const what = apply(g, card, via);
  if (isGood(card)) g.good++; else g.bad++;
  news(g, `Passed: "${card.text}", from ${nm(g, from)}. ${isGood(card) ? "Good" : "Dodgy"}, and ${what}.`, isGood(card) ? "good" : "dodgy");
  const done = () => g.history.push(record(g, {}));
  if (g.good >= WIN) { done(); return end(g, "cans", "policies", "Seven good policies. The company accidentally became decent."); }
  if (g.price <= 0) { done(); return end(g, "cants", "takeover", "The share price hit $0 and the company was taken over."); }
  if (g.bad >= LIMIT) { done(); return callAgm(g); }
  g.phase = "explain";
}

function countNames(g, rnd) {
  const tally = {}; for (const t of Object.values(g.votes)) tally[t] = (tally[t] || 0) + 1;
  const need = alive(g).length / 2;
  if (g.phase === "agm") {
    const top = shuffle(Object.keys(tally).map(Number), rnd).sort((a, b) => tally[b] - tally[a]);
    if (top.length > 1 && tally[top[0]] <= need) {
      g.reveal = { kind: "agm", names: { ...g.votes }, top: top.slice(0, 2) }; g.phase = "reveal";
      news(g, `No clear answer. It's down to ${nm(g, top[0])} or ${nm(g, top[1])}.`, "alert"); return;
    }
  }
  g.finalVotes = { ...g.votes };
  const heaps = g.seats.findIndex((s) => s.role === "heaps");
  if ((tally[heaps] || 0) > need) return end(g, "cans", "agm", `The AGM named ${nm(g, heaps)}, and got it right.`);
  end(g, "cants", "agm-missed", `The AGM blew it. ${nm(g, heaps)} was the heaps grubby can't, renames the company "X" and lands the fat government contracts.`);
}

function end(g, side, how, text) {
  g.phase = "over";
  g.result = { side, how, text, headlines: HEADLINES[side === "cans" ? "cans" : how === "takeover" ? "takeover" : "rebrand"], x: side === "cants" && how !== "takeover" };
  news(g, text, side === "cans" ? "good" : "dodgy");
}

function say(g, seat, a) {
  if (g.seats[seat].out) fail("You've been sacked. You can only hold up a sign.");
  const l = LINES.find((x) => x.id === a.line); if (!l) fail("That's not an approved phrase.");
  const needs = l.text.includes("{}");
  if (needs && (!g.seats[a.target] || a.target === seat)) fail("Pick who you mean.");
  push(g, { t: "say", seat, line: l.id, mood: l.mood, target: needs ? a.target : null, text: needs ? l.text.replace("{}", nm(g, a.target)) : l.text });
}
function placard(g, seat, a) {
  if (!g.seats[seat].out) fail("Signs are for people who've been sacked.");
  const p = PLACARDS.find((x) => x.id === a.sign); if (!p) fail("Pick a sign.");
  if (g.seats[seat].placard === p.id) return;
  g.seats[seat].placard = p.id;
  push(g, { t: "placard", seat, text: p.text });
}

// What one seat may know (seat = -1 for someone watching). Bots are given exactly this too.
export function view(g, seat) {
  const me = g.seats[seat] || null, over = g.phase === "over", c = g.cur;
  const knows = (i) => over || i === seat || g.seats[i].out || (me && me.role === "cant" && g.seats[i].role !== "can");
  const mine = (h) => {
    if (over) return h;
    const out = { meeting: h.meeting, chair: h.chair, movers: h.movers, before: h.before, passed: h.passed, via: h.via, claims: h.claims, votes: h.votes };
    if (h.backfire) out.backfire = h.backfire;
    if (h.leak) out.leak = h.leak;
    if (h.audit) out.audit = { by: h.audit.by, target: h.audit.target, said: h.audit.said, ...(h.audit.by === seat ? { result: h.audit.result } : {}) };
    if (me && h.hands[seat]) { out.myHand = h.hands[seat]; out.mySent = h.sent[seat]; }
    if (me && h.chair === seat) out.myOptions = h.options;
    return out;
  };
  const v = {
    me: me ? seat : -1, n: g.n, company: g.company, phase: g.phase, meeting: g.meeting, chair: g.chair,
    price: g.price, line: g.line, xAfter: X_AFTER, xReady: xReady(g), cleared: g.cleared, prices: g.prices, mood: g.mood, moodMax: MOOD.max, boycott: BOYCOTT, good: g.good, bad: g.bad, win: WIN, limit: LIMIT, failed: g.failed, cants: CANTS[g.n], sacked: g.sacked,
    seats: g.seats.map((s, i) => ({ name: s.name, bot: s.bot, out: s.out, placard: s.placard, role: knows(i) ? s.role : null })),
    lastMovers: g.lastMovers, movers: c ? c.movers : [], waiting: pending(g), history: g.history.map(mine), feed: g.feed, result: g.result,
  };
  if (g.phase === "reveal") v.reveal = g.reveal;
  if (g.phase === "spill" || (g.phase === "reveal" && g.reveal.kind === "spill")) v.spill = g.spill;
  if (g.phase === "runoff") v.finalists = g.finalists;
  if (over && g.finalVotes) v.finalVotes = g.finalVotes;
  if (c) { v.claims = c.claims; v.before = c.before; if (c.passed) { v.passed = c.passed; v.via = c.via; } }
  if (me) {
    if (seat in g.votes) v.myVote = g.votes[seat];
    if (c && c.hands[seat]) { v.myHand = c.hands[seat]; v.mySent = c.sent[seat] || null; }
    if (c && c.options && g.chair === seat) { v.myOptions = c.options; }
    if (g.chair === seat) { v.canRebrand = canRebrand(g); v.canSpend = canSpend(g); }
    if (g.phase === "announce" && g.chair === seat) v.auditResult = g.history[g.history.length - 1].audit;
  }
  return v;
}
