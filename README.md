# games.jdunne.au

Home of SmukkeGammon (backgammon), Sudoku, Solitaire, Mahjong Solitaire, Word Groups, the Daily Crossword and future games, served at games.jdunne.au.

Backgammon for two players on separate devices, with an optional bot opponent. Runs on Cloudflare: the page is served as static assets, and each game room is a Durable Object that stores the board and pushes every move to both players over a WebSocket.

No accounts are needed. Each room has a code (for example `wombat-482`); anyone with the invite link can join that room.

## Files

- `public/index.html` — the games landing page (games.jdunne.au)
- `public/backgammon/index.html` — the backgammon game (games.jdunne.au/backgammon)
- `public/sudoku/index.html` and `public/sudoku/engine.js` — Sudoku (games.jdunne.au/sudoku). Runs entirely in the browser; progress, settings and best times are kept on the device
- `public/minesweeper/index.html` — Minesweeper (games.jdunne.au/minesweeper). Runs entirely in the browser; best times are kept on the device
- `public/solitaire/index.html` — Klondike solitaire (games.jdunne.au/solitaire). Runs entirely in the browser; the game in progress, settings and stats are kept on the device. `?deal=N&draw=1|3` opens a numbered deal
- `public/mahjong/index.html` — Mahjong Solitaire with 48- or 144-tile deals, hints and undo. The game in progress is saved on the device.
- `public/crossword/index.html` — the Daily Crossword (games.jdunne.au/crossword). One 11x11 quick crossword a day, the same for everyone, changing at midnight Perth time
- `src/crossword.js` and `src/crossword-puzzles.js` — serves the day's puzzle (never a future one) and its scoreboard; the puzzle bank is built by `scripts/crossword/`
- `public/heaps-dodgy-cant/` — Heaps Dodgy Can't (games.jdunne.au/heaps-dodgy-cant), a hidden-role boardroom game for 5 to 10 seats, filled by people and bots
- `src/dodgy/` — its server side: `engine.js` (the rules), `bots.js`, `words.js` (policies, table talk, signs, headlines) and `room.js` (the `BoardRoom` Durable Object)
- `public/hangman/` — Hangman (games.jdunne.au/hangman) for two people, or one and a bot
- `src/hangman/` — its server side: `engine.js` (the rules), `bot.js`, `words.js` (words the game picks), `dictionary.js` (words the bot knows), `badges.js` and `room.js` (the `HangRoom` Durable Object)
- `public/chess/` — Julio's Chess (games.jdunne.au/chess): `engine.mjs` (the rules and the search, shared with the server), `bots.mjs` (the six regulars), `thinker.mjs` (bots think in the background), `openings.mjs`, `review.mjs` (looking back over a game), `art.mjs` (pieces and faces), `game.mjs` (the page)
- `src/chess/room.js` — online chess: the `ChessRoom` Durable Object, with the clocks
- `public/shared/player.js` — one name + PIN sign-in for every game (see **Players** below)
- `public/404.html` — not-found page
- `src/worker.js` — the Worker and the `GameRoom` Durable Object
- `src/badges.js` — achievement badges (see **Badges** below)
- `src/players.js` — players: names kept with a PIN, and moving scores to a player
- `wrangler.toml` — Cloudflare settings

## Deploy

You need Node.js 18 or later and your Cloudflare account (the one that already runs jdunne.au).

1. In this folder, install the tools:
   ```
   npm install
   ```
2. Sign in to Cloudflare (opens a browser window):
   ```
   npx wrangler login
   ```
3. Deploy:
   ```
   npm run deploy
   ```
   Wrangler prints a `*.workers.dev` address. Open it to check the game loads.
4. Add the subdomain. In the Cloudflare dashboard go to **Workers & Pages → games-jdunne → Settings → Domains & Routes → Add → Custom domain**, and enter `games.jdunne.au`. Cloudflare creates the DNS record and certificate for you, because jdunne.au's DNS is already on Cloudflare.

Durable Objects with SQLite storage are available on the Workers Free plan, so this should cost nothing at two-player scale.

## Play

1. Open games.jdunne.au and choose Backgammon. You get a new room and the address changes to `/backgammon/?room=<code>`.
2. Tap **Copy invite link** and send it to your friend.
3. Each of you taps **Sit as White** or **Sit as Black**. Your seat is remembered on that device.

To play the computer, sit at one colour and tap **Invite bot as** the other.

## Adding a game

Put it in its own folder under `public/` (for example `public/draughts/index.html`) and add a tile for it to `public/index.html`. Redeploy with `npm run deploy`.

Every game uses the same sign-in. Add `<script src="/shared/player.js"></script>`, put `<span id="playerChip"></span>` in the header and call `JGPlayer.mount(document.getElementById("playerChip"))`. For scores, send `JGPlayer.id()` and `JGPlayer.name()` (call `await JGPlayer.ensure()` first to ask for a name), and on the server refuse a name kept with someone else's PIN with `nameTaken()` from `src/players.js`, answering 409. Add the new score table to `mergeScores()` in `src/players.js`, so scores follow a player who signs in on another device. Don't keep your own player id or name in localStorage.

## Players

One name and PIN for the whole site. A player is a random id kept in the browser (`jg.player` in localStorage) with a name. The round button at the top of each game opens a menu to change the name, keep it with a 4-digit PIN, or sign out on this device.

- A name kept with a PIN belongs to that player (D1 table `players`). The same name and PIN on another device signs in as them, with their seats, scores and history. Five wrong PINs lock the name for 10 minutes.
- Nobody else can use a kept name, in the sign-in box or on a scoreboard.
- When someone signs in to a kept name, scores this device made under the same name (or no name) move to that player.
- Before this, SmukkeGammon kept `bg-player`/`bg-name`/`bg-pinned`, and Sudoku, Minesweeper and Crossword kept `sudoku.player.v1`/`sudoku.name.v1`. `player.js` reads those once, and moves the other id's scores to the player it keeps (`POST /api/player/merge`, which never moves scores away from an id with a PIN). It still writes those keys, so a page not moved over yet sees the same player.

```
POST /api/player {name,pin,player,merge}   sign in, keep a name with a PIN, or move my PIN to a new name
GET  /api/player/name?name=<n>&player=<id> {taken}
POST /api/player/merge {from,to}
GET  /api/player/<id>/games                a player's SmukkeGammon games
```

The Daily Crossword uses it too.

Kris Kringle keeps its own PINs: each event's organiser lists the people, and each person's PIN only opens that event.

## Badges

Achievement badges for every game, kept in D1 (tables `badges` and `badge_pins`, created on first use). `public/shared/player.js` loads them on every page with the sign-in button; **My badges** in that button's menu opens the shelf.

- `public/shared/badge-list.mjs`: every badge, and the rules for what a finished game earns. `badge-art.mjs` holds the drawings.
- `public/shared/badges.mjs`: the shelf, the "New badge" pop-up, and sending badges to the server.
- `src/badges.js`: storage, badges that saved scores already prove, and pinned badges on scoreboards.
- `src/dodgy/badges.js` and `src/hangman/badges.js`: Heaps Dodgy Can't and Hangman, worked out on the server when a game or round ends.

A new game needs a group in `badge-list.mjs`, a drawing per badge, a rule, and one call when a game ends: `JGBadges.finish("draughts", { won: true })`. A new game also means All-Rounder and Clean Sweep need it, for anyone who hasn't earned them yet.

```
POST /api/badges       {player,earned:[ids]}   what this player has, after adding anything new
POST /api/badges/pins  {player,pins:[ids]}     up to three to show beside the name
```

## Game history

Finished games (with every roll and move) are saved per room. To see them:

```
https://games.jdunne.au/api/room/<code>/history
```

The latest 200 games per room are kept.

The current board of a room can be read (not changed) at `https://games.jdunne.au/api/room/<code>/state`.

## Sudoku scoreboards

Finished Sudoku games can go on shared scoreboards: one per level, plus one for each day's puzzle. They live in the D1 database (binding `DB`, table `sudoku_scores`, created automatically on first use). See `src/sudoku.js`.

```
https://games.jdunne.au/api/sudoku/scores?board=hard
https://games.jdunne.au/api/sudoku/scores?board=daily:2026-12-04
```

## Daily Crossword

Puzzle No. 1 is 8 December 2026; each day after is the next puzzle from the bank in `src/crossword-puzzles.js`
(60 puzzles, up to 5 February 2027, then it starts over). See `scripts/crossword/README.md` for how puzzles are made and added.
Finished solves without reveals go on that day's scoreboard (D1 table `crossword_scores`, created on first use).

```
https://games.jdunne.au/api/crossword/puzzle?date=2026-12-08
https://games.jdunne.au/api/crossword/scores?date=2026-12-08
```

## Heaps Dodgy Can't

Each four-letter room is a `BoardRoom` Durable Object that holds the whole game. Phones are only ever sent what their own seat is allowed to know (`view()` in `src/dodgy/engine.js`), and bots decide from that same view. Bots cover for anyone who drops out for 25 seconds. Rooms delete themselves a day or two after everyone leaves.

Add or change policies, table-talk lines, signs and headlines in `src/dodgy/words.js`. Starting share prices, costs, the "too big to fail" prices (`X_LINE`, `X_AFTER`) and the mix of policies (`DECK`) are at the top of `engine.js`. Then run `node --test tests/dodgy.test.mjs`.

## Hangman

Each four-letter room is a `HangRoom` Durable Object holding the match. The hidden word is never sent to someone still guessing it. Rooms are deleted 14 days after everyone leaves.

- **Same word**: both guess one word from `src/hangman/words.js`. **Swap words**: each sets a word for the other.
- Solving beats not solving, then fewest wrong guesses, then the faster time. Seven wrong guesses each, first to three rounds (`LIVES` and `WINS` in `engine.js`).
- If someone drops out for 20 seconds, the other can let the bot fill in until they're back.

`node tests/hangman-sim.mjs` plays bots and modelled players against each other and prints how close the matches are. To change how hard a bot is, edit `LEVELS` in `src/hangman/bot.js` and run it again. Then run `node --test tests/hangman.test.mjs`.

## Julio's Chess

Games against the regulars run entirely in the browser, so they cost the server nothing, and are kept on the device. Each five-letter room for two people is a `ChessRoom` Durable Object that checks every move and keeps the clocks. Anyone else with the link can watch. Rooms are deleted 60 days after the last move.

- Clock choices are `TIMES` in `src/chess/room.js`, with their labels in `public/chess/game.mjs`. Clocks start once both sides have moved.
- To change how hard a bot is, edit its `depth` (moves it looks ahead) and `wobble` (how far from the best move it strays) in `public/chess/bots.mjs`. `node tests/chess-sim.mjs 20` plays each bot against the one below it (about 7 minutes).
- `node --test tests/chess.test.mjs` checks the rules against the well-known move counts.

## Run locally

```
npm run dev
```

then open http://localhost:8787.

## Bot opponent (wildbg)

Any player or observer can tap **Invite bot as White/Black** to seat the [wildbg](https://github.com/carsten-wenderdel/wildbg) engine (MIT/Apache-2.0, by Carsten Wenderdel). The bot runs in the browser of whoever invited it, so that page has to stay open while the bot plays. **Auto finish** also plays with wildbg when it is loaded, and falls back to a simple race strategy when it isn't.

The engine is not stored in this repo. The GitHub Action in `.github/workflows/deploy.yml` downloads wildbg (pinned to a fixed commit, using the stronger networks from its `nets` branch), compiles it to WebAssembly, and places it in `public/backgammon/wildbg/` before deploying.

## Automatic deploys from GitHub

Every push to `main` builds and deploys the site. For the deploy step, add two repository secrets under **Settings → Secrets and variables → Actions**:

- `CLOUDFLARE_ACCOUNT_ID`: shown on the right-hand side of the Workers & Pages overview in the Cloudflare dashboard.
- `CLOUDFLARE_API_TOKEN`: create one at **My Profile → API Tokens → Create Token**, using the **Edit Cloudflare Workers** template.

Without the secrets the Action still builds everything and offers the finished site as a downloadable artifact named `site`.

## Maintain Word Groups

The whole game lives in `public/word-groups/`. It is static HTML, CSS, JavaScript and JSON. No model, scheduled service, database, or paid API runs it. Use an ordinary static web server to serve `public/` for local testing (for example `python3 -m http.server 8000 --directory public`, then open `http://localhost:8000/word-groups/`).

To add a puzzle, append a new record to `public/word-groups/puzzles.json`, copying the structure of an existing record. Use the next unused Melbourne calendar date (`YYYY-MM-DD`). Write four distinct category titles and exactly four unique words per category, easiest group first. Include a few words that seem to fit another group, but check that no other complete set of four groups works. Then run `node --test tests/word-groups.test.mjs tests/word-groups-bank.test.mjs` and commit the file. The existing Games deployment publishes it.

Puzzles are queued up to 31 December 2027. The bank test uses `scripts/word-groups/checks.mjs`. From 21 December 2026 on, it requires one puzzle for every day, and rejects words given away by a title, titles reused within 119 days (17 weeks), repeated groups, and more than two words shared with puzzles within 14 days. For a large batch, also have someone (or a model) who hasn't seen the answers solve the shuffled words, and compare with `sameGrouping`.

A person or a local model can draft candidates. Only put puzzles you'd happily publish in this JSON; static files can be read before the date by anyone who inspects the source. Dates control what is shown in the game, not what someone can find in the files. To keep a weekday or week queued, add the approved records ahead of time. On a day without a queued puzzle, the latest available puzzle and archive stay playable. Don't revise an already released puzzle in place unless fixing an error; saves are tied to the date.
