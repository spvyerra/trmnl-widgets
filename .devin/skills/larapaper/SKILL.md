---
name: larapaper
description: Import a trmnl-widgets widget into LaraPaper and verify it renders
argument-hint: "<WidgetName>"
allowed-tools:
  - read
  - grep
  - glob
  - exec
---

Import a widget from this repo into the LaraPaper server and confirm its views render.

The argument is the widget folder name under the repo root (for example `TickTick` or `Calendar Widget`).
Widget and view mean the same thing here: one folder is one widget, and its `src/` directory holds all Liquid views plus `settings.yml` and `transform.js`.

## Config

Read `.env` at the repo root (it is gitignored).
Required variables:

- `LARAPAPER_BASE_URL` - defaults to `http://192.168.0.106:4567` if unset.
- `LARAPAPER_TOKEN` - Sanctum API token from LaraPaper Settings > API Tokens.
- `LARAPAPER_EMAIL` - LaraPaper login email (for the render check).
- `LARAPAPER_PASSWORD` - LaraPaper login password (for the render check).

If any are missing, stop and tell the user exactly which variables to add.
Never print token or password values.

Do NOT `source` the `.env` file: Sanctum tokens contain `|` which bash treats as a pipe.
Extract values with grep instead, for example:

```bash
LARAPAPER_TOKEN=$(grep '^LARAPAPER_TOKEN=' .env | cut -d= -f2-)
```

## Steps

### 1. Resolve the widget

Verify `<repo>/<WidgetName>/src/settings.yml` exists.
Note the widget's `name:` and any `id:` from `settings.yml`, and list the `src/*.liquid` views present.
If the folder does not exist, list the available widget directories and ask the user to pick one.

### 2. Zip only `src/`

Run from inside the widget folder:

```bash
cd "<repo>/<WidgetName>"
zip -r "/tmp/larapaper-<slug>.zip" src -x '*__pycache__*'
```

Never zip the widget root.
`TickTick/.env` and `Calendar Widget/.env` contain OAuth secrets that must not leave this machine, and LaraPaper only needs the `src/` tree anyway (`src/settings.yml` at the zip root is the layout its importer expects).

### 3. Import into LaraPaper

First check for an existing plugin so re-runs update it instead of duplicating:

```bash
curl -sS "$LARAPAPER_BASE_URL/api/plugin_settings" \
  -H "Authorization: Bearer $LARAPAPER_TOKEN"
```

Pick `trmnlp_id` in this order:

1. The `id` of an existing plugin whose `name` matches the widget's `name:` (case-insensitive).
2. The `id:` from `src/settings.yml`, if present.
3. A fresh `uuidgen` value (lowercase).

Then import:

```bash
curl -sS -w '\n%{http_code}' -X POST \
  "$LARAPAPER_BASE_URL/api/plugin_settings/$TRMNLPID/archive" \
  -H "Authorization: Bearer $LARAPAPER_TOKEN" \
  -F "file=@/tmp/larapaper-<slug>.zip"
```

Expect HTTP 200 and `"message": "Plugin settings archive processed successfully"`.
On failure, show the response body to the user and stop.

### 4. Map configuration fields

The widget's `custom_fields` in `settings.yml` may be required (any non-optional field, e.g. `api_token`, `ical_url`).
LaraPaper stores their values in the plugin's `configuration`, editable only through the web UI config modal - there is no REST endpoint for it.
Build a JSON object mapping each `keyname` to a value, sourced from the widget's own `.env` file when possible (e.g. `TICKTICK_API_TOKEN` -> `api_token`, `ICAL_URL` -> `ical_url`).
If a required value cannot be found, ask the user for it.
Pass an empty `{}` when the widget has no required fields or they are already configured.

### 5. Verify rendering

Use the bundled helper `preview.js` in this skill directory. One-time setup:

```bash
cd .devin/skills/larapaper
npm init -y && npm i playwright
npx playwright install chromium
```

Then run:

```bash
node preview.js --name "<Plugin Name>" --config '<json from step 4>' --out /tmp/larapaper-<slug>.png
```

The script logs into LaraPaper, finds the recipe on `/plugins` by name, fills missing required configuration fields via the Configuration Fields modal, clicks Preview, waits for the Livewire preview iframe, screenshots the page, prints the rendered iframe text, and exits non-zero on `RESULT: FAIL` (empty preview or Liquid errors).

Interpret the result:

- `RESULT: PASS` - the view rendered with content. Report the iframe text summary and screenshot path.
- `RESULT: FAIL` with Liquid errors - a real render/transform bug. Report the exact error lines.
- `RESULT: FAIL` - login rejected, recipe not found, or preview empty. Report what the script printed.
- Polling widgets fetch live third-party data during preview, so distinguish render errors (failure) from empty or stale data (data-source issue - report it but do not fail the import).

Agent inspection: read the screenshot and the printed iframe text. Be picky - check the layout matches the widget's intent (calendar grid, task list, etc.) and flag anything clearly broken even if unrelated to this import.

### 6. Report and clean up

Delete the temp zip.
Report: widget name, `trmnlp_id`, recipe editor URL (`$LARAPAPER_BASE_URL/plugins/recipe/{id}` - the numeric id is in the script's `recipe:` output line), screenshot path, rendered text excerpt, and PASS or FAIL with the specific problem observed.
Do not modify any repo files.
