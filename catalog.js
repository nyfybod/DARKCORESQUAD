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
    const img=element('img',/^(?:\/?media\/|\/api\/media)/.test(item.photos[0])?'photo':'');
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
  link.append(art(item),tag,element('h3','',item.title),element('p','excerpt',item.summary || item.description),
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
      (item.title+' #'+item.tag+' '+(item.summary||'')+' '+item.description).toLowerCase().includes(text));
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
    image.classList.toggle('photo',image.src.includes('/media/') || image.src.includes('/api/media?'));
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
function accessButton(label,cls,url,filename='') {
  const button=element('button',cls,label);
  button.type='button';
  button.setAttribute('aria-haspopup','dialog');
  button.setAttribute('aria-controls','access');
  button.onclick=()=>{
    const modal=$('#access');
    const accept=$('#rules-accept');
    const target=new URL(url,location.href);
    $('#rules-target').textContent=filename||target.hostname;
    accept.textContent=filename?'Принимаю и скачиваю ↓':'Принимаю и открываю ↗';
    $('#rules-close').onclick=$('#rules-cancel').onclick=()=>modal.close();
    accept.onclick=()=>{
      if(!modal.open)return;
      modal.close();
      const link=document.createElement('a');
      if(filename) {
        link.download=filename;
        if(target.origin===location.origin && ['/api/download','/api/text'].includes(target.pathname))
          target.searchParams.set('accepted','1');
      } else {
        link.target='_blank';
        link.rel='noopener noreferrer';
      }
      link.href=target.href;
      document.body.append(link);
      link.click();
      link.remove();
    };
    modal.showModal();
    $('.rules-body').scrollTop=0;
  };
  return button;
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
  if(item.guide && item.documentation){
    const doc=accessButton('Документация · '+new URL(item.documentation).hostname+' ↗','chip',item.documentation);
    const line=element('div','doc-link');
    line.append(doc);
    info.append(line);
  }
  for(const file of [item,item.supplement].filter(Boolean)){
    if(file!==item)info.append(element('p','','Памятка по защите · '+file.downloadName));
    if (file.pass) {
      const line=element('div','password');
      const copy=element('button','chip','Копировать');
      copy.onclick=async()=>{
        try { await navigator.clipboard.writeText(file.pass); copy.textContent='Скопировано'; }
        catch { copy.textContent='Скопируй вручную'; }
      };
      line.append('Пароль архива',element('code','',file.pass),copy);
      info.append(line);
    }
    if (file.link) {
      const filename=file.local?(file.downloadName || (file.link.startsWith('/api/text?')?'notes.txt':file.link)):'';
      const label=file.local?(file.guide?'Скачать памятку ↓':'Скачать ↓'):'Сайт разработчика ↗';
      const button=accessButton(label,'pill primary',file.link,filename);
      if(file.local)button.dataset.download='true';
      info.append(button);
      if (file.local) info.append(element('span','size',new Intl.NumberFormat('ru-RU').format(file.size)+' Б'));
    }
  }
  const grid=element('div','material');
  grid.append(gallery(item),info);
  const area=element('section','discussion');
  box.replaceChildren(grid,area);
  if(params.get('access')==='file')info.querySelector('[data-download]')?.click();
  discussion(area,item.id).catch(e=>{area.textContent=e.message;});
}

async function discussion(area,item) {
  const url='/api/discussion?item='+item;
  const [account,initial]=await Promise.all([identity,api(url)]);
  area.innerHTML='<aside>РЕАКЦИИ</aside><div id="reactions" class="tags"></div><h2>Комментарии <span id="total"></span></h2><div id="editor"></div><p role="status" id="notice"></p><div id="comments"></div><button id="older" class="pill" hidden>Показать ещё ↓</button>';
  const list=$('#comments'),editor=$('#editor'),notice=$('#notice'),older=$('#older');
  let busy=false;
  async function submit(action,fields) {
    if (!account?.user) return accountMenu();
    if (busy) return;
    busy=true;
    notice.textContent='';
    try {
      const updated=await api('/api/'+action,{item,...fields});
      render(updated);
      if (action==='comment') editor.querySelector('textarea').value='';
    } catch (e) { notice.textContent=e.message; }
    finally { busy=false; }
  }
  if (account?.user?.admin) {
    const edit=element('a','chip','Редактировать →');
    edit.href='admin.html?edit='+encodeURIComponent(item);
    $('.description').prepend(edit);
  }
  if (account?.user?.commentBan) {
    const until=account.user.commentBan;
    editor.append(element('p','',until===-1?'Владелец ограничил доступ к комментариям.':'Комментарии недоступны до '+new Date(until).toLocaleString('ru-RU')+'.'));
  } else if (account?.user) {
    editor.innerHTML='<form><textarea maxlength="1500" rows="3" placeholder="Написать комментарий" aria-label="Комментарий" required></textarea><div class="row"><span></span><button class="pill primary">Отправить ↑</button></div></form>';
    editor.querySelector('span').textContent=account.user.name;
    editor.querySelector('form').onsubmit=event=>{
      event.preventDefault();
      submit('comment',{text:editor.querySelector('textarea').value});
    };
  } else {
    const login=element('button','pill','Войти через Discord →');
    login.onclick=accountMenu;
    editor.append(element('p','','Для комментариев и реакций нужен аккаунт Discord.'),login);
  }
  function render(data,append=false) {
    if (!append) {
      $('#reactions').replaceChildren();
      for (const [kind,label] of [['like','👍'],['fire','🔥'],['heart','❤️'],['useful','💡']]) {
        const button=element('button','chip',label+' '+(data.reactions[kind]||0));
        button.dataset.kind=kind;
        button.setAttribute('aria-pressed',data.mine===kind);
        button.onclick=()=>submit('reaction',{kind:data.mine===kind ? null : kind});
        $('#reactions').append(button);
      }
      $('#total').textContent=data.count;
      list.replaceChildren();
      if (!data.count) list.append(element('p','','Пока нет комментариев.'));
    }
    for (const c of data.comments) {
      const block=element('div','comment');
      const head=element('div','byline');
      head.append(element('b','',c.name),element('time','',new Date(c.created).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'})));
      if(account?.user?.admin && c.author && !c.mine) {
        const profile=element('a','chip','Модерация');
        profile.href='admin.html?user='+encodeURIComponent(c.author);
        head.append(profile);
      }
      if (c.mine || account?.user?.admin) {
        const remove=element('button','','Удалить');
        remove.onclick=()=>{ if (confirm('Удалить этот комментарий?')) submit('delete',{id:c.id}); };
        head.append(remove);
      }
      block.append(head,element('p','copy',c.body));
      list.append(block);
    }
    older.hidden=!data.more;
    older.onclick=async()=>{
      if (busy) return;
      busy=true;
      try { render(await api(url+'&before='+data.comments.at(-1).id),true); }
      catch (e) { notice.textContent=e.message; }
      finally { busy=false; }
    };
  }
  render(initial);
}

api('/api/catalog').then(({items,categories})=>{
  if (page==='index') cards(items.slice(0,3));
  if (page==='catalog') catalog(items,categories);
  if (page==='file') details(items.find(i=>i.id===params.get('id')));
}).catch(()=>{ ($('#files')||$('#detail')).textContent='Не удалось открыть каталог. Обнови страницу.'; });
