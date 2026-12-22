# Daily crossword bank

The daily crossword (public/crossword/, src/crossword.js) serves one puzzle a day from `src/crossword-puzzles.js`,
going through the bank from puzzle No. 1 on 2026-12-08. The bank holds 60 puzzles, so the last new one is
No. 60 on 2027-02-05. After the last puzzle the bank starts again from No. 1.

How the puzzles are made (run these from this folder):

1. `build_words.py <en_AU> <google-10000-english-no-swears.txt>` makes `words.txt`: everyday words, checked against
   the LibreOffice en_AU Hunspell dictionary (so spelling is Australian), minus `block.txt`, plus the Aussie and
   British favourites in `extra.txt`. Needs `pip install wordfreq spylls`.
   - en_AU: https://github.com/LibreOffice/dictionaries/tree/master/en (en_AU.dic + en_AU.aff; pass the path without extension)
   - word list: https://github.com/first20hours/google-10000-english
2. `gen.py COUNT SEED [used.txt] > more.jsonl` makes original 11x11 British-style grids (every other square checked,
   180° symmetry) and fills them from `words.txt`. Words of four letters or more aren't repeated across the bank
   when `used.txt` lists the answers already used.
3. `swap.py bank.jsonl N OLD [NEW]` swaps one answer that doesn't suit for another that fits the crossing letters.
4. Write a clue for every answer in `clues*.txt` (`## N` heads each puzzle, then `ANSWER: clue`).
   Keep them family-friendly, with Australian/British spelling and local references.
5. `assemble.py ../../src/crossword-puzzles.js` joins grids and clues and checks every answer has a clue.

## Monthly top-up

Add 31 puzzles a month (31 keeps ahead of the calendar), merged before the last puzzle's day. Merging late would
change which puzzle belongs to any repeat days already played.

1. Build `words.txt` (step 1), and put the bank's answers from the last 60 puzzles, one per line, in `used.txt`.
2. Generate more grids than needed (step 2, new seed) and keep the best. Add dull or unsuitable words to `block.txt`,
   then generate replacements, adding the kept answers to `used.txt` first.
3. Append the new lines to the end of `bank.jsonl`. Never edit, reorder or remove existing lines: they are live.
4. Write the clues in a new `cluesN.txt`. `## N` is the line number in `bank.jsonl` counting from 0, so `## 60` is puzzle No. 61.
   Write each clue fresh, including for short answers that have appeared before, and check any facts in it.
5. Run `assemble.py` (step 5), which reads every `clues*.txt`, then `node --test tests/crossword-bank.test.mjs` from the repo root.
6. Update the puzzle count and last date here and in the main README.
