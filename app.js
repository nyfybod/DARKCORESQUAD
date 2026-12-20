const $ = selector => document.querySelector(selector);
const dialog = $('dialog');
const menu = $('#menu');
const search = $('input');
const content = $('#content');

function setMenu(open) {
  $('#dropdown').hidden = !open;
  menu.setAttribute('aria-expanded', open);
}
document.addEventListener('click', event => setMenu(menu.contains(event.target) && $('#dropdown').hidden));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') setMenu(false);
});
function highlight() {
  let current = 'home';
  for (const section of document.querySelectorAll('section')) {
    if (section.getBoundingClientRect().top < innerHeight * .42) current = section.id;
  }
  if (innerHeight + scrollY >= document.body.scrollHeight - 2) current = 'catalog';
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('active', a.hash === '#' + current));
}
addEventListener('scroll', highlight, {passive:true});
highlight();
$('.strip').innerHTML = 'DARKCORE <img src="mark.svg" alt=""> SQUAD <img src="mark.svg" alt=""> '.repeat(8);
$('#close').onclick = () => dialog.close();

function popup(title, description) {
  content.innerHTML = '<h3></h3><p></p>';
  content.querySelector('h3').textContent = title;
  content.querySelector('p').textContent = description;
  dialog.showModal();
}
function telegram() {
  if (telegramURL) window.open(telegramURL, '_blank', 'noopener,noreferrer');
  else popup('Telegram', 'Ссылка на группу пока не указана.');
}
document.querySelectorAll('.telegram').forEach(button => button.onclick = telegram);
$('#chat').onclick = () => {
  $('#chat').classList.add('read');
  popup('Помощь', 'Чтобы скачать файл, открой карточку в каталоге и нажми «Скачать». Регистрация не нужна.');
  content.insertAdjacentHTML('beforeend','<a href="#catalog">Перейти в каталог →</a><button>Связаться в Telegram ↗</button>');
  content.querySelector('a').onclick = () => dialog.close();
  content.querySelector('button').onclick = telegram;
};

function catalog() {
  const box = $('#files');
  box.replaceChildren();
  const query = search.value.trim().toLowerCase();
  const entries = search.hidden ? files.slice(0,3) : files.filter(item => item.join(' ').toLowerCase().includes(query));
  for (const [name, description] of entries) {
    const button = document.createElement('button');
    const ext = name.split('.').pop().toUpperCase();
    button.className = 'card';
    button.innerHTML = '<div class="art"></div><span class="type"></span><h3></h3>ОТКРЫТЬ　→';
    button.querySelector('h3').textContent = name;
    button.querySelector('.type').textContent = ext;
    const art = button.querySelector('.art');
    if (['WEBP','SVG','PNG','JPG'].includes(ext)) {
      const img = new Image();
      img.src = name;
      img.alt = '';
      art.append(img);
    } else art.textContent = ext === 'CSS' ? '{ }' : ext;
    button.onclick = () => {
      popup(name,description);
      const link = document.createElement('a');
      link.href = name;
      link.download = name;
      link.textContent = 'Скачать ↓';
      content.append(link);
    };
    box.append(button);
  }
  if (!entries.length) box.textContent = 'Ничего не найдено';
}
$('#all').onclick = () => {
  search.hidden = !search.hidden;
  $('#all').textContent = search.hidden ? 'Весь каталог　→' : 'Свернуть каталог　↑';
  $('#all').setAttribute('aria-expanded', !search.hidden);
  if (!search.hidden) search.focus();
  catalog();
};
search.oninput = catalog;
catalog();

const canvas = $('canvas');
const ctx = canvas.getContext('2d');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let reduceMotion = reduced.matches;
const emblem = $('.emblem');
const video = emblem.querySelector('video');
let snow = true;
let homeVisible = false;
function syncVideo() {
  emblem.classList.toggle('still', !snow);
  if (!snow || reduceMotion || !homeVisible || document.hidden) {
    video.pause();
    return;
  }
  // Keep the poster when the browser restricts automatic playback.
  video.play().catch(() => {});
}
new IntersectionObserver(([entry]) => {
  homeVisible = entry.isIntersecting;
  syncVideo();
}).observe($('#home'));
document.addEventListener('visibilitychange', syncVideo);
let frame;
const particles = Array.from({length:155}, (_,i) => ({
  x:Math.random(), y:Math.random(), speed:6+Math.random()*18,
  size:i%9===0 ? 2+Math.random()*2 : 1+Math.random()*1.7
}));
function draw(time=0) {
  ctx.clearRect(0,0,innerWidth,innerHeight);
  if (!snow) return;
  particles.slice(0,Math.min(155,innerWidth/6)).forEach(({x,y,speed,size},i) => {
    const left = x*innerWidth + 10*Math.sin(time/3000+i);
    const top = (y*innerHeight + time*speed/1000) % (innerHeight+30) - 15;
    ctx.fillStyle = 'rgba(255,255,255,'+(.18+speed/70)+')';
    ctx.fillRect(left,top,size,size);
    if (i%9===0) {
      for (let j=-2;j<=2;j++) {
        ctx.fillRect(left+size*j,top,size,size);
        ctx.fillRect(left,top+size*j,size,size);
        if (i%3===0 && i%2===0) {
          ctx.fillRect(left+size*j,top+size*j,size,size);
          ctx.fillRect(left-size*j,top+size*j,size,size);
        }
      }
    }
  });
  if (!reduceMotion) frame = requestAnimationFrame(draw);
}
function resize() {
  cancelAnimationFrame(frame);
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
  ctx.scale(devicePixelRatio,devicePixelRatio);
  draw();
}
addEventListener('resize',resize);
reduced.addEventListener('change', event => {
  reduceMotion = event.matches;
  syncVideo();
  resize();
});
$('#winter').onclick = () => {
  snow = !snow;
  $('#winter').setAttribute('aria-pressed',snow);
  syncVideo();
  resize();
};
$('#theme').onclick = () => {
  const light = document.documentElement.classList.toggle('light');
  $('#theme').setAttribute('aria-pressed',light);
};
resize();
