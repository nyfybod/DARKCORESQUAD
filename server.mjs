import {createServer} from 'node:http';
import {createReadStream, existsSync, mkdirSync, statSync, readdirSync} from 'node:fs';
import {join, extname} from 'node:path';
import {randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {root, scan, artVerified, categories} from './materials.mjs';

if (existsSync(join(root,'.env'))) process.loadEnvFile(join(root,'.env'));
const {DISCORD_CLIENT_ID:clientId, DISCORD_CLIENT_SECRET:secret} = process.env;
const configured = Boolean(clientId && secret);
const port = 8787;
const origin = 'http://127.0.0.1:' + port;
const callback = origin + '/auth/discord/callback';
const dir = join(root,'data');
mkdirSync(dir,{recursive:true});
const db = new DatabaseSync(join(dir,'community.sqlite'));
db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
db.exec([
  'CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT NOT NULL, user TEXT REFERENCES users(id), body TEXT NOT NULL, created INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS by_item ON comments(item,id)',
  'CREATE TABLE IF NOT EXISTS reactions (item TEXT NOT NULL, user TEXT REFERENCES users(id), kind TEXT NOT NULL, PRIMARY KEY(item,user))'
].join(';'));

const sessions = new Map(), pending = new Map();
const token = () => randomBytes(32).toString('hex');
const cookie = (key,value,age) => key+'='+value+'; Path=/; Max-Age='+age+'; HttpOnly; SameSite=Lax';
const readCookie = (req,name) => req.headers.cookie?.split(/;\s*/).find(c => c.startsWith(name+'='))?.slice(name.length+1);
function active(store,id) {
  const value = store.get(id);
  if (value && value.expires > Date.now()) return value;
  store.delete(id);
}
setInterval(() => {
  for (const map of [sessions,pending]) for (const key of map.keys()) active(map,key);
},60000).unref();

function json(res,value,status=200) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(value));
}
function error(res,status,message) { json(res,{error:message},status); }
function redirect(res,url) {
  res.writeHead(303,{Location:url});
  res.end();
}
function beginLogin(res,url) {
  if (!configured) return error(res,503,'Discord ещё не настроен.');
  const state = token(), nonce = token();
  const id = url.searchParams.get('item');
  const back = id && /^[\w-]{1,400}$/.test(id) ? '/file.html?id='+id : '/catalog.html';
  pending.set(nonce,{state,back,expires:Date.now()+600000});
  res.setHeader('Set-Cookie',cookie('dcs_auth',nonce,600));
  const params = new URLSearchParams({response_type:'code',client_id:clientId,redirect_uri:callback,scope:'identify',state});
  redirect(res,'https://discord.com/oauth2/authorize?'+params);
}
async function finishLogin(req,res,url) {
  const nonce = readCookie(req,'dcs_auth');
  const attempt = active(pending,nonce);
  pending.delete(nonce);
  const clear = cookie('dcs_auth','',0);
  res.setHeader('Set-Cookie',clear);
  if (!configured || !attempt || attempt.state !== url.searchParams.get('state')) {
    return error(res,400,'Ссылка входа недействительна. Начни вход на сайте заново.');
  }
  const code = url.searchParams.get('code');
  if (!code) return redirect(res,attempt.back+'#cancelled');
  try {
    const exchange = await fetch('https://discord.com/api/oauth2/token',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
      body:new URLSearchParams({client_id:clientId,client_secret:secret,grant_type:'authorization_code',code,redirect_uri:callback})
    });
    if (!exchange.ok) throw Error();
    const {access_token} = await exchange.json();
    if (!access_token) throw Error();
    const response = await fetch('https://discord.com/api/v10/users/@me',{
      headers:{Authorization:'Bearer '+access_token},redirect:'error',signal:AbortSignal.timeout(12000)
    });
    if (!response.ok) throw Error();
    const {id,username,global_name} = await response.json();
    const name = global_name || username;
    if (!/^\d{15,22}$/.test(id) || typeof name !== 'string' || !name) throw Error();
    db.prepare('INSERT INTO users VALUES (?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name').run(id,name);
    sessions.delete(readCookie(req,'dcs_session'));
    const sid=token();
    sessions.set(sid,{id,name,expires:Date.now()+86400000});
    res.setHeader('Set-Cookie',[clear,cookie('dcs_session',sid,86400)]);
    redirect(res,attempt.back);
  } catch {
    redirect(res,attempt.back+'#login-failed');
  }
}

const kinds=['like','fire','heart','useful'];
function discussion(item,user,before) {
  const rows=db.prepare('SELECT c.id, c.user, c.created, c.body, u.name FROM comments c JOIN users u ON u.id=c.user WHERE c.item=? AND c.id<? ORDER BY c.id DESC LIMIT 31').all(item,before);
  const stats=db.prepare('SELECT kind, COUNT(*) AS count FROM reactions WHERE item=? GROUP BY kind').all(item);
  const mine=user && db.prepare('SELECT kind FROM reactions WHERE item=? AND user=?').get(item,user.id);
  return {
    comments:rows.slice(0,30).map(({user:author,...rest})=>({...rest,mine:user?.id===author})),
    more:rows.length>30,count:db.prepare('SELECT count(*) AS n FROM comments WHERE item=?').get(item).n,
    reactions:Object.fromEntries(stats.map(s=>[s.kind,s.count])),mine:mine?.kind || null
  };
}
async function write(req,res,path,user,sid) {
  if (req.headers.origin!==origin || req.headers['content-type']?.split(';')[0]!=='application/json') {
    return error(res,403,'Запрос отклонён.');
  }
  if (!user) return error(res,401,'Войди через Discord.');
  if (path==='/api/logout') {
    sessions.delete(sid);
    res.setHeader('Set-Cookie',cookie('dcs_session','',0));
    return json(res,{ok:true});
  }
  if (!['/api/comment','/api/delete','/api/reaction'].includes(path)) return error(res,404,'Не найдено');
  const length=Number(req.headers['content-length']);
  if (!Number.isInteger(length) || length>16384) return error(res,413,'Слишком большой запрос');
  const chunks=[];
  for await (const part of req) chunks.push(part);
  let body;
  try { body=JSON.parse(Buffer.concat(chunks).toString()); }
  catch { return error(res,400,'Неверный формат запроса'); }
  const item=body?.item;
  if (!scan().records.some(r => r.item.id===item)) return error(res,404,'Материал не найден');
  if (path==='/api/comment') {
    const text=typeof body.text==='string' ? body.text.trim() : '';
    if (!text || text.length>1500) return error(res,400,'Длина комментария — от 1 до 1500 символов.');
    if (/(?:https?:\/\/|www\.)/i.test(text)) return error(res,400,'Оставь комментарий без ссылок.');
    if (user.lastComment>Date.now()-3000) return error(res,429,'Подожди три секунды перед отправкой.');
    db.prepare('INSERT INTO comments(item,user,body,created) VALUES(?,?,?,?)').run(item,user.id,text,Date.now());
    user.lastComment=Date.now();
  } else if (path==='/api/delete') {
    if (!Number.isSafeInteger(body.id)) return error(res,400,'Неверный номер комментария');
    const deleted=db.prepare('DELETE FROM comments WHERE item=? AND user=? AND id=?').run(item,user.id,body.id);
    if (!deleted.changes) return error(res,403,'Можно удалить только свой комментарий.');
  } else {
    if (body.kind===null) db.prepare('DELETE FROM reactions WHERE item=? AND user=?').run(item,user.id);
    else if (kinds.includes(body.kind)) {
      db.prepare('INSERT INTO reactions VALUES (?,?,?) ON CONFLICT(item,user) DO UPDATE SET kind=excluded.kind').run(item,user.id,body.kind);
    } else return error(res,400,'Неизвестная реакция');
  }
  json(res,discussion(item,user,Number.MAX_SAFE_INTEGER));
}

const staticFiles=new Set(['index.html','about.html','catalog.html','file.html','app.js','config.js','catalog.js','style.css',
  'mark.svg','core.webp','frost.webp','winter.webp','winter.mp4','grid.css','review.md','DARKCORE.zip',
  ...readdirSync(join(root,'fonts')).filter(f=>f.endsWith('.woff2')).map(f=>'fonts/'+f)]);
const mime={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',md:'text/plain; charset=utf-8',
  zip:'application/zip',mp4:'video/mp4',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',svg:'image/svg+xml',woff2:'font/woff2'};
function sendFile(req,res,path) {
  const size=statSync(path).size;
  if (!size) return error(res,404,'Пустой файл');
  const ext=extname(path).slice(1).toLowerCase();
  let start=0,end=size-1;
  const range=req.headers.range;
  if (range) {
    const parts=/^bytes=(\d+)-(\d*)$/.exec(range);
    if (parts) {
      start=Number(parts[1]);
      if (parts[2]) end=Math.min(end,Number(parts[2]));
    }
    if (!parts || start>end) {
      res.writeHead(416,{'Content-Range':'bytes */'+size});
      return res.end();
    }
    res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size);
  }
  res.writeHead(range?206:200,{'Content-Type':mime[ext],'Accept-Ranges':'bytes','Content-Length':end-start+1});
  if (req.method==='HEAD') return res.end();
  const stream=createReadStream(path,{start,end});
  stream.on('error',()=>res.destroy());
  res.on('close',()=>stream.destroy());
  stream.pipe(res);
}

async function route(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'");
  if (req.headers.host!=='127.0.0.1:'+port) return error(res,403,'Открой '+origin);
  const url = new URL(req.url,origin);
  const path=url.pathname;
  const sid=readCookie(req,'dcs_session');
  const user=active(sessions,sid);
  if (req.method==='POST') return write(req,res,path,user,sid);
  if (!['GET','HEAD'].includes(req.method)) return error(res,405,'Метод не поддерживается.');
  if (path==='/auth/discord') return beginLogin(res,url);
  if (path==='/auth/discord/callback') return finishLogin(req,res,url);
  if (path==='/api/me') return json(res,{configured,user:user?{name:user.name}:null});
  if (path==='/api/catalog') {
    const {records,errors}=scan();
    if (errors.length) console.warn(errors.join('\n'));
    return json(res,{items:records.map(r=>r.item),categories});
  }
  if (path==='/api/discussion') {
    const id=url.searchParams.get('item');
    if (!scan().records.some(r=>r.item.id===id)) return error(res,404,'Материал не найден');
    const before=Number(url.searchParams.get('before')||Number.MAX_SAFE_INTEGER);
    if (!Number.isSafeInteger(before)) return error(res,400,'Неверная страница');
    return json(res,discussion(id,user,before));
  }
  const photo=/^\/media\/([\w-]+)\/([0-8])$/.exec(path);
  if (photo) {
    const image=scan().records.find(r=>r.item.id===photo[1])?.images[Number(photo[2])];
    if (image && statSync(image).size<=12*1024*1024) return sendFile(req,res,image);
  }
  const file=path==='/'?'index.html':path.slice(1);
  if (!staticFiles.has(file) || (file==='DARKCORE.zip' && !artVerified())) return error(res,404,'Не найдено');
  return sendFile(req,res,join(root,file));
}

createServer((req,res)=>route(req,res).catch(e=>{
  console.error(e.message);
  if (!res.headersSent) error(res,500,'Ошибка сервера.');
  else res.destroy();
})).listen(port,'127.0.0.1',()=>{
  console.log('DARKCORESQUAD  '+origin);
  console.log(configured?'Discord OAuth  '+callback:'Вход через Discord отключён. См. README.md.');
});
