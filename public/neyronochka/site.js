'use strict';

const $ = selector => document.querySelector(selector);
const menu = $('#menu');
const nav = $('#nav');
function showMenu(open) {
  nav.classList.toggle('shown', open);
  menu.setAttribute('aria-expanded', String(open));
  menu.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
}
menu.addEventListener('click', () => showMenu(!nav.classList.contains('shown')));
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) showMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && nav.classList.contains('shown')) {
    showMenu(false);
    menu.focus();
  }
});
matchMedia('(max-width:920px)').addEventListener('change', () => showMenu(false));

const player = $('#player');
const screenBox = $('.screen');
const viewer = $('#viewer');
const rail = $('.rail');
const photos = [...rail.querySelectorAll('a')];
const meter = $('.meter');
let current = 0;

// The remote player only loads after the visitor presses Play.
// Listen only to our own VK iframe. A missing player may show a VK error
// page without sending an error event. A healthy player reports progress.
const vkOrigin = 'https://vkvideo.ru';
let timer, currentFrame;
function stopTimer() {
  clearTimeout(timer);
  screenBox.classList.remove('waiting');
}
function backup() {
  stopTimer();
  if (!player.open || !currentFrame) return;
  currentFrame = null;
  const video = document.createElement('video');
  video.controls = true;
  video.playsInline = true;
  video.setAttribute('aria-label', 'Трейлер спектакля');
  video.poster = 'images/share.jpg?v=2';
  screenBox.replaceChildren(video);
  video.src = 'trailer.mp4';
  video.play().catch(() => { /* The browser may require a tap. */ });
}
window.addEventListener('message', e => {
  if (!currentFrame || e.source !== currentFrame.contentWindow || e.origin !== vkOrigin) return;
  const message = e.data;
  if (!message || typeof message !== 'object') return;
  if (message.event === 'error' || message.state === 'error') {
    backup();
  } else if (['started','resumed','adStarted','paused','autoplaySoundProhibited'].includes(message.event) ||
             message.time > 0 || (message.event === 'inited' && message.duration > 0)) {
    stopTimer();
  }
});
function loadTrailer() {
  screenBox.replaceChildren($('#vk-video').content.cloneNode(true));
  currentFrame = screenBox.querySelector('iframe');
  currentFrame.addEventListener('load', event => {
    if (event.target === currentFrame) currentFrame.contentWindow.postMessage({method:'init'}, vkOrigin);
  });
  screenBox.classList.add('waiting');
  player.showModal();
  timer = setTimeout(backup, 7200);
}
document.querySelectorAll('[data-play]').forEach(button => button.addEventListener('click', loadTrailer));
player.addEventListener('close', () => {
  stopTimer();
  currentFrame = null;
  screenBox.querySelector('video')?.pause();
  screenBox.replaceChildren();
});
for (const modal of [player, viewer, $('#album')]) {
  modal.querySelector('.close').addEventListener('click', () => modal.close());
  modal.addEventListener('click', event => {
    if (event.target === modal) modal.close();
  });
}

function updateMeter() {
  const size = rail.clientWidth / rail.scrollWidth;
  meter.style.setProperty('--size', size * 100 + '%');
  meter.style.setProperty('--offset', Math.min(1 - size, Math.max(0, rail.scrollLeft / rail.scrollWidth)) * 100 + '%');
}
rail.addEventListener('scroll', updateMeter, {passive: true});
new ResizeObserver(updateMeter).observe(rail);
updateMeter();

document.querySelectorAll('[data-shift]').forEach(button => button.addEventListener('click', () => {
  const shift = Number(button.dataset.shift);
  const max = rail.scrollWidth - rail.clientWidth;
  const step = photos[1].offsetLeft - photos[0].offsetLeft;
  let left = rail.scrollLeft + step * shift;
  if (shift > 0 && rail.scrollLeft >= max - 3) left = 0;
  if (shift < 0 && rail.scrollLeft <= 3) left = max;
  rail.scrollTo({left, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
}));

const rowsBox = $('.grid');
const panels = $('.panels');
const album = $('#album');
const gallery = [...rowsBox.querySelectorAll('a')];
const picks = new Set(photos.map(a => a.href));
const reel = [...photos, ...gallery.filter(a => !picks.has(a.href))];
const filters = [...document.querySelectorAll('[data-filter]')];
const photoBox = viewer.querySelector('img');
let selection = gallery;
let slides = reel;


// Fill each row using the original aspect ratios. No faces or costumes cropped.
function fitRows() {
  const width = Math.max(0, Math.floor(rowsBox.getBoundingClientRect().width) - 1);
  if (!width || !album.open) return;
  const gap = parseFloat(getComputedStyle(rowsBox).gap);
  const target = width < 650 ? width / 1.65 : Math.min(290,width / 3.65);
  let row = [];
  let units = 0;
  function fit(last = false) {
    const rowHeight = (width - (row.length - 1)*gap) / units;
    const h = Math.min(rowHeight, last ? target * 1.22 : target * 1.54);
    for (const [a, ratio] of row) {
      a.style.width = Math.floor(h * ratio) + 'px';
      a.style.height = Math.round(h) + 'px';
    }
    units = 0;
    row = [];
  }
  for (const a of selection) {
    const img = a.firstElementChild;
    const ratio = Number(img.getAttribute('width'))/Number(img.getAttribute('height'));
    if (row.length && (units + ratio/2)*target + row.length*gap > width) fit();
    row.push([a,ratio]);
    units += ratio;
  }
  if (row.length) fit(true);
}
new ResizeObserver(fitRows).observe(rowsBox);
function filterPhotos(scene = '') {
  selection = gallery.filter(a => !scene || a.dataset.scene === scene);
  gallery.forEach(a => a.hidden = !selection.includes(a));
  filters.forEach(btn => btn.setAttribute('aria-pressed',String(btn.dataset.filter === scene)));
  $('.total').textContent = selection.length;
  panels.scrollTop = 0;
  fitRows();
}
filters.forEach(btn => btn.addEventListener('click', () => filterPhotos(btn.dataset.filter)));
function openGrid(active) {
  if (!album.open) {
    album.showModal();
    filterPhotos();
  }
  if (active) {
    const link = selection.find(a => a.href === active.href);
    if (link) {
      link.focus({preventScroll:true});
      link.scrollIntoView({block:'center',behavior:'instant'});
    }
  }
}
document.querySelectorAll('.collection').forEach(btn => btn.addEventListener('click', () => openGrid()));
$('.back-grid').addEventListener('click', () => {
  const active = slides[current];
  viewer.close();
  openGrid(active);
});

function showPhoto(index) {
  current = (index + slides.length) % slides.length;
  const item = slides[current];
  photoBox.alt = item.querySelector('img').alt;
  photoBox.src = item.href;
  viewer.querySelector('figcaption span').textContent = item.dataset.title || photoBox.alt;
  viewer.querySelector('figcaption small').textContent = (current + 1) + ' / ' + slides.length;
  const next = new Image();
  next.src = slides[(current + 1) % slides.length].href;
}
const scenes = $('.scenes');
for (const area of [rail, rowsBox, scenes]) {
  area.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    slides = area === rail ? reel : area === scenes ? gallery : selection;
    const index = slides.findIndex(photo => photo.href === link.href);
    if (index < 0) return;
    event.preventDefault();
    showPhoto(index);
    viewer.showModal();
  });
}
viewer.querySelectorAll('[data-step]').forEach(button => button.addEventListener('click', () => {
  showPhoto(current + Number(button.dataset.step));
}));
viewer.addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft') showPhoto(current - 1);
  if (event.key === 'ArrowRight') showPhoto(current + 1);
});
let touchStart = null;
viewer.addEventListener('touchstart', event => {
  touchStart = event.touches.length === 1 ? event.touches[0] : null;
}, {passive:true});
viewer.addEventListener('touchend', event => {
  if (!touchStart) return;
  const dx = event.changedTouches[0].clientX - touchStart.clientX;
  const dy = event.changedTouches[0].clientY - touchStart.clientY;
  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) showPhoto(current + (dx < 0 ? 1 : -1));
  touchStart = null;
}, {passive:true});

