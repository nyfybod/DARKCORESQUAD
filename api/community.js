import { get, head, put, del, BlobNotFoundError, BlobPreconditionFailedError } from '@vercel/blob';
import { randomBytes, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';

const origin='https://darkcoresquad.vercel.app';
const redirect_uri=origin+'/auth/discord/callback';
const {DISCORD_CLIENT_ID:client_id, DISCORD_CLIENT_SECRET:client_secret, ADMIN_DISCORD_ID:admin}=process.env;
const configured=Boolean(client_secret && client_id);
const token=()=>randomBytes(24).toString('hex');
const hash=value=>createHash('sha256').update(value).digest('hex');
const cookie=(key,value,age)=>'__Host-dcs-'+key+'='+value+'; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age='+age;
const privateFile={access:'private',addRandomSuffix:false};
const idPattern=/^[0-9a-f]{48}$/;
const urlPattern=/https?:\/\/|www\.|discord\.gg\/|t\.me\//i;
function requireThat(condition,status,message) {
  if (!condition) throw Object.assign(new Error(message),{status,publicMessage:message});
}
function seed() {
  return JSON.parse(readFileSync('bundle/seed.json','utf8'));
}
async function load(path) {
  const blob=await get(path,{access:'private',useCache:false});
  if (!blob) return {};
  return {value:await new Response(blob.stream).json()};
}
async function save(path,data,opts={}) {
  await put(path,JSON.stringify(data),{...privateFile,contentType:'application/json',...opts});
}
// Reject stale writes instead of replacing another visitor's update.
async function update(path,init,change) {
  for(let i=0;i<4;i++) {
    // The storage API's ETag must describe the version before the read.
    // HTTP GET can return a quoted or transformed ETag.
    let etag;
    try {
      etag=(await head(path)).etag;
      requireThat(etag,503,'Хранилище не вернуло версию записи.');
    } catch (e) {
      if (!(e instanceof BlobNotFoundError)) throw e;
    }
    const {value}=await load(path);
    if(Boolean(etag)!==(value!==undefined)) continue;
    const next=value??init();
    change(next);
    try {
      await save(path,next,etag?{allowOverwrite:true,ifMatch:etag}:{allowOverwrite:false});
      return next;
    } catch (e) {
      if (!(e instanceof BlobPreconditionFailedError) && (etag || (await load(path)).value===undefined)) throw e;
    }
  }
  console.warn('Blob write conflict after 4 attempts');
  requireThat(false,409,'Не удалось сохранить изменения. Обнови список и повтори действие.');
}
function go(res,url) {
  res.statusCode=303;
  res.setHeader('Location',url);
  res.end();
}
function readCookie(req,key) {
  const prefix='__Host-dcs-'+key+'=';
  const value=req.headers.cookie?.split(/;\s*/).find(c=>c.startsWith(prefix))?.slice(prefix.length);
  return idPattern.test(value||'')?value:null;
}
async function login(req,res,query) {
  requireThat(configured,503,'Discord ещё не подключён.');
  if(query.op==='discord') {
    const state=token();
    const item=/^[\w-]{1,400}$/.test(query.item||'')?query.item:'';
    res.setHeader('Set-Cookie',[cookie('state',state,600),cookie('return',item,600)]);
    return go(res,'https://discord.com/oauth2/authorize?'+new URLSearchParams({response_type:'code',client_id,redirect_uri,scope:'identify',state}));
  }
  const state=readCookie(req,'state');
  const item=req.headers.cookie?.match(/(?:^|;\s*)__Host-dcs-return=([\w-]{1,400})(?:;|$)/)?.[1];
  const back=item==='admin'?'/admin.html':item?'/file.html?id='+item:'/catalog.html';
  const clear=[cookie('state','',0),cookie('return','',0)];
  res.setHeader('Set-Cookie',clear);
  requireThat(state && state===query.state,400,'Ссылка входа недействительна.');
  if(!query.code) return go(res,back+'#cancelled');
  try {
    const exchange=await fetch('https://discord.com/api/oauth2/token',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
      body:new URLSearchParams({client_id,client_secret,redirect_uri,code:query.code,grant_type:'authorization_code'})
    });
    if(!exchange.ok) throw Error();
    const {access_token}=await exchange.json();
    if(!access_token) throw Error();
    const profile=await fetch('https://discord.com/api/v10/users/@me',{
      headers:{Authorization:'Bearer '+access_token},redirect:'error',signal:AbortSignal.timeout(10000)
    });
    if(!profile.ok) throw Error();
    const {id,username,global_name,avatar,discriminator}=await profile.json();
    const name=global_name||username;
    if(typeof id!=='string'||!/^\d{15,22}$/.test(id)||!name) throw Error();
    if(typeof username!=='string'||!username) throw Error();
    const defaultIndex=/^[0-9]{4}$/.test(discriminator) && Number(discriminator)
      ? Number(discriminator)%5 : Number((BigInt(id)>>22n)%6n);
    const avatarPath=typeof avatar==='string' && /^(?:a_)?[0-9a-f]{32}$/i.test(avatar)
      ? 'avatars/'+id+'/'+avatar+'.webp?size=128' : 'embed/avatars/'+defaultIndex+'.png';
    await remember({id,name,username,avatarPath},true);
    const sid=token();
    await save('sessions/'+hash(sid)+'.json',{id,name,expires:Date.now()+86400000},{ttlDays:1});
    res.setHeader('Set-Cookie',[...clear,cookie('session',sid,86400)]);
    go(res,back);
  } catch {
    go(res,back+'#login-failed');
  }
}
const membersPath='community/members.json';
const postsPath='catalog/posts.json';
const discussionPath=id=>'discussion/'+hash(id)+'.json';
const ownerOf=user=>Boolean(admin && user && user.id===admin);
const discordId=id=>typeof id==='string' && /^\d{15,22}$/.test(id);
function banned(member) {
  return member?.until===-1 || member?.until>Date.now();
}
async function remember(user,login=false) {
  if (!user) return;
  if (!login) {
    const member=(await load(membersPath)).value?.[user.id];
    if (member?.seen) return member;
  }
  const members=await update(membersPath,()=>({}),rows=>{
    const row=rows[user.id]??={};
    row.name=user.name;
    if(login) {
      row.username=user.username;
      row.avatarPath=user.avatarPath;
    }
    row.seen=Date.now();
  });
  return members[user.id];
}
async function moderate(body) {
  const {id,hours}=body;
  requireThat(discordId(id) && id!==admin && [0,24,168,-1].includes(hours),400,'Проверь пользователя и срок ограничения.');
  const result=await update(membersPath,()=>({}),members=>{
    const row=members[id]??={};
    row.until=hours>0 ? Date.now()+hours*3600000 : hours;
    row.reason=hours ? field(body.reason,180,false) : '';
  });
  return {id,...result[id],banned:banned(result[id])};
}
async function directory() {
  const members=(await load(membersPath)).value||{};
  // Old sessions did not create profiles. Recover only recorded discussion participants.
  const {items}=await catalog();
  for(let i=0;i<items.length;i+=6) {
    const threads=await Promise.all(items.slice(i,i+6).map(item=>load(discussionPath(item.id))));
    for (const {value} of threads) {
      if(!value) continue;
      for(const comment of value.comments) {
        const row=members[comment.author]??={};
        row.name ||= comment.name;
        row.comments=(row.comments||0)+1;
      }
      for(const id of Object.keys(value.reactions)) {
        const row=members[id]??={};
        row.reactions=(row.reactions||0)+1;
      }
    }
  }
  return Object.entries(members).map(([id,row])=>({id,...row,banned:banned(row),owner:id===admin}))
    .sort((a,b)=>(b.seen||0)-(a.seen||0));
}
function merged(initial,posts) {
  const originals=new Set(initial.items.map(i=>i.id));
  const overrides=new Map(posts.map(p=>[p.id,p]));
  return [...posts.filter(p=>!originals.has(p.id)),...initial.items.map(p=>overrides.get(p.id)||p)]
    .filter(p=>!p.purged && !p.removed);
}
async function catalog() {
  const initial=seed();
  const posts=(await load(postsPath)).value||[];
  const items=merged(initial,posts);
  const guides=new Map(items.filter(i=>i.guide && i.downloadName?.endsWith('-safety.zip') && i.pass).map(i=>[i.tag,i]));
  for(const item of items) {
    const guide=item.includeGuide && guides.get(item.tag);
    if(guide && guide.id!==item.id) {
      const {link,pass,downloadName,size}=guide;
      item.supplement={link,pass,downloadName,size};
    }
  }
  return {categories:initial.categories,items};
}
function attachmentPaths(item) {
  const paths=[];
  for(const src of item.photos||[]) {
    const id=src.match(/^\/api\/media\?id=([0-9a-f]{48})$/)?.[1];
    if(id) paths.push('photos/'+id+'.webp');
  }
  const note=item.link?.match(/^\/api\/text\?id=([0-9a-f]{48})$/)?.[1];
  if(note) paths.push('notes/'+note+'.json');
  return paths;
}
function setGuideOptions(item,body) {
  delete item.supplement;
  const raw=item.guide?(body.documentation??item.documentation??''):'';
  requireThat(typeof raw==='string' && raw.length<=600,400,'Проверь ссылку на документацию.');
  const url=raw.trim();
  if(url) {
    const allowed=[
      /^https:\/\/attack\.mitre\.org\/(?:techniques|mitigations|tactics|software|groups|datasources)\/[a-zA-Z0-9/-]+$/,
      /^https:\/\/learn\.microsoft\.com\/(?:[a-z]{2}-[a-z]{2}\/)?(?:defender|security|windows\/security|entra)\/[a-z0-9_/-]+$/i,
      /^https:\/\/(?:cheatsheetseries\.owasp\.org\/cheatsheets\/[a-zA-Z0-9_-]+\.html|owasp\.org\/www-project-[a-zA-Z0-9_-]+\/?)$/,
      /^https:\/\/www\.cisa\.gov\/(?:news-events|resources-tools)\/[a-z0-9/-]+$/,
      /^https:\/\/(?:www\.)?mediafire\.com\/file\/[a-zA-Z0-9]+\/[a-zA-Z0-9_-]+(?:\/file)?$/i,
      /^https:\/\/csrc\.nist\.gov\/(?:pubs|glossary)\/[a-zA-Z0-9_/-]+$/,
      /^https:\/\/(?:www\.)?mega\.nz\/(?:file|folder)\/[a-zA-Z0-9_-]+$/i,
      /^https:\/\/(?:www\.)?mega\.nz\/#![a-zA-Z0-9_-]+$/i
    ];
    requireThat(!/[\s\\]/.test(url) && allowed.some(re=>re.test(url.split('#')[0])) &&
      /^[-a-zA-Z0-9_:.]*$/.test(url.includes('#')?url.slice(url.indexOf('#')+1):''),
      400,'Укажи прямую HTTPS-ссылку на статью из поддерживаемого раздела без параметров.');
  }
  item.documentation=url;
  item.includeGuide=item.guide && (body.includeGuide??item.includeGuide)===true;
}
function assertRevision(item,body) {
  requireThat(item && (item.revision||0)===body.revision,409,'Материал уже изменён. Обнови список и открой его заново.');
}
async function changePost(op,body) {
  const initial=seed();
  if(op==='remove')requireThat(body.confirmed===true,400,'Обнови панель и подтверди удаление поста.');
  const before=(await catalog()).items.find(i=>i.id===body.id);
  assertRevision(before,body);
  const revision=body.revision+1;
  let next={...before,revision};
  if(op==='edit') {
    const {tag,photos,attachment}=body;
    requireThat(initial.categories.includes(tag) && Array.isArray(photos) && photos.length<=9 &&
      photos.every(s=>typeof s==='string' && (before.photos.includes(s)||idPattern.test(s))),
      400,'Проверь категорию и фотографии.');
    next.title=field(body.title,160);
    next.summary=field(body.summary,220);
    next.description=field(body.description,8000);
    next.tag=tag;
    next.guide=['RAT','STEALER'].includes(tag);
    setGuideOptions(next,body);
    next.photos=photos.map(s=>idPattern.test(s)?'/api/media?id='+s:s);
    requireThat(['keep','remove','replace'].includes(attachment),400,'Выбери действие с файлом.');
    if (attachment==='keep' && before.link && tag!==before.tag && (next.guide||before.guide) && !before.link.startsWith('/api/text?')) {
      requireThat(false,400,'При смене раздела памятки убери или замени исходное вложение.');
    }
    if (attachment!=='keep') {
      Object.assign(next,{link:'',pass:'',local:false,size:null,downloadName:''});
      if (attachment==='replace') {
        const note=field(body.note,50000);
        requireThat(Buffer.byteLength(note)<=50000,413,"Текстовый файл больше 50 КБ.");
        const key=token();
        await save('notes/'+key+'.json',{note});
        Object.assign(next,{link:'/api/text?id='+key,local:true,size:Buffer.byteLength(note)});
      }
    }
    next.updatedAt=Date.now();
  } else {
    requireThat(op==='remove',400,'Неизвестное действие.');
    // Only built-in entries need a marker so that a rebuild cannot bring them back.
    next=initial.items.some(p=>p.id===before.id)?{id:before.id,purged:true,revision}:null;
  }
  const posts=await update(postsPath,()=>[],rows=>{
    assertRevision(merged(initial,rows).find(i=>i.id===body.id),body);
    const index=rows.findIndex(i=>i.id===body.id);
    if(!next) rows.splice(index,1);
    else if(index>=0) rows[index]=next;
    else rows.push(next);
  });
  const retained=new Set(merged(initial,posts).flatMap(attachmentPaths));
  const stale=attachmentPaths(before).filter(key=>!retained.has(key));
  if(op==='remove') stale.push(discussionPath(before.id));
  const results=await Promise.allSettled(stale.map(key=>del(key)));
  return {id:before.id,deleted:op==='remove',cleanupFailed:results.some(r=>r.status==='rejected')};
}
async function delivery(op,q,res) {
  const {items}=await catalog();
  if (op==='download') {
    const item=items.find(i=>i.id===q.item);
    const original=seed().items.find(i=>i.id===q.item);
    requireThat(original?.downloadName && item?.link===original.link,404,'Не найдено');
    res.setHeader('Content-Type','application/octet-stream');
    res.setHeader('Content-Disposition','attachment; filename="'+original.downloadName+'"');
    return res.end(readFileSync('bundle/'+original.downloadName));
  }
  requireThat(typeof q.id==='string' && idPattern.test(q.id),404,'Не найдено');
  if(op==='media'){
    requireThat(items.some(i=>i.photos.includes('/api/media?id='+q.id)),404,'Фото недоступно.');
    const image=await get('photos/'+q.id+'.webp',{access:'private'});
    requireThat(image,404,'Не найдено');
    res.setHeader('Content-Type','image/webp');
    return res.end(Buffer.from(await new Response(image.stream).arrayBuffer()));
  }
  requireThat(items.some(i=>i.link==='/api/text?id='+q.id),404,'Файл недоступен.');
  const {value}=await load('notes/'+q.id+'.json');
  requireThat(value,404,'Не найдено');
  res.setHeader('Content-Type','text/plain; charset=utf-8');
  res.setHeader('Content-Disposition','attachment; filename="notes.txt"');
  return res.end(value.note);
}

function field(value,max,required=true) {
  const text=typeof value==='string'?value.trim():'';
  requireThat((text||!required)&&text.length<=max&&!urlPattern.test(text)&&!text.includes('\0'),400,'Проверь длину полей. Допускается обычный текст без ссылок.');
  return text;
}
async function uploadImage(data) {
  requireThat(typeof data==='string' && data.length<4100000,413,'Слишком большое изображение.');
  let bytes;
  try {
    const image=sharp(Buffer.from(data,'base64'),{limitInputPixels:24000000,failOn:'error'});
    const meta=await image.metadata();
    if(!['png','webp','jpeg'].includes(meta.format)||meta.pages>1) throw Error();
    bytes=await image.rotate().resize(1800,1800,{fit:'inside',withoutEnlargement:true}).webp({quality:86}).toBuffer();
  } catch {requireThat(false,400,'Выбери статичное изображение PNG, WebP или JPEG.');}
  const key=token();
  await put('photos/'+key+'.webp',bytes,{...privateFile,contentType:'image/webp'});
  return {key};
}
async function publish(body) {
  const id=token();
  const {tag,photos}=body;
  requireThat(seed().categories.includes(tag) && Array.isArray(photos) && photos.length<=9 &&
    photos.every(k=>typeof k==='string'&&idPattern.test(k)),400,'Проверь категорию и фотографии.');
  const title=field(body.title,160),summary=field(body.summary,220),description=field(body.description,8000);
  const note=field(body.note,50000,false);
  requireThat(Buffer.byteLength(note)<=50000,413,"Текстовый файл больше 50 КБ.");
  const item={id,createdAt:Date.now(),title,tag,description,summary,guide:['RAT','STEALER'].includes(tag),
    photos:photos.map(k=>'/api/media?id='+k),local:Boolean(note),link:note?'/api/text?id='+id:'',size:Buffer.byteLength(note)};
  setGuideOptions(item,body);
  if(note) await save('notes/'+id+'.json',{note});
  await update(postsPath,()=>[],posts=>{posts.unshift(item);});
  return {id};
}
const empty=()=>({comments:[],reactions:{},seq:0});
function view(d,user,before) {
  const visible=d.comments.filter(c=>c.id<before);
  const counts={};
  for(const kind of Object.values(d.reactions)) counts[kind]=(counts[kind]||0)+1;
  return {comments:visible.slice(0,30).map(({author,...c})=>({...c,mine:user?.id===author,...(ownerOf(user)?{author}:{})})),
    count:d.comments.length,more:visible.length>30,reactions:counts,mine:d.reactions[user?.id]||null};
}
function interact(data,op,user,body) {
  if(op==='reaction') {
    requireThat([null,'like','fire','heart','useful'].includes(body.kind),400,'Неизвестная реакция.');
    if(body.kind===null) delete data.reactions[user.id];
    else data.reactions[user.id]=body.kind;
  } else if(op==='delete') {
    const idx=data.comments.findIndex(c=>c.id===body.id&&(ownerOf(user)||c.author===user.id));
    requireThat(idx>=0,403,'Можно удалить только свой комментарий.');
    data.comments.splice(idx,1);
  } else {
    const text=field(body.text,1500);
    const previous=data.comments.find(c=>c.author===user.id);
    requireThat(!previous||Date.now()-previous.created>=3000,429,'Подожди три секунды.');
    data.comments.unshift({id:++data.seq,author:user.id,name:user.name,body:text,created:Date.now()});
  }
}
async function handle(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  const q=req.query,op=q.op;
  const post=req.method==='POST';
  const manage=['edit','remove','ban'];
  const mutations=[...manage,'publish','image','reaction','comment','delete','logout'];
  requireThat(mutations.includes(op)?post:req.method==='GET',405,'Метод недоступен.');
  if(post)requireThat(req.headers.origin===origin&&req.headers['content-type']?.split(';')[0]==='application/json',403,'Запрос отклонён.');
  if(op==='discord'||op==='callback')return login(req,res,q);
  if(op==='catalog') return res.json(await catalog());
  if(['text','download'].includes(op) && req.headers['sec-fetch-mode']==='navigate' && q.accepted!=='1') {
    const {items}=await catalog();
    const item=items.find(i=>op==='download'?i.id===q.item && i.downloadName:i.link==='/api/text?id='+q.id);
    requireThat(item,404,'Файл недоступен.');
    return go(res,'/file.html?id='+encodeURIComponent(item.id)+'&access=file');
  }
  if(['media','text','download'].includes(op))return delivery(op,q,res);
  const sid=readCookie(req,'session');
  const path=sid?'sessions/'+hash(sid)+'.json':null;
  const session=configured&&path?(await load(path)).value:null;
  const user=session?.expires>Date.now()?session:null;
  const owner=ownerOf(user);
  if(op==='me'){
    const member=await remember(user);
    return res.json({configured,user:user?{name:user.name,admin:owner,commentBan:banned(member)?member.until:0}:null});
  }
  if(manage.includes(op)||op==='users'||op==='manage'){
    requireThat(user,401,'Войди через Discord.');
    requireThat(owner,403,'Доступ только для владельца.');
    if(op==='manage')return res.json(await catalog());
    if(op==='users')return res.json({users:await directory()});
    requireThat(req.body && typeof req.body==='object',400,'Неверный запрос.');
    return res.json(op==='ban'?await moderate(req.body):await changePost(op,req.body));
  }
  if(post) requireThat(user,401,'Войди через Discord.');
  if(op==='logout') {
    await del(path);
    res.setHeader('Set-Cookie',cookie('session','',0));
    return res.json({ok:true});
  }
  const body=post?req.body:null;
  if(post)requireThat(body&&typeof body==='object',400,'Неверный запрос.');
  if(op==='image'||op==='publish') {
    requireThat(owner,403,'Только владелец может добавлять материалы.');
    return res.json(op==='image'?await uploadImage(body.data):await publish(body));
  }
  requireThat(['discussion','reaction','comment','delete'].includes(op),404,'Не найдено');
  const item=post?body.item:q.item;
  requireThat((await catalog()).items.some(i=>i.id===item),404,'Нет такого материала.');
  if(op==='comment') {
    const member=await remember(user);
    requireThat(!banned(member),403,'Возможность комментировать ограничена владельцем.');
  }
  const key=discussionPath(item);
  const data=post?await update(key,empty,d=>interact(d,op,user,body)):(await load(key)).value||empty();
  return res.json(view(data,user,Number(q.before||Number.MAX_SAFE_INTEGER)));
}
export default async function handler(req,res) {
  try {await handle(req,res);}
  catch(e) {
    if(!e.publicMessage) console.error('Community API',e.name,e.code);
    res.status(e.publicMessage?e.status:500).json({error:e.publicMessage||'Не удалось обработать запрос.'});
  }
}
