# The Special One — Manager Mode

A football manager mode that runs in the browser. Pick an edition, take a job, and
play a season: squad, tactics, training, transfers, matchday, the board.

Two editions ship with it:

| | **Contemporary** | **Classic** |
|---|---|---|
| Season | 2026/27 | 2017/18 |
| Players | 17,849 | 17,741 |
| Clubs | 670 | 647 |
| Playable divisions | 34 | 33 |
| Ratings & attributes | EA's public ratings database | sofifa, Sept 2017 |
| Potential / value / wage | modelled (see below) | the game's own numbers |

The desktop workspace uses a navigation rail. Smaller screens move the destinations above the content and stack the scouting report and player details.

## Two sites

The editions are separate sites, so squads, saves and bookmarks never mix:

| | |
|---|---|
| Contemporary | <https://thespecialone.pages.dev/> |
| Classic | <https://thespecialone.pages.dev/fifa18/> |

Both run the same code from `src/`; each page declares its edition in a single
line and `src/core/edition.js` is what everything downstream reads. Supabase stores careers under their account and edition.

## Playing it

Open the site, choose an edition, a division and a club, and name yourself. From
there the top-right button moves time forward; everything else hangs off the nav
rail on the left.

- **Hub** — next fixture, form, where you sit, who is injured, what the board think.
- **Squad** — the XI as cards on the pitch. Drag a card onto another to swap, or
  onto open grass to move the position itself: his role is read from where he
  lands, so pulling the holding midfielder forward in a 4-3-3 makes him a number
  ten and he is rated as one. All twenty-nine formations — the named
  variants included, so 4-3-3 Holding, Attack and Defend are three different
  sides — formation templates, and a
  **role and focus for every shirt** — twenty-five of them, each shifting what
  that player contributes and rewarding the attributes the job leans on. Build-up
  style, defensive approach, mentality, width, set-piece takers, and a six-axis
  read on what the side has been set up to do. Warns you about an illegal or
  daft XI.
- **Potential that moves** — every summer the scouts revise each ceiling from the season he actually had. A young player who plays and plays well gains up to three points (more on European nights); a youngster who is not picked keeps his. In his prime a standout year raises it and a poor one drops it, and from 22 two seasons of barely playing cost potential. Poor match ratings also slow development week to week. Consistent seasons count for more than erratic ones, a season mostly lost to injury costs a point, and past his peak a player's ceiling settles at his current level.
- **Growth profiles** — every player has one of six, shown on his profile: Standard, Early developer, Late bloomer, Long prime, Early decline and Steady. They shift when he grows and when he fades. Peak years run to about 30, decline starts around 31, and position matters: keepers last longest, pace-reliant wide players drop first. From 22 his growth depends on how well he is playing, not just on minutes.
- **Development plans** — teach a player a new position. Every option says how
  long it would take *him*, so a plan not worth starting says so first; he
  learns faster when you actually pick him there, and when it is done he is
  rated in the new position like a natural.
- **Squad Hub** — the squad four ways, as the games split it: **Status** (form,
  morale, match fitness and condition, each with what it is worth to him in
  rating points today, plus the squad role you have promised him), **Stats**,
  **Attributes** and **Financial**.
- **Matchday build-up** — opposition report, your side, and a team talk whose tone
  shifts the squad's morale, which the engine reads directly.
- **Academy** — an intake each summer and scouts you send abroad, with every
  prospect's ceiling shown as a range rather than a number: it narrows as your
  coaches see more of him, and he leaves at twenty whether you were sure or not.
  Facilities decide the class of player that comes through; youth coaching decides
  how fast they grow.
- **Stats** — your squad's season, the division's leaderboards (scorers, assists,
  ratings, man of the match, clean sheets, bookings), and how the team plays home
  against away — each scopeable to **one competition** or all of them. Every
  player's profile carries the same split: league, cup and the rest, with
  appearances, goals, assists, clean sheets and average rating per competition.
- **Calendar** — the season as a month grid, with the transfer window tinted across
  the block and results coloured in. The flat fixture list is a tab on it.
- **Table** — the division, the cup bracket, results.
- **Free agents** — players out of contract, signable for nothing and with the
  window shut. You pay only wages, and lowballing a good one gets a no.
- **Transfers** — search all ~18,000 players, a loan market, contract renewals for
  your own squad, and a negotiating table where the selling club has a stance and a
  patience you can spend. Deals have a shape: add-ons, a sell-on share, payment over
  several years. Rival clubs bid against you, and bid for yours — and you can ask
  them for more, at the risk of losing the bid. **Active Negotiations** keeps
  everything in flight in one place — buying, selling, loans in, loans out,
  renewals — with a mark on whatever is waiting on an answer from you.
- **Matchday** — the match plays out on a **tactical view**: twenty-two men and a
  ball on a top-down pitch, with a broadcast scoreboard, an event ticker and the
  commentary running underneath. The engine stops on your side's clear chances
  and asks what to do with them — hit it, square it, or take him on — with the
  odds of each read from the same function it rolls against, or switch on
  **Watch Only** and it plays itself out without asking you anything. Substitutions and
  touchline changes while it plays, or skip straight to the result.
- **Matchday sound** — synthesised in the browser: one whistle to start, two at half-time, three at full time; the crowd roars your goals, groans at theirs, gasps at a near miss, jeers a booking, and claps through a tight finish.
- **Adaptive music** — an original score synthesised in the browser follows the career: calm menus that brighten with good form and darken with bad, building tension before a match and through the transfer window, a driving beat while you simulate ahead with a cue for every result, and stings for wins, defeats, signings, trophies and the sack. The arrangement changes every eight bars so it never sits on one loop. Music has its own volume in Settings, and the speaker button in the top bar turns all sound on or off.
- **Club** — the club profile: crest, stature, trophy cabinet, what the squad is
  worth, and three standings read off the save rather than decorated — fanbase
  devotion from the ground and the fans' confidence, youth facilities from the
  academy's own two levels, financial stability from weeks of wages in the bank.
- **Board** — objectives, confidence, finances, trophies, career history.

There is a longer note on what is modelled and why in
[`docs/FC27-NOTES.md`](docs/FC27-NOTES.md).

## Accounts and saves

Both edition home pages are public. Choose **Enter game** or **Start a career** to sign in. Continue with Google or use a verified email account. Each edition opens its own careers directly from Supabase. Changes save automatically. **Identity → Career Settings** offers Save now, Career menu and Sign out. Authentication lasts for the browser tab session. Account preferences follow the player across devices.

Supabase email verification stays enabled. The built-in mail service delivers confirmation and recovery emails only to project team addresses. Public players can use Google sign-in. The [database schema](supabase/schema.sql) includes per-account row-level security. Older browser careers can be permanently removed with **Clear old browser data**.

## Touchline tactics

New careers open with the Club Standard 4-2-3-1. Team Room → Tactics lists Double Pivot and Two Forwards alongside the other presets. Those two follow Mourinho's weak- and strong-side overloads, and the tactics desk has a **Special One** preset next to Attacking, Control, Counter and Defensive: a compact block that switches play through the pivot and reads either flank for the overload. Home and the manager setup both offer **Manage as José Mourinho**, which fills in his look, name and nationality. Interviews also offer a **Special One** answer: a short Mourinho-style line that takes the pressure off the players after a defeat. Choose the attacking pattern and apply it before or during a match. Existing careers retain their formation and instructions. The winger’s movement, striker’s lay-off and full-back’s wide run follow the situations in [SoccerTutor’s coaching diagrams](https://assets.soccertutor.com/newsletters/download/Jose-Mourinho-Creating-Exploiting-an-Overload-on-the-Weak-or-Strong-Side.pdf).

## Production

Cloudflare Pages serves the two public edition pages. Supabase uses the Contemporary URL as its Site URL and the Classic URL in its redirect allowlist. Google authorizes the Cloudflare origin and redirects to the hosted Supabase project’s `/auth/v1/callback`. Signup and recovery templates use the generated confirmation link. The service worker revalidates static game assets. Account requests go directly to Supabase.

## Running it locally

No build step. It is plain ES modules, so any static server will do:

```bash
python3 -I tools/devserve.py 8777
```

Then open <http://127.0.0.1:8777>. `tools/devserve.py` is threaded and sends
`no-store`, which plain `http.server` does not — without that an edited module keeps
serving from cache while you are testing.

## How the data is built

`tools/build_data.py` turns two raw dumps into the compact JSON the game loads:

```
tools/raw/fc27_players.csv     EA public ratings API snapshot, edition fc27, 2026-09-12
tools/raw/fifa18_players.csv   sofifa scrape of Classic
         ↓
data/<edition>/{meta,clubs,players}.json
```

Both editions are normalised to exactly the same schema — 34 attributes, positions,
contracts, club and league structure — so the game never branches on which one is
loaded.

**Classic ships real potential, values and wages. EA does not publish any of those
three for FC 27**, so they are modelled: the build fits the relationship between
rating, age and price on the Classic rows and transfers that surface onto FC 27,
then applies league standing, the gap to a player's ceiling, and nine seasons of
transfer-market inflation. `check_calibration()` prints the resulting percentile
ladder next to Classic's real one on every build. Club budgets, reputations and
stadium capacities are derived the same way. They are a model, not data — treat the
FC 27 numbers as plausible rather than authoritative.

The raw dumps are third-party datasets and are not committed. Fetch them, then
rebuild:

```bash
tools/fetch_raw.sh
```

```bash
python3 -I tools/build_data.py
```

Bump `DATA_VERSION` in `src/core/data.js` when the output changes, or browsers will
keep using the data files they already have.

## Checking it

Four harnesses, no framework:

```bash
npm run check:all                        # all of the below
npm run check:syntax                     # every module parses
node tools/cloud_check.mjs               # cloud saves against a stand-in Supabase
node tools/fixture_check.mjs             # the calendar is balanced and alternates
node tools/deals_check.mjs               # loans in and out, renewals, counter-offers
node tools/academy_check.mjs             # intake, scouting, promotion, ageing out
node tools/palette_check.mjs             # contrast, surface depth, the rating ramp
node tools/sim_check.mjs fc27 2000       # match engine against football's real rates
node tools/season_check.mjs fc27 liverpool 2
```

`sim_check` plays thousands of fixtures between real squads and compares goals,
shots, cards, home advantage and scoreline distribution against targets drawn from
real football; it prints `ok` or `OFF` per metric. `season_check` plays whole
seasons and asserts the invariants that matter — every club plays the right number
of games, goals scored equals goals conceded, points equal 3W+D, nobody develops
implausibly, a signing actually completes, and a save survives a round trip.
`cloud_check` stands a fake Supabase project up behind `fetch` and drives the real
client through sign-up, sign-in, upload, download, delete and the awkward parts —
an expired token, a 401 mid-request, a missing table, and two parallel calls that
must not each spend the refresh token.

## Layout

```
index.html
assets/css/game.css        the whole visual language
src/core/                  rng, formatting, DOM helper, data loading
src/game/                  tactics, match engine, season, transfers, progression,
                           world (the save), persistence, cloud sync
supabase/schema.sql        the one table and policy cloud saves need
src/ui/                    shell, shared components, one module per screen
tools/                     data build, badge harvest, dev server, test harnesses
data/                      generated — the two editions
```

Design notes worth knowing before changing things:

- **The division you manage is simulated player by player; the rest of the world is
  a transfer market.** That is what keeps a save under a megabyte and a season quick
  to play through. It is also why the statistics leaderboards cover your division
  only — there are no per-player numbers to rank outside it.
- **Development happens attribute by attribute, and the rating is derived from it.**
  Growth is spent where a player's position is rated and where there is headroom;
  age takes it off the legs first and gives it back to what he has learned. See
  `src/game/development.js`.
- **Static data never changes during a save.** Everything mutable lives in the save
  and refers back by id.
- **The palette is solved from contrast requirements, not chosen.** `tools/palette_check.mjs`
  holds it to them: WCAG for "can you read this", CIELAB distance for "are these two
  accents saying different things" — a luminance ratio is the wrong tool for the
  second, since lime and cyan at the same lightness score near 1.0 and are obviously
  different colours.
- **Every roll goes through a seeded RNG.** A save stores its seed and draw counter,
  so you cannot reroll a bad result by refreshing.

## Credits and licence

The Special One is an independent football management simulation. Player ratings come from the edition datasets. Player photography and club emblems are bundled locally. Each archived work names the photographer or artist, source and licence. [Media credits](assets/media/credits.html)

The code is MIT licensed. The source data and photographs retain their own terms.
