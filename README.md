# أرشيف د/ حازم طه إسماعيل

موقع مستقل لأرشيف حلقات الدكتور حازم طه إسماعيل: 601 فيديو، صفحة لكل حلقة، سلاسل، بحث فوري، وبيانات SEO كاملة. يعمل على Cloudflare Workers (مع أصول ثابتة) بلا أي اعتماد على مشروع آخر.

## الصفحات

| المسار | الوصف |
| --- | --- |
| `/` | الغلاف: بحث فوري، تصفية بالسنة وبالسلسلة، الأرشيف الكامل |
| `/lesson/<id>` | صفحة الحلقة: عنوان، وصف، صورة، مشغّل يوتيوب، حلقات ذات صلة |
| `/series/<slug>` | صفحة السلسلة |
| `/books` | كتب الشيخ: غلاف كل كتاب وعدد صفحاته ورابط تحميل PDF |
| `/about` | عن الشيخ (مكان السيرة الجاهز) |
| `/articles` | مقالاته في الصحافة، ونصها المستخرج من صور الصفحات |
| `/videos` | حلقات القناة كاملة من يوتيوب: بحث وتصنيف بالسلاسل، وترقيم 60 في الصفحة |
| `/links` | كل منصاته الرسمية في رابط واحد |
| `/contact` | التواصل: يوتيوب، فيسبوك، تيليجرام |
| `/privacy` | سياسة الخصوصية |
| `/terms` | شروط الاستخدام |
| `/sitemap.xml` | خريطة الموقع: كل الحلقات والسلاسل والصفحات الثابتة |
| `/robots.txt` | يسمح بالفهرسة ويشير للخريطة |

## قسم حلقات القناة (`/videos`)

الأرشيف هنا يُسحب من YouTube Data API (القناة `UCSh8YgGXQabw6AF6vZAmbaA`) عبر سكربت واحد، ويُحفظ مع الموقع:

```bash
YOUTUBE_API_KEY=... npm run sync:youtube        # أو YOUTUBE_API_KEY_FILE=/path/to/secret
YOUTUBE_ONLY_THUMBS=1 npm run sync:youtube      # إكمال الصور الناقصة فقط، بلا نداء للـAPI
```

- يكتب `app/hazem/youtube.json` (البيانات كاملة) و`app/hazem/videos-index.json` (فهرس البحث في المتصفح) وينزّل الصور الناقصة في `app/hazem/thumbs/`.
- السلاسل تأتي من قوائم تشغيل القناة نفسها؛ وما ليس في أي قائمة يظهر «غير مصنف»، مع تصفية بالسنة.
- الموقع **لا ينادي الـAPI عند الزيارة**: البيانات مخزَّنة وقت البناء، فاستهلاك الكوتة لكل زائر صفر. سحب كامل للقناة (833 فيديو) = 66 وحدة تقريبًا من 10,000 يوميًا.
- المشغل يفتح داخل الصفحة (`youtube-nocookie`) بعد الضغط فقط، والصورة المصغرة محلية وتُحمَّل بـlazy.

## البنية

```
app/hazem/youtube.json    أرشيف القناة من يوتيوب (الاسم، التاريخ، المدة، السلسلة)
app/hazem/videos-index.json  فهرس مضغوط لبحث صفحة القناة
app/hazem/archive.json   بيانات 601 فيديو (العنوان، التاريخ إن توفر، الصورة، معرف يوتيوب، وقناة المصدر)
app/hazem/site.json      اسم الشيخ، الوصف، رابط القناة، ونص السيرة
app/hazem/books/         أغلفة الكتب وملفات PDF (الاسم = slug في site.json)
app/hazem/styles.css     التنسيقات (كحلي #00296B وذهبي #FDC500 على خلفية فاتحة)
app/hazem/fonts/         خطوط مستضافة محليًا (لا اعتماد على خدمات خارجية)
app/hazem/thumbs/        صور الحلقات محفوظة محليًا باسم معرف الفيديو (لا صور من سيرفر خارجي)
app/hazem/og-home.jpg    صورة المشاركة 1200×630 للغلاف
app/hazem/favicon.ico    أيقونة الموقع (16/32/48)
src/worker/index.js      نقطة الدخول
src/worker/hazem-site.js التوجيه وتوليد الصفحات وSEO
```

## التطوير والاختبار

```bash
npm test          # 11 اختبارًا: البيانات، الغلاف، كل صفحة حلقة، SEO، sitemap، robots
npx wrangler dev  # تشغيل محلي
```

## النشر

الموقع منشور على Cloudflare Pages (خطة مجانية بلا كارت) على `https://hazem-archive.pages.dev`:

```bash
SITE_ORIGIN="https://hazem-archive.pages.dev" npm run build:static
npx wrangler pages deploy dist --project-name hazem-archive --branch main
```

`npm run build:static` يولّد `dist/` كاملًا (392 صفحة + sitemap + robots + 404 + الأصول) من نفس مولّد الصفحات.
مسار الـ Worker القديم على `*.workers.dev` مقفول (`workers_dev: false`) حتى لا يظهر أي رابط فيه اسم حساب شخصي.

أو تلقائيًا: اربط هذا الريبو بـ Cloudflare Workers Builds (Workers & Pages → Create → Connect to Git) فيُبنى وينشر مع كل دفع إلى `main`، أو أضف سرّي `CLOUDFLARE_API_TOKEN` و`CLOUDFLARE_ACCOUNT_ID` في إعدادات الريبو ليعمل `.github/workflows/deploy.yml`.

### الربط بنطاق مخصص

Cloudflare → العامل `hazem-archive` → Settings → Domains & Routes → Add custom domain. لا يحتاج الكود أي تعديل: الروابط وcanonical وsitemap تتبع النطاق تلقائيًا. معاينات `*.workers.dev` تبقى `noindex` تلقائيًا، وأي نطاق حقيقي يُفهرس.

## إضافة الكتب

الكتب معرّفة في `app/hazem/site.json` تحت `books`:

```json
{ "slug": "al-nabi-fi-uyun-al-shia", "title": "النبي في عيون الشيعة", "pages": 284, "author": "د/ حازم طه إسماعيل" }
```

ثم ضع الملفين في `app/hazem/books/` بنفس الـslug: `<slug>.jpg` للغلاف و`<slug>.pdf` للكتاب.
يظهر الغلاف وزر «تحميل PDF» تلقائيًا عند وجود الملفين، ويظهر مكان فارغ بلا رابط مكسور عند غيابهما.

## إضافة سيرة الشيخ

املأ `app/hazem/site.json`:

```json
"bio": {
  "intro": ["فقرة أولى", "فقرة ثانية"],
  "teachers": ["..."],
  "works": ["..."],
  "activities": ["..."]
}
```

تظهر الأقسام في `/about` تلقائيًا، ويظهر ملخص النبذة في الغلاف.

## الحقوق

الفيديوهات تُعرض من مصادرها الأصلية (يوتيوب) ولا تُعاد استضافتها. العناوين والصور مصدرها daliel.net وتُستخدم للتعريف بالأرشيف.
