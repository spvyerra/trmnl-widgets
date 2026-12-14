# trmnl-widgets

Personal [TRMNL](https://trmnl.com) e-ink widgets, built with [trmnlp](https://github.com/usetrmnl/trmnlp).

Each top-level folder is an independent plugin project (`.trmnlp.yml` + `src/`).

| Widget | What it does |
|---|---|
| [today-calendar](today-calendar/) | Today and the days ahead from any iCal feed (Google Calendar etc.). Multiple feeds, dark/light theme, all four screen layouts. |
| [ticktick](ticktick/) | Undone TickTick tasks grouped into today / tomorrow / day-after columns. Work in progress - needs its project-name map generalized before it is shareable. |
| [ticktick-today](ticktick-today/) | Today's undone and overdue TickTick tasks plus today's habit check-ins. |

## Develop

```sh
cd <widget>
trmnlp serve   # preview at http://localhost:4567
trmnlp lint
trmnlp test
```

Each widget keeps its own `.env` (gitignored) for local `trmnlp serve` secrets.

MIT licensed. See each widget's README for setup details.
