import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { handleRequest } from './index.js';
import { hazemBase, isPreviewHost } from './hazem-site.js';

const data = JSON.parse(fs.readFileSync(new URL('../../app/hazem/archive.json', import.meta.url), 'utf8'));
const site = JSON.parse(fs.readFileSync(new URL('../../app/hazem/site.json', import.meta.url), 'utf8'));
const sample = data.videos[0];
const ASSET_ROOT = new URL('../../app/', import.meta.url);

function envWith({ archive = data, config = site, hosts = '', daliel = null } = {}) {
  return {
    HAZEM_HOSTS: hosts,
    ASSETS: {
      async fetch(req) {
        const path = new URL(req.url).pathname;
        if (path === '/hazem/archive.json') {
          return new Response(JSON.stringify(archive), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        if (path === '/hazem/site.json') {
          return new Response(JSON.stringify(config), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        if (path === '/hazem/daliel.json' && daliel) {
          return new Response(JSON.stringify(daliel), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        try {
          const file = fs.readFileSync(new URL('.' + path, ASSET_ROOT));
          return new Response(file, { status: 200 });
        } catch {
          return new Response('missing', { status: 404 });
        }
      }
    }
  };
}
const noFetch = async () => { throw new Error('unexpected network call'); };

async function get(path, env = envWith(), host = 'site.example') {
  return handleRequest(new Request('https://' + host + path), env, noFetch);
}

describe('أرشيف د/ حازم طه إسماعيل — النسخة الإنتاجية', () => {
  it('البيانات كاملة: 601 حلقة بكل حقولها', () => {
    assert.equal(data.count, data.videos.length);
    assert.equal(data.videos.length, 601);
    for (const video of data.videos) {
      assert.ok(Number.isInteger(video.id) && video.id > 0, 'id: ' + video.id);
      assert.ok(typeof video.t === 'string' && video.t.trim().length > 0, 'title: ' + video.id);
      assert.match(video.img, /^https:\/\/(daliel\.net|i\.ytimg\.com)\//);
      if (video.d) assert.match(video.d, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(typeof video.source_channel === 'string' && video.source_channel.trim().length > 0, 'source_channel: ' + video.id);
      assert.ok(video.yt || /^https:\/\//.test(video.src), 'source: ' + video.id);
    }
    assert.equal(new Set(data.videos.map((v) => v.id)).size, data.videos.length, 'لا معرفات مكررة');
  });

  it('الغلاف: 601 رابط حلقة، بحث وتصفية، وبيانات SEO كاملة', async () => {
    const r = await get('');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('Content-Type'), /text\/html/);
    const html = await r.text();
    for (const video of data.videos) {
      assert.ok(html.includes('/lesson/' + video.id), 'رابط الحلقة ' + video.id);
    }
    assert.equal((html.match(/class="card"/g) || []).length, 601, 'كل الحلقات ظاهرة في الصفحة');
    assert.ok(html.includes('id="q"'), 'خانة البحث');
    assert.ok(html.includes('data-kind="year"'), 'تصفية السنوات');
    assert.ok(html.includes('data-kind="series"'), 'تصفية السلاسل');
    assert.equal((html.match(/المصدر: قناة الندى الفضائية/g) || []).length, 16, 'تمييز فيديوهات قناة الندى');
    assert.ok(html.includes('<link rel="canonical" href="https://site.example/">'), 'canonical');
    assert.ok(html.includes('property="og:title"'), 'og:title');
    assert.ok(html.includes('property="og:image" content="https://site.example/portrait.jpg"'), 'og:image');
    assert.ok(html.includes('name="twitter:card" content="summary_large_image"'), 'twitter card');
    assert.ok(html.includes('"@type":"WebSite"'), 'JSON-LD WebSite');
    assert.ok(html.includes('"@type":"Person"'), 'JSON-LD Person');
    assert.ok(html.includes('SearchAction'), 'بحث في الموقع للفهرسة');
    assert.ok(html.includes('href="/styles.css"'), 'ملف التنسيقات');
    // المعاينة على مضيف المنصة تُترك بلا فهرسة حتى لا تنافس دومين الشيخ؛
    // وعلى الدومين المخصص تصبح قابلة للفهرسة بنفس الكود (اختبار الدومين أدناه).
    assert.ok(html.includes('name="robots" content="index,follow'), 'النطاق الحقيقي مفهرس');
    assert.match(r.headers.get('X-Robots-Tag'), /index/);
  });

  it('لا أثر لهوية حارس ولا بانر العرض التجريبي', async () => {
    const pages = ['', '/about', '/series/qala-shia', '/lesson/' + sample.id];
    for (const path of pages) {
      const html = await (await get(path)).text();
      for (const forbidden of ['أهل الأثر', 'عرض تجريبي', 'غير منشور', 'horrass96', 'hero-featured', '#08251A', '#C9A227', '/icons/icon-192.png', 'الشيخ خالد الحارس']) {
        assert.ok(!html.includes(forbidden), path + ' ما زال يحتوي: ' + forbidden);
      }
    }
  });

  it('كل صفحة حلقة: عنوان ووصف وصورة وبطاقة مشاركة وJSON-LD', async () => {
    const ids = data.videos.map((v) => v.id);
    const probe = [ids[0], ids[1], ids[Math.floor(ids.length / 2)], ids[ids.length - 1]];
    for (const id of probe) {
      const video = data.videos.find((v) => v.id === id);
      const r = await get('/lesson/' + id);
      assert.equal(r.status, 200, 'حلقة ' + id);
      const html = await r.text();
      assert.ok(html.includes('<title>'), 'title');
      assert.match(html, /<title>[^<]*<\/title>/);
      assert.ok(html.includes('name="description" content="'), 'description');
      assert.ok(html.includes('property="og:image" content="' + video.img.replace(/&/g, '&amp;') + '"'), 'og:image للحلقة');
      assert.ok(html.includes('name="twitter:card" content="summary_large_image"'), 'twitter card');
      assert.ok(html.includes('property="og:type" content="video.other"'), 'og:type');
      assert.ok(html.includes('"@type":"VideoObject"'), 'VideoObject');
      if (video.d) assert.ok(html.includes('"uploadDate":"' + video.d + '"'), 'uploadDate');
      assert.ok(html.includes('"@type":"BreadcrumbList"'), 'breadcrumb');
      assert.ok(html.includes('rel="canonical" href="https://site.example/lesson/' + id + '"'), 'canonical');
      if (video.yt) assert.ok(html.includes('youtube-nocookie.com/embed/' + video.yt), 'المشغل');
    }
  });

  it('حلقة غير موجودة 404، وصفحة 404 عربية', async () => {
    const r = await get('/lesson/999999999');
    assert.equal(r.status, 404);
    const html = await r.text();
    assert.ok(html.includes('الصفحة غير موجودة'));
  });

  it('صفحات السلاسل تعمل وتحمل حلقاتها', async () => {
    const seriesHtml = await (await get('')).text();
    const slugs = [...seriesHtml.matchAll(/href="\/series\/([a-z0-9-]+)"/g)].map((m) => m[1]);
    assert.ok(slugs.length >= 6, 'عدد السلاسل ' + slugs.length);
    for (const slug of new Set(slugs)) {
      const r = await get('/series/' + slug);
      assert.equal(r.status, 200, slug);
      const html = await r.text();
      assert.ok(html.includes('class="card"'), 'حلقات السلسلة ' + slug);
      assert.ok(html.includes('rel="canonical" href="https://site.example/series/' + slug + '"'));
    }
  });

  it('sitemap.xml يحوي كل الحلقات، وrobots.txt يسمح بالفهرسة', async () => {
    const sm = await get('/sitemap.xml');
    assert.equal(sm.status, 200);
    assert.match(sm.headers.get('Content-Type'), /xml/);
    const xml = await sm.text();
    for (const video of data.videos) assert.ok(xml.includes('<loc>https://site.example/lesson/' + video.id + '</loc>'), 'sitemap ' + video.id);
    assert.ok(xml.includes('<loc>https://site.example/</loc>'));
    assert.ok(xml.includes('<loc>https://site.example/about</loc>'));
    const robots = await get('/robots.txt');
    const text = await robots.text();
    assert.ok(text.includes('Allow: /'));
    assert.ok(text.includes('Sitemap: https://site.example/sitemap.xml'));
  });

  it('عن الشيخ: ترجمة الدكتور تظهر بسطر مصدرها، والمكان الجاهز يظهر حين تفرغ النبذة', async () => {
    const html = await (await get('/about')).text();
    assert.ok(html.includes('ترجمة الدكتور'), 'عنوان القسم');
    assert.ok(html.includes(site.bio.translation[0]), 'نص الترجمة');
    assert.ok(html.includes('المصدر: نبذة المؤلف في كتبه، وسيرته بقلمه.'), 'سطر المصدر');
    assert.ok(html.includes('<p class="fine">المصدر:'), 'سطر المصدر صغير');
    const empty = envWith({ config: { ...site, bio: {} } });
    assert.ok((await (await get('/about', empty)).text()).includes('مكان مخصص'), 'المكان الجاهز عند الفراغ');
    assert.ok(html.includes('"@type":"ProfilePage"'));
    assert.ok(html.includes('https://www.youtube.com/@drhazemtaha79'), 'رابط القناة');
    const filled = envWith({ config: { ...site, bio: { intro: ['نص تجريبي'], teachers: [], works: [], activities: [] } } });
    const filledHtml = await (await get('/about', filled)).text();
    assert.ok(filledHtml.includes('نص تجريبي'), 'النص يظهر عند إضافته');
    const home = await (await get('', filled)).text();
    assert.ok(home.includes('نص تجريبي'), 'النص يظهر في الغلاف أيضًا');
  });

  it('قسم الكتب: أربعة كتب بعناوينها وعدد صفحاتها في الصفحة والغلاف وخريطة الموقع', async () => {
    assert.equal(site.books.length, 4, 'أربعة كتب في البيانات');
    const r = await get('/books');
    assert.equal(r.status, 200);
    const html = await r.text();
    assert.equal((html.match(/class="book(?: book-text)?"/g) || []).length, 4, 'كل الكتب في الصفحة');
    for (const book of site.books) {
      assert.ok(html.includes(book.title), 'عنوان: ' + book.title);
      assert.ok(html.includes(book.pages + ' صفحة'), 'عدد الصفحات: ' + book.title);
      assert.ok(html.includes('د/ حازم طه إسماعيل'), 'اسم المؤلف');
    }
    assert.ok(html.includes('rel="canonical" href="https://site.example/books"'), 'canonical');
    assert.ok(html.includes('"@type":"Book"'), 'JSON-LD Book');
    assert.ok(html.includes('"numberOfPages":284'), 'عدد الصفحات في JSON-LD');
    const home = await (await get('')).text();
    assert.ok(home.includes('id="books"'), 'قسم الكتب في الغلاف');
    assert.ok(home.includes('href="/books"'), 'رابط صفحة الكتب');
    const sitemap = await (await get('/sitemap.xml')).text();
    assert.ok(sitemap.includes('<loc>https://site.example/books</loc>'), 'صفحة الكتب في الخريطة');
  });

  it('الكتب: الغلاف وملف PDF يظهران عند وجودهما، ولا رابط مكسور حين يغيبان', async () => {
    const first = site.books[0];
    const localBooks = site.books.map((book) => ({ ...book, pdf: 'books/' + book.slug + '.pdf' }));
    const base = envWith({ config: { ...site, books: localBooks } });
    const withFiles = {
      HAZEM_HOSTS: '',
      ASSETS: {
        async fetch(req) {
          const path = new URL(req.url).pathname;
          if (path === '/hazem/books/' + first.slug + '.jpg' || path === '/hazem/books/' + first.slug + '.pdf') {
            return new Response('x', { status: 200 });
          }
          return base.ASSETS.fetch(req);
        }
      }
    };
    const html = await (await get('/books', withFiles)).text();
    assert.ok(html.includes('src="/books/' + first.slug + '.jpg"'), 'الغلاف يظهر');
    assert.ok(html.includes('href="/books/' + first.slug + '.pdf" download'), 'زر التحميل يظهر');

    const missing = envWith({ config: { ...site, books: site.books.map((book) => ({ ...book, cover: 'books/ghost.jpg', pdf: 'books/ghost.pdf' })) } });
    const empty = await (await get('/books', missing)).text();
    assert.ok(empty.includes('book-text'), 'كارت نصي عند غياب الغلاف');
    assert.ok(!empty.includes('book-blank'), 'لا غلاف بديل مصمم');
    assert.ok(empty.includes('ملف PDF يُضاف قريبًا'), 'حالة غياب الملف');
    assert.ok(!empty.includes('ghost.pdf'), 'لا رابط مكسور');
  });

  it('الكتب: روابط تحميل الـrelease في تاب جديد، وفهرس الفصول تحت كل كتاب', async () => {
    const html = await (await get('/books')).text();
    const first = site.books[0];
    assert.ok(html.includes('href="' + first.pdf + '" target="_blank" rel="noopener"'), 'رابط PDF مطلق في تاب جديد');
    assert.equal((html.match(/releases\/download\/books-v1\/[^"]+\.pdf/g) || []).length, 8, 'أربعة روابط تحميل (الزر + JSON-LD)');
    assert.equal((html.match(/class="book-toc"/g) || []).length, 4, 'فهرس لكل كتاب');
    assert.ok(html.includes('فهرس الفصول ('), 'عنوان الفهرس');
    assert.ok(html.includes('class="toc"'), 'قائمة الفهرس');
    assert.ok(html.includes('تقديم الشيخ عبد المنعم إسماعيل'), 'فصل من فهرس النبي');
    assert.ok(/class="toc-p">8</.test(html), 'رقم صفحة PDF');
    assert.ok(!html.includes('<span class="book-soon">'), 'كل الكتب لها ملف');
  });

  it('يعمل من الجذر على أي نطاق، ومعاينات المنصة بلا فهرسة', async () => {
    assert.equal(hazemBase('example.com', {}), '');
    assert.equal(hazemBase('hazem.example', {}), '');
    assert.equal(isPreviewHost('hazem-archive.aboserag925.workers.dev'), true);
    assert.equal(isPreviewHost('hazem-archive.pages.dev'), true);
    assert.equal(isPreviewHost('hazem.example'), false);
    const env = envWith();
    const home = await get('/', env, 'hazem.example');
    assert.equal(home.status, 200);
    const html = await home.text();
    assert.ok(html.includes('rel="canonical" href="https://hazem.example/"'), 'canonical على الجذر');
    assert.ok(html.includes('href="/lesson/' + sample.id + '"'), 'روابط الحلقات على الجذر');
    assert.ok(html.includes('name="robots" content="index,follow'), 'النطاق الحقيقي مفهرس');
    assert.match(home.headers.get('X-Robots-Tag'), /index/);
    const lesson = await get('/lesson/' + sample.id, env, 'hazem.example');
    assert.equal(lesson.status, 200);
    const sitemap = await (await get('/sitemap.xml', env, 'hazem.example')).text();
    assert.ok(sitemap.includes('<loc>https://hazem.example/lesson/' + sample.id + '</loc>'));
    const robots = await (await get('/robots.txt', env, 'hazem.example')).text();
    assert.ok(robots.includes('Sitemap: https://hazem.example/sitemap.xml'));
    // المعاينة على workers.dev تعمل بنفس الصفحات لكن بلا فهرسة.
    const platform = await get('/', env, 'hazem-archive.aboserag925.workers.dev');
    assert.equal(platform.status, 200);
    assert.ok((await platform.text()).includes('name="robots" content="noindex,follow'));
  });

  it('المقالات: صفحة /articles بصورة الصفحة ونص مستخرج، ورابط في القائمة', async () => {
    const doc = JSON.parse(fs.readFileSync(new URL('../../app/hazem/articles.json', import.meta.url), 'utf8'));
    const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    assert.equal(doc.items.length, 6, 'ستة مقالات');
    const html = await (await get('/articles')).text();
    assert.equal((html.match(/<article class="paper"/g) || []).length, 6, 'ستة مقالات في الصفحة');
    assert.equal((html.match(/نص مستخرج من صورة/g) || []).length, 6, 'علامة النص المستخرج تحت كل مقال');
    assert.ok(html.includes('aria-current="page">مقالات'), 'رابط المقالات في القائمة');
    assert.ok(html.includes('<link rel="canonical" href="https://site.example/articles">'), 'canonical');
    assert.ok(html.includes('"@type":"CollectionPage"'), 'JSON-LD');
    for (const item of doc.items) {
      assert.ok(html.includes('id="' + item.slug + '"'), 'مرساة: ' + item.slug);
      assert.ok(html.includes(esc(item.title)), 'العنوان كما طُبع: ' + item.slug);
      assert.ok(html.includes('src="/articles-img/' + item.slug + '-view.jpg"'), 'صورة: ' + item.slug);
      assert.ok(html.includes('href="/articles-img/' + item.slug + '-full.jpg"'), 'الحجم الكامل: ' + item.slug);
      if (item.issue) assert.ok(html.includes('العدد ' + esc(item.issue)), 'رقم العدد: ' + item.slug);
      assert.ok(html.includes(esc(item.date)), 'التاريخ: ' + item.slug);
      if (item.dateCertain === false || item.issueCertain === false) {
        assert.ok(html.includes('(غير مؤكد)'), 'علامة الشك جنب الرقم: ' + item.slug);
      }
      for (const paragraph of item.body) {
        assert.ok(html.includes(esc(paragraph)), 'نص المقال: ' + item.slug);
      }
      if (item.uncertain) assert.ok(html.includes(esc(item.uncertain)), 'ملاحظة الشك: ' + item.slug);
    }
    const img = await get('/articles-img/' + doc.items[0].slug + '-view.jpg');
    assert.equal(img.status, 200, 'صورة المقال تُخدم');
    const sitemap = await (await get('/sitemap.xml')).text();
    assert.ok(sitemap.includes('<loc>https://site.example/articles</loc>'), 'المقالات في خريطة الموقع');
  });


  it('فهرس «دليل»: قسم ثانٍ بجدول ولينكات خارجية وبحث وفلترة', async () => {
    const daliel = {
      source: 'دليل',
      items: [
        { title: 'مقال أول', section: 'مقالات', date: '2019-05-01', url: 'https://daliel.net/a/1',
          note: 'على الصفحة: «تعليق د/ حازم طه»',
          dup: [{ title: 'مقال أول (نسخة تانية)', section: 'حوارات', url: 'https://daliel.net/a/1b' }] },
        { title: 'مقال ثانٍ', section: 'حوارات', date: '2020-01-02', url: 'https://daliel.net/a/2' }
      ]
    };
    const html = await (await get('/articles', envWith({ daliel }))).text();
    assert.ok(html.includes('id="daliel"'), 'قسم دليل');
    assert.ok(html.includes('مقالات على موقع «دليل»'), 'عنوان القسم');
    assert.equal((html.match(/<tr data-s=/g) || []).length, 2, 'صفّان في الجدول');
    assert.ok(html.includes('href="https://daliel.net/a/1" target="_blank" rel="noopener"'), 'لينك خارجي في تاب جديد');
    assert.ok(html.includes('id="dq"'), 'مربع البحث بالعنوان');
    assert.ok(html.includes('id="ds"') && html.includes('<option value="all">'), 'قائمة الأقسام');
    assert.ok(html.includes('<option value="حوارات">'), 'اسم القسم زي ما هو في الملف');
    assert.ok(html.includes('<details class="dup">'), 'تجميع المكرر تحت عنوان قابل للفتح');
    assert.ok(html.includes('href="https://daliel.net/a/1b" target="_blank" rel="noopener"'), 'لينك النسخة التانية');
    assert.ok(html.includes('class="dnote"'), 'ملاحظة الصفحة تحت العنوان');
    assert.ok(html.includes('data-s="مقالات|حوارات"'), 'الصف بيتفلتر بقسمين');
    assert.ok(html.includes('id="dcount"') && html.includes('id="dempty"'), 'عدّاد وحالة فراغ');
    assert.ok(html.includes('href="#daliel"'), 'رابط القسم في أعلى الصفحة');

    const empty = await (await get('/articles', envWith({ daliel: { items: [] } }))).text();
    assert.ok(!empty.includes('id="daliel"'), 'القسم ما يظهرش من غير بيانات');
    assert.ok(empty.includes('id="press"'), 'القسم الصحفي ظاهر');
  });

  it('المسار غير الموجود يرجع 404 عربية', async () => {
    const r = await get('/not-a-page');
    assert.equal(r.status, 404);
    assert.ok((await r.text()).includes('الصفحة غير موجودة'));
  });

  it('ملفات الأصول تُخدم من الجذر (تنسيقات وصورة)', async () => {
    const css = await get('/styles.css');
    assert.equal(css.status, 200);
    assert.match(await css.text(), /--navy:#00296B/);
    const portrait = await get('/portrait.jpg');
    assert.equal(portrait.status, 200);
    assert.ok((await portrait.arrayBuffer()).byteLength > 10000);
  });
});

/* ============================ SEO للحلقات والسلاسل ============================ */

function unesc(value) {
  return String(value).replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function lessonIdsFrom(html) {
  return [...html.matchAll(/href="\/lesson\/(\d+)"/g)].map((m) => Number(m[1]));
}

describe('SEO: صفحات الحلقات والسلاسل', () => {
  it('عنوان الحلقة يحمل السلسلة أو رقمها والموضوع، ووصفها فريد ومحدود الطول', async () => {
    const ids = lessonIdsFrom(await (await get('/series/qala-shia')).text());
    assert.ok(ids.length > 5, 'حلقات السلسلة');
    const seen = new Map();
    for (const id of ids.slice(0, 10)) {
      const html = await (await get('/lesson/' + id)).text();
      const title = unesc(/<title>([^<]*)<\/title>/.exec(html)[1]);
      const desc = unesc(/<meta name="description" content="([^"]*)"/.exec(html)[1]);
      assert.ok(title.length <= 145, 'طول العنوان ' + title.length + ': ' + title);
      assert.ok(/قال الشيعة|الحلقة \d+/.test(title), 'السلسلة أو رقم الحلقة في العنوان: ' + title);
      assert.ok(desc.length >= 60 && desc.length <= 220, 'طول الوصف ' + desc.length);
      assert.ok(!seen.has(desc), 'وصف مكرر بين الحلقتين ' + seen.get(desc) + ' و' + id);
      seen.set(desc, id);
    }
  });

  it('عنوان الحلقة الظاهر (h1) يبقى نص الدكتور كما هو', async () => {
    const ids = lessonIdsFrom(await (await get('/series/sardab')).text());
    for (const id of ids.slice(0, 3)) {
      const video = data.videos.find((v) => v.id === id);
      const html = await (await get('/lesson/' + id)).text();
      const h1 = unesc(/<h1>([\s\S]*?)<\/h1>/.exec(html)[1]);
      assert.equal(h1, video.t, 'عنوان الحلقة ' + id);
    }
  });

  it('كل حلقة: رابط سلسلتها والسابقة والتالية، بلا معرّفات مكررة', async () => {
    const ids = lessonIdsFrom(await (await get('/series/sardab')).text());
    const middle = ids[Math.floor(ids.length / 2)];
    const html = await (await get('/lesson/' + middle)).text();
    assert.ok(html.includes('class="epnav"'), 'شريط التنقل');
    assert.match(html, /rel="prev" href="\/lesson\/\d+"/, 'الحلقة السابقة');
    assert.match(html, /rel="next" href="\/lesson\/\d+"/, 'الحلقة التالية');
    assert.ok(html.includes('href="/series/sardab"'), 'رابط السلسلة');
    assert.ok(html.includes('كل حلقات «'), 'رابط كل حلقات السلسلة');
    const idList = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(idList).size, idList.length, 'معرّفات مكررة: ' + idList.join(','));
  });

  it('البيانات المنظمة: VideoObject من السلسلة، وتاريخ النشر حين يتوفر', async () => {
    const ids = lessonIdsFrom(await (await get('/series/qala-shia')).text());
    const withDate = ids.map((id) => data.videos.find((v) => v.id === id)).find((v) => v.d);
    const html = await (await get('/lesson/' + withDate.id)).text();
    assert.ok(html.includes('"@type":"VideoObject"'));
    assert.ok(html.includes('"partOfSeries":{"@type":"CreativeWorkSeries"'), 'الحلقة جزء من السلسلة');
    assert.ok(html.includes('"alternateName":"'), 'عنوان بديل منظم');
    assert.ok(html.includes('"uploadDate":"' + withDate.d + '"'));
    assert.ok(html.includes('"@type":"BreadcrumbList"'));
    for (const block of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      JSON.parse(block[1]);
    }
  });

  it('صفحة السلسلة: مسار تصفح وترقيم وروابط لبقية السلاسل', async () => {
    const html = await (await get('/series/naqd-kutub')).text();
    assert.ok(html.includes('<a href="/#series">السلاسل</a>'), 'السلاسل في مسار التصفح');
    assert.ok(html.includes('id="series-episodes"'), 'عنوان قسم الحلقات');
    assert.ok(html.includes('ابدأ من الحلقة الأولى'), 'رابط أول حلقة');
    assert.ok(html.includes('class="series-more"'), 'بقية السلاسل');
    assert.ok(html.includes('"@type":"BreadcrumbList"'), 'BreadcrumbList');
    assert.ok(html.includes('"@type":"CollectionPage"'));
    const idList = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(idList).size, idList.length, 'معرّفات مكررة');
  });

  it('سرعة أول رسم: preload للخط وpreconnect للصور وأولوية لأول صف', async () => {
    const home = await (await get('')).text();
    assert.ok(home.includes('<link rel="preload" href="/fonts/plex-arabic-400.woff2" as="font" type="font/woff2" crossorigin>'), 'preload للخط');
    assert.ok(home.includes('<link rel="preconnect" href="https://i.ytimg.com">'), 'preconnect للصور');
    assert.equal((home.match(/fetchpriority="high"/g) || []).length, 4, 'أول أربع صور بأولوية');
    assert.equal((home.match(/id="grid"/g) || []).length, 1, 'معرّف الشبكة مرة واحدة');
    const lesson = await (await get('/lesson/' + lessonIdsFrom(home)[0])).text();
    assert.ok(lesson.includes('rel="preconnect" href="https://www.youtube-nocookie.com"'), 'preconnect للمشغل');
  });
});
