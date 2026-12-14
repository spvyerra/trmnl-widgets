# NWS Weather

A TRMNL widget showing the current US weather forecast from the [National Weather Service API](https://www.weather.gov/documentation/services-web-api) (`api.weather.gov`).

## What it shows

- **Current conditions**: temperature, condition icon, wind, and humidity from the nearest ASOS station observation (falls back to the hourly forecast when no station reports a temperature).
- **Next 12 hours**: an hourly timeline with a weather icon, temperature, and precipitation chance per hour; the current hour is marked.
- **Tomorrow**: high/low temperature, condition icon, and day/night conditions.
- Location name resolved from your coordinates via NWS `relativeLocation`.

All four screen layouts are supported: `full` shows the current conditions, tomorrow, and the hourly timeline; the smaller layouts show a compact current-conditions card with an icon.

## Setup

1. In the plugin's configuration, set **Location** (`lat_lon`).
   - Search for a US city or address in the field, or enter decimal coordinates directly (e.g. `37.7749,-122.4194`).
   - The field accepts up to 4 decimal places (~30 ft precision), matching the NWS API.
2. No API key or other secrets are required. The widget sends a descriptive `User-Agent` header as NWS requires.

## Caveats

- **US only**: `api.weather.gov` covers the United States and its territories. Coordinates outside coverage show "Weather unavailable".
- **Update cadence**: NWS forecast data updates roughly hourly; the widget polls every 30 minutes.
- **Data path**: the widget polls `/points/{lat},{lon}` (the only coordinate-addressable NWS endpoint), then a serverless transform fetches the daily forecast, hourly forecast, and station observations. If the transform fails, the last good render stays on screen.

## Development

```sh
cd nws-weather
trmnlp serve   # preview at http://localhost:4567
trmnlp lint
trmnlp test
trmnlp build
```
