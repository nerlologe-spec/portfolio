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

/* Тайминги (мс) и лимиты */
const LOOP_ALBUMS = true;
const INTRO_NAME_DELAY = 180;
const INTRO_ROLE_DELAY = 680;
const INTRO_WORD_ANIM_MS = 720;
const INTRO_HOLD_AFTER_TEXT = 1300;
const INTRO_MAX_JSON_WAIT_MS = 1800;
const HERO_HOLD_MS = 950;
const ALBUM_HERO_HOLD_MS = 750;
const MORPH_DURATION_MS = 1050;
const ALBUM_MORPH_DURATION_MS = 920;
const PHOTO_REVEAL_DELAY_MS = 220;
const CURSOR_RETURN_DELAY = 350;
const LOADER_DELAY_MS = 220;
const FULL_LOAD_DEBOUNCE_MS = 140;
const IMAGE_TIMEOUT_MS = 25000;
const BG_THUMB_CONCURRENCY = 2;
const BG_FULL_CONCURRENCY = 1;
const NORMAL_CURSOR_SCALE = 16 / 24;

const IS_FILE_PROTOCOL = window.location.protocol === 'file:';

let ALBUMS = []; // [{ id, slug, title, photos: [{ type, src, thumb, w, h, src2, thumb2, w2, h2, scale, gap }] }]

const introEl = document.getElementById('intro');
const introNameEl = document.getElementById('intro-name');
const introRoleEl = document.getElementById('intro-role');
const stageEl = document.getElementById('stage');
const stageFrameEl = document.getElementById('stage-frame');
const stageSpreadEl = document.getElementById('stage-spread');
const stageLoaderEl = document.getElementById('stage-loader');
const heroLocationEl = document.getElementById('hero-location');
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
let fullLoadDelayTimer = null;

/* Простой трекер загруженных изображений и фоновой предзагрузки (дисковый кэш держит sw.js) */
const loadedUrls = new Set();
const inflightLoads = new Map();
const thumbQueue = [];
const thumbQueuedSet = new Set();
const fullQueue = [];
const fullQueuedSet = new Set();
let activeBgThumbs = 0;
let activeBgFulls = 0;
let activeHighCount = 0;
let allThumbsQueued = false;

/* Кэш геометрии: ноль DOM-чтений внутри mousemove */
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

if ('serviceWorker' in navigator && !IS_FILE_PROTOCOL) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

function formatNum(n) {
  return String(n);
}

function clampScale(value) {
  const num = Number(value);
  return Number.isFinite(num) ? Math.min(100, Math.max(35, Math.round(num))) : 100;
}

function clampGap(value) {
  const num = Number(value);
  return Number.isFinite(num) ? Math.min(80, Math.max(0, Math.round(num))) : 24;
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
      const location = typeof alb.location === 'string' ? alb.location.trim() : '';
      const baseSlug = slugify(alb.slug || title, `album-${idx + 1}`);
      let slug = baseSlug;
      let suffix = 2;
      while (usedSlugs.has(slug)) slug = `${baseSlug}-${suffix++}`;
      usedSlugs.add(slug);

      return {
        id: typeof alb.id === 'string' && alb.id ? alb.id : `album-${idx + 1}`,
        slug,
        title,
        location,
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
  if (!stageFrameEl) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const rect = stageFrameEl.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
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
  const bySlug = ALBUMS.findIndex((a) => a.slug === slugParts[0].toLowerCase());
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
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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

/* ===== Загрузка изображений и фоновые очереди ===== */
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

function loadImage(src, highPriority = false) {
  if (!src) return Promise.resolve({ ok: false, src: '' });
  if (loadedUrls.has(src)) return Promise.resolve({ ok: true, src });
  if (inflightLoads.has(src)) return inflightLoads.get(src);

  if (highPriority) activeHighCount++;

  const promise = new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    try {
      img.fetchPriority = highPriority ? 'high' : 'low';
    } catch (_) {}

    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      inflightLoads.delete(src);
      if (ok) loadedUrls.add(src);
      if (highPriority) activeHighCount = Math.max(0, activeHighCount - 1);
      resolve({ ok, src });
      drainQueues();
    };

    const timer = setTimeout(() => finish(false), IMAGE_TIMEOUT_MS);

    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(() => finish(true)).catch(() => finish(true));
      } else {
        finish(true);
      }
    };

    img.onerror = () => finish(false);
    img.src = src;
  });

  inflightLoads.set(src, promise);
  return promise;
}

function enqueueThumb(src) {
  if (!src || loadedUrls.has(src) || inflightLoads.has(src) || thumbQueuedSet.has(src)) return;
  thumbQueuedSet.add(src);
  thumbQueue.push(src);
}

function enqueueFull(src) {
  if (!src || loadedUrls.has(src) || inflightLoads.has(src) || fullQueuedSet.has(src)) return;
  fullQueuedSet.add(src);
  fullQueue.push(src);
}

function drainQueues() {
  if (isGalleryOpen) return;

  while (activeBgThumbs < BG_THUMB_CONCURRENCY && thumbQueue.length > 0) {
    const src = thumbQueue.shift();
    thumbQueuedSet.delete(src);
    if (loadedUrls.has(src) || inflightLoads.has(src)) continue;

    activeBgThumbs++;
    loadImage(src, false).finally(() => {
      activeBgThumbs = Math.max(0, activeBgThumbs - 1);
      drainQueues();
    });
  }

  if (activeHighCount > 0 || thumbQueue.length > 0 || activeBgThumbs > 0) return;

  while (activeBgFulls < BG_FULL_CONCURRENCY && fullQueue.length > 0) {
    const src = fullQueue.shift();
    fullQueuedSet.delete(src);
    if (loadedUrls.has(src) || inflightLoads.has(src)) continue;

    activeBgFulls++;
    loadImage(src, false).finally(() => {
      activeBgFulls = Math.max(0, activeBgFulls - 1);
      drainQueues();
    });
  }
}

function queueAllThumbsOnce() {
  if (allThumbsQueued || !ALBUMS.length) return;
  allThumbsQueued = true;

  for (let i = 0; i < ALBUMS.length; i++) {
    const album = ALBUMS[(currentAlbumIndex + i) % ALBUMS.length];
    album.photos.forEach((slide) => {
      getSlideThumbSources(slide).forEach(enqueueThumb);
    });
  }
}

function schedulePreloads() {
  const album = ALBUMS[currentAlbumIndex];
  if (!album) return;

  queueAllThumbsOnce();

  // Предзагружаем только ближайший следующий и предыдущий кадр
  if (currentPhotoIndex + 1 < album.photos.length) {
    getSlideFullSources(album.photos[currentPhotoIndex + 1]).forEach(enqueueFull);
  } else if (currentAlbumIndex + 1 < ALBUMS.length) {
    getSlideFullSources(ALBUMS[currentAlbumIndex + 1].photos[0]).forEach(enqueueFull);
  } else if (LOOP_ALBUMS && ALBUMS.length > 1) {
    getSlideFullSources(ALBUMS[0].photos[0]).forEach(enqueueFull);
  }

  if (currentPhotoIndex - 1 >= 0) {
    getSlideFullSources(album.photos[currentPhotoIndex - 1]).forEach(enqueueFull);
  } else if (currentAlbumIndex - 1 >= 0) {
    const prevAlb = ALBUMS[currentAlbumIndex - 1];
    getSlideFullSources(prevAlb.photos[prevAlb.photos.length - 1]).forEach(enqueueFull);
  } else if (LOOP_ALBUMS && ALBUMS.length > 1) {
    const lastAlb = ALBUMS[ALBUMS.length - 1];
    getSlideFullSources(lastAlb.photos[lastAlb.photos.length - 1]).forEach(enqueueFull);
  }

  drainQueues();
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

/* ===== Кэшированная геометрия и курсор ===== */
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
      const k = bootPhase === 'ready' ? 1 : NORMAL_CURSOR_SCALE;
      cachedCursorHalfW = (rect.width * k) / 2;
      cachedCursorHalfH = (rect.height * k) / 2;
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
    setCursorPosition(fromX + (pointerX - fromX) * t, fromY + (pointerY - fromY) * t);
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

/* ===== Отрисовка слайда: мгновенный LQIP + дебаунс полного JPEG ===== */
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
  if (photoEl.getAttribute('src') !== urls[0]) photoEl.src = urls[0];
  photoEl.alt = isDiptych ? `${altBase} (left)` : altBase;
  photoEl.classList.toggle('is-lqip', isLqip);

  if (isDiptych) {
    photoEl2.hidden = false;
    if (photoEl2.getAttribute('src') !== urls[1]) photoEl2.src = urls[1];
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
  clearTimeout(fullLoadDelayTimer);
  fullLoadDelayTimer = null;
  hideStageLoader();

  const album = ALBUMS[currentAlbumIndex];
  const item = album && album.photos[currentPhotoIndex];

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

  // 1. Полный JPEG уже загружен -> мгновенный показ без размытия
  if (fullSources.every((s) => loadedUrls.has(s))) {
    applySpreadImages(album, item, fullSources, false);
    stageSpreadEl.classList.remove('is-loading');
    schedulePreloads();
    currentVisualReadyPromise = Promise.resolve(true);
    return currentVisualReadyPromise;
  }

  errorEl.hidden = true;
  stageSpreadEl.hidden = false;

  let resolveVisual;
  const visualReadyPromise = new Promise((resolve) => {
    resolveVisual = resolve;
  });
  let visualResolved = false;
  const markVisualReady = (ok) => {
    if (visualResolved) return;
    visualResolved = true;
    resolveVisual(ok);
  };

  let fullFinished = false;
  const hasThumbs = thumbSources.length === fullSources.length;

  // 2. LQIP: если превью уже готово — показываем композицию за 0мс
  if (hasThumbs && thumbSources.every((s) => loadedUrls.has(s))) {
    applySpreadImages(album, item, thumbSources, true);
    stageSpreadEl.classList.remove('is-loading');
    markVisualReady(true);
  } else {
    if (!options.suppressLoadingClass) {
      stageSpreadEl.classList.add('is-loading');
    }
    scheduleStageLoader(token);

    if (hasThumbs) {
      Promise.all(thumbSources.map((s) => loadImage(s, true))).then((thumbRes) => {
        if (token !== renderToken || fullFinished) return;
        if (thumbRes.every((r) => r.ok)) {
          hideStageLoader();
          applySpreadImages(album, item, thumbSources, true);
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

// 3. Основной 2560px JPEG (дебаунс 140мс + до 2 повторов при обрыве сети)
  const startFullLoad = (attempt = 0) => {
    fullLoadDelayTimer = null;
    if (token !== renderToken) return;

    Promise.all(fullSources.map((s) => loadImage(s, true))).then((results) => {
      if (token !== renderToken) {
        markVisualReady(false);
        return;
      }

      const failed = results.find((r) => !r.ok);
      if (failed) {
        if (attempt < 2) {
          fullLoadDelayTimer = setTimeout(() => startFullLoad(attempt + 1), 2000);
          return;
        }

        fullFinished = true;
        hideStageLoader();
        if (!visualResolved) {
          stageSpreadEl.hidden = true;
          stageSpreadEl.classList.remove('is-loading');
          errorEl.hidden = false;
          errorEl.textContent = `Не удалось загрузить файл: ${failed.src}`;
          markVisualReady(false);
        } else {
          photoEl.classList.remove('is-lqip');
          photoEl2.classList.remove('is-lqip');
          schedulePreloads();
        }
        return;
      }

      fullFinished = true;
      hideStageLoader();
      applySpreadImages(album, item, fullSources, false);
      requestAnimationFrame(() => {
        if (token === renderToken) {
          stageSpreadEl.classList.remove('is-loading');
        }
      });
      markVisualReady(true);
      schedulePreloads();
    });
  };

  if (options.immediate) {
    startFullLoad(0);
  } else {
    fullLoadDelayTimer = setTimeout(() => startFullLoad(0), FULL_LOAD_DEBOUNCE_MS);
  }

  currentVisualReadyPromise = visualReadyPromise;
  return visualReadyPromise;
}

/* Переход к другому альбому */
function transitionToAlbum(targetAlbumIndex, targetPhotoIndex) {
  if (bootPhase !== 'ready' || isTransitioning) return;

  bootPhase = 'album-out';
  isTransitioning = true;
  stopCatchup();
  clearTimeout(returnTimer);
  returnTimer = null;
  clearTimeout(fullLoadDelayTimer);
  fullLoadDelayTimer = null;
  hideStageLoader();

  const targetSlide = ALBUMS[targetAlbumIndex] && ALBUMS[targetAlbumIndex].photos[targetPhotoIndex];
  if (targetSlide) {
    getSlideThumbSources(targetSlide).forEach((s) => loadImage(s, true));
    getSlideFullSources(targetSlide).forEach((s) => loadImage(s, true));
  }

  document.body.classList.add('is-album-out');
  cursorMotionEl.classList.add('is-away');

  setTimeout(() => {
    currentAlbumIndex = targetAlbumIndex;
    currentPhotoIndex = targetPhotoIndex;

    document.body.classList.remove('is-album-out');
    document.body.classList.add('is-hero');
    render({ immediate: true });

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

function showHeroLocation() {
  if (!heroLocationEl) return;
  const album = ALBUMS[currentAlbumIndex];
  const loc = album && album.location ? album.location : '';
  if (!loc) {
    heroLocationEl.classList.remove('is-visible');
    heroLocationEl.textContent = '';
    return;
  }
  heroLocationEl.textContent = loc;
  void heroLocationEl.offsetWidth;
  heroLocationEl.classList.add('is-visible');
}

function hideHeroLocation() {
  if (!heroLocationEl) return;
  heroLocationEl.classList.remove('is-visible');
}

function step(delta) {
  if (bootPhase !== 'ready' || isGalleryOpen || isInfoOpen || isTransitioning || !ALBUMS.length) return;

  const album = ALBUMS[currentAlbumIndex];
  if (!album) return;

  hasNavigatedMobile = true;
  const nextPhoto = currentPhotoIndex + delta;

  if (nextPhoto >= 0 && nextPhoto < album.photos.length) {
    currentPhotoIndex = nextPhoto;
    render({ immediate: false });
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

/* Ленивая сборка каталога с точными пропорциями и фиксацией загруженных превью */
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
            { src: photo.thumb || photo.src, fallback: photo.src, w: photo.w, h: photo.h, side: 'left' },
            { src: photo.thumb2 || photo.src2, fallback: photo.src2, w: photo.w2, h: photo.h2, side: 'right' }
          ]
        : [{ src: photo.thumb || photo.src, fallback: photo.src, w: photo.w, h: photo.h, side: '' }];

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
        img.src = part.src;
        img.alt = album.title
          ? `${album.title}${part.side ? ` (${part.side})` : ''}`
          : `Photograph ${photoIndex + 1}`;
        img.decoding = 'async';

        if (img.complete && img.naturalWidth > 0) {
          loadedUrls.add(part.src);
        } else {
          img.addEventListener('load', () => loadedUrls.add(part.src), { once: true });
        }

        img.addEventListener('error', () => {
          if (part.fallback && img.dataset.fallbackApplied !== '1' && part.src !== part.fallback) {
            img.dataset.fallbackApplied = '1';
            img.src = part.fallback;
          }
        });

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

  isGalleryOpen = true;
  cursorOverrideText = null;
  updateNavButtons();
  triggerNavAnim(galleryToggle, 'open');

  document.body.classList.add('is-gallery-open');
  galleryOverlay.hidden = false;
  buildGallery();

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
      schedulePreloads();
    }, 420);
    return;
  }

  const chosenSlide = ALBUMS[targetAlbumIndex] && ALBUMS[targetAlbumIndex].photos[targetPhotoIndex];
  if (chosenSlide) {
    getSlideThumbSources(chosenSlide).forEach((s) => loadImage(s, true));
    getSlideFullSources(chosenSlide).forEach((s) => loadImage(s, true));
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
    const readyTask = render({ immediate: true, suppressLoadingClass: true });

    // Предохранитель 650мс: интерфейс не зависнет даже при потере пакетов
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

/* Фаза 2: Заголовок альбома по центру */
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

/* Фаза 3: Сжатие заголовка в курсор */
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

    setCursorScale(1 + (NORMAL_CURSOR_SCALE - 1) * tScale);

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
      setCursorPosition(
        flightStartX + (pointerX - flightStartX) * tPos,
        flightStartY + (pointerY - flightStartY) * tPos
      );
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
      if (dist > 2) startCatchup(240);
      else {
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

/* Фаза 1: Заставка (синхронизирована с загрузкой photos.json) */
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

/* Подстановка данных Information из photos.json */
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

async function loadPhotos() {
  try {
    let data;
    if (window.__PHOTOS_REQ__) {
      data = await window.__PHOTOS_REQ__;
      if (data && data.__error) throw data.__error;
    } else {
      const res = await fetch('photos.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.json();
    }

    ALBUMS = normalizePortfolioData(data);
    if (data && !Array.isArray(data) && data.info) {
      renderInfoPanel(data.info);
    }
    loadErrorMsg = '';
  } catch (_) {
    if (IS_FILE_PROTOCOL) {
      ALBUMS = normalizePortfolioData(FALLBACK_DATA);
      loadErrorMsg = '';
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
  render({ immediate: true });
  queueAllThumbsOnce();
  drainQueues();

  if (introMinElapsed && !introExitScheduled) {
    triggerIntroExit();
  }
}

/* ===== События навигации и ввода ===== */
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
    render({ immediate: true });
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
