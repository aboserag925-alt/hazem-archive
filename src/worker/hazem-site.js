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
const YOUTUBE_ASSET = '/hazem/youtube.json';
const ARTICLES_ASSET = '/hazem/articles.json';
const ARTICLES_IMG_DIR = '/articles-img/';
const PORTRAIT_ASSET = '/hazem/portrait.jpg';
const ICON_ASSET = '/hazem/icon-192.png';
const LESSON_RE = /^\/lesson\/(\d{1,9})\/?$/;
const SERIES_RE = /^\/series\/([a-z0-9-]{2,40})\/?$/;
// نسخة أصول التنسيقات: تتغيّر مع كل تعديل حتى لا يبقى CSS قديم في كاش المتصفح.
const ASSET_VERSION = '20261228d';
const STATIC_ASSETS = new Set(['/styles.css', '/fonts.css', '/portrait.jpg', '/icon-192.png', '/favicon.png', '/favicon.ico', '/og-home.jpg', '/archive.json', '/videos-index.json', '/OneSignalSDKWorker.js']);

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

// كل صور الحلقات تُخزَّن مع الموقع نفسه تحت /thumbs/<معرف الفيديو>.jpg،
// فلا يعتمد الموقع على أي سيرفر صور خارجي.
function thumbFor(video) {
  const yt = String((video && video.yt) || '');
  const raw = String((video && (video.img || video.th)) || '');
  if (raw && !/daliel\.net/i.test(raw)) return raw;
  return yt ? '/thumbs/' + yt + '.jpg' : '';
}

// رابط مطلق للصورة: الوسوم الاجتماعية تحتاج عنوانًا كاملًا.
function absUrl(value, origin, base) {
  const raw = String(value || '').trim();
  if (!raw) return origin + base + '/portrait.jpg';
  if (/^https?:\/\//i.test(raw)) return raw;
  return origin + (raw.charAt(0) === '/' ? '' : '/') + raw;
}

// أبعاد الصورة من اسم الملف، حتى تصح وسوم og:image بلا قراءة الملف.
function imageDims(url) {
  const u = String(url || '');
  if (/\/maxresdefault\.jpg/.test(u) || /\/hq720\.jpg/.test(u)) return { w: 1280, h: 720 };
  if (/\/sddefault\.jpg/.test(u)) return { w: 640, h: 480 };
  if (/\/hqdefault\.jpg/.test(u)) return { w: 480, h: 360 };
  if (/og-home\.jpg/.test(u)) return { w: 1200, h: 630 };
  if (/portrait\.jpg/.test(u)) return { w: 512, h: 512 };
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
      img: thumbFor(video),
      th: thumbFor(video),
      iw: Number(video.iw) || 0,
      ih: Number(video.ih) || 0,
      yt: video.yt ? String(video.yt) : '',
      source_channel: String(video.source_channel || ''),
      src: String(video.src || ''),
      views: Number(video.v || 0),
      titleNorm,
      series
    };
  });
  items.sort((a, b) => (a.d === b.d ? b.id - a.id : (a.d < b.d ? 1 : -1)));
  const byId = new Map(items.map((item) => [item.id, item]));
  const years = [...new Set(items.map((item) => item.year).filter(Boolean))].sort().reverse();
  const seriesList = SERIES_RULES.map((rule) => {
    const list = items.filter((item) => item.series && item.series.slug === rule.slug);
    return { ...rule, count: list.length, items: list };
  }).filter((entry) => entry.count > 0);
  return { items, byId, years, seriesList };
}

/* ============================ الهيكل العام ============================ */

function pageHead({ site, base, origin, title, description, canonical, image, imageWidth, imageHeight, imageAlt, type, jsonLd, extraHead, noindex }) {
  // معاينات المنصة بلا فهرسة تلقائيًا؛ أي نطاق حقيقي يُفهرس.
  if (noindex === undefined) {
    try { noindex = isPreviewHost(new URL(origin).hostname); } catch { noindex = false; }
  }
  const siteName = site.siteName || 'الموقع الرسمي للدكتور حازم طه إسماعيل';
  const img = absUrl(image, origin, base);
  const dims = (imageWidth && imageHeight) ? { w: imageWidth, h: imageHeight } : imageDims(img);
  return '<!doctype html><html lang="ar" dir="rtl"><head>' +
    '<meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + esc(title) + '</title>' +
    '<meta name="description" content="' + esc(description) + '">' +
    '<link rel="canonical" href="' + esc(canonical) + '">' +
    '<meta name="robots" content="' + (noindex ? 'noindex,follow' : 'index,follow,max-image-preview:large,max-snippet:-1') + '">' +
    '<meta name="theme-color" content="#F7F8FA">' +
    '<link rel="icon" href="' + base + '/favicon.ico" sizes="any">' +
    '<link rel="icon" href="' + base + '/icon-192.png" type="image/png" sizes="192x192">' +
    '<link rel="apple-touch-icon" href="' + base + '/icon-192.png">' +
    '<link rel="stylesheet" href="' + base + '/fonts.css?v=' + ASSET_VERSION + '">' +
    '<link rel="stylesheet" href="' + base + '/styles.css?v=' + ASSET_VERSION + '">' +
    '<meta property="og:type" content="' + esc(type || 'website') + '">' +
    '<meta property="og:site_name" content="' + esc(siteName) + '">' +
    '<meta property="og:locale" content="ar_AR">' +
    '<meta property="og:title" content="' + esc(title) + '">' +
    '<meta property="og:description" content="' + esc(description) + '">' +
    '<meta property="og:url" content="' + esc(canonical) + '">' +
    '<meta property="og:image" content="' + esc(img) + '">' +
    '<meta property="og:image:secure_url" content="' + esc(img) + '">' +
    '<meta property="og:image:alt" content="' + esc(imageAlt || site.name || siteName) + '">' +
    '<meta property="og:image:type" content="image/jpeg">' +
    (dims ? '<meta property="og:image:width" content="' + dims.w + '"><meta property="og:image:height" content="' + dims.h + '">' : '') +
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
    link(base + '/videos', 'القناة', 'videos') +
    link(base + '/#series', 'السلاسل', 'series') +
    link(base + '/books', 'كتب', 'books') +
    link(base + '/articles', 'مقالات', 'articles') +
    link(base + '/about', 'عن الشيخ', 'about') +
    '</nav>' +
    ytButton(site, 'topbar-yt') +
    '</div></header>';
}

/* تنبيهات الحلقات (OneSignal Web Push): زر اختياري في الفوتر — لا نطلب إذن الزائر إلا بضغطه هو. */
const ONESIGNAL_APP_ID = '1cb7c57f-f933-41d3-8bc8-5a9518a447a6';

function pushButton() {
  return '<p class="foot-push">' +
    '<button type="button" class="push-btn" data-onesignal-push hidden aria-pressed="false">تنبيهات الحلقات</button>' +
    '</p>';
}

const PUSH_SCRIPT = `
(function(){
  var btn = document.querySelector('[data-onesignal-push]');
  if (!btn) return;
  window.OneSignalDeferred = window.OneSignalDeferred || [];
  window.OneSignalDeferred.push(async function (OneSignal) {
    try {
      await OneSignal.init({
        appId: '${ONESIGNAL_APP_ID}',
        notifyButton: { enable: false },
        promptOptions: { slidedown: { enabled: false, prompts: [] }, native: { enabled: false } },
        serviceWorkerPath: '/OneSignalSDKWorker.js'
      });
    } catch (e) { return; }
    btn.hidden = false;
    function paint(){
      var on = !!(OneSignal.Notifications && OneSignal.Notifications.permission);
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.textContent = on ? 'تنبيهات الحلقات مفعّلة' : 'تنبيهات الحلقات';
    }
    paint();
    btn.addEventListener('click', async function(){
      try { await OneSignal.Notifications.requestPermission(); } catch (e) {}
      paint();
    });
  });
})();
`;

function pageFoot(site, base, origin) {
  const legal = [
    ['/about', 'عن الشيخ'], ['/videos', 'حلقات القناة'], ['/books', 'الكتب'], ['/articles', 'المقالات'],
    ['/contact', 'تواصل'], ['/privacy', 'سياسة الخصوصية'], ['/terms', 'شروط الاستخدام'],
    ['/sitemap.xml', 'خريطة الموقع']
  ].map(([href, label]) => '<a href="' + base + href + '">' + label + '</a>').join(' · ');
  return '<footer><div class="wrap">' +
    (site.youtube ? '<p class="foot-yt">' + ytButton(site) + '</p>' : '') +
    pushButton() +
    '<p class="fine">الفيديوهات تُعرض من قناته على يوتيوب ولا تُعاد استضافتها. الحقوق محفوظة لأصحابها.</p>' +
    '<p class="fine">' + legal + '</p>' +
    '</div></footer>' +
    '<script src="https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js" defer></script>' +
    '<script>' + PUSH_SCRIPT + '</script>' +
    '</body></html>';
}

/* ============================ المكوّنات ============================ */

function card(item, base) {
  const series = item.series ? '<span class="s">' + esc(item.series.name) + '</span>' : '';
  const source = item.source_channel === 'قناة الندى الفضائية ' ? '<span class="source-channel">المصدر: قناة الندى الفضائية</span>' : '';
  return '<li class="card" data-t="' + esc(item.titleNorm) + '" data-y="' + esc(item.year) + '" data-s="' + esc(item.series ? item.series.slug : '') + '">' +
    '<a href="' + base + '/lesson/' + item.id + '">' +
    '<span class="thumb">' +
    '<img src="' + esc(item.img) + '" alt="" loading="lazy" decoding="async" width="1024" height="576"' +
    (item.yt
      ? ' onerror="this.onerror=null;this.src=\'https://i.ytimg.com/vi/' + esc(item.yt) + '/hqdefault.jpg\'"'
      : ' onerror="this.style.visibility=\'hidden\'"') + '>' +
    '<span class="play" aria-hidden="true"></span>' +
    '</span>' +
    '<span class="body"><span class="title">' + esc(item.t) + '</span>' +
    '<span class="meta"><span>' + esc(arDate(item.d)) + '</span>' + series + source + '</span></span>' +
    '</a></li>';
}

function grid(items, base) {
  return '<ul class="grid" id="grid">' + items.map((item) => card(item, base)).join('') + '</ul>' +
    '<p class="empty" id="empty" hidden>لا توجد حلقات مطابقة لهذا البحث.</p>';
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

function chipsRow(kind, label, entries, activeValue) {
  return '<div class="row"><span class="label">' + esc(label) + '</span>' +
    entries.map((entry) =>
      '<button type="button" class="chip" data-kind="' + kind + '" data-value="' + esc(entry.value) + '" aria-pressed="' +
      (entry.value === activeValue ? 'true' : 'false') + '">' + esc(entry.label) + '</button>').join('') +
    '</div>';
}

// صف شرائح قابل للسحب أفقيًا على الموبايل (لأن سلاسل القناة كثيرة)
function scrollChipsRow(kind, label, entries, activeValue) {
  return '<div class="row chips-row"><span class="label">' + esc(label) + '</span>' +
    '<div class="chips-scroll">' +
    entries.map((entry) =>
      '<button type="button" class="chip" data-kind="' + kind + '" data-value="' + esc(entry.value) + '" aria-pressed="' +
      (entry.value === activeValue ? 'true' : 'false') + '">' + esc(entry.label) + '</button>').join('') +
    '</div></div>';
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
    grid(model.items, base) +
    '</section>' +
    '</div></main>' +
    '<script>' + FILTER_SCRIPT + '</script>' +
    pageFoot(site, base, origin);
  return pageHead({
    site, base, origin,
    title: siteName + ' — ' + (site.tagline || 'الموقع الرسمي'),
    description,
    canonical,
    image: '/og-home.jpg',
    imageWidth: 1200,
    imageHeight: 630,
    imageAlt: name,
    type: 'website',
    jsonLd
  }) + body;
}

function lessonDescription(site, item) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  const date = arDate(item.d);
  const series = item.series ? ' من سلسلة «' + item.series.name + '»' : '';
  return 'حلقة «' + item.t + '»' + series + ' — من موقع ' + name + (date ? '، نُشرت في ' + date : '') + '.';
}

function lessonPage({ site, model, item, base, origin }) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  const canonical = origin + base + '/lesson/' + item.id;
  const description = lessonDescription(site, item);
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
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'VideoObject',
        name: item.t,
        description,
        thumbnailUrl: [item.img],
        ...(item.d ? { uploadDate: item.d } : {}),
        url: canonical,
        inLanguage: 'ar',
        ...(item.yt ? { embedUrl: 'https://www.youtube-nocookie.com/embed/' + item.yt } : {}),
        ...(item.src ? { contentUrl: item.src } : {}),
        publisher: { '@type': 'Person', name, url: origin + base + '/' },
        ...(item.series ? { isPartOf: { '@type': 'CreativeWorkSeries', name: item.series.name, url: origin + base + '/series/' + item.series.slug } } : {})
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: origin + base + '/' },
          ...(item.series ? [{ '@type': 'ListItem', position: 2, name: item.series.name, item: origin + base + '/series/' + item.series.slug }] : []),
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
    (item.series ? '<a class="tag" href="' + base + '/series/' + item.series.slug + '">' + esc(item.series.name) + '</a>' : '') +
    '</p>' +
    '<p class="desc">' + esc(description) + '</p>' +
    '<div class="actions">' +
    (item.src ? '<a class="btn" href="' + esc(item.src) + '" target="_blank" rel="noopener nofollow">المصدر الأصلي</a>' : '') +
    '<a class="btn ghost" href="' + base + '/">كل الحلقات</a>' +
    '</div>' +
    '<p class="note">الفيديو يُعرض من مصدره الأصلي، والحقوق محفوظة لصاحبه. هذه الصفحة جزء من موقع ' + esc(name) + '.</p>' +
    (relatedHtml) +
    '</article></div></main>' +
    pageFoot(site, base, origin);
  return pageHead({
    site, base, origin,
    title: item.t + ' — ' + name,
    description,
    canonical,
    image: item.img,
    imageWidth: item.iw || undefined,
    imageHeight: item.ih || undefined,
    imageAlt: item.t,
    type: 'video.other',
    jsonLd
  }) + body;
}

function seriesPage({ site, model, entry, base, origin }) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  const canonical = origin + base + '/series/' + entry.slug;
  const years = [...new Set(entry.items.map((item) => item.year).filter(Boolean))].sort();
  const span = years.length > 1 ? ' بين ' + years[0] + ' و' + years[years.length - 1] : (years.length === 1 ? ' في ' + years[0] : '');
  const description = 'سلسلة «' + entry.name + '» من موقع ' + name + ': ' + entry.count + ' حلقة' + span + '.';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'سلسلة ' + entry.name,
    description,
    url: canonical,
    inLanguage: 'ar',
    isPartOf: { '@type': 'WebSite', name: site.siteName || name, url: origin + base + '/' },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: entry.count,
      itemListElement: entry.items.slice(0, 100).map((item, index) => ({
        '@type': 'ListItem', position: index + 1, url: origin + base + '/lesson/' + item.id, name: item.t
      }))
    }
  };
  const body =
    topbar(site, base, 'series') +
    '<main id="main"><div class="wrap">' +
    '<nav class="crumb" aria-label="مسار التصفح"><a href="' + base + '/">الرئيسية</a><span>/</span><span>السلاسل</span></nav>' +
    '<section class="hero" style="padding-top:18px">' +
    '<p class="eyebrow">سلسلة</p>' +
    '<h1>' + esc(entry.name) + '</h1>' +
    '<p class="lede">' + esc(description) + '</p>' +
    '</section>' +
    grid(entry.items, base) +
    '</div></main>' +
    pageFoot(site, base, origin);
  return pageHead({
    site, base, origin,
    title: 'سلسلة ' + entry.name + ' — ' + name,
    description,
    canonical,
    image: entry.items[0] ? entry.items[0].img : '',
    imageWidth: entry.items[0] ? entry.items[0].iw : undefined,
    imageHeight: entry.items[0] ? entry.items[0].ih : undefined,
    imageAlt: entry.name,
    type: 'website',
    jsonLd
  }) + body;
}

/* ==================== حلقات القناة (YouTube) ==================== */

const VIDEOS_PER_PAGE = 60;
const VIDEOS_INDEX = '/videos-index.json';

async function loadYoutube(env, origin) {
  const res = await readAsset(env, origin, YOUTUBE_ASSET);
  if (!res) return null;
  let doc = null;
  try { doc = await res.json(); } catch { return null; }
  if (!doc || !Array.isArray(doc.videos)) return null;
  return doc;
}

// المدة بصيغة يوتيوب: 4:07 و1:02:33
function fmtDur(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (!total) return '';
  const pad = (n) => (n < 10 ? '0' + n : String(n));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? h + ':' + pad(m) + ':' + pad(s) : m + ':' + pad(s);
}

function buildVideoModel(doc) {
  const rawSeries = Array.isArray(doc && doc.series) ? doc.series : [];
  const series = rawSeries
    .filter((entry) => entry && entry.slug && entry.name)
    .map((entry) => ({ slug: String(entry.slug), name: String(entry.name) }));
  const nameBySlug = new Map(series.map((entry) => [entry.slug, entry.name]));
  const items = ((doc && doc.videos) || [])
    .filter((video) => video && video.id)
    .map((video) => {
      const id = String(video.id);
      return {
        id,
        t: String(video.t || ''),
        d: String(video.d || ''),
        dur: Number(video.dur) || 0,
        s: String(video.s || ''),
        sName: nameBySlug.get(String(video.s || '')) || '',
        img: String(video.img || ('/thumbs/' + id + '.jpg'))
      };
    });
  items.sort((a, b) => (a.d === b.d ? (a.id < b.id ? 1 : -1) : (a.d < b.d ? 1 : -1)));
  const counts = new Map();
  for (const item of items) counts.set(item.s, (counts.get(item.s) || 0) + 1);
  const seriesList = series
    .map((entry) => ({ ...entry, count: counts.get(entry.slug) || 0 }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count);
  return {
    items,
    series: seriesList,
    total: items.length,
    uncategorized: items.filter((item) => !item.sName).length,
    channel: (doc && doc.channel) || {}
  };
}

// كارت الحلقة: الصورة والمدة وفتح المشغل داخل الصفحة (وبلا JS يفتح يوتيوب).
function videoCard(item, base) {
  const dur = fmtDur(item.dur);
  const meta = [item.sName, item.d ? arDate(item.d) : ''].filter(Boolean).join(' · ');
  return '<li class="card">' +
    '<button type="button" class="vopen" aria-label="تشغيل الحلقة: ' + esc(item.t) + '"' +
    ' data-yt="' + esc(item.id) + '" data-title="' + esc(item.t) + '" data-meta="' + esc(meta) + '">' +
    '<span class="thumb">' +
    '<img src="' + esc(item.img) + '" alt="" loading="lazy" decoding="async" width="1280" height="720"' +
    ' onerror="this.onerror=null;this.src=\'https://i.ytimg.com/vi/' + esc(item.id) + '/hqdefault.jpg\'">' +
    (dur ? '<span class="dur">' + esc(dur) + '</span>' : '') +
    '<span class="play" aria-hidden="true"></span>' +
    '</span>' +
    '<span class="body"><span class="title">' + esc(item.t) + '</span>' +
    '<span class="meta">' + (item.sName ? '<span class="s">' + esc(item.sName) + '</span>' : '') +
    (item.d ? '<span>' + esc(arDate(item.d)) + '</span>' : '') + '</span></span>' +
    '</button></li>';
}

function videoGrid(items) {
  return '<ul class="grid" id="vgrid">' + items.map((item) => videoCard(item)).join('') + '</ul>' +
    '<p class="empty" id="vempty" hidden>لا توجد حلقات مطابقة لهذا البحث.</p>';
}

function pagerHtml(current, pages, base) {
  if (pages <= 1) return '';
  const href = (n) => base + '/videos' + (n > 1 ? '/' + n : '');
  const wanted = [...new Set([1, pages, current - 1, current, current + 1])]
    .filter((n) => n >= 1 && n <= pages)
    .sort((a, b) => a - b);
  const parts = [];
  let last = 0;
  for (const n of wanted) {
    if (last && n - last > 1) parts.push('<span class="pg gap" aria-hidden="true">…</span>');
    parts.push(n === current
      ? '<span class="pg now" aria-current="page">' + n + '</span>'
      : '<a class="pg" href="' + href(n) + '">' + n + '</a>');
    last = n;
  }
  const prev = current > 1
    ? '<a class="pg nav" href="' + href(current - 1) + '" rel="prev">السابق</a>'
    : '<span class="pg nav off">السابق</span>';
  const next = current < pages
    ? '<a class="pg nav" href="' + href(current + 1) + '" rel="next">التالي</a>'
    : '<span class="pg nav off">التالي</span>';
  return '<nav class="pager" id="vpager" aria-label="صفحات حلقات القناة">' + prev + parts.join('') + next + '</nav>' +
    '<p class="pager-note" id="vpager-note">صفحة ' + current + ' من ' + pages + '</p>';
}

const VIDEOS_SCRIPT = `
(function(){
  var wrap = document.getElementById('vlist');
  if (!wrap) return;
  var grid = document.getElementById('vgrid');
  if (!grid) return;
  var empty = document.getElementById('vempty');
  var count = document.getElementById('vcount');
  var pager = document.getElementById('vpager');
  var pagerNote = document.getElementById('vpager-note');
  var more = document.getElementById('vmore');
  var moreBtn = document.getElementById('vmorebtn');
  var reset = document.getElementById('vreset');
  var input = document.getElementById('vq');
  var panel = document.getElementById('vplayer');
  var slot = document.getElementById('vplayer-slot');
  var pTitle = document.getElementById('vplayer-title');
  var pMeta = document.getElementById('vplayer-meta');
  var pClose = document.getElementById('vplayer-close');
  var PER = 60;
  var baseCards = [].slice.call(grid.querySelectorAll('.card'));
  var baseCount = wrap.getAttribute('data-count') || '';
  var indexUrl = wrap.getAttribute('data-index') || '';
  var index = null, loading = false, pending = null;
  var state = { q: '', series: 'all', year: 'all', shown: 0, list: null };
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function norm(value){
    return String(value || '')
      .replace(/[\\u064B-\\u0652\\u0670\\u0640]/g, '')
      .replace(/[\\u0623\\u0625\\u0622\\u0671]/g, '\\u0627').replace(/\\u0649/g, '\\u064A')
      .replace(/\\u0624/g, '\\u0648').replace(/\\u0626/g, '\\u064A').replace(/\\u0629/g, '\\u0647')
      .replace(/[^\\u0621-\\u064Aa-zA-Z0-9 ]/g, ' ')
      .replace(/\\s+/g, ' ').trim().toLowerCase();
  }
  var MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  function arDate(iso){
    var m = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(String(iso || ''));
    if (!m) return '';
    return Number(m[3]) + ' ' + (MONTHS[Number(m[2]) - 1] || '') + ' ' + m[1];
  }
  function fmtDur(seconds){
    var t = Math.max(0, Math.round(Number(seconds) || 0));
    if (!t) return '';
    var h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    var pad = function(n){ return n < 10 ? '0' + n : '' + n; };
    return h ? h + ':' + pad(m) + ':' + pad(s) : m + ':' + pad(s);
  }
  function escHtml(value){
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function cardHtml(item){
    var id = String(item[0]), title = String(item[1] || ''), date = String(item[2] || '');
    var dur = item[3], si = Number(item[4]);
    var seriesName = (index && si >= 0 && index.s[si]) ? index.s[si][1] : '';
    var meta = [seriesName, arDate(date)].filter(Boolean).join(' · ');
    var d = fmtDur(dur);
    return '<li class="card"><button type="button" class="vopen" aria-label="تشغيل الحلقة: ' + escHtml(title) + '"' +
      ' data-yt="' + escHtml(id) + '" data-title="' + escHtml(title) + '" data-meta="' + escHtml(meta) + '">' +
      '<span class="thumb"><img src="/thumbs/' + encodeURIComponent(id) + '.jpg" alt="" loading="lazy" decoding="async" width="1280" height="720"' +
      ' onerror="this.onerror=null;this.src=\\'https://i.ytimg.com/vi/' + encodeURIComponent(id) + '/hqdefault.jpg\\'">' +
      (d ? '<span class="dur">' + d + '</span>' : '') +
      '<span class="play" aria-hidden="true"></span></span>' +
      '<span class="body"><span class="title">' + escHtml(title) + '</span>' +
      '<span class="meta">' + (seriesName ? '<span class="s">' + escHtml(seriesName) + '</span>' : '') +
      (date ? '<span>' + escHtml(arDate(date)) + '</span>' : '') + '</span></span></button></li>';
  }

  function openPlayer(id, title, meta){
    if (!panel || !slot) return;
    slot.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) +
      '?autoplay=1&rel=0" title="' + escHtml(title) + '" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe>';
    if (pTitle) pTitle.textContent = title;
    if (pMeta) pMeta.textContent = meta || '';
    panel.hidden = false;
    try { panel.scrollIntoView(reduce ? true : { behavior: 'smooth', block: 'start' }); } catch (e) { panel.scrollIntoView(); }
  }
  function closePlayer(){
    if (!panel) return;
    panel.hidden = true;
    if (slot) slot.innerHTML = '';
  }

  grid.addEventListener('click', function(event){
    var card = event.target.closest ? event.target.closest('.vopen') : null;
    if (!card) return;
    var id = card.getAttribute('data-yt');
    if (!id) return;
    event.preventDefault();
    openPlayer(id, card.getAttribute('data-title') || '', card.getAttribute('data-meta') || '');
  });
  if (pClose) pClose.addEventListener('click', closePlayer);
  document.addEventListener('keydown', function(event){ if (event.key === 'Escape') closePlayer(); });

  function ensureIndex(cb){
    if (index) { cb(); return; }
    pending = cb;
    if (loading) return;
    loading = true;
    fetch(indexUrl).then(function(response){ return response.json(); }).then(function(doc){
      index = doc && doc.v ? doc : { s: [], v: [] };
    }).catch(function(){ index = { s: [], v: [] }; }).then(function(){
      loading = false;
      var run = pending; pending = null;
      if (run) run();
    });
  }

  function addMore(){
    var list = state.list || [];
    var slice = list.slice(state.shown, state.shown + PER);
    var html = '';
    for (var i = 0; i < slice.length; i++) html += cardHtml(slice[i]);
    grid.insertAdjacentHTML('beforeend', html);
    state.shown += slice.length;
    if (count) count.textContent = list.length ? ('يعرض ' + state.shown + ' من ' + list.length + ' حلقة') : 'لا نتائج';
    if (empty) empty.hidden = list.length !== 0;
    if (more) more.hidden = state.shown >= list.length;
  }

  function applyFilter(){
    ensureIndex(function(){
      var all = index.v || [];
      var wanted = -2; // -2: كل السلاسل، -1: غير مصنف، 0+: فهرس السلسلة
      if (state.series === 'none') wanted = -1;
      else if (state.series !== 'all') {
        wanted = -1;
        for (var k = 0; k < (index.s || []).length; k++) {
          if (String(index.s[k][0]) === state.series) { wanted = k; break; }
        }
      }
      var list = [];
      for (var i = 0; i < all.length; i++) {
        var item = all[i];
        if (wanted !== -2 && Number(item[4]) !== wanted) continue;
        if (state.year !== 'all' && String(item[2] || '').slice(0, 4) !== state.year) continue;
        if (state.q && norm(item[1]).indexOf(state.q) === -1) continue;
        list.push(item);
      }
      state.list = list;
      state.shown = 0;
      grid.innerHTML = '';
      if (pager) pager.hidden = true;
      if (pagerNote) pagerNote.hidden = true;
      if (reset) reset.hidden = false;
      addMore();
    });
  }

  function restore(){
    state.q = ''; state.series = 'all'; state.year = 'all'; state.list = null; state.shown = 0;
    if (input) input.value = '';
    grid.innerHTML = '';
    for (var i = 0; i < baseCards.length; i++) grid.appendChild(baseCards[i]);
    if (count) count.textContent = baseCount;
    if (empty) empty.hidden = true;
    if (more) more.hidden = true;
    if (reset) reset.hidden = true;
    if (pager) pager.hidden = false;
    if (pagerNote) pagerNote.hidden = false;
    var chips = document.querySelectorAll('.chip[data-kind]');
    for (var c = 0; c < chips.length; c++) chips[c].setAttribute('aria-pressed', String(chips[c].getAttribute('data-value') === 'all'));
  }

  if (input) {
    var timer = 0;
    input.addEventListener('input', function(){
      clearTimeout(timer);
      timer = setTimeout(function(){ state.q = norm(input.value); applyFilter(); }, 160);
    });
  }
  var chips = document.querySelectorAll('.chip[data-kind]');
  for (var k = 0; k < chips.length; k++) {
    chips[k].addEventListener('click', function(event){
      var chip = event.currentTarget;
      var kind = chip.getAttribute('data-kind');
      state[kind] = chip.getAttribute('data-value');
      var group = document.querySelectorAll('.chip[data-kind="' + kind + '"]');
      for (var g = 0; g < group.length; g++) group[g].setAttribute('aria-pressed', String(group[g] === chip));
      applyFilter();
    });
  }
  if (moreBtn) moreBtn.addEventListener('click', addMore);
  if (reset) reset.addEventListener('click', restore);
})();
`;

function videosPage({ site, yt, videos, page, base, origin }) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  const total = videos.total;
  const pages = Math.max(1, Math.ceil(total / VIDEOS_PER_PAGE));
  const current = Math.min(Math.max(1, Number(page) || 1), pages);
  const start = (current - 1) * VIDEOS_PER_PAGE;
  const items = videos.items.slice(start, start + VIDEOS_PER_PAGE);
  const canonical = origin + base + '/videos' + (current > 1 ? '/' + current : '');
  const fetched = String((videos.channel && videos.channel.fetchedAt) || '').slice(0, 10);
  const shownCount = 'يعرض ' + items.length + ' من ' + total + ' حلقة';
  const description = total
    ? 'حلقات قناة ' + name + ' على يوتيوب: ' + total + ' حلقة بأسمائها ومدتها وتاريخ نشرها، مع بحث وتصنيف بالسلاسل، تُشغَّل داخل الموقع.'
    : 'حلقات قناة ' + name + ' على يوتيوب داخل الموقع.';
  const seriesChips = videos.series.map((entry) => ({
    value: entry.slug,
    label: entry.name + ' (' + entry.count + ')'
  }));
  if (videos.uncategorized) seriesChips.push({ value: 'none', label: 'غير مصنف (' + videos.uncategorized + ')' });
  const years = [...new Set(videos.items.map((item) => String(item.d || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': canonical,
        url: canonical,
        name: 'حلقات القناة — ' + name,
        description,
        inLanguage: 'ar',
        isPartOf: { '@type': 'WebSite', name: site.siteName || name, url: origin + base + '/' },
        about: { '@type': 'Person', name, sameAs: site.youtube ? [site.youtube] : undefined }
      },
      {
        '@type': 'ItemList',
        numberOfItems: total,
        itemListOrder: 'https://schema.org/ItemListOrderDescending',
        itemListElement: items.slice(0, 60).map((item, index) => ({
          '@type': 'ListItem',
          position: start + index + 1,
          item: {
            '@type': 'VideoObject',
            name: item.t,
            thumbnailUrl: [origin + item.img],
            uploadDate: item.d || undefined,
            duration: item.dur ? 'PT' + item.dur + 'S' : undefined,
            embedUrl: 'https://www.youtube-nocookie.com/embed/' + item.id,
            url: origin + base + '/videos' + (current > 1 ? '/' + current : '')
          }
        }))
      }
    ]
  };
  const stats =
    '<ul class="stats">' +
    (total ? '<li><b>' + total + '</b><span>حلقة على القناة</span></li>' : '') +
    (videos.series.length ? '<li><b>' + videos.series.length + '</b><span>سلسلة</span></li>' : '') +
    (fetched ? '<li><b>' + esc(arDate(fetched)) + '</b><span>آخر تحديث من يوتيوب</span></li>' : '') +
    '</ul>';
  const toolbar = total
    ? '<div class="toolbar">' +
      '<div class="search">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16.5 16.5 21 21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' +
      '<input id="vq" type="search" inputmode="search" placeholder="ابحث في عناوين حلقات القناة…" autocomplete="off" aria-label="بحث في عناوين حلقات القناة">' +
      '</div>' +
      '<div class="filters">' +
      scrollChipsRow('series', 'السلسلة', [{ value: 'all', label: 'الكل' }, ...seriesChips], 'all') +
      (years.length > 1 ? chipsRow('year', 'السنة', [{ value: 'all', label: 'الكل' }, ...years.map((year) => ({ value: year, label: year }))], 'all') : '') +
      '<div class="row"><button type="button" class="chip reset" id="vreset" hidden>مسح التصفية</button></div>' +
      '</div></div>'
    : '';
  const playerPanel = total
    ? '<section class="vplayer" id="vplayer" hidden aria-label="مشغل الحلقة">' +
      '<div class="vplayer-frame" id="vplayer-slot"></div>' +
      '<div class="vplayer-body">' +
      '<h2 id="vplayer-title"></h2>' +
      '<p class="meta" id="vplayer-meta"></p>' +
      '<div class="vplayer-actions">' +
      '<button type="button" class="btn ghost" id="vplayer-close">إغلاق المشغل</button>' +
      '</div></div></section>'
    : '';
  const body =
    topbar(site, base, 'videos') +
    '<main id="main"><div class="wrap">' +
    '<nav class="crumb" aria-label="مسار التصفح"><a href="' + base + '/">الرئيسية</a><span>/</span><span>حلقات القناة</span></nav>' +
    '<section class="hero" style="padding-top:18px">' +
    '<p class="eyebrow">أرشيف القناة على يوتيوب</p>' +
    '<h1>حلقات القناة</h1>' +
    '<p class="lede">كل ما نُشر على قناة ' + esc(name) + ' على يوتيوب، من الأحدث إلى الأقدم: الاسم والمدة وتاريخ النشر، مع بحث فوري وتصنيف بالسلاسل. الفيديوهات تُشغَّل داخل الموقع من يوتيوب بلا إعادة استضافة.</p>' +
    stats +
    '</section>' +
    toolbar +
    playerPanel +
    '<div class="vlist" id="vlist" data-total="' + total + '" data-count="' + esc(shownCount) + '" data-index="' + VIDEOS_INDEX + '?v=' + esc(String(fetched || '')) + '">' +
    '<p class="count" id="vcount" role="status" aria-live="polite">' + esc(shownCount) + '</p>' +
    (total ? videoGrid(items) : '<p class="empty">لم تُحدَّث بيانات القناة بعد، وستظهر الحلقات هنا فور سحبها من يوتيوب.</p>') +
    '<p class="more" id="vmore" hidden><button type="button" class="btn ghost" id="vmorebtn">عرض المزيد</button></p>' +
    pagerHtml(current, pages, base) +
    '</div>' +
    '<p class="note" style="margin-top:22px">البيانات محدَّثة من يوتيوب مباشرة، وتُخزَّن مع الموقع فلا يُنادى الـAPI عند كل زيارة. لمشاهدة أرشيف الموقع القديم <a href="' + base + '/#archive">اذهب إلى قسم الحلقات</a>.</p>' +
    '</div></main>' +
    '<script>' + VIDEOS_SCRIPT + '</script>' +
    pageFoot(site, base, origin);
  return pageHead({
    site, base, origin,
    title: (current > 1 ? 'حلقات القناة — صفحة ' + current + ' — ' : 'حلقات القناة — ') + name,
    description,
    canonical,
    image: items[0] ? items[0].img : '/og-home.jpg',
    imageAlt: 'حلقات قناة ' + name,
    type: 'website',
    jsonLd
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

function articlesPage({ site, articles, base, origin }) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  const items = (articles.items || []).slice();
  const canonical = origin + base + '/articles';
  const description = items.length
    ? 'مقالات ' + name + ': مقالات صحفية من «دفتر أحوال الروافض» بجريدة «هوت بلدي».'
    : 'مقالات ' + name + ' في الصحافة.';
  const jsonLd = {
    '@context': 'https://schema.org',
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
  };
  const index = items.length
    ? '<ul class="paper-index">' + items.map((item) =>
        '<li><a href="#' + esc(item.slug) + '">' + esc(item.title) + '</a>' +
        '<span>' + esc(item.date || '') + '</span></li>').join('') + '</ul>'
    : '';
  const tabs = '';
  const body =
    topbar(site, base, 'articles') +
    '<main id="main"><div class="wrap articles">' +
    '<nav class="crumb" aria-label="مسار التصفح"><a href="' + base + '/">الرئيسية</a><span>/</span><span>مقالات</span></nav>' +
    '<section class="hero" style="padding-top:18px">' +
    '<p class="eyebrow">في الصحافة وعلى الشبكة</p>' +
    '<h1>مقالات ' + esc(name) + '</h1>' +
    '<p class="lede">' + esc(items.length
      ? 'مقالات نُشرت في جريدة «هوت بلدي» في عمود «دفتر أحوال الروافض»: تحت كل صورة نص المقال مستخرجًا منها، مع تصحيح الأخطاء الظاهرة في الطباعة.'
      : 'تُضاف المقالات هنا فور توفرها.') + '</p>' +
    tabs +
    '</section>' +
    (items.length
      ? '<section class="articles-sec" id="press"><h2>مقالات صحفية</h2>' +
        '<p class="sec-lede">جريدة «هوت بلدي» — عمود «دفتر أحوال الروافض».</p>' +
        index +
        items.map((item) => articleCard(item, base)).join('') +
        '</section>'
      : '<p class="empty">لا توجد مقالات صحفية منشورة بعد.</p>') +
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

/* ============================ صفحة الروابط ============================ */

const LINK_ICONS = {
  globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.7 2.6 15.3 0 18M12 3c-2.6 2.7-2.6 15.3 0 18"/></svg>',
  youtube: YT_ICON,
  facebook: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.6 21v-7.1h2.4l.4-2.8h-2.8V9.3c0-.8.2-1.4 1.4-1.4h1.5V5.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2h-2.4v2.8h2.4V21z"/></svg>',
  dalil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5.5C10.3 4.2 7.9 3.8 4.5 4v13.5c3.4-.2 5.8.2 7.5 1.5 1.7-1.3 4.1-1.7 7.5-1.5V4c-3.4-.2-5.8.2-7.5 1.5z"/><path d="M12 5.5V19"/></svg>',
  archive: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="4.5" rx="1.2"/><path d="M5.5 9v9.2A1.8 1.8 0 0 0 7.3 20h9.4a1.8 1.8 0 0 0 1.8-1.8V9"/><path d="M9.8 13h4.4"/></svg>',
  tiktok: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.6 3.2c.4 2.2 1.9 3.7 4.1 3.9v2.7c-1.5.1-2.9-.4-4.1-1.3v6.2a5.4 5.4 0 1 1-5.4-5.4c.3 0 .6 0 .9.1v2.8a2.6 2.6 0 1 0 1.8 2.5V3.2z"/></svg>',
  telegram: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.6 4.3 2.9 11.5c-.9.3-.9 1.5 0 1.8l4.5 1.5 1.7 5.1c.2.7 1.1.9 1.6.3l2.4-2.6 4.6 3.4c.7.5 1.6.1 1.8-.7l3-14.5c.2-.9-.7-1.6-1.5-1.3zM9.4 14.2l8.2-6.2-6.4 7z"/></svg>'
};

// منصات الدكتور الرسمية، بالترتيب المعتمد في صفحة /links.
// الموقع ويوتيوب يُقرآن من بيانات الموقع، والباقي ثابت هنا.
const PLATFORM_LINKS = [
  { label: 'الموقع الرسمي', icon: 'globe', self: true },
  { label: 'قناة يوتيوب', icon: 'youtube', youtube: true },
  { label: 'صفحة فيسبوك', icon: 'facebook', href: 'https://www.facebook.com/DrHazemTaha1', shown: 'facebook.com/DrHazemTaha1' },
  { label: 'منصة دليل', icon: 'dalil', href: 'https://daliel.net', shown: 'daliel.net' },
  { label: 'الأرشيف الاحتياطي', icon: 'archive', href: 'https://hazem-archive.pages.dev', shown: 'hazem-archive.pages.dev' }
];

function shortUrl(value) {
  return String(value || '').replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
}

// صفحة واحدة تجمع منصات الدكتور، تُشارَك بدل نثر الروابط في وصف القناة.
function linksPage({ site, base, origin }) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  const title = 'د. حازم طه إسماعيل | كل الروابط الرسمية';
  const description = 'د. حازم طه إسماعيل | كل الروابط الرسمية';
  const canonical = origin + base + '/links';
  const yt = site.youtube || 'https://www.youtube.com/@drhazemtaha79';
  const subscribe = yt + (yt.indexOf('?') === -1 ? '?' : '&') + 'sub_confirmation=1';
  let host = '';
  try { host = new URL(origin).host; } catch { host = shortUrl(origin); }

  const items = PLATFORM_LINKS.map((entry) => {
    let href = entry.href;
    let shown = entry.shown;
    let external = true;
    if (entry.self) { href = base + '/'; shown = host; external = false; }
    if (entry.youtube) { href = yt; shown = shortUrl(yt); }
    return '<li><a href="' + esc(href) + '"' + (external ? ' target="_blank" rel="noopener"' : '') + '>' +
      '<span class="ic ic-' + entry.icon + '" aria-hidden="true">' + LINK_ICONS[entry.icon] + '</span>' +
      '<span class="tx"><b>' + esc(entry.label) + '</b>' + (shown ? '<span class="u">' + esc(shown) + '</span>' : '') + '</span>' +
      '<span class="go" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m14.5 5.5-6 6.5 6 6.5"/></svg></span>' +
      '</a></li>';
  }).join('');

  const body =
    topbar(site, base, '') +
    '<main id="main"><div class="wrap"><div class="links-page">' +
    '<span class="links-avatar" aria-hidden="true"><img src="' + base + '/portrait.jpg" alt="" width="96" height="96" onerror="this.remove()"></span>' +
    '<h1>' + esc(name) + '</h1>' +
    '<p class="links-sub">الفرق والمذاهب — كل الروابط الرسمية في مكان واحد</p>' +
    '<a class="links-cta" href="' + esc(subscribe) + '" target="_blank" rel="noopener">' + YT_ICON + '<span>اشترك في قناة يوتيوب</span></a>' +
    '<ul class="links-list">' + items + '</ul>' +
    '<p class="links-foot">رابط واحد يجمع كل منصات الدكتور الرسمية — شاركه ليصل غيرك للدروس والكتب.</p>' +
    '</div></div></main>' +
    pageFoot(site, base, origin);

  return pageHead({
    site, base, origin, title, description, canonical,
    image: origin + base + '/portrait.jpg',
    imageAlt: name,
    type: 'website'
  }) + body;
}

/* ==================== صفحات السياسات والتواصل ==================== */

const LEGAL_UPDATED = '20 ديسمبر 2026';

// صفحة نصية بسيطة (خصوصية/شروط): أقسام عنوان + فقرات، بنفس شكل صفحة «عن الشيخ».
function textPage({ site, base, origin, slug, title, description, eyebrow, lede, sections, extra }) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  const canonical = origin + base + '/' + slug;
  const body =
    topbar(site, base, '') +
    '<main id="main"><div class="wrap about">' +
    '<nav class="crumb" aria-label="مسار التصفح"><a href="' + base + '/">الرئيسية</a><span>/</span><span>' + esc(title) + '</span></nav>' +
    '<section class="hero" style="padding-top:18px">' +
    '<p class="eyebrow">' + esc(eyebrow) + '</p>' +
    '<h1>' + esc(title) + '</h1>' +
    '<p class="lede">' + esc(lede) + '</p>' +
    '</section>' +
    sections.map(([heading, paragraphs]) =>
      '<section><h2>' + esc(heading) + '</h2>' +
      paragraphs.map((paragraph) => '<p>' + esc(paragraph) + '</p>').join('') +
      '</section>').join('') +
    (extra || '') +
    '<p class="fine" style="margin:18px 0 0">آخر تحديث: ' + LEGAL_UPDATED + '</p>' +
    '</div></main>' +
    pageFoot(site, base, origin);
  return pageHead({
    site, base, origin,
    title: title + ' — ' + name,
    description,
    canonical,
    type: 'website'
  }) + body;
}

function privacyPage({ site, base, origin }) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  return textPage({
    site, base, origin,
    slug: 'privacy',
    title: 'سياسة الخصوصية',
    eyebrow: 'الخصوصية',
    lede: 'باختصار: موقع ' + name + ' لا يجمع منك أي بيانات شخصية، ولا فيه إعلانات ولا أدوات تتبع.',
    description: 'سياسة خصوصية موقع ' + name + ': لا جمع لبيانات شخصية، لا تتبع إعلاني، وكيف يتعامل الموقع مع مشغل يوتيوب وبيانات الاستضافة.',
    sections: [
      ['لا نجمع بيانات شخصية', [
        'الموقع لا يحتوي على نماذج تسجيل أو حسابات أو قوائم بريدية، ولا يطلب منك اسمك أو بريدك أو رقم هاتفك في أي خطوة.',
        'لا نبيع أي بيانات ولا نشاركها مع أطراف أخرى؛ لأنه ببساطة لا توجد لدينا بيانات نشاركها.'
      ]],
      ['لا تتبع إعلاني', [
        'لا توجد في الموقع إعلانات، ولا أدوات تحليل زوار، ولا بكسلات تتبع تابعة لشبكات إعلانية.',
        'الموقع لا يضع ملفات تعريف ارتباط (كوكيز) من عنده.'
      ]],
      ['الفيديوهات من يوتيوب', [
        'الحلقات تُعرض من خلال مشغل يوتيوب داخل الصفحة، ونستخدم نطاق youtube-nocookie.com لتقليل التتبع.',
        'عند تشغيل فيديو قد تضع جوجل أو يوتيوب ملفات تعريف ارتباط أو تجمع بيانات عن المشاهدة وفق سياسة خصوصية جوجل، وهذا خارج نطاق سيطرتنا.',
        'صور الحلقات (المصغرات) محفوظة على الموقع نفسه ولا تُطلب من أي موقع خارجي.'
      ]],
      ['بيانات الاستضافة', [
        'الموقع مستضاف على شبكة Cloudflare، وهي تسجل بيانات تقنية أساسية عن الطلبات (مثل عنوان IP ونوع المتصفح ووقت الزيارة) لتشغيل الخدمة وحمايتها من الهجمات. لا نطّلع على هذه السجلات إلا عند الحاجة لمعالجة عطل أو هجوم.'
      ]],
      ['روابط لمواقع أخرى', [
        'الموقع فيه روابط لحسابات الدكتور على يوتيوب وفيسبوك وتيك توك وتيليجرام. لكل من هذه المواقع سياسة خصوصية خاصة به، وننصح بمراجعتها.'
      ]],
      ['تغييرات على هذه السياسة', [
        'إذا تغيّر شيء في طريقة عمل الموقع، تُحدَّث هذه الصفحة ويظهر تاريخ آخر تحديث في آخرها.'
      ]]
    ],
    extra: '<section><h2>للتواصل</h2><p>أي سؤال عن الخصوصية تجده في صفحة <a href="' + base + '/contact">تواصل</a>.</p></section>'
  });
}

function termsPage({ site, base, origin }) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  return textPage({
    site, base, origin,
    slug: 'terms',
    title: 'شروط الاستخدام',
    eyebrow: 'الشروط',
    lede: 'قواعد بسيطة لاستخدام موقع ' + name + '، وأهمها: المحتوى للدكتور، والاستخدام الشخصي غير التجاري متاح للجميع.',
    description: 'شروط استخدام موقع ' + name + ': طبيعة الموقع، الملكية الفكرية للمحتوى، حدود إعادة النشر، وحالة المحتوى والروابط.',
    sections: [
      ['طبيعة الموقع', [
        'الموقع يجمع حلقات الدكتور حازم طه إسماعيل ودروسه ومؤلفاته وروابط حساباته الرسمية، ويعرض الفيديوهات من قناته على يوتيوب دون إعادة استضافتها.'
      ]],
      ['استخدام الموقع', [
        'تصفح الموقع ومشاهدة الحلقات وتحميل الكتب متاح للاستخدام الشخصي غير التجاري.',
        'لا يجوز تعطيل الموقع أو محاولة اختراقه أو استخدامه بما يضر بالآخرين.'
      ]],
      ['الملكية الفكرية', [
        'الحقوق في الحلقات والكتب والمقالات محفوظة للدكتور حازم طه إسماعيل أو لأصحابها.',
        'لا يجوز إعادة نشر المحتوى تجاريًا، ولا إعادة استضافته، ولا تعديله ونشره باسم آخر.',
        'الاقتباس للأغراض العلمية والدعوية مسموح مع الإشارة إلى المصدر.'
      ]],
      ['الكتب والملفات', [
        'ملفات PDF للكتب متاحة للتحميل للاطلاع والاستفادة، ولا يجوز بيعها أو إعادة توزيعها تجاريًا.'
      ]],
      ['المحتوى مقدَّم كما هو', [
        'نبذل جهدنا في دقة العناوين والتواريخ، لكن المحتوى يُقدَّم كما هو ودون ضمان.',
        'قد تتوقف بعض الفيديوهات إذا حُذفت من يوتيوب أو تغيّرت إعداداتها، وقد تتغير الروابط دون إشعار.'
      ]],
      ['روابط خارجية', [
        'الموقع يحيل إلى مواقع أخرى مثل يوتيوب وفيسبوك وتيك توك وتيليجرام، ولسنا مسؤولين عن محتواها أو سياساتها.'
      ]],
      ['تغييرات على الشروط', [
        'قد تُحدَّث هذه الشروط عند إضافة خدمات جديدة، ويظهر تاريخ آخر تحديث في آخر الصفحة.'
      ]]
    ]
  });
}

function contactPage({ site, base, origin }) {
  const name = site.name || 'د/ حازم طه إسماعيل';
  const yt = site.youtube || 'https://www.youtube.com/@drhazemtaha79';
  const channels = [
    {
      label: 'قناة يوتيوب',
      href: yt,
      shown: shortUrl(yt),
      icon: 'youtube',
      note: 'التعليق على أي حلقة، أو رسالة عبر تبويب «المجتمع» في القناة.'
    },
    {
      label: 'صفحة فيسبوك',
      href: 'https://www.facebook.com/DrHazemTaha1',
      shown: 'facebook.com/DrHazemTaha1',
      icon: 'facebook',
      note: 'الصفحة الرسمية للدكتور على فيسبوك، ومنها تُرسل الرسائل الخاصة.'
    },
    {
      label: 'تيليجرام',
      href: 'https://t.me/Sunnis9',
      shown: 't.me/Sunnis9',
      icon: 'telegram',
      note: 'قناة الدكتور على تيليجرام، ومنها يمكن إرسال رسالة مباشرة.'
    }
  ];
  const items = channels.map((entry) =>
    '<li><a href="' + esc(entry.href) + '" target="_blank" rel="noopener">' +
    '<span class="ic" aria-hidden="true">' + LINK_ICONS[entry.icon] + '</span>' +
    '<span class="tx"><b>' + esc(entry.label) + '</b><span class="u">' + esc(entry.shown) + '</span>' +
    (entry.note ? '<span class="n">' + esc(entry.note) + '</span>' : '') + '</span>' +
    '</a></li>').join('');
  const canonical = origin + base + '/contact';
  const description = 'طرق التواصل مع ' + name + ': قناته على يوتيوب، وصفحته على فيسبوك، وقناته على تيليجرام.';
  const body =
    topbar(site, base, '') +
    '<main id="main"><div class="wrap about">' +
    '<nav class="crumb" aria-label="مسار التصفح"><a href="' + base + '/">الرئيسية</a><span>/</span><span>تواصل</span></nav>' +
    '<section class="hero" style="padding-top:18px">' +
    '<p class="eyebrow">تواصل</p>' +
    '<h1>تواصل مع ' + esc(name) + '</h1>' +
    '<p class="lede">القنوات الرسمية للتواصل: قناة يوتيوب، وصفحة فيسبوك، وتيليجرام — وكلها تُدار من الدكتور وفريقه.</p>' +
    '</section>' +
    '<ul class="links-list contact-list">' + items + '</ul>' +
    '<p class="fine" style="margin:18px 0 0">لأي استفسار عن المحتوى أو حقوق النشر، راسلنا عبر إحدى القناتين أعلاه، واذكر اسم الحلقة أو رابطها إن كان السؤال عنها.</p>' +
    '<p class="fine" style="margin:10px 0 0">كل روابط الدكتور الرسمية في مكان واحد: <a href="' + base + '/links">صفحة الروابط</a>.</p>' +
    '</div></main>' +
    pageFoot(site, base, origin);
  return pageHead({
    site, base, origin,
    title: 'تواصل — ' + name,
    description,
    canonical,
    type: 'website'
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

function sitemapXml({ model, videos, base, origin }) {
  const url = (path, lastmod, priority) =>
    '<url><loc>' + esc(origin + base + path) + '</loc>' +
    (lastmod ? '<lastmod>' + esc(lastmod) + '</lastmod>' : '') +
    (priority ? '<priority>' + priority + '</priority>' : '') + '</url>';
  const newest = model.items.reduce((max, item) => (item.d > max ? item.d : max), '');
  // صفحات حلقات القناة: صفحة أولى + صفحة لكل 60 حلقة
  const videoPageCount = videos && videos.total ? Math.ceil(videos.total / VIDEOS_PER_PAGE) : 0;
  const videoPages = [];
  for (let n = 2; n <= videoPageCount; n++) videoPages.push(url('/videos/' + n, '', '0.4'));
  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    url('/', newest, '1.0') +
    url('/about', '', '0.5') +
    url('/contact', '', '0.4') +
    url('/privacy', '', '0.2') +
    url('/terms', '', '0.2') +
    url('/links', '', '0.8') +
    url('/books', '', '0.6') +
    url('/articles', '', '0.6') +
    (videoPageCount ? url('/videos', '', '0.9') + videoPages.join('') : '') +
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
  if (STATIC_ASSETS.has(path) || path.startsWith('/fonts/') || path.startsWith('/thumbs/') || path.startsWith(BOOK_DIR) || path.startsWith(ARTICLES_IMG_DIR)) {
    const assetPath = '/hazem' + path;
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
    const videos = await loadYoutube(env, url.origin);
    return new Response(request.method === 'HEAD' ? null : sitemapXml({ ...ctx, videos: videos ? buildVideoModel(videos) : null }), {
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
    const articles = await loadArticles(env, url.origin);
    return new Response(request.method === 'HEAD' ? null : articlesPage({ ...ctx, articles }), { status: 200, headers: html });
  }
  if (path === '/about' || path === '/about/') {
    return new Response(request.method === 'HEAD' ? null : aboutPage(ctx), { status: 200, headers: html });
  }
  if (path === '/privacy' || path === '/privacy/') {
    return new Response(request.method === 'HEAD' ? null : privacyPage(ctx), { status: 200, headers: html });
  }
  if (path === '/terms' || path === '/terms/') {
    return new Response(request.method === 'HEAD' ? null : termsPage(ctx), { status: 200, headers: html });
  }
  if (path === '/contact' || path === '/contact/') {
    return new Response(request.method === 'HEAD' ? null : contactPage(ctx), { status: 200, headers: html });
  }
  if (path === '/links' || path === '/links/') {
    return new Response(request.method === 'HEAD' ? null : linksPage(ctx), { status: 200, headers: html });
  }
  const lessonMatch = LESSON_RE.exec(path);
  if (lessonMatch) {
    const item = model.byId.get(Number(lessonMatch[1]));
    if (!item) {
      return new Response(request.method === 'HEAD' ? null : notFoundPage(ctx), { status: 404, headers: { ...html, 'Cache-Control': 'no-store' } });
    }
    return new Response(request.method === 'HEAD' ? null : lessonPage({ ...ctx, item }), { status: 200, headers: html });
  }
  const videosMatch = /^\/videos(?:\/(\d{1,3}))?\/?$/.exec(path);
  if (videosMatch) {
    const doc = await loadYoutube(env, url.origin);
    const videos = buildVideoModel(doc);
    const pageNumber = videosMatch[1] ? Number(videosMatch[1]) : 1;
    const pageCount = Math.max(1, Math.ceil(videos.total / VIDEOS_PER_PAGE));
    if (!Number.isFinite(pageNumber) || pageNumber < 1 || pageNumber > pageCount) {
      return new Response(request.method === 'HEAD' ? null : notFoundPage(ctx), { status: 404, headers: { ...html, 'Cache-Control': 'no-store' } });
    }
    return new Response(request.method === 'HEAD' ? null : videosPage({ ...ctx, yt: doc, videos, page: pageNumber }), { status: 200, headers: html });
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
