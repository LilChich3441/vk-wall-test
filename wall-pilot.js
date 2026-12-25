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
 if(!positive(p?.id)||!positive(p.date)||p.date>=CUT||except.has(p.id)||p.is_pinned||p.is_deleted||p.copy_history||
    p.post_type!=='post'||p.marked_as_ads||p.postponed_id||p.can_delete===0||p.can_delete===false||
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
const SERIES='8EDB4D61F94E';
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
 const n=cases(), records=labRows(SERIES).map((text,i)=>({id:32+i,text,control:i>=6,word:words[i]}));
 const state=id=>'vk:wall-test:'+LAB+':'+SERIES+':'+id;
 const done=new Set(),pending=[];
 function status(s){notify('Серия '+SERIES+' · локальных проверок '+n+'.\n'+s+'\nПодтверждено удаление: '+([...done].join(', ')||'—')+'.')}
 status('Сверяем группу и записи № 32–39 без публикаций…');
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
   check(id>=32&&id<=37&&stamp(p)===rec.snapshot,'№ '+id+' изменился после сверки.');
   const k=state(id);
   check(!storage.getItem(k),'Повторная попытка заблокирована.');
   storage.setItem(k,'sent');check(storage.getItem(k)==='sent','Не удалось записать журнал.');
   status('Запрос на удаление № '+id+'…');
   check(await call('wall.delete',{owner_id:-LAB,post_id:id})===1,'Нет подтверждения удаления № '+id+'.');
   await gone(call,LAB,id);
   storage.setItem(k,'ok');done.add(id);
 }
 for(const rec of records.slice(6))await recheckLab(call,rec);
 check(done.size===6,'Проверка неполная.');
 status('Тест пройден. № 32–37 удалены. № 38 и 39 с исключениями сохранены. Дата отбора моделировалась.');
 return [...done];
}

function excludes(list,extra){
 check(list?.gid===CLIENT&&Array.isArray(list.keep)&&list.keep.length>=3870&&list.keep.every(positive),'Отсутствует прежний список защищённых номеров.');
 const ids=extra.split(/[\s,;]+/).filter(Boolean);
 check(ids.every(s=>/^[1-9]\d*$/.test(s)&&positive(Number(s))),'Укажите только номера постов через запятую.');
 return new Set([...list.keep,...ids.map(Number)]);
}
async function scan(call,except,notify){
 await group(call,CLIENT);
 let total,offset=0,allIds=new Set(),plan=[];
 do{
   const r=await call('wall.get',{owner_id:-CLIENT,count:100,offset,filter:'all'});
   if(total===undefined)total=r.count;
   check(Number.isSafeInteger(total)&&total>=0&&r.count===total&&Array.isArray(r.items)&&(r.items.length||!total),'Стена изменилась или получен неполный ответ.');
   for(const p of r.items){
     identity(p,CLIENT);
     check(!allIds.has(p.id),'Повтор номера при чтении стены. Нужна повторная проверка.');
     allIds.add(p.id);
     const word=candidate(p,except);
     if(word)plan.push({id:p.id,text:p.text,date:p.date,word,snapshot:stamp(p)});
   }
   offset+=r.items.length;notify('Прочитано '+offset+' из '+total+'. Подходят '+plan.length+'. Изменений нет.');
 }while(offset<total);
 check(offset===total,'Размер стены изменился.');
 return {total,plan};
}
async function removeClient(call,rec,except,lock){
 const p=await fetchPost(call,CLIENT,rec.id);
 check(candidate(p,except)===rec.word&&!!rec.word&&stamp(p)===rec.snapshot,'Изменены данные № '+p.id+'. Выполните проверку заново.');
 lock(rec.id);
 check(await call('wall.delete',{owner_id:-CLIENT,post_id:p.id})===1,'Удаление не подтверждено.');
 await gone(call,CLIENT,p.id);
}
const when=r=>new Date(r.date*1000).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'});
const link=r=>'https://vk.com/wall-'+CLIENT+'_'+r.id;
const escape=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
function html(plan,total){
 return '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>План проверки ВК</title><style>body{font:16px/1.5 system-ui;max-width:950px;margin:auto;padding:16px}article{padding:14px 0;border-top:1px solid #ccc;overflow-wrap:anywhere}p{white-space:pre-wrap}a{color:#0566a1}</style><h1>План удаления · группа '+CLIENT+'</h1><p>На момент проверки выбрано '+plan.length+' из '+total+'. До 01.10.2026 по Москве. Это список для сверки, без команд удаления.</p>'+
 plan.map(r=>'<article><a rel="noreferrer" target="_blank" href="'+link(r)+'">№ '+r.id+'</a> · '+escape(when(r))+' МСК · '+escape(r.word)+'<p>'+escape(r.text)+'</p></article>').join('')+'</html>';
}
if(typeof module!=='undefined'&&module.exports&&typeof window==='undefined'){
 module.exports={cases,match,resume,labRows,SERIES,candidate,excludes,scan,removeClient,html,CUT,LAB,CLIENT,words,protect,tags};return;
}
const el=id=>document.getElementById('wp'+id),bridge=window.vkBridge;
let busy=false,stop=false,token='',last='',records=[],excluded=new Set(),total=0,pending=null,firstDone=false;
const omitted=new Set(),processed=new Set();
const show=s=>{last=s;el('Status').textContent=s};
const buttons=['Run','Scan','First','Rest','Yes','No','Save','Skip'];
const selected=()=>records.filter(r=>!omitted.has(r.id)&&!processed.has(r.id));
function refresh(){
 buttons.forEach(k=>el(k).disabled=busy);
 el('Stop').disabled=!busy;
 const n=selected().length;
 el('Save').disabled=busy||!n;el('Actions').hidden=!n;
 el('First').disabled=busy||firstDone||!n||!!pending;
 el('Rest').disabled=busy||!firstDone||!n||!!pending;
 el('Confirm').hidden=!pending;
 el('Plan').inert=busy||!!pending;
 el('Count').textContent=records.length?'Выбрано '+n+' из '+records.length+'. Удалено с проверкой '+processed.size+'.':'';
}
function reset(){
 records=[];pending=null;firstDone=false;processed.clear();omitted.clear();el('Plan').replaceChildren();refresh();
}
function render(){
 const frag=document.createDocumentFragment();
 for(const r of records){
   if(processed.has(r.id))continue;
   const box=document.createElement('label'),input=document.createElement('input'),a=document.createElement('a');
   input.type='checkbox';input.checked=!omitted.has(r.id);input.onchange=()=>{
     if(busy||pending)return;
     if(input.checked)omitted.delete(r.id);else omitted.add(r.id);refresh();
   };
   a.textContent='№ '+r.id;a.href=link(r);a.target='_blank';a.rel='noreferrer';
   box.append(input,a,' · '+when(r)+' МСК · '+r.word,document.createElement('br'),r.text.slice(0,200));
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
 check(['groups.getById','wall.getById','wall.get','wall.delete'].includes(method),'Запрос запрещён.');
 guard();next=Date.now()+550;
 try{
   const r=await bridge.send('VKWebAppCallAPIMethod',{method,params:{...params,v:'5.199',access_token:token}});
   if(r?.error||r?.response==null)throw r;
   return r.response;
 }catch(e){throw new Halt('ВК не подтвердил '+method+'.'+code(e)+' Не повторяйте запрос вслепую.')}
}
async function run(e,job){
 if(!e.isTrusted||busy)return;
 busy=true;stop=false;refresh();
 try{
   show('Локальные проверки пройдены: '+cases()+'. Ожидаем разрешение ВК…');
   const auth=await bridge.send('VKWebAppGetAuthToken',{app_id:APP,scope:'wall,groups'});
   check(auth?.access_token,'Доступ ВК не подтверждён.');
   token=auth.access_token;guard();
   await job();
 }catch(err){
   show(last+'\n'+(err instanceof Halt?err.message:'Операция прервана.'+code(err))+'\nПроверьте стену. Автоматического повтора нет.');
   pending=null;
 }finally{token='';busy=false;refresh()}
}
function lock(id){
 const key='vk:dec:wall:'+CLIENT+':'+id;
 check(!localStorage.getItem(key),'Уже была попытка № '+id+'. Проверьте вручную.');
 localStorage.setItem(key,String(Date.now()));
 check(localStorage.getItem(key),'Не удалось сохранить журнал.');
}
el('Stop').onclick=()=>{stop=true;el('Stop').disabled=true;show(last+'\nОстанавливаем…')};
el('Run').onclick=e=>{if(busy||!e.isTrusted)return;reset();run(e,()=>resume(api,show,localStorage));};
el('Skip').oninput=()=>{if(!busy)reset()};
el('Scan').onclick=e=>{
 if(!e.isTrusted||busy)return;
 reset();
 run(e,async()=>{
   excluded=excludes(window.LIST,el('Skip').value);
   const result=await scan(api,excluded,show);guard();
   records=result.plan;total=result.total;render();
   show('Проверено '+total+'. Совпадений после исключений '+records.length+'. Ничего не удалено.');
 });
};
el('Save').onclick=()=>{
 if(!records.length||busy)return;
 const a=document.createElement('a');a.download='VK-plan-'+new Date().toISOString().slice(0,10)+'.html';
 a.href=URL.createObjectURL(new Blob([html(selected(),total)],{type:'text/html;charset=utf-8'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};
function ask(all){
 if(busy||pending||all!==firstDone)return;
 const rows=selected();if(!rows.length)return;
 pending=all?rows:rows.slice(0,1);
 el('Question').textContent=all?'Проверьте, что первая запись удалена правильно и архив сохранён. Удалить все оставшиеся выбранные посты группы № '+CLIENT+' с обсуждениями? Количество: '+rows.length+'.':'Удалить пост № '+rows[0].id+' группы № '+CLIENT+' вместе с обсуждением? '+when(rows[0])+' МСК. '+rows[0].text.slice(0,180);
 refresh();
}
el('First').onclick=()=>ask(false);el('Rest').onclick=()=>ask(true);
el('No').onclick=()=>{pending=null;refresh()};
el('Yes').onclick=e=>{
 if(!e.isTrusted||busy||!pending)return;
 const queue=pending,first=!firstDone;pending=null;
 run(e,async()=>{
   await group(api,CLIENT);
   for(const r of queue){
     guard();check(!omitted.has(r.id)&&!processed.has(r.id)&&records.includes(r),'План изменён.');
     show('Обработка № '+r.id+'. Проверено удаление '+processed.size+'.');
     await removeClient(api,r,excluded,lock);processed.add(r.id);
   }
   if(first)firstDone=true;
   show(first?'ВК подтвердил удаление № '+queue[0].id+'. Сверьте стену до продолжения.':'Готово. Удалено с проверкой '+processed.size+'.');
 }).finally(render);
};
if(!bridge?.send||!window.parent||window.parent===window||new URLSearchParams(location.search).get('vk_app_id')!==String(APP)){
 show('Откройте Test wall check № '+APP+' внутри ВК.');return;
}
refresh();show('Готово. Автотест работает только в закрытой тестовой группе.');
})();