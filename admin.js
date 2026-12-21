const form=$('#publish');
const dashboard=$('#dashboard');
const report=$('#report'), message=$('#status');
const lookup=$('#lookup'), records=$('#records');
const params=new URLSearchParams(location.search);
const date=time=>new Date(time).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'});
let tab='posts',items=[],users=[],busy=false;
let editing=null,photos=[],originalNote='',detached=false;
function button(label,fn,cls='chip'){
  const b=element('button',cls,label);
  b.type='button';
  b.onclick=fn;
  return b;
}
function say(text){
  message.textContent=text;
  message.hidden=!text;
}
function confirmAction(title,text,label,fn) {
  popup(title,text);
  const controls=element('div','controls');
  const error=element('p','');
  controls.append(button('Отмена',()=>dialog.close()),button(label,async()=>{
    if(busy)return;
    busy=true;
    controls.inert=true;
    error.textContent='Сохраняем…';
    try {
      const result=await fn();
      dialog.close();
      if(result?.deleted) {
        ++requestNumber;
        items=items.filter(post=>post.id!==result.id);
        render();
        say(result.cleanupFailed?'Пост удалён. Часть файлов осталась в хранилище.':'Пост удалён.');
      } else {
        await refresh();
        say('Изменения сохранены.');
      }
    } catch(e) {error.textContent=e.message;}
    finally {busy=false;controls.inert=false;}
  },'pill primary'));
  content.append(controls,error);
  return controls;
}
function removePost(item) {
  if(busy)return;
  const controls=confirmAction('Удалить «'+item.title+'»?',
    'Пост, вложения, комментарии и реакции будут удалены без возможности восстановления.',
    'Удалить навсегда',()=>api('/api/remove',{id:item.id,revision:item.revision||0,confirmed:true}));
  const [cancel,remove]=controls.querySelectorAll('button');
  cancel.focus();
  // Ignore a second tap that lands on the button as the dialog opens.
  remove.classList.add('permanent');
  remove.disabled=true;
  setTimeout(()=>{remove.disabled=false;},500);
}
function ban(user) {
  if(user.banned) {
    confirmAction(user.name||user.id,'Снова разрешить пользователю комментировать?','Снять бан',
      ()=>api('/api/ban',{id:user.id,hours:0}));
    return;
  }
  const limits=element('div','limits');
  limits.innerHTML='<label>Срок<select><option value="24">24 часа</option><option value="168">7 дней</option><option value="-1">Бессрочно</option></select></label><label>Причина · видна только тебе<input maxlength="180" placeholder="Например, спам"></label>';
  const controls=confirmAction(user.name||user.id,'Пользователь не сможет добавлять комментарии. Читать и ставить реакции по-прежнему можно.','Запретить',
    ()=>api('/api/ban',{id:user.id,hours:Number(limits.querySelector('select').value),reason:limits.querySelector('input').value}));
  controls.before(limits);
}
function row(title,subtitle,icon){
  const block=element('div','record');
  const summary=element('div','record-title');
  summary.append(element('b','',title),element('span','',subtitle));
  const controls=element('div','controls');
  block.append(icon,summary,controls);
  return {block,summary,controls};
}
function postRow(item) {
  const preview=item.photos.length>0;
  const icon=element('div','record-icon',preview?'':item.tag.slice(0,3));
  if(preview){
    const img=new Image();
    img.src=item.photos[0];
    img.alt='';
    img.loading='lazy';
    icon.append(img);
  }
  const info=['#'+item.tag];
  if(item.updatedAt)info.push('Изменено '+date(item.updatedAt));
  if(item.photos.length)info.push('Фото '+item.photos.length);
  if(item.link)info.push(item.local?'Файл':'Ссылка');
  const {block,controls}=row(item.title,info.join(' · '),icon);
  const view=element('a','chip','Открыть ↗');
  view.href='file.html?id='+item.id;
  const remove=button('Удалить',()=>removePost(item),'chip danger');
  remove.setAttribute('aria-haspopup','dialog');
  controls.append(view,button('Изменить',()=>editor(item),'chip bright'),remove);
  return block;
}
function userRow(user){
  const name=user.name||user.username||'Участник';
  const icon=element('div','record-icon avatar',Array.from(name)[0].toUpperCase());
  if(user.avatarPath) {
    const img=new Image();
    img.alt='';
    img.referrerPolicy='no-referrer';
    img.loading='lazy';
    img.onerror=()=>img.remove();
    img.src='https://cdn.discordapp.com/'+user.avatarPath;
    icon.append(img);
  }
  const {block,summary,controls}=row(name,user.username?'@'+user.username:user.id,icon);
  if(user.username)summary.append(element('span','',user.id));
  summary.append(element('span','', 'Комментариев '+(user.comments||0)+' · Реакций '+(user.reactions||0)));
  if(user.seen)summary.append(element('span','','Вход '+date(user.seen)));
  if(user.banned) {
    const until=user.until===-1?'Бессрочно':'До '+date(user.until);
    summary.append(element('span','warning',until+(user.reason?' · '+user.reason:'')));
  }
  if(user.owner)controls.append(element('span','chip','Владелец'));
  else controls.append(button(user.banned?'Снять бан':'Бан на комментарии',()=>ban(user),user.banned?'chip bright':'chip danger'));
  return block;
}
function render() {
  const q=lookup.value.trim().toLowerCase();
  const people=tab==='people';
  const source=people?users:items;
  const onlyBans=people && $('#banned').getAttribute('aria-pressed')==='true';
  const filtered=source.filter(i=>(!onlyBans||i.banned)&&
    (people?[i.name,i.username?'@'+i.username:'',i.id]:[i.title,i.tag,i.description]).join(' ').toLowerCase().includes(q));
  $('#matches').textContent=filtered.length+' / '+source.length;
  records.replaceChildren(...filtered.map(people?userRow:postRow));
  if(!filtered.length) records.append(element('p','',q||onlyBans?'Ничего не найдено.':'Пока нет записей.'));
}
let requestNumber=0;
async function refresh(){
  const number=++requestNumber;
  const people=tab==='people';
  records.replaceChildren();
  $('#matches').textContent='Загрузка…';
  const data=await api(people?'/api/users':'/api/manage');
  if(number!==requestNumber) return;
  if(people)users=data.users;
  else items=data.items;
  render();
}
function showCode(){
  const files=$('#code-files');
  if(files.childElementCount)return;
  for(const [name,path] of [
    ['Сервер Vercel','api/community.js'],['Клиент','app.js'],['Оформление','style.css'],
    ['Главная','index.html'],['Каталог и обсуждения','catalog.js'],['Страница материала','file.html'],
    ['Панель владельца','admin.js'],['Разметка панели','admin.html'],['Сборка','build.mjs'],['Настройки Vercel','vercel.json']
  ]){
    const link=element('a','code-file');
    link.href='https://github.com/nyfybod/DARKCORESQUAD/edit/main/'+path;
    link.target='_blank';
    link.rel='noopener noreferrer';
    link.append(element('b','',name),element('code','',path+' ↗'));
    files.append(link);
  }
}
async function switchTab(name,query='') {
  if(busy)return;
  tab=name;
  say('');
  lookup.value=query;
  lookup.placeholder=name==='people'?'Имя, @ник или Discord ID':'Название, тег или описание';
  $('#banned').hidden=name!=='people';
  $('#banned').setAttribute('aria-pressed',false);
  for(const b of document.querySelectorAll('[data-tab]')) b.setAttribute('aria-pressed',b.dataset.tab===name);
  dashboard.hidden=false;
  form.hidden=true;
  $('#create').hidden=name==='code';
  $('#listing').hidden=name==='code';
  $('#source-code').hidden=name!=='code';
  if(name==='code'){
    ++requestNumber;
    showCode();
    return;
  }
  try {await refresh();} catch(e){say(e.message);}
}
identity.then(async account=>{
  const owner=account?.user?.admin;
  $('#gate').textContent=owner?'Владелец · '+account.user.name:'Доступ только для владельца сайта.';
  $('#signin').hidden=Boolean(account?.user);
  if(!owner)return;
  await switchTab(params.has('user')?'people':params.get('tab')==='code'&&!params.has('edit')?'code':'posts',params.get('user')||'');
  if(params.has('edit')) {
    const current=items.find(i=>i.id===params.get('edit'));
    if(current)editor(current);
    else say('Материал уже недоступен.');
  }
});
for(const b of document.querySelectorAll('[data-tab]')) b.onclick=()=>switchTab(b.dataset.tab);
$('#banned').onclick=()=>{
  const b=$('#banned');
  b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')!=='true');
  render();
};
lookup.oninput=render;
$('#refresh').onclick=()=>{if(!busy)refresh().catch(e=>say(e.message));};
$('#create').onclick=()=>editor(null);
$('#cancel').onclick=()=>{
  if(form.dataset.changed && !confirm('Закрыть без сохранения?'))return;
  history.replaceState(null,'','admin.html');
  resetPhotos();
  switchTab('posts');
};
form.oninput=()=>{form.dataset.changed='yes';};
function resetPhotos() {
  for(const p of photos)if(p.file)URL.revokeObjectURL(p.src);
  photos=[];
}
function renderPhotos(){
  const preview=$('#preview');
  preview.replaceChildren();
  photos.forEach((photo,i)=>{
    const box=element('div','photo-box');
    const move=button('',()=>{
      photos.splice(i,1);
      photos.unshift(photo);
      form.oninput();
      renderPhotos();
    },'pick');
    move.title=i?'Сделать обложкой':'Обложка';
    const img=new Image();
    img.src=photo.src;
    img.alt=move.title;
    move.append(img,element('span','',i?'На обложку':'Обложка'));
    const remove=button('×',()=>{
      if(photo.file)URL.revokeObjectURL(photo.src);
      photos.splice(i,1);
      form.oninput();
      renderPhotos();
    },'discard');
    remove.setAttribute('aria-label','Убрать фото '+(i+1));
    box.append(move,remove);
    preview.append(box);
  });
}
$('#extras').onchange=event=>{
  const files=Array.from(event.target.files);
  event.target.value='';
  if(photos.length+files.length>9)return report.textContent='Не более девяти фотографий.';
  if(files.some(f=>f.size>3000000 || !['image/png','image/webp','image/jpeg'].includes(f.type)))return report.textContent='Проверь формат и размер фото.';
  report.textContent='';
  for(const file of files)photos.push({file,src:URL.createObjectURL(file)});
  renderPhotos();
};
function guideOptions(){
  const tag=form.elements.namedItem('tag').value;
  const visible=['RAT','STEALER'].includes(tag);
  $('#guide-options').hidden=!visible;
  $('#doc-url').disabled=!visible;
  if(!visible)return;
  const archive=items.find(i=>i.tag===tag && i.guide && i.downloadName?.endsWith('-safety.zip') && i.pass);
  const own=archive && editing?.id===archive.id;
  const available=archive && (!own || (!detached && !$('#note-body').value.trim()));
  $('#guide-choice').hidden=!archive||own;
  const attached=available && (own||$('#guide-zip').value==='yes');
  $('#guide-password').hidden=!attached;
  $('#guide-pass').value=attached?archive.pass:'';
  $('#guide-hint').textContent=attached?archive.downloadName+' · Пароль подставляется из архива и виден читателям.':
    available?'Можно добавить ZIP с текстовой памяткой для этого раздела.':'Для этой записи нет доступного архива памятки.';
}
form.elements.namedItem('tag').onchange=guideOptions;
$('#guide-zip').onchange=guideOptions;
$('#note-body').oninput=guideOptions;
function showAttachment(){
  guideOptions();
  const item=editing;
  $('#old-file').hidden=!item?.link;
  $('#attachment-name').textContent=detached?'Будет удалено после сохранения':
    item?.downloadName || (item?.link?.startsWith('/api/text?')?'Заметка TXT':item?.link||'');
  $('#detach').textContent=detached?'Отменить':item?.local?'Убрать файл':'Убрать ссылку';
  $('#note-label').hidden=$('#inline-label').hidden=detached;
}
$('#detach').onclick=()=>{
  detached=!detached;
  form.oninput();
  showAttachment();
};
async function editor(item){
  if(busy)return;
  busy=true;
  say('');
  try{
    originalNote='';
    if(item?.link?.startsWith('/api/text?')){
      const response=await fetch(item.link);
      if(!response.ok)throw Error('Не удалось прочитать вложение.');
      originalNote=await response.text();
    }
    editing=item;
    form.reset();
    delete form.dataset.changed;
    detached=false;
    report.textContent='';
    for(const key of ['title','description','summary','tag']){
      const value=item?.[key]||({tag:'TOOLS',summary:item?.description.slice(0,220)}[key]||'');
      form.elements.namedItem(key).value=value;
    }
    $('#doc-url').value=item?.documentation||'';
    $('#guide-zip').value=item?.includeGuide?'yes':'';
    $('#note-body').value=originalNote;
    showAttachment();
    resetPhotos();
    photos=(item?.photos||[]).map(src=>({src}));
    renderPhotos();
    $('#mode').textContent=item?'Редактирование':'Новый материал';
    $('#submit-post').textContent=item?'Сохранить изменения':'Опубликовать ↑';
    dashboard.hidden=true;
    $('#create').hidden=true;
    form.hidden=false;
    scrollTo(0,0);
  }catch(e){say(e.message);}
  finally{busy=false;}
}
$('#note').onchange=async event=>{
  const file=event.target.files[0];
  if(!file)return;
  $('#submit-post').disabled=true;
  try{
    if(file.size>50000||!file.name.toLowerCase().endsWith('.txt'))throw Error();
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    if(!text.trim()||text.includes('\0'))throw Error();
    $('#note-body').value=text;
    guideOptions();
    report.textContent='';
  } catch {
    event.target.value='';
    report.textContent='Выбери текстовый файл UTF-8 до 50 КБ.';
  } finally {$('#submit-post').disabled=false;}
};
async function encoded(file) {
  const bytes=new Uint8Array(await file.arrayBuffer());
  let raw='';
  for(let offset=0;offset<bytes.length;offset+=8192) raw+=String.fromCharCode(...bytes.subarray(offset,offset+8192));
  return btoa(raw);
}
form.onsubmit=async event=>{
  event.preventDefault();
  if(busy || $('#submit-post').disabled)return;
  const fields=Object.fromEntries(new FormData(form));
  busy=true;
  const controls=form.querySelector('fieldset');
  controls.disabled=true;
  try{
    fields.note=detached?'':$('#note-body').value.trim();
    if(new TextEncoder().encode(fields.note).length>50000)throw Error('Вложение превышает 50 КБ.');
    if(Object.values(fields).some(s=>/https?:\/\/|www\.|discord\.gg\/|t\.me\/|\x00/i.test(s)))throw Error('Используй обычный текст без ссылок.');
    fields.documentation=$('#guide-options').hidden?'':$('#doc-url').value.trim();
    fields.includeGuide=!$('#guide-options').hidden && !$('#guide-choice').hidden && $('#guide-zip').value==='yes';
    if(editing) {
      fields.id=editing.id;
      fields.revision=editing.revision||0;
      fields.attachment=detached?'remove':fields.note===originalNote?'keep':fields.note?'replace':'remove';
      if(editing.link && fields.attachment==='remove' && !confirm('Убрать прежнее вложение из публикации?'))return;
      if(editing.link && fields.attachment==='replace' && !originalNote && !confirm('Заменить текущее вложение текстовым файлом?'))return;
    }
    fields.photos=[];
    for(const photo of photos){
      if(photo.file&&!photo.key){
        report.textContent='Загрузка фото '+(fields.photos.length+1)+' / '+photos.length;
        photo.key=(await api('/api/image',{data:await encoded(photo.file)})).key;
      }
      fields.photos.push(photo.key||photo.src);
    }
    report.textContent='Сохраняем…';
    const result=await api(editing?'/api/edit':'/api/publish',fields);
    if(result.cleanupFailed)alert('Материал обновлён, но часть старых файлов осталась в приватном хранилище.');
    location.assign('file.html?id='+result.id);
  }catch(e){report.textContent=e.message;}
  finally{controls.disabled=false;busy=false;}
};
