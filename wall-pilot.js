(()=>{
'use strict';
const APP=54897590, LAB=243347949, CLIENT=166540421, CUT=Date.parse('2026-12-01T00:00:00+03:00')/1000;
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


const items=r=>Array.isArray(r)?r:r?.items;
function excludes(list,extra){
 check(list?.gid===CLIENT&&Array.isArray(list.keep)&&list.keep.length>=3870&&list.keep.every(positive),'Отсутствует прежний список защищённых номеров.');
 const ids=extra.split(/[\s,;]+/).filter(Boolean);
 check(ids.every(s=>/^[1-9]\d*$/.test(s)&&positive(Number(s))),'Укажите только номера постов через запятую.');
 return new Set([...list.keep,...ids.map(Number)]);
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

class UnstableFeed extends Halt {}
class ReadError extends Halt {}
class Stopped extends Halt {}

function code(e){
 const x=e?.error_data?.error_reason||e?.error_data||e?.error||e;
 return Number.isInteger(x?.error_code)?' Код вк '+x.error_code+'.':'';
}
function timed(job,ms){
 let timer;
 return Promise.race([job,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new ReadError('вк не ответил вовремя.')),ms)})]).finally(()=>clearTimeout(timer));
}

const manifest='663c5a868751fce0e432f6a34fb383c8d16c157e7fdd9689c27f78221f5ad0e7';

async function validateIds(){
 validatePlan(window.LIST);
 const input=new TextEncoder().encode(JSON.stringify([expected,permanent,window.LIST.keep]));
 const bytes=await window.crypto.subtle.digest('SHA-256',input);
 check(Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')===manifest,
   'Список изменился.');
}

const DONE=162273, OCT=Date.parse('2026-10-01T00:00:00+03:00')/1000;
const price=/(?:^|[^\p{L}\p{M}\p{N}_])цена(?![\p{L}\p{M}\p{N}_])/iu;
const reviewTag=/#\s*отзывы_?мп(?![\p{L}\p{M}\p{N}_])/giu;
const reviewWord=/(?:^|[^\p{L}\p{M}\p{N}_])отзыв(?:ы|а|ов|у|е|ом|ами|ам|ах)?(?![\p{L}\p{M}\p{N}_])/iu;
const wordOf=s=>(hits.exec(s)||inflections.exec(s))?.[1]?.toLowerCase()||'';
function classify(p,except){
 const s=normalize(typeof p.text==='string'?p.text:'');
 const word=wordOf(s),stripped=s.replace(reviewTag,' '),tagged=stripped!==s;
 const literal=price.test(s),possible=literal&&(tagged||reviewWord.test(s));
 const base={id:p.id,date:p.date,word,price:literal,review:possible,prior:expected.includes(p.id),period:p.date>=OCT?'octNov':'earlier'};
 const decide=(decision,note)=>({...base,decision,note});
 const keep=msg=>decide('keep',msg),ask=msg=>decide('check',msg);
 if(p.id===DONE)return p.is_deleted?decide('done','Ранее обработан'):ask('Ранее обработанный номер вновь виден');
 if(p.is_deleted)return keep('Недоступная запись');
 if(!positive(p.date)||typeof p.text!=='string')return ask('Неполная дата или текст');
 if(p.date>=CUT)return keep('С 1 декабря');
 if(permanent.includes(p.id))return keep(byId.get(p.id).label);
 if(nineIds.includes(p.id))return ask('Ранее отсутствовавший номер появился снова');
 if(except.has(p.id))return keep('Защищённый номер');
 if(p.is_pinned)return keep('Закреп');
 if(p.copy_history)return keep('Репост');
 if(p.marked_as_ads)return keep('Реклама');
 if(p.post_type!=='post'||p.owner_id!==-CLIENT||(p.from_id!=null&&p.from_id!==-CLIENT))return keep('Тип записи или автор');
 if(!word)return keep('Нет ключевых слов');
 if(/(?:благотворительн|бесплатн)/iu.test(s)&&/запис/iu.test(s))return keep('Бесплатное или благотворительное мероприятие');
 const otherTag=hash.test(stripped),otherWord=kept.test(stripped);
 if(possible&&(otherTag||otherWord))return ask('Цена в возможном отзыве и другое исключение');
 if(otherTag||tagged&&!literal)return keep('Защищённый хештег');
 if(otherWord)return keep('Слово или фраза для сохранения');
 // A review with the exact word «цена» must not be excluded just for its review tag.
 const testPost=tagged&&literal?{...p,text:stripped}:p;
 const reason=reviewReason(testPost,except,true);
 if(reason)return ask(reason);
 return decide('plan',tagged&&literal?'Отзыв со словом «цена»':byId.get(p.id)?.label||'По словам и склонениям');
}
function comparable(p){
 return {...p,from_id:p.from_id??-CLIENT,attachments:p.attachments??[]};
}
async function historical(p){
 if(!reviewIds.includes(p.id))return 'новая';
 const known=extraRefs.get(p.id);
 const ok=known?await fingerprint(p)===known[1]:await approved(p);
 return ok?'совпадает':'изменена';
}
async function feed120(call,except,notify){
 const seen=new Set(),rows=[],targets=new Map(),counts={};let offset=0,total;
 do{
   const r=await call('wall.get',{owner_id:-CLIENT,count:100,offset,filter:'owner'});
   total??=r?.count;
   if(!positive(total)||r?.count!==total||!Array.isArray(r?.items)||!r.items.length||r.items.length>100||offset+r.items.length>total)
     throw new UnstableFeed('Стена изменилась или ответ неполный.');
   for(const p of r.items){
     check(positive(p?.id)&&p.owner_id===-CLIENT,'Не совпадает стена или номер записи.');
     if(seen.has(p.id))throw new UnstableFeed('Повтор номера при чтении ленты.');
     seen.add(p.id);
     const row=classify(p,except);
     if(row.decision==='keep'&&!reviewIds.includes(p.id)&&!row.review){
       counts[row.note]=(counts[row.note]||0)+1;
       if(row.word&&p.date<CUT)rows.push({...row,brief:true,...(row.price&&!except.has(p.id)?{text:p.text}:{})});
       continue;
     }
     rows.push({...row,text:p.text});
     if(!p.is_deleted)targets.set(p.id,p);
   }
   offset+=r.items.length;
   notify('Прочитано '+offset+' из '+total+'. Проверка без удаления.');
 }while(offset<total);
 return {rows,targets,counts,total,seen};
}
// Keep the full URL verbatim. Check the visible label as well as both token boundaries.
function linkText(s){
 return s.replace(/\r\n/g,'\n').replace(/\[#alias\|([^\r\n\[\]|]+)\|(https?:\/\/[^\s\[\]|<>]+)\]|\[(https?:\/\/[^\s\[\]|<>]+)\|([^\r\n\[\]|]+)\]/gu,(raw,label,url,self,caption,i,str)=>{
   const prev=str[i-1]||'',tail=str.slice(i+raw.length);
   if(prev&&/[\p{L}\p{N}\p{M}._~:/?#@&=%+|\[\]\\-]/u.test(prev))return raw;
   if(tail&&!/^(?:\s|[.,!?:;)]{1,3}(?:\s|$))/u.test(tail))return raw;
   if(self)return self===caption?self:raw;
   const bare=url.replace(/^https?:\/\//,'');
   const prefix=label.slice(0,-3);
   if(!bare||/[@\\]/u.test(bare.split('/')[0]))return raw;
   if(label===bare||label.endsWith('...')&&prefix.includes('/')&&prefix.length>=8&&prefix.length<bare.length&&bare.startsWith(prefix))return url;
   return raw;
 });
}
const anchors=Object.freeze({"106519":{"i":9,"kind":"link","hash":"0d1bdca821e61e1ab306cb25594baad8c7124361e9427f83fb612f7fe87d4851"},"121260":{"i":3,"kind":"link","hash":"6c53f3dff6045c417ac790dc9c2ad1e4c6cb51b070118277f018f20405eaba55"},"123313":{"i":1,"kind":"link","hash":"6298b896b7612a9968fb1353fe421e88c43eaeffa5574fff628e5304e5038848"},"123598":{"i":1,"kind":"link","hash":"5cc50f8f6c0b01a30dde566e6919c9000cefb94a6870ce33a6b81b41d427cfea"},"135235":{"i":0,"kind":"video","hash":"a145011cac79cd95ba571b9a0f4a146738bdeff3c8beae778442e403bf3ccad9","autoTitle":"721a5ee5355ed8c3dcbb7e6adf5aa45c64d890794972232f9212d01ad5844978","localized":"09500d3dd191fbc2263f2f1f4828c9f38d2515f22a4dfdf1f6b7f374da85bfbd","full":"f36174bd3ac54cd3f57584e8c0c64c44f8c8773ebf8a56f8255b81d55bbb85a2","preview":"d5cf3b3da6c72d8ae1ff355eb4de681b41cb93be042b0263a2e39d0184375eed"},"136794":{"i":0,"kind":"video","hash":"a2a4c3ee2014a19903d742e8ccd505d92ec0c9448405cee8532c6c1feb2312da","autoTitle":"c1cdccf604fc79bfc41c17be88f09f081671c9399b9012bd7f047f9b91f82c78","localized":"a6c0658c40afd25a0742ace67494ff53ee0908b1d823a36f5501cddd11fb7819"},"139648":{"i":0,"kind":"video","hash":"391e5c2c1cb055601cc8cd1fbfcb2a593de6b4638d6958e8e85a8395c6123992","autoTitle":"2091c003c388b575f8ebcc5553f175042d3f18a5ec5208b62cee5227a1f8b295","localized":"cb86dd45f4c21f82be58591748872ac008fed8dddfa9bba96d111c58dc4dfb2a"}});
const empty=v=>v==null||v==='';
async function digest120(data){
 const bytes=new TextEncoder().encode(JSON.stringify(data));
 const hash=await window.crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
}
async function anchor120(post){
 const target=anchors[post?.id];
 if(!target)return null;
 const x=post.attachments?.[target.i],v=x?.[x.type];
 const allowed=target.kind==='link'?x?.type==='link':x?.type==='video'||x?.type==='clip';
 if(!allowed||!v)return {ok:false,i:target.i};
 const key=x.type==='link'?[v.url]:[v.owner_id,v.id,v.date,v.duration];
 const ok=await digest120([post.id,target.i,...key])===target.hash;
 const auto=!!(ok&&target.autoTitle&&x.type==='video'&&typeof v.title==='string'&&[target.autoTitle,target.localized].includes(await digest120([post.id,v.title])));
// Only the archived single clip with a manually verified form destination may use
 // this rule. Never trim general URLs, accept arbitrary suffixes or follow redirects.
 let full=false,preview=false,addressMode='unknown';
 if(ok&&post.id===135235&&target.full&&post.owner_id===-CLIENT&&post.date===v.date&&post.attachments.length===1&&
    typeof v.description==='string'&&typeof post.text==='string'){
   const text=linkText(post.text),links=plainUrls(text);
   if(links.length===1&&text.endsWith(links[0])&&await historical({...post,text})==='совпадает'){
     const destination=links[0],end=v.description.match(/https?:\/\/[^\s]+$/u);
     if(end&&end.index+end[0].length===v.description.length){
       const raw=end[0],prefix=v.description.slice(0,end.index);
       if(raw===destination)addressMode='exact';
       else if(raw===destination+'..')addressMode='two-dots';
       else if(raw==='https://vk.ru/away.php?to='+encodeURIComponent(destination)+'&utf=1')addressMode='verified-wrapper';
       full=addressMode!=='unknown'&&await digest120([post.id,prefix,destination])===target.full;
     }
     if(x.type==='clip')preview=await digest120([post.id,v.description])===target.preview;
   }
 }
 return {ok,i:target.i,auto,full,preview,addressMode};
}
function linkDelta120(l,r,label,changes,presentation){
 const target=l.url;
 for(const k of ['title','caption','description']){
   const a=l[k],b=r[k],tag=label+k;
   if(a===b)continue;
   if(empty(a)&&empty(b)){presentation.push(tag+' пустое поле');continue}
   if(k==='caption'&&(empty(a)||empty(b))&&typeof target==='string'){
     const host=target.match(/^https?:\/\/([a-z0-9.-]+)(?:[/?#]|$)/i)?.[1];
     if(host&&(a||b)===host){presentation.push(tag+' домен ссылки');continue}
   }
   if(typeof a==='string'&&typeof b==='string'&&differenceText(a,b).format){presentation.push(tag+' оформление ссылки');continue}
   changes.push(tag+' различается');
 }
 const props=v=>[v.button?.action?.url??null,v.button?.url??null,v.photo?.owner_id??null,v.photo?.id??null];
 const names=['адрес действия','адрес кнопки','владелец миниатюры','номер миниатюры'];
 const x=props(l),y=props(r);
 for(let i=0;i<x.length;i++)if(x[i]!==y[i])changes.push(label+names[i]);
}
function evidence120(a,b){
 const report=[];
 for(const [i,x] of (a.attachments||[]).entries()){
   const y=b.attachments?.[i];
   if(!y||!['video','clip','link'].includes(x?.type)||!['video','clip','link'].includes(y.type))continue;
   const l=x[x.type],r=y[y.type];
   if(!l||!r)continue;
   const data={position:i+1,types:[x.type,y.type],sameURL:l.url===r.url,fields:{}};
   // Compare on device. Never include request credentials, media URLs or button targets.
   for(const k of ['title','caption','description']){
     const u=l[k]??null,v=r[k]??null;
     if(u===v){data.fields[k]={equal:true};continue}
     const clean=t=>typeof t!=='string'?null:t.replace(/(?:https?:\/\/[^\s\[\]|<>]+|vk1\.[\w.-]+|access_token\s*=\s*\S+)/gi,'[скрыто]').slice(0,2000);
     data.fields[k]={equal:false,lengths:[u?.length??null,v?.length??null],values:[clean(u),clean(v)],...(typeof u==='string'&&typeof v==='string'?{diff:differenceText(u,v)}:{})};
   }
   if(x.type==='link')data.sameButton=[l.button?.url===r.button?.url,l.button?.action?.url===r.button?.action?.url];
   report.push(data);
 }
 return report;
}
async function checked120(a,b,except){
 const first=await anchor120(a),second=await anchor120(b);
 const info=pair120(a,b,except,{first,second});
 if(first||second){
   info.anchor=[!!first?.ok,!!second?.ok];
   if(anchors[a?.id]?.full){
     const verifiedTarget=!!(first?.full||second?.full);
     const confirmed=verifiedTarget&&!!(first?.full||first?.preview)&&!!(second?.full||second?.preview);
     info.clipCheck={sameFullAddress:verifiedTarget,knownPreview:!!(first?.preview||second?.preview),
       modes:[first?.addressMode??'missing',second?.addressMode??'missing'],confirmed};
     if(!confirmed)info.problems.push('№ 135235 · не подтверждён адрес формы или описание ролика');
     else info.formats.push('№ 135235 · адрес формы и описание сверены');
   }
   if(!first?.ok||!second?.ok)info.problems.push('не подтверждено архивное вложение');
 }
 if(a&&b&&Array.isArray(a.attachments)&&Array.isArray(b.attachments)&&(first||info.problems.length))info.evidence=evidence120(a,b);
 return info;
}

const plainUrls=s=>s.match(/https?:\/\/[^\s\[\]|<>]+/gu)||[];
const sameSeq=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
function differenceText(left,right){
 if(typeof left!=='string'||typeof right!=='string')return {problem:'нет текста в одном ответе'};
 if(left===right)return {};
 const x=linkText(left),y=linkText(right);
 const a=plainUrls(x),b=plainUrls(y);
 const d={lengths:[left.length,right.length],links:[a.length,b.length],sameTargets:sameSeq(a,b)};
 if(x===y){
   d.format=left.replace(/\r\n/g,'\n')===right.replace(/\r\n/g,'\n')?'переносы строк':'оформление той же ссылки';
   return d;
 }
 let at=0;while(at<x.length&&at<y.length&&x[at]===y[at])at++;
 d.position=at;
 const kind=c=>!c?'конец':/\s/u.test(c)?'пробел':/[\p{L}\p{N}]/u.test(c)?'буква или цифра':/[\[\]|]/u.test(c)?'разметка':c.codePointAt(0)<128?'знак':'символ';
 d.chars=[kind(x[at]),kind(y[at])];
 const mask=s=>s.replace(/https?:\/\/[^\s\[\]|<>]+/gu,'\u0000');
 const delink=s=>s.replace(/\[(https?:\/\/[^\s\[\]|]+)\|[^\r\n\[\]|]+\]/gu,'$1');
 const broad=s=>delink(s).replace(/https?:\/\/[^\s\[\]|<>]+/gu,'').replace(/\s+/gu,' ').trim();
 if(!d.sameTargets){
   d.problem=mask(x)===mask(y)?'различается адрес ссылки':broad(x)===broad(y)?'ссылка скрыта или заменена':'текст и адреса ссылок';
 }else if(delink(x)===delink(y))d.problem='подпись ссылки';
 else if(x.normalize('NFC')===y.normalize('NFC'))d.problem='кодировка символов';
 else if(x.replace(/\s+/gu,' ').trim()===y.replace(/\s+/gu,' ').trim())d.problem='пробелы';
 else d.problem='текст';
 return d;
}
function attachmentDelta(a,b,proof={}){
 const changes=[],presentation=[];
 const x=a??[],y=b??[];
 if(!Array.isArray(x)||!Array.isArray(y))return {changes:['неполные вложения'],presentation};
 if(x.length!==y.length)changes.push('число вложений '+x.length+' / '+y.length);
 for(let i=0;i<Math.min(x.length,y.length);i++){
   const l=captureAttachment(x[i]),r=captureAttachment(y[i]),name='№ '+(i+1)+' ';
   const label=name+(l.type||'неизвестно')+' ';
   if(!l.type||!r.type||!l.info||!r.info){changes.push(label+'нет данных');continue}
   const mixed=l.type!==r.type;
   const known=proof.first?.ok&&proof.second?.ok&&proof.first.i===i&&proof.second.i===i;
   if(mixed&&!(known&&[l.type,r.type].every(t=>['video','clip'].includes(t)))){changes.push(name+'тип '+l.type+' / '+r.type);continue}
   if(l.owner!==r.owner){changes.push(label+'owner_id');continue}
   if(l.id!==r.id){changes.push(label+'id');continue}
   const lval=x[i][l.type],rval=y[i][r.type];
   if(mixed)presentation.push(name+'видео и клип с совпавшими реквизитами');
   if(l.info!==r.info){
     if(l.type==='link')linkDelta120(lval,rval,label,changes,presentation);
     else if(['photo','video','clip'].includes(l.type)){
       for(const key of attachmentFields.get(l.type).split(' ')){
         const before=lval[key]??null,after=rval[key]??null;
         if(before===after)continue;
         const tag=label+key;
         if(['video','clip'].includes(l.type)&&key==='description'&&empty(before)&&empty(after)){presentation.push(tag+' пустое описание');continue}
         if(mixed&&key==='description'&&((proof.first.full&&proof.second.preview)||(proof.second.full&&proof.first.preview))){presentation.push(tag+' подтверждено сокращение, полный адрес совпадает с записью');continue}
         if(mixed&&key==='title'&&((proof.first.auto&&empty(after))||(proof.second.auto&&empty(before)))){presentation.push(tag+' стандартное название клипа');continue}
         if(l.type==='photo'&&key==='text'&&(before==null||before==='')&&(after==null||after==='')){
           presentation.push(tag+' пустая подпись');continue;
         }
         if(before===null||after===null){
           const miss=before===null?' нет в ленте':' нет по номеру';
           if(l.type==='photo'&&['width','height'].includes(key)&&positive(before??after)){
             presentation.push(tag+miss);continue;
           }
           changes.push(tag+miss);continue;
         }
         if(['text','description','title'].includes(key)&&typeof before==='string'&&typeof after==='string'){
           const diff=differenceText(before,after);
           if(diff.format){presentation.push(tag+' '+diff.format);continue}
           changes.push(tag+' · '+diff.problem);continue;
         }
         changes.push(tag+' разные значения');
       }
     }else changes.push(label+'данные');
   }
   if(l.url!==r.url&&!mediaFile.has(l.type))changes.push(label+'адрес');
 }
 return {changes,presentation};
}
function pair120(a,b,except,proof={}){
 const problems=[],formats=[];
 if(!a||!b||a.is_deleted||b.is_deleted)return {problems:['не найден в обоих ответах'],formats};
 if(a.id!==b.id||a.owner_id!==-CLIENT||b.owner_id!==-CLIENT)problems.push('номер или стена');
 if(!positive(a.date)||a.date!==b.date)problems.push('дата публикации');
 const text=differenceText(a.text,b.text);
 if(text.problem)problems.push(text.problem);
 if(text.format)formats.push(text.format);
 if(a.edited!=null&&b.edited!=null&&a.edited!==b.edited)problems.push('дата правки');
 const media=attachmentDelta(a.attachments,b.attachments,proof);
 problems.push(...media.changes);formats.push(...media.presentation);
 const left=classify(a,except),right=classify(b,except);
 if(left.decision!=='plan')problems.push('лента · '+left.note);
 if(right.decision!=='plan')problems.push('по номеру · '+right.note);
 if(left.word!==right.word||left.review!==right.review||left.price!==right.price)problems.push('условия отбора');
 return {problems,formats,text,dates:[a.date,b.date],counts:[a.attachments?.length||0,b.attachments?.length||0]};
}
async function direct120(call,ids,notify,phase,size){
 const direct=new Map();
 for(let i=0;i<ids.length;i+=size){
   const part=ids.slice(i,i+size);
   const arr=items(await call('wall.getById',{posts:part.map(n=>'-'+CLIENT+'_'+n).join(',')}));
   check(Array.isArray(arr),'Нет ответа при сверке по номерам.');
   for(const p of arr){
     check(p?.owner_id===-CLIENT&&part.includes(p.id)&&!direct.has(p.id),'Не совпадает номер или владелец при второй сверке.');
     direct.set(p.id,p);
   }
   notify(phase+' · '+Math.min(ids.length,i+size)+' из '+ids.length+'.');
 }
 return direct;
}
function stable120(a,b){
 if(!a||!b||a.is_deleted||b.is_deleted)return false;
 return a.id===b.id&&a.owner_id===b.owner_id&&a.date===b.date&&a.text===b.text&&a.edited===b.edited&&
   a.from_id===b.from_id&&a.post_type===b.post_type&&!!a.is_pinned===!!b.is_pinned&&!!a.marked_as_ads===!!b.marked_as_ads&&
   !!a.copy_history===!!b.copy_history&&Array.isArray(a.attachments??[])&&Array.isArray(b.attachments??[])&&
   !compareAttachments((a.attachments??[]).map(captureAttachment),(b.attachments??[]).map(captureAttachment)).reason;
}
// This list schedules additional reads only. It never grants eligibility.
const watch122=new Set([153974,154224,154316,154855,154877,154974,154979,154989,155047,155101]);
const maxIndividual122=40;
const groupAuthor122=(a,b)=>a&&b&&a.from_id!==b.from_id&&
 ((a.from_id==null&&b.from_id===-CLIENT)||(b.from_id==null&&a.from_id===-CLIENT));
function difference122(a,b){
 if(!a||!b)return ['нет записи'];
 if(a.is_deleted||b.is_deleted)return ['запись недоступна'];
 const fields=[];
 for(const [key,name] of [['id','номер'],['owner_id','стена'],['date','дата'],['text','текст'],['edited','отметка правки'],['post_type','тип записи']]){
   if(a[key]!==b[key])fields.push(name);
 }
 if(a.from_id!==b.from_id)fields.push(groupAuthor122(a,b)?'поле автора сообщества пропущено':'автор');
 for(const [key,name] of [['is_pinned','закреп'],['marked_as_ads','реклама'],['copy_history','репост']]){
   if(!!a[key]!==!!b[key])fields.push(name);
 }
 if(!Array.isArray(a.attachments??[])||!Array.isArray(b.attachments??[]))fields.push('формат вложений');
 else {
   const reason=compareAttachments((a.attachments??[]).map(captureAttachment),(b.attachments??[]).map(captureAttachment)).reason;
   if(reason){
     const delta=attachmentDelta(a.attachments,b.attachments);
     fields.push(...(delta.changes.length||delta.presentation.length?[...delta.changes,...delta.presentation]:[reason]));
   }
 }
 return fields;
}
function aligned122(a,b){
 if(!a||!b||a.is_deleted||b.is_deleted)return false;
 if(stable120(a,b))return true;
 if(a.from_id!==b.from_id&&!groupAuthor122(a,b))return false;
 if(!Array.isArray(a.attachments??[])||!Array.isArray(b.attachments??[]))return false;
 // Only the *batch* view may omit an empty photo caption. Single reads must agree exactly.
 const normalizeBatch=p=>({...comparable(p),attachments:(p.attachments??[]).map(x=>
   x?.type==='photo'&&plain(x.photo)&&x.photo.text==null?{...x,photo:{...x.photo,text:''}}:x)});
 return stable120(normalizeBatch(a),normalizeBatch(b));
}
async function singles122(call,ids,notify){
 // Never re-run an entire batch or replace a contradictory response.
 const attempts=new Map(ids.map(id=>[id,[]]));
 for(let round=1;round<=3;round++){
   const pending=ids.filter(id=>attempts.get(id).filter(Boolean).length<2);
   if(!pending.length)break;
   if(round===2)pending.reverse();
   for(let i=0;i<pending.length;i++){
     const id=pending[i];
     notify('Проверка по одному · круг '+round+' · '+(i+1)+' из '+pending.length+' · № '+id);
     const one=await direct120(call,[id],()=>{},'По одному',1);
     attempts.get(id).push(one.get(id));
   }
 }
 return attempts;
}
async function verify122(row,base,repeat,fresh,except,reads,missedFirst){
 const d=row.detail,observed=reads.filter(Boolean);
 const log=d.individual={
   watched:watch122.has(row.id),firstMissing:missedFirst,repeatMissing:!repeat,
   batchDifferences:difference122(base,repeat),
   responses:reads.map(x=>!x?'missing':x.is_deleted?'unavailable':'received'),
   changes:observed.map(p=>difference122(base,p)),confirmed:false
 };
 if(!base||base.is_deleted)d.problems.push('не удалось подтвердить первое чтение');
 if(repeat&&!aligned122(base,repeat))d.problems.push('повтор по номеру · '+log.batchDifferences.join(', '));
 if(observed.length!==2)d.problems.push('нет двух отдельных ответов по номеру');
 else if(!stable120(observed[0],observed[1]))d.problems.push('отдельные ответы расходятся · '+difference122(observed[0],observed[1]).join(', '));
 for(const p of observed){
   if(!aligned122(base,p))d.problems.push('отдельное чтение · '+difference122(base,p).join(', '));
   if(!fresh)continue;
   const checkOne=await checked120(fresh,p,except);
   d.problems.push(...checkOne.problems);
 }
 log.confirmed=d.problems.length===0;
 if(log.confirmed){
   if(!repeat||missedFirst)d.formats.push('пропуск в ответе восполнен отдельной сверкой');
   if([repeat,...observed].some(p=>groupAuthor122(base,p)))d.formats.push('дополнительно сверен автор сообщества');
   if([log.batchDifferences,...log.changes].some(arr=>arr.some(s=>s.includes('пустая подпись'))))d.formats.push('перепроверены пустые подписи фотографий');
 }
}

async function audit120(call,except,notify){
 let feed;
 for(let attempt=0;attempt<2;attempt++){
   try{feed=await feed120(call,except,notify);break}
   catch(e){if(!(e instanceof UnstableFeed)||attempt)throw e;notify('Стена изменилась. Проверяем с начала.')}
 }
 const {rows,targets,counts,total,seen}=feed;
 for(const id of reviewIds)if(!seen.has(id))rows.push({id,decision:id===DONE?'done':permanent.includes(id)?'keep':'check',note:id===DONE?'Обработано по журналу':'Не найден в ленте из прежних 209',absent:true});
 const ids=[];
 for(const r of rows){
   if(r.brief)continue;
   const a=targets.get(r.id);
   if(a)r.history=await historical(a);
   if(r.id===DONE){ids.push(r.id);continue}
   if(r.decision==='keep')continue;
   if(r.decision==='plan'){r.candidate=true;ids.push(r.id)}
 }
 const direct=await direct120(call,ids,notify,'Сверка по номеру',20);
 const missingFirst=new Set(ids.filter(id=>id!==DONE&&!direct.has(id)));
 const firstRetry=[...missingFirst].sort((a,b)=>Number(watch122.has(b))-Number(watch122.has(a))).slice(0,maxIndividual122);
 if(firstRetry.length){
   const patch=await direct120(call,firstRetry,notify,'Перечитываем пропущенные номера',1);
   for(const [id,p] of patch)direct.set(id,p);
 }
 const retry=[];
 for(const r of rows){
   if(r.id===DONE){
     const b=direct.get(DONE);
     if(seen.has(DONE)||b&&!b.is_deleted){r.decision='check';r.note='Ранее обработанный номер появился снова'}
     continue;
   }
   if(!r.candidate)continue;
   const a=targets.get(r.id),b=direct.get(r.id);
   r.detail=await checked120(a,b,except);
   // Keep diagnostic material in the local export only. Never copy raw attachment URLs.
   if(b&&typeof b.text==='string'&&b.text!==a.text)r.detail.directText=b.text;
   if(b&&r.detail.problems.length&&Array.isArray(a.attachments)&&Array.isArray(b.attachments)){
     const describe=att=>{
       const snap=captureAttachment(att),type=snap.type;
       if(!type)return {type:'unknown'};
       const raw=att[type],fields={};
       if(['photo','video','clip'].includes(type))for(const key of attachmentFields.get(type).split(' ')){
         const v=raw?.[key];
         fields[key]=v==null?null:typeof v==='string'?{length:v.length,links:plainUrls(v).length}:typeof v==='number'?v:typeof v;
       }
       return {type,id:positive(snap.id)?snap.id:null,owner:signedId(snap.owner)?snap.owner:null,fields};
     };
     r.detail.media=[a.attachments.map(describe),b.attachments.map(describe)];
   }
   if(r.history==='изменена')r.detail.problems.push('изменилась сохранённая копия');
   if(watch122.has(r.id)||missingFirst.has(r.id)||r.detail.anchor||r.detail.problems.length||r.detail.formats.length)retry.push(r.id);
 }
 let second,again;
 if(retry.length){
   notify('Перепроверяем спорные записи по свежей ленте.');
   second=await feed120(call,except,s=>notify('Повторная сверка. '+s));
   check(second.total===total&&sameSeq([...seen],[...second.seen]),'Состав стены изменился между проверками. Нужна новая сверка.');
   const oldRows=new Map(rows.map(r=>[r.id,r]));
   for(const r of second.rows){
     if(r.decision==='plan'&&!oldRows.get(r.id)?.candidate&&r.id!==DONE)throw new UnstableFeed('Появился новый кандидат № '+r.id+'. Нужна новая сверка.');
   }
   again=await direct120(call,retry.slice().reverse(),notify,'Повтор по спорным номерам',10);
 }
 const retrySet=new Set(retry);
 const suspects=retry.filter(id=>watch122.has(id)||missingFirst.has(id)||!stable120(direct.get(id),again.get(id)))
   .sort((a,b)=>Number(watch122.has(b))-Number(watch122.has(a)));
 const individual=await singles122(call,suspects.slice(0,maxIndividual122),notify);
 for(const r of rows){
   if(!r.candidate)continue;
   const a=targets.get(r.id),b=direct.get(r.id),d=r.detail;
   if(second){
     const fresh=second.targets.get(r.id);
     if(!stable120(a,fresh)||classify(fresh,except).decision!=='plan')d.problems.push('изменилась лента между чтениями');
     if(retrySet.has(r.id)){
       const repeat=again.get(r.id);
       d.repeated=true;

       if(fresh&&repeat){
         const twice=await checked120(fresh,repeat,except);
         if(twice.problems.length)d.problems.push(...twice.problems);
       }
       if(individual.has(r.id)){
         await verify122(r,b,repeat,fresh,except,individual.get(r.id),missingFirst.has(r.id));
       }else if(missingFirst.has(r.id)||!stable120(b,repeat)){
         d.problems.push('слишком много расхождений, нужна новая сверка · '+difference122(b,repeat).join(', '));
       }
     }
   }
   d.problems=[...new Set(d.problems)];
   if(d.problems.length){r.decision='check';r.note=d.problems.join(' / ')}
   else {r.verified=true;if(d.individual?.confirmed)r.note='Сверено по одному дважды'+(d.formats.length?' · '+d.formats.join(' / '):'');else if(d.formats.length)r.note='Повторно сверено · '+d.formats.join(' / ')}
 }
 const first=[...seen].slice(0,100);
 const head=await call('wall.get',{owner_id:-CLIENT,count:100,offset:0,filter:'owner'});
 check(head?.count===total&&Array.isArray(head.items)&&head.items.length===Math.min(total,100)&&
   head.items.every((p,i)=>p.owner_id===-CLIENT&&p.id===first[i]),'Начало стены изменилось. Нужна новая сверка.');
 const plan=rows.filter(r=>r.decision==='plan'),unclear=rows.filter(r=>r.decision==='check'),candidates=rows.filter(r=>r.candidate);
 check(plan.every(r=>r.verified&&r.date<CUT&&r.id!==DONE&&!except.has(r.id)&&!permanent.includes(r.id)&&!nineIds.includes(r.id)),'Нарушена защита списка.');
 const watched=rows.filter(r=>anchors[r.id]);
 const clip=rows.find(r=>r.id===135235);
 const clipState=clip?.decision==='keep'?'защищена':clip?.verified&&clip.detail?.clipCheck?.confirmed&&clip.detail.repeated?'сверена':'требует проверки';
 const focused=candidates.filter(r=>watch122.has(r.id));
 const extraChecks={requested:individual.size,confirmed:candidates.filter(r=>r.verified&&r.detail.individual?.confirmed).length,
   watched:focused.length,passed:focused.filter(r=>r.verified&&r.detail.individual?.confirmed).length};
 const stats={extraChecks,clipState,special:watched.filter(r=>r.verified&&r.detail?.repeated&&r.detail.anchor?.every(Boolean)).length,total,candidates:candidates.length,plan:plan.length,old:candidates.filter(r=>r.prior).length,octNov:candidates.filter(r=>r.period==='octNov').length,other:candidates.filter(r=>!r.prior&&r.period==='earlier').length,check:unclear.length,protected18:rows.filter(r=>permanent.includes(r.id)&&r.decision==='keep').length,repeated:retry.length,formatted:plan.filter(r=>r.detail.formats.length).length,blocked:candidates.length-plan.length};
 const summary=['Прочитано '+total+'. По условиям отбора '+stats.candidates+'. Подтверждено '+stats.plan+'.',
 'Из прежних вошло в отбор '+stats.old+'. За октябрь и ноябрь '+stats.octNov+'. Других ранних '+stats.other+'.',
 '№ 135235 · запись '+clipState+'. Из 7 ранее спорных подтверждено '+stats.special+'. Защищено из 18 исключений '+stats.protected18+'. Расхождений среди кандидатов '+stats.blocked+'.',
 'Из 10 ранее спорных в отборе '+extraChecks.watched+', подтверждено '+extraChecks.passed+'. Отдельная проверка по номерам '+extraChecks.confirmed+' из '+extraChecks.requested+'. Повторно проверено '+stats.repeated+'. Подтверждено с отличиями оформления '+stats.formatted+'. Всего требуют проверки '+stats.check+'.'].join('\n');
 return {rows,stats,counts,summary};
}

if(typeof module!=='undefined'&&module.exports&&typeof window==='undefined'){
 module.exports={checked120,anchor120,comparePost,capturePost,pair120,attachmentDelta,stable120,differenceText,linkText,classify,validateIds,audit120,excludes,permanent,expected,cases,CUT,OCT,reviewIds,wordOf,UnstableFeed};return;
}
const el=id=>document.getElementById(id),bridge=window.vkBridge;
let stopped=false,busy=false,result='',next=0;
function guard(){if(stopped)throw new Stopped('Сверка остановлена.')}
function show(s){el('status').textContent=s}
function controls(){
 el('run').disabled=busy;el('stop').disabled=!busy;el('skip').disabled=busy;
 el('save').disabled=!result||busy;
}
function reset(){result='';el('details').hidden=true;el('report').textContent='';controls()}
function session(token){
 return async(method,params)=>{
   const feed=method==='wall.get'&&params.owner_id===-CLIENT&&params.filter==='owner'&&params.count===100&&Number.isSafeInteger(params.offset)&&params.offset>=0;
   const direct=method==='wall.getById'&&typeof params.posts==='string'&&params.posts.split(',').length<=20&&params.posts.split(',').every(x=>/^-166540421_[1-9]\d*$/.test(x));
   check(feed||direct,'Доступно только чтение стены.');
   for(let pass=0;pass<3;pass++){
     guard();await new Promise(r=>setTimeout(r,Math.max(0,next-Date.now())));guard();
     next=Date.now()+550;
     try{
       const r=await timed(bridge.send('VKWebAppCallAPIMethod',{method,params:{...params,v:'5.199',access_token:token}}),25000);
       if(r?.error||r?.response==null)throw r;
       guard();return r.response;
     }catch(e){
       guard();
       if(pass<2&&(e instanceof ReadError||/Код вк (6|10)\./.test(code(e)))){next=Date.now()+2500*(pass+1);continue}
       throw new ReadError('Нет ответа '+method+'.'+code(e)+' Повторите сверку позже.');
     }
   }
 };
}
async function run(e){
 if(!e.isTrusted||busy)return;
 stopped=false;busy=true;reset();
 try{
   const input=el('skip').value;
   await validateIds();cases();
   const except=excludes(window.LIST,input);
   check(window.reviewedVK?.length===109,'Не загружены контрольные данные.');
   show('Ожидаем разрешение вк на чтение стены…');
   const auth=await timed(bridge.send('VKWebAppGetAuthToken',{app_id:APP,scope:'wall'}),90000);
   guard();check(auth?.access_token,'Доступ вк не подтверждён.');
   const {rows,stats,counts,summary}=await audit120(session(auth.access_token),except,show);
   guard();check(el('skip').value===input,'Список исключений изменился.');
   const extra=[...except].filter(id=>!window.LIST.keep.includes(id));
   result=['вк · 1.22 · 166540421 · '+new Date().toISOString(),summary,JSON.stringify({stats,counts,extra}),...rows.map(r=>JSON.stringify(r))].join('\n');
   el('report').textContent=rows.filter(r=>!r.brief).sort((a,b)=>b.id-a.id).map(r=>[({plan:'Подтверждено',keep:'Сохранить',check:'Проверить',done:'Обработано'})[r.decision], '№ '+r.id,r.date?new Date(1000*r.date).toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'}):'',r.word,r.note].filter(Boolean).join(' · ')).join('\n');
   el('details').hidden=false;show(summary);
 }catch(e){reset();show(e instanceof Halt?e.message:'Сверка не завершена. Проверьте доступ вк и повторите позже.')}
 finally{busy=false;controls()}
}
el('stop').onclick=()=>{stopped=true;show('Останавливаю сверку…')};
el('skip').oninput=()=>{reset();show('Нужна новая сверка.')};
el('save').onclick=e=>{
 if(!e.isTrusted||busy||!result)return;
 const a=document.createElement('a');a.download='VK-122.txt';a.href=URL.createObjectURL(new Blob(['\ufeff'+result],{type:'text/plain;charset=utf-8'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};
if(!bridge?.send||window===window.parent||new URLSearchParams(location.search).get('vk_app_id')!==String(APP)){
 show('Откройте приложение № '+APP+' внутри вк.');return;
}
bridge.send('VKWebAppInit').catch(()=>{});
el('run').onclick=run; controls();
})();
