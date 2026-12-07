# GAFFER — FC Career Mode experience audit

Audit date: 7 December 2026  
Target: 1440 × 900 laptop viewport  
Reference direction: FC 24/FC 27 Career Mode menu hierarchy, squad sheets,
transfer workflows and tactical-match presentation. Research sources and the
measured video-frame palette are recorded in [FC27-NOTES.md](FC27-NOTES.md).

This is an experience reference, not a claim that GAFFER reproduces EA's
copyrighted interface pixel for pixel. The goal is the same information rhythm:
one selected item, one obvious next action, a pitch-first team screen, and
football presentation taking priority over web-dashboard conventions.

## Ranked gap analysis

| Rank | Area | Baseline gap | Change in this iteration | Gameplay value | Complexity |
|---:|---|---|---|---:|---:|
| 1 | Career Hub | Good data, but the first read was five KPIs and a dashboard grid. The manager's next decision was not dominant. | Added a live Manager Central strip for match preparation, recruitment and club communications. Every tile routes into the real system and reflects blockers, talks and unread mail. | Very high | Medium |
| 2 | Transfers | Search was a wide filter bar followed by a 300-row spreadsheet. Comparing a target required opening and closing a modal. | Added persistent scouting selection and a fixed player dossier with squad-fit verdict, fee, wage, contract, shortlist and approach actions. | Very high | Medium |
| 3 | Squad Hub | The player dossier was strong but selection still required a full profile or drag-and-drop. | Added direct Starting XI / Bench / Reserves actions, explicit current placement and a return to Team Sheet. The full-bench refusal is surfaced without corrupting the XI. | High | Medium |
| 4 | Matchday | Tactical View and the live engine were already game-like, but kick-off and full time lacked presentation beats. | Added kick-off and goal presentation cards plus a full-time match-facts block. Existing FC terms—Tactical View, Watch Only, Touchline, Substitutions and Sim to End—remain connected to the engine. | High | Medium |
| 5 | Tactics | This was already the strongest screen, but the formation opened without a high-level team-sheet state and reserve names were easy to misread. | Added a team-sheet readiness header and explicit full-name, position and OVR captions below reserve cards. Pitch, roles, shape, bench and reserves remain the central interaction. | Medium | Low |

## Whole-product audit

The browser pass covered the career entry, Career Hub, Team Management, Squad
Hub, player profile, Training, Table/Competition, Calendar/date jump,
Transfers, Academy, Inbox, Club, Board, Options, pre-match and Matchday.

- Career entry now behaves as a game front door: Continue Career is the primary
  choice, career slots are visible, and New Career is a separate route.
- Academy, Inbox and Board already use the correct management language and are
  connected to live career state. They need less visual work than the five
  priority screens.
- Calendar's jump flow correctly plays every intermediate day and instant-sims
  user fixtures. The audit found and fixed a stale-card edge case where a
  completed jump-simmed fixture could still be shown as today's “next” fixture.
- Development remains simulation-driven. Weekly growth uses age, potential
  gap, minutes, training programme, facilities, morale and injury state; older
  players decline. Season rollover ages players and carries the evolved OVR
  into the next year.
- Desktop/laptop remains the target. No mobile redesign was included.

## Before and after — priority screens

### 1. Career Hub

Before: club and financial data led the page.  
After: the manager's next three decisions lead, while the fixture, board,
table and news remain available below.

![Career Hub before](audit-before-hub.jpg)
![Career Hub after](audit-after-hub.jpg)

### 2. Squad Hub

Before: the selected-player panel described the player but did not let the
manager place him directly.  
After: selection state and XI/Bench/Reserves controls sit inside the persistent
player dossier.

![Squad Hub before](audit-before-squad-hub.jpg)
![Squad Hub after](audit-after-squad-hub.jpg)

### 3. Tactics / Team Management

Before: a strong pitch-first screen without a top-level readiness read.  
After: formation, starter count, availability, issues and team OVR introduce
the sheet; reserve cards carry unambiguous names and ratings below the pitch.

![Tactics before](audit-before-tactics.jpg)
![Tactics after](audit-after-tactics.jpg)

### 4. Transfers

Before: filter controls and a large results table filled the entire workflow.  
After: the results remain sortable, but selecting a row updates a game-style
scout report and exposes the next recruitment actions without a modal.

![Transfers before](audit-before-transfers.jpg)
![Transfers after](audit-after-transfers.jpg)

### 5. Matchday

Before: the engine, pitch and touchline controls were present, but presentation
was mostly continuous commentary.  
After: kick-off and goal moments can take over the pitch briefly, key moments
still ask for a football decision, and full time now presents match facts before
player ratings.

![Matchday before](audit-before-matchday.jpg)
![Matchday after](audit-after-matchday.jpg)

## Verification performed

- Browser-created a new FC 27 Liverpool career and exercised all five screens.
- Moved a player XI → Reserves → XI, verified a full bench refuses the move,
  then restored a legal side with Auto Pick.
- Selected transfer targets and verified the persistent dossier, shortlist and
  approach controls.
- Jumped directly to a fixture and confirmed it was instant-simmed without a
  Matchday interruption; then advanced normally into the next pre-match.
- Played Tactical View into a key moment, used Sim to End, and verified full-time
  match facts and both performance lists.
- Ran syntax, contrast/palette, cloud-save, fixtures, loans/contracts,
  academy, tactics sensitivity, match calibration and multi-season checks for
  FC 27 and FIFA 18 through `npm run check:all`.

## Remaining gaps

1. Transfer scouting is immediate because GAFFER does not yet model scout travel
   time, regional knowledge or fogged attributes for senior targets.
2. Matchday presentation has no licensed broadcast assets, 3D stadium or audio;
   it intentionally remains a tactical simulation.
3. Tactical roles affect the engine, but the UI could later add animated
   in-possession/out-of-possession shape previews.
4. The Career Hub can later gain press-conference and staff-meeting events once
   those systems exist; decorative tiles were deliberately not added now.
