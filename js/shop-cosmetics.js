/* Shared cosmetic renderer: restricted HTML/CSS in a Shadow DOM, never raw page styles. */
(()=>{
'use strict';
if(window.RTCosmetics)return;
const validUrl=v=>typeof v==='string'&&(/^https:\/\/[^\s"'<>]+$/i.test(v)||v.startsWith('blob:'+location.origin+'/'))?v:'';
const cssSafe=(raw,kind)=>{
 let s=String(raw||'').trim();
 // A profile effect already lives on a fixed viewport-sized, clipped background.
 // Convert the supplied fixed layers to absolute so the very same CSS can run
 // in the smaller live preview without escaping its isolated container.
 if(kind==='effects'){
  s=s.replace(/position(?:\s|\/\*[\s\S]*?\*\/)*:(?:\s|\/\*[\s\S]*?\*\/)*fixed\b/gi,'position:absolute');
  // Viewport-size decorations should measure the actual background stage,
  // not the browser viewport when viewed inside the management panel.
  s=s.replace(/(-?(?:\d+(?:\.\d+)?|\.\d+))((?:[dsl]?v[wh])|vmin|vmax)\b/gi,(_,n,u)=>n+({vw:'cqw',dvw:'cqw',svw:'cqw',lvw:'cqw',vh:'cqh',dvh:'cqh',svh:'cqh',lvh:'cqh',vmin:'cqmin',vmax:'cqmax'}[u.toLowerCase()]||u));
 }
 if(s.length>30000||/[\\<]/.test(s)||/(?:url\s*\(|image\s*\(|image-set\s*\(|@import\b|@font-face\b|@namespace\b|@property\b|@document\b|expression\s*\(|javascript\s*:|:host\b|::slotted\b|::part\b|position\s*:\s*fixed\b)/i.test(s.replace(/\/\*[\s\S]*?\*\//g,'')))throw Error('Use local HTML/CSS only: no external URLs, global selectors, scripts or fixed positioning.');
 // CSS is parsed and applied in a shadow root. No user-controlled stylesheet HTML.
 return s;
};
const allowed=new Set(['DIV','SPAN','B','I','STRONG','EM','SMALL','BR','U','S','MARK']);
function htmlNodes(raw,strict=false,kind){
 const t=document.createElement('template');t.innerHTML=String(raw||'').slice(0,20000);
 const out=document.createDocumentFragment();let count=0;
 function copy(n,dest,depth){
  if(++count>300||depth>12)throw Error('HTML is too complex.');
  if(n.nodeType===3){dest.append(document.createTextNode(n.textContent));return;}
  if(n.nodeType!==1)return;
  if(!allowed.has(n.tagName)){if(strict)throw Error('Only decorative HTML elements (div, span, b, i, em, strong, small, br, u, s, mark) are allowed.');return;}
  const el=document.createElement(n.tagName.toLowerCase());
  for(const a of n.attributes){
   if(a.name==='class')el.className=a.value.slice(0,400);
   else if(a.name==='style')el.style.cssText=cssSafe(a.value,kind);
   else if(a.name==='aria-hidden'&&/^(true|false)$/i.test(a.value))el.setAttribute('aria-hidden',a.value.toLowerCase());
   else if(strict)throw Error('Only class, style and aria-hidden attributes are allowed in cosmetic HTML.');
  }
  for(const child of n.childNodes)copy(child,el,depth+1);
  dest.append(el);
 }
 for(const n of t.content.childNodes)copy(n,out,0);
 return out;
}
function validate(row){
 cssSafe(row.style_css,row.category);
 htmlNodes(row.style_html,true,row.category);
 return true;
}
const names=new WeakMap();
function clearName(target){
 const old=names.get(target);if(!old)return;
 if(old.host.parentElement===target)target.replaceChildren(document.createTextNode(old.text));
 names.delete(target);
}
function makeLayer(target,key){
 let host=[...target.children].find(n=>n.dataset.rtShopLayer===key);
 if(!host){
  host=document.createElement('span');host.dataset.rtShopLayer=key;host.setAttribute('aria-hidden','true');host.inert=true;
  Object.assign(host.style,{position:'absolute',inset:'0',display:'block',pointerEvents:'none',overflow:'hidden',contain:'layout paint style',borderRadius:'inherit',zIndex:key==='notifications'?'-1':'3'});
  if(getComputedStyle(target).position==='static')target.style.position='relative';
  if(key==='notifications')target.style.isolation='isolate';
  if(key==='effects')host.style.containerType='size';
  target.append(host);
 }
 return host;
}
function renderCode(host,row,kind,content=''){
 const root=host.shadowRoot||host.attachShadow({mode:'open'});
 root.replaceChildren();
 const style=document.createElement('style');
 const selector=kind==='nameplates'?'.rt-nameplate':kind==='notifications'?'.rt-notification':'.rt-profile-effect';
 let css='';
 try{css=cssSafe(row.style_css,kind);}catch{}
 if(css&&!css.includes('{'))css=selector+'{'+css+'}';
 // Style is applied only to the decorative target/shadow contents, not page DOM.
 style.textContent=(kind==='nameplates'?'.rt-nameplate{display:inline-block;max-width:100%;font:inherit;color:inherit;position:relative;}':selector+'{position:absolute;inset:0;box-sizing:border-box;border-radius:inherit;overflow:hidden;}')+'\n'+css+'\n*{pointer-events:none!important;}';
 const inner=document.createElement('span');inner.className=selector.slice(1);
 if(content)inner.append(document.createTextNode(content));
 try{inner.append(htmlNodes(row.style_html,false,kind));}catch{}
 root.append(style,inner);
}
function decorateName(target,row){
 if(!target)return;
 if(!row||(!row.style_css&&!row.style_html)){clearName(target);return;}
 const old=names.get(target);
 const signature=JSON.stringify([row.id||row.product_id,row.style_html,row.style_css]);
 if(old&&old.host.parentElement===target&&old.signature===signature)return;
 const text=old&&old.host.parentElement===target?old.text:target.textContent;
 if(!text.trim())return;
 // Preserve the actual link/button and accessible identity; only its text is presented in a shadow root.
 const host=document.createElement('span');host.className='rt-shop-name-host';host.style.cssText='display:inline-block;position:relative;max-width:100%;contain:layout paint style;vertical-align:baseline;pointer-events:none;';
 host.setAttribute('aria-hidden','true');host.inert=true;
 const original=document.createElement('span');original.style.cssText='position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0;';original.textContent=text;target.replaceChildren(original,host);names.set(target,{host,text,signature});
 renderCode(host,row,'nameplates',text);
}
function overlay(target,row,kind){
 if(!target)return;
 const existing=[...target.children].find(n=>n.dataset.rtShopLayer===kind);
 if(!row){existing?.remove();return;}
 const asset=validUrl(row.asset_url);
 if(kind==='cards'&&!asset){existing?.remove();return;}
 if(kind!=='cards'&&!row.style_html&&!row.style_css){existing?.remove();return;}
 const sig=JSON.stringify([row.id||row.product_id,asset,row.style_html,row.style_css]);
 if(existing?.dataset.rtShopSignature===sig)return;
 const host=makeLayer(target,kind);host.dataset.rtShopSignature=sig;
 if(kind==='cards'){host.style.backgroundImage='url('+JSON.stringify(asset)+')';host.style.backgroundSize='100% 100%';host.style.backgroundRepeat='no-repeat';}
 else renderCode(host,row,kind);
}
function avatar(node,part,shape){
 const url=validUrl(shape==='square'?part?.avatar_square_url:part?.avatar_round_url);
 if(!url)return;
 const layer=makeLayer(node,'avatars');
 // The source is never cropped or stretched; use the same proportional outsets as equipped frames.
 Object.assign(layer.style,{inset:'var(--rt-avatar-frame-inset, -20%)',overflow:'visible',contain:'layout style',borderRadius:'0',backgroundPosition:'center',backgroundSize:'contain',backgroundRepeat:'no-repeat'});
 layer.style.backgroundImage='url('+JSON.stringify(url)+')';
}
function renderPreview(el,parts,profile,context){
 el.replaceChildren();
 const rows=new Map((parts||[]).map(r=>[r.category,r]));
 const name=profile?.displayName||'Guest',handle=profile?.username?'@'+profile.username:'';
 const face=(shape,small=false)=>{
  const div=document.createElement('span');div.className='rt-cos-face '+shape+(small?' small':'');div.textContent=name.slice(0,1).toUpperCase();
  const url=validUrl(profile?.avatarUrl)||(/^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(profile?.avatarUrl||'')?profile.avatarUrl:'');
  if(url){const img=document.createElement('img');img.src=url;img.alt='';img.referrerPolicy='no-referrer';div.append(img);}
  avatar(div,rows.get('avatars'),shape);return div;
 };
 const identity=(showHandle=true)=>{
  const box=document.createElement('div');box.className='rt-cos-identity';
  const strong=document.createElement('strong');strong.textContent=name;box.append(strong);decorateName(strong,rows.get('nameplates'));
  if(showHandle&&handle){const sm=document.createElement('small');sm.textContent=handle;box.append(sm);}return box;
 };
 if(context==='avatar-shapes'){
  const wrap=document.createElement('div');wrap.className='rt-cos-pair';for(const shape of ['square','round']){const group=document.createElement('div');const label=document.createElement('small');label.textContent=shape==='square'?'Square':'Round';group.append(face(shape),label);wrap.append(group);}el.append(wrap);return;
 }
 if(context==='nameplate-only'){el.append(identity(false));return;}
 if(context==='effect-only'){const stage=document.createElement('div');stage.className='rt-cos-effect-sample';el.append(stage);overlay(stage,rows.get('effects'),'effects');return;}
 const card=document.createElement('div');card.className='rt-cos-preview-card'+(context==='notifications'?' rt-cos-preview-notification':'');
 const head=document.createElement('div');head.className='rt-cos-person';
 head.append(face(context==='post'?'round':'square',context==='notifications'),identity(context!=='notifications'));card.append(head);
 if(context==='notifications'){const note=document.createElement('div');note.className='rt-cos-preview-note';note.textContent='Started following you. · Just now';card.append(note);overlay(card,rows.get('notifications'),'notifications');}
 else if(context==='post'){const note=document.createElement('div');note.className='rt-cos-preview-note';note.textContent='Sample post';card.append(note);}
 else{if(context!=='frame-only'&&profile?.stats){const stats=document.createElement('div');stats.className='rt-cos-preview-stats';for(const [key,label] of [['followers','Followers'],['characters','Characters'],['chats','Chats']]){const n=document.createElement('span');n.textContent=(profile.stats[key]??'—')+' '+label;stats.append(n);}card.append(stats);}overlay(card,rows.get('cards'),'cards');}
 if(context==='profile-card'){const page=document.createElement('div');page.className='rt-cos-profile-page';const bg=document.createElement('span');bg.className='rt-cos-profile-bg';page.append(bg,card);overlay(bg,rows.get('effects'),'effects');el.append(page);}else el.append(card);
}
const keyOf=v=>typeof v==='string'&&/^[a-z0-9_-]{1,96}$/i.test(v)?v.toLowerCase():'';
const cache=new Map();let timer=0,running=false,again=false;
const selector='[data-rt-avatar-owner][data-rt-avatar-shape],[data-rt-profile-owner],[data-rt-name-owner],[data-rt-notification-owner]';
function targets(){
 const map=new Map();
 function add(node,key,kind){if(!node||!key)return;map.set(node,{key,kind});}
 for(const n of document.querySelectorAll(selector)){
  const key=keyOf(n.dataset.rtAvatarOwner||n.dataset.rtProfileOwner||n.dataset.rtNameOwner||n.dataset.rtNotificationOwner);
  if(!key)continue;
  if(n.dataset.rtProfileOwner){add(n,key,'profile');continue;}
  if(n.dataset.rtNameOwner){add(n,key,'nameplates');continue;}
  if(n.dataset.rtNotificationOwner){add(n,key,'notifications');continue;}
  const notice=n.closest('.rt-notif-item,.notif-item');
  if(notice){add(notice,key,'notifications');continue;}
  const panel=n.closest('#profilePanel');
  if(panel){add(panel,key,'profile');add(panel.querySelector('#profileName'),key,'nameplates');continue;}
  const authorModal=n.closest('#authorProfileModal');
  if(authorModal){add(authorModal.querySelector('.modal')||n.closest('.modal'),key,'profile');add(authorModal.querySelector('#authorModalName'),key,'nameplates');continue;}
  const row=n.closest('.comment-author-row,.comment-top,.comment-head,.comment-author,.post-head,.post-header,.post-card,.reply-box,.comment-item,.comment-row');
  if(row){
   const label=row.querySelector('a.rt-author,a.comment-author,.post-author a,.post-author-name,.comment-author a,.reply-author a');
   if(label&&label!==n&&(label.children.length===0||names.has(label)))add(label,key,'nameplates');
  }
 }
 return map;
}
function paintTargets(map){
 for(const [node,{key,kind}] of map){
  const record=cache.get(key)?.rows||new Map();
  if(kind==='profile'){overlay(node,record.get('cards'),'cards');if(node.id==='profilePanel'&&document.documentElement.hasAttribute('data-profile-page')){let bg=document.getElementById('rtShopProfileEffect');if(!bg&&record.has('effects')){bg=document.createElement('div');bg.id='rtShopProfileEffect';bg.className='profile-fx-layer';bg.setAttribute('aria-hidden','true');document.body.prepend(bg);}overlay(bg,record.get('effects'),'effects');}}
  else if(kind==='notifications')overlay(node,record.get('notifications'),'notifications');
  else if(kind==='nameplates')decorateName(node,record.get('nameplates'));
 }
}
async function scan(){
 if(running){again=true;return;}running=true;
 try{
  const map=targets();const keys=[...new Set([...map.values()].map(x=>x.key))];const now=Date.now();
  const missing=keys.filter(k=>!cache.has(k)||cache.get(k).expires<now);
  paintTargets(map);
  for(let offset=0;offset<missing.length;offset+=75){
   const batch=missing.slice(offset,offset+75);
   try{
    const rows=await RT.shopPublicEquipped(batch);const found=new Map();
    for(const row of rows||[])for(const k of [keyOf(row.user_id),keyOf(row.username)].filter(Boolean)){if(!found.has(k))found.set(k,new Map());found.get(k).set(row.category,row);}
    for(const k of batch)cache.set(k,{rows:found.get(k)||new Map(),expires:Date.now()+60000});
   }catch{for(const k of batch)cache.set(k,{rows:cache.get(k)?.rows||new Map(),expires:Date.now()+10000});}
  }
  paintTargets(targets());
  if(cache.size>1000){const active=new Set(keys);for(const k of cache.keys())if(!active.has(k))cache.delete(k);}
 }finally{running=false;if(again){again=false;schedule();}}
}
function schedule(){clearTimeout(timer);timer=setTimeout(scan,60);}
function refresh(){cache.clear();schedule();}
function start(){
 schedule();
 new MutationObserver(records=>{
  for(const r of records){
   if(r.type==='attributes'){schedule();return;}
   if([...r.addedNodes].some(n=>n.nodeType===1&&(n.matches(selector)||n.querySelector(selector)))){schedule();return;}
  }
 }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-rt-avatar-owner','data-rt-profile-owner','data-rt-name-owner','data-rt-notification-owner']});
 window.addEventListener('rt-avatar-frame-changed',refresh);window.addEventListener('rt-shop-equipped-changed',refresh);
 window.addEventListener('online',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});setInterval(()=>{if(!document.hidden)schedule();},60000);
}
window.RTCosmetics={validate,renderPreview,overlay,decorateName,refresh};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
