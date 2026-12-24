const FALLBACK_DATA = {
  version: 3,
  albums: [
    {
      id: 'default',
      slug: 'selected',
      title: 'Selected',
      photos: [
        { src: 'images/01.jpg', scale: 100 },
        { src: 'images/02.jpg', scale: 100 },
        { src: 'images/03.jpg', scale: 100 }
      ]
    }
  ]
};

/* Ключевые тайминги (мс) и лимиты */
const LOOP_ALBUMS = true;             // Бесконечная прокрутка с анимацией на стыке альбомов
const INTRO_NAME_DELAY = 180;
const INTRO_ROLE_DELAY = 680;
const INTRO_WORD_ANIM_MS = 720;
const INTRO_HOLD_AFTER_TEXT = 1300;   // Пауза после появления текста на заставке
const INTRO_MAX_JSON_WAIT_MS = 1800;  // Макс. доп. ожидание photos.json на медленной сети
const HERO_HOLD_MS = 950;             // Пауза заголовка при первом входе
const ALBUM_HERO_HOLD_MS = 750;       // Пауза заголовка при смене альбома
const MORPH_DURATION_MS = 1050;       // Сжатие заголовка в курсор при входе
const ALBUM_MORPH_DURATION_MS = 920;  // Сжатие заголовка при смене альбома
const PHOTO_REVEAL_DELAY_MS = 220;    // Старт проявления фото после начала сжатия
const CURSOR_RETURN_DELAY = 350;      // Задержка при возврате мыши из-за пределов окна
const LOADER_DELAY_MS = 220;          // Задержка показа индикатора загрузки на медленной сети
const FETCH_TIMEOUT_MS = 25000;       // Таймаут сетевого запроса картинки
const BG_THUMB_CONCURRENCY = 4;       // Параллельная предзагрузка лёгких превью
const BG_FULL_CONCURRENCY = 1;        // Фоновая предзагрузка тяжёлых фото (не душит канал)
const FULL_CACHE_LIMIT = 24;          // Лимит полноразмерных Blob URL в RAM (защита iOS)
const THUMB_CACHE_LIMIT = 160;
const NORMAL_CURSOR_SCALE = 16 / 24;  // 16px из базовых 24px

const IS_FILE_PROTOCOL = window.location.protocol === 'file:';

let ALBUMS = []; // [{ id, slug, title, photos: [{ type, src, thumb, w, h, src2, thumb2, w2, h2, scale, gap }] }]

const introEl = document.getElementById('intro');
const introNameEl = document.getElementById('intro-name');
const introRoleEl = document.getElementById('intro-role');
const stageEl = document.getElementById('stage');
const stageFrameEl = document.getElementById('stage-frame');
const stageSpreadEl = document.getElementById('stage-spread');
const stageLoaderEl = document.getElementById('stage-loader');
const photoEl = document.getElementById('photo');
const photoEl2 = document.getElementById('photo-2');
const errorEl = document.getElementById('photo-error');
const zonePrev = document.getElementById('zone-prev');
const zoneNext = document.getElementById('zone-next');
const galleryOverlay = document.getElementById('gallery-overlay');
const galleryGrid = document.getElementById('gallery-grid');
const infoOverlay = document.getElementById('info-overlay');
const infoPanel = document.getElementById('info-panel');
const bottomNav = document.getElementById('bottom-nav');
const mobileCaptionEl = document.getElementById('mobile-caption');
const galleryToggle = document.getElementById('gallery-toggle');
const infoToggle = document.getElementById('info-toggle');
const cursorEl = document.getElementById('cursor');
const cursorMotionEl = document.getElementById('cursor-motion');
const cursorScaleEl = document.getElementById('cursor-scale');
const cursorTextEl = document.getElementById('cursor-text');

const isTouchOnly = window.matchMedia('(hover: none), (pointer: coarse)').matches;

let currentAlbumIndex = 0;
let currentPhotoIndex = 0;
let bootPhase = 'intro'; // 'intro' -> 'hero' -> 'morphing' -> 'ready' (также 'album-out')
let introMinElapsed = false;
let introExitScheduled = false;
let isGalleryOpen = false;
let isGalleryBuilt = false;
let isInfoOpen = false;
let isTransitioning = false;
let photosLoaded = false;
let loadErrorMsg = '';
let cursorOverrideText = null;
let hasNavigatedMobile = false;

let renderToken = 0;
let currentVisualReadyPromise = Promise.resolve(true);
let loaderDelayTimer = null;

/* Кэш Blob/ObjectURL + отменяемые запросы (AbortController) */
const thumbCache = new Map(); // src -> { url, revoke }
const fullCache = new Map();  // src -> { url, revoke }
const activeFetches = new Map(); // src -> { controller, promise, isThumb, isBg, priority }
const thumbPreloadQueue = [];
const thumbPreloadSet = new Set();
const fullPreloadQueue = [];
const fullPreloadSet = new Set();
let activeBgThumbs = 0;
let activeBgFulls = 0;
let activeHighPriority = 0;
let activeHighControllers = new Set();
let activeBgFullControllers = new Set();
let allThumbsQueued = false;

/* Кэш геометрии для нулевого Layout Thrashing в mousemove */
let cachedNavRect = null;
let cachedInfoRect = null;
let cachedCursorHalfW = 55;
let cachedCursorHalfH = 10;
let lastMeasuredCursorText = '';

let cursorX = window.innerWidth / 2;
let cursorY = window.innerHeight / 2;
let pointerX = -9999;
let pointerY = -9999;
let hasPointer = false;
let isPointerInside = false;
let hasLeftWindow = false;
let needsFirstCatchup = false;
let catchupActive = false;
let catchupRaf = 0;
let pointerRaf = 0;
let returnTimer = null;

let wheelLocked = false;
let wheelReleaseTimer = null;
let touchStartX = 0;
let touchStartY = 0;

document.getElementById('year').textContent = new Date().getFullYear();

/* Регистрация Service Worker */
if ('serviceWorker' in navigator && !IS_FILE_PROTOCOL) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });

  navigator.serviceWorker.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || msg.type !== 'PHOTOS_UPDATED' || typeof msg.text !== 'string') return;
    try {
      const parsed = JSON.parse(msg.text);
      applyLoadedPortfolioData(parsed, true);
    } catch (_) {}
  });
}

function formatNum(n) {
  return String(n);
}

function clampScale(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 100;
  return Math.min(100, Math.max(35, Math.round(num)));
}

function clampGap(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 24;
  return Math.min(80, Math.max(0, Math.round(num)));
}

function positiveInt(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

const CYRILLIC_MAP = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya'
};

function slugify(text, fallback = 'album') {
  const raw = String(text || '')
    .trim()
    .toLowerCase()
    .split('')
    .map((ch) => (ch in CYRILLIC_MAP ? CYRILLIC_MAP[ch] : ch))
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return raw || fallback;
}

function normalizePortfolioData(raw) {
  let rawAlbums = [];

  if (Array.isArray(raw)) {
    rawAlbums = [{ id: 'default', title: '', photos: raw }];
  } else if (raw && Array.isArray(raw.albums)) {
    rawAlbums = raw.albums;
  }

  const usedSlugs = new Set();

  return rawAlbums
    .map((alb, idx) => {
      const photos = (Array.isArray(alb.photos) ? alb.photos : [])
        .filter((p) => p && typeof p.src === 'string' && p.src.trim())
        .map((p) => {
          const src = p.src.trim();
          const thumb = typeof p.thumb === 'string' && p.thumb.trim() ? p.thumb.trim() : '';
          const src2 = typeof p.src2 === 'string' && p.src2.trim() ? p.src2.trim() : '';
          const thumb2 = typeof p.thumb2 === 'string' && p.thumb2.trim() ? p.thumb2.trim() : '';
          const isDiptych = (p.type === 'diptych' || Boolean(src2)) && Boolean(src2);
          return {
            type: isDiptych ? 'diptych' : 'single',
            src,
            thumb,
            w: positiveInt(p.w),
            h: positiveInt(p.h),
            src2: isDiptych ? src2 : '',
            thumb2: isDiptych ? thumb2 : '',
            w2: isDiptych ? positiveInt(p.w2) : 0,
            h2: isDiptych ? positiveInt(p.h2) : 0,
            scale: clampScale(p.scale),
            gap: clampGap(p.gap)
          };
        });

      const title = typeof alb.title === 'string' ? alb.title.trim() : '';
      const baseSlug = slugify(alb.slug || title, `album-${idx + 1}`);
      let slug = baseSlug;
      let suffix = 2;
      while (usedSlugs.has(slug)) {
        slug = `${baseSlug}-${suffix++}`;
      }
      usedSlugs.add(slug);

      return {
        id: typeof alb.id === 'string' && alb.id ? alb.id : `album-${idx + 1}`,
        slug,
        title,
        photos
      };
    })
    .filter((alb) => alb.photos.length > 0);
}

function createCubicBezier(x1, y1, x2, y2) {
  const sample = (a, b, u) => (((1 - 3 * b + 3 * a) * u + (3 * b - 6 * a)) * u + 3 * a) * u;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) * 0.5;
      if (sample(x1, x2, mid) < x) lo = mid;
      else hi = mid;
    }
    return sample(y1, y2, (lo + hi) * 0.5);
  };
}

const easeMorph = createCubicBezier(0.55, 0.05, 0.2, 1);
const easeCatchup = createCubicBezier(0.22, 1, 0.36, 1);

function getStageCenter() {
  if (!stageFrameEl) {
    return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  }
  const rect = stageFrameEl.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2
  };
}

function parsePositionFromHash(hashStr) {
  let clean = '';
  try {
    clean = decodeURIComponent(String(hashStr || '').replace(/^#\/?/, '').trim());
  } catch (_) {
    clean = String(hashStr || '').replace(/^#\/?/, '').trim();
  }
  if (!clean || !ALBUMS.length) return { albumIndex: 0, photoIndex: 0 };

  const slugParts = clean.split('/');
  const slugCandidate = slugParts[0].toLowerCase();
  const bySlug = ALBUMS.findIndex((a) => a.slug === slugCandidate);
  if (bySlug !== -1) {
    const p = slugParts[1] ? parseInt(slugParts[1], 10) - 1 : 0;
    const safeP = Number.isInteger(p) && p >= 0 && p < ALBUMS[bySlug].photos.length ? p : 0;
    return { albumIndex: bySlug, photoIndex: safeP };
  }

  const pairMatch = clean.match(/^(\d+)-(\d+)$/);
  if (pairMatch) {
    const a = parseInt(pairMatch[1], 10) - 1;
    const p = parseInt(pairMatch[2], 10) - 1;
    if (a >= 0 && a < ALBUMS.length && p >= 0 && p < ALBUMS[a].photos.length) {
      return { albumIndex: a, photoIndex: p };
    }
  }

  const singleMatch = clean.match(/^(\d+)$/);
  if (singleMatch) {
    const p = parseInt(singleMatch[1], 10) - 1;
    if (p >= 0 && p < ALBUMS[0].photos.length) {
      return { albumIndex: 0, photoIndex: p };
    }
  }

  return { albumIndex: 0, photoIndex: 0 };
}

function syncHash() {
  if (IS_FILE_PROTOCOL || !ALBUMS.length) return;
  const album = ALBUMS[currentAlbumIndex];
  if (!album) return;
  try {
    const hash = currentPhotoIndex === 0
      ? `#${album.slug}`
      : `#${album.slug}/${formatNum(currentPhotoIndex + 1)}`;
    if (window.location.hash !== hash) {
      history.replaceState(null, '', hash);
    }
  } catch (_) {}
}

function getSlideLabel(albumIndex, photoIndex) {
  const album = ALBUMS[albumIndex];
  if (!album || !album.photos[photoIndex]) return '';
  const number = `${formatNum(photoIndex + 1)}/${formatNum(album.photos.length)}`;
  return album.title ? `${album.title} - ${number}` : number;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function updateMobileCaption() {
  if (!mobileCaptionEl) return;
  const label = getSlideLabel(currentAlbumIndex, currentPhotoIndex);
  if (!label) {
    mobileCaptionEl.textContent = '';
    return;
  }

  const totalSlides = ALBUMS.reduce((sum, a) => sum + a.photos.length, 0);
  if (!hasNavigatedMobile && totalSlides > 1) {
    mobileCaptionEl.innerHTML = `${escapeHtml(label)} <span class="mobile-caption-hint">· Swipe</span>`;
  } else {
    mobileCaptionEl.textContent = label;
  }
}

/* ===== LRU-кэш изображений и управляемый загрузчик с AbortController ===== */
function getCachedAssetUrl(src, isThumb = false) {
  if (!src) return '';
  const primary = isThumb ? thumbCache : fullCache;
  const secondary = isThumb ? fullCache : thumbCache;
  let entry = primary.get(src);
  if (entry) {
    // Обновляем порядок LRU
    primary.delete(src);
    primary.set(src, entry);
    return entry.url;
  }
  entry = secondary.get(src);
  if (entry) return entry.url;
  return '';
}

function putCachedAsset(src, url, revoke, isThumb) {
  const map = isThumb ? thumbCache : fullCache;
  const limit = isThumb ? THUMB_CACHE_LIMIT : FULL_CACHE_LIMIT;

  if (map.has(src)) {
    const prev = map.get(src);
    if (prev.url !== url && prev.revoke) URL.revokeObjectURL(prev.url);
    map.delete(src);
  }
  map.set(src, { url, revoke });

  if (map.size > limit) {
    const activeUrl1 = photoEl.getAttribute('src') || '';
    const activeUrl2 = photoEl2.getAttribute('src') || '';
    for (const [k, v] of map.entries()) {
      if (map.size <= limit) break;
      if (v.url === activeUrl1 || v.url === activeUrl2) continue;
      map.delete(k);
      if (v.revoke) URL.revokeObjectURL(v.url);
    }
  }
}

function loadViaImageTag(src, isThumb) {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    const done = (ok) => {
      if (ok) putCachedAsset(src, src, false, isThumb);
      resolve({ ok, src, url: ok ? src : '', aborted: false });
    };
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(() => done(true)).catch(() => done(true));
      } else {
        done(true);
      }
    };
    img.onerror = () => done(false);
    img.src = src;
  });
}

function fetchMediaAsset(src, { isThumb = false, highPriority = false, isBg = false } = {}) {
  if (!src) return Promise.resolve({ ok: false, src: '', url: '', aborted: false });

  const cachedUrl = getCachedAssetUrl(src, isThumb);
  if (cachedUrl) {
    return Promise.resolve({ ok: true, src, url: cachedUrl, aborted: false });
  }

  const existing = activeFetches.get(src);
  if (existing) {
    // Если запрос шёл в фоне, а теперь стал срочным — не даём фоновой отмене убить его
    if (highPriority && existing.isBg) {
      existing.isBg = false;
      activeBgFullControllers.delete(existing.controller);
      activeHighControllers.add(existing.controller);
    }
    return existing.promise;
  }

  if (IS_FILE_PROTOCOL) {
    const p = loadViaImageTag(src, isThumb).finally(() => activeFetches.delete(src));
    activeFetches.set(src, { controller: null, promise: p, isThumb, isBg });
    return p;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  if (highPriority) {
    activeHighPriority++;
    activeHighControllers.add(controller);
  } else if (isBg && !isThumb) {
    activeBgFullControllers.add(controller);
  }

  const fetchOpts = { signal: controller.signal };
  try {
    fetchOpts.priority = highPriority ? 'high' : (isThumb ? 'auto' : 'low');
  } catch (_) {}

  const promise = fetch(src, fetchOpts)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.blob();
    })
    .then((blob) => {
      const url = URL.createObjectURL(blob);
      putCachedAsset(src, url, true, isThumb);
      return { ok: true, src, url, aborted: false };
    })
    .catch((err) => {
      const aborted = err && err.name === 'AbortError';
      return { ok: false, src, url: '', aborted };
    })
    .finally(() => {
      clearTimeout(timeoutId);
      activeFetches.delete(src);
      activeHighControllers.delete(controller);
      activeBgFullControllers.delete(controller);
      if (highPriority) {
        activeHighPriority = Math.max(0, activeHighPriority - 1);
      }
      drainPreloadQueues();
    });

  activeFetches.set(src, { controller, promise, isThumb, isBg });
  return promise;
}

/* Прерываем устаревшие срочные загрузки при быстром перелистывании */
function abortStaleHighPriority(keepSourcesSet) {
  for (const [src, entry] of activeFetches.entries()) {
    if (!entry.controller) continue;
    if (!keepSourcesSet.has(src) && activeHighControllers.has(entry.controller)) {
      entry.controller.abort();
    }
  }
}

/* Прерываем фоновую загрузку тяжёлых фото (например, при открытии Catalog) */
function abortBackgroundFullLoads() {
  activeBgFullControllers.forEach((ctrl) => ctrl.abort());
  activeBgFullControllers.clear();
  fullPreloadQueue.length = 0;
  fullPreloadSet.clear();
}

function getSlideFullSources(slide) {
  if (!slide) return [];
  return slide.type === 'diptych' && slide.src2 ? [slide.src, slide.src2] : [slide.src];
}

function getSlideThumbSources(slide) {
  if (!slide) return [];
  if (slide.type === 'diptych' && slide.src2) {
    return slide.thumb && slide.thumb2 ? [slide.thumb, slide.thumb2] : [];
  }
  return slide.thumb ? [slide.thumb] : [];
}

function enqueueThumbPreload(src) {
  if (!src) return;
  if (getCachedAssetUrl(src, true) || thumbPreloadSet.has(src)) return;
  thumbPreloadSet.add(src);
  thumbPreloadQueue.push(src);
}

function enqueueFullPreload(src) {
  if (!src) return;
  if (getCachedAssetUrl(src, false) || fullPreloadSet.has(src)) return;
  fullPreloadSet.add(src);
  fullPreloadQueue.push(src);
}

/* Очередь предзагрузки: сначала ВСЕ лёгкие WebP-превью, потом тяжёлые фото по 1 */
function drainPreloadQueues() {
  if (activeHighPriority > 0) return;

  while (activeBgThumbs < BG_THUMB_CONCURRENCY && thumbPreloadQueue.length > 0) {
    const src = thumbPreloadQueue.shift();
    thumbPreloadSet.delete(src);
    if (getCachedAssetUrl(src, true)) continue;

    activeBgThumbs++;
    fetchMediaAsset(src, { isThumb: true, highPriority: false, isBg: true }).finally(() => {
      activeBgThumbs = Math.max(0, activeBgThumbs - 1);
      drainPreloadQueues();
    });
  }

  // Тяжёлые фото не качаем в фоне, пока открыт Catalog или ещё есть очередь превью
  if (isGalleryOpen || thumbPreloadQueue.length > 0 || activeBgThumbs > 0) return;

  while (activeBgFulls < BG_FULL_CONCURRENCY && fullPreloadQueue.length > 0) {
    const src = fullPreloadQueue.shift();
    fullPreloadSet.delete(src);
    if (getCachedAssetUrl(src, false)) continue;

    activeBgFulls++;
    fetchMediaAsset(src, { isThumb: false, highPriority: false, isBg: true }).finally(() => {
      activeBgFulls = Math.max(0, activeBgFulls - 1);
      drainPreloadQueues();
    });
  }
}

function queueAllThumbnailsOnce() {
  if (allThumbsQueued || !ALBUMS.length) return;
  allThumbsQueued = true;

  // Сначала превью текущего альбома, затем остальных
  const order = [];
  for (let i = 0; i < ALBUMS.length; i++) {
    order.push((currentAlbumIndex + i) % ALBUMS.length);
  }
  order.forEach((aIdx) => {
    ALBUMS[aIdx].photos.forEach((slide) => {
      getSlideThumbSources(slide).forEach(enqueueThumbPreload);
    });
  });
}

function schedulePreloads(deep = false) {
  const album = ALBUMS[currentAlbumIndex];
  if (!album) return;

  queueAllThumbnailsOnce();

  const aheadCount = deep ? 3 : 2;
  for (let offset = 1; offset <= aheadCount; offset++) {
    const idx = currentPhotoIndex + offset;
    if (idx < album.photos.length) {
      getSlideFullSources(album.photos[idx]).forEach(enqueueFullPreload);
    } else {
      break;
    }
  }

  if (currentPhotoIndex - 1 >= 0) {
    getSlideFullSources(album.photos[currentPhotoIndex - 1]).forEach(enqueueFullPreload);
  }

  if (currentAlbumIndex + 1 < ALBUMS.length) {
    getSlideFullSources(ALBUMS[currentAlbumIndex + 1].photos[0]).forEach(enqueueFullPreload);
  } else if (LOOP_ALBUMS && ALBUMS.length > 1) {
    getSlideFullSources(ALBUMS[0].photos[0]).forEach(enqueueFullPreload);
  }

  if (currentPhotoIndex === 0) {
    if (currentAlbumIndex - 1 >= 0) {
      const prevAlb = ALBUMS[currentAlbumIndex - 1];
      getSlideFullSources(prevAlb.photos[prevAlb.photos.length - 1]).forEach(enqueueFullPreload);
    } else if (LOOP_ALBUMS && ALBUMS.length > 1) {
      const lastAlb = ALBUMS[ALBUMS.length - 1];
      getSlideFullSources(lastAlb.photos[lastAlb.photos.length - 1]).forEach(enqueueFullPreload);
    }
  }

  drainPreloadQueues();
}

function hideStageLoader() {
  clearTimeout(loaderDelayTimer);
  loaderDelayTimer = null;
  if (stageLoaderEl) stageLoaderEl.hidden = true;
}

function scheduleStageLoader(token) {
  hideStageLoader();
  loaderDelayTimer = setTimeout(() => {
    if (token !== renderToken) return;
    if (bootPhase === 'intro' || bootPhase === 'hero' || bootPhase === 'album-out') return;
    if (stageLoaderEl) stageLoaderEl.hidden = false;
  }, LOADER_DELAY_MS);
}

/* ===== Кэшированная геометрия и курсор без Layout Thrashing ===== */
function refreshLayoutCache() {
  if (isTouchOnly) return;
  cachedNavRect = bottomNav ? bottomNav.getBoundingClientRect() : null;
  cachedInfoRect = isInfoOpen && infoOverlay && !infoOverlay.hidden && infoPanel
    ? infoPanel.getBoundingClientRect()
    : null;

  const text = cursorTextEl.textContent || '';
  if (text && (text !== lastMeasuredCursorText || !cachedCursorHalfW)) {
    lastMeasuredCursorText = text;
    const rect = cursorScaleEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      // Нормализуем под рабочий масштаб, даже если измерили в фазе hero
      const scaleFactor = bootPhase === 'ready' ? 1 : NORMAL_CURSOR_SCALE;
      cachedCursorHalfW = (rect.width * scaleFactor) / 2;
      cachedCursorHalfH = (rect.height * scaleFactor) / 2;
    }
  }
}

function setCursorPosition(x, y) {
  cursorX = x;
  cursorY = y;
  cursorEl.style.transform = `translate3d(${x}px, ${y}px, 0)`;
}

function setCursorScale(scale) {
  cursorScaleEl.style.transform = `translate(-50%, -50%) scale(${scale})`;
}

function stopCatchup() {
  if (catchupRaf) {
    cancelAnimationFrame(catchupRaf);
    catchupRaf = 0;
  }
  catchupActive = false;
}

function startCatchup(duration = 280) {
  stopCatchup();
  const fromX = cursorX;
  const fromY = cursorY;
  const startTime = performance.now();
  catchupActive = true;

  function stepCatchup(now) {
    if (!catchupActive || !isPointerInside || bootPhase !== 'ready') {
      catchupActive = false;
      catchupRaf = 0;
      return;
    }

    const raw = Math.min(1, (now - startTime) / duration);
    const t = easeCatchup(raw);
    const x = fromX + (pointerX - fromX) * t;
    const y = fromY + (pointerY - fromY) * t;
    setCursorPosition(x, y);
    syncCursorSuppression();

    if (raw < 1) {
      catchupRaf = requestAnimationFrame(stepCatchup);
    } else {
      catchupActive = false;
      catchupRaf = 0;
      setCursorPosition(pointerX, pointerY);
      syncCursorSuppression();
    }
  }

  catchupRaf = requestAnimationFrame(stepCatchup);
}

function triggerNavAnim(btn, direction) {
  if (!btn) return;
  btn.classList.remove('is-pop-open', 'is-pop-close');
  void btn.offsetWidth;
  btn.classList.add(direction === 'open' ? 'is-pop-open' : 'is-pop-close');
}

[galleryToggle, infoToggle].forEach((btn) => {
  btn.addEventListener('animationend', () => {
    btn.classList.remove('is-pop-open', 'is-pop-close');
  });
});

function updateNavButtons() {
  galleryToggle.textContent = isGalleryOpen ? 'Close' : 'Catalog';
  galleryToggle.classList.toggle('is-active', isGalleryOpen);
  infoToggle.textContent = isInfoOpen ? 'Close' : 'Information';
  infoToggle.classList.toggle('is-active', isInfoOpen);
}

function syncCursorSuppression() {
  if (bootPhase !== 'ready' || !hasPointer || !isPointerInside) return;
  if (!cachedNavRect) refreshLayoutCache();

  const halfW = cachedCursorHalfW || 55;
  const halfH = cachedCursorHalfH || 10;

  let hitsNav = false;
  if (cachedNavRect) {
    hitsNav =
      cursorX + halfW >= cachedNavRect.left - 28 &&
      cursorX - halfW <= cachedNavRect.right + 28 &&
      cursorY + halfH >= cachedNavRect.top - 22 &&
      cursorY - halfH <= cachedNavRect.bottom + 22;
  }

  let hitsInfo = false;
  if (isInfoOpen && cachedInfoRect) {
    hitsInfo =
      cursorX + halfW >= cachedInfoRect.left - 14 &&
      cursorX - halfW <= cachedInfoRect.right + 14 &&
      cursorY + halfH >= cachedInfoRect.top - 14 &&
      cursorY - halfH <= cachedInfoRect.bottom + 14;
  }

  cursorMotionEl.classList.toggle('is-suppressed', hitsNav || hitsInfo);
}

function updateCursorLabel() {
  let nextText = '';
  if (bootPhase !== 'ready') {
    nextText = getSlideLabel(currentAlbumIndex, currentPhotoIndex);
  } else if (cursorOverrideText !== null) {
    nextText = cursorOverrideText;
  } else if (isGalleryOpen || isInfoOpen) {
    nextText = 'Close';
  } else {
    nextText = getSlideLabel(currentAlbumIndex, currentPhotoIndex);
  }

  if (cursorTextEl.textContent !== nextText) {
    cursorTextEl.textContent = nextText;
    if (bootPhase === 'ready') refreshLayoutCache();
  }

  if (bootPhase === 'ready') {
    syncCursorSuppression();
  }
}

/* ===== Отрисовка слайда с LQIP-подложкой и плавным переходом в полный JPEG ===== */
function applySpreadImages(album, item, urls, isLqip) {
  const scale = clampScale(item.scale);
  const isDiptych = item.type === 'diptych' && Boolean(item.src2) && urls.length >= 2;
  const altBase = album.title || `Photograph ${currentPhotoIndex + 1}`;

  errorEl.hidden = true;
  stageSpreadEl.hidden = false;
  stageSpreadEl.classList.toggle('is-diptych', isDiptych);
  stageSpreadEl.style.setProperty('--photo-scale', `${scale}%`);
  stageSpreadEl.style.setProperty('--spread-gap', `${clampGap(item.gap)}px`);

  photoEl.hidden = false;
  photoEl.src = urls[0];
  photoEl.alt = isDiptych ? `${altBase} (left)` : altBase;
  photoEl.classList.toggle('is-lqip', isLqip);

  if (isDiptych) {
    photoEl2.hidden = false;
    photoEl2.src = urls[1];
    photoEl2.alt = `${altBase} (right)`;
    photoEl2.classList.toggle('is-lqip', isLqip);
  } else {
    photoEl2.hidden = true;
    photoEl2.classList.remove('is-lqip');
    photoEl2.removeAttribute('src');
    photoEl2.alt = '';
  }
}

function render(options = {}) {
  const token = ++renderToken;
  const album = ALBUMS[currentAlbumIndex];
  const item = album && album.photos[currentPhotoIndex];

  hideStageLoader();

  if (!item) {
    stageSpreadEl.hidden = true;
    stageSpreadEl.classList.remove('is-loading');
    if (photosLoaded) {
      errorEl.hidden = false;
      errorEl.textContent = loadErrorMsg || 'Нет загруженных фотографий.';
    }
    updateCursorLabel();
    updateMobileCaption();
    currentVisualReadyPromise = Promise.resolve(false);
    return currentVisualReadyPromise;
  }

  syncHash();
  updateCursorLabel();
  updateMobileCaption();

  const fullSources = getSlideFullSources(item);
  const thumbSources = getSlideThumbSources(item);

  // Прерываем устаревшие срочные запросы пропущенных кликов
  abortStaleHighPriority(new Set([...fullSources, ...thumbSources]));

  // 1. Лучший путь: полный JPEG уже в кэше RAM -> мгновенный показ без размытия
  const cachedFullUrls = fullSources.map((s) => getCachedAssetUrl(s, false));
  if (cachedFullUrls.every(Boolean)) {
    applySpreadImages(album, item, cachedFullUrls, false);
    stageSpreadEl.classList.remove('is-loading');
    schedulePreloads(Boolean(options.deepPreload));
    currentVisualReadyPromise = Promise.resolve(true);
    return currentVisualReadyPromise;
  }

  errorEl.hidden = true;
  stageSpreadEl.hidden = false;

  let resolveVisualReady;
  const visualReadyPromise = new Promise((resolve) => {
    resolveVisualReady = resolve;
  });
  let visualResolved = false;
  const markVisualReady = (ok) => {
    if (visualResolved) return;
    visualResolved = true;
    resolveVisualReady(ok);
  };

  let fullFinished = false;

  // 2. Быстрый LQIP: если превью уже в памяти, показываем композицию сразу (0мс)
  const cachedThumbUrls = thumbSources.map((s) => getCachedAssetUrl(s, true));
  const hasCachedThumbs = thumbSources.length === fullSources.length && cachedThumbUrls.every(Boolean);

  if (hasCachedThumbs) {
    applySpreadImages(album, item, cachedThumbUrls, true);
    stageSpreadEl.classList.remove('is-loading');
    markVisualReady(true);
  } else {
    // Превью ещё не скачано: скрываем старое фото и запускаем лоадер при задержке > 220мс
    if (!options.suppressLoadingClass) {
      stageSpreadEl.classList.add('is-loading');
    }
    scheduleStageLoader(token);

    if (thumbSources.length === fullSources.length) {
      Promise.all(
        thumbSources.map((src) => fetchMediaAsset(src, { isThumb: true, highPriority: true }))
      ).then((thumbRes) => {
        if (token !== renderToken || fullFinished) return;
        if (thumbRes.every((r) => r.ok)) {
          hideStageLoader();
          applySpreadImages(album, item, thumbRes.map((r) => r.url), true);
          requestAnimationFrame(() => {
            if (token === renderToken && !fullFinished) {
              stageSpreadEl.classList.remove('is-loading');
            }
          });
          markVisualReady(true);
        }
      });
    }
  }

  // 3. Основная загрузка полного 2560px JPEG (с отменой при следующем клике)
  Promise.all(
    fullSources.map((src) => fetchMediaAsset(src, { isThumb: false, highPriority: true }))
  ).then((results) => {
    if (token !== renderToken) {
      markVisualReady(false);
      return;
    }

    fullFinished = true;
    hideStageLoader();

    const failed = results.find((r) => !r.ok);
    if (failed) {
      if (failed.aborted) {
        markVisualReady(false);
        return;
      }
      // Если LQIP уже показан, не ломаем экран ошибкой; иначе показываем сообщение
      if (!visualResolved) {
        stageSpreadEl.hidden = true;
        stageSpreadEl.classList.remove('is-loading');
        errorEl.hidden = false;
        errorEl.textContent = `Не удалось загрузить файл: ${failed.src}`;
        markVisualReady(false);
      }
      return;
    }

    const fullUrls = results.map((r) => r.url);
    applySpreadImages(album, item, fullUrls, false);
    requestAnimationFrame(() => {
      if (token === renderToken) {
        stageSpreadEl.classList.remove('is-loading');
      }
    });
    markVisualReady(true);
    schedulePreloads(Boolean(options.deepPreload));
  });

  currentVisualReadyPromise = visualReadyPromise;
  return visualReadyPromise;
}

/* Переход к другому альбому: «Название альбома - 1/5» -> сжатие в курсор */
function transitionToAlbum(targetAlbumIndex, targetPhotoIndex) {
  if (bootPhase !== 'ready' || isTransitioning) return;

  bootPhase = 'album-out';
  isTransitioning = true;
  stopCatchup();
  clearTimeout(returnTimer);
  returnTimer = null;
  hideStageLoader();

  // Начинаем качать целевой слайд (превью + полный JPEG) заранее, пока уходит старый
  const targetSlide = ALBUMS[targetAlbumIndex] && ALBUMS[targetAlbumIndex].photos[targetPhotoIndex];
  if (targetSlide) {
    getSlideThumbSources(targetSlide).forEach((s) => fetchMediaAsset(s, { isThumb: true, highPriority: true }));
    getSlideFullSources(targetSlide).forEach((s) => fetchMediaAsset(s, { isThumb: false, highPriority: true }));
  }

  document.body.classList.add('is-album-out');
  cursorMotionEl.classList.add('is-away');

  setTimeout(() => {
    currentAlbumIndex = targetAlbumIndex;
    currentPhotoIndex = targetPhotoIndex;

    document.body.classList.remove('is-album-out');
    document.body.classList.add('is-hero');
    render({ deepPreload: true });

    const center = getStageCenter();
    setCursorPosition(center.x, center.y);
    setCursorScale(1);
    cursorEl.classList.add('is-visible');

    void cursorMotionEl.offsetWidth;
    requestAnimationFrame(() => {
      bootPhase = 'hero';
      cursorMotionEl.classList.remove('is-away', 'is-suppressed');
      setTimeout(() => {
        startHeroMorph(ALBUM_MORPH_DURATION_MS);
      }, ALBUM_HERO_HOLD_MS);
    });
  }, 340);
}

function step(delta) {
  if (bootPhase !== 'ready' || isGalleryOpen || isInfoOpen || isTransitioning || !ALBUMS.length) return;

  const album = ALBUMS[currentAlbumIndex];
  if (!album) return;

  hasNavigatedMobile = true;
  const nextPhoto = currentPhotoIndex + delta;

  if (nextPhoto >= 0 && nextPhoto < album.photos.length) {
    currentPhotoIndex = nextPhoto;
    render();
    return;
  }

  const nextAlbum = currentAlbumIndex + (delta > 0 ? 1 : -1);

  if (nextAlbum >= 0 && nextAlbum < ALBUMS.length) {
    const targetPhoto = delta > 0 ? 0 : ALBUMS[nextAlbum].photos.length - 1;
    transitionToAlbum(nextAlbum, targetPhoto);
    return;
  }

  if (LOOP_ALBUMS) {
    if (ALBUMS.length > 1) {
      const wrappedAlbum = delta > 0 ? 0 : ALBUMS.length - 1;
      const wrappedPhoto = delta > 0 ? 0 : ALBUMS[wrappedAlbum].photos.length - 1;
      transitionToAlbum(wrappedAlbum, wrappedPhoto);
    } else if (album.photos.length > 1) {
      const wrappedPhoto = delta > 0 ? 0 : album.photos.length - 1;
      transitionToAlbum(0, wrappedPhoto);
    }
  }
}

/* Ленивая сборка каталога с точными aspect-ratio и переиспользованием кэша превью */
function buildGallery() {
  if (isGalleryBuilt || !ALBUMS.length) return;
  isGalleryBuilt = true;

  galleryGrid.innerHTML = '';
  const fragment = document.createDocumentFragment();

  ALBUMS.forEach((album, albumIndex) => {
    album.photos.forEach((photo, photoIndex) => {
      const isDiptych = photo.type === 'diptych' && Boolean(photo.src2);
      const parts = isDiptych
        ? [
            { src: photo.thumb || photo.src, w: photo.w, h: photo.h, side: 'left' },
            { src: photo.thumb2 || photo.src2, w: photo.w2, h: photo.h2, side: 'right' }
          ]
        : [{ src: photo.thumb || photo.src, w: photo.w, h: photo.h, side: '' }];

      const spreadKey = isDiptych ? `${albumIndex}-${photoIndex}` : '';

      parts.forEach((part) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'gallery-thumb';
        btn.setAttribute('aria-label', getSlideLabel(albumIndex, photoIndex));
        if (spreadKey) btn.dataset.spread = spreadKey;

        const frame = document.createElement('span');
        frame.className = 'gallery-thumb-frame';
        if (part.w > 0 && part.h > 0) {
          frame.style.aspectRatio = `${part.w} / ${part.h}`;
        }

        const img = document.createElement('img');
        const cached = getCachedAssetUrl(part.src, true);
        img.src = cached || part.src;
        img.alt = album.title
          ? `${album.title}${part.side ? ` (${part.side})` : ''}`
          : `Photograph ${photoIndex + 1}`;
        img.decoding = 'async';

        frame.appendChild(img);
        btn.appendChild(frame);

        btn.addEventListener('mouseenter', () => {
          cursorOverrideText = getSlideLabel(albumIndex, photoIndex);
          updateCursorLabel();
          if (spreadKey) {
            galleryGrid.querySelectorAll(`[data-spread="${spreadKey}"]`).forEach((el) => {
              el.classList.add('is-pair-hover');
            });
          }
        });

        btn.addEventListener('mouseleave', () => {
          cursorOverrideText = null;
          updateCursorLabel();
          if (spreadKey) {
            galleryGrid.querySelectorAll(`[data-spread="${spreadKey}"]`).forEach((el) => {
              el.classList.remove('is-pair-hover');
            });
          }
        });

        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          hasNavigatedMobile = true;
          closeGallery(albumIndex, photoIndex);
        });

        fragment.appendChild(btn);
      });
    });
  });

  galleryGrid.appendChild(fragment);
}

function resetInfoImmediate() {
  infoOverlay.classList.remove('is-open');
  infoOverlay.hidden = true;
  document.body.classList.remove('is-info-open');
  isInfoOpen = false;
  cachedInfoRect = null;
  triggerNavAnim(infoToggle, 'close');
}

function resetGalleryImmediate() {
  galleryOverlay.classList.remove('is-open');
  galleryOverlay.hidden = true;
  document.body.classList.remove('is-gallery-open', 'is-stage-fading');
  isGalleryOpen = false;
  cursorOverrideText = null;
  triggerNavAnim(galleryToggle, 'close');
}

function openGallery() {
  if (bootPhase !== 'ready' || isTransitioning || isGalleryOpen) return;
  if (isInfoOpen) resetInfoImmediate();

  // Освобождаем канал от фоновых 2560px фото, чтобы превью каталога догрузились первыми
  abortBackgroundFullLoads();
  buildGallery();

  isGalleryOpen = true;
  cursorOverrideText = null;
  updateNavButtons();
  triggerNavAnim(galleryToggle, 'open');

  document.body.classList.add('is-gallery-open');
  galleryOverlay.hidden = false;
  void galleryOverlay.offsetWidth;
  requestAnimationFrame(() => {
    galleryOverlay.classList.add('is-open');
  });

  updateCursorLabel();
}

function closeGallery(targetAlbumIndex, targetPhotoIndex) {
  if (bootPhase !== 'ready' || isTransitioning || !isGalleryOpen) return;
  isTransitioning = true;

  const isSelectingPhoto = typeof targetAlbumIndex === 'number' && typeof targetPhotoIndex === 'number';
  isGalleryOpen = false;
  cursorOverrideText = null;
  updateNavButtons();
  triggerNavAnim(galleryToggle, 'close');

  galleryOverlay.classList.remove('is-open');

  if (!isSelectingPhoto) {
    document.body.classList.remove('is-gallery-open');
    updateCursorLabel();

    setTimeout(() => {
      galleryOverlay.hidden = true;
      isTransitioning = false;
      updateCursorLabel();
      schedulePreloads(false);
    }, 420);
    return;
  }

  // Начинаем качать выбранный кадр сразу, пока закрывается сетка Catalog
  const chosenSlide = ALBUMS[targetAlbumIndex] && ALBUMS[targetAlbumIndex].photos[targetPhotoIndex];
  if (chosenSlide) {
    getSlideThumbSources(chosenSlide).forEach((s) => fetchMediaAsset(s, { isThumb: true, highPriority: true }));
    getSlideFullSources(chosenSlide).forEach((s) => fetchMediaAsset(s, { isThumb: false, highPriority: true }));
  }

  document.body.classList.add('is-stage-fading');

  setTimeout(() => {
    galleryOverlay.hidden = true;

    stageSpreadEl.classList.remove('is-flowing');
    stageSpreadEl.classList.add('is-flow-prep');
    document.body.classList.remove('is-gallery-open', 'is-stage-fading');

    currentAlbumIndex = targetAlbumIndex;
    currentPhotoIndex = targetPhotoIndex;

    const myToken = renderToken + 1;
    const readyTask = render({ suppressLoadingClass: true });

    // Ждём визуальную готовность (LQIP или полный кадр), но не дольше 650мс, чтобы интерфейс не мог зависнуть
    Promise.race([
      readyTask,
      new Promise((resolve) => setTimeout(() => resolve('timeout'), 650))
    ]).then((status) => {
      if (myToken !== renderToken) {
        stageSpreadEl.classList.remove('is-flow-prep');
        isTransitioning = false;
        return;
      }

      if (status === false) {
        stageSpreadEl.classList.remove('is-flow-prep');
        isTransitioning = false;
        updateCursorLabel();
        return;
      }

      if (status === 'timeout') {
        // Нет даже превью на мёртвой сети: снимаем блок управления, кадр проявится по мере загрузки
        stageSpreadEl.classList.remove('is-flow-prep');
        stageSpreadEl.classList.add('is-loading');
        isTransitioning = false;
        updateCursorLabel();
        return;
      }

      void stageSpreadEl.offsetWidth;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          stageSpreadEl.classList.remove('is-flow-prep');
          stageSpreadEl.classList.add('is-flowing');

          setTimeout(() => {
            stageSpreadEl.classList.remove('is-flowing');
            isTransitioning = false;
            updateCursorLabel();
          }, 1500);
        });
      });
    });
  }, 340);
}

function openInfo() {
  if (bootPhase !== 'ready' || isTransitioning || isInfoOpen) return;
  if (isGalleryOpen) resetGalleryImmediate();

  isInfoOpen = true;
  cursorOverrideText = null;
  updateNavButtons();
  triggerNavAnim(infoToggle, 'open');

  document.body.classList.add('is-info-open');
  infoOverlay.hidden = false;
  void infoOverlay.offsetWidth;
  infoOverlay.classList.add('is-open');

  requestAnimationFrame(() => {
    refreshLayoutCache();
    updateCursorLabel();
  });
}

function closeInfo() {
  if (bootPhase !== 'ready' || isTransitioning || !isInfoOpen) return;
  isTransitioning = true;

  infoOverlay.classList.remove('is-open');
  document.body.classList.remove('is-info-open');
  isInfoOpen = false;
  cachedInfoRect = null;
  updateNavButtons();
  triggerNavAnim(infoToggle, 'close');

  setTimeout(() => {
    infoOverlay.hidden = true;
    isTransitioning = false;
    updateCursorLabel();
  }, 460);
}

/* Фаза 2: «Название альбома - 1/5» (24px) стоит в центре фото-зоны */
function enterHeroPhase() {
  if (bootPhase !== 'intro') return;
  bootPhase = 'hero';

  document.body.classList.remove('is-intro');
  document.body.classList.add('is-hero');

  updateCursorLabel();
  const center = getStageCenter();
  setCursorPosition(center.x, center.y);
  setCursorScale(1);
  cursorMotionEl.classList.remove('is-away', 'is-suppressed');
  cursorEl.classList.add('is-visible');

  setTimeout(() => {
    startHeroMorph(MORPH_DURATION_MS);
  }, HERO_HOLD_MS);
}

/* Фаза 3: Заголовок плавно сжимается до 16px и становится курсором */
function startHeroMorph(durationMs = MORPH_DURATION_MS) {
  if (bootPhase !== 'hero') return;
  bootPhase = 'morphing';

  let flyingToPointer = !isTouchOnly && hasPointer && isPointerInside;
  let flightStartX = cursorX;
  let flightStartY = cursorY;
  let flightStartRaw = 0;

  let photoRevealed = false;
  const revealPhoto = () => {
    if (photoRevealed) return;
    photoRevealed = true;
    requestAnimationFrame(() => {
      document.body.classList.remove('is-hero');
    });
  };

  setTimeout(() => {
    Promise.race([
      currentVisualReadyPromise,
      new Promise((resolve) => setTimeout(resolve, 750))
    ]).then(revealPhoto);
  }, PHOTO_REVEAL_DELAY_MS);

  const startTime = performance.now();

  function tick(now) {
    const raw = Math.min(1, (now - startTime) / durationMs);
    const tScale = easeMorph(raw);

    const scale = 1 + (NORMAL_CURSOR_SCALE - 1) * tScale;
    setCursorScale(scale);

    if (!flyingToPointer && !isTouchOnly && hasPointer && isPointerInside) {
      flyingToPointer = true;
      flightStartX = cursorX;
      flightStartY = cursorY;
      flightStartRaw = raw;
    }

    if (flyingToPointer && isPointerInside) {
      const span = Math.max(0.25, 1 - flightStartRaw);
      const flightRaw = Math.min(1, (raw - flightStartRaw) / span);
      const tPos = easeMorph(flightRaw);
      const x = flightStartX + (pointerX - flightStartX) * tPos;
      const y = flightStartY + (pointerY - flightStartY) * tPos;
      setCursorPosition(x, y);
    } else if (!flyingToPointer) {
      const center = getStageCenter();
      setCursorPosition(center.x, center.y);
    }

    if (raw < 1) {
      requestAnimationFrame(tick);
      return;
    }

    setCursorScale(NORMAL_CURSOR_SCALE);
    revealPhoto();
    bootPhase = 'ready';
    isTransitioning = false;
    refreshLayoutCache();
    updateCursorLabel();
    updateMobileCaption();

    if (stageSpreadEl.classList.contains('is-loading') && stageLoaderEl) {
      stageLoaderEl.hidden = false;
    }

    if (isTouchOnly) {
      setTimeout(() => {
        cursorMotionEl.classList.add('is-away');
      }, 240);
      return;
    }

    if (hasPointer && isPointerInside) {
      const dist = Math.hypot(pointerX - cursorX, pointerY - cursorY);
      if (dist > 2) {
        startCatchup(240);
      } else {
        setCursorPosition(pointerX, pointerY);
        syncCursorSuppression();
      }
    } else if (hasLeftWindow) {
      cursorMotionEl.classList.add('is-away');
    } else {
      needsFirstCatchup = true;
    }
  }

  requestAnimationFrame(tick);
}

/* Фаза 1: Заставка (синхронизирована с photos.json, чтобы не было пустого заголовка) */
function triggerIntroExit() {
  if (introExitScheduled) return;
  introExitScheduled = true;

  if (!introEl) {
    enterHeroPhase();
    return;
  }

  introEl.classList.add('is-leaving');
  enterHeroPhase();

  introEl.addEventListener('transitionend', (e) => {
    if (e.target === introEl && e.propertyName === 'transform') {
      introEl.hidden = true;
    }
  });

  setTimeout(() => {
    introEl.hidden = true;
    if (bootPhase === 'intro') enterHeroPhase();
  }, 600);
}

function runIntro() {
  if (!introEl) {
    enterHeroPhase();
    return;
  }

  setTimeout(() => {
    if (introNameEl) introNameEl.classList.add('is-in');
  }, INTRO_NAME_DELAY);

  setTimeout(() => {
    if (introRoleEl) introRoleEl.classList.add('is-in');
  }, INTRO_ROLE_DELAY);

  const minExitAt = INTRO_ROLE_DELAY + INTRO_WORD_ANIM_MS + INTRO_HOLD_AFTER_TEXT;

  setTimeout(() => {
    introMinElapsed = true;
    if (photosLoaded) {
      triggerIntroExit();
    } else {
      setTimeout(triggerIntroExit, INTRO_MAX_JSON_WAIT_MS);
    }
  }, minExitAt);
}

function normalizeInfoUrl(raw) {
  const s = String(raw || '').trim();
  if (!s || /^javascript:/i.test(s)) return '';
  if (/^(https?:|mailto:|tel:)/i.test(s)) return s;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return `mailto:${s}`;
  return `https://${s}`;
}

function renderInfoPanel(info) {
  if (!infoPanel || !info || typeof info !== 'object') return;

  const frag = document.createDocumentFragment();
  const bio = typeof info.bio === 'string' ? info.bio.trim() : '';
  const contactLabel = typeof info.contactLabel === 'string' ? info.contactLabel.trim() : '';
  const profilesLabel = typeof info.profilesLabel === 'string' ? info.profilesLabel.trim() : '';
  const inquiriesLabel = typeof info.inquiriesLabel === 'string' ? info.inquiriesLabel.trim() : '';
  const inquiriesText = typeof info.inquiriesText === 'string' ? info.inquiriesText.trim() : '';
  const copyrightName = typeof info.copyrightName === 'string' ? info.copyrightName.trim() : '';

  const parseLinks = (arr) =>
    (Array.isArray(arr) ? arr : [])
      .map((item) => ({
        label: item && typeof item.label === 'string' ? item.label.trim() : '',
        url: item ? normalizeInfoUrl(item.url) : ''
      }))
      .filter((item) => item.label && item.url);

  const contacts = parseLinks(info.contacts);
  const profiles = parseLinks(info.profiles);

  if (bio) {
    const p = document.createElement('p');
    p.className = 'info-bio';
    p.style.whiteSpace = 'pre-line';
    p.textContent = bio;
    frag.appendChild(p);
  }

  if (contacts.length || profiles.length) {
    const grid = document.createElement('div');
    grid.className = 'info-grid';

    const appendColumn = (heading, items) => {
      if (!items.length) return;
      const block = document.createElement('div');
      block.className = 'info-block';
      if (heading) {
        const lbl = document.createElement('div');
        lbl.className = 'info-label';
        lbl.textContent = heading;
        block.appendChild(lbl);
      }
      items.forEach((it) => {
        const p = document.createElement('p');
        const a = document.createElement('a');
        a.href = it.url;
        a.textContent = it.label;
        if (/^https?:/i.test(it.url)) {
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        }
        p.appendChild(a);
        block.appendChild(p);
      });
      grid.appendChild(block);
    };

    appendColumn(contactLabel, contacts);
    appendColumn(profilesLabel, profiles);
    frag.appendChild(grid);
  }

  if (inquiriesText) {
    const block = document.createElement('div');
    block.className = 'info-block';
    if (inquiriesLabel) {
      const lbl = document.createElement('div');
      lbl.className = 'info-label';
      lbl.textContent = inquiriesLabel;
      block.appendChild(lbl);
    }
    const p = document.createElement('p');
    p.style.whiteSpace = 'pre-line';
    p.textContent = inquiriesText;
    block.appendChild(p);
    frag.appendChild(block);
  }

  if (copyrightName) {
    const copy = document.createElement('div');
    copy.className = 'info-copy';
    copy.textContent = `© ${new Date().getFullYear()} ${copyrightName}`;
    frag.appendChild(copy);
  }

  if (frag.childNodes.length) {
    infoPanel.innerHTML = '';
    infoPanel.appendChild(frag);
    if (isInfoOpen) refreshLayoutCache();
  }
}

function applyLoadedPortfolioData(data, isBackgroundUpdate = false) {
  const nextAlbums = normalizePortfolioData(data);
  if (data && !Array.isArray(data) && data.info) {
    renderInfoPanel(data.info);
  }

  if (isBackgroundUpdate) {
    if (!nextAlbums.length) return;
    ALBUMS = nextAlbums;
    allThumbsQueued = false;
    if (currentAlbumIndex >= ALBUMS.length) currentAlbumIndex = 0;
    if (currentPhotoIndex >= ALBUMS[currentAlbumIndex].photos.length) currentPhotoIndex = 0;
    isGalleryBuilt = false;
    if (isGalleryOpen) buildGallery();
    render({ deepPreload: false });
    return;
  }

  ALBUMS = nextAlbums;
  loadErrorMsg = '';
}

async function loadPhotos() {
  try {
    const res = await fetch('photos.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    applyLoadedPortfolioData(data, false);
  } catch (_) {
    if (IS_FILE_PROTOCOL) {
      applyLoadedPortfolioData(FALLBACK_DATA, false);
    } else {
      ALBUMS = [];
      loadErrorMsg = 'Не удалось загрузить photos.json. Проверь соединение и обнови страницу.';
    }
  } finally {
    photosLoaded = true;
  }

  const pos = parsePositionFromHash(window.location.hash);
  currentAlbumIndex = pos.albumIndex;
  currentPhotoIndex = pos.photoIndex;
  updateNavButtons();
  render({ deepPreload: true });

  if (introMinElapsed && !introExitScheduled) {
    triggerIntroExit();
  }
}

window.addEventListener('hashchange', () => {
  if (!ALBUMS.length) return;
  const pos = parsePositionFromHash(window.location.hash);
  if (pos.albumIndex === currentAlbumIndex && pos.photoIndex === currentPhotoIndex) return;

  if (isGalleryOpen) resetGalleryImmediate();
  if (isInfoOpen) resetInfoImmediate();
  updateNavButtons();

  if (bootPhase === 'ready' && !isTransitioning && pos.albumIndex !== currentAlbumIndex) {
    transitionToAlbum(pos.albumIndex, pos.photoIndex);
  } else {
    currentAlbumIndex = pos.albumIndex;
    currentPhotoIndex = pos.photoIndex;
    render();
  }
});

function handlePointerLeave() {
  isPointerInside = false;
  stopCatchup();
  if (pointerRaf) {
    cancelAnimationFrame(pointerRaf);
    pointerRaf = 0;
  }
  clearTimeout(returnTimer);
  returnTimer = null;

  if (bootPhase === 'ready' && !isTouchOnly) {
    hasLeftWindow = true;
    needsFirstCatchup = false;
    cursorMotionEl.classList.add('is-away');
  } else if (bootPhase === 'hero' || bootPhase === 'morphing' || bootPhase === 'album-out') {
    hasLeftWindow = true;
  }
}

function flushPointerFrame() {
  pointerRaf = 0;
  if (!isPointerInside || bootPhase !== 'ready' || catchupActive) return;
  setCursorPosition(pointerX, pointerY);
  syncCursorSuppression();
}

document.addEventListener('mousemove', (e) => {
  if (isTouchOnly) return;

  pointerX = e.clientX;
  pointerY = e.clientY;
  hasPointer = true;

  if (!isPointerInside) {
    isPointerInside = true;

    if (bootPhase === 'ready') {
      cursorEl.classList.add('is-visible');

      if (hasLeftWindow) {
        setCursorPosition(pointerX, pointerY);
        cursorMotionEl.classList.add('is-away');
        clearTimeout(returnTimer);
        returnTimer = setTimeout(() => {
          if (isPointerInside && bootPhase === 'ready') {
            hasLeftWindow = false;
            setCursorPosition(pointerX, pointerY);
            cursorMotionEl.classList.remove('is-away');
            syncCursorSuppression();
          }
        }, CURSOR_RETURN_DELAY);
        return;
      }

      if (needsFirstCatchup) {
        needsFirstCatchup = false;
        cursorMotionEl.classList.remove('is-away');
        startCatchup(280);
        return;
      }

      cursorMotionEl.classList.remove('is-away');
    }
  }

  if (bootPhase === 'ready') {
    if (needsFirstCatchup) {
      needsFirstCatchup = false;
      startCatchup(280);
    } else if (!catchupActive && !pointerRaf) {
      pointerRaf = requestAnimationFrame(flushPointerFrame);
    }
  }
}, { passive: true });

document.documentElement.addEventListener('mouseleave', handlePointerLeave);
window.addEventListener('blur', handlePointerLeave);

window.addEventListener('resize', () => {
  if (bootPhase === 'hero' || (bootPhase === 'ready' && needsFirstCatchup)) {
    const center = getStageCenter();
    setCursorPosition(center.x, center.y);
  } else if (bootPhase === 'ready') {
    refreshLayoutCache();
    syncCursorSuppression();
  }
}, { passive: true });

galleryToggle.addEventListener('click', () => {
  if (isGalleryOpen) closeGallery();
  else openGallery();
});

infoToggle.addEventListener('click', () => {
  if (isInfoOpen) closeInfo();
  else openInfo();
});

galleryOverlay.addEventListener('click', (e) => {
  if (!e.target.closest('.gallery-thumb')) closeGallery();
});

infoOverlay.addEventListener('click', (e) => {
  if (e.target === infoOverlay) closeInfo();
});

zonePrev.addEventListener('click', () => step(-1));
zoneNext.addEventListener('click', () => step(1));

document.addEventListener('keydown', (e) => {
  if (bootPhase !== 'ready' || isTransitioning) return;

  if (e.key === 'Escape') {
    if (isGalleryOpen) closeGallery();
    else if (isInfoOpen) closeInfo();
    return;
  }

  if (isGalleryOpen || isInfoOpen) return;

  if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ') {
    e.preventDefault();
    step(1);
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
    e.preventDefault();
    step(-1);
  }
});

window.addEventListener('wheel', (e) => {
  if (bootPhase !== 'ready' || isGalleryOpen || isInfoOpen || isTransitioning) return;

  const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
  if (Math.abs(delta) < 15) return;

  clearTimeout(wheelReleaseTimer);
  wheelReleaseTimer = setTimeout(() => {
    wheelLocked = false;
  }, 140);

  if (wheelLocked) return;
  wheelLocked = true;
  step(delta > 0 ? 1 : -1);
}, { passive: true });

stageEl.addEventListener('touchstart', (e) => {
  touchStartX = e.changedTouches[0].clientX;
  touchStartY = e.changedTouches[0].clientY;
}, { passive: true });

stageEl.addEventListener('touchend', (e) => {
  if (bootPhase !== 'ready' || isGalleryOpen || isInfoOpen || isTransitioning) return;
  const dx = e.changedTouches[0].clientX - touchStartX;
  const dy = e.changedTouches[0].clientY - touchStartY;
  const primary = Math.abs(dx) >= Math.abs(dy) ? dx : dy;

  if (Math.abs(primary) > 40) {
    step(primary < 0 ? 1 : -1);
  }
}, { passive: true });

loadPhotos();
runIntro();
