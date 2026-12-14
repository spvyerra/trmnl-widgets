---
name: new-trmnl-recipe
description: Scaffold and build a new TRMNL widget/recipe in this repo, from data source to verified views
argument-hint: "<WidgetName or idea>"
allowed-tools:
  - read
  - grep
  - glob
  - exec
  - write
  - edit
---

Build a new TRMNL widget end to end.

This repo is a monorepo of [trmnlp](https://github.com/usetrmnl/trmnlp) plugins.
Each top-level folder is one widget: `.trmnlp.yml` + `bin/trmnlp` + `src/` + `tests/` + `README.md`.
Copy patterns from the existing widgets: `today-calendar` (polling GET + `transform.js`) and `ticktick` (polling POST + auth header).
The repo-level `.github/workflows/trmnl.yml` lints, tests, and pushes every `*/.trmnlp.yml` project, so a widget never gets its own workflow or git repo.

The argument is the widget name or a description of what it should show.
If it is only an idea, start at step 1 and interview the user before writing code.

## Step 1 - Gather requirements

Pin down what the widget displays and where the data comes from:

- Data source: API endpoint(s), HTTP verb, auth mechanism, and the response shape.
  When credentials are already in the environment, confirm field names with a real `curl` before designing around them.
- Secrets policy: never commit secrets.
  Local dev values live in `<widget>/.env` (gitignored) and reach trmnlp through `.trmnlp.yml` `custom_fields` entries like `api_token: "{{ env.TICKTICK_API_TOKEN }}"`.
  End users configure them through `custom_fields` declared in `src/settings.yml`; interpolate them in polling config as `{{ keyname }}` and in markup as `trmnl.plugin_settings.custom_fields_values.keyname`.
- Choose the `strategy` in `src/settings.yml`: `polling` (the default and what both existing widgets use), `webhook`, `plugin_merge`, `static`, `async_polling`, or `none`.
- `polling_url` accepts multiple URLs, one per line, each surfaced to Liquid as `IDX_0`, `IDX_1`, ... - prefer splitting data across several polling URLs over making extra API calls inside `transform.js`, which only gets the polled responses and runs under serverless time/memory limits.
- Decide whether a transform is needed (`src/transform.js` exporting `run(input)`, enabled by default) to reshape the raw payload into Liquid-friendly keys.
- List the `custom_fields` to declare: `keyname`, `field_type` (`string`, `password`, `url`, `text`, `number`, `select`, `boolean`, `time_zone`, `author_bio`, ...), `name`, `description`, and `default`/`options`/`optional` as needed.

## Step 2 - Isolate in a git worktree and scaffold

Do all work in a git worktree so the main checkout stays clean:

```sh
cd <repo root>
git worktree add ../trmnl-widgets-<slug> -b widget/<slug>
cd ../trmnl-widgets-<slug>
```

Every later step runs inside the worktree; the widget folder is created there.

Then scaffold:

```sh
trmnlp init <slug> --skip-git
```

Adjust the scaffold to this monorepo:

- Delete the generated `.github/` directory - the repo-level workflow already covers every widget.
- Never run `git init` inside the widget folder; the worktree already provides version control.
- If `trmnlp` is unavailable, copy `bin/trmnlp`, `.trmnlp.yml`, `.gitignore`, and the `src/` + `tests/` skeleton from a sibling widget instead.
- Create `<widget>/.env` (gitignored) with the secrets found in step 1.
- Copy or symlink the repo-root `.env` into the worktree root if it exists - `larapaper`'s preview script reads `LARAPAPER_*` values from `<worktree>/.env`, and `.env` is gitignored so the worktree does not get it automatically.

## Step 3 - Configure data and settings

Fill in `src/settings.yml`:

- `strategy`, `polling_url` (multiple URLs, one per line, surface as `IDX_0`, `IDX_1`, ... or named keys), `polling_verb`, `polling_headers` (one `Name=Value` or `Name: Value` per line), `polling_body` for POST, `refresh_interval`, `framework_version: latest`.
- `name` and a `description` of 35 characters or fewer (`trmnlp lint` enforces this).
- `custom_fields` for every user-supplied value.

Fill in `.trmnlp.yml`:

- `watch: [".trmnlp.yml", "src"]`, a sensible `time_zone`, and `custom_fields` dev values via `{{ env.* }}`.
- `ignored_lint_rules: [author_contact_method]` unless the widget will ship an `author_bio` field.

Write `src/transform.js` only if the raw API payload needs reshaping; document the output keys the Liquid will consume.

## Step 4 - Views and layouts

| File | Size | Mashup role |
|---|---|---|
| `src/full.liquid` | 800x480 | Full screen |
| `src/half_horizontal.liquid` | 800x240 | Top or bottom of a stacked mashup |
| `src/half_vertical.liquid` | 400x480 | Left or right of a side-by-side mashup |
| `src/quadrant.liquid` | 400x240 | One quarter of a 2x2 mashup |

Decide which layouts to support from the information density:

- `full` is the baseline; add the smaller views only if their content fits at that size.
- A missing view renders "view not available" on TRMNL, which is acceptable - say which layouts were chosen and why.

Markup conventions (see `today-calendar/src/shared.liquid` and `ticktick/src/shared.liquid` for examples):

- Put shared CSS and reusable blocks in `shared.liquid` as `{% template name %}...{% endtemplate %}`, rendered from views with `{% render 'name', key: value %}`.
- Every view ends with a `.title_bar` holding `.title` and an optional `.instance` label.
- Use TRMNL design-system classes: `layout` (+ `layout--col`/`layout--row`, `layout--center`, `layout--stretch`), `list`/`item`/`meta`/`content`, `title`/`title--small`/`title--large`, `label`/`label--small`, `columns`/`column` with `data-overflow`/`data-overflow-counter`, `data-list-limit`/`data-list-hidden-count`.
- Keep CSS in a `<style>` block in `shared.liquid`; `trmnlp lint` limits inline `style=` attributes to six declarations total.
- If using custom colors, handle `.screen--dark-mode` so the widget still contrasts in TRMNL dark mode.

Data available to Liquid:

- Transform output keys at the top level (when `transform.js` exists), raw payload under `IDX_0`/named keys otherwise.
- `trmnl.user.time_zone_iana`, `trmnl.user.utc_offset`, `trmnl.plugin_settings.custom_fields_values.*`.

## Step 5 - Preview, lint, test

```sh
cd <widget>
./bin/trmnlp serve   # http://localhost:4567, reloads on file changes
```

Check every supported view at `http://localhost:4567/html?layout=<full|half_horizontal|half_vertical|quadrant>` (or `/png?layout=...` for device-accurate e-ink output, `/data.json` to inspect merged data).

Then:

- `./bin/trmnlp lint` must pass; fix findings or add justified `ignored_lint_rules`.
- Extend `tests/plugin_spec.rb`: provide `mocks:` for every polling URL, `custom_fields:` values, keep `it_behaves_like 'a publishable recipe'`, and assert with `trmnl.render` (`have_text`, `have_no_problems`, `have_no_overflow`, `have_no_leaked_text`). Pass `now:` for a fixed clock and use `trmnl.transform` to cover transform logic. Snapshots are optional: `trmnlp test --update` records them under `tests/snapshots/`.
- `./bin/trmnlp build` (add `--png` for per-view images) as a final static check.

Tooling note: `bin/trmnlp` prefers a `trmnlp` on PATH and otherwise runs the `trmnl/trmnlp` Docker image, so it needs a running Docker daemon.
If Docker is down but the `trmnl_preview` gem is installed, call its binary directly - locate it with `gem contents trmnl_preview | grep 'bin/trmnlp$'`.

**Stop here and wait for the user.**
Ask them to confirm the `trmnlp serve` rendering shows the correct layout and information for each supported view.
Do not continue to step 6 until they approve; incorporate any changes they request and re-verify first.

## Step 6 - Verify with larapaper

Invoke the `larapaper` skill with the widget folder name, from inside the worktree.
It zips `src/` only (never the widget root, so `.env` secrets stay local), imports the plugin into LaraPaper, fills `custom_fields` from the widget's `.env`, renders the preview in a browser, and reports PASS or FAIL with a screenshot.
It needs `LARAPAPER_BASE_URL`, `LARAPAPER_TOKEN`, `LARAPAPER_EMAIL`, and `LARAPAPER_PASSWORD` in the repo-root `.env`; if any are missing, stop and tell the user exactly which to add.
Inspect the screenshot and printed iframe text yourself - check the layout matches the widget's intent and flag anything clearly broken.

## Step 7 - Finish

Update every README the widget touches:

- Add a row for the widget to the table in the repo-root `README.md`.
- Write the widget's own `README.md`: what it shows, required custom fields/secrets, and setup steps for end users.
- `grep -rl` the repo for READMEs that catalog widgets or name sibling widgets (docs, skills, examples) and update any that should list the new one.
- Optionally save a `screenshot.png` from the trmnlp or larapaper output.

## Step 8 - Commit and open a PR

Only after the user confirms the TRMNL view works as expected (and larapaper passed):

```sh
git status
git add <widget>/ README.md
git commit -m "Add <widget> TRMNL widget"
git push -u origin widget/<slug>
gh pr create --title "Add <widget> TRMNL widget" --body "..."
```

- Stage only the widget folder and the README change; never stage `.env` files or `report/`/`_build/` output.
- Match the repo's existing commit style (check `git log` first) and do not add AI co-author trailers.
- Leave the worktree in place until the PR merges; `git worktree remove ../trmnl-widgets-<slug>` afterwards.

Docs: https://github.com/usetrmnl/trmnlp and https://help.trmnl.com/en/articles/10542599-importing-and-exporting-private-plugins
