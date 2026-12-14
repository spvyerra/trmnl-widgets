// TRMNL/LaraPaper transform: polls provide projects (IDX_0) and habits (IDX_1).
// This fetches the POST-only task filter and today's habit check-ins, then
// returns the small shape the Liquid templates consume.

var API = 'https://api.ticktick.com/open/v1';
var DEADLINE_MS = 4300;
var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var WKST = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

async function run(input) {
  input = input || {};
  var trmnl = input.trmnl || {};
  var user = trmnl.user || {};
  var pluginSettings = trmnl.plugin_settings || {};
  var customFields = pluginSettings.custom_fields_values || {};
  var token = customFields.api_token || '';
  var tz = user.time_zone_iana || 'UTC';
  var now = new Date();
  var today = localDateParts(now, tz);

  var projects = collection(input, 'IDX_0');
  var habits = collection(input, 'IDX_1');
  var projectNames = {};
  for (var i = 0; i < projects.length; i++) {
    var project = projects[i] || {};
    if (project.id) projectNames[project.id] = project.name || '';
  }

  var dueHabits = [];
  for (var h = 0; h < habits.length; h++) {
    var habit = habits[h] || {};
    if (!activeHabit(habit) || !habitIsDue(habit, today, tz)) continue;
    var week = habitWeekInfo(habit);
    dueHabits.push({
      id: habit.id,
      name: habit.name || 'Habit',
      sortOrder: numberOr(habit.sortOrder, 0),
      goal: habit.goal,
      unit: habit.unit || '',
      times: week.times,
      wkst: week.wkst
    });
  }
  dueHabits.sort(function (a, b) {
    return a.sortOrder - b.sortOrder || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  });

  if (!token) {
    return emptyResult(today, true, false, false);
  }

  var deadline = Date.now() + DEADLINE_MS;
  var checkinFrom = today.stamp;
  for (var w = 0; w < dueHabits.length; w++) {
    if (dueHabits[w].times > 0) {
      var weekStart = weekStartParts(today, dueHabits[w].wkst).stamp;
      if (weekStart < checkinFrom) checkinFrom = weekStart;
    }
  }
  var results = await Promise.all([
    fetchTasks(token, deadline),
    dueHabits.length ? fetchCheckins(token, dueHabits, checkinFrom, today.stamp, deadline)
      : Promise.resolve({ ok: true, status: 200, data: [] })
  ]);
  var tasksResult = results[0];
  var checkinsResult = results[1];

  var tasks = Array.isArray(tasksResult.data) ? tasksResult.data : [];
  var overdue = [];
  var todayTasks = [];
  for (var t = 0; t < tasks.length; t++) {
    var task = tasks[t] || {};
    if (Number(task.status) !== 0 || !task.dueDate) continue;
    var dueKey = taskDayKey(task, tz);
    if (!dueKey) continue;
    var row = taskRow(task, dueKey, projectNames, today, tz);
    if (dueKey < today.key) overdue.push(row);
    else if (dueKey === today.key) todayTasks.push(row);
  }
  overdue.sort(compareTasks);
  todayTasks.sort(compareTasks);

  var checkinEntries = checkinEntriesMap(checkinsResult.data);
  var habitsPending = [];
  var habitsDone = [];
  for (var d = 0; d < dueHabits.length; d++) {
    var due = dueHabits[d];
    var entries = checkinEntries[due.id] || [];
    var checkin = null;
    var doneBeforeToday = 0;
    for (var c = 0; c < entries.length; c++) {
      var entryStamp = stampKey(entries[c].stamp);
      if (entryStamp === today.stamp) checkin = entries[c];
      else if (entryStamp >= checkinFrom && entryStamp < today.stamp && checkinDone(entries[c], due)) {
        doneBeforeToday++;
      }
    }
    var todayDone = checkinDone(checkin, due);
    if (due.times > 0 && doneBeforeToday >= due.times && !todayDone) continue;
    var row = habitRow(due, checkin, todayDone);
    if (todayDone) habitsDone.push(row);
    else habitsPending.push(row);
  }

  return {
    today_label: weekdayName(today) + ', ' + MONTHS[today.month - 1] + ' ' + today.day,
    today_key: today.key,
    overdue_tasks: overdue,
    today_tasks: todayTasks,
    habits_pending: habitsPending,
    habits_done: habitsDone,
    overdue_count: overdue.length,
    today_count: todayTasks.length,
    task_count: overdue.length + todayTasks.length,
    habits_left_count: habitsPending.length,
    habits_done_count: habitsDone.length,
    config_error: false,
    tasks_error: !tasksResult.ok,
    habits_error: !checkinsResult.ok
  };
}

function emptyResult(today, configError, tasksError, habitsError) {
  return {
    today_label: weekdayName(today) + ', ' + MONTHS[today.month - 1] + ' ' + today.day,
    today_key: today.key,
    overdue_tasks: [],
    today_tasks: [],
    habits_pending: [],
    habits_done: [],
    overdue_count: 0,
    today_count: 0,
    task_count: 0,
    habits_left_count: 0,
    habits_done_count: 0,
    config_error: configError,
    tasks_error: tasksError,
    habits_error: habitsError
  };
}

function collection(input, key) {
  var node = input[key];
  if (Array.isArray(node)) return node;
  if (node && Array.isArray(node.data)) return node.data;
  return [];
}

async function fetchTasks(token, deadline) {
  return fetchJson(API + '/task/filter', {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + token,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      status: [0],
      startDate: '2020-01-01T00:00:00+0000',
      endDate: '2030-01-01T00:00:00+0000'
    })
  }, remaining(deadline));
}

async function fetchCheckins(token, habits, fromStamp, toStamp, deadline) {
  var ids = [];
  for (var i = 0; i < habits.length; i++) {
    if (habits[i].id) ids.push(encodeURIComponent(habits[i].id));
  }
  if (!ids.length) return { ok: true, status: 200, data: [] };
  return fetchJson(API + '/habit/checkins?habitIds=' + ids.join(',') +
    '&from=' + fromStamp + '&to=' + toStamp, {
      headers: { 'Authorization': 'Bearer ' + token }
    }, remaining(deadline));
}

async function fetchJson(url, options, timeoutMs) {
  try {
    var response = await fetch(url, Object.assign({}, options, {
      signal: AbortSignal.timeout(timeoutMs)
    }));
    var text = await response.text();
    var data = null;
    try { data = JSON.parse(text); } catch (e) { data = null; }
    return { ok: response.ok, status: response.status, data: data };
  } catch (e) {
    return { ok: false, status: 0, data: null };
  }
}

function remaining(deadline) {
  return Math.max(250, deadline - Date.now());
}

function taskRow(task, dueKey, projectNames, today, tz) {
  var dueDate = new Date(task.dueDate);
  var dueParts = isNaN(dueDate.getTime()) ? null : localDateParts(dueDate, tz);
  var allDay = task.isAllDay === true || task.isAllDay === 'true';
  var timeLabel = allDay ? 'All day' : dueParts ? formatTime(dueParts) : '';
  var dateLabel = '';
  if (dueKey < today.key && dueParts) {
    dateLabel = MONTHS_SHORT[dueParts.month - 1] + ' ' + dueParts.day;
    if (dueParts.year !== today.year) dateLabel += ', ' + dueParts.year;
  }
  return {
    title: task.title || '(Untitled)',
    project: projectNames[task.projectId] || '',
    time_label: timeLabel,
    date_label: dateLabel,
    sort_time: isNaN(dueDate.getTime()) ? 0 : dueDate.getTime(),
    sort_title: task.title || ''
  };
}

function compareTasks(a, b) {
  return a.sort_time - b.sort_time || (a.sort_title < b.sort_title ? -1 : a.sort_title > b.sort_title ? 1 : 0);
}

function taskDayKey(task, tz) {
  var raw = String(task.dueDate || '');
  if (task.isAllDay === true || task.isAllDay === 'true') {
    var match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) return match[1];
  }
  var date = new Date(raw);
  if (isNaN(date.getTime())) return '';
  return localDateParts(date, tz).key;
}

function checkinEntriesMap(data) {
  var map = {};
  var groups = Array.isArray(data) ? data : [];
  for (var i = 0; i < groups.length; i++) {
    var group = groups[i] || {};
    var entries = Array.isArray(group.checkins) ? group.checkins : [];
    if (!group.habitId) continue;
    map[group.habitId] = entries;
  }
  return map;
}

function stampKey(value) {
  var stamp = String(value || '');
  if (/^\d{8}$/.test(stamp)) return stamp;
  var match = stamp.match(/(\d{4})-(\d{2})-(\d{2})/);
  return match ? match[1] + match[2] + match[3] : stamp;
}

function checkinDone(entry, habit) {
  if (!entry) return false;
  var goal = entry.goal !== undefined && entry.goal !== null ? numberOr(entry.goal, 1)
    : numberOr(habit.goal, 1);
  return Number(entry.status) === 2 || numberOr(entry.value, 0) >= goal;
}

function habitRow(habit, entry, done) {
  var goal = entry && entry.goal !== undefined && entry.goal !== null ? numberOr(entry.goal, 1)
    : numberOr(habit.goal, 1);
  var value = entry ? numberOr(entry.value, 0) : 0;
  var detail = '';
  if (habit.times > 0) {
    detail = habit.times + 'x/week';
  } else if (goal !== 1 || habit.unit) {
    detail = formatNumber(value) + '/' + formatNumber(goal) + (habit.unit ? ' ' + habit.unit : '');
  }
  return {
    name: habit.name,
    detail: detail,
    done: done
  };
}

function activeHabit(habit) {
  if (!(habit.status === undefined || habit.status === null || Number(habit.status) === 0)) return false;
  var archived = Date.parse(habit.archivedTime || '');
  if (isNaN(archived)) return true;
  var modified = Date.parse(habit.modifiedTime || '');
  return !isNaN(modified) && modified > archived;
}

function habitWeekInfo(habit) {
  var info = { times: 0, wkst: 1 };
  var rule = parseRule(String(habit.repeatRule || '').trim());
  if (!rule || rule.type !== 'rrule' || rule.fields.FREQ !== 'WEEKLY') return info;
  info.times = Math.max(0, parseInt(rule.fields.TT_TIMES || '0', 10) || 0);
  info.wkst = WKST[rule.fields.WKST] !== undefined ? WKST[rule.fields.WKST] : 1;
  return info;
}

function habitIsDue(habit, today, tz) {
  var exDates = habit.exDates || [];
  for (var i = 0; i < exDates.length; i++) {
    if (exDateKey(exDates[i]) === today.key) return false;
  }

  var ruleText = String(habit.repeatRule || '').trim();
  if (!ruleText) return true;
  var rule = parseRule(ruleText);
  if (!rule) return false;
  if (rule.type === 'erule') return byDateIncludes(rule.fields.BYDATE, today.stamp);

  var fields = rule.fields;
  var freq = fields.FREQ;
  var interval = Math.max(1, parseInt(fields.INTERVAL || '1', 10) || 1);
  var anchor = anchorParts(habit, tz);

  if (freq === 'DAILY') {
    if (fields.TT_SKIP === 'WEEKEND' && (today.weekday === 0 || today.weekday === 6)) return false;
    if (fields.BYDAY && !byDayIncludes(fields.BYDAY, today.weekday)) return false;
    if (!anchor) return interval === 1;
    return intervalElapsed(today.dayNumber - anchorDay(anchor), interval);
  }

  if (freq === 'WEEKLY') {
    if (fields.TT_TIMES) return true;
    if (fields.BYDAY) {
      if (!byDayIncludes(fields.BYDAY, today.weekday)) return false;
    } else if (anchor) {
      if (anchorWeekday(anchor) !== today.weekday) return false;
    } else {
      return false;
    }
    if (!anchor) return interval === 1;
    var wkst = WKST[fields.WKST] !== undefined ? WKST[fields.WKST] : 1;
    return intervalElapsed(weekIndex(today, wkst) - weekIndex(anchor, wkst), interval);
  }

  if (freq === 'MONTHLY') {
    if (!monthlyDayMatches(fields, today, anchor)) return false;
    if (!anchor) return interval === 1;
    var monthDiff = (today.year - anchor.year) * 12 + (today.month - anchor.month);
    return monthDiff >= 0 && monthDiff % interval === 0;
  }

  if (freq === 'YEARLY') {
    var byMonth = fields.BYMONTH ? fields.BYMONTH.split(',') : null;
    if (byMonth && byMonth.indexOf(String(today.month)) === -1) return false;
    var month = byMonth ? Number(byMonth[0]) : (anchor ? anchor.month : today.month);
    if (today.month !== month) return false;
    if (!monthlyDayMatches(fields, today, anchor)) return false;
    if (!anchor) return interval === 1;
    var yearDiff = today.year - anchor.year;
    return yearDiff >= 0 && yearDiff % interval === 0;
  }

  return false;
}

function parseRule(text) {
  var body = text;
  var type = 'rrule';
  if (text.indexOf('RRULE:') === 0) body = text.slice(6);
  else if (text.indexOf('ERULE:') === 0) {
    type = 'erule';
    body = text.slice(6);
  } else if (text.indexOf('FREQ=') !== 0) {
    return null;
  }
  return { type: type, fields: parseFields(body) };
}

function parseFields(body) {
  var fields = {};
  var parts = String(body || '').split(';');
  for (var i = 0; i < parts.length; i++) {
    var pair = parts[i].split('=');
    if (pair.length === 2) fields[pair[0].trim()] = pair[1].trim();
  }
  return fields;
}

function byDateIncludes(value, stamp) {
  var dates = String(value || '').split(',');
  for (var i = 0; i < dates.length; i++) {
    if (stampKey(dates[i]) === stamp) return true;
  }
  return false;
}

function exDateKey(value) {
  var stamp = stampKey(value);
  if (/^\d{8}$/.test(stamp)) {
    return stamp.slice(0, 4) + '-' + stamp.slice(4, 6) + '-' + stamp.slice(6, 8);
  }
  return stamp.slice(0, 10);
}

function anchorParts(habit, tz) {
  if (habit.createdTime) {
    var created = new Date(habit.createdTime);
    if (!isNaN(created.getTime())) return localDateParts(created, tz);
  }
  var target = habit.targetStartDate;
  if (target) {
    var digits = String(target);
    if (/^\d{8}$/.test(digits)) {
      return partsFromYMD(Number(digits.slice(0, 4)), Number(digits.slice(4, 6)), Number(digits.slice(6, 8)));
    }
  }
  return null;
}

function partsFromYMD(year, month, day) {
  var dayNumber = Date.UTC(year, month - 1, day) / 86400000;
  return {
    year: year,
    month: month,
    day: day,
    key: year + '-' + pad(month) + '-' + pad(day),
    stamp: String(year) + pad(month) + pad(day),
    dayNumber: dayNumber,
    weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
    hour: 0,
    minute: 0
  };
}

function partsFromDayNumber(dayNumber) {
  var date = new Date(dayNumber * 86400000);
  return partsFromYMD(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

function weekStartParts(today, wkst) {
  var start = today.dayNumber - ((today.weekday - wkst + 7) % 7);
  return partsFromDayNumber(start);
}

function anchorDay(anchor) {
  return anchor ? anchor.dayNumber : 0;
}

function anchorWeekday(anchor) {
  return anchor ? anchor.weekday : null;
}

function intervalElapsed(diff, interval) {
  return diff >= 0 && diff % interval === 0;
}

function byDayIncludes(value, weekday) {
  var days = String(value || '').split(',');
  for (var i = 0; i < days.length; i++) {
    var token = days[i].trim().replace(/^[+-]?\d+/, '');
    if (WKST[token] === weekday) return true;
  }
  return false;
}

function monthlyDayMatches(fields, today, anchor) {
  var byMonthDay = fields.BYMONTHDAY;
  if (byMonthDay) {
    if (fields.TT_WORKDAY === '1' && byMonthDay === '1') return today.day === firstWeekday(today.year, today.month);
    if (fields.TT_WORKDAY === '-1' && byMonthDay === '-1') return today.day === lastWeekday(today.year, today.month);
    var wanted = byMonthDay.split(',');
    for (var i = 0; i < wanted.length; i++) {
      var n = parseInt(wanted[i], 10);
      if (!n) continue;
      if (n > 0 && today.day === n) return true;
      if (n < 0 && today.day === daysInMonth(today.year, today.month) + 1 + n) return true;
    }
    return false;
  }

  var byDay = fields.BYDAY;
  if (byDay) {
    var tokens = byDay.split(',');
    for (var j = 0; j < tokens.length; j++) {
      if (monthlyWeekdayMatches(tokens[j], today)) return true;
    }
    return false;
  }

  return anchor ? today.day === anchor.day : true;
}

function monthlyWeekdayMatches(token, today) {
  var match = String(token).trim().match(/^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/i);
  if (!match) return false;
  var weekday = WKST[match[2].toUpperCase()];
  if (today.weekday !== weekday) return false;
  if (!match[1]) return true;
  var ordinal = parseInt(match[1], 10);
  var monthDays = daysInMonth(today.year, today.month);
  if (ordinal > 0) {
    var seen = 0;
    for (var d = 1; d <= monthDays; d++) {
      if (new Date(Date.UTC(today.year, today.month - 1, d)).getUTCDay() === weekday) seen++;
      if (d === today.day) return seen === ordinal;
    }
    return false;
  }
  var fromEnd = 0;
  for (var e = monthDays; e >= 1; e--) {
    if (new Date(Date.UTC(today.year, today.month - 1, e)).getUTCDay() === weekday) fromEnd++;
    if (e === today.day) return fromEnd === -ordinal;
  }
  return false;
}

function weekIndex(parts, wkst) {
  var dayNumber = parts.dayNumber || Date.UTC(parts.year, parts.month - 1, parts.day) / 86400000;
  var start = dayNumber - ((parts.weekday - wkst + 7) % 7);
  return Math.floor(start / 7);
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function firstWeekday(year, month) {
  var days = daysInMonth(year, month);
  for (var day = 1; day <= days; day++) {
    var weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    if (weekday !== 0 && weekday !== 6) return day;
  }
  return 1;
}

function lastWeekday(year, month) {
  var days = daysInMonth(year, month);
  for (var day = days; day >= 1; day--) {
    var weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    if (weekday !== 0 && weekday !== 6) return day;
  }
  return days;
}

function localDateParts(date, tz) {
  var parts = tzParts(date, tz);
  var out = partsFromYMD(Number(parts.year), Number(parts.month), Number(parts.day));
  out.hour = Number(parts.hour);
  out.minute = Number(parts.minute);
  return out;
}

function tzParts(date, tz) {
  var formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit'
    });
  } catch (e) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit'
    });
  }
  var out = {};
  var list = formatter.formatToParts(date);
  for (var i = 0; i < list.length; i++) {
    if (list[i].type !== 'literal') out[list[i].type] = list[i].value;
  }
  return out;
}

function formatTime(parts) {
  var hour = parts.hour % 12 || 12;
  return hour + ':' + pad(parts.minute) + (parts.hour < 12 ? ' AM' : ' PM');
}

function weekdayName(parts) {
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][parts.weekday];
}

function numberOr(value, fallback) {
  var number = Number(value);
  return isNaN(number) ? fallback : number;
}

function formatNumber(value) {
  var number = Number(value);
  return isNaN(number) ? '0' : String(Math.round(number * 100) / 100);
}

function pad(value) {
  return (value < 10 ? '0' : '') + value;
}
