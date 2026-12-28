(()=>{
'use strict';
const APP=54897590, LAB=243347949, CLIENT=166540421, CUT=Date.parse('2026-10-01T00:00:00+03:00')/1000;
const words=['анонс','цена','стоимость','запись','ссылка','записаться'];
const protect=['посетили','благодарим','побывали','поделиться','в фотоальбоме','фотоальбом:','Фото:','Многопутешественников','Многопутешественники','Больше фото:','познакомились'];
const tags='КвестФигуркиМП ЧтопосмотретьМП чтоПосмотреть_МП ГородаМП ОтзывыМП ПоездкиМП ХрамыМП МузеиМП АрхитектураМП ГеоАлфавитМП ФотомарафонМП Фотомарафон_МП МирМП фотоМП МарафонМП ЖанроваяСкульптураМП КопилкаМП ТематическиеМузеиМП'.split(' ').map(s=>'#'+s);
const hits=/(?:^|[^\p{L}\p{M}\p{N}_])(анонс|цена|стоимость|запись|ссылка|записаться)(?![\p{L}\p{M}\p{N}_])/iu;
const kept=/(?:^|[^\p{L}\p{M}\p{N}_])(?:посетили|благодарим|побывали|поделиться|в\s+фотоальбоме|фотоальбом(?=\s*:)|фото(?=\s*:)|многопутешественников|многопутешественники|познакомились)(?![\p{L}\p{M}\p{N}_])/iu;
const hash=/#\s*[\p{L}\p{M}\p{N}_]*мп(?![\p{L}\p{M}\p{N}_])|#(?:ЦифровойКодЛета|ПалитраМногопутешественника)(?![\p{L}\p{M}\p{N}_])/iu;
class Halt extends Error {}
function check(ok,msg){if(!ok)throw new Halt(msg)}
const positive=x=>Number.isSafeInteger(x)&&x>0;
const normalize=s=>s.normalize('NFC').replace(/[\u200B-\u200D\uFEFF]/gu,'');
function match(text,pattern=hits){
 if(typeof text!=='string')return '';
 const s=normalize(text);
 if(kept.test(s)||hash.test(s)||(/(?:благотворительн|бесплатн)/iu.test(s)&&/запис/iu.test(s)))return '';
 return pattern.exec(s)?.[1]||'';
}
// This field may be omitted. When present it must be a positive, typed flag.
// The separate community role check still runs before each confirmed operation.
function deleteDenied(p){
 return p!=null&&Object.prototype.hasOwnProperty.call(p,'can_delete')&&p.can_delete!==true&&p.can_delete!==1;
}
function candidate(p,except){
 if(deleteDenied(p))return '';
 return previewMatch(p,except);
}
function previewMatch(p,except,published=false,pattern=hits){
 if(!positive(p?.id)||!positive(p.date)||p.date>=CUT||except.has(p.id)||p.is_pinned||p.is_deleted||p.copy_history||
    p.post_type!=='post'||p.marked_as_ads||(p.postponed_id&&!published)||
    p.from_id!==p.owner_id||!Array.isArray(p.attachments??[]))return '';
 for(const a of p.attachments||[]){
   if(!a?.type||!a[a.type]||a.type==='photo'&&(a.photo.owner_id!==p.owner_id||!positive(a.photo.id)))return '';
 }
 return match(p.text,pattern);
}
function cases(){
 let count=0;
 function ok(b){check(b,'Не прошла локальная проверка № '+(count+1));count++}
 for(const w of words){
   const f={id:1,date:CUT-1,text:w,owner_id:-LAB,from_id:-LAB,post_type:'post'};
   const old=p=>candidate({...f,...p},new Set());
   ok(old({})===w);ok(match(w.toUpperCase()+': 100').toLowerCase()===w);
   ok(!old({date:CUT}));ok(!old({date:CUT+1}));ok(!old({is_pinned:1}));
   ok(!old({copy_history:[{}]}));ok(!old({can_delete:0}));ok(!candidate(f,new Set([1])));
   ok(!old({attachments:[{type:'photo',photo:{id:5,owner_id:1}}]}));
   for(const s of [...protect,...tags,'#Другое_мп','#МарафонМП#ЖанроваяСкульптураМП','В\nФОТОАЛЬБОМЕ','фото :','ФОТОАЛЬБОМ :','#МП','#ЦифровойКодЛета','#ПалитраМногопутешественника'])ok(!match(w+' · '+s));
 }
 for(const s of ['сцена','себестоимость','видеозапись','рассылка','перезаписаться','анонсы','бесплатная запись','благотворительная запись'])ok(!match(s));
 ok(match('прошёл анонс')==='анонс');ok(match('прошел цена')==='цена');
 return count;
}
function identity(p,g){
 check(p?.owner_id===-g&&positive(p.id)&&positive(p.date)&&!p.is_deleted,'Не удалось подтвердить стену и номер поста.');
 return p;
}
// Compare stable media fields. Ordinary link targets remain significant.
// Keep all values in memory only. Diagnostics contain field names, never URLs or tokens.
function documentInfo(x){
 if(!positive(x?.id)||!Number.isSafeInteger(x.owner_id)||x.owner_id===0||
    typeof x.title!=='string'||!x.title.trim()||typeof x.ext!=='string'||
    !Number.isSafeInteger(x.size)||x.size<0||!positive(x.date)||!positive(x.type))return null;
 return JSON.stringify([x.title,x.size,x.ext,x.date,x.type]);
}
// Compare only identified attachments. Never navigate to a media URL.
// If a format has no dependable ID, require a complete ordered list or a literal link.
// Per-type details distinguish a new target from a rotated preview or playback URL.
const attachmentFields=new Map([
 ['photo','text date width height album_id'],['posted_photo',''],['photos_list',''],
 ['audio','artist title duration date file_size'],['audio_playlist','title description year'],
 ['video','title description date duration platform'],['clip','title description date duration platform'],
 ['video_playlist','title description'],['doc',''],['link','title description caption'],
 ['graffiti','width height'],['note','title text date'],['app','name'],
 ['poll','question created anonymous multiple end_date'],['page','group_id title edited source'],
 ['album','title description created'],['market_album','title'],['market','title description sku external_id'],
 ['event','text time address'],['donut_link','title text'],['article','title text author_id published_date'],
 ['textlive','title text date'],['textpost','title text date'],['textpost_publish','title text date'],
 ['situational_theme','name title text'],['group','text'],['sticker','sticker_id product_id'],
 ['podcast','title artist duration date description']
]);
const specialID=new Set(['app','event','group','situational_theme']);
const mediaFile=new Set(['audio','doc','graffiti','podcast']);
const signedId=n=>Number.isSafeInteger(n)&&n!==0;
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const named=s=>typeof s==='string'&&s.trim().length>0;
const scalar=v=>v==null||typeof v==='string'||typeof v==='boolean'||Number.isFinite(v);
function attachmentInfo(type,x){
 if(!attachmentFields.has(type))return null;
 if(type==='photos_list'){
   if(!Array.isArray(x)||!x.length||!x.every(s=>typeof s==='string'&&/^-?[1-9]\d*_[1-9]\d*$/.test(s)))return null;
   return JSON.stringify(x);
 }
 if(!plain(x))return null;
 if(type==='link'||type==='donut_link'){
   if(!named(x.url))return null;
 }else if(type==='sticker'){
   if(!positive(x.sticker_id))return null;
 }else if(type==='page'){
   if(!positive(x.id)||!positive(x.group_id))return null;
 }else if(specialID.has(type)){
   if(!positive(x.id))return null;
 }else if(!positive(x.id)||!signedId(x.owner_id))return null;
 const fields=attachmentFields.get(type).split(' ').filter(Boolean);
 const values=fields.map(k=>x[k]);
 if(!values.every(scalar))return null;
 if(type==='doc'){
   const doc=documentInfo(x);if(!doc)return null;
   values.push(doc);
 }
 if(type==='podcast'||type==='audio'){
   if(!named(x.title)||!Number.isSafeInteger(x.duration)||x.duration<0)return null;
 }
 if(type==='poll'){
   if(!named(x.question)||!Array.isArray(x.answers)||!x.answers.length||
      !x.answers.every(a=>positive(a?.id)&&named(a.text))||
      new Set(x.answers.map(a=>a.id)).size!==x.answers.length)return null;
   values.push(x.answers.map(a=>[a.id,a.text]));
 }
 if(type==='market'){
   if(x.price!=null&&(!plain(x.price)||!scalar(x.price.amount)||!scalar(x.price.currency?.id)))return null;
   values.push(x.price?.amount,x.price?.currency?.id,x.price?.text);
 }
 if(type==='link'){
   values.push(x.button?.action?.url,x.button?.url,x.photo?.owner_id,x.photo?.id);
 }
 return JSON.stringify(values);
}
function captureAttachment(a){
 const type=a?.type;
 if(!attachmentFields.has(type)||!Object.hasOwn(a,type))return {type:null,info:null};
 const x=a[type];
 return {type,owner:x?.owner_id,id:x?.id,url:x?.url,info:attachmentInfo(type,x)};
}
function capturePost(p){
 return {
   owner:p.owner_id,id:p.id,date:p.date,author:p.from_id,text:p.text,edited:p.edited,
   pinned:p.is_pinned,comments:p.comments?.count,type:p.post_type,
   attachments:(p.attachments||[]).map(captureAttachment)
 };
}
function attachmentLabel(type){
 return ({audio:'аудио',photo:'фото',video:'видео',doc:'документа',link:'ссылки',
   podcast:'подкаста',graffiti:'граффити',poll:'опроса',sticker:'стикера'})[type]||'вложения '+type;
}
function compareAttachments(before,after){
 if(before.length!==after.length)return {reason:'изменилось количество вложений'};
 const refreshedTypes=new Set();
 for(const [i,a] of before.entries()){
   const b=after[i];
   if(!a.type||!b.type)return {reason:'неизвестный тип вложения № '+(i+1)};
   const label=attachmentLabel(a.type);
   if(a.type!==b.type)return {reason:'изменился тип вложения № '+(i+1)};
   if(a.owner!==b.owner)return {reason:'изменился владелец '+label};
   if(a.id!==b.id)return {reason:'изменился номер '+label};
   if(!a.info||!b.info)return {reason:'неполные данные для проверки '+label+' № '+(i+1)};
   if(a.info!==b.info)return {reason:a.type==='audio'?'изменились сведения об аудио':
     'изменились данные '+label+' № '+(i+1)};
   if(a.url!==b.url){
     if(!mediaFile.has(a.type))return {reason:'изменился адрес '+label};
     refreshedTypes.add(a.type);
   }
 }
 return {refreshedTypes};
}
function comparePost(before,after){
 const fields={owner:'стена',id:'номер поста',date:'дата',author:'автор',text:'текст',
    edited:'отметка редактирования',pinned:'закреп',comments:'количество комментариев',type:'тип публикации'};
 for(const [key,label] of Object.entries(fields)){
   if(before[key]!==after[key])return {reason:'различается поле «'+label+'»'};
 }
 return compareAttachments(before.attachments,after.attachments);
}

function stamp(p){
 return JSON.stringify([p.owner_id,p.id,p.date,p.from_id,p.text,p.edited,p.is_pinned,p.comments?.count,p.post_type,
   (p.attachments||[]).map(a=>[a.type,a[a.type]?.owner_id,a[a.type]?.id,a[a.type]?.url])]);
}
const items=r=>Array.isArray(r)?r:r?.items;
function excludes(list,extra){
 check(list?.gid===CLIENT&&Array.isArray(list.keep)&&list.keep.length>=3870&&list.keep.every(positive),'Отсутствует прежний список защищённых номеров.');
 const ids=extra.split(/[\s,;]+/).filter(Boolean);
 check(ids.every(s=>/^[1-9]\d*$/.test(s)&&positive(Number(s))),'Укажите только номера постов через запятую.');
 return new Set([...list.keep,...ids.map(Number)]);
}
// Match every original record independently of how many survive discovery.
function reasonFor(p,except,published){
 if(p.is_deleted)return 'вк пометил запись удалённой';
 if(except.has(p.id))return 'В списке исключений';
 if(p.is_pinned)return 'Закреплена';
 if(p.copy_history)return Array.isArray(p.copy_history)&&!p.copy_history.length?'Пустой массив copy_history':'Признак репоста';
 if(p.post_type!=='post')return 'Тип записи отличается от post или не указан';
 if(p.marked_as_ads)return 'Рекламная отметка';
 if(p.from_id!=null&&p.from_id!==-CLIENT)return 'Другой автор';
 if(typeof p.text!=='string'||!positive(p.date))return 'Неполные данные';
 if(p.date>=CUT)return 'За пределами периода';
 if(!match(p.text))return hits.test(normalize(p.text))?'Текстовое исключение':'Нет ключевого слова';
 if(Array.isArray(p.attachments)&&p.attachments.some(a=>a?.type==='photo'&&a.photo?.owner_id!=null&&a.photo.owner_id!==p.owner_id))return 'Фото другого владельца';
 if(p.postponed_id&&!published)return 'Публикация из исходного списка не подтверждена в ленте';
 if(!previewMatch({...p,from_id:p.from_id??-CLIENT},except,published))return 'Не удалось проверить вложения';
 if(deleteDenied(p))return 'Только просмотр по правам аккаунта';
 return '';
}
async function scan(call,except,notify,track=new Set(),valid=async()=>false){
 const observed=new Map();
 notify('Запрашиваем доступные публикации вк. Только чтение…');
 let total,offset=0,allIds=new Set(),plan=[];
 do{
   const r=await call('wall.get',{owner_id:-CLIENT,count:100,offset,filter:'owner'});
   if(total===undefined)total=r.count;
   if(!(Number.isSafeInteger(total)&&total>=0&&r.count===total&&Array.isArray(r.items)&&(r.items.length||!total)))throw new UnstableFeed('Стена изменилась или получен неполный ответ.');
   for(const p of r.items){
     check(p?.owner_id===-CLIENT&&positive(p.id),'Не удалось подтвердить стену и номер поста.');
     if(allIds.has(p.id))throw new UnstableFeed('Повтор номера при чтении стены. Нужна повторная проверка.');
     allIds.add(p.id);if(track.has(p.id))observed.set(p.id,p);
     if(p.is_deleted)continue;
     identity(p,CLIENT);
     // This page was requested with filter=owner. Never infer authorship from owner_id alone.
     const verified=p.from_id==null?{...p,from_id:-CLIENT}:p;
     // A historical scheduling ID is insufficient on its own. Only accept
     // a reviewed, exact record observed on the owner's published wall.
     const published=!!p.postponed_id&&track.has(p.id)&&originalIds.includes(p.id)&&
       p.post_type==='post'&&p.date<CUT&&typeof p.text==='string'&&await valid(p);
     const word=previewMatch(verified,except,published);
     if(word)plan.push({id:p.id,text:p.text,date:p.date,word,snapshot:stamp(verified),blocked:deleteDenied(p)});
   }
   offset+=r.items.length;notify('Прочитано '+offset+' из '+total+'. Подходят '+plan.length+'. Изменений нет.');
 }while(offset<total);
 check(offset===total,'Размер стены изменился.');
 return {total,plan,observed};
}
async function approved(rec){
 const hashes=window.reviewedVK;
 if(!Array.isArray(hashes)||hashes.length!==109||!window.crypto?.subtle)return false;
 return hashes.includes(await fingerprint(rec));
}
async function fingerprint(rec){
 const bytes=new TextEncoder().encode(JSON.stringify([-CLIENT,rec.id,rec.date,rec.text]));
 const raw=await window.crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(raw),x=>x.toString(16).padStart(2,'0')).join('');
}
const originalIds=Object.freeze([162273,162250,161934,161880,161773,161317,161235,159877,159832,159493,158749,158484,156781,156674,155047,154989,154979,154974,154855,154316,153974,152681,152238,151875,151518,150518,149999,149677,149436,149324,148910,148851,148662,148479,148377,148318,148186,148046,147901,147721,147714,147635,146887,146746,146103,146066,145844,145749,145305,142733,142688,142621,142444,142196,142153,142083,141313,141125,140963,140880,140381,140122,138662,137666,137335,136794,136698,136442,136323,135481,135235,134600,134522,134434,134353,134239,133658,133203,132741,132265,132219,132112,131456,128817,127261,125183,125155,124401,123941,123752,123598,123313,121356,119688,112178,111579,111428,111329,109813,109783,107791,107432,106519,106249,106028,105471,105345,104972,104104]);
const difference=new Set([161880,161773,161317,161235,156781,156674,155047,154979,154316,153974,152681,152238,151875,148046,147721,141313,140963,140880,140381,138662,137666,137335,136698,134434,132265,128817,127261,125155,124401,123752,119688,111428,111329,109813,109783,107791,107432,106519,105471,104972,104104]);

async function diagnostics(call,except,valid,notify){
 check(originalIds.length===109&&new Set(originalIds).size===109&&difference.size===41&&[...difference].every(id=>originalIds.includes(id)),'Неверный исходный список.');
 const direct=new Map(),errors=new Map();
 for(let i=0;i<originalIds.length;i+=20){
   const part=originalIds.slice(i,i+20);
   notify('Проверка по номерам · '+(i+part.length)+' из 109');
   let response;
   try{response=await call('wall.getById',{posts:part.map(id=>'-'+CLIENT+'_'+id).join(',')})}
   catch(e){
     if(!(e instanceof ReadError))throw e;
     for(const id of part)errors.set(id,e.message);
     continue;
   }
   const arr=items(response);
   check(Array.isArray(arr)&&arr.every(p=>p?.owner_id===-CLIENT&&part.includes(p.id))&&new Set(arr.map(p=>p.id)).size===arr.length,'Ответ вк не соответствует запрошенным номерам.');
   for(const p of arr)direct.set(p.id,p);
 }
 let feed,feedError='';
 try{feed=await scan(call,except,notify,new Set(originalIds),valid)}
 catch(e){if(!(e instanceof Halt)||e instanceof Stopped)throw e;feedError=e.message}
 const listed=new Set(feed?.plan.map(p=>p.id));
 async function describe(p){
   if(!p)return 'нет в ответе';
   if(p.is_deleted===1||p.is_deleted===true)return 'вк пометил запись удалённой';
   const complete=typeof p.text==='string'&&positive(p.date);
   const same=complete&&await valid(p);
   const inFeed=feed?.observed.get(p.id);
   const published=same&&listed.has(p.id)&&inFeed?.date===p.date&&inFeed.text===p.text;
   const reason=reasonFor(p,except,published);
   if(!complete)return reason||'неполные данные';
   return [reason,!same?'текст или дата отличаются':''].filter(Boolean).join(', ')||'совпадает';
 }
 const report=[],totals=new Map();
 for(const id of originalIds){
   const a=feed?.observed.get(id),b=direct.get(id);
   const left=feed?await describe(a):'лента не проверена';
   const right=errors.get(id)||await describe(b);
   const state=errors.has(id)||!feed?'неполная проверка':
     left==='совпадает'&&right==='совпадает'?'сейчас совпадает':
     !a&&!b?'нет в обоих ответах, причина неизвестна':
     !a&&right==='совпадает'?'доступна по номеру, отсутствует в ленте':
     a&&left==='совпадает'?'ответы вк расходятся':a?left:right;
   if(difference.has(id))totals.set(state,(totals.get(state)||0)+1);
   report.push({id,left,right,state});
 }
 const both=report.filter(r=>r.left==='совпадает'&&r.right==='совпадает').length;
 const matched=report.filter(r=>r.left==='совпадает').length;
 const summary=[feed?'В ленте совпало '+matched+' из 109.':'Лента не проверена.',
   'В обоих ответах совпало '+both+' из 109.',
   'Из 41 ранее пропущенной записи',...[...totals].map(([key,n])=>n+' · '+key)].join('\n');
 const lines=flag=>report.filter(x=>difference.has(x.id)===flag).map(x=>'№ '+x.id+' | лента · '+x.left+' | по номеру · '+x.right);
 const detail=['вк · версия 1.17 · группа 166540421 · '+new Date().toISOString(),
 feed?'В ленте '+feed.total+' записей. По фильтру найдено '+feed.plan.length+'.':'Сбой чтения ленты. '+feedError,
 summary,'Отсутствие в ответе не подтверждает удаление.','', '41 ранее пропущенная запись',...lines(true),'','68 общих записей',...lines(false)].join('\n');
 const partial=!!feedError||!!errors.size;
 // Only intersect the two verified views. Never use discovery results as a write queue.
 const verified=[];
 if(!partial)for(const r of report){
   if(r.left!=='совпадает'||r.right!=='совпадает')continue;
   const rec=feed.plan.find(x=>x.id===r.id),p=direct.get(r.id);
   if(rec&&!rec.blocked&&rec.date===p.date&&rec.text===p.text){
     verified.push(Object.freeze({...rec,directStamp:stamp({...p,from_id:p.from_id??-CLIENT})}));
   }
 }
 return {detail,summary,report,partial,verified,total:feed?.total};
}
// Read-only cross-check. Archive fingerprints never enter originalIds or reviewedVK.
const archiveNine=Object.freeze({
 "146796": "989e6b2cb725d0bc892c56b34d4cd1a5f3ebe4df192a40bcb8d9f73a82567549",
 "147523": "b0781cbc473e34072359eef8298cf1122b213ff60bfebe06ad5fc357ab83ad47",
 "148745": "7029c00d2e45247f2e472d49afd7bb8fd79370cdef49bb14db9898a5677de9ac",
 "148893": "ba7784cad4ea6ab2d3759a80814b95e3c3f9146458991d9f81d2376d8d09c4cf",
 "152316": "e8324c7c2e29cd06cb4338b14b1e13ce17ebe31799253a264c23efb740b0aecf",
 "154095": "51eed5804ea36c61801a36aa4932ece6174bf222e4bb35474bf508eddfeb4607",
 "154173": "36fdfaf39375ba0366fe94c0ba7c2bfae7b36e783a3a43e2297d16f3a6e42e79",
 "154716": "77bb85a6fe444ddbcddb124db67e346750276a081553e884bdb74354f1bda832",
 "161210": "a19a7b3a67c93ba2522a280efd5b50062d5f6da7a02cab102ac54d30c69e51ec"
});
const nineIds=Object.keys(archiveNine).map(Number);
const nineRequest=nineIds.map(id=>'-'+CLIENT+'_'+id).join(',');
const inflections=/(?:^|[^\p{L}\p{M}\p{N}_])(анонс(?:а|у|ом|е|ы|ов|ам|ами|ах)|цен(?:ы|е|у|ой|ою|ам|ами|ах)?|стоимост(?:и|ью|ей|ям|ями|ях)|запис(?:и|ью|ей|ям|ями|ях)|ссыл(?:к(?:и|е|у|ой|ою|ам|ами|ах)|ок))(?![\p{L}\p{M}\p{N}_])/iu;
function formOnly(p,except){
 if(!p||p.owner_id!==-CLIENT||originalIds.includes(p.id)||typeof p.text!=='string'||hits.test(normalize(p.text)))return '';
 const sameOwner={...p,from_id:p.from_id??-CLIENT};
 return previewMatch(sameOwner,except,true,inflections);
}
async function inspectNine(call,except,notify){
 check(nineIds.length===9&&nineIds.every(id=>positive(id)&&!originalIds.includes(id)),'Неверный список для сверки.');
 const direct=new Map(),forms=new Map();
 let directError='',feedError='',feed;
 notify('Запрашиваем 9 записей по номерам…');
 try{
   const arr=items(await call('wall.getById',{posts:nineRequest}));
   check(Array.isArray(arr)&&arr.every(p=>p?.owner_id===-CLIENT&&nineIds.includes(p.id))&&new Set(arr.map(p=>p.id)).size===arr.length,'Некорректный ответ по номерам.');
   for(const p of arr)direct.set(p.id,p);
 }catch(e){if(!(e instanceof ReadError))throw e;directError=e.message}
 try{
   feed=await scan(async(method,params)=>{
     check(method==='wall.get','Допускается только чтение ленты.');
     const page=await call(method,params);
     if(Array.isArray(page?.items))for(const p of page.items){
       const w=formOnly(p,except);
       if(w)forms.set(p.id,w.toLowerCase());
     }
     return page;
   },except,msg=>notify(msg.split(' Подходят ')[0]+' Сверяем 9 номеров и формы слов.'),new Set(nineIds));
 }catch(e){if(!(e instanceof Halt)||e instanceof Stopped)throw e;feedError=e.message;forms.clear()}
 const visible=p=>!!p&&!p.is_deleted&&p.post_type==='post'&&positive(p.date)&&typeof p.text==='string';
 async function describe(p){
   if(!p)return 'нет в ответе';
   if(p.is_deleted===1||p.is_deleted===true)return 'вк пометил запись удалённой';
   if(!visible(p))return 'неполные данные или другой тип записи';
   const same=await fingerprint(p)===archiveNine[p.id];
   const state=reasonFor(p,except,visible(feed?.observed.get(p.id)));
   return ['доступна',same?'совпадает с архивом':'текст или дата отличаются',p.postponed_id?'есть отметка отложенной публикации':'',state].filter(Boolean).join(', ');
 }
 let found=0,both=0;
 const lines=[];
 for(const id of nineIds){
   const a=feed?.observed.get(id),b=direct.get(id);
   if(visible(a)||visible(b))found++;
   if(visible(a)&&visible(b)&&a.date===b.date&&a.text===b.text&&await fingerprint(a)===archiveNine[id])both++;
   lines.push('№ '+id+' | лента · '+(feedError||await describe(a))+' | по номеру · '+(directError||await describe(b)));
 }
 const summary=[directError||feedError?'Проверка неполная.':'Сверка завершена.',
   'Доступно хотя бы в одном ответе '+found+' из 9. В обоих ответах совпало с архивом '+both+' из 9.',
   feed?'Проверено публикаций в ленте '+feed.total+'. Только по другим формам слов найдено ещё '+forms.size+'.':'Лента не проверена. Подсчёт форм слов недоступен.'].join('\n');
 return {summary,detail:['вк · версия 1.17 · группа '+CLIENT+' · '+new Date().toISOString(),summary,
   'Отсутствие в ответе не подтверждает удаление. Проверка не меняет список из 109 записей.',...lines,
   'Другие формы слов в ленте с учётом исключений. Только для просмотра.',...[...forms].map(([id,w])=>'№ '+id+' · '+w)].join('\n')};
}
// Read-only references from VK-audit-9 (1).txt. They cannot authorize a write.
const extraRefs=new Map([
 [162297,["анонсы","c595c3d509649c952f1eaa2e458b3a689df1829de7e2ba2bf2abe826ab71d4ce"]],
 [161815,["цены","ce8f0b2090d67522f30112e2a812369697278371c96cc173c81830b6ade51b9c"]],
 [161457,["записи","3c63b101367d38343eb80f60fde3556e50b9e130368094098b8eec710217e3fb"]],
 [161347,["цену","29f461f77997584484fabfd82405fc0eb662fccd00a7119a8d19795809efa33d"]],
 [161064,["записи","7aa1bc0fe1d8c830f08bc08abd52a2198f0c5fff191f437b44ae68b6af205fe5"]],
 [161060,["ссылку","077bb2136286f2d32975bca0c19bc767fc05545e15f96211173b2a0eb4c39e3f"]],
 [160997,["ссылку","310b353a2c05fdc1cb175ff123055ca57e41c2da31a54dd940f4be49e8ce60a6"]],
 [160833,["ссылке","409b5789fb338187df9077ec37a925111fb08a19c823fe50c1d4478c1fc5466c"]],
 [160328,["цен","007d83636da52ed4ef5eb1dbf416d4926e513eb7ee092193f298536190032d1c"]],
 [159822,["цене","ac85065af792802921064c77b0c64e474b8a3997a13f3f5658dcf61f614e7918"]],
 [158945,["анонсами","cd6b35048aecef944da4f587e3e06526a84eb02e4b10c119c884d25c0fc07d85"]],
 [158774,["цены","98fe1ec53fb09da419b4974781b0463f0de64936f2137c39e4c3915093e65e96"]],
 [158175,["цену","7a2a68d87cf4f56c02109b4bad6c5799db069a593085fa32da3d98cc22283a3a"]],
 [157953,["записи","0da290a003b837d4adc777d8b500b2c7c248ae041334ca9ad886130a977adb7b"]],
 [156966,["ссылку","256ac392f02ebb99b2d3cfe49c20b3a7101aa5eb9535cd0bd92aa3d8b03f1d95"]],
 [156062,["цены","499fe1f442ccc2f4e4f201de3bf4ee7fbfa2f41d7ff452cc2295aece60ed69ef"]],
 [155930,["ценой","5cc701d7719579a95c0c769c064b24db0d1a1d1343144592d9f4df35f19727ff"]],
 [155845,["анонсов","39354215b58b5efefdfd9b7b06fe72605be68c6025f3148cfe378cc8003bb40f"]],
 [155804,["ссылке","3f0134d933a373565673dd8f49f7a5c5b03bd8e446d99fcccfc9585959972eac"]],
 [155101,["записи","9110c696ac5e4448f7dcac1cbf2dfb7a4c144d756f74d69b18cda95026da1734"]],
 [154877,["ссылках","720839640c80f349e01e5efe62af6d7082d47018b7c77d070067152e23b40cb6"]],
 [154224,["цены","133c839428b8a7e5e3f0f5739dcec52e2c221afc7685f1364c23a310220cccbd"]],
 [153837,["ценам","23c0224beb220d4ca84be4a8ac52e269d913ee195df404b0a948087132488c04"]],
 [152853,["записи","3f303f26db35f699e59bbfaa394805e7596cd2be22c0fbf108d46efe6b7ffd2c"]],
 [152419,["цены","5b29d8175eba039ce49715aa0205ea2460640867d6aa9d708607ac1e844b27af"]],
 [151985,["ценой","8a89b7a2907e5b1918b7ca90d5811ac8d011aa0df3dbf3582e70fb3bd50011a8"]],
 [151700,["цене","533cccf2f1da0b308b027b30e7eea562fd9be9544d9143e26c275af3d3816efb"]],
 [151196,["стоимости","de4aa0ef6a3658940932951e233d956414d8339b9e6fb67db533dd3c9eaa2737"]],
 [150824,["ссылке","b3d7b089553e6eecb95114a5435010c80bc9168b6485d526e5aa3b0ce3dc4555"]],
 [150486,["цены","fddd830c79427f7a4a7a39be0e1faaa0851df297aee682d411d3f788eb62615e"]],
 [148341,["цену","983df216bf8d7b649a604057e7c8d8c9400392510c354ae976a102f494fdec3e"]],
 [148112,["цену","7813cd769be05e1205df2463f3e1b8373e67e1ad3b3e5edafdffa2c75f62eac0"]],
 [144338,["ссылке","87943c72ee0892ca5bdbfbc35e97eaba1842b56e12509bab403223d3968bae43"]],
 [144010,["ссылке","ba1711d3bdf1d62230f23e71fed8b4dadcb2affa55569937eb3260ba12b6b4e1"]],
 [142579,["цене","baf1daf79430faca0dad54c97c1b614e77ef565e3555aee6212c00071599810d"]],
 [142379,["цены","0811ac06b708f34c880b64409bf7b3352c6433345b75b9d815d6defcb8dfbfc4"]],
 [141893,["цен","fda3a1d2428dd2328b6692333c01e8d63e2a11c5aace4693f9bc96d4518608b6"]],
 [141394,["анонсом","981930e8aaf3ebfe7943496fe656460fc9c777f7717be2cea5b66f4723920c8c"]],
 [141123,["цены","6e463e786ff48c851392c3f752ce7a646ce2a954ce214f4bca2b56de16651b69"]],
 [140988,["ценой","33d961931bce080fbe7cc512264c8e93f27a8b37339205aa52c9cdf429a7795f"]],
 [140839,["записи","6e7215d77c8b729e9afd52a7ae062227f9878880f941e34b29618270630c77b8"]],
 [139839,["цены","dabf4d10963a24c09647d5171a1557f90ff3c7c95adeb62322cd571e4b77446a"]],
 [139822,["цены","1c23f5aafbf805dc0eb37bb37a6e857b27c517fd655c457f45be0d18b6e4fa76"]],
 [139648,["цены","09aa6ae8e454689be1e69e212f06efc03a0c61fd40d6d35c3becf5a3c4d72baa"]],
 [138840,["цены","5f0f077d4b90ca5b62ee7ae80e1ec1b5ae8c8c3c35a6d982132f24e768f76bdb"]],
 [138664,["записи","9650a8181e4ea998f814ace195d809d22b3301de6d22c73dbca271f8c681e546"]],
 [138471,["записи","29c7b2abe84b8d2cb3ce5da6d3ed41e3039c1b661026d8cbc754523358b42963"]],
 [138155,["цены","ddf128277a7d5951fae29ce62321d31da6f5b29db6de64683a254d1d65b5fa2d"]],
 [136681,["анонсом","51aba2ca10ae17c4163b8ca49cb226e6b1de0a486c7f327b961df307d5e4c197"]],
 [135739,["записи","627fc6b06ebc8d0cbcd7f0b85dec435768c414556a73ed829b2bc1e5cf1d4e67"]],
 [135618,["записи","7ebfbce560ddb5eab33f6164fa03f8810b6777c3add5e5ad82676727a03da1cc"]],
 [135371,["цены","e3ce28e620020c70adc1dc507c0c0ed40c8d0818c32db2d606e7dcaf798849af"]],
 [133723,["цены","5a8d824ed0ee5df14af71dd63d4b514a59acdc0d3e58ab4dc2e296c6cf1cdccf"]],
 [133642,["записей","eafda1dd40662bcc7dccb285eb06c0466e8aeca9abfc5d0dba1f77002623c577"]],
 [132929,["цену","55fa1460586071d963928c876f3405153e32a5c2c527a181b091f3c702458535"]],
 [132307,["анонсами","86c51897106acf6af607dd59f19364d98591f5c24dc304bd7713191bc839940c"]],
 [131940,["анонсами","2e85e71034c2ad15673ea5086787a3c5390661e676cb0b57fe953af9a379b2bd"]],
 [130848,["цены","10d5e4747d52c0ed1022a66857306fa53a568fa9e9be150436c6ae0ff21b2e29"]],
 [130843,["анонсами","5ee43ddce8a6f24e17bb79f577e08a488c1786f4b11e39fc718a4a8629dc3258"]],
 [130741,["анонсами","38ed14ce837ad8ff14ca4eaf15f0be3bc231c290801a6bb7c61a918005f14e70"]],
 [130585,["цене","dcd365b6b33034339b548f6621fdce789c39a1e2e7facb15ab1b72d576bffbd2"]],
 [128992,["цены","12e5ba63d0de6f3ee9d62ffcb47f604e076de4f126cfc8f196345c06b20e77b7"]],
 [128856,["цены","bb5d3b7f439361ab8e05fa5b724cac4448b9419f473e601d7c2bba20a7f281a3"]],
 [127915,["ценам","9684143e35525d1ed9dcc2c360ee9ab5fac78bbedc78edf2efe5e8541794f031"]],
 [127387,["цене","ad8205a9762518021aaf47ae6ef87b64267c77370b178b74ce8dcd0ad3744f96"]],
 [127047,["записях","e3bf3ed7a40fb1bf985cce48849b7c807a2df96cb2e56897c774ee1adf878c0a"]],
 [125820,["стоимости","a27a2c70061ae3e5dc1a3b89b4fef74c964b74826538398e6fa12ddcc2c1354a"]],
 [124936,["ссылки","bea2d051bfdb5e45a8417db1163c40e3d04b6da84c92b19169410b2297ab3ce8"]],
 [123188,["записях","6116b854681eb79b602ec5678304e9febcb92bc9d778fe2a7637032e5af0c708"]],
 [122201,["цен","1a81202ae223911e903eca2c2d8250e03672109fdd523086ca47cbcae030faab"]],
 [121260,["ссылке","0816e2b807a094218b6fdfd61da02ecae262dd5c7ff2f99232f84096cc6b98e6"]],
 [118321,["цен","7bf94040971fd1f6a22b11fd76eb500bd84f649ca83a4b6553b007ef7a776c7b"]],
 [118306,["ценой","4b33665a65f0e03d17c38ad4480e05c7233e0f440f57a8e626a246ddc7277805"]],
 [115255,["анонсы","a856683610100784669ff926b7567d3f65dae699504055b004bef950722166bc"]],
 [113795,["ценой","c6a6d452f73143139c8a50d1bc729b6609093548da1b8e9dba462cbc80ef1905"]],
 [113788,["записи","1d318e7c834228aea7cd4d2ed770887937fa88fb77b18eb30b6bb9ba4d8e5523"]],
 [113783,["цене","6c88bc0600599084d0102cf05458916f1f232294066056ea02c8bb01df31cca3"]],
 [113618,["записи","6ed56ad9f8d5e26ad123a75126fdbe3d8c2f0175e2241583139ca7c02317b95b"]],
 [113492,["записи","5da1b9aae551b6a31607ff01d3723cfbeb56796114058232d479f45d311d39cc"]],
 [113108,["ссылки","360d2497efb4798cbae4ff8db390f4e5a28c9072bf21d74bfab917ed64796406"]],
 [112801,["ценою","8535c01f5a8f8a6f49abb48d35efd9eec5dc85d526f5855c6be795648f2d3cad"]],
 [112674,["ссылки","c91251eda22a0de44a4492e089e5a95125ed3627ab589a28b5dd3543c1b555c1"]],
 [112416,["ценой","f65381c6a284a808787178fc965b88ef8843c4cd93c65e83af573ab1a324da9c"]],
 [111936,["ссылки","c78a994c5b9bb515804fc635d2bfa265eb23a40602fe10ba2c4cdddaf445a362"]],
 [111355,["ссылки","2be4a44bbaa4cc760db608e48a48ba5381bae801f5decac01a66b6241de2a3fa"]],
 [110975,["записям","1f32163b9fbf07fb32fc5494422df96d800d742bd34345e06c3aae21e5d73011"]],
 [110937,["ссылки","51d1c1205c29bce61071ca6dcca85eb5f2d86b9dd3adb264c600ba44c9a98d46"]],
 [110891,["ценой","400abe4da8c448e9a0c01c4be6c3cd300cccc96357dc06d0be579f51a3ba4678"]],
 [110870,["ценой","7e0d515bc87b56572c411cc39ced41640548d9a4b54c953984a92f7afd945e48"]],
 [110680,["ссылки","f7c7a59878eb9fbd53696bca627ab19b5a3f617728d498cd6ed80403f21ecf21"]],
 [110461,["ссылки","57b129305a6cd013980615fbfecc64196ce51324e055569c49e31c3d1a8eadec"]],
 [110054,["ссылки","f63069b14f90687c3348d91c9d7259f37e5846b42ab29b61ca7f3ed839755c98"]],
 [109317,["ссылки","1bbd9e5679c8fa3f140ccf8fa5696d6574cdfd1e958bca08dc84185c71a0dc67"]],
 [109015,["ссылки","8decaedd4f1f8b4feaffa5115b73acd8c172d82786eadb5c339d7e27db9f4d19"]],
 [108874,["цены","9eda128c7e5afe9b19dca1a9f7a6b7edbec59951210b404313539fb2e79b627a"]],
 [108784,["цене","4d89f32bd9c2a38172af84dc3ad0f24483830c23371ad5136726103ca51f8c86"]],
 [108674,["ссылки","e35353e46a283a23c9131711e3f084b7b1e6b7643b46b421153dda963b0c2b83"]],
 [108436,["цен","9d84b35643cab3cb31e3df1ed7836d0daced97f32d6d82677fec1ee9e4d4991a"]],
 [106348,["ссылки","d216a7bc8aed3948141b1da3cbd03e49dc0ec26141fa7009276064a9b850da3d"]],
 [104900,["цены","2829bbf3c465e59adccb31e582dbf17ab4d316978b06f258734d57f8d75b9c00"]]
]);
const reviewIds=Object.freeze([...originalIds,...extraRefs.keys()]);
// Decisions on the four specific groups of posts, 26 December.
// No text pattern can override an explicit protection or add an unreviewed ID.
const decisions=[
 {ids:[132307,131940,130843],keep:true,label:'Отзывы об экскурсии «Эпоха рыцарства»'},
 {ids:[161060,160997,155845,150824,144338],keep:false,label:'Пять согласованных публикаций о мероприятиях'},
 {ids:[113108,111936,110937,110461,110054,109317,109015,108784,108674],keep:true,label:'Мир Многопутешественника'},
 {ids:[107791,140880,139822,148046,138840,161815],keep:true,label:'Варианты написания и опечатки'}
];
const byId=new Map(decisions.flatMap(d=>d.ids.map(id=>[id,d])));
const permanent=reviewIds.filter(id=>byId.get(id)?.keep);
const expected=reviewIds.filter(id=>!byId.get(id)?.keep);
function validatePlan(list){
 check(byId.size===23&&decisions.every((d,i)=>d.ids.length===[3,5,9,6][i]&&d.ids.every(id=>reviewIds.includes(id)))&&
   permanent.length===18&&expected.length===191&&reviewIds.length===209&&new Set(reviewIds).size===209&&
   reviewIds.every(id=>!nineIds.includes(id)),'Состав итогового списка не совпадает с согласованным.');
 check(list?.gid===CLIENT&&Array.isArray(list.keep)&&new Set(list.keep).size>=3870&&list.keep.every(positive),'Не удалось загрузить список исключений.');
}
function finalDecision(id,except,ok,denied){
 const rule=byId.get(id);
 if(rule?.keep)return {decision:'keep',note:rule.label};
 if(except.has(id))return {decision:'keep',note:'Дополнительное исключение'};
 if(!ok||denied)return {decision:'check',note:denied?'Только просмотр по правам аккаунта':'Требуется сверка'};
 return {decision:'plan',note:rule?.label||'По правилам отбора'};
}

const reviewQueries=[];
for(let i=0;i<reviewIds.length;i+=20){
 reviewQueries.push(reviewIds.slice(i,i+20).map(id=>'-'+CLIENT+'_'+id).join(','));
}
function reviewReason(p,except,published){
 if(!p)return 'нет в ответе';
 if(p.is_deleted)return 'вк пометил запись удалённой';
 if(except.has(p.id))return 'защищённый номер';
 if(p.is_pinned)return 'закреп';
 if(p.copy_history)return 'признак репоста';
 if(p.post_type!=='post')return 'другой или неизвестный тип записи';
 if(p.marked_as_ads)return 'реклама';
 if(p.from_id!=null&&p.from_id!==-CLIENT)return 'другой автор';
 if(typeof p.text!=='string'||!positive(p.date))return 'неполные данные';
 if(p.date>=CUT)return 'за пределами периода';
 const s=normalize(p.text);
 if(kept.test(s))return 'слово или фраза для сохранения';
 if(hash.test(s))return 'защищённый хештег';
 if(/(?:благотворительн|бесплатн)/iu.test(s)&&/запис/iu.test(s))return 'бесплатное или благотворительное мероприятие с записью';
 const pattern=hits.test(s)?hits:inflections;
 if(!pattern.test(s))return 'нет ключевого слова';
 if(p.postponed_id&&!published)return 'публикация не подтверждена в ленте';
 if(p.attachments!==undefined&&!Array.isArray(p.attachments))return 'неполные данные вложений';
 for(const [i,a] of (p.attachments||[]).entries()){
   const snap=captureAttachment(a);
   if(!snap.type)return 'неизвестный тип вложения № '+(i+1);
   if(!snap.info)return 'неполные данные для проверки '+attachmentLabel(snap.type)+' № '+(i+1);
 }
 if(!previewMatch({...p,from_id:p.from_id??-CLIENT},except,published,pattern))return 'чужое фото или неполные данные вложений';
 return '';
}
const absent=s=>s==='вк пометил запись удалённой'||s==='нет в ответе';
async function inspectAll(call,except,notify,completed=[]){
 check(reviewIds.length===209&&new Set(reviewIds).size===209&&reviewIds.every(id=>positive(id)&&!nineIds.includes(id)),'Неверный состав списка.');
 const direct=new Map(),errors=new Map(),track=new Set(reviewIds);
 let feed,feedError='';
 // Never mix pages of two different wall snapshots. Restart at most once.
 for(let attempt=0;attempt<2;attempt++){
   try{
     feed=await scan(call,except,s=>notify((attempt?'Повторная сверка. ':'')+s.split(' Подходят ')[0]),track);
     break;
   }catch(e){
     if(!(e instanceof Halt)||e instanceof Stopped)throw e;
     if(!attempt&&e instanceof UnstableFeed)continue;
     feedError=e.message;break;
   }
 }
 for(const [i,posts] of reviewQueries.entries()){
   const batch=reviewIds.slice(i*20,i*20+20);
   notify('Сверяем по номерам · '+(20*i+batch.length)+' из 209');
   try{
     const arr=items(await call('wall.getById',{posts}));
     check(Array.isArray(arr)&&arr.every(p=>p?.owner_id===-CLIENT&&batch.includes(p.id))&&new Set(arr.map(p=>p.id)).size===arr.length,'Некорректный ответ по номерам.');
     for(const p of arr)direct.set(p.id,p);
   }catch(e){
     if(!(e instanceof Halt)||e instanceof Stopped)throw e;
     for(const id of batch)errors.set(id,e.message);
   }
 }
 const result=[],lines=[];
 const complete=p=>p&&!p.is_deleted&&positive(p.date)&&typeof p.text==='string';
 const snap=p=>complete(p)?{date:p.date,text:p.text}:null;
 for(const id of reviewIds){
   const a=feed?.observed.get(id),b=direct.get(id),ref=extraRefs.get(id);
   const published=!!complete(a)&&a.post_type==='post';
   const left=feedError||reviewReason(a,except,published),right=errors.get(id)||reviewReason(b,except,published);
   const same=!!(complete(a)&&complete(b)&&a.date===b.date&&a.text===b.text);
   const p=complete(a)?a:complete(b)?b:null;
   const word=p?(match(p.text)||match(p.text,inflections)).toLowerCase():'';
   const historical=!p?'нет данных':ref&&!ref[1]?'нет архивной копии':
     (ref?await fingerprint(p)===ref[1]:await approved(p))?'совпадает':'текст или дата изменились';
   const reasons=[];
   if(left)reasons.push('лента · '+left);
   if(right)reasons.push('по номеру · '+right);
   if(complete(a)&&complete(b)&&!same)reasons.push('ответы вк различаются');
   if(same&&!left&&!right){
     const delta=compareAttachments((a.attachments||[]).map(captureAttachment),(b.attachments||[]).map(captureAttachment));
     if(delta.reason)reasons.push('лента и ответ по номеру · '+delta.reason);
   }
   if(ref&&word!==ref[0])reasons.push('другое совпадение, ожидалось «'+ref[0]+'»');
   if(historical!=='совпадает')reasons.push(historical);
   const denied=[a,b].some(deleteDenied);
   const ok=!reasons.length&&same;
   const current=!!(same&&!left&&!right&&!reasons.length);
   const row={...finalDecision(id,except,ok,denied),id,source:ref?'склонения':'исходный',word,previous:ref?.[0]||null,current,ok,historical,
     left,right,denied,reasons,feed:snap(a),direct:same?'совпадает с лентой':snap(b)};
   if(completed.includes(id)&&expected.includes(id)&&absent(left)&&absent(right)){
     row.decision='done';row.note='Отсутствует в обоих ответах, удаление подтверждено журналом';
   }
   result.push(row);
   const label={done:'Удалено ранее',plan:'К удалению',keep:'Сохранить',check:'Перепроверить'}[row.decision];
   lines.push('№ '+id+' · '+label+' · '+row.note+' · '+(word||'—')+(reasons.length?' · '+reasons.join('. '):''));
 }
 const n=fn=>result.filter(fn).length;
 const gaps=result.filter(r=>r.decision!=='done'&&(!direct.has(r.id)||!feed?.observed.has(r.id))).map(r=>r.id);
 const issue=n(r=>r.decision==='check');
 const changedKeep=n(r=>r.decision==='keep'&&(r.historical!=='совпадает'||r.direct!=='совпадает с лентой'));
 const summary=[feedError||errors.size||gaps.length||issue||changedKeep?'Сверка неполная.':'Сверка завершена.',
   'К удалению по результатам проверки · '+n(r=>r.decision==='plan')+' из 191. Сохранить · '+n(r=>r.decision==='keep')+'. Перепроверить · '+issue+'.',
   ...(completed.length?['Подтверждено ранее по журналу · '+n(r=>r.decision==='done')+'.']:[]),
   'Из исходных 109 в списке · '+n(r=>r.decision==='plan'&&r.source==='исходный')+'. Из 100 со склонениями · '+n(r=>r.decision==='plan'&&r.source==='склонения')+'.',
   feed?'Прочитано публикаций в ленте '+feed.total+'.':'Лента недоступна. '+feedError,
   'Лента, ответ по номеру и сохранённый текст совпали, фильтры пройдены · '+n(r=>r.ok)+' из '+(209-n(r=>r.decision==='done'))+'.',
   ...(changedKeep?['Среди защищённых записей есть расхождения · '+changedKeep+'. Они остаются в исключениях.']:[]),
   ...(gaps.length?['Не получены в одном или обоих ответах · '+gaps.length+'. Номера '+gaps.slice(0,12).join(', ')+(gaps.length>12?'…':'.')]:[])].join('\n');
 const detail=['вк · версия 1.17 · группа '+CLIENT+' · '+new Date().toISOString(),summary,...lines].join('\n');
 return {rows:result,direct,completeFeed:!!feed&&!feedError,summary,detail,report:detail+'\nДанные для сверки · одна запись JSON на строку\n'+result.map(r=>JSON.stringify(r)).join('\n')};
}
class UnstableFeed extends Halt {}
class ReadError extends Halt {}
class Stopped extends Halt {}
if(typeof module!=='undefined'&&module.exports&&typeof window==='undefined'){
 module.exports={inspectAll,validatePlan,permanent,expected,diagnostics,scan,originalIds,difference,cases,ReadError,match,formOnly,nineIds,reviewIds,reviewReason};return;
}
function code(e){
 const x=e?.error_data?.error_reason||e?.error_data||e?.error||e;
 return Number.isInteger(x?.error_code)?' Код вк '+x.error_code+'.':'';
}
function timed(job,ms){
 let timer;
 return Promise.race([job,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new ReadError('вк не ответил вовремя.')),ms)})]).finally(()=>clearTimeout(timer));
}
const el=id=>document.getElementById('wp'+id),bridge=window.vkBridge;
const show=s=>{el('Status').textContent=s};
let busy=false,stop=false,next=0,report='',filename='';
function guard(){if(stop)throw new Stopped('Остановлено.')}
function refresh(){
 for(const id of ['All','Nine','Scan','Skip'])el(id).disabled=busy;
 el('Stop').disabled=!busy||stop;
 el('Save').disabled=busy||!report;
 actionsState();
}
function reset(){
 clearActions();report='';el('Audit').textContent='';el('Detail').hidden=true;refresh();
}
function session(token,mode){
 return async(method,params)=>{
   const feed=method==='wall.get'&&params.owner_id===-CLIENT&&params.filter==='owner';
   const direct=method==='wall.getById'&&(mode==='All'?reviewQueries.includes(params.posts):
      mode==='Nine'?params.posts===nineRequest:params.posts.split(',').every(x=>originalIds.some(id=>x==='-'+CLIENT+'_'+id)));
   check(feed||direct,'Разрешена только сверка стены.');
   guard();await new Promise(r=>setTimeout(r,Math.min(1700,Math.max(0,next-Date.now()))));guard();
   next=Date.now()+550;
   try{
     const r=await timed(bridge.send('VKWebAppCallAPIMethod',{method,params:{...params,v:'5.199',access_token:token}}),25000);
     if(r?.error||r?.response==null)throw r;
     guard();return r.response;
   }catch(e){guard();throw e instanceof Halt?e:new ReadError('Ошибка '+method+'.'+code(e))}
 };
}
function displayReport(result,mode){
   filename=mode==='All'?'VK-final-209.txt':mode==='Nine'?'VK-audit-9.txt':'VK-audit-109.txt';
   report=mode==='All'?result.report:result.detail;
   el('Hint').textContent=mode==='All'?'В файле будут решения и полные тексты записей.':'Архивная проверка содержит только номера и результаты сверки.';
   el('Title').textContent=mode==='All'?'Решение по каждому посту':'Архивная проверка';
   el('Audit').textContent=result.detail;el('Detail').hidden=false;el('Detail').open=true;
}
async function run(e,mode){
 if(!e.isTrusted||busy)return;
 busy=true;stop=false;reset();
 try{
   validatePlan(window.LIST);cases();
   const input=el('Skip').value;
   const except=excludes(window.LIST,input);
   if(mode!=='All')for(const id of permanent)except.add(id);
   check(window.reviewedVK?.length===109&&window.crypto?.subtle,'Проверка сохранённых копий недоступна. Обновите страницу.');
   show('Ожидаем разрешение вк…');
   const auth=await timed(bridge.send('VKWebAppGetAuthToken',{app_id:APP,scope:'wall'}),90000);
   guard();check(auth?.access_token,'Доступ вк не подтверждён.');
   const call=session(auth.access_token,mode);
   const result=mode==='All'?await inspectAll(call,except,show):mode==='Nine'?await inspectNine(call,except,show):await diagnostics(call,except,approved,show);
   guard();check(input===el('Skip').value,'Исключения изменились. Повторите проверку.');
   displayReport(result,mode);
   let extra='';
   if(mode==='All'){
     try{await validateIds();guard();extra=prepareClient(result,except,input)}
     catch(e){if(e instanceof Stopped)throw e;clearActions();extra=e instanceof Halt?e.message:'Удаление недоступно.'}
   }
   show(result.summary+(extra?'\n'+extra:''));

 }catch(e){show(e instanceof Halt?e.message:'Сверка прервана.'+code(e))}
 finally{busy=false;stop=false;refresh()}
}
for(const mode of ['All','Nine','Scan'])el(mode).onclick=e=>run(e,mode);
el('Stop').onclick=()=>{if(busy){stop=true;refresh();show('Останавливаем…')}};
el('Skip').oninput=()=>{if(!busy){reset();show('Исключения изменены. Проверьте стену заново.')}};
el('Save').onclick=()=>{
 if(!report||busy)return;
 const a=document.createElement('a');a.download=filename;
 a.href=URL.createObjectURL(new Blob(['\ufeff'+report],{type:'text/plain;charset=utf-8'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};
// Read-only scans never receive the mutation API. All writes require a fresh,
// explicit action and a fixed destination. New lab IDs exist for one run only.
const manifest='663c5a868751fce0e432f6a34fb383c8d16c157e7fdd9689c27f78221f5ad0e7';
const ttl=15*60*1000;
let plan=null,question=null,inFlight='',progress=[];
const key=(group,id)=>'vk:dec:wall:'+group+':'+id;
function journal(group,id,value){
 try{
   const k=key(group,id);
   if(value!==undefined){
     localStorage.setItem(k,value);
     check(localStorage.getItem(k)===value,'Журнал недоступен.');
   }
   return localStorage.getItem(k);
 }catch{throw new Halt('Нет доступа к журналу. Разрешите локальное хранилище в браузере.')}
}
async function validateIds(){
 validatePlan(window.LIST);
 const input=new TextEncoder().encode(JSON.stringify([expected,permanent,window.LIST.keep]));
 const bytes=await window.crypto.subtle.digest('SHA-256',input);
 check(Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')===manifest,
   'Список изменился. Удаление недоступно.');
}
function clearActions(){
 plan=null;question=null;el('Proof').value='';el('Actions').hidden=true;
 el('Confirm').hidden=true;el('Question').textContent='';
}
function actionsState(){
 el('Lab').disabled=busy||!!question;
 el('Receipt').hidden=!progress.length;
 el('Receipt').disabled=busy;
 el('Check').disabled=busy||!plan||!!question;
 el('Yes').disabled=busy||!plan||!question||el('Proof').value!==question.proof;
 el('No').disabled=el('Proof').disabled=busy;
}
function note(s){
 progress.push(s);el('Log').textContent=progress.join('\n');
 el('Log').scrollTop=el('Log').scrollHeight;
}
el('Receipt').onclick=()=>{
 if(busy||!progress.length)return;
 const a=document.createElement('a');
 a.download='VK-journal-117.txt';
 a.href=URL.createObjectURL(new Blob(['\ufeff'+progress.join('\r\n')],{type:'text/plain;charset=utf-8'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};
function prepareClient(result,except,input){
 clearActions();
 const pending=[],done=[],unresolved=[];
 if(!result.completeFeed)return 'Не удалось прочитать стену полностью. Удаление недоступно.';
 for(const r of result.rows){
   const status=journal(CLIENT,r.id);
   if(status==='ok'&&expected.includes(r.id)&&absent(r.left)&&absent(r.right)){
     done.push(r.id);continue;
   }
   if(status){unresolved.push(r.id);continue}
   if(permanent.includes(r.id)||except.has(r.id))continue;
   if(!expected.includes(r.id)||r.decision!=='plan'||!r.ok||r.denied){
     unresolved.push(r.id);continue;
   }
   const p=result.direct.get(r.id);
   pending.push({id:r.id,text:p.text,date:p.date,snapshot:capturePost(p)});
 }
 if(unresolved.length){
   const lines=result.rows.filter(r=>unresolved.includes(r.id)).map(r=>'№ '+r.id+' · '+(r.reasons.join('. ')||'проверьте права и журнал'));
   return 'Удаление заблокировано. Проверьте записи или журнал. Номера '+unresolved.join(', ')+'.\n'+lines.join('\n');
 }
 if(done.length)note('Группа № '+CLIENT+'. Подтверждено ранее по журналу: '+done.join(', ')+'.');
 if(!pending.length)return 'Записей к обработке нет. Подтверждено ранее по журналу '+done.length+'.';
 plan={pending,done,except,input,created:Date.now()};
 el('Count').textContent='К обработке '+pending.length+' из 191. По журналу уже удалено '+done.length+
   '. Защищено дополнительно '+(191-pending.length-done.length)+'.';
 el('Actions').hidden=false;
 return done.length?'В отчёте отсутствуют уже удалённые записи. Подтверждено по журналу '+done.length+'. Повторно запросы не отправляются.':'Сначала можно удалить только один пост.';
}
function writable(r,except){
 return expected.includes(r.id)&&!permanent.includes(r.id)&&!except.has(r.id)&&
   !window.LIST.keep.includes(r.id)&&!nineIds.includes(r.id);
}
async function checkClient(p,r,except){
 const prefix='Пост № '+r.id+'. ';
 const fail=reason=>{throw new Halt(prefix+reason+'. Обработка остановлена. Сохраните журнал TXT.')};
 if(!p||p.id!==r.id||p.owner_id!==-CLIENT)fail('Не совпадает стена или номер записи');
 if(!writable(r,except))fail('Номер не входит в подтверждённый список или защищён');
 if(deleteDenied(p))fail('вк не подтвердил право удаления');
 const reason=reviewReason(p,except,true);
 if(reason)fail(reason);
 const change=comparePost(r.snapshot,capturePost(p));
 if(change.reason)fail(change.reason);
 const ref=extraRefs.get(r.id);
 if(!(ref?await fingerprint(p)===ref[1]:await approved(p)))fail('Текст или дата отличаются от согласованного отчёта');
 for(const type of change.refreshedTypes){
   r.notices??=new Set();
   if(r.notices.has(type))continue;
   const label=type==='audio'?'воспроизведения':attachmentLabel(type);
   note(prefix+'Обновился адрес '+label+'. Номер, владелец и проверяемые данные совпали.');
   r.notices.add(type);
 }

}

async function managed(group,task){
 check(group===CLIENT||group===LAB,'Недопустимая группа.');
 const auth=await timed(bridge.send('VKWebAppGetAuthToken',{app_id:APP,scope:'wall,groups'}),90000);
 guard();check(auth?.access_token,'Доступ вк не подтверждён.');
 async function invoke(method,params,before){
   guard();await new Promise(r=>setTimeout(r,Math.min(1700,Math.max(0,next-Date.now()))));guard();
   next=Date.now()+(method==='wall.post'?1700:550);
   if(before)before();
   try{
     const r=await timed(bridge.send('VKWebAppCallAPIMethod',{method,params:{...params,v:'5.199',access_token:auth.access_token}}),25000);
     if(r?.error||r?.response==null)throw r;
     guard();return r.response;
   }catch(e){guard();throw e instanceof Halt?e:new Halt('Ошибка '+method+'.'+code(e))}
 }
 async function role(){
   const data=await invoke('groups.getById',{group_ids:String(group),fields:'is_admin,admin_level'});
   const g=(data.groups||data)[0];
   check(g?.id===group&&!g.deactivated&&(g.is_admin===1||g.is_admin===true)&&[2,3].includes(g.admin_level),
     'вк не подтвердил права редактора или администратора группы № '+group+'.');
   if(group===LAB)check([1,2].includes(g.is_closed),'Тест разрешён только в закрытой группе № '+LAB+'.');
 }
 const labIds=new Set(),used=new Set();
 const valid=id=>positive(id)&&(group===LAB?labIds.has(id):expected.includes(id)&&!permanent.includes(id));
 async function read(ids){
   check(ids.length>0&&ids.length<=20&&ids.every(id=>valid(id)||group===CLIENT&&permanent.includes(id)),'Неизвестный номер.');
   const posts=ids.map(id=>'-'+group+'_'+id).join(',');
   const a=items(await invoke('wall.getById',{posts}));
   check(Array.isArray(a)&&a.every(p=>p?.owner_id===-group&&ids.includes(p.id))&&new Set(a.map(p=>p.id)).size===a.length,
     'Некорректный ответ по номерам.');
   return a;
 }
 async function erase(r,verify,allowed){
   const id=r.id;
   check(valid(id)&&!used.has(id)&&allowed(),'Запись не подтверждена.');
   const a=await read([id]);
   check(a.length===1,'Не удалось перечитать № '+id+'.');
   await verify(a[0],r);
   const answer=await invoke('wall.delete',{owner_id:-group,post_id:id},()=>{
     check(valid(id)&&!used.has(id)&&allowed()&&journal(group,id)===null,'Повторный или недопустимый запрос № '+id+'.');
     journal(group,id,'sent');used.add(id);inFlight='удаление № '+id;
   });
   check(answer===1,'вк не подтвердил удаление № '+id+'.');
   const after=await read([id]);
   check(!after.length||after[0].is_deleted===1||after[0].is_deleted===true,'Пост № '+id+' всё ещё доступен.');
   journal(group,id,'ok');inFlight='';
 }
 const api={role,read,erase};
 if(group===CLIENT)api.rescan=(except,done)=>inspectAll(session(auth.access_token,'All'),except,
   s=>show('Автоматическая сверка без удаления. '+s),done);
 if(group===LAB){
   api.feed=async()=>items(await invoke('wall.get',{owner_id:-LAB,filter:'owner',offset:0,count:100}));
   api.create=async(message,guid)=>{
     const response=await invoke('wall.post',{owner_id:-LAB,from_group:1,message,guid,close_comments:1},
       ()=>{inFlight='создание тестовой записи '+guid});
     const id=response.post_id;
     check(positive(id)&&!labIds.has(id),'Неизвестный номер тестовой записи.');
     labIds.add(id);inFlight='';return id;
   };
 }
 const runLocked=async()=>{
   await role();journal(group,'check','1');guard();await task(api);
 };
 if(window.navigator?.locks?.request){
   await window.navigator.locks.request('vk-wall-'+group,{ifAvailable:true},async lock=>{
     check(lock,'В другой вкладке уже идёт обработка.');await runLocked();
   });
 }else await runLocked();
}
// Expiry invalidates a confirmation, not the selection. No background polling.
class ExpiredPlan extends Halt {}
function currentPlan(p){
 guard();
 check(plan===p&&p.input===el('Skip').value,'Исключения изменились. Повторите сверку.');
}
function expiredSince(start){
 const elapsed=Date.now()-start;
 return !Number.isFinite(elapsed)||elapsed<0||elapsed>=ttl;
}
function requireFresh(p){
 currentPlan(p);
 if(expiredSince(p.created))throw new ExpiredPlan('Требуется повторная сверка.');
}
async function renewPlan(api,p){
 currentPlan(p);
 question=null;el('Proof').value='';el('Confirm').hidden=true;
 report='';el('Audit').textContent='';el('Detail').hidden=true;refresh();
 const started=Date.now();
 note('Автоматическая сверка · '+new Date().toISOString()+'. Обновляем ленту и 209 записей без удаления.');
 await validateIds();currentPlan(p);
 const result=await api.rescan(p.except,p.done);
 currentPlan(p);
 displayReport(result,'All');
 check(result.completeFeed,'Лента получена не полностью. Удаление заблокировано.');
 const targets=new Map(p.pending.map(r=>[r.id,r]));
 const done=new Set(p.done);
 check(targets.size===p.pending.length&&done.size===p.done.length&&result.rows.length===reviewIds.length,
   'Состав списка изменился. Удаление заблокировано.');
 for(const row of result.rows){
   currentPlan(p);
   const id=row.id,status=journal(CLIENT,id),r=targets.get(id);
   if(done.has(id)){
     check(!r&&status==='ok'&&row.decision==='done','Пост № '+id+'. Состояние на стене не совпадает с журналом.');
   }else if(r){
     check(status===null,'Для № '+id+' уже был запрос. Проверьте журнал.');
     check(row.ok&&row.decision==='plan','Пост № '+id+'. '+(row.reasons.join('. ')||row.note)+'. Удаление заблокировано.');
     // Never replace an approved snapshot with a new one to resolve a mismatch.
     await checkClient(result.direct.get(id),r,p.except);
     targets.delete(id);
   }else{
     check(status===null&&row.decision==='keep'&&(p.except.has(id)||permanent.includes(id))&&
       row.direct==='совпадает с лентой'&&row.historical==='совпадает',
       'Проверьте защищённую запись № '+id+'. Список не обновлён.');
   }
 }
 check(!targets.size&&result.rows.filter(r=>r.decision==='done').length===done.size,'Не все записи подтверждены.');
 await api.role();currentPlan(p);await validateIds();currentPlan(p);
 check(!expiredSince(started),'За время обновления прошло 15 минут. Операция остановлена. Запустите сверку снова.');
 p.created=Date.now();
 note('Автоматическая сверка завершена. Проверено 209 записей. В списке '+p.pending.length+
      '. Ранее удалено по журналу '+p.done.length+'. Защищено '+(209-p.pending.length-p.done.length)+'.');
}
async function inspectClient(api,p){
 currentPlan(p);await validateIds();
 if(expiredSince(p.created)){await renewPlan(api,p);return true}
 for(let i=0;i<p.pending.length;i+=20){
   const part=p.pending.slice(i,i+20);
   const arr=await api.read(part.map(r=>r.id));
   const missing=part.filter(r=>!arr.some(p=>p.id===r.id));
   check(!missing.length,'вк не вернул записи № '+missing.map(r=>r.id).join(', ')+'. Обработка остановлена. Сохраните журнал TXT.');
   for(const r of part){
     check(journal(CLIENT,r.id)===null,'Запрос для № '+r.id+' уже зарегистрирован.');
     await checkClient(arr.find(x=>x.id===r.id),r,p.except);
   }
   currentPlan(p);show('Повторно проверено '+(i+part.length)+' из '+p.pending.length+'.');
   if(expiredSince(p.created)){await renewPlan(api,p);return true}
 }
 return false;
}
function requestFreshConfirmation(p){
 currentPlan(p);
 el('Count').textContent='Осталось '+p.pending.length+'. Подтверждено по журналу '+p.done.length+'.';
 askClient(p);
 const message='Список обновлён. Предыдущее подтверждение сброшено. Проверьте список и подтвердите заново.';
 note(message);show(message);
}

function askClient(p){
 const first=p.pending[0],batch=p.done.length>0;
 const queue=batch?p.pending.slice():[first];
 question={queue,proof:String(batch?queue.length:first.id),plan:p};
 el('Proof').value='';
 el('Review').href='https://vk.com/wall-'+CLIENT+'_'+(batch?p.done[0]:first.id);
 el('Review').textContent=batch?'Проверить первый удалённый пост':'Открыть пост № '+first.id;
 el('Question').textContent='МногоПутешественники · № '+CLIENT+'.\n'+
   (batch?'Проверьте результат первого удаления. Далее будут удалены '+queue.length+' записей. Номера '+queue.map(r=>r.id).join(', ')+'.':
   'Будет удалён только пост № '+first.id+' от '+new Date(first.date*1000).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})+' мск.\n'+first.text)+
   '\nКомментарии исчезнут вместе с постами. Восстановление не гарантировано.';
 el('Prompt').textContent=batch?'Для подтверждения введите количество записей':'Для подтверждения введите номер поста';
 el('Yes').textContent=batch?'Удалить оставшиеся записи: '+queue.length:'Удалить только № '+first.id;
 el('Confirm').hidden=false;
}
async function operate(group,fn){
 busy=true;stop=false;inFlight='';refresh();show('Проверяем права вк…');
 try{await managed(group,fn)}
 catch(e){
   const detail=(e instanceof Halt?e.message:'Обработка прервана.'+code(e))+
     (inFlight?' Результат не подтверждён: '+inFlight+'. Не повторяйте запрос. Сверьте стену.':'');
   clearActions();note(detail);show(detail);
   el('Log').scrollIntoView?.({block:'nearest'});
 }finally{busy=false;stop=false;refresh()}
}
el('Check').onclick=async e=>{
 if(!e.isTrusted||busy||question||!plan)return;
 const p=plan;
 note('Версия 1.17 · Группа № '+CLIENT+' · '+new Date().toISOString()+'. Проверка прав и списка без удаления.');
 await operate(CLIENT,async api=>{
   await inspectClient(api,p);
   note('Права подтверждены. Проверено записей '+p.pending.length+'. Запросы на удаление не отправлялись.');
   askClient(p);show('Права и список проверены. Ожидается подтверждение.');
 });
};
el('Proof').oninput=actionsState;
el('No').onclick=()=>{if(!busy){question=null;el('Confirm').hidden=true;el('Proof').value='';refresh();show('Подтверждение отменено.')}};
el('Yes').onclick=async e=>{
 if(!e.isTrusted||busy||!question||!plan||question.plan!==plan||question.proof!==el('Proof').value)return;
 const {queue,plan:p}=question;
 note('Повторная сверка до отправки запросов. Выбрано '+queue.length+'.');
 question=null;el('Proof').value='';el('Confirm').hidden=true;
 await operate(CLIENT,async api=>{
   if(await inspectClient(api,p)){requestFreshConfirmation(p);return}
   note('Группа № '+CLIENT+' · '+new Date().toISOString()+'. Подтверждено к обработке '+queue.length+'.');
   const allowed=()=>queue.length===(p.done.length?p.pending.length:1)&&queue.every((r,i)=>p.pending[i]===r);
   check(allowed(),'Некорректная очередь.');
   for(const [i,r] of queue.entries()){
     guard();show('Пост № '+r.id+'. Обработано '+i+' из '+queue.length+'.');
     try{
       await api.erase(r,(post,ref)=>checkClient(post,ref,p.except),()=>{
         requireFresh(p);
         return allowed()&&writable(r,p.except);
       });
     }catch(e){
       // Only the pre-send guard may interrupt this way. Never replay a sent request.
       if(!(e instanceof ExpiredPlan)||inFlight)throw e;
       p.done.push(...queue.slice(0,i).map(x=>x.id));p.pending.splice(0,i);
       await renewPlan(api,p);requestFreshConfirmation(p);return;
     }
     note('Удаление № '+r.id+' подтверждено вк.');
   }
   p.done.push(...queue.map(r=>r.id));p.pending.splice(0,queue.length);
   if(p.pending.length){
     el('Count').textContent='Осталось '+p.pending.length+'.';
     askClient(p);show('Первое удаление подтверждено вк. Проверьте результат перед продолжением.');
   }else{
     const saved=await api.read(permanent);
     const visible=saved.filter(x=>!x.is_deleted&&positive(x.date)&&typeof x.text==='string').length;
     const summary='вк подтвердил удаление '+p.done.length+'. Доступно защищённых записей '+visible+' из 18.'+
       (visible===18?'':' Проверьте их на стене.');
     note(summary);show(summary);
     clearActions();
   }
 });
};

// The test can only address IDs returned by wall.post during this single run.
// The cutoff is simulated for these new records after their real time is checked.
el('Lab').onclick=async e=>{
 if(!e.isTrusted||busy||question)return;
 reset();
 await operate(LAB,async api=>{
   const checks=cases();
   const tag=Array.from(window.crypto.getRandomValues(new Uint8Array(8)),n=>n.toString(16).padStart(2,'0')).join('');
   const inputs=['анонс','цена','по стоимости','по записи','ссылка','записаться',
     'цена посетили','запись #МузеиМП','бесплатная запись','по ссылке'];
   const rows=[],start=Math.floor(Date.now()/1000),manual=new Set();
   note('Тест '+tag+' в закрытой группе № '+LAB+'. Проверок правил '+checks+'.');
   for(const [i,body] of inputs.entries()){
     const text='Тест '+tag+' '+(i+1)+' '+body;
     show('Создаём тестовую запись '+(i+1)+' из '+inputs.length+'.');
     const id=await api.create(text,tag+'x'+(i+1));
     rows.push({id,text});note('Создана № '+id+'.');
     if(i===9)manual.add(id);
   }
   function verify(p,r,owners){
     identity(p,LAB);
     const own=owners.filter(x=>x.id===r.id);
     check(own.length===1&&p.id===r.id&&p.date===own[0].date&&p.date>=start-180&&p.date<=Date.now()/1000+180,
       'Не совпадает запись в ленте № '+r.id+'.');
     for(const x of [p,own[0]]){
       check(x.owner_id===-LAB&&(x.from_id==null||x.from_id===-LAB)&&x.post_type==='post'&&
         typeof x.text==='string'&&normalize(x.text).trim()===r.text&&!x.is_deleted&&!x.is_pinned&&
         !x.copy_history&&!x.marked_as_ads&&!x.postponed_id&&!(x.attachments?.length)&&!x.comments?.count&&
         !deleteDenied(x),'Изменилась тестовая запись № '+r.id+'.');
       const simulated={...x,from_id:-LAB,date:CUT-1};
       const found=previewMatch(simulated,manual,false,hits)||previewMatch(simulated,manual,false,inflections);
       check(!!found===(rows.indexOf(r)<6),'Разошлись правила отбора № '+r.id+'.');
     }
   }
   async function verifySet(set){
     const records=await api.read(set.map(r=>r.id)),owners=await api.feed();
     check(Array.isArray(owners)&&records.length===set.length,'Тестовые записи ещё не видны в ленте.');
     for(const r of set)verify(records.find(x=>x.id===r.id),r,owners);
   }
   await api.role();await verifySet(rows);
   for(const [i,r] of rows.slice(0,6).entries()){
     if(i===1){await api.role();await verifySet(rows.slice(1))}
     show('Проверяем удаление тестового поста № '+r.id+'.');
     await api.erase(r,async(post,ref)=>verify(post,ref,await api.feed()),()=>rows[i]===r&&i<6&&!manual.has(r.id));
     note('Удаление № '+r.id+' подтверждено вк.');
   }
   await verifySet(rows.slice(6));
   const owners=await api.feed();
   check(Array.isArray(owners)&&rows.slice(0,6).every(r=>!owners.some(p=>p.id===r.id&&!p.is_deleted)),
     'Лента ещё не подтвердила удаление тестовых записей.');
   const result='Тест пройден. Удалено 6 новых тестовых записей. Сохранены 4 контрольные записи: '+rows.slice(6).map(r=>r.id).join(', ')+'. Дата отбора моделировалась.';
   note(result);show(result);
 });
};

if(!bridge?.send||!window.parent||window.parent===window||new URLSearchParams(location.search).get('vk_app_id')!==String(APP)){
 show('Откройте приложение № '+APP+' внутри вк.');return;
}
try{
 check(el('Keep')&&el('Actions')&&el('Lab'),'Обновите страницу для загрузки версии 1.17.');
 validatePlan(window.LIST);
 el('Keep').textContent=decisions.filter(d=>d.keep).map(d=>d.label+' · '+d.ids.join(', ')).join('\n');
 refresh();show('Сверка не меняет стену. Для удаления нужны отдельная проверка прав и подтверждение.');
}catch(e){show(e.message)}
})();
