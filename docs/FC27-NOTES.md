# GAFFER FC 27 — what the game is

A note on what this thing actually is, what it models, where it follows
EA SPORTS FC 27 and where it deliberately does not. Written for whoever picks
it up next, including me.

Live at <https://omja-afk.github.io/gaffer/>. The FIFA 18 edition is the same
code at <https://omja-afk.github.io/gaffer/fifa18/>.

**Research status — 7 December 2026.** This notebook separates three kinds of
claim: **verified FC 27** facts from a database, page or transcript;
**community intelligence** from creator play and commentary; and **GAFFER
logic**, which is our own model even when it is inspired by the game. A source
being listed does not turn an inference into an official mechanic. The audit
scope and every access limitation are recorded in Section 7.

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

### Scouting, comparison and player search

The player record carries 35 individual outfield/goalkeeping attributes plus
overall, potential, primary and secondary positions, preferred foot, height,
weight, skill moves, weak foot, work rates, value and wage. The profile shows
the full breakdown and now adds a six-axis **Player DNA** radar derived from
the same PAC/SHO/PAS/DRI/DEF/PHY groups printed on the card.

**Similar players** are found by Euclidean distance across those six groups,
restricted to the same broad position family and with a small penalty for a
different natural position. It is explicitly labelled a GAFFER attribute
match: FIFACM publishes attributes and real-position ratings, but it does not
publish this similarity score. Selecting a result opens a two-player radar and
line-by-line comparison.

Transfer search filters rating, potential, age, position, league, nationality
and price. Free-agent search independently filters age range, rating,
potential, wage and position, and sorts by overall, potential, age, wage or
value. These fields mirror the useful discovery dimensions exposed by
FIFACM's player/free-agent pages; they do not imply that GAFFER bulk-copied
those pages.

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

Research/update date: **7 December 2026**. “Verified” below means the named
source was directly readable; it does not mean EA itself published the source.
Creator interpretation remains creator interpretation even when its transcript
is available.

### Evidence ledger

| Source | Access and classification | What it supports |
|---|---|---|
| [FUT.GG tactics index](https://www.fut.gg/tactics/) | Directly read; third-party structured game data; high confidence for names/slots, medium for popularity | 29 current formations; build-up and defensive approaches; role/focus names; community/pro usage. The index reported 4-3-1-2, 4-2-1-3 and 4-3-3 Holding as the three most-used community shapes at research time. Popularity is a changing community statistic, not a Career Mode rule. |
| [FUT.GG 4-3-1-2](https://www.fut.gg/tactics/4-3-1-2/) | Directly read; community/pro tactic aggregation | Exact example: Balanced build-up, Balanced defensive line, height 60; GK Goalkeeper/Defend, full-backs Fullback/Balanced, CB Defender/Defend, CM Holding/Defend, CAM Shadow Striker/Attack and two Advanced Forwards/Attack. It also exposes alternatives and usage percentages. GAFFER uses the names and tactical concepts, not FUT popularity as a simulation buff. |
| [FIFACM player database](https://www.fifacm.com/players) and [free agents](https://www.fifacm.com/players/free-agents) | Directly read; third-party database; updated 3 Dec 2026 on the site | Search dimensions: position and real-position rating, role familiarity, OVR, potential, growth, value, wage, clause, contract, skill/weak foot, preferred foot, PlayStyles and individual attributes. This guided GAFFER's search/filter and profile completeness. No bulk scrape was imported in this update. |
| [FIFACM Mbappé record](https://www.fifacm.com/player/231747/kylian-mbappe) | Directly read; one record used as a schema/value cross-check | Demonstrates full attribute groups, real-position ratings, roles, PlayStyles, value, wage, clause, contract, age, foot, dimensions and nationality. On 7 Dec it showed 91 OVR, 94 POT, €170m and €520k/week. One profile is not evidence for every record. |
| [CaniSports FC27 deep dive](https://www.youtube.com/watch?v=3cJ_-sSa_TE), 1 Aug 2026, 31:43 | Full YouTube transcript and 14 chapters accessible; creator commentary over FC documentation; medium/high confidence where the footage/document is visible | 0:48 transfer overhaul/XTV; 2:30 staged negotiations and future start date; 4:31 loan-back, buy-back and performance clauses; 7:51 bidding wars; 9:20 sign-on and agent fees; 11:26 transfer presentation; 12:36 club philosophy, youth-budget preference and rivalry-aware AI. Later chapters cover dynamic OVR, unexpected events/press, deeper simulation rising from five to ten leagues, and rivalry/gameplay discussion. GAFFER already models instalments, sell-ons, bidding pressure and match-day OVR modifiers; future start dates, agent fees, buy-backs and ten-league deep simulation remain gaps. |
| [CaniSports free-agent challenge](https://www.youtube.com/watch?v=_uN1WnTJWBk), 40:04 | Page and complete duration inspected; captions unavailable; creator challenge, not a database | Title and challenge format verified. It was not used to assert exact free-agent records because the accessible page had no transcript and the video is a playthrough, while FIFACM provides structured records. |
| [BFordLancer Chelsea FC27 career](https://www.youtube.com/watch?v=EnXDvcc3TqM), 37:28 | Page/description inspected; captions unavailable; creator playthrough | Useful visual/workflow reference for signings, match flow and Career Mode pacing. No unsupported mechanic was extracted from title or thumbnail. |
| [S2G Barcelona ten seasons](https://www.youtube.com/watch?v=avh96p81Rnw), 49:07 | Page/description inspected; captions unavailable; creator playthrough | Long-horizon squad turnover, development and season pacing as community observation only. |
| [S2G poorest club](https://www.youtube.com/watch?v=bcoGCcD3aQM), 41:59 | Page/description inspected; captions unavailable; creator playthrough | Low-budget career presentation and constraints as community observation only. |
| [S2G Manchester United full movie](https://www.youtube.com/watch?v=eblThPtbGV0), 3:23:35 | Page/duration inspected; captions unavailable in the accessible player | Multi-season presentation reference only; no transcript-derived claim. |
| [S2G channel](https://www.youtube.com/@S2G/videos) | 30 current long-form listing entries title-screened on 7 Dec 2026 | The accessible first listing included FC27 careers for Manchester United, Barcelona, Real Madrid, Bayern, Brighton and the “poorest club”, plus player-career and non-Career material. Only the supplied relevant videos above were inspected deeply. |
| [CaniSports channel](https://www.youtube.com/@CaniSports/videos) | 30 current long-form listing entries title-screened on 7 Dec 2026 | The accessible first listing included youth-academy-only, 16-year-old wonderkid, transfer-budget, club rebuild and Career Mode pack-opening themes. Titles were used to classify candidates, never as proof of mechanics. |

### Channel-crawl limitation

The specification requested a complete crawl of all uploads, Shorts,
livestreams and archives. YouTube exposed 30 current long-form entries per
channel in the accessible listing before further client-side pagination. This
update therefore records an exact **60 title-screened channel entries**, not a
complete archive crawl. It does not claim that every historical video was
watched. The six supplied individual videos were each opened; only the FC27
deep dive exposed a usable full transcript in this environment. The other five
are explicitly marked transcript-unavailable above. No login, CAPTCHA,
download restriction or access control was bypassed.

### Verified facts reconciled with the implementation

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
identical at the earlier data-build date. FIFACM is live and showed later
updates during this audit, so the claim is historical rather than a promise
that every rating will forever match. Its combined database includes women;
GAFFER's 17,849-record FC27 edition is deliberately men-only.

### Research-to-website mapping and remaining parity gaps

| Evidence | Implemented here | Still outstanding |
|---|---|---|
| FIFACM player schema/search | Full individual attributes, six-axis radar, comparison, attribute-nearest similar players; rating/potential/age/position/league/nation/price filters | Native PlayStyle+ and body-type fields are absent from GAFFER's source dataset; do not invent them. |
| FIFACM free-agent discovery | Position, age range, OVR, POT, maximum wage and sort controls; profile, shortlist and contract flow | Opening pool is modelled from expiring contracts, so exact names/status can differ from FIFACM. |
| FUT.GG tactics | 29 formations, position roles/focuses, presets, draggable pitch and engine effects | Saved side-by-side tactic comparison and an explicit opponent-counter report. |
| FC27 deep dive | Staged negotiations, instalments, add-ons, sell-ons, bidding pressure, transfer splash, dynamic effective OVR | Future start dates, loan-back/buy-back clauses, agent fees, XTV display, club relationship graph and ten-league deep simulation. |
| Creator footage | FC-like hierarchy, palette, cards, squad/performance lists, match presentation | Original assets only; no claim of pixel-identical proprietary UI. |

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
- FC27's transcript-verified future start date, buy-back/loan-back clauses,
  agent fees and ten-league deep simulation are not yet modelled.
- PlayStyles shown as `traits` come from the existing source conversion; the
  data does not reliably distinguish every FC27 PlayStyle from PlayStyle+.
- Cup competitions are modelled as brackets with results, not as a full
  separate fixture calendar.
- Some club colours in the source data are a club's change strip rather than
  its first choice, which is why the kit-clash rule earns its keep.
