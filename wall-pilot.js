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
 const detail=['вк · версия 1.11 · группа 166540421 · '+new Date().toISOString(),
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
 return {summary,detail:['вк · версия 1.11 · группа '+CLIENT+' · '+new Date().toISOString(),summary,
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
 [131940,["анонсами",null]],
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
 [108874,["цены",null]],
 [108784,["цене",null]],
 [108674,["ссылки","e35353e46a283a23c9131711e3f084b7b1e6b7643b46b421153dda963b0c2b83"]],
 [108436,["цен","9d84b35643cab3cb31e3df1ed7836d0daced97f32d6d82677fec1ee9e4d4991a"]],
 [106348,["ссылки","d216a7bc8aed3948141b1da3cbd03e49dc0ec26141fa7009276064a9b850da3d"]],
 [104900,["цены","2829bbf3c465e59adccb31e582dbf17ab4d316978b06f258734d57f8d75b9c00"]]
]);
const reviewIds=Object.freeze([...originalIds,...extraRefs.keys()]);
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
 if(!previewMatch({...p,from_id:p.from_id??-CLIENT},except,published,pattern))return 'чужое фото или неполные данные вложений';
 return '';
}
async function inspectAll(call,except,notify){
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
   if(left)reasons.push('лента — '+left);
   if(right)reasons.push('по номеру — '+right);
   if(complete(a)&&complete(b)&&!same)reasons.push('ответы вк различаются');
   if(ref&&word!==ref[0])reasons.push('другое совпадение, ожидалось «'+ref[0]+'»');
   if(historical!=='совпадает')reasons.push(historical);
   const denied=[a,b].some(x=>x?.can_delete===0||x?.can_delete===false);
   const ok=!reasons.length&&same;
   const current=!!(same&&!left&&!right);
   const row={id,source:ref?'склонения':'исходный',word,previous:ref?.[0]||null,current,ok,historical,
     left,right,denied,reasons,feed:snap(a),direct:same?'совпадает с лентой':snap(b)};
   result.push(row);
   lines.push('№ '+id+' · '+(word||'—')+' · '+(ok?'совпадает':reasons.join('. '))+(denied?' · только просмотр':''));
 }
 const n=fn=>result.filter(fn).length;
 const gaps=reviewIds.filter(id=>!direct.has(id)||!feed?.observed.has(id));
 const summary=[feedError||errors.size||gaps.length?'Сверка неполная.':'Сверка завершена.',
   feed?'Прочитано публикаций в ленте '+feed.total+'.':'Лента недоступна. '+feedError,
   'Прошли фильтры в обоих ответах с одинаковым текстом и датой — '+n(r=>r.current)+' из 209.',
   'Подтверждены также по сохранённой копии — '+n(r=>r.ok)+'. Требуют проверки — '+n(r=>!r.ok)+'.',
   'Исходный список — '+n(r=>r.ok&&r.source==='исходный')+' из 109. Склонения — '+n(r=>r.ok&&r.source==='склонения')+' из 100.',
   'Нет сохранённого текста для сравнения у трёх записей. Отсутствие в ответе не подтверждает удаление.',
   ...(gaps.length?['Не получены в одном или обоих ответах — '+gaps.length+'. Номера '+gaps.slice(0,12).join(', ')+(gaps.length>12?'…':'.')]:[])].join('\n');
 const detail=['вк · версия 1.11 · группа '+CLIENT+' · '+new Date().toISOString(),summary,...lines].join('\n');
 return {summary,detail,report:detail+'\nДанные для сверки · одна запись JSON на строку\n'+result.map(r=>JSON.stringify(r)).join('\n')};
}
class UnstableFeed extends Halt {}
class ReadError extends Halt {}
class Stopped extends Halt {}
if(typeof module!=='undefined'&&module.exports&&typeof window==='undefined'){
 module.exports={diagnostics,scan,originalIds,difference,cases,ReadError,match,formOnly,nineIds,reviewIds,reviewReason};return;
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
let nineMode=false,fullMode=false;
let busy=false,stop=false,next=0,report='',records=[],total=0,except=new Set(),pending=null,checkedAt=0,failed=false;
const done=new Set(),omitted=new Set();
const selected=()=>records.filter(r=>!done.has(r.id)&&!omitted.has(r.id));
function guard(){if(stop)throw new Stopped('Остановлено.')}
function proof(){return pending?.rest?String(pending.queue.length):String(pending?.queue[0].id)}
function refresh(){
 const hold=busy||!!pending, n=selected().length;
 el('All').disabled=el('Nine').disabled=el('Scan').disabled=el('Skip').disabled=hold;
 el('Stop').disabled=!busy||stop;
 el('Halt').hidden=!busy||stop;
 el('Save').disabled=hold||!report;
 el('Save').textContent=fullMode?'Сохранить отчёт 209 с текстами TXT':'Сохранить отчёт TXT';
 el('Hint').textContent=fullMode?'Файл содержит номера, даты, результаты и доступные тексты записей. Сохраняется на вашем устройстве.':'В отчёте только номера и результаты сверки.';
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
 fullMode=false;nineMode=false;el('Title').textContent='Отчёт по всем 109 записям';el('Detail').open=false;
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
   const fullRead=!manage&&!confirmed.length&&(feed||method==='wall.getById'&&reviewQueries.includes(params.posts));
   check(fullMode?fullRead:nineMode?auditOnly:feed||direct||role||write,'Запрос запрещён.');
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
el('All').onclick=async e=>{
 if(!e.isTrusted||busy||pending)return;
 clearPlan();fullMode=true;
 el('Title').textContent='Отчёт по всем 209 записям';
 await run(false,[],async call=>{
   check(window.reviewedVK?.length===109&&window.crypto?.subtle,'Проверка сохранённых копий недоступна. Обновите страницу.');
   const result=await inspectAll(call,excludes(window.LIST,el('Skip').value),show);
   guard();report=result.report;el('Audit').textContent=result.detail;el('Detail').hidden=false;el('Detail').open=true;
   show(result.summary);
 });
};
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
el('Save').onclick=()=>{if(report&&!busy&&!pending)download(fullMode?'VK-audit-209.txt':nineMode?'VK-audit-9.txt':'VK-audit-109.txt','\ufeff'+report,'text/plain')};
el('Export').onclick=()=>{if(!busy&&!pending&&selected().length)download('VK-plan-'+new Date().toISOString().slice(0,10)+'.html',html(selected(),total),'text/html')};
if(!bridge?.send||!window.parent||window.parent===window||new URLSearchParams(location.search).get('vk_app_id')!==String(APP)){
 show('Откройте приложение № '+APP+' внутри вк.');return;
}
refresh();show('Проверка не меняет стену. Для удаления нужно отдельное подтверждение.');
})();
