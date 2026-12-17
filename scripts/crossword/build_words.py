# Builds words.txt: everyday English words (Australian spelling) with a frequency score.
# Base list: google-10000-english-no-swears, checked against the en_AU Hunspell dictionary.
# US spellings are swapped for the Australian form where one exists (color -> colour).
import sys, re, wordfreq
from spylls.hunspell import Dictionary
d = Dictionary.from_files(sys.argv[1])
block = set(open('block.txt').read().split())
def au(w):
    if d.lookup(w): return w
    for a, b in (('or', 'our'), ('ize', 'ise'), ('yze', 'yse'), ('ization', 'isation'), ('izing', 'ising'), ('ized', 'ised'),
                 ('er', 're'), ('ers', 'res'), ('og', 'ogue'), ('ense', 'ence'), ('eled', 'elled'), ('eling', 'elling'), ('ors', 'ours')):
        if w.endswith(a) and d.lookup(w[: -len(a)] + b): return w[: -len(a)] + b
    if w == 'gray': return 'grey'
    return None
out = {}
for w in open(sys.argv[2]).read().split():
    if not re.fullmatch(r'[a-z]{3,11}', w): continue
    w = au(w)
    if not w or w in block: continue
    z = wordfreq.zipf_frequency(w, 'en')
    if z < (3.8 if len(w) == 3 else 2.8): continue
    out[w] = z
for w in [x for l in open('extra.txt') if not l.startswith('#') for x in l.split()]:
    if w.lower() in block: continue
    out[w.lower()] = max(out.get(w.lower(), 0), 5.5)   # local favourites get a boost
with open('words.txt', 'w') as f:
    for w, z in sorted(out.items(), key=lambda x: -x[1]): f.write(f'{w.upper()} {z:.2f}\n')
print(len(out))
