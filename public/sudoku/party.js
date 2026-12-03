// Party: the celebration when a puzzle is solved. Fireworks, confetti, balloons and party hats drawn on a
// full-screen canvas, with a ribbon banner scrolling across. Tap or press a key to skip.
// Party.start(text, onDone, colours) — onDone runs once the party is over (or skipped); colours is an optional list of hex colours.
(function () {
  'use strict';
  const COLOURS = ['#f5cf5a', '#e8505b', '#4fb0e8', '#6fcf97', '#b57bee', '#ff9f43', '#ff6fb5'];
  const pick = a => a[(Math.random() * a.length) | 0];
  const rnd = (a, b) => a + Math.random() * (b - a);

  const css = `
.party{position:fixed;inset:0;z-index:60;cursor:pointer;overflow:hidden;transition:opacity .6s ease;background:rgba(12,16,14,.5);animation:dim .5s ease both}
@keyframes dim{from{background:rgba(12,16,14,0)}}
.party.fade{opacity:0}
.party canvas{position:absolute;inset:0;width:100%;height:100%}
.party .ribbon{position:absolute;left:-4%;right:-4%;top:16%;height:64px;transform:rotate(-4deg) translateY(-180%);
  background:linear-gradient(#c8323e,#a3222d);border-block:4px solid #f5cf5a;box-shadow:0 10px 30px rgba(0,0,0,.3);
  overflow:hidden;display:flex;align-items:center;animation:ribbonIn .7s cubic-bezier(.3,1.6,.5,1) .15s forwards}
.party .ribbon::before,.party .ribbon::after{content:"";position:absolute;inset-block:0;width:40px;z-index:1}
.party .ribbon::before{left:0;background:linear-gradient(90deg,#7d1820,transparent)}
.party .ribbon::after{right:0;background:linear-gradient(-90deg,#7d1820,transparent)}
.party .track{display:flex;white-space:nowrap;animation:roll 9s linear infinite;will-change:transform}
.party .track span{font:700 clamp(1.3rem,4.6vw,2.1rem) "Fraunces",Georgia,serif;color:#fff8e1;padding-right:1.5em;
  text-shadow:0 2px 0 #7d1820,0 0 12px rgba(245,207,90,.55)}
.party .skip{position:absolute;left:0;right:0;bottom:calc(18px + env(safe-area-inset-bottom,0px));text-align:center;
  font:600 .85rem Inter,system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.6);opacity:.85}
@keyframes ribbonIn{to{transform:rotate(-4deg) translateY(0)}}
@keyframes roll{to{transform:translateX(-50%)}}
@media (prefers-reduced-motion:reduce){.party .ribbon{animation:none;transform:rotate(-4deg)}.party .track{animation:none;justify-content:center;width:100%}}`;

  function start(text, onDone, colours) {
    const COLS = Array.isArray(colours) && colours.length ? colours : COLOURS;
    if (!document.getElementById('party-css')) {
      const st = document.createElement('style'); st.id = 'party-css'; st.textContent = css; document.head.appendChild(st);
    }
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const el = document.createElement('div'); el.className = 'party'; el.setAttribute('role', 'status');
    const words = `🎉 ${text} 🎉`;
    el.innerHTML = `<canvas></canvas><div class="ribbon"><div class="track">${('<span>' + words + '</span>').repeat(calm ? 1 : 8)}</div></div><div class="skip">Tap to carry on</div>`;
    el.setAttribute('aria-label', text);
    document.body.appendChild(el);

    const cv = el.querySelector('canvas'), ctx = cv.getContext('2d');
    let W = 0, H = 0, dpr = 1;
    function size() { dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
    size(); addEventListener('resize', size);

    const parts = [];   // every moving thing: {kind, x, y, vx, vy, ...}
    const scale = Math.max(.6, Math.min(1.2, W / 700));

    function confettiBurst(x, y, dir, n) {
      for (let i = 0; i < n; i++) {
        const a = dir + rnd(-.45, .45), s = rnd(9, 17) * scale;
        parts.push({ kind: 'confetti', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, w: rnd(6, 11), h: rnd(3, 6),
          rot: rnd(0, 6.28), vr: rnd(-.3, .3), flip: rnd(0, 6.28), c: pick(COLS), life: rnd(220, 320) });
      }
    }
    function confettiRain(n) {
      for (let i = 0; i < n; i++) parts.push({ kind: 'confetti', x: rnd(0, W), y: rnd(-40, -10), vx: rnd(-1, 1), vy: rnd(1, 3),
        w: rnd(6, 11), h: rnd(3, 6), rot: rnd(0, 6.28), vr: rnd(-.2, .2), flip: rnd(0, 6.28), c: pick(COLS), life: 400 });
    }
    function rocket() {
      parts.push({ kind: 'rocket', x: rnd(W * .15, W * .85), y: H + 10, vx: rnd(-1, 1), vy: -rnd(11, 15) * Math.sqrt(H / 800), c: pick(COLS), life: 200 });
    }
    function explode(x, y, c) {
      const n = 70, c2 = pick(COLS);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + rnd(-.05, .05), s = rnd(2, 6.5) * scale;
        parts.push({ kind: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, c: i % 3 ? c : c2, life: rnd(50, 80), max: 80 });
      }
    }
    function balloon() {
      const r = rnd(22, 34) * scale;
      parts.push({ kind: 'balloon', x: rnd(r, W - r), y: H + r * 3, vy: -rnd(1.6, 2.8), r, c: pick(COLS), sway: rnd(0, 6.28), life: 900 });
    }
    function hat() {
      parts.push({ kind: 'hat', x: rnd(20, W - 20), y: -50, vx: rnd(-1, 1), vy: rnd(1.5, 3), rot: rnd(-.6, .6), vr: rnd(-.05, .05),
        s: rnd(26, 40) * scale, c: pick(COLS), c2: pick(COLS), life: 900 });
    }

    function draw(p) {
      ctx.save(); ctx.translate(p.x, p.y);
      if (p.kind === 'confetti') {
        ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.flip)); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      } else if (p.kind === 'rocket') {
        ctx.fillStyle = '#fff8e1'; ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, 7); ctx.fill();
        ctx.strokeStyle = p.c; ctx.globalAlpha = .6; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-p.vx * 3, -p.vy * 3); ctx.stroke();
      } else if (p.kind === 'spark') {
        ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(0, 0, 2.4, 0, 7); ctx.fill();
      } else if (p.kind === 'balloon') {
        const r = p.r;
        ctx.strokeStyle = 'rgba(120,120,120,.8)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, r * 1.2);
        ctx.bezierCurveTo(r * .4, r * 1.8, -r * .4, r * 2.4, Math.sin(p.sway) * r * .3, r * 3.2); ctx.stroke();
        ctx.fillStyle = p.c; ctx.beginPath(); ctx.ellipse(0, 0, r * .85, r * 1.05, 0, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-r * .14, r * 1.12); ctx.lineTo(r * .14, r * 1.12); ctx.lineTo(0, r * 1.0); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.beginPath(); ctx.ellipse(-r * .3, -r * .4, r * .16, r * .3, -.5, 0, 7); ctx.fill();
      } else if (p.kind === 'hat') {
        const s = p.s; ctx.rotate(p.rot);
        ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * .5, s * .45); ctx.lineTo(-s * .5, s * .45); ctx.closePath();
        ctx.fillStyle = p.c; ctx.fill(); ctx.save(); ctx.clip();
        ctx.strokeStyle = p.c2; ctx.lineWidth = s * .12;
        for (let k = -2; k <= 3; k++) { ctx.beginPath(); ctx.moveTo(-s, k * s * .32); ctx.lineTo(s, k * s * .32 - s * .35); ctx.stroke(); }
        ctx.restore();
        ctx.fillStyle = '#fff8e1'; ctx.beginPath(); ctx.ellipse(0, s * .45, s * .52, s * .1, 0, 0, 7); ctx.fill();
        ctx.fillStyle = p.c2; ctx.beginPath(); ctx.arc(0, -s, s * .13, 0, 7); ctx.fill();
      }
      ctx.restore();
    }
    function step(p) {
      p.life--;
      if (p.kind === 'confetti') { p.vx *= .97; p.vy = p.vy * .97 + .25; p.x += p.vx + Math.sin(p.flip) * .6; p.y += p.vy; p.rot += p.vr; p.flip += .15; return p.y < H + 20; }
      if (p.kind === 'rocket') { p.x += p.vx; p.y += p.vy; p.vy += .18; if (p.vy > -1.5) { explode(p.x, p.y, p.c); return false; } return true; }
      if (p.kind === 'spark') { p.vx *= .96; p.vy = p.vy * .96 + .07; p.x += p.vx; p.y += p.vy; return p.life > 0; }
      if (p.kind === 'balloon') { p.sway += .04; p.x += Math.sin(p.sway) * .6; p.y += p.vy; return p.y > -p.r * 4; }
      if (p.kind === 'hat') { p.x += p.vx + Math.sin(p.life * .05) * .5; p.y += p.vy; p.rot += p.vr; return p.y < H + 60; }
      return false;
    }

    let frame = 0, raf = 0, over = false;
    const RUN = 60 * 6.5;       // frames of new things arriving (~6.5 s); then let the last ones finish
    function tick() {
      frame++;
      if (frame === 1) { confettiBurst(0, H, -Math.PI / 3, 90); confettiBurst(W, H, -Math.PI * 2 / 3, 90); }
      if (frame < RUN) {
        if (frame % 32 === 5) rocket();
        if (frame % 55 === 10) rocket();
        if (frame % 24 === 0) balloon();
        if (frame % 40 === 20) hat();
        if (frame % 4 === 0) confettiRain(2);
        if (frame === 150) { confettiBurst(0, H * .8, -Math.PI / 4, 60); confettiBurst(W, H * .8, -Math.PI * 3 / 4, 60); }
      }
      ctx.clearRect(0, 0, W, H);
      for (let i = parts.length - 1; i >= 0; i--) { if (!step(parts[i])) parts.splice(i, 1); }
      for (const p of parts) draw(p);
      if (frame > RUN + 90 || (frame > RUN && !parts.some(p => p.kind !== 'balloon'))) end();
      else raf = requestAnimationFrame(tick);
    }
    function end() {
      if (over) return; over = true;
      cancelAnimationFrame(raf);
      removeEventListener('keydown', onKey, true); removeEventListener('resize', size);
      el.classList.add('fade');
      setTimeout(() => { el.remove(); onDone && onDone(); }, 600);
    }
    const onKey = e => { e.preventDefault(); e.stopPropagation(); end(); };
    el.addEventListener('click', end);
    addEventListener('keydown', onKey, true);
    if (calm) setTimeout(end, 3000); else raf = requestAnimationFrame(tick);
  }
  window.Party = { start };
})();
