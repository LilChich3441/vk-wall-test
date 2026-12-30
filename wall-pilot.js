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

async function audit120(call,except,notify,history){
 let feed;
 for(let attempt=0;attempt<2;attempt++){
   try{feed=await feed120(call,except,notify);break}
   catch(e){if(!(e instanceof UnstableFeed)||attempt)throw e;notify('Стена изменилась. Проверяем с начала.')}
 }
 const {rows,targets,counts,total,seen}=feed;
 for(const id of reviewIds)if(!seen.has(id))rows.push({id,decision:id===DONE?'done':permanent.includes(id)?'keep':'check',note:id===DONE?'Обработано по журналу':'Не найден в ленте из прежних 209',absent:true});

 if(history?.inspect)await history.inspect(call,seen);
 if(history)for(const r of rows){
   if(r.absent&&r.decision==='check'&&history(r.id)){r.decision='done';r.note='Отсутствует в ленте, повторная отправка запрещена'}
 }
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
 return {rows,stats,counts,summary,targets,direct,seen};
}

if(typeof module!=='undefined'&&module.exports&&typeof window==='undefined'){
 module.exports={checked120,anchor120,comparePost,capturePost,pair120,attachmentDelta,stable120,differenceText,linkText,classify,validateIds,audit120,excludes,permanent,expected,cases,CUT,OCT,reviewIds,wordOf,UnstableFeed};return;
}
const el=id=>document.getElementById(id),bridge=window.vkBridge;
let stopped=false,busy=false,result='',next=0;
function guard(){if(stopped)throw new Stopped('Операция остановлена.')}
function show(s){el('status').textContent=s}
function controls(){
 refreshControls();
 el('run').disabled=busy;el('stop').disabled=!busy;el('skip').disabled=busy;
 el('save').disabled=!result||busy;
}
function reset(){mediaReset124();current=null;disarm();result='';el('details').hidden=true;el('report').textContent='';controls()}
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
       if(r?.error||r?.error_data||r?.response==null)throw r;
       guard();return r.response;
     }catch(e){
       guard();
       if(pass<2&&(e instanceof ReadError||/Код вк (6|10)\./.test(code(e)))){next=Date.now()+2500*(pass+1);continue}
       throw new ReadError('Нет ответа '+method+'.'+code(e)+' Повторите сверку позже.');
     }
   }
 };
}
const approved123=new Map([[165513,["1ba00565e2b2e07bb9cc9fd98decf8348c0eefcf1dd62918ea95f07f773d9371",1]],
[165512,["4b99e816676ad205bd5d119d11d1ebbefbfa68e6cb7b4fa5b229cb4f35cd7391",1]],
[165501,["ef8bda396b8b22ff6c739db6a6f47ac27d713d4fcd454a3345e547a6c789e4fc",1]],
[165455,["5beeb879f4a9cb772f57658b4009a856f58cabc3ff0185f4b2238a7159128c1c",1]],
[165442,["6dd0525f2787a31b8fa0d8c023128a12b7bbced48af743d152e90543843f22cc",1]],
[165441,["c6e48b33a247d0712db7b43d9aa10b305ca56cd4ca0ed801ca7b237fe0b63cc1",1]],
[165425,["cf8823b76ead9d3463bd05c55ab2e6c49fb3d1cc137fc6a7bfd2117e77fb5af7",1]],
[165362,["2672fd388b421ff5725895d0a408afb74fa907bf595ad977d222071672a25284",4]],
[165355,["c5336a1e5de9d67888dd27ba94d2405903a65f190b9a960d8a5adec7099638b7",1]],
[165328,["80c2868258a87711e5130726f72545e544877179b9cac1dc021b1e6b29074138",1]],
[165321,["dc8e9038ac559579ce05fde5ffe06cd101e0a78113c8d311a7f76dc6f98a44d9",1]],
[165315,["a8032b28fd13e8957a505055c2ecee04d0d4594df5195da6b082fdffcee269ab",1]],
[165282,["d2d085a54c4ea7c45cd291f6a52254cae00dee3d4b89228c65a25008383c5e03",1]],
[165280,["15e4cda9e0dcd716806dd6c17b3d9eff92ca70a6f3737b10a398e3cb216a0909",9]],
[165249,["6b1ec93c7711a10426bf370da26f48e22de2dacd42b66badf1b46db149a601e3",1]],
[165175,["6dfd1130e450a06e695d987d5be18e2b9157aa2b8be7aad03736713b1c0828f7",1]],
[165172,["2122798fe5d23bcb702dd751513c2c28da542803f4fef55821de77151a034a12",1]],
[165148,["d23d702632dc4a66dba819c35c41b1c21b39caba45d2288bc032da0f24bfc2dc",1]],
[165147,["63b3de70c8d9041ce0c53d8ae7ceb971069e2512a0d874babd2141ac952fd810",1]],
[165078,["16debf0164c856f62ef73acf021fc701baa64c5c67e24c16f11b906764cce672",5]],
[164956,["945e9406a5e8cf9cbbf5bc40f96c060ad3b5fb2021d16978410879f8c44a90ab",1]],
[164955,["0bf842a4f8ae07f0565f2c6dadbcd516eae1e8f243b3d6cd15511ecc2c9a94ae",1]],
[164913,["32d125f8b9e1dceac8ea42fd5124e62d66e0a35e0d32897231df1029d511803d",1]],
[164904,["e28f6037f01dcf8b20797d447067d4c181c6d74edc974250dc4a8fdbdec4a65c",9]],
[164895,["0cca45025991b6c5e4d029c9ad44d6389a1923cf1725c83e0fe1504090f5818c",1]],
[164839,["e52612cd5eb32f10aecaa5f272529ebf8506a131e58852453ed90a9cbeb0d199",1]],
[164836,["bfe5ba3c8d23a2960e401bfeeeaf9b1be0ea7de944b8ea5edd4546f0e3b22d5d",1]],
[164814,["b2da6d46ea79c7480f9016c23e3c2911d199490e4db19bb3ed729bc897a1af2e",1]],
[164803,["9fb6a8a332a5692c1cc729996982e8bfade9b64669a329a96f308e21f459661e",9]],
[164787,["2656251df244dd1156fe1f8233f7e2a26d03fe19c03dd0423aec622c8147f6ab",1]],
[164786,["192027ea2ee1c599e624b900c13948bec3e3d61cdf174fe4fd56b4cb0bf69ddf",4]],
[164774,["85f1bd7d0a178c211beca70fd932b12892a787992af6b4b64ce121646e951285",1]],
[164771,["c944898f54d28564a7171d8b09be26e220625116ec92031550024571ef4cff0d",1]],
[164764,["7253619a30f04d3406e364cf135093f3cfe4935d53823ec317e6d03caf9a829f",1]],
[164762,["4eb12f5880283ee66b4d8273899f23469d3571c85a2b856ef3584cd70ae4ff98",1]],
[164678,["1e172b706e6eb64fcb8a884dea1959d7e63c2738dbc443ea7f6763350355c811",1]],
[164645,["2dfce8ba441f0be9bb6707d523b8a9253e615a09b2da7f4db87de145ff36bd48",1]],
[164644,["204369c534a2d44589ac1f62b8e923b8f0a149d67e3c4d12f9d18002670fb6a5",1]],
[164642,["0a781ee4b2674ed4550a04b203d9e625da3c35b0cdab57ca450b29824df5dbc2",1]],
[164625,["210ccc0e2365e28929888a827da1584a2a8291fa522a15d1cc7fb12e596e9c30",6]],
[164601,["e1a2c5375bc4bc4adf6ab160e53ee48cd4d57522cd266b7362d7973ce0dc6b94",1]],
[164586,["07a1540b813f3d35b92eaee4fa85a06d03a997be63285075f1a7f8b9acd9e622",1]],
[164583,["1aa96db1d0dddc528bed01ab15f5a90786e4bbf8cb89da1ecd3840e7992b9b98",1]],
[164518,["0758f1c454fe0cb299b7aa371946ef87bcfc8ae2df6064d997dae5f1f183dcc4",1]],
[164513,["b388877c48e04512220a821daf9742567a084d11f058a6f56510b20213a963e3",1]],
[164508,["7eb2e52811c72bd3dfc8a39a9783fe7e8cce3f103df44f10546bc8153228a907",1]],
[164436,["e6ac2989d9168a708ce74e67f0bcff688860bc92cebde730003737d099329827",1]],
[164433,["c8df04005d31c9dbc494779308f852c50fcdaf1c8d27cb7301e336542dbec4bc",1]],
[164378,["99807e5f6ad447ac89bf5ef971cffc9d1b847d6122ec91c4351bd6e4d318515a",4]],
[164358,["1e143c9bc42f560b44d190abb4bcca6cc7ab31890becfbfceef8a00e581d1be4",1]],
[164186,["dd315fe792e9f29b8eeb6c285271103c4ad11fb18ffe11d139bae552ce4544ce",1]],
[164169,["2816e565320201f781f0f226713352b24c2fe283de8f870fa1b91f7e6daf6d35",9]],
[164143,["1b1cb93ab3fc9712bbd0fe650d64e6a8726788930794716e0dd3ef13b1dcf885",1]],
[164057,["024df6109b12187cc2abc422f7a0e92554963296c760392ac49a916f5ab15d44",4]],
[164032,["b443eabd372095c9ecfdb00b9c1002ff9af9801161e134b21363cf85738b2e33",3]],
[163969,["65d1119295142703b16b7cdd464390611ea624c11d71f7b202cd4211e85011f9",4]],
[163889,["190bb4da771ba5e821be0212d245f029eced8b7ca0bf683203d156deb29f39f1",1]],
[163828,["9f33400bbad360b21167cbaa67269ed06556a145bb89f9c9b99ee98f62bdbd4c",4]],
[163826,["8f3bbc86cd28e4cf5678e57cd7e1a0f165386f73859eb5277eec45d205a584ed",4]],
[163746,["4103ff55e53a9e39589e928e61bac74631b65bc11a192f79ac54429517bcdb48",4]],
[163732,["b4afed79a6210e35d5941605388345817a839c8e2d44c46b941131d96eb9eb2b",1]],
[163604,["f72ec70979af7b7351927e55854172dc1eef9ac1b09297e11279f93715c38b91",8]],
[163543,["efc1f1b9139ea94eee3accddd32aed2f521ab1026c4316c88c31fc79edb1cddd",4]],
[163495,["aa7cece9133c73f225574a5211469fabd9ec580ceac76243f48bce5c465129c6",2]],
[163441,["b557cbb91f1dae10ba7d338d14d0fd3288f539be01431885bdc76d041f68c1f6",5]],
[163432,["b5e3704336f25d443a54866797aa7b3d1324a911b83885ef2104b6d2d9cc34ea",4]],
[163424,["785a0bdf0409f755490fe330574f93eca55eb5b01190583e25e17d3caf579d41",3]],
[163303,["d2e18cccb1acf0830014ab1520c49fbb3969337055f34d241da5dbdb8b2a8c40",1]],
[163299,["475478987082e1cdbddbcb8fdc11bfe19a93508b33bc83cb074d4a2f80a909fb",4]],
[163182,["13e7f0c49ef3a3455b86b9afba091a2de9b78d20b26db763a120f1ccfb1e6570",4]],
[163143,["87a284ae4854d69e9035504403bcfe2aeb7ae5f6724f11504918cbe3b160b131",3]],
[163127,["6080c32890f65839516ed210547cd395de395f4e7db0cf8bf92b1bcbd932d1d4",1]],
[163115,["aa815240ff29c04c51b3b7e76f4982989a49b7599ee43ae34827049c28d8ce69",4]],
[163113,["36cc7266360f8ca861e9c422bb3459101c4dc30a33c41442aaa75f25dde1c2c9",1]],
[163082,["e917d74fd81917b52703e2c59ac9b43da1af10641501c52d725274302f9278d4",4]],
[163075,["d5507dff5c147581b19f2080d5d74f58bdb47edc54e89574bc56215fdea2c9a6",9]],
[163074,["61cd8746d4fa17c995a2d3e2fd9bcbdfd061b9498ac35af61ac0195bdf2ddee2",1]],
[163058,["41f1ee442c86869a6e0a766ee0c7d8dc63fb9f8cc3d49179f2c60ab3c339ae53",2]],
[163057,["7df71fdfcc876518e37ba0f3bae93d9efc12f01f9068a20b8ee2b934f769e8be",1]],
[163043,["7813e81184d0ced188cd48a8b1af0a6ab4efc0a852f09dce5c469a58069bdfb9",4]],
[163025,["87ab35d3db96e537015ff057ca93be2fc5d4665779fb60109690f4cc0dea91ab",2]],
[163016,["e32f283dad7607908541856d4e408a382c4b626b5ac31ce7a25354a51bcc4f27",4]],
[163007,["ddbee07ab1566bfe5e3946e01e0ec4018251ceb5953164cd7d83171e5e30a641",1]],
[162994,["974d086e261cc7dc0eb716ae6d13c526b27e6c1362a333f2609801c788e7321c",1]],
[162993,["049a91f359210b3845754e0d499950103e7708e7172c73e83342a0f3ad97b235",1]],
[162958,["7f472f544cc008f9b4e5d93a0aafb20c39d40c5e9e7bc9e24bbccd30da28708e",1]],
[162894,["167890c18046dfcf700dab6b353472b04388e4363d3026a5848c4b739110c46e",4]],
[162893,["20aa717ec0851969db1f1ace3ce95b956f9d6d37a37c4fef9db44a430265ec20",1]],
[162869,["b5de33664c94d6ef819d45c5e5f10c520a3fc10e411e4f1f1a875f2ceb944476",1]],
[162867,["755a9439cc3d6e8e8e72103436bdcb700f9ce79895717f4800f40aa4aa65d2fd",1]],
[162854,["a031d2cd9ebb85915f4ddedfbf565e703a7587788aa00d93b075bdf9aacd4aff",4]],
[162835,["3d814ec13f775a0a225bd9ac2a55a58d4c8f3bdfcef24cbe0f902eeec34e6472",2]],
[162827,["6050dab2c65de2ca6fba1da43292c9fcd64e66fd50bbd1c2df116ee808a5228d",1]],
[162783,["c3302d3899b5fd3e71ab42e419b58ad6a0e473097eeb094acc785cf30153b110",2]],
[162751,["6fe411947435e085d88c4256747500df3935f18e8036fe86a6b3ca5f4ce28209",1]],
[162742,["9b7e5fc88313d96337c81fbe8b9a3436d09f45ffef77fd1463b12652b957fadf",1]],
[162738,["eb565e5741ec113154c9e52ee0c5bf6377f29b992f0932355b89ccc9bd683f22",1]],
[162725,["74b9331e0275c8587d4754de6afad8d9d0012cc4d30cbf5dcdd39baddb870f45",2]],
[162721,["6dd64a634c4baef1cb8adadabc944e652dcc1dd06edd72a61ad5e04b757a5c38",3]],
[162719,["467f8a1c0c512717c32d5bff231c707284038897a66a3045be2fc848408c9ce8",1]],
[162706,["3b625b3fc07ac5ee4f12a21db87f906b2664daf1a9fc0f0278314711bcccdff0",1]],
[162691,["5fe0d0655fd8c07f4d8c06822eef863c03c890271562b8251e82e6674e2ed2a1",1]],
[162657,["4317a6c40cf261c9e43156e5879017266beb37b96e9cbf6285636607da7e0d55",1]],
[162624,["b2705e13c6430e68fab57c7deb0e2e8ebe249d4d8ee256fdb0459bf8d3d5dcda",3]],
[162584,["8dc18823de5558702d9567767622c5219044af652f4a8045a2c24229b4becb3c",2]],
[162564,["3f34d69883497bcea638398cc47185fc04c01c164a27eb59f334173fb20256eb",2]],
[162558,["89cb11573f5cd67f4ce00292e81a9d585ea5ce4b08d8a9dd78d463298e198353",4]],
[162557,["c1ee9d079131d592c85d5df81b2f07a3ea497cd23e16d2b382bc4c9462f4904c",3]],
[162552,["9b4c4bfa60b200796959ecace385d54bad801f7942467f1ba204a09284b94785",1]],
[162548,["a378e319f7576a7c64290d7423130a7d3e89b561824f2cf6a61b2e4cf5de9be5",9]],
[162545,["7d7369b6b1202db25e75f1fd43601d50876eef780b9f152729d523f6478a50d5",1]],
[162543,["9f99a5cd4a2ccc357467c6a11dbf46ada02099d9b5bdee44ce3b173089328c54",1]],
[162525,["ce73730415a7247998111f685e126a1de544339cd753ac5ee49b5fc11fdc2f6d",3]],
[162515,["845a3106f4299ca1ef5b7bb555b3cc4457a35584ab5051a1c46e45d4ea2d5caf",9]],
[162511,["ba787b70a5bdaca05c3a868f2f6b789a4a6b952d9415dda755fc8f3f0b2ff24f",1]],
[162465,["ea6df9524ceddcda17c9c152ac4993cdb89d5aaf5e897e3a445aea2e69aa8b19",4]],
[162423,["7ba939d870bd16cfd0dfc212adb2199d1cf5f090a9cbb2b1fc31e581e5e3853c",4]],
[162386,["ddb7e6d7fbcf0568120359d7c0d90e862ba016684aaadf84e9fa3efca609d294",2]],
[162384,["7a7face2f574e3850d61368b1b25bd6c9439d7e555219e2c2357940ac9a3d560",1]],
[162350,["6da60cfa57e323cb01d28a64e0598e750b3414e283df6d6e9650a58041db6e0c",1]],
[162347,["860484fd91fd335441ff66bb98ad3fddf3fd6b1c5a461410c85493566f75e3b5",1]],
[162314,["54a159f977695f63d78019eb273e59b8551ff276cadfb78804a43f1741178a76",3]],
[162313,["12fcb2de716abc0a473a447b1797e6a0a968cbcdf9424033940702f54448dfcc",3]],
[162310,["14f062e7cb1bca7b29259ecb4106be49f25e55e9f61d2b405b5fbe2cbd5f0187",3]],
[162309,["c2eee2cea8abf734de262b3ebea7191e11aeb8d81897248c5ca7e472413f91db",2]],
[162307,["ace7a2502d1054e6e80031d978c07564c145a9e61b458e599b8810f3f2cbaf9c",1]],
[162297,["c595c3d509649c952f1eaa2e458b3a689df1829de7e2ba2bf2abe826ab71d4ce",1]],
[162250,["e74ce3c8503e80decd0ed23d4c6ecae61845ef23d954c9b53e7a164fb905e545",1]],
[161934,["f0af588f72536d7418ba420a84629e8b18e04a5cb2368b8bc544ff771a5bf8e8",4]],
[161880,["2e617be525b67259aad5afe0e4f1146d0715402968622db7af9c35d1eb6444c0",5]],
[161773,["d3b242450fc6177c38d0cc8305893ea8d0c6d92812ace654337f876e495f1ab1",9]],
[161457,["3c63b101367d38343eb80f60fde3556e50b9e130368094098b8eec710217e3fb",1]],
[161347,["29f461f77997584484fabfd82405fc0eb662fccd00a7119a8d19795809efa33d",4]],
[161317,["b75d72239c33bd7a118cb96e0781235f09efb723adec784dac65cf65bcfd1cc6",6]],
[161235,["886aa6ad97793772cdd7457821ef1571b02d2c581c5828fc3fb29e7f4504073c",9]],
[161064,["7aa1bc0fe1d8c830f08bc08abd52a2198f0c5fff191f437b44ae68b6af205fe5",9]],
[161060,["077bb2136286f2d32975bca0c19bc767fc05545e15f96211173b2a0eb4c39e3f",4]],
[160997,["310b353a2c05fdc1cb175ff123055ca57e41c2da31a54dd940f4be49e8ce60a6",1]],
[160833,["409b5789fb338187df9077ec37a925111fb08a19c823fe50c1d4478c1fc5466c",1]],
[160328,["007d83636da52ed4ef5eb1dbf416d4926e513eb7ee092193f298536190032d1c",9]],
[159877,["0e6b4edc4a6f951f06a6f11ccf392cfd37cbdee73b4a46be4ad571ddbe761e5e",2]],
[159832,["c06ec5744697e480d1cede17689ed6704c49def6d5834a2599edc54d5d22402c",4]],
[159822,["ac85065af792802921064c77b0c64e474b8a3997a13f3f5658dcf61f614e7918",1]],
[159493,["11c71be4961b3c20c6ccb2f49719542c7e3553cf72dd0957ed50778f7e1d1b52",1]],
[158945,["cd6b35048aecef944da4f587e3e06526a84eb02e4b10c119c884d25c0fc07d85",9]],
[158774,["98fe1ec53fb09da419b4974781b0463f0de64936f2137c39e4c3915093e65e96",1]],
[158749,["a99627cc908b57693f7649740c1fd7ab129637ac3341051fcc0637982182273f",1]],
[158484,["58582fc3bc574a2dcec9a1d959fdc3eab33b34cb103a7c237c1be979c7135928",10]],
[158175,["7a2a68d87cf4f56c02109b4bad6c5799db069a593085fa32da3d98cc22283a3a",1]],
[157953,["0da290a003b837d4adc777d8b500b2c7c248ae041334ca9ad886130a977adb7b",6]],
[156966,["256ac392f02ebb99b2d3cfe49c20b3a7101aa5eb9535cd0bd92aa3d8b03f1d95",9]],
[156781,["2993e26a73ce816b05610bc79c6e31e81f0420d8e6d872cd7e69ababe9761470",9]],
[156674,["8f6294649550f678c2a79a99ef5f4f6c87ec92b98107952f138f97bd7cb6bfe2",3]],
[156062,["499fe1f442ccc2f4e4f201de3bf4ee7fbfa2f41d7ff452cc2295aece60ed69ef",4]],
[155930,["5cc701d7719579a95c0c769c064b24db0d1a1d1343144592d9f4df35f19727ff",8]],
[155845,["39354215b58b5efefdfd9b7b06fe72605be68c6025f3148cfe378cc8003bb40f",1]],
[155804,["3f0134d933a373565673dd8f49f7a5c5b03bd8e446d99fcccfc9585959972eac",1]],
[155101,["9110c696ac5e4448f7dcac1cbf2dfb7a4c144d756f74d69b18cda95026da1734",9]],
[155047,["63ef76254388a9102e506655dae90efca0aa4d11aba51db6b68da7764f331818",4]],
[154989,["c8717c0dde1981715414fcc12805f32238225faac0c58394d85e09ceb7a6e92a",1]],
[154979,["719c8192e4931ba4d1d5e8f0ffb2ce4c87427d8ec96b43f3d921f787cc0b0fe4",1]],
[154974,["59c382af15eff4979e08fcdc2abed1575de2157e0a2fefc49901969e9f8ecde2",4]],
[154877,["720839640c80f349e01e5efe62af6d7082d47018b7c77d070067152e23b40cb6",4]],
[154855,["e6483744e7babeace5a3ccbbf7c1af2620a88a1582dbd9d5a92476683a10fb81",4]],
[154316,["ae5bd2144c106c4af6d0f85edae0c10fe2d5ec24914e69a73898502fb28c0606",4]],
[154224,["133c839428b8a7e5e3f0f5739dcec52e2c221afc7685f1364c23a310220cccbd",1]],
[153974,["90ec6cb0a375ea543cf24a7f70dbe3cb74928ef214ad65d7a8d58036c71e841f",1]],
[153837,["23c0224beb220d4ca84be4a8ac52e269d913ee195df404b0a948087132488c04",1]],
[152853,["3f303f26db35f699e59bbfaa394805e7596cd2be22c0fbf108d46efe6b7ffd2c",6]],
[152681,["986557f981b924236bdc363d476519e5527fd8bd30cec9d6b5952450a8ac335b",1]],
[152419,["5b29d8175eba039ce49715aa0205ea2460640867d6aa9d708607ac1e844b27af",0]],
[152238,["799c05ae98dcf547415d997d7837fc62e530b120dee11d0f32bc592b708f4128",1]],
[151985,["8a89b7a2907e5b1918b7ca90d5811ac8d011aa0df3dbf3582e70fb3bd50011a8",0]],
[151875,["fc6f06a08d1873de80ae517fe0632c8c11447ec8491b90b8f81e5a521bb69556",1]],
[151700,["533cccf2f1da0b308b027b30e7eea562fd9be9544d9143e26c275af3d3816efb",9]],
[151518,["c66eff69cfd4ead218b42792989fe34622e62c009787252c9a684ca155ecc48b",1]],
[151196,["de4aa0ef6a3658940932951e233d956414d8339b9e6fb67db533dd3c9eaa2737",1]],
[150824,["b3d7b089553e6eecb95114a5435010c80bc9168b6485d526e5aa3b0ce3dc4555",1]],
[150518,["f0a58bc845642b6765491a4a19690ef549450085ba97032bc756e459c897f866",4]],
[150486,["fddd830c79427f7a4a7a39be0e1faaa0851df297aee682d411d3f788eb62615e",3]],
[149999,["4991426ca73c6d215e1031c990e3ee11d0066eac1ac5bb394bb54008b6bb3606",4]],
[149677,["fcf5f253042f5e226fa3a13009058d82983ac841c4572ab650bd440df78ec587",1]],
[149436,["9079222da26317a3583d7f0d96cd0c233fdcef39b25cc9da098a14580bd7881f",1]],
[149324,["10ce627a0ff1e3cfe7fa9f18f5baccdd4c312841bd4a3e83bcc2891e34c8a7ef",1]],
[148910,["d6092c7d32097386972f890ba6059bcd2634d35806d34f0b50dfbc1b39935a4c",1]],
[148851,["4f58cc1177a2c54f6bbc81518228a66f95d11ad2ef773295d05389b87b476498",1]],
[148662,["5aef5a5e2a1c5cf6a2589846cf49db00efdfb5d7fe2d3d219cf78d2ad1f8bb34",1]],
[148479,["a06e02578f8d94985662ed9888ebbbf1f59cce20d6168874d43bc2a9af12bd77",1]],
[148377,["16b66f59d28d6e4b96af3481aa1236cd4fab9765d3c2f6992baab7bf9df9eee1",1]],
[148341,["983df216bf8d7b649a604057e7c8d8c9400392510c354ae976a102f494fdec3e",1]],
[148318,["76156725db7d00e250706a41f8f967c2980e56d5961f5aec937da9c3c29a1d0a",1]],
[148186,["2599fc673ffbba0a1b790066f1427262f14728d962e708b43202cf05ea3e3efc",1]],
[148112,["7813cd769be05e1205df2463f3e1b8373e67e1ad3b3e5edafdffa2c75f62eac0",1]],
[147901,["f9ae004800956c7f190099b244b66645d49d6056be8a0c77c30863a07e233b81",1]],
[147721,["036ae4a35d3a99672a6332006c2386a9e0b59947486168d7fc72ffec6ac374fe",1]],
[147714,["6dd7402ea96e5c6ec489231157abe4f27015415ba3b107b04481e0c49b49a9b8",1]],
[147635,["c0dfa99775458a9152f492f354519e63b26fad9b169ef25d295df1548e21c780",1]],
[146887,["a7cfb39b243dcf57e567e6cecff412b41521c8534e4c0b017bc368db0bb6fa46",1]],
[146746,["60dee4648e7f5e2e035cd8965b17a5e05d3d7701714654acf646cd564079c2d5",1]],
[146103,["3d0ef48ca609d8c6e5a3775be97d2b25c33ac0947c5ed9f42ecabedc73aecd76",2]],
[146066,["404fd1ef53cf9435b113c808c89fb333ab774481b94a77e2503a7bdf150b451f",1]],
[145844,["438ff49055fc773932bb7f202d92a8ddf968b13b571ee95a39879f80cedcb830",2]],
[145749,["aa695d75b5c19140ac2d13f79794584cb14e499319284689af4ec5bcafcadde0",1]],
[145305,["25ef3332dfe5460d6a0e0a900c1281a68934506042714c2500f1c17d114de39f",1]],
[144338,["87943c72ee0892ca5bdbfbc35e97eaba1842b56e12509bab403223d3968bae43",1]],
[144010,["ba1711d3bdf1d62230f23e71fed8b4dadcb2affa55569937eb3260ba12b6b4e1",1]],
[142733,["46c91741adfcaf65f3bd7a10e20f3cc5cbcfd9674f5b29d47c24498b1dcf2291",1]],
[142688,["a06fb345731808bd1664c912d1f9d5fd2810efea5e819320f66704bc136edbeb",1]],
[142621,["bf4cc12c176222fc3236b10cf7afc59ac2d37c79b718026df95a2f66519552a5",1]],
[142579,["baf1daf79430faca0dad54c97c1b614e77ef565e3555aee6212c00071599810d",1]],
[142444,["cf7a81589664feb8ebe49118a3930b08f9d0de718997a99a6da43d908702e319",1]],
[142379,["0811ac06b708f34c880b64409bf7b3352c6433345b75b9d815d6defcb8dfbfc4",0]],
[142196,["f7442bacecc7480bcd1c98831938aed688dd693b436a852f8477df5b015e7331",2]],
[142153,["89ea395870f529cfa83570fb6ec849ef2cb1c5913f129fa873180d1b92e04041",4]],
[142083,["be0f61e1b07ba2fcc151ebc63a14077cceefc5b14b245569667f066a60a7cc39",1]],
[141893,["fda3a1d2428dd2328b6692333c01e8d63e2a11c5aace4693f9bc96d4518608b6",1]],
[141394,["981930e8aaf3ebfe7943496fe656460fc9c777f7717be2cea5b66f4723920c8c",9]],
[141313,["05e9ae9aad39cea3dbba91cad735642053fd48fe466a3b7d7fda4f352db15529",1]],
[141125,["e12e1d58bab8344742b6ab5b89b410e0a99a8e6ee7a12bb327399bb1c16c2dca",4]],
[141123,["6e463e786ff48c851392c3f752ce7a646ce2a954ce214f4bca2b56de16651b69",9]],
[140988,["33d961931bce080fbe7cc512264c8e93f27a8b37339205aa52c9cdf429a7795f",9]],
[140963,["a7f4c5beff50b76943bf611cb419e5f4126fac0b711a7e1bd3d0649c586fd15a",1]],
[140839,["6e7215d77c8b729e9afd52a7ae062227f9878880f941e34b29618270630c77b8",3]],
[140381,["dc30abdb175bcf56a570e75c939a5cad3e234a94f072272f2f884f0226ca5501",1]],
[140122,["96c097690ca6f271209418f1c5a999e7e9305f967c16eaa2c72c6b561778d1e8",2]],
[139839,["dabf4d10963a24c09647d5171a1557f90ff3c7c95adeb62322cd571e4b77446a",1]],
[139648,["09aa6ae8e454689be1e69e212f06efc03a0c61fd40d6d35c3becf5a3c4d72baa",1]],
[138664,["9650a8181e4ea998f814ace195d809d22b3301de6d22c73dbca271f8c681e546",9]],
[138662,["b9d848ff8a49981b91be223e973607c0fd0dacdda13a9ab06af3a1e7be377774",10]],
[138471,["29c7b2abe84b8d2cb3ce5da6d3ed41e3039c1b661026d8cbc754523358b42963",9]],
[138155,["ddf128277a7d5951fae29ce62321d31da6f5b29db6de64683a254d1d65b5fa2d",4]],
[137666,["2e9454c2623003b1c26580b7016175f603f457052505ae56b1a96376bf144d3d",0]],
[137335,["c19ffcbfb93606708b5c213da760e49ede24d6174bfa01638e4f8e5e49308759",1]],
[136794,["ca603cac9d42372b43ec9c8af20607432f0bf3dbc3157ed9be10d0a32d76f65e",1]],
[136698,["fa68b59a07dff5b151456ee5bcd05f284a5d7caa97f0831b418d20143b000456",4]],
[136681,["51aba2ca10ae17c4163b8ca49cb226e6b1de0a486c7f327b961df307d5e4c197",0]],
[136442,["3a4c7cc05c85d9e9d49b3566b92e5339bef8a6b937678c4f7809e515d0fe7e2f",1]],
[136323,["aca2abf9120e1ba016fe9ab053f826f92b9a21d6e4708942350bfb9a7b0ae51f",1]],
[135739,["627fc6b06ebc8d0cbcd7f0b85dec435768c414556a73ed829b2bc1e5cf1d4e67",4]],
[135618,["7ebfbce560ddb5eab33f6164fa03f8810b6777c3add5e5ad82676727a03da1cc",4]],
[135481,["f1d2df89b49038f2d52de87ebb60d6042167dce8d744ecfc3a041bae617df27b",1]],
[135371,["e3ce28e620020c70adc1dc507c0c0ed40c8d0818c32db2d606e7dcaf798849af",9]],
[135235,["aa04755af60929d27366e0b6bfa005cc6878cb1b23822f8b219a0d2b76ce3742",1]],
[134600,["320a56ed8d130c1da093fcc8e80f95dff60e258575fcbc0f4ec563009fd74ea2",2]],
[134522,["0d041e63b166e45ba6b0dfe700b005bb52fe06a3e5cce7a6fca83b1deac6f9dc",5]],
[134434,["c38bba584d06ea8154fcc89247b0ac75080d30cd8053578c2fbdf48ca24f9880",5]],
[134353,["c6bfbe57e0182a44d82368754f833a5c2c867568afa582a67614bccee9e3d267",5]],
[134239,["05f974db1e958ae5fbadc0ba548e3ae0d38fcf6245bc65d7b6acc9e016ed11a8",4]],
[133723,["5a8d824ed0ee5df14af71dd63d4b514a59acdc0d3e58ab4dc2e296c6cf1cdccf",5]],
[133658,["59de6001f805b9cc8eeede1ddbb5d11dce551d5af64e8bf082023bc847957d4e",1]],
[133642,["eafda1dd40662bcc7dccb285eb06c0466e8aeca9abfc5d0dba1f77002623c577",9]],
[133203,["84ff99115b58ac064d22dc96744a09a76eaa033cbd9e2ecd91178dcee3236ac2",2]],
[132929,["55fa1460586071d963928c876f3405153e32a5c2c527a181b091f3c702458535",9]],
[132741,["edb5de313e8dd61863740f2fff9fb7b49c831999ddebf1bbfddf8e5abb52fb06",5]],
[132265,["9f16874bd3807c9c810bc6b0d141cadef426ec9ec4966f27c399120dbf572d15",1]],
[132219,["e491d90d582dce427e62f47bc2065d6fda967b298364b8ce851628e22ff71939",5]],
[132112,["1005d055b6a7c7858c02bbb181e194c8decd8148cc719105f6574a142191860f",5]],
[131456,["9aa9504d514b62663c56b3b9939fb48702bf1c5c5247f11def3c9942ea160f6a",4]],
[130848,["10d5e4747d52c0ed1022a66857306fa53a568fa9e9be150436c6ae0ff21b2e29",6]],
[130741,["38ed14ce837ad8ff14ca4eaf15f0be3bc231c290801a6bb7c61a918005f14e70",4]],
[130585,["dcd365b6b33034339b548f6621fdce789c39a1e2e7facb15ab1b72d576bffbd2",9]],
[128992,["12e5ba63d0de6f3ee9d62ffcb47f604e076de4f126cfc8f196345c06b20e77b7",1]],
[128856,["bb5d3b7f439361ab8e05fa5b724cac4448b9419f473e601d7c2bba20a7f281a3",6]],
[128817,["abbdd28d958c913f28f3451c12a833d72e2f4e1a123f4aa725f1962e078b8e7d",2]],
[127915,["9684143e35525d1ed9dcc2c360ee9ab5fac78bbedc78edf2efe5e8541794f031",5]],
[127387,["ad8205a9762518021aaf47ae6ef87b64267c77370b178b74ce8dcd0ad3744f96",9]],
[127261,["c3416a85daf0a1e2782fa495f7dfb413b7971361fe43efdcf2de7f43c39f43b3",3]],
[127047,["e3bf3ed7a40fb1bf985cce48849b7c807a2df96cb2e56897c774ee1adf878c0a",0]],
[125820,["a27a2c70061ae3e5dc1a3b89b4fef74c964b74826538398e6fa12ddcc2c1354a",1]],
[125183,["14b55fb33c27f8d97b5c98153c5d60c58491b9299d16cbbe316efd5106d11aed",1]],
[125155,["30e47c295c521c025fa88c49ce58e928f9d8bf832313bf3dfb50963625a1a268",1]],
[124936,["bea2d051bfdb5e45a8417db1163c40e3d04b6da84c92b19169410b2297ab3ce8",1]],
[124401,["6cf8d7591e8e9e7512f92798b7e7c32f7de11b914ab475bf6878cce86a0891a4",1]],
[123941,["b53aba9265f89c5da40d8b49cddc9fd36366dbb1323d8b7bd99fadd53f5f1c0e",1]],
[123752,["80a466faaf56e40a184d8fc0fda69f7305217c119e15df0f5ac3dbaf62256fa7",5]],
[123598,["45897ef92eab111a68a34a791a4e6fc7a0a89b35994335346e73b217f28b350f",2]],
[123313,["1124a87127c699a28d4df0f1ddc3d07b4821b446e84acd2b6b46c93e3bfc35df",2]],
[123188,["6116b854681eb79b602ec5678304e9febcb92bc9d778fe2a7637032e5af0c708",1]],
[122201,["1a81202ae223911e903eca2c2d8250e03672109fdd523086ca47cbcae030faab",1]],
[121356,["29f2d6be5ec43c7aa0501749efefd8cbccedb34b9c929423f29751bbc4f11c16",1]],
[121260,["0816e2b807a094218b6fdfd61da02ecae262dd5c7ff2f99232f84096cc6b98e6",4]],
[119688,["518b264860a14ffc504c4d8ee407cfb8b574ae59f5ef4be6383ec5529414ab3f",1]],
[118321,["7bf94040971fd1f6a22b11fd76eb500bd84f649ca83a4b6553b007ef7a776c7b",1]],
[118306,["4b33665a65f0e03d17c38ad4480e05c7233e0f440f57a8e626a246ddc7277805",1]],
[115255,["a856683610100784669ff926b7567d3f65dae699504055b004bef950722166bc",1]],
[113795,["c6a6d452f73143139c8a50d1bc729b6609093548da1b8e9dba462cbc80ef1905",9]],
[113788,["1d318e7c834228aea7cd4d2ed770887937fa88fb77b18eb30b6bb9ba4d8e5523",1]],
[113783,["6c88bc0600599084d0102cf05458916f1f232294066056ea02c8bb01df31cca3",1]],
[113618,["6ed56ad9f8d5e26ad123a75126fdbe3d8c2f0175e2241583139ca7c02317b95b",1]],
[113492,["5da1b9aae551b6a31607ff01d3723cfbeb56796114058232d479f45d311d39cc",1]],
[112801,["8535c01f5a8f8a6f49abb48d35efd9eec5dc85d526f5855c6be795648f2d3cad",7]],
[112674,["c91251eda22a0de44a4492e089e5a95125ed3627ab589a28b5dd3543c1b555c1",9]],
[112416,["f65381c6a284a808787178fc965b88ef8843c4cd93c65e83af573ab1a324da9c",1]],
[112178,["cfb3c110d46504e706ef70eec2b8810b623e309363a10f0d955576fe1c7086cb",1]],
[111579,["72344acb2da0f4d91a095fe0d10df555b07c0b98e5782908c878fffde9d0b992",1]],
[111428,["f2e8f6c26d4d8aeda303db1faf74bfab4a5aa41ef5190f295e5e561b6d6d1427",1]],
[111355,["2be4a44bbaa4cc760db608e48a48ba5381bae801f5decac01a66b6241de2a3fa",0]],
[111329,["d86d0f151e69b463a41a93c61a43d43c233c60d2aaf073a6994e28718fd8bd68",1]],
[110975,["1f32163b9fbf07fb32fc5494422df96d800d742bd34345e06c3aae21e5d73011",4]],
[110891,["400abe4da8c448e9a0c01c4be6c3cd300cccc96357dc06d0be579f51a3ba4678",2]],
[110870,["7e0d515bc87b56572c411cc39ced41640548d9a4b54c953984a92f7afd945e48",2]],
[110680,["f7c7a59878eb9fbd53696bca627ab19b5a3f617728d498cd6ed80403f21ecf21",9]],
[109813,["9879c4b0446e9e624fe4822826bf4fefc93a42626fc16ecfe1a1620af5f3bab5",4]],
[109783,["1f3cb060fee3a2eec818d49721367d55e399bd17031782960b5eddf6ae5db047",1]],
[108874,["9eda128c7e5afe9b19dca1a9f7a6b7edbec59951210b404313539fb2e79b627a",1]],
[108436,["9d84b35643cab3cb31e3df1ed7836d0daced97f32d6d82677fec1ee9e4d4991a",1]],
[107432,["b87ac09d2d4bc0a7c10de9dff315053174ea27caa3d4e58b7017d653353d0e2c",1]],
[106519,["d39b01eabf21536c5aac9ed22e14127dd13546aee34936d42a16bd060cc0c0ab",10]],
[106348,["d216a7bc8aed3948141b1da3cbd03e49dc0ec26141fa7009276064a9b850da3d",1]],
[106249,["a07facba1054e296d6177d3495709942d61914168c91bd84ff3e10c6f629fbfb",4]],
[106028,["481703d327c3097da29986fa91bc3031758a2061d6edb46807f015529792dcb5",2]],
[105471,["fa8e13a1e730e76dce12f671da396c3a9afea482551008a03f198bb5d79d8857",4]],
[105345,["59e56e283d50bc60882925574d243b3abdf72307c5f437103d25bc5bc5e03e51",1]],
[104972,["31b440031384b6e468d8fef60bf7c53d08fbc88e03e576163f9d2b70d17f9e35",1]],
[104900,["2829bbf3c465e59adccb31e582dbf17ab4d316978b06f258734d57f8d75b9c00",1]],
[104104,["99d8fefd3f83d21c5d9c6ba3789c5309330ecdd5ee86f85ce348a93c92430f4e",1]]]);
// Keep the v1.23 per-post keys. Only never-sent posts may enter the queue.
const skipKey124='vk:dec:wall:'+CLIENT+':skip:v1';
let savedSkip124=null,skipBroken124=false;
function readSkip124(){
 try{
   const value=localStorage.getItem(skipKey124);
   if(value===null)return null;
   const obj=JSON.parse(value);
   if(obj?.version!==1||obj.group!==CLIENT||typeof obj.value!=='string'||
      obj.value.length>20000||!/^[0-9 ,;]*$/.test(obj.value.replace(/\s/g,' ')))throw Error();
   return obj.value;
 }catch{throw new Halt('Не удалось прочитать дополнительные исключения. Проверьте локальное хранилище.')}
}
function restoreSkip124(){
 try{
   savedSkip124=readSkip124();
   el('skip').value=savedSkip124??'';
   check(el('skip').value===(savedSkip124??''),'Проверьте сохранённые исключения.');
   if(savedSkip124?.trim())note('Загружены дополнительные исключения из этого браузера. Проверьте их перед сверкой.');
 }catch(err){
   skipBroken124=true;
   el('skip').disabled=true;
   note('Удаление заблокировано. '+err.message);
 }
}
function consistentSkip124(input){
 check(!skipBroken124&&savedSkip124===readSkip124(),'Дополнительные исключения изменились. Обновите страницу и проверьте номера.');
 check((savedSkip124??'')===input,'Не подтверждено сохранение исключений.');
}
function saveSkip124(input){
 check(!skipBroken124&&savedSkip124===readSkip124(),'Исключения изменились в другой вкладке. Обновите страницу и сверьте номера.');
 if((savedSkip124??'')===input)return;
 check(input.length<=20000&&/^[\d\s,;]*$/u.test(input),'Укажите только номера записей через запятую. Изменения не сохранены.');
 try{
   localStorage.setItem(skipKey124,JSON.stringify({version:1,group:CLIENT,value:input}));
   check(input===readSkip124(),'Не удалось проверить сохранение исключений.');
   savedSkip124=input;
 }catch{throw new Halt('Исключения не сохранены. Проверьте настройки браузера.')}
}
function skipInput124(){
 reset();
 try{saveSkip124(el('skip').value);show('Изменения сохранены в этом браузере. Нужна новая сверка.')}
 catch(err){show(err instanceof Halt?err.message:'Исключения не сохранены.')}
}
function history124(){
 const snapshot=new Map(),restored=new Set();
 let broken=false;
 try{
   for(const id of approved123.keys()){
     const state=state123(id);
     check([null,'ok','sent','absent'].includes(state),'Проверьте локальный журнал.');
     snapshot.set(id,state);
   }
 }catch{broken=true}
 const matches=id=>!broken&&(snapshot.get(id)==='ok'||snapshot.get(id)==='absent'||restored.has(id));
 matches.inspect=async(call,seen)=>{
   if(broken)return;
   for(const [id,state] of snapshot){
     if(state!=='sent'||seen.has(id))continue;
     guard();
     // Require a complete feed plus two independent, consistent reads. Never
     // interpret an API error, malformed response or changed result as removal.
     const signatures=[];
     for(let round=0;round<2;round++){
       const response=await call('wall.getById',{posts:'-'+CLIENT+'_'+id});
       guard();
       const entries=items(response);
       check(Array.isArray(entries),'№ '+id+' · не подтверждён результат прежнего запроса.');
       const count=Array.isArray(response)?null:response.count;
       check(count===undefined||Array.isArray(response)||count===entries.length,'№ '+id+' · ответ о количестве записей противоречив.');
       if(entries.length===0)signatures.push('empty');
       else{
         const item=entries[0];
         check(entries.length===1&&item?.id===id&&item.owner_id===-CLIENT&&
           (item.is_deleted===1||item.is_deleted===true),'№ '+id+' · отсутствие записи не подтверждено. Повтор заблокирован.');
         signatures.push('deleted');
       }
     }
     check(signatures[0]===signatures[1],'№ '+id+' · ответы вк различаются. Повтор заблокирован.');
     restored.add(id);
   }
 };
 matches.restored=restored;
 matches.snapshot=snapshot;
 matches.validate=()=>{
   check(!broken,'Не удалось подтвердить состояние журнала.');
   for(const [id,state] of snapshot)check(state===state123(id),'Журнал изменился в другой вкладке. Нужна новая сверка.');
 };
 return matches;
}
async function commit124(history,input){
 const assertCurrent=()=>{input123({input});history.validate()};
 assertCurrent();
 if(!history.restored.size)return;
 check(navigator.locks?.request,'В браузере нет защиты от одновременного запуска.');
 await navigator.locks.request('vk-wall-'+CLIENT,{ifAvailable:true},async lock=>{
   check(lock,'Стена занята в другой вкладке. Повторите сверку позже.');
   assertCurrent();
   for(const id of history.restored){
     check(history.snapshot.get(id)==='sent'&&state123(id)==='sent','Журнал изменился. Нужна новая сверка.');
     state123(id,'absent');
     history.snapshot.set(id,'absent');
     note('№ '+id+' · после запроса без ответа подтверждено отсутствие на стене. Повторная отправка запрещена.');
   }
   assertCurrent();
 });
 assertCurrent();
}

/* Archived ordered media fingerprints. The remaining records require an explicit
   local baseline and a second independent wall scan. No network calls here. */
const mediaArchive124=new Map([[165513,"78456bcc632d589d1a00b9292fb99fb699138114d335a98eeb0736baece1b6cd"],[165512,"07458a1b227ec1589b3c5586c8160e77e251aab27c4533e1baf62cd8e16675fc"],[165501,"b35037a5116461b9936f5820a6e82083c1ab1e1115101a840ad3b533bdbde668"],[165455,"674c68cb2298ba3422973b42a87ebcd2680d1ba9abc310dcc26544f7cecb24fc"],[165442,"89f64ee153a27fc9d8461f9725f67f4b7daf270d0a79b41f12dc61317c8f8b5e"],[165441,"6330ccee69fd6cc75b2b2d94b8c935688f7d68cc9f42888c525ba3ab4dfec170"],[165425,"ecd937a0d3d174dbc19730f1562ff0c3a929139cb03397bf46fb37f9f667f036"],[165362,"8055c1179fd81e6ec4b1681cf7d448d7aa54556c22fe95e803335f0e775e2694"],[165355,"7f70ec38ea8488c571464dcef66792841a2a8878cdc6c3e44b3d985b2da8911b"],[165328,"f1c1b2dc2edad4fa7d8db89b88d47e9f8081b20ad4d3df09c38a46724ebe7035"],[165321,"426c30416e1a2ba3444d82b075203dad2825f88fbeb112069a6efcc835d478dd"],[165315,"3d7d2bfdafa27e7cc816e73d9c0336cb737222152f1927971939ddaf03676ead"],[165282,"9468fd78c697ed64c053d966e7de7f3073ae7da0b2823cff75c72d5f2cf1cc14"],[165280,"5183e0f1eec15efc2d7ec925fefd5465d574acdd16ec8d77dd65e66317e52317"],[165249,"8daa8e1fa95adc5a9445e5dd23aeb71d99004d9896344a230c8c783902ef8447"],[165175,"e0fb7750bbf12fb9c0fc57de97147d7098a7b280cd928609036154aad008620e"],[165172,"413cf48ec1bc5d66cd7fc7b95751d1ee9c9c33e9897c1820ab2febc7eb8a8a1b"],[165148,"d7c79715ce712d6e72f0c90ca1ea417a8df89326181e27d55d1b644a96c42e26"],[165147,"5944e51692cc05f0729c6b386628ed393af429ac06422bd762fcacc1ee01aa85"],[164956,"15636eb0415ffd2230c13f028bf14df6a0b36715e2b70567980f3d2bb3e46d5f"],[164955,"6f74dba61a42a8c1a0b7ebb5d31ecd5cd37f4726d273fa07145826e488d30943"],[164913,"3304668dce831cac4a5da940cbc8ea4ad8a7fb9e5364c644642eb63589805f35"],[164904,"44e45ebf4603c6548a90285b2d2a4a5337622ad34131943154b0d04c6d014728"],[164895,"97f09e11d2202f11c816e378432eb9a3e9fdc507cb587a0a1e84b66192d42cf7"],[164839,"1513f9fde624fdb569fdef1311e7745bfb24023bb60ad417bdf4983c8f9cde7c"],[164836,"2c0a6f3c1e8a1a8f58ca705f4b37b60f1d21cdb63f23c7a9ea80acf1fb1bfe06"],[164814,"2984db3a9eff9db40088717033b584856e27eff7e13eb441f658a62a6cbf6dbc"],[164803,"c1066c088f864ba16f93cc81e873f7e5c48fd2903f7cc3a0419588afcce95260"],[164787,"cdd08f54cb59e3a267cba890f9546179ffc80bd4449cca9c7fd74eebd99c6099"],[164786,"ce746c67c86ced33b4c27fcd1bc5ec01f03f63855abf92bbbd3fb5702c40e770"],[164774,"c9ea3518080b1130ffb6126ec927ef6c0bbfa5d7f7ad82ee38c9f22cf52e6d39"],[164771,"ea35d3b65ded06102ac62d53f1bda1ed2a53c9d6e15336ccc04ec277be1a1c62"],[164764,"72a97522a941a08f921294c63e2106aa60cc037c0b9c7e045b509196245bbf65"],[164762,"642781502be1b8def96ef4f5a604f51edff2f26062c2744b40cf1309268cc70e"],[164678,"c8c4db909097deb770d4efa8ca82d2856f25abc5922a030181031d41d13db8c7"],[164645,"c8fb18012635c0156c74a08c2bacfaea4406cdc725fd57722222e2102fb9cd61"],[164644,"5f45343c3837304d7269a9f524f3cd0bf51504aa6b89f0b5cca54a27f8905438"],[164642,"d642ba953f6aa88a0269fec02d5bebd41613edd00b99f1969e73e13295f1ce61"],[164625,"6c46c9831243843d77a6346d3647a45f94fc8729f14a2a93d1fc6685bfe24c5c"],[164601,"61b59bfc3c35d453edbba8d3185283bb1fb7498d2bccdbb030817ff2ea405fc5"],[164586,"bbb8f150033ddcb1b05b6564bb010870b521262b3a49209c06a5cd100760297e"],[164583,"900d06ee47fe0a6ab9995a5ee2fec47637643149e333b1e48b49d949a33f233b"],[164518,"6cf016a187dc0cdd16f4daee96a203c5a3cdb92dbae76b664020e44037351cd5"],[164513,"60255dc7bbb8519342feb5107c9d099706b98126a3b690c2f49947de9cd01583"],[164508,"b773990ae85892dc763f6e7f297c0f3b8f26366f01d587014e92f06fdff3f3f3"],[164436,"f92a0998ed40cd4a8c23387ff1d685f061c7d14d2d91ae21e1e0096feecb06af"],[164433,"cdada98f3bb8d204b85bd89ee2a808a2810ffc5135039145b0670de0d9ea9905"],[164378,"6c84ca55e5dfbb813e45768c9b1ee40fa8b8015a6f9fdd6c8ef28ddbbea004fa"],[164358,"64f36eb059707b845a751a4918791a8ad1667d1164cdf002bd5011bb6d90d1f6"],[164186,"689ceb0d5ac0a92f2548e2e0586273dd4718d85df9558877c17fb11ac776e700"],[164169,"ee7ccf08503ebc4dea74e42d27a752e665f3c6724fddbb5d531f1dd0c6b8eb66"],[164057,"7408216b12ce129124feb11b529c841f08c5dd18a32114500ab2266b0586e3ec"],[164032,"9ae130a4c314d031eb6fdc5ab5c26632ffe0b7949a3fb6434a1d7c959e414780"],[163889,"271e9399d5d0730361a738d9c1b6f0a2949ba93bcff832ee78d3c378bc6e3c01"],[163828,"81ac5f2ead4908404a483962f0723802546d044350bdf8a841772b5c9d025195"],[163826,"6e1507732dc01a2794e34184b63ba68ebeb83045a7c6d2bcb06f7750ea9fe66e"],[163746,"465eed24788346300a71981a9973c08ffc6d6bf4225889e38e483147d59c2a89"],[163604,"1126cd8601fd0b03880fe906d0437345ccd801fb94e4116502cb01351199d82f"],[163543,"e582b323b0d03458acbee1a208de68be3a5da378ffd94c2cbbb80d3fcb741fe5"],[163441,"01be2f0dd0942a28b3549ad3a859b05c0b37539b4f2849f5e217de61d4178dfa"],[163424,"8ec73a623935a5711f1bbada0338eb2735ca9b7a6ff3b6990cd74f3ed055b2d6"],[163303,"c7ac5b9e32a595237cb03bdf6d8a029d6f3756927f9d9cb80018673af3c891be"],[163299,"3a586a3781aeca374c30d26d6605b7e998280570cbd3b6379ba91a13419f2bc3"],[163182,"ac7e1fa14f722d34092276d08e5c76da4f5cedb912e62acf5828cb4a81ef51eb"],[163143,"6e1395ca1135898f19a0f01287a3e84288830c7b401bd740f755c2758d5f83b2"],[163127,"b1e693cdc160dbae6d325553d6fedfc92ba06cad62dbc34a8b27bf9bdef6f6d2"],[163115,"ac164f81d16986c44e53ce597d5f1c5901e6d2f32403d617a8814dc0b33dd00a"],[163113,"bd7ddededa05f75bf01a350f995afb2583985756f4dc4d2cc015157750c4b6eb"],[163082,"3be5379111ce87403c74a62bdafc3644b19d3ab3ed5a4702192576589cdadb65"],[163075,"d26a508f76ee209a3271ee4d4515bc72e08debb8ef0b8073160d1fef6c4e43e5"],[163074,"9cdb36a7d9922649b2f4993020988a011fe8fb5a767a3be6d1b866cfbcf2267f"],[163058,"83ebed0551ff0374a35ec98c87cf0902ac96e5e27da56e4283299dbb8950f944"],[163057,"5903f72c165aa4c155620d78be260460a5b7b7a479a53fc7d872967eafca3dc0"],[163043,"fd0ca6bc1684347b7a8a816a7b009101daccb034c8635f1b3ff85a1ad2b2ef90"],[163025,"5def5bd2681a5f69050f65c0cf839e072a43929df8bfc86ce6b202ef349cfd43"],[163016,"2a54efea3820b2a6ed263121c467cebec5d70ebcb2393845b03fddea5d567a80"],[163007,"3e47d7e65d07cd1bb7bcace210edae3c43489591c6fb1af61b8bf32fe728f523"],[162994,"41af422e3db5b984083c5f1a430069f1cb21b468927b4b53c03e701101a5bd6a"],[162993,"ddf4664b3b0d1f44b7003dcd4f9c1632e8ea5035eaf1269203c99ceb2d2dabcd"],[162958,"a19c40a72142f27079c648b40b18690b654621cb3ec91505b5ddec379681f0b5"],[162894,"e3b4c716936a14d19d9aec35fb24f4061b95e058e678e615b67fc024b979e2db"],[162893,"c9cfd07467d1f51a4cfe6ef0e26fb4bb5b9bf41a836d5f66a261c5341fee2c07"],[162869,"5e777bee8c2b1f51c619ce875507834f46f82d574fdc864460bf9f3de38b5d87"],[162867,"a0024a568129b7e6dadfc6737091d93cf425058e1d8041e9372a1059d07f24f6"],[162854,"7fa7a230fc4ab70c23dd68cd6ff701c03ea4e6b78b3a6b14c9f63821946a3fae"],[162835,"eaa5f31a19cfc7c50affa23fa914143c75db4d9ba5d726f106f98d2b77eb658a"],[162827,"212279323726028700b893221042bbf5fdd71fe2cfd535ec4dd99601f150ccde"],[162751,"0993a8c0e17d28f9ab013e6a1ef5773d664815763aa3f7c760e92311b2fb73cf"],[162742,"801eaccc562b74552297d555e1dac193446b652737d7ecec17688c32710cddae"],[162738,"985cf1824007a8d21668c63da2488d506d57448c9e2f14d6d2fa6580be33ae8f"],[162725,"f98e70fd3058f32b3812f86abf7a04484a42a8ee65be17fbfbe89bc735154022"],[162721,"4e4d7acaf8992910b1eb9e29c24b85d737140fa3d26de2a850fdbf2cb9594a0e"],[162719,"b06932cbd02dc39b713548ef11fadd39b1a61d403c9c21cd322c130e612366d2"],[162706,"abf44dcc60dae0dc80b6cb1b97039859469e400261ae39a8f1398efa00bebf91"],[162691,"dbc3fbf996e644b5d78141b4add4692dd4cb608bf63034e8e9c6e8d448b59116"],[162657,"70c0e992e7cf53726e0e1a68c648b2c2005ff3c39decc50b78dcd4711868cacc"],[162624,"ee6a62ae24ae13480a9f02341e17b92b4eace3089baa00c11a14dd5077e642c6"],[162584,"ca46832752c9c73ccd9293413a685a941a08c80e41f38b7c675768f1f946c38c"],[162564,"f7c7d3423d33e35018f25c220370cbbc90667821d11a2ae025a4a77eb4de7f21"],[162558,"51abba1a01306c49cd9e95b833772e010c804aa300ea6b0758c1d077672815e0"],[162557,"b9c20890e8a19768bf30b291524559c90e90557cec3f47bf87ec144de8d58bec"],[162552,"2efef39869270dcfd5d2bcf3e8602c158763bc8fbf65dbb1ea34a8688bb6fd39"],[162545,"3f3509be3d2c34bd518a5ddd939cd5d0e9ed59b6ae215c7c312a4016267a4d9e"],[162525,"301019450667424b363825dbc3c33b8c17aa7b22678413a71cf15cbc8ef158b9"],[162515,"e923a9fb546d262be03832018f9d92923bd17c99d19c3546c5a3327b77b8b493"],[162465,"1e381be3ede39117ba615452ec54b53c00ff9cfb290f855bd0fa0cdbb18bdbd3"],[162423,"9036ba23843bf28f51754edaaf2f19a943e2527dc633f6cbba70bffbad9b23b9"],[162386,"b3cebb6fc94bd29495baf411340de0f2e1aa935a3066e4cf8f37ae97a874bfed"],[162384,"c52bee4aa7d6158d42343c7a88a6bcfd9692b3898b5aac669252b32888979a7d"],[162350,"f45e57ab32a8e57cd1222a338f7b06c565aee05e2a75356fd364d97c2710dd0b"],[162347,"6fe6e16acc50e4963d6db6e7b48fb8f99952822fda92182a417337a48797c2a3"],[162313,"e85b5bc720f127c3a0880c3e17d5d099e2af455577d4b883a5644930f1e9b46a"],[162310,"5595278dc9de6b865409a811075de828e41446306a0a4912cf9b1fe2991f3c1f"],[162309,"61772a68c620ba440fd5d2507e289f8c3fcb0d4b4398558ee10f3b8c60db3c9c"],[162307,"5a7cce0246cb4200f8ff2845ae21fcd347789eeadd4e792b66288b99b62c38ea"],[162297,"41684652b6194b0a9eb64df37ebcc8d17f8493d83124620efb4d056b77353307"],[162250,"2d6a08ad4041a9efa1c7f7b89e548b809d177ad99aafde9235a4b5d9b3f19cb9"],[161934,"c088c3e45f36a90c70a1cca9337f82d422e41572e2aafd4e5d1ed47b1b0a78fc"],[161880,"fe7e94b10c353ac1bad6e06085193e290a3938015b1a40a4f3c2580f568c19bf"],[161773,"5735ebf2b1f7207306fc2e5382e01419ec16bffc998a6ec66b62795d3f4e0bc6"],[161060,"9ccc84660e4c92544c7720f2bf65f7286e8e15efb570612c9257413f948f467b"],[160997,"70f5d2526e9720cc656c7d9ee9f31734636900034a405f67dcc164a10a1e8c30"],[160833,"e67a30af8503d60a57b1879f8eda0ff2129eaf330046664166c5967712ea83a7"],[159877,"7ad5642f8ef6f4b128256a19e97552079ec94bf4fd50cee347b766b59eacf426"],[159832,"63a238a5b85731967edd92836f8ef810f7d1139a941fdcc4e1a4dfcf52d1db1f"],[159822,"ae3ccaeca7c075e2f972bf50696241ebfd28b62066e22d52b5e6ef6f8ccc22f7"],[159493,"1797efd664442f29f02cf596db8a9baeac3a6d2740c54058b641e51c7b02b282"],[158774,"e26b85e0fc888248ce5e8a6428a29a0d869ef5850b96b2809e37a24365799294"],[158749,"3a0da40b5bcb3a7d30992643d319de3569bc5eb5b1acf46e97b7a8d5e1289fb2"],[158484,"4ccb39bde5d48d014d3b004529eed63c5d6e40cc30ae6e3d261e23dddd912c53"],[156781,"b4c0000a8072100d7224449b3fe3558fd68de12f4531422165c1e2d0d7be1310"],[155804,"721b1eb7dd98b3320aad10e0cfef72e65524fce2e5032e29a8cae0fd662d7e72"],[155047,"c696ab83c969ddf26d00e682ab9019ca10bec48fbbf7de7eaf9bbdf384377ec8"],[154989,"757c7d13d665f66bf317a4422c4cf88c6adaf5a9c9dbd749ccf79c0f0b084363"],[154974,"a7a1bc600cd66a3488f10e829e11ea424223042d8958c3d84763bbbed49c16ae"],[154855,"315e288aef3bd17705d4b5990198e845424f64c167118905aeef5503b0314e85"],[152419,"6caf395e970e81a90425c9ee6287667a0f4b2767c85c32d6f77f9ab2ba9f1035"],[151985,"e0d0e4884eeedb25da7c048fb7d805b0e48250773dfc8f8b28ed7ba608d63995"],[150518,"239b4d27d55e7f505f9824ad6e169e339190cbdd8f9a5485c8ff9d153409929b"],[149999,"de1e30698e64db87edbad650f18b9b4b1e6ac004217dc6c9c91c4a61814d3568"],[146887,"7e1e4b4037f01f654986584e3991864c15499b6da4979513f8c06cc52ee16d5a"],[146103,"f4adb5d14414bf1913da5631707cda28e97c99a1050b43c3ff1391500ec0e4c6"],[145844,"27674055311bd61c1f7786672e43004abe7169f573877e6a13feb119d477f5e0"],[144338,"7f6df4ba9c113f78abcc95ab736b857d58d250466a80a041671de3f3e7e0ab77"],[144010,"a9d87935ccf5625aa44003f2205f8e082d645550b1c0df98cefdd08378d687b1"],[142733,"847a25c948bf51093bb84757056ab53c69848ec29eca7c7bbb52cbcdb34c50c7"],[142688,"62a466eaacc3c7831c09ff8b520319a7cf737aadaa93e4633257522848b17134"],[142621,"db79e40b6fd1e4e84ac6b6ef143bcc54a87178db879fa16ae038de5db3f49d4e"],[142444,"858c123a141b3f0e1e3325873bf30293f1b552cf927087cfd8801e11dc4c27b1"],[142379,"500df9dbba6a9d0ae4032a04bfde7cb42821ed8e661f822e841b14f398f71a85"],[142196,"60d3d5b712d59266942a116e6fdd729585f7d300c22d003fba90124f23405708"],[142153,"5619d544767b4aac8a7f759074c2d6febab08a4d4ad44c95f68fd12f0a100854"],[142083,"34e36a3775ac854d80c9b2c9332fe007eff829d07828e63ad359771db13d5f10"],[141313,"b667ff590b5a715eb5769968dd0eb338136b02b824537f1cfedb05ab54e2b3e6"],[141125,"e7ad6c712472b911ca44de7315a2207e64a8dcbf0c31959494d694eb6fa2c208"],[140839,"4d8f47d1da324d9e3931247088c4afe1507d4a807ec71a2a2d0b2a4890334ebd"],[140122,"21d61008a20f92cc3b8bab26b938c7d128531b1d97e27b3bb2b73ca6929cac04"],[139648,"d967d39928cd57cef6a63404f81e123734e8230821bf5a4562aa417c23d661d8"],[138155,"80da91fb681bc8c5737451279fb5569c9ed06a5cbb6bf3aa15c95a4ff0b4003f"],[137666,"fe1b342a29fbafd5cddcd99c7b70a799f11637633ec9aea7a23161d7750a188e"],[137335,"f1d09e7013af15fe53511cc3efd2ce0cf265a6ec9d1ca7aa34b9dc2317639998"],[136794,"f791249a982739500e427b70f82e7dd12decb8aedb4d133f858c706960fc4e17"],[136681,"6ed2219b8f04feadbb2cc347ce58be6904ce7e065c66c2960aa863d42254ef86"],[136442,"875aca9b30c33fa74ba70d3bda0eeba5fcca51fce9a9917f40a4b6bb32af7320"],[136323,"718aba43d40ea7d402fd90bec2071418525d8f879c18065efdfdca36c4468963"],[135739,"48ad688d658e38d8e1c446a722adf80f1b265f43d3a9b79d924f2922ff49f2e2"],[135618,"24b67782d6d3bf0f2ae021cc135bffd522299f540757ecd0becb687d5c11ee43"],[135481,"4372788bf170f365a1183ca01ad4321aa33918ed502cb5fff9a8dd07e5d07bc4"],[135235,"e11e90984df31b569d17122ac877571dae6931095731c1a0bf5b1d1f61545dc8"],[134600,"9d8faf806c69db57c1e0858a2225f031184c1b985c753c5e968a3d17a05da532"],[134522,"e8e0d01b6258a21697b3aabf5dcf82d0a5da98aa41e3ad72a6a3a7c90e3cb29a"],[134434,"7a312fbbbe2eee42415a42dd000cd1755e040f03934eb9e158d1c9baa0dad9c1"],[134353,"2d3efaf348c3c7d6c78f25c56525ae4a3f4d7487b9137f09953b37bce6077c36"],[134239,"ee7e6827bcbdaf48327187b08a67184c047e07e8c6e1325c079cd94b777197f8"],[133203,"3a925d6d1017b4c76eb607bbdc6307229e1672748156e4b8c2f9f8371ac3c0da"],[132741,"918d2ed7f0acbbdeb84820b33e0bd30317def3425aab800edb9bf2b7a26a25ed"],[132219,"8e01219157f1af19240f9be9af746e4b10527861c57df3e3722e855c6e6b4ff5"],[132112,"b7dc5766371b3f8e4213ef33d4361e320ef55ed12e5636d47a957bbcb4198103"],[131456,"e96d1e4c854555bfb6cd3545266bda1a55eeb10ff003804066e0c12392dc9d03"],[130741,"5609142b126124199eca049729436296e8130c68526ad37051efb8344e8045e1"],[128817,"d2bff35142d144d420fdc4b101fe7d354e2d0eaf4c398baec1bf1da3954b0e58"],[127261,"be12c05b19a7ef0d2518551a79d145a458a685118c81eac4fd180c479009e490"],[127047,"f4fdf18f65c3365e542b31780db45b5353eaa8f32745c9ee414f3595e33523c9"],[125183,"fb360bef4618ba4f25eb5f04f3287e513be3d224c3a774d475a82b46f45ddb53"],[125155,"4591f28abc1748bae23db8707e3bf0b387ab9dd4059200d81c82fd2a20acf815"],[123752,"7f642c940140e48335a13a98173252dbdbac579a20d7edd6984511a0f4898f52"],[123598,"f43be293a786ec8dc810b150c89defa5946257e500731d3cb567892a44384e43"],[123313,"60fbae1615c0b52858dbe01f79a581a5b2f8034c71871c5948914e45cc739f56"],[121356,"30748fe26bcfc72c18e044864a0d4c0ce772c83eaa09dfc1b14917af043a4cc0"],[121260,"182d9b1a72bd2cd790d71729c493d30750fa8fc53f1060fd4f953550806f8c27"],[113783,"05fdb186dd16a39fc04eb1f147a3830f4c404954dd5cb6458302bc1a671efd2f"],[111355,"d3986a1e5f53e7b1ae1caf683d8ff9bf72cd06c4513106307196d1a499ed4558"],[108874,"d3f2d65b07ab9e16caaf5d0e72d1a3831c678cf496ab2d767d8c62464c9ddf53"],[106519,"8b6ede69a41665dd04f228cd65cf5d91485f1859d1f58a72ca32d94458aa7f11"],[105471,"6fe2565b1c352f37056acca2e7ebf07268004828c90a426e1c2fdd747483047d"]]);
const mediaKey124='vk:dec:media-v124:'+CLIENT;
let mediaOffer124=null,mediaSaving124=false;
function mediaReset124(){
 mediaOffer124=null;
 el('mediaBlock124').hidden=true;
 el('mediaList124').textContent='';
 el('mediaCount124').textContent='';
 el('mediaStatus124').textContent='';
 el('mediaAgree124').checked=false;
}
function mediaStored124(){
 let raw,rows;
 try{
  raw=localStorage.getItem(mediaKey124);
  if(raw===null)return {raw,map:new Map()};
  if(typeof raw!=='string'||raw.length>20000)throw Error();
  rows=JSON.parse(raw);
  if(!Array.isArray(rows)||!rows.length||rows.length>121||JSON.stringify(rows)!==raw)throw Error();
  const map=new Map();
  for(const entry of rows){
   if(!Array.isArray(entry)||entry.length!==2)throw Error();
   const [id,h]=entry;
   if(!approved123.has(id)||mediaArchive124.has(id)||map.has(id)||typeof h!=='string'||!/^[a-f0-9]{64}$/.test(h))throw Error();
   map.set(id,h);
  }
  return {raw,map};
 }catch{throw new Halt('Не удалось проверить сохранённый состав вложений. Удаление недоступно.')}
}
async function mediaDescribe124(p){
 const ref=approved123.get(p?.id),attachments=p?.attachments??[];
 check(ref&&p.owner_id===-CLIENT&&Array.isArray(attachments)&&attachments.length===ref[1],
   'Не совпадает количество вложений или номер записи.');
 const keys=[],labels=[];
 for(const [i,item] of attachments.entries()){
  const x=captureAttachment(item);
  check(x?.type&&x.info,'№ '+p.id+' · неполные данные вложения '+(i+1)+'.');
  const obj=item[x.type];
  const type=x.type==='clip'&&[139648,136794,135235].includes(p.id)?'video':x.type;
  if(type==='link'||type==='donut_link'){
   check(typeof obj?.url==='string'&&obj.url.trim(),'Не указан адрес ссылки.');
   const h=await digest120([p.id,i,obj.url]);
   keys.push([type,h]);
   labels.push(type+' · '+h.slice(0,12));
  }else if(Number.isSafeInteger(x.owner)&&x.owner!==0&&Number.isSafeInteger(x.id)&&x.id>0){
   keys.push([type,x.owner,x.id]);labels.push(type+' '+x.owner+'_'+x.id);
  }else{
   // Nonstandard attachment types may have only a sticker number, page,
   // group or ordered photos_list. Include the complete validated descriptor.
   const h=await digest120([type,x.id??null,x.owner??null,x.info]);
   keys.push([type,h]);labels.push(type+' · '+h.slice(0,12));
  }
 }
 return {id:p.id,hash:await digest120([CLIENT,p.id,keys]),labels,keys};
}
async function mediaMatch124(p){
 const {id,hash}=await mediaDescribe124(p);
 return (mediaArchive124.get(id)??mediaStored124().map.get(id))===hash;
}
async function mediaPreview124(posts){
 mediaReset124();
 check(!mediaSaving124&&mediaArchive124.size===195,'Дождитесь сохранения состава и повторите сверку.');
 const saved=mediaStored124(),missing=[],ids=new Set();
 for(const post of posts){
  guard();
  const item=await mediaDescribe124(post);
  check(!ids.has(item.id),'Повторился номер записи при проверке вложений.');
  ids.add(item.id);
  const known=mediaArchive124.get(item.id)??saved.map.get(item.id);
  if(known)check(known===item.hash,'№ '+item.id+' · изменился состав или порядок вложений. Проверьте запись.');
  else missing.push(item);
 }
 guard();
 check(saved.raw===mediaStored124().raw,'Состав вложений изменился в другой вкладке. Повторите сверку.');
 if(!missing.length)return;
 const list=el('mediaList124');
 for(const item of missing){
  const li=document.createElement('li'),link=document.createElement('a');
  link.href='https://vk.com/wall-'+CLIENT+'_'+item.id;
  link.target='_blank';link.rel='noopener noreferrer';
  link.textContent='№ '+item.id;
  li.append(link,document.createTextNode(' · '+item.labels.join(', ')));
  list.append(li);
 }
 mediaOffer124={at:Date.now(),input:el('skip').value,raw:saved.raw,missing};
 el('mediaBlock124').hidden=false;
 el('mediaCount124').textContent='Нужно проверить записей '+missing.length+', вложений '+missing.reduce((n,x)=>n+x.labels.length,0)+'.';
 throw new Halt('Проверьте и подтвердите текущий состав вложений, затем повторите сверку.');
}
el('mediaSave124').onclick=async e=>{
 const offer=mediaOffer124;
 if(!e?.isTrusted||busy||mediaSaving124||!offer||el('mediaBlock124').hidden)return;
 if(!el('mediaAgree124').checked){el('mediaStatus124').textContent='Сначала проверьте список и отметьте подтверждение.';return}
 mediaSaving124=true;el('mediaSave124').disabled=true;
 try{
  check(navigator.locks?.request,'В браузере нет защиты от одновременного запуска.');
  await navigator.locks.request('vk-wall-'+CLIENT,{ifAvailable:true},async lock=>{
   guard();
   check(lock&&!busy&&offer===mediaOffer124&&el('mediaAgree124').checked&&!el('mediaBlock124').hidden,
     'Подтверждение прервано. Проверьте, не идёт ли другая операция.');
   const age=Date.now()-offer.at;
   // Only the read-only review may last two hours. Saving it discards this
   // scan. An independent, fresh wall read is still required before deletion.
   check(age>=0&&age<7200000&&offer.input===el('skip').value,'Условия изменились или время вышло. Повторите сверку.');
   consistentSkip124(offer.input);
   const saved=mediaStored124();
   check(saved.raw===offer.raw,'Состав уже изменён в другой вкладке. Повторите сверку.');
   for(const {id,hash} of offer.missing){
    check(!mediaArchive124.has(id)&&!saved.map.has(id),'Нельзя заменять уже сохранённые вложения.');
    saved.map.set(id,hash);
   }
   const raw=JSON.stringify([...saved.map]);
   localStorage.setItem(mediaKey124,raw);
   check(mediaStored124().raw===raw,'Не удалось подтвердить сохранение.');
   reset();
   show('Состав вложений сохранён в этом браузере. Нажмите «Сверить без удаления» ещё раз.');
  });
 }catch(err){
  el('mediaStatus124').textContent=err instanceof Halt?err.message:'Ошибка сохранения. Проверьте доступ к хранилищу и повторите сверку.';
 }finally{mediaSaving124=false;el('mediaSave124').disabled=false}
};

const logs=[];
let current=null,armed=null,pending=0;
function note(s){
 logs.push(new Date().toISOString()+' · '+s);
 el('progress').textContent=s;
 el('journal').disabled=false;
}
function state123(id,value){
 try{
   const key='vk:dec:wall:'+CLIENT+':'+id;
   if(value)localStorage.setItem(key,value);
   const v=localStorage.getItem(key);
   if(value&&v!==value)throw Error();
   return v;
 }catch{throw new Halt('Нет доступа к локальному журналу. Проверьте настройки браузера.')}
}
function disarm(){
 armed=null;
 el('confirm').hidden=true;el('agree').checked=false;el('proof').value='';
 el('numbers').textContent='';el('preview').textContent='';
 el('erase').disabled=true;
}
function entered(){
 return armed&&el('agree').checked&&el('proof').value===String(armed.number);
}
function refreshControls(){
 el('rights').disabled=busy||!current?.ids.length||!!armed;
 el('erase').disabled=busy||!entered();
 el('proof').disabled=el('agree').disabled=el('cancel').disabled=busy;
}
const allowed=p=>p&&(!Object.hasOwn(p,'can_delete')||p.can_delete===1||p.can_delete===true);
const fresh123=p=>Date.now()>=p.at&&Date.now()-p.at<900000;
async function match123(p){
 const ref=approved123.get(p?.id);
 return ref&&p.owner_id===-CLIENT&&p.id!==DONE&&p.date<CUT&&
   (p.attachments?.length??0)===ref[1]&&await fingerprint(p)===ref[0];
}
function input123(p){
 consistentSkip124(p.input);
 guard();check(p.input===el('skip').value,'Изменены исключения. Сверьте стену заново.');
}
async function prepare123(scan,except,input,history){
 const {rows,stats,seen,targets,direct}=scan;
 check(approved123.size===316&&stats.check===0&&stats.protected18===18,'Есть расхождения. Сверьте отчёт.');
 const ids=rows.filter(r=>r.decision==='plan').map(r=>r.id).sort((a,b)=>b-a);
 const set=new Set(ids);
 check(set.size===ids.length&&ids.every(id=>approved123.has(id)),'В отборе появились новые номера. Проверьте отчёт.');
 let done=0,absent=0;
 for(const id of approved123.keys()){
   const state=state123(id);
   if(state==='ok'&&!seen.has(id)){done++;continue}
   if((state==='absent'||state==='sent'&&history.restored.has(id))&&!seen.has(id)){absent++;continue}
   check(state===null,'№ '+id+' · запись уже есть в журнале. Проверьте стену. Повтор заблокирован.');
   if(except.has(id))continue;
   check(set.has(id)&&await match123(targets.get(id))&&direct.has(id),'№ '+id+' · расхождение со списком 1.22. Проверьте отчёт.');
 }
 input123({input});
 await commit124(history,input);
 await mediaPreview124(ids.map(id=>targets.get(id)));
 for(const id of ids)check(await mediaMatch124(targets.get(id))===true,'№ '+id+' · не подтверждён состав вложений.');
 input123({input});history.validate();
 current={ids,except,input,done,targets,direct,at:Date.now()};
 note('Сверка с версией 1.22 завершена. В списке '+ids.length+'. Подтверждено ранее по журналу '+done+'. Подтверждено отсутствие после потери ответа '+absent+'. Дополнительно защищено '+(316-ids.length-done-absent)+'.');
}
async function wait123(){
 guard();await new Promise(r=>setTimeout(r,Math.max(0,next-Date.now())));guard();
 next=Date.now()+550;
}
async function role123(token){
 await wait123();
 const r=await timed(bridge.send('VKWebAppCallAPIMethod',{method:'groups.getById',params:{
   group_ids:String(CLIENT),fields:'is_admin,admin_level',v:'5.199',access_token:token}}),25000);
 guard();
 const groups=Array.isArray(r?.response)?r.response:r?.response?.groups;
 const g=Array.isArray(groups)&&groups.length===1&&groups[0];
 check(!r?.error&&!r?.error_data&&g?.id===CLIENT&&!g.deactivated&&(g.is_admin===1||g.is_admin===true)&&[2,3].includes(g.admin_level),
   'вк не подтвердил права редактора или администратора сообщества № '+CLIENT+'.'+code(r));
}
function authorize123(p,token){
 input123(p);disarm();
 const one=p.done===0||p.ids.length===1;
 const ids=one?p.ids.slice(0,1):p.ids.slice();
 const number=one?ids[0]:ids.length;
 const first=p.targets.get(ids[0]);
 armed={p,token,ids,number};
 el('title').textContent=one?'Одна запись № '+number:'Остальные записи · '+number;
 el('preview').textContent=one?new Date(first.date*1000).toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'})+' · '+first.text.slice(0,350):'Проверьте все номера перед подтверждением. После запуска приложение обрабатывает их по одному.';
 el('numbers').textContent=ids.join(', ');
 el('prompt').textContent=one?'Введите номер записи '+number:'Введите количество записей '+number;
 el('erase').textContent=one?'Удалить только № '+number:'Удалить '+number+' записей';
 el('confirm').hidden=false;
}
async function exact123(call,p,id){
 check(approved123.has(id)&&p.ids.includes(id)&&!p.except.has(id)&&!permanent.includes(id)&&!nineIds.includes(id)&&id!==DONE&&state123(id)===null,'Номер защищён или уже обработан.');
 const a=p.targets.get(id),b=p.direct.get(id);
 check(await match123(a),'Запись отличается от версии 1.22.');
 check(await mediaMatch124(a)===true,'№ '+id+' · изменились вложения.');
 let c;
 for(let i=0;i<2&&!c;i++)c=(await direct120(call,[id],()=>{},'',1)).get(id);
 check(allowed(a)&&allowed(b)&&allowed(c),'Запись недоступна или вк запретил удаление.');
 check(aligned122(b,c)&&b.comments?.count===c.comments?.count&&!(await checked120(a,c,p.except)).problems.length,
   'Изменились запись, вложения, комментарии или условия отбора.');
}
async function absent123(call,id){
 for(let i=0;i<2;i++){
   const r=await call('wall.getById',{posts:'-'+CLIENT+'_'+id});
   const list=items(r),p=list?.[0];
   check(Array.isArray(list)&&(list.length===0&&(Array.isArray(r)||r.count==null||r.count===0)||
     list.length===1&&p?.owner_id===-CLIENT&&p.id===id&&(p.is_deleted===1||p.is_deleted===true)),
     'вк не подтвердил отсутствие записи.');
 }
}
async function remove123(q){
 const {p,token,ids}=q,call=session(token),start=Date.now();
 for(const [index,id] of ids.entries()){
   input123(p);
   const prefix='№ '+id+' · '+(index+1)+' из '+ids.length+'. ';
   show(prefix+'Проверяем права и запись.');note(prefix+'Начало проверки.');
   const before=Date.now();
   await role123(token);
   await exact123(call,p,id);
   await wait123();input123(p);
   check(before>=start&&Date.now()>=before&&Date.now()-start<2400000&&Date.now()-before<60000,'Истекло время операции. Нужна повторная сверка.');
   check(await mediaMatch124(p.targets.get(id))===true,'Изменилось подтверждение вложений.');
   input123(p);
   check(p.ids[0]===id&&state123(id)===null,'Изменился журнал или порядок записей.');
   state123(id,'sent');pending=id;
   note(prefix+'Попытка удаления.');
   const r=await timed(bridge.send('VKWebAppCallAPIMethod',{method:'wall.delete',params:{
      owner_id:-CLIENT,post_id:id,v:'5.199',access_token:token}}),25000);
   check(r?.response===1&&!r.error&&!r.error_data,'Нет подтверждения от вк.'+code(r));
   await absent123(call,id);
   state123(id,'ok');pending=0;
   p.ids.shift();p.done++;
   note(prefix+'Удаление подтверждено. Всего по журналу '+p.done+'. Осталось '+p.ids.length+'.');
 }
}
async function action123(e,write){
 if(!e.isTrusted||busy||!current?.ids.length||(write?!entered():!!armed))return;
 const p=current,q=armed;
 busy=true;stopped=false;disarm();controls();
 try{
   input123(p);
   if(!fresh123(p)){
     note('Срок сверки истёк. Обновляем список без удаления. Понадобится новое подтверждение.');
     busy=false;return await run(e);
   }
   await validateIds();input123(p);
   check(navigator.locks?.request,'В этом браузере нет защиты от одновременного запуска в двух вкладках.');
   if(!write){
     note('Проверяем права на стене № '+CLIENT+'.');
     const auth=await timed(bridge.send('VKWebAppGetAuthToken',{app_id:APP,scope:'wall,groups'}),90000);
     guard();check(typeof auth?.access_token === 'string'&&auth.access_token&&!auth.error&&!auth.error_data,'Нет разрешения вк.');
     await role123(auth.access_token);
     authorize123(p,auth.access_token);note('Права подтверждены. Проверьте номера и введите подтверждение.');
     return;
   }
   check(q?.p===p&&q.ids.every((id,i)=>p.ids[i]===id),'Список изменился.');
   await navigator.locks.request('vk-wall-'+CLIENT,{ifAvailable:true},async lock=>{
     check(lock,'В другой вкладке уже идёт операция.');
     input123(p);check(fresh123(p),'Обновите сверку.');
     reset();await remove123(q);
   });
   show('Подтверждено за этот запуск '+q.ids.length+'. Сохраните журнал.'+(p.ids.length?' Для продолжения снова проверьте права.':' Сверьте стену повторно.'));
   current=p;
 }catch(err){
   const msg=(err instanceof Halt?err.message:'Операция остановлена.'+code(err))+
    (pending?' Проверьте № '+pending+' на стене. Запрос мог выполниться. Повтор заблокирован.':'');
   if(write)reset();
   note(msg);show(msg);pending=0;
 }finally{busy=false;controls()}
}
function saveJournal123(e){
 if(!e.isTrusted)return;
 const data=['вк · 1.24 · № '+CLIENT,...logs,'Дополнительно сохранить · '+(savedSkip124||'нет'),'Состояние локального журнала'];
 try{for(const id of approved123.keys()){const v=state123(id);if(v)data.push('№ '+id+' · '+(v==='ok'?'подтверждено':v==='absent'?'подтверждено отсутствие после потери ответа':'нужна проверка'))}}
 catch{data.push('Хранилище недоступно.')}
 const a=document.createElement('a');a.download='VK-journal-124.txt';
 a.href=URL.createObjectURL(new Blob(['\ufeff'+data.join('\n')],{type:'text/plain;charset=utf-8'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}

async function run(e){
 if(!e.isTrusted||busy)return;
 stopped=false;busy=true;reset();
 try{
   const input=el('skip').value;
   saveSkip124(input);
   await validateIds();cases();
   const except=excludes(window.LIST,input);
   check(window.reviewedVK?.length===109,'Не загружены контрольные данные.');
   show('Ожидаем разрешение вк на чтение стены…');
   const auth=await timed(bridge.send('VKWebAppGetAuthToken',{app_id:APP,scope:'wall'}),90000);
   guard();check(typeof auth?.access_token==='string'&&auth.access_token.trim()&&!auth.error&&!auth.error_data,'Доступ вк не подтверждён.');
   const history=history124();
   const scan=await audit120(session(auth.access_token),except,show,history);
   const {rows,stats,counts,summary}=scan;
   for(const r of rows){
     if(!r.verified||r.decision!=='plan'||!approved123.has(r.id)||mediaArchive124.has(r.id))continue;
     guard();
     const a=scan.targets.get(r.id),b=scan.direct.get(r.id);
     check(a?.id===r.id&&b?.id===r.id,'Нет пары ответов для проверки вложений № '+r.id+'.');
     const feed=await mediaDescribe124(a),direct=await mediaDescribe124(b);
     r.media124={feed:feed.keys,direct:direct.keys,hash:feed.hash};
     check(feed.hash===direct.hash,'№ '+r.id+' · состав вложений в двух ответах различается. Удаление недоступно.');
   }
   guard();
   guard();check(el('skip').value===input,'Список исключений изменился.');
   const extra=[...except].filter(id=>!window.LIST.keep.includes(id));
   result=['вк · 1.24 · 166540421 · '+new Date().toISOString(),summary,JSON.stringify({stats,counts,extra,absentAfterRequest:[...history.snapshot].filter(([id,v])=>v==='absent'||history.restored.has(id)).map(([id])=>id)}),...rows.map(r=>JSON.stringify(r))].join('\n');
   el('report').textContent=rows.filter(r=>!r.brief).sort((a,b)=>b.id-a.id).map(r=>[({plan:'Подтверждено',keep:'Сохранить',check:'Проверить',done:'Обработано'})[r.decision], '№ '+r.id,r.date?new Date(1000*r.date).toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'}):'',r.word,r.note].filter(Boolean).join(' · ')).join('\n');
   el('details').hidden=false;show(summary);
   try{await prepare123(scan,except,input,history)}catch(err){current=null;note('Удаление заблокировано. '+(err instanceof Halt?err.message:'Ошибка сверки с версией 1.22.'))}
 }catch(e){reset();show(e instanceof Halt?e.message:'Сверка не завершена. Проверьте доступ вк и повторите позже.')}
 finally{busy=false;controls()}
}
el('stop').onclick=()=>{stopped=true;show('Останавливаю операцию…')};
el('skip').oninput=skipInput124;
el('save').onclick=e=>{
 if(!e.isTrusted||busy||!result)return;
 const a=document.createElement('a');a.download='VK-124.txt';a.href=URL.createObjectURL(new Blob(['\ufeff'+result],{type:'text/plain;charset=utf-8'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};
if(!bridge?.send||window===window.parent||new URLSearchParams(location.search).get('vk_app_id')!==String(APP)){
 show('Откройте приложение № '+APP+' внутри вк.');return;
}
bridge.send('VKWebAppInit').catch(()=>{});

el('journal').onclick=saveJournal123;
el('rights').onclick=e=>action123(e,false);
el('erase').onclick=e=>action123(e,true);
el('proof').oninput=el('agree').onchange=refreshControls;
el('cancel').onclick=()=>{disarm();controls();note('Подтверждение отменено.')};
el('run').onclick=run;reset();restoreSkip124();
})();
