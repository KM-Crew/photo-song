// sw.js — 카르픽토리아를 앱처럼 설치하고 연결이 없어도 열리게 하는 서비스 워커.
// 네트워크 우선: 언제나 새 판을 먼저 받고, 연결이 없을 때만 저장해 둔 판을 쓴다(투표 기간에 예전 판이 남지 않게).
// 저장 이름은 ?v= 를 뺀 주소라 판이 바뀌어도 쌓이지 않는다. 다른 사이트(글꼴 CDN) 요청은 건드리지 않는다.
'use strict';
const CACHE = 'photo-song-1';
const CORE = ['./', 'index.html', 'core.css', 'style.css', 'core.js', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'favicon.png',
  'song/analyze.js', 'song/compose.js', 'song/prompt.js', 'song/render.js', 'song/seedlink.js', 'song/samples.js'];
const keyOf = url => { const u = new URL(url); return u.origin + u.pathname; };

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(CORE.map(p => fetch(p, { cache: 'no-cache' }).then(r => r.ok && c.put(keyOf(new URL(p, self.registration.scope)), r)).catch(() => null)))));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  e.respondWith(fetch(req).then(res => {
    if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(keyOf(req.url), copy)); }
    return res;
  }).catch(() => caches.open(CACHE).then(c => c.match(keyOf(req.url)).then(hit => hit || (req.mode === 'navigate' ? c.match(keyOf(new URL('./', self.registration.scope))) : undefined)))
    .then(hit => hit || Response.error())));
});
