# GAFFER FC 27 — what the game is

A note on what this thing actually is, what it models, where it follows
EA SPORTS FC 27 and where it deliberately does not. Written for whoever picks
it up next, including me.

Live at <https://omja-afk.github.io/gaffer/>. The FIFA 18 edition is the same
code at <https://omja-afk.github.io/gaffer/fifa18/>.

---

## 1. The shape of it

GAFFER is **Career Mode without the match**. You take a club, pick a side,
work the transfer market, and live with the results. What FC 27 gives you that
this cannot is ninety minutes on a controller. Everything on either side of
that — the squad, the shape, the board, the window, the academy, the season —
is the game.

The one concession is the **tactical view**: the match plays out on a
top-down pitch while the commentary runs beneath it, and at a few points in
each game the engine stops and asks you what to do with a chance. That is as
close to gameplay as a browser manager gets without becoming a different
product.

It runs with **no build step**. Vanilla ES modules, served as files. Open
`index.html` from a static host and it works; GitHub Pages serves the repo
exactly as it sits.

---

## 2. The world

| | |
|---|---|
| Players | 17,849 |
| Clubs | 670 |
| Playable divisions | 34 |
| Season | 2026/27 |

**Static against mutable.** The edition's data never changes during a save:
ratings, attributes, names, crests. Everything that moves — who is at which
club, his fitness, his contract, his form — lives in the save file and refers
back to those records by id. That split is why a save with eighteen thousand
players in the transfer market is under a megabyte.

**Scoped simulation.** Your division is simulated player by player: every
match, every rating, every booking. The rest of the world is a transfer market
and a set of results. Simulating 670 clubs at full detail would cost a minute
a week and tell you nothing you would ever read.

**Determinism.** A seeded PRNG plus `stableUnit(id, salt)` — a hash, not a
draw — means a player's hidden numbers are the same every time they are asked
for. You cannot reload to re-roll a youth intake or an injury. That is the
point.

---

## 3. What is modelled, system by system

### Match engine (`src/game/match.js`)

A possession-chain model stepped one minute at a time, so the matchday screen
can play it live and a background fixture can run the identical simulation
instantly. Each minute both sides get a chance to build a move; a move becomes
a shot, a shot becomes a save or a goal, and the probabilities come from the
two sides' attack and defence ratings, the tempo, and the finisher's own
attributes.

It is calibrated, not vibed. `tools/sim_check.mjs` runs 2,000 league matches
and holds sixteen measures against targets taken from real top-flight
football:

```
goals 2.7 ±0.35   shots/team 12.5 ±2.5   on target 4.6 ±1.2
home win 45% ±6   draw 25% ±5            away win 30% ±6
yellows 3.6 ±1    reds 0.12 ±0.12        0-0 7.5% ±4
```

Every change that touches the engine is re-run against it. Shot shares per
position are tuned so a lone striker takes a fifth to a quarter of his side's
shots, not the 44% an earlier table gave him — which produced 40-goal seasons.

### The tactical view (`src/game/pitchsim.js`, `src/ui/screens/matchview.js`)

Deliberately **not a second simulation**. The engine decides everything; the
pitch is handed each minute's events and asked to show them. The only thing it
invents is which team-mate the ball went through on the way. If the drawing and
the scoreline ever disagreed, the drawing would be the thing that is wrong.

The pitch keeps the real 105×68 proportions and letterboxes inside whatever
panel it is given — stretched to fit, a back four looks like four men standing
on each other. Both teams slide towards the ball along the length of the pitch,
which is the single thing that makes a top-down view read as football rather
than as a diagram.

Kits: two clubs in the same red is twenty-two identical dots, so the away side
changes into its own second colour, or a neutral strip where that clashes too.
Clash is measured in hue and lightness together — a dark red and a dark maroon
are fifteen degrees apart by name and identical as dots.

**The view is driven by a timer, with `requestAnimationFrame` as an
optimisation**, and that order matters. rAF is not a promise that anything will
happen: a window that is open but not being composited — a pane behind another
pane, an embedded view, a backgrounded tab — can throttle it to a single frame
and then nothing, while still reporting `document.hidden` as false. Measured on
the deployed site: one frame in eight hundred milliseconds. The clock beside
the pitch runs on a timer, so it kept counting while the picture stood still,
and a match plainly being played next to a frozen pitch does not read as a
throttled animation. It reads as there being no match in there at all. The
watchdog steps the view whenever rAF has not.

### Your call on a chance (`CHANCE_CALLS` in `match.js`)

Roughly one clear chance in three of yours, at most one every eleven minutes,
stops the engine and asks. **Hit it**, **Square it**, **Take him on**. Nothing
is recorded until you answer — no shot, no xG, no rating — and the call shifts
the odds the engine then rolls against. The percentage on each button is read
from the same function the engine rolls with, so the odds you were shown are
the odds you got. Squaring it and running at the defender can both end the move
with nothing, which is the point of being asked.

### Tactics and roles (`src/game/tactics.js`, `src/game/roles.js`)

- **16 formations**, each a set of eleven slots with coordinates.
- **Free positioning.** Drag a card onto open grass and the *position* moves;
  `slotNameAt(x, y)` reads the role back off the pitch. A 4-3-3's holding
  midfielder dropped twenty yards forward becomes a number ten and is rated as
  one. The engine lines up in the custom shape — a shape only the screen knew
  about would be a lie.
- **25 player roles**, each with the focuses it can be given (Defend,
  Balanced, Attack, Build-Up, Roaming). A role shifts what the player
  contributes to attack / midfield / defence, rewards the attributes the job
  leans on, and moves the side's tactical shape.
- **Role fit** is scored against the *other roles his position could be
  given*, not against his own rating. Scored against overall, every centre-back
  alive sat at the cap, because a defender's tackling is always far above his
  own finishing — the number was a constant dressed as a judgement.
- **Build-Up Style**: Short Passing, Balanced, Counter, Long Ball.
  **Defensive Approach**: Deep, Balanced, High, Aggressive Press. Plus
  mentality and width.
- **8 presets**, each saying in words what it asks of a side.
- **Team tactical analysis**: a six-axis radar (ATK, DEF, WID, LEN, BLD, END)
  read off the setup. Every term comes from something that reaches the engine,
  so the shape on the screen is the shape being played.

### Players over time (`src/game/progress.js`, `src/game/development.js`)

Development is per-attribute, not a single rating nudge. Each attribute belongs
to a group; training, age and match experience move the groups, and the overall
rating is recomputed from the attributes through position weights. Age drift
gives back point for point rather than redistributing, which is what made an
earlier version hand a 36-year-old eleven points of composure.

Four separate things make a player more or less than his rating on the day, and
the profile prints each with what it is worth in rating points:

| | |
|---|---|
| **Form** | the mean of his recent match ratings |
| **Morale** | how he feels about the club, his minutes and his contract |
| **Match Fitness** | sharpness — minutes in the legs, not freshness |
| **Condition** | fatigue and injury |

The deltas are read off the very multipliers the engine applies. If the card
says −3 for morale, he is playing three points below himself for exactly that
reason. The damping matters: a man at 70% condition is not 70% of a footballer,
and an earlier version that forgot this reported Van Dijk as a 60.

**Stats are kept by competition**, not pooled. Every counting stat goes through
one function that credits the season line and the competition line together,
because a total kept in one place and its parts in another is how the two end
up disagreeing — and a player whose competitions do not add up to his season is
worse than no breakdown at all. `season_check` asserts the sum on every player
with a season, every season it plays. Fifteen goals is a different fifteen
depending on where they came from, and the squad screen, the leaderboards and
the profile can all be scoped to one competition now.

**Development plans** teach a player a new position. The rate comes from his
age and from how far the new job is from anything he already does, measured
with `fitRating` itself rather than a second table that could disagree with it;
being picked there is worth half as much again as training at it. When it
finishes the position is added to his own record, so `fitRating` treats it as
learned — one point below natural, which is right. The screen prints the number
of weeks for *that player* before you commit him, because a plan whose honest
answer is "three years" is one you want to see first. `season_check` starts a
plan before kick-off and asserts it completes and that he is rated there.

**Squad roles** are a setting, not a label: Crucial, Important, Rotation,
Sporadic, Surplus. Each carries the share of minutes that promise implies. Tell
a player he is crucial and leave him out and his morale says so; tell him he is
cover and use him as cover and he has nothing to complain about, however good
he is.

### Transfers (`src/game/negotiation.js`, `src/game/deals.js`)

A negotiation is a screen, not a dialog: it has a transcript, a seller stance,
rival bidders and a patience counter that runs down. Counters are derived from
the opening ask, never from the last counter — otherwise each round compounds
and the price climbs the longer you talk.

Deal structure is real: fee, add-ons, sell-on percentage, instalments. Paying
over four years charges this season's instalment now and books the rest against
future budgets, which is the whole point of agreeing to it and the reason it is
not free money.

Loans run both ways and share one eligibility gate, `loanEligibility()`, used
by the list and the rule alike — they used to disagree, which is how the game
offered you Pedri and then refused him.

**Active Negotiations** splits everything in flight the way the games do:
Buying, Selling, Incoming Loans, Outgoing Loans, Contract Renewal, each with
its own count, and a mark on anything waiting on an answer from you.

A completed transfer gets the **splash**: both crests, the direction, the fee,
what it did to the budget, and three pundits reading the same numbers the deal
was made on — so they are sceptical of a bad one rather than politely
enthusiastic about every one.

### Youth academy (`src/game/academy.js`)

An intake each summer plus scouts you send abroad. Every prospect's ceiling is
shown as a **range**, not a number: it narrows as your coaches see more of him,
and he leaves at twenty whether you were sure or not. Facilities decide the
class of player who comes through; youth coaching decides how fast they grow.
Prospects live in their own roster key so the season harness's "club id matches
roster" invariant still holds.

### Season, board and finance

Fixtures are generated by the circle method with venues assigned separately —
the obvious parity-based assignment gives a club a balanced 19/19 home and away
and still hands somebody eighteen consecutive home games, because a club
advances exactly one slot per round. The second half is mirrored *and* reversed
so the seam cannot extend a run. Longest run now: three, over 4,280
club-seasons.

The board set a season objective and their confidence moves with results,
finances and the window. Wages, budget, instalments and sell-on obligations are
all tracked against it.

---

### Club profile (`src/ui/screens/club.js`)

Who you are managing: crest, star rating, league, colours; the trophy cabinet;
what the squad is worth against what the club can spend; and the club's stature
in a sentence. The three standings down the right are read off the save, not
invented — fanbase devotion from the capacity and the fans' confidence, youth
facilities from the academy's own facility and coaching levels, financial
stability from how many weeks of wages are in the bank and whether the wage
bill is inside the budget. Each one prints the line it was read from, because a
rating nobody can trace is worse than no rating.

### Free agents

Players whose contracts ran out. They were always in the save — the season
rollover has set `clubId` to null since the beginning — and nothing ever showed
them, so they simply disappeared from the game.

They are listed now, they cost no fee, and they can be signed **with the window
shut**, which is the whole point of them. The wage is the catch, and a lowball
offer to anyone decent is turned down.

A career also opens with a pool rather than an empty list, because a season
starting in July follows a June in which contracts expired. Those are seeded
from clubs *outside* your division: those clubs are a transfer market rather
than a simulation and hold no player state at all, so a free agent is given one
with no club attached. Taking players out of the division you manage would
quietly change every side you play — the first version of this tried exactly
that and released nobody, because there was nobody outside the division with a
state to release.

168 at a Premier League start, led by Modrić at 40. FIFACM lists 208 genuine
free agents in FC 27, so the modelled pool is the right size and shape without
being copied from anywhere.

---

## 4. The look

The palette is **measured, not chosen**. Thirty-three menu frames were sampled
from FC gameplay footage and reduced to their dominant bands: grounds around
`#101010`/`#101818`, a dominant teal band from `#186050` to `#208068`, and a
coral accent at `#eeaa99`. Two earlier guesses — navy, then neutral charcoal —
were both wrong, and sampling settled it.

```css
--bg: #0c0e0e;    --panel: #1d2a27;   --line: #3a5651;
--ink: #f7f7f7;   --ink-2: #c8cdcf;   --ink-3: #a3abaf;
--acc: #22b190;   /* brand teal */
--hi:  #f3af9c;   /* selection coral */
--good:#62e793;   /* positive mint */
--r-elite:#60e7f1 --r-great:#1edd84 --r-good:#ffae36 --r-ok:#ff9051 --r-poor:#ff51a5
```

Colours are **solved** from target luminances by binary search at a chosen hue,
not nudged by eye, and `tools/palette_check.mjs` holds 34 assertions over them:
WCAG contrast for every ink on every surface it actually sits on, and CIELAB ΔE
between any two colours that have to be told apart. Luminance ratio is the
wrong tool for "are these two chromatic colours distinguishable" — two
different hues at the same lightness pass a contrast check and look identical.

Type is Barlow Condensed for headings, numbers and chips; Barlow for body.
Numbers are tabular everywhere they are compared.

The page is a **field, not a flat panel**: a deep teal lit from behind and to
the right of whatever is being looked at, with large soft diagonals across it.
Two faint washes on near-black read as "a dark theme"; this reads as the game.
The brightest stop stays below `--panel`, so every ink the palette check clears
against a panel is still safe on the page itself.

Headers follow the same bar the games use — where you are in small muted type,
the screen's name big beside it, a hairline rule, then that screen's own tabs
on the same line. Lists get a row about fifty pixels tall and a headshot you
can recognise, hairlines instead of a grid, the sorted column tinted down the
whole table, and the row you are on marked with a rounded pill. Thin bordered
rows read as a spreadsheet; this reads as a squad. The Squad Hub puts the
selected player's card beside the list rather than throwing a modal over it,
which is the thing that makes scanning a squad possible at all.

---

## 5. What is deliberately not here

- **The match itself.** No controller, no 3D. The tactical view and the key
  moments are the answer to that, not a step towards it.
- **Women's football, create-a-club, player career.** Out of scope.
- **Mobile.** The squad grids, the tactics pitch and the matchday screen need
  the width. Below 1100px it says so rather than rendering badly.
- **Licensed anything.** Crests and portraits come from EA's public asset CDN;
  nothing is redistributed from the repo.

---

### Keeping the deployed game and the played game the same game

GitHub Pages serves everything with `cache-control: max-age=600`, and a browser
honours that without asking the server anything. Modules are cached one at a
time, so for ten minutes after a release a returning player can be running
whatever mixture of old and new files their cache happens to hold — which is
worse than running the old version outright. It happened here, and it is how a
fix can be live and invisible at the same time: the deployed `matchview.js` had
the repair and the page was still loading the previous copy of that exact file.

`sw.js` is a service worker that is network-first for everything, with
revalidation, so a file that has not changed costs a 304 and no body. The cache
is only a fallback for having no network at all. It is never cache-first for
code; that is the whole point of it.

---

## 6. Checking it

```
npm run check:all
```

runs, in order: syntax over every module, the palette assertions, the cloud
save client, fixture generation, loans and renewals, the academy, 2,000
simulated matches per edition, and three full simulated seasons per edition
with the invariants held at the end of each.

| Harness | What it holds |
|---|---|
| `sim_check.mjs` | 16 calibration measures per edition |
| `tactics_check.mjs` | every tactical lever moves the result, with the numbers |
| `season_check.mjs` | season invariants, development bounds, save round-trip |
| `fixture_check.mjs` | every club plays every club twice; venue run length |
| `deals_check.mjs` | 34 assertions on loans, renewals, counter-offers |
| `academy_check.mjs` | 30 assertions on intake, ageing out, promotion |
| `palette_check.mjs` | 34 contrast and ΔE assertions |
| `cloud_check.mjs` | 36 assertions on the Supabase client |

The harnesses run in Node against the same modules the browser loads, with a
`fetch` shim for `file://`. There is no second implementation to drift.

---

## 7. Where the FC 27 facts came from

Everything in this game that claims to match FC 27 traces to one of these, and
nothing in it was taken from memory.

| Source | What it settled |
|---|---|
| [fut.gg/tactics](https://www.fut.gg/tactics/) | All **29 formations** with EA's own slot lists, the role names, their focuses, and the role descriptions. The pages embed the game's tactics data, so the slot order is EA's rather than a reading of a picture. |
| [fifacm.com](https://www.fifacm.com/) | A cross-check on the ratings database and on how many free agents FC 27 actually has (208). |
| Career-mode footage (4 videos) | The palette, measured from 33 sampled frames; the Squad Hub, Team Management, Player Profile, Calendar, Standings and club-selection layouts. |

**Formations.** The named variants of one shape are different sides and are all
present: 4-3-3 **Holding** sits a midfielder in front of the back four, 4-3-3
**Attack** pushes one into the ten, 4-3-3 **Defend** plays two holders. Same for
4-1-2-1-2 Narrow/Wide, 4-5-1 Attack/Flat, 4-4-2 Holding and 4-2-3-1 Wide.
Coordinates are generated from the slot lists rather than placed by hand, so
every back four is the same back four and a shape cannot be subtly wrong in one
formation and right in the next. `4-4-2-d`, an id invented here before the real
list was known, is aliased to `4-4-2 Holding` so older careers keep working.

**Roles.** The scrape confirmed the names already in use — Goalkeeper, Sweeper
Keeper, Defender, Ball-Playing Defender, Fullback, Falseback, Holding,
Deep-Lying Playmaker, Box-To-Box, Playmaker, Shadow Striker, Advanced Forward,
False 9, Winger, Inside Forward — and corrected three: **Ball Playing Keeper**
was missing, and the two full-back variants are **Attacking Wingback** and
**Inverted Wingback**, not "Wingback" and "Inverted Fullback".

**Ratings.** Our top ten by overall, against FIFACM's, in order: Mbappé,
Haaland, Courtois, Kane, Dembélé, Rodri, Olise, Pedri, Bellingham, Vitinha —
identical. Their database holds 20,834 players to our 17,849; the difference is
the women's game, which this does not include.

What was **not** used: the free-agent and FC 27 walkthrough videos were not
sampled frame by frame this time. Free agents were built from the game's own
model — the contracts were already expiring — and sized against FIFACM's count
rather than against the video.

---

## 8. Where things live

```
index.html              FC 27 site        fifa18/index.html   FIFA 18 site
src/core/               rng, dom, fmt, data loading, edition, cloud client
src/game/               the model: match, pitchsim, tactics, roles, progress,
                        development, academy, deals, negotiation, season, world
src/ui/screens/         one file per screen
assets/css/game.css     the whole look, one file
tools/                  build_data.py and the harnesses
data/<edition>/         meta, clubs, players (column-oriented JSON)
```

`src/core/data.js` carries `DATA_VERSION`; bump it whenever `build_data.py`
changes what it writes, or browsers keep serving the cached files after a
redeploy.

---

## 9. Known rough edges

- Shirt numbers are the lineup index, not real squad numbers — the ratings
  data does not carry them.
- Free agents are modelled from expiring contracts rather than taken from EA's
  actual unattached list, so the names will not match the real game's.
- The transfer AI values players well but negotiates fairly simply; it will not
  hijack a deal you are close to.
- Cup competitions are modelled as brackets with results, not as a full
  separate fixture calendar.
- Some club colours in the source data are a club's change strip rather than
  its first choice, which is why the kit-clash rule earns its keep.
