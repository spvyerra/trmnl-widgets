// TRMNL/LaraPaper transform: IDX_0 is league standings and IDX_1..IDX_3 are
// scoreboard responses for yesterday, today, and tomorrow in the user's
// timezone. Output keys consumed by full.liquid: date_label, season_label,
// east, west, games, game_count, live_count, standings_error, games_error.

var STANDINGS_LIMIT = 10;

function run(input) {
  input = input || {};
  var trmnl = input.trmnl || {};
  var tz = ((trmnl.user || {}).time_zone_iana) || 'UTC';
  var now = new Date();
  var nowMs = now.getTime();
  var todayKey = dayKey(nowMs, tz);

  var standingsDoc = unwrap(input.IDX_0);
  var scoreboardDocs = [unwrap(input.IDX_1), unwrap(input.IDX_2), unwrap(input.IDX_3)];
  var standings = parseStandings(standingsDoc);
  var games = parseGames(scoreboardDocs, todayKey, tz);
  var liveCount = 0;
  for (var i = 0; i < games.length; i++) {
    if (games[i].status_kind === 'live') liveCount++;
  }

  return {
    date_label: dateLabel(nowMs, tz),
    season_label: seasonLabel(standingsDoc),
    east: standings.east,
    west: standings.west,
    games: games,
    game_count: games.length,
    live_count: liveCount,
    standings_error: standings.east.length + standings.west.length === 0,
    games_error: gamesError(scoreboardDocs)
  };
}

function unwrap(node) {
  if (!node || typeof node !== 'object') return {};
  if (node.data && typeof node.data === 'object' &&
      !node.events && !node.children && !node.leagues) {
    return node.data;
  }
  return node;
}

function arrayOf(value) {
  return Array.isArray(value) ? value : [];
}

function seasonLabel(doc) {
  var season = doc && doc.season;
  return season && season.displayName ? String(season.displayName) : '';
}

function parseStandings(doc) {
  var rows = { east: [], west: [], other: [] };
  var children = arrayOf(doc && doc.children);
  for (var i = 0; i < children.length; i++) {
    var child = children[i] || {};
    var conference = conferenceKey(child.name || child.abbreviation || child.displayName);
    var entries = standingEntries(child);
    for (var e = 0; e < entries.length; e++) {
      var row = standingFromEntry(entries[e] || {});
      if (!row) continue;
      if (row.seed_sort !== null && row.seed_sort > STANDINGS_LIMIT) continue;
      rows[conference].push(row);
    }
  }
  return {
    east: topStandingRows(rows.east),
    west: topStandingRows(rows.west)
  };
}

function standingEntries(child) {
  var standings = child.standings;
  if (Array.isArray(standings)) return standings;
  if (standings && Array.isArray(standings.entries)) return standings.entries;
  return [];
}

function conferenceKey(name) {
  name = String(name || '').toLowerCase();
  if (/east/.test(name)) return 'east';
  if (/west/.test(name)) return 'west';
  return 'other';
}

function standingFromEntry(entry) {
  entry = entry || {};
  var team = entry.team || {};
  var stats = statMap(entry.stats);
  var wins = statNumber(stats, ['wins']);
  var losses = statNumber(stats, ['losses']);
  var winPct = statNumber(stats, ['winpercent']);
  var pointDiff = statNumber(stats, ['pointdifferential', 'differential']);
  var seed = statNumber(stats, ['playoffseed', 'playoffSeed', 'seed', 'position']);
  var record = statDisplay(stats, ['overall', 'total']);
  if (!record && wins !== null && losses !== null) record = wins + '-' + losses;
  var abbreviation = String(team.abbreviation || team.name || 'TBD').toUpperCase();
  if (!abbreviation) return null;

  return {
    seed_sort: seed,
    wins_sort: wins,
    losses_sort: losses,
    win_pct_sort: winPct,
    point_diff_sort: pointDiff,
    seed: seed === null ? '' : String(Math.round(seed)),
    abbr: abbreviation,
    name: team.displayName || team.name || abbreviation,
    record: record,
    win_pct: statDisplay(stats, ['winpercent']),
    games_behind: statDisplay(stats, ['gamesbehind']),
    streak: statDisplay(stats, ['streak']),
    last_ten: statDisplay(stats, ['lasttengames'])
  };
}

function topStandingRows(rows) {
  rows.sort(compareStandings);
  var out = [];
  for (var i = 0; i < rows.length && i < STANDINGS_LIMIT; i++) {
    var row = rows[i];
    out.push({
      seed: row.seed_sort === null ? String(i + 1) : row.seed,
      abbr: row.abbr,
      name: row.name,
      record: row.record,
      win_pct: row.win_pct,
      games_behind: row.games_behind,
      streak: row.streak,
      last_ten: row.last_ten
    });
  }
  return out;
}

function compareStandings(a, b) {
  if (a.seed_sort !== null && b.seed_sort !== null && a.seed_sort !== b.seed_sort) {
    return a.seed_sort - b.seed_sort;
  }
  if (a.seed_sort !== null && b.seed_sort === null) return -1;
  if (a.seed_sort === null && b.seed_sort !== null) return 1;
  if (a.wins_sort !== null && b.wins_sort !== null && a.wins_sort !== b.wins_sort) {
    return b.wins_sort - a.wins_sort;
  }
  if (a.losses_sort !== null && b.losses_sort !== null && a.losses_sort !== b.losses_sort) {
    return a.losses_sort - b.losses_sort;
  }
  if (a.win_pct_sort !== null && b.win_pct_sort !== null && a.win_pct_sort !== b.win_pct_sort) {
    return b.win_pct_sort - a.win_pct_sort;
  }
  if (a.point_diff_sort !== null && b.point_diff_sort !== null && a.point_diff_sort !== b.point_diff_sort) {
    return b.point_diff_sort - a.point_diff_sort;
  }
  return String(a.name).localeCompare(String(b.name));
}

function parseGames(docs, todayKey, tz) {
  var events = [];
  var seen = {};
  for (var d = 0; d < docs.length; d++) {
    var docEvents = arrayOf(docs[d] && docs[d].events);
    for (var i = 0; i < docEvents.length; i++) {
      var event = docEvents[i] || {};
      var key = String(event.id || event.uid || '');
      if (key && seen[key]) continue;
      if (key) seen[key] = true;
      events.push(event);
    }
  }

  var games = [];
  for (var g = 0; g < events.length; g++) {
    var game = gameFromEvent(events[g], todayKey, tz);
    if (game) games.push(game);
  }
  games.sort(function (a, b) { return a.ms - b.ms; });

  var out = [];
  for (var j = 0; j < games.length; j++) {
    var item = games[j];
    out.push({
      id: item.id,
      time_label: item.time_label,
      matchup_label: item.matchup_label,
      score_label: item.score_label,
      headline: item.score_label || item.matchup_label,
      detail_label: item.detail_label,
      status_kind: item.status_kind,
      status_label: item.status_label
    });
  }
  return out;
}

function gameFromEvent(event, todayKey, tz) {
  event = event || {};
  var competition = arrayOf(event.competitions)[0];
  if (!competition) return null;
  var competitors = arrayOf(competition.competitors);
  var home = null;
  var away = null;
  for (var i = 0; i < competitors.length; i++) {
    var competitor = competitors[i] || {};
    var side = String(competitor.homeAway || '').toLowerCase();
    if (side === 'home' && !home) home = competitor;
    if (side === 'away' && !away) away = competitor;
  }
  if (!home || !away) return null;

  var ms = dateMs(competition.date || competition.startDate || event.date);
  if (isNaN(ms) || dayKey(ms, tz) !== todayKey) return null;

  var kind = statusKind(competition);
  var homeScore = kind === 'scheduled' || kind === 'other' ? null : scoreNumber(home.score);
  var awayScore = kind === 'scheduled' || kind === 'other' ? null : scoreNumber(away.score);
  var homeTeam = teamLabel(home.team || {});
  var awayTeam = teamLabel(away.team || {});
  var matchup = homeTeam.abbr + ' vs ' + awayTeam.abbr;
  var score = homeScore !== null && awayScore !== null
    ? homeTeam.abbr + ' ' + homeScore + ' - ' + awayTeam.abbr + ' ' + awayScore
    : '';
  var status = statusLabel(competition, kind);
  var time = timeLabel(ms, tz);
  var detail = kind === 'scheduled' || kind === 'other'
    ? status
    : joinLabel([matchup, status]);

  return {
    id: String(event.id || competition.id || event.uid || competition.uid || ''),
    ms: ms,
    time_label: time,
    matchup_label: matchup,
    score_label: score,
    detail_label: detail,
    status_kind: kind,
    status_label: status
  };
}

function teamLabel(team) {
  team = team || {};
  var abbr = String(team.abbreviation || team.name || 'TBD').toUpperCase();
  return { abbr: abbr || 'TBD' };
}

function joinLabel(parts) {
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    if (parts[i]) out.push(parts[i]);
  }
  return out.join(' - ');
}

function statusKind(competition) {
  var status = (competition.status && competition.status.type) || {};
  var state = String(status.state || '').toLowerCase();
  var name = String(status.name || '').toUpperCase();
  if (state === 'in' || /IN_PROGRESS|HALFTIME/.test(name)) return 'live';
  if (state === 'post' || status.completed === true || /STATUS_FINAL/.test(name)) return 'final';
  if (state === 'pre' || name === 'STATUS_SCHEDULED' || name === 'STATUS_DELAYED') return 'scheduled';
  return 'other';
}

function statusLabel(competition, kind) {
  var status = (competition.status && competition.status.type) || {};
  var name = String(status.name || '').toUpperCase();
  if (kind === 'scheduled') return /DELAYED|POSTPONED/.test(name) ? 'Delayed' : 'Scheduled';
  if (kind === 'live') {
    if (/HALFTIME/.test(name)) return 'Halftime';
    var period = Number(competition.status && competition.status.period);
    var clock = (competition.status && (competition.status.displayClock || competition.status.clock)) || '';
    if (period && clock !== '') return periodLabel(period) + ' ' + clock;
  }
  var label = status.shortDetail || status.detail || '';
  if (label) return String(label);
  if (kind === 'live') return 'Live';
  if (kind === 'final') return 'Final';
  return 'Game';
}

function periodLabel(period) {
  if (period <= 4) return 'Q' + period;
  if (period === 5) return 'OT';
  return 'OT' + (period - 4);
}

function statMap(stats) {
  var map = {};
  stats = arrayOf(stats);
  for (var i = 0; i < stats.length; i++) {
    var stat = stats[i] || {};
    var keys = [stat.type, stat.name, stat.abbreviation];
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      if (!key) continue;
      key = String(key).toLowerCase();
      if (map[key] === undefined) map[key] = stat;
    }
  }
  return map;
}

function statFor(stats, names) {
  for (var i = 0; i < names.length; i++) {
    var key = String(names[i]).toLowerCase();
    if (stats[key]) return stats[key];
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

function scoreNumber(score) {
  if (score === null || score === undefined) return null;
  if (typeof score === 'object') {
    if (score.displayValue !== null && score.displayValue !== undefined) score = score.displayValue;
    else if (score.value !== null && score.value !== undefined) score = score.value;
    else return null;
  }
  var number = Number(score);
  return isNaN(number) ? null : number;
}

function gamesError(docs) {
  var valid = 0;
  for (var i = 0; i < docs.length; i++) {
    if (docs[i] && Array.isArray(docs[i].events)) valid++;
  }
  return valid === 0;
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
