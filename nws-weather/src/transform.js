// TRMNL/LaraPaper transform: api.weather.gov needs a /points lookup before the
// forecast URLs are known, and polling URLs are static - so this transform does
// the discovered-URL fetches itself (TRMNL Serverless includes network access).
// run(input) receives the /points response at the top level plus the trmnl
// namespace. Output keys consumed by full.liquid: location, current, hourly,
// tomorrow, updated_at, error. current/hourly/tomorrow entries carry an
// `icon` key (sun, partly, cloud, rain, snow, storm, fog, wind) for the SVG
// set in shared.liquid, and hourly entries flag the in-progress hour with
// `now: true`.

var HEADERS = {
  'User-Agent': 'trmnl-widgets nws-weather',
  'Accept': 'application/geo+json'
};

async function getJson(url) {
  var res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

// Settled fetch: resolves to the parsed body or null, never rejects.
async function tryGet(url) {
  try { return await getJson(url); } catch (e) { return null; }
}

function cToF(c) { return Math.round(c * 9 / 5 + 32); }
function kmhToMph(k) { return Math.round(k * 0.621371); }

// Wall-clock parts of `date` in timezone `tz`.
function partsInTz(date, tz) {
  var out = {};
  var list = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'long', hour: 'numeric', minute: '2-digit'
  }).formatToParts(date);
  for (var i = 0; i < list.length; i++) {
    if (list[i].type !== 'literal') out[list[i].type] = list[i].value;
  }
  return out;
}

// 'YYYY-MM-DD' of an ISO instant in timezone `tz`.
function ymdInTz(iso, tz) {
  var p = partsInTz(new Date(iso), tz);
  return p.year + '-' + p.month + '-' + p.day;
}

// 'Sun, 4:43 PM' in timezone `tz`.
function stampLabel(iso, tz) {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: tz, weekday: 'short', hour: 'numeric', minute: '2-digit', hour12: true
    }).format(new Date(iso));
  } catch (e) { return ''; }
}

// '4 PM' in timezone `tz`.
function hourLabel(iso, tz) {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hour: 'numeric', hour12: true
    }).format(new Date(iso));
  } catch (e) { return ''; }
}

// Tomorrow's calendar date ('YYYY-MM-DD') in timezone `tz`.
function tomorrowYmd(tz) {
  var p = partsInTz(new Date(), tz);
  var d = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) + 1));
  var q = partsInTz(d, 'UTC');
  return q.year + '-' + q.month + '-' + q.day;
}

function periodsOf(forecastDoc) {
  return (forecastDoc && forecastDoc.properties && forecastDoc.properties.periods) || [];
}

function tempOf(period) {
  return typeof period.temperature === 'number' ? period.temperature : null;
}

function conditionOf(period) {
  return period.shortForecast || '';
}

// NWS shortForecast is free text; match keywords, most specific first.
// Falls back to 'cloud' for anything unrecognized.
function iconKey(condition) {
  var c = String(condition || '').toLowerCase();
  if (/thunder|t-storm|storm/.test(c)) return 'storm';
  if (/snow|sleet|flurr|blizzard|ice/.test(c)) return 'snow';
  if (/rain|shower|drizzle/.test(c)) return 'rain';
  if (/fog|haze|smoke/.test(c)) return 'fog';
  if (/wind|breez/.test(c)) return 'wind';
  if (/partly|partly cloudy/.test(c)) return 'partly';
  if (/cloud|overcast/.test(c)) return 'cloud';
  if (/sun|clear|fair/.test(c)) return 'sun';
  return 'cloud';
}

function precipOf(period) {
  var v = period.probabilityOfPrecipitation;
  return v && typeof v.value === 'number' ? v.value : null;
}

// Latest observation with a usable temperature, from up to 3 stations.
async function latestObservation(stationsDoc) {
  var features = (stationsDoc && stationsDoc.features) || [];
  var ids = [];
  for (var i = 0; i < features.length && ids.length < 3; i++) {
    var id = features[i] && features[i].properties && features[i].properties.stationIdentifier;
    if (id) ids.push(id);
  }
  var results = await Promise.all(ids.map(function (id) {
    return tryGet('https://api.weather.gov/stations/' + id + '/observations/latest');
  }));
  for (var j = 0; j < results.length; j++) {
    var props = results[j] && results[j].properties;
    if (!props) continue;
    var temp = props.temperature;
    if (!temp || typeof temp.value !== 'number') continue;
    var wind = props.windSpeed;
    var rh = props.relativeHumidity;
    return {
      temp_f: cToF(temp.value),
      condition: props.textDescription || '',
      wind_mph: wind && typeof wind.value === 'number' ? kmhToMph(wind.value) : null,
      humidity: rh && typeof rh.value === 'number' ? Math.round(rh.value) : null,
      observed_at: props.timestamp || null
    };
  }
  return null;
}

async function run(input) {
  var props = (input && input.properties) || {};
  var trmnl = (input && input.trmnl) || {};
  var tz = props.timeZone || ((trmnl.user || {}).time_zone_iana) || 'UTC';

  var loc = props.relativeLocation && props.relativeLocation.properties;
  var location = loc ? (loc.city + ', ' + loc.state) : '';

  if (!props.forecast || !props.forecastHourly) {
    return { error: 'unavailable', location: location, current: null, hourly: [], tomorrow: null };
  }

  var settled = await Promise.all([
    tryGet(props.forecast),
    tryGet(props.forecastHourly),
    tryGet(props.observationStations)
  ]);
  var daily = settled[0];
  var hourlyDoc = settled[1];
  var stationsDoc = settled[2];

  var dailyPeriods = periodsOf(daily);
  var hourlyPeriods = periodsOf(hourlyDoc);
  var now = Date.now();

  // Next 12 hours: periods from the in-progress hour onward.
  var hourly = [];
  for (var i = 0; i < hourlyPeriods.length && hourly.length < 12; i++) {
    var hp = hourlyPeriods[i];
    var start = hp.startTime ? new Date(hp.startTime).getTime() : NaN;
    var end = hp.endTime ? new Date(hp.endTime).getTime() : NaN;
    // Keep the in-progress period (end still ahead); otherwise skip periods
    // that ended more than 30 minutes ago.
    var stale = !isNaN(end) ? end <= now : start < now - 30 * 60 * 1000;
    if (isNaN(start) || stale) continue;
    var cond = conditionOf(hp);
    hourly.push({
      time: hourLabel(hp.startTime, tz),
      temp_f: tempOf(hp),
      condition: cond,
      icon: iconKey(cond),
      precip: precipOf(hp),
      now: !isNaN(start) && !isNaN(end) && start <= now && now < end
    });
  }
  if (hourly.length === 0) {
    for (var k = 0; k < hourlyPeriods.length && k < 12; k++) {
      var fp = hourlyPeriods[k];
      var fcond = conditionOf(fp);
      hourly.push({
        time: hourLabel(fp.startTime, tz),
        temp_f: tempOf(fp),
        condition: fcond,
        icon: iconKey(fcond),
        precip: precipOf(fp),
        now: false
      });
    }
  }

  // Tomorrow's high (daytime period) and low (nighttime period) by local date.
  var tmrw = tomorrowYmd(tz);
  var dayP = null, nightP = null;
  for (var d = 0; d < dailyPeriods.length; d++) {
    var dp = dailyPeriods[d];
    if (dp.startTime && ymdInTz(dp.startTime, tz) !== tmrw) continue;
    if (dp.isDaytime === true || dp.isDaytime === 'true') { if (!dayP) dayP = dp; }
    else if (!nightP) nightP = dp;
  }
  var tomorrow = (dayP || nightP) ? {
    high_f: dayP ? tempOf(dayP) : null,
    low_f: nightP ? tempOf(nightP) : null,
    day_condition: dayP ? conditionOf(dayP) : '',
    night_condition: nightP ? conditionOf(nightP) : '',
    icon: iconKey(dayP ? conditionOf(dayP) : (nightP ? conditionOf(nightP) : ''))
  } : null;

  // Current conditions: latest station observation, else the hourly period
  // covering now (or the first upcoming one).
  var obs = await latestObservation(stationsDoc);
  var current = null;
  if (obs && obs.temp_f !== null) {
    if (!obs.condition) {
      var near = hourlyPeriods.filter(function (p) {
        return p.startTime && new Date(p.startTime).getTime() <= now;
      }).pop();
      obs.condition = near ? conditionOf(near) : (hourly[0] ? hourly[0].condition : '');
    }
    current = obs;
    current.source = 'obs';
    current.icon = iconKey(obs.condition);
  } else if (hourly.length > 0) {
    current = {
      temp_f: hourly[0].temp_f,
      condition: hourly[0].condition,
      icon: hourly[0].icon,
      wind_mph: null,
      humidity: null,
      observed_at: hourlyPeriods[0] && hourlyPeriods[0].startTime,
      source: 'forecast'
    };
  }

  var updated = obs && obs.observed_at ? obs.observed_at : new Date(now).toISOString();

  return {
    error: null,
    location: location,
    current: current,
    hourly: hourly,
    tomorrow: tomorrow,
    updated_at: updated,
    updated_label: stampLabel(updated, tz)
  };
}
