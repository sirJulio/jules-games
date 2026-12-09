# Daily crossword bank

The daily crossword (public/crossword/, src/crossword.js) serves one puzzle a day from `src/crossword-puzzles.js`,
cycling through the bank from puzzle No. 1 on 2026-12-08. The bank holds 30 puzzles, so it repeats after 30 days
unless more are added.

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

To add puzzles, append new lines to `bank.jsonl` and a matching `## N` section to a clues file, then re-run step 5.
Existing puzzles keep their numbers, so add only at the end.
