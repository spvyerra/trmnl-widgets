# Stock Prices

A TRMNL widget showing daily, weekly, monthly, and yearly price moves for a list of stocks, from Yahoo Finance's spark endpoint. No API key required.

## What it shows

One row per ticker: symbol, last price, and the dollar + percent change over four lookbacks (1, 5, 21, and 252 trading sessions). Up moves render bold, down moves gray. Periods without enough price history (e.g. yearly for a recent IPO) show `—`.

All four screen layouts are supported. Wide screens show one combined `+$x.xx (+y.yy%)` cell per period; narrower slots stack the dollar and percent lines; the smallest portrait slots use a 2x2 grid tagged `1D/1W/1M/1Y`.

## Setup

1. In the plugin's configuration, set **Tickers** (`tickers`) to a comma-separated list of Yahoo Finance symbols, e.g. `AAPL,MSFT,NVDA`. Spaces are ignored; invalid symbols are dropped silently.
2. No API key or other secrets are required.

## Caveats

- **Unofficial endpoint**: `query2.finance.yahoo.com/v8/finance/spark` is undocumented. If Yahoo rate-limits or changes it, the widget keeps its last good render and shows "Prices unavailable" on the next failed poll.
- **Delay**: prices are delayed ~15 minutes and reflect the last trading session outside market hours.
- **US listings assumed**: prices render as bare numbers (no currency symbol).
- **Update cadence**: polls every 60 minutes.

## Development

```sh
cd stocks
trmnlp serve   # preview at http://localhost:4567
trmnlp lint
trmnlp test
trmnlp build
```
