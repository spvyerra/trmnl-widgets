// TRMNL/LaraPaper transform: merges the parsed NYT RSS feeds into one
// date-sorted, deduped story list for the Liquid views.
// polling_url emits one feed URL per configured section slug, so each feed
// arrives as an IDX_<n> node (a lone feed merges at the root instead).
// run(input) output keys consumed by the views: items (title, summary, image,
// meta), count, latest_age, error. At most 12 stories are kept so the merged
// payload stays small.

// TRMNL's RSS parser surfaces items under one of these shapes depending on
// version; accept all of them.
function itemsOf(node) {
  if (!node || typeof node !== 'object') return [];
  var list = node.items || (node.channel && node.channel.item) ||
    (node.rss && node.rss.channel && node.rss.channel.item) || [];
  return Array.isArray(list) ? list : [list];
}

// The polling_url Liquid loop emits one URL per non-empty slug, in order, so
// IDX_<n> lines up with the nth non-empty entry here.
function configuredSections(input) {
  var cfv = input && input.trmnl && input.trmnl.plugin_settings &&
    input.trmnl.plugin_settings.custom_fields_values;
  var raw = (cfv && cfv.nyt_sections) || 'HomePage';
  return String(raw).split(',')
    .map(function (s) { return s.trim(); })
    .filter(function (s) { return s !== ''; });
}

// Hash.from_xml emits repeated elements as arrays (link, description) and
// single ones as scalars; firstOf normalizes both.
function firstOf(value) {
  return Array.isArray(value) ? value[0] : value;
}

// guid is the canonical article URL; link may be a string or [{url|href}].
function urlText(value) {
  var v = firstOf(value);
  if (v && typeof v === 'object') v = v.url || v.href || v['@url'] || '';
  return typeof v === 'string' ? v : '';
}

function linkOf(item) {
  return urlText(item.guid) || urlText(item.link);
}

function cleanText(value, max) {
  var text = String(value || '')
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (max && text.length > max) text = text.slice(0, max).replace(/\s+$/, '');
  return text;
}

// Image URLs arrive as strings or as objects ({url}, {@url}, {_attributes:{url}}),
// sometimes nested one level inside media:group / media:content.
function urlOf(candidate) {
  if (typeof candidate === 'string') {
    return /^https?:\/\//.test(candidate) ? candidate : '';
  }
  if (candidate && typeof candidate === 'object') {
    var u = candidate.url || candidate['@url'] ||
      (candidate._attributes && candidate._attributes.url);
    if (typeof u === 'string' && /^https?:\/\//.test(u)) return u;
    var inner = candidate['media:content'] || candidate.mediaContent ||
      candidate['media:thumbnail'] || candidate.thumbnail || candidate.content;
    if (inner) return urlOf(inner);
  }
  return '';
}

function imageUrl(item) {
  var keys = ['image', 'media:content', 'mediaContent', 'media:group', 'content',
    'media:thumbnail', 'thumbnail', 'enclosure'];
  for (var i = 0; i < keys.length; i++) {
    var value = item[keys[i]];
    var list = Array.isArray(value) ? value : [value];
    for (var j = 0; j < list.length; j++) {
      var u = urlOf(list[j]);
      if (u) return shrinkImage(u);
    }
  }
  return '';
}

// NYT media:content urls are ~1800px JPEGs (~400KB); square320 is ~19KB and
// renders identically at widget sizes. Other suffixes pass through untouched.
function shrinkImage(u) {
  return u.replace('-mediumSquareAt3X', '-square320');
}

function authorOf(item) {
  var a = firstOf(item['dc:creator'] || item.creator || item.author || item.byline || '');
  if (Array.isArray(a)) a = a.join(', ');
  return cleanText(a, 80);
}

// 'HomePage' -> 'Home Page'; 'NYRegion' stays 'NYRegion' (all-caps runs kept).
function sectionLabel(slug) {
  return cleanText(String(slug || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2'), 40);
}

function ageFromMs(t, nowMs) {
  if (!t) return '';
  var mins = Math.round((nowMs - t) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return mins + 'm ago';
  var hrs = Math.round(mins / 60);
  if (hrs < 24) return hrs + 'h ago';
  return Math.round(hrs / 24) + 'd ago';
}

function ageLabel(pubDate, nowMs) {
  var t = Date.parse(pubDate);
  return isNaN(t) ? '' : ageFromMs(t, nowMs);
}

async function run(input) {
  var sections = configuredSections(input);
  var feeds = [];
  var idx = [];
  for (var key in input) {
    if (/^IDX_\d+$/.test(key)) idx.push(Number(key.slice(4)));
  }
  idx.sort(function (a, b) { return a - b; });
  if (idx.length) {
    for (var i = 0; i < idx.length; i++) {
      feeds.push({ section: sections[idx[i]] || '', items: itemsOf(input['IDX_' + idx[i]]) });
    }
  } else {
    feeds.push({ section: sections[0] || '', items: itemsOf(input) });
  }

  var nowMs = Date.now();
  if (input && input.now) {
    var parsed = Date.parse(input.now);
    if (!isNaN(parsed)) nowMs = parsed;
  }

  var stories = [];
  var seen = {};
  var rawCount = 0;
  for (var f = 0; f < feeds.length; f++) {
    var feedItems = feeds[f].items;
    for (var j = 0; j < feedItems.length; j++) {
      var it = feedItems[j] || {};
      rawCount++;
      var link = linkOf(it);
      if (link && seen[link]) continue;
      var title = cleanText(firstOf(it.title), 160);
      if (!title) continue;
      if (link) seen[link] = true;
      var parts = [];
      var sec = sectionLabel(feeds[f].section);
      var author = authorOf(it);
      var age = ageLabel(firstOf(it.pubDate || it.published || it.updated), nowMs);
      if (sec) parts.push(sec);
      if (author) parts.push(author);
      if (age) parts.push(age);
      stories.push({
        title: title,
        summary: cleanText(firstOf(it.description || it.summary || it.abstract), 220),
        image: imageUrl(it),
        meta: parts.join(" \u00b7 "),
        _t: Date.parse(firstOf(it.pubDate || it.published || it.updated)) || 0,
        _link: link
      });
    }
  }

  stories.sort(function (a, b) { return b._t - a._t; });
  var items = stories.slice(0, 12).map(function (s) {
    return { title: s.title, summary: s.summary, image: s.image, meta: s.meta };
  });

  return {
    items: items,
    count: items.length,
    latest_age: stories.length ? ageFromMs(stories[0]._t, nowMs) : '',
    error: rawCount === 0 ? 'unavailable' : null
  };
}
