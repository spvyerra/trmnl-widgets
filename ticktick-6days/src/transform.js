// TRMNL/LaraPaper transform: shapes the POST /open/v1/task/filter response
// into the six day buckets the Liquid grid consumes. run(input) is the entry point.

var WINDOW_DAYS = 6;
var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function run(input) {
  input = input || {};
  var trmnl = input.trmnl || {};
  var pluginSettings = trmnl.plugin_settings || {};
  var customFields = pluginSettings.custom_fields_values || {};
  var token = customFields.api_token || '';
  var tz = (trmnl.user || {}).time_zone_iana || 'UTC';

  var tasks = taskList(input);
  var days = emptyDays(todayParts(new Date(), tz));

  if (tasks) {
    var index = {};
    for (var i = 0; i < days.length; i++) index[days[i].key] = i;
    for (var t = 0; t < tasks.length; t++) {
      var row = taskRow(tasks[t], index, tz);
      if (row) days[row.dayIndex].tasks.push(row.task);
    }
    for (var d = 0; d < days.length; d++) {
      days[d].tasks.sort(compareTasks);
      days[d].count = days[d].tasks.length;
    }
  }

  var total = 0;
  for (var n = 0; n < days.length; n++) total += days[n].count || 0;

  return {
    days: days,
    total_count: total,
    config_error: !token,
    tasks_error: tasks === null
  };
}

// A single polling URL lands at input.data; several land at input.IDX_n(.data).
function taskList(input) {
  if (Array.isArray(input.data)) return input.data;
  for (var key in input) {
    if (key.indexOf('IDX_') !== 0) continue;
    var node = input[key];
    if (Array.isArray(node)) return node;
    if (node && Array.isArray(node.data)) return node.data;
  }
  return null;
}

function emptyDays(today) {
  var days = [];
  for (var i = 1; i <= WINDOW_DAYS; i++) {
    var parts = addDays(today, i);
    days.push({
      key: parts.key,
      label: WEEKDAYS[parts.weekday] + ', ' + MONTHS_SHORT[parts.m - 1] + ' ' + parts.d,
      tasks: [],
      count: 0
    });
  }
  return days;
}

// {y, m, d, key, weekday} of `date`'s calendar day in timezone `tz`.
function todayParts(date, tz) {
  var p = tzParts(date, tz);
  var y = Number(p.year), m = Number(p.month), d = Number(p.day);
  return {
    y: y, m: m, d: d,
    key: p.year + '-' + p.month + '-' + p.day,
    weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  };
}

function addDays(parts, n) {
  var ms = Date.UTC(parts.y, parts.m - 1, parts.d) + n * 86400000;
  var date = new Date(ms);
  var y = date.getUTCFullYear(), m = date.getUTCMonth() + 1, d = date.getUTCDate();
  return {
    y: y, m: m, d: d,
    key: y + '-' + pad(m) + '-' + pad(d),
    weekday: date.getUTCDay()
  };
}

function taskRow(task, index, tz) {
  if (!task || Number(task.status) !== 0 || !task.dueDate) return null;
  var allDay = task.isAllDay === true || task.isAllDay === 'true';
  var key;
  var timeLabel;
  var sortTime;
  if (allDay) {
    var match = String(task.dueDate).match(/^(\d{4}-\d{2}-\d{2})/);
    if (!match) return null;
    key = match[1];
    timeLabel = 'All day';
    sortTime = -1;
  } else {
    var due = new Date(task.dueDate);
    if (isNaN(due.getTime())) return null;
    var p = tzParts(due, tz);
    key = p.year + '-' + p.month + '-' + p.day;
    var hour = Number(p.hour);
    timeLabel = (hour % 12 || 12) + ':' + p.minute + (hour < 12 ? ' AM' : ' PM');
    sortTime = hour * 60 + Number(p.minute);
  }
  var dayIndex = index[key];
  if (dayIndex === undefined) return null;
  return {
    dayIndex: dayIndex,
    task: {
      title: task.title || '(Untitled)',
      time_label: timeLabel,
      sort_time: sortTime,
      sort_title: String(task.title || '').toLowerCase()
    }
  };
}

function compareTasks(a, b) {
  return a.sort_time - b.sort_time ||
    (a.sort_title < b.sort_title ? -1 : a.sort_title > b.sort_title ? 1 : 0);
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

function pad(value) {
  return (value < 10 ? '0' : '') + value;
}
