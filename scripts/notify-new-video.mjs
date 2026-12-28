#!/usr/bin/env node
/**
 * تنبيه بوش (OneSignal) عند نشر حلقة جديدة على قناة د/ حازم طه إسماعيل.
 *
 * يقرأ أحدث حلقة من كاش يوتيوب الذي يبنيه الموقع (app/hazem/youtube.json)،
 * ويقارنها بآخر حلقة أُرسل عنها في state/notify-state.json، ويرسل عبر REST API.
 *
 * مفتاح REST API يُقرأ من متغيّر البيئة ONESIGNAL_REST_API_KEY فقط — لا يُكتب في الكود ولا في الريبو.
 *
 * التشغيل:
 *   ONESIGNAL_REST_API_KEY=... node scripts/notify-new-video.mjs            # إرسال لو فيه جديد
 *   ONESIGNAL_REST_API_KEY=... node scripts/notify-new-video.mjs --dry-run  # معاينة الحمولة فقط
 *   ONESIGNAL_REST_API_KEY=... node scripts/notify-new-video.mjs --to-subscription <id>  # تجربة لاشتراك واحد
 *   node scripts/notify-new-video.mjs --init     # تثبيت الحالة على أحدث حلقة بدون إرسال
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'app/hazem/youtube.json');
const ARCHIVE = path.join(ROOT, 'app/hazem/archive.json');
const THUMBS = path.join(ROOT, 'app/hazem/thumbs');
const STATE = path.join(ROOT, 'state/notify-state.json');

const APP_ID = process.env.ONESIGNAL_APP_ID || '1cb7c57f-f933-41d3-8bc8-5a9518a447a6';
const ORIGIN = (process.env.SITE_ORIGIN || 'https://drhazem.horrass96.com').replace(/\/+$/, '');
const API = 'https://api.onesignal.com/notifications';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const opt = (name, fallback = '') => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};

const dryRun = flag('--dry-run');
const init = flag('--init');
const force = flag('--force');
const onlyVideo = opt('--video');
const onlySubscription = opt('--to-subscription');

async function readJson(file, fallback = null) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function newest(videos) {
  const list = [...videos].filter((v) => v && v.id && v.t);
  list.sort((a, b) => {
    const da = String(a.d || '');
    const db = String(b.d || '');
    if (da !== db) return da < db ? 1 : -1;
    return String(b.id) > String(a.id) ? 1 : -1;
  });
  return list[0] || null;
}

async function lessonPath(ytId) {
  const archive = await readJson(ARCHIVE, null);
  const videos = archive && Array.isArray(archive.videos) ? archive.videos : [];
  const hit = videos.find((v) => v && v.yt === ytId && v.id);
  return hit ? '/lesson/' + hit.id : '/videos';
}

async function thumbExists(ytId) {
  try {
    const stat = await fs.stat(path.join(THUMBS, ytId + '.jpg'));
    return stat.size > 1000;
  } catch {
    return false;
  }
}

function shortTitle(title, max = 110) {
  const clean = String(title).replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : clean.slice(0, max - 1).trimEnd() + '…';
}

async function main() {
  const cache = await readJson(CACHE, null);
  if (!cache || !Array.isArray(cache.videos) || !cache.videos.length) {
    throw new Error('كاش يوتيوب غير موجود أو فارغ: ' + CACHE);
  }
  let video = onlyVideo
    ? cache.videos.find((v) => v.id === onlyVideo)
    : newest(cache.videos);
  if (!video) throw new Error('لم أجد الحلقة المطلوبة في الكاش: ' + (onlyVideo || 'أحدث حلقة'));

  const state = (await readJson(STATE, null)) || {};

  if (init) {
    await fs.mkdir(path.dirname(STATE), { recursive: true });
    await fs.writeFile(STATE, JSON.stringify({ lastVideoId: video.id, sentAt: null, note: 'init' }, null, 2) + '\n');
    console.log('تم تثبيت الحالة على الحلقة ' + video.id + ' بدون إرسال.');
    return;
  }

  if (!force && state.lastVideoId === video.id) {
    console.log('لا جديد: آخر حلقة أُرسلت هي ' + video.id + ' (' + (video.d || '') + ').');
    return;
  }

  if (!state.lastVideoId && !force && !onlySubscription) {
    await fs.mkdir(path.dirname(STATE), { recursive: true });
    await fs.writeFile(STATE, JSON.stringify({ lastVideoId: video.id, sentAt: null, note: 'seed-first-run' }, null, 2) + '\n');
    console.log('أول تشغيل: سُجّلت الحلقة الحالية ' + video.id + ' كبداية، ولم يُرسل تنبيه.');
    return;
  }

  const url = ORIGIN + (await lessonPath(video.id));
  const payload = {
    app_id: APP_ID,
    headings: { ar: 'حلقة جديدة للدكتور حازم طه إسماعيل', en: 'New episode' },
    contents: { ar: shortTitle(video.t), en: shortTitle(video.t) },
    url,
    chrome_web_icon: ORIGIN + '/icon-192.png',
    ttl: 259200,
    data: { yt: video.id, kind: 'new-episode' }
  };
  if (await thumbExists(video.id)) payload.chrome_web_big_picture = ORIGIN + '/thumbs/' + video.id + '.jpg';
  if (onlySubscription) {
    payload.include_subscription_ids = [onlySubscription];
  } else {
    payload.included_segments = ['Subscribed Users'];
  }

  if (dryRun) {
    console.log(JSON.stringify({ wouldSend: payload, note: 'dry-run — لم يُرسل شيء' }, null, 2));
    return;
  }

  const key = process.env.ONESIGNAL_REST_API_KEY;
  if (!key) throw new Error('متغيّر البيئة ONESIGNAL_REST_API_KEY غير موجود.');

  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Key ' + key },
    body: JSON.stringify(payload)
  });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = { raw: text }; }
  if (!res.ok || !body || !body.id) {
    const errors = body && Array.isArray(body.errors) ? body.errors.join(' | ') : '';
    // لا مشتركين بعد (أو الاشتراك المطلوب غير موجود): مش خطأ في الإعداد، بنستنى المرة الجاية.
    if (res.ok && /not subscribed/i.test(errors)) {
      console.log('مفيش مشتركين مطابقين دلوقتي (' + errors + ') — لم يُسجَّل إرسال، وهيُعاد المحاولة في التشغيل القادم.');
      return;
    }
    throw new Error('فشل الإرسال (' + res.status + '): ' + text.slice(0, 500));
  }

  if (!onlySubscription) {
    await fs.mkdir(path.dirname(STATE), { recursive: true });
    await fs.writeFile(STATE, JSON.stringify({ lastVideoId: video.id, sentAt: new Date().toISOString(), notificationId: body.id }, null, 2) + '\n');
  }
  console.log('أُرسل التنبيه: ' + body.id + ' | الحلقة ' + video.id + ' | مستلمون: ' + (body.recipients ?? '—') + ' | ' + url);
}

main().catch((error) => {
  console.error('خطأ: ' + error.message);
  process.exit(1);
});
