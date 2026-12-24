// Bot board members. A bot is handed view(g, seat), the same thing a person's phone gets, so it can't peek.
// It weighs up every possible set of can'ts against what's been claimed, passed, leaked and audited.
import { LINES } from "./words.js";
import { MIN_TO_SPEND, X_AFTER, WIN, LIMIT, blocked } from "./engine.js";

const combos = (list, k) => k === 0 ? [[]] : list.flatMap((x, i) => combos(list.slice(i + 1), k - 1).map((c) => [x, ...c]));
const cache = {};
function guesses(n, k) {                         // every (set of can'ts, ringleader) pair
  const key = n + "/" + k;
  return cache[key] ||= combos([...Array(n).keys()], k).flatMap((t) => t.map((h) => ({ cant: Array.from({ length: n }, (_, i) => t.includes(i)), heaps: h })));
}
const good = (c) => c.d < 0;

// How well one meeting's claims fit, if [mover a, mover b, chair] are can'ts or not
function meetingScore(h, me, cant) {
  const [a, b] = h.movers, C = h.chair, tight = h.before <= 3, src = h.via === "price" ? a : b, isCant = new Map([[a, cant[0]], [b, cant[1]], [C, cant[2]]]);
  const honest = (i) => !isCant.get(i);
  let s = 0;
  // what each mover sent up: seen by the chair, known to the sender, or taken on trust from an honest can
  const says = (i) => (h.claims[i] && h.claims[i] !== "none" ? h.claims[i].endsWith("-g") : null);
  const sentBy = (i) => {
    if (h.myOptions) return good(h.myOptions.find((o) => o.from === i).card);
    if (i === me) return good(h.mySent);
    return honest(i) ? says(i) : null;
  };
  const chairSays = honest(C) && C !== me && h.claims[C] && h.claims[C] !== "none" ? [...h.claims[C]].filter((x) => x === "g").length : null;
  const p = good(h.passed), sx = sentBy(a), sy = sentBy(b);
  let fits = false;
  for (const x of [true, false]) for (const y of [true, false])
    if ((sx === null || sx === x) && (sy === null || sy === y) && (src === a ? x : y) === p && (chairSays === null || chairSays === x + y)) fits = true;
  if (!fits) s -= 5;
  if (h.myOptions) for (const i of [a, b]) if (honest(i) && says(i) !== null && says(i) !== sentBy(i)) s -= 6;
  // sending or passing a dodgy one with a good one in hand is worse when the company wasn't broke
  for (const i of [a, b]) {
    const c = h.claims[i];
    if (i === me || !c) continue;
    if (c.endsWith("-g")) s += honest(i) ? 0 : -0.5;
    else if (honest(i)) s -= c === "gd-d" ? (i === b ? 1.6 : tight ? 0.15 : 1.3) : c === "dd-d" ? (tight ? 0.35 : 0.7) : 0.5;
  }
  if (C !== me && !p && h.claims[C] === "gd" && honest(C)) s -= tight ? 0.2 : 1.4;
  if (h.leak) {
    const had = h.leak.hand.filter(good).length, said = { "gg-g": 2, "gd-g": 1, "gd-d": 1, "dd-d": 0 }[h.claims[h.leak.seat]];
    if (said !== undefined && said !== had && honest(h.leak.seat)) s -= 7;
  }
  return s;
}

// How suspicious each seat looks from here: { cant: [0..1], heaps: [0..1] }
export function suspicion(v) {
  const G = guesses(v.n, v.cants), me = v.me, known = v.seats.map((p, i) => [i, p.role]).filter((x) => x[1]);
  // Each meeting only depends on whether the two movers and the chair are can'ts: 8 cases, worked out once.
  const meetings = v.history.filter((h) => h.passed).map((h) => ({ who: [...h.movers, h.chair], score: Array.from({ length: 8 }, (_, k) => meetingScore(h, me, [k & 1, k & 2, k & 4].map(Boolean))) }));
  const audits = v.history.filter((h) => h.audit).map((h) => h.audit);
  const w = G.map((g) => {
    let s = 0;
    for (const [i, r] of known) if (!(r === "can" ? !g.cant[i] : r === "heaps" ? g.heaps === i : g.cant[i] && g.heaps !== i)) return -1000;
    if (v.cleared.includes(g.heaps)) s -= 3;       // had the chance to become X and didn't take it
    for (const { who, score } of meetings) s += score[(g.cant[who[0]] ? 1 : 0) + (g.cant[who[1]] ? 2 : 0) + (g.cant[who[2]] ? 4 : 0)];
    for (const { by, target: t, said, result } of audits) {
      const regular = g.cant[t] && g.heaps !== t;
      if (result) s -= (result === "cant") === regular ? 0 : 60;
      else if (!g.cant[by] && ((said === "cant" && !regular) || (said === "can" && regular))) s -= 5;
    }
    return s;
  });
  // things people have said out loud count a little, once each
  const heard = new Set();
  for (const f of v.feed) {
    if (f.t !== "say" || f.target == null || f.seat === me || heard.has(f.seat + ">" + f.target)) continue;
    heard.add(f.seat + ">" + f.target);
    const by = { accuse: 0.3, nudge: 0.12, trust: -0.2 }[f.mood] || 0;
    G.forEach((g, k) => { if (!g.cant[f.seat] && g.cant[f.target]) w[k] += by; });
  }
  const top = Math.max(...w), e = w.map((x) => Math.exp((x - top) * 0.85)), sum = e.reduce((x, y) => x + y, 0);
  const cant = Array(v.n).fill(0), heaps = Array(v.n).fill(0);
  G.forEach((g, k) => { const p = e[k] / sum; g.cant.forEach((c, i) => { if (c) cant[i] += p; }); heaps[g.heaps] += p; });
  return { cant, heaps };
}

const best = (list, score) => list.map((x) => [score(x), x]).sort((a, b) => b[0] - a[0])[0][1];

// What a bot does next. Always a legal move for v.phase.
export function decide(v, rnd = Math.random) {
  const me = v.me, role = v.seats[me].role, bad = role !== "can", regular = role === "cant";
  const here = v.seats.map((_, i) => i).filter((i) => !v.seats[i].out), others = here.filter((i) => i !== me);
  const S = suspicion(v), fuzz = (x = 0.1) => (rnd() - 0.5) * x;
  // how a neutral can would see it: used by can'ts to keep their heads down
  const pub = bad ? suspicion({ ...v, me: -1, seats: v.seats.map((s) => ({ ...s, role: s.out ? s.role : null })), history: v.history.map(({ myHand, mySent, myOptions, ...h }) => ({ ...h, audit: h.audit && { ...h.audit, result: undefined } })) }) : S;
  const mate = (i) => regular ? v.seats[i].role && v.seats[i].role !== "can" : S.cant[i] > 0.55;
  const last = v.good === WIN - 1, base = v.cants / v.n;
  // Who takes the chair next, and could they become X from it?
  let after = v.chair; do { after = (after + 1) % v.n; } while (v.seats[after].out);
  const heir = regular ? v.seats[after].role === "heaps" : role === "heaps" ? after === me : S.heaps[after] > 0.8 / v.n;
  const xSoon = heir && v.bad >= X_AFTER - 1;

  // cans: good unless it sinks the company (sometimes they lose their nerve early); steer clear of "too big to fail"
  const canSend = (cards) => {
    if (me === v.movers[1]) return best(cards, (c) => -c.d);     // shaker: a good one costs nothing here
    const g = cards.filter(good), d = cards.filter((c) => !good(c));
    const cheap = g.length && best(g, (c) => c.d), left = cheap && v.price + cheap.d;
    if (cheap && (last || left > 1 || (left === 1 && (!d.length || rnd() > 0.15)))) return cheap;
    if (d.length) { const ok = xSoon ? d.filter((c) => v.price + c.d < v.line) : d; return best(ok.length ? ok : d, (c) => (v.price <= 2 ? c.d : -c.d)); }
    return cheap;
  };
  const cantSend = (cards) => {
    const shaker = me === v.movers[1], g = cards.filter(good), d = cards.filter((c) => !good(c)), dear = g.length && best(g, (c) => -c.d);
    if (!shaker && dear && !last && v.price + dear.d <= 0 && rnd() < 0.5) return dear;
    const nerve = last || xSoon || v.bad === LIMIT - 1 ? 0.97 : !shaker && v.price <= 3 ? 0.85 : regular ? (shaker ? 0.65 : 0.72) : shaker ? 0.35 : 0.42;
    if (d.length && (!g.length || rnd() < nerve)) return best(d, (c) => c.d);
    return dear;
  };
  const send = (cards) => cards.indexOf(bad ? cantSend(cards) : canSend(cards));
  // The chair weighs up what each policy would do to the company
  const choosePass = (opts) => {
    const score = opts.map(({ card, via }) => {
      const g = good(card), p = via === "price" ? v.price + card.d : v.price, m = via === "mood" ? Math.max(0, Math.min(v.moodMax, v.mood - card.d)) : v.mood;
      const broke = p <= 0 && !(g && last), boycott = m === 0;
      if (!bad) return (g ? 4 : 0) + (g && last ? 50 : 0) - (broke ? 40 : 0) - (p === 1 && !broke ? 1.5 : 0) - (boycott ? 3 : 0) + Math.min(p, 6) * 0.35 + Math.min(m, 3) * 0.3 - (xSoon && p >= v.line ? 6 : 0) - (!g && v.bad === LIMIT - 1 ? 2 : 0);
      if (g && last) return -50;
      return (broke ? 40 : 0) + (g ? 0 : 4) + (boycott ? 3 : 0) + (via === "mood" ? 1.2 : 0) + (heir && !g && p >= v.line ? 1 : 0) + card.d * 0.2;
    });
    const top = score[0] >= score[1] ? 0 : 1, other = 1 - top;
    // can'ts sometimes pass a good one to look clean
    const bold = last || xSoon || v.bad === LIMIT - 1 || score[top] >= 40 ? 1 : v.price <= 3 ? 0.85 : regular ? 0.72 : 0.42;
    return bad && !good(opts[top].card) && good(opts[other].card) && rnd() > bold ? other : top;
  };

  switch (v.phase) {
    case "roles": return { do: "ready" };
    case "pick": {
      if (v.canRebrand) return { do: "rebrand" };
      const pairs = combos(others, 2).map((p) => (rnd() < 0.5 ? p : [p[1], p[0]])), ok = pairs.filter((p) => !(here.length > 3 && p.every((i) => v.lastMovers.includes(i))));
      return { do: "movers", movers: best(ok, (p) => {
        if (!bad) return -(S.cant[p[0]] + S.cant[p[1]]) + fuzz();
        const k = p.filter(mate).length;
        return -(pub.cant[p[0]] + pub.cant[p[1]]) + (k === 1 ? 0.35 : k === 2 ? 0.1 : 0) + fuzz();
      }) };
    }
    case "vote": {
      const slate = [v.chair, ...v.movers];
      if (bad) return { do: "vote", yes: v.failed && v.price <= 1 ? false : slate.includes(me) || slate.some(mate) || rnd() < 0.5 };
      const sum = slate.reduce((x, i) => x + S.cant[i], 0);
      return { do: "vote", yes: v.chair === me || (v.failed && v.price <= 1) || sum + fuzz(0.3) < 3 * base * (1 + 0.25 * v.failed) + 0.05 };
    }
    case "movers": return { do: "send", card: send(v.myHand) };
    case "chair": return { do: "pass", card: choosePass(v.myOptions) };
    case "explain": {
      if (v.chair === me) {
        const n = v.myOptions.filter((o) => good(o.card)).length, truth = ["dd", "gd", "gg"][n];
        if (!bad || good(v.passed) || n === 0) return { do: "claim", claim: truth };
        if (v.before <= 3 && rnd() < 0.65) return { do: "claim", claim: "gd" };
        const sender = v.myOptions.find((o) => good(o.card)).from, theirs = v.claims[sender];
        if (theirs && theirs.endsWith("-g")) return { do: "claim", claim: rnd() < 0.6 ? "gd" : "dd" };
        return { do: "claim", claim: rnd() < 0.6 ? "dd" : "gd" };
      }
      const n = v.myHand.filter(good).length, g = good(v.mySent), truth = g ? (n === 2 ? "gg-g" : "gd-g") : n === 0 ? "dd-d" : "gd-d";
      if (!bad || g || n === 0) return { do: "claim", claim: truth };
      if (!mate(v.chair) && !good(v.passed) && v.movers[v.via === "price" ? 0 : 1] !== me && rnd() < 0.25) return { do: "claim", claim: "gd-g" };   // blame the chair
      return { do: "claim", claim: v.before <= 3 && rnd() < 0.6 ? "gd-d" : "dd-d" };
    }
    case "spend": {
      const can = v.canSpend, near = xSoon && v.bad >= X_AFTER && v.price >= v.line - (bad ? 1 : 0);
      if (v.price < MIN_TO_SPEND) return { do: "skip" };
      if (bad) {
        if (near || rnd() < 0.5) return { do: "skip" };
        // frame a can the board already half suspects
        const mark = can.spill.filter((i) => !mate(i) && (regular || S.cant[i] < 0.4));
        if (mark.length) { const t = best(mark, (i) => pub.cant[i] + fuzz(0.05)); if (pub.cant[t] > base + 0.12) return { do: "buy", power: "spill", target: t }; }
        const t = can.audit.filter((i) => !mate(i)); return { do: "buy", power: "audit", target: best(t.length ? t : can.audit, (i) => pub.cant[i] + fuzz(0.4)) };
      }
      if (can.spill.length) { const t = best(can.spill, (i) => S.cant[i]); if (S.cant[t] > 0.8) return { do: "buy", power: "spill", target: t }; }
      const h = v.history[v.history.length - 1], shady = v.movers.filter((i) => i !== me && h.claims[i] && h.claims[i].endsWith("-d"));
      if (shady.length && (v.price > 3 || rnd() < 0.7)) return { do: "buy", power: "leak", target: best(shady, (i) => S.cant[i] + fuzz()) };
      const done = new Set(v.history.filter((x) => x.audit && x.audit.by === me).map((x) => x.audit.target)), left = can.audit.filter((i) => !done.has(i) && S.cant[i] > 0.05 && S.cant[i] < 0.97);
      if (left.length && (near || v.price > 3 || rnd() < 0.4)) return { do: "buy", power: "audit", target: best(left, (i) => S.cant[i] + fuzz()) };
      if (near && can.audit.length) return { do: "buy", power: "audit", target: can.audit[0] };
      return { do: "skip" };
    }
    case "announce": {
      const { target, result } = v.auditResult;
      if (!bad) return { do: "announce", said: result };
      return { do: "announce", said: mate(target) ? "can" : rnd() < 0.3 ? "cant" : "can" };
    }
    case "spill": {
      const t = v.spill.target;
      if (t === me) return { do: "vote", yes: false };
      if (bad) return { do: "vote", yes: !mate(t) || pub.cant[t] > 0.93 };
      return { do: "vote", yes: v.spill.by === me || S.cant[t] + fuzz(0.15) > 0.6 };
    }
    case "agm": case "runoff": {
      const list = (v.phase === "agm" ? others : v.finalists).filter((i) => i !== me);
      const target = bad ? best(list, (i) => (regular ? (mate(i) ? -2 : 0) : -S.cant[i] * 0.5) + pub.heaps[i] + fuzz(0.02)) : best(list, (i) => S.heaps[i] + fuzz(0.05));
      return { do: "name", target };
    }
  }
  return { do: "skip" };
}

// Something to say, or null. trigger is the feed entry the bot is reacting to.
export function chatter(v, trigger, rnd = Math.random) {
  const me = v.me, s = v.seats[me], role = s.role, pickOne = (a) => a[Math.floor(rnd() * a.length)];
  if (v.phase === "over") return null;
  if (s.out) {
    const wasGood = v.history.length && v.history[v.history.length - 1].passed?.d < 0;
    const happy = role === "can" ? wasGood : !wasGood;
    const sign = happy ? pickOne(["shares", "products"]) : pickOne(["suck", "shame", "mug", "saw", "honk"]);
    return sign === s.placard ? null : { do: "placard", sign };
  }
  const say = (line, target) => ({ do: "say", line, ...(target != null ? { target } : {}) });
  const S = suspicion(v), here = v.seats.map((_, i) => i).filter((i) => i !== me && !v.seats[i].out);
  const mate = (i) => role === "cant" && v.seats[i].role && v.seats[i].role !== "can";
  if (trigger && trigger.t === "say" && trigger.target === me) {
    if (trigger.mood === "trust") return say(pickOne(["energy", "nahyeah"]));
    return pickOne([say("open"), say("email"), say("yeahnah"), say("lying", trigger.seat), say("offline")]);
  }
  // caught someone out: the movers and the chair know what was really sent
  const h = v.history[v.history.length - 1];
  if (role === "can" && h && h.passed && h.meeting >= v.meeting - 1) {
    if (h.chair === me && h.myOptions) for (const o of h.myOptions) { const c = h.claims[o.from]; if (c && c !== "none" && c.endsWith("-g") !== good(o.card)) return say("lying", o.from); }
    if (h.movers.includes(me) && good(h.mySent) && h.claims[h.chair] === "dd" && !v.seats[h.chair].out) return say("lying", h.chair);
  }
  const t = best(here, (i) => (role === "can" || role === "heaps" ? S.cant[i] : mate(i) ? -1 : S.cant[i] + rnd() * 0.3) + rnd() * 0.05);
  const r = rnd();
  if (role === "can" && S.cant[t] > 0.8 && r < 0.6) return say("cant", t);
  if (r < 0.25 && S.cant[t] > 0.45) return say("circle", t);
  if (r < 0.35) { const q = best(here, (i) => (mate(i) ? 0.4 : 0) - S.cant[i] + rnd() * 0.2); return say("trust", q); }
  if (role !== "can" && r < 0.5 && h && h.passed && h.passed.d > 0) return say("money");
  return say(pickOne(LINES.filter((l) => l.mood === "waffle").map((l) => l.id)));
}
export { blocked };
