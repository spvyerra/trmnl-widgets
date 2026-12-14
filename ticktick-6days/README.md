# TickTick 6 Days

A [TRMNL](https://trmnl.com) plugin that shows your undone TickTick tasks for the next 6 days - tomorrow through six days out - in a 3-column by 2-row grid, one cell per day.

The full view is the day grid; the smaller mashup layouts show the same tasks as a compact agenda list. Overdue tasks and tasks without a due date are not shown.

## Setup

This is a [trmnlp](https://github.com/usetrmnl/trmnlp) plugin - everything lives in `src/`.

1. In the TickTick app or web: Settings -> Account -> API Token, and copy your token.
2. Add the plugin to TRMNL (or your self-hosted server) and fill in the custom field:
   - **TickTick API token** - the personal API token from step 1.

That's it. The plugin polls `POST /open/v1/task/filter` for undone tasks and buckets them by due date in your TRMNL timezone.

## Develop

```sh
cd ticktick-6days
trmnlp serve   # local preview at http://localhost:4567
trmnlp lint
trmnlp test
```

`src/transform.js` buckets the filtered tasks into the six day cells; `src/settings.yml` declares the polling request and the `api_token` custom field.

Part of [trmnl-widgets](https://github.com/spvyerra/trmnl-widgets). MIT licensed.
