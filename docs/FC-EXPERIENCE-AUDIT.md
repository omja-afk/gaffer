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

The [transformation baseline](#release-baseline), [release findings](#release-findings) and [paired screenshots](#screenshots-from-the-playthroughs) document the current release. The earlier iteration below records how the game behaved before commit `5a4eaca`. Its calendar, audio and mobile findings describe that historical build.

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

<a id="release-baseline"></a>

## Transformation baseline · 7 December 2026

Baseline commit 5a4eaca passed the entire original check:all suite. The browser
pass used a 1440 × 900 viewport on Pages, inspected the existing Liverpool
career and started a separate Spurs save. The next-match jump immediately
recorded Spurs' first defeat. Day advancement into the second fixture opened
pre-match. Fast watch-only continued through the interval and finished Spurs
2–0 Sunderland. The engine emitted the interval as commentary. A narrow
viewport displayed only the laptop notice. Baseline captures are in
[the paired screenshot gallery](#screenshots-from-the-playthroughs).

| Screen | Preserve | Observed gap and intended change |
|---|---|---|
| Entry / slots | Continue and independent saves | Improve loading and narrow layout |
| League / club / manager | Squad preview and difficulty | Nationality is fixed invisibly, add identity choices |
| Hub | Contextual next fixture and board brief | Form list excludes first appearances, surface the fixture earlier |
| Team sheet / tactics | Drag, roles, free positioning, presets | Stacked summaries push pitch down, warning needs correction and saved plans |
| Squad Hub / profile | XI placement, comparison, stats | Role expectations lack a timed conversation |
| Training | Individual programmes and development | Connect concerns and promises to minutes earned |
| Scouting / free agents / negotiations | Dossier, offers, contract and loan logic | Differentiate discovery from business, link incoming mail to actual deal |
| Academy | Promotion, staff and facilities | Route intake messages into the academy |
| Table / cup | Standings and knockout engine | Opening ties absent until matchday, random entrants omitted |
| Calendar / fixture list | Dates and opponent identities | Played league dates counted twice, all early rounds share a weekday |
| Stats | Competition-specific season lines | Keep first appearances and new competitions discoverable |
| Inbox | Two-pane reading | No response changes a decision |
| Club / board | Real save history, board confidence | Career totals read as historical totals, capacity is modelled |
| Options | Save slots, export and cloud | Unlabelled toggles, no sound or shortcut guide |
| Pre-match | Opposition scouting and team talk | Add venue, rivalry and contextual media |
| Kickoff / live / interval | Real event feed, original tactical renderer | No interval stop, presentation toggle can create competing clocks |
| Full time | Real stats and ratings | Carry report and highlights past dismissal |

Implementation order is fixture safety and counting, match pacing and audio,
career decisions, season structure, responsive management screens, then
regression, screenshots and deployed verification.

## Release findings

| Phase | Change verified in the career |
|---|---|
| 0 · Baseline | Started a Spurs save, resumed Liverpool, recorded the match-skipping and half-time failures, then ran the original suite before changing the model. The reported automatic clipboard write did not reproduce. The new browser regression counts any clipboard write on Advance. |
| 1 · Core flow | Date jumps stop at the manager’s fixture. The primary Advance action shows progress and ignores a duplicate click. The assistant replaces injured or suspended players. The clock uses the engine minute. The first appearance populates form and each match occupies one calendar slot. |
| 2 · Matchday | Watched a full normal/fast match, changed a player and mentality at the interval, then started the second half. A replay plays stored frames of the same event. The report persists after dismissal and reload. The AudioContext produced a measurable crowd signal. In an embedded browser, Full screen expands the match to the available window. |
| 3 · Career story | The manager has a nationality, appearance and coaching style. Selected press, board, player, recruitment and medical messages change the career. Minutes promises are settled against appearances and deadlines. Relevant results, injuries, records and deals appear in club news. |
| 4 · Club and season | New careers open with July friendlies. The selected division shares a collision-checked calendar with domestic and qualifying continental knockout competitions. Club and season records accrue in the save. The FC 27 venue archive covers all 20 Premier League grounds, with selected historical honours for nine clubs. |
| 5 · Interface | The pitch and player inspector lead Team Management. Scouting, free agents and negotiations have separate views. Edited tactical plans, defensive height, player roles, seller permission, delegated offers and future arrivals use the game model. At 390 pixels the Hub, Inbox, Calendar, Table and Stats fit horizontally. The team sheet also fits the 820-pixel tablet. |
| 6 · Verification | Both editions passed the full Node suite. The separate browser suite passed 28 checks. Fullscreen has an embedded fallback, sound starts after a user gesture, focus stays within open dialogs and career deletion asks for confirmation. Both editions have social preview metadata. |

### Playthrough results

- On the local release, Liverpool drew 0–0 with Leeds at Anfield. Elliott replaced Gakpo at half-time, the manager changed the team’s approach and the report was still available after reloading. Further play exercised the board reply, playing-time promise, transfer enquiry and saved tactical plans.
- On Pages, a returning Spurs career stopped before Everton. The manager encouraged the team at 45 minutes, changed to Attacking and explicitly restarted. Everton 2–3 Spurs appeared at full-time, Kulusevski received 8.0, and the report recorded Kinský’s three-day injury and a four-point increase in board confidence. The 71st-minute Garner highlight could be replayed. Advancing later stopped at the next fixture on 4 September. [Match](career-audit/production-match.jpg) · [Interval](career-audit/production-halftime.jpg) · [Full-time](career-audit/production-fulltime.jpg) · [Replay](career-audit/production-replay.jpg)
- The original and release suites both passed. The release ran 2,000 FC 27 and 1,500 FIFA 18 calibration matches, tactical sensitivity checks and three full seasons per edition. The seeded scenarios cover eligibility, duplicate results, league qualification, promises, negotiation and transfer accounting, standings, trophy history and save round-trips. The browser harness uses isolated storage and a controllable clock so it can check the exact interval and timing boundaries. The two playthroughs above used the normal match timer. [Browser suite](../tools/career_browser.html) · [Model scenarios](../tools/career_check.mjs) · [Test coverage](FC27-NOTES.md#6-checking-it)

### Screenshots from the playthroughs

The screenshots follow a manager from the career menu through the post-match report. Squad, opponent and date vary between the baseline and release saves. The old build ran through half-time and had no reopenable match report.

| Screen | Baseline | Release |
|---|---|---|
| Career front door | [Before](career-audit/before-entry.jpg) | [After](career-audit/after-entry.jpg) |
| Division selection | [Before](career-audit/before-league.jpg) | [After](career-audit/after-league.jpg) |
| Club selection | [Before](career-audit/before-club-selection.jpg) | [After](career-audit/after-club-selection.jpg) |
| Manager identity | [Before](career-audit/before-manager.jpg) | [After](career-audit/after-manager.jpg) |
| Career Hub | [Before](career-audit/before-hub.jpg) | [After](career-audit/after-hub.jpg) |
| Team Management and tactics | [Before](career-audit/before-team.jpg) | [After](career-audit/after-team.jpg) |
| Squad Hub | [Before](career-audit/before-squad-hub.jpg) | [After](career-audit/after-squad-hub.jpg) |
| Player profile | [Before](career-audit/before-profile.jpg) | [After](career-audit/after-profile.jpg) |
| Training and development | [Before](career-audit/before-training.jpg) | [After](career-audit/after-training.jpg) |
| Scouting and transfers | [Before](career-audit/before-transfers.jpg) | [After](career-audit/after-transfers.jpg) |
| Active negotiations | [Before](career-audit/before-negotiations.jpg) | [After](career-audit/after-negotiations.jpg) |
| Free agents | [Before](career-audit/before-free-agents.jpg) | [After](career-audit/after-free-agents.jpg) |
| Youth academy | [Before](career-audit/before-academy.jpg) | [After](career-audit/after-academy.jpg) |
| Calendar and fixtures | [Before](career-audit/before-calendar.jpg) | [After](career-audit/after-calendar.jpg) |
| Table and competitions | [Before](career-audit/before-table.jpg) | [After](career-audit/after-table.jpg) |
| Player statistics | [Before](career-audit/before-stats.jpg) | [After](career-audit/after-stats.jpg) |
| Inbox | [Before](career-audit/before-inbox.jpg) | [After](career-audit/after-inbox.jpg) |
| Club and trophy cabinet | [Before](career-audit/before-club.jpg) | [After](career-audit/after-club.jpg) |
| Board and objectives | [Before](career-audit/before-board.jpg) | [After](career-audit/after-board.jpg) |
| Options | [Before](career-audit/before-options.jpg) | [After](career-audit/after-options.jpg) |
| Pre-match | [Before](career-audit/before-prematch.jpg) | [After](career-audit/after-prematch.jpg) |
| Kick-off | [Before](career-audit/before-kickoff.jpg) | [After](career-audit/after-kickoff.jpg) |
| Live tactical view | [Before](career-audit/before-live.jpg) | [After](career-audit/after-live.jpg) |
| Full-time | [Before](career-audit/before-fulltime.jpg) | [After](career-audit/after-fulltime.jpg) |
| Half-time | No interval screen | [Interval](career-audit/after-halftime.jpg) |
| Post-match report and highlight | Full-time dialog only | [Report](career-audit/after-report.jpg) · [Replay](career-audit/after-replay.jpg) |
| Phone companion | Laptop-only notice | [Hub](career-audit/after-mobile-hub.jpg) · [Inbox](career-audit/after-mobile-inbox.jpg) · [Calendar](career-audit/after-mobile-calendar.jpg) |
| Tablet team management | Laptop-only notice | [Team sheet](career-audit/after-tablet-squad.jpg) |

Additional captures show the [dated enquiry](career-audit/after-enquiry.jpg) and [calendar month](career-audit/after-calendar-month.jpg). Baseline transfer subviews include [shortlist](career-audit/before-shortlist.jpg), [incoming offers](career-audit/before-offers-in.jpg), [loan market](career-audit/before-loan-market.jpg) and [contracts](career-audit/before-contracts.jpg).

### Scope at the 7 December release

- UEFA competitions use edition-specific qualifiers and single-leg knockout rounds. Future qualification uses the selected division’s finishing order. A legacy save retains its original calendar until rollover.
- The venue archive uses edition-specific facts. Other grounds and honours can be uncatalogued. Weather, attendance and referee assignments require additional data. The tactical pitch, synthesized sound and league monograms are original. Remote portraits and crests fall back locally when an image fails.
- The creator catalogue contains 6,301 listing entries. Ten supplied videos have timestamped playback notes and nine had accessible captions. Three opening transcripts identify FC 24. Other archive entries are classified from their listings. The review does not establish mechanics in those videos. [Video inventory and access limits](career-audit/video-inventory.md)
- The playthroughs exercised the main career workflows and representative clubs, assets and screen sizes. Large multi-season checks run in the model. The phone companion prioritises management and results. Independent scouting of every senior attribute, a full social network and the 11v11 Practice Arena remain outside this release. [Notebook limitations](FC27-NOTES.md#9-known-rough-edges)


## European competitions and match records · 8 December 2026

| Before | Released change | Browser evidence |
|---|---|---|
| Single-leg European cups in both editions | Modern 36-team league phases and ranked play-offs, classic groups and Europa League transfers, two-leg knockouts and neutral finals | [2026/27 standings](career-audit/europe-league-phase.jpg) · [2017/18 groups](career-audit/europe-2017-groups.jpg) |
| Selected honours for nine current clubs | Expandable, sourced title years through the career start for 113 clubs in FC 27 and 115 in FIFA 18 | The browser checks Liverpool’s European wins and Real Madrid’s twelve European Cups at the start of 2017/18. |
| Venue and capacity with no fixture observations | The Liverpool–Atlético match displays the published 59,870 crowd and 13 °C at Anfield before kick-off, at full time and in the saved report. | [Match report](career-audit/europe-anfield-report.jpg) |

The browser suite contains 39 checks. The tournament suite plays all five competitions through their finals and validates the 636 opening fixtures. The [notebook](FC27-NOTES.md#9-known-rough-edges) describes historical coverage, weather availability, later-season allocations and the transition for existing saves.
