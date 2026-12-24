// TRMNL/LaraPaper transform: shapes the server's parsed iCal events into the
// fields the Liquid templates use. run(input) is the sandbox entry point.

var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

// One polling URL yields `ical`; several yield `IDX_n.ical`. Feed indexes stay
// positional so labels do not shift when one calendar has no events.
function collectFeeds(input) {
  var feeds = [];
  var feedCount = 0;
  function add(items, index) {
    if (Array.isArray(items) && items.length > 0) feeds.push({ index: index, items: items });
  }
  if (Array.isArray(input.ical)) {
    add(input.ical, 0);
    feedCount = 1;
  }
  var indexes = [];
  for (var key in input) {
    if (key.indexOf('IDX_') !== 0) continue;
    var index = Number(key.slice(4));
    if (isNaN(index)) continue;
    indexes.push(index);
    feedCount = Math.max(feedCount, index + 1);
  }
  indexes.sort(function (a, b) { return a - b; });
  for (var i = 0; i < indexes.length; i++) {
    var node = input['IDX_' + indexes[i]];
    if (node && typeof node === 'object') add(node.ical, indexes[i]);
  }
  return { feeds: feeds, feedCount: feedCount };
}

function run(input) {
  var trmnl = input.trmnl || {};
  var tz = ((trmnl.user || {}).time_zone_iana) || 'UTC';
  var customFields = ((trmnl.plugin_settings || {}).custom_fields_values) || {};
  var calendarNames = String(customFields.calendar_names || '').split(/[,\n]/);
  for (var n = 0; n < calendarNames.length; n++) {
    calendarNames[n] = calendarNames[n].replace(/^\s+|\s+$/g, '');
  }

  var events = [];
  var collected = collectFeeds(input);
  var showCalendar = collected.feedCount > 1;
  for (var f = 0; f < collected.feeds.length; f++) {
    var feed = collected.feeds[f];
    for (var i = 0; i < feed.items.length; i++) {
      var item = feed.items[i] || {};
      if (String(item.STATUS || '').toUpperCase() === 'CANCELLED') continue;
      var summary = item.SUMMARY || '(No title)';
      var startRaw = item.DTSTART || '';
      var endRaw = item.DTEND || '';
      var event;

      // Older iCal parsers omit all_day; those events arrive as midnight-to-midnight.
      if (item.all_day === true || item.all_day === 'true' || looksAllDay(startRaw, endRaw)) {
        var day = String(startRaw).slice(0, 10);
        event = {
          summary: summary, start: '', start_full: day, date_time: day,
          end: '', end_full: String(endRaw).slice(0, 10) || day,
          all_day: true, status: 'confirmed'
        };
      } else {
        var sDate = new Date(startRaw);
        if (isNaN(sDate.getTime())) continue;
        var s = localParts(sDate, tz);
        var eDate = endRaw ? new Date(endRaw) : sDate;
        var e = !isNaN(eDate.getTime()) ? localParts(eDate, tz) : s;
        event = {
          summary: summary,
          start: s.hm,
          start_full: s.iso,
          date_time: s.iso,
          end: e.hm,
          end_full: e.iso,
          all_day: false,
          status: 'confirmed'
        };
      }
      if (showCalendar) {
        var calendarName = calendarNames[feed.index] || '';
        event.calendar = calendarName !== '' ? calendarName : 'Calendar ' + (feed.index + 1);
      }
      events.push(event);
    }
  }

  events.sort(function (a, b) {
    return a.date_time < b.date_time ? -1 : a.date_time > b.date_time ? 1 : 0;
  });

  var todayIso = localParts(new Date(), tz).iso.slice(0, 10);
  var year = Number(todayIso.slice(0, 4));
  var month = Number(todayIso.slice(5, 7));
  var todayDay = Number(todayIso.slice(8, 10));

  // Sunday-first grid to match the SMTWTFS header.
  var daysInMonth = new Date(year, month, 0).getDate();
  var firstDow = new Date(year, month - 1, 1).getDay();
  var cells = [];
  for (var p = 0; p < firstDow; p++) cells.push({ text: '', today: false });
  for (var d = 1; d <= daysInMonth; d++) {
    cells.push({ text: String(d), today: d === todayDay });
  }
  while (cells.length % 7 !== 0) cells.push({ text: '', today: false });

  return {
    events: events,
    today: todayIso,
    month: { label: MONTHS[month - 1] + ' ' + year, cells: cells }
  };
}

// Wall-clock parts of `date` in timezone `tz`, plus its UTC offset in minutes.
function tzParts(date, tz) {
  var dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
  var parts = {};
  var list = dtf.formatToParts(date);
  for (var i = 0; i < list.length; i++) {
    if (list[i].type !== 'literal') parts[list[i].type] = list[i].value;
  }
  return parts;
}

function offsetMinutes(date, tz) {
  var p = tzParts(date, tz);
  var wallAsUTC = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day),
    Number(p.hour), Number(p.minute), Number(p.second));
  return Math.round((wallAsUTC - date.getTime()) / 60000);
}

// { iso: 'YYYY-MM-DDTHH:MM:SS+HH:MM', hm: 'H:MM AM' } in timezone `tz`.
function localParts(date, tz) {
  var p = tzParts(date, tz);
  var off = offsetMinutes(date, tz);
  var sign = off < 0 ? '-' : '+';
  var abs = Math.abs(off);
  var offStr = sign + pad(Math.floor(abs / 60)) + ':' + pad(abs % 60);
  var iso = p.year + '-' + p.month + '-' + p.day + 'T' +
    p.hour + ':' + p.minute + ':' + p.second + offStr;
  var h = Number(p.hour);
  var hm = (h % 12 || 12) + ':' + p.minute + (h < 12 ? ' AM' : ' PM');
  return { iso: iso, hm: hm };
}

function pad(n) {
  return (n < 10 ? '0' : '') + n;
}

// Date-only strings, or both ends at T00:00:00 on different dates.
function looksAllDay(startRaw, endRaw) {
  var s = String(startRaw || '');
  var e = String(endRaw || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return true;
  return /T00:00:00/.test(s) && /T00:00:00/.test(e) && s.slice(0, 10) !== e.slice(0, 10);
}
