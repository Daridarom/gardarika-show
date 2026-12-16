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
  video.poster = 'images/share.jpg';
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
for (const modal of [player, viewer]) {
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

function showPhoto(index) {
  current = (index + photos.length) % photos.length;
  const photo = photos[current];
  const image = viewer.querySelector('img');
  image.alt = photo.querySelector('img').alt;
  image.src = photo.href;
  viewer.querySelector('figcaption span').textContent = photo.dataset.title;
  viewer.querySelector('figcaption small').textContent = (current + 1) + ' / ' + photos.length;
}
photos.forEach((photo, index) => photo.addEventListener('click', event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  showPhoto(index);
  viewer.showModal();
}));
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

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  for (let i = 0; i < 38; i++) {
    const spark = document.createElement('i');
    if (i % 2) spark.className = 'cool';
    spark.style.cssText = 'left:' + ((i % 2 ? 68 : 6) + Math.random() * 25) + '%;top:' +
      (50 + Math.random() * 41) + '%;animation-duration:' + (3 + Math.random() * 6) +
      's;animation-delay:-' + Math.random() * 9 + 's';
    $('.glints').append(spark);
  }
}

// Hide the temporary album link once the photographer's hosting period ends.
if (Date.now() >= Date.parse('2027-01-15T00:00:00+03:00')) {
  $('.rail-base a').remove();
}
