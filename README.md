# GAFFER — Manager Mode

A football manager mode that runs in the browser. Pick an edition, take a job, and
play a season: squad, tactics, training, transfers, matchday, the board.

Two editions ship with it:

| | **EA SPORTS FC 27** | **FIFA 18** |
|---|---|---|
| Season | 2026/27 | 2017/18 |
| Players | 17,849 | 17,741 |
| Clubs | 670 | 647 |
| Playable divisions | 34 | 33 |
| Ratings & attributes | EA's public ratings database | sofifa, Sept 2017 |
| Potential / value / wage | modelled (see below) | the game's own numbers |

Desktop only, deliberately — the squad grids, the tactics pitch and the matchday
screen all need the width. Below 1100px it says so instead of rendering badly.

## Two sites

The editions are separate sites, so squads, saves and bookmarks never mix:

| | |
|---|---|
| EA SPORTS FC 27 | <https://omja-afk.github.io/gaffer/> |
| FIFA 18 | <https://omja-afk.github.io/gaffer/fifa18/> |

Both run the same code from `src/`; each page declares its edition in a single
line and `src/core/edition.js` is what everything downstream reads. Save slots
are keyed per edition, and careers saved before the split are migrated into the
right list the first time each site loads.

## Playing it

Open the site, choose an edition, a division and a club, and name yourself. From
there the top-right button moves time forward; everything else hangs off the nav
rail on the left.

- **Hub** — next fixture, form, where you sit, who is injured, what the board think.
- **Squad** — the XI as cards on the pitch. Drag a card onto another to swap, or
  onto open grass to move the position itself: his role is read from where he
  lands, so pulling the holding midfielder forward in a 4-3-3 makes him a number
  ten and he is rated as one. All twenty-nine formations EA SPORTS FC 27 ships — the named
  variants included, so 4-3-3 Holding, Attack and Defend are three different
  sides — eight tactical presets, and a
  **role and focus for every shirt** — twenty-five of them, each shifting what
  that player contributes and rewarding the attributes the job leans on. Build-up
  style, defensive approach, mentality, width, set-piece takers, and a six-axis
  read on what the side has been set up to do. Warns you about an illegal or
  daft XI.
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
- **Club** — the club profile: crest, stature, trophy cabinet, what the squad is
  worth, and three standings read off the save rather than decorated — fanbase
  devotion from the ground and the fans' confidence, youth facilities from the
  academy's own two levels, financial stability from weeks of wages in the bank.
- **Board** — objectives, confidence, finances, trophies, career history.

There is a longer note on what is modelled and why in
[`docs/FC27-NOTES.md`](docs/FC27-NOTES.md).

Careers save to your browser. To move one between machines, either **Options →
Export to file**, or connect a Supabase project for cloud saves (below).

## Cloud saves

Optional, and off until you connect a project of your own — there are no
credentials in this repo.

1. Make a free project at [supabase.com](https://supabase.com).
2. Run [`supabase/schema.sql`](supabase/schema.sql) in its SQL editor. It creates
   one table and the row-level security policy that keeps each account's careers
   to itself.
3. In the game, **Options → Cloud saves**, paste the Project URL and the anon
   public key from the project's Settings → API, and create an account.

After that the career you are playing is mirrored up as you play — throttled to
one upload every couple of minutes, plus one when you leave the tab — and every
career on the account is listed on the main menu, so a machine that has never run
the game can pick one up.

The anon key is meant to be public; it is what every Supabase browser app ships.
What keeps a career private is the policy, not the key. Saves go up gzipped: a
real mid-season career is ~340 KB of JSON and ~50 KB on the wire.

## Staying up to date

`sw.js` is a service worker, registered only on the deployed sites. GitHub
Pages caches every file for ten minutes without revalidating, and modules are
cached one at a time, so a returning player could end up running a mixture of
old and new files. The worker is network-first with revalidation for
everything, so an unchanged file costs a 304 and the cache is only a fallback
for being offline.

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
tools/raw/fifa18_players.csv   sofifa scrape of FIFA 18
tools/raw/badges.json          club crest / nation flag URLs (tools/harvest_badges.py)
         ↓
data/<edition>/{meta,clubs,players}.json
```

Both editions are normalised to exactly the same schema — 34 attributes, positions,
contracts, club and league structure — so the game never branches on which one is
loaded.

**FIFA 18 ships real potential, values and wages. EA does not publish any of those
three for FC 27**, so they are modelled: the build fits the relationship between
rating, age and price on the FIFA 18 rows and transfers that surface onto FC 27,
then applies league standing, the gap to a player's ceiling, and nine seasons of
transfer-market inflation. `check_calibration()` prints the resulting percentile
ladder next to FIFA 18's real one on every build. Club budgets, reputations and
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

Unofficial fan project. Not affiliated with, endorsed by, or connected to EA Sports,
EA SPORTS FC, FIFA, or any club or competition shown. Player data comes from public
community datasets; club crests, nation flags and player portraits are loaded from
EA's public ratings images at display time and are the property of their owners.
Code is MIT; the data is not mine to license.
