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
- `public/shared/player.js` — one name + PIN sign-in for every game (see **Players** below)
- `public/404.html` — not-found page
- `src/worker.js` — the Worker and the `GameRoom` Durable Object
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

Put it in its own folder under `public/` (for example `public/chess/index.html`) and add a tile for it to `public/index.html`. Redeploy with `npm run deploy`.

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

The game itself lives in `public/word-groups/`: static HTML, CSS, JavaScript and JSON, with no database. Use an ordinary static web server to serve `public/` for local testing (for example `python3 -m http.server 8000 --directory public`, then open `http://localhost:8000/word-groups/`).

New puzzles are written automatically. `.github/workflows/word-groups.yml` runs once a day. When 10 or fewer days are queued, or the archive has a gap, it tops up `public/word-groups/puzzles.json` to 14 days ahead (then fills the gaps), using the Claude API through `scripts/word-groups/generate.mjs`. Nobody approves the puzzles, so each one must first pass every check:

1. `scripts/word-groups/checks.mjs` rejects wrong shapes, repeated words, words given away by a title, recently used titles, repeated groups and too many recent words.
2. Three separate solvers get the 16 shuffled words without the answer. If any of them finds a different grouping, the puzzle is dropped.
3. A final check looks for a second valid solution, wrong facts, weak links and anything not family-friendly.

Accepted puzzles are committed to `main` and deployed. Each run stops at the limits in `LIMITS` (7 puzzles, 16 drafts, about US$4). A failed run is retried by the next day's run, and an issue is opened only when fewer than 7 days are queued. It needs the repository secret `ANTHROPIC_API_KEY`. To pause it, disable the "Word Groups puzzles" workflow in the Actions tab. A pull request that changes the writer prints three sample puzzles and saves nothing.

To add a puzzle by hand, append a record to `public/word-groups/puzzles.json`, copying the structure of an existing one, with a unique Melbourne calendar date (`YYYY-MM-DD`). Playtest the shuffled set, checking for a competing group of four that could also be right. Then run `node --test tests/word-groups.test.mjs tests/word-groups-writer.test.mjs` and commit.

Static files can be read before the date by anyone who inspects the source. Dates control what is shown in the game, not what someone can find in the files. On a day without a queued puzzle, the latest available puzzle and archive stay playable. Don't revise an already released puzzle in place unless fixing an error; saves are tied to the date.
