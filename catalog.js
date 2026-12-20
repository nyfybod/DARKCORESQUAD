const params = new URLSearchParams(location.search);
const icons = {
  RAT: 'M12 2 3 6v5c0 5 4 9 9 11 5-2 9-6 9-11V6Z M8 12l3 3 5-6',
  STEALER: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
  TOOLS: 'M7 6 1 12l6 6M17 6l6 6-6 6M14 3l-4 18',
  OTHER: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'
};
function art(item) {
  const box=element('div','art');
  if (item.photos.length) {
    const img=element('img',item.photos[0].startsWith('/media/')?'photo':'');
    img.src=item.photos[0];
    img.alt=item.title;
    img.loading='lazy';
    box.append(img);
  } else {
    box.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path/></svg>';
    box.querySelector('path').setAttribute('d',icons[item.tag]);
  }
  return box;
}
function card(item) {
  const link=element('a','card');
  link.href='file.html?id='+item.id;
  const tag=element('span','type','#'+item.tag);
  link.append(art(item),tag,element('h3','',item.title),element('p','excerpt',item.description),
    element('span','open',item.guide?'Читать памятку  ↗':'Открыть  ↗'));
  return link;
}
function cards(items) {
  const grid=$('#files');
  grid.replaceChildren();
  if (!items.length) grid.append(element('p','','Ничего не найдено. Попробуй другое название или категорию.'));
  for (const item of items) {
    const link=card(item);
    grid.append(link);
    reveal(link);
  }
}
function catalog(items,categories) {
  let tag=categories.includes(params.get('tag')) ? params.get('tag'):'';
  const query=$('#query');
  query.value=params.get('q') || '';
  for (const name of ['',...categories]) {
    const button=element('button','chip',name?'#'+name:'Все');
    button.dataset.tag=name;
    button.onclick=()=>{ tag=name; filter(); };
    $('#filters').append(button);
  }
  function filter() {
    const text=query.value.trim().toLowerCase();
    for (const button of $('#filters').children) button.setAttribute('aria-pressed',button.dataset.tag===tag);
    const list=items.filter(item=>(!tag || item.tag===tag) &&
      (item.title+' #'+item.tag+' '+item.description).toLowerCase().includes(text));
    $('#count').textContent=list.length+' / '+items.length;
    const search=new URLSearchParams();
    if (tag) search.set('tag',tag);
    if (text) search.set('q',query.value);
    history.replaceState(null,'',location.pathname+(search.size?'?'+search:''));
    cards(list);
  }
  query.oninput=filter;
  filter();
}
function gallery(item) {
  const frame=element('div','gallery');
  const cover=art(item);
  frame.append(cover);
  if (!item.photos.length) return frame;
  let index=0;
  const thumbs=element('div','thumbs');
  const image=cover.querySelector('img');
  function select(i) {
    index=(i+item.photos.length)%item.photos.length;
    image.src=item.photos[index];
    image.classList.toggle('photo',image.src.includes('/media/'));
    [...thumbs.children].forEach((btn,n)=>btn.setAttribute('aria-pressed',n===index));
    if (dialog.open && dialog.classList.contains('viewer')) {
      content.querySelector('img').src=image.src;
      $('#counter').textContent=(index+1)+' / '+item.photos.length;
    }
  }
  const zoom=element('button','zoom');
  zoom.setAttribute('aria-label','Развернуть изображение');
  zoom.append(cover);
  frame.prepend(zoom);
  zoom.onclick=()=>{
    dialog.classList.add('viewer');
    content.innerHTML='<img alt=""><div class="pager"><button aria-label="Предыдущая">←</button><span id="counter"></span><button aria-label="Следующая">→</button></div>';
    const controls=$('.pager');
    controls.hidden=item.photos.length===1;
    controls.firstChild.onclick=()=>select(index-1);
    controls.lastChild.onclick=()=>select(index+1);
    dialog.onkeydown=event=>{
      if (event.key==='ArrowRight') select(index+1);
      if (event.key==='ArrowLeft') select(index-1);
    };
    dialog.onclose=()=>{dialog.classList.remove('viewer');dialog.onkeydown=null;};
    dialog.showModal();
    select(index);
  };
  if (item.photos.length>1) {
    item.photos.forEach((src,i)=>{
      const button=element('button');
      const img=element('img');
      img.alt='Фото '+(i+1);
      img.src=src;
      button.append(img);
      button.onclick=()=>select(i);
      thumbs.append(button);
    });
    frame.append(thumbs);
    select(0);
  }
  return frame;
}
function details(item) {
  const box=$('#detail');
  if (!item) {
    box.textContent='Материал не найден. Возможно, папку переименовали или переместили.';
    return;
  }
  document.title=item.title+' — DARKCORESQUAD';
  const info=element('div','description');
  const tag=element('a','chip','#'+item.tag);
  tag.href='catalog.html?tag='+item.tag;
  info.append(tag,element('h1','',item.title),element('p','copy',item.description));
  if (item.pass) {
    const line=element('div','password');
    const copy=element('button','chip','Копировать');
    copy.onclick=async()=>{
      try { await navigator.clipboard.writeText(item.pass); copy.textContent='Скопировано'; }
      catch { copy.textContent='Скопируй вручную'; }
    };
    line.append('Пароль архива',element('code','',item.pass),copy);
    info.append(line);
  }
  if (item.link) {
    const button=element('a','pill primary',item.local?'Скачать ↓':'Сайт разработчика ↗');
    button.href=item.link;
    if (item.local) button.download=item.link;
    else { button.target='_blank'; button.rel='noopener noreferrer'; }
    info.append(button);
    if (item.local) info.append(element('span','size',new Intl.NumberFormat('ru-RU').format(item.size)+' Б'));
  }
  const grid=element('div','material');
  grid.append(gallery(item),info);
  box.replaceChildren(grid);
}

fetch('catalog.json?v=07b229f').then(response=>{
  if (!response.ok) throw Error('Каталог недоступен');
  return response.json();
}).then(({items,categories})=>{
  if (page==='index') cards(items.slice(0,3));
  if (page==='catalog') catalog(items,categories);
  if (page==='file') details(items.find(i=>i.id===params.get('id')));
}).catch(()=>{ ($('#files')||$('#detail')).textContent='Не удалось загрузить каталог. Обнови страницу.'; });
