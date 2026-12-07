# Team tactics in GAFFER

Attacking, Control, Counter and Defensive change how the selected XI plays. Choose a preset or edit a level under Build Up, Offence or Defence, then select **Apply tactics**. A touchline change takes effect on the next simulated minute. The full-time tactical breakdown records what both sides actually attempted. It is also available in the saved match report.

## What the engine uses

The previous engine already used formation, role fit, mentality, width, pressing and fatigue. Build-up style mainly changed chance volume and quality, and the corner and free-kick selectors did not select the taker during a match.

The current engine evaluates the players who are on the pitch. Passing, vision, control and composure matter most around midfield. Acceleration, pace, positioning and stamina matter most for runners. Delivery comes primarily from wide players, while central forwards contribute more to aerial threat. Position familiarity, role suitability and current fitness affect these calculations. Defensive cover and the captain's organisation affect whether the opponent's runs can be stopped. The same minute engine resolves watched matches and simulations.

| Instruction | What changes during play |
| --- | --- |
| Build Up · Speed | How often the team starts a move and whether it can recycle a failed progression. |
| Build Up · Passing distance | The share of long outlets and the availability of a short supporting pass. A blocked long pass can give the opposition a transition. |
| Build Up · Mentality | How far the team commits forward and how much space it leaves after losing the ball. |
| Build Up · Positioning | Free support adds a passing angle when the midfield can read play ahead of its markers. |
| Offence · Passing risk | The choice between safe possession and an incisive through ball, with interception and offside risk. |
| Offence · Crossing rate | The frequency of wide deliveries. Delivery and aerial strength influence whether they lead to shots. |
| Offence · Shooting rate | How early the team shoots, its share of shots from distance, and the quality of a chance it waits for. |
| Offence · Positioning | The chance of a late midfield run, who takes the shot, and the space opponents can find in transition. |
| Defence · Pressure | How high the side contests the ball and how quickly its players tire. |
| Defence · Width | The balance between defending wide delivery and screening central openings. |
| Defence · Tackling | The likelihood of stopping an attack and the risk of conceding a foul. |
| Defence · Back line | Cover tracks the runner. A coordinated trap can win an offside or give a runner a better chance when beaten. |

The eight formation templates, individual roles, line height, set-piece assignments and saved setups remain under **Formation, roles & set pieces**. A named dead-ball taker must still be playing. Corners that lead to goals credit the player who delivered them.

## Paired match results

For each edition, 128 identical match seeds were replayed for each configuration against Arsenal at a neutral venue. The test includes Liverpool, Manchester City, Leicester City and two versions of the same Liverpool XI. Those two XIs keep the same positions and overall ratings. One has stronger technical attributes and the other has stronger running attributes. The figures below are average expected goals for minus expected goals against, per match.

| Edition and XI | Control | Counter | Possession with Control |
| --- | ---: | ---: | ---: |
| FC 27 · Technical | −0.11 | −0.28 | 58.7% |
| FC 27 · Running | −1.38 | −0.09 | 26.9% |
| FIFA 18 · Technical | +1.01 | +0.09 | 68.5% |
| FIFA 18 · Running | −1.25 | +0.19 | 33.0% |

In FC 27, Liverpool averaged 12.5 shots with Attacking and 5.5 with Defensive. The opposition averaged 2.06 and 0.89 expected goals respectively. A quick counterattacking XI averaged 3.38 breakaways against an attacking opponent and 0.72 against a low block. The same matchup produced 5.38 and 1.37 in FIFA 18.

The paired suite covers 48 configurations per edition, or 12,288 simulated matches. Separate checks exercise line height, dead-ball assignments, captaincy, fatigue, live tactical changes and deterministic replay. The league calibration used another 2,000 FC 27 matches and 1,500 FIFA 18 matches. They averaged 2.78 and 2.88 goals per match respectively. Run the paired checks with `npm run check:gameplan` or the complete regression suite with `npm run check:all`.

## Browser comparison

The two captures show a Leicester City career opened from the normal game menu. The preset rail, corner selection mark, stacked instruction groups, stepped levels and right-hand pitch follow the hierarchy in the EA Manager Mode editor. GAFFER draws its own icons, pitch and player markers. In the compact layout, the icons sit above their labels and a direct outlet is shown by an arrow beyond the forward. The larger layout keeps the full XI, club identity and all actions visible while the Offence section is open. [EA Manager Mode reference](https://www.ea.com/able/news/manager-mode)

[Previous tactics screen](career-audit/review-tactics.jpg) · [Counter at 1366 × 768](career-audit/tactics-1366x768.jpg) · [Control at 1440 × 900](career-audit/tactics-1440x900.jpg)
