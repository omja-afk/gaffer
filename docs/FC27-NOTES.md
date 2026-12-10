# The Special One FC 27 — what the game is

A note on what this thing actually is, what it models, where it follows
EA SPORTS FC 27 and where it deliberately does not. Written for whoever picks
it up next, including me.

Live at <https://thespecialone.pages.dev/>. The FIFA 18 edition is the same
code at <https://thespecialone.pages.dev/fifa18/>.

**Research status — 8 December 2026.** This notebook separates three kinds of
claim: **verified FC 27** facts from a database, page or transcript;
**community intelligence** from creator play and commentary; and **GAFFER
logic**, which is our own model even when it is inspired by the game. A source
being listed does not turn an inference into an official mechanic. The audit
scope and every access limitation are recorded in Section 7.

---

## 1. The shape of it

The Special One is a browser football manager game with a playable touchline. Take a club from July friendlies into the league and cups. Set the team, manage contracts and decide what to say to players, the board and the press. Calendar advancement stops for your fixtures. Kick-off, the interval and the result are decisions you take in the same career.

The Contemporary and Classic editions share five destinations. Touchline, Team Room, Recruitment, Clubhouse and Identity use a desktop rail and one contextual menu. The Liverpool 5-4-1, a 592-pixel scouting table and the two interview rooms are included in the [release gallery](career-audit/redesign-validation.md). The [reference-film audit](career-audit/primary-reference-films.md) records the research completed before the redesign.

It runs with **no build step**. Vanilla ES modules, served as files. Open
`index.html` from a static host and it works; Cloudflare Pages serves the repo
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
back to those records by id. The three-season release checks restored the FC 27 and FIFA 18 saves from approximately 1.2 and 1.1 MiB of JSON text respectively.

**Scoped simulation.** The engine plays the selected division and its cup competitions, including the European field when the division has entrants. It records individual seasons for the managed division and makes other rated squads available to the transfer market.

**Determinism.** A seeded PRNG plus `stableUnit(id, salt)` — a hash, not a
draw — means a player's hidden numbers are the same every time they are asked
for. You cannot reload to re-roll a youth intake or an injury. That is the
point.

---

## 3. What is modelled, system by system

### The manager’s week

The Hub leads with the next fixture and its competition. The manager’s outfit, nationality and philosophy are chosen at appointment. A pressing or possession decision changes how the side plays. Press answers change morale, board confidence and the manager’s public style. First appearances appear in Hub form immediately.

The opening board message offers a choice between five league points and 180 under-22 minutes over 56 days. A playing-time promise is worth 90 minutes in 21 days. Completed player lines supply the minutes, a daily check settles missed promises and the inbox records the outcome. Replies also use the real sale, loan, shortlisting, recovery and renewal operations. The frequency of press and dressing-room events is a career setting.

Manager Central puts the next fixture and unanswered requests first. A decision card opens the same reply as the originating message. The fixture diary gives the opponent, competition and home/away status. Pre-season predictions use base squad ratings until a match produces a table. Board and fan changes compare successive completed matches. Routine AI signings share a dated digest. Personal offers and player requests retain their own replies.

The team sheet shows the starting XI and bench together. Open Reserves for the rest of the squad. Selection issues identify the affected player and offer a replacement or recovery action. Drag a card to a highlighted slot or use **Swap players** with the keyboard. The Tactics tab holds team instructions, position roles, the analysis radar and set pieces. A player opens on identity and an attribute radar, with separate Attributes, Season, Contract and Development tabs. Goalkeepers use six goalkeeper attributes. A scout report can place a candidate in the current XI and identify the incumbent.

### Matchday, interval and report

The team sheet, opposition report, venue archive and previous meetings are available before kick-off. Normal advances one engine minute every 1.15 seconds and Fast every 0.47 seconds. Watch-only delegates scoring decisions. Both modes stop after minute 45. Make substitutions, change instructions or give one interval talk before starting the second half. Confirming Sim to End resolves the rest with the same engine. The last report survives a reload, including ratings, fitness, injuries, tactical instructions and the board’s response.

The pitch draws a ball trail and a direction arrow on passes and shots. Live highlights retain the displayed motion of a shot or goal in memory. The replay uses those frames and the recorded event text. Instant results without recorded frames have commentary. The procedural Web Audio crowd and whistle begin after a user gesture when sound is enabled. Match, interface and master volumes persist separately.

Before kick-off, both managers’ team shapes, the opposition report and the team talk sit together. Press answers and team talks display the change they actually made. The press correspondents are original fictional characters. The selected shirts carry through the live pitch, comparison bars and match report. A clash can trigger a labelled change strip.

The live scoreboard lists scorers and minutes from the event log. Stats, Lineups and Momentum share a side panel. Momentum counts match events in six intervals. A playable chance shows its engine probabilities and a timed choice. The interval keeps the score and pitch in place while the manager reviews ratings, gives a talk and prepares a change. The full-time report covers scorers, match facts, player of the match and career consequences. A post-match interview can be taken or skipped.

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

- Each named formation specifies eleven positions with pitch coordinates.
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
- **Attacking, Control, Counter and Defensive** each set twelve match instructions. Build Up, Offence and Defence can be edited separately and applied during a match. Each game plan uses the selected XI, its roles and its current fitness. [Tactics validation](TACTICS.md)
- The eight formation templates remain available in the formation drawer. A template can choose a formation, roles and starting XI together.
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
| **Match sharpness** | minutes in the legs, not freshness |
| **Physical condition** | fatigue and injury |

The deltas are read off the very multipliers the engine applies. If the card
says −3 for morale, he is playing three points below himself for exactly that
reason. The damping matters: a man at 70% physical condition is not 70% of a footballer,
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

The scouting desk requests permission. The seller answers after two days. The director can submit a fee bid within the asking price and available funds. An open negotiation has a deadline, and a funded rival within the simulated division can complete its bid. The agreed fee can include a ten-appearance payment, a sell-on, instalments, a seller buy-back or a loan-back. A future registration reserves the first payment now. Signing and agent fees are charged on completion. These intervals, percentages and acceptance rules are GAFFER rules.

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

New careers schedule two July friendlies. The domestic cup draws from the selected division, with byes where needed and a single match in each round. The calendar reserves UEFA matchdays before placing league and domestic cup fixtures. Careers saved under the earlier cup format finish their current season under those rules and adopt the new tournaments at rollover. Reopening a settled season review awards its prizes once.

FC 27 starts with UEFA’s 108 entrants and 396 published league-phase fixtures. All three competitions have a 36-club table. Each club plays eight opponents in the Champions League and Europa League, and six in the Conference League, split evenly between home and away. The top eight enter the round of 16. Clubs finishing ninth to 24th play two-legged ties for the other eight places. The knockout draw follows the ranking bands, with a fixed path to a single neutral final. In 2017/18 the Champions League has eight groups of four and the Europa League has twelve. Each group plays home and away. The top two advance and the eight Champions League third-place sides enter the Europa League round of 32. The group positions and national associations constrain the first knockout draw. This edition applies the historical away-goals rule.

The opening draws and dates are historical inputs. The engine plays every score, including both legs, extra time and penalty shoot-outs. Club performance in the managed division sets its berths in later seasons. Teams outside the ratings database use players from published UEFA team sheets and a common model rating of 66. They appear as European opponents. Their ratings are a GAFFER assumption.

Pre-match, full-time and saved match reports match observations by competition, home side, away side and civil date. The bundled UEFA records contain crowds for 491 opening fixtures and match weather for 346. The English top-flight archive adds 474 reported crowds. If an exact crowd is unavailable, the match screen can show an earlier report at the same home ground with its opponent and date. The venue capacity has its own label. Open-Meteo supplies daily city weather when an official match observation is unavailable. The bundled city series work offline. The online lookup checks the returned local date and labels forecasts, recent model estimates and historical reanalysis.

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

The Club screen lists 1,015 sourced title-winning years for 113 clubs in FC 27 and 930 for 115 clubs in FIFA 18. Each competition expands to its years and source. The archive includes the three UEFA competitions, the FA Cup and domestic league titles in England, Spain, Italy, France, Germany, the Netherlands, Portugal and Scotland. German and Dutch entries use the Bundesliga and Eredivisie eras respectively. Coverage stops at each edition’s July start. The manager’s own cabinet, season finishes, biggest competitive win, derby results and record signing come from the save.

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

The save menu gives each career a crest, manager, season, result and next fixture where available. Division flags and CSS-drawn half stars survive missing badge assets and fonts. Loading feedback follows the data request. A live outfit preview and a country picker complete the manager setup. Tunnel ambience starts on request and tunnel movement respects reduced motion.

In the earlier layout audit at 1280 × 720, the pitch was 387 px tall and the bench ended at y=670. The pitch uses short role codes, 12 px names and 20 px ratings. Fitness, morale and availability also have text descriptions. The pre-match report uses three columns on desktop. The phone fixture card wraps its date and puts the team setup action on its own row. The Anfield image is dated and credited in the venue view. [Browser measurements and screenshots](FC-EXPERIENCE-AUDIT.md#interface-verification)

The front door uses an original image of a floodlit ground viewed from the touchline. It was generated with OpenAI ImageGen for the game and exported as a 1,500-pixel JPEG. The image brief called for a realistic night stadium, grass in the foreground, no text and no branding. Career identity and interactive controls are live HTML. The team sheet gives the pitch the main column, and the inspector groups roles, instructions, defensive height and saved plans. Training, form lists and negotiations retain layouts suited to their own tasks. [Menu artwork](../assets/touchline.jpg) · [Visual audit and gallery](FC-EXPERIENCE-AUDIT.md)


The competition screen puts the standings beside a selectable matchday or knockout leg. The same view stacks on smaller screens. The first column marks the qualification bands, and each completed deciding leg identifies the advancing club. The Club screen groups honours by competition so a long title history fits on a phone. [League phase](career-audit/europe-league-phase.jpg) · [Classic groups](career-audit/europe-2017-groups.jpg) · [European report](career-audit/europe-anfield-report.jpg)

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

- **Direct player control and 3D football** remain outside the game. Matchday uses the tactical pitch and manager decisions.
- **Women’s football, create-a-club and Player Career** remain outside this edition.
- **Mobile and tablet** support the career companion, including the Hub, inbox, fixture list, table, stats and result. Squad opens as a list on phones. The full formation editor is designed for the larger pitch available on desktop.
- **Photography coverage.** The local archive covers 158 named players and six club emblems. Other player cards use a club-coloured shirt and initials. Interviews can resolve additional credited photographs by identity. The full [source and licence register](../assets/media/credits.html) accompanies the assets.
---

### Keeping the deployed game and the played game the same game

The game was first hosted on GitHub Pages, which serves everything with
`cache-control: max-age=600`, and a browser honours that without asking the
server anything. Modules are cached one at a time, so for ten minutes after a
release a returning player could be running whatever mixture of old and new
files their cache happened to hold — which is worse than running the old
version outright. It happened there, and it is how a
fix can be live and invisible at the same time: the deployed `matchview.js` had
the repair and the page was still loading the previous copy of that exact file.

`sw.js` is a service worker that is network-first for everything, with
revalidation, so a file that has not changed costs a 304 and no body. The cache
is only a fallback for having no network at all. It is never cache-first for
code; that is the whole point of it.

The game now deploys to Cloudflare Pages, which answers with
`cache-control: public, max-age=0, must-revalidate` and an ETag, so the browser
revalidates every file on its own. The service worker stays as the guarantee:
it keeps that behaviour if the host's defaults change and keeps a cached copy
for offline starts.

---

## 6. Checking it

```
npm run check:all
```

runs, in order: syntax over every module, the palette assertions, the cloud
save client, fixture generation, loans and renewals, the academy, 2,000
FC 27 and 1,500 FIFA 18 calibration matches, and three full simulated seasons per edition
with the invariants held at the end of each.

| Harness | What it holds |
|---|---|
| `career_check.mjs` | Seeded career, eligible XI, match accounting, promises kept/broken, board and media, permission, delegated transfer, dates, cash, club records, save and sound preferences. Checks calendar order and collisions across both editions. |
| [Browser integration suite](../tools/career_browser.html) | Uses isolated storage and a controlled match clock. Checks setup, usable labels, all desktop formations, drag and keyboard swaps, selection issues, profile tabs, tactical fit, kit choice, chance odds, half-time substitutions, speed, score accounting, pressure and consequences, transfers and options. Reopens a saved European report with its original crowd and weather. Runs 94 checks at each desktop size and 89 at each companion size. |
| `europe_check.mjs` | All 636 opening fixtures, five tournaments played to a winner, ranked play-offs, group restrictions, third-place transfers, both legs, neutral finals, extra time, penalties, duplicate results, archive dates, crowds and weather failure paths. Also checks the actual calendar across both editions’ divisions. |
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

Research and updates through **8 December 2026**. “Verified” below means the named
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
| [EA Career Deep Dive, 31 July](https://www.ea.com/games/ea-sports-fc/fc-27/news/pitch-notes-fc27-career-mode-deep-dive) | Official FC 27 design, reviewed 7 December 2026 | TransferRoom valuations, scouting and negotiation areas, club permission, delegation, timing, retained rights, roles, agent and signing fees. Player interest, rival clubs and club strategy shape offers. |
| [EA Career Deep Dive, player and manager sections](https://www.ea.com/games/ea-sports-fc/fc-27/news/pitch-notes-fc27-career-mode-deep-dive) | Official FC 27 design and illustrations | Form, morale, match fitness and injury affect performance. Growth profiles, coaching assessments and up to seven positions support squad building. The article also covers pivotal press choices, event chains, a Hub practice arena, ten selectable deeper-simulation leagues, transfer stories, generated-player data and manager clothing. |
| [EA v1.1 preview, 26 Oct](https://www.ea.com/games/ea-sports-fc/fc-27/news/update-v1-1-pitch-notes) and [v1.1.0, 27 Oct](https://www.ea.com/games/ea-sports-fc/fc-27/news/fc27-title-update-v1-1-0) | Official release notes | Team Management usability, personalising press and unexpected-event frequency in an existing career, transfer and negotiation refinements. |
| [EA v1.2 preview, 9 Nov](https://www.ea.com/games/ea-sports-fc/fc-27/news/update-v1-2-pitch-notes) and [v1.2.0, 10 Nov](https://www.ea.com/games/ea-sports-fc/fc-27/news/fc27-title-update-v1-2-0) | Official release notes | Energy recovery, morale feedback, squad roles and salary expectations. |
| [EA v1.3 preview, 25 Nov](https://www.ea.com/games/ea-sports-fc/fc-27/news/update-v1-3-pitch-notes) and [v1.3.0, 26 Nov](https://www.ea.com/games/ea-sports-fc/fc-27/news/fc27-title-update-v1-3-0) | Official release notes | Calendar target retention, wage visibility and temporary suspension of player-initiated transfer requests. GAFFER models playing-time and renewal requests separately. |
| [FUTWIZ Career Mode](https://www.futwiz.com/fc27/career-mode/players) and [EA ratings](https://www.ea.com/games/ea-sports-fc/ratings) | Community Career database and first-party ratings scope respectively | FUTWIZ and FIFACM support Career search/schema cross-checks. EA specifies Ultimate Team launch items on its public ratings page. Potential and contracts need Career sources. Existing edition data was retained. |
| [Liverpool honours](https://www.liverpoolfc.com/history/honours), [Anfield capacity](https://www.liverpoolfc.com/id/news/new-anfield-capacity-confirmed-ahead-2024-25), [Spurs honours](https://www.tottenhamhotspur.com/the-club/history/club-honours/), [Spurs stadium](https://www.tottenhamhotspur.com/the-stadium/local/) | Official club pages, checked 7 December | Selected honours and ground details used in the FC 27 archive. These figures do not backfill a 2017 career. |
| [Premier League stadium guide](https://www.premierleague.com/en/news/4725666) and [champions by season](https://www.premierleague.com/en/news/58905/premier-league-explained) · The FA’s [2024](https://www.thefa.com/news/2024/may/25/manchester-united-manchester-city-fa-cup-final-20240525), [2025](https://www.thefa.com/news/2025/may/17/emirates-fa-cup-final-crystal-palace-manchester-city-report-20251705) and [2026](https://www.thefa.com/news/2026/may/16/emirates-fa-cup-final-chelsea-v-manchester-city-report-20261605) cup finals | Competition organisers | Grounds and capacities for the 20 current top-flight clubs. Villa Park uses its reduced 2026/27 capacity. Selected title counts distinguish the Premier League era from the full English top-flight record. |
| UEFA 2026/27 [Champions League](https://www.uefa.com/uefachampionsleague/news/02a8-2171a88881a0-c70193b972c6-1000--meet-the-2026-27-champions-league-league-phase-teams/), [Europa League](https://www.uefa.com/uefaeuropaleague/news/02a8-217364fd42e6-7e49801d8daf-1000--2026-27-europa-league-who-has-qualified-for-the-league-phase/), [Conference League](https://www.uefa.com/uefaconferenceleague/news/02a8-21737138dae7-37bfb18d9aa7-1000--2026-27-conference-league-meet-the-teams/) and historic [Champions League](https://www.uefa.com/uefachampionsleague/news/0253-0d8215c58844-27620967bf38-1000--uefa-champions-league-group-stage-draw/) and [Europa League](https://www.uefa.com/uefaeuropaleague/news/023c-0e97a944a0f6-b39ac38a3488-1000--uefa-europa-league-group-stage-draw/) draws | Official opening fields | Club identities, allocation and draws for each opening season. |
| [UEFA match register](https://match.uefa.com/v5/matches?competitionId=1&seasonYear=2027&phase=TOURNAMENT&limit=5), [2017/18 UEFA team sheet](https://www.uefa.com/newsfiles/UCL/2018/2021587_LU.pdf), [Anfield match record](https://www.uefa.com/uefachampionsleague/match/2049560/) | Competition organiser, checked 7–8 December 2026 | Season years 2018 and 2027, competition IDs 1, 14 and 2019 as applicable. Matchdays, venues, dates, attendance, match conditions, and player names and positions for additional visiting clubs. No real-world scores enter the simulation. |
| [2026/27 UEFA knockout draw rules](https://documents.uefa.com/r/Regulations-of-the-UEFA-Champions-League-2026/27/Article-19-Draw-system-knockout-phase-Online), [2017/18 Europa League knockout field](https://www.uefa.com/uefaeuropaleague/news/023b-0e97505fb347-d7b5befa979b-1000--2017-18-uefa-europa-league-participants/) | Competition organiser | Qualification thresholds, seeding, rounds and the historical transfer from Champions League groups. |
| [2017 club coefficients](https://kassiesa.net/uefa/data/method4/trank2017.html), [2017 national coefficients](https://kassiesa.net/uefa/data/method4/crank2017.html), [2026 club coefficients](https://kassiesa.net/uefa/data/method5/trank2026.html) | Bert Kassies’ historical calculations | Pre-season coefficients and national shares for opening entrants, used for the final standings tiebreak. |
| [European Cup](https://www.uefa.com/uefachampionsleague/history/winners/), [UEFA Cup](https://www.uefa.com/uefaeuropaleague/history/winners/), [Conference League](https://www.uefa.com/uefaconferenceleague/history/winners/) | UEFA winners registers | Title-winning clubs and years, filtered to each edition’s start. |
| [England](https://rsssf.org/tablese/engchamp.html), [FA Cup](https://rsssf.org/tablese/engcuphist.html), [Spain](https://rsssf.org/tabless/spanchamp.html), [Italy](https://rsssf.org/tablesi/italchamp.html) | RSSSF. James M. Ross, José Vicente Tejedor Carnicero, Tamás Kárpáti and Igor Kramarsic | Season-ending years and winners. |
| [France](https://rsssf.org/tablesf/franchamp.html), [Germany](https://rsssf.org/tablesd/duitchamp.html), [Netherlands](https://rsssf.org/tablesn/nedchamp.html), [Portugal](https://rsssf.org/tablesp/portchamp.html), [Scotland](https://rsssf.org/tabless/scotchamp.html) | RSSSF. François Mazet, Frédéric Pauron, Karel Stokkermans, Andreas Werner, Tamás Kárpáti, Paulo Claro and James M. Ross | French professional champions, Bundesliga and Eredivisie winners, Portuguese league winners and official Scottish titles including the shared 1891 title. |
| [ESPN match report](https://www.espn.com/soccer/match/_/gameId/480899), [English match dates](https://www.football-data.co.uk/englandm.php) | ESPN reported attendance and venue. Football-Data supplied dates for locating fixtures. | Exact English top-flight reports in the two opening seasons. |
| [Open-Meteo historical weather](https://open-meteo.com/en/docs/historical-weather-api), [forecast documentation](https://open-meteo.com/en/docs), [geocoding](https://open-meteo.com/en/docs/geocoding-api), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Weather models and reanalysis via Open-Meteo | Bundled UK city-day weather codes and temperature ranges, plus optional online daily weather near known venues. City summaries use local dates. |
| [UEFA Liverpool–Atlético team sheet](https://match.uefa.com/v5/matches/2049560/lineups), [ESPN English league match data](https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/summary?event=401879301) | Competition organiser and match provider | UTC kick-off times from the dated schedules. Reported outfield shirt colours from UEFA lineups and ESPN uniforms. Identified season shirts keep a sample match reference. |
| [Premier League 2026/27 kit gallery](https://www.premierleague.com/en/news/4672981/premier-league-club-kits-for-202627-season), [2017/18 kit gallery](https://www.premierleague.com/en/news/402028) | League | Edition and kit identity. Selected historic shirts use representative colour swatches from the illustrated strip. |
| [Anfield panorama by Yurificacion](https://commons.wikimedia.org/wiki/File:Anfield_stadium_(Liverpool)_panorama_view_from_main_stand.jpg), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Venue photograph, 2019 | The local image is resized and the viewing frame crops it to fit. The image retains its attribution and licence. It appears in FC 27 at Anfield. |

### Creator footage and catalogue

All ten supplied videos were opened. Nine exposed English auto-captions. The Chelsea rebuild by 09uwYvV_S-k had no accessible transcript. Three opening transcripts identify FC 24 despite FC 27 packaging elsewhere. The audit uses these as cross-edition references. The player-detail, active-negotiation and formation screens are observations from sampled frames. Creator edits and claims are identified separately. The inventory gives each sampled video a source, publication date, duration, timestamp and observation. Separate channel lists cover 6,301 listing entries, including Shorts and livestreams. [Playback notes and public catalogue](career-audit/video-inventory.md)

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
| FC27 deep dive | Staged negotiations, instalments, add-ons, sell-ons, bidding pressure, transfer splash, dynamic effective OVR | Licensed TransferRoom XTV, a club relationship graph and ten-league deep simulation. |
| Creator footage | FC-like hierarchy, palette, cards, squad/performance lists, match presentation | Original assets only; no claim of pixel-identical proprietary UI. |

---

## 8. Where things live

`src/game/europe.js` builds the competition stages and resolves qualification. `src/game/matchfacts.js` matches dated observations, and `src/ui/screens/venue.js` displays their provenance. Each edition’s `europe.json` holds the fixture draw, visitor team sheets, match reports, weather and honours.

The pre-match screen, tactical renderer and full-time report share shirt selection through `src/game/kits.js`. The competition and fixture date together identify an archived shirt or kick-off. `src/ui/screens/lineup.js` projects the selected tactics onto the pre-match and scouting pitches. Shirt choice lives with the pending fixture. Match speed, simulation confirmation, text size and audio levels are saved preferences. Academy growth and board confidence are sampled in the career save.

Career decisions and press triggers live in `src/game/story.js`. `src/game/clubdata.js` holds edition-specific reference data. The audio graph lives in `src/core/audio.js`. `src/ui/screens/press.js` and `report.js` render state shared by pre-match, full-time and the Hub. The production UI and test harness import the same modules. The before-and-after gallery is linked from the experience audit.


```
index.html              FC 27 site        fifa18/index.html   FIFA 18 site
src/core/               rng, dom, fmt, data loading, edition, cloud client
src/game/               the model: match, pitchsim, tactics, roles, progress,
                        development, academy, deals, negotiation, season, world
src/ui/screens/         one file per screen
assets/css/game.css     the whole look, one file
tools/                  build_data.py and the harnesses
data/<edition>/         meta, clubs, players (column-oriented JSON), European and archive data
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
- Rival bids and buy-backs settle only when the simulated buyer can fund them. Outside the selected division, finances and contracts have less detail. A medical is represented by the player’s current injury record. Individual appearance payments and rights use the terms described in Section 3.
- Ten selectable deep-simulation leagues, the 11v11 Practice Arena, licensed xTV, points-deduction campaigns and a full social network remain outside this build. GAFFER uses internal player values and inbox news.
- Stadium capacities are verified for the 20 FC 27 Premier League clubs. Other fixtures can have a sourced venue or crowd with no verified capacity. Gate income remains modelled. Match observations cover published records in the edition archive, with coverage through 7 December 2026 for the current season. Online model weather needs a known location and a date within the provider’s range. All 636 UEFA opening-phase fixtures and 474 archived English league fixtures have a published UTC kick-off. Referee appointments remain outside the archive.
- PlayStyles shown as `traits` come from the existing source conversion; the
  data does not reliably distinguish every FC27 PlayStyle from PlayStyle+.
- New careers start before the first European qualifier. Existing careers keep their current calendar and enter the qualifying system at rollover. Each edition retains its starting format in later seasons. Background leagues and cups simulate results among available clubs. A rising association with too few clubs can pass an unfilled place to another association. The starting club coefficient tapers over five seasons as career results replace it. The managed domestic cup uses the managed division. International breaks and postponements are outside the calendar.
- The honours archive covers the named competitions and eras. Unmapped historic clubs, disputed club succession and competitions outside that coverage have no inferred totals.
- The shirt archive includes exact colours for 108 current and 79 classic UEFA fixtures, and for 95 current and one classic English league fixture. Other matches use identified edition shirts, club colours or a labelled simulation strip. The tactical markers reproduce the primary colour. Shirt patterns and verified squad numbers for every player remain outside the data.
- Historical honours cover 113 current-edition clubs and 115 classic-edition clubs. Club timelines use dated wins from that archive. A newly opened older save begins recording development and confidence when the next eligible event occurs.


## Summer qualifying and media scenes

The first qualifying round, second qualifying round, third qualifying round and play-offs use the published entry lists and leg dates. A career score decides each tie. The draw routes winners and eligible losers into the next competition. Domestic tables, national cups, European titleholders and association results award the next season’s European places. The modern edition includes the two European performance spots. [2017/18 access list](https://www.uefa.com/uefachampionsleague/news/0250-0c51194dcb5a-ee474cb68dd1-1000--the-2017-18-champions-league-and-europa-league-access-list/) · [2026/27 Champions League qualifying](https://www.uefa.com/uefachampionsleague/news/02a6-20e5a8be4e63-ae971c582f8c-1000--champions-league-qualifying-fixtures-dates-how-it-works/) · [Europa League qualifying](https://www.uefa.com/uefaeuropaleague/news/02a6-20e5db0029dd-8241a8d00925-1000--europa-league-qualifying-fixtures-results-dates-how-it-works/) · [Conference League qualifying](https://www.uefa.com/uefaconferenceleague/news/02a6-20e5e911587f-cc10425958b3-1000--conference-league-qualifying-fixtures-results-dates-how-it-/) · [Association history](https://kassiesa.net/uefa/data/method5/crank2026.html)

The archive adds 428 modern and 362 classic qualifying legs. Each fixture retains its UEFA match identifier, venue and kick-off. Source attendance and weather attach to an exact match of clubs, competition and civil date. Qualifying results, titleholders and annual allocations are covered by the [qualifying checks](../tools/qualifying_check.mjs) and [season tests](../tools/season_check.mjs).

GAFFER’s press room, mixed zone, manager portraits and correspondents use original generated photography. The three manager portraits match the outfit selected in career setup. The optional camera pan honours the motion preference. Sound starts muted and uses the game's existing audio settings. Player photos are requested when the interview opens. A verified Commons photo carries its author, source and licence. Generated players and players without an identified usable photograph keep their named avatar. The bundled Giorgi Mamardashvili photo is by Timmy96 under CC0. [Original photograph](https://commons.wikimedia.org/wiki/File:Giorgi_Mamardashvili_04012026_(1).jpg) · [Licence](https://creativecommons.org/publicdomain/zero/1.0/)
