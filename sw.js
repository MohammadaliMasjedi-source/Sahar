/* Sahar adult-review runtime. Cache only the explicitly reviewed static app files. */
const SCOPE = new URL(self.registration.scope);
const PREFIX = 'sahar-adult-review:' + SCOPE.pathname + ':';
const CACHE = PREFIX + '1';
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./mascot.js",
  "./manifest.webmanifest",
  "./teacher.html",
  "./profiles.js",
  "./profiles.css",
  "./themes/kanoon/kanoon.css",
  "./themes/kanoon/kanoon.js",
  "./icons/icon-192-any.png",
  "./icons/icon-192-maskable.png",
  "./icons/icon-512-any.png",
  "./icons/icon-512-maskable.png",
  "./icons/apple-touch-icon.png",
  "./fonts/vazirmatn-arabic-400-normal.woff2",
  "./fonts/vazirmatn-arabic-700-normal.woff2",
  "./fonts/vazirmatn-latin-400-normal.woff2",
  "./fonts/vazirmatn-latin-700-normal.woff2",
  "./fonts/vazirmatn-latin-ext-400-normal.woff2",
  "./fonts/vazirmatn-latin-ext-700-normal.woff2",
  "./fonts/estedad-arabic-800-normal.woff2",
  "./fonts/estedad-latin-800-normal.woff2",
  "./bootstrap.html",
  "./bootstrap.css",
  "./bootstrap.js",
  "./bootstrap-core.js",
  "./pictures.js",
  "./audio.js",
  "./content/lc-fa-en-first-words.json",
  "./content/packs.manifest.json",
  "./content/t1-literacy-first-letters.json",
  "./content/t1-literacy-first-words.json",
  "./content/t1-numeracy-counting-0-20.json",
  "./content/t1-numeracy-shapes-patterns.json",
  "./content/t1-science-living-things.json",
  "./content/t1-science-day-and-night.json",
  "./content/t1-thinking-what-is-a-question.json",
  "./content/t1-thinking-fact-vs-guess.json",
  "./content/t1-life-healthy-and-safe.json",
  "./content/tier1-demo.json",
  "./content/t2-literacy-reading-sentences.json",
  "./content/t2-numeracy-add-subtract.json",
  "./content/t2-thinking-fact-vs-opinion.json",
  "./content/t2-science-plants-habitats.json"
];
const URLS = new Set(ASSETS.map(path => new URL(path, SCOPE).href));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(async cache => {
    const responses = await Promise.all(ASSETS.map(async path => {
      const url = new URL(path, SCOPE).href;
      const response = await fetch(url, {redirect:'error',cache:'reload',credentials:'omit'});
      if (!response.ok || response.url !== url) throw new Error('Review asset unavailable: ' + path);
      return [url,response];
    }));
    await Promise.all(responses.map(([url,response])=>cache.put(url,response)));
    await self.skipWaiting();
  }));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(PREFIX) && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !URLS.has(request.url)) return;
  event.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(request);
    if (hit) return hit;
    const response = await fetch(request,{redirect:'error',credentials:'omit'});
    if (response.ok && response.url === request.url) await cache.put(request,response.clone());
    return response;
  }));
});
