/**
 * Управление портфолио.
 *
 * gridColumn — положение в 12-колоночной сетке:
 *   '4 / span 6'  -> центр, средний размер
 *   '3 / span 8'  -> центр, крупный кадр
 *   '2 / span 4'  -> левая сторона, камерный кадр
 *   '7 / span 5'  -> правая сторона, средний кадр
 *   '1 / -1'      -> на всю ширину
 *
 * offsetTop — вертикальный сдвиг для создания асимметрии в парах (например, '12vh').
 */
const PHOTOS = [
  {
    src: 'images/01.jpeg',
    title: 'Untitled I',
    year: '2026',
    categories: ['selected', 'portraits'],
    gridColumn: '4 / span 6',
    offsetTop: '0'
  },
  {
    src: 'images/02.jpeg',
    title: 'Study in Shadow',
    year: '2026',
    categories: ['selected', 'personal'],
    gridColumn: '2 / span 4',
    offsetTop: '0'
  },
  {
    src: 'images/03.jpeg',
    title: 'Mask',
    year: '2026',
    categories: ['selected', 'personal'],
    gridColumn: '8 / span 4',
    offsetTop: '14vh'
  },
  {
    src: 'images/04.jpeg',
    title: 'Portrait II',
    year: '2026',
    categories: ['selected', 'portraits'],
    gridColumn: '3 / span 8',
    offsetTop: '0'
  },
  {
    src: 'images/05.jepg',
    title: 'Fragment',
    year: '2025',
    categories: ['selected', 'archive'],
    gridColumn: '5 / span 4',
    offsetTop: '0'
  },
  {
    src: 'images/06.jpeg',
    title: 'Winter Light',
    year: '2025',
    categories: ['personal', 'archive'],
    gridColumn: '1 / span 6',
    offsetTop: '0'
  }
];

const galleryView = document.getElementById('gallery-view');
const galleryGrid = document.getElementById('gallery-grid');
const infoView = document.getElementById('info-view');
const navLinks = document.querySelectorAll('[data-nav]');

const lightbox = document.getElementById('lightbox');
const lbStage = document.getElementById('lb-stage');
const lbImg = document.getElementById('lb-img');
const lbCaption = document.getElementById('lb-caption');
const lbCounter = document.getElementById('lb-counter');
const lbClose = document.getElementById('lb-close');
const lbPrev = document.getElementById('lb-prev');
const lbNext = document.getElementById('lb-next');
const lbZonePrev = document.getElementById('lb-zone-prev');
const lbZoneNext = document.getElementById('lb-zone-next');

let activePhotos = [];
let currentIndex = 0;
let touchStartX = 0;

document.getElementById('year').textContent = new Date().getFullYear();

function getRoute() {
  const hash = window.location.hash.replace('#', '').trim().toLowerCase();
  const validRoutes = ['selected', 'portraits', 'personal', 'archive', 'info'];
  return validRoutes.includes(hash) ? hash : 'selected';
}

function setActiveNav(route) {
  navLinks.forEach((link) => {
    const isBrand = link.classList.contains('brand');
    if (isBrand) return;
    link.classList.toggle('is-active', link.dataset.nav === route);
  });
}

function renderRoute() {
  const route = getRoute();
  setActiveNav(route);
  closeLightbox();

  if (route === 'info') {
    galleryView.hidden = true;
    infoView.hidden = false;
    window.scrollTo(0, 0);
    return;
  }

  infoView.hidden = true;
  galleryView.hidden = false;
  renderGallery(route);
  window.scrollTo(0, 0);
}

function renderGallery(category) {
  activePhotos = PHOTOS.filter((item) => item.categories.includes(category));
  galleryGrid.innerHTML = '';

  const fragment = document.createDocumentFragment();

  activePhotos.forEach((photo, index) => {
    const figure = document.createElement('figure');
    figure.className = 'photo-item';
    figure.style.gridColumn = photo.gridColumn || '4 / span 6';
    if (photo.offsetTop && photo.offsetTop !== '0') {
      figure.style.marginTop = photo.offsetTop;
    }

    const frame = document.createElement('div');
    frame.className = 'photo-frame';

    const img = document.createElement('img');
    img.src = photo.src;
    img.alt = photo.title;
    img.loading = 'lazy';
    img.decoding = 'async';

    img.addEventListener('load', () => img.classList.add('is-loaded'));
    if (img.complete) img.classList.add('is-loaded');

    img.addEventListener('click', () => openLightbox(index));

    frame.appendChild(img);
    figure.appendChild(frame);
    fragment.appendChild(figure);
  });

  galleryGrid.appendChild(fragment);
}

function formatNumber(num) {
  return String(num).padStart(2, '0');
}

function preloadImage(index) {
  if (!activePhotos.length) return;
  const safeIndex = (index + activePhotos.length) % activePhotos.length;
  const img = new Image();
  img.src = activePhotos[safeIndex].src;
}

function updateLightbox() {
  const photo = activePhotos[currentIndex];
  if (!photo) return;

  lbImg.src = photo.src;
  lbImg.alt = photo.title;
  lbCaption.textContent = photo.year ? `${photo.title}, ${photo.year}` : photo.title;
  lbCounter.textContent = `${formatNumber(currentIndex + 1)} / ${formatNumber(activePhotos.length)}`;

  preloadImage(currentIndex + 1);
  preloadImage(currentIndex - 1);
}

function openLightbox(index) {
  currentIndex = index;
  updateLightbox();
  lightbox.hidden = false;
  document.body.classList.add('no-scroll');
}

function closeLightbox() {
  if (lightbox.hidden) return;
  lightbox.hidden = true;
  document.body.classList.remove('no-scroll');
}

function stepLightbox(delta) {
  if (!activePhotos.length) return;
  currentIndex = (currentIndex + delta + activePhotos.length) % activePhotos.length;
  updateLightbox();
}

lbClose.addEventListener('click', closeLightbox);
lbPrev.addEventListener('click', () => stepLightbox(-1));
lbNext.addEventListener('click', () => stepLightbox(1));
lbZonePrev.addEventListener('click', () => stepLightbox(-1));
lbZoneNext.addEventListener('click', () => stepLightbox(1));

document.addEventListener('keydown', (e) => {
  if (lightbox.hidden) return;
  if (e.key === 'Escape') closeLightbox();
  if (e.key === 'ArrowRight' || e.key === ' ') {
    e.preventDefault();
    stepLightbox(1);
  }
  if (e.key === 'ArrowLeft') {
    e.preventDefault();
    stepLightbox(-1);
  }
});

lbStage.addEventListener('touchstart', (e) => {
  touchStartX = e.changedTouches[0].clientX;
}, { passive: true });

lbStage.addEventListener('touchend', (e) => {
  const diff = e.changedTouches[0].clientX - touchStartX;
  if (Math.abs(diff) > 50) {
    stepLightbox(diff < 0 ? 1 : -1);
  }
}, { passive: true });

window.addEventListener('hashchange', renderRoute);
renderRoute();
