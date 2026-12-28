#!/usr/bin/env node
/**
 * يبني الموقع كملفات ثابتة كاملة في dist/ لنشره على Cloudflare Pages (أو أي استضافة ثابتة).
 *
 * كل صفحة تُولَّد من نفس مولّد الصفحات الذي يخدم الموقع (src/worker/hazem-site.js):
 * الغلاف، الكتب، صفحة كل حلقة، صفحة كل سلسلة، عن الشيخ، خريطة الموقع، robots، و404.
 *
 * التشغيل:
 *   SITE_ORIGIN="https://example.com" npm run build:static
 * SITE_ORIGIN هو العنوان النهائي (يُكتب في canonical وخريطة الموقع ووسوم المشاركة).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hazemRoute } from '../src/worker/hazem-site.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = path.join(ROOT, 'app');
const OUT = path.join(ROOT, 'dist');
const ORIGIN = (process.env.SITE_ORIGIN || 'https://hazem-archive.pages.dev').replace(/\/+$/, '');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

// المولّد يقرأ الأصول من /hazem/… كما يفعل على الخادم؛ هنا نوجّهها إلى مجلد app/.
const env = {
  ASSETS: {
    async fetch(request) {
      const pathname = decodeURIComponent(new URL(request.url).pathname);
      const file = path.join(SITE, pathname);
      if (!file.startsWith(SITE + path.sep)) return new Response('forbidden', { status: 403 });
      try {
        const data = await fs.readFile(file);
        return new Response(data, {
          status: 200,
          headers: { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' }
        });
      } catch {
        return new Response('missing', { status: 404 });
      }
    }
  }
};

async function render(route) {
  const response = await hazemRoute(new Request(ORIGIN + route), env, {});
  if (!response) throw new Error('مسار غير معروف للمولّد: ' + route);
  return { status: response.status, body: await response.text() };
}

async function save(relativePath, body) {
  const file = path.join(OUT, relativePath);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, body);
}

async function copyTree(fromDir, toDir) {
  let entries = [];
  try {
    entries = await fs.readdir(fromDir, { withFileTypes: true });
  } catch {
    return 0;
  }
  let count = 0;
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const from = path.join(fromDir, entry.name);
    const to = path.join(toDir, entry.name);
    if (entry.isDirectory()) count += await copyTree(from, to);
    else if (entry.isFile()) {
      await fs.mkdir(path.dirname(to), { recursive: true });
      await fs.copyFile(from, to);
      count++;
    }
  }
  return count;
}

async function main() {
  await fs.rm(OUT, { recursive: true, force: true });
  await fs.mkdir(OUT, { recursive: true });

  const home = await render('/');
  if (home.status !== 200) throw new Error('فشل توليد الغلاف: ' + home.status);
  await save('index.html', home.body);

  await save('sitemap.xml', (await render('/sitemap.xml')).body);
  await save('robots.txt', (await render('/robots.txt')).body);

  // كل صفحة مذكورة في خريطة الموقع تُولَّد كملف ثابت (الغلاف نفسه تُخطّى).
  const locations = [...(await render('/sitemap.xml')).body.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => new URL(match[1]).pathname);
  let pages = 0;
  for (const location of new Set(locations)) {
    if (location === '/') continue;
    const page = await render(location);
    if (page.status !== 200) throw new Error('فشل توليد ' + location + ': ' + page.status);
    await save(location.replace(/^\//, '') + '.html', page.body);
    pages++;
  }

  await save('404.html', (await render('/lesson/999999999')).body);

  // أصول الموقع تُنشر من الجذر (/styles.css لا /hazem/styles.css)
  const files = await copyTree(path.join(SITE, 'hazem'), OUT);
  const books = await copyTree(path.join(SITE, 'hazem', 'books'), path.join(OUT, 'books'));

  // ترويسات التخزين على Cloudflare Pages (تُهمَل على غيرها بلا ضرر).
  await save('_headers', [
    '/fonts/*',
    '  Cache-Control: public, max-age=2592000, immutable',
    '/thumbs/*',
    '  Cache-Control: public, max-age=2592000, immutable',
    '/books/*',
    '  Cache-Control: public, max-age=86400',
    '/*.css',
    '  Cache-Control: public, max-age=600',
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  X-Frame-Options: SAMEORIGIN',
    '  Strict-Transport-Security: max-age=31536000; includeSubDomains',
    '  Permissions-Policy: geolocation=(), microphone=(), camera=()',
    "  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.onesignal.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://i.ytimg.com https://onesignal.com https://*.onesignal.com; font-src 'self'; frame-src https://www.youtube-nocookie.com https://www.youtube.com https://onesignal.com https://*.onesignal.com https://*.os.tc; connect-src 'self' https://onesignal.com https://*.onesignal.com; worker-src 'self' blob:; base-uri 'self'; form-action 'self'; object-src 'none'; frame-ancestors 'self'",
    ''
  ].join('\n'));

  console.log('تم البناء في dist/');
  console.log('  العنوان: ' + ORIGIN);
  console.log('  صفحات: ' + (pages + 1) + ' + 404 + sitemap + robots');
  console.log('  أصول: ' + files + ' ملفًا (منها ' + books + ' في مجلد الكتب)');
}

main().catch((error) => {
  console.error('فشل البناء: ' + error.message);
  process.exit(1);
});
