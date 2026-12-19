// TRMNL/LaraPaper transform: IDX_0 is the team's regular-season schedule and
// IDX_1 is league standings. During the Apr-Sep window it also fetches the
// current postseason schedule so playoff scores stay on screen. Output keys
// consumed by full.liquid: team, standing, live_game, recent_games,
// upcoming_games, season_label, updated_label, schedule_error,
// standings_error, postseason_error.

var API = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/';
var HEADERS = {
  'User-Agent': 'trmnl-widgets nba-team',
  'Accept': 'application/json'
};
var FETCH_TIMEOUT_MS = 4000;
var RECENT_LIMIT = 5;
var UPCOMING_LIMIT = 5;
var STALE_SCHEDULE_MS = 30 * 60 * 1000;

async function run(input) {
  input = input || {};
  var trmnl = input.trmnl || {};
  var tz = ((trmnl.user || {}).time_zone_iana) || 'UTC';
  var customFields = ((trmnl.plugin_settings || {}).custom_fields_values) || {};
  var now = new Date();
  var nowMs = now.getTime();

  var scheduleDoc = unwrap(input.IDX_0);
  var standingsDoc = unwrap(input.IDX_1);
  var preferredAbbr = String(customFields.team || '').toUpperCase();
  var team = normalizeTeam(scheduleDoc.team, standingsDoc, preferredAbbr);
  var seasonLabel = (scheduleDoc.season && scheduleDoc.season.displayName) || '';

  var events = arrayOf(scheduleDoc.events);
  var postseasonError = false;
  if (team.id && inPostseasonWindow(now, tz)) {
    var postseason = await fetchJson(
      API + team.id + '/schedule?season=' + espnSeasonYear(now, tz) + '&seasontype=3'
    );
    if (postseason && Array.isArray(postseason.events)) {
      events = mergeEvents(events, postseason.events);
    } else {
      postseasonError = true;
    }
  }

  var games = parseGames(events, team, tz, nowMs);
  var standing = findStanding(standingsDoc, team);
  var scheduleError = !(scheduleDoc && (scheduleDoc.team || Array.isArray(scheduleDoc.events)));

  return {
    team: team,
    standing: standing,
    live_game: games.live,
    recent_games: games.recent,
    upcoming_games: games.upcoming,
    season_label: seasonLabel,
    updated_label: stampLabel(scheduleDoc.timestamp, tz),
    schedule_error: scheduleError,
    standings_error: standing === null,
    postseason_error: postseasonError
  };
}

function unwrap(node) {
  if (!node || typeof node !== 'object') return {};
  if (node.data && typeof node.data === 'object' &&
      !node.team && !node.events && !node.children && !node.sports) {
    return node.data;
  }
  return node;
}

function arrayOf(value) {
  return Array.isArray(value) ? value : [];
}

function normalizeTeam(scheduleTeam, standingsDoc, preferredAbbr) {
  if (scheduleTeam && typeof scheduleTeam === 'object') {
    return {
      id: String(scheduleTeam.id || ''),
      abbreviation: String(scheduleTeam.abbreviation || preferredAbbr || '').toUpperCase(),
      name: scheduleTeam.displayName || scheduleTeam.name || preferredAbbr || 'NBA team',
      color: scheduleTeam.color || '',
      alternate_color: scheduleTeam.alternateColor || ''
    };
  }
  var found = findStandingTeam(standingsDoc, preferredAbbr);
  if (found) return found;
  return {
    id: '',
    abbreviation: preferredAbbr,
    name: preferredAbbr || 'NBA team',
    color: '',
    alternate_color: ''
  };
}

function findStandingTeam(doc, abbreviation) {
  var found = null;
  eachStandingEntry(doc, function (row) {
    if (found) return;
    var team = row.entry.team || {};
    if (String(team.abbreviation || '').toUpperCase() === abbreviation) {
      found = {
        id: String(team.id || ''),
        abbreviation: String(team.abbreviation || abbreviation).toUpperCase(),
        name: team.displayName || team.name || abbreviation,
        color: '',
        alternate_color: ''
      };
    }
  });
  return found;
}

function inPostseasonWindow(date, tz) {
  var month = Number(partsInTz(date, tz).month);
  return month >= 4 && month <= 9;
}

// ESPN's season year is the calendar year the season ends: 2026-27 is 2027.
function espnSeasonYear(date, tz) {
  var parts = partsInTz(date, tz);
  var year = Number(parts.year);
  var month = Number(parts.month);
  return month >= 10 ? year + 1 : year;
}

async function fetchJson(url) {
  try {
    var response = await fetch(url, {
      headers: HEADERS,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    });
    if (!response.ok) return null;
    return await response.json();
  } catch (e) {
    return null;
  }
}

function mergeEvents(base, extra) {
  var seen = {};
  var merged = [];
  var all = arrayOf(base).concat(arrayOf(extra));
  for (var i = 0; i < all.length; i++) {
    var event = all[i] || {};
    var key = String(event.id || event.uid || i);
    if (seen[key]) continue;
    seen[key] = true;
    merged.push(event);
  }
  return merged;
}

function parseGames(events, team, tz, nowMs) {
  var games = [];
  var todayKey = dayKey(nowMs, tz);
  for (var i = 0; i < events.length; i++) {
    var game = gameFromEvent(events[i], team, tz, todayKey);
    if (game) games.push(game);
  }
  games.sort(function (a, b) { return a.ms - b.ms; });

  var live = null;
  var finals = [];
  var upcoming = [];
  for (var g = 0; g < games.length; g++) {
    var game = games[g];
    if (game.status_kind === 'live' && !live) live = game;
    if (game.status_kind === 'final' && game.team_score !== null && game.opponent_score !== null) {
      finals.push(game);
    }
    if (game.status_kind === 'scheduled' && game.ms >= nowMs - STALE_SCHEDULE_MS) {
      upcoming.push(game);
    }
  }
  finals.sort(function (a, b) { return b.ms - a.ms; });
  return {
    live: live,
    recent: finals.slice(0, RECENT_LIMIT),
    upcoming: upcoming.slice(0, UPCOMING_LIMIT)
  };
}

function gameFromEvent(event, team, tz, todayKey) {
  event = event || {};
  var competition = arrayOf(event.competitions)[0];
  if (!competition) return null;
  var followed = findCompetitor(competition.competitors, team);
  if (!followed) return null;
  var opponent = opponentCompetitor(competition.competitors, followed);
  if (!opponent) return null;

  var ms = dateMs(competition.date || event.date);
  if (isNaN(ms)) return null;

  var kind = statusKind(competition);
  var teamScore = kind === 'scheduled' || kind === 'other' ? null : scoreText(followed.score);
  var opponentScore = kind === 'scheduled' || kind === 'other' ? null : scoreText(opponent.score);
  var opponentTeam = opponent.team || {};
  var opponentAbbr = String(opponentTeam.abbreviation || opponentTeam.name || 'TBD').toUpperCase();
  var isHome = String(followed.homeAway || '').toLowerCase() === 'home';
  var round = roundLabel(competition);

  return {
    id: String(event.id || competition.id || ''),
    ms: ms,
    date_label: dateLabel(ms, tz),
    time_label: timeLabel(ms, tz),
    day_key: dayKey(ms, tz),
    is_today: dayKey(ms, tz) === todayKey,
    opponent_abbr: opponentAbbr,
    opponent_name: opponentTeam.displayName || opponentTeam.name || opponentAbbr,
    opponent_label: (isHome ? 'vs ' : '@ ') + opponentAbbr,
    is_home: isHome,
    status_kind: kind,
    status_label: statusLabel(competition, kind),
    team_score: teamScore,
    opponent_score: opponentScore,
    score_label: scoreLabel(teamScore, opponentScore, kind),
    result: resultLabel(teamScore, opponentScore, kind),
    result_detail: resultDetail(teamScore, opponentScore, kind),
    round_label: round
  };
}

function findCompetitor(competitors, team) {
  competitors = arrayOf(competitors);
  for (var i = 0; i < competitors.length; i++) {
    var competitor = competitors[i] || {};
    var apiTeam = competitor.team || {};
    if (team.id && String(apiTeam.id || '') === String(team.id)) return competitor;
    if (team.abbreviation && String(apiTeam.abbreviation || '').toUpperCase() === team.abbreviation) {
      return competitor;
    }
  }
  return null;
}

function opponentCompetitor(competitors, followed) {
  competitors = arrayOf(competitors);
  for (var i = 0; i < competitors.length; i++) {
    if (competitors[i] !== followed) return competitors[i];
  }
  return null;
}

function roundLabel(competition) {
  var text = competition.type && competition.type.text ? String(competition.type.text) : '';
  return /standard|regular season/i.test(text) ? '' : text;
}

function statusKind(competition) {
  var status = (competition.status && competition.status.type) || {};
  var state = String(status.state || '').toLowerCase();
  var name = String(status.name || '').toUpperCase();
  if (state === 'in' || /IN_PROGRESS|HALFTIME/.test(name)) return 'live';
  if (state === 'post' || status.completed === true || name === 'STATUS_FINAL' || name === 'STATUS_FINAL_OT') {
    return 'final';
  }
  if (state === 'pre' || name === 'STATUS_SCHEDULED' || name === 'STATUS_DELAYED') return 'scheduled';
  return 'other';
}

function statusLabel(competition, kind) {
  var status = (competition.status && competition.status.type) || {};
  var name = String(status.name || '').toUpperCase();
  if (kind === 'scheduled') return /DELAYED|POSTPONED/.test(name) ? 'Delayed' : 'Scheduled';
  var label = status.shortDetail || status.detail || '';
  if (label) return String(label);
  if (kind === 'live') return 'Live';
  if (kind === 'final') return 'Final';
  return 'Game';
}

function scoreText(score) {
  if (score === null || score === undefined) return null;
  if (typeof score === 'object') {
    if (score.displayValue !== null && score.displayValue !== undefined) return String(score.displayValue);
    if (score.value !== null && score.value !== undefined) return String(score.value);
    return null;
  }
  var number = Number(score);
  if (!isNaN(number)) return String(Math.round(number));
  return String(score);
}

function numericScore(value) {
  var number = Number(value);
  return isNaN(number) ? null : number;
}

function scoreLabel(teamScore, opponentScore, kind) {
  if (teamScore !== null && opponentScore !== null) return teamScore + '-' + opponentScore;
  return kind === 'live' ? statusLabel({ status: { type: { shortDetail: 'Live' } } }, 'live') : '';
}

function resultLabel(teamScore, opponentScore, kind) {
  if (kind !== 'final' || teamScore === null || opponentScore === null) return '';
  var team = numericScore(teamScore);
  var opponent = numericScore(opponentScore);
  if (team === null || opponent === null) return '';
  if (team > opponent) return 'W';
  if (team < opponent) return 'L';
  return 'T';
}

function resultDetail(teamScore, opponentScore, kind) {
  var result = resultLabel(teamScore, opponentScore, kind);
  if (!result || result === 'T') return '';
  var diff = Math.abs(numericScore(teamScore) - numericScore(opponentScore));
  return result + ' by ' + diff;
}

function findStanding(doc, team) {
  var found = null;
  eachStandingEntry(doc, function (row) {
    if (found) return;
    if (teamMatches(row.entry.team || {}, team)) found = standingFromRow(row);
  });
  return found;
}

function eachStandingEntry(doc, callback) {
  var children = arrayOf(doc && doc.children);
  for (var i = 0; i < children.length; i++) {
    var child = children[i] || {};
    var standing = child.standings || {};
    var entries = arrayOf(standing.entries);
    for (var e = 0; e < entries.length; e++) {
      callback({
        conference: shortConference(child.name),
        entry: entries[e] || {},
        stats: statMap(entries[e] && entries[e].stats)
      });
    }
  }
}

function teamMatches(apiTeam, team) {
  if (team.id && String(apiTeam.id || '') === String(team.id)) return true;
  return !!(team.abbreviation && String(apiTeam.abbreviation || '').toUpperCase() === team.abbreviation);
}

function statMap(stats) {
  var map = {};
  stats = arrayOf(stats);
  for (var i = 0; i < stats.length; i++) {
    var stat = stats[i] || {};
    var keys = [stat.type, stat.name, stat.abbreviation];
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      if (key && map[key] === undefined) map[key] = stat;
    }
  }
  return map;
}

function statFor(stats, names) {
  for (var i = 0; i < names.length; i++) {
    if (stats[names[i]]) return stats[names[i]];
  }
  return null;
}

function statDisplay(stats, names) {
  var stat = statFor(stats, names);
  if (!stat) return '';
  return String(stat.displayValue || stat.summary || stat.value || '');
}

function statNumber(stats, names) {
  var stat = statFor(stats, names);
  if (!stat) return null;
  var value = stat.value !== null && stat.value !== undefined ? stat.value : stat.displayValue;
  var number = Number(value);
  return isNaN(number) ? null : number;
}

function standingFromRow(row) {
  var stats = row.stats;
  var wins = statNumber(stats, ['wins']);
  var losses = statNumber(stats, ['losses']);
  var record = statDisplay(stats, ['overall', 'total']);
  if (!record && wins !== null && losses !== null) record = wins + '-' + losses;
  return {
    conference: row.conference,
    record: record,
    wins: wins,
    losses: losses,
    win_pct: statDisplay(stats, ['winpercent']),
    games_behind: statDisplay(stats, ['gamesbehind']),
    streak: statDisplay(stats, ['streak']),
    ppg_for: statDisplay(stats, ['avgpointsfor']),
    ppg_against: statDisplay(stats, ['avgpointsagainst']),
    projected_seed: statDisplay(stats, ['playoffseed']),
    last_ten: statDisplay(stats, ['lasttengames'])
  };
}

function shortConference(name) {
  name = String(name || '');
  if (/eastern/i.test(name)) return 'East';
  if (/western/i.test(name)) return 'West';
  return name;
}

function dateMs(value) {
  var ms = Date.parse(value);
  return isNaN(ms) ? NaN : ms;
}

function partsInTz(date, tz) {
  var formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    });
  } catch (e) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    });
  }
  var parts = {};
  var list = formatter.formatToParts(date);
  for (var i = 0; i < list.length; i++) {
    if (list[i].type !== 'literal') parts[list[i].type] = list[i].value;
  }
  return parts;
}

function dayKey(ms, tz) {
  var parts = partsInTz(new Date(ms), tz);
  return parts.year + '-' + parts.month + '-' + parts.day;
}

function dateLabel(ms, tz) {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: tz, weekday: 'short', month: 'short', day: 'numeric'
    }).format(new Date(ms));
  } catch (e) { return ''; }
}

function timeLabel(ms, tz) {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true
    }).format(new Date(ms));
  } catch (e) { return ''; }
}

function stampLabel(value, tz) {
  if (!value) return '';
  var ms = dateMs(value);
  if (isNaN(ms)) return '';
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: tz, weekday: 'short', month: 'short', day: 'numeric',
      hour: 'numeric', minute: '2-digit', hour12: true
    }).format(new Date(ms));
  } catch (e) { return ''; }
}
