'use strict';
/* 멍포네 서비스 워커: 오프라인 캐시 + 강제 자동 업데이트.
   새 버전을 배포할 때 VERSION을 올리면 캐시가 교체되고 앱이 자동 새로고침된다. */
const VERSION = 'v12';
const CACHE = 'meongpone-' + VERSION;
const ASSETS = [
  './',
  'index.html',
  'js/core.js',
  'js/app.js',
  'data/sounds.json',
  'data/body-signals.json',
  'data/health-flows.json',
  'data/toxic-foods.json',
  'data/snacks.json',
  'audio/bark-alert.mp3',
  'audio/bark-greet.mp3',
  'audio/bark-demand.mp3',
  'audio/bark-play.mp3',
  'audio/bark-anxiety.mp3',
  'audio/whine-need.mp3',
  'audio/whine-excite.mp3',
  'audio/whine-anxiety.mp3',
  'audio/yelp.mp3',
  'audio/cry-repeat.mp3',
  'audio/growl-warning.mp3',
  'audio/growl-play.mp3',
  'audio/howl-long.mp3',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then(cached => {
      const network = fetch(event.request).then(res => {
        if (res && res.status === 200 && new URL(event.request.url).origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then(cache => cache.put(event.request, copy));
        }
        return res;
      }).catch(() => cached);
      // 캐시가 있으면 먼저 보여주고, 뒤에서 갱신한다. 새 SW가 활성화되면 앱이 자동 새로고침된다.
      return cached || network;
    })
  );
});
