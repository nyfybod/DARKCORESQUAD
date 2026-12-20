import {readdirSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

export const root = import.meta.dirname;
export const categories = ['RAT','STEALER','TOOLS','OTHER'];
const official = new Set(['https://code.visualstudio.com/download','https://www.gimp.org/downloads/']);
const assets = new Set(['core.webp','mark.svg','grid.css','review.md','DARKCORE.zip']);
const artDigest = '9f411311715af87e906780e851b97b75623d613f53370b1bed767a75fe1a05b0';
export function artVerified() {
  return createHash('sha256').update(readFileSync(join(root,'DARKCORE.zip'))).digest('hex') === artDigest;
}

function readFields(text) {
  const values = Object.create(null);
  let current = '';
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const field = line.match(/^\s*(hashtag|description|pass|link)\s*=\s*(.*)$/i);
    if (field) {
      current = field[1].toLowerCase();
      if (current in values) throw Error('Поле повторяется — ' + current);
      values[current] = field[2].trim();
    } else if (current === 'description') {
      values.description += '\n' + line;
    } else if (line.trim()) throw Error('Неизвестная строка в описании');
  }
  const tag = values.hashtag?.toUpperCase();
  if (!categories.includes(tag)) throw Error('В hashtag нужно оставить одну категорию');
  const description = values.description?.trim();
  if (!description || description.length > 8000) throw Error('В description нужно от 1 до 8000 символов');
  if (/(?:https?:\/\/|www\.)/i.test(description)) throw Error('Для ссылок предусмотрено поле link');
  return {tag,description,link:values.link || '',pass:values.pass || ''};
}

function readItem(folder) {
  const dir = join(root,'materials',folder);
  const names = readdirSync(dir,{withFileTypes:true}).filter(f => f.isFile()).map(f => f.name);
  const txt = names.filter(name => /\.txt$/i.test(name));
  if (txt.length !== 1) throw Error('Нужен один текстовый файл .txt');
  const path = join(dir,txt[0]);
  const stat = statSync(path);
  if (stat.size > 65536) throw Error('Текстовый файл больше 64 КиБ');
  const {tag,description,link,pass} = readFields(new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(path)));
  const guide = tag === 'RAT' || tag === 'STEALER';
  if (guide && (link || pass)) throw Error('В памятках поля link и pass должны быть пустыми');
  if (link && !assets.has(link) && !official.has(link)) throw Error('Источник отсутствует в списке проверенных материалов');
  if (pass && link !== 'DARKCORE.zip') throw Error('Пароль предусмотрен для архива с эмблемами');
  if (link === 'DARKCORE.zip' && !artVerified()) throw Error('Состав архива эмблем изменился');
  const id = Buffer.from(folder).toString('base64url');
  const images = names.filter(n => /\.(png|jpe?g|webp)$/i.test(n)).sort((a,b) =>
    Number(/^cover\./i.test(b))-Number(/^cover\./i.test(a)) || a.localeCompare(b,'ru',{numeric:true})
  ).slice(0,9);
  const photos = images.map((_,i) => '/media/' + id + '/' + i);
  if (!photos.length) {
    if (link === 'DARKCORE.zip') photos.push('core.webp','winter.webp','mark.svg');
    if (link === 'core.webp' || link === 'mark.svg') photos.push(link);
  }
  const local = assets.has(link);
  const item = {id,title:folder,tag,description,photos,guide,link,pass,local,
    size:local ? statSync(join(root,link)).size : null};
  return {item,images:images.map(n => join(dir,n)),modified:stat.mtimeMs};
}

export function scan() {
  const records = [];
  const errors = [];
  for (const entry of readdirSync(join(root,'materials'),{withFileTypes:true})) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    try { records.push(readItem(entry.name)); }
    catch (e) { errors.push(entry.name + ' — ' + e.message); }
  }
  records.sort((a,b) => b.modified-a.modified || a.item.title.localeCompare(b.item.title,'ru'));
  return {records,errors};
}
if (import.meta.main) {
  const {records,errors} = scan();
  console.log('Материалов —',records.length);
  for (const e of errors) console.error(e);
  if (errors.length) process.exitCode = 1;
}
