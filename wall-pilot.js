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
function previewMatch(p,except){
 if(!positive(p?.id)||!positive(p.date)||p.date>=CUT||except.has(p.id)||p.is_pinned||p.is_deleted||p.copy_history||
    p.post_type!=='post'||p.marked_as_ads||p.postponed_id||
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
function labRows(tag){
 return [...words, 'цена • '+protect.join(', '),'запись • '+tags.join(' ')].map((s,i)=>'Тест очистки '+tag+' / '+(i+1)+'\n'+s);
}
const items=r=>Array.isArray(r)?r:r?.items;
async function group(call,g){
 const r=await call('groups.getById',{group_ids:String(g),fields:'is_admin,admin_level'});
 const a=(r.groups||r)[0];
 check(a?.id===g&&!a.deactivated&&(a.is_admin===1||a.is_admin===true)&&[2,3].includes(a.admin_level),
 'ВК не подтвердил права редактора или администратора сообщества № '+g+'.');
 if(g===LAB)check([1,2].includes(a.is_closed),'Тест разрешён только в закрытой группе № '+LAB+'.');
}
async function fetchPost(call,g,id){
 const a=items(await call('wall.getById',{posts:'-'+g+'_'+id}));
 check(a?.length===1&&a[0]?.id===id,'Не удалось перечитать пост № '+id+'.');
 return identity(a[0],g);
}
async function gone(call,g,id){
 const a=items(await call('wall.getById',{posts:'-'+g+'_'+id}));
 check(Array.isArray(a)&&(a.length===0||a.length===1&&a[0].owner_id===-g&&a[0].id===id&&a[0].is_deleted===1),
 'ВК не подтвердил исчезновение № '+id+'. Не повторяйте удаление, проверьте стену.');
}

// Recovery for the eight posts explicitly acknowledged by VK. No writes except
// wall.delete for the first six validated IDs. Never discover targets by search.
const SERIES='0A904E950019';
function canon(s){
 check(typeof s==='string','ВК не вернул текст.');
 return s.normalize('NFC').replace(/<br\s*\/?>/gi,' ')
  .replace(/&(?:nbsp|bull|sol|colon|num|comma|#(?:[0-9]{1,7}|x[a-f0-9]{1,6}));/gi,m=>{
    const key=m.slice(1,-1).toLowerCase();
    if(key[0]!=='#')return {nbsp:' ',bull:'•',sol:'/',colon:':',num:'#',comma:','}[key];
    const n=key[1]==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
    return n>0&&n<=0x10ffff?String.fromCodePoint(n):m;
  }).replace(/[\u200b\ufeff]/g,'').replace(/\s+/gu,' ').trim();
}
// Only for this closed lab. owner_id alone identifies the wall, not the author.
async function labOwners(call,rows){
 if(!rows.some(p=>!p.is_deleted&&p.from_id==null))return [];
 const r=await call('wall.get',{owner_id:-LAB,filter:'owner',count:100,offset:0});
 check(Array.isArray(r?.items),'ВК не вернул список публикаций сообщества.');
 return r.items;
}
function confirmLabAuthor(p,owners){
 if(p.from_id!=null)return p;
 const matches=owners.filter(x=>x?.id===p.id);
 const q=matches[0];
 check(matches.length===1&&q.owner_id===-LAB&&!q.is_deleted&&q.date===p.date&&
       (q.from_id==null||q.from_id===-LAB)&&q.post_type==='post'&&canon(q.text)===canon(p.text),
       '№ '+p.id+' — автор отсутствует и публикацию не удалось подтвердить через фильтр ВК owner.');
 // Normalize only after independent verification. Never persist inferred IDs.
 return {...p,from_id:-LAB};
}
async function recheckLab(call,rec){
 const p=await fetchPost(call,LAB,rec.id);
 return verifyLab(p,rec,await labOwners(call,[p]));
}
function verifyLab(raw,rec,owners){
 const p=confirmLabAuthor(identity(raw,LAB),owners),id=p.id;
 check(id===rec.id,'ВК вернул другой номер.');
 const fields=[];
 if(p.from_id!==-LAB)fields.push('автор '+(p.from_id==null?'не указан':Number(p.from_id)>0?'личный профиль':'другое сообщество'));
 if(typeof p.text!=='string')fields.push('текст отсутствует');
 else {
   const a=canon(p.text),b=canon(rec.text);
   if(a!==b){
     let i=0;while(i<a.length&&i<b.length&&a[i]===b[i])i++;
     const point=s=>s[i]?'U+'+s.codePointAt(i).toString(16).toUpperCase():'конец';
     fields.push('текст с позиции '+(i+1)+' · ожидалось '+point(b)+', получено '+point(a)+' · длина '+a.length+' вместо '+b.length);
   }
 }
 if(p.date<Date.parse('2026-12-24T00:00:00+03:00')/1000||p.date>Date.now()/1000+180)fields.push('дата');
 if(p.post_type!=='post')fields.push('тип записи');
 if(p.is_pinned)fields.push('закреп');
 if(p.copy_history)fields.push('репост');
 if(p.edited)fields.push('редактирование');
 if(!Array.isArray(p.attachments??[])||p.attachments?.length)fields.push('вложения');
 if(p.comments?.count||p.likes?.count||p.reposts?.count)fields.push('реакции, комментарии или репосты');
 check(!fields.length,'№ '+id+' — '+fields.join(', ')+'.');
 const hit=candidate({...p,date:CUT-1,text:canon(p.text)},new Set());
 check(rec.control?!hit:hit===rec.word,'№ '+id+' — не совпало правило или нет права удаления.');
 return p;
}
async function resume(call,notify,storage){
 const n=cases(), records=labRows(SERIES).map((text,i)=>({id:40+i,text,control:i>=6,word:words[i]}));
 const state=id=>'vk:wall-test:'+LAB+':'+SERIES+':'+id;
 const done=new Set(),pending=[];
 function status(s){notify('Серия '+SERIES+' · локальных проверок '+n+'.\n'+s+'\nПодтверждено удаление: '+([...done].join(', ')||'—')+'.')}
 status('Сверяем группу и записи № 40–47 без публикаций…');
 await group(call,LAB);
 const response=items(await call('wall.getById',{posts:records.map(r=>'-'+LAB+'_'+r.id).join(',')}));
 check(Array.isArray(response)&&response.every(p=>p?.owner_id===-LAB&&records.some(r=>r.id===p.id))&&new Set(response.map(p=>p.id)).size===response.length,'ВК вернул неверный набор записей.');
 const owners=await labOwners(call,response);
 const failures=[];
 for(const rec of records){
   const p=response.find(x=>x.id===rec.id);
   const prior=storage.getItem(state(rec.id));
   if(!rec.control&&prior==='ok'&&(!p||p.is_deleted===1)){done.add(rec.id);continue}
   if(!p||p.is_deleted){failures.push('№ '+rec.id+' — запись недоступна.');continue}
   if(prior){failures.push('№ '+rec.id+' — ранее отправлен запрос. Повтор заблокирован.');continue}
   try{rec.snapshot=stamp(verifyLab(p,rec,owners));if(!rec.control)pending.push(rec)}
   catch(e){if(!(e instanceof Halt))throw e;failures.push(e.message)}
 }
 check(failures.length===0,failures.join('\n'));
 if(pending.length)await group(call,LAB);
 for(const rec of pending){
   const id=rec.id;
   status('Сверяем № '+id+' перед удалением…');
   const p=await recheckLab(call,rec);
   check(id>=40&&id<=45&&stamp(p)===rec.snapshot,'№ '+id+' изменился после сверки.');
   status('Запрос на удаление № '+id+'…');
   await erase(call,LAB,id,storage,state(id));done.add(id);
 }
 for(const rec of records.slice(6))await recheckLab(call,rec);
 check(done.size===6,'Проверка неполная.');
 status('Тест пройден. № 40–45 удалены. № 46 и 47 с исключениями сохранены. Дата отбора моделировалась.');
 return [...done];
}

function excludes(list,extra){
 check(list?.gid===CLIENT&&Array.isArray(list.keep)&&list.keep.length>=3870&&list.keep.every(positive),'Отсутствует прежний список защищённых номеров.');
 const ids=extra.split(/[\s,;]+/).filter(Boolean);
 check(ids.every(s=>/^[1-9]\d*$/.test(s)&&positive(Number(s))),'Укажите только номера постов через запятую.');
 return new Set([...list.keep,...ids.map(Number)]);
}
async function scan(call,except,notify){
 notify('Запрашиваем доступные публикации ВК. Только чтение…');
 let total,offset=0,allIds=new Set(),plan=[];
 do{
   const r=await call('wall.get',{owner_id:-CLIENT,count:100,offset,filter:'owner'});
   if(total===undefined)total=r.count;
   check(Number.isSafeInteger(total)&&total>=0&&r.count===total&&Array.isArray(r.items)&&(r.items.length||!total),'Стена изменилась или получен неполный ответ.');
   for(const p of r.items){
     identity(p,CLIENT);
     check(!allIds.has(p.id),'Повтор номера при чтении стены. Нужна повторная проверка.');
     allIds.add(p.id);
     // This page was requested with filter=owner. Never infer authorship from owner_id alone.
     const verified=p.from_id==null?{...p,from_id:-CLIENT}:p;
     const word=previewMatch(verified,except);
     if(word)plan.push({id:p.id,text:p.text,date:p.date,word,snapshot:stamp(verified),blocked:p.can_delete===false||p.can_delete===0});
   }
   offset+=r.items.length;notify('Прочитано '+offset+' из '+total+'. Подходят '+plan.length+'. Изменений нет.');
 }while(offset<total);
 check(offset===total,'Размер стены изменился.');
 return {total,plan};
}
async function erase(call,g,id,storage,key){
 check(!storage.getItem(key),'№ '+id+' — ранее отправлен запрос. Проверьте стену, повтор заблокирован.');
 storage.setItem(key,'sent');
 check(storage.getItem(key)==='sent','Не удалось записать журнал.');
 check(await call('wall.delete',{owner_id:-g,post_id:id})===1,'Нет подтверждения удаления № '+id+'.');
 await gone(call,g,id);
 storage.setItem(key,'ok');
}
async function approved(rec){
 const hashes=window.reviewedVK;
 if(!Array.isArray(hashes)||hashes.length!==109||!window.crypto?.subtle)return false;
 const bytes=new TextEncoder().encode(JSON.stringify([-CLIENT,rec.id,rec.date,rec.text]));
 const raw=await window.crypto.subtle.digest('SHA-256',bytes);
 return hashes.includes(Array.from(new Uint8Array(raw),x=>x.toString(16).padStart(2,'0')).join(''));
}
const journalKey=id=>'vk:dec:wall:'+CLIENT+':'+id;
function verifyCurrent(p,rec,except){
 identity(p,CLIENT);
 check(p.id===rec.id,'ВК вернул другой номер.');
 const verified=p.from_id==null?{...p,from_id:-CLIENT}:p;
 check(rec.word&&candidate(verified,except)===rec.word&&stamp(verified)===rec.snapshot,
  '№ '+rec.id+' — запись изменилась или нет прав. Проверьте список заново.');
}
async function inspectSelection(call,queue,except,notify){
 check(queue.length>0&&queue.length<=109,'Проверьте выбранные записи.');
 await group(call,CLIENT);
 try{
   const key='vk:dec:check:'+CLIENT;
   localStorage.setItem(key,'1');
   check(localStorage.getItem(key)==='1','Журнал недоступен.');
 }catch{throw new Halt('Браузер блокирует журнал операций. Откройте приложение в обычном окне.')}
 for(let i=0;i<queue.length;i+=20){
   const part=queue.slice(i,i+20);
   const posts=part.map(r=>'-'+CLIENT+'_'+r.id).join(',');
   const arr=items(await call('wall.getById',{posts}));
   check(Array.isArray(arr)&&arr.length===part.length&&new Set(arr.map(p=>p?.id)).size===part.length,'Получен неполный список. Обновите проверку стены.');
   for(const rec of part){
     check(!localStorage.getItem(journalKey(rec.id)),'№ '+rec.id+' — ранее отправлен запрос. Сверьте стену и снимите отметку у этой записи.');
     check(await approved(rec),'№ '+rec.id+' вне согласованного списка.');
     verifyCurrent(arr.find(p=>p.id===rec.id),rec,except);
   }
   notify('Проверено '+(i+part.length)+' из '+queue.length+'. На стене ничего не изменено.');
 }
}
async function deleteReviewed(call,rec,except,storage){
 check(await approved(rec),'№ '+rec.id+' отсутствует в согласованной выгрузке.');
 const p=await fetchPost(call,CLIENT,rec.id);
 verifyCurrent(p,rec,except);
 await erase(call,CLIENT,p.id,storage,journalKey(p.id));
}
const when=r=>new Date(r.date*1000).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'});
const link=r=>'https://vk.com/wall-'+CLIENT+'_'+r.id;
const escape=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
function html(plan,total){
 return '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>План проверки ВК</title><style>body{font:16px/1.5 system-ui;max-width:950px;margin:auto;padding:16px}article{padding:14px 0;border-top:1px solid #ccc;overflow-wrap:anywhere}p{white-space:pre-wrap}a{color:#0566a1}</style><h1>Предварительная сверка · группа '+CLIENT+'</h1><p>На момент проверки выбрано '+plan.length+' из '+total+'. До 01.10.2026 по Москве. Список по доступным публикациям сообщества. Права на удаление не проверялись.</p>'+
 plan.map(r=>'<article><a rel="noreferrer" target="_blank" href="'+link(r)+'">№ '+r.id+'</a> · '+escape(when(r))+' МСК · '+escape(r.word)+'<p>'+escape(r.text)+'</p></article>').join('')+'</html>';
}
if(typeof module!=='undefined'&&module.exports&&typeof window==='undefined'){
 module.exports={cases,match,resume,labRows,SERIES,candidate,excludes,scan,html,CUT,LAB,CLIENT,words,protect,tags};return;
}
const el=id=>document.getElementById('wp'+id),bridge=window.vkBridge;
let busy=false,stop=false,token='',last='',records=[],excluded=new Set(),total=0;
const omitted=new Set(),done=new Set();
let checked=false;
let pending=null,active=0,permitted=new Set(),failed=false;
const show=s=>{last=s;el('Status').textContent=s};
const selected=()=>records.filter(r=>!omitted.has(r.id)&&!done.has(r.id));
function refresh(){
 const hold=busy||!!pending;
 el('Scan').disabled=el('Skip').disabled=hold;
 el('Stop').disabled=!busy;
 const n=selected().filter(r=>r.allowed).length;
 el('Save').disabled=hold||!(records.some(x=>x.allowed)?n:selected().length);
 el('Save').textContent=records.some(x=>x.allowed)?'Сохранить выбранные записи HTML':'Сохранить список HTML';
 el('Plan').inert=hold;
 const ready=selected().filter(r=>r.allowed).length;
 el('Check').disabled=hold||!ready||failed;
 el('First').disabled=hold||!checked||failed||!!done.size||!ready;
 el('Rest').disabled=hold||!checked||failed||!done.size||!ready;
 el('Confirm').hidden=!pending;
 el('Review').hidden=!pending||!!done.size;
 el('Yes').disabled=busy||!pending;
 el('Actions').hidden=!records.length;
 el('Count').textContent=records.length?'Выбрано '+n+' из '+records.length+'. Только просмотр '+records.filter(r=>!r.allowed).length+'. Удалено с проверкой '+done.size+'.':'';
}
function reset(){
 records=[];checked=false;pending=null;done.clear();failed=false;omitted.clear();el('Plan').replaceChildren();refresh();
}
function render(){
 const frag=document.createDocumentFragment();
 for(const r of records){
   if(done.has(r.id))continue;

   const box=document.createElement('label'),input=document.createElement('input'),a=document.createElement('a');
   input.type='checkbox';input.checked=r.allowed&&!omitted.has(r.id);input.disabled=!r.allowed;input.onchange=()=>{
     if(busy||pending||!r.allowed)return;
     checked=false;show('Выбор изменён. Проверьте права и список ещё раз.');
     if(input.checked)omitted.delete(r.id);else omitted.add(r.id);refresh();
   };
   a.textContent='№ '+r.id;a.href=link(r);a.target='_blank';a.rel='noreferrer';
   box.append(input,a,r.allowed?'':' · только просмотр',' · '+when(r)+' МСК · '+r.word,document.createElement('br'),r.text.slice(0,200));
   frag.append(box);
 }
 el('Plan').replaceChildren(frag);refresh();
}
function code(e){
 const x=e?.error_data?.error_reason||e?.error_data||e?.error||e;
 const nums=[x?.error_code,x?.error_subcode??x?.subcode].filter(x=>/^\d{1,8}$/.test(String(x)));
 return nums.length?' Код ВК '+nums.join('/')+'.':'';
}
function guard(){check(!stop,'Остановлено. Последний запрос мог завершиться.')}
let next=0;
async function api(method,params){
 if(!token)throw new Halt('Нет сеанса ВК.');
 await new Promise(r=>setTimeout(r,Math.max(0,next-Date.now())));
 const g=CLIENT;
 const read=method==='wall.get'&&params.owner_id===-g&&params.filter==='owner';
 const groupRead=active&&method==='groups.getById'&&params.group_ids===String(g);
 const postRead=active&&method==='wall.getById'&&params.posts.split(',').every(x=>x.startsWith('-'+g+'_'));
 const write=active===CLIENT&&method==='wall.delete'&&params.owner_id===-g&&permitted.has(params.post_id);
 check(read||groupRead||postRead||write,'Запрос запрещён.');
 if(write)permitted.delete(params.post_id);
 guard();next=Date.now()+550;
 try{
   const r=await bridge.send('VKWebAppCallAPIMethod',{method,params:{...params,v:'5.199',access_token:token}});
   if(r?.error||r?.response==null)throw r;
   return r.response;
 }catch(e){throw new Halt('ВК не подтвердил '+method+'.'+code(e))}
}
async function run(e,job,target=0,ids=[],dry=false){
 if(!e.isTrusted||busy)return;
 busy=true;active=target;permitted=new Set(ids);stop=false;refresh();
 try{
   show('Локальные проверки пройдены: '+cases()+'. Ожидаем разрешение ВК…');
   const auth=await bridge.send('VKWebAppGetAuthToken',{app_id:APP,scope:active?'wall,groups':'wall'});
   check(auth?.access_token,'Доступ ВК не подтверждён.');
   token=auth.access_token;guard();
   await job();
 }catch(err){
   if(active===CLIENT&&!dry)failed=true;
   show(last+'\n'+(err instanceof Halt?err.message:'Операция прервана.'+code(err))+(active&&!dry?'\nПроверьте стену. Автоматического повтора нет.':'\nНа стене ничего не изменено.'));

 }finally{token='';active=0;permitted.clear();busy=false;refresh()}
}
el('Check').onclick=e=>{
 if(!e.isTrusted||busy||pending||failed)return;
 const queue=selected().filter(r=>r.allowed);
 if(!queue.length)return;
 checked=false;
 run(e,async()=>{
   await inspectSelection(api,queue,excluded,show);
   guard();checked=true;
   show('ВК подтвердил роль редактора или администратора. Проверено '+queue.length+' записей. Удаление не запускалось.');
 },CLIENT,[],true);
};
function ask(e,rest){
 if(!e.isTrusted||busy||pending||!checked||failed||rest!==!!done.size)return;
 const eligible=selected().filter(r=>r.allowed);
 if(!eligible.length)return;
 pending=rest?eligible:eligible.slice(0,1);
 const first=pending[0];
 el('Review').href=link(first);el('Review').textContent='Открыть запись № '+first.id+' для сверки';
 el('Question').textContent='МногоПутешественники · № '+CLIENT+'. '+
  (rest?'Удалить оставшиеся выбранные записи после проверки первой? Всего '+pending.length+'. Номера '+pending.map(r=>r.id).join(', '):
  'Удалить только № '+first.id+' от '+when(first)+' МСК? '+first.text.slice(0,320))+
  ' Вместе с постами исчезнут обсуждения. Восстановление не гарантировано.';
 refresh();
}
el('First').onclick=e=>ask(e,false);
el('Rest').onclick=e=>ask(e,true);
el('No').onclick=()=>{pending=null;refresh()};
el('Yes').onclick=e=>{
 if(!e.isTrusted||busy||!checked||!pending||failed)return;
 const queue=pending,first=!done.size;pending=null;
 run(e,async()=>{
   await group(api,CLIENT);
   for(const rec of queue){
     guard();
     check(records.includes(rec)&&!omitted.has(rec.id)&&!done.has(rec.id)&&rec.allowed,'Список изменился.');
     show('Сверяем и удаляем № '+rec.id+'. Удалено с проверкой '+done.size+'.');
     await deleteReviewed(api,rec,excluded,localStorage);done.add(rec.id);
   }
   show(first?'ВК подтвердил удаление № '+queue[0].id+'. Сверьте стену до продолжения.':'Подтверждено удаление '+done.size+' записей.');
 },CLIENT,queue.map(r=>r.id)).finally(render);
};
el('Stop').onclick=()=>{stop=true;el('Stop').disabled=true;show(last+'\nОстанавливаем…')};
el('Skip').oninput=()=>{if(!busy){reset();show('Исключения изменены. Проверьте стену заново.')}};
el('Scan').onclick=e=>{
 if(!e.isTrusted||busy||pending)return;
 reset();
 run(e,async()=>{
   excluded=excludes(window.LIST,el('Skip').value);
   const result=await scan(api,excluded,show);guard();
   check(window.reviewedVK?.length===109&&window.crypto?.subtle,'Проверка согласованного списка недоступна. Обновите приложение.');
   await Promise.all(result.plan.map(async r=>{r.allowed=!r.blocked&&await approved(r)}));guard();
   records=result.plan;total=result.total;render();
   show('Проверено публикаций сообщества '+total+'. Совпадений после исключений '+records.length+'. Ничего не удалено.'+(records.length&&!records.some(r=>r.allowed)?' Совпадения доступны только для просмотра. Проверьте аккаунт и исходный список.':''));
 });
};
el('Save').onclick=()=>{
 if(!records.length||busy||pending)return;
 const a=document.createElement('a');a.download='VK-plan-'+new Date().toISOString().slice(0,10)+'.html';
 a.href=URL.createObjectURL(new Blob([html(selected().filter(r=>r.allowed||!records.some(x=>x.allowed)),total)],{type:'text/html;charset=utf-8'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};
if(!bridge?.send||!window.parent||window.parent===window||new URLSearchParams(location.search).get('vk_app_id')!==String(APP)){
 show('Откройте Test wall check № '+APP+' внутри ВК.');return;
}
refresh();show('Проверка стены ничего не изменяет. Удаление требует отдельного подтверждения.');
})();