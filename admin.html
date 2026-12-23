const FALLBACK_DATA = {
  version: 2,
  albums: [
    {
      id: 'default',
      title: 'Selected',
      photos: [
        { src: 'images/01.jpg', title: '', scale: 100 },
        { src: 'images/02.jpg', title: '', scale: 100 },
        { src: 'images/03.jpg', title: '', scale: 100 }
      ]
    }
  ]
};

/* Ключевые тайминги (мс) и настройки */
const LOOP_ALBUMS = true;             // Бесконечная прокрутка по кругу с анимацией на стыках альбомов
const INTRO_NAME_DELAY = 180;
const INTRO_ROLE_DELAY = 680;
const INTRO_WORD_ANIM_MS = 720;
const INTRO_HOLD_AFTER_TEXT = 1300;   // Пауза после появления текста на заставке
const HERO_HOLD_MS = 950;             // Пауза заголовка альбома при первом входе
const ALBUM_HERO_HOLD_MS = 750;       // Пауза заголовка при переходе на новый альбом
const MORPH_DURATION_MS = 1050;       // Сжатие заголовка в курсор при входе
const ALBUM_MORPH_DURATION_MS = 920;  // Сжатие заголовка при смене альбома
const PHOTO_REVEAL_DELAY_MS = 220;    // Старт проявления фото после начала сжатия
const CURSOR_RETURN_DELAY = 350;      // Задержка при возврате мыши из-за пределов окна
const NORMAL_CURSOR_SCALE = 16 / 24;  // 16px из базовых 24px

let ALBUMS = []; // [{ id, title, photos: [{ src, title, scale }] }]

const introEl = document.getElementById('intro');
const introNameEl = document.getElementById('intro-name');
const introRoleEl = document.getElementById('intro-role');
const photoEl = document.getElementById('photo');
const errorEl = document.getElementById('photo-error');
const stageEl = document.getElementById('stage');
const stageFrameEl = document.getElementById('stage-frame');
const zonePrev = document.getElementById('zone-prev');
const zoneNext = document.getElementById('zone-next');
const galleryOverlay = document.getElementById('gallery-overlay');
const galleryGrid = document.getElementById('gallery-grid');
const infoOverlay = document.getElementById('info-overlay');
const infoPanel = document.getElementById('info-panel');
const bottomNav = document.getElementById('bottom-nav');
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
let isGalleryOpen = false;
let isInfoOpen = false;
let isTransitioning = false;
let cursorOverrideText = null;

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
let returnTimer = null;
let cursorSwapTimer = null;

let wheelLocked = false;
let wheelReleaseTimer = null;
let touchStartX = 0;
let touchStartY = 0;

document.getElementById('year').textContent = new Date().getFullYear();

function formatNum(n) {
  return String(n).padStart(2, '0');
}

function clampScale(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 100;
  return Math.min(100, Math.max(35, Math.round(num)));
}

function normalizePortfolioData(raw) {
  let rawAlbums = [];

  if (Array.isArray(raw)) {
    rawAlbums = [{ id: 'default', title: '', photos: raw }];
  } else if (raw && Array.isArray(raw.albums)) {
    rawAlbums = raw.albums;
  }

  return rawAlbums
    .map((alb, idx) => {
      const photos = (Array.isArray(alb.photos) ? alb.photos : [])
        .filter((p) => p && typeof p.src === 'string' && p.src.trim())
        .map((p) => ({
          src: p.src.trim(),
          title: typeof p.title === 'string' ? p.title.trim() : '',
          scale: clampScale(p.scale)
        }));
      return {
        id: typeof alb.id === 'string' && alb.id ? alb.id : `album-${idx + 1}`,
        title: typeof alb.title === 'string' ? alb.title.trim() : '',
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

function getInitialPosition() {
  const hash = window.location.hash;
  const pairMatch = hash.match(/^#(\d+)-(\d+)$/);
  if (pairMatch) {
    const a = parseInt(pairMatch[1], 10) - 1;
    const p = parseInt(pairMatch[2], 10) - 1;
    if (a >= 0 && a < ALBUMS.length && p >= 0 && p < ALBUMS[a].photos.length) {
      return { albumIndex: a, photoIndex: p };
    }
  }

  const singleMatch = hash.match(/^#(\d+)$/);
  if (singleMatch && ALBUMS.length > 0) {
    const p = parseInt(singleMatch[1], 10) - 1;
    if (p >= 0 && p < ALBUMS[0].photos.length) {
      return { albumIndex: 0, photoIndex: p };
    }
  }

  return { albumIndex: 0, photoIndex: 0 };
}

function syncHash() {
  if (window.location.protocol === 'file:' || !ALBUMS.length) return;
  try {
    const h = ALBUMS.length > 1
      ? `#${formatNum(currentAlbumIndex + 1)}-${formatNum(currentPhotoIndex + 1)}`
      : `#${formatNum(currentPhotoIndex + 1)}`;
    history.replaceState(null, '', h);
  } catch (_) {}
}

/* Текст рабочего курсора: строго без названия альбома */
function getCursorLabel(albumIndex, photoIndex) {
  const album = ALBUMS[albumIndex];
  if (!album) return '';
  const item = album.photos[photoIndex];
  if (!item) return '';

  const number = `${formatNum(photoIndex + 1)}/${formatNum(album.photos.length)}`;
  return item.title ? `${item.title} - ${number}` : number;
}

/* Крупный заголовок в центре: название альбома (проигрывается только на входе и стыке серий) */
function getAlbumHeroLabel(albumIndex, photoIndex) {
  const album = ALBUMS[albumIndex];
  if (album && album.title) return album.title;
  return getCursorLabel(albumIndex, photoIndex);
}

function cancelCursorSwap() {
  if (cursorSwapTimer) {
    clearTimeout(cursorSwapTimer);
    cursorSwapTimer = null;
  }
  cursorTextEl.style.opacity = '';
}

function swapCursorToPhotoLabel() {
  cancelCursorSwap();
  const targetLabel = getCursorLabel(currentAlbumIndex, currentPhotoIndex);
  if (cursorTextEl.textContent === targetLabel) {
    syncCursorSuppression();
    return;
  }

  cursorTextEl.style.opacity = '0';
  cursorSwapTimer = setTimeout(() => {
    cursorSwapTimer = null;
    if (bootPhase === 'ready') {
      updateCursorLabel();
    }
    cursorTextEl.style.opacity = '';
  }, 160);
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

  const rect = cursorScaleEl.getBoundingClientRect();
  const halfW = (rect.width || 110) / 2;
  const halfH = (rect.height || 18) / 2;

  const navRect = bottomNav.getBoundingClientRect();
  const hitsNav =
    cursorX + halfW >= navRect.left - 28 &&
    cursorX - halfW <= navRect.right + 28 &&
    cursorY + halfH >= navRect.top - 22 &&
    cursorY - halfH <= navRect.bottom + 22;

  let hitsInfo = false;
  if (isInfoOpen && !infoOverlay.hidden) {
    const infoRect = infoPanel.getBoundingClientRect();
    hitsInfo =
      cursorX + halfW >= infoRect.left - 14 &&
      cursorX - halfW <= infoRect.right + 14 &&
      cursorY + halfH >= infoRect.top - 14 &&
      cursorY - halfH <= infoRect.bottom + 14;
  }

  cursorMotionEl.classList.toggle('is-suppressed', hitsNav || hitsInfo);
}

function updateCursorLabel() {
  if (bootPhase !== 'ready') {
    cursorTextEl.textContent = getAlbumHeroLabel(currentAlbumIndex, currentPhotoIndex);
    return;
  }

  if (cursorOverrideText !== null) {
    cursorTextEl.textContent = cursorOverrideText;
  } else if (isGalleryOpen || isInfoOpen) {
    cursorTextEl.textContent = 'Close';
  } else {
    cursorTextEl.textContent = getCursorLabel(currentAlbumIndex, currentPhotoIndex);
  }
  syncCursorSuppression();
}

function preloadSrc(src) {
  if (!src) return;
  const img = new Image();
  img.src = src;
}

function preloadNeighbors() {
  const album = ALBUMS[currentAlbumIndex];
  if (!album) return;

  if (currentPhotoIndex + 1 < album.photos.length) {
    preloadSrc(album.photos[currentPhotoIndex + 1].src);
  } else if (currentAlbumIndex + 1 < ALBUMS.length) {
    preloadSrc(ALBUMS[currentAlbumIndex + 1].photos[0].src);
  } else if (LOOP_ALBUMS && ALBUMS.length > 0) {
    preloadSrc(ALBUMS[0].photos[0].src);
  }

  if (currentPhotoIndex - 1 >= 0) {
    preloadSrc(album.photos[currentPhotoIndex - 1].src);
  } else if (currentAlbumIndex - 1 >= 0) {
    const prevAlb = ALBUMS[currentAlbumIndex - 1];
    preloadSrc(prevAlb.photos[prevAlb.photos.length - 1].src);
  } else if (LOOP_ALBUMS && ALBUMS.length > 0) {
    const lastAlb = ALBUMS[ALBUMS.length - 1];
    preloadSrc(lastAlb.photos[lastAlb.photos.length - 1].src);
  }
}

function render() {
  const album = ALBUMS[currentAlbumIndex];
  const item = album && album.photos[currentPhotoIndex];

  if (!item) {
    photoEl.hidden = true;
    errorEl.hidden = false;
    errorEl.textContent = 'Нет загруженных фотографий.';
    updateCursorLabel();
    return;
  }

  const scale = clampScale(item.scale);

  errorEl.hidden = true;
  photoEl.hidden = false;
  photoEl.style.setProperty('--photo-scale', `${scale}%`);
  photoEl.src = item.src;
  photoEl.alt = item.title || album.title || `Photograph ${currentPhotoIndex + 1}`;

  syncHash();
  updateCursorLabel();
  preloadNeighbors();
}

/* Переход к другому альбому: название нового альбома в центре -> сжатие в курсор */
function transitionToAlbum(targetAlbumIndex, targetPhotoIndex) {
  if (bootPhase !== 'ready' || isTransitioning) return;

  cancelCursorSwap();
  bootPhase = 'album-out';
  isTransitioning = true;
  stopCatchup();
  clearTimeout(returnTimer);
  returnTimer = null;

  document.body.classList.add('is-album-out');
  cursorMotionEl.classList.add('is-away');

  setTimeout(() => {
    currentAlbumIndex = targetAlbumIndex;
    currentPhotoIndex = targetPhotoIndex;

    document.body.classList.remove('is-album-out');
    document.body.classList.add('is-hero');
    render();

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

  cancelCursorSwap();
  const nextPhoto = currentPhotoIndex + delta;

  // Внутри текущего альбома — мгновенное перелистывание
  if (nextPhoto >= 0 && nextPhoto < album.photos.length) {
    currentPhotoIndex = nextPhoto;
    render();
    return;
  }

  // Конец альбома -> переход к следующему/предыдущему альбому с анимацией заголовка
  const nextAlbum = currentAlbumIndex + (delta > 0 ? 1 : -1);

  if (nextAlbum >= 0 && nextAlbum < ALBUMS.length) {
    const targetPhoto = delta > 0 ? 0 : ALBUMS[nextAlbum].photos.length - 1;
    transitionToAlbum(nextAlbum, targetPhoto);
    return;
  }

  // Бесконечная прокрутка по кругу с анимацией перехода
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

function buildGallery() {
  galleryGrid.innerHTML = '';
  const fragment = document.createDocumentFragment();
  const showAlbumTitles = ALBUMS.length > 1;

  ALBUMS.forEach((album, albumIndex) => {
    const section = document.createElement('div');
    section.className = 'gallery-album';

    if (showAlbumTitles && album.title) {
      const heading = document.createElement('div');
      heading.className = 'gallery-album-title';
      heading.textContent = album.title;
      section.appendChild(heading);
    }

    const rowGrid = document.createElement('div');
    rowGrid.className = 'gallery-album-grid';

    album.photos.forEach((photo, photoIndex) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gallery-thumb';
      btn.setAttribute('aria-label', getCursorLabel(albumIndex, photoIndex));

      const frame = document.createElement('span');
      frame.className = 'gallery-thumb-frame';

      const img = document.createElement('img');
      img.src = photo.src;
      img.alt = photo.title || album.title || `Photograph ${photoIndex + 1}`;
      img.loading = 'lazy';

      frame.appendChild(img);
      btn.appendChild(frame);

      btn.addEventListener('mouseenter', () => {
        cursorOverrideText = getCursorLabel(albumIndex, photoIndex);
        updateCursorLabel();
      });

      btn.addEventListener('mouseleave', () => {
        cursorOverrideText = null;
        updateCursorLabel();
      });

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeGallery(albumIndex, photoIndex);
      });

      rowGrid.appendChild(btn);
    });

    section.appendChild(rowGrid);
    fragment.appendChild(section);
  });

  galleryGrid.appendChild(fragment);
}

function resetInfoImmediate() {
  infoOverlay.classList.remove('is-open');
  infoOverlay.hidden = true;
  document.body.classList.remove('is-info-open');
  isInfoOpen = false;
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

  cancelCursorSwap();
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
  cancelCursorSwap();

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
    }, 440);
    return;
  }

  document.body.classList.add('is-stage-fading');

  setTimeout(() => {
    galleryOverlay.hidden = true;

    photoEl.classList.remove('is-flowing');
    photoEl.classList.add('is-flow-prep');
    document.body.classList.remove('is-gallery-open', 'is-stage-fading');

    currentAlbumIndex = targetAlbumIndex;
    currentPhotoIndex = targetPhotoIndex;
    render();

    let started = false;
    const startFlow = () => {
      if (started) return;
      started = true;

      void photoEl.offsetWidth;

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          photoEl.classList.remove('is-flow-prep');
          photoEl.classList.add('is-flowing');

          setTimeout(() => {
            photoEl.classList.remove('is-flowing');
            isTransitioning = false;
            updateCursorLabel();
          }, 1650);
        });
      });
    };

    if (typeof photoEl.decode === 'function') {
      photoEl.decode().then(startFlow).catch(startFlow);
      setTimeout(startFlow, 220);
    } else if (photoEl.complete && photoEl.naturalWidth > 0) {
      startFlow();
    } else {
      photoEl.addEventListener('load', startFlow, { once: true });
      setTimeout(startFlow, 220);
    }
  }, 340);
}

function openInfo() {
  if (bootPhase !== 'ready' || isTransitioning || isInfoOpen) return;
  if (isGalleryOpen) resetGalleryImmediate();

  cancelCursorSwap();
  isInfoOpen = true;
  cursorOverrideText = null;
  updateNavButtons();
  triggerNavAnim(infoToggle, 'open');

  document.body.classList.add('is-info-open');
  infoOverlay.hidden = false;
  void infoOverlay.offsetWidth;
  infoOverlay.classList.add('is-open');

  updateCursorLabel();
}

function closeInfo() {
  if (bootPhase !== 'ready' || isTransitioning || !isInfoOpen) return;
  isTransitioning = true;
  cancelCursorSwap();

  infoOverlay.classList.remove('is-open');
  document.body.classList.remove('is-info-open');
  isInfoOpen = false;
  updateNavButtons();
  triggerNavAnim(infoToggle, 'close');

  setTimeout(() => {
    infoOverlay.hidden = true;
    isTransitioning = false;
    updateCursorLabel();
  }, 460);
}

/* Фаза 2: Название альбома (24px) стоит точно на месте будущего фото */
function enterHeroPhase() {
  if (bootPhase !== 'intro') return;
  cancelCursorSwap();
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

/* Фаза 3: Заголовок сжимается до 16px, перетекает в курсор и сменяется на подпись/счётчик кадра */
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
    if (typeof photoEl.decode === 'function') {
      photoEl.decode().then(revealPhoto).catch(revealPhoto);
      setTimeout(revealPhoto, 260);
    } else {
      revealPhoto();
    }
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

    if (isTouchOnly) {
      setTimeout(() => {
        cursorMotionEl.classList.add('is-away');
      }, 240);
      return;
    }

    swapCursorToPhotoLabel();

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

/* Фаза 1: Заставка */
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

  const exitAt = INTRO_ROLE_DELAY + INTRO_WORD_ANIM_MS + INTRO_HOLD_AFTER_TEXT;

  setTimeout(() => {
    introEl.classList.add('is-leaving');
    enterHeroPhase();
  }, exitAt);

  introEl.addEventListener('transitionend', (e) => {
    if (e.target === introEl && e.propertyName === 'transform') {
      introEl.hidden = true;
    }
  });

  setTimeout(() => {
    introEl.hidden = true;
    if (bootPhase === 'intro') enterHeroPhase();
  }, exitAt + 600);
}

async function loadPhotos() {
  try {
    const res = await fetch(`photos.json?v=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    ALBUMS = normalizePortfolioData(data);
  } catch (_) {
    ALBUMS = window.location.protocol === 'file:' ? normalizePortfolioData(FALLBACK_DATA) : [];
  }

  const pos = getInitialPosition();
  currentAlbumIndex = pos.albumIndex;
  currentPhotoIndex = pos.photoIndex;
  buildGallery();
  updateNavButtons();
  render();
}

photoEl.addEventListener('error', () => {
  const album = ALBUMS[currentAlbumIndex];
  const item = album && album.photos[currentPhotoIndex];
  if (!item) return;
  photoEl.hidden = true;
  errorEl.hidden = false;
  errorEl.textContent = `Файл не найден: ${item.src}`;
});

function handlePointerLeave() {
  isPointerInside = false;
  stopCatchup();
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
    } else if (!catchupActive) {
      setCursorPosition(pointerX, pointerY);
      syncCursorSuppression();
    }
  }
});

document.documentElement.addEventListener('mouseleave', handlePointerLeave);
window.addEventListener('blur', handlePointerLeave);

window.addEventListener('resize', () => {
  if (bootPhase === 'hero' || (bootPhase === 'ready' && needsFirstCatchup)) {
    const center = getStageCenter();
    setCursorPosition(center.x, center.y);
  } else if (bootPhase === 'ready') {
    syncCursorSuppression();
  }
});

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
