(()=>{
"use strict";
const APP=54897590,CLIENT=166540421;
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
async function feed(call,filter,notice=show){
 const cursor={next:0,tail:[],moves:0,filter},seen=new Set(),rows=[],pins=[];
 do{
  const page=await readPage136(call,cursor,notice);
  for(const p of page){
   check(!seen.has(p.id),'Повтор номера в ленте.');
   seen.add(p.id);
   if(p.is_pinned)pins.push(p);
   const summary=summarize(p);rows.push(summary);if(id143.has(p.id))details143.set(summary,extra143(p));
  }
  notice((filter==='all'?'Вся лента':'Записи сообщества')+' · '+rows.length+' из '+cursor.total);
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
 busy=true;el("run143").disabled=el("run142").disabled=el("run141").disabled=true;stopped=false;saved='';el('ann139').disabled=el('save').disabled=el('run').disabled=true;el('stop').disabled=false;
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
 finally{busy=false;el('run143').disabled=el('run142').disabled=el('run141').disabled=false;el('ann139').disabled=el('run').disabled=false;el('stop').disabled=true}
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
 busy=true;el("run143").disabled=el("run142").disabled=el("run141").disabled=true;stopped=false;file139='';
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
 finally{busy=false;el('run143').disabled=el('run142').disabled=el('run141').disabled=false;el('ann139').disabled=el('run').disabled=false;el('stop139').disabled=true}
}
function bind139(){
 el('ann139').onclick=run139;el('ann139').disabled=false;
 el('save139').onclick=e=>{if(e.isTrusted&&!busy&&file139)downloadText('VK-139-2.txt',file139)};
 el('stop139').onclick=()=>{stopped=true;message139('Останавливаю сверку…')};
 message139('Можно начинать. Проверка не меняет стену.');
}

const AUGUST=Date.UTC(2026,6,31,21)/1000;
const words141=['фото','фотомарафон','фотоальбом','в фотоальбоме','побывали','посетили','благодарим','поиграем','фото:','#мирмп','#фотомп','#чтопосмотретьмп','#квестфигуркимп'];
const patterns141=words141.map(w=>new RegExp('(?:^|[^\\p{L}\\p{M}\\p{N}_])'+w.replace(' ','\\s+').replace(':','\\s*:')+(w.endsWith(':')?'':'(?![\\p{L}\\p{M}\\p{N}_])'),'u'));
function norm141(t){
 return t.normalize('NFC').toLowerCase().replace(/[\u200b-\u200f\u2060\ufeff]/gu,'').replace(/＃/gu,'#');
}
function classify141(p,links){
 const t=norm141(p.text??'');
 const hit=words141.filter((_,i)=>patterns141[i].test(t));
 const partial=!hit.length&&words141.some(w=>t.includes(w));
 const dateOK=positive(p.date)&&p.date<253402300800;
 const state=!dateOK||p.deleted?'review':p.date>=AUGUST?'date':p.pinned||links.has(p.id)?'pin':hit.length?'keyword':typeof p.text!=='string'||p.unavailable?'review':'candidate';
 return {state,hit,partial};
}
function count141(rows){
 const counts={total:rows.length,candidate:0,review:0,date:0,pin:0,keyword:0,partial:0,keep:0};
 for(const r of rows){
  counts[r.state]++;
  if(r.state==='candidate'&&r.partial)counts.partial++;
 }
 counts.keep=counts.total-counts.candidate;
 return counts;
}


let file141='';
function note141(s){el('msg141').textContent=s}
function lock141(value){
 for(const id of ['run143','run142','run141','ann139','run'])el(id).disabled=value;
}
function compare141(x,y){
 if(!x?.stable||!y?.stable||x.count!==y.count||x.count!==x.rows.length||y.count!==y.rows.length||
    JSON.stringify(x.anchor)!==JSON.stringify(y.anchor))return false;
 const map=new Map(x.rows.map(p=>[p.id,p]));
 return map.size===x.count&&new Set(y.rows.map(p=>p.id)).size===y.count&&y.rows.every(q=>{
  const p=map.get(q.id);
  return p&&['date','text','deleted','pinned','unavailable'].every(k=>p[k]===q[k]);
 });
}
async function scan141(call,notice=note141){
 let last=null;
 for(let pass=1;pass<=4;pass++){
  guard();
  let current;
  try{
   current=await feed(call,'all',s=>notice('Проход '+pass+'. '+s));
  }catch(e){
   guard();
   if(e instanceof ReadError||pass===4)throw e;
   last=null;continue;
  }
  guard();
  if(compare141(last,current))return {current,passes:pass,previous:last};
  last=current.stable?current:null;
 }
 throw new Halt('Не удалось получить два совпадающих списка. Итог не сформирован.');
}
function draw141(data){
 const c=data.counts;
 note141('Проверено '+c.total+'. В списке на удаление '+c.candidate+'. Останется '+c.keep+'.\n'+
  'С 1 августа 2026 года '+c.date+'. До августа по закрепу и ссылкам '+c.pin+', по словам и хештегам '+c.keyword+', требуют уточнения '+c.review+'.\n'+
  'Частичные совпадения в списке на удаление · '+c.partial+'.'+
  (data.pin.indirect.length?' В закрепе есть ссылки, требующие отдельной проверки.':'')+
  (!data.pin.pins.length?' Закреп не найден.':'')+
  '\nСтена не изменена.');
 const items=el('results141');
 function paint(){
  const k=el('mode141').value;
  const rows=data.rows.filter(p=>k==='partial'?p.partial&&p.state==='candidate':p.state===k);
  items.replaceChildren();
  el('num141').textContent='Записей в разделе · '+rows.length;
  let i=0;
  function more(){
   const frag=document.createDocumentFragment(),n=Math.min(rows.length,i+60);
   for(;i<n;i++){
    const p=rows[i],li=document.createElement('li'),a=document.createElement('a');
    a.textContent='№ '+p.id;
    a.href='https://vk.ru/wall-'+CLIENT+'_'+p.id;
    a.target='_blank';a.rel='noopener noreferrer';
    const dt=p.date>0&&p.date<253402300800?new Date((p.date+10800)*1000).toISOString().slice(0,10).split('-').reverse().join('.'):'нет даты';
    li.append(a,' · '+dt+(p.hit.length?' · '+p.hit.join(', '):'')+' · '+((p.text||'').replace(/\s+/g,' ').slice(0,110)||'без текста'));
    frag.append(li);
   }
   items.append(frag);el('more141').hidden=i>=rows.length;
  }
  el('more141').onclick=more;more();
 }
 el('mode141').onchange=paint;el('mode141').value='candidate';paint();el('list141').hidden=false;
}
async function run141(e){
 if(!e.isTrusted||busy)return;
 busy=true;stopped=false;file141='';lock141(true);
 el('save141').disabled=true;el('stop141').disabled=false;el('list141').hidden=true;
 el('results141').replaceChildren();
 try{
  note141('Подключаюсь к вк…');
  const started=new Date().toISOString();
  const call=session(await accessToken(),new Map());
  const {current,passes}=await scan141(call);
  guard();
  const links=new Set(current.anchor.links);
  const rows=current.rows.map(p=>({...p,...classify141(p,links)}));
  const counts=count141(rows);
  check(counts.total===current.count&&counts.keep===counts.pin+counts.date+counts.keyword+counts.review,'Итоги не совпали.');
  const data={version:'1.41',group:CLIENT,started,at:new Date().toISOString(),cutoff:AUGUST,terms:words141,passes,pin:current.anchor,counts,rows};
  file141=JSON.stringify(data);el('save141').disabled=false;
  draw141(data);
  downloadText('VK-141.txt',file141);
 }catch(e){
  note141(file141?'Сверка готова. Сохраните отчёт кнопкой ниже.':(e instanceof Halt?e.message:'Сверка прервана. Итог не сформирован.')+' Стена не изменена.');
 }finally{busy=false;lock141(false);el('stop141').disabled=true}
}
function bind141(){
 el('run141').onclick=run141;el('run141').disabled=false;
 el('stop141').onclick=()=>{stopped=true;note141('Останавливаю сверку…')};
 el('save141').onclick=e=>{if(e.isTrusted&&!busy&&file141)downloadText('VK-141.txt',file141)};
 note141('Можно начинать. Удаление недоступно.');
}


const fixed142=[[160193,"main","3b9216b479d9efe7407c1810bb236d446316318725266b71ec6d3311af324489"],[160191,"main","ff6fff8c64ae404da66d8dc5a6e0df56166863e30d2d164c290deb38b6ef6817"],[160158,"main","50f0123dc7b9c48532c58d30225761c1c43cb7b0ce1ffdbfbc1515b1fc55a624"],[160146,"main","755273a9480af68e400d15db5ff6b50c0dfdbdffcac274ed94a98d147344fd03"],[160137,"main","807ba770fb70884fee67b17428ee01422e1264955f8f562f16a2a3cb2af09491"],[160134,"main","e6bfe25eedf458e81ca2c84be1e0393d6eaa71fd2acc52a9a2f556a06233b56e"],[160121,"main","07fb2525346ea57508882bbdeb77ed34c94746ba1ffeb666548e4d58eb05ad94"],[160115,"main","bebcdc45acbad631444a5bc2b764dc99aa4a0fff71bcde13f86a04218b11d004"],[160074,"main","86e2bde4fab8f6f3a7587a206feff7f484c7cd30da8f416f9456df0c134a374d"],[160054,"main","f9d5115a9b836248a8e939ca8d8cd7c369ac66a892e71a134488e15c61197fbd"],[160033,"main","2281bbd69fb51e6d3637386aefcc6a7d60ad4d072f42246b062718f5499bec15"],[160003,"main","dbe9b6f8cd2c1dc366431815a2782f433b58b3d004c0bc013a50fe45581adedc"],[160001,"main","2f10df365d3d73b99e390c875f2e83c0158d9876be333b795d47108a2508e565"],[159998,"main","63216c910b1a4005083bf51619ec876278abc023377add518970e916eaef2c10"],[159968,"main","21fb6bebe4c9887337bb15e44df9b8a0e5aabeb587092d98dee1752079c2b117"],[159962,"main","a9903700f7c7b442d350ba5d1a86f0eeb7d99c5844d87f84712c42e8271e0968"],[159952,"main","5e2c5526acab0c954cfb48622390ccd405780118027b18946abb9987c6e11bf4"],[159949,"main","6213c210b2898cb360af54921a08feecd41d569412948557855f56ec4f800496"],[159946,"main","ba5ced4d9a48f8d5c5a9c2fbff9686794557387beae7619df296d0e7ea9ed172"],[159942,"main","c2bfc0182a52bda8b9a57504e744607ca1b0ba84e510eb3e6977524a9583e66a"],[159926,"main","b93272f3045bed2ce779f8d2472e14e6bb66499f83695895b09a1e686f29de29"],[159914,"main","27ba27436625006690980d62f72ee23b8b828419ea8df380f339ebd15f3b7538"],[159903,"main","dbbd56a5d7fce6308d83a0fc194f6bffe3bf1f49cc635b5c0d3c577f6e4d8669"],[159897,"main","91964390d7c33ffe4738558d985170e67dd3e44ef874afb078e4c06c35ac11aa"],[159889,"main","c2849bfdb4687ab8f744fd8a1fa8a2001c51856ca0a580ae936f1524b7ce1e21"],[159882,"main","240029c21b33fe97c20f04a72ac9a9a3bc914890cbd2db6ab5f0c3db51759ab8"],[159830,"main","f34e83eb13fb8262bad0020140e464afa5bbed152d5860dc4a26892867dee26b"],[159817,"main","6ff7013d4d82fad6a762fbbbe7b53eb30b586087e2d4a8e4c000a88fd6ed4b96"],[159787,"main","526d233bc422d407659cc49744d6886d180084a24b5093223a8d046dce1e0f91"],[159771,"main","78365b47dfa6bad441f0c3a0eb2d0a6c964482f62abd53c68538738e7b8ede24"],[159749,"main","838127e7bc3edb9eb51ce837bdcc9a2c2cc27a5eff13cdb353af4cfcb26202cf"],[159719,"main","5ac5dafdcc704d7046aa496e7be547eea8da9a8ebbf4b39b6df93663c6b060ab"],[159698,"main","560b87697eebd6980915d931c903a3f43a071be191fbaa0152d04fa043dee322"],[159668,"main","13f3917c8907886a22268064b3f218d5a9b90bfaf6e3d2219dcc6ddddea5db6c"],[159654,"main","b86f50c649dd353f6249ffaa8c2d4ca6105f1f9cf199daa0f61dd726852e0b28"],[159612,"main","2036202393188f5d3285fcec30931abffbf77c38834b34779ef405ec34227dd7"],[159607,"main","0f287c5140d518de90e6218f3f9e0b44126d024e7d13ad76b0b080cb54926ff0"],[159591,"main","6d1b06185ef7dcc99c22586b27ffd896f389e6903bc94a803bf913bec626aacb"],[159503,"main","a8a149d78733147e178e39fb9a8aaafaf9544bae33e51735cacd32de9cb371f8"],[159500,"main","d87da8839704fb519e88a46e4cbf1cc04a40880eafdd8e3d6dbe764a231e8b5d"],[159468,"main","bdf1ac7a2e05be54fa3e47fda05520bda66c5967cc91531f3ac329423b27cae9"],[159445,"main","6f01d890eeddb4f2fcfb26512678ed287c37616b837614d706aa60f80404d119"],[159393,"main","3a30882e0b41c61e962a0a0208c8dedb394a9ca7f93720cf84d167cf2db97eea"],[159377,"main","080a0044d981fdf7607d4daa15adb8e516568d27fd74e1717bb85bde96cc0c81"],[159333,"main","0891df1633fbdbfa6939fe0915f90f20185d7aa398d64133875447ac20733020"],[159296,"main","01fb79ddb8ba347840822f76f6d26e5898de7db6e605b584fd5b39d180937c06"],[159244,"main","45531f7746eb3af1101ebc1e64c0942120277746381bb2d44f8d265d4348ad63"],[159242,"main","d1617343138a76050e025deada2a200a078510f0cfa72445af88c3a4054615b0"],[159171,"main","dffd4815e896f5eb96564877388eb5f79f90359a7b05133432e6fb3a5733a8d6"],[159137,"main","40eba441feec447d6662161f49b3a3f8e4f2cbbbf1043929225185ff225f92ae"],[159045,"main","c20aedaa267b7a7fce021d296df8af4f1fd24a948c980bdfb8b03bf2a67fa4cd"],[158977,"main","de6bd4852abce37282b49891dbe28e713d92aa4c8129dc8a5d16f8188c04ea7a"],[158965,"main","d1666e2dbfbd1b4206fd2d577850259764876970f8246b05df3f508a122a3e10"],[158926,"main","0fb03c11fe2302dcb29985d9ae1393011cf98b6531e43e5166a1d8e3d1fb06a5"],[158913,"main","f372cc748908209a7cccd3a965d057b6ba0604607efaec2e74dba8163a2048ed"],[158901,"main","c9cbbf0b9b7ffee967c22817dfcc304db0085c476f73908d469c80c22fb5e04b"],[158873,"main","a98584897f0081a7888ef325bd967b1e853e9fd24a2ad6a4f1113729b7820716"],[158851,"main","524c990d3949c1e8f514f04cba01a7deac8050ddd669ab0626e76c313cdc7be0"],[158849,"main","8db740ae281615ff79682ed2a9c63e6caab92185f8e180069f40c775fb751f8c"],[158846,"main","47724614f85f2d29b7122cc85d1557bf2a5b4cf4991828615f633f1d2d99337d"],[158834,"main","b25811fcb574b85bf566c4b9c1c51506b906fda8512a3bd83d4e0de04cfc26f4"],[158812,"empty","5669359b79e6e47880bd0e8a63199727b889b7281fbfd70a02ce1a9a5863937d"],[158787,"main","21606c70bfc5a39c1047b03032ff450e0ccd4a7d44e1e140aa1fca1c7d402a83"],[158776,"main","023f79662e940d70bceef44f94d58ca9cf7669dd6ea892e5240ade6ca9ed25c6"],[158762,"main","d1e20be558dfd5be7020ba963b6d3fdcc95864c3fc9f2bbc87438010f2ad7bec"],[158709,"main","b09a63c8561fc871243dca0ef05a8437ed3819e613352e70712e5b660d71d69d"],[158691,"main","38bc125021d4bf4204c064450007ad82fe0a4a9e51fec987e0d8c9373b400a4c"],[158683,"main","4550b801dc5585a52a185dcb59165433ae26e62a1552c470cd093b69fd0696db"],[158646,"main","eb72dd12e4d2ce6a419a117dfd40c90d78557a6d8479e38c013de331cc971db1"],[158633,"main","4ad84bffe2ca6d8d1b9b2819cbb1062a0f1b90df4b4963ef23f775af517df45f"],[158576,"main","2ce9563c02afc9ec32e6081fd300121956b8c1f0ff8b5652461f539c4a195a69"],[158476,"main","054080f59829c5fac601a7d4cf092619a559bd236c8e3d180cdbb9812012402b"],[158437,"main","1509f9a5d413273fb0e744727099b83bbeb31d7ccdc17184bbfe42fbecf86cf9"],[158386,"main","fe09d2a35f73bf7a867cecc2965505adebaf4f0e2d38d9cb651d95a060b14072"],[158370,"main","9a7bd97ea2a92e448d9d6927af114f167c864e2ed44efa0b7c1ed531e05ea5ad"],[158359,"main","5958768b8f27e2e8d91a961219090417b490b94bbf1745f48e2377937cc4ccfb"],[158338,"main","aa602853b579ec53d58b2e2b7c29d07d5e79bec2f1e7f5fde400628ca02c674b"],[158332,"main","d96448343555bfb0ed1831e7e28e88700c09007994d65fec3dc04adcd1030281"],[158307,"main","d450d61a7f52945f3a2cc7515b0f6e1232d10eedb6950917b65f551f52671229"],[158292,"main","52cab146d58e50789e78059c3d08fa3e8cc899b6b5a186eb0184641cc6e60ad5"],[158287,"main","fe121285de591fe63bb5c4cedf6be90029ef29ffadeb35e1905cb11411c33732"],[158284,"main","9d4d7ae0a89065f278d8fefa40483a68c3983d0662143ebc0677b8b10c044003"],[158277,"main","c8065ee2a0e3ba2af5f1df22e7860f797587c2982e9afefb6a4593f1b205822b"],[158273,"main","b66ea8c16b8449f71b0e722dd0def324634f87e704f7f76007700bac9055bae0"],[158218,"main","2b6340e7ca6841bd4b27710c1b2d7bc9aab00259c816b38b3bb10425a5783c5e"],[158217,"main","a8eb9789db949fdfde15221c89866d1a180c161efe07d3d97d4aec36b3cb5e43"],[158215,"main","e81b74f6b3d29778ffcb2d0acda20caf7235e9d96ead4db82d79a6eca5e34e4c"],[158201,"main","674efa0a44c977223a04d45f9eb61f4058ee94cf7d8375546e6a37ae5b261d57"],[158180,"main","67241ccee68acfb4cf88c2db961a07ddfbcf7510fb0e1eaf4ac690960364b884"],[158169,"main","ae3cbf6448c10ab1016773751540369c3608daeed9965377b6015791f362f68e"],[158128,"main","36a143c195a6a04eb22bf4f0b0cd5b97130698b809c3aedd93a5420d269593e4"],[158112,"main","a51f80480cf6f84537ce0e456dbf24a92900b4f0528aaee7a02ce238efaa2bb4"],[158101,"main","897dc6dd70cf025ac306edb0b020468247f2888dcc1faef9552f7d2370dd72d5"],[158066,"main","f25a3d6104f1bcc35557e024cb42c1d8115610205dcaaf385ae984ff735803b9"],[158062,"main","31cd25313fc5332bb56c17bb969896ee4d0af9ecb821eb3915b5d26c0189a11b"],[158060,"main","1eaebd3db3552814e9b3030aa7336d1e5c97d67fc6265d7c617f5e316e5ad86b"],[158051,"main","aaa0ec05d379352dbb729322c4af18e0fd18221be4209d861c17c3510fad2ecb"],[158024,"main","99a915f3cedb96552ab140666146f1723ec6ffb4fed91d0998c59013ee9f585b"],[158016,"main","e967678470f03367906befa4581e24173aa8d3a157e5f7b496a4f0712bb0fa44"],[158007,"main","6f11680157f20aa3efe31f44ef7b60a8ff24c3e02bc21b3965b54737521f88e9"],[157995,"main","89ca37237eec43ea1a21a85e2d609fc2833c2a40e16373dd7884c15be4ebf703"],[157986,"main","96c7c27c5350828839137b210cb99866dae0d46ddfb5aecf9cbc5827eed9940c"],[157960,"main","da7c2d05440fc56f25a85653bbe9b0992007c1f6c6d4f0aaa823acffd8392b94"],[157937,"main","a67227d841583a5f7d96dbe7c9038fa820073099e6148a6bc5d2f8c5e7cee16b"],[157932,"main","b183461e224c610616e08d357b6d477e016cc07d710e4bc00e5c0983567ca5fa"],[157922,"main","a5e1adc3307d54b77eda65a099826a3363dfa1da2a8e19ccc146aba874d3c8bf"],[157898,"main","09cf0d30da9375d535250b4ebac7c92adda124610b697709a2cfdf6f222b13b5"],[157892,"main","426e96d9254c3855e91f5f92033e39d844ff4f15f3d46d2e38bed336634de53c"],[157879,"main","188e60f76d3884ebff1afeae57fcb644858ba16c1e42c0aac25ea410fca8be46"],[157831,"main","bde1b3ca19e385ebdc9e8a37d07073207c2fcf6a382c3c7f63f3c95f6617d510"],[157825,"main","8085f01d12c378b9f80b0f9c0c5100d8f4d21c38125330c4c5cef5504deb3f9e"],[157814,"main","d112af9015f9b302ad26ea5417a9401946d16b21c0ce9feeec7188f6f9a5df1a"],[157759,"main","38a4b715b6a01e574a62fcbc5379c30a07dfb34d93c63ee63d0602468069b665"],[157740,"main","42d8d6d319e97445db209d1b3d3f88a85bb11f148bca4a00242790e67873b480"],[157732,"main","76c2e0de1f1a72661c6009966ae72037a4098f7b638a4d24f4970ca97c968c42"],[157711,"main","d4802f9b0ec0b95485ea0b56d38ec129db4f56cc5cd1242987404961e7abb5c4"],[157701,"main","1eb7d98b98d80d5ff4985faa7dbdff2368bd435337766544036887e23133d79d"],[157617,"main","1df8c345f1fc9499e87574bee56c879f7f017f42bab5131142a2b2997b8cbff5"],[157568,"main","5f48ad4057ef9b2ba31681e0e86b880945a7811ed8070aa161e74a9b452009f1"],[157562,"main","9b4d5c962a8603e2e6fdfd34737c3e2a5abb0ebea40e5ae1f15908db7ed43ec8"],[157552,"main","76fd1a7425f3866bae321355a09794e63ddd896ec2da8013bcc983608fad8a84"],[157534,"main","9c49d3bf9dcd48ea5b2c6ee9ffa62c8cf6cb09ee1459b32da99f0e4f82df00af"],[157491,"main","e6f6bb4af4bc0b0f2ba0a4a41049f64c79a6bd8ed2abe181b2891e18ab230295"],[157474,"main","ef822ce10744be9c0109d52d884430d914a03fd9ecca75ac657150e94054b704"],[157434,"main","fef93276304f40603265114754fab60db74c6ea0171292ce2c18cd6da1cd8e40"],[157413,"main","64240e6036f6f61c1ac2ce2e8d6a8a0c2432c358bb6c7101eccb8a7a93588213"],[157364,"main","371c04ce8ef569efb4352decfe8b144a34f189a1109a2c5d0615545f56dcfd6a"],[157344,"main","1dcada44241a7bec2ddbbee8cf5d63612ca92c42e13789fdb6755f964f1d0268"],[157324,"main","f545cc64de8abe5365f1006c560089524ad98f71adc6615d3d60a32787c0de74"],[157282,"main","062ebf48ea55e9b362cb1b9def77ec211cf825e45c273d579b2399e15c45ef98"],[157256,"main","9dcc2081ba42fb39ffc8144622b891c6f93ac96db12c0e415fa14eec81aab884"],[157244,"main","80e52b7ec331aedff4a3704da30cdbedb50dedad34303f1aa3d32acc4bbc5ec8"],[157161,"main","e920fb2b404fd8880a9e643a16b7bd0b79f09412ce2dfe78d0313092de350def"],[157154,"main","6a5501b54eb045f82fc34b3fef069771f3cf95a902d314f81b90025654cb042e"],[157148,"main","1fcd21ee08e059e97af7a9b20038ed820ede68c9f30c474a466bbb17d919e1be"],[157096,"main","264d467d9bd00b2f257a37c6a7b4abe07ec620e1d33824ea382565b549209c64"],[157061,"main","f81828f999aa669997f815d85cbee843647ae91692924d05cae2f29ee224d20f"],[157004,"main","36ed9efe296b2c38a0f70003c6167c5b3d79f1142355d229ef761570b6b74148"],[156963,"main","3917bc7bccc40561a4947cf880aa17cbfa8a28b90c0fadbe2d6c098cbb81bc12"],[156953,"main","db9c0876cea7b9b91bcf1e2703a7f52fa6a4167ac965d12e6eef23c24b32ca20"],[156949,"main","bf87368901950a9e1621d83c6c64abc43411fad7adc3bcc5676314106ad662c8"],[156921,"main","eaaaf623c21bfe124899cc2744993a9cedb80a706cee5f4d82bfd9b4a72e3426"],[156864,"main","1f23f460d1799133008af412c209c3f4934539d97f8dfa7367381df123dc2bb3"],[156828,"main","dc17ffe2bcdf8a17915af134f0f7bc80f963836f026c0eb9f8987f4a18ccb3c3"],[156813,"main","ce57b2e30cf9b023655d7860db012e00ac86ee0c6a03ba9e1694060d5cca5a41"],[156808,"main","1636a767f077a651d557ea9fcfe23c7f5355ff561760036dbd8891b85edddecf"],[156722,"main","28c72a30948cc033d6cf503820313dc7dce7076c530860aead97cdc0193b8ecb"],[156688,"main","7e5ccf3a34e57a0846f95ca54abf8e8576a92746ae9f20dcf39b6d27ee3eca6c"],[156676,"empty","0f470229ec8b1053fe538fa7598d3d2e2237664a6e38316636c40a1c09c319b2"],[156660,"main","62d9a59e259ed37191a2725ce2ab5155f89821e7bcc5f08d3c86baffa94044b4"],[156659,"main","1688adcc76ffc3405e82c382df2373a4d7509525f4cd391256e9e6e19111e50a"],[156626,"main","02215c6bb09bd19ca2f17701d0754f6bc86fdb4f234c28ebcf35a52a4e44c4dc"],[156623,"main","bae7726d297bd0bb8d1b3ccdfbe49a45e0530d4239abca4c7b38d461904f7293"],[156611,"main","645dc52a10c45e6c117f1b9d0c31b40fb7386ce700b4939fe3c730f11460ece2"],[156604,"main","ce62fa757c60e2a8f407fbb46f534d5252e9b61e3ff02c60a2108f55d4f12364"],[156592,"main","60bda9bd6bde19816f0e43991d9ddce1cd0026024b8054c16ad93c62b6ef9479"],[156574,"main","e1197cd7249085a1fee8756d0c814a45f0f273453169e5d9496b5f325b1502d5"],[156557,"empty","8a6f28cc7126f34e163d3311e4cb09b9ff9610ddd29a95f03ec3a80e2fc09d05"],[156548,"main","e4611d1116777d6e31cc85080190db0fef43f347d4c38b94a04b47fb3001e581"],[156535,"main","afb21019944c4ccad7657b7b988bad380a199fed127df8247181711d87bce40f"],[156522,"main","9714b02a93eb66503677a2ffc33f39da3014c2e6fd29423ffc0ac54666f7af86"],[156512,"main","8aded8859209ffc04fa13b99e39b7734a1f965a576af593245b9308589d90f8f"],[156503,"main","98c2bc5139d5d14e9c82a5602ccd28177af802dca96f1d68102c166553aaca89"],[156493,"main","18e1da17b70e009a164a63d31d22f708889e69f011a7123804d18e7134378e05"],[156447,"main","f59d7514183d7ad751d6e95ffb3f9c77bf68499c1f926ef064dfbe3b47eba70e"],[156441,"main","1f3c56c2dbd87a5db9414e9b5f7acef7c062378fb34a2f7e6ff900d332c88f45"],[156421,"main","ace99588b4744e28beca00a32a3afa1af3a8b34d616d2c0bc697ae70416650e7"],[156410,"main","ddd17bba1de3f4e15588c37fb0f57fcc71455837c933c423ad5f343d1f9b997c"],[156402,"main","ee114d960caa023d4e90d02d3d346a792d1d79c4346c6aa844b7458d60a62bcf"],[156380,"main","e35b3d7e11752a80d1c9fae6a51f0c2a534d9103a344802266657a074d4bd6e5"],[156375,"main","8799dfdc8eb70201378ecd27954348916d6e727a55285ced4c62799818b90e3c"],[156367,"main","dd8adc9ac69f39e02b465ecbec567926d1480329eb9e3d150c17f352e4c53046"],[156360,"main","86fa9652b94c4cd8fe927d19584d8eafb74575e564bff573283d005505c7c615"],[156356,"main","47dc8e36d4439d5248477defb6bae62f14b190d5a94d3be042237226946be800"],[156341,"main","95d63dfeb62413484ad220f04be726f9e9fda2d6fb3ef8d3cf72e6e5e25fc98f"],[156336,"main","be7251e9f7f6c483d1a2cb22e8f7295bfe51d303dc0171f171eb9a7a20f7a791"],[156325,"main","160216ff869268ecb107b112234c964c297fb8f195b7f97f50a69d5e9bbd1934"],[156318,"main","34fc0fd509ab754647d449978f72ae3b7d9e1bcd5f4305e223454d29196d1c05"],[156295,"main","ab9dec1e8b3cdb41907d8c3ead5a70a3dcea033014c14179bcba1f3c22a87905"],[156293,"main","6586ced8652b2817521021766961f4d4a895926ef66be153771cc8133ea8c2ef"],[156287,"main","8b5656b51357af52232d67bfa21305e6a63dfa6e7fc26e64c59882c612f88f02"],[156187,"main","287ae42d90716878475cc4e2c8da5ef1d60d00d9a9c1dc332a0f14b254075fff"],[156090,"main","39e0486fbdcc8922eb5818507b53c4f9100dc2513877d0b7bcc356cfa4e7db83"],[156083,"main","0778f3cb4c55e5ec6921c0a15d6076d11e11a4dfd4927528ef359a843ac4c664"],[156081,"main","aa7394cc900752b4a22cc6cc6f5c07ad16fd32751730e373cc24ffb2a9679bf0"],[156075,"main","ff591cf3450be9b81ba64d14bd873d52394597e3e19cc91c35ace44d9976a3d5"],[156049,"main","f82dbf78047db92edf0cb0f7e956854f40239340fb0da0e09f12aa0168ac3a7a"],[156042,"main","3e321b9ac7e0a69075786b9f41e2b7412ca9662874cd0b51e3d04ef7cbe6382f"],[156028,"main","2b27cd021fccc74739789bac848bb8c46bac399328a71ac52f4e95fb1c251fc9"],[156017,"main","15b06e0563ef9a0ee2adfb63702c88deb3c78c8dea55e8ec839809e13041983d"],[156012,"main","30187865a5d4b0aee6ee14a6f0553b5f4896f9c3316b0b33516f0824950c9b10"],[156010,"main","0fe2979eeda0ac898a713e108775d63dc16d9217e22afc63d6102d2ff26d2286"],[156005,"main","ffd41c95a81f7e414794db13c26055cb7aad8d4e0828d69fb2f02e8721de84fe"],[155989,"main","4143458c6a41eca2cc0b2e6ef70ad97886cd66e0dfc83f00fd942ce4973c4e84"],[155972,"main","7e6e181569a0f6061e1e1d1b6a85cebc6cb2b92005e49b273915734e3a83bef4"],[155971,"main","6f8a105c7deda406e9c95684490ff4c460186b968ff61f2780e30231e2b96da5"],[155963,"main","f167c1a95969a5446deb245e5d6cc3fdf51f620210457b8909af991207b34085"],[155956,"main","7d8eac1178c1b188043d07b27fc9d36ed0d63e646e776d31e800a193ad799339"],[155920,"main","1ce3d88c678a1bd4a01b38b0fe90b23f44c3ad08db2dc458f3df9e35e17cf2f8"],[155898,"main","37187ae0e84dcf8bf49f24885926c7d8b5076f440dcab5adf89bc6e34a91f6af"],[155890,"main","8ab7691b780315764f196ef059bb69ad312ed0b43e14ae9508d87d2e6c216be8"],[155889,"main","e9357298f38cd809cb3fffb6f8aa62c852e54bef0e2f5aa64c0ac0098581b6cc"],[155887,"main","dd84132596212986bf8e9a2ad59bba21ea59c21c7593ea69707aa671f9d2ceab"],[155886,"main","214b0d8065ac62b2d2846ed45ccc774c90ee8cf9d053401d42caa646a2a5d7df"],[155883,"main","0f91137ca3b20846996853dc635807dfba351736b873ea3390a34fa6e7159319"],[155870,"main","ffc6037efec6c3419d74f524e2603c6b942865ff720c960bb99146d769ae61d8"],[155868,"main","070df14835763b6ee5af6e72d4112a48a21c8bf0d771a1db5b0bed8f132bb8f4"],[155860,"main","7fcb4b91564e0d66fefd0511843b451dea86297c4769f4caed857a9ce9086765"],[155858,"main","bb3e11a86b426457438a0bb434583c17ed4cd5a0446d6bab42380c31eb2f79c9"],[155853,"main","b460ef06965dffd2bcf7c37e0102bf72fa3aa3f201ddc69c2061f63d6b534290"],[155844,"main","3876958f9154060afdfbeac92b94bf36f05916df6ee84a99b0ae7d3da029cd95"],[155839,"main","9c054634ee9071d4487cf6360315dd0f398691eac9761ec6959ea5a141d00e88"],[155831,"main","8d35981a35ecd32e07f2e0341b0b77123e2a0562cf876bcfd8bead7f992d7250"],[155822,"main","6433ca3ffc8e8dae2b1839ff2da1cdf2b39af4c5c6484fe40421c1827b0b8a06"],[155817,"main","f8ee0bf8bcce3b079daf4d6d3c8fa7fb599086e3c6f5ea819f8988a2912e80b2"],[155815,"main","3d5dc257f4fd58860479c5e544751045754d710bff636b81ccbd0caab70bdc42"],[155814,"main","68ba0c71c8dc9d1d72a045e0cd298f805345a408ecababcbd878eb6732205051"],[155781,"main","faa05ed5a1d14ccd1be578c4986fb1116cc48798734075b31dd0058fa13616ff"],[155750,"main","b50bc6a9f7485c1856682e80e7b84f1573cc7514fea23cb164b06871a98807d8"],[155735,"main","caf471e70e26bbef5ef29c701c78adf0ff95f51f348c23bf57761419195e8733"],[155697,"main","d6cb1c22ac3175393596fbbc73e7a6fbdebe96dc1469d28795497697e72b2eaf"],[155675,"main","c902b5b91dc5cbb86d591fef10be84c514128a05694efd5c94d38511e311b0dd"],[155657,"main","09a5e5e8c94f56419cf4bf14da344ab425da7c11b7030d5ad204439a22a6cded"],[155653,"main","bfa02687bd6213645a0c9114079a16be2efee9e8765dc608fc3d7c5f87c0d702"],[155652,"main","97537d6ef70787269aa3389e9c945d535715fd065d2fd16f05d1349978877992"],[155639,"main","1a604158b7edcd005ae127945323fb34e51af2d1bd09d691b0d575316c3586c1"],[155599,"main","592239151dff62ffc1d7d2a29f8573d5a2e8e78e8326b50a647c340f885516a4"],[155582,"main","b91c9d5d197189b77227f1abd01d70410a3eecce2ba34fcbb1217396834fab3a"],[155572,"main","c85ba3594cf92f4edb1fca3838a0d83a512ff9447604385c61c9375f09e15a78"],[155565,"main","4c7818e14b6fa82b95d27f24ad9fdea381973343af066b97ebeec4a6963b0261"],[155534,"main","14d30d502fe1f4891ad9e771ff4f7a0d884648720fa7671017fc1385f945d9c4"],[155509,"main","b4e362b9ed80c5c5cd2a9a2f21a5ac596da84582b0e61342d6ed814b01052d59"],[155480,"main","bf2eec96d963deee5f2847aef590d596598fe82a88f2ae05844214afc1b27c6d"],[155472,"main","137ecbddbbca7332b19b774da453f5f2df9a261e9174aa9345f4614d194632d7"],[155460,"main","5aaa6e2cdb63e421191f70a63c6ff41ea388eaa4708dad65bffe1b4196754b44"],[155449,"main","2f2d355828717fa48609fc8c98060a08cad9b95554d18cfb1f1b26e64d46065c"],[155397,"main","4035e9333211cdd2d7426bd9be5a005c80f108356ba2ff46fd2133f79d3685cd"],[155362,"main","b0410ef14023729df877e45e0e924964aa97027cefb820976f7a22b7fd15bd58"],[155352,"main","703f096a6643b3c19acc300abf4506a154727badbffe938a9b9c31fb543e851b"],[155330,"main","68457c04fde0c0f6df411068d61dd63906d6603607873b4b09760b0eebd4c03e"],[155311,"main","1b3db8faadae5a203168ee9c35d9998bd87f72b1235a21f66db4b0cd5fce40aa"],[155306,"main","382c2cb738e49432e439948752a7065b2f9345be1b8e0465d9752ef0c8878dd6"],[155300,"main","f7dfeb6102f9146ca071d5493e6a1af6b9f44b394660fb25b394e2b163724399"],[155274,"main","f12f8ac94366f26912a08a719d71889f07614b1046ae1af3c6d077f59ca622e0"],[155244,"main","17fc66d0ca56886d7b977e70192f20c5af3a43120705f14163fd236ac8a97742"],[155234,"main","0b73f4f67d5c4d3d3574e9fa67d57ac04d96ee2bb548b2c259ccd534de0bc665"],[155160,"main","0e3e38092cb2e18da5545036e3b15265b1681e5fa19f135dd9e21732d52b51e8"],[155156,"main","15c0be0d9ac9f433b4318430a584fdad5b024c9f93056f01d67f3c6e3f85b569"],[155150,"main","ffb70967c6b51a0225bf91afb7ee7c0c80032c6e2c8f9c61d94aed716e79df13"],[155120,"main","c6ca6825c1b0d58f5c04b6eef65b483054fd56c9fff2780a7b3d94f9e75ce0e6"],[155084,"main","8b793ade74e3ce78b39c4181dbc99ec1518f6f0aaa458a732799aa41dd2738c7"],[155048,"main","b3d3201dc07ffe44488a867ac23ec5bd4c9b6e8a81640760421e0b302bc45e19"],[155032,"main","914959f5eb9a1c511379908ae5d03918555b078ef008d20034958cdfb7bd3d6e"],[155030,"main","79d909eb81608c3b826ff6b3a9c939fd0098f1d102e25d3267bf6949646ba2e6"],[155021,"main","b29259a33ab13a1a541e22fda28d7fa7a53879608809d3d77162599bb91ce94d"],[155014,"main","382b02b26acc8b7c00276fd96879be3c389913ee380652c8bdf91cbc304a8ef4"],[155006,"main","a9a12261db55690b4d7c21444418057290ab4bab0fda80cddd0365f44276a265"],[155001,"main","3197561fa35989e90f7f5fc4115bedd28269b25b8728f08093e41bdb7d218904"],[154999,"main","87504e0438af1b2493f80e8a799e9211297fa3c2ceec07747593d513f2275183"],[154996,"main","b916fdd0be2fc412b3bf569feb28e3b92c74977095db3deadaf5069d62855624"],[154991,"main","0cce8d9a59c220ebcdffc3729b9dda5d279c23c6788f9839a1213fd4735011e1"],[154987,"main","f8db049d146a44a780f51ad44bb3aab8ead8b36a5687c75b3492fcfd915d3386"],[154972,"main","a098ce26a6129d80d7f374147d87e10ccb204161617c6d54ed16585f3196f81e"],[154968,"main","9a614c9f399462f605611399df5f2f9a54d48c6a7382e87050a58f27698f3097"],[154964,"main","3ebabd6f6f0394bb373f6ef25b61dbf637afcb21cfb3a1ab89a301dd8dde20df"],[154948,"main","c26c8cf753839436a864524adfb570baf6843e3ff2dc9dcdc8d82921fc12c10f"],[154920,"main","203d085c07168954213ee4e855e76f4d371abd3a476a1d17aa3ab9b81c2807ad"],[154897,"main","6e7a346341f335dbf1495fd57560a2a3e15b8f4f68ddad4a736dec6e8429d37e"],[154882,"main","a4386862335407fdb9ff8ae7057c949f69a549b24b9fae3486d81266c67104ac"],[154858,"main","2701361afd2fa7ca53388f6e73de7e791d5f92a45a46d8af53aeeb09880febc6"],[154829,"main","90fba5f62e96115de7f37ce2bdb2d86e3d20e6edd13013c81378ea88206947e4"],[154821,"main","6840f8f660f5879b31fe635c9208f9628f22d53f6c128079731dbe64fd1725c6"],[154810,"main","f07f92d5120d5e83160981bad32e3db573ca97f13e6fe73980b8bab3c4945198"],[154779,"main","3b7a8c2951e32792e7b8b5f2e867223529cbfbc9cb1ad2d5e2423c2ba071a9b3"],[154775,"main","086ebeff64164046a32e05c0335aaebde357a47d8f2d47295a29d3cbc0a147f3"],[154758,"main","9b91a68e4986719a3c96100bac2f9c8f75749ae7d346df60d3fecfb1a64f92d6"],[154751,"main","079907c7c31aa8a065dc83972559cb3e7e7f9f28a658454743ea059bcc46805b"],[154747,"main","28cab6e8169455b2fd2d352778957ebcc69edd736d74b49f910dd59fb262aa85"],[154736,"main","ea412ebe10ca4dc2a9536374f0a408855c8a2d0d62df219c2acb1c6e068dcdb1"],[154726,"main","ae2d29956c0674b769410746f6fdb4967dea57776521c296f750aec515ef11bb"],[154721,"main","2ff3d0ccb822e4f5421138294c84ae471c0ea4ba5f07d993d36e59f8802ae7e3"],[154713,"main","a81bcb9b812ab5e3b1edb13fd221c1a12d16a1f3a96a80290858af9ce38cef26"],[154704,"main","28e7ad9bde48715806423909d9f6838fcdcbcbf0067d244f137f476fb467beef"],[154678,"main","8329e0340202e8e5d0c190168bdb4f0a67578e879e7f19b4dcd4f1244532ff1b"],[154660,"main","506dc2e29fff82f8c4a178584ba3dfb374e9be2552248f217049a406217470cf"],[154647,"main","053126173b020b50085ea1af0fcce616f66b472b77ee4840b9bdd40392818062"],[154644,"main","1e9c3227d4df1f1d2a2ffb59c95a2f092c2bd631cb0428c9b1504950a226ff6f"],[154639,"main","9b979a0fc1cd69db07bcdd8951de12a3d4d45d845c5db28ee59d48e07c26faac"],[154617,"main","bd34fd0b594e89ed7e964fc2646eb9039572188d311f8d1772cea49153928729"],[154606,"main","231c5e122f081d9e5865d88cd22df90a086d395f3a45b1a7e09a49022adbc02a"],[154588,"main","3542c1f157eacbc6f900facc2af34f16387ef38fbfbd4a00d36a6923dd0dbe3d"],[154570,"main","0fb81fd93d6634612d372faa97c1f8f24004071a3f2e4421d4139d195eec0fdf"],[154530,"main","18457c0496801a0e154b344255dd93e1d7f4e549f7317b56253e97aeb5e6aaaf"],[154478,"main","cfba5611508bc74881eaf07221f50f9189d813c61eb218805507d33b5a835e49"],[154454,"main","1328f4c70e82713f15478869347cc61ec2850700638f1edf913d1cb1e4f8e830"],[154428,"main","9de9b2309628b3ca866971b8fc2dc422a209c0e772faa1cda0d985de65f55e2f"],[154416,"main","4c65137bdf54682ecef4b737191d01109c73fbcec9e56585b7b2dbd73641c2fc"],[154401,"main","45ffc141cad3ef54aa18f00e1e5811acbdf6e48be1a04403ecdee87116ffb96f"],[154392,"main","507e59669d24603f380b092444cc7a96d79afa26d0a89479be5a5382a96e6ade"],[154350,"main","3714178de69acdb445e7d80cc7b4f3ec4d2924b82344b8bdbba2d93aa3134bb7"],[154340,"main","12f9c8c25fe0aa0eea6b6cb3b026e8d0d6a8aa18cd1a1820f338fe1a757e864e"],[154337,"main","4733558b29303bf1a5da3faffefa49a575df476296f8c0e0dbae0f690bc961d7"],[154286,"main","e4597bdb9fa8dfdbde1485303793724be812f74b7a848a1a70c6a8544e6a06e7"],[154252,"main","a223e9a29e1bd5335e06196ec0dbb784bc31be935763b051283d4c43b9a468c1"],[154219,"main","067fbf80aaffd2b0fc464b625f235fd6f656f9052fdec6a046970492d59d9199"],[154196,"main","964ffe5740b54d81d09fb8cd81c759cfa29b280b525de711a9902554d6ada99e"],[154169,"main","2f8be973d91d8d9e9691d3d1272af47a5c9d67e4db5641e7740573855d9801bd"],[154122,"main","56384a3e7e60c5d8bc0e6ffb7485ce34080eccf5a6b5827e4fd102f6044715ee"],[154094,"main","881e6e0c20469a80a15a0e5fe805f83e10cde6f7f54336c1a5579c3e0150f175"],[154074,"main","9f685d9875722d6357f87948ed7212c96ddf268c0be54fa26f1b06f4b7f77192"],[154056,"main","70b36df1a09ca68eabe11635b3753acc1d5ecec2a18c00337f40627c93807ae0"],[154049,"main","136f37a68e7613d4055d69df1b6821c2c12abb0d0e14ce0a9c4dd74babfc323e"],[154026,"main","28eac6267bbcece3e69e7346c9bbafe41eedb1697febe7fa1104d30cc2fb81fc"],[153976,"main","4881f1fc54c89c547cece1d7aa914fc02935a8f75893345604b321c16ebeba60"],[153958,"main","3506d087468887d5f6526700579070bd7b3e776f41a4b55cd1f79bc999a53bc7"],[153932,"main","0a256c9cc84f7fade6bec1d11ad8f7beab8b6ca4db347508492e464da49015e2"],[153904,"main","cf18b6ac340e10fdfd3ffb3163c502a8aad957003fe04a4309ae80baf6a9a699"],[153849,"main","bb742df820d07ffe8e67d01c0801481d1801d1aed1b80e7fa2670aefc67adf42"],[153835,"main","9b4ba81f36a3761bfd3ef7801f8f3451b11d00d857a433fd46e41494caf20221"],[153825,"main","84e3aa7f1266ade2c5f6e09f73a90389466f3c9a16eb1b81ccc519ab01f74442"],[153805,"main","fc98f0938716320798a652b2d880609ef1e559438e9046c95999ed5ca943f8cd"],[153784,"main","277cfa459bb122aab4d71afd20d011e3d3257ee0702503804565e7ebf35bf031"],[153763,"main","0698c12a6478b71d7eac062b9cbc0cb68bb689de423610d592d4c88df4e20913"],[153757,"main","bea6bc0de36843e77415d476e49210178838926f53caedf7b84546b1c681a712"],[153729,"main","7a0c15dfc353cc0e2533e9fa9730492325e5dbbf9a285873be23b48fb3f37c96"],[153709,"main","015637c2e026a350bf992dbed01e795537145a20206e9bf8719ad1ea46a7b1ff"],[153705,"main","12bfc56cd6ce8f2c0aa3dcf37a0ec23aae7c1c90400f68b677bf501f9cb8cad8"],[153669,"main","7b4e156acfdac8ad51f7462eb44c3a586e7c6aebe6e1fbdfa876129018e66588"],[153667,"main","02613812d56266d3ea289565838e73769696c62273ee36237a80316b16a2210b"],[153632,"main","1948696e9668fbddeccd66686c484f748acf1daa755cee151b52251afa7f1127"],[153610,"main","a24f5070c7bf0ab7e776e59d8dd1e3c9f11bba0dfa3b84a3d9258aa0b92f4abe"],[153605,"main","6d520bea48031502dc93fb283a908e3a3d4e693fa454ce17f07f7bcd89ee033c"],[153600,"main","0af87e94d26fe4c34f76b9956ab97a4ce572d3bd443b628a9fdd5cbcbcae39d4"],[153577,"main","36d8820620471a2b53cf92b92804aec767f5c126f968c80b02ccc3e27355b182"],[153566,"main","5519e190cbbbe40b1ce09e07107df1d5974ca8ad17c99ab0daba66bc9a85269f"],[153554,"main","895bd372f34fc9336892de536ce60094c25933bfd0e9cfa9229d2ca295dd1470"],[153500,"main","b57b397e03d073ffece7cdab8aa724248944fccbf9440ae4a788302ad63fee25"],[153456,"main","ca2eaece799dc91858a5ef88c81052a1ae10a5bc5336b210b4de560fbda20d71"],[153427,"main","c915ca8da599d9bc86ec4831ad13dc108461e08e97cd73d4cafc648ef2449c22"],[153407,"main","d7c8cb82eb144429c81ccb5e6ad7510de3d184b62a7a507b5a9a413de6d26a41"],[153382,"main","86246ec3ba8e587d1110e02aed5e57a02146c77c79817fdfbe5e563561392d81"],[153347,"main","2476478e504161e0a70ae3c91aff0edf30ef3719684888509fed4dd06af2409a"],[153342,"main","0e2ff739970d3a42b0d400ecb81330efcee684b01052a6a2b389f0fe231ae1d8"],[153316,"main","355be2142288a20caeb295c5ab5b5c4f3f495759efe4a04c462dcab5f76f05e5"],[153306,"main","4b0a2ca3466e64d95f0f8770fbd59731d23621d87c2ba2b9202fa217c983d314"],[153297,"main","9e00a26dbafaf1c11686e14e3176e1bca60374ac769ccb9c9f9b782e0308525e"],[153295,"main","e5ec4f34cac33842c39da5a3024c60ad300488df081cc9fad79a9a09428f02a9"],[153237,"main","a2fd2ba17f9918dfa5a52a7cdd85b9d8c4c8c955f5837e8d5d4e49972d8b549d"],[153230,"main","872176cdada9054049efe93369d7f4e6eecdb552913612725c125cee9e60ee8e"],[153228,"main","72364df66f5265504b566999a1752670e6754f07b83588f8c5e2b0ec4fb8e447"],[153207,"main","abccdbe3e608b910b0597f09174ca35512d62c646947170e8fa741b32215bd62"],[153171,"main","862b97995d704a197e97806efd0b6c5d3a6b4aa41985a7e0cf549e069943cf3c"],[153165,"main","9ec298d84d4cdfcae62dd9d1dbfbeb4e9f0874fa492dc4e56230e9c44aefba56"],[153081,"main","17292dd5cdcd5f448a305b1bf7186aa9b059d778c4b23106c1695eb421a79885"],[153060,"main","67b112a7cc3ac8c2157dd50bece42f00d75e0999b41ae2e01ddfd03830b42805"],[153049,"main","25e51f85b49eb31fd13e323999de854a58c05cb477165c0dde2681c4c604fede"],[153026,"main","5e847e877fb1a02a5293e25bb6d42f6d66abecd0e3042791efa9e3dc32de5f3e"],[153024,"main","871544062e616738f3957c60d9adf336b0c763dbcc28a82a565a67ac1260b553"],[152968,"main","b69a84bdec07f0927ca4134508bbb7f398dc19cd3bfbcc10ebb43f79868c16fb"],[152956,"main","c7949362a90b5965da247ec4b91b1befefce13cfd9c5eb20a42a2cdfaf85cfef"],[152944,"main","d37ef337e23958bb729006423eb85a0675526ed2ec21cc23ef513095bf9302c2"],[152929,"main","982cef04ce10434cdd7c72be28679c4b0c7ef6c84612cb95818804478390f859"],[152916,"main","01575baf245e80b76341181a9aa754515c64f1701b2fd55204517f332f5abdc5"],[152904,"main","81a52f5f7c1dd335d54b989d2cd92f8b5cfecb6d349b15a8cfea6505c74c2fb5"],[152886,"main","ab2db369a3b009b75978cee945c1956940e075182fc2aaeab9f1fc388f468557"],[152867,"main","2dbf82052df267bd6c2d279de39159a32a19af1a2cb38c8d44e46bcc5d915678"],[152862,"main","a2b9e80fa141854d760ad7a9a0b3177321ac1f0dace9ddf1278d0ddd4ce167bb"],[152848,"main","a6558bd891207bfb0075bbf110de3ebdb619981ba4895515ed891b5ff869c67a"],[152824,"main","984c4bf99bc797a64eafa5b95c9b8bb64d49dc64957f76f6f91968295828a52e"],[152803,"main","a4fe04c6cebec1c6ad414d72715cbe5b7b5e05eaf6065db7806b44afd795f9a4"],[152798,"main","9a3845e3b2eac1e0bd1ba6cba04bb8868d82117261c98003fa46ff110811e954"],[152797,"main","f8ba8c443d5fe97b56b57c746dd50ffe1c4fd7d7c8f5ca4c3984e41feddb4307"],[152773,"main","f08f181e8fe1054c38a634b28aaa81343fbc5009756789e193e6671d448f42ae"],[152756,"main","d849bedf3f42be442fd8b6956907d5420b097507981eb2ef28e380c1541304a9"],[152755,"main","ed424d647d4a62644aa1a1e10227f85a20f873da00d1bef07c61e374f5f1e7ad"],[152694,"main","c3bfc76e63cf37389587fafaf2fc2eef1f74032703b459ee24fa7ca17d0b23fc"],[152669,"main","df852d2688e8d3129b793844c66bfd72d48620d152322c221440648c346d65b9"],[152659,"main","897cda39ecf5141755b6eb671f71b9a4d75f8274e126ba4dbabaff16765ac963"],[152652,"main","70914f0054d1008b5356c45349ab658467df3e2486412fd7a631805cbfd0184c"],[152633,"main","635dcbda4e551f5c97ba3f760779a0a7408aee6fd220970a2fb130c98949c46b"],[152632,"main","439b91eab6a7f2ad88da295de2732b0f746a9ea239a6ae653f92ce397f55b607"],[152625,"main","761fd7ca2b4458d23c84dc8a6da63515611446635f69c81a9a8466430a99cda6"],[152613,"main","c8765ee540c58c0a9a06f6cac3d7ebd36fdb11c070d14c886aa4f3ff20b2cb6e"],[152611,"main","a4af6a2afa7df795158feb811cd87b686bedf5a7134a226077eca64b1c93f8a0"],[152585,"main","b62f5a459f47dfc2e84513a84cd74eca60c9a9a4c05efdf58bb28dd10320cd6d"],[152571,"main","7004c618720e8de9efceb8a0f3d5bb13dd6a1f949eeae9aa78a929c113e9a4b6"],[152555,"main","f06d2923c9254aabd2548eb4254229d5a4f12f642a6c7ffa1a4b37579e6a428a"],[152531,"main","991270636b14fd5507e63c45a9cfafd34cb6771c184fb8ed3057b15e221d3ee9"],[152526,"main","53365df8741c16761d81e54a05d05f61a96aeb56a3d618c182d6ce1e95b445e9"],[152520,"main","d1585945ac2b2e574705c0af87e7a78c7bd4e36fbf202b68831102fb33b46b35"],[152514,"main","272427ab99bf7918599ccd24bfbefaf394744fa928d415229794a5b5319366ff"],[152513,"main","e89c6a4c9d4c88351d541542cfe467ac5b438a01df0de0b2fb650977268e5004"],[152512,"main","614a6e3da7817f3c06629cc1d418ad93168657c80ec099bf7795c469ff7bf7a6"],[152498,"main","df4bad623a619270b2e3b1939e09f5eb9626d5ae6d06e4e4d30371c6aff9c932"],[152480,"main","dcf228a3a6d1cb2604b6d0a06ba349accfcb8b084a797551d1ec6ac2b3a5e61d"],[152475,"main","9b12a033876d698af7056af6644e9618bf2f3db4ab4b6af578f0b8ae98631e03"],[152417,"main","a9d9cf9254c7b779721e74db2a787791173bf9aa9e6dbbe00b38e8767d29f1ca"],[152408,"main","a42fd5fb32b8472e73c5556923d929e5bccac3861b572751c1ea6811b35a0cc8"],[152404,"main","cd5318fa820c8af19fec9b49cf6eb11d4ae8cc91495a642855726ccc213f200b"],[152394,"main","6fb84f8eee15cf2737682589f6194b9ad86e394b7e0a0c067ce91f423110248d"],[152382,"main","34288f935a3be215e844ab4418ae6f570154d5e00a8d6795e54419aaf2030a41"],[152379,"main","70b42fd2aa81a01801e5e88aca6320307dc36314cd6c6a9b64c6159751d1cf1a"],[152377,"main","073c5475796d4e7d6c3303b8afcf69d84c6d90c8b8509555c5087742aaa405f9"],[152367,"main","8cdf0f610cfc6b9f64685d8f95f162e6f31648f8744da83cafbeb725ff51fa38"],[152344,"main","8fcd57d682db07d16f5115bef11a22f9a9966ca8ba225ee9ba45a15b6b670752"],[152336,"main","ecbcc49fff84ee4f65aabb7110f4f9cef17f6aa21942b691c2994856a9465e03"],[152332,"main","bf81b6f57d676cf7088e7591779ef3cd29dcd93d6692fec0587198128cec1958"],[152330,"main","78ec1d5e979483f91237f7dd618a8c0b035ddf9af922513f59056d2b7b7de3b8"],[152328,"main","241d1f14558175a96be0aa4f54e62dac3b9be55b570f908bfa3516d5418edcaf"],[152308,"main","60520510b8954dd73d9b89d4b0c32976f2428c8845f69405bf6e33e9ea710a44"],[152299,"main","c98e96919e77845bbd311a3d32fdbcf3d7c62fac0a645cf3a54b51050f075ebb"],[152298,"main","296e9848c895e89c6b5f27d503386f5e8d7bcab88ee238679c6d951ffd63e162"],[152279,"main","1052677e86f6ac5a968c8cd4af663e6f29a3648a597824fcd4b2a95c0a4652c8"],[152276,"main","efd817169c453d072b5561810bc949020b61d018859243e2960b12e677974fd6"],[152259,"main","f2febfc6c742310174e4e2f7555779246c25a77c0bf54d5f785436ede8d2655e"],[152245,"main","9e84eed16072bd7695fe611c7e3ab1bf228b8a148a605b8ead87edc3f60a003a"],[152225,"main","7e60cc9395c854ddc362e65f4a2862619b3430228a38962e27537c22317cdb93"],[152204,"main","52c7355c6149f8d0a2f336d7913bf74e7a4d271e25e6d4f7e3e5d97c3b69d444"],[152197,"main","f144353e9782a962e7a86f19e93d97a4098f5bcc05912592c68ab4e45d57b6bb"],[152193,"main","cbbc7dd840d0b835712ed048ce4f33d6e990589460737ad2ac25b5c744ca2b54"],[152190,"main","14a0894663c21bd2993dbdfb2a2558044589cdb767d7f108bf4a2de15293edc0"],[152173,"main","ccba3bf0ca2257bc126d930a18d18eac0d085b50cc04ea9b55f11b54326efe14"],[152171,"main","dace3f15cfd4071212c79f1f0f649ab496fae8ec15b1d7808701f9284f8e2e05"],[152165,"main","86d76bd97805612884f87a9a947d8b037cccb10fe4de904e3887c76e51d9c941"],[152156,"main","f93012a304391c86205707074cbb4f91ae1539390c9755f8087c1f87aa287804"],[152144,"main","9c6bbafdfd0d009d2a40f15ae44a331798b80870d7563a96835c0fa6f97deb3f"],[152134,"main","4c74511ff5033ad8d7a801d33d900ceeccc116fa4c2d8902b2bc17555f229ca8"],[152124,"main","048b8af9a5118b2247ca11cabe4a653c0b21aa762bc20161fc0473094df861d0"],[152084,"main","85e98b1fc6f0ac53e052ee6589193668b477fe0757df32a46bb3a4f7821e7c55"],[152082,"main","2204dcdb7fece9954339a132e4e3e3f19d4ed28e047f06699dca811fe49c80f5"],[152067,"main","567ec57766bd4e812939a956050c7a07c6a187e73c15333e8016e8aa2e09d03f"],[152066,"empty","bba316184c468ff86ae9c827f9f90fe179712c21ee7e099622ee70017c6f4520"],[152025,"main","a5f442b4274672cc41aa9ee998fd439f2a8786bef8cd6d55162cc70988400198"],[152024,"main","4c0c84a398c8e53be0db98b76167f4c88d191fb8fb6712e0235f4427ac4a958e"],[152012,"main","c9abefe93cd127e8c6dd09734b86bfbfd4a7625b7e77bf8c36507bbd8d4d4610"],[152007,"main","eebcd1369f6beaa16b03e781dc272542a09cedcfac5d2048d1a44dc8cf544998"],[152005,"main","1b19ce4011667781a28183b764180e20d29eb6ff61100a735fa31207320b1d15"],[151998,"main","6e07abcee3ee6a918f75b438d276abb47c71c05fc173f6149f6151c171198640"],[151983,"main","8401153ac204f6d3e1e67b2efdd05cc8349ed26d97933ce2231c0edade5157c3"],[151980,"main","b414b931fc98e19ae4f40d15ca49b27d4b350220cf04ab693652a6999018df92"],[151979,"main","20b059dde62764e69d7254f5e3a7f14fe7b51e8898e0d1482a27b45431d81f2d"],[151976,"main","d1986e3c1b455e267724d1d64970ab27db6b91eedff22d6b51497d3f50685efd"],[151905,"main","35b8da18d7b5b646c173d27112d064059ddc096569059f36aa4a5025dbacace9"],[151884,"main","6eeb44a5fb8860806ca24b11df6406db20a691c6a6074a1501f82dc5e899b133"],[151879,"main","cd0303256453815c58217428163bf9ffc831ae0d106db83e60a4ca75f8ed1a67"],[151855,"main","b8eddc87592f9cd59c609ff2b181c388caa89d607bd0de20afe3913d783e2ed7"],[151844,"main","d20f95b6866fe03dbf62fdfd27c9aee54bdebe78385e3591c6f17e5de621cf0b"],[151830,"main","130e14b69d1e114250f5b6aa773b29d63c0ae113c71b3c411cf7cb72cc4b77bb"],[151807,"main","ef468d5148399b3f41f599e49dbdb90eea89bf208b4dcfc59f7bef2c983b8640"],[151796,"main","ebd0e4e7aa4244bd12ee201ac8ebf82368b86b11ea1f1372b14bf1df4c0d7c37"],[151789,"main","6b182f2c8540c156d972d2a568e43f6b0b342c58c8ec2fc12ea9fa24d9314d54"],[151783,"empty","c3db63558ce932a425d15520290e72d8bd088dcbec34b810b972243454019c1e"],[151773,"main","8b503372026b6c63fc92dfef4864e284a771e1f3abc22c2a96af08e0398df8cc"],[151758,"main","da5be9c1491a5916e02302284abe52f043b02377b231cab7e9296dae8e648a52"],[151753,"main","ba6e2e9dae5558b88fc869c465eff32fa73e10d1cbbe43e098c5e2cd3efe1477"],[151752,"main","994622433651061e1b98e8c7eaa5f75aff6c77bc472cdb5a011ac323f2273096"],[151748,"main","fe76910cc9a0d8172dc27641cdf9e34cd098cf419428107cc71f104976bb9aac"],[151744,"main","f87d5d7cb44f47d33139d56a25917bd2aa07bf663efcaadaa754a22b85f73d51"],[151735,"main","57cfeee671db5871a2ad6a6e7cf57220b5619f46320ffafe3d067d34dd373a45"],[151733,"main","c30bc84a8a83c89538dca98d9dcfaf05d022b7ad53f991bb8ee063ca90244bb7"],[151730,"empty","b95146daea3cf8889b50f11e694e5860bd439469b4110b328eeafd249b5cf018"],[151728,"main","b3c1cba57b4a1da73b521a2faef3fa6f7437801b83d0512ebda43b3c81ed7fc4"],[151721,"main","ce9ad22b1ae974745e8896d977208a48c8b72cc47fdd7b9caa72dd3a71448913"],[151711,"main","afc0bbf3b00193e199c2813686c5ceac72b287e3ecf1413c51c772c01d2b2404"],[151687,"main","f15f70f8df095e69a2ac562f3076906c5d02f492ba4cecd641361717c9c11b1e"],[151684,"main","30f747a99b90e4a9e344b06fdb993321bcc92f8d799e4f4f8c52cd27eacee7bb"],[151683,"main","7381cf1983e137bd924c508ca2ddfcc969dc8a56241ff365ea7d6f6c75f5853e"],[151679,"main","082d7f8f86e1a2101cec0a4110390fb10442d995ae1075737591ff00339d130b"],[151678,"main","ef2925515402f6aa3c4ae209aa1ca48c26393d8b29dac3f329fba3306f8400b7"],[151675,"main","6ae28cf39a9b199983e616994ad9ac955247737232a3fe79c01233feda6e8439"],[151671,"main","d80209628c164f81ebcf5a14c68044049b1d1b0ae3ce310f9c76d8992ac01c52"],[151669,"main","c551a1c8039a7f669eb7c11261998cfa411d2aa6856c959aa647b37baeba116c"],[151614,"main","cdad41a1a6759c2d038d211a1a6cb6d8ddd0e776d6d7b3df82667dc94b1c9558"],[151608,"main","2dc6de29980d8ee443a9a230062e966f183c55637ce1d945b536b3bf8770830a"],[151576,"main","cf724b82dbbd8c9626fb4c3239c1ffcfffa637b2f7ec8c994c541097ebb200d9"],[151567,"main","44ae2d99f36453ca3f80a866d1068759cbfaf5dc3c734ba24baf37c7e84c1a24"],[151547,"main","e53f0321fd4bbd41ad079c7c09578635ba983ad8c74bdf4bbf00577c9d1f7dd2"],[151532,"main","512598c983ee2691f53abc8e7158130296f32739d178aed09cc8daf4496a2b43"],[151494,"main","ed73594891da77baa25b3e931a81e84ef4a22f933906602b92ea957b721408d6"],[151489,"main","48d817f12c6ee045de417219b84b54f308081cc75791a685ba1a33ce9aa30c73"],[151479,"main","b20a885856a5de7e2708d692d29f46a949dfae1630a8d227b0ec6d88ae4675ac"],[151464,"main","82cb5d3a6aeba390ff99336f3e308b2b4806691fc83f6d5d7a3b5f87bff98255"],[151457,"main","e721776eece345a9625374e9a0e75c94700f6a6d802679704211f500dd06c457"],[151454,"main","d6a39689e6144c4eca4660640d2921fb1775f255a0e9c384f4d81cfaeaf52e43"],[151453,"main","b24eea9ec38aa91d670829d8179730491555d0ccb3ada22503181383a926a96c"],[151444,"main","d8aff195beac31afa44f0a1bb6728f1c9f124cf25ac3422b39a893394668af24"],[151417,"main","d38b0c87261fe30296a5afba51e3d65cd71a92f1b4f59e5ddcfafa6dcc902fbd"],[151408,"main","43b2d54e9492f7d1d9b43e715b25f1d2b6134522d21deb5750668e93e9921d73"],[151393,"main","bbd52512ca643a7e8bc377cc132847de543a693be2adcf0145d0ccd79d3eb52c"],[151376,"main","26ce35a3c60c3bfb08d74795be54683cd2e572bdf87bac2ecca915612a729f41"],[151372,"main","aea0a7f205ae28fa31af3710ea942e945e2408677b87a42d525781a1906ebeaf"],[151366,"main","ff1c6ae4aa40690d55d5dc4798abeac3706568e44864c51d736d2c59f06e9911"],[151362,"main","5d2bce5f664c59c846fff1b95d82338859031445d66671f3acb1341445db58bb"],[151345,"main","b47b6d4d7d6774d2c7a874621b1bca17aefdcc8e3e18d4467940986959d59924"],[151308,"main","2b635580e55324d195e950214e6259713d1939f8a396c0d9eec06eff6fd0b901"],[151286,"main","5a9698a49c9b3f0bc31ac02db89d85bca311d9f348419835e9cbf157f5fdd470"],[151283,"main","be3ea07b8228c88be22d36f81138d064a5a64f033fdc9245e29bca8b516af0dd"],[151261,"main","ba164fab2e1ad77bd553a4541e4fe69ce6ce0c6e438c4360b54148f1d4d01cb8"],[151245,"main","0fbee67d598246bb1ef168c44fd7be9f05334f425d2afb729f9abd6aa63310d3"],[151240,"main","c3f38f25c6fe27b0044e9965f051bfb4d0de77c6009ef8f9214bedcc590dea86"],[151224,"main","a2626a90fbc7eb1df3323a08e60e1d35f0109d8cf5af2df1524a35a05ae6cdf9"],[151221,"main","333a763b39ab5ed6d0f7868f01bc7568742da21fe4b24aed405ed6b07d3c6dfc"],[151216,"main","dad4e455dec539c4522f306486afb3c6b8d8136b5514843f269c78153141ae45"],[151192,"main","88a117775a7be4acb2dd0ae52f490b4ae0cd78da7b7e6c261a4451aa43355e38"],[151185,"main","3469bed0dc01ff3016af95ca02f80d9bb0dcc2e0e8e930f5df10c5c10d185058"],[151167,"main","5e1748201349525e9ff1ef545e4f2b6cf2ecdf0076cedff525d3fe15d67d5251"],[151165,"main","3d5834228887cabfb6bdde9a17d8942cfcccde43d883de376c7808b798023130"],[151158,"main","2e7cf75b934a8efc7d03ebeb3868682c03c36b6eee2eb8470a3b816b27731a32"],[151151,"main","788752e55cf5dc36107a517ca2cf74a02e0726653d4ca99104449412deef0647"],[151127,"main","57162adbfa6412a0aadb4104b432f947a5017ccdd0ee7cabecb49cde73461998"],[151118,"main","ad95b6204e5b878416caa2429d5668ef3362c1b359361dcfb57455edd43ccc45"],[151111,"main","61978593e58ad25fe5f409853773fa3f5929950e9cfca5bfab5aa0a066b616fa"],[151110,"main","6f7ff529ccdec31f8e4a06975fa394cb3839cc952ba7fb5fca99aaee3f6d3927"],[151074,"main","7ee3c789c418824957fd032bc3ab9d3b0b6a616f8541ed64cc385c6742e964ad"],[151055,"main","0dd3c6d478336fda770ff71774bd165fa07efec775f8f4f00fe9f28d53417f43"],[151036,"main","c46bd7a9d0745195399495fa68d2d63694a5289016b26949b7b55f2372b5577e"],[151028,"main","63ca10c85d4c25a501cba7fea77c101fb6d3dfbff97a95d5973926e978d36b70"],[151008,"main","f235446e99c614064ba7990e4f677e05495456581f3c471b4765fc5ee6e92bc8"],[151004,"main","4e0e5c17f75e9028452f533ebbe9b4b9ad0b6aff69ea104fea9ddfa09cf0c1e9"],[151003,"main","878036cf8c102729ea7d449bc8d93ac8cdc3094adf5bc6cfa91d7f94aca6dc29"],[150996,"main","f850971d3506aeb7359aa6bfca3b256d15d72b6029cfd91434f656589e0f3f47"],[150989,"empty","c43aed161e9116e189984b0aabb6274853f3a5c465e4a8e8a067c0c2ffb8ac7e"],[150893,"main","6d59bb076cfbad45679f1d873a1fdbfaadf38ac084ea27c4af0af3ad9096ac52"],[150886,"main","a1a326ba73220a9e9b338cf1c7da6bff5d21e918852a7b359aa936e6978446ca"],[150871,"main","cb7e5260d81e0bc3ac70eabe074cadb550c5ead81ee09fc7e8914c1ba6a7d893"],[150859,"main","51aae86742183860056994dc8b836ce52faf1e8bdfc300d27c22d04f1db658ce"],[150846,"main","c1b986211a4f27c519371bb7998e85c425baf1538d9d244a141e87e2393b08d5"],[150769,"main","7b7159c4de01e00d446403e4cf2ffd4808c50016a470a7b2f0a30fb370aa6d1f"],[150760,"main","447795780422aa144f1719c7a91a62e1b3971c01aa0db075ac1ce9523afb1289"],[150752,"main","c8d099588436458c9260355b447338a563a17a1ab7d9df254f7a534495cd1ccb"],[150717,"main","c251ef8ac65095ea68185bf406c5897bfe9c00f71e9c5212490f4b5b6732178d"],[150712,"main","380d5027d0d8509016455d222cbc15000db76afbe18569f9f6baa33d643ea7a9"],[150687,"main","3ed27649783ff7e8c410e424930691a9f1bf1304dd4a3934a232c48cc710e011"],[150682,"main","c78813a0a7f468bb18892d705d6d17281176d4993ca99d79eb7bf9be753d8741"],[150668,"main","18dff35e07ed7ea59ce4e34558803c6898ccf500c4de3d3aad55ac579b127333"],[150655,"main","93d1361d9a46676294927e01eea9dd8a8b5b7543b2a83620e9fe481179dbfd77"],[150623,"main","b2474f834492d58c23c6032abea57e5f1447446ee7efd98c26061b4660ab7f77"],[150618,"main","a64656cba2c26badec22c35867518160e4f8b47dff79f4d4881e220b484e2730"],[150602,"main","3ee96d8608df5a2099a80cc0e5be8e594cdeef37c7c7c9d83e8854deb0bbaa11"],[150570,"main","c83279064fdcd18d2b6b88d020dfba0da3b40684eca0a411806b461976652f3c"],[150519,"main","9d2cea1f6e14bda85513772a19d2501d127d57c2ca6eee1347823a6dc0b69bf7"],[150514,"empty","d3f741cc9a64582d15efc14ca84b7560e8805ac718ed3efa29a6536378cf9c4a"],[150489,"main","998c9488ab27364ef77201f3365c19352ac00d159103c36e1ca4830bf1dbaff6"],[150322,"main","bbe185dbdc85b8396e42a59a14da4c31277a9a43a047ab9d89848b31b0ed869b"],[150311,"main","c62fee32ce2962a5f859676c5dc33224ac3fd4c62697bd27be0ff294e851322f"],[150304,"empty","9580db9d37cdae1e5d2bb0195e67037d56765cb18e63ad4309473f66f481df49"],[150275,"main","44605d2068063660b4b1df2e78a84f38c431525c3999ee556177d19b3fcf910f"],[150259,"main","52986a6514940b2c19a762d649cc3079dee6a41196d37877f3d403c06b9d5592"],[150185,"empty","16996c17aaf3881b4fb1fa212b249db906bd933f1e549621c8dcc86157fa5ff7"],[150068,"main","9deef72054052eee72a806bfdd89a404c3492df965bbef409e211c74e01f62b2"],[150039,"main","90fb8f6c6817e84406b70d0c3d56fd68dcec6a3fa75994668a87dac652a800bc"],[150000,"main","f0647498bb67fe4580e0f04619da1172b63b8475b72f1d47310899baf37957dd"],[149950,"main","e5536bfa5f7a68148fe6496477fa39b0f5c4c21ecb638ce914f2da77b9d818af"],[149898,"main","db99974fc0c9007c6aa3e7b674bff00fadfee2cc7a98a36388af937356452152"],[149879,"main","0d64dd18c0b7fb692a162dfc53ec3dba46e3d313196b8a7c197f1cef4fafee77"],[149832,"main","cc530887f4d67ee4d5ef7c4d2ecde25953c81edcb5f46869fb987f066cd13f0c"],[149822,"main","bde201aca5a3943c0bc7211cfd33b06ea19d4afec55579879f96d0dfec1027ed"],[149799,"main","2735397844090326472aaaa6032806fd34b610c6ca7be700a687f6eda0a9e602"],[149701,"main","a3d102ef4511be5c89abda9684c6e146bb7240afccee44198275534b49ae079a"],[149673,"main","3908ea4c2b94475595b90a08b02b34d09d5d37a184c2b82c09c8dd6016ae1cdb"],[149612,"main","1104210dbf569e847303f1b609804f348c1ba069c6ca9b56c3ec6f562a831e02"],[149545,"main","2d610c335f1ac6db1a32db8c577c3a9674fa88c397c72adc184ad614611b6469"],[149486,"main","689b378af96b7f294c1ec5409eea6250e93d2f525fcad2f1859a8cd92e0fff42"],[149443,"main","9d217576688827692919b781d5c3b2e493b04034e3fd311b21bd2617b36e83b6"],[149414,"main","16210239d6cb1d63d947820f496bb3558fb798feae35512cd14c54e6239d4997"],[149408,"main","08444808a23cceabb40c25920ce6b33663d1618ebd60e4df3d160c3857dadfc9"],[149327,"main","d5ceb366159a35e8cf708599fa701898bdeb3265fcf82bb6108feb0e87875308"],[149216,"main","c907514a76e6585c9cc1c7b01f1b1c83d29f430595e3a7cf9d85847f78665ff5"],[149140,"main","dd965da1767e244ec5782a105fe6c47348b309f07fbbc3fa6cf33906dae2d18e"],[149123,"main","16dc35d469ad3f726ec72aa221b9f005165933c02b70e53b05b757fc54d8b5d1"],[149090,"main","70df5eb17c9fb306b1e7851120f1721434b65840d1a659678e6b8b3eff7558e0"],[149071,"main","cfc731e0cc7a68304d4cd424d16867e28092206ed8828f1c5276c94bb125db0d"],[148928,"main","c20fdd476b5b0c555adbc99ae4bcc44ee28de92d1f877fe118d24029b06978bc"],[148885,"main","bb5de63dd2905f7bd13cc5039ffdeba33a7ed83a7f9cd8c808c2527d3ca2f8d0"],[148823,"main","2189502afc8eb834b90ca01a20e79ecac641f7e4f26fcce5d03a5c32d5c86732"],[148766,"main","eabfbd4b543e6b1c0bd4c3ff88a3fc9d0ebce256c906bbd8e77e2f830fcc92ce"],[148662,"main","7ffb5432b525bc0fe98b6a9f268791fc7b3d500af13235fbc067fa485efff0d1"],[148650,"main","0d19fdf371ec522dc47007c05772f1d8ac8ca40787613b1aa59f07246f4bc441"],[148597,"main","f89fc397c1a4661db31f0e555c6956a2e4214a3d9780e5f1898aaa8aab6c4062"],[148579,"main","6f88afe3c549175953461e8464822c9b6f04db8f6a6f567ecbdfbc51bafbfec2"],[148519,"main","d5759d87280c1c50d1c893197d2f459ce46ec4764e84cbf643c68f6640f7f437"],[148504,"main","cafeff682bc640ee547b6319e237d169384e6bd1fac21bd0a0e444655a7259d0"],[148487,"main","51e8d2497c742329eb80b2302599ff512a3b71721551b310d14d24f32433d5ed"],[148458,"main","86993571c162fe41d79a852daae57fca0c780ad88c79390470285ef4ba4e7b2b"],[148455,"main","fb0c2d3a1462c219762c554177a6aa989a4b4a097bab33e151558f46d461a0c8"],[148446,"main","f7b1781acc2db2f92ab70c6f5d6931c827063dda06d321118ba48206a831efb4"],[148403,"empty","d7aff8fb10d0cefd91c8ba2681d10815f7165b314a02bda071e45c9d5cef4f57"],[148391,"main","fd8dedba87454398d7ce219741edec92801fe394b4a3af2bde0f3ad3adf70bc5"],[148383,"empty","ca24f60d875b78742bf2789a46d984e6c72cd3f34eb7f9828984173b4539a2db"],[148370,"main","9c6f58b8927e4775bf676f487ae183de58b8cd46a6570c987fb545bd5a7a702e"],[148244,"main","a019d878fdbcb378733fab53f17deff5a37deae63155cd7088d0336505c2a467"],[148228,"main","34e79d09fb3891d284bc7bfee969f509438000c052f85109b7e8b052f21eb5b2"],[148181,"main","e6296f98563aeb74350956865451e63bf03b238ba198605222aca326e63a4467"],[148167,"main","b1f0b5d4c113050d48bb2d1fc5af083e1323af5c464b3f7bc2c8ecb409f3048e"],[148162,"main","60c2c78f395ca9de80822db9ffc5ffc66e2e53576d11c8643bb53710d859715d"],[148152,"main","ab6ab20e8d5b4549fd0bfa06eabd58656efbc178fb4eb34f0d0213fa576ebdcb"],[148149,"main","3df34f366636b7c613f519e099c1ec89eeb207e48fe347dce5948ec18a64f241"],[148128,"empty","6f9bdc79aadb103bbd68e66242142375f8a0b2808cf1695811d7c3a80cd00056"],[148118,"main","96513e32178327ac937a89aa9082d21f7df8db701d85574b511d729d6a0a6005"],[148067,"main","4ab73080015e6be5af90051171f2905223151105b55055dae2a68be7b57f9c81"],[148046,"main","bd4b85f4793349cec9d990ba5f1fd92528f499a11fd3801309d1093631ecb5f2"],[148044,"main","68e3e2553e744fabcf210d86c44105e0ffd22ada2345639fc5db26774f2ea507"],[148024,"main","37e15764ece063cecf05603fc1ecc914fc0549e47f000ee91fcf82ee81585bc8"],[148013,"main","18e3fb68cb2fa7213ba774a7e8aa48d5f816da558553926a1a3a4999dc6bd147"],[147957,"main","96e09ac1643128c1e9e80ce14c79a0c35c37815f2122bdf93fd2ff6cf240b718"],[147850,"main","bbb3bb286a91e1edf5ba937a198d2f603616efa15a97828ab530b7ac7cad275d"],[147812,"main","f57e2c8788562b1ccfff680f0aa0145e32d2f7273f12c43a53a57e88ce44d0cb"],[147788,"main","a9405e5fbe9ab035a73110fee49ac7470b67dbb409e99ad8f73a7a5afb670664"],[147751,"main","3e5f85d06690c75b468d1d77991c121155cd5a17bd375b59005757872850d64b"],[147739,"main","ea0ccffc49e5d0b17dc0b3f5260953c6437492af6fd98b63a0821df6cb0b1dc7"],[147616,"main","9ab0ad22696d700bcc868224830a2cea2ccae28e0aef0f7e1d81defc75334842"],[147414,"main","8c5c957e83e53616510ab77e916088866ba22bfe6f1077034763ae356f5a9d61"],[147342,"main","bccb741ce1fdcb4eb8280ef943c9c0258bc675c090ae0aa7b3a04fba4fe1ba76"],[147272,"main","f01208c34cef828d7f0f9376be5f8b615da895ac336076e19a66cba96004e48a"],[147048,"main","80d81cb18bb70bb1c2c8bced52de4b999128ed5af73ec5effbfbb3ec8e9d0a03"],[146516,"main","10369510ae4060591b7ca5b72675de02b7c4a064ddf40667214d09c70ce02193"],[146448,"main","80ed88f5ca85a4ee7fac0f1b512c863e80ad73b3d003d8a790d37b2a61f29292"],[146264,"main","32420254240a95efe668c95fafb3ec9594982bb264df903c0015062c6c85ff3e"],[146119,"main","acdaf2525eec315f81f82be4f5980440187b8a6dc6bdc04278d49539a20cfc67"],[146083,"main","1a8bfd1a4ac34ca08d95266af30203b889ef6617948d149bc1914e43e12ae96f"],[146054,"main","96d4c0cb6c208b8a50311c0553f30a9023550e9cbdaeadaa691e0f0d37477e60"],[145886,"main","3e2eaed188cf86b839337f1b83ba81b772fea5f625272573ba303750d9066690"],[145642,"main","9e9670c96bc9d672c758b105fa52729305b720071be6c636f0cb1f2504f5e674"],[145512,"main","bead10209d761443305b72a26bd40ef010e92b6c80430c4f8b6011ab6b2fce09"],[145374,"main","562717ccc823ad86b6ba26e524bd6fd729fdb979894e09ebd548cadb9ec7e5b3"],[145345,"main","d72fe79494851828214f8f2ad938f5a7484cea70e8d84ed084aed5eda6f60786"],[145217,"main","cb5bb3c8ebd3504fc16b498487d5797ffc4ba0642db16859af3b0748ed3fbccc"],[145125,"main","9719c321baf4e51977b8f70a28ed37e4811f7d3bca4d2ccacfd1b01697fd79a6"],[144882,"main","b5f7c8de184805b253f156338bbeb920311f1f4ed4ad66bdf75601278f439c04"],[144352,"main","91516715118434ed0e1b024bca5e0746e9065e24fe6136acb381a981a127a85a"],[144306,"main","52c17477cd2e6684ee3e1381d2e303959dff73b60bf404607dbcbae143e748e6"],[144253,"main","a259eb7e1f44ca2d6b0a3694016db89a4addbd564f01ba6374d9710016980e3c"],[144193,"main","c817b79c2d563090cbf4bbc60a90e2dc0d3b89ad056744e9691b53dbd7f2d6cf"],[143977,"main","236a990ad1765db259ed56f6f85414e78e1a1b23d35358ea066513105862aa15"],[143962,"main","ae7c7fd0b5317357efea40dbb0853ab232b17d5c5383a1a7c8e35972e694994e"],[143902,"main","ab5fb59eff0446de5ff07e418254152cf5dd9a5f523f3bce77926959c425a0a2"],[143696,"main","8541418680f0ca4bb8bbecb9b10fe43f4fd215f45a56ba204d920148712909c4"],[143656,"main","6114b2f5d0d982dc0bcc571f90dff2ee769ba8553ace4ca15948875fc54f921a"],[143547,"main","2a1c5dac63132b12eab970eee84e6388c35b9775d676077ad4e95ce2d53c75d6"],[143453,"main","37b390c980064a7b36d694765b48e63fdb7b360fef32d3122161ea0cb583ba17"],[143401,"main","e157d8db2504789b14e740e34d5cbbe60a76e6a4820e445a330eda0c4f5eca49"],[143377,"main","544a6b0383402c2592e79773a8b26624a45b1f94710f0e7201641265ab866346"],[143362,"main","1857b8b8e28f74d0ff6fd7ad7c7378bb49f55d8f80d5cfe379ea645aeba4d1d0"],[143307,"main","0d7b5c3e85bca5242b8d4dd12f8f26822996d17454a81f3d3ea39ef3b140d1b6"],[143288,"main","af7a8bd31677f08560a9ed3b071c84626432ce7ff6af3b3e6add3b542f72c835"],[143136,"main","0dfc7f4d607c8330da714bf74649d54918b90f5cbb8a8f383b874746df5cb157"],[143092,"main","ac9da0e739b8cc726c90f4ca6f9d88b5780e8d2b4063cd3b4663c13f71cfd7dc"],[143029,"main","776406c1b7a4ad03a8dd9326ea178b90af79d211e44e83f5a22c512b4565c8c6"],[142997,"main","c47a7a204ce2b06d1185514bd517b013799c5d2823a5d1869ca5fe65e90acfb6"],[142987,"empty","f32254f9f9eac9e304110282d2542ce9ffaee2e3193f53a134bd8390d6d86db0"],[142981,"main","9c12901d0e53c15d88e832b8107e0990fb175a6f78b03a399c258aa24e1cc2d3"],[142910,"main","36c434f9d9eb6a2cbf1adc8510ef72ff591fc5b0e10f150ca1a7cf0d3461e21e"],[142827,"main","a119a0b61186e8acc473b0d448a4a75e656b69530d7bfdd4100ac9fc804cb286"],[142820,"main","61deccd5182a2f8b4ec029845b3c609f7fa9bdda939fdd79dc33298f561dddeb"],[142811,"main","5374bbd693118cba2ac5f164a58c644ac7d99400c6a0c2b22df7ab02a569da98"],[142761,"main","6901a51109b1e54b6483d3020bd0ef1d73cb2787cfac89a73a1988c047a760f5"],[142760,"main","afc6c0128b0b1735c3f518597bbfb842f3befde6175e247a7c58fd024ee176a5"],[142670,"main","00c45229446aea0be67d3e616fbd6b9467cb0cc569bde6e883f15de44e57e2b7"],[142644,"main","1d2d9106c520ebc4d192e43b1448d7e68a932398b82b68f2bdc80fc0473f8bb9"],[142543,"main","230a216a7bcb9127b05570610c260cec4b59335c7b856abc4a3ca4395f02143d"],[142511,"main","bcb783b1c728a44a324eec6912e0494790c94a67b0fd81171abbcce1bf64086e"],[142458,"main","7a3f686d473c6b5898ed24b5d65c6eaaa9800fda7acd776c72fa54d3323a7241"],[142438,"main","98d1057ac96b83eecd2e9e53bde4df42ae2b3d6c057e4431c6e6945b89c997f6"],[142218,"main","56cf0fe5ef005dd8851355e3fbe287b228e0b5acbe06cebd79efba00c76c4fd0"],[142203,"main","870ddee748123ffabe0b51d8d34ae943d504188a364cd2d03ef88eea40914ce4"],[142197,"main","c3e3aa5021fab3d422e9a6c874cf0d5e39deba41460c576d89fc9499fadf6383"],[142193,"main","cf9da4497e491aaf033312c0480f659fd67b04aeaf67ae38072c0299fb0b7c8d"],[142190,"main","8ff821f75b48222d4921dd850027f3a8eeb1da6e46915e8623235832297ef2e8"],[142163,"main","f146a756961a142952eb5e084a9d74b17eeb0beaa051838aac4c451b217ca585"],[142078,"main","b76af97ee6ccc4d583a0d151e57fda081c292eb9cca0c8606e4db08f1041470b"],[142059,"main","565a6fa62da48b7789c3197fc1e389b943c369a16d0b4f9978d32bd14759da48"],[141995,"main","81fbcf7666429cb730fe55f50e98abaa9c2cb9fd553a1a899df0b94b600567b5"],[141921,"main","138010f47e83b539fe5f011588a165f45b7b312d0ee0666c2e5941e441ace2a1"],[141899,"main","012705abd40a828310d15d5719d8a16bf2625fb28bbbea5e6d48afd2ce3f7510"],[141868,"main","ebd78ee37047b45f51ce847b9428e2fa7dee3e2293f6ef458b3f6faf706a8628"],[141842,"main","51647cedc969ba39e1dc7364fe626237d42cae6f9da5f23619b8854246280a56"],[141837,"main","458575dadeac18a3f7b4d3efc4d883ae25f5716a07185ee98d3a6292b2f0cdb6"],[141750,"main","bb3ae2e26c1ad15ac4fdfbc665efa0ab103f083f777e1649dc6d9294ee12a9f1"],[141668,"main","58aabe9cba67a3d2148121f8dcec7961f426e8d85b374c89ebe82cea6f8c833a"],[141615,"main","06480d221342c0ed56fa032574449fd76ac13ab7d57b00e177d405559056cf58"],[141288,"main","ecd3a93daf9ca7f89acbff077cf3173fe5fcc6e3e9a6686c4a25a483e3b5df52"],[141213,"main","7189c7f945c7875917a7c061b9ed349b71a008959f98efe287e01d38b689b5cb"],[141163,"main","02411d66c1b344f22d20620b312cfbe1648f3b14e375dfb714d3f99383c5e733"],[141103,"main","665d5b56006131a27cd12c35776c8a08954c72e49b49c502c7a387a66af1534c"],[141039,"main","1d88022295923ea74cb776a3d23a8852a15129a5e64eeeb274b19a21dec1199d"],[141008,"main","48e6565935553663e699daec4a5564c1381a8d04d7ccb45eac55c1b951c8c023"],[140944,"main","831e9f8c82d98018e3df35534e163d77e3a0fd0def49ce64c43a05b1db0b9053"],[140935,"main","6390e984d2686b14e433d927eb96f340a51b6a66b015cb349355e2ecedc0272b"],[140622,"main","7d60c6b5bb7bffd2e8108e4567b85c43691037f647f8cd221cb65937481786c6"],[140597,"main","608e1833f9b605af2d21ea2c2e02b82c03918f0c2f9106675e239cbadda12f2c"],[140548,"main","b8a4fd3c7dd5187f96aeb170e3feb7b93bf7cb6b0afd9b704275848ca453073b"],[140487,"main","8f497f6f912e6fcc40e3be51fe4761875fec58b1d59cbb39d08e5ac86cc0563a"],[140475,"main","2d1059d57fbd856cafe9f192ccfb9a8345444006dc321c5907259681ceeb1cb2"],[140398,"main","f4fa58fba6b4375ac10ba96689294d1e5844b88fc49e8224789d1f93745ee443"],[140246,"main","583a3b74212ed67200a970775842dbb3d948936ec7b8d4d015d99f91521c66d1"],[140108,"main","2d6af126117e60e409a1c21aa480819e431762740d32cc9aa2b0585ce5715f53"],[139741,"main","317e10e4beb26c045d5fb93e946514d5a18073d8c4057f6e2cb412a8a38a60d9"],[139431,"main","dacb8a3c574cff25874c08a0aef249eae82574a1583a95e5672166b054f8bd06"],[139334,"main","c2dbd6b373fe0b11b31b8d45b66a29e639e83cdd3e589994534efafd73177d6b"],[139321,"main","2796b62f23e7dd7f5a04b59f1b7e9a41da50ac5ce798ed78cf05dab72e55156d"],[139297,"main","afc9eaff82c93cca02b29516e71880c20aa6e6e73bfd082041cc6c46287a7e52"],[139269,"main","970111b9e45678af6954c8ebd50a912f29bdaf57a2161227016fbdfd2f033461"],[139161,"main","b8f90b8670d81fc3d982e02fd10b1afd70c5ac47bd1a3f8bbcc5f3bb2b99a436"],[139155,"main","aec5ebc27fa216e94bb10935273887a969739e755b7608a6f83df8fab213d4d9"],[139075,"main","7831eba275967756b9e7a647f51017673b7cf9e95ee29b338f520c2460ee2099"],[139068,"main","b30acad42faa94f4d59ac83e7a5f4c413f74a31cf25831bd8c73c56226aeb12e"],[139040,"main","fb10341a0bcd7ee0a739e3a3450e6cc5db189e9594cee8893b49119a4e9e365d"],[139022,"main","a34fac3445b5f8157ec7fbaee2ccd48a8bcf45bce058fb794d246e7893065691"],[138997,"main","9f6400d18bd4d7f3efec1ba7496409648ba188cd22fcf4e531bb64804e1f48e0"],[138939,"main","e82dd0c7c22dddc91c60885492e424530cfd77bafa7461aedc38cbff6ccd6b5e"],[138787,"main","71f4ab350cfa022d8b190999fd4124397baeb62c2e67fec7e33dd96a3446e0a4"],[138761,"main","95bc2d324a0e47c74cbd5a06d790cdbc9868174f98ab798376f3e4e7b31ac780"],[138672,"main","1a36e6eaabaf98585350df5cfeb2c74124175396eeb3cead29cce3181eece338"],[138645,"main","8c41348128334aca02dfb9cb60c2b48baea0a18ba36fa62d7e1812601d0ba356"],[138368,"main","fc1ebd6585cef6ee6df4f852633c3ad9d8ce3dbe5418c867713bc6231b1c137f"],[138237,"main","9ab3da5d3656cb9fd59fa719eaaa40e08b498356cf43d3774e5b5c2d29d90fb5"],[138113,"main","0e7f7c81f29fb783a5e387056d0df0970d4515dac92a80fef959bc1f7a2a1ec9"],[138055,"main","65e1efb29153383e3a6f745e243e9b4dc5de26c0d556ca29a63a30a6a4c47f7b"],[137923,"empty","8309976e858ca5f7aa92c2c9fd8f64d01afec4a30a02b10fbf0b590d1ae9499b"],[137870,"main","e007c389503edda0bbb27bc28a4338176b4938281895ddd2a1de916600a1faac"],[137776,"main","dbafb53e05c9fa74f05ba64f5f075e0205278bfd128998cfa0f709d3610b77a3"],[137630,"main","cf1f0f32d143bbf21ecaface0388da3860dfbbd815a38fd02b928c6c76023004"],[137595,"main","6a0e5f0a052b29d7adf93492b31fe88c353ef887f3144a3cc2fefcc2c1c8d871"],[137400,"main","badf2865ba55288fea32ce9fcbb2148dc52306b6d6b5f4b34764abfa39733fad"],[137001,"main","87001f50f37ba7d025c0daca20a248d5fe51c131471d54499d3c0f8632c0d892"],[136833,"main","8b5cfe9360ccb9d3a2730779ade644498577ae4030a5dc2fd630ee2925e7624a"],[136813,"main","8f981372c3ecfe38b4b0be414626245f3f3886d353e41fd3c71ae108f27859b9"],[136626,"main","61de1a19ded3a0d00780a0bb23004c0ee8e4b02016db0948e2d4a2cc99efac05"],[136560,"main","c1d0d59c8224dd6f97510623cc6eeb6d0ae16a6a52075ca3fb852d4a6d1b1174"],[136477,"main","33ef3015e9bd09b1296d15e8c8092bde5893483d8f5d11bf9aca74ce0c4a2a53"],[136047,"main","3f34405f08a25130b320efaf787112001aaafed8c14867567874e8cf12376049"],[135880,"main","f1e0122994cd20a948a968a2c6423714b3c5db82f47c78de9c5d9af0a07878a7"],[135489,"main","3c4964941e7e60208fb4155b21becf5778eec02368d4f9eb9d413a2cb499ff3e"],[135392,"main","86a3f790a9d9a839d5b8ab25f6f332304458f9bc8fa341139a307effdb9ecd02"],[135384,"main","147e6a8f5f5b2ed99d08aca21362f080054e65828e8a84d9e9e960b83c2f599c"],[135356,"main","719e883d181f4c20ab3eab630f0ea0155b44875fb4250d9f58622e79656039e9"],[135327,"main","3d2239ce9c77aeb55e25ae9fa6530152211992ec268d1bd61deebf26fdca5fd3"],[135256,"main","6c025689bde9439a49bf56b37056a7f8a351331ca21a6a213c3a44680620f816"],[135008,"main","06e5f424d430e47828769dc411ec237cbab91931273db1821ffb9f1bbcfa7f90"],[134874,"main","f5dbd625a15256838bd300a04fa47f3bf5e32a608fa0e84cb1f591cc60eb7794"],[134859,"main","a02a03f5979f87ccebb6eeb20d7ea15be00bbaaf0881c8a3bff6c46be3ef86ad"],[134615,"main","39968e9e8839c78370ed6a2447fc2c95a25766503fa3099ab93361fc6e100835"],[134602,"main","f4f3cc2451c4d74da5c8c22801316e9a397493537463d56701d0a71d47dc8cdf"],[134527,"main","666bea2590dbb344d787336437b85d9812dee493d005c823044ed9466454a6e6"],[134505,"main","f663313f9c33f7992762d8d84e2d6cdcffdb2853213de007c31ad977e536b9c3"],[134455,"main","6353ef2ff9d557e632fb0ee9d58208ceff557ec6dec162315b3fb6e3f1c25b56"],[134438,"main","0a2a45dc05fddb52447d3a275126ae8f518c4c69cc8c4137a8e4fb76e43112e9"],[134396,"main","a930bf8e06973a935496d3a36771b4c6bcff5625effdcfbff77beb1955262edf"],[134349,"main","044fb775ed15372cb4cd13b69bada4bf7bab13eb7c846447e48f6cf0c7581f27"],[134339,"main","56bb469d8a9fad73be50d29c07b7e9978a76d8397b3659fece9b131f271aaf1d"],[134276,"main","d7646f71d39ef3aa2b6a128a45dfee742cfd13572b2d04b9e8552b62343f5675"],[134185,"main","f336426662315bed69104a6703757b9e87e4e78daa2e517d2178dbb88eb6e6bb"],[134157,"main","83632c413da67bfe7ede7f2703831a7aec4c03d48eed32b11e671cdb72ec6f4c"],[134047,"main","b348677ae137e6598d486b8d6c9fa46206e45f5791a605220eb45dbb79f5d80c"],[133929,"empty","d7dece5795b206c3601e4a05e785a31cba728fa9875e9c1015237cae378c5ab8"],[133889,"main","78204f953123a9e35b8841f5930fb0b1a2e295de5a299393793240f186df41c6"],[133876,"main","ea4abd2a16fdfbd8966e930f7693aa87e5653ec7821bfa85b87fa584aadc480b"],[133872,"main","8f05c845a254b4d64777f6fd77298907ad0fa58451941f328197869a2fcd0b2e"],[133851,"main","7708a7f36ead726145d7e43a2770858d290b8f2b2c235b3ab8a1db9e61727777"],[133838,"main","5d2d24582673d3b625aaabb32d5b369436d161f4fdd56bb0467fb7f626456727"],[133789,"main","54ef55bc6ab1fe0772e205da5954c5b3f851c4977088cbdcf48e7b075ef7540f"],[133779,"main","2a4c2127a15fd1d88144ac2f909f8d7afa9d62daf16b46c4456ddcfcf486f74f"],[133758,"main","51d150fc97976d23584c5a9c6d157a789809be0b9f9e85a1e303dca272907199"],[133668,"main","c9c113300b751cc9054d2a101e1abc5ff26eeff194d1bf1944cebdf1786a758a"],[133564,"main","b75d77ada43fc57001ead12b63b877c68b04b41e11fc4ff7e97806954e848191"],[133554,"main","deb697efcf04e1de68fe3b06378e5df573aaf2bee58a7a39e3f0ca29deaac3b0"],[133486,"main","bccb39d8ffe8a030f751674741a5cdc67c89f8a69147865d45484a6d957ebb0b"],[133479,"main","d801b6a21e8fcc7aeffc8be1be9bdade097d63a37d489771b0634f57fcb0848c"],[133472,"main","d50b33b2bfe13101bc282365d9d01d060c49f298af88dc1f2b41152549107cfc"],[133456,"main","01e1357a826d40056ad76c789c32c094e2d6dcbe8aea4357c6ad86774378c491"],[133410,"main","96952a7b7442a1d8146495446ab433a29a382e3fe94ddeed6efaa27cc08b1444"],[133408,"main","93ea0ddff887093ddfcf308298a9d559ea470c9912856ac8cd14aa1f20d75938"],[133381,"main","e48ce825570853c81e24251ad32fd761f3a99a294ca59adf152e97b3ec818f47"],[133329,"main","958a2e042b66aa0292fd46d360fe835952be10e91c33a08a643a7499cfff60d8"],[133315,"main","fb1cec391a6b4cd1d7bf97c55f28d36e89a8c701428212344a33af427e2fa9a7"],[133298,"main","55c1b7a561a1846081a427d5448d3feca35fa90ba7934b18ee2ce852ff33f3a6"],[133287,"main","7246a10f0e54f4c380372fcf2a32db6dc547650ab2d0341fb5f0068ff92be3c9"],[133188,"main","daa0f2c78a6bf1aa66ae0989b70b85fc499311439e113ee9d763fc44a83e6d4f"],[133146,"main","264001fb1cb8f0d48bffb8d2c10b94308c8f020816523e98b5abc1551ad126bd"],[133055,"main","d1d147f4bb005a818346cfff46cfd711a907cfe6ca3bd60cc07d21d564d9cb25"],[133050,"main","4fe2c7cb32c20cce3443b28ff2554dfc1bb246a14423f9786bec70a3b57dda6a"],[133042,"main","6e21d7e231f0fb5890aaf70e20c1ae4a47cab27305e6702d915af46db3e7c92d"],[132866,"main","6af258f680860d4381ece0808c3266e793934ed92e5e3db098015457ddd70231"],[132858,"main","a593240c0bac71011f560bc85f52bc42d6220698319df3b2ebe133b661f8f48a"],[132854,"main","aaf8fe1a853fb29b509de09f5b38b2e6eae3276f11ef25c94f116d72417065b6"],[132745,"main","3250389c29fe9da4743df29b01bf749bfa84bf3e341f29a20ade670703da9bde"],[132740,"main","73beef729a3db28f41d6257369fe78a79599a40732315aeb679a5db5d31fc930"],[132673,"main","9c21dbdc29104da6d51a6e2c90e6dcc65813913a4059de2eeeb61294e77465ab"],[132665,"main","5502cb5202b7b93d7a70eaa336266e84cf18f324d8d32c219d3148122d69436b"],[132562,"main","6f7a84a9deed130e050bb184b71a7eece826339dc1f1a065328451699450e5cf"],[132545,"main","3413d7b6c6b6e0172f40fffab8b93599bf7837bf511030a3c9170188c6ffcee3"],[132397,"main","1d2cb49013f3590a65d1e57fe6cff4387b642d855d5a0bef027c6e1891f80a63"],[132390,"main","e25d436b4f332267a647b7c3843ea79f9000dd72c12d3a8146b95b64c7719fe8"],[132316,"main","f1f49958ee486825e6b8aeefd32a915406abe210353b3e6ed4c69fa178179f8b"],[132292,"main","0527165c9f17b9cf9b65d0d96a5663ba50a70b351c5069e94be9d450dc88814c"],[132281,"main","26a27d6b2837d135fc9c5948674078385b7be03dc17fdd2efe3508cbc41d0bec"],[132234,"main","cb1072744f7007df34bc868f062ce53435393f99de01a420c615a5e8fd90b6e0"],[132189,"main","47bc8741191273c6f0d804f095ccfba22998c4f97df822663e2d54921ce43628"],[132051,"main","f43fa997f1ec3209790a10c1ebc83a540990091bd97383266c2a6b9cf7113d47"],[131965,"main","81beea5e609de757af438e7b023ab77df7c47d6dccc26cc1e136b4a086e69718"],[131912,"main","965ecf68b049e54eaddb71437ec3d00771283746b2f33487221761a1b6206739"],[131908,"main","98d18777c1daff88524ab13e1fa5f3ff0f91123cdfef10de192b19211b6ada75"],[131877,"main","a56356517d914370346826a11f7b02224e34fe9d21a9318ea0c12eef7f4e4552"],[131790,"main","2174ab9acb683f47208d2c894b530c5f68eaf240c4812b3285f59bbe040ae6bb"],[131780,"main","cb2b1204b09f994c8c60b758059569c9d76772e5cbd77bd91a3e0f8ffd106059"],[131760,"main","6927d61eb3876e2920d71c90ed6c8ce6e513b0f66d1bb3b2788738408e7d8e43"],[131739,"main","e68dbd1d4674258fdeadd6a709b7791443847b68ce0e1f1d9c7a4547b4b507d5"],[131735,"main","ac4e772c693d8beb85299db9080786e6f8473c2eaa6f23a30f77f9811f62940e"],[131717,"main","5ba97aec443fc34e6d0af2d222324520e0d3d8f885110aba1031e80a2e614f55"],[131687,"main","53965aab20c52bf7c8529bf8300c54c4ed1b0ef2f31ec8d71de698bcc6a61475"],[131675,"main","8700d540594db832158d7a20a361153ae443c4b3efc3551e0cfe6dd45c73fa57"],[131660,"main","6225bb4165a42bdf350d0c11954543256f5cdb484c3f55fbb4bd7cec9fec190c"],[131652,"main","3620eda30f36ccbb79679bc55ca457d60a5d05f7b06aaffd6956abdcd52dc84b"],[131617,"main","34da18f978109bee7f8621a0e0fba54c6d893ca7848b95ae28bc696e148facdc"],[131609,"main","e47bdd0d4a1192e4d38a58199708ffc695520f4e1f046b1f40a3f53a57cfe638"],[131556,"main","67434535873c4c32fb40a1b253e3d751bbc31d1b54be27f0fe07be8b7934ef31"],[131497,"main","e808bdbc011be88de0660f22a77552264d5e49d8d8816a69c81acaeac847f461"],[131439,"main","561ee31aa2ee97b4df6a6f23e39953c449792bc95b5d53fba56bfda8d2c6a6c9"],[131417,"main","0449d2a8580bb25c437af14b0117523a809d9c5812dd9c9853d2463e4592226d"],[131399,"main","5fa39401e161df89c50b94062e495f2daaa6c2b7edf54521409862f6d1c8dbfb"],[131382,"main","c4b2029683ba6d9e1b2b5da64b91d383f75013b83a48ed699a93621de095d7ac"],[131364,"main","44e50fce844441c04c12a137e0e2d23f52b86bd72080c8220d4a0920a07cc4ea"],[131352,"main","35ba1bb406633d4a649d8eb2d570bea6f46e33c0c880d5b0d14dd99867324a27"],[131334,"main","5cc6fca8999055ed2003c8fbb8bb0cc0f0d44c1cdba36d3afef7a30df1e9fcbb"],[131155,"main","bbb61151f6584a452ce390ad3c995a6d436b045a0756b5d7ae1b53b3192036fb"],[131074,"main","d335a2e97fa53bf26a2f1c793aff8a1b18ab36a3536883a4bc9cc7c91a6fb599"],[131031,"empty","b06c8efa71d19cc1ae89a1ac1a6af2679b0215f37b45efc80958c3bbf0f6c6e1"],[131023,"main","f0c35917764b1c9ca60a359f6bfbb0b3a21efe5b4853e4a8892ab0fd9ae102b5"],[130885,"main","b977913e3a4d0bc39846493fb9bb1131b60440244046b18cd9e59ee201d50794"],[130859,"main","14b870b4b7c6fcce78040e155d4123c0e7e4f61e981b3e592210201ddb47273b"],[130841,"main","a35171c3de9e815d3faa0d655e313fe18742c10838b0bfd2147e49d9ec6cae77"],[130779,"main","0554f5514a634567a8c7409f77372f484c5500f6bd3485f5a6d095f45ffab328"],[130749,"main","0848dc2eab721878821f3031f4d90298f2faecfb113f82828064702b2a6d9e62"],[130691,"main","a0000a82dd1cc7b8dd8afdb7566f37b3cbe375d8a6b5adb9c376f0adc97e05c2"],[130603,"main","07ec9e6b86cb4f2e6cdf935a2149811667cd9b0b068e741a9d046f9eda24c49f"],[130535,"main","de277b723c47ee7786f6a3fec1bad07dbe3b7531c32fc98cea17c53f1d03b70e"],[130503,"main","33bf9cc5a621218eefa31492cc57058de7094b7b0fcb2c67e8a7fcb462d21246"],[130447,"main","ede74134bb05a8bc5ea01fddd6815ab21f257a692ac57daef76cbf6888a491a8"],[130435,"main","2b0c224ee69069de353bf300a1fa6795a66f19d0c4eaacd9ef51962b64c65475"],[130389,"main","4b9d54804241f9d34d3816bdfab03b34316656a841a12cf9f2ffc1ae4d0c2e96"],[130327,"main","ebf16bddaee819d21efa00545389149e9d2217f83468e4115ab6162683b6ff83"],[130319,"main","7aa80508333ccd23d3a464c4ab73461b06b5bc9867de8e22d025925970ccff47"],[130261,"main","7d53c71e5592673e85b32d5e5410f9da9729edcfbda869681ea83d3fe6d90457"],[130204,"main","0c832b6f5af9c80a6c405085f23fef38cc1322b9f3087c49edd122e210e0b07b"],[130168,"main","66d0d4529649f01876058d1c8f052cab74a5b5d9d510104e471ca4cca3eaff2e"],[130159,"main","f84b14cdb486cb075015d6eff916164aba89c888a4ac1bfa3abaa56195ce2e70"],[130135,"main","1b0988b6cceb85d144ec7c841006f47751442d7eca05ea67ea42d2b01f6539a1"],[130103,"main","bac85c798b32566312f6a634fcfe709d061fe0a7d824ab58cb7b0de56bd4b014"],[130074,"main","81a54f654fb0fba22fd3a10637915cbe1001ad272d4973e681d06157db8c9371"],[130019,"main","96ea9c9864769f4f5a7d595ad96543cc1e5ad36ad72de24400702cd38e481d27"],[129989,"main","73d6777481fe692f70fe2c5f86a34da0c7cd31484ec4f3994f103ff951be2295"],[129974,"main","631592dcbc41e81d92c15bd5d72e96623372ba8d16af6813e893d4263440b3a3"],[129953,"main","bf5092b8a26da9bdbee18095a0824a9da33b5cf27c86f5d69ced87424dd36a61"],[129890,"main","ecddff78dea721f7531eb16eb01059f5289b4433ff380e50daf5b1a6d67aff9d"],[129879,"main","54b36cca4a404114e92b38d2af80ae9827283464fde1701e412a9df0a466be71"],[129844,"main","dc6dff0294c44c01178a481a6c1f7c4d9bf1c5526b788098026fac55dc927b7f"],[129819,"main","30f7472e4d0bd691cbb5527eb2939c40d67f4e25360bad8c0822506adf53fc56"],[129793,"main","3f90cf9858acfc2f6552f53cc00e6dbb03559adefc06f79e0d3732f0c0500dbb"],[129776,"main","177d1897a8882be9d31de0c0a4e41f7659154b8c9622b64fdf4b942ffbfb13c0"],[129738,"main","16e9b224ea0ea73778bc08be071b7aff5d7754246e990837bc50845bedbbd716"],[129667,"main","a545639e0e218d0263bd4544f37caf533642bc86fdafe07d89bbc89944f7a87e"],[129582,"main","e58fafc26f719994df9b4561cc3dcb9131b2b69849dd69f7e3474649ad3ae0e2"],[129562,"main","c78efcdcb0abb8976d2570421a3d0096ac29d8447a745f150ebea22cf3730443"],[129541,"main","cb7a058248ae76d797d49080e8e29c5459a8aebfc7471c15ad77d4f8404bd754"],[129536,"main","8c3696117f1652071d3187066fbc49053142129900eecad72eb383f20f9cf6ff"],[129521,"main","5aabf670ce606b8c9be925d7d50e8e89b6df8092dead94a89dd68324d4457ed2"],[129510,"main","3d19cd15f253d8aadc1384ab1230384aee518b2cf9bffb90164663ae0c1104c7"],[129501,"main","348453beaca65660da76678087e1c9c04c7931462bc8e5e865831e5f1274c3b2"],[129498,"main","4338fd895aa777f1e2dfb8d13b0cfb7507b184125bef448ddf55670601b8768f"],[129462,"main","5d4ddfba88a92673d76efc66fb3e3e4036aa5fdb3216715e41ac6b268c11f4e9"],[129398,"main","b01338cb94c37a3990abfbe363bafe78663c2a69000a120eeec789172978473c"],[129393,"main","2d32712b83a7357a050efc2e1cb92531050f89b916a9120f0fddcf13a0586b13"],[129357,"main","d824dbe6ef8ad0dff7c3327c31809d121086e9192ec90d4e8a50b12310b45e03"],[129356,"main","04c1758dd96ad38b65ec430b15725d77f6d41b0d76e8f74f0447f7931b2c5680"],[129352,"main","1fe4e93ddbbf9632a7dfd44ecaf9572a24112ac47fa08f00cd81a1a2282125ae"],[129313,"main","0c45314bf8142fde3819100d492f8023f387f13ef54dc68822d6a20568f96e6f"],[129306,"main","3b58ee17d5ce177158f64c067396fe8cc2dd8e6d14929e651b32fe1c92b9a0c5"],[129302,"main","f8cabb163b788eb1fcfbf5221c4ffb16db91fe33f351777727f4a1e3791cbd84"],[129278,"main","e3c10ab0bed5691d778d5c8b33746831fceb008b5ec4fb36823f12cb72690f12"],[129218,"main","68524fc1b02f2ad23ac708933a407d43b4783f39a76d9304cb6de605c5815be9"],[129131,"main","b6cbf78648f1518fec58c47d7aeb620d46184bcf00aa057c6fe50d278838eae8"],[129023,"main","594b05858114130dbd5cb97300e4b8a2911039c28b3f113787d324b121028a10"],[128975,"main","6cb6d778a9801385a47d110f31c2e6c64fb996eff2c1263c4eb192051c0c0f3f"],[128958,"main","44926cbb024250cd18c691be5be9dbddc0065f55871705f7b18c776f65d729b5"],[128951,"main","9d3acd5caffb98eb4165e2ec97d64c0fb38d0a934bf1104440e2bdb83a29ace7"],[128929,"main","f3f2651fe784e40c226a37f4a34a235ddf05eb176f28380299870bf19856542c"],[128922,"main","146a77cfbb3dfae92fbe7a9eb8eee5a8edc62b1dd53f5885500eceff9d7bea4e"],[128904,"main","281268358177f1d2c7f5bac9b2f16b558d0a70fbcc011a7a6ba426f365d0d659"],[128868,"main","8ba4862dac86e74375f0ca8b7f9f8b669fd8c5603cd0c985e01006b9657ff1c2"],[128840,"empty","3c209110977c051a3a5ed4470ed1d9b978c4fb411f8cdd6c634d6b2593a9907c"],[128815,"main","85f628969ddff110e4f5994a8c8ae4bd52cae6988b697217ff8831974a55acfa"],[128754,"main","85484b8b97aeca72bffc9da266cb01ac202a2754973e5c18118df534fe5b4ccd"],[128705,"main","f553bbe63c7e8282846f2f8c953d438d53adf9474466a09e3a0e3c06fa7c54b3"],[128676,"main","06617ae10831e67c951bf1251557dd065f0992214918d672dae2484f0467f80c"],[128646,"main","8c4f2b48a5f899b69481209c76f3089c6377f2d4dc8651d9721efa5cfee38073"],[128610,"main","9afaaddeba4d2b42d9d41c387525cc74cef1b129c41ec80857c2e77aab81e9e4"],[128598,"main","ddc54561f5c19ad1abbd3ab9fe2b11db872557e0cf0822a08041b3aa2551e957"],[128573,"main","18fe906984c2895022103df78edf2510a025d9a395f457ac7c597674716f557f"],[128555,"main","ed286a54d4a7a6035e9eb7ecc37a0773e8a5b8c82165949d3ba3ca3a83a0da3c"],[128537,"main","e64c48d5cececac4a0c4e2bb25a7b875fa8a657c307b44ed3ad21b9966b1da77"],[128527,"main","647539ad3a77c81e5615b481e1ec894996eee372f49c4ddc2dee69963e9c98f7"],[128442,"main","8585ffe1fe345395378e3f15a6db694acae1815475e6a64b6a3a99e7df1fee93"],[128367,"main","e51182027ab2a4c9a7fd0232b6830be770d92d17da237d112402ac0b621ff03f"],[128218,"main","bbe15e94e823815ff03b1af8c6b42a3d43c096247582d3ff3d9acc41cef8232f"],[128128,"main","48a503c5fba68ce21a661d82c0b7da4fe277cbd481884c0eebdbe53570584b9b"],[128106,"main","b2ccb712581767598143d9fa696e19f0c387971b2b6a6b94a8160054bd6bafe6"],[128055,"main","1473016b01d6c347957e9a192c6c1f2e2a65e4b00ea5e2f27710615e094fb667"],[128016,"main","27ded937045f9d661c63d3a8b309ba095bf0c9ec6c1a7c5d52bbf272d785c32b"],[128000,"main","911b6b2668bd771ecf9d8edf369156ceadcae91c8537722d0eb6c85ff358d3ce"],[127977,"main","ef345d2c47d9141553e4541521410ffcc5a324f5575571bf96427f5de4b82c3b"],[127949,"main","6702858a9b1d368b46b760d8302798254e5807ea2b8a9344e02b4e2c355924cd"],[127910,"main","01132624b66237754dfd21cd77fb3cf4901a7c178fd25423320815d48321c17e"],[127901,"main","7fab59d6affe380b7fd8021ae2c82633e5fd10dda091efb55d9ec392e1af7109"],[127898,"main","5f693951b57023aa10bf38c6e0bcb7e21d20b19e19259c3909d78590208356f3"],[127758,"main","2e3dbb93ff4304efcb8d7ce42a0b69ccaab47fea6fa568535586e282704a4854"],[127752,"main","f8c5218a2643b201b98e0b6e20770fd46fbc5120abeb8d77cb299f9cea065bdb"],[127701,"main","1576e3ea88b6467d992cc080984cb634220c813a6131026e4e2f35cf2427065d"],[127677,"main","94b66cb9e657227f1268558758ebd1972dc2dcd3db72f07b0e7187d53d386986"],[127658,"main","e0c7991074823224dfbf79f68b9f19869a768e0cd28c118987f06e0a841737c7"],[127646,"main","2e351bb86bd692fd3ba280dccce1c1119f13e312e8c49e7b0ded7d70bb0b9486"],[127526,"main","8f7b8fbbf96acb9145b15cf638bce41b5f382487a77e6d51c53b2c9e2078f022"],[127498,"main","33b62c57e83af7326201919b61c9622b023c5ae48b133846a83e7644e9e08f62"],[127463,"main","f187c59e37934ae35f347a4e533f1ab15887161e7592f670297224dad792f7d1"],[127430,"main","135dceb5219fad7a0ec051203c99f4a82462a8d1ffb0e30e615821f7196d38d4"],[127425,"main","5b90c027b482b476187f126172eed2dc8d9b21f4faf9dce66ec1305efe285c40"],[127366,"main","acf3a8ce6cb3880827bc4cbfd703f5286c237ef3b7e159dcf7983c027b24eae8"],[127356,"main","42c1c560a6eabf0b612ab928e201854bea465ff899b9e1d4cd10f1399393551d"],[127291,"main","faa0411424b81a01c44b83a8c65c9c95872035526c1940f65651c5a0c535bcaa"],[127278,"main","a053a81984ca21513f3f2fa734b8d3af6f670605f47fcae050d98de0415e5e03"],[127209,"main","231fa4504c82f8286c5303d3da99217db9d1259496ab78979e83429649d0e7c5"],[127164,"main","acdeca521047eed030745220e6a64abaa22f21d07b776331055958677d34e597"],[127113,"main","f2c3af477692a643bbb4a7521ea305ab4f8e8a30102b825f3a587e8dd7b73803"],[127075,"main","d07bec94b18fc16530ba9d6cc114bbaaaba78fc29f2b966089aa3f0ff4032eb9"],[127062,"main","31cd5fe9313495516e206c407b1e1e94b7a11b76afca0a57faa86370f4b136be"],[127039,"main","42b7efe5baebe659ab40795d85951f9bbb8fe242c558421186c27dcf13ecab08"],[127010,"main","5e0140c3f6a61283a95dbdc2b8474e6086d210b61cd45fc32aefe70f0e836123"],[126963,"main","a64232adc55c47200c4c91a9a05deed82ee2effe439d655d71cac8f5dc511af1"],[126939,"main","bc6c7e2f41e9eca0ecb9682f50b0f06029a3ee81fa33185d5f7f66c768dbec27"],[126890,"main","072d01b2ca3e5cc892613187cb321ae3dc84e55bc6ee5c2141e2529334d8082f"],[126854,"main","a84fef5c9a395c36e4cc8c5f21a101c000f62ce7839d545121b3ab916a51c9e1"],[126831,"main","414fbdbf1f6d85e18f511484b01fce09fc238152242b691b2407215325635bec"],[126797,"main","0e199488725fc3a7ea95432389590b0412b201a0e7e4ac0fef6cddd3eb2d4251"],[126775,"main","b7919fce0ad15e0028db309dec615d10acf2869d2f66440481724fb23dd3f079"],[126742,"main","62b80164f24faacdc76d032136dcac801877909aa0cacafb9ba32909c2d288a0"],[126590,"main","0ecc0a90085a655d0f6932b4ce5c4f253c21bc480344135c2b7c9e61dedc031c"],[126241,"main","0a5a9df568c4338f6afc19166022ad269a115af48018a536bcc8304d2300b066"],[125909,"empty","32adf0e6db3c93921381600779d9eeae9b4b7164959c84b737b764ef9d3b470e"],[125810,"main","ed7e4ad362bad96c444a3ad399e9982296f426f332c8d6a50f16f25ead485800"],[125599,"main","c11570a64ace46037150ba48b7e52c38d7b385bbdbf0ce1147eb5c5eb0612261"],[125492,"main","ae45a00346661bf5836343a4d06a3b460357f1d85ab7794dc993efb469a7acd1"],[125161,"main","10eaad02109f12c20e34c676dee9efd1d811bb029f136f6fa8abcf71fe1362af"],[124787,"main","4ed0c4555d8bad38f02cc44cb92325f4b085110a65ce90472d1dd9b17c9bd062"],[124768,"main","8141afdd4f23db075913be7a4e0dca8f610135287aeaab3c9ba951e87b843d02"],[124666,"main","75e100598b4cd9fec19e92cb8fe037d18cc3c9e06be08abb38e5ce40c1402335"],[124569,"main","9e6acc565318836e809ff04e3e5ea4ab3cf9abb4a14c7cf67bbe16dfc3dfce0c"],[124443,"main","c73feeb7b99691f2d351e66dafa31d2c0a91971ed5ac3ad09d29c6e750880bab"],[124332,"main","b05b28aac8c0a2044702a4d783e8c3506415943fdb3f05d1038faba73a6eaa7d"],[124316,"main","df34a59222e9819d79ceebd84e9ea10de328f7ac9cccffb1250be655a789a8e1"],[123701,"empty","a3106abb40b41a8c677eb6f2b75d42a7adb06d7b4519b6d9b07101e89d5fca2e"],[123699,"main","4359a34cb69a935ecf79a758e3af460f7a672694506e9b979be9c95dcd064b8d"],[123454,"main","2e5317d6d7edf6cfe4d706d7f03c3e5f7ad8303e92365ea284e071ace2ebc68e"],[123364,"main","d80f5525dfad6645df4f0df1b313f3dba0090dee9465d16a349a0d52c64e0294"],[123209,"main","b18af34af3f74ee1b57399da30c38160ee631b1b0ac23467de4849aec156790d"],[123179,"main","1b17b8454a113f3360f06ac17ea0ef1fdf081ae2976eb84e43ee27e47f1d33af"],[122933,"main","30f380522ef7986203c83cef3336d3fb7c8c5d26518775a0ec77cd7b54378d65"],[121885,"main","ec6ef93c4469ec5bec4fa509434a074ab0dde777679ddf6d7d0bc66fef91e5ec"],[121862,"main","59658d8fc041acce5f288f943a5886d6692efced6e0414cce6aecaffe03303d3"],[121800,"main","17be63579d88df648f9198edcf2ac64e57f69e3e5d4d5081f18ae3d6adbe4119"],[121764,"main","e2ad1566303f5aaf9db802cd8645b8290cd77142f327e150336da20a5fb4e9e7"],[121731,"main","3cba3a7141005bdc3877b76c235f859c085e931b67799f1e0c712aaff9228612"],[121658,"main","797d1349c1c76feffa270a4a6e300b3340dd1422203ea9c1362f85122c16cda1"],[121600,"main","9e96971b80100ad0cba1a9fc2bef4df57ecd2f7da35740532b13a4d6f5bf2b28"],[121543,"main","191e670d1ff01611e51ef1d224d2cf3864fab327e81aec186fad711f7ad8e629"],[121517,"main","df4313e088d319c6d3287cb67c709dd2a20c13a8718d64561e4d50c49ece41c9"],[121455,"main","c2fadb34d2a62f9b25a3e1cec38ca3cf1818f6ee86e9c4e168000e7cfe508aab"],[121155,"main","913bf2a69df50e8c33fd41500a953c68f01f39b974c17b937beea94b12ae1595"],[120859,"main","ba17c9b1c655afbbeedd5afa610334f55064a3b701ffaa78fabb8644951d902e"],[120559,"main","710223d409fec8d76142b991e2965f9a064c2ee2c61a792221965145d73ee002"],[120539,"main","f18b347f88d2ab59f0e41b712baf12a456cd52453b531fe5406dc3fa66443236"],[120378,"main","c36d15c47259fa728154031a7ef1eede7559414ecd46ba0cfd33fb7c9ecaceed"],[120203,"main","b5fdf4667dc88e475a2d47832cadebdbbf77601c029e8fb362ecb7614b05c56f"],[120080,"main","1049538d721ee931421f32579fe8ca32a775cce3651f831762147ce4d0cd0f57"],[120015,"main","dcf63d428bb3e023c5534d700aab1319c95f25811c8106f567d7b7ed0a60495d"],[119854,"main","12ebde2f2d9e520ce2f56eddb13050d87689d8a2419f6b7bfb3cf42434e43b3d"],[119652,"main","be0b41db4b0f5b29e4df48a4c79dd36a661bc664837ff2a7a1729f4a937e5911"],[119643,"main","edc02c93dbcd9007b3b7d56ba62a797beec75f020b876de06e2166752168df3b"],[119641,"main","f1a2b25daa760d70a357e85ecef71c5e6544c90d05900f3cca65165d95db0bf7"],[119590,"empty","c3ae7bc8b66e8d6e4fceaa1addae28c9c5211caa83311774dc1433a3fd109c6c"],[119573,"main","2607ef27faf51aa6adc86701d50214d05f2eae87dacf4f48e8b4c4a61fff2449"],[119533,"main","b49031b7b91c79e18e42cea077e17dee3274f6965204c4735982f6206903f441"],[119424,"main","7366bf6f4d63c1de52ce58907850c35b674981d725d515104b143d1e6955a203"],[119272,"empty","045d865136ee4989c8242ecb32a0afb6deb6bf77e64282cf5777b0b5fcd0a6bf"],[119231,"main","974093126fbfc4e6b0ff4c1945cc147eee3d5b189f68815b43e37253504e9e78"],[119210,"main","1422861702dd4646ea8100cc996ac6ea262642ea1243ddb9e7e3127145dc01b3"],[119206,"main","bfacf8eefc2aa36f3bb9c54ef3e4c6e5381cd1255df711233cd70eb0256055f3"],[119140,"main","2bccf3f4e299e6272f555ae0c6eb835ff75b5ef56dcc3e3da4965ffdefd4639b"],[119125,"main","01d3f0efda8b44cd545ab45ffab2962ce4cbed798b2ccdd929d3d6b69759fc62"],[119109,"main","c3d60833e362a6a8860b715a3efdb78c95cf1d9095f919316ce443baf8db2bab"],[119084,"main","84b2d63d1860d8d01701533c25dafaade391b48d00f9c40fd299280c1d034113"],[119058,"main","a2edfc85e0df6d722419cb87e0f658e2e34b3c619791bfc7d98004d1bf9ca2ab"],[119045,"main","b8c27b9048aae565c4cae82c5e841edccad06863571c433cca464b1122063c74"],[118971,"main","4ed8e30e1be2cae75f560b54f38dd22961a1119f085ea342ce66a2c1743d933f"],[118938,"main","203436124c3fc996e56af2af69562d97df199c78ba1f94de070fddf5690f93a1"],[118895,"main","159893e030a146bcbca5d839cce510b76d7af100fb34f836e7c901b4895dd049"],[118885,"main","955b5898600060bd06f41158410141cb2f8a780bca3378f4ee63261342a44bed"],[118794,"main","ede3a46c0f79734d26e0cd817bae3fc97f218910214c3dec1d1b71c4aac9a824"],[118788,"main","cb4601112839b3e0db2052e67b6281e569dbd4cf66537094082d80b1bf45c891"],[118784,"main","a3f55db43697ece1bb86771135126c99d9177a1b85c1990d654ed65224e5e4e2"],[118417,"empty","62dcc2e508d57d4d05c8ce28087ee313d38e0b21c3b13eede907c632a7f057b3"],[118403,"main","93d407523119ff70fceb10e8a08958b71d17ef33f455735a1c562c74a920c30f"],[118337,"main","25c7963b15d635a7a571129fa3d920bf8c04360140fbfd3cd63f97253a6f4b13"],[118261,"main","e05aa88750f6996ec739d1d6578f0674b790229349028652781c05a5aedf8b4e"],[118253,"main","7c31efcf490fcc7483a2271962996bee5256c4f307059dbfc5b9065ace66ceba"],[118214,"main","ce569d0d5a246e9028cfcb061b9eb9bc7e27e05dc995807bc3dcb9bd8c525eca"],[118074,"empty","17776d6600ee4469c72de08b0dd7d5a05ddcf96771811da06c9cb8565db793d3"],[117960,"empty","bc3d0fe6d7c63752fc709807ff98e4d7b739f7a55fc3cced74b2f41ada3d9883"],[117811,"empty","795bf691c9fae542bffc3d5a49dd496d7d2af2a6f48256710bf459eedb28210f"],[117740,"empty","3e0b76fab7ffac529a00305549f07423a60c74eb9d34ad157ea0562a6de58792"],[116952,"main","f20ce72b17966f49bbdfcfb51c4406ac7eb3e540cf9fe7dab495a60bf71b02f9"],[116085,"main","86be4bd26cb8eb5100af6aefedd0896a14e789d00d18c4625e60d063409bb3de"],[116043,"main","3307778da8130dcfbc4719753f1f185012f209a6f4b164f9ba8160daee3cc5b8"],[115943,"main","eaef587ad2ded5a42aaf20dde28cf949d15eeef2acf9c450904861183b2c48a1"],[115572,"main","57069de8a1c892ceb1154f11553ded895285e1617e2b973a690337ff7e537874"],[115451,"empty","c1e1b9dff883ff0e7b680f2fbb44e6415ce50bc33e6fca1767b0b53517663f32"],[115450,"main","67eaa7d478516fc00b8d395dbca38b4d13bbc2a71cb1f3638070a92250020eba"],[115359,"main","8be47fae199b12816940afad6829fe08a6d5813980dd6c5c8e1945c31dedcd62"],[115314,"main","8ae25cd9e22a5c8f4e61ee4f928be107b64ae998f0bfd62132def49c489d7f70"],[115030,"main","2e314603fa34b1de7da3323cacbd7b66aea0c6ce0edfd82b1c703d212679df18"],[114809,"main","4fbe473734a58fe925bec37f370c127ac552537623ab8302fa05b4ea5c7b5676"],[114788,"main","e9be99a59c8dda0ab29f89f8bcacdd4489674f0e5a83ee9baf5355e244fa7495"],[114709,"main","7060146cba45089a02a71706bad27444833ba708ba29dac5ac096420333e7f60"],[114701,"main","df26ecc51323660ef4105b1dd5f9462adcca6fbed658f3b0d0798521c36c502d"],[113829,"main","f2be62294864b7699bcc731aef4aa857fac9cec15d24a915807a9ef92a55edb7"],[113766,"main","32ea506084d15b98077a36e8adef8c8201b9cfcb135b3eb25dac46e591194c62"],[113577,"main","56498efae67c490ff9d0484674c1a316bc3d354bf846dde7106c8e9b61d02fc9"],[113274,"main","39fb2e514815565645675c2ad5a7bbe72bc2a28f0020e917d975aa2a707bbbeb"],[113235,"night","574948eff15641b712854257713664ef253010312834245b5799eb2a02e60eaf"],[113119,"main","6bf5e0afc90f082c3c7c04085ea5b7bec0957dd95ae36dd36b8cbd5377f6d331"],[112803,"main","ccfd4e9c66af2f478aacdd3bfc34d7db7c91a0d4a07735c41658773c22a9886b"],[112760,"night","fbd1b5892fa86cfce3f71fa4fe4267624f4b259db59cf52dd62a59e754222bf4"],[112671,"main","a12462b07453f370c4c48b1e930e8316d873684f2bf15a2ac278eb3439dd2802"],[112569,"main","27157b3e6e3cc948e4888423ca888a7393a2873ed1b30f7047a4a246e4c8c733"],[112335,"main","d3c4aafe2631938fa3dd7379040f17a84f4d98765d47c77d2250849e5eba1a69"],[112329,"main","34dfbd8053df7a2e274c659bca65709ba611481f6a1757c4e8311484ee412a67"],[112324,"night","11d41cb431a3a50f38706de6a4e4ac37be8a3d92b2dd6f8fc73c72f954bd7046"],[112176,"main","05f98e0b1c5c187128f46c4a94413cc1f5a34fcbb3a21f90c6bc753ef3bf32f3"],[112140,"main","05f43361558bf7318b23196e91521b5100d2975450564db5cbbf7b5dcb9c17bc"],[111894,"main","03061c07f779f6af3fb7f8bd63707c8e7571337588d8867ae78803bf154b53e5"],[111856,"main","ff55864d78ec196080247db8c58e04efd61d00045e0943e8d264983eed5eda73"],[111843,"night","793f4bd196326a57e9a53c510353ff76bf18a3a042d8249af0a8e237d01e387d"],[111834,"main","4ef1dab31d223c2aee542e4e7a67a7f92d5ac0c2eebd3c861f3cc203c53c99c4"],[111832,"main","94c6b9deb487610094ec62b3e99d9a9800191a6b491e4a3d2a8ad4809d32dbf0"],[111814,"main","f94158930fe98e0ea1d4d9dadd6e13584038cac22cc7d8788beb3c6a34d68e00"],[111534,"main","9404a02c5eb4ca1d21076b1ce3ee06d09b0f6fd6a043ed8dea443e85aa3c5fac"],[111458,"night","2210402125db05add25bcd600a0307b160646fd02ae7bc9fe5a4f6295a76cc48"],[111409,"main","89c01cb4d4e7edef5925b28adb9234057fa35728c90c84ac8077dbd842789477"],[111306,"main","c4caeb65bef41501d0791d794269325681b352283fabb148ef3d9e2fc8a74e04"],[111250,"main","dfd3216405963bfe0cc500049ced8cc06b1269bbc35d142bbb18a8d8dad7c399"],[110947,"night","330f6b79f6ee172bb6b6d0d28323496524fc0e4eb4318209474b8a67839d06a6"],[110930,"main","263db4d3205e9d666ec7271da0ce2624445729e25d10627a876f1eb24fc472fa"],[110834,"night","4b92a0f81fb8b6b1f5a8f10ce2288dc62ccf3eba51b0ffacc2b1844da109777e"],[110472,"night","73b66f51ebf74f1de30ab6209eb17bc004092c13aaa8b2db5d8d6ec2da173d81"],[110076,"night","33408ea278d250eac6657138c1e41e9708e65062a79a05625b3a1eb98dcc45e2"],[109952,"main","1b278a7088f90e09683f8a9330fe1d2f51ad2b0fb5e22d184bd72bce7cfb686a"],[109884,"main","3428d6dbb9ab9881d7b93bf774a6e021e6543bc09846446ccc1f1efdd5b44c83"],[109843,"main","c51710ef39cfa682f4ce7a0a57c16fec84e90ac9a5da5cce89cec5f16e4ddc8a"],[109771,"main","5e5f6eed279399cde6be313c1f5ef160309e6c79a7816de39f442ea777b84ffd"],[109663,"main","13a377b7ffe7d080dc6848fcab997c763d1734440494e3a12a2072debc7fe92b"],[109612,"night","0d2b4287f8bffe35ec8be2cb63e2e8f22fab3eda16104f070c6a968f8b375b8c"],[109279,"night","41ec470bf14edf8deb9299d40c10bcb6fb4eb11b3ed090e1dea2c2779d950482"],[109194,"night","f01064145aff9009db27323b441b86791e6f1a3cedaba2b0c62b5534fb0ea046"],[108952,"night","44c22abcd5024ee94f77d16a35eb07a87884dfbffd8faf05f57511cc8a1d4bd2"],[108781,"empty","180d905beeab1905941c5b3b3be7a186e93466d8511301ebc8bd89db779e4260"],[108561,"night","0773d85d37781effa181a7822c1561e602cb9d33283344336a66bde508e5e85b"],[108325,"empty","743ab8126b652a6c0894aca21df495f4f53e53ae6ee00b5f8f065ea7471b3fb0"],[107923,"night","248ec9189f50b807b27a4a331e489de30bac8f416db2eba3a77a76631a7485d1"],[107828,"main","2c88efe6d510c86f752892b283731cf4c85c2144312c084661431077ee98031c"],[107395,"main","472c5db5692d02b1590a73dd2e5d1eea163a5b1d64e3562acd12030fbd492d98"],[107374,"night","23ba5121276ac82ee6ec30906747cb5792c709fbdb10aba6587a2f350bcbb6cb"],[107329,"main","ba3cedc65771158cb7f09a4f6f7ae9ea1b8e4189d23f0db924498224b71a6444"],[107286,"main","a118279af9c4bfcb44356da9fc89835afaee1218026c3d9b2cd4766a766365fa"],[106980,"night","3a7310c259dd884a07238a1d9964a2939c30ae25068edff819ac8661a8ed8bbc"],[106768,"main","a161cf0b1c51b59d9b43c642be23744702af7b9c1399c3ea69c45de6e601f07c"],[106647,"night","8559cdc356af3f84e2c9b90253f89faeb438902a6635dd859d95652a26be81c7"],[106421,"main","36e2a7453ca0bde8650d8b13ca8b488ca08d9b1a91542d3e830b4b1ae75daaae"],[106409,"night","0f53c8cd8a8ea3b4440f14d84844353253f1ae5a92ee74fdf08e1d17d82f06a2"],[106102,"night","62b42f8fb09b82839b81a3c0694767d3fa3ffa0c815fc99b14b691ab83f497a5"],[105920,"main","8ec6cf449f6dde58601f29495da481d22bf20c3b59f51b56d7c1e9f10e4f8aef"],[105725,"night","5a2e6c00b21bac82d93b4d2e10b0e3d6e6a26b3a30402db47bc2bbd2c79ebb14"],[105513,"main","6b8b21b05f4a4eac3ab0a69510bad8d798da94db111b164c8130c1601235b39e"],[105464,"main","f7214e8c4b86ef98a64370bd54fc092c0b83cd7aaaae3a45b01368880d552992"],[105448,"night","b811ee3fb4a2b0286550ac409c8c89a7113de3ac97e6c0a015142e36131e5b4c"],[105298,"empty","2b6bfe21e17a970596244354ae21dfff917f79a7fdef5f2f7c4f157470849c78"],[105120,"night","ce3c727c6a356d98d1e807b01e2ef54a990c8b1a48ee0d2dbad07d9f64d849ce"],[105038,"main","0e51bbb6a54780d0af0718e049e2bee72446de3247e5cc915e31253c82fb6983"],[104777,"main","634821158ffd7ed4bed3a8f111d195747ef059e25ca50fb0ac036765df1ac858"],[104695,"night","f400f3e51b6821fbcd537e27a7c74ed355556aa8b9b7c0a2c96a7fdd0804541d"],[104346,"night","09f074759d9b965866d0649208ea72359d9d641e01fb405cec98f16f3ad70d4b"],[104318,"empty","5303dce4060adeae62a9862c1ecd16758f2762e6a7b0e139f219c818d7bf739f"],[104052,"main","04648fbfc093dbee858239f03e01f7a1ba4dc1f660c3db2251a96eae2d70e81c"],[104033,"main","059c44069ef07e41b4959371d3a2268be5202f8324f2315fce412301417e13d1"],[104012,"empty","cdd004b8ef4cf98a67574b3882573492b653469d6f0a4982ed9b7ddb73aa246f"],[104010,"main","e22b9e2074a720dfdccf5764dba8fa39b121d8c7c34f7924808909dcb0f2c7b1"],[102071,"main","d71666ffd24d882dfba7a4f48ba862cae18006ca013b6adbfdb638783a96f5eb"],[102019,"main","d6b1deed88094db354584a38aa43bbac47706d0158e204d4c584ee6bcc85d1bb"],[101878,"empty","31365123bf0d52b66bae2e6f1dc9385dcbe6a2a17208906fdc98c21234193189"],[101851,"empty","3ef7ebcb7b9e3f72a68cf9da0b768dfa33eb5dcd4dd1c35f6f5e7957e78aad24"],[101761,"main","d1c253562eb94fd702d9a23cd472028571f98b468fb6e29126d1eecbf19f3c49"],[101711,"empty","7f9e8cc083d421a56addcd9199890508c5164822469ae5c8af42cee84a41659f"],[101424,"main","4193eed946008c2df7cdd45040547acd8426e9bb4ca09f7bf985f72354a946c0"],[101291,"main","9cd3a2e93d0f54cef5581d8d8b3bece0d9a4928b81707e94a5dc0da701d5213e"],[101210,"empty","3030fa4c881ea255854dc08f8aa1518b6a223118ed55b7c55bc32080b87c30ad"],[101024,"empty","f835229d8867154be8f243407d31528736c16aa3d8b592efa3d0659c96e5742c"],[100821,"empty","d3eca2d64f8f88d0e1f8ea27af14bf341e6b527f13f3aa329e446240b0461971"],[100731,"main","59f29451710528c42e67a9e12f9d892b8e755120b849fc8689280e61def5f502"],[100576,"empty","96f7aaa22bb007b3bcded98776487b6d03cc144dcb5594f832ed706f82d33605"],[100216,"main","e2669ba45a12dd2b31316c9f8dede1649bd30cb7943a4b1071e82cd4ba9ce9fd"],[99521,"main","b482d61d688e41c726c289f6b4a9a571cd5fd5ebe9dd8d72bcfd17af92e14a61"],[99269,"empty","ae367eeed0dee0ab24ea4885f172601938d109c6955054ec71484b27dbb3984d"],[99268,"empty","6078413845d4e77a2b246100e62751081e1d7de1d6624acaf3c8ab738e870178"],[99267,"empty","8df3e8bbfeaa023bfc1e881f427ba6d7d196fa81af653ba98674558139155d85"],[98563,"empty","6c2f454cbe54798307d255646c44285bf44663a5177d50cad665073505a2fdf6"],[96024,"empty","23e122d4b3e1f2c69a6e53287d3fa8f1da50b40a946dde1e10169d0102030e16"],[95830,"empty","60a5cdad7bd2a1d79f47f6d2a93d7907d67a5d8e8a7b455c505542c27651d089"],[94930,"empty","21805cb6431d82cd396449ce998ffe5b4d660ebfd2dc213169817ea8fe277b5f"],[93947,"empty","96d3c60c17f3098a1483ada54769969cf1bec5a1ecc8b4c2e7f7531e40b2ced3"],[93322,"empty","b1507b6a4fb08961b1cafcdf35469847476b997f3fe0063dbc441dddcad71305"],[92324,"empty","201252ec69904752a1dcc1a02e9531c05eb812a836d0603c41b78c1a8e487de8"],[91796,"empty","d4262647f2b85fce9e6940db6105143fc086cb0dd2f12219cadbd533678a7ef8"],[91626,"empty","b321be9684fa4b1cbc9bce9089df7024cf0054569c3530392a8560c9c364aca5"],[91268,"empty","4065dec4fa9ecc664b043c3b612a7f740c72a1d02f7a2739665c410240bfa298"],[87355,"empty","2cc5614715110965669e7492dd453be6b58db50defa56e16424f3da492e00d26"],[83832,"empty","7285c94abbc98c7af61dca4a11d08c84323823860ba5ef6147bb8e6578721c75"],[79595,"main","b853cf2c7906501d2bb9198d07a3a70ff3b6265bb8da25ed74ef5a7d57b138ba"],[79542,"main","dfe7e0c4cb5515257ee96de695af5be14f6d850f3bdf4461d0408b858c09a631"],[78874,"main","d2f6425be425837b5a5c7d43b65a7221ee1ce09fc0251d72436a02501175fcac"],[74634,"main","14718352a9f51338436f8cb27aef56300db5e334e211ff52f1c425f7b4f267f5"],[74625,"main","8c9282d9c0a32c203d6e638abb3fb99c0170c1734af807359fc5f6556ae52426"],[74224,"main","6c3195c09e834cb4fa49664f45f3ce4c519f62bf2b7d9d3073e04de44cb40d65"],[72643,"empty","b2e539fe5de4cff1c3ae376dc2ed70db52fe3ad225a85466764ed1265c336336"],[72149,"empty","d3532c209a023a8af45c57330c7bcc62a9587e47e48deb08c0dad4ebda9aff33"],[71850,"empty","dae47cf323d52c3c110c3d09c2004ecb088aabea4327a7f3ff512d5cdc726214"],[71670,"empty","57ecb201fef247125cfb9d39411dbe10c0e23a9665c3b3e251e81b18d23ec02a"],[71540,"empty","9ae887aed4d163b4524093b3ecd1da4401196b4bc612fa545817a9be94ef5085"],[71391,"empty","121ce8b68c143771ac02de366f3ed87ae2d9b728f85db0d829ba67b2c7d75bad"],[71340,"empty","c901ad8d68ad44214f0bd32d118aa7e0f86a80925268f26527c95c2401ad8f68"],[71200,"empty","249f762e7d59794577bb01166276d8066e57f0f7a6880a2c544fa8f69d8de512"],[71087,"empty","f8cac516d84cb8ed3c2f1e7bd03126a507c14c9c02f5c325c2b342e1d9c6e1ef"],[71086,"empty","6a387e762c2b89a73f518e521eb8c0deb736ca36c1c97e89a2ae887c1a3ba8f4"],[70987,"main","197f041f0e033d63536263c30dbf068e26e563acf7794c08f5628aa1c8bf81fb"],[70182,"empty","0531046a0008aa25e274f98f60f9af5cbfd93b8f29c3caf76e3bac6aa953c3e0"],[64412,"main","b0750099b835e518768376681660cc3b5e825b58a1379af4f0732b9b7c5444f1"],[64236,"empty","c1310232daa067ab1333eb6466a40a76e617e499e9f2681e231b8d53f7995a02"],[61313,"empty","d739d2a692105d4b942d4c043634e37e0ba58063f1fab4095fc6693f6412dc05"],[61216,"empty","07e7cc4bd827a0abd9b96250cce2858877ee056e2f7efa3995beed9911900fa7"],[60668,"empty","e3a5a7b2034c6aea790d23f972fdbab275d42c629fd6e757d84a6c55f36ffa2c"],[60085,"empty","f34f858dd0718419627b2a13198d591728e68352da736095c9e23de64c2063fa"],[60021,"empty","bbe70d9171ae7592228f8ffeb971d5baba08badfe1c1eb4cdbd628186aa0fd7b"],[59842,"empty","e30f314fe02d66bfd82d790578c87557201459087454f5ee5b26da54c6f276fb"],[59803,"empty","7235114c21d2df329e1f0468f121baf50d6b89a127ffce78dc85f9ebdcac761c"],[59596,"empty","2d27b8a5a1053c63c8a8b2d9571ebcf9fb0b940ba304258768c53267f2ba9414"],[59351,"empty","2d9f6175c266acd2f3cf7c6862232de216939585f6b5d98fb64829f93d3bf831"],[59253,"empty","50601755f12558cc01af7edeec8df50e5528c85e7b5f6be0161c450a75351968"],[59236,"empty","7d2fcbd41cf2335da1d0811dab991a9148463d0f0d6ffee9fb4181605aa326aa"],[59085,"empty","98d801b8001cfb034c647147716572e0cad6510b9f4780599bcae7a3fd4915e0"],[58905,"empty","67dc499458704486dc04780ff0332ba5c9832c8fb7fa7036000ba050f0fb148b"],[58766,"main","7b84da79507ee94a278d82f848204caa918cc893512c8a050fdcde1751c35236"],[58727,"main","559979934724cacb424b2fa3eb5bcda873b46bda64f3ae38aa89854342ca2224"],[58697,"main","83b4936013c925ce23b0bbc95266db52aca5f6eae97f50a41172174f0a8e0d8a"],[58675,"main","4203db71c78df6ae9caedab50cc263f25c40b05af43534268ece5439b8e560e8"],[58121,"main","743cea0441a565752dc7e539c185b033c578a6d4dd891ba6a4e770e2cbac524b"],[48512,"empty","cf605b9e651ccb0cb76805e662d50c60324ca70294ef572bb7f0b142a29ad0f6"],[46490,"empty","f203a4ed5bea1269e28d003980f7dd5b1dfddfa5f0bf8400316a595b976c8b0c"],[44918,"main","551ee2f0cc49d9706e4662cb0ce956848cbc81ddcebfa6b41dc690337b9cd2a0"],[41575,"empty","492cf60991f358d2ec048d4e8e4e0605c05a5346f0db7e0d4ae7e50cbf6bcb88"],[37241,"empty","5781b6abe68725cde8652ea657252c4a6de7c2b6bf7e7c26497fef8ec915bf2a"],[35881,"main","688a0dd9c1609e2fdc83fcef7ef0ff8da9017d760838b233db7f2d930e2a0425"],[35087,"main","7a3dc2e4d1f7ad7565ec4439a6c8911b313b42728a990b94d12eb212320ab6d1"],[31807,"main","ca49fb243f52d420e8578d73799898b0d3c49ca086662a7077325eb97e02957f"],[31805,"main","e7ec48a383309248381b1393056d5f109fe21385e1687cd324449ebf2a460986"],[31709,"main","81b64c3265945c2f33a8519b1061471d8cd6521b39cad2fddf1c76763f96d938"],[30991,"empty","a551350d26e824dc74210e52c1c27fdb7f9a5501505dca9c584b6120a221c0af"],[30607,"empty","75e39c738e4887c023b26bb1405e127f80c1a695105d4273127057a409217751"],[26337,"main","d219d5c9d63d99dc911b415a716bbf159804b11e360af50b4f85afb55d6e66a3"],[22976,"main","e9614a61eb6b841baa10ec320cb03f9d55948d7518f672d77aefa652110ae80b"],[22830,"main","c04f1129b7a9490ac9ba54bc7a1ed83ab8308eee1d8bcffd57253e9841feb521"],[22687,"main","e9f5e0e2be7b91df25433e5a7c627b7edb8ae9a76a9853c24990db77d1b54df0"],[22445,"main","41b757ac99309f6b348a586fb85302d0fbcbe4a9bc1ac0d049e00525dcb96992"],[22328,"main","d99659f98f3d065cddacc7875634f62afca709e24044b500103c6a6f44bc47a2"],[22180,"main","844c786e2c110ddaa567da9e605444fc7e53ed5686637d75da3449d3dba9afa5"],[22048,"main","d9f003ffd76ba8fabd289ce56c6398d3b75b2d690aef74bdbd7b46412a6eb3f4"],[21909,"main","37e9fb28299ac19c0e40dd01abca736d59247b4aae81a3d2af494ea64d8fcaca"],[21755,"main","ef1412bd2a093fe6056e4ff636d81c063869e64c6fa08a5d60168aa2aea6c2aa"],[15593,"empty","29c8547207283fd9c5274b8d2bc2d2a4965802566d80b5600f197dad521718bc"],[15070,"empty","15c13df69d219328387c9456a48c00a7c11ac1ccfb2209bbbd82209b024776f0"],[14815,"empty","43dc92b3031c45fb86a7e573463ee3668b681be6caa166aaf10bc07fdaf43162"],[7233,"empty","83154fb06d4dda4b40405b58b6b3acd6c20d37d47aeb39ca4d8393821745447f"],[5464,"empty","7093365755d8b5af322a6fe0291dd6a854a912c6c19599b216e93388dd00822e"],[4956,"empty","9067258566b09ed05f4b224e61f4870c8267f579259b4d76176e9bc1ed3d6eb9"],[4726,"empty","d1aeb11ca5e0a05a0de9788717ac9b2d183791a63657436f6c9ecf4badd721ea"],[3141,"empty","0ac0ea36d58583fda7789580c732d5bbe9b8c88c4005ca8504203eb01654fd7e"],[2650,"empty","38a7c671eeae9c029939d4b3c70d4d214cfe614c5a230cb0e0b0b0ec18c44a15"],[2632,"empty","824a9f55e1845c07b3537e219729dd3494a53ace0d108fc325620051d844f778"],[2631,"main","b9badbeb8e6825d8b1f228cbdab07c211c771a0055d691c80b4fa66259577efb"],[2582,"empty","dea6ecf9b0fe59de7483ffe9d0037b7c950c061f06b9d8696fbc33385075522f"],[2263,"empty","f7f97019cd400ebe88d786ef4b39c5bb4d943411d7e03b9e7c83abdaccb6a7d4"],[1298,"empty","bc68f3d18c71aa8257e584a3c1f0c88bd4a145dd4e7073ecfba46d3cb7831c8b"],[1286,"empty","096c56ee78108d3e3760efcd273f4b847033579112d64a9473a49d50a00e613d"],[1226,"empty","362a13c8125c60a36d25c7281655613eb21ed470a5fa9fac9b93501b73075654"],[1217,"empty","b819f762eb6efdd2997873c41fcee98d76560d59d50f10dc41ccab1d60b0b418"],[1157,"empty","28ee67a7551f77154f3a25b55836e50412a84a7d8662b78201f28c6d02deeaa9"],[1155,"empty","ef744959bf9d984799a64534a93a0e974b1c88cea6305870e2bfd5b2ba2d3d30"],[1050,"empty","ca7b37cc1f012501ced738adbfd2b3e56f148c76f921604fc3f01c1d77e628a2"],[827,"empty","bc6346acd935de0abe740a79ad886ff021170bac02d31ed646b4588668abcfd3"],[741,"empty","0d4bc1040acf95573aa05ff940e51c6b5fd07c3074df8f7ce297307109a81af0"],[714,"empty","93b9f6bc508eac7d9714a3acd2e9eaf8f4043249d616c4d9e87cd548e16e9154"],[395,"empty","2019fd7ae44e3d9eab223629eb54fd5952d5fef0bb6cc1180c5331cd99769d7f"],[291,"empty","36745c3cf5e9dd1d1e5105278e4d9b614628e1f14970a841d80e918f1d162c1d"],[223,"empty","052ced23a68f338e3683305b4ff06b80ecb7d6670ffa540dbc48290462ac08d6"],[197,"empty","7df6cf1fce907a62514f519ffd1151f949bf04843d09496485f7cacef9e1b3df"],[83,"empty","8b420d61da4e79d50ca16a50cf9d30419f4a4366aa52eeaf7955458144fa0e40"]],manual142=[127081,12767,11874,1685,1379],sum142="70b20c57325a4f2f38597d453dfff70b2202a86c1b373526eda179db2cd456b0";
const names142={main:'Основной список',empty:'Без собственного текста',night:'Спокойной ночи'};
const reasons142={missing:'Не найден в ленте',date:'С августа',pin:'Закреп или его ссылка',review:'Неполные данные',keyword:'Слово или хештег',changed:'Изменились данные записи',rights:'Права не подтверждены',link:'Есть ссылка из сохраняемой записи',anchor:'Нужно проверить закреп',unstable:'Различие между проходами',ok:'Совпадает'};
function sample142(p){
 return [p.id,p.date,p.text,p.edited,p.type,p.author,p.ads,p.repost,p.media];
}
async function hash142(value){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
async function audit142(current,previous,access,flags,notice){
 const live=new Map(current.rows.map(p=>[p.id,p])),first=new Map(previous.rows.map(p=>[p.id,p]));
 const targets=new Set(fixed142.map(x=>x[0])),links=new Set(current.anchor.links);
 check(live.size===current.count&&first.size===current.count&&targets.size===1221&&fixed142.length===1221&&
   manual142.length===5&&manual142.every(id=>!targets.has(id))&&await hash142([fixed142,manual142])===sum142,'Список не прошёл контроль. Обновите страницу.');
 const accessOK=['admin','editor'].includes(access.role)&&access.wall==='yes';
 const refs=new Map();
 for(const p of current.rows){
  if(targets.has(p.id))continue;
  const raw=(p.text||'').replace(/[\u200b-\u200f\u2060\ufeff]/g,'').replace(/%(?:25){0,2}([0-9a-f]{2})/ig,(_,x)=>String.fromCharCode(parseInt(x,16)));
  for(const z of raw.matchAll(/-166540421_(\d+)/g)){
   const id=Number(z[1]);
   if(!targets.has(id))continue;
   if(!refs.has(id))refs.set(id,new Set());
   refs.get(id).add(p.id);
  }
 }
 const checks=[];
 for(const [id,part,hash] of fixed142){
  guard();const p=live.get(id),q=first.get(id),back=[...(refs.get(id)||[])];
  let reason='missing';
  if(p){
   const state=classify141(p,links).state;
   if(state!=='candidate')reason=state;
   else if(current.anchor.pins.length!==1||current.anchor.indirect.length)reason='anchor';
   else if(back.length)reason='link';
   else if(!q||JSON.stringify(sample142(q))!==JSON.stringify(sample142(p)))reason='unstable';
   else if(p.author!=='community'||p.type!=='post'||part==='empty'&&p.text.trim()!==''||
      part==='night'&&!p.text.includes('Спокойной ночи, дорогие МногоПутешественники!')||
      await hash142(sample142(p))!==hash)reason='changed';
   else if(!accessOK||p.rights!=='yes'||q.rights!=='yes'||postFlag(flags,id)!=='yes')reason='rights';
   else reason='ok';
  }
  checks.push({id,part,reason,back,flag:postFlag(flags,id)});
  if(checks.length%100===0)notice('Проверено '+checks.length+' из 1 221.');
 }
 guard();
 const ok=checks.filter(x=>x.reason==='ok').length;
 const missing=checks.filter(x=>x.reason==='missing').length;
 const manualVisible=manual142.filter(id=>live.has(id));
 return {checks,manualVisible,counts:{total:live.size,found:1221-missing,ok,missing,hold:1221-missing-ok,remaining:live.size-ok}};
}
let file142='';
const note142=s=>{el('msg142').textContent=s};
function draw142(d){
 const c=d.counts;
 note142('На стене '+c.total+'. Найдено '+c.found+' из 1 221. Совпало и есть права '+c.ok+'.\nТребуют проверки '+c.hold+'. Не найдены '+c.missing+'.\n'+
 'Из 5 репостов отдельно видны '+d.manualVisible.length+'. Их не включаем.\n'+
 'Если убрать только совпавшие записи, останется '+c.remaining+'. Стена не изменена.');
 const map=new Map(d.rows.map(p=>[p.id,p]));
 function paint(){
  const k=el('mode142').value,items=el('items142');
  const arr=k==='manual'?manual142.map(id=>({id,part:'manual'})):d.checks.filter(x=>k==='all'||k==='hold'&&x.reason!=='ok'||k===x.part);
  el('num142').textContent='Записей в разделе · '+arr.length;
  items.replaceChildren();let i=0;
  function more(){
   const lim=Math.min(i+50,arr.length);
   for(;i<lim;i++){
    const x=arr[i],p=map.get(x.id),li=document.createElement('li'),a=document.createElement('a');
    a.textContent='№ '+x.id;a.href='https://vk.ru/wall-'+CLIENT+'_'+x.id;a.target='_blank';a.rel='noopener noreferrer';
    li.append(a,' · '+(k==='manual'?(p?'Есть в ленте':'Не найден в ленте'):names142[x.part]+' · '+reasons142[x.reason]));
    if(p)li.append(' · '+((p.text||'').replace(/\s+/g,' ').slice(0,100)||'без текста'));
    items.append(li);
   }
   el('more142').hidden=i>=arr.length;
  }
  el('more142').onclick=more;more();
 }
 el('mode142').value=c.ok===1221?'all':'hold';el('mode142').onchange=paint;paint();el('list142').hidden=false;
}
async function run142(e){
 if(!e.isTrusted||busy)return;
 busy=true;stopped=false;file142='';lock141(true);
 el('list142').hidden=true;el('save142').disabled=true;el('stop142').disabled=false;
 try{
  const started=new Date().toISOString();
  note142('Подключаюсь к вк…');
  const flags=new Map(),call=session(await accessToken(),flags);
  const access=await readAccess(call);
  const {current,passes,previous}=await scan141(call,note142);
  const audit=await audit142(current,previous,access,flags,note142);
  guard();
  const data={version:'1.42',group:CLIENT,started,at:new Date().toISOString(),cutoff:AUGUST,passes,access,pin:current.anchor,rows:current.rows,control:sum142,...audit};
  file142=JSON.stringify(data);el('save142').disabled=false;
  draw142(data);downloadText('VK-142.txt',file142);
 }catch(e){
  note142(file142?'Сверка завершена. Сохраните отчёт кнопкой ниже.':(e instanceof Halt?e.message:'Сверка прервана. Итог не сформирован.')+' Стена не изменена.');
 }finally{busy=false;lock141(false);el('stop142').disabled=true}
}
function bind142(){
 el('run142').onclick=run142;el('run142').disabled=false;
 el('stop142').onclick=()=>{stopped=true;note142('Останавливаю сверку…')};
 el('save142').onclick=e=>{if(e.isTrusted&&!busy&&file142)downloadText('VK-142.txt',file142)};
 note142('Этот раздел выполняет только проверку.');
}


const fixed143=[[160193,2],[160191,0],[160158,3],[160146,0],[160137,0],[160134,0],[160121,0],[160115,3],[160074,17],[160054,0],[160033,0],[160003,8],[160001,0],[159998,0],[159968,0],[159962,0],[159952,0],[159949,0],[159946,1],[159942,0],[159926,0],[159914,0],[159903,1],[159897,4],[159889,0],[159882,1],[159830,1],[159817,0],[159787,0],[159771,0],[159749,18],[159719,2],[159698,0],[159668,0],[159654,0],[159612,6],[159607,0],[159591,0],[159503,2],[159500,0],[159468,0],[159445,0],[159393,5],[159377,2],[159333,0],[159296,0],[159244,0],[159242,0],[159171,0],[159137,1],[159045,2],[158977,0],[158965,0],[158926,0],[158913,0],[158901,6],[158873,0],[158851,5],[158849,0],[158846,0],[158834,0],[158812,0],[158787,0],[158776,0],[158762,0],[158709,0],[158691,0],[158683,1],[158646,7],[158633,0],[158576,6],[158437,0],[158386,0],[158370,0],[158359,0],[158338,0],[158332,0],[158307,0],[158292,0],[158287,0],[158284,0],[158277,0],[158273,3],[158218,2],[158217,0],[158215,0],[158201,0],[158180,0],[158169,0],[158128,0],[158112,0],[158101,4],[158066,0],[158062,2],[158060,1],[158051,1],[158024,0],[158016,0],[158007,0],[157995,4],[157986,0],[157960,0],[157937,0],[157932,6],[157922,5],[157898,0],[157892,0],[157879,0],[157831,4],[157825,0],[157814,1],[157759,1],[157740,7],[157732,0],[157711,0],[157701,0],[157617,1],[157568,0],[157562,0],[157552,0],[157534,0],[157491,5],[157474,0],[157434,0],[157413,8],[157364,1],[157344,0],[157324,0],[157282,0],[157256,1],[157244,0],[157161,0],[157154,2],[157148,5],[157096,1],[157061,0],[157004,0],[156963,1],[156953,0],[156949,0],[156921,2],[156864,0],[156828,0],[156813,0],[156808,2],[156722,0],[156688,2],[156676,0],[156660,0],[156659,1],[156626,4],[156623,7],[156611,0],[156604,1],[156592,0],[156574,2],[156557,0],[156548,0],[156535,0],[156522,0],[156512,2],[156503,4],[156493,0],[156447,2],[156441,2],[156421,0],[156410,0],[156402,1],[156380,0],[156375,0],[156367,0],[156360,2],[156356,0],[156341,3],[156336,7],[156325,0],[156318,0],[156295,0],[156293,0],[156287,2],[156187,4],[156090,0],[156083,2],[156081,0],[156075,2],[156049,1],[156042,0],[156028,0],[156017,3],[156012,0],[156010,2],[156005,2],[155989,2],[155972,0],[155971,0],[155963,0],[155956,5],[155920,0],[155898,0],[155890,0],[155889,0],[155887,0],[155886,2],[155883,0],[155870,0],[155868,0],[155860,0],[155858,0],[155853,2],[155844,0],[155839,0],[155831,6],[155822,2],[155817,0],[155815,0],[155814,0],[155781,0],[155750,0],[155735,0],[155697,1],[155675,0],[155657,0],[155653,1],[155652,0],[155639,1],[155599,1],[155582,0],[155572,6],[155565,0],[155534,0],[155509,2],[155480,0],[155472,1],[155460,0],[155449,1],[155397,0],[155362,1],[155352,0],[155330,2],[155311,1],[155306,0],[155300,2],[155274,0],[155244,0],[155234,0],[155160,2],[155156,0],[155150,0],[155120,0],[155084,0],[155048,0],[155032,1],[155030,0],[155021,0],[155014,0],[155006,1],[155001,0],[154999,0],[154996,1],[154991,0],[154987,0],[154972,1],[154968,0],[154964,1],[154948,1],[154920,0],[154897,2],[154882,2],[154858,0],[154829,5],[154821,0],[154810,1],[154779,16],[154775,1],[154758,1],[154751,2],[154747,1],[154736,2],[154726,0],[154721,0],[154713,0],[154704,1],[154678,0],[154660,2],[154647,10],[154644,2],[154639,0],[154617,0],[154606,0],[154588,0],[154570,1],[154530,0],[154478,0],[154454,0],[154428,0],[154416,0],[154401,3],[154392,0],[154350,4],[154340,0],[154337,0],[154286,0],[154252,0],[154219,1],[154196,5],[154169,0],[154122,0],[154094,1],[154074,1],[154056,0],[154049,9],[154026,7],[153976,0],[153958,10],[153932,2],[153904,0],[153849,0],[153835,0],[153825,2],[153805,7],[153784,0],[153763,0],[153757,0],[153729,0],[153709,1],[153705,0],[153669,1],[153667,0],[153632,2],[153610,0],[153605,0],[153600,1],[153577,0],[153566,0],[153554,1],[153500,4],[153456,2],[153427,0],[153407,0],[153382,0],[153347,6],[153342,0],[153316,0],[153306,0],[153297,0],[153295,0],[153237,0],[153230,0],[153228,0],[153207,4],[153171,0],[153165,0],[153081,0],[153060,9],[153049,0],[153026,1],[153024,0],[152968,2],[152956,7],[152944,0],[152929,0],[152916,0],[152904,1],[152886,4],[152867,5],[152862,0],[152848,0],[152824,0],[152803,0],[152798,20],[152797,1],[152773,4],[152756,2],[152755,0],[152694,0],[152669,9],[152659,0],[152652,0],[152633,1],[152632,0],[152625,0],[152613,0],[152611,0],[152585,12],[152571,0],[152555,4],[152531,1],[152526,0],[152520,2],[152514,0],[152513,0],[152512,0],[152498,5],[152480,0],[152475,3],[152417,0],[152408,2],[152404,1],[152394,0],[152382,4],[152379,0],[152377,1],[152367,1],[152344,1],[152336,2],[152332,0],[152330,0],[152328,1],[152308,0],[152299,0],[152298,0],[152279,0],[152276,1],[152259,0],[152245,1],[152225,2],[152204,0],[152197,3],[152193,0],[152190,0],[152173,6],[152171,0],[152165,0],[152156,0],[152144,9],[152134,0],[152124,2],[152084,0],[152082,2],[152067,0],[152066,0],[152025,4],[152024,0],[152012,0],[152007,0],[152005,0],[151998,3],[151983,0],[151980,2],[151979,0],[151976,0],[151905,2],[151884,0],[151879,0],[151855,0],[151844,0],[151830,0],[151807,2],[151796,3],[151789,0],[151783,0],[151773,0],[151758,3],[151753,0],[151752,0],[151748,2],[151744,0],[151735,0],[151733,0],[151730,1],[151728,0],[151721,0],[151711,1],[151687,0],[151684,0],[151683,4],[151679,0],[151678,0],[151675,1],[151671,0],[151669,0],[151614,0],[151608,2],[151576,8],[151567,0],[151547,0],[151532,0],[151494,3],[151489,0],[151479,0],[151464,4],[151457,3],[151454,0],[151453,1],[151444,0],[151417,0],[151408,0],[151393,0],[151376,0],[151372,0],[151366,0],[151362,0],[151345,0],[151308,5],[151286,4],[151283,0],[151261,1],[151245,0],[151240,4],[151224,0],[151221,0],[151216,0],[151192,0],[151185,0],[151167,0],[151165,0],[151158,0],[151151,3],[151127,2],[151118,0],[151111,0],[151110,0],[151074,0],[151055,0],[151036,2],[151028,3],[151008,0],[151004,2],[151003,0],[150996,0],[150989,0],[150893,0],[150886,1],[150871,0],[150859,0],[150846,1],[150769,0],[150760,6],[150752,0],[150717,0],[150712,2],[150687,0],[150682,5],[150668,0],[150655,0],[150623,5],[150618,0],[150602,1],[150570,15],[150519,0],[150514,1],[150489,0],[150322,0],[150311,0],[150304,0],[150275,0],[150259,3],[150185,1],[150068,0],[150039,0],[150000,0],[149950,0],[149898,0],[149879,0],[149832,8],[149822,0],[149799,0],[149701,2],[149673,0],[149612,0],[149545,0],[149486,0],[149443,0],[149414,2],[149408,0],[149327,0],[149216,0],[149140,0],[149123,0],[149090,0],[149071,3],[148928,1],[148885,0],[148823,0],[148766,0],[148662,0],[148650,0],[148597,0],[148579,1],[148519,2],[148504,0],[148487,3],[148458,1],[148455,0],[148446,0],[148403,0],[148391,2],[148383,0],[148370,3],[148244,0],[148228,1],[148181,0],[148167,0],[148162,11],[148152,1],[148149,2],[148128,0],[148118,0],[148067,0],[148046,5],[148044,0],[148024,2],[148013,0],[147957,0],[147850,0],[147812,0],[147788,0],[147751,0],[147739,0],[147616,0],[147414,3],[147342,0],[147272,0],[147048,7],[146516,0],[146448,2],[146264,2],[146119,1],[146083,0],[146054,0],[145886,0],[145642,0],[145512,0],[145374,27],[145345,1],[145217,0],[145125,2],[144882,3],[144352,0],[144306,0],[144253,1],[144193,2],[143977,0],[143962,1],[143902,0],[143696,0],[143656,0],[143547,0],[143453,3],[143401,0],[143377,0],[143362,0],[143307,2],[143288,1],[143136,0],[143092,2],[143029,0],[142997,0],[142987,1],[142981,0],[142910,0],[142827,0],[142820,0],[142811,0],[142761,1],[142760,3],[142670,1],[142644,0],[142543,0],[142511,0],[142458,0],[142438,5],[142218,1],[142203,0],[142197,0],[142193,0],[142190,4],[142163,0],[142078,0],[142059,1],[141995,0],[141921,0],[141899,0],[141868,0],[141842,0],[141837,0],[141750,0],[141668,3],[141615,0],[141288,2],[141213,3],[141163,3],[141103,0],[141039,1],[141008,7],[140944,15],[140935,1],[140622,0],[140597,0],[140548,1],[140487,1],[140475,2],[140398,0],[140246,1],[140108,0],[139741,0],[139431,0],[139334,6],[139321,1],[139297,0],[139269,0],[139161,0],[139155,0],[139075,3],[139068,0],[139040,0],[139022,0],[138997,0],[138939,0],[138787,0],[138761,0],[138672,1],[138645,0],[138368,2],[138237,0],[138113,0],[138055,2],[137923,0],[137870,0],[137776,0],[137630,0],[137595,0],[137400,0],[137001,2],[136833,1],[136813,3],[136626,12],[136560,4],[136477,0],[136047,3],[135880,17],[135489,0],[135392,4],[135384,2],[135356,0],[135327,0],[135256,0],[135008,0],[134874,6],[134859,1],[134615,0],[134602,3],[134527,0],[134505,0],[134455,0],[134438,5],[134396,2],[134349,2],[134339,2],[134276,7],[134185,0],[134157,0],[134047,0],[133929,0],[133889,0],[133876,0],[133872,0],[133851,0],[133838,1],[133789,0],[133779,0],[133758,0],[133668,0],[133564,7],[133554,0],[133486,0],[133479,2],[133472,0],[133456,3],[133410,2],[133408,0],[133381,0],[133329,11],[133315,0],[133298,0],[133287,0],[133188,1],[133146,0],[133055,5],[133050,0],[133042,0],[132866,0],[132858,0],[132854,1],[132745,4],[132740,0],[132673,0],[132665,0],[132562,0],[132545,0],[132397,0],[132390,1],[132316,0],[132292,0],[132281,2],[132234,0],[132189,0],[132051,0],[131965,0],[131912,0],[131908,2],[131877,2],[131790,0],[131780,13],[131760,1],[131739,2],[131735,0],[131717,0],[131687,0],[131675,0],[131660,0],[131652,3],[131617,0],[131609,0],[131556,0],[131497,9],[131439,0],[131417,0],[131399,0],[131382,0],[131364,0],[131352,0],[131334,0],[131155,0],[131074,0],[131031,0],[131023,0],[130885,1],[130859,0],[130841,0],[130779,0],[130749,0],[130691,0],[130603,0],[130535,0],[130503,0],[130447,0],[130435,0],[130389,0],[130327,0],[130319,0],[130261,0],[130204,0],[130168,2],[130159,0],[130135,0],[130103,0],[130074,0],[130019,0],[129989,0],[129974,0],[129953,0],[129890,6],[129879,1],[129844,0],[129819,0],[129793,0],[129776,0],[129738,5],[129667,0],[129582,0],[129562,2],[129541,0],[129536,0],[129521,1],[129510,0],[129501,0],[129498,0],[129462,0],[129398,0],[129393,2],[129357,0],[129356,0],[129352,0],[129313,0],[129306,0],[129302,0],[129278,2],[129218,0],[129131,0],[129023,4],[128975,0],[128958,0],[128951,0],[128929,3],[128922,3],[128904,2],[128868,0],[128840,0],[128815,3],[128754,1],[128705,0],[128676,0],[128646,4],[128610,1],[128598,0],[128573,0],[128555,0],[128537,0],[128527,0],[128442,0],[128367,0],[128218,0],[128128,0],[128106,0],[128055,0],[128016,0],[128000,5],[127977,4],[127949,1],[127910,0],[127901,0],[127898,5],[127758,0],[127752,0],[127701,0],[127677,0],[127658,0],[127646,2],[127526,0],[127498,1],[127463,5],[127430,0],[127425,0],[127366,0],[127356,4],[127291,0],[127278,0],[127209,0],[127164,0],[127113,1],[127075,0],[127062,0],[127039,0],[127010,0],[126963,0],[126939,0],[126890,0],[126854,0],[126831,0],[126797,1],[126775,0],[126742,0],[126590,0],[126241,0],[125909,0],[125810,0],[125599,0],[125492,0],[125161,0],[124787,0],[124768,0],[124666,0],[124569,0],[124443,0],[124332,0],[124316,0],[123701,0],[123699,0],[123454,9],[123364,0],[123209,0],[123179,0],[122933,3],[121885,0],[121862,0],[121800,0],[121764,0],[121731,0],[121658,0],[121600,1],[121543,5],[121517,0],[121455,5],[121155,1],[120859,2],[120559,2],[120539,0],[120378,0],[120203,0],[120080,4],[120015,0],[119854,16],[119652,0],[119643,14],[119641,0],[119590,0],[119573,0],[119533,1],[119424,0],[119272,0],[119231,4],[119210,0],[119206,0],[119140,0],[119125,0],[119109,0],[119084,0],[119058,0],[119045,0],[118971,0],[118938,0],[118895,0],[118885,0],[118794,0],[118788,0],[118784,0],[118417,0],[118403,0],[118337,0],[118261,0],[118253,0],[118214,0],[118074,0],[117960,4],[117811,0],[117740,2],[116952,0],[116085,2],[116043,0],[115943,0],[115572,0],[115451,7],[115450,2],[115359,2],[115314,10],[115030,0],[114809,1],[114788,13],[114709,0],[114701,4],[113829,0],[113766,6],[113577,6],[113274,0],[113235,0],[113119,3],[112803,0],[112760,2],[112671,10],[112569,0],[112335,3],[112329,0],[112324,3],[112176,1],[112140,0],[111894,5],[111856,6],[111843,1],[111834,0],[111832,1],[111814,6],[111534,0],[111458,0],[111409,7],[111306,0],[111250,6],[110930,0],[110834,0],[110472,6],[110076,2],[109952,7],[109884,4],[109843,0],[109771,4],[109663,0],[109612,2],[109279,1],[109194,1],[108952,1],[108781,0],[108561,1],[108325,6],[107828,13],[107395,5],[107329,10],[107286,12],[106768,0],[106421,19],[105920,3],[105513,6],[105464,1],[105448,1],[105298,0],[105038,21],[104777,2],[104318,4],[104052,5],[104033,3],[104012,1],[104010,3],[102071,0],[102019,0],[101878,0],[101851,0],[101761,0],[101711,0],[101424,0],[101291,0],[101210,0],[101024,0],[100821,0],[100731,0],[100576,0],[100216,0],[99521,0],[99269,0],[99268,0],[99267,0],[98563,0],[96024,0],[95830,0],[94930,0],[93947,0],[93322,0],[92324,0],[91796,0],[91626,0],[91268,0],[87355,0],[83832,0],[79595,0],[79542,0],[78874,5],[74634,1],[74625,0],[74224,0],[72643,0],[72149,0],[71850,0],[71670,0],[71540,0],[71391,0],[71340,0],[71200,0],[71087,0],[71086,0],[70987,0],[70182,0],[64412,0],[64236,0],[61313,0],[61216,0],[60668,0],[60085,0],[60021,0],[59842,0],[59803,0],[59596,0],[59351,0],[59253,0],[59236,0],[59085,0],[58905,0],[58766,0],[58727,0],[58697,0],[58675,0],[58121,0],[48512,3],[46490,6],[44918,0],[41575,0],[37241,0],[35881,0],[35087,0],[31807,0],[31805,0],[31709,0],[30991,0],[30607,0],[26337,0],[22976,0],[22830,15],[22687,2],[22445,0],[22328,0],[22180,3],[22048,0],[21909,0],[21755,0],[15593,0],[15070,0],[14815,0],[7233,0],[5464,0],[4956,0],[4726,0],[3141,0],[2650,0],[2632,0],[2631,0],[2582,0],[2263,0],[1298,0],[1286,0],[1226,0],[1217,0],[1157,0],[1155,0],[1050,2],[827,0],[741,0],[714,0],[395,0],[291,0],[223,0],[197,0],[83,1]],pin143={"pins":[166777],"links":[163478,163540,163787,165328,165796,165921,165949,165951,166040,166271,166356,166476,166579,166759,166777],"indirect":[]},sig143="6f07aba2a7ddcd545215633d03c0e689b33533c99db1932765d3a88bc2bd9acd",sum143="56463fcc6d36befea1627516c5652c141887618abfca34b1252da9a0567c6588";
const id143=new Map(fixed143),refs143=new Map(fixed142.map(t=>[t[0],t])),details143=new WeakMap();
const key143='vk143:'+CLIENT+':'+sum143;
const msg143=s=>el('msg143').textContent=s,status143=s=>el('status143').textContent=s;
let ready143=null,report143='',logFile143='',unlock143=false,rev143=0;
const same143=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const now143=()=>new Date().toISOString();
const why143={...reasons142,details:'Нет точных данных вложения или репоста',direct:'Данные по номеру не совпали с лентой',comments:'Изменилось число комментариев',history:'Уже есть в журнале',denied:'Код вк 210',source:'Не совпадают автор или тип',permission:'Нет права администратора'};
async function validate143(){
 check(sent1431.size===26&&watch1431.every(id=>sent1431.has(id))&&CLIENT===166540421&&APP===54897590&&fixed143.length===1209&&id143.size===1209&&!id143.has(158476)&&
 fixed143.every(([id,n])=>positive(id)&&refs143.has(id)&&!manual142.includes(id)&&Number.isSafeInteger(n)&&n>=0)&&
 await hash142([fixed143,pin143])===sum143&&await hash142([fixed142,manual142])===sum142,'Ошибка контрольного списка.');
}
function extra143(p){
 if((p.attachments!=null&&!Array.isArray(p.attachments))||(p.copy_history!=null&&!Array.isArray(p.copy_history)))return null;
 const links=[],sources=[];
 for(const a of p.attachments||[]){
  const x=a?.[a.type];
  if(a?.type==='link'){
   if(typeof x?.url!=='string'||!x.url.trim())return null;
   links.push(x.url);
  }else if(!['photo','video','audio','poll'].includes(a?.type)||!positive(x?.id)||!Number.isSafeInteger(x?.owner_id)||x.owner_id===0)return null;
 }
 for(const x of p.copy_history||[]){
  if(!positive(x?.id)||!Number.isSafeInteger(x?.owner_id)||x.owner_id===0)return null;
  sources.push([x.owner_id,x.id]);
 }
 return {links,sources};
}
function ledger143(){
 const raw=localStorage.getItem(key143),log=raw===null?[]:JSON.parse(raw);
 check(Array.isArray(log)&&log.length<=1209&&new Set(log.map(x=>x.id)).size===log.length&&
 log.every(x=>x&&id143.has(x.id)&&typeof x.at==='string'&&['pending','accepted','confirmed','visible','unknown','210','error'].includes(x.state)),'Повреждён журнал. Запуск заблокирован.');
 return log;
}
function persist143(log){
 const s=JSON.stringify(log);localStorage.setItem(key143,s);
 check(localStorage.getItem(key143)===s,'Журнал не сохранился. Остановка.');
}
function access143(access){
 return access.role==='admin'&&access.wall==='yes'&&access.errors.length===0;
}
function matchPin143(anchor){
 check(same143(anchor,pin143),'Закреп или его ссылки изменились. Нужна проверка.');
}
function outside143(rows,approved){
 const protectedIDs=new Set();
 const inverse=new Map();
 for(const p of rows){
  const s=norm141(typeof p.text==='string'?p.text:'').replace(/%(?:25){0,2}([0-9a-f]{2})/ig,(_,x)=>String.fromCharCode(parseInt(x,16)));
  for(const z of s.matchAll(/-166540421_(\d+)/g)){
   const id=Number(z[1]);if(!approved.has(id)||id===p.id)continue;
   if(!inverse.has(p.id))inverse.set(p.id,[]);
   inverse.get(p.id).push(id);
  }
 }
 const queue=[...inverse.keys()].filter(id=>!approved.has(id));
 for(const k of queue)for(const id of inverse.get(k)||[])if(!protectedIDs.has(id)){protectedIDs.add(id);queue.push(id)}
 return protectedIDs;
}
async function direct143(call,ids,callback){
 let res;
 try{res=await call('wall.getById',{posts:ids.map(id=>'-'+CLIENT+'_'+id).join(',')})}
 catch(e){
  guard();if(!e.denied210)throw e;
  if(ids.length===1){await callback(ids[0],null,true);return}
  for(const id of ids)await direct143(call,[id],callback);
  return;
 }
 const list=items(res);
 check(Array.isArray(list)&&list.length<=ids.length&&(res.count==null||res.count===list.length)&&list.every(p=>p?.owner_id===-CLIENT&&ids.includes(p.id))&&new Set(list.map(p=>p.id)).size===list.length,'Неполный или чужой ответ вк по номерам.');
 const map=new Map(list.map(p=>[p.id,p]));
 for(const id of ids)await callback(id,map.get(id),false);
}
async function inspect143(id,p,extra,flags,direct=false){
 if(!p||p.id!==id||p.deleted)return 'missing';
 if(!id143.has(id)||p.ads||p.type!=='post'||p.author!=='community'&&!(direct&&p.author==='unknown'))return 'source';
 const state=classify141(p,new Set(pin143.links)).state;
 if(state!=='candidate')return state;
 if(p.rights!=='yes'||postFlag(flags,id)!=='yes')return 'rights';
 if(p.comments!==id143.get(id))return 'comments';
 const q=p.author==='unknown'?{...p,author:'community'}:p;
 if(await hash142(sample142(q))!==refs143.get(id)[2])return 'changed';
 if(extra==null)return 'details';
 return 'ok';
}
async function checkDirect143(id,raw,denied,expected,flags){
 if(denied)return 'denied';
 if(!raw||raw.is_deleted)return 'missing';
 if(raw.owner_id!==-CLIENT||raw.id!==id||raw.is_pinned||raw.marked_as_ads)return 'direct';
 const extra=extra143(raw),reason=await inspect143(id,summarize(raw),extra,flags,true);
 return reason==='ok'&&!same143(extra,expected)?'direct':reason;
}
function pinHead143(head){
 check(positive(head?.count)&&Array.isArray(head.items)&&head.items.length===Math.min(head.count,100)&&
 head.items.every(p=>p?.owner_id===-CLIENT&&positive(p.id))&&new Set(head.items.map(p=>p.id)).size===head.items.length,'Нет данных начала стены.');
 matchPin143(pin370(head.items.filter(p=>p.is_pinned)));
}
async function prepare143(){
 await validate143();
 const flags=new Map(),call=session(await accessToken(),flags),access=await readAccess(call);
 const {current,passes,previous}=await scan141(call,msg143);
 matchPin143(current.anchor);
 const audit=await audit142(current,previous,access,flags,msg143);
 const rows=new Map(current.rows.map(p=>[p.id,p])),old=new Map(previous.rows.map(p=>[p.id,p]));
 const checks=audit.checks.filter(c=>id143.has(c.id)).map(c=>({...c,comments:id143.get(c.id)}));
 const log=ledger143(),used=new Set([...sent1431,...log.map(x=>x.id)]),extras=new Map();
 const prior=await previous1431(call,log,rows);
 check(checks.length===1209,'Не совпадает состав списка.');
 for(const c of checks){
  guard();const id=c.id,p=rows.get(id),q=old.get(id),extra=details143.get(p);
  if(used.has(id))c.reason='history';
  if(c.reason!=='ok')continue;
  if(!access143(access))c.reason='permission';
  else if(q.comments!==c.comments)c.reason='comments';
  else if(!same143(extra,details143.get(q)))c.reason='unstable';
  else c.reason=await inspect143(id,p,extra,flags);
  if(c.reason==='ok')extras.set(id,extra);
 }
 const batch=checks.filter(c=>c.reason==='ok'),map=new Map(batch.map(c=>[c.id,c]));
 for(let i=0;i<batch.length;i+=20){
  guard();msg143('Проверка по номерам · '+i+' из '+batch.length);
  await direct143(call,batch.slice(i,i+20).map(c=>c.id),async(id,p,denied)=>{
   map.get(id).reason=await checkDirect143(id,p,denied,extras.get(id),flags);
  });
 }
 const head=await call('wall.get',{owner_id:-CLIENT,count:100,offset:0,filter:'all'});
 pinHead143(head);
 const back=outside143([...current.rows,...head.items],new Set(checks.filter(c=>c.reason==='ok').map(c=>c.id)));
 for(const c of checks)if(c.reason==='ok'&&back.has(c.id))c.reason='link';
 const approved=checks.filter(c=>c.reason==='ok').map(c=>c.id);
 const comments=approved.reduce((s,id)=>s+id143.get(id),0);
 guard();
 const data={version:'1.43.1',at:now143(),group:CLIENT,control:sum143,passes,access,pin:current.anchor,total:current.count,checks,approved,comments,history:log.length,blocked:used.size,prior};
 return {data,extras,created:Date.now(),log};
}


// The first 26 records were already sent in 1.43. Never send these IDs again.
const sent1431=new Set(fixed143.slice(0,26).map(x=>x[0]));
const watch1431=[160193,159882];
const labels1431={visible:'есть на стене',absent:'не найден в ленте и по номеру',unknown:'нет однозначного результата'};
function response1431(r,rejected){
 const kind=rejected?'rejected':r?.response===1?'one':r?.response==null?'empty':typeof r.response;
 const codes=[r,r?.error,r?.error_data,r?.error?.error_reason,r?.error_data?.error_reason]
  .map(x=>x?.error_code).filter(x=>Number.isSafeInteger(x)&&x>0&&x<100000);
 const distinct=[...new Set(codes)],n=distinct.length===1?distinct[0]:null;
 const accepted=!rejected&&r?.response===1&&!r.error&&!r.error_data&&!r.error_code&&!distinct.length;
 const state=accepted?'accepted':n===210&&r?.response==null?'210':n!=null?'error':'unknown';
 return {state,kind,code:n==null?'':' Код вк '+n+'.'};
}
async function lookup1431(call,id){
 guard();
 try{
  let result='unknown';
  await direct143(call,[id],async(k,p,denied)=>{
   if(denied)result='denied';
   else if(!p||enabled(p.is_deleted))result='absent';
   else if((p.is_deleted==null||p.is_deleted===0||p.is_deleted===false)&&positive(p.date))result='visible';
  });
  guard();return result;
 }catch(e){
  guard();if(!(e instanceof ReadError))throw e;
  // Only a failed read of the uncertain ID is isolated. The next write still
  // requires a valid community, pin, permissions and fresh post fingerprint.
  return 'unavailable';
 }
}
async function recheck1431(call,id,reads=[]){
 for(const delay of [1100,2400]){
  guard();await new Promise(r=>setTimeout(r,delay));guard();
  reads.push(await lookup1431(call,id));
 }
 return reads.every(x=>x==='visible')?'visible':reads.every(x=>x==='absent')?'absent':'unknown';
}
async function previous1431(call,log,rows){
 const ids=new Set(watch1431);
 for(const x of log)if(x.state!=='confirmed'||rows.has(x.id))ids.add(x.id);
 const records=[];
 for(const id of ids){
  const feed=rows.has(id)?'visible':'absent',reads=[];
  msg143('Перепроверяю № '+id+' без удаления…');
  const status=await recheck1431(call,id,reads);
  records.push({id,feed,reads,result:feed===status?status:'unknown'});
 }
 return records;
}
async function after1431(call,entry,log){
 const accepted=entry.state==='accepted';
 entry.reads=[];
 if(accepted){
  const first=await lookup1431(call,entry.id);
  entry.reads.push(first);
  if(first==='absent'){entry.state='confirmed';persist143(log);return}
 }
 status143('№ '+entry.id+' · проверяю ещё два раза. Повторного удаления не будет.');
 entry.result=await recheck1431(call,entry.id,entry.reads);
 entry.state=entry.result==='visible'?'visible':'unknown';
 persist143(log);
}


function arm143(){
 el('confirm143').hidden=true;el('yes143').disabled=true;
 const n=ready143?.data.approved.length;
 el('delete143').disabled=busy||!n||!unlock143||!el('accept143').checked||el('count143').value!==String(n);
}
function reset143(){
 el('confirm143').hidden=true;el('yes143').disabled=true;
 ready143=null;unlock143=false;rev143++;
 el('accept143').checked=false;el('count143').value='';el('file143').value='';
 for(const id of ['count143','file143','accept143','delete143'])el(id).disabled=true;
}
function draw143(data){
 const n=data.approved.length;
 msg143('На стене '+data.total+'. Прошли проверку '+n+' из 1 209. Вне запуска '+(1209-n)+'.\nСверка завершена. Стена не изменена.');
 msg143(el('msg143').textContent+'\nУже отправлялись '+data.blocked+'. Повтора не будет.\n'+data.prior.slice(0,2).map(x=>'№ '+x.id+' · '+labels1431[x.result]).join('\n'));
 const ol=el('preview143');ol.replaceChildren();
 for(const c of [...data.checks].sort((a,b)=>Number(a.reason==='ok')-Number(b.reason==='ok'))){
  const li=document.createElement('li'),a=document.createElement('a');
  a.href='https://vk.ru/wall-'+CLIENT+'_'+c.id;a.rel='noopener noreferrer';a.target='_blank';a.textContent='№ '+c.id;
  li.append(a,' · '+names142[c.part]+' · '+why143[c.reason]);ol.append(li);
 }
 el('view143').hidden=false;
 status143(n?'К удалению '+n+'. Комментариев под ними '+data.comments+'. Сверка действует 15 минут.':'Нет записей для запуска.');
 el('delete143').textContent='Удалить по списку · '+n;
}
async function run143(e){
 if(!e.isTrusted||busy)return;
 busy=true;stopped=false;lock141(true);reset143();report143='';
 el('view143').hidden=true;el('save143').disabled=true;el('stop143').disabled=false;
 status143('Удаление заблокировано до завершения сверки.');msg143('Проверяю доступ и состав списка…');
 try{
  const result=await prepare143();guard();
  draw143(result.data);
  report143=JSON.stringify(result.data);el('save143').disabled=false;
  if(result.data.approved.length){ready143=result;el('file143').disabled=false}
  downloadText('VK-143-1.txt',report143);
 }catch(e){msg143(report143?'Сохраните отчёт кнопкой ниже.':(e instanceof Halt?e.message:'Сверка прервана. Проверьте доступ к локальному журналу.')+' Стена не изменена.')}
 finally{busy=false;lock141(false);el('stop143').disabled=true}
}
async function unlockFile143(e){
 if(!e.isTrusted||busy||!ready143)return;
 const rev=++rev143,plan=ready143;
 unlock143=false;el('count143').value='';el('accept143').checked=false;
 el('count143').disabled=el('accept143').disabled=true;arm143();
 const file=el('file143').files[0];
 try{
  check(file&&file.size>0&&file.size<20000000,'Нужен исходный файл VK-142.txt.');
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
  if(rev!==rev143||ready143!==plan)return;
  check(hash===sig143,'Файл не совпадает. Нужен исходный VK-142.txt.');
  unlock143=true;el('count143').disabled=el('accept143').disabled=false;
  status143('Исходный файл совпал. К удалению '+plan.data.approved.length+'. Комментариев под ними '+plan.data.comments+'.');
 }catch(e){if(rev===rev143)status143(e instanceof Halt?e.message:'Ошибка чтения файла.')}
}
async function perform143(plan,out){
 const {data,extras}=plan,allow=new Set(data.approved);
 check(allow.size>0&&allow.size<=1209&&allow.size===data.approved.length&&same143(data.approved,data.checks.filter(c=>c.reason==='ok').map(c=>c.id))&&data.approved.every(id=>id143.has(id)&&!sent1431.has(id)&&extras.has(id)),'Список изменился.');
 await validate143();guard();
 const log=ledger143();check(same143(log,plan.log)&&log.every(x=>!allow.has(x.id)),'Изменился журнал. Повторите сверку.');
 out.log=log;persist143(log);
 const flags=new Map(),token=await accessToken(),call=session(token,flags);
 async function rights(){check(access143(await readAccess(call)),'Нет подтверждения прав администратора.')}
 await rights();status143('Проверяю стену и закреп перед запуском…');
 const current=await feed(call,'all',status143);
 check(current.stable,'Лента менялась при чтении. Повторите сверку.');
 matchPin143(current.anchor);
 const rows=new Map(current.rows.map(p=>[p.id,p])),eligible=new Set(allow);
 function skip(id,reason){out.skips.push({id,reason});eligible.delete(id)}
 for(const id of allow){
  guard();const p=rows.get(id),extra=details143.get(p);
  const reason=await inspect143(id,p,extra,flags);
  if(reason!=='ok')skip(id,reason);
  else if(!same143(extra,extras.get(id)))skip(id,'details');
 }
 for(const id of outside143(current.rows,eligible))skip(id,'link');
 let done=0;
 for(const [i,id] of data.approved.entries()){
  guard();if(!eligible.has(id))continue;
  status143('№ '+id+' · '+(i+1)+' из '+allow.size+'. Подтверждено за запуск '+done+'. Пропущено '+out.skips.length+'.');
  if(i%20===0)await rights();
  const head=await call('wall.get',{owner_id:-CLIENT,count:100,offset:0,filter:'all'});
  pinHead143(head);
  for(const k of outside143(head.items,eligible))skip(k,'link');
  if(!eligible.has(id))continue;
  let reason;
  await direct143(call,[id],async(k,p,denied)=>{reason=await checkDirect143(k,p,denied,extras.get(k),flags)});
  if(reason!=='ok'){skip(id,reason);continue}
  await new Promise(resolve=>setTimeout(resolve,Math.max(0,next-Date.now())));
  guard();
  check(plan===ready143&&unlock143&&CLIENT===166540421&&allow.has(id)&&eligible.has(id)&&id143.has(id)&&!sent1431.has(id)&&!pin143.links.includes(id)&&
    !log.some(x=>x.id===id)&&same143(ledger143(),log),'Список или журнал изменился. Остановка.');
  const entry={id,at:now143(),state:'pending',hidden:document.hidden===true};
  log.push(entry);persist143(log);
  next=Date.now()+650;
  let r,rejected=false;
  try{r=await timed(bridge.send('VKWebAppCallAPIMethod',{method:'wall.delete',params:{owner_id:-CLIENT,post_id:id,access_token:token,v:'5.199'}}),25000)}
  catch(e){r=e;rejected=true}
  Object.assign(entry,response1431(r,rejected));
  entry.ms=Math.max(0,Date.now()-Date.parse(entry.at));
  persist143(log);guard();
  if(entry.state==='210'){skip(id,'denied');continue}
  check(entry.state!=='error','Остановка по № '+id+'.'+entry.code+' Повтора не будет.');
  await after1431(call,entry,log);
  guard();
  if(entry.state==='confirmed')done++;
  else{
   skip(id,entry.result||'unknown');
   // Never retry a write. Revalidate access and the pinned post before moving on.
   await rights();
  }

 }
 guard();status143('Проверяю остаток по всей стене…');
 const last=await feed(call,'all',status143);
 check(last.stable,'Итоговая лента менялась. Сохраните журнал и повторите сверку.');
 const present=new Set(last.rows.map(p=>p.id));
 out.final={total:last.count,present:fixed143.filter(([id])=>present.has(id)).map(([id])=>id),review:log.filter(x=>x.state!=='confirmed'||present.has(x.id)).map(x=>({id:x.id,visible:present.has(x.id),state:x.state}))};
}
function ask143(e){
 arm143();if(!e.isTrusted||el('delete143').disabled||busy)return;
 el('question143').textContent='Удалить со стены сообщества № 166540421 записи по списку? Записей '+ready143.data.approved.length+', комментариев '+ready143.data.comments+'. Восстановление не гарантировано.';
 el('yes143').disabled=false;el('confirm143').hidden=false;
}
async function launch143(e){
 if(!e.isTrusted||busy||el('confirm143').hidden||el('yes143').disabled)return;
 arm143();if(el('delete143').disabled)return;
 const plan=ready143;
 const out={version:'1.43.1',group:CLIENT,control:sum143,started:now143(),approved:plan.data.approved,log:null,skips:[],final:null};
 busy=true;stopped=false;rev143++;lock141(true);
 for(const id of ['count143','accept143','file143','delete143','log143'])el(id).disabled=true;
 el('pause143').disabled=false;
 try{
  check(Date.now()>=plan.created&&Date.now()-plan.created<=900000,'Сверка устарела. Выполните её заново.');
  check(navigator.locks?.request,'Нет блокировки вкладок. Запуск запрещён.');
  await navigator.locks.request('vk-wall-'+CLIENT,{ifAvailable:true},async lock=>{
   check(lock,'Операция в другой вкладке.');guard();await perform143(plan,out);
  });
  out.outcome='Обход завершён.';
 }catch(e){out.outcome=e instanceof Halt?e.message:'Остановка. Проверьте локальный журнал.'}
 finally{
  reset143();busy=false;lock141(false);el('pause143').disabled=true;
  msg143('Для актуального результата повторите сверку без удаления.');
  out.at=now143();
  out.confirmed=(out.log||[]).filter(x=>x.state==='confirmed'&&!out.final?.present.includes(x.id)).length;
  logFile143=JSON.stringify(out);el('log143').disabled=false;
  status143(out.outcome+' Подтверждено по журналу '+out.confirmed+' из 1 209. Пропущено за запуск '+out.skips.length+'.'+(out.final?' В ленте из списка '+out.final.present.length+'.':' Итоговая лента не сверена.'));
  try{downloadText('VK-143-1-log.txt',logFile143)}catch{status143(el('status143').textContent+' Сохраните журнал кнопкой ниже.')}
 }
}
function bind143(){
 el('run143').onclick=run143;el('run143').disabled=false;
 el('stop143').onclick=()=>{stopped=true;msg143('Останавливаю сверку…')};
 el('save143').onclick=e=>{if(e.isTrusted&&!busy&&report143)downloadText('VK-143-1.txt',report143)};
 el('file143').onchange=unlockFile143;el('count143').oninput=arm143;el('accept143').onchange=arm143;
 el('delete143').onclick=ask143;el('yes143').onclick=launch143;el('no143').onclick=arm143;
 el('pause143').onclick=()=>{stopped=true;status143('Останавливаю. Отправленный запрос может выполниться.')};
 el('log143').onclick=e=>{if(e.isTrusted&&!busy&&logFile143)downloadText('VK-143-1-log.txt',logFile143)};
 msg143('Можно начинать. Сверка не меняет стену.');
}

async function init(){
 check(bridge?.send&&window!==window.parent&&new URLSearchParams(location.search).get('vk_app_id')===String(APP),'Откройте приложение внутри вк.');
 await timed(bridge.send('VKWebAppInit'),15000);
 bind143();bind142();bind141();bind139();el('run').onclick=run;el('run').disabled=false;
 el('stop').onclick=()=>{stopped=true;show('Останавливаю сверку…')};
 el('save').onclick=e=>{if(e.isTrusted&&!busy&&saved)downloadText('VK-138.txt',saved)};
 show('Готово к проверке без удаления.');
}
init().catch(e=>{const m=e instanceof Halt?e.message:'Нет подключения к вк.';show(m);message139(m);note141(m);note142(m);msg143(m)});

})();