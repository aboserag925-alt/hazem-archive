#!/usr/bin/env node
/**
 * يسحب أرشيف قناة الدكتور حازم طه إسماعيل من YouTube Data API ويحدّث ملفات الموقع.
 *
 * المخرجات:
 *   app/hazem/youtube.json        بيانات القناة كاملة (كل فيديو: الاسم، التاريخ، المدة، السلسلة، الصورة)
 *   app/hazem/videos-index.json   نسخة مضغوطة لبحث المتصفح الفوري
 *   app/hazem/thumbs/<id>.jpg     الصور المصغرة الناقصة (تُحفظ مع الموقع، لا تُطلب من سيرفر خارجي)
 *
 * التشغيل:
 *   YOUTUBE_API_KEY=... npm run sync:youtube
 *   YOUTUBE_API_KEY_FILE=/path/to/secret npm run sync:youtube   (يقرأ المفتاح من ملف بلا طباعته)
 *
 * لا يُكتب المفتاح في أي ملف ولا في أي سجل: يُقرأ من البيئة أو من ملف سرّي وقت التشغيل.
 * النتيجة تُحفظ في الريبو، فالموقع لا ينادي الـAPI على الإطلاق عند الزيارة (استهلاك الكوتة صفر لكل زائر).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = path.join(ROOT, 'app', 'hazem');
const THUMBS = path.join(SITE, 'thumbs');
const OUT_DATA = path.join(SITE, 'youtube.json');
const OUT_INDEX = path.join(SITE, 'videos-index.json');

const CHANNEL_ID = process.env.YOUTUBE_CHANNEL_ID || 'UCSh8YgGXQabw6AF6vZAmbaA';
const API = 'https://www.googleapis.com/youtube/v3/';
const THUMB_QUALITIES = ['maxresdefault', 'hq720', 'mqdefault'];

let KEY = '';

async function readKey() {
  if (process.env.YOUTUBE_API_KEY) return process.env.YOUTUBE_API_KEY.trim();
  const file = process.env.YOUTUBE_API_KEY_FILE;
  if (file) {
    const raw = (await fs.readFile(file, 'utf8')).trim();
    if (raw) return raw;
  }
  return '';
}

let quota = 0;
function redact(text) {
  const value = String(text == null ? '' : text);
  return KEY ? value.split(KEY).join('***') : value;
}

async function api(endpoint, params) {
  const url = new URL(API + endpoint);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  url.searchParams.set('key', KEY);
  quota += 1;
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    const body = redact(await response.text());
    throw new Error(endpoint + ' فشل (' + response.status + '): ' + body.slice(0, 300));
  }
  return response.json();
}

// كل الصفحات لطلب واحد
async function pageAll(endpoint, params, pick) {
  let token = '';
  const out = [];
  do {
    const data = await api(endpoint, token ? { ...params, pageToken: token } : params);
    out.push(...pick(data));
    token = data.nextPageToken || '';
  } while (token);
  return out;
}

function isoToSeconds(iso) {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(iso || ''));
  if (!match) return 0;
  return (Number(match[1]) || 0) * 86400 + (Number(match[2]) || 0) * 3600 +
    (Number(match[3]) || 0) * 60 + (Number(match[4]) || 0);
}

// أسماء السلاسل تأتي من أسماء قوائم التشغيل على القناة: نزيل التطويل والتشكيل
// والشرطات المكررة حتى تُقرأ نظيفة (مثال: «الشي//عة» ← «الشيعة»).
function cleanTitle(value) {
  return String(value || '')
    .replace(/[\u0640\u064B-\u0652\u0670]/g, '')
    .replace(/\s*\/+\s*/g, '')
    .replace(/[\u200f\u200e]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugFromPlaylist(id) {
  return String(id || '').trim();
}

function chunks(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

async function downloadThumb(id, existing) {
  for (const quality of THUMB_QUALITIES) {
    const url = 'https://i.ytimg.com/vi/' + id + '/' + quality + '.jpg';
    let response = null;
    try { response = await fetch(url); } catch { continue; }
    if (!response.ok) continue;
    const buffer = Buffer.from(await response.arrayBuffer());
    // يوتيوب يعيد صورة صغيرة (120×90) بدل 404 عند غياب الجودة العالية
    if (buffer.length < 6000) continue;
    await fs.writeFile(path.join(THUMBS, id + '.jpg'), buffer);
    return buffer.length;
  }
  if (!existing) console.warn('  بلا صورة: ' + id);
  return 0;
}

async function downloadMissingThumbs(videos) {
  const missing = [];
  let existing = 0;
  for (const video of videos) {
    const file = path.join(THUMBS, video.id + '.jpg');
    let has = false;
    try { await fs.access(file); has = true; } catch { has = false; }
    if (has) existing += 1;
    else missing.push(video.id);
  }
  let downloaded = 0;
  let bytes = 0;
  const queue = [...missing];
  const workers = Array.from({ length: 8 }, async () => {
    while (queue.length) {
      const id = queue.shift();
      const size = await downloadThumb(id, false);
      if (size) { downloaded += 1; bytes += size; }
    }
  });
  await Promise.all(workers);
  console.log('الصور: موجودة ' + existing + '، نُزّلت ' + downloaded + ' (' + Math.round(bytes / 1024) + ' ك.ب)، باقي ' + (missing.length - downloaded) + '.');
  return missing.length - downloaded;
}

async function main() {
  // وضع الصور فقط: لا ينادي الـAPI إطلاقًا، يكمل تنزيل الصور الناقصة من البيانات المحفوظة.
  if (process.env.YOUTUBE_ONLY_THUMBS) {
    await fs.mkdir(THUMBS, { recursive: true });
    const doc = JSON.parse(await fs.readFile(OUT_DATA, 'utf8'));
    const left = await downloadMissingThumbs(doc.videos || []);
    process.exit(left ? 3 : 0);
  }
  KEY = await readKey();
  if (!KEY) {
    console.error('لا يوجد مفتاح: مرّر YOUTUBE_API_KEY أو YOUTUBE_API_KEY_FILE.');
    process.exit(2);
  }
  await fs.mkdir(THUMBS, { recursive: true });

  console.log('1/5 بيانات القناة…');
  const channelResponse = await api('channels', {
    part: 'snippet,contentDetails,statistics',
    id: CHANNEL_ID
  });
  const channel = (channelResponse.items || [])[0];
  if (!channel) throw new Error('القناة غير موجودة: ' + CHANNEL_ID);
  const uploads = channel.contentDetails.relatedPlaylists.uploads;

  console.log('2/5 كل فيديوهات القناة…');
  const uploaded = await pageAll('playlistItems', {
    part: 'snippet,contentDetails',
    playlistId: uploads,
    maxResults: '50'
  }, (data) => (data.items || []).map((item) => ({
    id: item.contentDetails.videoId,
    t: item.snippet.title,
    d: String(item.contentDetails.videoPublishedAt || item.snippet.publishedAt || '').slice(0, 10)
  })));

  const unique = new Map();
  for (const item of uploaded) if (item && item.id && !unique.has(item.id)) unique.set(item.id, item);
  console.log('   فيديو في قائمة الرفع: ' + unique.size);

  console.log('3/5 تفاصيل كل فيديو (المدة والحالة)…');
  const details = new Map();
  for (const batch of chunks([...unique.keys()], 50)) {
    const data = await api('videos', {
      part: 'contentDetails,snippet,status',
      id: batch.join(','),
      maxResults: '50'
    });
    for (const video of data.items || []) {
      details.set(video.id, {
        dur: isoToSeconds(video.contentDetails && video.contentDetails.duration),
        live: (video.snippet && video.snippet.liveBroadcastContent) || 'none',
        privacy: (video.status && video.status.privacyStatus) || 'public',
        title: (video.snippet && video.snippet.title) || '',
        published: String((video.snippet && video.snippet.publishedAt) || '').slice(0, 10)
      });
    }
  }

  console.log('4/5 قوائم التشغيل (السلاسل)…');
  const playlists = await pageAll('playlists', {
    part: 'snippet,contentDetails',
    channelId: CHANNEL_ID,
    maxResults: '50'
  }, (data) => (data.items || []).map((item) => ({
    id: item.id,
    name: cleanTitle(item.snippet && item.snippet.title),
    count: Number(item.contentDetails && item.contentDetails.itemCount) || 0
  })));

  const membership = new Map(); // videoId → playlistId
  const series = [];
  // القوائم الأصغر أولًا حتى تفوز السلسلة الأخصّ على القوائم العامة («حلقات متنوعة»).
  for (const playlist of [...playlists].sort((a, b) => a.count - b.count)) {
    if (!playlist.name) continue;
    const ids = await pageAll('playlistItems', {
      part: 'contentDetails',
      playlistId: playlist.id,
      maxResults: '50'
    }, (data) => (data.items || []).map((item) => item.contentDetails.videoId));
    let assigned = 0;
    for (const id of ids) {
      if (!unique.has(id) || membership.has(id)) continue;
      membership.set(id, playlist.id);
      assigned += 1;
    }
    series.push({ slug: slugFromPlaylist(playlist.id), name: playlist.name, count: assigned });
    console.log('   ' + playlist.name + ': ' + ids.length + ' في القائمة، ' + assigned + ' جديدة');
  }

  const videos = [];
  for (const [id, base] of unique) {
    const detail = details.get(id);
    if (!detail) continue;
    if (detail.privacy === 'private') continue;
    if (detail.live === 'upcoming') continue;
    videos.push({
      id,
      t: String(detail.title || base.t || '').trim(),
      d: detail.published || base.d || '',
      dur: detail.dur || 0,
      s: membership.get(id) || '',
      img: '/thumbs/' + id + '.jpg'
    });
  }
  videos.sort((a, b) => (a.d === b.d ? (a.id < b.id ? 1 : -1) : (a.d < b.d ? 1 : -1)));

  const usedSeries = new Map();
  for (const video of videos) usedSeries.set(video.s, (usedSeries.get(video.s) || 0) + 1);
  const seriesOut = series
    .map((entry) => ({ ...entry, count: usedSeries.get(entry.slug) || 0 }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count);

  console.log('5/5 الصور المصغرة…');
  let existing = 0;
  let downloaded = 0;
  let bytes = 0;
  const missing = [];
  for (const video of videos) {
    const file = path.join(THUMBS, video.id + '.jpg');
    let has = false;
    try { await fs.access(file); has = true; } catch { has = false; }
    if (has) existing += 1;
    else missing.push(video.id);
  }
  if (process.env.YOUTUBE_NO_THUMBS) {
    console.log('   تُخطّيت (YOUTUBE_NO_THUMBS): ' + missing.length + ' صورة ناقصة.');
  } else {
    const queue = [...missing];
    const workers = Array.from({ length: 8 }, async () => {
      while (queue.length) {
        const id = queue.shift();
        const size = await downloadThumb(id, false);
        if (size) { downloaded += 1; bytes += size; }
      }
    });
    await Promise.all(workers);
    console.log('   موجودة: ' + existing + '، نُزّلت الآن: ' + downloaded + ' (' + Math.round(bytes / 1024) + ' ك.ب)');
  }

  const doc = {
    channel: {
      id: channel.id,
      title: channel.snippet.title,
      handle: channel.snippet.customUrl || '@DrHazemtaha79',
      uploads,
      totalVideos: videos.length,
      subscribers: Number(channel.statistics && channel.statistics.subscriberCount) || 0,
      fetchedAt: new Date().toISOString(),
      quotaUnits: quota
    },
    series: seriesOut,
    videos
  };
  await fs.writeFile(OUT_DATA, JSON.stringify(doc) + '\n');

  const seriesIndex = new Map(seriesOut.map((entry, index) => [entry.slug, index]));
  const index = {
    fetched: doc.channel.fetchedAt,
    total: videos.length,
    s: seriesOut.map((entry) => [entry.slug, entry.name]),
    v: videos.map((video) => [video.id, video.t, video.d, video.dur, seriesIndex.has(video.s) ? seriesIndex.get(video.s) : -1])
  };
  await fs.writeFile(OUT_INDEX, JSON.stringify(index) + '\n');

  console.log('تم: ' + videos.length + ' فيديو، ' + seriesOut.length + ' سلسلة، ' + (videos.filter((v) => !v.s).length) + ' غير مصنف.');
  console.log('كوتة YouTube المستهلكة: ' + quota + ' وحدة (الحد اليومي الافتراضي 10,000).');
  console.log('  ' + path.relative(ROOT, OUT_DATA) + ' و' + path.relative(ROOT, OUT_INDEX));
}

main().catch((error) => {
  console.error('فشل السحب: ' + redact(error.message));
  process.exit(1);
});
