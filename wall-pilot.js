(()=>{
"use strict";
const APP=54897590, LAB=243347949, CLIENT=166540421, CUT=Date.parse('2026-11-01T00:00:00+03:00')/1000;
class Halt extends Error {}
const positive=x=>Number.isSafeInteger(x)&&x>0;
const items=r=>Array.isArray(r)?r:r?.items;
class ReadError extends Halt {}
class Stopped extends Halt {}
const el=id=>document.getElementById(id),bridge=globalThis.vkBridge;
let stopped=false,busy=false,result='',next=0;
function check(ok,msg){if(!ok)throw new Halt(msg)}
function guard(){if(stopped)throw new Stopped('Операция остановлена.')}
function show(s){el('status').textContent=s}
function code(e){
 const x=e?.error_data?.error_reason||e?.error_data||e?.error||e;
 return Number.isInteger(x?.error_code)?' Код вк '+x.error_code+'.':'';
}
function timed(job,ms){
 let timer;
 return Promise.race([job,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new ReadError('вк не ответил вовремя.')),ms)})]).finally(()=>clearTimeout(timer));
}
async function accessToken(){
 const auth=await timed(bridge.send('VKWebAppGetAuthToken',{app_id:APP,scope:'wall'}),90000);
 guard();check(typeof auth?.access_token==='string'&&auth.access_token.trim()&&!auth.error&&!auth.error_data,'Доступ вк не подтверждён.');
 return auth.access_token;
}
function session(token,flags){
 return async(method,params)=>{
   const feed=method==='wall.get'&&params.owner_id===-CLIENT&&['owner','all'].includes(params.filter)&&(params.count===100||params.count===1&&params.offset===0)&&Number.isSafeInteger(params.offset)&&params.offset>=0;
   const direct=method==='wall.getById'&&typeof params.posts==='string'&&params.posts.split(',').length<=20&&params.posts.split(',').every(x=>/^-166540421_[1-9]\d*$/.test(x));
   const role=method==='groups.getById'&&params.group_ids===String(CLIENT)&&params.fields==='is_admin,admin_level'&&Object.keys(params).length===2;
   const scope=method==='account.getAppPermissions'&&Object.keys(params).length===0;
   check(feed&&Object.keys(params).length===4||direct&&Object.keys(params).length===1||role||scope,'Доступно только чтение стены и прав.');
   for(let pass=0;pass<3;pass++){
     guard();await new Promise(r=>setTimeout(r,Math.max(0,next-Date.now())));guard();
     next=Date.now()+550;
     try{
       const r=await timed(bridge.send('VKWebAppCallAPIMethod',{method,params:{...params,v:'5.199',access_token:token}}),25000);
       if(r?.error||r?.error_data||r?.response==null)throw r;
       guard();
       if(feed||direct){
         const posts=items(r.response);
         check(Array.isArray(posts),'Нет списка записей.');
         recordFlags(flags,posts);
       }
       return r.response;
     }catch(e){
       guard();
       const transient=!(e instanceof Halt)&&!code(e)&&!e?.error&&!e?.error_data&&
         (e?.name==='NetworkError'||/failed to fetch|network ?error|network request failed|timed? ?out|connection reset/i.test(String(e?.message||'')));
       if(pass<2&&(transient||e instanceof ReadError||/Код вк (6|10)\./.test(code(e)))){next=Date.now()+2500*(pass+1);continue}
       const err=new ReadError('Нет ответа '+method+'.'+code(e)+' Повторите сверку позже.');
       err.denied210=direct&&code(e).includes('210.');throw err;
     }
   }
 };
}
function recordFlags(flags,posts){
 for(const p of posts||[]){
   if(!p||p.owner_id!==-CLIENT||!positive(p.id))continue;
   if(!flags.has(p.id))flags.set(p.id,new Set());
   const set=flags.get(p.id);
   if(p.is_deleted){set.add('missing');continue}
   if(!Object.hasOwn(p,'can_delete'))continue;
   const val=p.can_delete;
   set.add(val===false||val===0?'no':val===true||val===1?'yes':'invalid');
 }
}
function postFlag(flags,id){
 const set=flags.get(id);
 if(!set?.size)return 'unknown';
 return set.size===1?[...set][0]:'conflict';
}
function groupRole(data){
 const arr=Array.isArray(data)?data:data?.groups;
 if(!Array.isArray(arr)||arr.length!==1)return 'unknown';
 const g=arr[0];
 if(!g||g.id!==CLIENT||g.deactivated||g.is_deleted)return 'unknown';
 if(g.is_admin===0||g.is_admin===false)return g.admin_level==null||g.admin_level===0?'member':'unknown';
 if(g.is_admin!==1&&g.is_admin!==true)return 'unknown';
 return Number.isInteger(g.admin_level)&&[1,2,3].includes(g.admin_level)?['','moderator','editor','admin'][g.admin_level]:'unknown';
}
function wallScope(n){
 if(!Number.isSafeInteger(n)||n<0)return 'unknown';
 return (n&8192)!==0?'yes':'no';
}
async function readAccess(call){
 const errors=[];
 async function read(method,params,parse){
   try{return parse(await call(method,params))}
   catch(error){
     guard();
     if(!(error instanceof ReadError))throw error;
     errors.push(error.message);return 'unknown';
   }
 }
 const role=await read('groups.getById',{group_ids:String(CLIENT),fields:'is_admin,admin_level'},groupRole);
 const wall=await read('account.getAppPermissions',{},wallScope);
 return {role,wall,errors};
}
function downloadText(name,text){
 const a=document.createElement('a');a.download=name;
 a.href=URL.createObjectURL(new Blob(['\ufeff'+text],{type:'text/plain;charset=utf-8'}));
 a.hidden=true;document.body.appendChild(a);try{a.click()}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
}
async function readPage136(call,cursor,notify){
 const tail=cursor.tail;
 let offset=cursor.next-tail.length,lastCount=cursor.total;
 for(let attempt=0;attempt<6;attempt++){
  guard();
  const raw=await call('wall.get',{owner_id:-CLIENT,count:100,offset,filter:cursor.filter});
  guard();
  check(positive(raw?.count)&&Array.isArray(raw.items)&&raw.items.length<=100,'Неполный ответ при чтении стены.');
  const ids=raw.items.map(p=>{
   check(p?.owner_id===-CLIENT&&positive(p.id),'Не совпадает стена или номер записи.');
   return p.id;
  });
  check(new Set(ids).size===ids.length,'Повтор номера на странице стены.');
  const start=tail.length?ids.indexOf(tail[tail.length-1])+1:0;
  const joined=!tail.length||start>=tail.length&&tail.every((id,i)=>ids[start-tail.length+i]===id);
  if(joined&&start<ids.length&&offset+ids.length<=raw.count){
   const items=raw.items.slice(start);
   if(tail.length&&offset+start!==cursor.next)cursor.moves++;
   cursor.next=offset+ids.length;
   cursor.total=raw.count;
   cursor.tail=ids.slice(-8);
   return items;
  }
  // A large burst can push the entire overlap beyond this page.
  const projected=cursor.next-tail.length+raw.count-(cursor.total??raw.count);
  const burst=raw.count-lastCount;
  offset=Math.max(0,projected+(attempt%2===1&&burst>0?burst:0));
  lastCount=raw.count;
  notify('Уточняем позицию в ленте по последним номерам · '+(attempt+1));
 }
 throw Error('Не удалось совместить соседние страницы по номерам. Нужна новая сверка.');
}
function pin370(pinned){
 const ids=new Set(),pins=[],indirect=new Set();
 for(const p of pinned){
  check(p?.owner_id===-CLIENT&&positive(p.id)&&!p.is_deleted,'Не удалось проверить закреп.');
  pins.push(p.id);ids.add(p.id);
  if(typeof p.text!=='string')indirect.add('text');
  let s=JSON.stringify([p.text,p.attachments,p.copy_history]).replace(/[\u200b-\u200d\ufeff]/gi,'');
  for(let n=0;n<3;n++)s=s.replace(/%[a-f0-9]{2}/ig,m=>String.fromCharCode(parseInt(m.slice(1),16)));
  for(const z of s.matchAll(/(?:wall|post)?-166540421_(\d+)(?!\d)/gi))ids.add(Number(z[1]));
  for(const z of s.matchAll(/(?:^|[\s\[(,])№\s*(\d+)(?!\d)/gu))ids.add(Number(z[1]));
  if(/(?:vk\.cc|clck\.ru|bit\.ly|goo\.gl|t\.co|tinyurl\.com|shorturl\.at)\//iu.test(s))indirect.add('short');
 }
 return {pins,links:[...ids].sort((a,b)=>a-b),indirect:[...indirect]};
}
const targets=[151688,148072,138498,138143,132912,123313,106703,74487,68141,60997,52191,51047,36745];
const controls=[154327,163399,137230,60961,1];
const num=v=>Number.isSafeInteger(v)?v:null;
const enabled=v=>v===true||v===1;
function summarize(p){
 check(p.owner_id===-CLIENT&&positive(p.id),'Не совпадает стена.');
 const a=Array.isArray(p.attachments)?p.attachments:[];
 return {id:p.id,date:num(p.date),text:typeof p.text==='string'?p.text:null,edited:num(p.edited),
  author:p.from_id==null?'unknown':p.from_id===-CLIENT?'community':'other',type:p.post_type||'unknown',
  comments:num(p.comments?.count),pinned:enabled(p.is_pinned),deleted:enabled(p.is_deleted),ads:enabled(p.marked_as_ads),
  repost:!!p.copy_history?.length,rights:p.can_delete==null?'unknown':enabled(p.can_delete)?'yes':'no',
  unavailable:!!p.is_donut||!!p.donut?.is_donut,media:a.map(x=>[x?.type||'unknown',num(x?.[x.type]?.owner_id),num(x?.[x.type]?.id)])};
}
async function feed(call,filter){
 const cursor={next:0,tail:[],moves:0,filter},seen=new Set(),rows=[],pins=[];
 do{
  const page=await readPage136(call,cursor,show);
  for(const p of page){
   check(!seen.has(p.id),'Повтор номера в ленте.');
   seen.add(p.id);
   if(p.is_pinned)pins.push(p);
   rows.push(summarize(p));
  }
  show((filter==='all'?'Вся лента':'Записи сообщества')+' · '+rows.length+' из '+cursor.total);
 }while(cursor.next<cursor.total);
 const head=await call('wall.get',{owner_id:-CLIENT,count:100,offset:0,filter});
 const anchor=pin370(pins);
 const fresh=pin370(head.items.filter(p=>p.is_pinned));
 const stable=head.count===cursor.total&&rows.length===head.count&&cursor.moves===0&&
  head.items.length===Math.min(rows.length,100)&&head.items.every((p,i)=>p.owner_id===-CLIENT&&p.id===rows[i].id&&p.date===rows[i].date)&&JSON.stringify(anchor)===JSON.stringify(fresh);
 return {rows,stable,anchor,count:head.count,moves:cursor.moves};
}
async function probe(call,id){
 try{
  const res=await call('wall.getById',{posts:'-'+CLIENT+'_'+id}),list=items(res);
  if(!Array.isArray(list)||list.length>1||res.count!=null&&res.count!==list.length)return {state:'invalid'};
  if(!list.length)return {state:'empty'};
  const p=list[0];
  if(p?.id!==id||p.owner_id!==-CLIENT)return {state:'invalid'};
  if(enabled(p.is_deleted))return {state:'deleted'};
  return {state:'visible',row:summarize(p)};
 }catch(e){guard();return {state:'error',reason:e instanceof ReadError?e.message:'Неполный ответ'}}
}
let saved='';
async function run(e){
 if(!e.isTrusted||busy)return;
 busy=true;stopped=false;saved='';el('save').disabled=el('run').disabled=true;el('stop').disabled=false;
 try{
  show('Проверяем доступ…');
  const flags=new Map(),call=session(await accessToken(),flags);
  const started=new Date().toISOString(),access=await readAccess(call);
  const probes=[...targets,...controls].map(id=>({id,reads:[]}));
  for(const r of probes){show('Первое чтение · № '+r.id);r.reads.push(await probe(call,r.id))}
  const feeds={};
  for(const filter of ['all','owner']){
   for(let pass=0;pass<2;pass++){
    try{
     feeds[filter]=await feed(call,filter);
     if(feeds[filter].stable)break;
    }catch(error){guard();if(!feeds[filter])feeds[filter]={stable:false,rows:[],error:error instanceof Halt?error.message:'Неполная лента'};}
   }
  }
  for(const r of [...probes].reverse()){
   show('Повторное чтение · № '+r.id);
   r.reads.push(await probe(call,r.id));r.permission=postFlag(flags,r.id);
  }
  guard();
  const {all,owner}=feeds,by=new Map(all.rows.map(r=>[r.id,r]));
  const delta=owner.rows.filter(r=>!by.has(r.id)||JSON.stringify(by.get(r.id))!==JSON.stringify(r));
  const data={version:'1.38',group:CLIENT,started,at:new Date().toISOString(),access,probes,
   all,owner:{...owner,rows:owner.rows.map(p=>p.id),delta}};
  saved=JSON.stringify(data);
  el('save').disabled=false;
  show('Вся лента · '+all.rows.length+'. Записи сообщества · '+owner.rows.length+'. Спорных номеров в ленте · '+targets.filter(n=>by.has(n)).length+'.\n'+
   (all.stable&&owner.stable?'Проверка завершена.':'Есть изменения или неполные ответы. Смотрите отчёт.')+' Если файл не скачался, сохраните его кнопкой ниже.');
  downloadText('VK-138.txt',saved);
 }catch(e){show(e instanceof Halt?e.message:'Не удалось завершить сверку.')}
 finally{busy=false;el('run').disabled=false;el('stop').disabled=true}
}
async function init(){
 check(bridge?.send&&window!==window.parent&&new URLSearchParams(location.search).get('vk_app_id')===String(APP),'Откройте приложение внутри вк.');
 await timed(bridge.send('VKWebAppInit'),15000);
 el('run').onclick=run;el('run').disabled=false;
 el('stop').onclick=()=>{stopped=true;show('Останавливаю сверку…')};
 el('save').onclick=e=>{if(e.isTrusted&&!busy&&saved)downloadText('VK-138.txt',saved)};
 show('Готово к проверке без удаления.');
}
init().catch(e=>show(e instanceof Halt?e.message:'Нет подключения к вк.'));

})();