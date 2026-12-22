# Joins bank.jsonl (grids) and clues*.txt into src/crossword-puzzles.js
import glob, json, re, sys
bank = [json.loads(l) for l in open('bank.jsonl')]
clues = {}; cur = None
for f in sorted(glob.glob('clues*.txt')):
    for line in open(f):
        line = line.rstrip('\n')
        if line.startswith('## '): cur = int(line[3:]); clues[cur] = []; continue
        if line.strip(): w, c = line.split(': ', 1); clues[cur].append((w, c.strip()))
out = []
for n, p in enumerate(bank):
    pool = list(clues[n]); ans = []
    for d, r, c, w in p['answers']:
        k = next(i for i, (x, _) in enumerate(pool) if x == w)
        ans.append([d, r, c, w, pool.pop(k)[1]])
    assert not pool, (n, pool)
    for row in p['grid']: assert len(row) == 11
    out.append({'grid': p['grid'], 'words': ans})
js = ('// Daily crossword bank: original 11x11 grids and clues (generated grids, hand-written clues).\n'
      '// Made by scripts/crossword/ — see README there. Each word: [direction, row, col, answer, clue].\n'
      'export const PUZZLES = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')).replace('},{', '},\n{') + ';\n')
open(sys.argv[1] if len(sys.argv) > 1 else '../../src/crossword-puzzles.js', 'w').write(js)
print(len(out), 'puzzles')
