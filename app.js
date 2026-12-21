const $ = selector => document.querySelector(selector);
const page = document.body.dataset.page;
document.body.insertAdjacentHTML('afterbegin', `<div id="sky" aria-hidden="true"><canvas></canvas></div>
<header>
<a href="./" class="brand" aria-label="На главную"><img src="mark.svg" alt="">DARKCORESQUAD</a>
<nav><a href="./">Главная</a><a href="about.html">О нас</a><a href="catalog.html">Каталог</a></nav>
<button class="account" aria-label="Аккаунт Discord">Discord</button>
<button id="winter" aria-label="Снег" aria-pressed="true"><svg viewBox="0 0 24 24"><path d="M12 2v20M9 4l3 3 3-3M9 20l3-3 3 3M3 7l18 10M3 17 21 7M3 10l4-1-1-4M18 19l-1-4 4-1M3 14l4 1-1 4M18 5l-1 4 4 1"/></svg></button>
<button id="theme" aria-label="Светлая тема" aria-pressed="false"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg></button>
<button id="menu" aria-label="Меню" aria-expanded="false"><svg viewBox="0 0 24 24"><path d="M2 5h20M2 12h20M2 19h20"/></svg></button>
<div id="dropdown" hidden><a href="./">Главная</a><a href="about.html">О нас</a><a href="catalog.html">Каталог</a><button class="account">Войти через Discord</button><button class="telegram">Telegram ↗</button></div>
</header>
<div id="progress"></div>`);
document.body.insertAdjacentHTML('beforeend', `<footer>DARKCORESQUAD <a class="owner-link" href="catalog.html">Каталог</a><a href="#top">Наверх ↑</a></footer>
<button id="chat" aria-label="Помощь"><svg viewBox="0 0 24 24"><path d="M6 19 2 21l1.5-5C-3 1 22-1 22 12q-1 11-16 7Z"/></svg></button>
<dialog><button id="close" aria-label="Закрыть">×</button><div id="content"></div></dialog>
`);
const dialog = $('#close').closest('dialog');
const menu = $('#menu');
const content = $('#content');

function setMenu(open) {
  $('#dropdown').hidden = !open;
  menu.setAttribute('aria-expanded', open);
}
document.addEventListener('click', event => setMenu(menu.contains(event.target) && $('#dropdown').hidden));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') setMenu(false);
});
const current = {index:'./',file:'catalog.html'}[page] || page + '.html';
document.querySelectorAll('header a').forEach(link => {
  if (link.getAttribute('href') === current) link.setAttribute('aria-current', 'page');
});
if ($('.strip')) $('.strip').innerHTML = '<span>' + 'DARKCORE <img src="mark.svg" alt=""> SQUAD <img src="mark.svg" alt=""> '.repeat(8) + '</span>';
$('#close').onclick = () => dialog.close();

function popup(title, description) {
  dialog.classList.remove('viewer');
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
  popup('Помощь', 'Открой карточку в каталоге, чтобы посмотреть описание. Для комментариев и реакций войди через Discord.');
  content.insertAdjacentHTML('beforeend','<a href="catalog.html">Перейти в каталог →</a><button>Связаться в Telegram ↗</button>');
  content.querySelector('a').onclick = () => dialog.close();
  content.querySelector('button').onclick = telegram;
};

const canvas = $('canvas');
const ctx = canvas.getContext('2d');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let reduceMotion = reduced.matches;
const emblem = $('.emblem');
const video = emblem?.querySelector('video');
function preference(name, value) {
  try {
    if (value !== undefined) localStorage.setItem(name, value);
    return localStorage.getItem(name);
  } catch { return null; }
}
let snow = preference('snow') !== 'off';
$('#winter').setAttribute('aria-pressed', snow);
const lightMode = preference('theme') === 'light';
document.documentElement.classList.toggle('light', lightMode);
$('#theme').setAttribute('aria-pressed', lightMode);
let homeVisible = false;
function syncVideo() {
  if (!video) return;
  emblem.classList.toggle('still', !snow);
  if (!snow || reduceMotion || !homeVisible || document.hidden) {
    video.pause();
    return;
  }
  // Keep the poster when the browser restricts automatic playback.
  video.play().catch(() => {});
}
if (video) new IntersectionObserver(([entry]) => {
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
  preference('snow',snow ? 'on' : 'off');
  $('#winter').setAttribute('aria-pressed',snow);
  syncVideo();
  resize();
};
$('#theme').onclick = () => {
  const light = document.documentElement.classList.toggle('light');
  preference('theme',light ? 'light' : 'dark');
  $('#theme').setAttribute('aria-pressed',light);
};
resize();

async function api(url,data) {
  const options = data === undefined ? {} : {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
  };
  const response = await fetch(url,options);
  const result = await response.json();
  if (!response.ok) throw Error(result.error || 'Ошибка запроса');
  return result;
}
function element(tag,cls,text) {
  const el=document.createElement(tag);
  if (cls) el.className=cls;
  if (text !== undefined) el.textContent=text;
  return el;
}
const identity=api('/api/me').then(account=>{
  if (account.user) {
    if (account.user.admin) {
      const upload=element('a','','Панель владельца');
      upload.href='admin.html';
      $('#dropdown').prepend(upload);
    }
    document.querySelectorAll('.account').forEach(button=>{
      button.textContent=account.user.name;
      button.title='Аккаунт Discord';
    });
  }
  return account;
}).catch(()=>null);

async function accountMenu() {
  const account=await identity;
  if (!account) return popup('Ошибка соединения','Проверь соединение и обнови страницу.');
  if (account.user) {
    popup(account.user.name,'Вход через Discord');
    if (account.user.admin) {
      const add=element('a','','Панель владельца →');
      add.href='admin.html';
      content.append(add);
    }
    const logout=element('button','','Выйти');
    logout.onclick=async()=>{
      try { await api('/api/logout',{}); location.reload(); }
      catch (e) { popup('Не удалось выйти',e.message); }
    };
    content.append(logout);
  } else if (account.configured) {
    const item=page==='admin'?'admin':page==='file'?new URLSearchParams(location.search).get('id'):'';
    location.assign('/auth/discord?item='+encodeURIComponent(item || ''));
  } else {
    popup('Вход через Discord','Вход через Discord пока не подключён. Каталог доступен без регистрации.');
  }
}
document.querySelectorAll('.account').forEach(button=>button.onclick=accountMenu);
if (location.hash==='#login-failed' || location.hash==='#cancelled') {
  popup('Discord',location.hash==='#cancelled'?'Вход отменён.':'Не удалось войти. Проверь настройки приложения и повтори вход.');
  history.replaceState(null,'',location.pathname+location.search);
}
addEventListener('pageshow', event=>{ if (event.persisted) location.reload(); });

const observer = new IntersectionObserver(entries=>{
  for (const entry of entries) if (entry.isIntersecting) {
    entry.target.classList.add('visible');
    observer.unobserve(entry.target);
  }
},{rootMargin:'0px 0px -2% 0px'});
function reveal(node) {
  node.classList.add('reveal');
  observer.observe(node);
}
document.querySelectorAll('article,.story,#catalog .row,#about>div:first-child').forEach(reveal);
function progress() {
  const distance = document.documentElement.scrollHeight-innerHeight;
  $('#progress').style.transform='scaleX('+(distance>0?Math.max(0,Math.min(1,scrollY/distance)):0)+')';
}
addEventListener('scroll',progress,{passive:true});
new ResizeObserver(progress).observe(document.body);
document.addEventListener('pointerdown',e=>{
  const target=e.target.closest('button:not(:disabled),a');
  if (!target || reduceMotion) return;
  const pulse=element('i','pulse');
  pulse.style.left=e.clientX+'px';
  pulse.style.top=e.clientY+'px';
  (dialog.open ? dialog : document.body).append(pulse);
  setTimeout(()=>pulse.remove(),550);
  pulse.addEventListener('animationend',()=>pulse.remove(),{once:true});
});

document.addEventListener('click',event=>{
  if (reduceMotion || event.defaultPrevented || event.button!==0 ||
      event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
  const link=event.target.closest('a[href]:not([download]):not([target])');
  if (!link || link.origin!==location.origin || link.hash || link.href===location.href) return;
  event.preventDefault();
  const main=$('main');
  if (main.classList.contains('leaving')) return;
  main.classList.add('leaving');
  setTimeout(()=>location.assign(link.href),160);
});
