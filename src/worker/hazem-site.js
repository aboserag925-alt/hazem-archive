'use strict';

/**
 * موقع أرشيف د/ حازم طه إسماعيل — نسخة إنتاج (نسخة واحدة لكل حلقة).
 *
 * المسارات على أي مضيف:
 *   /hazem/                     الغلاف (الأرشيف كامل + بحث فوري + تصفية)
 *   /hazem/lesson/<id>          صفحة الحلقة
 *   /hazem/series/<slug>        صفحة السلسلة
 *   /hazem/about                عن الشيخ (مكان النبذة جاهز)
 *   /hazem/articles             مقالاته في الصحافة: صورة الصفحة ونصها المستخرج
 *   /hazem/sitemap.xml          خريطة الموقع لكل الحلقات
 *   /hazem/robots.txt           سماح بالفهرسة
 *
 * وعلى المضيف المخصص (HAZEM_HOSTS) تُخدم نفس الصفحات من الجذر: / و /lesson/<id> … إلخ،
 * حتى يصبح نشر الدومين خطوة واحدة بلا أي تغيير في الكود.
 *
 * لا هوية «حارس» هنا: لا شعار أخضر، ولا صورة أو اسم أي شيخ آخر.
 */

export const HAZEM_BASE = '/hazem';
const DATA_ASSET = '/hazem/archive.json';
const SITE_ASSET = '/hazem/site.json';
const ARTICLES_ASSET = '/hazem/articles.json';
const DALIEL_ASSET = '/hazem/daliel.json';
const ARTICLES_IMG_DIR = '/articles-img/';
const PORTRAIT_ASSET = '/hazem/portrait.jpg';
const ICON_ASSET = '/hazem/icon-192.png';
const LESSON_RE = /^\/lesson\/(\d{1,9})\/?$/;
const SERIES_RE = /^\/series\/([a-z0-9-]{2,40})\/?$/;
const STATIC_ASSETS = new Set(['/styles.css', '/fonts.css', '/portrait.jpg', '/icon-192.png', '/favicon.png', '/archive.json']);

// أول قاعدة مطابقة (على العنوان المطبَّع) تحدّد سلسلة الحلقة. الترتيب مقصود:
// «صيد القلم» قبل «نقد كتب»، و«النبي في عيون الشيعة» قبل «نقد كتب» لتداخل العناوين.
const SERIES_RULES = [
  { slug: 'dardsh', name: 'دردش مباشر', match: ['دردش'] },
  { slug: 'taqiyya-wal-bunduqiyya', name: 'التقية والبندقية', match: ['التقيه والبندقيه', 'برنامج التقيه'] },
  { slug: 'tashayyu-taht-al-mijhar', name: 'التشيع تحت المجهر', match: ['التشيع تحت المجهر'] },
  { slug: 'sayd-al-qalam', name: 'صيد القلم', match: ['صيد القلم'] },
  { slug: 'nabi-fi-uyun', name: 'النبي في عيون الشيعة', match: ['النبي في عيون'] },
  { slug: 'qala-shia', name: 'قال الشيعة', match: ['قال الشيعه'] },
  { slug: 'sardab', name: 'السرداب — حوارات', match: ['السرداب', 'محمد بساط'] },
  { slug: 'naqd-kutub', name: 'نقد كتب', match: ['نقد كتاب'] }
];

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// تطبيع العنوان للبحث: نفس الدالة في المتصفح (مكتوبة في السكربت المضمّن بنفس الحروف).
function normAr(value) {
  return String(value || '')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[^\u0621-\u064Aa-zA-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}

function arDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return String(iso || '');
  return Number(m[3]) + ' ' + (MONTHS[Number(m[2]) - 1] || '') + ' ' + m[1];
}

// الريبو مستقل: الأرشيف هو الموقع كله، فكل المسارات من الجذر.
export function hazemBase() {
  return '';
}

// معاينات المنصة (workers.dev / pages.dev) تبقى بلا فهرسة حتى ربط نطاق الشيخ.
export function isPreviewHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return /\.workers\.dev$/.test(host) || /\.pages\.dev$/.test(host);
}

async function readAsset(env, origin, path) {
  const assets = env && env.ASSETS;
  if (!assets || typeof assets.fetch !== 'function') return null;
  try {
    const response = await assets.fetch(new Request(new URL(path, origin).href));
    return response && response.ok ? response : null;
  } catch { return null; }
}

async function loadSite(env, origin) {
  const [dataRes, siteRes] = await Promise.all([
    readAsset(env, origin, DATA_ASSET),
    readAsset(env, origin, SITE_ASSET)
  ]);
  if (!dataRes) return null;
  let data = null;
  try { data = await dataRes.json(); } catch { return null; }
  if (!data || !Array.isArray(data.videos)) return null;
  let site = {};
  if (siteRes) { try { site = (await siteRes.json()) || {}; } catch { site = {}; } }
  return { videos: data.videos, site };
}

// مقالات الجريدة: ملف منفصل حتى لا يُحمَّل مع كل صفحة.
async function loadDaliel(env, origin) {
  const res = await readAsset(env, origin, DALIEL_ASSET);
  if (!res) return { items: [] };
  let doc = null;
  try { doc = await res.json(); } catch { return { items: [] }; }
  if (!doc || !Array.isArray(doc.items)) return { items: [] };
  return doc;
}

async function loadArticles(env, origin) {
  const res = await readAsset(env, origin, ARTICLES_ASSET);
  if (!res) return { items: [] };
  let doc = null;
  try { doc = await res.json(); } catch { return { items: [] }; }
  if (!doc || !Array.isArray(doc.items)) return { items: [] };
  return doc;
}

function seriesFor(normalizedTitle) {
  for (const rule of SERIES_RULES) {
    if (rule.match.some((phrase) => normalizedTitle.includes(phrase))) return rule;
  }
  return null;
}

function buildModel(videos) {
  const items = videos.map((video) => {
    const titleNorm = normAr(video.t);
    const series = seriesFor(titleNorm);
    return {
      id: Number(video.id),
      t: String(video.t || ''),
      d: String(video.d || ''),
      year: String(video.d || '').slice(0, 4),
      img: String(video.img || video.th || ''),
      th: String(video.th || ''),
      yt: video.yt ? String(video.yt) : '',
      source_channel: String(video.source_channel || ''),
      src: String(video.src || ''),
      views: Number(video.v || 0),
      titleNorm,
      series,
      // هل يحمل العنوان رقم حلقة بنفسه؟ («الحلقة 23» أو «ح 4» أو «الحلقة الأولى»)
      ownEpisodeNumber: (() => {
        const digits = /الحلقه\s*(?:رقم\s*)?(\d{1,3})/.exec(titleNorm);
        if (digits) return Number(digits[1]);
        if (/الحلقه/.test(titleNorm) || /(?:^|\s)(?:ح|ج)\s*\d/.test(titleNorm)) return -1;
        return 0;
      })()
    };
  });
  items.sort((a, b) => (a.d === b.d ? b.id - a.id : (a.d < b.d ? 1 : -1)));
  const byId = new Map(items.map((item) => [item.id, item]));
  const years = [...new Set(items.map((item) => item.year).filter(Boolean))].sort().reverse();
  const seriesList = SERIES_RULES.map((rule) => {
    const list = items.filter((item) => item.series && item.series.slug === rule.slug);
    return { ...rule, count: list.length, items: list };
  }).filter((entry) => entry.count > 0);
  // رقم الحلقة داخل سلسلتها: ترتيب الأرشيف نفسه (المعرّف يطابق ترتيب التاريخ)،
  // فيأخذ كل درس رقمه وروابط الحلقة السابقة والتالية داخل السلسلة.
  for (const entry of seriesList) {
    const ordered = entry.items.slice().sort((a, b) => a.id - b.id);
    ordered.forEach((item, index) => {
      item.episode = index + 1;
      item.episodeCount = ordered.length;
      item.prevInSeries = ordered[index - 1] || null;
      item.nextInSeries = ordered[index + 1] || null;
    });
    entry.ordered = ordered;
    entry.first = ordered[0] || null;
    entry.last = ordered[ordered.length - 1] || null;
  }
  // جيران الحلقة في الأرشيف كله (الأحدث أولًا) لمن ليست له سلسلة.
  items.forEach((item, index) => {
    item.archiveNewer = items[index - 1] || null;
    item.archiveOlder = items[index + 1] || null;
  });
  return { items, byId, years, seriesList };
}

/* ============================ الهيكل العام ============================ */

function pageHead({ site, base, origin, title, description, canonical, image, imageAlt, type, jsonLd, extraHead, noindex, preconnect }) {
  // معاينات المنصة بلا فهرسة تلقائيًا؛ أي نطاق حقيقي يُفهرس.
  if (noindex === undefined) {
    try { noindex = isPreviewHost(new URL(origin).hostname); } catch { noindex = false; }
  }
  const siteName = site.siteName || 'الموقع الرسمي للدكتور حازم طه إسماعيل';
  const img = image || (origin + base + '/portrait.jpg');
  return '<!doctype html><html lang="ar" dir="rtl"><head>' +
    '<meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + esc(title) + '</title>' +
    '<meta name="description" content="' + esc(description) + '">' +
    '<link rel="canonical" href="' + esc(canonical) + '">' +
    '<meta name="robots" content="' + (noindex ? 'noindex,follow' : 'index,follow,max-image-preview:large,max-snippet:-1') + '">' +
    /* خط المتن يُحمَّل مبكرًا حتى لا تتأخر أول جملة ظاهرة على الشاشة */
    '<link rel="preload" href="' + base + '/fonts/plex-arabic-400.woff2" as="font" type="font/woff2" crossorigin>' +
    (Array.isArray(preconnect) ? preconnect.map((href) => '<link rel="preconnect" href="' + esc(href) + '">').join('') : '') +
    '<meta name="theme-color" content="#F7F8FA">' +
    '<link rel="icon" href="' + base + '/icon-192.png" type="image/png">' +
    '<link rel="apple-touch-icon" href="' + base + '/icon-192.png">' +
    '<link rel="stylesheet" href="' + base + '/fonts.css">' +
    '<link rel="stylesheet" href="' + base + '/styles.css">' +
    '<meta property="og:type" content="' + esc(type || 'website') + '">' +
    '<meta property="og:site_name" content="' + esc(siteName) + '">' +
    '<meta property="og:locale" content="ar_AR">' +
    '<meta property="og:title" content="' + esc(title) + '">' +
    '<meta property="og:description" content="' + esc(description) + '">' +
    '<meta property="og:url" content="' + esc(canonical) + '">' +
    '<meta property="og:image" content="' + esc(img) + '">' +
    '<meta property="og:image:secure_url" content="' + esc(img) + '">' +
    '<meta property="og:image:alt" content="' + esc(imageAlt || site.name || siteName) + '">' +
    (image && /daliel\.net/.test(img) ? '<meta property="og:image:width" content="1024"><meta property="og:image:height" content="576">' : '<meta property="og:image:width" content="512"><meta property="og:image:height" content="512">') +
    '<meta name="twitter:card" content="summary_large_image">' +
    '<meta name="twitter:title" content="' + esc(title) + '">' +
    '<meta name="twitter:description" content="' + esc(description) + '">' +
    '<meta name="twitter:image" content="' + esc(img) + '">' +
    (jsonLd ? '<script type="application/ld+json">' + JSON.stringify(jsonLd) + '</script>' : '') +
    (extraHead || '') +
    '</head><body>' +
    '<a class="skip" href="#main">تجاوز إلى المحتوى</a>';
}

const YT_ICON = '<svg class="yt-ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.6 7.2a2.5 2.5 0 0 0-1.76-1.77C18.25 5 12 5 12 5s-6.25 0-7.84.43A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.76 1.77C5.75 19 12 19 12 19s6.25 0 7.84-.43a2.5 2.5 0 0 0 1.76-1.77A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8ZM10 15.5v-7l6 3.5-6 3.5Z"/></svg>';

// زر القناة على يوتيوب: يُستخدم في الهيدر والفوتر وصفحة «عن الشيخ».
function ytButton(site, extraClass) {
  if (!site || !site.youtube) return '';
  return '<a class="yt-btn' + (extraClass ? ' ' + extraClass : '') + '" href="' + esc(site.youtube) + '" target="_blank" rel="noopener">' +
    YT_ICON + '<span>القناة على يوتيوب</span></a>';
}

function topbar(site, base, active) {
  const link = (href, label, key) =>
    '<a href="' + href + '"' + (active === key ? ' aria-current="page"' : '') + '>' + label + '</a>';
  return '<header class="topbar"><div class="wrap">' +
    '<a class="brand" href="' + base + '/">' +
    '<span class="avatar" aria-hidden="true">' +
    '<img src="' + base + '/portrait.jpg" alt="" width="44" height="44" decoding="async" onerror="this.remove()">' +
    '<span class="mono">ح</span>' +
    '</span>' +
    '<span><b>' + esc(site.name || 'د/ حازم طه إسماعيل') + '</b><small>' + esc(site.tagline || 'حلقات ودروس وكتب') + '</small></span>' +
    '</a>' +
    '<nav class="nav" aria-label="التنقل">' +
    link(base + '/#archive', 'الحلقات', 'archive') +
    link(base + '/#series', 'السلاسل', 'series') +
    link(base + '/books', 'كتب', 'books') +
    link(base + '/articles', 'مقالات', 'articles') +
    link(base + '/about', 'عن الشيخ', 'about') +
    '</nav>' +
    ytButton(site, 'topbar-yt') +
    '</div></header>';
}

function pageFoot(site, base, origin) {
  const sourceUrl = (site.source && site.source.url) || '';
  const sourceName = (site.source && site.source.name) || '';
  return '<footer><div class="wrap">' +
    '<p>المصدر الأصلي للحلقات: ' + (sourceUrl ? '<a href="' + esc(sourceUrl) + '" rel="noopener nofollow" target="_blank">' + esc(sourceName) + '</a>' : esc(sourceName)) +
    '</p>' +
    (site.youtube ? '<p class="foot-yt">' + ytButton(site) + '</p>' : '') +
    '<p class="fine">الفيديوهات تُعرض من مصادرها الأصلية ولا تُعاد استضافتها. الحقوق محفوظة لأصحابها.</p>' +
    '<p class="fine"><a href="' + base + '/about">عن الشيخ</a> · <a href="' + base + '/sitemap.xml">خريطة الموقع</a></p>' +
    '</div></footer>' +
    '</body></html>';
}

/* ============================ المكوّنات ============================ */

function card(item, base, priority) {
  const series = item.series ? '<span class="s">' + esc(item.series.name) + '</span>' : '';
  const source = item.source_channel === 'قناة الندى الفضائية ' ? '<span class="source-channel">المصدر: قناة الندى الفضائية</span>' : '';
  return '<li class="card" data-t="' + esc(item.titleNorm) + '" data-y="' + esc(item.year) + '" data-s="' + esc(item.series ? item.series.slug : '') + '">' +
    '<a href="' + base + '/lesson/' + item.id + '">' +
    '<span class="thumb">' +
    '<img src="' + esc(item.img) + '" alt="" ' + (priority ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"') + ' decoding="async" width="1024" height="576" onerror="this.style.visibility=\'hidden\'">' +
    '<span class="play" aria-hidden="true"></span>' +
    '</span>' +
    '<span class="body"><span class="title">' + esc(item.t) + '</span>' +
    '<span class="meta"><span>' + esc(arDate(item.d)) + '</span>' + series + source + '</span></span>' +
    '</a></li>';
}

// الشبكة في الغلاف هي وحدها التي تحمل المعرّفات التي يستخدمها سكربت البحث والتصفية.
function grid(items, base, options) {
  const opts = options || {};
  const id = opts.id ? ' id="' + esc(opts.id) + '"' : '';
  const priority = Number(opts.priority) || 0;
  return '<ul class="grid"' + id + '>' +
    items.map((item, index) => card(item, base, index < priority)).join('') + '</ul>' +
    (opts.empty ? '<p class="empty" id="empty" hidden>لا توجد حلقات مطابقة لهذا البحث.</p>' : '');
}

const FILTER_SCRIPT = `
(function(){
  var grid = document.getElementById('grid');
  if (!grid) return;
  var cards = [].slice.call(grid.querySelectorAll('.card'));
  var input = document.getElementById('q');
  var count = document.getElementById('count');
  var empty = document.getElementById('empty');
  var state = { year: 'all', series: 'all', query: '' };
  function norm(value){
    return String(value || '')
      .replace(/[\\u064B-\\u0652\\u0670\\u0640]/g, '')
      .replace(/[\\u0623\\u0625\\u0622\\u0671]/g, '\\u0627').replace(/\\u0649/g, '\\u064A')
      .replace(/\\u0624/g, '\\u0648').replace(/\\u0626/g, '\\u064A').replace(/\\u0629/g, '\\u0647')
      .replace(/[^\\u0621-\\u064Aa-zA-Z0-9 ]/g, ' ')
      .replace(/\\s+/g, ' ').trim().toLowerCase();
  }
  function apply(){
    var terms = state.query ? state.query.split(' ').filter(Boolean) : [];
    var shown = 0;
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var ok = (state.year === 'all' || card.dataset.y === state.year) &&
               (state.series === 'all' || card.dataset.s === state.series);
      if (ok && terms.length) {
        var hay = card.dataset.t || '';
        for (var j = 0; j < terms.length; j++) { if (hay.indexOf(terms[j]) === -1) { ok = false; break; } }
      }
      card.hidden = !ok;
      if (ok) shown++;
    }
    if (count) count.textContent = shown ? ('يعرض ' + shown + ' من ' + cards.length + ' حلقة') : 'لا نتائج';
    if (empty) empty.hidden = shown !== 0;
  }
  if (input) {
    input.addEventListener('input', function(){ state.query = norm(input.value); apply(); });
  }
  var chips = document.querySelectorAll('.chip[data-kind]');
  for (var k = 0; k < chips.length; k++) {
    chips[k].addEventListener('click', function(event){
      var chip = event.currentTarget;
      var kind = chip.dataset.kind;
      state[kind] = chip.dataset.value;
      var group = document.querySelectorAll('.chip[data-kind="' + kind + '"]');
      for (var g = 0; g < group.length; g++) group[g].setAttribute('aria-pressed', String(group[g] === chip));
      apply();
    });
  }
  var params = new URLSearchParams(location.search);
  var initial = params.get('q');
  if (initial && input) { input.value = initial; state.query = norm(initial); apply(); }
})();
`;

const DALIEL_SCRIPT = `
(function(){
  var table = document.getElementById('daliel-table');
  if (!table) return;
  var rows = [].slice.call(table.querySelectorAll('tbody tr'));
  var input = document.getElementById('dq');
  var select = document.getElementById('ds');
  var count = document.getElementById('dcount');
  var empty = document.getElementById('dempty');
  var state = { section: 'all', query: '' };
  function norm(value){
    return String(value || '')
      .replace(/[\\u064B-\\u0652\\u0670\\u0640]/g, '')
      .replace(/[\\u0623\\u0625\\u0622\\u0671]/g, '\\u0627').replace(/\\u0649/g, '\\u064A')
      .replace(/\\u0624/g, '\\u0648').replace(/\\u0626/g, '\\u064A').replace(/\\u0629/g, '\\u0647')
      .replace(/[^\\u0621-\\u064Aa-zA-Z0-9 ]/g, ' ')
      .replace(/\\s+/g, ' ').trim().toLowerCase();
  }
  var totalLinks = 0;
  for (var r = 0; r < rows.length; r++) {
    var cell = rows[r].querySelector('.dt');
    rows[r].dataset.t = norm(cell ? cell.textContent : '');
    totalLinks += rows[r].querySelectorAll('.dt a').length;
  }
  function apply(){
    var terms = state.query ? state.query.split(' ').filter(Boolean) : [];
    var shown = 0, shownLinks = 0;
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var sections = (row.dataset.s || '').split('|');
      var ok = state.section === 'all' || sections.indexOf(state.section) !== -1;
      if (ok && terms.length) {
        var hay = row.dataset.t || '';
        for (var j = 0; j < terms.length; j++) { if (hay.indexOf(terms[j]) === -1) { ok = false; break; } }
      }
      row.hidden = !ok;
      if (ok) { shown++; shownLinks += row.querySelectorAll('.dt a').length; }
    }
    if (count) count.textContent = shown
      ? ('يعرض ' + shown + ' من ' + rows.length + ' عنوانًا · ' + shownLinks + ' من ' + totalLinks + ' رابطًا')
      : '';
    if (empty) empty.hidden = shown !== 0;
  }
  if (input) input.addEventListener('input', function(){ state.query = norm(input.value); apply(); });
  if (select) select.addEventListener('change', function(){ state.section = select.value; apply(); });
  apply();
})();
`;

function chipsRow(kind, label, entries, activeValue) {
  return '<div class="row"><span class="label">' + esc(label) + '</span>' +
    entries.map((entry) =>
      '<button type="button" class="chip" data-kind="' + kind + '" data-value="' + esc(entry.value) + '" aria-pressed="' +
      (entry.value === activeValue ? 'true' : 'false') + '">' + esc(entry.label) + '</button>').join('') +
    '</div>';
}

function bioBlock(site, base) {
  const bio = site.bio || {};
  const paragraphs = Array.isArray(bio.intro) ? bio.intro.filter(Boolean) : [];
  if (paragraphs.length) {
    return '<section class="bio" aria-labelledby="bio-title"><h2 id="bio-title">نبذة عنه</h2>' +
      paragraphs.map((p) => '<p>' + esc(p) + '</p>').join('') +
      '<p><a href="' + base + '/about">المزيد عنه</a></p></section>';
  }
  // لا نُظهر صندوقًا فارغًا على الصفحة المنشورة؛ المكان الجاهز للنص يظهر في «عن الشيخ».
  return '';
}

/* ============================ الكتب ============================ */

const BOOK_DIR = '/books/';

// كتب الشيخ: كل كتاب قد يكون له غلاف وملف PDF داخل مجلد الموقع نفسه (books/).
// وضع books/<slug>.pdf يكفي لظهور زر التحميل. الغلاف (jpg/png/webp/svg) يظهر فقط
// إن وُجد ملفه؛ وإلا يُعرض الكارت نصيًا بلا أي غلاف مصمم.
function bookList(site) {
  const raw = Array.isArray(site.books) ? site.books : [];
  return raw
    .filter((book) => book && typeof book.title === 'string' && book.title.trim())
    .map((book, index) => {
      const slug = String(book.slug || ('book-' + (index + 1))).trim();
      return {
        slug,
        title: book.title.trim(),
        pages: Number(book.pages) || 0,
        author: String(book.author || site.name || 'د/ حازم طه إسماعيل'),
        note: String(book.note || ''),
        cover: String(book.cover || ('books/' + slug + '.jpg')).replace(/^\/+/, ''),
        // pdf قد يكون رابطًا مطلقًا (GitHub Releases) أو مسارًا محليًا داخل الموقع.
        pdf: String(book.pdf || ('books/' + slug + '.pdf')).trim(),
        index: String(book.index || ('books/' + slug + '-index.json')).trim()
      };
    });
}

async function firstAsset(env, origin, paths) {
  for (const path of paths) {
    if (await readAsset(env, origin, '/hazem/' + path)) return path;
  }
  return '';
}

async function loadChapters(env, origin, path) {
  const res = await readAsset(env, origin, '/hazem/' + path);
  if (!res) return [];
  let raw = null;
  try { raw = await res.json(); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c) => c && typeof c.title === 'string' && c.title.trim())
    .map((c) => ({
      title: c.title.trim(),
      page: Number(c.pdf_page) || 0,
      level: Math.min(Math.max(Number(c.level) || 0, 0), 2)
    }));
}

async function loadBooks(site, env, origin) {
  const books = [];
  for (const book of bookList(site)) {
    const stem = book.cover.replace(/\.(jpe?g|png|webp|svg)$/i, '');
    const cover = await firstAsset(env, origin, [book.cover, stem + '.jpg', stem + '.png', stem + '.webp', stem + '.svg']);
    const remotePdf = /^https?:\/\//i.test(book.pdf);
    const pdf = remotePdf ? book.pdf : await firstAsset(env, origin, [book.pdf]);
    const chapters = await loadChapters(env, origin, book.index);
    books.push({ ...book, cover, chapters, hasCover: Boolean(cover), hasPdf: Boolean(pdf), remotePdf });
  }
  return books;
}

function bookToc(book) {
  const chapters = Array.isArray(book.chapters) ? book.chapters : [];
  if (!chapters.length) return '';
  const items = chapters.map((c) =>
    '<li class="toc-l' + c.level + '"><span class="toc-t">' + esc(c.title) + '</span>' +
    (c.page ? '<span class="toc-p">' + c.page + '</span>' : '') + '</li>').join('');
  return '<details class="book-toc">' +
    '<summary>فهرس الفصول (' + chapters.length + ')</summary>' +
    '<ol class="toc">' + items + '</ol>' +
    '</details>';
}

function bookCard(book, base) {
  // بلا غلاف: كارت نصي نظيف فقط (عنوان + صفحات + مؤلف + تحميل).
  // لا نرسم أي غلاف بديل؛ الغلاف يظهر فقط عندما يُضاف ملف صورة حقيقي.
  const cover = book.hasCover
    ? '<span class="book-cover"><img src="' + esc(base + '/' + book.cover) + '" alt="غلاف كتاب ' + esc(book.title) + '" loading="lazy" decoding="async" width="600" height="800"></span>'
    : '';
  const meta = [
    book.pages ? '<span>' + book.pages + ' صفحة</span>' : '',
    '<span>' + esc(book.author) + '</span>'
  ].filter(Boolean).join('<span class="dot" aria-hidden="true">·</span>');
  const pdfHref = /^https?:\/\//i.test(book.pdf) ? book.pdf : base + '/' + book.pdf;
  const action = book.hasPdf
    ? (book.remotePdf
      ? '<a class="btn" href="' + esc(pdfHref) + '" target="_blank" rel="noopener">تحميل PDF</a>'
      : '<a class="btn" href="' + esc(pdfHref) + '" download>تحميل PDF</a>')
    : '<span class="book-soon">ملف PDF يُضاف قريبًا</span>';
  return '<li class="book' + (book.hasCover ? '' : ' book-text') + '">' +
    (book.hasCover ? '' : '<span class="book-rule" aria-hidden="true"></span>') +
    cover +
    '<div class="book-body">' +
    '<h3>' + esc(book.title) + '</h3>' +
    '<p class="book-meta">' + meta + '</p>' +
    (book.note ? '<p class="book-note">' + esc(book.note) + '</p>' : '') +
    '<div class="book-actions">' + action + '</div>' +
    bookToc(book) +
    '</div></li>';
}

function booksGrid(books, base) {
  if (!books.length) return '';
  return '<ul class="books">' + books.map((book) => bookCard(book, base)).join('') + '</ul>';
}

function booksSection(site, books, base) {
  if (!books.length) return '';
  const name = site.name || 'د/ حازم طه إسماعيل';
  return '<section id="books" aria-labelledby="books-title">' +
    '<h2 id="books-title" class="sec-title">كتب ' + esc(name) + '</h2>' +
    '<p class="sec-sub">' + esc(books.length + ' كتابًا للتحميل بصيغة PDF.') + '</p>' +
    booksGrid(books, base) +
    '<p class="more"><a class="btn ghost" href="' + base + '/books">صفحة الكتب</a></p>' +
    '</section>';
}

/* ============================ الصفحات ============================ */

function homePage({ site, model, books, base, origin }) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  const siteName = site.siteName || 'الموقع الرسمي للدكتور حازم طه إسماعيل';
  const description = (site.lede || '').slice(0, 300) ||
    ('حلقات ودروس ' + name + ': ' + model.items.length + ' حلقة مع بحث فوري وتصفية بالسنة وسلاسل مرتبة.');
  const canonical = origin + base + '/';
  const years = model.years.map((year) => ({
    value: year,
    label: year,
    count: model.items.filter((item) => item.year === year).length
  }));
  const seriesChips = model.seriesList.map((entry) => ({ value: entry.slug, label: entry.name + ' (' + entry.count + ')', count: entry.count }));
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': canonical + '#website',
        url: canonical,
        name: siteName,
        inLanguage: 'ar',
        publisher: { '@id': canonical + '#person' },
        potentialAction: {
          '@type': 'SearchAction',
          target: { '@type': 'EntryPoint', urlTemplate: canonical + '?q={search_term_string}' },
          'query-input': 'required name=search_term_string'
        }
      },
      {
        '@type': 'Person',
        '@id': canonical + '#person',
        name,
        url: canonical,
        image: origin + base + '/portrait.jpg',
        sameAs: site.youtube ? [site.youtube] : undefined
      },
      {
        '@type': 'CollectionPage',
        '@id': canonical + '#archive',
        name: siteName,
        description,
        isPartOf: { '@id': canonical + '#website' },
        about: { '@id': canonical + '#person' },
        numberOfItems: model.items.length
      }
    ]
  };
  const seriesSection = model.seriesList.length
    ? '<section id="series" aria-labelledby="series-title">' +
      '<h2 id="series-title" style="font-family:\'Noto Naskh Arabic\',serif;color:#00296B;font-size:clamp(20px,3vw,26px);margin:34px 0 0">السلاسل</h2>' +
      '<ul class="series-grid">' +
      model.seriesList.map((entry) =>
        '<li><a class="series-card" href="' + base + '/series/' + entry.slug + '"><b>' + esc(entry.name) + '</b>' +
        '<span>' + entry.count + ' حلقة</span></a></li>').join('') +
      '</ul></section>'
    : '';
  const body =
    topbar(site, base, 'archive') +
    '<main id="main"><div class="wrap">' +
    '<section class="hero">' +
    '<p class="eyebrow">' + esc(site.tagline || 'حلقات ودروس وكتب') + '</p>' +
    '<h1>' + esc(site.siteName || name) + '</h1>' +
    '<p class="lede">' + esc(site.lede || '') + '</p>' +
    '<ul class="stats">' +
    '<li><b>' + model.items.length + '</b><span>حلقة في الموقع</span></li>' +
    '<li><b>' + model.years.length + '</b><span>سنوات</span></li>' +
    '<li><b>' + model.seriesList.length + '</b><span>سلسلة مرتبة</span></li>' +
    (books && books.length ? '<li><b>' + books.length + '</b><span>كتب للتحميل</span></li>' : '') +
    '</ul>' +
    bioBlock(site, base) +
    '</section>' +
    seriesSection +
    booksSection(site, books || [], base) +
    '<section id="archive" aria-labelledby="archive-title">' +
    '<h2 id="archive-title" style="font-family:\'Noto Naskh Arabic\',serif;color:#00296B;font-size:clamp(20px,3vw,26px);margin:34px 0 0">كل الحلقات</h2>' +
    '<div class="toolbar">' +
    '<div class="search">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16.5 16.5 21 21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' +
    '<input id="q" type="search" inputmode="search" placeholder="ابحث في عناوين الحلقات…" autocomplete="off" aria-label="بحث في عناوين الحلقات">' +
    '</div>' +
    '<div class="filters">' +
    chipsRow('year', 'السنة', [{ value: 'all', label: 'الكل' }, ...years], 'all') +
    (seriesChips.length ? chipsRow('series', 'السلسلة', [{ value: 'all', label: 'الكل' }, ...seriesChips], 'all') : '') +
    '</div></div>' +
    '<p class="count" id="count" role="status" aria-live="polite">' + model.items.length + ' حلقة</p>' +
    grid(model.items, base, { id: 'grid', empty: true, priority: 4 }) +
    '</section>' +
    '</div></main>' +
    '<script>' + FILTER_SCRIPT + '</script>' +
    pageFoot(site, base, origin);
  return pageHead({
    site, base, origin,
    title: siteName + ' — ' + (site.tagline || 'الموقع الرسمي'),
    description,
    canonical,
    image: origin + base + '/portrait.jpg',
    imageAlt: name,
    type: 'website',
    jsonLd,
    preconnect: ['https://i.ytimg.com', 'https://daliel.net']
  }) + body;
}

/* ============================ عناوين الحلقات ووصفها ============================ */

// اسم الشيخ واسم القناة يتكرران في عنوان كل حلقة تقريبًا؛ نُزيلهما من وسم <title>
// ومن وصف البحث فقط ليبقى موضوع الحلقة نفسه ظاهرًا. العنوان في الصفحة (h1) يبقى حرفيًا كما هو.
const AR_NON_WORD = '[^\u0621-\u064Aa-zA-Z0-9]';
const D_MARK = '(?:د\\s*' + AR_NON_WORD + '{0,3}\\s*)?';
const NAME_CORE = '(?:حازم(?:\\s*(?:بن)?\\s*طه)?(?:\\s*(?:إسماعيل|اسماعيل))?|طه\\s*(?:إسماعيل|اسماعيل)?|(?:إسماعيل|اسماعيل))';
const TOPIC_PREFIX = [
  new RegExp('^' + D_MARK + '(?:ال)?(?:دكتور|شيخ)\\s*' + AR_NON_WORD + '{0,3}\\s*'),
  new RegExp('^' + D_MARK + NAME_CORE + '\\s*[.:\\-|،]*\\s*')
];
const TOPIC_NOISE = [
  /\s*(?:على|في|من)?\s*قناة\s*(?:صفا|الندى)\s*(?:الفضائية)?\s*/g,
  new RegExp('\\s*تقديم\\s*' + D_MARK + NAME_CORE + '\\s*', 'g'),
  new RegExp('\\s*[.\\-|،]{2,}\\s*' + D_MARK + NAME_CORE + '\\s*$'),
  new RegExp('\\s+' + D_MARK + NAME_CORE + '\\s*$'),
  new RegExp('\\s+' + D_MARK + '(?:ال)?(?:دكتور|شيخ)\\s*' + NAME_CORE + '\\s*$')
];

function cleanTopic(title) {
  const raw = String(title || '').replace(/\s+/g, ' ').trim();
  let out = raw;
  for (let pass = 0; pass < 4; pass += 1) {
    const before = out;
    for (const re of TOPIC_PREFIX) out = out.replace(re, '').trim();
    if (out === before) break;
  }
  for (const re of TOPIC_NOISE) out = out.replace(re, ' ');
  out = out.replace(/\s+/g, ' ').replace(/^[\s.:\-|،]+/, '').replace(/[\s.:\-|،]+$/, '').trim();
  return out.length >= 12 ? out : raw;
}

// عنوان الحلقة ووصفها: السلسلة ورقم الحلقة والموضوع، ثم التاريخ، في وصف فريد لكل حلقة.
// إن كان عنوان الحلقة نفسه يحمل رقمها أو يسمّي سلسلتها، لا نفرض عليه رقمًا آخر ولا نكرر الاسم.
function lessonSeo(site, item, total) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  const siteName = site.siteName || 'الموقع الرسمي للدكتور حازم طه إسماعيل';
  const topic = cleanTopic(item.t);
  const date = arDate(item.d);
  const seriesName = item.series ? item.series.name : '';
  const topicHasSeries = Boolean(seriesName) && item.titleNorm.includes(normAr(seriesName));
  const own = item.ownEpisodeNumber;
  let label = '';
  if (seriesName && own === 0 && item.episode) {
    label = 'الحلقة ' + item.episode + (topicHasSeries ? '' : ' من سلسلة «' + seriesName + '»');
  } else if (seriesName && !topicHasSeries) {
    label = 'سلسلة «' + seriesName + '»';
  }
  let title = [label, topic].filter(Boolean).join(' — ');
  // اسم الشيخ يُضاف إلى العنوان القصير فقط؛ العناوين الطويلة يكفيها الموضوع والسلسلة.
  if (title.length <= 55) title += ' — ' + name;
  let description = label ? label + ': ' + topic + '.' : topic + '.';
  if (date) description += ' نُشرت في ' + date + '.';
  const tail = 'حلقة كاملة من أرشيف ' + siteName + (total ? ' (' + total + ' حلقة)' : '') + '.';
  if (description.length + tail.length + 1 <= 210) description += ' ' + tail;
  return { title, description, topic, label };
}

function lessonDescription(site, item) {
  return lessonSeo(site, item, 0).description;
}

function lessonPage({ site, model, item, base, origin }) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  const canonical = origin + base + '/lesson/' + item.id;
  const seo = lessonSeo(site, item, model.items.length);
  const description = seo.description;
  const player = item.yt
    ? '<iframe class="player" src="https://www.youtube-nocookie.com/embed/' + esc(item.yt) + '?rel=0" title="' + esc(item.t) +
      '" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe>'
    : '<video class="player" controls preload="metadata" poster="' + esc(item.img) + '" src="' + esc(item.src) + '"></video>';
  const siblings = item.series
    ? model.items.filter((other) => other.series && other.series.slug === item.series.slug && other.id !== item.id).slice(0, 4)
    : [];
  const taken = new Set([item.id, ...siblings.map((other) => other.id)]);
  const recent = model.items.filter((other) => !taken.has(other.id)).slice(0, 4);
  // سلسلة قصيرة لا تملأ صفًا، فنجمعها مع أحدث الحلقات تحت عنوان واحد
  const relatedHtml = siblings.length >= 3
    ? '<section class="related"><h2>من نفس السلسلة</h2>' + grid(siblings, base) + '</section>' +
      (recent.length ? '<section class="related"><h2>أحدث الحلقات</h2>' + grid(recent, base) + '</section>' : '')
    : (() => {
        const list = siblings.concat(recent).slice(0, 8);
        return list.length ? '<section class="related"><h2>حلقات أخرى</h2>' + grid(list, base) + '</section>' : '';
      })();
  // التنقل بين الحلقات: داخل السلسلة أولًا، وإلا فترتيب الأرشيف نفسه.
  const prev = item.series ? item.prevInSeries : item.archiveOlder;
  const next = item.series ? item.nextInSeries : item.archiveNewer;
  const prevLabel = item.series ? 'السابقة في السلسلة' : 'الحلقة الأقدم';
  const nextLabel = item.series ? 'التالية في السلسلة' : 'الحلقة الأحدث';
  const epLink = (other, label, rel, extraClass) => other
    ? '<a class="epnav-item' + (extraClass ? ' ' + extraClass : '') + '" rel="' + rel + '" href="' + base + '/lesson/' + other.id + '">' +
      '<span class="k">' + label + '</span><span class="v">' + esc(cleanTopic(other.t)) + '</span></a>'
    : '<span class="epnav-gap" aria-hidden="true"></span>';
  const epNav = (prev || next)
    ? '<nav class="epnav" aria-label="التنقل بين الحلقات">' +
      epLink(prev, prevLabel, 'prev', '') + epLink(next, nextLabel, 'next', 'epnav-next') +
      '</nav>'
    : '';
  const seriesUrl = item.series ? origin + base + '/series/' + item.series.slug : '';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'VideoObject',
        '@id': canonical + '#video',
        name: item.t,
        alternateName: seo.title,
        description,
        thumbnailUrl: [item.img],
        ...(item.d ? { uploadDate: item.d } : {}),
        url: canonical,
        mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
        inLanguage: 'ar',
        ...(item.yt ? { embedUrl: 'https://www.youtube-nocookie.com/embed/' + item.yt } : {}),
        ...(item.src ? { contentUrl: item.src } : {}),
        publisher: { '@type': 'Person', name, url: origin + base + '/', ...(site.youtube ? { sameAs: [site.youtube] } : {}) },
        ...(item.series ? {
          isPartOf: { '@type': 'CreativeWorkSeries', name: item.series.name, url: seriesUrl },
          partOfSeries: { '@type': 'CreativeWorkSeries', name: item.series.name, url: seriesUrl }
        } : {})
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: origin + base + '/' },
          ...(item.series ? [{ '@type': 'ListItem', position: 2, name: item.series.name, item: seriesUrl }] : []),
          { '@type': 'ListItem', position: item.series ? 3 : 2, name: item.t, item: canonical }
        ]
      }
    ]
  };
  const body =
    topbar(site, base, 'archive') +
    '<main id="main"><div class="wrap">' +
    '<nav class="crumb" aria-label="مسار التصفح"><a href="' + base + '/">الرئيسية</a><span>/</span>' +
    (item.series ? '<a href="' + base + '/series/' + item.series.slug + '">' + esc(item.series.name) + '</a><span>/</span>' : '') +
    '<span>الحلقة</span></nav>' +
    '<article class="lesson">' +
    player +
    '<h1>' + esc(item.t) + '</h1>' +
    '<p class="meta"><span>' + esc(arDate(item.d)) + '</span>' +
    (item.series && item.episode && item.ownEpisodeNumber === 0
      ? '<span class="epnum">الحلقة ' + item.episode + ' من ' + item.episodeCount + ' في السلسلة</span>'
      : '') +
    (item.series ? '<a class="tag" href="' + base + '/series/' + item.series.slug + '">' + esc(item.series.name) + '</a>' : '') +
    '</p>' +
    '<p class="desc">' + esc(description) + '</p>' +
    '<div class="actions">' +
    (item.src ? '<a class="btn" href="' + esc(item.src) + '" target="_blank" rel="noopener nofollow">المصدر الأصلي</a>' : '') +
    (item.series ? '<a class="btn ghost" href="' + base + '/series/' + item.series.slug + '">كل حلقات «' + esc(item.series.name) + '» (' + item.episodeCount + ')</a>' : '') +
    '<a class="btn ghost" href="' + base + '/">كل الحلقات</a>' +
    '</div>' +
    '<p class="note">الفيديو يُعرض من مصدره الأصلي، والحقوق محفوظة لصاحبه. هذه الصفحة جزء من موقع ' + esc(name) + '.</p>' +
    epNav +
    (relatedHtml) +
    '</article></div></main>' +
    pageFoot(site, base, origin);
  return pageHead({
    site, base, origin,
    title: seo.title,
    description,
    canonical,
    image: item.img,
    imageAlt: item.t,
    type: 'video.other',
    jsonLd,
    preconnect: ['https://i.ytimg.com', 'https://daliel.net', 'https://www.youtube-nocookie.com']
  }) + body;
}

function seriesPage({ site, model, entry, base, origin }) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  const canonical = origin + base + '/series/' + entry.slug;
  const years = [...new Set(entry.items.map((item) => item.year).filter(Boolean))].sort();
  const span = years.length > 1 ? ' بين ' + years[0] + ' و' + years[years.length - 1] : (years.length === 1 ? ' في ' + years[0] : '');
  const description = 'سلسلة «' + entry.name + '» من موقع ' + name + ': ' + entry.count + ' حلقة' + span + '.';
  const first = entry.first;
  const last = entry.last;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': canonical + '#series',
        name: 'سلسلة ' + entry.name,
        description,
        url: canonical,
        inLanguage: 'ar',
        isPartOf: { '@type': 'WebSite', name: site.siteName || name, url: origin + base + '/' },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: entry.count,
          itemListElement: entry.ordered.slice(0, 100).map((item, index) => ({
            '@type': 'ListItem', position: index + 1, url: origin + base + '/lesson/' + item.id, name: item.t
          }))
        }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: origin + base + '/' },
          { '@type': 'ListItem', position: 2, name: 'السلاسل', item: origin + base + '/#series' },
          { '@type': 'ListItem', position: 3, name: entry.name, item: canonical }
        ]
      }
    ]
  };
  const others = model.seriesList.filter((candidate) => candidate.slug !== entry.slug);
  const moreHtml = others.length
    ? '<section class="series-more"><h2>سلاسل أخرى</h2><ul>' +
      others.map((other) =>
        '<li><a href="' + base + '/series/' + other.slug + '">' + esc(other.name) + ' (' + other.count + ')</a></li>').join('') +
      '</ul></section>'
    : '';
  const startLinks = [
    first ? '<a class="btn ghost" href="' + base + '/lesson/' + first.id + '">ابدأ من الحلقة الأولى</a>' : '',
    last && last.id !== (first && first.id) ? '<a class="btn ghost" href="' + base + '/lesson/' + last.id + '">أحدث حلقة في السلسلة</a>' : ''
  ].filter(Boolean).join('');
  const body =
    topbar(site, base, 'series') +
    '<main id="main"><div class="wrap">' +
    '<nav class="crumb" aria-label="مسار التصفح"><a href="' + base + '/">الرئيسية</a><span>/</span>' +
    '<a href="' + base + '/#series">السلاسل</a><span>/</span><span>' + esc(entry.name) + '</span></nav>' +
    '<section class="hero" style="padding-top:18px">' +
    '<p class="eyebrow">سلسلة</p>' +
    '<h1>' + esc(entry.name) + '</h1>' +
    '<p class="lede">' + esc(description) + '</p>' +
    (startLinks ? '<p class="series-start">' + startLinks + '</p>' : '') +
    '</section>' +
    '<section aria-labelledby="series-episodes">' +
    '<h2 id="series-episodes" class="sec-title">كل حلقات السلسلة (' + entry.count + ')</h2>' +
    grid(entry.items, base, { priority: 4 }) +
    '</section>' +
    moreHtml +
    '</div></main>' +
    pageFoot(site, base, origin);
  return pageHead({
    site, base, origin,
    title: 'سلسلة ' + entry.name + ' — ' + name,
    description,
    canonical,
    image: entry.items[0] ? entry.items[0].img : '',
    imageAlt: entry.name,
    type: 'website',
    jsonLd,
    preconnect: ['https://i.ytimg.com', 'https://daliel.net']
  }) + body;
}

function booksPage({ site, books, base, origin }) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  const canonical = origin + base + '/books';
  const description = books.length
    ? 'كتب ' + name + ' المتاحة للتحميل PDF: ' + books.map((book) => '«' + book.title + '»').join('، ') + '.'
    : 'صفحة كتب ' + name + '.';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': canonical,
        url: canonical,
        name: 'كتب ' + name,
        description,
        inLanguage: 'ar',
        isPartOf: { '@type': 'WebSite', name: site.siteName || name, url: origin + base + '/' }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: origin + base + '/' },
          { '@type': 'ListItem', position: 2, name: 'كتب ' + name, item: canonical }
        ]
      },
      ...books.map((book) => ({
        '@type': 'Book',
        name: book.title,
        author: { '@type': 'Person', name: book.author },
        inLanguage: 'ar',
        ...(book.pages ? { numberOfPages: book.pages } : {}),
        ...(book.hasPdf ? { url: /^https?:\/\//i.test(book.pdf) ? book.pdf : origin + base + '/' + book.pdf } : {}),
        ...(book.hasCover ? { image: origin + base + '/' + book.cover } : {})
      }))
    ]
  };
  const body =
    topbar(site, base, 'books') +
    '<main id="main"><div class="wrap">' +
    '<nav class="crumb" aria-label="مسار التصفح"><a href="' + base + '/">الرئيسية</a><span>/</span><span>الكتب</span></nav>' +
    '<section class="hero" style="padding-top:18px">' +
    '<p class="eyebrow">مؤلفاته</p>' +
    '<h1>كتب ' + esc(name) + '</h1>' +
    '<p class="lede">' + esc(books.length ? 'عنوان كل كتاب وعدد صفحاته وملف PDF للتحميل.' : 'تُضاف الكتب هنا فور توفر ملفاتها.') + '</p>' +
    '</section>' +
    booksGrid(books, base) +
    '</div></main>' +
    pageFoot(site, base, origin);
  return pageHead({
    site, base, origin, noindex: base !== '',
    title: 'كتب ' + name,
    description,
    canonical,
    image: origin + base + '/portrait.jpg',
    imageAlt: name,
    type: 'website',
    jsonLd
  }) + body;
}

function aboutPage({ site, model, base, origin }) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  const bio = site.bio || {};
  const sections = [
    ['ترجمة الدكتور', 'translation'],
    ['نبذة عنه', 'intro'],
    ['مشايخه', 'teachers'],
    ['مؤلفاته', 'works'],
    ['أنشطته الدعوية', 'activities']
  ];
  const canonical = origin + base + '/about';
  const description = 'صفحة التعريف بـ' + name + ': نبذة عنه ومشايخه ومؤلفاته وأنشطته، ضمن موقع حلقاته.';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ProfilePage',
        url: canonical,
        inLanguage: 'ar',
        mainEntity: {
          '@type': 'Person',
          name,
          image: origin + base + '/portrait.jpg',
          url: canonical,
          ...(site.youtube ? { sameAs: [site.youtube] } : {})
        }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: origin + base + '/' },
          { '@type': 'ListItem', position: 2, name: 'عن الشيخ', item: canonical }
        ]
      }
    ]
  };
  const body =
    topbar(site, base, 'about') +
    '<main id="main"><div class="wrap about">' +
    '<div class="about-head">' +
    '<span class="avatar" aria-hidden="true"><img src="' + base + '/portrait.jpg" alt="" width="96" height="96" onerror="this.remove()"></span>' +
    '<div><h1>' + esc(name) + '</h1><p>' + esc(site.tagline || '') + '</p>' +
    '<p class="about-cta"><a class="btn ghost" href="' + base + '/">تصفح كل الحلقات (' + model.items.length + ' حلقة)</a></p></div>' +
    '</div>' +
    (() => {
      const filled = sections
        .map(([title, key]) => [title, key, (Array.isArray(bio[key]) ? bio[key] : []).filter(Boolean)])
        .filter(([, , list]) => list.length);
      if (!filled.length) {
        return '<section><h2>سيرة الشيخ</h2>' +
          '<p>مكان مخصص لسيرة الشيخ بقلمه: نبذة عنه، ومشايخه، ومؤلفاته، وأنشطته الدعوية، تُضاف كما تصل من فضيلته.</p></section>';
      }
      return filled.map(([title, key, list]) =>
        '<section><h2>' + esc(title) + '</h2>' + list.map((p) => '<p>' + esc(p) + '</p>').join('') +
        (key === 'translation' && bio.translationSource ? '<p class="fine">' + esc(bio.translationSource) + '</p>' : '') +
        '</section>').join('');
    })() +
    (site.youtube ? '<section><h2>حسابه على يوتيوب</h2><p>كل الحلقات الجديدة تُنشر أولًا على القناة، ومنها تُجمع هنا.</p><p>' + ytButton(site) + '</p></section>' : '') +
    '</div></main>' +
    pageFoot(site, base, origin);
  return pageHead({
    site, base, origin,
    title: 'عن الشيخ ' + name,
    description,
    canonical,
    image: origin + base + '/portrait.jpg',
    imageAlt: name,
    type: 'profile',
    jsonLd
  }) + body;
}

function articleCard(article, base) {
  const paper = article.paper || 'هوت بلدي';
  const issue = article.issue
    ? 'العدد ' + article.issue + (article.issueCertain === false ? ' (غير مؤكد)' : '')
    : 'العدد غير مقروء في الصورة';
  const dateText = (article.date || '') + (article.dateCertain === false ? ' (غير مؤكد)' : '');
  const view = base + '/' + article.image;
  const full = base + '/' + (article.imageFull || article.image);
  const dims = article.w && article.h ? ' width="' + article.w + '" height="' + article.h + '"' : '';
  return '<article class="paper" id="' + esc(article.slug) + '">' +
    '<header class="paper-head">' +
    '<h2>' + esc(article.title) + '</h2>' +
    '<p class="paper-meta"><span>جريدة ' + esc(paper) + '</span><span class="dot">·</span><span>' + esc(issue) + '</span><span class="dot">·</span><span>' + esc(dateText) + '</span></p>' +
    (article.column ? '<p class="paper-col">عمود: ' + esc(article.column) + '</p>' : '') +
    '</header>' +
    '<figure class="paper-fig">' +
    '<a href="' + esc(full) + '" target="_blank" rel="noopener">' +
    '<img src="' + esc(view) + '" alt="صفحة المقال كما نُشرت في جريدة ' + esc(paper) + '"' + dims + ' loading="lazy" decoding="async">' +
    '</a>' +
    '<figcaption>صفحة المقال كما نُشرت. اضغط الصورة لعرضها بالحجم الكامل.</figcaption>' +
    '</figure>' +
    '<div class="paper-text">' +
    '<p class="paper-label">نص مستخرج من صورة</p>' +
    (Array.isArray(article.body) ? article.body : []).filter(Boolean).map((p) => '<p>' + esc(p) + '</p>').join('') +
    '</div>' +
    (article.uncertain ? '<p class="paper-note">' + esc(article.uncertain) + '</p>' : '') +
    '</article>';
}

function dalielSection(daliel, base) {
  const items = (daliel && Array.isArray(daliel.items) ? daliel.items : [])
    .filter((item) => item && item.title && item.url);
  if (!items.length) return '';
  // الأحدث أولًا لو فيه تواريخ ISO؛ غير كده نسيب ترتيب الملف زي ما هو.
  if (items.every((item) => /^\d{4}-\d{2}-\d{2}$/.test(String(item.date_iso || '')))) {
    items.sort((a, b) => String(b.date_iso).localeCompare(String(a.date_iso)));
  }
  const sections = [];
  for (const item of items) {
    const name = item.section || 'غير مصنّف';
    if (!sections.includes(name)) sections.push(name);
  }
  const links = items.reduce((sum, item) => sum + 1 + (Array.isArray(item.dup) ? item.dup.length : 0), 0);
  const options = ['<option value="all">كل الأقسام</option>']
    .concat(sections.map((name) => '<option value="' + esc(name) + '">' + esc(name) + '</option>'))
    .join('');
  const rows = items.map((item) => {
    const section = item.section || 'غير مصنّف';
    const dups = Array.isArray(item.dup) ? item.dup.filter((dup) => dup && dup.url) : [];
    const group = [section].concat(dups.map((dup) => dup.section || 'غير مصنّف'));
    return '<tr data-s="' + esc(group.join('|')) + '">' +
      '<td class="dt"><a href="' + esc(item.url) + '" target="_blank" rel="noopener">' + esc(item.title) + '</a>' +
      (item.note ? '<span class="dnote">' + esc(item.note) + '</span>' : '') +
      (dups.length
        ? '<details class="dup"><summary>نفس المقال منشور كمان (' + dups.length + ')</summary><ul>' +
          dups.map((dup) => '<li><a href="' + esc(dup.url) + '" target="_blank" rel="noopener">' + esc(dup.title) + '</a>' +
            (dup.section ? '<span class="dsec">' + esc(dup.section) + '</span>' : '') + '</li>').join('') +
          '</ul></details>'
        : '') +
      '</td>' +
      '<td class="ds">' + esc(section) + '</td>' +
      '<td class="dd">' + esc(item.date || '') + '</td></tr>';
  }).join('');
  return '<section class="articles-sec" id="daliel">' +
    '<h2>مقالات على موقع «دليل»</h2>' +
    '<p class="sec-lede">فهرس مقالاته على موقع «دليل»: ' + items.length + ' عنوانًا و' + links + ' رابطًا، الأحدث أولًا. كل عنوان يفتح المقال على الموقع الأصلي في نافذة جديدة، ومن غير نسخ لنص المقال.</p>' +
    '<div class="daliel-tools">' +
    '<div class="search">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16.5 16.5 21 21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' +
    '<input id="dq" type="search" inputmode="search" placeholder="ابحث في عنوان المقال…" autocomplete="off" aria-label="بحث في عنوان المقال">' +
    '</div>' +
    '<div class="row"><label class="label" for="ds">القسم</label><select id="ds" class="select">' + options + '</select></div>' +
    '</div>' +
    '<table class="daliel-table" id="daliel-table"><thead><tr><th>العنوان</th><th>القسم</th><th>التاريخ</th></tr></thead>' +
    '<tbody>' + rows + '</tbody></table>' +
    '<p class="count" id="dcount"></p>' +
    '<p class="empty" id="dempty" hidden>لا نتائج مطابقة.</p>' +
    '<script>' + DALIEL_SCRIPT + '</script>' +
    '</section>';
}

function articlesPage({ site, articles, daliel, base, origin }) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  const items = (articles.items || []).slice();
  const dalielHtml = dalielSection(daliel, base);
  const canonical = origin + base + '/articles';
  const description = items.length
    ? 'مقالات ' + name + ': مقالات صحفية من «دفتر أحوال الروافض» بجريدة «هوت بلدي»، وفهرس مقالاته على موقع «دليل».'
    : 'مقالات ' + name + ' في الصحافة وعلى موقع «دليل».';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        url: canonical,
        name: 'مقالات ' + name,
        inLanguage: 'ar',
        ...(items.length ? {
          hasPart: items.map((item) => ({
            '@type': 'Article',
            headline: item.title,
            datePublished: item.date_iso || undefined,
            inLanguage: 'ar',
            image: origin + base + '/' + item.image,
            author: { '@type': 'Person', name }
          }))
        } : {})
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: origin + base + '/' },
          { '@type': 'ListItem', position: 2, name: 'مقالات', item: canonical }
        ]
      }
    ]
  };
  const index = items.length
    ? '<ul class="paper-index">' + items.map((item) =>
        '<li><a href="#' + esc(item.slug) + '">' + esc(item.title) + '</a>' +
        '<span>' + esc(item.date || '') + '</span></li>').join('') + '</ul>'
    : '';
  const tabs = (items.length || dalielHtml)
    ? '<div class="articles-tabs">' +
      (items.length ? '<a href="#press">مقالات صحفية</a>' : '') +
      (dalielHtml ? '<a href="#daliel">مقالات على «دليل»</a>' : '') +
      '</div>'
    : '';
  const body =
    topbar(site, base, 'articles') +
    '<main id="main"><div class="wrap articles">' +
    '<nav class="crumb" aria-label="مسار التصفح"><a href="' + base + '/">الرئيسية</a><span>/</span><span>مقالات</span></nav>' +
    '<section class="hero" style="padding-top:18px">' +
    '<p class="eyebrow">في الصحافة وعلى الشبكة</p>' +
    '<h1>مقالات ' + esc(name) + '</h1>' +
    '<p class="lede">' + esc(items.length
      ? 'مقالات نُشرت في جريدة «هوت بلدي» في عمود «دفتر أحوال الروافض»: تحت كل صورة نص المقال مستخرجًا منها، مع تصحيح الأخطاء الظاهرة في الطباعة. وتحتها فهرس مقالاته على موقع «دليل».'
      : 'فهرس مقالاته على موقع «دليل».') + '</p>' +
    tabs +
    '</section>' +
    (items.length
      ? '<section class="articles-sec" id="press"><h2>مقالات صحفية</h2>' +
        '<p class="sec-lede">جريدة «هوت بلدي» — عمود «دفتر أحوال الروافض».</p>' +
        index +
        items.map((item) => articleCard(item, base)).join('') +
        '</section>'
      : '<p class="empty">لا توجد مقالات صحفية منشورة بعد.</p>') +
    dalielHtml +
    '</div></main>' +
    pageFoot(site, base, origin);
  return pageHead({
    site, base, origin,
    title: 'مقالات ' + name,
    description,
    canonical,
    image: items.length ? origin + base + '/' + items[0].image : origin + base + '/portrait.jpg',
    imageAlt: 'مقالات ' + name,
    type: 'website',
    jsonLd
  }) + body;
}

function notFoundPage({ site, base, origin }) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  const body =
    topbar(site, base, 'archive') +
    '<main id="main"><div class="wrap">' +
    '<section class="hero"><p class="eyebrow">404</p><h1>الصفحة غير موجودة</h1>' +
    '<p class="lede">هذا الرابط لا يطابق حلقة في موقع ' + esc(name) + '.</p>' +
    '<div class="actions" style="margin-top:20px"><a class="btn" href="' + base + '/">كل الحلقات</a></div></section>' +
    '</div></main>' +
    pageFoot(site, base, origin);
  return pageHead({
    site, base, origin, noindex: true,
    title: 'الصفحة غير موجودة — ' + name,
    description: 'الصفحة غير موجودة.',
    canonical: origin + base + '/',
    type: 'website'
  }) + body;
}

function sitemapXml({ model, base, origin }) {
  const url = (path, lastmod, priority) =>
    '<url><loc>' + esc(origin + base + path) + '</loc>' +
    (lastmod ? '<lastmod>' + esc(lastmod) + '</lastmod>' : '') +
    (priority ? '<priority>' + priority + '</priority>' : '') + '</url>';
  const newest = model.items.reduce((max, item) => (item.d > max ? item.d : max), '');
  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    url('/', newest, '1.0') +
    url('/about', '', '0.5') +
    url('/books', '', '0.6') +
    url('/articles', '', '0.6') +
    model.seriesList.map((entry) => url('/series/' + entry.slug, '', '0.6')).join('') +
    model.items.map((item) => url('/lesson/' + item.id, item.d, '0.7')).join('') +
    '</urlset>';
}

function robotsTxt({ base, origin }) {
  return 'User-agent: *\nAllow: /\n\n' +
    'User-agent: GPTBot\nAllow: /\n\n' +
    'Sitemap: ' + origin + base + '/sitemap.xml\n';
}

/* ============================ التوجيه ============================ */

export async function hazemRoute(request, env, securityHeaders) {
  if (!['GET', 'HEAD'].includes(request.method)) return null;
  const url = new URL(request.url);
  const base = hazemBase(url.hostname, env);
  let path = url.pathname;

  if (path === '/index.html') path = '/';
  const preview = isPreviewHost(url.hostname);

  const headers = {
    ...(securityHeaders || {}),
    'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400'
  };
  const html = {
    ...headers,
    'Content-Type': 'text/html; charset=utf-8',
    'X-Robots-Tag': preview ? 'noindex, follow' : 'index, follow, max-image-preview:large'
  };

  // أصول ثابتة تُخدم من مجلد الأرشيف نفسه (تعمل على الجذر أيضًا).
  if (STATIC_ASSETS.has(path) || path === '/favicon.ico' || path.startsWith('/fonts/') || path.startsWith(BOOK_DIR) || path.startsWith(ARTICLES_IMG_DIR)) {
    const assetPath = path === '/favicon.ico' ? '/hazem/favicon.png' : '/hazem' + path;
    const asset = await readAsset(env, url.origin, assetPath);
    if (!asset) return new Response('Not found', { status: 404, headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' } });
    const responseHeaders = new Headers(asset.headers);
    for (const [key, value] of Object.entries(securityHeaders || {})) responseHeaders.set(key, value);
    responseHeaders.set('Cache-Control', 'public, max-age=2592000, stale-while-revalidate=86400');
    return new Response(request.method === 'HEAD' ? null : asset.body, { status: 200, headers: responseHeaders });
  }

  const loaded = await loadSite(env, url.origin);
  if (!loaded) {
    return new Response('Archive unavailable', {
      status: 503,
      headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  }
  const model = buildModel(loaded.videos);
  const site = loaded.site || {};
  const ctx = { site, model, base, origin: url.origin };

  if (path === '/sitemap.xml') {
    return new Response(request.method === 'HEAD' ? null : sitemapXml(ctx), {
      status: 200,
      headers: { ...headers, 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }
    });
  }
  if (path === '/robots.txt') {
    return new Response(request.method === 'HEAD' ? null : robotsTxt(ctx), {
      status: 200,
      headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }
    });
  }
  if (path === '/' || path === '') {
    const books = await loadBooks(site, env, url.origin);
    return new Response(request.method === 'HEAD' ? null : homePage({ ...ctx, books }), { status: 200, headers: html });
  }
  if (path === '/books' || path === '/books/') {
    const books = await loadBooks(site, env, url.origin);
    return new Response(request.method === 'HEAD' ? null : booksPage({ ...ctx, books }), { status: 200, headers: html });
  }
  if (path === '/articles' || path === '/articles/') {
    const [articles, daliel] = await Promise.all([
      loadArticles(env, url.origin),
      loadDaliel(env, url.origin)
    ]);
    return new Response(request.method === 'HEAD' ? null : articlesPage({ ...ctx, articles, daliel }), { status: 200, headers: html });
  }
  if (path === '/about' || path === '/about/') {
    return new Response(request.method === 'HEAD' ? null : aboutPage(ctx), { status: 200, headers: html });
  }
  const lessonMatch = LESSON_RE.exec(path);
  if (lessonMatch) {
    const item = model.byId.get(Number(lessonMatch[1]));
    if (!item) {
      return new Response(request.method === 'HEAD' ? null : notFoundPage(ctx), { status: 404, headers: { ...html, 'Cache-Control': 'no-store' } });
    }
    return new Response(request.method === 'HEAD' ? null : lessonPage({ ...ctx, item }), { status: 200, headers: html });
  }
  const seriesMatch = SERIES_RE.exec(path);
  if (seriesMatch) {
    const entry = model.seriesList.find((candidate) => candidate.slug === seriesMatch[1]);
    if (!entry) {
      return new Response(request.method === 'HEAD' ? null : notFoundPage(ctx), { status: 404, headers: { ...html, 'Cache-Control': 'no-store' } });
    }
    return new Response(request.method === 'HEAD' ? null : seriesPage({ ...ctx, entry }), { status: 200, headers: html });
  }
  return new Response(request.method === 'HEAD' ? null : notFoundPage(ctx), { status: 404, headers: { ...html, 'Cache-Control': 'no-store' } });
}
