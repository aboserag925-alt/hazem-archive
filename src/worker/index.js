'use strict';

/**
 * أرشيف د/ حازم طه إسماعيل — Cloudflare Worker مستقل.
 *
 * الموقع كله من الجذر: الغلاف، صفحة لكل حلقة، السلاسل، عن الشيخ، sitemap، robots.
 * الأصول الثابتة تُقرأ من مجلد ./app/hazem عبر ربط ASSETS، والمسارات العامة تبقى نظيفة (/styles.css).
 */

import { hazemRoute } from './hazem-site.js';

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://cdn.onesignal.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://i.ytimg.com https://onesignal.com https://*.onesignal.com",
  "font-src 'self'",
  'frame-src https://www.youtube-nocookie.com https://www.youtube.com https://onesignal.com https://*.onesignal.com https://*.os.tc',
  "connect-src 'self' https://onesignal.com https://*.onesignal.com",
  "worker-src 'self' blob:",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'"
].join('; ');

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Permissions-Policy': 'geolocation=(), microphone=(), camera=()',
  'Content-Security-Policy': CONTENT_SECURITY_POLICY
};

export async function handleRequest(request, env) {
  const response = await hazemRoute(request, env, SECURITY_HEADERS);
  if (response) return response;
  return new Response('Method not allowed', {
    status: 405,
    headers: { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' }
  });
}

export default {
  async fetch(request, env) {
    return handleRequest(request, env);
  }
};
