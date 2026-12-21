import {cpSync,writeFileSync,mkdirSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {extname} from 'node:path';
import {scan,categories} from './materials.mjs';
const {records,errors}=scan();
if(errors.length) throw Error(errors.join('\n'));
mkdirSync('bundle',{recursive:true});
mkdirSync('public',{recursive:true});
for (const name of ['about.html','catalog.html','index.html','file.html','admin.html','admin.js','style.css','app.js','config.js','catalog.js','core.webp','mark.svg','winter.mp4','winter.webp','frost.webp','fonts']) {
  cpSync(name,'public/'+name,{recursive:true});
}
const guides = new Map([
  ['Как распознать RAT',['remote-access-safety.zip','9e414b80fed0ac774486ec242f38782b5035b3742241d332834d90c82cedc7aa']],
  ['Защита от стилеров',['account-safety.zip','959caedcfc96db02a259e9dd2b7e3fb6d5fd28b0fc44e70731e01dcb6b366ad4']]
]);
for(const {item,images} of records) {
  if (item.guide && guides.has(item.title)) {
    const [file,digest]=guides.get(item.title);
    const bytes=readFileSync(file);
    if (createHash('sha256').update(bytes).digest('hex')!==digest) throw Error('Unexpected guide contents');

    Object.assign(item,{link:file,size:bytes.length,local:true,pass:'darkcoresquad.vercel.app'});
  }
  if(item.local){
    item.downloadName=item.link;
    cpSync(item.link,'bundle/'+item.downloadName);
    item.link='/api/download?item='+item.id;
  }
  images.forEach((image,index)=>{
    if (statSync(image).size>12*1024*1024) throw Error('Image exceeds 12 MiB');
    const dest='media/'+item.id+'/'+index+extname(image);
    mkdirSync('public/media/'+item.id,{recursive:true});
    cpSync(image,'public/'+dest);
    item.photos[index]=dest;
  });
}
writeFileSync('bundle/seed.json', JSON.stringify({categories,items:records.map(r=>r.item)}));
console.log('Catalog entries:',records.length);
