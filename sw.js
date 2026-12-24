/* Поднимай версию SHELL_CACHE только при несовместимых изменениях HTML/CSS/JS */
const SHELL_CACHE = 'dr-shell-v4';
const MEDIA_CACHE = 'dr-media-v3';
const MEDIA_MAX_ENTRIES = 160;
const JSON_TIMEOUT_MS = 1500;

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
    queueBg(
      cache.put(req, netRes.clone())
        .then(() => trimCache(cache, MEDIA_MAX_ENTRIES))
        .catch(() => {})
    );
  }
  return netRes;
}

async function handleJson(fetchUrl, cacheKey, queueBg) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(cacheKey);

  let putTask = Promise.resolve();
  const netPromise = fetch(fetchUrl, { cache: 'no-cache' })
    .then((netRes) => {
      if (netRes && netRes.ok && !netRes.redirected) {
        putTask = cache.put(cacheKey, netRes.clone()).catch(() => {});
      }
      return netRes;
    })
    .catch(() => null);

  queueBg(netPromise.then(() => putTask));

  if (!cached) {
    const netRes = await netPromise;
    if (netRes) return netRes;
    throw new Error('Network failed and no cache available');
  }

  let timer;
  const timeoutPromise = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), JSON_TIMEOUT_MS);
  });

  const winner = await Promise.race([netPromise, timeoutPromise]);
  clearTimeout(timer);

  return (winner && winner.ok) ? winner : cached;
}

async function handleStaticShell(fetchUrl, cacheKey, isNavigate, queueBg) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(cacheKey);

  let putTask = Promise.resolve();
  const netPromise = fetch(fetchUrl, { cache: 'no-cache' })
    .then((netRes) => {
      if (netRes && netRes.ok && !netRes.redirected) {
        putTask = cache.put(cacheKey, netRes.clone()).catch(() => {});
      }
      return netRes;
    })
    .catch(() => null);

  queueBg(netPromise.then(() => putTask));

  if (cached) return cached;

  const netRes = await netPromise;
  if (netRes) {
    if (isNavigate && netRes.redirected) {
      return Response.redirect(netRes.url, 302);
    }
    return netRes;
  }
  throw new Error('Network failed and no cache available');
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Исключаем админку в любом виде (/admin, /admin/, /admin.html)
  if (/(?:^|\/)admin(?:\.html)?(?:\/|$)/i.test(url.pathname)) return;

  const isMedia = url.pathname.includes('/images/');
  const isJson = url.pathname.endsWith('/photos.json');
  const isNavigate = req.mode === 'navigate';
  const isShell =
    isNavigate ||
    /\.(html|css|js|svg|png|ico|woff2)$/i.test(url.pathname);

  if (!isMedia && !isJson && !isShell) return;

  const bgTasks = [];
  let finishBg;
  const bgGate = new Promise((resolve) => {
    finishBg = resolve;
  });
  event.waitUntil(bgGate);

  const queueBg = (promise) => {
    bgTasks.push(promise);
  };

  const cacheKey = new Request(url.origin + url.pathname);
  let responsePromise;
  if (isMedia) {
    responsePromise = handleMedia(req, queueBg);
  } else if (isJson) {
    responsePromise = handleJson(url.href, cacheKey, queueBg);
  } else {
    responsePromise = handleStaticShell(url.href, cacheKey, isNavigate, queueBg);
  }

  event.respondWith(
    responsePromise.finally(() => {
      Promise.allSettled(bgTasks).then(finishBg);
    })
  );
});
});
