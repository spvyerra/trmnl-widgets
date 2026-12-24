# Today: Calendar

A [TRMNL](https://trmnl.com) plugin that shows today and the days ahead from any iCal feed - Google Calendar, Outlook, Fastmail, or a mix of several.

![Today: Calendar full view](screenshot.png)

Full screen shows a multi-day grid with a sidebar (today's events, mini month); the smaller layouts show a chronological list or a compact grid. The light theme is the default, with a dark option.

## Setup

This is a [trmnlp](https://github.com/usetrmnl/trmnlp) plugin - everything lives in `src/`.

1. Get a secret iCal address for your calendar:
   - Google Calendar: Settings -> your calendar -> "Integrate calendar" -> copy the "Secret address in iCal format".
   - Other providers expose a similar read-only iCal feed URL.
2. Add the plugin to TRMNL (or your self-hosted server) and fill in the custom fields:
   - **iCal URLs** - the feed URLs. Add one address per line to merge several calendars.
   - **Calendar names** - optional comma-separated labels matching the iCal URLs in order. Blank entries fall back to `Calendar 1`, `Calendar 2`, etc.
   - **Theme** - `Light` (default) or `Dark`.

That's it. No account, no API key - the feed URL itself is the credential, so keep it private.

## Develop

```sh
cd today-calendar
trmnlp serve   # local preview at http://localhost:4567
trmnlp lint
trmnlp test
```

`src/transform.js` shapes the parsed iCal events for the Liquid templates; `src/settings.yml` declares the polling URL and custom fields.

Part of [trmnl-widgets](https://github.com/spvyerra/trmnl-widgets). MIT licensed.
