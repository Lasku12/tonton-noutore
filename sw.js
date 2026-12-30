/*
 * オフライン対応。
 * 「まずネットから取りに行き、だめなら保存してあるものを使う」方式なので、
 * 公開しなおせば次に開いたとき自動で新しくなる。
 */
const CACHE = 'tonton-v19';
const ASSETS = [
  './',
  './index.html',
  './kansou.html',
  './kiroku.html',
  './chousei.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/sound.js',
  './js/game.js',
  './js/games-list.js',
  './js/quiz.js',
  './js/pwa.js',
  './sounds/manifest.json',
  './sounds/don.wav',
  './sounds/ka.wav',
  './sounds/tick.wav',
  './sounds/tickAccent.wav',
  './sounds/pop.wav',
  './sounds/ok.wav',
  './sounds/ng.wav',
  './sounds/fanfare.wav',
  './sounds/bgm_slow.m4a',
  './sounds/bgm_normal.m4a',
  './sounds/bgm_fast.m4a',
  './games/tataki.html',
  './games/keisan.html',
  './games/iro.html',
  './games/mane.html',
  './games/eawase.html',
  './games/keisan10.html',
  './games/junban.html',
  './games/otsuri.html',
  './games/dotchi.html',
  './games/kawatta.html',
  './games/junni.html',
  './games/onaji.html',
  './games/kotowaza-data.js',
  './games/kotowaza.html',
  './games/narabe.html',
  './games/nakama.html',
  './games/kanji.html',
  './games/pittari.html',
  './games/tokei.html',
  './games/okane.html',
  './games/suuji.html',
  './games/kaimono.html',
  './games/machigai.html',
  './games/janken.html',
  './games/hata.html',
  './games/suudoku.html',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'no-cache' })))));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    // cache: 'no-cache' ＝ ブラウザに保存したものを使う前に、新しい版が出ていないか必ずサーバーに確かめる。
    // これが無いと、公開し直しても最大10分は古いままになる（GitHub Pages の指定のため）。
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
