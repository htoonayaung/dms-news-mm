/* DMS News MM — UI logic (Market tab: gold/USD/fuel prices live only in
   the dedicated ဈေးနှုန်းများ view, lazy-loaded from data/market.json when
   that tab is opened — never on the homepage/main view;
   V2.0 PWA: install/offline/notifications;
   V1.4 Update Health Monitoring;
   V1.3 Network & Cybersecurity categories;
   V1.2 News Intelligence + Improved Search).
   Data lives in data/*.json + archive/*.json; this file never embeds news.
   A single-file preview may inject window.__DMS_EMBEDDED__ = {path: json}
   and fetchJson() will serve those paths without network (file:// safe). */
const categories = [
  { id: 'mm', label: 'မြန်မာ့သတင်း', short: 'မြန်မာ', icon: '◈', color: '#d64b55' },
  { id: 'world', label: 'နိုင်ငံတကာသတင်း', short: 'နိုင်ငံတကာ', icon: '◎', color: '#3779d9' },
  { id: 'tech', label: 'နည်းပညာသတင်း', short: 'နည်းပညာ', icon: '⌘', color: '#0d969c' },
  { id: 'computer', label: 'ကွန်ပျူတာသတင်း', short: 'ကွန်ပျူတာ', icon: '▣', color: '#238a65' },
  { id: 'ai', label: 'AI သတင်း', short: 'AI', icon: '✳', color: '#8b63d7' },
  /* V1.3 categories. Old editions simply have no stories in these ids;
     every render path below tolerates a category with zero stories. */
  { id: 'network', label: 'ကွန်ရက်နှင့် ဆက်သွယ်ရေး', short: 'Network', icon: '⇅', color: '#b7791f' },
  { id: 'security', label: 'ဆိုက်ဘာလုံခြုံရေးနှင့် CVE', short: 'CVE Alerts', icon: '⚠', color: '#c0392b' },
  { id: 'linux', label: 'Linux နှင့် Cloud', short: 'Linux/Cloud', icon: '⌗', color: '#5b7c2a' },
  { id: 'automation', label: 'AI နှင့် Automation', short: 'Automation', icon: '↻', color: '#a03d8f' }
];

let latest = [], archiveArticles = [], editions = [], editionDate = '', updatedAt = '';
let breaking = null, executiveSummary = [], health = null;
let market = null, marketState = 'idle'; /* idle | loading | ready | error */
let allArchiveLoaded = false, allArchiveLoading = false;
let recentArchiveLoaded = false, recentArchiveLoading = false;

const $ = id => document.getElementById(id);
const getCat = id => categories.find(c => c.id === id) || categories[0];
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const safeUrl = u => { try { const x = new URL(u); return ['http:', 'https:'].includes(x.protocol) ? x.href : '' } catch { return '' } };
function stored(k, f) { try { return JSON.parse(localStorage.getItem(k)) ?? f } catch { return f } }
function persist(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch { } }

let focusMode = stored('dms-news-focus', false), calCursor = null;
let bookmarks = new Set(stored('dms-news-saved', []));
let readIds = new Set(stored('dms-news-read', []));
let theme = stored('dms-news-theme', window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
let fontSize = stored('dms-news-font', 16), mode = stored('dms-news-mode', 'card');
let view = 'all', query = '', date = '', toastTimer;
let readFilter = 'all'; /* all | unread | read */
let adv = { cat: 'all', from: '', to: '' }; /* advanced search filters */
let speakingId = null;

const allArticles = () => { const seen = new Map(); [...latest, ...archiveArticles].forEach(n => seen.set(n.id, n)); return [...seen.values()] };
const getNews = id => allArticles().find(n => n.id === id);
const catStyle = c => 'style="--cat:' + c.color + '"';
const isSearching = () => query !== '' || adv.cat !== 'all' || adv.from !== '' || adv.to !== '';

async function fetchJson(path) {
  const emb = window.__DMS_EMBEDDED__;
  if (emb && Object.prototype.hasOwnProperty.call(emb, path)) return emb[path];
  const r = await fetch(path);
  if (!r.ok) throw new Error(path + ' ' + r.status);
  return r.json();
}

function setTheme() {
  document.documentElement.dataset.theme = theme;
  $('theme').textContent = theme === 'dark' ? '☀' : '☾';
  const bi = $('bnavThemeIcon'); if (bi) bi.textContent = theme === 'dark' ? '☀' : '☾';
  persist('dms-news-theme', theme);
}
function setFont() { document.documentElement.style.setProperty('--size', fontSize + 'px'); persist('dms-news-font', fontSize) }
function toast(msg, ms) { $('toast').textContent = msg; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, ms || 2300) }
function displayDate(n) { return (n.date || '').split('-').reverse().join('/') }
function fmtDate(ds) { return ds ? ds.slice(0, 10).split('-').reverse().join('/') : '' }
function tag(n) { const c = getCat(n.cat); return '<span class="tag" ' + catStyle(c) + '>' + esc(c.label) + '</span>' }
function sourceName(n) { return n.source || n.source_name || '' }
function sourceLink(n) {
  const u = safeUrl(n.source_url);
  return u ? '<a class="source-link" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(sourceName(n) || 'မူရင်းသတင်း') + ' ↗</a>' : '';
}
/* V1.2 source verification line: source name + published date where the
   data carries one (published_at), otherwise the edition date, labelled
   as such so a publication time is never implied when unknown. */
function sourceLine(n) {
  const name = sourceName(n);
  if (!name && !n.published_at) return '';
  const when = n.published_at
    ? fmtDate(n.published_at) + (n.published_at.length > 10 ? ' ' + n.published_at.slice(11, 16) : '')
    : 'Edition ' + displayDate(n);
  return '<div class="source-line">' + esc(name || '—') + ' · ' + esc(when) + '</div>';
}
function tagChips(n) {
  if (!Array.isArray(n.tags) || !n.tags.length) return '';
  return '<div class="tag-chips">' + n.tags.map(t =>
    '<button class="tag-chip" data-tag="' + esc(t) + '" title="ရှာဖွေရန်">#' + esc(t) + '</button>').join('') + '</div>';
}
function imageFigure(n, cls, force) {
  const u = n.image && safeUrl(n.image.url); if (!u) return '';
  const credit = n.image.credit || sourceName(n) || '';
  const hero = cls === 'hero-img';
  return '<figure class="story-img ' + (cls || '') + '"><img src="' + esc(u) + '" alt="" loading="' + (hero ? 'eager' : 'lazy') + '" referrerpolicy="no-referrer" onload="this.classList.add(\'loaded\')" onerror="this.closest(\'figure\').remove()">' +
    (credit ? '<figcaption>ဓာတ်ပုံ — ' + esc(credit) + '</figcaption>' : '') + '</figure>';
}
/* D preview: consistent 16:9 card media. Stories without a verified
   image get a category placeholder (icon + short label, category colour)
   instead of a missing/uneven slot — never a guessed photo. */
function cardMedia(n) {
  const fig = imageFigure(n, 'card-img', true);
  if (fig) return fig;
  const c = getCat(n.cat);
  return '<div class="story-img card-img card-placeholder" ' + catStyle(c) + ' aria-hidden="true">' +
    '<span class="placeholder-icon">' + c.icon + '</span><span class="placeholder-label">' + esc(c.short) + '</span></div>';
}


/* ===== V1.3: structured CVE card =====
   Optional article.cve {id, severity, cvss, affected, fixed,
   advisory_url, advisory_name, exploited}. Every field is optional:
   unknown fields are omitted, never invented. Severity drives the
   badge colour; an unrecognised severity falls back to neutral. */
const sevMeta = {
  critical: { label: 'Critical', cls: 'sev-critical' },
  high: { label: 'High', cls: 'sev-high' },
  medium: { label: 'Medium', cls: 'sev-medium' },
  low: { label: 'Low', cls: 'sev-low' }
};
function cveCard(n) {
  const c = n.cve;
  if (!c || typeof c !== 'object' || !c.id) return '';
  const sev = sevMeta[String(c.severity || '').toLowerCase()] || { label: c.severity || '', cls: 'sev-unknown' };
  const adv = safeUrl(c.advisory_url);
  const rows = [];
  if (c.affected) rows.push('<div class="cve-row"><span>ထိခိုက်သော product</span><b>' + esc(c.affected) + '</b></div>');
  if (c.fixed) rows.push('<div class="cve-row"><span>ပြင်ဆင်ပြီး version</span><b>' + esc(c.fixed) + '</b></div>');
  return '<section class="cve-card" aria-label="CVE အသေးစိတ်">' +
    '<div class="cve-head"><span class="cve-id">' + esc(c.id) + '</span>' +
    (sev.label ? '<span class="sev-badge ' + sev.cls + '">' + esc(sev.label) +
      (c.cvss !== undefined && c.cvss !== null && c.cvss !== '' ? ' · CVSS ' + esc(c.cvss) : '') + '</span>' : '') +
    (c.exploited ? '<span class="sev-badge sev-exploited">အသုံးချ တိုက်ခိုက်ခံနေရ</span>' : '') + '</div>' +
    rows.join('') +
    (adv ? '<a class="cve-adv" href="' + esc(adv) + '" target="_blank" rel="noopener noreferrer">Official advisory' +
      (c.advisory_name ? ' (' + esc(c.advisory_name) + ')' : '') + ' ↗</a>' : '') +
    '</section>';
}

function article(n) {
  const isRead = readIds.has(n.id);
  return '<article class="article' + (isRead ? ' is-read' : '') + '" ' + catStyle(getCat(n.cat)) + '>' +
    cardMedia(n) +
    '<div class="article-meta">' + tag(n) + '<span>' + displayDate(n) + ' · ' + n.mins + ' မိနစ်</span>' +
    '<span class="read-badge">' + (isRead ? '✓ ဖတ်ပြီး' : '● မဖတ်ရသေး') + '</span></div>' +
    '<h3><button data-read="' + esc(n.id) + '">' + esc(n.title) + '</button></h3>' +
    '<p class="summary">' + esc(n.summary) + '</p>' + cveCard(n) + sourceLine(n) + tagChips(n) +
    '<div class="article-footer"><button class="read-link" data-read="' + esc(n.id) + '">ဆက်လက်ဖတ်ရှုရန်</button>' + sourceLink(n) +
    '<div class="article-actions"><button data-save="' + esc(n.id) + '" class="' + (bookmarks.has(n.id) ? 'saved' : '') + '" title="Bookmark" aria-label="' + (bookmarks.has(n.id) ? 'Remove bookmark' : 'Save article') + '" aria-pressed="' + bookmarks.has(n.id) + '">' + (bookmarks.has(n.id) ? '★' : '☆') + '</button>' +
    '<span class="share-row"><button data-sharefb="' + esc(n.id) + '" title="Facebook မှာ share" aria-label="Share on Facebook">f</button><button data-sharetg="' + esc(n.id) + '" title="Telegram မှာ share" aria-label="Share on Telegram">➤</button><button data-share="' + esc(n.id) + '" title="Link ကူးရန် / Share" aria-label="Copy link or share">↗</button></span>' +
    '</div></div></article>';
}


/* ===== V1.4: Update Health Monitoring =====
   data/health.json is written by the daily cron (see docs/schema-v1.4.md).
   If it is missing/unreadable the panel falls back to latest.json's
   edition_date/updated_at and marks every validation "unknown" — a pass
   is never invented client-side. Delayed rule (Asia/Yangon): health
   status delayed/failed, OR today's Yangon date is after edition_date
   and it is past 08:00 (07:15 schedule + buffer), OR the edition is
   2+ days old at any time. window.__DMS_NOW__ (ISO string) overrides
   the clock for tests/preview simulation only. */
function yangonNow() {
  const override = window.__DMS_NOW__;
  const d = override ? new Date(override) : new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Yangon', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(d);
  const v = {};
  parts.forEach(x => { v[x.type] = x.value });
  return { date: v.year + '-' + v.month + '-' + v.day, minutes: (+v.hour) * 60 + (+v.minute) };
}
function healthEdition() {
  return (health && health.edition_date) || editionDate || '';
}
function isDelayed() {
  if (health && (health.status === 'delayed' || health.status === 'failed')) return true;
  const ed = healthEdition();
  if (!ed) return false;
  const now = yangonNow();
  if (now.date <= ed) return false;
  const days = Math.round((Date.parse(now.date + 'T00:00:00Z') - Date.parse(ed + 'T00:00:00Z')) / 864e5);
  return days >= 2 || now.minutes >= 8 * 60;
}
function fmtDateTime(iso) {
  if (!iso) return '—';
  return String(iso).slice(0, 16).replace('T', ' ') + ' MMT';
}
function checkBadge(check) {
  const st = check && check.status;
  if (st === 'passed') return '<span class="health-badge ok">✓ အောင်မြင်</span>';
  if (st === 'failed') return '<span class="health-badge bad">✕ မအောင်မြင်</span>';
  return '<span class="health-badge unknown">? —</span>';
}
function renderHealth() {
  const delayed = isDelayed();
  const ed = healthEdition();
  const lastOk = (health && health.last_successful_update) || updatedAt || '';
  const banner = $('delayedBanner');
  if (banner) {
    banner.hidden = !delayed;
    if (delayed) banner.innerHTML = '<span class="delayed-label">⚠ နောက်ကျနေသည်</span><span>' + esc(ed || '—') + ' edition</span>';
  }
  const ind = $('healthIndicator');
  if (ind) {
    ind.hidden = !ed;
    ind.className = 'health-indicator' + (delayed ? ' is-delayed' : '');
    ind.innerHTML = (delayed ? '⚠ ' : '✓ ') + 'Edition <b>' + esc(ed) + '</b> · နောက်ဆုံး update <b>' +
      esc(fmtDateTime(lastOk)) + '</b>' +
      (health && health.next_scheduled_update
        ? ' · နောက် update <b>' + esc(fmtDateTime(health.next_scheduled_update)) + '</b>' : '') +
      ' <button class="health-more" data-view="health">အသေးစိတ်</button>';
  }
  const el = $('healthSection'); if (!el) return;
  const counts = (health && health.story_counts) || {};
  const countRows = categories.map(c => {
    const n = counts[c.id] !== undefined ? counts[c.id] : latest.filter(x => x.cat === c.id).length;
    return '<div class="health-count"><span>' + esc(c.short) + '</span><b>' + esc(n) + '</b></div>';
  }).join('');
  const total = counts.total !== undefined ? counts.total : latest.length;
  const row = (label, value, check) =>
    '<div class="health-row"><span>' + label + '</span><div>' +
    (value ? '<b>' + esc(value) + '</b>' : '') + (check ? checkBadge(check) : '') +
    '' + '</div></div>';
  el.innerHTML = '<div class="section-top"><h2>Update အခြေအနေ</h2><span class="subtle">UPDATE HEALTH</span></div>' +
    (delayed ? '<p class="health-alert">⚠ နောက်ကျနေသည် · ' + esc(ed) + ' edition</p>' : '') +
    row('Edition ရက်စွဲ', ed) +
    row('နောက်ဆုံး update', fmtDateTime(lastOk)) +
    row('နောက် update', health ? fmtDateTime(health.next_scheduled_update) : '—') +
    row('သတင်း စစ်ဆေးမှု', '', health && health.news_validation) +
    row('ရင်းမြစ် link စစ်ဆေးမှု', '', health && health.source_link_validation) +
    row('Archive backup', health && health.archive_backup && health.archive_backup.path, health && health.archive_backup) +
    '<div class="health-row"><span>သတင်း ' + esc(total) + ' ပုဒ်</span></div>' +
    '<div class="health-counts">' + countRows + '</div>' +
    '';
}

function initNav() {
  $('nav').innerHTML = '<button class="nav-link active" data-view="all"><span class="nav-icon">⌂</span>ပင်မစာမျက်နှာ</button>' +
    categories.map(c => '<button class="nav-link" data-view="' + c.id + '"><span class="nav-icon" style="color:' + c.color + '">' + c.icon + '</span>' + esc(c.label) + '</button>').join('');
  $('stats').innerHTML = categories.map(c =>
    '<button class="stat" data-view="' + c.id + '" ' + catStyle(c) + '><div class="stat-top"><span class="stat-icon">' + c.icon + '</span><span class="stat-number">' +
    latest.filter(n => n.cat === c.id).length + '</span></div><span class="stat-label">' + esc(c.short) + '</span></button>').join('');
  const lead = latest.find(n => n.featured && n.image && safeUrl(n.image.url)) || latest.find(n => n.image && safeUrl(n.image.url)) || latest[0];
  if (lead) {
    const heroImg = imageFigure(lead, 'hero-img', true);
    const lc = getCat(lead.cat);
    /* No featured image (common: images are only added when verified):
       render an intentional text-only hero — category mark + edition
       date panel — instead of an empty/broken image slot. */
    $('featured').className = 'featured' + (heroImg ? ' has-img' : ' no-img');
    $('featured').innerHTML = heroImg + '<div class="hero-copy">' +
      (heroImg ? '' : '<div class="hero-noimg" aria-hidden="true"><span class="hero-noimg-icon" style="color:' + lc.color + '">' + lc.icon + '</span>' +
        '<span class="hero-noimg-meta">' + esc(lc.label) + (editionDate ? ' · ' + esc(editionDate) : '') + '</span></div>') +
      '<div class="feature-tag"><i></i> FEATURED BRIEFING · ' + esc(lc.short) + '</div><h2>' + esc(lead.title) + '</h2><p>' + esc(lead.summary) + '</p>' +
      '<div class="feature-bottom"><button class="primary" data-read="' + esc(lead.id) + '">အသေးစိတ်ဖတ်ရန်</button><span>' + esc(sourceName(lead)) + (sourceName(lead) ? ' · ' : '') + lead.mins + ' မိနစ်ဖတ်ရှုရန်</span></div></div>';
  }
  const briefExclude = new Set([lead && lead.id, ...(executiveSummary || []).map(e => e && e.id)]);
  $('briefList').innerHTML = categories.map((c, i) => {
    const n = latest.find(x => x.cat === c.id && !briefExclude.has(x.id)) || latest.find(x => x.cat === c.id && x.id !== (lead && lead.id));
    return n ? '<button class="brief-row" data-read="' + esc(n.id) + '"><span class="brief-num">' + String(i + 1).padStart(2, '0') +
      '</span><span class="brief-body"><small>' + esc(c.short) + '</small><b>' + esc(n.title) + '</b></span></button>' : '';
  }).join('');
  $('archiveDate').innerHTML = editions.map(e => '<option value="' + esc(e.date) + '">' + esc(e.date) + ' (' + e.count + ' ပုဒ်)</option>').join('');
  if (editions.length && !date) date = editions[0].date;
  $('archiveDate').value = date;
  const advCat = $('advCat');
  if (advCat) advCat.innerHTML = '<option value="all">ကဏ္ဍ အားလုံး</option>' +
    categories.map(c => '<option value="' + c.id + '">' + esc(c.label) + '</option>').join('');
}

/* ===== V1.2: executive summary (top 5) =====
   Data-driven from latest.json executive_summary [{id, summary}].
   Fallback when absent: featured stories first, then first story of each
   category, then remaining stories — always real stories from the data. */
function execStories() {
  const byId = new Map(latest.map(n => [n.id, n]));
  const picked = [];
  (executiveSummary || []).forEach(e => {
    const n = e && byId.get(e.id);
    if (n && !picked.some(p => p.n.id === n.id)) picked.push({ n, summary: e.summary || n.summary, audio_url: e.audio_url || n.audio_url || '' });
  });
  if (picked.length >= 5) return picked.slice(0, 5);
  const add = n => { if (n && picked.length < 5 && !picked.some(p => p.n.id === n.id)) picked.push({ n, summary: n.summary, audio_url: n.audio_url || '' }) };
  latest.filter(n => n.featured).forEach(add);
  categories.forEach(c => add(latest.find(n => n.cat === c.id)));
  latest.forEach(add);
  return picked;
}
function renderExecSummary() {
  const el = $('execSummary'); if (!el) return;
  const items = execStories();
  if (!items.length) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  el.innerHTML = '<div class="section-top"><h2>ယနေ့ အရေးကြီးဆုံး သတင်း ၅ ပုဒ်</h2><span class="subtle">EXECUTIVE SUMMARY</span></div>' +
    '<ol class="exec-list">' + items.map((p, i) =>
      '<li class="exec-item' + (readIds.has(p.n.id) ? ' is-read' : '') + '" ' + catStyle(getCat(p.n.cat)) + '><span class="exec-num">' + (i + 1) + '</span>' +
      (p.n.image && safeUrl(p.n.image.url) ? '<img class="exec-thumb" src="' + esc(safeUrl(p.n.image.url)) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : '<span class="exec-thumb exec-thumb-ph" aria-hidden="true">' + getCat(p.n.cat).icon + '</span>') +
      '<div class="exec-body">' + tag(p.n) +
      '<button class="exec-title" data-read="' + esc(p.n.id) + '">' + esc(p.n.title) + '</button>' +
      '<p>' + esc(p.summary) + '</p>' + sourceLine(p.n) +
      '<button class="tts-btn tts-btn-small" data-tts="' + esc(p.n.id) + '" aria-pressed="false">▶ အသံဖြင့် ဖတ်ရန်</button>' +
      '</div></li>').join('') + '</ol>';
}

/* ===== V1.2: trending topics = frequently covered, NOT readership =====
   Counted from story tags across latest + editions from the last 7 days.
   A topic needs >= 2 stories; we show story count + distinct sources. */
function recentPool() {
  if (!editionDate) return allArticles();
  const base = Date.parse(editionDate + 'T00:00:00Z');
  return allArticles().filter(n => {
    const t = Date.parse((n.date || '') + 'T00:00:00Z');
    return !isNaN(t) && base - t >= 0 && base - t < 7 * 864e5;
  });
}
/* Generic tags (category names / umbrella terms) always win a raw tag
   count and tell the reader nothing specific — exclude them from
   trending so concrete topics (Cisco, Ubuntu, အပစ်ရပ်, ...) surface.
   Maintain this stoplist when new umbrella tags appear in the data. */
const GENERIC_TAGS = new Set([
  'မြန်မာ', 'မြန်မာ့သတင်း', 'မြန်မာနိုင်ငံ', 'နိုင်ငံတကာ', 'သတင်း',
  'ဆိုက်ဘာလုံခြုံရေး', 'လုံခြုံရေး', 'cve', 'နည်းပညာ', 'ကွန်ပျူတာ',
  'ai', 'စီးပွားရေး', 'ကွန်ရက်', 'network', 'telecom', 'linux', 'cloud',
  'automation', 'data centre'
]);
function trendingTopics(pool) {
  const map = new Map();
  pool.forEach(n => (Array.isArray(n.tags) ? n.tags : []).forEach(t => {
    if (GENERIC_TAGS.has(String(t).trim().toLowerCase())) return;
    if (!map.has(t)) map.set(t, { tag: t, stories: new Set(), sources: new Set() });
    const e = map.get(t); e.stories.add(n.id); if (sourceName(n)) e.sources.add(sourceName(n));
  }));
  return [...map.values()]
    .filter(e => e.stories.size >= 2)
    .sort((a, b) => b.stories.size - a.stories.size || b.sources.size - a.sources.size || a.tag.localeCompare(b.tag))
    .slice(0, 8);
}
function renderTrending() {
  const el = $('trending'); if (!el) return;
  const topics = trendingTopics(recentPool());
  if (!topics.length) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  el.innerHTML = '<div class="section-top"><h2>မကြာခဏ ဖော်ပြခံရသော အကြောင်းအရာများ</h2><span class="subtle">FREQUENTLY COVERED</span></div>' +
    '<div class="trend-list">' + topics.map(t =>
      '<button class="trend-chip" data-tag="' + esc(t.tag) + '"><b>#' + esc(t.tag) + '</b><small>သတင်း ' + t.stories.size +
      ' ပုဒ် · ရင်းမြစ် ' + t.sources.size + ' ခု</small></button>').join('') + '</div>';
}

/* ===== V1.2: weekly digest, generated client-side from archive JSONs =====
   Choice documented in docs/schema-v1.2.md: no data/weekly.json and no
   extra cron output — the digest is computed from the same edition files
   the archive already uses, so it can never drift from the archive. */
function weeklyEditions() {
  if (!editionDate) return editions.slice(0, 7);
  const base = Date.parse(editionDate + 'T00:00:00Z');
  return editions.filter(e => {
    const t = Date.parse(e.date + 'T00:00:00Z');
    return !isNaN(t) && base - t >= 0 && base - t < 7 * 864e5;
  });
}
function renderWeekly() {
  const el = $('weeklySection'); if (!el) return;
  const eds = weeklyEditions();
  const pool = recentPool();
  const catTotals = categories.map(c => ({ c, n: pool.filter(x => x.cat === c.id).length })).filter(x => x.n);
  const topics = trendingTopics(pool).slice(0, 5);
  let html = '<div class="section-top"><h2>တစ်ပတ်တာ အနှစ်ချုပ်</h2><span class="subtle">WEEKLY DIGEST</span></div>';
  if (catTotals.length) html += '<div class="trend-list">' + catTotals.map(x =>
    '<span class="trend-chip static"><b>' + esc(x.c.short) + '</b><small>' + x.n + ' ပုဒ်</small></span>').join('') + '</div>';
  if (topics.length) html += '<h3 class="weekly-sub">မကြာခဏ ဖော်ပြခံရသော အကြောင်းအရာများ</h3><div class="trend-list">' + topics.map(t =>
    '<button class="trend-chip" data-tag="' + esc(t.tag) + '"><b>#' + esc(t.tag) + '</b><small>သတင်း ' + t.stories.size +
    ' ပုဒ် · ရင်းမြစ် ' + t.sources.size + ' ခု</small></button>').join('') + '</div>';
  eds.forEach(ed => {
    const day = pool.filter(n => n.date === ed.date);
    if (!day.length) return;
    const top = [];
    const add = n => { if (n && top.length < 3 && !top.some(x => x.id === n.id)) top.push(n) };
    day.filter(n => n.featured).forEach(add);
    categories.forEach(c => add(day.find(n => n.cat === c.id)));
    day.forEach(add);
    html += '<section class="weekly-day"><h3>' + esc(ed.date) + ' <small>(' + day.length + ' ပုဒ်)</small></h3>' +
      top.map(n => '<button class="brief-row weekly-row" data-read="' + esc(n.id) + '"><span class="brief-body"><small>' +
        esc(getCat(n.cat).short) + (sourceName(n) ? ' · ' + esc(sourceName(n)) : '') + '</small><b>' + esc(n.title) + '</b></span></button>').join('') +
      '</section>';
  });
  if (!pool.length) html += '<div class="empty">သတင်း မရှိပါ။</div>';
  el.innerHTML = html;
}

/* ===== V1.2: related news by shared tags, then category ===== */
function relatedStories(n, limit) {
  const myTags = new Set(Array.isArray(n.tags) ? n.tags : []);
  return allArticles()
    .filter(x => x.id !== n.id)
    .map(x => {
      const shared = (Array.isArray(x.tags) ? x.tags : []).filter(t => myTags.has(t)).length;
      return { x, score: shared * 2 + (x.cat === n.cat ? 1 : 0), shared };
    })
    .filter(r => r.score > 0)
    .sort((a, b) => b.score - a.score || String(b.x.date).localeCompare(String(a.x.date)))
    .slice(0, limit || 4);
}

const monthNames = ['ဇန်နဝါရီ', 'ဖေဖော်ဝါရီ', 'မတ်', 'ဧပြီ', 'မေ', 'ဇွန်', 'ဇူလိုင်', 'ဩဂုတ်', 'စက်တင်ဘာ', 'အောက်တိုဘာ', 'နိုဝင်ဘာ', 'ဒီဇင်ဘာ'];
function renderCalendar() {
  const el = $('archiveCalendar'); if (!el) return;
  const have = new Set(editions.map(e => e.date));
  if (!calCursor) {
    const base = (date || (editions[0] && editions[0].date) || new Date().toISOString().slice(0, 10)).split('-');
    calCursor = { y: +base[0], m: +base[1] - 1 };
  }
  const { y, m } = calCursor;
  const first = new Date(Date.UTC(y, m, 1));
  const startDay = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  let cells = '';
  for (let i = 0; i < startDay; i++) cells += '<span class="cal-day empty"></span>';
  for (let d = 1; d <= days; d++) {
    const ds = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    const ok = have.has(ds);
    cells += '<button class="cal-day' + (ok ? ' has-edition' : '') + (ds === date ? ' selected' : '') + '" ' +
      (ok ? 'data-cal-date="' + ds + '"' : 'disabled aria-disabled="true"') +
      ' aria-label="' + ds + (ok ? ' သတင်းရှိသည်' : ' သတင်းမရှိပါ') + '">' + d + '</button>';
  }
  el.innerHTML = '<div class="cal-head"><button data-cal-nav="-1" aria-label="Previous month">‹</button><b>' + monthNames[m] + ' ' + y +
    '</b><button data-cal-nav="1" aria-label="Next month">›</button></div>' +
    '<div class="cal-week"><span>တနင်္လာ</span><span>အင်္ဂါ</span><span>ဗုဒ္ဓဟူး</span><span>ကြာသပတေး</span><span>သောကြာ</span><span>စနေ</span><span>တနင်္ဂနွေ</span></div>' +
    '<div class="cal-grid">' + cells + '</div>';
}

function setFocus(on) {
  focusMode = !!on;
  document.body.classList.toggle('focus-mode', focusMode);
  $('reader').classList.toggle('focus', focusMode);
  $('focusExit').hidden = !focusMode;
  $('focusBtn').setAttribute('aria-pressed', focusMode);
  $('focusReader').setAttribute('aria-pressed', focusMode);
  persist('dms-news-focus', focusMode);
  
}
function syncBottomNav() {
  document.querySelectorAll('#bottomNav button[data-bnav]').forEach(b => {
    const k = b.dataset.bnav;
    b.classList.toggle('active', k === 'home' ? view === 'all' && !isSearching() : k === 'archive' ? view === 'archive' : k === 'health' ? view === 'health' : k === 'market' ? view === 'market' && !isSearching() : false);
  });
}

function matchesSearch(n) {
  if (adv.cat !== 'all' && n.cat !== adv.cat) return false;
  if (adv.from && (n.date || '') < adv.from) return false;
  if (adv.to && (n.date || '') > adv.to) return false;
  if (!query) return true;
  const cveText = n.cve ? [n.cve.id, n.cve.severity, n.cve.affected, n.cve.fixed].filter(Boolean).join(' ') : '';
  const hay = (n.title + ' ' + n.summary + ' ' + getCat(n.cat).label + ' ' + sourceName(n) + ' ' + cveText + ' ' +
    (Array.isArray(n.tags) ? n.tags.join(' ') : '')).normalize().toLowerCase();
  return hay.includes(query.normalize().toLowerCase());
}
function matchesReadFilter(n) {
  return readFilter === 'all' || (readFilter === 'read') === readIds.has(n.id);
}

function render() {
  document.querySelectorAll('.nav-link').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  $('savedCount').textContent = bookmarks.size;
  const searching = isSearching();
  let base = searching ? allArticles()
    : view === 'saved' ? allArticles().filter(n => bookmarks.has(n.id))
    : view === 'archive' ? archiveArticles.filter(n => n.date === date)
    : view === 'weekly' || view === 'health' || view === 'market' ? []
    : view === 'all' ? latest
    : latest.filter(n => n.cat === view);
  const matches = base.filter(n => matchesSearch(n) && matchesReadFilter(n));
  $('overview').hidden = view !== 'all' || searching;
  if (!$('overview').hidden) { renderExecSummary(); renderTrending(); }
  $('archiveControls').hidden = view !== 'archive' || searching;
  if (view === 'archive' && !searching) renderCalendar();
  const healthEl = $('healthSection');
  if (healthEl) { healthEl.hidden = view !== 'health' || searching; if (!healthEl.hidden) renderHealth(); }
  const marketEl = $('marketSection');
  if (marketEl) {
    marketEl.hidden = view !== 'market' || searching;
    if (!marketEl.hidden) { renderMarket(); if (marketState === 'idle') loadMarket(); }
  }
  const weeklyEl = $('weeklySection');
  if (weeklyEl) {
    weeklyEl.hidden = view !== 'weekly' || searching;
    if (!weeklyEl.hidden) renderWeekly();
  }
  syncBottomNav();
  $('pageTitle').textContent = searching ? 'ရှာဖွေမှု' : view === 'saved' ? 'သိမ်းထားသော သတင်းများ'
    : view === 'archive' ? 'ယခင်ရက်စွဲ သတင်းများ' : view === 'weekly' ? 'တစ်ပတ်တာ အနှစ်ချုပ်'
    : view === 'health' ? 'Update အခြေအနေ' : view === 'market' ? 'ဈေးနှုန်းများ'
    : view === 'all' ? 'ယနေ့ မနက်ခင်းသတင်း' : getCat(view).label;
  $('feedTitle').textContent = searching ? 'ရှာဖွေမှု ရလဒ်များ' : view === 'saved' ? 'သိမ်းထားသည်'
    : view === 'archive' ? 'ရက်စွဲအလိုက် သတင်းများ' : view === 'weekly' ? 'တစ်ပတ်တာ အနှစ်ချုပ်'
    : view === 'health' ? 'Update အခြေအနေ' : view === 'market' ? 'ဈေးနှုန်းများ'
    : view === 'all' ? 'နောက်ဆုံးရ သတင်းများ' : getCat(view).label;
  $('resultCount').textContent = view === 'market' && !searching ? ''
    : view === 'weekly' && !searching
    ? recentPool().length + ' ပုဒ် (၇ ရက်)' : matches.length + ' ပုဒ်';
  const ftr = $('feedTitleRow');
  if (ftr) ftr.hidden = view === 'market' && !searching;
  $('filters').hidden = searching || ['archive', 'saved', 'weekly', 'health', 'market'].includes(view);
  $('filters').innerHTML = [{ id: 'all', short: 'အားလုံး' }, ...categories].map(c =>
    '<button class="filter ' + (c.id === view ? 'active' : '') + '" data-view="' + c.id + '">' + esc(c.short) + '</button>').join('') +
    '<button class="filter filter-market' + (view === 'market' ? ' active' : '') + '" data-view="market">◉ ဈေးနှုန်းများ</button>';
  const rf = $('readFilters');
  if (rf) {
    rf.hidden = (view === 'weekly' || view === 'health' || view === 'market') && !searching;
    const unread = latest.filter(n => !readIds.has(n.id)).length;
    rf.querySelectorAll('button[data-readfilter]').forEach(b => {
      b.classList.toggle('active', b.dataset.readfilter === readFilter);
      if (b.dataset.readfilter === 'unread') b.textContent = '● မဖတ်ရသေး (' + unread + ')';
    });
  }
  $('feed').hidden = (view === 'weekly' || view === 'health' || view === 'market') && !searching;
  $('feed').className = 'feed' + (mode === 'list' ? ' list' : '');
  $('cardMode').classList.toggle('selected', mode === 'card');
  $('listMode').classList.toggle('selected', mode === 'list');
  $('feed').innerHTML = matches.length ? matches.map(article).join('')
    : '<div class="empty">' + (view === 'saved' && !searching
      ? 'သိမ်းထားသောသတင်း မရှိပါ။'
      : readFilter !== 'all' && !searching
        ? 'သတင်း မရှိပါ။'
         : 'သတင်း မတွေ့ပါ။') + '</div>';
}

function closeMenu() { $('sidebar').classList.remove('open'); $('backdrop').hidden = true }

async function loadAllArchive() {
  allArchiveLoading = true;
  try {
    const parts = await Promise.all(editions.map(async ed => {
      try { return (await fetchJson(ed.path)).articles || [] } catch { return [] }
    }));
    const seen = new Map();
    [...archiveArticles, ...parts.flat()].forEach(n => seen.set(n.id, n));
    archiveArticles = [...seen.values()];
    allArchiveLoaded = true;
  } catch { }
  allArchiveLoading = false;
  render();
}
/* Recent (<= 7 day) editions only — feeds trending, related and weekly
   without downloading the whole archive on every visit. */
async function loadRecentArchive() {
  if (recentArchiveLoaded || recentArchiveLoading) return;
  recentArchiveLoading = true;
  try {
    const eds = weeklyEditions().filter(e => e.date !== editionDate);
    const parts = await Promise.all(eds.map(async ed => {
      try { return (await fetchJson(ed.path)).articles || [] } catch { return [] }
    }));
    const seen = new Map();
    [...archiveArticles, ...parts.flat()].forEach(n => seen.set(n.id, n));
    archiveArticles = [...seen.values()];
    recentArchiveLoaded = true;
  } catch { }
  recentArchiveLoading = false;
  render();
}
async function loadArchive(d) {
  date = d; $('archiveDate').value = d;
  const pp = d.split('-'); calCursor = { y: +pp[0], m: +pp[1] - 1 };
  const ed = editions.find(e => e.date === d);
  if (!ed) { archiveArticles = archiveArticles.filter(n => n.date !== d); render(); return; }
  try {
    const j = await fetchJson(ed.path);
    const seen = new Map();
    [...archiveArticles, ...(j.articles || [])].forEach(n => seen.set(n.id, n));
    archiveArticles = [...seen.values()];
  } catch { showError('သတင်း ဖတ်၍ မရပါ။') }
  render();
}
function changeView(v) {
  view = v; query = ''; $('search').value = '';
  adv = { cat: 'all', from: '', to: '' }; syncAdvInputs();
  closeMenu();
  if (v === 'archive' && date && !archiveArticles.some(n => n.date === date)) loadArchive(date);
  else if (v === 'weekly' && !recentArchiveLoaded) { render(); loadRecentArchive(); }
  else render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function syncAdvInputs() {
  if ($('advKeyword')) $('advKeyword').value = query;
  if ($('advCat')) $('advCat').value = adv.cat;
  if ($('advFrom')) $('advFrom').value = adv.from;
  if ($('advTo')) $('advTo').value = adv.to;
}
function runSearch() {
  if (isSearching() && !allArchiveLoaded && !allArchiveLoading) loadAllArchive();
  render();
}

/* ===== V1.2: read / unread (localStorage only, per device) ===== */
function markRead(id) {
  if (readIds.has(id)) return;
  readIds.add(id);
  /* keep the stored set bounded: ids embed the edition date, drop > 90 days */
  if (readIds.size > 2000) readIds = new Set([...readIds].slice(-1000));
  persist('dms-news-read', [...readIds]);
  render();
}

/* ===== Text-to-speech + pre-generated audio (audit fix 2026-12-25) =====
   Honest limits: iOS has NO Burmese speechSynthesis voice, so on iPhone
   the default voice cannot read Burmese intelligibly. When no Burmese
   voice exists we say so plainly ("ဤစက်မှာ မြန်မာအသံ မရှိပါ") and do
   not start gibberish playback on the first tap; a second tap forces
   the default voice for devices where the user still wants to try.
   The real fix for iPhone is pre-generated audio: if a story (or its
   executive_summary entry) carries an optional `audio_url`, that file
   is played with <audio> instead of speechSynthesis. `audio_url` may
   be https://, a same-site relative path (e.g. audio/2026-12-25-x.mp3),
   or a data:audio/... URI; absent field = old behaviour (compatible).
   speechSynthesis hardening: voiceschanged wait, ~150-char chunks
   (split on ။ then ၊/, then length), onerror on EVERY chunk resetting
   the button, cancel->speak delay (iOS race), Chrome keep-alive. */
let ttsAudio = null, ttsKeepAlive = null, ttsGen = 0, ttsForceId = '', ttsForceAt = 0;
function safeAudioUrl(u) {
  if (!u || typeof u !== 'string') return '';
  if (/^data:audio\//i.test(u)) return u;
  const abs = safeUrl(u); if (abs) return abs;
  if (/^[a-z][a-z0-9+.-]*:/i.test(u) || u.startsWith('//')) return '';
  return u; /* same-site relative path */
}
function audioUrlFor(n) {
  const own = safeAudioUrl(n && n.audio_url); if (own) return own;
  const e = (executiveSummary || []).find(x => x && x.id === (n && n.id));
  return safeAudioUrl(e && e.audio_url);
}
function pickVoice() {
  try {
    const voices = window.speechSynthesis.getVoices() || [];
    return voices.find(v => /^my([-_]|$)/i.test(v.lang || '')) || null;
  } catch { return null }
}
/* Chrome/Edge return [] from getVoices() until voiceschanged fires. */
function waitForVoices() {
  return new Promise(resolve => {
    if (!('speechSynthesis' in window)) return resolve();
    try { if ((window.speechSynthesis.getVoices() || []).length) return resolve(); } catch { return resolve(); }
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    try { window.speechSynthesis.addEventListener('voiceschanged', finish, { once: true }); } catch { }
    setTimeout(finish, 900);
  });
}
function chunkText(text, max) {
  max = max || 150;
  const sentences = String(text || '').match(/[^။]+။?/g) || [];
  const parts = [];
  sentences.forEach(sent => {
    let rest = sent.trim();
    while (rest.length > max) {
      let cut = -1;
      const window_ = rest.slice(0, max);
      ['၊', ',', ';', ' '].forEach(sep => { const i = window_.lastIndexOf(sep); if (i > max * 0.4 && i > cut) cut = i; });
      if (cut < 0) cut = max - 1;
      parts.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) parts.push(rest);
  });
  /* Merge short neighbours so we do not queue dozens of tiny utterances. */
  const merged = [];
  parts.filter(Boolean).forEach(part => {
    if (merged.length && merged[merged.length - 1].length + 1 + part.length <= max)
      merged[merged.length - 1] += ' ' + part;
    else merged.push(part);
  });
  return merged;
}
function setTtsButtons(playingId) {
  document.querySelectorAll('button[data-tts]').forEach(b => {
    const on = playingId && b.dataset.tts === playingId;
    b.textContent = on ? '■ ရပ်ရန်' : '▶ အသံဖြင့် ဖတ်ရန်';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}
function stopTTS() {
  ttsGen++;
  speakingId = null;
  if (ttsKeepAlive) { clearInterval(ttsKeepAlive); ttsKeepAlive = null; }
  try { if (window.speechSynthesis) window.speechSynthesis.cancel() } catch { }
  if (ttsAudio) { try { ttsAudio.pause(); } catch { } ttsAudio = null; }
  setTtsButtons(null);
}
async function toggleTTS(id, btn) {
  const note = $('ttsNote');
  const setNote = msg => { if (note) note.textContent = msg; };
  if (speakingId === id) { stopTTS(); setNote(''); return; }
  const n = getNews(id); if (!n) return;
  stopTTS();
  const gen = ++ttsGen;
  /* 1) Pre-generated audio wins whenever the data carries it. */
  const audioUrl = audioUrlFor(n);
  if (audioUrl) {
    const inReader = document.querySelector('audio[data-audio-id="' + id + '"]');
    ttsAudio = inReader || new Audio(audioUrl);
    if (!inReader) ttsAudio.src = audioUrl;
    speakingId = id; setTtsButtons(id);
    setNote('');
    ttsAudio.onended = () => { if (gen === ttsGen) { stopTTS(); setNote(''); } };
    ttsAudio.onerror = () => {
      if (gen !== ttsGen) return;
      stopTTS(); setNote('အသံဖိုင် ဖွင့်၍ မရပါ။'); toast('အသံဖိုင် ဖွင့်၍ မရပါ');
    };
    try { await ttsAudio.play(); }
    catch { if (gen === ttsGen) { stopTTS(); setNote('အသံဖိုင် ဖွင့်၍ မရပါ။'); } }
    return;
  }
  /* 2) speechSynthesis fallback. */
  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    setNote('မြန်မာအသံ မရှိပါ။');
    toast('မြန်မာအသံ မရှိပါ');
    return;
  }
  await waitForVoices();
  if (gen !== ttsGen) return;
  const voice = pickVoice();
  const forced = ttsForceId === id && Date.now() - ttsForceAt < 15000;
  if (!voice && !forced) {
    ttsForceId = id; ttsForceAt = Date.now();
    const msg = 'မြန်မာအသံ မရှိပါ။';
    setNote(msg); toast('မြန်မာအသံ မရှိပါ');
    return;
  }
  ttsForceId = '';
  setNote('');
  const execEntry = btn && btn.closest && btn.closest('.exec-item')
    ? (executiveSummary || []).find(x => x && x.id === id) : null;
  const text = n.title + '။ ' + ((execEntry && execEntry.summary) || n.summary);
  const chunks = chunkText(text, 150);
  speakingId = id; setTtsButtons(id);
  /* cancel() then speak() immediately loses the first utterance on iOS. */
  setTimeout(() => {
    if (gen !== ttsGen) return;
    chunks.forEach((chunk, i) => {
      const u = new SpeechSynthesisUtterance(chunk);
      u.lang = 'my-MM';
      if (voice) u.voice = voice;
      u.onerror = ev => {
        if (gen !== ttsGen) return;
        if (ev && (ev.error === 'canceled' || ev.error === 'interrupted')) return;
        stopTTS(); setNote('');
      };
      if (i === chunks.length - 1) u.onend = () => { if (gen === ttsGen) { stopTTS(); setNote(''); } };
      window.speechSynthesis.speak(u);
    });
    /* Chrome desktop pauses long speech after ~15s; nudge it. Not iOS. */
    if (!isIOS()) ttsKeepAlive = setInterval(() => {
      if (gen !== ttsGen) { clearInterval(ttsKeepAlive); ttsKeepAlive = null; return; }
      try {
        if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
          window.speechSynthesis.pause(); window.speechSynthesis.resume();
        }
      } catch { }
    }, 10000);
  }, 150);
}
/* Keep the reader <audio controls> and the TTS button in sync. */
document.addEventListener('pause', e => {
  const a = e.target;
  if (a && a.dataset && a.dataset.audioId && speakingId === a.dataset.audioId && !a.ended) {
    speakingId = null; setTtsButtons(null);
  }
}, true);
document.addEventListener('play', e => {
  const a = e.target;
  if (a && a.dataset && a.dataset.audioId) { speakingId = a.dataset.audioId; ttsAudio = a; setTtsButtons(speakingId); }
}, true);

function readerParagraphs(text) {
  const sentences = String(text || '').match(/[^။]+။?/g) || [String(text || '')];
  const paras = [];
  for (let i = 0; i < sentences.length; i += 2) paras.push(sentences.slice(i, i + 2).join(' ').trim());
  return paras.filter(Boolean).map((para, i) => '<p' + (i === 0 ? ' class="reader-lead"' : '') + '>' + esc(para) + '</p>').join('');
}
function openArticle(id) {
  const n = getNews(id); if (!n) return false;
  stopTTS();
  markRead(id);
  const related = relatedStories(n, 4);
  $('readerBody').innerHTML = '<div class="reader-body">' +
    '<div class="article-meta">' + tag(n) + '<span>' + displayDate(n) + ' · ' + n.mins + ' မိနစ်</span></div>' +
    '<h2>' + esc(n.title) + '</h2>' + imageFigure(n, 'reader-img', true) +
    readerParagraphs(n.summary) + cveCard(n) + tagChips(n) +
    '<div class="reader-note">' + sourceLink(n) + sourceLine(n) + '</div>' +
    '<div class="tts-row"><button class="tts-btn" data-tts="' + esc(id) + '" aria-pressed="false">▶ အသံဖြင့် ဖတ်ရန်</button>' +
    '<span class="tts-note" id="ttsNote"></span></div>' +
    (audioUrlFor(n)
      ? '<audio class="story-audio" controls preload="none" data-audio-id="' + esc(id) + '" src="' + esc(audioUrlFor(n)) + '"></audio>'
      : '') +
    (related.length
      ? '<section class="related"><h3>ဆက်စပ် သတင်းများ</h3>' + related.map(r =>
        '<button class="brief-row related-row" data-read="' + esc(r.x.id) + '"><span class="brief-body"><small>' +
        esc(getCat(r.x.cat).short) + ' · ' + displayDate(r.x) + (sourceName(r.x) ? ' · ' + esc(sourceName(r.x)) : '') +
        '</small><b>' + esc(r.x.title) + '</b></span></button>').join('') + '</section>'
      : '') +
    '<div class="article-footer" style="margin-top:20px"><span class="subtle">DMS NEWS MM</span>' +
    '<div class="article-actions"><button data-save="' + esc(id) + '" class="' + (bookmarks.has(id) ? 'saved' : '') + '" aria-label="Bookmark">' + (bookmarks.has(id) ? '★' : '☆') + '</button>' +
    '<button data-sharefb="' + esc(id) + '" aria-label="Share on Facebook">f</button>' +
    '<button data-sharetg="' + esc(id) + '" aria-label="Share on Telegram">➤</button>' +
    '<button data-share="' + esc(id) + '" aria-label="Copy link or share">↗</button></div></div></div>';
  if (!$('reader').open) $('reader').showModal();
  const rb = $('readerBody'); if (rb && rb.scrollTop !== undefined) rb.scrollTop = 0;
  return true;
}
function showError(msg) { const e = $('loadError'); e.textContent = 'ⓘ ' + msg; e.hidden = false }

/* Share chain: native sheet -> clipboard -> legacy copy. A rejected
   navigator.share (NotAllowedError in iOS modal/PWA/webview contexts)
   must fall through to copy, never swallow silently; only a user
   cancel (AbortError) stays quiet. */
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true } catch { }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch { return false }
}
async function shareArticle(n, href) {
  const data = { title: n.title, url: href };
  if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
    try { await navigator.share(data); return }
    catch (err) { if (err && err.name === 'AbortError') return }
  }
  toast(await copyText(n.title + '\n' + href) ? 'Link ကူးပြီးပြီ' : 'Link ကူးမရပါ');
}

document.addEventListener('click', async e => {
  const b = e.target.closest('button[data-view],button[data-read],button[data-save],button[data-share],button[data-sharefb],button[data-sharetg],button[data-bnav],button[data-cal-date],button[data-cal-nav],button[data-tag],button[data-tts],button[data-readfilter],button[data-market-retry]');
  if (!b) return;
  if (b.dataset.calNav) {
    calCursor.m += +b.dataset.calNav;
    if (calCursor.m < 0) { calCursor.m = 11; calCursor.y-- }
    if (calCursor.m > 11) { calCursor.m = 0; calCursor.y++ }
    renderCalendar(); return;
  }
  if (b.dataset.calDate) { loadArchive(b.dataset.calDate); return; }
  if (b.dataset.tts) { toggleTTS(b.dataset.tts, b); return; }
  if (b.dataset.tag) {
    stopTTS();
    if ($('reader').open) $('reader').close();
    query = b.dataset.tag; $('search').value = query; syncAdvInputs();
    runSearch();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  if (b.dataset.readfilter) { readFilter = b.dataset.readfilter; render(); return; }
  if (b.dataset.marketRetry !== undefined && b.hasAttribute('data-market-retry')) { marketState = 'idle'; render(); return; }
  if (b.dataset.bnav) {
    const k = b.dataset.bnav;
    if (k === 'home') changeView('all');
    else if (k === 'archive') changeView('archive');
    else if (k === 'health') changeView('health');
    else if (k === 'market') changeView('market');
    else if (k === 'sections') { $('sidebar').classList.add('open'); $('backdrop').hidden = false }
    else if (k === 'search') { window.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(() => $('search').focus(), 350) }
    else if (k === 'theme') { theme = theme === 'dark' ? 'light' : 'dark'; setTheme() }
    return;
  }
  if (b.dataset.view) { changeView(b.dataset.view); return; }
  if (b.dataset.read) { openArticle(b.dataset.read); return; }
  if (b.dataset.save) {
    const id = b.dataset.save;
    bookmarks.has(id) ? bookmarks.delete(id) : bookmarks.add(id);
    persist('dms-news-saved', [...bookmarks]);
    render();
    if ($('reader').open) openArticle(id);
    toast(bookmarks.has(id) ? 'သိမ်းပြီး' : 'ဖယ်ပြီး');
    return;
  }
  const shareId = b.dataset.share || b.dataset.sharefb || b.dataset.sharetg;
  if (shareId) {
    const n = getNews(shareId); if (!n) return;
    const url = new URL(location.href); url.hash = 'article=' + n.id;
    const u = encodeURIComponent(url.href), t = encodeURIComponent(n.title);
    /* window.open can silently return null in iOS standalone PWA /
       in-app webviews; fall back to same-tab navigation so the tap
       always does something. */
    const openShare = href => { if (!window.open(href, '_blank', 'noopener')) location.href = href };
    if (b.dataset.sharefb) { openShare('https://www.facebook.com/sharer/sharer.php?u=' + u); return; }
    if (b.dataset.sharetg) { openShare('https://t.me/share/url?url=' + u + '&text=' + t); return; }
    await shareArticle(n, url.href);
  }
});

$('focusBtn').onclick = () => setFocus(!focusMode);
$('focusReader').onclick = () => setFocus(!focusMode);
$('focusExit').onclick = () => setFocus(false);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && focusMode && !$('reader').open) setFocus(false) });
$('theme').onclick = () => { theme = theme === 'dark' ? 'light' : 'dark'; setTheme() };
$('font').onclick = () => { fontSize = fontSize === 16 ? 18 : fontSize === 18 ? 20 : 16; setFont(); toast('စာလုံးအရွယ် ' + fontSize + 'px') };
$('search').oninput = e => { query = e.target.value.trim(); if ($('advKeyword')) $('advKeyword').value = query; runSearch() };
/* Advanced search bindings (keyword + category + date range, latest+archive) */
if ($('advToggle')) $('advToggle').onclick = () => {
  const p = $('advPanel'); p.hidden = !p.hidden;
  $('advToggle').setAttribute('aria-expanded', String(!p.hidden));
  if (!p.hidden && $('advKeyword')) $('advKeyword').focus();
};
if ($('advKeyword')) $('advKeyword').oninput = e => { query = e.target.value.trim(); $('search').value = query; runSearch() };
if ($('advCat')) $('advCat').onchange = e => { adv.cat = e.target.value; runSearch() };
if ($('advFrom')) $('advFrom').onchange = e => { adv.from = e.target.value; runSearch() };
if ($('advTo')) $('advTo').onchange = e => { adv.to = e.target.value; runSearch() };
if ($('advClear')) $('advClear').onclick = () => {
  query = ''; $('search').value = ''; adv = { cat: 'all', from: '', to: '' }; syncAdvInputs(); render();
};
$('cardMode').onclick = () => { mode = 'card'; persist('dms-news-mode', mode); render() };
$('listMode').onclick = () => { mode = 'list'; persist('dms-news-mode', mode); render() };
$('archiveDate').onchange = e => loadArchive(e.target.value);
$('menu').onclick = () => { $('sidebar').classList.toggle('open'); $('backdrop').hidden = !$('sidebar').classList.contains('open') };
$('backdrop').onclick = closeMenu;
$('home').onclick = e => { e.preventDefault(); changeView('all') };
$('closeReader').onclick = () => $('reader').close();
$('reader').addEventListener('click', e => { if (e.target === $('reader')) $('reader').close() });
$('reader').addEventListener('close', stopTTS);

function renderBreaking() {
  const el = $('breaking');
  const b = breaking || latest.find(n => n.breaking);
  if (!b || !b.title) { el.hidden = true; el.innerHTML = ''; return; }
  const u = safeUrl(b.url || b.source_url);
  el.innerHTML = '<span class="breaking-label">အရေးပေါ်သတင်း</span>' +
    (u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(b.title) + ' ↗</a>' : '<span>' + esc(b.title) + '</span>');
  el.hidden = false;
}
/* ===== Market tab (ဈေးနှုန်းများ) =====
   Gold / USD / fuel prices are NOT shown on the homepage/main view.
   data/market.json is fetched lazily, only when this tab is first
   opened (daily cron still writes the same file, unchanged). Values,
   notes, source and date are rendered exactly as the data carries
   them; a failed fetch shows an honest error, never invented prices. */
function marketCard(label, item) {
  if (!item || !item.value) return '';
  return '<div class="market-card"><small>' + esc(label) + '</small><b>' + esc(item.value) +
    '</b><span>' + esc(item.note || '') + '</span></div>';
}
function renderMarket() {
  const el = $('marketSection'); if (!el) return;
  const back = '<button class="market-back" data-view="all">← သတင်းများ</button>';
  let body = '';
  if (marketState === 'loading' || marketState === 'idle') {
    body = '<p class="market-note">…</p>';
  } else if (marketState === 'error' || !market) {
    body = '<p class="market-note">ဈေးနှုန်း ဖတ်၍ မရပါ။</p>' +
      '<button class="market-back" data-market-retry>↻ ထပ်စမ်းရန်</button>';
  } else {
    const m = market;
    const money = marketCard('ရွှေ (၁ ကျပ်သား)', m.gold) +
      marketCard('USD (အပြင်ဈေး)', m.usd_parallel) +
      marketCard('USD (CBM)', m.usd_official);
    const fuel = (m.fuel || []).map(f => marketCard(f.label || '', f)).join('');
    const mDate = (String(m.updated || '').match(/\d{4}-\d{2}-\d{2}/) || [''])[0];
    const today = yangonNow().date;
    const staleBadge = !mDate
      ? '<p class="market-stale" role="alert">⚠ ရက်စွဲ မသိရပါ</p>'
      : mDate !== today
        ? '<p class="market-stale" role="alert">⚠ ' + esc(mDate) + ' ဈေးနှုန်း — ယနေ့ဈေး မဟုတ်ပါ</p>'
        : '<p class="market-date">' + esc(mDate) + '</p>';
    body = staleBadge +
      (money ? '<h3 class="market-sub">ရွှေနှင့် ဒေါ်လာ</h3><div class="market-grid">' + money + '</div>' : '') +
      (fuel ? '<h3 class="market-sub">လောင်စာဆီ</h3><div class="market-grid">' + fuel + '</div>' : '') +
      (!money && !fuel ? '<p class="market-note">ဈေးနှုန်း မရှိပါ။</p>' : '') +
      ((m.updated || m.source)
        ? '<p class="market-src">' + (m.updated ? esc(m.updated) : '') +
          (m.updated && m.source ? ' · ' : '') + (m.source ? esc(m.source) : '') + '</p>'
        : '');
  }
  el.innerHTML = '<div class="section-top"><h2>ဈေးနှုန်းများ</h2><span class="subtle">GOLD · USD · FUEL</span></div>' +
    back + body + back;
}
async function loadMarket() {
  if (marketState === 'loading' || marketState === 'ready') return;
  marketState = 'loading'; renderMarket();
  try {
    market = await fetchJson('data/market.json');
    marketState = 'ready';
  } catch { market = null; marketState = 'error'; }
  renderMarket();
}


/* ===== V2.0 PWA: service worker, install, notifications =====
   Honest limits: there is no push server. Notifications are local only —
   when the app is open, reopened, or brought back to the foreground we
   check data/health.json and notify once if the edition advanced.
   Nothing arrives while the app is fully closed. On iOS, real Web Push
   would need the installed PWA on iOS 16.4+ plus a push server (not
   implemented). Permission is only requested from the opt-in button. */
const isPreview = !!window.__DMS_EMBEDDED__;
const isStandalone = () =>
  (window.matchMedia && matchMedia('(display-mode: standalone)').matches) ||
  window.navigator.standalone === true;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let deferredInstall = null;

function registerSW() {
  if (isPreview || !('serviceWorker' in navigator)) return;
  const okHost = location.protocol === 'https:' ||
    ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!okHost) return; /* file:// preview: fail silently */
  const hadController = !!navigator.serviceWorker.controller;
  let updateToastShown = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !updateToastShown) {
      updateToastShown = true;
      toast('Update ရပြီ — refresh လုပ်ပါ');
    }
  });
  navigator.serviceWorker.register('sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller && !updateToastShown) {
          updateToastShown = true;
          toast('Update ရပြီ — refresh လုပ်ပါ');
        }
      });
    });
  }).catch(() => {});
}

function pwaPanelVisible() {
  if (stored('dms-news-pwa-dismissed', false) && !isPreview) return false;
  if (isPreview) return true;
  if (deferredInstall) return true;
  if (isIOS() && !isStandalone()) return true;
  if ('Notification' in window && Notification.permission === 'default') return true;
  return false;
}
function renderPwa() {
  const panel = $('pwaPanel'); if (!panel) return;
  panel.hidden = !pwaPanelVisible();
  const installBtn = $('pwaInstall'), notifyBtn = $('pwaNotify');
  if (installBtn) {
    installBtn.hidden = !(deferredInstall || isPreview);
    installBtn.disabled = !deferredInstall;
    installBtn.textContent = '⬇ Install';
  }
  const ios = $('pwaIos');
  if (ios) ios.hidden = !((isIOS() && !isStandalone()) || isPreview);
  if (notifyBtn) {
    if (isPreview) {
      notifyBtn.hidden = false; notifyBtn.disabled = true;
      notifyBtn.textContent = '🔔 အသိပေးချက်';
    } else if (!('Notification' in window)) {
      notifyBtn.hidden = false; notifyBtn.disabled = true;
      notifyBtn.textContent = '🔔 အသိပေးချက်';
    } else if (Notification.permission === 'granted') {
      notifyBtn.hidden = false; notifyBtn.disabled = true;
      notifyBtn.textContent = '🔔 အသိပေးချက် ✓';
    } else if (Notification.permission === 'denied') {
      notifyBtn.hidden = false; notifyBtn.disabled = true;
      notifyBtn.textContent = '🔔 အသိပေးချက် ✕';
    } else {
      notifyBtn.hidden = false; notifyBtn.disabled = false;
      notifyBtn.textContent = '🔔 အသိပေးချက်';
    }
  }
  const st = $('pwaStatus'); if (st) st.hidden = true;
}

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); deferredInstall = e; renderPwa();
});
window.addEventListener('appinstalled', () => {
  deferredInstall = null; toast('Install ပြီးပါပြီ'); renderPwa();
});

function bindPwa() {
  const installBtn = $('pwaInstall'), notifyBtn = $('pwaNotify');
  if (installBtn) installBtn.onclick = async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    try { await deferredInstall.userChoice; } catch { }
    deferredInstall = null; renderPwa();
  };
  if (notifyBtn) notifyBtn.onclick = async () => {
    if (!('Notification' in window) || isPreview) return;
    let perm = Notification.permission;
    if (perm === 'default') {
      try { perm = await Notification.requestPermission(); } catch { }
    }
    if (perm === 'granted') {
      persist('dms-news-notify-optin', true);
      if (editionDate) persist('dms-news-last-edition', editionDate);
      toast('အသိပေးချက် ဖွင့်ပြီး');
    }
    renderPwa();
  };
  const dismiss = $('pwaDismiss');
  if (dismiss) dismiss.onclick = () => {
    persist('dms-news-pwa-dismissed', true);
    const panel = $('pwaPanel'); if (panel) panel.hidden = true;
  };
  const reopen = $('pwaReopen');
  if (reopen) reopen.onclick = () => {
    persist('dms-news-pwa-dismissed', false);
    renderPwa();
    const panel = $('pwaPanel');
    if (panel) { panel.hidden = false; panel.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkNewEdition();
  });
  setInterval(checkNewEdition, 30 * 60 * 1000);
}

let lastEditionCheck = 0;
async function checkNewEdition() {
  if (isPreview || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  if (!stored('dms-news-notify-optin', false)) return;
  const now = Date.now();
  if (now - lastEditionCheck < 60 * 1000) return;
  lastEditionCheck = now;
  try {
    const r = await fetch('data/health.json?fresh=' + now, { cache: 'no-store' });
    if (!r.ok) return;
    const h = await r.json();
    const ed = h && h.edition_date;
    if (!ed) return;
    const seen = stored('dms-news-last-edition', '');
    if (!seen) { persist('dms-news-last-edition', ed); return; }
    if (ed > seen) {
      persist('dms-news-last-edition', ed);
      try {
        new Notification('DMS News MM', {
          body: ed + ' edition',
          icon: 'icon-192.png', tag: 'dms-edition-' + ed
        });
      } catch { }
      toast('📰 ' + ed + ' edition');
    }
  } catch { }
}

/* Share deep link #article=<id>: resolve against latest first, then
   load archive editions (archive-index) and resolve there; if the id
   is nowhere, say so clearly instead of silently doing nothing. */
async function openFromHash() {
  if (!location.hash.startsWith('#article=')) return;
  let id = location.hash.slice(9);
  try { id = decodeURIComponent(id); } catch { }
  if (!id) return;
  if (openArticle(id)) return;
  toast('ရှာနေသည်…');
  await loadAllArchive();
  if (!openArticle(id)) {
    showError('သတင်း မတွေ့ပါ။');
    toast('သတင်း မတွေ့ပါ');
  }
}
window.addEventListener('hashchange', openFromHash);

async function init() {
  const fb = $('jsFallback'); if (fb) fb.hidden = true;
  setTheme(); setFont(); setFocus(focusMode);
  registerSW(); bindPwa(); renderPwa();
  try {
    if ('speechSynthesis' in window)
      window.speechSynthesis.addEventListener('voiceschanged', () => { pickVoice(); });
  } catch { }
  try {
    const [j, idx, h] = await Promise.all([
      fetchJson('data/latest.json'),
      fetchJson('data/archive-index.json').catch(() => ({ editions: [] })),
      fetchJson('data/health.json').catch(() => null)
    ]);
    health = h;
    latest = j.articles || [];
    breaking = j.breaking || null;
    executiveSummary = Array.isArray(j.executive_summary) ? j.executive_summary : [];
    editionDate = j.edition_date || '';
    updatedAt = j.updated_at || '';
    editions = idx.editions || [];
    renderBreaking();
    $('editionDate').textContent = editionDate
      ? new Date(editionDate + 'T00:00:00+06:30').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Yangon' }).toUpperCase()
      : '';
    $('updatedAt').textContent = 'Update · ' + (updatedAt ? updatedAt.slice(0, 16).replace('T', ' ') : editionDate) + ' MMT';
    initNav(); renderHealth(); render(); renderPwa();
    if (editionDate && !stored('dms-news-last-edition', ''))
      persist('dms-news-last-edition', editionDate);
    checkNewEdition();
    loadRecentArchive(); /* trending / related / weekly pool, in background */
    openFromHash();
  } catch (err) {
    showError('သတင်း ဖတ်၍ မရပါ။');
    initNav(); render();
  }
}
init();
