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

const copy = $('.ticket-info .mail');
copy.addEventListener('click', async () => {
  const status = $('.copy-status');
  try {
    await navigator.clipboard.writeText(copy.textContent.trim());
    status.textContent = 'Адрес скопирован';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(copy.firstChild);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    status.textContent = 'Выделенный адрес можно скопировать вручную';
  }
  setTimeout(() => { status.textContent = ''; }, 3500);
});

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
  video.poster = 'images/share.jpg?v=7';
  screenBox.replaceChildren(video);
  video.addEventListener('error', () => {
    if (!video.isConnected) return;
    const retry = document.createElement('button');
    retry.className = 'retry';
    retry.textContent = 'Повторить загрузку';
    retry.onclick = () => loadTrailer(false);
    screenBox.replaceChildren(retry);
  });
  video.src = 'trailer.mp4';
  video.play().catch(() => { /* The browser may require a tap. */ });
}
window.addEventListener('message', e => {
  if (!currentFrame || e.source !== currentFrame.contentWindow || e.origin !== vkOrigin) return;
  let message = e.data;
  if (typeof message === 'string') {
    try { message = JSON.parse(message); } catch { return; }
  }
  if (!message || typeof message !== 'object') return;
  if (message.event === 'error' || message.state === 'error') {
    backup();
  } else if (['started','resumed','adStarted','paused','autoplaySoundProhibited'].includes(message.event) ||
             message.time > 0 || (message.event === 'inited' && message.duration > 0)) {
    stopTimer();
  }
});
function loadTrailer(push = true) {
  stopTimer();
  if (!player.open) present(player, push);
  screenBox.replaceChildren($('#vk-video').content.cloneNode(true));
  currentFrame = screenBox.querySelector('iframe');
  currentFrame.addEventListener('load', event => {
    if (event.target === currentFrame) currentFrame.contentWindow.postMessage({method:'init'}, vkOrigin);
  });
  screenBox.classList.add('waiting');
  timer = setTimeout(backup, 4500);
}
document.querySelectorAll('[data-play]').forEach(button => button.addEventListener('click', () => loadTrailer()));
function unloadTrailer() {
  stopTimer();
  currentFrame = null;
  screenBox.querySelector('video')?.pause();
  screenBox.replaceChildren();
}

// Keep a single history entry per open layer, never one per photograph.
const layers = [player, $('#album'), viewer];
const stateFor = modal => ({showLayer:modal.id, grid:$('#album').open});
function present(modal, push = true) {
  modal.showModal();
  if (push) history.pushState(stateFor(modal), '');
}
function hide(modal) {
  if (modal === player) unloadTrailer();
  modal.close();
}
function dismiss(modal) {
  if (history.state?.showLayer === modal.id) history.back();
  else hide(modal);
}
for (const modal of layers) {
  modal.querySelector('.close').addEventListener('click', () => dismiss(modal));
  modal.addEventListener('cancel', event => {
    event.preventDefault();
    dismiss(modal);
  });
  modal.addEventListener('click', event => {
    if (event.target === modal) dismiss(modal);
  });
}
window.addEventListener('popstate', ({state}) => {
  const id = state?.showLayer;
  for (const modal of [...layers].reverse()) {
    if (modal.open && modal.id !== id && !(modal === album && state?.grid)) hide(modal);
  }
  if (state?.grid && !album.open) openGrid(null, false);
  if (id === 'viewer' && !viewer.open) present(viewer, false);
  if (id === 'player' && !player.open) loadTrailer(false);
});
// On reload no dialog is open, even if the previous page had one.
if (history.state?.showLayer) history.replaceState(null, '');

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
function openGrid(active, push = true) {
  if (!album.open) {
    present(album, push);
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
  if (album.open) {
    window.addEventListener('popstate', () => openGrid(active), {once:true});
    dismiss(viewer);
  } else {
    hide(viewer);
    openGrid(active, false);
    history.replaceState(stateFor(album), '');
  }
});

function showPhoto(index) {
  current = (index + slides.length) % slides.length;
  const item = slides[current];
  photoBox.alt = item.querySelector('img').alt;
  const thumb = item.querySelector('img').src;
  photoBox.style.setProperty('--preview', 'url("' + thumb + '")');
  photoBox.onerror = () => {
    photoBox.onerror = null;
    photoBox.src = thumb;
  };
  photoBox.src = item.href;
  viewer.querySelector('figcaption span').textContent = item.dataset.title || photoBox.alt;
  viewer.querySelector('figcaption small').textContent = (current + 1) + ' / ' + slides.length;
  if (navigator.connection?.saveData || slides.length < 2) return;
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
    present(viewer);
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


// The paths follow the light painted into the two approved illustrations.
// Coordinates are in source pixels, independent of display size and pixel density.
function lightTheForge() {
  const panel = $('.tableau');
  const canvas = $('#lights');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const control = $('.motion');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const portrait = matchMedia('(max-width: 700px) and (min-height: 521px), (max-width: 539px)');
  const wide = {
    w:1983, h:793, forge:[481,693], jewel:[1474,187], tablet:[1755,517],
    stars:[[1114,33],[1251,25],[1783,101],[1462,311],[1608,51],[251,77],[1888,210],[1124,681],[1575,527],[504,340],[197,237]],
    paths:[
      [0,2.4,[[481,693],[743,698],[795,627],[1050,728],[1236,748],[1245,678],[1333,662]]],
      [.8,2.7,[[1819,591],[2070,577],[1945,454],[1842,473],[1992,355],[1603,312],[1578,365]]],
      [1.55,2.65,[[684,430],[524,512],[721,516],[852,481],[1132,426],[1241,534],[1353,475]]],
      [3.1,2.2,[[1200,693],[1130,631],[1371,497],[1457,557]]]
    ]
  };
  const tall = {
    w:941,h:1672, forge:[319,631], jewel:[562,255], tablet:[795,528],
    stars:[[710,71],[212,115],[485,56],[545,348],[826,223],[335,16],[123,538],[816,810],[130,960],[663,1040]],
    paths:[
      [0,1.8,[[315,631],[206,670],[16,622],[-5,772]]],
      [.65,2.55,[[816,600],[1040,546],[882,489],[872,474],[901,403],[737,402],[732,464]]],
      [1.22,2.8,[[173,896],[-46,973],[98,1014],[322,975],[635,913],[756,1028],[869,939]]],
      [3.05,2.1,[[271,159],[480,96],[620,256],[803,107]]]
    ]
  };
  let art, sparks=[], frame=0, last=0, time=0, inView=false, paused=still.matches;
  let strike=-10, touch=-10;
  const tau=Math.PI*2;
  const random=Math.random;
  // Cached soft lights keep the animation cheap on phones.
  function halo(color) {
    const sprite=document.createElement('canvas');
    sprite.width=sprite.height=96;
    const brush=sprite.getContext('2d');
    const g=brush.createRadialGradient(48,48,0,48,48,48);
    g.addColorStop(0,'#ffffff');
    g.addColorStop(.09,color+'e0');
    g.addColorStop(.36,color+'55');
    g.addColorStop(1,color+'00');
    brush.fillStyle=g;
    brush.fillRect(0,0,96,96);
    return sprite;
  }
  const fire=halo('#ff7116'), ice=halo('#07ceff');
  function glow(x,y,r,light,alpha) {
    ctx.globalAlpha=Math.min(1,Math.max(0,alpha));
    ctx.drawImage(light,x-r,y-r,r*2,r*2);
  }
  function glint(x,y,r,light,alpha) {
    glow(x,y,r*1.7,light,alpha*.76);
    ctx.fillStyle='#fffcde';
    ctx.globalAlpha=alpha;
    ctx.beginPath();
    ctx.moveTo(x-r,y);
    ctx.quadraticCurveTo(x,y,x,y-r*1.4);
    ctx.quadraticCurveTo(x,y,x+r,y);
    ctx.quadraticCurveTo(x,y,x,y+r*1.4);
    ctx.quadraticCurveTo(x,y,x-r,y);
    ctx.fill();
  }
  function resize() {
    art=portrait.matches ? tall : wide;
    const scale=Math.min(1.15,canvas.clientWidth*Math.min(devicePixelRatio,2)/art.w);
    canvas.width=Math.round(art.w*scale);
    canvas.height=Math.round(art.h*scale);
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.globalCompositeOperation='lighter';
    ctx.lineCap='round';
    sparks=[];
    strike=-10;
  }
  // Cubic Bézier curves joined end to end.
  function point(points,p) {
    const segments=(points.length-1)/3;
    const k=Math.min(segments-1,Math.floor(p*segments));
    const a=points[k*3],b=points[k*3+1],c=points[k*3+2],d=points[k*3+3];
    const t=p*segments-k, v=1-t;
    return [0,1].map(i=>v*v*v*a[i]+3*v*v*t*b[i]+3*v*t*t*c[i]+t*t*t*d[i]);
  }
  function streak(points,t,warm) {
    if(t<=0 || t>=1) return;
    const a=Math.sin(t*Math.PI);
    const head=point(points,t);
    for(let i=0;i<24;i++) {
      const p=t-i*.006;
      if(p<0) break;
      const [x,y]=point(points,p);
      const light=warm && p<.48 ? fire : ice;
      const v=(1-i/24)*a;
      glow(x,y,18*v+2,light,.32*v);
      if(i===0) glint(x,y,19,light,a);
      ctx.strokeStyle=light===fire?'#ffde81':'#a2f9ff';
      ctx.lineWidth=v*4+.4;
      ctx.globalAlpha=v*.88;
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.lineTo(...point(points,Math.min(p+.006,t)));
      ctx.stroke();
    }
    glow(...head,46,warm && t<.48?fire:ice,.42*a);
  }
  function burst(x,y,light,n,force) {
    const hot=light===fire;
    for(let i=0;i<n;i++) {
      const angle=hot?-(.08+random()*random()*2.9):random()*tau;
      const speed=(130+random()*500)*force;
      sparks.push({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,
        size:1+random()*2.4,age:0,life:.46+random()*1.14,light,hot});
    }
    if(sparks.length>138) sparks.splice(0,sparks.length-138);
  }
  function drift(dt) {
    for(const s of sparks) {
      s.age+=dt;
      if(s.age>s.life) continue;
      const v=1-s.age/s.life;
      s.vx*=Math.exp(-dt*1.5);
      s.vy+=(s.hot?440:-40)*dt;
      s.x+=s.vx*dt;
      s.y+=s.vy*dt;
      glow(s.x,s.y,s.size*5,s.light,v*.9);
      ctx.globalAlpha=Math.min(1,v*1.6);
      ctx.strokeStyle=s.hot?'#ffd172':'#adfaff';
      ctx.lineWidth=s.size*v;
      ctx.beginPath();
      ctx.moveTo(s.x,s.y);
      ctx.lineTo(s.x-s.vx*.028,s.y-s.vy*.028);
      ctx.stroke();
    }
    sparks=sparks.filter(s=>s.age<s.life);
  }
  function paint(now) {
    frame=requestAnimationFrame(paint);
    if(now-last<1000/40) return;
    const dt=last?Math.min(.065,(now-last)/1000):.025;
    time+=dt;
    last=now;
    const phase=time%6.45;
    ctx.clearRect(0,0,art.w,art.h);
    if(phase>.32 && phase<.47 && time-strike>1.5) {
      burst(...art.forge,fire,64,1);
      strike=time;
    }
    if(phase>2.17 && phase-dt<=2.17) burst(...art.tablet,ice,23,.32);
    const heat=Math.exp(-3.9*(time-strike));
    glow(...art.forge,117+heat*110,fire,.33+.63*heat);
    glow(...art.jewel,64+Math.sin(phase*3)*11,ice,.49+.24*Math.cos(phase*3));
    glow(...art.tablet,96,ice,.28+.22*Math.sin(phase*3-1));
    for(const [i,[x,y]] of art.stars.entries()){
      const a=.5+.5*Math.sin(time*(1.9+i*.12)+i*2.7);
      if(a>.16) glint(x,y,6+10*a,i%3===2?fire:ice,a*a*.9);
    }
    for(const [i,[start,duration,points]] of art.paths.entries()) {
      streak(points,(phase-.28-start)/duration,i%2===0 || (i===3 && art===tall));
    }
    drift(dt);
  }
  function sync() {
    if(frame) cancelAnimationFrame(frame);
    frame=last=0;
    control.hidden=false;
    control.classList.toggle('paused',paused);
    control.title=paused?'Включить анимацию':'Остановить анимацию';
    control.setAttribute('aria-label',control.title);
    if(paused) ctx.clearRect(0,0,art.w,art.h);
    if(!paused && !document.hidden && inView && !document.querySelector('dialog[open]')) {
      frame=requestAnimationFrame(paint);
    }
  }
  resize();
  new ResizeObserver(resize).observe(panel);
  portrait.addEventListener('change',resize);
  control.addEventListener('click',()=>{paused=!paused;sync()});
  still.addEventListener('change',()=>{paused=still.matches;sync()});
  document.addEventListener('visibilitychange',sync);
  const dialogs=new MutationObserver(sync);
  for(const item of document.querySelectorAll('dialog')) dialogs.observe(item,{attributeFilter:['open']});
  new IntersectionObserver(([entry])=>{inView=entry.isIntersecting;sync()}).observe(panel);
  panel.addEventListener('click',e=>{
    if(paused || e.target.closest('button') || time-touch<.35) return;
    const r=canvas.getBoundingClientRect();
    const x=(e.clientX-r.left)*art.w/r.width, y=(e.clientY-r.top)*art.h/r.height;
    const warm=x<art.w*.5;
    burst(x,y,warm?fire:ice,31,.65);
    if(warm){burst(...art.forge,fire,40,.86);strike=time}
    else burst(...art.tablet,ice,27,.44);
    touch=time;
  });
}
lightTheForge();

// Show the two real frames once when this scene comes into view.
// Both are also adjacent in the gallery, including when motion is disabled.
function stageDrawings() {
  const panel = $('#technology .scene');
  const first = panel.getAttribute('href');
  const next = panel.querySelector('.next-drawing').getAttribute('src');
  const motion = $('.motion');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let inView = false, ready = false;
  // Keep the gallery target in sync with what the browser actually rendered.
  panel.addEventListener('animationstart', event => {
    if (event.animationName === 'page-turn') panel.setAttribute('href', next);
  });
  panel.addEventListener('animationend', event => {
    if (event.animationName === 'page-turn') panel.setAttribute('href', first);
  });
  function sync() {
    const play = ready && inView && !document.hidden && !reduced.matches &&
      !motion.classList.contains('paused') && !document.querySelector('dialog[open]');
    panel.classList.toggle('turn', play);
    if (!play) panel.setAttribute('href', first);
  }
  const observer = new IntersectionObserver(([entry]) => {
    inView = entry.intersectionRatio >= .58;
    sync();
  }, {threshold: .58});
  const changes = new MutationObserver(sync);
  changes.observe(motion, {attributes:true, attributeFilter:['class']});
  for (const dialog of document.querySelectorAll('dialog')) {
    changes.observe(dialog, {attributes:true, attributeFilter:['open']});
  }
  reduced.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  // A fully clipped lazy image can stay unfetched, even with its card onscreen.
  const prepare = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    prepare.disconnect();
    const images = [...panel.querySelectorAll('img')];
    for (const image of images) image.loading = 'eager';
    Promise.all(images.map(image => image.decode())).then(() => {
      ready = true;
      sync();
    }).catch(() => { /* Keep the still and gallery link. */ });
  }, {rootMargin:'500px 0px'});
  prepare.observe(panel);
  observer.observe(panel);
}
if ('IntersectionObserver' in window) stageDrawings();

// Reveal the stage photographs once, leaving the full content visible without JS.
if ('IntersectionObserver' in window) {
  const entrance=new IntersectionObserver((entries,observer)=>{
    for(const entry of entries) {
      if(!entry.isIntersecting) continue;
      if(!$('.motion').classList.contains('paused')) entry.target.classList.add('enter-stage');
      observer.unobserve(entry.target);
    }
  },{threshold:.08});
  for(const part of document.querySelectorAll('.still, .cast article, .scenes article, .admit')) entrance.observe(part);
}
