/* Поднимай версию SHELL_CACHE только при несовместимых изменениях HTML/CSS/JS */
const SHELL_CACHE = 'dr-shell-v2';
const MEDIA_CACHE = 'dr-media-v2';
const MEDIA_MAX_ENTRIES = 160;
const NETWORK_TIMEOUT_MS = 1500;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== MEDIA_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function trimCache(cache, maxEntries) {
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  const excess = keys.length - maxEntries;
  await Promise.all(keys.slice(0, excess).map((req) => cache.delete(req)));
}

async function handleMedia(req, queueBg) {
  const cache = await caches.open(MEDIA_CACHE);
  const cached = await cache.match(req);
  if (cached) return cached;

  const netRes = await fetch(req);
  if (netRes && netRes.ok && netRes.type === 'basic') {
    const copy = netRes.clone();
    queueBg(
      cache.put(req, copy)
        .then(() => trimCache(cache, MEDIA_MAX_ENTRIES))
        .catch(() => {})
    );
  }
  return netRes;
}

async function handleShell(fetchUrl, cacheKey, queueBg) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(cacheKey);

  const controller = new AbortController();
  const timer = cached
    ? setTimeout(() => controller.abort(), NETWORK_TIMEOUT_MS)
    : null;

  try {
    const netRes = await fetch(fetchUrl, {
      cache: 'no-cache',
      signal: controller.signal
    });
    if (timer) clearTimeout(timer);

    if (netRes && netRes.ok) {
      queueBg(cache.put(cacheKey, netRes.clone()).catch(() => {}));
      return netRes;
    }
    return cached || netRes;
  } catch (err) {
    if (timer) clearTimeout(timer);
    if (cached) return cached;
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Исключаем админку в любом виде (/admin, /admin/, /admin.html)
  if (/(?:^|\/)admin(?:\.html)?(?:\/|$)/i.test(url.pathname)) return;

  const isMedia = url.pathname.includes('/images/');
  const isShell =
    req.mode === 'navigate' ||
    /\.(html|css|js|json|svg|png|ico|woff2)$/i.test(url.pathname);

  if (!isMedia && !isShell) return;

  const bgTasks = [];
  let finishBg;
  const bgGate = new Promise((resolve) => {
    finishBg = resolve;
  });
  event.waitUntil(bgGate);

  const queueBg = (promise) => {
    bgTasks.push(promise);
  };

  const responsePromise = isMedia
    ? handleMedia(req, queueBg)
    : handleShell(url.href, new Request(url.origin + url.pathname), queueBg);

  event.respondWith(
    responsePromise.finally(() => {
      Promise.allSettled(bgTasks).then(finishBg);
    })
  );
});
