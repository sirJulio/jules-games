# Makes original 11x11 British-style crossword grids filled from words.txt.
# usage: python3 gen.py COUNT SEED [used.txt]  -> prints JSON lines {grid:[11 strings, '#'=block], slots:[...]}
import sys, random, json
N = 11
words = []
for line in open('words.txt'):
    w, z = line.split(); words.append((w, float(z)))
score = dict(words)
bylen = {}
for w, z in words: bylen.setdefault(len(w), []).append(w)
idx = {}
for w, z in words:
    for i, ch in enumerate(w): idx.setdefault((len(w), i, ch), set()).add(w)

def runs(black):
    out = []
    for horiz in (True, False):
        for a in range(N):
            b = 0
            while b < N:
                cell = (a, b) if horiz else (b, a)
                if cell in black: b += 1; continue
                s = b
                while b < N and ((a, b) if horiz else (b, a)) not in black: b += 1
                cells = [((a, k) if horiz else (k, a)) for k in range(s, b)]
                out.append(('A' if horiz else 'D', cells))
    return out

def template(rng):
    for _ in range(5000):
        black = {(r, c) for r in range(1, N, 2) for c in range(1, N, 2)}
        cand = [(r, c) for r in range(N) for c in range(N) if (r % 2 == 0 or c % 2 == 0) and (r, c) <= (N-1-r, N-1-c)]
        for cell in rng.sample(cand, rng.randint(5, 9)):
            black.add(cell); black.add((N-1-cell[0], N-1-cell[1]))
        rs = runs(black)
        if any(len(c) == 2 for _, c in rs): continue
        slots = [(d, c) for d, c in rs if len(c) >= 3]
        covered = {x for _, c in slots for x in c}
        whites = {(r, c) for r in range(N) for c in range(N)} - black
        if covered != whites: continue
        # every white cell must be in a word, and every word half-checked at least
        cnt = {}
        for _, c in slots:
            for x in c: cnt[x] = cnt.get(x, 0) + 1
        if any(sum(cnt[x] == 2 for x in c) < (len(c)) // 2 for _, c in slots): continue
        if not (22 <= len(slots) <= 28): continue
        if sum(len(c) == 11 for _, c in slots) > 2: continue
        if sum(len(c) == 3 for _, c in slots) > 6: continue
        # connected
        start = next(iter(whites)); seen = {start}; st = [start]
        while st:
            r, c = st.pop()
            for nb in ((r+1, c), (r-1, c), (r, c+1), (r, c-1)):
                if nb in whites and nb not in seen: seen.add(nb); st.append(nb)
        if seen != whites: continue
        return black, slots
    raise SystemExit('no template')

def fill(slots, used, rng, budget=[0]):
    grid = {}
    assigned = [None] * len(slots)
    mine = set()
    def cands(i):
        d, cells = slots[i]; L = len(cells)
        sets = [idx.get((L, k, grid[x]), set()) for k, x in enumerate(cells) if x in grid]
        base = min(sets, key=len) if sets else bylen.get(L, [])
        res = [w for w in base if all(w in s for s in sets) and w not in mine and w + 'S' not in mine and not (w[-1] == 'S' and w[:-1] in mine) and (w not in used if L > 3 else used3.get(w, 0) < 2)]
        return res
    def rec():
        budget[0] += 1
        if budget[0] > 20000: return False
        open_ = [i for i in range(len(slots)) if assigned[i] is None]
        if not open_: return True
        best = None
        for i in open_:
            c = cands(i)
            if not c: return False
            if best is None or len(c) < len(best[1]): best = (i, c)
        i, c = best
        c.sort(key=lambda w: -(score[w] + rng.random() * 2.5))
        for w in c[:12]:
            cells = slots[i][1]; setnow = [x for x in cells if x not in grid]
            for k, x in enumerate(cells): grid[x] = w[k]
            assigned[i] = w; mine.add(w)
            if rec(): return True
            assigned[i] = None; mine.discard(w)
            for x in setnow: del grid[x]
        return False
    budget[0] = 0
    return assigned if rec() else None

count, seed = int(sys.argv[1]), int(sys.argv[2])
used = set(open(sys.argv[3]).read().split()) if len(sys.argv) > 3 else set()
used3 = {}
rng = random.Random(seed)
made = 0
while made < count:
    black, slots = template(rng)
    # number the slots in reading order, across before down
    a = fill(slots, used, rng)
    if not a: continue
    rows = [''.join('#' if (r, c) in black else '.' for c in range(N)) for r in range(N)]
    for (d, cells), w in zip(slots, a):
        for (r, c), ch in zip(cells, w): rows[r] = rows[r][:c] + ch + rows[r][c+1:]
    used |= {w for w in a if len(w) > 3}
    for w in a:
        if len(w) == 3: used3[w] = used3.get(w, 0) + 1
    print(json.dumps({'grid': rows, 'answers': [[d, cells[0][0], cells[0][1], w] for (d, cells), w in zip(slots, a)]}))
    made += 1
