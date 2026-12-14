# trmnl-widgets

Personal [TRMNL](https://trmnl.com) e-ink widgets, built with [trmnlp](https://github.com/usetrmnl/trmnlp).

Each top-level folder is an independent plugin project (`.trmnlp.yml` + `src/`).

| Widget | What it does |
|---|---|
| [today-calendar](today-calendar/) | Today and the days ahead from any iCal feed (Google Calendar etc.). Multiple feeds, dark/light theme, all four screen layouts. |
| [ticktick](ticktick/) | Undone TickTick tasks grouped into today / tomorrow / day-after columns. Work in progress - needs its project-name map generalized before it is shareable. |
| [nws-weather](nws-weather/) | US weather from api.weather.gov: current conditions, next 12 hours, and tomorrow's high/low for any lat/lon. |

## Develop

```sh
cd <widget>
trmnlp serve   # preview at http://localhost:4567
trmnlp lint
trmnlp test
```

Each widget keeps its own `.env` (gitignored) for local `trmnlp serve` secrets.

MIT licensed. See each widget's README for setup details.
