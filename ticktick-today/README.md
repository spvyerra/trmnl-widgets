# TickTick Today

A [TRMNL](https://trmnl.com) plugin that shows today's undone and overdue TickTick tasks, plus today's habits split into still left and done.

Full screen puts overdue tasks in the left column and splits the right column equally between today's tasks and habits.
The half layouts condense the same data, and the quadrant layout shows counts only.

## Setup

This is a [trmnlp](https://github.com/usetrmnl/trmnlp) plugin - everything lives in `src/`.

1. In TickTick, open Settings -> Account -> API Token and copy your personal token.
2. Add the plugin to TRMNL (or your self-hosted server) and fill in the custom field:
   - **TickTick API token** - the personal API token from step 1.

The plugin polls `/open/v1/project` and `/open/v1/habit` directly.
`src/transform.js` then fetches `/open/v1/task/filter` for undone dated tasks and `/open/v1/habit/checkins` for today's habit status, because those requests depend on values only known after polling.

## Develop

```sh
cd ticktick-today
trmnlp serve   # local preview at http://localhost:4567
trmnlp lint
trmnlp test
```

For local `trmnlp serve`, put `TICKTICK_API_TOKEN=...` in `ticktick-today/.env` (gitignored).
The widget's `.trmnlp.yml` reads that value into the `api_token` custom field.

Part of [trmnl-widgets](https://github.com/spvyerra/trmnl-widgets). MIT licensed.
