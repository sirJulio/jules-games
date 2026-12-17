# usage: swap.py bank.jsonl N OLD [NEW]  -> lists replacements for OLD in puzzle N (or applies NEW)
import sys, json, re
lines = open(sys.argv[1]).read().splitlines()
n, old = int(sys.argv[2]), sys.argv[3]
p = json.loads(lines[n]); g = [list(r) for r in p['grid']]
a = next(x for x in p['answers'] if x[3] == old)
d, r, c, w = a
cells = [(r + (k if d == 'D' else 0), c + (k if d == 'A' else 0)) for k in range(len(w))]
def checked(rr, cc):
    other = 'D' if d == 'A' else 'A'
    for e in p['answers']:
        if e[0] != other: continue
        for k in range(len(e[3])):
            if (e[1] + (k if other == 'D' else 0), e[2] + (k if other == 'A' else 0)) == (rr, cc): return True
    return False
pat = ''.join(g[rr][cc] if checked(rr, cc) else '.' for rr, cc in cells)
if len(sys.argv) > 4:
    new = sys.argv[4]; assert re.fullmatch(pat, new), pat
    for (rr, cc), ch in zip(cells, new): g[rr][cc] = ch
    p['grid'] = [''.join(x) for x in g]; a[3] = new
    lines[n] = json.dumps(p); open(sys.argv[1], 'w').write('\n'.join(lines) + '\n'); print('ok', pat, new)
else:
    used = set(x for l in lines for x in [e[3] for e in json.loads(l)['answers']])
    ws = [l.split()[0] for l in open('words.txt')]
    print(pat, [x for x in ws if re.fullmatch(pat, x) and x not in used][:40])
