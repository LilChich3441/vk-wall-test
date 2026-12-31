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
 busy=true;stopped=false;saved='';el('ann139').disabled=el('save').disabled=el('run').disabled=true;el('stop').disabled=false;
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
 finally{busy=false;el('ann139').disabled=el('run').disabled=false;el('stop').disabled=true}
}
const hash139="86bca01f24d636e0bc8dc91027b472ee41a753c1844facaeebc1c57303276394",ref139=[[164454,1794674598,"2353451dc242310eca9f87d9516057fcd99c026d0d3810489138c4fe202a4d6b","0b75ed4701755ecdcf04b31568c0b6b3ea9e2cb99c658d1c383f5bddcb8337d9"],[163900,1794080829,"997efc2a353195b389ebe3865e77deb6fb25a873d43b16abd398dd608ebaf309","0150696b06500493352abda34fe0145a50c36dfe47d544a790d902bdb32f379f"],[163483,1793525976,"96b70efc709fd6cae0f45f9324583ef6efc9b1f7c696f85e062a01bb3f215817","3300064f688fe2db085d9f555ee7b450c596e3edb2059a57d361462dfc17a608"],[163145,1792785294,"7831935d9690eeb0164d38e8b4688f836ff8028004f05f189628dfb4bacd3bcc","4a679f8f406a24592a4642656dfa50edb22741cca43838cb97a41831e3a8d644"],[162908,1792175598,"f3ab96ff2a553f8e906afbfa068c37f1630836e348493b584e2285eac63d8cb1","68eca37f2c6ae1312175f5d4a9e96aaa11432da826cf5f62857b8227df1be695"],[162695,1791789415,"2728cbbacb9953cbf6267a3afe2bd7835c7f92299f0487116edb2bd340fadc33","e92238c7436e1668106687dec45728a60d85aeef6243c6b939fcc5d554cdb0e4"],[162542,1791319182,"0e344a2e94b5cc80e86247b0a458db8b7bf8b308e91da70707bd65a710747b6b","6e4885438866fa96950e397e703e5febf79f530b72a9f0c30193539cbc4eaa36"],[162455,1791143713,"81a50b6d50e31cddc61a2f5e0df0f9cf4f6e514b306069113c59971c30b98c2e","50ecfacd322f0efee59e3e214813450321be29ba9dcd81e99cdce44d4f86b8ef"],[162201,1790598980,"1104d3aa57d683313b28eefdbdb038a57dbf6a46c1779dabe5f15eb48598d200","6ed7ebd1b2d823e7a0442d6d9de9087e030c7137597a98ef50b315dd8dea5c42"],[155348,1777273057,"0c6e57e204636ed888273ad195995d875383bd95f2e4b98b12e9f27fde4defc7","970b9873455d1a5449c50962c1e43636c7af7ebf5cef58cfb19e6c2f623d5af8"],[155143,1776863270,"3cd523617fbe240890a280c7847d268f0a3e11213009fe11ad0853966904ac3c","a960fa561113c7024c23e6568f6b922cd898b6eb5212e69b2c90d00137a0a177"],[154847,1776242498,"6c69ada4c1f115aadba948bd53efc97664d5816faf6eaa01404393466055e596","9609187d216f74a12546595a43ab7e60241f845fd4ac0f930f692edce5dc32c5"],[154614,1775630510,"ebfd152e9dd2eebf2c9af2f0c7dc03051c0e8bda9905be39f4b3dc6a180fd2e4","c7eae232f9da245b0ff6e3ffd8e8f1b2a0dccc7e8926979da6ce51bc7b3a85e1"],[154251,1775131639,"301b411f119fca6e06e96240142ebc8c360290c7220b23043ae1b038f829a140","b26b6a3b8c29ccf41155c5c20bb0b537bf5c58e73f3a27dffd4756d076381773"],[132438,1745915868,"f7aad8f3c07e24b687a6f9d349734ca17acf949fd90b54b787337aa92f15442b","0b8e4263ca910a46e953220eb8e3bcec203dfa10bf75e3dd14620e3eb7d5119b"],[132074,1745386751,"040a4a6bd1dd3377cba8e738e7d9e4a7c3e1087142e12aae2bafb6615ce9dd56","b9bc65e56ba51652809513fecfc6a04a97c2e5187ab1ad3bf9bc1c64e684d949"],[131501,1744449082,"13f1b1c1b5b4aa247bca16b04799819c8b40c93e708d665831b4d539263c72f8","c64fbe16d337d624baa3b894c8d3f21a2e2af0f876831a30492ff6270d45be2f"],[130205,1742386639,"dbb4bdb974b6990f68e8c3dfdbc03129e1276d80fd8d23b6931a4c9c6acf9cc1","681474414be9fb0e9ad7b1fd32c3c2b92dc31ae5a065e39e35d9ebff89253001"],[129887,1741851963,"c108edab2f3565eb802d93562fd540923b64935038f32a6383aed3f10ef00407","db3f1cd9fabdb32031109c6b10ca3071609699d7ec78500770f1a7c5c081f1de"],[129513,1741241695,"160a4cb34671699976d9f01278ee6a016f30074b398f34177d670b5e87e5465c","28a8ac0c68e964e6ee33db44599b9ec8209de322ef58acf9b3c63a783f87182f"],[129274,1740807063,"2867d4b18d076086f577224385f8a6e5d6df43e9074f0823a69a73987903acd2","a99570a84b3d88e031323d03320bd86ff7b4f9bd669f6a20892fbcced8eb8848"],[128917,1740200857,"9ebc272d958f368fa858d4ef8cc4699b45d99926df0b03e04114d474f6fdecbf","300aa86fdd799c033e70207f064f3a400f561de28e0afbfcdca2cffa6540ee6d"],[128692,1739821468,"3aabdfd5e60fbc9ae990d379eea8ca4807d385ffe679d987fd885f2484ebdbdc","3e57ebdb7f9990af6e12dee9a85fb9e5113b8f5909091d26b2f57ba58047ae85"],[127897,1738562314,"85dd07f8b0df9451a8f989cebde3e5db8f6f87b7fbd0ed3ddd03f7bbc155d9c4","2f9583cdf7e516d3d3ce93dd86d01327d0d40aed185b90b2f1d31f6dbde905ea"],[127753,1738328873,"749d54a730206db4d09ba6f57d7b1c1632c85ff58243425392ec340db01f48df","6fbe9c8cc8c8f6cce84f72410b3f8a5aaeee4318a265ba58627a0b1b2c11823c"],[127427,1737787347,"f963be3ae207c451dbf6043d95c2e850692e3446f79a0daad375eff2c958b254","df24492d671a09d4f432b93b862f20fde41452ac2d814583df4727e25957cbc6"],[127309,1737529498,"50e0917a275f249d8bcecb1ff60f8b0afa620013d8848bc50ac8b205cb3fe682","9238c47c52c1bc7de37957de275ee4ba97fddec89782b541bb84118b4f22a9aa"],[126940,1736923529,"f6c1ed2d47743124aad3d1e89b91f5ee8c4fda77efb9e3562089eae95b3e0e06","8e5f2aeed655afb2e886ddf25fca9b63c249689503e6377882a05b3d3e90c985"],[126463,1736257723,"da869a4a59dcccb8d9898e5309591a9c05d2bb8ac9b11318a3d715527d95ea27","99dd72b591f129ab99feb282b985c2b9a62de5d0442158c1728a76f860a0317e"],[126085,1735907421,"b401406c1b9cf28a2a9e9e9ac35bf4bfe7aaf4402677ba98c82103438e808d5f","29caf0d6716d2aa9cba209ddc453e2956ee07e98d257d00846f0e11706ae8721"],[125888,1735623589,"609cdd38dbaea4e140a32a3fededb00a7f065ce3f34a0aa8b59990840ad6a747","e8cb5318947970f756f3d2dc700e9aba2b3fd65aec33df3bb7562b33b767bbf8"],[125388,1734964672,"c4348f64cabd7f82be03dc9b1ad6c820b6f467425da45179aa58ffe83b37bc4d","3890f80669cf12e101e7e9eba62b5da96115ad2e2f3f93c4e73f340eecc255d0"],[124862,1734248289,"0b2f6ed17624ce4c547fd17a8be76577dd6c7b2895e70891c10282c0da28e28e","223b37a46359ab369b61f00c0d9a0e5c642b6c5a7aa2ee3b876601780ce0caea"],[124541,1733724256,"9d323cc71d62053ca4b695e77a97c4b02149d59f6a0f01f509b6550542e615dd","49dba1f97e5f857ec3d7c4fd1523c692d20aea34beb21c7442e39af0af46a8db"],[124225,1733120054,"96045a1d65d6704e6460d75424a1dde04857ea97a335cd2de40b242ee61c374b","b5f8363e5836ddce3648b6f23c2b83cf3934c340ae0cdd0a4bb152006ae70a84"],[123987,1732712787,"da71b5712beb7e80e638eb2c74e46697e2b28b7d28c21ec0ba53fd66630c1a2a","7a20839b31167b43a05689323b0c331b705528a98ad5a9cf091093c8d513883e"],[123749,1732271816,"f0df33e11cea67caf6399e88e9aabd1f89859a4685f72b317903cc34034cbdc8","c30c4d094495492ad60927d742fdda03e77a3235d41bcb7036de8a88f6b65b66"],[123544,1731963886,"061a488f1dcaaad72a17cff09001146847c1c597c6ad9f6c974c10cd03deb305","52c199fcb51bf00f64856f2183c136f8ea8c431692053cb67a5a5606bce7c33e"],[123366,1731686566,"9b0c219e1628e99eaec9877b3970f09642c9187b6d8197aea6bc40844077d968","cb5f338adde6ea81ee30714f0a635b964d3447dee721074750504d44a3dd13bd"],[123323,1731612843,"4c996459875072468cc2c2c477834d89eca3c9be128518284014f334f8f3eaa5","0704fcd20f25a5fbc91303624e8a09e956747640b14cfbef9ecf19552d6b4d1e"],[110762,1715150011,"eeb7c17105f817885abf898a369f0750f1c8541a57fc9502faf452e949e36f78","47d10f7ea985ab9da56c414a144b7837cab12faeb3b2e1d46bc8bacee052b8cb"],[110296,1714508607,"4a52bff928a7639ae6b05aaf30b4700727de865db406697e0f21a3332e8dafe5","dad9937777730c5136bf6152733d1c84fd82cc67a2c513b94a2bcf27f7fd1b2d"],[109838,1713870365,"fc251cb9babc9594dbe246047cf5ea2b9acbcce7b3f66f77a8a5eee565229c43","b38cb903b0ebc1daba191e911fc7ea0512a67392342fe78dee9f0dbb84ff81ae"],[106555,1708453932,"0daa177a609fb08839e88a8d8c488bce599b5c02b7b812161d9b01431a4ebf0f","302ec785bdb61157761d5b823c3357a2bb82a5ffb0529231327cf8ffdb5b7544"],[106208,1707719323,"00de968477d594c6969780175e09194a71c721912f5a73b97d1d892121108d4f","41ac6641690a935b5326a16ac4fa739aecb35139b8e3f9765e9c934b22207ad9"],[105715,1706891800,"4c59ef544438b9946fcc9c8d5d33cc82bcecd3cfd7f86af9e781147ed0c25cac","38cee18bb96416ee2fdc55d0f0da5f6b01edfa6cdf2f18c72fae9d70dca9991c"],[105396,1706210653,"b0c27bb3cab395ed618191341eb92e84b3029e4b33b705f5258e0591f12544cd","e28d868483c018905b4af4ed90804b659a0e7f4e40883f573711ec2fcb640385"],[99432,1692996506,"32fad7a2e37e8c29697517810cc9a8978100396c80f535d9986d2ae118a9ba56","fa4baa7dcec3a1a0f7b50d9b76e9d6b26bd1ed82088ef3175385c59fdaaa2aa6"],[89756,1659462531,"31fd3ec62d1d25ac329055c0e08eca4cf6c3dece3099cd75b76f8f3ab133dcee","6afec51716328efae9698d654b34309a5b500fb8854b90c49576aab3b8dd1d67"],[87228,1654461606,"76c0dbbbd30280d5dbdbffd78ca34f526bcbf9098878eb5f64f7ae090845db52","3397657cd9deae6afc05a033d6280d8094c7cbe9bdae3a5b85b43a7005d67add"],[86920,1653769755,"0d8746a2ee4a5db6e860b4e9c3f2bbe55d92bca9950964fe39b20bc992745c21","f4ee671b875d15a5eb6e72e88265c5d89bd81f7c98e72a8be1e0059f9e95d275"],[86605,1652818903,"2e09d4a2fa85f89c03d744463908e6bc44e079688877af008ac52b9464ebf5e2","cc322b9083dc5604224ee47e0898a0e3ad4cf6885fea6b718ca809a3a509deba"],[86371,1652213599,"ebe314983319598604af80232f0375eb94324416df799f73a2ac47d4b4e12d35","ce34363c54d8c74aa16d19ab34e7b2ad5ba2589f0949eac6700174de92328b98"],[85003,1649535846,"4beb6f4efd7a33c8b5c3e7699ef45c017339288e636203726717fe662ac9d811","628b8a9a951e94632cfd2fe51211bacbedc9371468b727bc6b16775c5a208eca"],[84946,1649410570,"bec58474bfadb746c98b1a3a049f3a3a0c7039490c77ee1e90d20ca34ba4f7aa","89e3ad94012735a96ce86e9f429af0d79e399ef9a6c23ea2bda50cc01b153621"],[84533,1648809564,"63401f89afd0ccd24ccc11bbb11fc8db041fcccc8bbb678cfe10084dc456801a","d96f5c241c5d9857e092303f4fc3d6d941677806505fe10d0c29355ebd2b4cfd"],[84492,1648744263,"bcbf797f8a3f29cfa56c069d03466218e8f2a62e9acdf42825381e766b540ee4","3f2dc9b4ff73809e2606c1e5534cec7446e8a5e4a67e4325499cb75ef4fa27d2"],[84378,1648636705,"7aa86a5a9c5212e190113548de9b1e3cf2b29d3d50d3b63af0d26640c3937def","efa03f2b76e2ef788d4471f008283c8d272153def1165a15834834d81630d797"],[84203,1648542927,"a3e4251d1e0da086112d68a5775d6695929e05acc7633e4ca0b612e37ca55ab2","e96146cb76b66a15a5d82ac5aec14ed2e26ab13f889962c9eb76e121e2537d50"],[84131,1648452142,"eb43fc77e0ad4d25e4c8315a4cc7f865970fba8886739602f6d2c981d39b3c3d","666bd7b76b833d57d083f1b5cb7917cf43d9124ddb2e1a1e47c38b74f65e1cf0"],[84113,1648410752,"2dd570a4ba89aabab922dc37095c28876082b7b545601dd6be8db8277313fffe","d5f144df8c26129a3723b0f4ac20dadb73f5e711d7e8b1e73fc005b6181b1224"],[83899,1648108419,"ace39769a5f79e778cf63a53edb49ded9f4e651542c0dd3b44f9d976b1a78acf","32240cf26aa004cc5d2dffbd4c2200c09738a32ec40baf45830f477f3aa72b98"],[83814,1647933494,"5d4c4c559e800e5cfc3db0d9236cc3bf932a2a695897f45500e4d9dd582ebfe0","43999bbc2904095b8ea66dfad969a57d17204caae6be6ba025abfddfaae0a27a"],[83755,1647808521,"fb0563253e4e840da9296b1e36714ff868ecf76e421ae236faa6605234107ce2","da6d19a6508d7af8132e3637476fdd7bb2e351765535a4e6b329932ffdebf3b7"],[83561,1647515747,"237d491381b603262f59f38b31964fec0514b1735e01cf388abf8436b0be9f33","d8bed3791f547dfedcc2f7e7aba64c620cb7548e8a9a59c335b6ba8b843e4256"],[83459,1647342340,"cc22d3bc05d4b28635fe71f649537b2bf1b08360698855ed34a9da27f531d17b","00933ff9d60ce07a07736810b29e9907d62df6b95162440d1d6857ffd6ab4193"],[83388,1647247231,"14ec2ce70d42c390d0f5eaf51d76533fceff298c67a611b6d05f58d2b4131740","15931d523dd3abe08c48086c18263b0b49b9e295bb3e64cf36963fa71327a890"],[83311,1647100256,"31e275d294f26b8ce34598440baf0537cb7861a8e4f99aa905c24b66a9f4d236","7320714b6cd9d76b9626be6e6c3c0472b8fa628e6c59462f53dd86c7aa5a278e"],[83258,1646992011,"21ea5bc670ed838db6e5d01b67d0cbf29b16321844e8258656520b6f9a66e5e8","64d4707e2acec5979c9dc8240a1997663740dcf21d8b6dacc98538f6a0d9a5fb"],[83161,1646813141,"e55f3791f2f6ef59ef4594d8e6a5a7b0e933ba413f70793011fb68f05c4d4cc5","5a4b9e9cdcb4e84b77c59a5013cde10ebc39b155a206a5f341bd93ffd7c62a8d"],[82966,1646491042,"df24c36b2c90bb8942c3268066f902f0c9eca3ad09464a634bebf528ea1f8636","167ad45a481400d5edf3768d1c1d2b2f86de4561ab60018f2ccf9854069f1ff1"],[82892,1646380843,"0271466161a2416523fbd2a72372af3a38dda82371bba4742c45c6b613d5203c","f8eceb525a94aa712589f5516bb6e8dce287df59a3f22ca85ce2278a107cdaed"],[82848,1646294647,"24910bb02c661a4a5879cec6c0eec615a47f0421a466a79c911aba7299a2ae02","4a91aa40a47abb3d515e5b7bbaa2f61a9f797632eda734b4dfc74292497265d1"],[82786,1646166145,"403cd93aac4f6d0a4fce142aa3471302adaccf58429f541ed1f9232e585f70c2","cecb13fc0ed707acb1e72dab638b2f871a6de705dce9c4b7f8af25232e54cf1f"],[82718,1646034706,"8d595c12a715262e81edca695cd2a76af0ca17dfade96ee0d4c778b317692ce7","472c5150ca4f0735a0957e48e5df1c29f922d9993cbf316250239b527fd7fd68"],[82647,1645890672,"097650cebaa54347d8e26ad612d9749cf920f9be397d13e373af32db50e8dcb0","d34651835bf1e4e64a130647596b2d9a1c3185136012045767aa68033f037a24"],[82597,1645733969,"ddb596ab172c4ab1e8bbbf3a0ed4910d98ada6391f4e2905417637d78ff07b66","e4eb91a5bcee3ea0e51ad100ceccd82ef68be45deea8d5bf2743ea70a6dacffc"],[82551,1645645805,"c6f155926b834b14bec27c434405dded265943a6ca3f4c2f2ad72edfe9d5189d","7bb62601668f8e6977a47e208f88fb3cec425cd3bbeaf3786c18019f3ec06300"],[82509,1645479408,"71f6128e0b11b16a6981f116385765453406b04c53c2102edc8490e8bf45dcd3","1c81226db7618296deaf83f95487b526a01a597ff364796da19250dca07e7aca"],[82456,1645356005,"71310be0138b25e47ed131d6f5d96d963cacfc0cd8d25604c127628a122239e6","748a58452363b1dde611eb7e37fda7691ff846118474c942621ccbff37190715"],[82396,1645251824,"5f2521c0eb0d56b622d2ead58a131da65693e4d4032ba6b73ba0965697e406e9","dba762f563db0da9c19c21d69c9e5eba6bb8322ad1fd0e035943b508468fedf2"],[82314,1645102689,"e6ebb58967748679ab5f4a59fd95f908a52b65ba36434d2f1cbd627ad23fb330","433dd2b233c5a9f123712c5769578c91e22994b21774b93d2ddeb3618f624c97"],[82261,1645000671,"7faf851e34b99665824a48fc98a11ff5f6da829922185dba17f6fe2aa7140c6b","b157512eb92040f4e8972aee60b0c43bb0d422617c9ea508bae2cb3ad42c778c"],[82202,1644854178,"3ab58453901ade9671b9ab296f8da40fee4fff7eaf86e22eee7758b86ceda865","b7d6eaf24e1d068350a4892a1147943398d3062f410bea3df526d13a79f0dab6"],[82045,1644612104,"a48182524366835b8c4642bdc14339887e63a630b18e2e9b6a3ba63ac38133bc","ecf340df6aa7ad3e187fba03f717f6603ce4615e55b8cd7e3371e7875c2aaad0"],[80115,1638972188,"6a1a6548884b8416395dd0607a495cbab1a545e2e00a55238769bdec0fe26ada","da651e646a53275e80ac4f2804c19ee56c2742febc27c723c04001a3ab0487d4"],[79918,1638433436,"0fdc92fdb585263cf591d7d68d701ae8819a69c352b34f09b742c68aeb56c314","8cc0df14b7b153e2089f4ba981679837abf87a9084ba6cfa87b9d185a003dab8"],[79636,1637696027,"926523fed8276baea8649c0f3c920f04b7b2015ca90aa2b743ebc8787749e811","913821a30b82e79beb886d171a926242eef0eb928ce0a4961d29db968be34a7a"],[79547,1637523949,"c8999338b7577b1bc4fe216921efdb97c9d5a14880817ae1bebf2a9a7bc8935d","64cb4a92a4eb78cb0eaa84f4d52a637d4e42b23b64ffbb9878df2bc1dc61dfe4"],[79479,1637315572,"67c0b8ecf2abe941f0678d4aea42eab459247a0ce73200193d053baffb9a0b7b","0265dea52ed0d23ba1e4e51376a928b7e78d08030b2a6a572f2caada8aa62f99"],[79440,1637159575,"2ff405eb9499f2e5ba254eae11376c3d448be0c3affba4589c1ca50f0e9b5a8b","835cf27cbae69a823cc285e7e0d0ae630cae13b4d6bfe18caa6a59dc4ec34210"],[79184,1636314971,"e870a492948fb37d7c3d77153ff698575e3f9fe0befb770f199aafa83ebc7915","a16d1108108b7af8757aac68a281a8b666bc35a49bbd9aca34b553ea987f5ad8"],[79140,1636220807,"63cf431580478d77bde2064f80792c529802f4561d54fd8b017058881719f126","c9167aa60520ea8ae090ecc3e1b5a0f9bbb289fc31fb996751bc094cd630b5a3"],[79080,1636047517,"2030b2d0a0c4e0e7480b290fd01c8a2fd06927662b5d81a5cfe3f272b04d4b9b","1b07edbf5681819644be64ca573220aafab5bbe76f272a9c78510273578166eb"],[79034,1635863230,"2d38d184a116717707cc3a2618ab8430c4b8e8357e7766eb3f27add6a07429f9","b8c9cbb500644365b70338c43a6e6571becaec00456218a62dfb2bd202cdbd2a"],[78990,1635767414,"d0cd56e713af386a1b860f3e8342e008c636fdc40bafbde3d297f6e25b957d03","84e1f3158bc4a0821d8f5dc95ac01814d6f1b3108ab5385cbb88629ff6904f25"],[78906,1635500474,"df9775c7e72ba65d8b135af6a80b2c578f747f611827d34ead81625f10b35af6","d9c8c41a20a9f2cd2df3790a792a38cf053348f28f67cf08fdceae0114dde972"],[78858,1635281846,"3456a903a3ced1edb7b8a467a763a7e48373c5435735385714b354a0139171a8","535a20a89978dc12b503a6927d39530582e0d44dbba79c79be2b65ebd6b98419"],[78759,1635002316,"9a8268d01817e9b4ee5c20667d50ce9dfc729c8997f77789b72e1cbe674011c0","e460acf19015c06d29d2ebd3ef1bc7d5e4a8c272f8814c59667f85e061fb9bb3"],[78748,1634935669,"6ea835f0df3067e46ee2ce530fae7b1a5243389c14978d351c666b2930adf968","d1e19210b95a3112efe7af197aedffe8c0180f89154e916e59b650b1afa77be1"],[78721,1634806855,"e0eeb016b77cf68df8de672c56f8be5300f2e69ed60dac70c0c39fa66f9039c9","7eb43c274a7208d68bc4e00ab9b3d6654a1515f3161c8a1d8fae336b3606295a"],[78712,1634717521,"cdeca3941ddc6dfcfa775668bf2e49498adc184f8d69adf001e7c7ecd11f211d","854daa212d41282be5a73e6310be0210c12573f92aa203724c5ecc51623fee59"],[78203,1632732891,"1a40ad99e83a16bda9a6bf907f8f924503cada72f9d7ce5028caf48735f2cc12","dd73f0aff68e13f200cd077e39af1d3b856f4cb9ebabd2c3c34643d76923a178"],[77771,1631473546,"ac3613dec501a94d9e55fee6aa0004ad1f058d4abb1ac7c0225b22430352e25a","3dbaa501469530c6880a7847becf1a64d9301f64f1c177d6ef9d2d1ed6535804"],[77743,1631380706,"1bcd5574d8764b739e88b43c48091b19936d15df0118af42eabdfd9505983cf0","6da29e1b1bddaa526eb2beda47ba0af5d2b4a343903baf180aeb8bdaad77c0fd"],[77720,1631279667,"9768e8a1fde2c57d6618316b09f19e46df8fd073e4c78ea9291b7384735d5831","f5da6b58f233a574b636034fad9dd2bcde17d835b915f1b938476d41e2cf08a7"],[77685,1631185221,"6b5ee977884f34aa382a2eb4a76edc3df7855a50895468f4cfffa5a905808f21","d05c426df802eb26d740c38c1bb0ea655568ebd350025cbc63a623d294fc7c83"],[77658,1631088632,"7ea166d38172064cf32408d63737b28356d5d0d52df07c37c00141f9a74a9e84","467989962bdced72e28c16be5cdb409b215cb13599462a7433103d8c504b1870"],[77560,1630791511,"adc7c4744fbc7fa95606a929f2444b4c51d1b6dbb46b0f1168ece06c5b5f99ac","5fdc9bd12db353efefe709f5c49c7e3197e6f748901cdd9e5c4420513bd4692e"],[77521,1630615424,"ccc579b565b16c4b372596c7d177dd43ab72300381e4051ddaef4b9672c032e8","fc678d1ca9c68456dcdfb7701d64a74b5a80528161d219b53c73eec4c3236d74"],[77492,1630526734,"3997fcfe83442dcf2563a87f5188b4e8bb53ae766c46fa8a1722bd22d10c2905","59c0d4787f102fb5e95978c148f0d2855c7d5ed92df27443cafad17fd36f9933"],[77410,1630328327,"583643693f1ffd2cf912b8bf43c74757735111849f938ad80641fbd54ec09a6f","696a02e86f64ad80895b6113431f5f7d4891facf4133b2550c0c4d731397016e"],[77382,1630180489,"bcd3c0acbe27363771cff0e7cdf246a829bd6cd7b07395b561fd0b66d09d68e3","91386124044182c84c834e7984571f4a2311483790f93bf9e800beec4eaa97a1"],[77110,1629792606,"8c127589fa0a22db4f85bbb5053dafce396201458caefb718958c63b3e1f8b62","2d3a8e2c9753beb4a8e1b1a37f348a08a3d0c4a42fc72d0cf0dee1ed6da4786b"],[76506,1627834250,"3e3c02ee9e4e3c59f283e61126931aa7080a0a48b460121014e0ef6402193325","8238c59ed3196060d6437b4263466ae859499c2ce81ea2706bc3e1f91d6d9dc2"],[76466,1627675384,"f566fc0cdc6be8dac301b426408894c68ba4b5ab27a1fcf10f3c9933251ca82a","6f926902f3b2ec1f31e41db68d817683d44b7562f4d2ac73c5030c11f625a4a0"],[76431,1627563416,"2dbef7fa0d4d324f2948e4fcbc0bde34abe2cff64fb9fd63997b4c66adfe51e5","759bcf36da8d5772d61b1c37ec701bdf8f14467986a9326beb7cffbf0633afb9"],[76268,1627158351,"fe127eef242363e859ca57901b2fe4eef105596c2ac0aa6a840ab7a235f0fc66","985ecf41ce2c142275eb3cf5a156df880e0a56570041fdae8eb17db4d9a217a0"],[76174,1626811483,"d02ea1200031595665dcb2cc04286c2c8469b4d733f229023488634f0e123cfb","0f82f5fb82381079438e866fe8892a34b455b39bacb8441b021a90182f76ba2d"],[76136,1626705098,"a478f8691eae328e96d4c20ad39f72306cbf07f7b3902d24fde5c7bf1380be20","8ed06377a20a7cb6c8a2a0d913e168ec1509c430b626c53e907dc2a182a61f3d"],[76090,1626550463,"c67d4353e53ba517523183debe208d7ca5a75abb8fee2c4ae1dc111a301a71e5","726bb6bcb778fb12e0cc3f4df42d6bc1cbd3d6a5d5554d00996e1c8613cc6531"],[76023,1626354142,"dae8381590d3e13efb9db94e0cb4165d3186ecc42391610e6d576fafdac9e35f","3737b78b2e672232c544372e721e031ecb00c558b02ed462e95910a738a5c421"],[75951,1626118724,"c8b1ee5ed32b78b7082182dbdcbf44cfdc3c4147cc803a86ee2d87884ba52bb8","0832e0ecee8a0710a97f0884bbc56d3280b62a6ed41d46f8ddd8b7294ad05480"],[75927,1626032046,"97ccbd73a1228db2e66f3f4bea3f547a5dacd186355961e298dee67103ce17df","4f800d240b5f0043926e7e1ef62b7d4b4d801a9bf3fc8ade161b9e326c9c1367"],[75787,1625586299,"fe810b7b98ca88e42cedcd139e4c37e96bc332e7c7ea0e86c49f5f6c3e757e33","e89dc87e2ce017709f8e2e4c718848a31d9cb40fa3811ecdc486ef7727d10e8b"],[75735,1625481605,"acadf2c03f5d4ae0379e85aa29117b3b03379356cbcf3f26e9c5e1bd11abb8a4","1887dc676902af2f4ec9364c697a8979c2ade0b845fb73bba5ab4ba70de64a4e"],[75622,1625236139,"abf24ccab18f4e477714e32543fb17050167c0fd4b0ac2396de1feca890cb5a3","6ac06e42ff9767aaa7b501991623cdebf4298680d4f98d3c8b8bd725b32af7cb"],[75557,1625036544,"c0aafd64f841611b93d4811fe54069bdaf38f406f5de08114ccf87c88b4dce3e","73fc353d0a12fa58364b9f19bb68e394401bea210157b180aadf1278556c9818"],[75484,1624785392,"32077b6e66d902bff2178a7e2b3f33ad384a7a4afec4e1bbd68ef5e1484929e3","47dc63a01bf9cc4cb9b46a8aa4e5213c81b8a3293094dc946f09407231791cf0"],[75414,1624536257,"9930fa86ed443200208fb4478ed441b12b54983808721e61945927cb16de98fa","a69e3f6ff6a5e31a47dff0d77a59f4886424311862292ac7598254f2dbb668e9"],[75341,1624391764,"38af7972badfe94878c2bf7d8a26d18799c8c587c46efd8ac8d89c80c00f30e6","6a32d573a1e238ce938682f29f65a8aa3fad659c3c1371871689fb89234e1b3f"],[75282,1624262387,"4be7c8cadd157f28644419ab5b299b761081713b71537c1eb1ae041cefe43efd","e77b0e489e5bca794984d22b9e8be47e8ea7d2d70d779c0f911ff623098b6b9c"],[75172,1623846333,"5d63ef038e59e02a1a295ed21b4dd5c678cbf9d6f58296449864a6d6c0993e5a","469343950c76c25f6dd97595db77e693af00b314f14526434bfc579fc86a6a80"],[75110,1623674766,"3bb4fd9b1dad8e9be9185e6e2b0785f3f7a53e171980607fe73ac8f97978ddc5","4673b5e1691cc4b3e67d6a4bef96270bf16b70b74c045b107003d57554005c94"],[75065,1623526789,"1a1e691e3aeacfa818069a5787eb83bf9dddbe367747d707d2ed7048bccec07b","21d9603e59f9c2fc2aac59da4ba0e1b6db9d2da0664c9147ab89bc1d7200a029"],[75008,1623395564,"65b882bb9d537ed280ab1913175860f594b914c73bc5e1242b49a5371d4565b7","c3f4af719e77837424db44a7a5d6dcded963cc54040f8b199e2a9cab88e50a19"],[74930,1623238956,"a8b3bf1c36b17c9ae887a2375068a0a4ea0db911e1ce4f67ea63150677c5c65e","3717ac3dcc2c320bccfcea41a2552edd062bb2e33e55d0c9c3fd5495a594995a"],[74865,1623094774,"8143591959a6ece74bfadde4827a7bf978e4443fe8235709fc3f201deda79c1b","fe804785e23cd43b6f03751d93805ae6d111bb8ef2ebf1733162bba0b51359d0"],[74804,1623008245,"7241a07bb826c8b2e793552eff3f937a678cde655d4f59d5991faccc4f62a60c","b5f0dccd294fff67a4f5822d4bbc1e5e8c0ebc04ba6d64d6cf83194f5eff96e7"],[74768,1622929375,"76245829b9e6eefc7b63ed56c163cbcec95026353e24da3486b8eb9324904935","efe74369d2bbac0319e37d6b55922427d7ed33f0834134307639b41c86d63913"],[74719,1622839850,"41eb6333236497fea2ce3c94ef6957aef437bfbb1c0b0f43c8ac6d133345cb73","a122997f84df368b3509296ce7d3e03551f8925234bd779d6b1403192555d9e1"],[74512,1622491408,"eecfa99407c7128bfcda0fbdc0656eba3e1821c6d392580c5441c50a41060d99","c05d351c5dd0295140457c23f98ca835bc858c31ec808079ebd82f4fe5c06319"],[74456,1622403884,"9f7ca856f3ae427b525547274d29b4ab495d343e9f478ef39e922d293b238218","7297a1be722e04cf584bab71b286b1f71bc4f215bfc893ca228fd74e7b4feff4"],[74357,1622218887,"69f9de55e7bbb98aaa34839a22d905375065ec589e5a1cc94e96b69f49f10515","3e401bdd72b15aad08fe75d27cbe6c27d08b862a87a3cabcde526285a2508019"],[74294,1622129197,"4e54fc7a2a562a2b9ce45c1048998bfbbb10743b534ce394f7baefbf6379c97b","acbbbbb63fdda340c47686e5802794276eb4398911148155de5982b71be66a9c"],[74221,1622037549,"4576aefd988248851ce2103f156f7dc1e75563beee495e91110990aafb481d8e","4e15c8fc3ff67c713a88bec1a76351c2cc6387c7d6303f37dd923d6a72f9cc83"],[74146,1621934293,"842ddb8407f4ccfc2e3c0faeb703842fed127acf25869302d44a411b940adf44","4a0833097cef4f1d6b61614e8e1eecb86d80a3c7cf8c73a51a9e4f4bf45eaa55"],[74047,1621846935,"292cf7a3a17a05e6a7e8e77890aab2ebf9dbd875921ee14262f455a7044f97e8","f555ee18944bffd39da44d8b7441f32f5f34a5b08b162fe7299f3be3706f9a3c"],[73987,1621714419,"f5d60f7f69a769208ef4dc74749988fefa77567506204b9a921cd9ce41dcf185","3a74506a64c1e8aeee3e1310935b8507a2af7f47922058e7d8ac2b00c8ee4fa3"],[73955,1621625792,"aa28ed0f4300e0ea6a7f3cca6febc89cf0ce7cf1567d13e70d2f7e99aee476cd","681be2b2e9a129e87430664e92be4954667f69db7ababcdd349f8b0b92957ec1"],[73760,1621411908,"b80ca19e007d09b1eaa357a1ee3cb1e2e7b2a13ce4d95c1564628d20af44b5ea","9243b47fbb2c3475bca6871034c9e0d068b13cf289b7314c7b77435f522a5451"],[73649,1621244789,"e603bbabfe0795946589d50df741597d944bf7e0d726eb3ccf2fe6e92560663a","15bba1b1b30b1ae2328a28bbb9159e4b89adccad23ba68b9f5d557442f191a69"],[73584,1621151737,"abfbf6aa37d75b609f2c83c175aad6c7327da7243960f12c345979d85a51afbd","ead201803675516fa6896a010979468d27a98484f96033e4f50d9e6ad1c7d8d7"],[73471,1620990477,"0759b1e2a5213f3f8c0fdec80bc28c8a4c6cdd1b999dd2a51c5470b8064516d6","153faac49d5baf128560876b9ad4e6aba755fe664de38aed1a505711aa286637"],[73372,1620768281,"8023ff645642e987296d80b546e423ae587829727f04ed8fed39c700efcefef6","8b5bfbd1c46028b54b563ebf47692f77b67dc98f4f6ac5f19725b844682d139e"]];
const year139=t=>new Date((t+10800)*1000).getUTCFullYear();
const end139=Date.UTC(2026,10,30,21)/1000;
let file139='';
const message139=t=>el('report139').textContent=t;
async function sha139(stuff){
 const bytes=new TextEncoder().encode(JSON.stringify(stuff));
 const h=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(h),b=>b.toString(16).padStart(2,'0')).join('');
}
async function validate139(){
 const ns=new Set(ref139.map(x=>x[0]));
 check(ns.size===155&&ref139.length===155&&await sha139(ref139)===hash139,'Нарушена целостность списка.');
 for(const [id,date] of ref139){
  check(positive(id)&&positive(date)&&date<end139,'Ошибка даты или номера.');
 }
}
function clean139(text){
 return text.replace(/\r\n/g,'\n').replace(/\[#alias\|([^\r\n\[\]|]+)\|(https?:\/\/[^\s\[\]|<>\\]+)\]/gu,(raw,label,url)=>{
   const bare=url.replace(/^https?:\/\//,'');
   const prefix=label.endsWith('...')?label.slice(0,-3):label.endsWith('…')?label.slice(0,-1):'';
   if(!bare||bare.split('/')[0].includes('@'))return raw;
   return label===bare||label===url||prefix.length>=7&&bare.startsWith(prefix)&&prefix.length<bare.length?url:raw;
 });
}
function sample139(p){
 const q=summarize(p);
 q.urls=(Array.isArray(p.attachments)?p.attachments:[]).filter(a=>a?.type==='link').map(a=>typeof a.link?.url==='string'?a.link.url:'');
 q.valid=p.owner_id===-CLIENT&&positive(p.id)&&positive(p.date)&&(p.from_id===-CLIENT||p.from_id==null)&&p.post_type==='post'&&typeof p.text==='string'&&!p.is_deleted&&!p.marked_as_ads&&!p.copy_history?.length&&!q.unavailable&&Array.isArray(p.attachments);
 return q;
}
async function walk139(call,targets139){
 const cursor={next:0,tail:[],moves:0,filter:'owner'},rows=new Map(),pins=[],seen=new Set();
 do{
  const part=await readPage136(call,cursor,message139);
  for(const p of part){
   check(!seen.has(p.id),'Повтор номера при чтении ленты.');seen.add(p.id);
   if(p.is_pinned)pins.push(p);
   if(targets139.has(p.id))rows.set(p.id,sample139(p));
  }
  message139('Читаю ленту · '+seen.size+' из '+cursor.total+'. Найдено '+rows.size+' из 155.');
 }while(cursor.next<cursor.total);
 return {rows,anchor:pin370(pins),scanned:seen.size,moves:cursor.moves};
}
async function read139(call,order,label){
 const records=new Map();
 async function batch(part,retry){
  guard();let res;
  try{
   res=await call('wall.getById',{posts:part.map(n=>'-'+CLIENT+'_'+n).join(',')});
  }catch(e){
   guard();
   if(!e.denied210)throw e;
   if(part.length===1){records.set(part[0],null);return}
   for(const n of part)await batch([n],false);
   return;
  }
  const arr=items(res);
  check(Array.isArray(arr)&&arr.length<=part.length,'Некорректный ответ по номерам.');
  for(const p of arr){
   check(p?.owner_id===-CLIENT&&part.includes(p.id)&&!records.has(p.id),'Не совпадает стена или повторился номер.');
   records.set(p.id,sample139(p));
  }
  for(const n of part)if(!records.has(n)){
   if(retry)await batch([n],false);
   else records.set(n,null);
  }
 }
 for(let i=0;i<order.length;i+=20){
  await batch(order.slice(i,i+20),true);
  message139(label+' · '+records.size+' из '+order.length);
 }
 return records;
}
async function inspect139(ref,copies,anchor,flags){
 const [id,date,expectedText,expectedMedia]=ref,issues=new Set();
 const permissions=postFlag(flags,id);
 const checks=[];
 for(const q of copies){
  if(!q||q.deleted){issues.add('нет записи');checks.push(null);continue}
  if(!q.valid||q.id!==id)issues.add('неполные данные или другой автор');
  if(checks.length===0&&q.author!=='community')issues.add('автор в ленте не подтверждён');
  if(q.date!==date)issues.add('дата');
  if((q.pinned||q.date>=end139||anchor.links.includes(id)))issues.add('защита закрепа или даты');
  const raw=await sha139([id,q.date,q.text]),normalized=await sha139([id,q.date,clean139(q.text||'')]);
  let text=raw===expectedText?'exact':normalized===expectedText?'format':'different';
  const literal=clean139(q.text||'');
  const escaped=[76090,76023,75951,75927].includes(id)&&literal.includes('Спуск\\\\подъем')?await sha139([id,q.date,literal.replace('Спуск\\\\подъем','Спуск\\подъем')]):null;
  if(text==='different'&&escaped===expectedText)text='escaped';
  if(text==='different')issues.add('текст');
  const media=await sha139([id,q.media]);
  if(media!==expectedMedia)issues.add('тип или номер вложения');
  if(q.urls.some(s=>!s))issues.add('неполная ссылка');
  checks.push({text,raw,normalized,escaped,author:q.author,valid:q.valid,media,urls:await sha139(q.urls),date:q.date,edited:q.edited,comments:q.comments,permission:q.rights});
 }
 if(checks[1]&&checks[2]&&checks[1].raw!==checks[2].raw)issues.add('разные ответы по номеру');
 if(new Set(checks.filter(Boolean).map(c=>c.urls)).size>1)issues.add('ссылка во вложении');
 if(new Set(checks.filter(c=>c?.edited!=null).map(c=>c.edited)).size>1)issues.add('время правки');
 if((permissions!=='yes'||copies.slice(1).some(q=>q?.rights!=='yes')))issues.add('право на удаление не подтверждено');
 return {id,date,year:year139(date),group:'list',status:issues.size?'review':'match',issues:[...issues],permissions,checks};
}
function draw139(rows){
 const frag=document.createDocumentFragment();
 for(const row of rows){
  const line=document.createElement('li'),a=document.createElement('a');
  a.href='https://vk.ru/wall-'+CLIENT+'_'+row.id;a.rel='noopener noreferrer';a.target='_blank';a.textContent='№ '+row.id;
  const day=new Date((row.date+10800)*1000).toISOString().slice(0,10).split('-').reverse().join('.');
  line.append(a,' · '+day+(row.issues.length?' · '+row.issues.join(', '):row.status==='match'?' · совпало':''));
  frag.append(line);
 }
 el('rows139').replaceChildren(frag);
}
async function run139(e){
 if(!e.isTrusted||busy)return;
 busy=true;stopped=false;file139='';
 el('run').disabled=el('ann139').disabled=el('save139').disabled=true;el('stop139').disabled=false;
 el('rows139').replaceChildren();
 try{
  message139('Проверяю список и доступ…');await validate139();guard();
  const started=new Date().toISOString(),flags=new Map(),call=session(await accessToken(),flags);
  const access=await readAccess(call),order=ref139.map(t=>t[0]);
  const a=await read139(call,order,'Первое чтение по номерам');
  const feed=await walk139(call,new Set(order));
  const b=await read139(call,[...order].reverse(),'Повторное чтение по номерам');
  const head=await call('wall.get',{owner_id:-CLIENT,offset:0,count:100,filter:'owner'});
  const live=pin370(head.items.filter(x=>x.is_pinned));
  const pinOK=live.pins.length===1&&live.pins[0]===166777&&!live.indirect.length&&JSON.stringify(live)===JSON.stringify(feed.anchor);
  const accessOK=access.wall==='yes'&&['admin','editor'].includes(access.role);
  const rows=[];
  for(const ref of ref139){
   guard();const id=ref[0];
   rows.push(await inspect139(ref,[feed.rows.get(id),a.get(id),b.get(id)],feed.anchor,flags));
  }
  guard();
  const count=status=>rows.filter(r=>r.status===status).length;
  const total={match:count('match'),review:count('review')};
  const data={version:'1.39.2',at:new Date().toISOString(),started,group:CLIENT,scanned:feed.scanned,moves:feed.moves,access,accessOK,pinOK,anchor:feed.anchor,live,hash:hash139,total,rows};
  file139=JSON.stringify(data);draw139(rows);el('save139').disabled=false;
  message139('Совпало '+total.match+' из 155. Требуют сверки '+total.review+'.'+
    (pinOK?'':' Закреп изменился или не подтверждён.')+(accessOK?'':' Права не подтверждены.')+' Отчёт VK-139-2.txt подготовлен.');
  downloadText('VK-139-2.txt',file139);
 }catch(e){message139(e instanceof Halt?e.message:'Сверка не завершена. Стена не менялась.')}
 finally{busy=false;el('ann139').disabled=el('run').disabled=false;el('stop139').disabled=true}
}
function bind139(){
 el('ann139').onclick=run139;el('ann139').disabled=false;
 el('save139').onclick=e=>{if(e.isTrusted&&!busy&&file139)downloadText('VK-139-2.txt',file139)};
 el('stop139').onclick=()=>{stopped=true;message139('Останавливаю сверку…')};
 message139('Можно начинать. Проверка не меняет стену.');
}

const sig140='631cf400cecd0180966ea58a1b12c7ac88ad531ad9e41e851f83c507c2d88210';
const key140='vk140:'+CLIENT+':'+hash139;
let plan140=null,saved140='',revision140=0;
const note140=s=>el('note140').textContent=s;
function arm140(){
 el('go140').disabled=busy||!plan140||el('confirm140').value!=='155';
}
async function load140(e){
 if(!e.isTrusted||busy)return;
 const rev=++revision140;
 plan140=null;el('confirm140').value='';arm140();
 try{
  const file=el('file140').files[0];
  check(file&&file.size<2000000,'Выберите VK-139-2.txt.');
  const bytes=await file.arrayBuffer();
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  check(sha===sig140,'Не совпадает файл. Нужен исходный VK-139-2.txt.');
  await validate139();
  const d=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  check(d.version==='1.39.2'&&d.hash===hash139&&d.group===CLIENT&&d.pinOK&&d.accessOK&&d.access.role==='admin'&&
   d.rows.length===155&&d.rows.every((r,i)=>r.status==='match'&&r.permissions==='yes'&&r.id===ref139[i][0]&&r.date===ref139[i][1]&&r.date<end139&&!d.live.links.includes(r.id)),'Список не подтверждён.');
  if(rev!==revision140)return;
  plan140=d;
  note140('Отчёт совпал. Введите 155 и нажмите красную кнопку. При продолжении уже отправленные номера пропускаются.');
  arm140();
 }catch(err){if(rev===revision140)note140(err instanceof Halt?err.message:'Не удалось проверить файл.')}
}
function ledger140(){
 const s=localStorage.getItem(key140);
 const log=s===null?[]:JSON.parse(s);
 check(Array.isArray(log)&&log.every(v=>v&&ref139.some(([id])=>v.id===id)&&typeof v.state==='string')&&new Set(log.map(v=>v.id)).size===log.length,'Проверьте журнал.');
 return log;
}
function persist140(log){
 const s=JSON.stringify(log);
 localStorage.setItem(key140,s);
 check(localStorage.getItem(key140)===s,'Не удалось сохранить журнал.');
}
async function pin140(call,plan){
 const head=await call('wall.get',{owner_id:-CLIENT,count:100,offset:0,filter:'owner'});
 check(positive(head.count)&&Array.isArray(head.items)&&head.items.length===Math.min(head.count,100)&&head.items.every(p=>p?.owner_id===-CLIENT&&positive(p.id)),'Не удалось прочитать начало стены.');
 const pin=pin370(head.items.filter(p=>p.is_pinned));
 check(pin.pins.length===1&&pin.pins[0]===166777&&!pin.indirect.length&&JSON.stringify(pin)===JSON.stringify(plan.live),'Закреп изменился. Остановка.');
 return pin;
}
async function single140(call,id){
 const res=await call('wall.getById',{posts:'-'+CLIENT+'_'+id}),ps=items(res);
 check(Array.isArray(ps)&&ps.length<=1&&(res.count==null||res.count===ps.length)&&(!ps.length||ps[0]?.id===id&&ps[0].owner_id===-CLIENT),'Не совпадает ответ по номеру.');
 return ps[0];
}
async function same140(p,r,i,pin){
 const [id,date,,media]=ref139[i],base=r.checks[1];
 if(!p||id!==r.id||p.id!==id||p.date!==date||date>=end139||pin.links.includes(id)||p.is_pinned||p.signer_id&&p.signer_id!==0)return false;
 const q=sample139(p);
 return q.valid&&q.rights==='yes'&&q.edited===base.edited&&q.comments===base.comments&&
 await sha139([id,date,q.text])===base.raw&&await sha139([id,q.media])===media&&await sha139(q.urls)===base.urls;
}
async function work140(d,log,skips,final){
 const token=await accessToken(),call=session(token,new Map()),access=await readAccess(call);
 check(access.role==='admin'&&access.wall==='yes'&&!access.errors.length,'Нет подтверждения прав администратора.');
 let fails=0;
 for(const [i,r] of d.rows.entries()){
  guard();
  const id=r.id;
  if(log.some(v=>v.id===id))continue;
  note140('№ '+id+' · '+(i+1)+' из 155. Подтверждено вк '+log.filter(v=>v.ok).length+'. Пропущено '+skips.length+'.');
  const pin=await pin140(call,d);
  let p;
  try{p=await single140(call,id)}catch(e){if(!e.denied210)throw e;skips.push({id,why:'210'});continue}
  if(!await same140(p,r,i,pin)){skips.push({id,why:'нет записи или есть изменения'});continue}
  await new Promise(resolve=>setTimeout(resolve,Math.max(0,next-Date.now())));
  guard();
  check(d===plan140&&id===ref139[i][0]&&CLIENT===166540421&&p.date<end139&&!pin.links.includes(id)&&JSON.stringify(ledger140())===JSON.stringify(log),'Изменился список или журнал.');
  const entry={id,state:'pending',at:new Date().toISOString(),ok:false};
  log.push(entry);persist140(log);
  next=Date.now()+650;
  let reply;
  try{reply=await timed(bridge.send('VKWebAppCallAPIMethod',{method:'wall.delete',params:{owner_id:-CLIENT,post_id:id,access_token:token,v:'5.199'}}),25000)}
  catch(e){reply={error:e?.error_data?.error_reason||e?.error||e}}
  entry.ok=reply?.response===1&&!reply.error&&!reply.error_data;
  entry.state=entry.ok?'accepted':code(reply)===' Код вк 210.'?'210':'unknown';
  persist140(log);
  if(entry.state==='210')continue;
  if(!entry.ok&&code(reply))throw new Halt('Остановка.'+code(reply)+' Повтор не отправлен.');
  guard();
  try{
   const after=await single140(call,id);
   entry.state=(!after||enabled(after.is_deleted))?(entry.ok?'confirmed':'absent'):'visible';
  }catch(e){if(!e.denied210)throw e;entry.state='unverified'}
  persist140(log);
  fails=entry.state==='confirmed'?0:fails+1;
  check(fails<3,'Три результата подряд не подтверждены. Проверьте журнал.');
 }
 guard();note140('Проверяю остаток по всей ленте…');
 const feed=await walk139(call,new Set(d.rows.map(r=>r.id)));
 await pin140(call,d);
 final.scanned=feed.scanned;final.present=[...feed.rows.keys()];
}
async function launch140(e){
 if(!e.isTrusted||busy||!plan140||el('confirm140').value!=='155')return;
 busy=true;stopped=false;revision140++;
 const d=plan140,skips=[],final={};let log=null,outcome='Проверка завершена.';
 el('confirm140').value='';
 for(const name of ['file140','confirm140','go140','ann139','run','log140'])el(name).disabled=true;
 el('halt140').disabled=false;
 try{
  check(navigator.locks?.request,'Браузер не поддерживает блокировку вкладок.');
  await navigator.locks.request('vk-wall-'+CLIENT,{ifAvailable:true},async lock=>{
   check(lock,'В другой вкладке уже идёт операция.');
   log=ledger140();persist140(log);await validate139();guard();
   await work140(d,log,skips,final);
  });
 }catch(err){outcome=err instanceof Halt?err.message:'Остановлено. Проверьте журнал перед продолжением.'}
 finally{
  busy=false;el('halt140').disabled=true;
  for(const name of ['file140','confirm140','ann139','run'])el(name).disabled=false;
  arm140();
  if(log){
   const confirmed=log.filter(t=>t.state==='confirmed'&&!final.present?.includes(t.id)).length;
   saved140=JSON.stringify({version:'1.40',group:CLIENT,hash:hash139,at:new Date().toISOString(),outcome,confirmed,log,skips,final});
   el('log140').disabled=false;
   note140(outcome+' Подтверждено '+confirmed+' из 155. Без подтверждения '+(155-confirmed)+'.'+(final.present?' В ленте осталось из списка '+final.present.length+'.':''));
   downloadText('VK-140-log.txt',saved140);
  }else note140(outcome);
 }
}
function bind140(){
 el('file140').onchange=load140;el('confirm140').oninput=arm140;
 el('go140').onclick=launch140;
 el('halt140').onclick=()=>{stopped=true;note140('Останавливаю. Уже отправленный запрос может выполниться.')};
 el('log140').onclick=e=>{if(e.isTrusted&&!busy&&saved140)downloadText('VK-140-log.txt',saved140)};
}

async function init(){
 check(bridge?.send&&window!==window.parent&&new URLSearchParams(location.search).get('vk_app_id')===String(APP),'Откройте приложение внутри вк.');
 await timed(bridge.send('VKWebAppInit'),15000);
 bind140();bind139();el('run').onclick=run;el('run').disabled=false;
 el('stop').onclick=()=>{stopped=true;show('Останавливаю сверку…')};
 el('save').onclick=e=>{if(e.isTrusted&&!busy&&saved)downloadText('VK-138.txt',saved)};
 show('Готово к проверке без удаления.');
}
init().catch(e=>{const m=e instanceof Halt?e.message:'Нет подключения к вк.';show(m);message139(m)});

})();