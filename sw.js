/* Меняй номер версии SHELL_CACHE при правках index.html / style.css / script.js */
const SHELL_CACHE = 'dr-shell-v1';
const MEDIA_CACHE = 'dr-media-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE && key !== MEDIA_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Админку не кэшируем никогда
  if (url.pathname.endsWith('/admin.html')) return;

  // 1. Изображения и превью (уникальные имена файлов): Cache-First (обход 600s лимита GitHub Pages)
  if (url.pathname.includes('/images/')) {
    event.respondWith(
      caches.open(MEDIA_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;

        const netRes = await fetch(req);
        if (netRes && netRes.ok) {
          cache.put(req, netRes.clone()).catch(() => {});
        }
        return netRes;
      })
    );
    return;
  }

  // 2. photos.json: Stale-While-Revalidate + уведомление вкладок при изменении
  if (url.pathname.endsWith('/photos.json')) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cacheKey = new Request(url.origin + url.pathname);
        const cached = await cache.match(cacheKey);

        const revalidate = fetch(cacheKey, { cache: 'no-cache' })
          .then(async (netRes) => {
            if (!netRes || !netRes.ok) return netRes;
            const freshText = await netRes.clone().text();
            let changed = !cached;

            if (cached) {
              try {
                const oldText = await cached.clone().text();
                changed = oldText !== freshText;
              } catch (_) {
                changed = true;
              }
            }

            await cache.put(cacheKey, netRes.clone());

            if (cached && changed) {
              const clients = await self.clients.matchAll({ type: 'window' });
              clients.forEach((client) => {
                client.postMessage({ type: 'PHOTOS_UPDATED', text: freshText });
              });
            }
            return netRes;
          })
          .catch(() => cached);

        if (cached) {
          event.waitUntil(revalidate);
          return cached;
        }
        return revalidate;
      })
    );
    return;
  }

  // 3. Оболочка сайта (HTML, CSS, JS, favicon): Stale-While-Revalidate
  const isShell =
    req.mode === 'navigate' ||
    /\.(html|css|js|svg|png|ico|woff2)$/i.test(url.pathname);

  if (isShell) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const revalidate = fetch(req, { cache: 'no-cache' })
          .then((netRes) => {
            if (netRes && netRes.ok) {
              cache.put(req, netRes.clone()).catch(() => {});
            }
            return netRes;
          })
          .catch(() => cached);

        if (cached) {
          event.waitUntil(revalidate);
          return cached;
        }
        return revalidate;
      })
    );
  }
});
