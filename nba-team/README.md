# NBA Team

A TRMNL widget for following one NBA team's recent results, upcoming schedule, and standings.

## What it shows

- Full view: team header with record, a live-game banner when a game is in progress, recent results, upcoming games, and standings details.
- Recent results emphasize wins and losses with score, opponent, date, and margin.
- Upcoming games show local date and time, plus the round for playoff or cup games.
- Standings panel shows record, win percentage, games behind, streak, scoring averages, projected seed, and last 10.
- During Apr-Sep the transform also polls ESPN's postseason schedule so playoff games appear.

Only the `full` layout has a dashboard.
`half_horizontal`, `half_vertical`, and `quadrant` render a "View not available" placeholder because the three-panel dashboard does not fit those sizes.

## Setup

This is a [trmnlp](https://github.com/usetrmnl/trmnlp) plugin.

1. Add the plugin to TRMNL.
2. Set **NBA team** to the team to follow.
   The dropdown stores ESPN's abbreviation (for example `BOS`).
3. No API key or secrets are required.
   The widget polls ESPN's public NBA endpoints with a descriptive `User-Agent` header.

## Develop

```sh
cd nba-team
trmnlp serve   # local preview at http://localhost:4567
trmnlp lint
trmnlp test
trmnlp build --png
```

Part of [trmnl-widgets](https://github.com/spvyerra/trmnl-widgets). MIT licensed.
