# NBA Today

A TRMNL widget for NBA playoff-seed standings and today's games.

## What it shows

- Full view: Eastern and Western Conference top-10 playoff seeds plus every NBA game on your local date.
- Standings rows show seed, team, record, games behind, last 10, and streak.
- Games show scheduled, live, and final scores with local time and status.
- `half_horizontal`, `half_vertical`, and `quadrant` render a "View not available" placeholder because the three-panel dashboard does not fit those sizes.

## Setup

This is a [trmnlp](https://github.com/usetrmnl/trmnlp) plugin.

1. Add the plugin to TRMNL.
2. No custom fields, API keys, or secrets are required.
3. The widget polls ESPN's public NBA endpoints with a descriptive `User-Agent` header.

## Develop

```sh
cd nba-today
trmnlp serve   # local preview at http://localhost:4567
trmnlp lint
trmnlp test
trmnlp build --png
```

Part of [trmnl-widgets](https://github.com/spvyerra/trmnl-widgets). MIT licensed.
