'use strict';

/**
 * أرشيف د/ حازم طه إسماعيل — Cloudflare Worker مستقل.
 *
 * الموقع كله من الجذر: الغلاف، صفحة لكل حلقة، السلاسل، عن الشيخ، sitemap، robots.
 * الأصول الثابتة تُقرأ من مجلد ./app/hazem عبر ربط ASSETS، والمسارات العامة تبقى نظيفة (/styles.css).
 */

import { hazemRoute } from './hazem-site.js';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'geolocation=(), microphone=(), camera=()'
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
