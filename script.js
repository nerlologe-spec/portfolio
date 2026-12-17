const FALLBACK_PHOTOS = [
  { src: 'images/01.jpg', title: 'Untitled I', scale: 100 },
  { src: 'images/02.jpg', title: 'Untitled II', scale: 100 },
  { src: 'images/03.jpg', title: 'Untitled III', scale: 100 },
  { src: 'images/04.jpg', title: 'Untitled IV', scale: 100 },
  { src: 'images/05.jpg', title: 'Untitled V', scale: 100 },
  { src: 'images/06.jpg', title: 'Untitled VI', scale: 100 }
];

/* Ключевые тайминги (мс) и масштаб курсора */
const INTRO_NAME_DELAY = 180;
const INTRO_ROLE_DELAY = 680;
const INTRO_WORD_ANIM_MS = 720;
const INTRO_HOLD_AFTER_TEXT = 1300;   // Сокращено на 0.7 сек (2000 - 700 = 1300; для «до 0.7с» поставь 700)
const HERO_HOLD_MS = 950;             // Пауза заголовка в центре фото-зоны до начала сжатия
const MORPH_DURATION_MS = 1050;       // Плавное сжатие и перетекание в курсор
const PHOTO_REVEAL_DELAY_MS = 220;    // Старт проявления фото после начала сжатия заголовка
const CURSOR_RETURN_DELAY = 350;     // Задержка 1 сек при возврате мыши из-за пределов окна
const NORMAL_CURSOR_SCALE = 16 / 24;  // 16px из базовых 24px

let PHOTOS = [];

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

let currentIndex = 0;
let bootPhase = 'intro'; // 'intro' -> 'hero' -> 'morphing' -> 'ready'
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

/* Точный решатель cubic-bezier для синхронной физики в rAF */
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

function getInitialIndex() {
  const match = window.location.hash.match(/^#(\d+)$/);
  if (!match) return 0;
  const parsed = parseInt(match[1], 10) - 1;
  return parsed >= 0 && parsed < PHOTOS.length ? parsed : 0;
}

function syncHash() {
  if (window.location.protocol === 'file:' || !PHOTOS.length) return;
  try {
    history.replaceState(null, '', `#${formatNum(currentIndex + 1)}`);
  } catch (_) {}
}

function getPhotoLabel(index) {
  const item = PHOTOS[index];
  if (!item) return '';
  const number = `${formatNum(index + 1)}/${formatNum(PHOTOS.length)}`;
  return item.title ? `${item.title} - ${number}` : number;
}

function setCursorPosition(x, y) {
  cursorX = x;
  cursorY = y;
  cursorEl.style.transform = `translate3d(${x}px, ${y}px, 0)`;
}

function setCursorScale(scale) {
  cursorScaleEl.style.transform = `translate(-50%, -50%) scale(${scale})`;
}

/* Плавный доводчик от центра к указателю при первом движении мыши */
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
  galleryToggle.textContent = isGalleryOpen ? 'Close' : 'Gallery';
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
  if (cursorOverrideText !== null) {
    cursorTextEl.textContent = cursorOverrideText;
  } else if (isGalleryOpen || isInfoOpen) {
    cursorTextEl.textContent = 'Close';
  } else {
    cursorTextEl.textContent = getPhotoLabel(currentIndex);
  }
  syncCursorSuppression();
}

function preload(index) {
  if (!PHOTOS.length) return;
  const safeIndex = (index + PHOTOS.length) % PHOTOS.length;
  const img = new Image();
  img.src = PHOTOS[safeIndex].src;
}

function render() {
  if (!PHOTOS.length) {
    photoEl.hidden = true;
    errorEl.hidden = false;
    errorEl.textContent = 'Нет загруженных фотографий.';
    updateCursorLabel();
    return;
  }

  const item = PHOTOS[currentIndex];
  const scale = clampScale(item.scale);

  errorEl.hidden = true;
  photoEl.hidden = false;
  photoEl.style.setProperty('--photo-scale', `${scale}%`);
  photoEl.src = item.src;
  photoEl.alt = item.title || `Photograph ${currentIndex + 1}`;

  syncHash();
  updateCursorLabel();
  preload(currentIndex + 1);
  preload(currentIndex - 1);
}

function step(delta) {
  if (bootPhase !== 'ready' || isGalleryOpen || isInfoOpen || isTransitioning || !PHOTOS.length) return;
  currentIndex = (currentIndex + delta + PHOTOS.length) % PHOTOS.length;
  render();
}

function buildGallery() {
  galleryGrid.innerHTML = '';
  const fragment = document.createDocumentFragment();

  PHOTOS.forEach((photo, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gallery-thumb';
    btn.setAttribute('aria-label', getPhotoLabel(index));

    const frame = document.createElement('span');
    frame.className = 'gallery-thumb-frame';

    const img = document.createElement('img');
    img.src = photo.src;
    img.alt = photo.title || `Photograph ${index + 1}`;
    img.loading = 'lazy';

    frame.appendChild(img);
    btn.appendChild(frame);

    btn.addEventListener('mouseenter', () => {
      cursorOverrideText = getPhotoLabel(index);
      updateCursorLabel();
    });

    btn.addEventListener('mouseleave', () => {
      cursorOverrideText = null;
      updateCursorLabel();
    });

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeGallery(index);
    });

    fragment.appendChild(btn);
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

function closeGallery(targetIndex) {
  if (bootPhase !== 'ready' || isTransitioning || !isGalleryOpen) return;
  isTransitioning = true;

  const isSelectingPhoto = typeof targetIndex === 'number';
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

    currentIndex = targetIndex;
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

/* Фаза 2: Заголовок (24px) стоит точно на месте будущего фото; нижние кнопки уже видны */
function enterHeroPhase() {
  if (bootPhase !== 'intro') return;
  bootPhase = 'hero';

  document.body.classList.remove('is-intro');
  document.body.classList.add('is-hero');

  const center = getStageCenter();
  setCursorPosition(center.x, center.y);
  setCursorScale(1);
  cursorMotionEl.classList.remove('is-away', 'is-suppressed');
  cursorEl.classList.add('is-visible');

  setTimeout(startHeroMorph, HERO_HOLD_MS);
}

/* Фаза 3: Заголовок плавно сжимается до 16px, перетекает в курсор и проявляется фото */
function startHeroMorph() {
  if (bootPhase !== 'hero') return;
  bootPhase = 'morphing';

  let flyingToPointer = !isTouchOnly && hasPointer && isPointerInside;
  let flightStartX = cursorX;
  let flightStartY = cursorY;
  let flightStartRaw = 0;

  // Фото начинает проявляться чуть позже старта сжатия, чтобы глаз зафиксировал трансформацию текста
  setTimeout(() => {
    document.body.classList.remove('is-hero');
  }, PHOTO_REVEAL_DELAY_MS);

  const startTime = performance.now();

  function tick(now) {
    const raw = Math.min(1, (now - startTime) / MORPH_DURATION_MS);
    const tScale = easeMorph(raw);

    const scale = 1 + (NORMAL_CURSOR_SCALE - 1) * tScale;
    setCursorScale(scale);

    // Если мышь «проснулась» уже во время сжатия — мягко перенаправляем полёт к ней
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

    // Фиксация рабочего размера 16px и передача управления
    setCursorScale(NORMAL_CURSOR_SCALE);
    bootPhase = 'ready';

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
      // Мышь ещё не двигалась после перезагрузки: оставляем 16px курсор на месте до первого движения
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
    // Заголовок и нижняя панель уже стоят под уходящей чёрной шторкой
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
    if (!Array.isArray(data)) throw new Error('Invalid photos.json');
    PHOTOS = data
      .filter((item) => item && typeof item.src === 'string' && item.src.trim())
      .map((item) => ({
        src: item.src.trim(),
        title: typeof item.title === 'string' ? item.title : '',
        scale: clampScale(item.scale)
      }));
  } catch (_) {
    PHOTOS = window.location.protocol === 'file:' ? FALLBACK_PHOTOS : [];
  }

  currentIndex = getInitialIndex();
  buildGallery();
  updateNavButtons();
  render();
}

photoEl.addEventListener('error', () => {
  const item = PHOTOS[currentIndex];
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
  } else if (bootPhase === 'hero' || bootPhase === 'morphing') {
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
  if (e.target === galleryOverlay) closeGallery();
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