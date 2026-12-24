# trmnl-widgets

Personal [TRMNL](https://trmnl.com) e-ink widgets, built with [trmnlp](https://github.com/usetrmnl/trmnlp).

Each top-level folder is an independent plugin project (`.trmnlp.yml` + `src/`).

| Widget | What it does |
|---|---|
| [today-calendar](today-calendar/) | Today and the days ahead from any iCal feed (Google Calendar etc.). Multiple feeds can use custom source labels, light theme default, all four screen layouts. |
| [ticktick](ticktick/) | Undone TickTick tasks grouped into today / tomorrow / day-after columns. Work in progress - needs its project-name map generalized before it is shareable. |
| [ticktick-today](ticktick-today/) | Today's undone and overdue TickTick tasks plus today's habit check-ins. |
| [ticktick-6days](ticktick-6days/) | Undone TickTick tasks for the next 6 days in a 3x2 day grid (full view), agenda list in the smaller layouts. |
| [nws-weather](nws-weather/) | US weather from api.weather.gov: current conditions, next 12 hours, and tomorrow's high/low for any lat/lon. |
| [stocks](stocks/) | Stock ticker list with price and daily/weekly/monthly/yearly % moves from Yahoo Finance. No API key. |
| [nyt-news](nyt-news/) | Top NYT stories from configurable section RSS feeds: featured story plus headline list with images. |
| [nba-team](nba-team/) | One NBA team's recent results, upcoming schedule, standings, and live score from ESPN's public API. Full view only; smaller layouts show a placeholder. |
| [nba-today](nba-today/) | NBA playoff-seed standings and today's games from ESPN's public API. Full view only; smaller layouts show a placeholder. |

## Develop

```sh
cd <widget>
trmnlp serve   # preview at http://localhost:4567
trmnlp lint
trmnlp test
```

Each widget keeps its own `.env` (gitignored) for local `trmnlp serve` secrets.

MIT licensed. See each widget's README for setup details.
