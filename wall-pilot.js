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
function match(text){
 if(typeof text!=='string')return '';
 const s=normalize(text);
 if(kept.test(s)||hash.test(s)||(/(?:благотворительн|бесплатн)/iu.test(s)&&/запис/iu.test(s)))return '';
 return hits.exec(s)?.[1]||'';
}
function candidate(p,except){
 if(p?.can_delete===0||p?.can_delete===false)return '';
 return previewMatch(p,except);
}
function previewMatch(p,except,published=false){
 if(!positive(p?.id)||!positive(p.date)||p.date>=CUT||except.has(p.id)||p.is_pinned||p.is_deleted||p.copy_history||
    p.post_type!=='post'||p.marked_as_ads||(p.postponed_id&&!published)||
    p.from_id!==p.owner_id||!Array.isArray(p.attachments??[]))return '';
 for(const a of p.attachments||[]){
   if(!a?.type||!a[a.type]||a.type==='photo'&&(a.photo.owner_id!==p.owner_id||!positive(a.photo.id)))return '';
 }
 return match(p.text);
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
 const bytes=new TextEncoder().encode(JSON.stringify([-CLIENT,rec.id,rec.date,rec.text]));
 const raw=await window.crypto.subtle.digest('SHA-256',bytes);
 return hashes.includes(Array.from(new Uint8Array(raw),x=>x.toString(16).padStart(2,'0')).join(''));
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
 const detail=['вк · версия 1.8 · группа 166540421 · '+new Date().toISOString(),
 feed?'В ленте '+feed.total+' записей. По фильтру найдено '+feed.plan.length+'.':'Сбой чтения ленты. '+feedError,
 summary,'Отсутствие в ответе не подтверждает удаление.','', '41 ранее пропущенная запись',...lines(true),'','68 общих записей',...lines(false)].join('\n');
 return {detail,summary,report,partial:!!feedError||!!errors.size};
}
class ReadError extends Halt {}
class Stopped extends Halt {}
if(typeof module!=='undefined'&&module.exports&&typeof window==='undefined'){
 module.exports={diagnostics,scan,originalIds,difference,cases,ReadError,match};return;
}
const el=id=>document.getElementById('wp'+id),bridge=window.vkBridge;
let busy=false,stop=false,next=0,report='';
const show=s=>el('Status').textContent=s;
function guard(){if(stop)throw new Stopped('Проверка остановлена.')}
function code(e){
 const x=e?.error_data?.error_reason||e?.error_data||e?.error||e;
 return Number.isInteger(x?.error_code)?' Код вк '+x.error_code+'.':'';
}
function timed(job,ms){
 let timer;
 return Promise.race([job,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new ReadError('вк не ответил вовремя.')),ms)})]).finally(()=>clearTimeout(timer));
}
function reader(token){
 return async(method,params)=>{
   const feed=method==='wall.get'&&params.owner_id===-CLIENT&&params.filter==='owner';
   const direct=method==='wall.getById'&&params.posts.split(',').every(x=>originalIds.some(id=>x==='-'+CLIENT+'_'+id));
   check(feed||direct,'Запрос запрещён.');
   guard();await new Promise(r=>setTimeout(r,Math.max(0,next-Date.now())));guard();next=Date.now()+550;
   try{
     const r=await timed(bridge.send('VKWebAppCallAPIMethod',{method,params:{...params,v:'5.199',access_token:token}}),25000);
     if(r?.error||r?.response==null)throw r;
     guard();return r.response;
   }catch(e){guard();throw e instanceof Halt?e:new ReadError('Ошибка '+method+'.'+code(e))}
 };
}
el('Stop').onclick=()=>{stop=true;el('Stop').disabled=true;show('Останавливаем проверку…')};
el('Scan').onclick=async e=>{
 if(!e.isTrusted||busy)return;
 busy=true;stop=false;report='';el('Scan').disabled=el('Save').disabled=true;el('Stop').disabled=false;
 el('Audit').textContent='';el('Detail').hidden=true;
 try{
   cases();const except=excludes(window.LIST,'');
   check(window.reviewedVK?.length===109&&window.crypto?.subtle,'Не удалось загрузить исходные данные. Обновите страницу.');
   show('Ожидаем разрешение вк…');
   const auth=await timed(bridge.send('VKWebAppGetAuthToken',{app_id:APP,scope:'wall'}),90000);
   guard();check(auth?.access_token,'Доступ вк не подтверждён.');
   const result=await diagnostics(reader(auth.access_token),except,approved,show);
   guard();report=result.detail;el('Audit').textContent=report;el('Detail').hidden=false;
   show((result.partial?'Частичная проверка. ':'Проверка завершена. ')+'Сохраните отчёт.\n'+result.summary);
 }catch(e){show(e instanceof Halt?e.message:'Проверка прервана.'+code(e))}
 finally{busy=false;el('Scan').disabled=false;el('Stop').disabled=true;el('Save').disabled=!report}
};
el('Save').onclick=()=>{
 if(!report||busy)return;
 const a=document.createElement('a');a.download='VK-audit-109.txt';
 a.href=URL.createObjectURL(new Blob(['\ufeff',report],{type:'text/plain;charset=utf-8'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};
if(!bridge?.send||!window.parent||window.parent===window||new URLSearchParams(location.search).get('vk_app_id')!==String(APP)){
 show('Откройте приложение № '+APP+' внутри вк.');return;
}
el('Scan').disabled=false;show('Готово к проверке. Изменения на стене отключены.');
})();
