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
function candidate(p,except){
 if(p?.can_delete===0||p?.can_delete===false)return '';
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
   for(const s of [...protect,...tags,'#Другое_мп','#МарафонМП#ЖанроваяСкульптураМП','В\nФОТОАЛЬБОМЕ','фото :','ФОТОАЛЬБОМ :','#МП','#ЦифровойКодЛета','#ПалитраМногопутешественника'])ok(!match(w+' — '+s));
 }
 for(const s of ['сцена','себестоимость','видеозапись','рассылка','перезаписаться','анонсы','бесплатная запись','благотворительная запись'])ok(!match(s));
 ok(match('прошёл анонс')==='анонс');ok(match('прошел цена')==='цена');
 return count;
}
function identity(p,g){
 check(p?.owner_id===-g&&positive(p.id)&&positive(p.date)&&!p.is_deleted,'Не удалось подтвердить стену и номер поста.');
 return p;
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
 if(p.can_delete===0||p.can_delete===false)return 'Только просмотр по правам аккаунта';
 return '';
}
async function scan(call,except,notify,track=new Set(),valid=async()=>false){
 const observed=new Map();
 notify('Запрашиваем доступные публикации вк. Только чтение…');
 let total,offset=0,allIds=new Set(),plan=[];
 do{
   const r=await call('wall.get',{owner_id:-CLIENT,count:100,offset,filter:'owner'});
   if(total===undefined)total=r.count;
   check(Number.isSafeInteger(total)&&total>=0&&r.count===total&&Array.isArray(r.items)&&(r.items.length||!total),'Стена изменилась или получен неполный ответ.');
   for(const p of r.items){
     check(p?.owner_id===-CLIENT&&positive(p.id),'Не удалось подтвердить стену и номер поста.');
     check(!allIds.has(p.id),'Повтор номера при чтении стены. Нужна повторная проверка.');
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
     if(word)plan.push({id:p.id,text:p.text,date:p.date,word,snapshot:stamp(verified),blocked:p.can_delete===false||p.can_delete===0});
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
   'Из 41 ранее пропущенной записи',...[...totals].map(([key,n])=>n+' — '+key)].join('\n');
 const lines=flag=>report.filter(x=>difference.has(x.id)===flag).map(x=>'№ '+x.id+' | лента — '+x.left+' | по номеру — '+x.right);
 const detail=['вк · версия 1.10 · группа 166540421 · '+new Date().toISOString(),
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
   lines.push('№ '+id+' | лента — '+(feedError||await describe(a))+' | по номеру — '+(directError||await describe(b)));
 }
 const summary=[directError||feedError?'Проверка неполная.':'Сверка завершена.',
   'Доступно хотя бы в одном ответе '+found+' из 9. В обоих ответах совпало с архивом '+both+' из 9.',
   feed?'Проверено публикаций в ленте '+feed.total+'. Только по другим формам слов найдено ещё '+forms.size+'.':'Лента не проверена. Подсчёт форм слов недоступен.'].join('\n');
 return {summary,detail:['вк · версия 1.10 · группа '+CLIENT+' · '+new Date().toISOString(),summary,
   'Отсутствие в ответе не подтверждает удаление. Проверка не меняет список из 109 записей.',...lines,
   'Другие формы слов в ленте с учётом исключений. Только для просмотра.',...[...forms].map(([id,w])=>'№ '+id+' · '+w)].join('\n')};
}
class ReadError extends Halt {}
class Stopped extends Halt {}
if(typeof module!=='undefined'&&module.exports&&typeof window==='undefined'){
 module.exports={diagnostics,scan,originalIds,difference,cases,ReadError,match,formOnly,nineIds};return;
}
async function group(call,g){
 const r=await call('groups.getById',{group_ids:String(g),fields:'is_admin,admin_level'});
 const a=(r.groups||r)[0];
 check(a?.id===g&&!a.deactivated&&(a.is_admin===1||a.is_admin===true)&&[2,3].includes(a.admin_level),
 'вк не подтвердил права редактора или администратора сообщества № '+g+'.');
}
async function fetchPost(call,g,id){
 const a=items(await call('wall.getById',{posts:'-'+g+'_'+id}));
 check(a?.length===1&&a[0]?.id===id,'Не удалось перечитать пост № '+id+'.');
 return identity(a[0],g);
}
async function gone(call,g,id){
 const a=items(await call('wall.getById',{posts:'-'+g+'_'+id}));
 check(Array.isArray(a)&&(a.length===0||a.length===1&&a[0].owner_id===-g&&a[0].id===id&&a[0].is_deleted===1),
 'вк не подтвердил исчезновение № '+id+'. Не повторяйте удаление, проверьте стену.');
}

const when=r=>new Date(r.date*1000).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'});
const link=r=>'https://vk.com/wall-'+CLIENT+'_'+r.id;
const escape=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
function html(plan,total){
 return '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>План проверки вк</title><style>body{font:16px/1.5 system-ui;max-width:950px;margin:auto;padding:16px}article{padding:14px 0;border-top:1px solid #ccc;overflow-wrap:anywhere}p{white-space:pre-wrap}a{color:#0566a1}</style><h1>Предварительная сверка · группа '+CLIENT+'</h1><p>На момент проверки выбрано '+plan.length+' из '+total+'. До 01.10.2026 по Москве. Список по доступным публикациям сообщества. Список для сверки перед удалением.</p>'+
 plan.map(r=>'<article><a rel="noreferrer" target="_blank" href="'+link(r)+'">№ '+r.id+'</a> · '+escape(when(r))+' МСК · '+escape(r.word)+'<p>'+escape(r.text)+'</p></article>').join('')+'</html>';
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
const journalKey=id=>'vk:dec:wall:'+CLIENT+':'+id;
const show=s=>{el('Status').textContent=s;el('Progress').textContent=records.length?s:''};
let inFlight=0;
let nineMode=false;
let busy=false,stop=false,next=0,report='',records=[],total=0,except=new Set(),pending=null,checkedAt=0,failed=false;
const done=new Set(),omitted=new Set();
const selected=()=>records.filter(r=>!done.has(r.id)&&!omitted.has(r.id));
function guard(){if(stop)throw new Stopped('Остановлено.')}
function proof(){return pending?.rest?String(pending.queue.length):String(pending?.queue[0].id)}
function refresh(){
 const hold=busy||!!pending, n=selected().length;
 el('Nine').disabled=el('Scan').disabled=el('Skip').disabled=hold;
 el('Stop').disabled=!busy||stop;
 el('Halt').hidden=!busy||stop;
 el('Save').disabled=hold||!report;
 el('Actions').hidden=!records.length;
 el('Export').disabled=hold||!n;
 el('Plan').inert=hold;
 el('Count').textContent='Выбрано '+n+' из '+records.length+'. Подтверждено удаление '+done.size+'.';
 el('Check').disabled=hold||!n||failed;
 const blocked=hold||!n||!checkedAt||failed;
 el('First').disabled=blocked||!!done.size;
 el('Rest').disabled=blocked||!done.size;
 el('Confirm').hidden=!pending;
 el('Yes').disabled=busy||!pending||failed||el('Proof').value!==proof();
}
function render(){
 const frag=document.createDocumentFragment();
 for(const r of records){
   if(done.has(r.id))continue;
   const box=document.createElement('label'),input=document.createElement('input'),a=document.createElement('a');
   input.type='checkbox';input.checked=!omitted.has(r.id);
   input.onchange=()=>{
     if(busy||pending||failed){input.checked=!omitted.has(r.id);return}
     if(input.checked)omitted.delete(r.id);else omitted.add(r.id);
     checkedAt=0;show('Выбор изменён. Проверьте права и список ещё раз.');refresh();
   };
   a.textContent='№ '+r.id;a.href=link(r);a.target='_blank';a.rel='noreferrer';
   box.append(input,a,' · '+when(r)+' МСК · '+r.word,document.createElement('br'),r.text);
   frag.append(box);
 }
 el('Plan').replaceChildren(frag);
}
function clearPlan(){
 nineMode=false;el('Title').textContent='Отчёт по всем 109 записям';el('Detail').open=false;
 records=[];omitted.clear();done.clear();checkedAt=0;pending=null;failed=false;report='';
 el('Plan').replaceChildren();el('Detail').hidden=true;el('Audit').textContent='';el('Proof').value='';
}
function session(token,manage,confirmed){
 const permits=new Set(confirmed.map(r=>r.id));
 return async(method,params)=>{
   const feed=method==='wall.get'&&params.owner_id===-CLIENT&&params.filter==='owner';
   const direct=method==='wall.getById'&&params.posts.split(',').every(x=>originalIds.some(id=>x==='-'+CLIENT+'_'+id));
   const role=manage&&method==='groups.getById'&&params.group_ids===String(CLIENT);
   const id=params.post_id;
   const write=manage&&method==='wall.delete'&&params.owner_id===-CLIENT&&originalIds.includes(id)&&permits.has(id);
   const auditOnly=!manage&&!confirmed.length&&(feed||method==='wall.getById'&&params.posts===nineRequest);
   check(nineMode?auditOnly:feed||direct||role||write,'Запрос запрещён.');
   guard();await new Promise(r=>setTimeout(r,Math.max(0,next-Date.now())));guard();
   if(write){
     check(permits.delete(id)&&!omitted.has(id)&&!done.has(id)&&!except.has(id),'Номер не подтверждён.');
     const key=journalKey(id);
     check(!localStorage.getItem(key),'№ '+id+' — повторный запрос заблокирован.');
     localStorage.setItem(key,'sent');
     check(localStorage.getItem(key)==='sent','Не удалось записать журнал.');
     inFlight=id;
   }
   next=Date.now()+550;
   try{
     const r=await timed(bridge.send('VKWebAppCallAPIMethod',{method,params:{...params,v:'5.199',access_token:token}}),25000);
     if(r?.error||r?.response==null)throw r;
     guard();return r.response;
   }catch(e){guard();throw e instanceof Halt?e:new ReadError('Ошибка '+method+'.'+code(e))}
 };
}
async function run(manage,confirmed,job){
 busy=true;stop=false;inFlight=0;refresh();
 try{
   cases();show('Ожидаем разрешение вк…');
   const auth=await timed(bridge.send('VKWebAppGetAuthToken',{app_id:APP,scope:manage?'wall,groups':'wall'}),90000);
   guard();check(auth?.access_token,'Доступ вк не подтверждён.');
   const perform=async()=>job(session(auth.access_token,manage,confirmed));
   if(confirmed.length&&window.navigator?.locks?.request){
     await window.navigator.locks.request('vk-wall-'+CLIENT,{ifAvailable:true},async lock=>{
       check(lock,'В другой вкладке уже идёт удаление.');await perform();
     });
   }else await perform();
 }catch(e){
   checkedAt=0;
   if(confirmed.length)failed=true;
   const detail=inFlight?' Не подтверждён результат по № '+inFlight+'. Проверьте стену. Не повторяйте запрос.':'';
   if(inFlight)el('Log').textContent+=detail;
   show((e instanceof Halt?e.message:'Операция прервана.'+code(e))+detail+(confirmed.length?
     ' Обработка остановлена. Подтверждено удаление '+done.size+'. Автоматического повтора нет.':' Изменений на стене нет.'));
 }finally{busy=false;stop=false;refresh()}
}
function verifyCurrent(p,r){
 identity(p,CLIENT);
 check(p.id===r.id&&originalIds.includes(p.id)&&records.includes(r)&&!omitted.has(r.id)&&!done.has(r.id),'Запись не выбрана.');
 const normalized={...p,from_id:p.from_id??-CLIENT};
 // The feed and getById were both verified against the same approved text and date.
 // Compare fresh getById metadata with that same API's snapshot, including attachments.
 check(!reasonFor(p,except,true)&&p.date===r.date&&p.text===r.text&&stamp(normalized)===r.directStamp,
   '№ '+r.id+' — запись изменилась или нет прав. Проверьте стену заново.');
}
async function inspect(call,queue){
 check(queue.length>0&&queue.length<=109&&new Set(queue.map(r=>r.id)).size===queue.length,'Неверный список.');
 await group(call,CLIENT);
 try{
   const key='vk:dec:check:'+CLIENT;
   localStorage.setItem(key,'1');check(localStorage.getItem(key)==='1','Журнал недоступен.');
 }catch{throw new Halt('Браузер блокирует журнал операций.')}
 for(let i=0;i<queue.length;i+=20){
   const part=queue.slice(i,i+20);
   const arr=items(await call('wall.getById',{posts:part.map(r=>'-'+CLIENT+'_'+r.id).join(',')}));
   check(Array.isArray(arr)&&arr.length===part.length&&new Set(arr.map(p=>p?.id)).size===part.length,'Получен неполный список. Обновите проверку.');
   for(const r of part){
     check(!localStorage.getItem(journalKey(r.id)),'№ '+r.id+' — ранее отправлен запрос. Сверьте стену и снимите отметку с этой записи.');
     check(await approved(r),'№ '+r.id+' вне исходного списка.');
     verifyCurrent(arr.find(p=>p?.id===r.id),r);
   }
   guard();show('Повторная сверка. Проверено '+(i+part.length)+' из '+queue.length+'.');
 }
}
el('Stop').onclick=()=>{if(busy){stop=true;refresh();show('Останавливаем…')}};
el('Halt').onclick=el('Stop').onclick;
el('Skip').oninput=()=>{if(!busy&&!pending){clearPlan();refresh();show('Исключения изменены. Проверьте стену заново.')}};
el('Nine').onclick=async e=>{
 if(!e.isTrusted||busy||pending)return;
 clearPlan();nineMode=true;
 el('Title').textContent='Сверка 9 записей и других форм слов';
 await run(false,[],async call=>{
   check(window.crypto?.subtle,'Проверка архива недоступна. Обновите страницу.');
   const result=await inspectNine(call,excludes(window.LIST,el('Skip').value),show);
   guard();report=result.detail;el('Audit').textContent=report;el('Detail').hidden=false;el('Detail').open=true;
   show(result.summary);
 });
};
el('Scan').onclick=async e=>{
 if(!e.isTrusted||busy||pending)return;
 clearPlan();
 await run(false,[],async call=>{
   except=excludes(window.LIST,el('Skip').value);
   check(window.reviewedVK?.length===109&&window.crypto?.subtle,'Не удалось загрузить исходные данные. Обновите страницу.');
   const result=await diagnostics(call,except,approved,show);
   guard();report=result.detail;el('Audit').textContent=report;el('Detail').hidden=false;
   total=result.total;
   const matched=new Set(result.verified.map(r=>r.id));
   const blocked=originalIds.filter(id=>!except.has(id)&&!matched.has(id)&&!confirmedGone(id,result.report));
   if(!result.partial&&!blocked.length)records=result.verified;
   render();
   show((result.partial?'Частичная проверка. Удаление недоступно. ':'Проверка завершена. ')+result.summary+
    (blocked.length?'\nУдаление заблокировано. Сверьте номера '+blocked.join(', ')+'. Если нужно сохранить их, добавьте их в исключения и запустите проверку заново.':''));
 });
};
function confirmedGone(id,rows){
 const r=rows.find(x=>x.id===id);
 const absent=s=>s==='нет в ответе'||s==='вк пометил запись удалённой';
 try{return absent(r.left)&&absent(r.right)&&localStorage.getItem(journalKey(id))==='ok'}catch{return false}
}
el('Check').onclick=async e=>{
 if(!e.isTrusted||busy||pending||failed||!selected().length)return;
 const queue=selected();checkedAt=0;
 await run(true,[],async call=>{
   await inspect(call,queue);guard();checkedAt=Date.now();
   show('Права подтверждены. Проверено '+queue.length+' записей. Удаление не запускалось.');
 });
};
function ask(e,rest){
 if(!e.isTrusted||busy||pending||!checkedAt||failed||rest!==!!done.size||!selected().length)return;
 const queue=rest?selected():selected().slice(0,1),first=queue[0];
 pending={rest,queue};el('Proof').value='';
 el('Review').href=link(first);el('Review').textContent='Открыть запись № '+first.id;
 el('Question').textContent='МногоПутешественники · № '+CLIENT+'. '+
   (rest?'Проверьте результат удаления первой записи на стене. Будут удалены ещё '+queue.length+' записей. Номера '+queue.map(r=>r.id).join(', ')+'.':
   'Будет удалена только запись № '+first.id+' от '+when(first)+' МСК.\n'+first.text)+
   '\nОбсуждения исчезнут вместе с постами. Восстановление не гарантировано.';
 el('Prompt').textContent=rest?'Для подтверждения введите количество оставшихся записей':'Для подтверждения введите номер первой записи';
 el('Yes').textContent=rest?'Удалить оставшиеся записи — '+queue.length:'Удалить только № '+first.id;
 refresh();
}
el('First').onclick=e=>ask(e,false);
el('Rest').onclick=e=>ask(e,true);
el('No').onclick=()=>{if(!busy){pending=null;el('Proof').value='';refresh()}};
el('Proof').oninput=refresh;
el('Yes').onclick=async e=>{
 if(!e.isTrusted||busy||!checkedAt||!pending||failed||el('Proof').value!==proof())return;
 const {queue,rest}=pending;pending=null;el('Proof').value='';
 if(Date.now()-checkedAt>15*60*1000){checkedAt=0;show('Повторите проверку прав и списка.');refresh();return}
 await run(true,queue,async call=>{
   await inspect(call,queue);
   for(const r of queue){
     guard();show('Повторная сверка перед удалением № '+r.id+'. Подтверждено удаление '+done.size+'.');
     const p=await fetchPost(call,CLIENT,r.id);
     verifyCurrent(p,r);
     guard();show('Запрос на удаление № '+r.id+'.');
     check(await call('wall.delete',{owner_id:-CLIENT,post_id:r.id})===1,'Нет подтверждения удаления № '+r.id+'.');
     await gone(call,CLIENT,r.id);
     localStorage.setItem(journalKey(r.id),'ok');done.add(r.id);inFlight=0;
     el('Log').textContent='Подтверждено удаление '+done.size+'. Номера '+[...done].join(', ')+'.';
   }
   show(rest?'Выбранные записи удалены. Сверьте стену.':'вк подтвердил удаление № '+queue[0].id+'. Сверьте результат на стене.');
 });
 render();refresh();
};
function download(name,content,type){
 const a=document.createElement('a');a.download=name;
 a.href=URL.createObjectURL(new Blob([content],{type:type+';charset=utf-8'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
el('Save').onclick=()=>{if(report&&!busy&&!pending)download(nineMode?'VK-audit-9.txt':'VK-audit-109.txt','\ufeff'+report,'text/plain')};
el('Export').onclick=()=>{if(!busy&&!pending&&selected().length)download('VK-plan-'+new Date().toISOString().slice(0,10)+'.html',html(selected(),total),'text/html')};
if(!bridge?.send||!window.parent||window.parent===window||new URLSearchParams(location.search).get('vk_app_id')!==String(APP)){
 show('Откройте приложение № '+APP+' внутри вк.');return;
}
refresh();show('Проверка не меняет стену. Для удаления нужно отдельное подтверждение.');
})();
