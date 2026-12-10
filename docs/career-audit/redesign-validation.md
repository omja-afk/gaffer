# Career redesign verification

> **Historical captures.** Every screenshot linked on this page was taken before the game was renamed from GAFFER to The Special One, so they show the old GAFFER branding and may show labels that have since changed. They are kept as a record of the redesign as it was verified at the time, not as a picture of the current interface. No new captures have been taken for this page.

In The Special One, the Contemporary and Classic editions use the same career interface. Five destinations share a navigation rail on desktop and a horizontal menu on smaller screens. Each destination has one subsection menu. The standings and next fixture share the centre of Touchline. Team Room puts the selected player beside the formation, and Clubhouse places the saved manager beside the budget.

## Browser captures

| Screen | Before | 1366 × 768 | 1440 × 900 |
| --- | --- | --- | --- |
| Touchline and next fixture | [Previous hub](before-central.jpg) | [Touchline](central-1366x768.jpg) | [Touchline](central-1440x900.jpg) |
| Team Room | [Previous team sheet](before-squad.jpg) | [Formation and player](squad-1366x768.jpg) | [Formation and player](squad-1440x900.jpg) |
| Recruitment | [Previous search](before-transfers.jpg) | [Player search](transfers-1366x768.jpg) | [Player search](transfers-1440x900.jpg) |
| Clubhouse | [Previous finances](before-finances.jpg) | [Liverpool’s budget](office-1366x768.jpg) | [Liverpool’s budget](office-1440x900.jpg) |
| Identity | [Previous manager view](before-manager.jpg) | [Appearance and outfit](customise-1366x768.jpg) | [Appearance and outfit](customise-1440x900.jpg) |
| Tactics | [Previous tactics view](../audit-before-tactics.jpg) | [Tactical controls](tactics-room-1366x768.jpg) | [Tactical controls](tactics-room-1440x900.jpg) |
| Pre-match press conference | [Text interview](before-press-room.jpg) | [Press room](press-1366x768.jpg) | |
| Post-match interview | [Text interview](before-mixed-zone.jpg) | [Mixed zone](postmatch-1366x768.jpg) | |

A Liverpool career in 5-4-1 places Frimpong and Kerkez at wing-back and Van Dijk, Araujo and Gomez at centre-back. Each card has its own portrait or shirt, name and physical condition bar. The bench is directly below. A narrower scouting view measured 592 pixels for both the results panel’s inner width and the table. The Buy button ends six pixels inside the panel. [Liverpool 5-4-1](liverpool-541.jpg) · [592-pixel results table](recruitment-narrow.jpg) · [Leicester’s budget](leicester-budget-1366x768.jpg)

## Career events and data

Appointments, signings, departures, trophies and qualification are recorded in the save before the presentation opens. Completed transfers carry the agreed fee and registration details. Farewell records use competitive appearances, goals, assists and trophies recorded during this career. Shirt numbers identify in-game registrations. Browse Jobs opens appointments at the season break for clubs in the managed division that missed their objectives. [Appointment](appointment-1366x768.jpg) · [Signing](signing-1366x768.jpg) · [Farewell](farewell-1366x768.jpg) · [Trophy](trophy-1366x768.jpg)

The budget shows the season, spend charged to the transfer budget, weekly wage allowance and current wage bill. Older saves with insufficient history display “Unrecorded” until a new season establishes the starting ledger. League peers scheduled together settle after the managed match. A legacy save that already simulated the other fixtures keeps those results.

Interviews use original still photography with optional movement. A manager keeps the same face and outfit between appearances. Credited, locally archived photographs cover 158 players across the editions. Club-coloured shirts identify others. Liverpool uses a cutout of the Shankly Gates emblem photographed by cchana, licensed CC BY 2.0. [Photograph](https://commons.wikimedia.org/wiki/File:Liverpool_Crest.jpg) · [Licence](https://creativecommons.org/licenses/by/2.0/) · [Full media credits](../../assets/media/credits.html)

## Repeatable checks

Run `npm run check:all` and open `tools/career_browser.html` locally. The browser harness uses isolated storage. At 1366 × 768 and 1440 × 900 it passed 144 checks, including all 29 formations, age sorting, actual transfers, interview choices, competition screens and save recovery. At 990 × 800 and 390 × 844 it passed 137 checks. Desktop-only assertions check that every formation and its bench fit on screen.

The engine suite runs three seasons in each edition, including qualifying and reassignment of future European places, plus 2,000 Contemporary and 1,500 Classic calibration matches. Paired tactical runs use technical and fast squads to check changes in possession, pressing, chance creation and exposure to counterattacks. The career suite also covers legacy mid-round saves, failed and completed deals, appearance persistence and job changes. [Primary film research](primary-reference-films.md)
