// TRMNL/LaraPaper transform: shapes the Yahoo Finance spark response
// ({ SYMBOL: { close[] } }) into a sorted `stocks` array for the Liquid views.
// Each stock carries `price` (last close) and `periods`, one entry per lookback
// (daily = 1 session, weekly = 5, monthly = 21, yearly = 252 trading days), each
// with usd/pct/cell strings and a dir for styling. Output keys consumed by the
// views: error, count, stocks[]. Periods without enough history render as '—'.

var LOOKBACK = { daily: 1, weekly: 5, monthly: 21, yearly: 252 };
var PERIOD_ORDER = ['daily', 'weekly', 'monthly', 'yearly'];
var PERIOD_LABELS = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };
var PERIOD_SHORT = { daily: '1D', weekly: '1W', monthly: '1M', yearly: '1Y' };
var MISSING = '\u2014';

function fmtNum(v, digits) {
  return Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  });
}

function signOf(v) {
  return v > 0 ? '+' : v < 0 ? '-' : '';
}

// '+$1,234.56' style; drops cents on large moves so cells stay narrow.
function fmtUsd(v) {
  var digits = Math.abs(v) >= 100 ? 0 : 2;
  return signOf(v) + '$' + fmtNum(v, digits);
}

// '+12.34%' style; one decimal on triple-digit moves.
function fmtPct(v) {
  var digits = Math.abs(v) >= 100 ? 1 : 2;
  return signOf(v) + fmtNum(v, digits) + '%';
}

function dirOf(v) {
  return v > 0 ? 'up' : v < 0 ? 'down' : 'flat';
}

function period(back, closes, lastIdx) {
  var refIdx = lastIdx - back;
  if (refIdx < 0) {
    return { key: null, usd: MISSING, pct: MISSING, cell: MISSING, dir: 'flat' };
  }
  var ref = closes[refIdx];
  var last = closes[lastIdx];
  var usd = last - ref;
  var pct = ref === 0 ? 0 : usd / ref * 100;
  return {
    key: null,
    usd: fmtUsd(usd),
    pct: fmtPct(pct),
    cell: fmtUsd(usd) + ' (' + fmtPct(pct) + ')',
    dir: dirOf(pct)
  };
}

function closesOf(s) {
  var out = [];
  var close = s && s.close;
  if (close && close.length) {
    for (var i = 0; i < close.length; i++) {
      if (typeof close[i] === 'number' && isFinite(close[i])) out.push(close[i]);
    }
  }
  return out;
}

async function run(input) {
  var body = input || {};
  var stocks = [];
  var keys = Object.keys(body).sort();
  for (var i = 0; i < keys.length; i++) {
    var sym = keys[i];
    if (sym === 'trmnl' || sym === 'error') continue;
    var s = body[sym];
    if (!s || typeof s !== 'object') continue;
    var closes = closesOf(s);
    if (closes.length < 2) continue;
    var lastIdx = closes.length - 1;
    var periods = [];
    for (var j = 0; j < PERIOD_ORDER.length; j++) {
      var key = PERIOD_ORDER[j];
      var p = period(LOOKBACK[key], closes, lastIdx);
      p.key = key;
      p.label = PERIOD_LABELS[key];
      p.short = PERIOD_SHORT[key];
      periods.push(p);
    }
    stocks.push({
      symbol: sym,
      price: fmtNum(closes[lastIdx], 2),
      periods: periods
    });
  }
  return {
    error: stocks.length ? null : 'unavailable',
    count: stocks.length,
    period_labels: PERIOD_ORDER.map(function (k) { return PERIOD_LABELS[k]; }),
    stocks: stocks
  };
}
