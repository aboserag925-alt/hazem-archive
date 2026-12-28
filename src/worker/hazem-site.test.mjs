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
      assert.match(video.img, /^\/thumbs\/[A-Za-z0-9_-]+\.jpg$/, 'صورة محلية: ' + video.id);
      assert.ok(!/daliel/i.test(video.img), 'لا اعتماد على دليل: ' + video.id);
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
    assert.ok(html.includes('property="og:image" content="https://site.example/og-home.jpg"'), 'og:image');
    assert.ok(html.includes('property="og:image:width" content="1200"'), 'عرض صورة المشاركة');
    assert.ok(html.includes('property="og:image:height" content="630"'), 'ارتفاع صورة المشاركة');
    assert.ok(html.includes('name="twitter:card" content="summary_large_image"'), 'twitter card');
    assert.ok(html.includes('"@type":"WebSite"'), 'JSON-LD WebSite');
    assert.ok(html.includes('"@type":"Person"'), 'JSON-LD Person');
    assert.ok(html.includes('SearchAction'), 'بحث في الموقع للفهرسة');
    assert.match(html, /href="\/styles\.css\?v=[0-9a-z]+"/, 'ملف التنسيقات بنسخة محدّثة');
    // المعاينة على مضيف المنصة تُترك بلا فهرسة حتى لا تنافس دومين الشيخ؛
    // وعلى الدومين المخصص تصبح قابلة للفهرسة بنفس الكود (اختبار الدومين أدناه).
    assert.ok(html.includes('name="robots" content="index,follow'), 'النطاق الحقيقي مفهرس');
    assert.match(r.headers.get('X-Robots-Tag'), /index/);
  });

  it('لا أثر لهوية حارس ولا بانر العرض التجريبي', async () => {
    const pages = ['', '/about', '/series/qala-shia', '/lesson/' + sample.id, '/privacy', '/terms', '/contact'];
    for (const path of pages) {
      const html = await (await get(path)).text();
      for (const forbidden of ['أهل الأثر', 'عرض تجريبي', 'غير منشور', 'horrass96', 'hero-featured', '#08251A', '#C9A227', '/icons/icon-192.png', 'الشيخ خالد الحارس', 'daliel', 'دليل']) {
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
      assert.ok(html.includes('property="og:image" content="https://site.example' + video.img + '"'), 'og:image للحلقة');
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


  it('المسار غير الموجود يرجع 404 عربية', async () => {
    const r = await get('/not-a-page');
    assert.equal(r.status, 404);
    assert.ok((await r.text()).includes('الصفحة غير موجودة'));
  });

  it('صفحتا الخصوصية والشروط: عنوان ووصف وقسم أساسي وكانونيكال', async () => {
    const cases = [
      ['/privacy', 'سياسة الخصوصية', 'لا نجمع بيانات شخصية'],
      ['/terms', 'شروط الاستخدام', 'الملكية الفكرية']
    ];
    for (const [path, title, heading] of cases) {
      const r = await get(path);
      assert.equal(r.status, 200, path);
      const html = await r.text();
      assert.ok(html.includes('<h1>' + title + '</h1>'), path + ': العنوان');
      assert.ok(html.includes(heading), path + ': قسم أساسي');
      assert.ok(html.includes('<link rel="canonical" href="https://site.example' + path + '">'), path + ': كانونيكال');
      assert.ok(html.includes('name="description" content="'), path + ': وصف');
      assert.ok(html.includes('name="robots" content="index,follow'), path + ': مفهرسة');
      assert.ok(html.includes('id="main"'), path + ': محتوى');
    }
  });

  it('صفحة التواصل: يوتيوب وفيسبوك وتيليجرام، وبلا أي بريد', async () => {
    const html = await (await get('/contact')).text();
    assert.ok(html.includes('https://www.youtube.com/@drhazemtaha79'), 'يوتيوب');
    assert.ok(html.includes('https://www.facebook.com/DrHazemTaha1'), 'فيسبوك');
    assert.ok(html.includes('https://t.me/Sunnis9'), 'تيليجرام');
    assert.ok(!/mailto:/i.test(html), 'لا رابط بريد');
    assert.ok(!/@[a-z0-9.-]+\.[a-z]{2,}/i.test(html), 'لا بريد إلكتروني في الصفحة');
    assert.ok(html.includes('<link rel="canonical" href="https://site.example/contact">'), 'كانونيكال');
  });

  it('الصفحات الثلاث في تذييل كل صفحة وفي خريطة الموقع', async () => {
    const home = await (await get('')).text();
    for (const href of ['/privacy', '/terms', '/contact']) {
      assert.ok(home.includes('href="' + href + '"'), 'تذييل: ' + href);
    }
    const xml = await (await get('/sitemap.xml')).text();
    for (const slug of ['privacy', 'terms', 'contact']) {
      assert.ok(xml.includes('<loc>https://site.example/' + slug + '</loc>'), 'خريطة الموقع: ' + slug);
    }
  });

  it('ترويسات الأمان: HSTS وX-Frame-Options وCSP تسمح بمشغل يوتيوب', async () => {
    const r = await get('/');
    assert.match(r.headers.get('Strict-Transport-Security') || '', /max-age=31536000/);
    assert.equal(r.headers.get('X-Frame-Options'), 'SAMEORIGIN');
    const csp = r.headers.get('Content-Security-Policy') || '';
    assert.match(csp, /frame-src[^;]*youtube-nocookie\.com/, 'مشغل يوتيوب مسموح');
    assert.match(csp, /object-src 'none'/, 'لا كائنات مضمّنة');
    assert.match(csp, /img-src[^;]*'self'/, 'الصور من الموقع');
  });

  it('OneSignal: SDK وApp ID وزر اختياري وملف worker وCSP', async () => {
    const r = await get('/');
    const html = await r.text();
    assert.ok(html.includes('https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js'), 'OneSignal SDK v16');
    assert.ok(html.includes('1cb7c57f-f933-41d3-8bc8-5a9518a447a6'), 'OneSignal App ID');
    assert.ok(html.includes('data-onesignal-push'), 'زر تنبيهات الحلقات');
    assert.ok(html.includes("serviceWorkerPath: '/OneSignalSDKWorker.js'"), 'مسار عامل الخدمة');
    const csp = r.headers.get('Content-Security-Policy') || '';
    assert.match(csp, /script-src[^;]*https:\/\/cdn\.onesignal\.com/, 'CSP تسمح بسكربت OneSignal');
    assert.match(csp, /connect-src[^;]*https:\/\/\*\.onesignal\.com/, 'CSP تسمح باتصال OneSignal');
    assert.match(csp, /worker-src 'self' blob:/, 'CSP تسمح بعامل الخدمة');
    const worker = await get('/OneSignalSDKWorker.js');
    assert.equal(worker.status, 200, 'ملف عامل الخدمة في الجذر');
    assert.ok((await worker.text()).includes('https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js'), 'عامل خدمة OneSignal v16');
    const buildStatic = fs.readFileSync(new URL('../../scripts/build-static.mjs', import.meta.url), 'utf8');
    assert.match(buildStatic, /script-src[^"]*https:\/\/cdn\.onesignal\.com/, 'CSP البناء الثابت تسمح بسكربت OneSignal');
    assert.match(buildStatic, /worker-src 'self' blob:/, 'CSP البناء الثابت تسمح بعامل الخدمة');
  });

  it('كل صور الحلقات من الموقع نفسه، وfavicon.ico يعمل', async () => {
    const home = await (await get('')).text();
    assert.ok(home.includes('src="/thumbs/' + sample.yt + '.jpg"'), 'صورة محلية في الغلاف');
    const thumb = await get('/thumbs/' + sample.yt + '.jpg');
    assert.equal(thumb.status, 200, 'الصورة تُخدم من الموقع');
    assert.ok((await thumb.arrayBuffer()).byteLength > 1000);
    const ico = await get('/favicon.ico');
    assert.equal(ico.status, 200, 'favicon.ico موجود');
    const og = await get('/og-home.jpg');
    assert.equal(og.status, 200, 'صورة المشاركة تُخدم');
    const lesson = await (await get('/lesson/' + sample.id)).text();
    assert.ok(lesson.includes('<link rel="icon" href="/favicon.ico"'), 'أيقونة الموقع في الصفحة');
  });

  it('المرساة #archive تترك مسافة للهيدر الثابت', async () => {
    const css = await (await get('/styles.css')).text();
    assert.match(css, /#archive[^{]*\{[^}]*scroll-margin-top:125px/, 'scroll-margin-top');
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


describe('صفحة الروابط /links', () => {
  it('تجمع منصات الدكتور كلها بلا كواي وبلا دومين معاينة', async () => {
    const r = await get('/links');
    assert.equal(r.status, 200);
    const html = await r.text();
    assert.match(html, /<title>د\. حازم طه إسماعيل \| كل الروابط الرسمية<\/title>/);
    assert.ok(html.includes('<link rel="canonical" href="https://site.example/links">'), 'canonical');
    assert.ok(html.includes('sub_confirmation=1'), 'زر الاشتراك في يوتيوب');
    for (const href of [
      'https://www.youtube.com/@drhazemtaha79',
      'https://www.facebook.com/DrHazemTaha1',
      'https://daliel.net',
      'https://hazem-archive.pages.dev'
    ]) {
      assert.ok(html.includes('href="' + href + '"'), 'رابط: ' + href);
    }
    for (const removed of [
      'https://www.facebook.com/Hazem.Taha.Esmaeil',
      'https://www.tiktok.com/@dr.hazem_taha_ismail',
      'https://t.me/Sunnis9'
    ]) {
      assert.ok(!html.includes(removed), 'رابط غير موثق محذوف: ' + removed);
    }
    assert.ok(html.includes('<a href="/"'), 'رابط الموقع نفسه');
    assert.ok(!/kw\.ai/i.test(html), 'لا كواي');
  });

  it('/links داخل خريطة الموقع', async () => {
    const xml = await (await get('/sitemap.xml')).text();
    assert.ok(xml.includes('<loc>https://site.example/links</loc>'));
  });
});

describe('قسم حلقات القناة /videos', () => {
  const yt = JSON.parse(fs.readFileSync(new URL('../../app/hazem/youtube.json', import.meta.url), 'utf8'));
  const index = JSON.parse(fs.readFileSync(new URL('../../app/hazem/videos-index.json', import.meta.url), 'utf8'));

  it('بيانات القناة: أرشيف كامل بلا تكرار وكل فيديو له اسم وتاريخ', () => {
    assert.ok(yt.videos.length > 500, 'عدد الفيديوهات: ' + yt.videos.length);
    assert.equal(new Set(yt.videos.map((v) => v.id)).size, yt.videos.length, 'لا معرفات مكررة');
    for (const video of yt.videos) {
      assert.ok(typeof video.t === 'string' && video.t.trim().length > 0, 'اسم: ' + video.id);
      assert.match(video.d, /^\d{4}-\d{2}-\d{2}$/, 'تاريخ: ' + video.id);
      assert.equal(video.img, '/thumbs/' + video.id + '.jpg', 'صورة محلية: ' + video.id);
    }
    assert.ok(yt.series.length >= 5, 'سلاسل القناة');
    assert.equal(index.v.length, yt.videos.length, 'فهرس البحث مطابق للبيانات');
    assert.equal(index.s.length, yt.series.length, 'أسماء السلاسل في الفهرس');
  });

  it('صفحة القناة: 60 كارتًا، بحث وفلاتر وترقيم، ورابط داخلي فقط', async () => {
    const r = await get('/videos');
    assert.equal(r.status, 200);
    const html = await r.text();
    assert.ok(html.includes('<h1>حلقات القناة</h1>'), 'العنوان');
    const gridHtml = html.slice(html.indexOf('id="vgrid"'), html.indexOf('id="vempty"'));
    assert.equal((gridHtml.match(/class="card"/g) || []).length, 60, 'ستون حلقة في الصفحة الأولى');
    assert.ok(html.includes('id="vq"'), 'خانة البحث');
    assert.ok(html.includes('data-kind="series"'), 'فلاتر السلاسل');
    assert.ok(html.includes('id="vplayer-slot"'), 'مشغل داخل الصفحة');
    assert.ok(html.includes('<div class="vplayer-frame" id="vplayer-slot"></div>'), 'المشغل فارغ حتى الضغط');
    assert.equal((html.match(/youtube\.com\/watch/g) || []).length, 0, 'لا روابط مشاهدة خارجية');
    assert.ok(html.includes('data-index="/videos-index.json'), 'فهرس البحث');
    assert.ok(html.includes('<link rel="canonical" href="https://site.example/videos">'), 'canonical');
    assert.ok(html.includes('"@type":"ItemList"'), 'JSON-LD');
    assert.ok(html.includes('id="vpager"'), 'ترقيم الصفحات');
    assert.ok(html.includes('href="/videos/2"'), 'رابط الصفحة التالية');
  });

  it('صفحة القناة الثانية: كانونيكال وعنوان خاص، وصفحة خارج النطاق 404', async () => {
    const r = await get('/videos/2');
    assert.equal(r.status, 200);
    const html = await r.text();
    assert.ok(html.includes('<link rel="canonical" href="https://site.example/videos/2">'), 'canonical');
    assert.ok(html.includes('صفحة 2'), 'عنوان الصفحة');
    const gridHtml = html.slice(html.indexOf('id="vgrid"'), html.indexOf('id="vempty"'));
    assert.equal((gridHtml.match(/class="card"/g) || []).length, 60, 'ستون حلقة');
    const missing = await get('/videos/999');
    assert.equal(missing.status, 404);
  });

  it('حلقات القناة في خريطة الموقع وفي قائمة التنقل', async () => {
    const xml = await (await get('/sitemap.xml')).text();
    assert.ok(xml.includes('<loc>https://site.example/videos</loc>'), 'الصفحة الأولى');
    assert.ok(xml.includes('<loc>https://site.example/videos/2</loc>'), 'الصفحة الثانية');
    const home = await (await get('')).text();
    assert.ok(home.includes('href="/videos"'), 'رابط في التنقل');
  });

  it('بلا بيانات قناة: الصفحة تعمل برسالة واضحة بدل أن تنكسر', async () => {
    const env = {
      HAZEM_HOSTS: '',
      ASSETS: {
        async fetch(req) {
          const path = new URL(req.url).pathname;
          if (path === '/hazem/youtube.json') return new Response('missing', { status: 404 });
          return envWith().ASSETS.fetch(req);
        }
      }
    };
    const r = await get('/videos', env);
    assert.equal(r.status, 200);
    assert.ok((await r.text()).includes('لم تُحدَّث بيانات القناة بعد'));
  });
});
