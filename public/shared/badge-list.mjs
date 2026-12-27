// Every badge on the site, and the rules for the ones a game page can work out by itself.
// Used by the browser (badges.mjs) and by the Worker (src/badges.js), so both always agree on what exists.
//
// by: "game"   the page reports it when a game ends (rules below); the Worker also works out what it can from saved scores
//     "server" only the Worker can award it (Heaps Dodgy Can't, Hangman, and badges about other badges)
const B = (id, name, how, quip, tier, art, by = "game") => ({ id, name, how, quip, tier, art, by });
const [b, s, g] = ["bronze", "silver", "gold"];

export const GROUPS = [
  { id: "dodgy", name: "Heaps Dodgy Can't", href: "/heaps-dodgy-cant/", colour: "#46618c", badges: [
    B("dodgy-x", "Too Big to Fail", "Be the heaps grubby can't and win by renaming the company X.", "You renamed the company X. Shameless.", g, "x", "server"),
    B("dodgy-silent", "Silent Partner", "Be a can't when your ringleader becomes X.", "You saw nothing. You knew everything.", g, "silent", "server"),
    B("dodgy-sink", "Hostile Takeover", "Win as a can't by sinking the share price to $0.", "Glub glub went the shareholders.", s, "sink", "server"),
    B("dodgy-hide", "Just a Pot Plant", "Be the heaps grubby can't and survive the AGM.", "Nobody suspects the ficus.", s, "hide", "server"),
    B("dodgy-clean", "Clean Hands", "Win as a can after chairing at least twice and never passing a dodgy policy.", "Squeaky. Almost suspicious.", s, "clean", "server"),
    B("dodgy-fired", "You're Fired", "As a can, call the resignation that sacks the heaps grubby can't.", "Mind the door on their way out.", g, "fired", "server"),
    B("dodgy-nose", "Nose for It", "As a can, name the right person at a winning AGM.", "You could smell it from the car park.", b, "nose", "server"),
    B("dodgy-unfair", "Unfairly Dismissed", "Get sacked as a can, then watch the cans win without you.", "They'll be hearing from your lawyer.", g, "unfair", "server"),
  ] },
  { id: "backgammon", name: "SmukkeGammon", href: "/backgammon/", colour: "#8a3b2e", badges: [
    B("bg-win", "Skål!", "Win your first game.", "First win. Cheers!", b, "skal"),
    B("bg-bot", "Bot Botherer", "Beat the bot.", "It'll be recalculating for days.", b, "bot"),
    B("bg-gammon", "Double Trouble", "Win a gammon.", "Not one checker home. Ouch.", s, "dice"),
    B("bg-brink", "Back from the Brink", "Win a game you were badly losing.", "It looked grim for a while there.", s, "brink"),
    B("bg-mates", "Old Mates", "Finish 25 games against the same person.", "25 games together. Who's counting?", s, "mates", "server"),
    B("bg-triple", "Full Smukke", "Win a backgammon, the rare triple.", "The rare triple. Frame it.", g, "smukke"),
  ] },
  { id: "sudoku", name: "Sudoku", href: "/sudoku/", colour: "#2f8f6b", badges: [
    B("su-first", "Pencil Pusher", "Finish your first puzzle.", "81 squares down.", b, "pencil"),
    B("su-clean", "Spotless", "Finish a Hard puzzle or above with no mistakes and no hints.", "Not a smudge on it.", s, "spot"),
    B("su-week", "Seven Up", "Finish the daily puzzle seven days running.", "A whole week without missing one.", s, "seven"),
    B("su-set", "Full Set", "Finish a puzzle at every level.", "Easy to Ecapeca, the lot.", s, "set"),
    B("su-divine", "Divine Intervention", "Finish the Ecapeca level without a hint.", "A higher power is impressed.", g, "divine"),
    B("su-ecapeca", "Ecapeca", "Finish a Medium puzzle or above with no mistakes, no hints and no notes.", "All of it, in your head.", g, "brain"),
  ] },
  { id: "minesweeper", name: "Minesweeper", href: "/minesweeper/", colour: "#e08a3c", badges: [
    B("ms-easy", "Ten Toes", "Clear Beginner with everything still attached.", "All ten accounted for.", b, "toes"),
    B("ms-mid", "Middle Ground", "Clear Intermediate.", "Well dug.", b, "mole"),
    B("ms-expert", "Bomb Disposal", "Clear Expert.", "99 mines, none of them yours.", s, "bomb"),
    B("ms-noflag", "No Flags Given", "Clear Intermediate or Expert without planting a flag.", "Kept it all in your head.", s, "noflag"),
    B("ms-quick", "Quick Sweep", "Clear Expert in under 2 min 30 s.", "The broom's still smoking.", g, "broom"),
  ] },
  { id: "solitaire", name: "Solitaire", href: "/solitaire/", colour: "#3f7fb0", badges: [
    B("so-first", "Ace Face", "Win your first game.", "Everything in its place.", b, "ace"),
    B("so-three", "Three's Company", "Win on draw three.", "The hard way round.", s, "three"),
    B("so-noundo", "No Take-Backs", "Win without undo or a hint.", "Every move, first go.", s, "lock"),
    B("so-fast", "Speed Dealer", "Win in under 3 minutes.", "Hope the cards are all right.", s, "watch"),
    B("so-streak", "Hot Hand", "Win five in a row.", "Someone check the deck.", g, "hot"),
  ] },
  { id: "mahjong", name: "Mahjong Solitaire", href: "/mahjong/", colour: "#5b8a4a", badges: [
    B("mj-quick", "Small Stack", "Clear the 48-tile board.", "Tidy little table.", b, "stack"),
    B("mj-classic", "Great Wall", "Clear the 144-tile board.", "Brick by brick.", s, "wall"),
    B("mj-many", "Tile Tragic", "Clear 25 boards.", "25 boards. You're one of us now.", s, "tragic"),
    B("mj-pure", "No Peeking", "Clear the 144-tile board without hints or undo.", "And not one little look.", g, "blind"),
  ] },
  { id: "words", name: "Word Groups", href: "/word-groups/", colour: "#8d6bb5", badges: [
    B("wg-first", "Pigeonholed", "Solve your first puzzle.", "Everything in its box.", b, "pigeon"),
    B("wg-perfect", "Four from Four", "Solve one with no mistakes.", "Straight through.", s, "four"),
    B("wg-close", "Skin of Your Teeth", "Solve one with a single mistake left.", "That was a bit close.", s, "tooth"),
    B("wg-streak", "Word Nerd", "No mistakes, five days running.", "Five perfect days. Get a library card.", g, "nerd"),
  ] },
  { id: "crossword", name: "Daily Crossword", href: "/crossword/", colour: "#c99a1e", badges: [
    B("cw-first", "Cross Words", "Finish your first crossword without a reveal.", "No need to be cross.", b, "cross"),
    B("cw-fast", "Smoko Solve", "Finish in under 5 minutes, no reveals.", "Done before the tea went cold.", s, "smoko"),
    B("cw-clean", "Inked In", "Finish without a single check or reveal.", "Pen, not pencil.", s, "ink"),
    B("cw-week", "Creature of Habit", "Finish seven days running.", "Same time tomorrow?", s, "habit"),
    B("cw-month", "Part of the Furniture", "Finish 30 days running.", "We've put your name on the chair.", g, "chair"),
  ] },
  { id: "hangman", name: "Hangman", href: "/hangman/", colour: "#2f62b5", badges: [
    B("hm-first", "Cut Loose", "Win your first match.", "Dusted off and walking away.", b, "loose", "server"),
    B("hm-clean", "Not a Scratch", "Solve a word without a single wrong guess.", "They never even got the pencil out.", s, "unscratched", "server"),
    B("hm-thread", "By a Thread", "Solve a word with one wrong guess left.", "Breathe out.", s, "thread", "server"),
    B("hm-stump", "Lost for Words", "In swap words, set a word that beats a friend, or the medium or hard bot.", "They'll be looking that one up.", s, "stump", "server"),
    B("hm-nil", "Three-Nil", "Win a match three rounds to nil against a friend, or the medium or hard bot.", "Not even close.", g, "nil", "server"),
  ] },
  { id: "chess", name: "Julio's Chess", href: "/chess/", colour: "#b8623f", badges: [
    B("ch-first", "Checkmate, Mate", "Win your first game.", "First king down.", b, "king"),
    B("ch-regulars", "Met the Regulars", "Beat four different bots without a hint or take-back.", "They've saved you a seat.", s, "table"),
    B("ch-knight", "Horse Play", "Finish a game with a checkmate by a knight.", "Nobody ever sees the horse coming.", s, "horse"),
    B("ch-under", "Queen? Nah", "Win after turning a pawn into something other than a queen.", "Show-off.", s, "nah"),
    B("ch-tempest", "Bird Whisperer", "Beat Tempest without a hint or take-back.", "She'd like a word outside.", g, "bird"),
  ] },
  { id: "site", name: "Across the whole site", href: "/", colour: "#2f5d4a", badges: [
    B("all-look", "Having a Look Around", "Play three different games.", "Make yourself at home.", b, "compass"),
    B("all-round", "All-Rounder", "Earn a badge in every game that has them.", "Bats, bowls, does crosswords.", s, "cricket", "server"),
    B("all-sweep", "Clean Sweep", "Earn every badge there is.", "Every last one. Go outside.", g, "sweep", "server"),
  ] },
];
export const BADGES = new Map(GROUPS.flatMap((gr) => gr.badges.map((x) => [x.id, { ...x, group: gr.id, colour: gr.colour }])));

// How many days in a row, ending on `end` ("2026-12-25"), are in the list
export function run(days, end) {
  const have = new Set(days); let n = 0;
  for (let t = Date.parse(end + "T00:00:00Z"); have.has(new Date(t).toISOString().slice(0, 10)); t -= 86400000) n++;
  return n;
}

// Site badges that depend on the others
export function siteBadges(have) {
  const out = [], games = GROUPS.filter((x) => x.id !== "site");
  const started = games.filter((x) => x.badges.some((y) => have.has(y.id))).length;
  if (started >= 3) out.push("all-look");
  if (started === games.length) out.push("all-round");
  if (games.every((x) => x.badges.every((y) => have.has(y.id))) && (have.has("all-look") || started >= 3)) out.push("all-sweep");
  return out;
}

// What a finished game earns. facts come from the page; mark(key, value) remembers a value for this player
// on this device and returns every value kept under that key.
const SU_LEVELS = ["easy", "medium", "hard", "expert", "ecapeca"];
const RULES = {
  backgammon: (f) => f.won && ["bg-win", f.bot && "bg-bot", f.kind === "gammon" && "bg-gammon", f.kind === "backgammon" && "bg-triple", f.brink && "bg-brink"],
  sudoku: (f, mark) => {
    if (!f.won) return;
    const levels = mark("su-levels", f.level);
    return ["su-first", f.level !== "easy" && f.level !== "medium" && !f.mistakes && !f.hints && "su-clean", SU_LEVELS.every((l) => levels.includes(l)) && "su-set",
      f.level !== "easy" && f.slips === 0 && f.noted === false && !f.hints && "su-ecapeca",
      f.level === "ecapeca" && !f.hints && "su-divine", f.daily && run(mark("su-days", f.daily), f.daily) >= 7 && "su-week"];
  },
  minesweeper: (f) => f.won && [{ beginner: "ms-easy", intermediate: "ms-mid", expert: "ms-expert" }[f.level], f.level !== "beginner" && f.flagged === false && "ms-noflag", f.level === "expert" && f.secs < 150 && "ms-quick"],
  solitaire: (f) => f.won && ["so-first", f.draw === 3 && "so-three", f.helped === false && "so-noundo", f.secs < 180 && "so-fast", f.streak >= 5 && "so-streak"],
  mahjong: (f, mark) => f.won && [f.mode === "classic" ? "mj-classic" : "mj-quick", f.mode === "classic" && f.helped === false && "mj-pure", mark("mj-boards", f.board).length >= 25 && "mj-many"],
  // onDay: solved on the puzzle's own date, so a streak can't be made up from the archive in one sitting
  words: (f, mark) => f.won && ["wg-first", f.mistakes === 0 && "wg-perfect", f.mistakes === 3 && "wg-close", f.mistakes === 0 && f.onDay && run(mark("wg-perfect-days", f.date), f.date) >= 5 && "wg-streak"],
  // bot: which regular, or null for a person. mateBy: the piece that gave checkmate
  chess: (f, mark) => f.won && f.moves > 1 && ["ch-first", f.how === "checkmate" && f.mateBy === "n" && "ch-knight", f.under && "ch-under",
    f.bot && !f.helped && mark("ch-bots", f.bot).length >= 4 && "ch-regulars", f.bot === "tempest" && !f.helped && "ch-tempest"],
  crossword: (f, mark) => {
    if (!f.won) return;
    const days = f.onDay ? run(mark("cw-days", f.date), f.date) : 0;
    return [!f.reveals && "cw-first", !f.reveals && f.secs < 300 && "cw-fast", !f.reveals && f.checks === 0 && "cw-clean", days >= 7 && "cw-week", days >= 30 && "cw-month"];
  },
};
export function earnedBy(game, facts, mark) {
  const got = (RULES[game]?.(facts, mark) || []).filter(Boolean);
  if (mark("games", game).length >= 3) got.push("all-look");
  return got;
}
