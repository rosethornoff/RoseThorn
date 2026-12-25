/* Shared cosmetic renderer: restricted HTML/CSS/SVG in a Shadow DOM, never raw page styles. */
(()=>{
'use strict';
if(window.RTCosmetics)return;
const validUrl=v=>typeof v==='string'&&(/^https:\/\/[^\s"'<>]+$/i.test(v)||v.startsWith('blob:'+location.origin+'/'))?v:'';
// Template code is parsed in an inert template, then copied element by element.
// HTML and CSS never execute directly in the page DOM.
const loadedFonts=new Set();
function googleFont(raw){
 try{
  const u=new URL(String(raw||'').trim());
  if(u.origin!=='https://fonts.googleapis.com'||!/^\/css2?$/.test(u.pathname)||u.username||u.password||u.hash||u.href.length>2048||!u.searchParams.get('family'))return '';
  for(const [key,value] of u.searchParams)if(!['family','display','subset','text','effect'].includes(key)||value.length>500)return '';
  return u.href;
 }catch{return '';}
}
function loadFont(url){
 if(!url||loadedFonts.has(url)||loadedFonts.size>=40)return;
 loadedFonts.add(url);
 // The supplied Berkshire Swash example uses an OFL font. Serve an unmodified
 // local copy so the nameplate works even when Google Fonts is unreachable.
 const families=new URL(url).searchParams.getAll('family');
 const names=families.flatMap(f=>f.split('|')).map(f=>f.split(':')[0].trim().toLowerCase());
 if(names.includes('berkshire swash')){
  const local=new URL('css/shop-fonts.css?v=dec24-berkshire1',new URL('./',location.href)).href;
  if(![...document.querySelectorAll('link[rel="stylesheet"]')].some(l=>l.href===local)){const link=document.createElement('link');link.rel='stylesheet';link.href=local;document.head.append(link);}
  if(names.every(n=>n==='berkshire swash'))return;
 }
 const found=[...document.querySelectorAll('link[rel="stylesheet"]')].some(l=>l.href===url);
 if(!found){const link=document.createElement('link');link.rel='stylesheet';link.href=url;link.referrerPolicy='no-referrer';document.head.append(link);}
}
function takeImports(input,fonts){
 return input.replace(/@import\s+(?:url\(\s*(?:"([^"]+)"|'([^']+)'|([^)\s]+))\s*\)|"([^"]+)"|'([^']+)')\s*;/gi,(full,...matches)=>{
  const raw=matches.slice(0,5).find(Boolean);const url=googleFont(raw);
  if(!url)throw Error('Only Google Fonts stylesheets may be imported.');
  fonts.add(url);return '';
 });
}
function cssSafe(raw,kind,fonts=new Set(),tileImages=false){
 let s=String(raw||'').trim();
 if(s.length>30000)throw Error('CSS is too long.');
 // Permit only a narrowly validated Google Fonts import, never arbitrary stylesheets.
 s=takeImports(s,fonts);
 if(kind==='effects'){
  s=s.replace(/position(?:\s|\/\*[\s\S]*?\*\/)*:(?:\s|\/\*[\s\S]*?\*\/)*fixed\b/gi,'position:absolute');
  s=s.replace(/(-?(?:\d+(?:\.\d+)?|\.\d+))((?:[dsl]?v[wh])|vmin|vmax)\b/gi,(_,n,u)=>n+({vw:'cqw',dvw:'cqw',svw:'cqw',lvw:'cqw',vh:'cqh',dvh:'cqh',svh:'cqh',lvh:'cqh',vmin:'cqmin',vmax:'cqmax'}[u.toLowerCase()]||u));
 }
 // Permit only a rebuilt, locally embedded SVG on profile tile cosmetics.
 // Every other data URL and all external CSS URLs remain prohibited.
 const urlToken=/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]+))\s*\)/gi,approved=new Set();
 if(tileImages)s=s.replace(urlToken,(full,dq,sq,bare)=>{
  const raw=dq??sq??bare??'';
  if(!/^data:/i.test(raw))return full;
  const safe='url("'+safeTileSvgData(raw)+'")';
  approved.add(safe);return safe;
 });
 const inspected=s.replace(/\/\*[\s\S]*?\*\//g,'').replace(urlToken,(full,dq,sq,bare)=>approved.has(full)||/^#[\w:.-]+$/.test(dq??sq??bare??'')?'local-svg-resource':full);
 if(/[\\<]/.test(s)||/(?:url\s*\(|image\s*\(|image-set\s*\(|@import\b|@font-face\b|@namespace\b|@property\b|@document\b|expression\s*\(|javascript\s*:|:host\b|::slotted\b|::part\b|position\s*:\s*fixed\b)/i.test(inspected))throw Error('CSS contains an unsupported external resource, global selector or fixed positioning.');
 return s;
}
function splitCode(input){
 const raw=String(input||'').trim();
 if(!raw)return {style_html:'',style_css:''};
 if(!/<(?:!doctype\b|\/?[a-z][a-z0-9-]*(?:\s|\/?>))/i.test(raw))return /[{}:]|@import\b/.test(raw)?{style_html:'',style_css:raw}:{style_html:raw,style_css:''};
 const t=document.createElement('template');t.innerHTML=raw;
 const sheets=[];
 for(const node of [...t.content.querySelectorAll('style')]){sheets.push(node.textContent);node.remove();}
 // Plain CSS after/before the closing HTML, as well as an explicit <style> block.
 for(const node of [...t.content.childNodes]){
  if(node.nodeType===3&&node.textContent.trim()&&(/[{}]|@import\b/.test(node.textContent)||/^\s*[-\w]+\s*:/.test(node.textContent))){sheets.push(node.textContent.trim());node.remove();}
 }
 return {style_html:t.innerHTML.trim(),style_css:sheets.join('\n\n').trim()};
}
const allowed=new Set(['DIV','SPAN','SECTION','ARTICLE','HEADER','FOOTER','MAIN','ASIDE','H1','H2','H3','H4','H5','H6','P','B','I','STRONG','EM','SMALL','BR','U','S','MARK','TIME','UL','OL','LI','FIGURE','FIGCAPTION','IMG']);
const safeAttrs=new Set(['class','id','role','aria-hidden','aria-label','aria-labelledby','aria-describedby','datetime','data-frame','data-slot','data-rt-slot','alt','title']);
const svgNS='http://www.w3.org/2000/svg';
const svgAllowed=new Set('svg g path circle ellipse rect line polyline polygon defs linearGradient radialGradient stop clipPath mask pattern filter feGaussianBlur feDropShadow feColorMatrix feBlend feComposite feOffset feFlood feMerge feMergeNode feTurbulence feDisplacementMap feMorphology feComponentTransfer feFuncR feFuncG feFuncB feFuncA symbol use text tspan textPath title desc'.split(' '));
const svgAttrs=new Set('viewBox preserveAspectRatio version x y x1 y1 x2 y2 cx cy r rx ry width height d points pathLength transform opacity fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset clip-path clip-rule mask filter color vector-effect paint-order display visibility overflow gradientUnits gradientTransform spreadMethod offset stop-color stop-opacity color-interpolation color-interpolation-filters fx fy fr patternUnits patternContentUnits patternTransform clipPathUnits maskUnits maskContentUnits filterUnits primitiveUnits in in2 result stdDeviation dx dy mode operator k1 k2 k3 k4 type values flood-color flood-opacity baseFrequency numOctaves seed stitchTiles scale xChannelSelector yChannelSelector radius edgeMode slope intercept amplitude exponent tableValues font-family font-size font-weight font-style text-anchor dominant-baseline alignment-baseline letter-spacing textLength lengthAdjust rotate startOffset method spacing'.split(' '));
const safeSvgValue=value=>!/[\\<]/.test(value)&&!/url\s*\(|(?:javascript|data|https?)\s*:/i.test(value.replace(/url\(\s*(?:"#[\w:.-]+"|'#[\w:.-]+'|#[\w:.-]+)\s*\)/gi,'local-svg-fragment'));
// An embedded SVG is parsed as inert XML, then rebuilt from the same
// restricted shape/attribute allowlist as inline cosmetic SVG. Never return
// the supplied XML verbatim or permit network references, scripts or embeds.
function safeTileSvgData(uri){
 const match=/^data:image\/svg\+xml(?:;charset=utf-8)?(;base64)?,([\s\S]*)$/i.exec(uri);
 if(!match||uri.length>50000)throw Error('Tile images in CSS must be small, self-contained SVG data URLs.');
 let source;
 try{source=match[1]?new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0))):decodeURIComponent(match[2]);}
 catch{throw Error('The embedded SVG image is not valid UTF-8.');}
 if(source.length>20000||/<!DOCTYPE|<!ENTITY/i.test(source))throw Error('Embedded SVG is too large or contains an unsupported document declaration.');
 const doc=new DOMParser().parseFromString(source,'image/svg+xml'),svg=doc.documentElement;
 if(svg.namespaceURI!==svgNS||svg.localName!=='svg'||doc.querySelector('parsererror'))throw Error('The embedded SVG is not valid XML.');
 let count=0;
 function copy(n,depth=0){
  if(++count>500||depth>20)throw Error('Embedded SVG is too complex.');
  if(n.nodeType===3||n.nodeType===4)return document.createTextNode(n.textContent);
  if(n.nodeType===8)return null;
  if(n.nodeType!==1||n.namespaceURI!==svgNS||!svgAllowed.has(n.localName))throw Error('Embedded SVG contains an unsupported element.');
  const el=document.createElementNS(svgNS,n.localName);
  for(const a of n.attributes){
   if(a.name==='xmlns'||a.name==='xmlns:xlink')continue;
   if(a.name==='style'){
    // A data image never imports fonts or other resources.
    if(/@import/i.test(a.value))throw Error('External SVG styles are not allowed.');
    el.style.cssText=cssSafe(a.value,'cards');continue;
   }
   if(a.localName==='href'&&/^#[\w:.-]+$/.test(a.value)){el.setAttribute('href',a.value);continue;}
   if((svgAttrs.has(a.name)&&safeSvgValue(a.value))||safeAttrs.has(a.name)){el.setAttribute(a.name,a.value.slice(0,20000));continue;}
   throw Error('Embedded SVG contains an unsupported attribute or external reference: '+a.name+'.');
  }
  for(const child of n.childNodes){const safe=copy(child,depth+1);if(safe)el.append(safe);}
  return el;
 }
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(copy(svg)));
}
// Tile images are fetched only after a validated decoration is mounted.
// A strict editor validation must not silently fetch arbitrary URLs.
const tileImageSources=new WeakMap();
function tileImageUrl(value){
 const raw=String(value||'').trim();
 if(!/^https:\/\/[^\s"'<>\\]+$/i.test(raw)||raw.length>2048)return '';
 try{const u=new URL(raw);return u.protocol==='https:'&&u.hostname&&!u.username&&!u.password?u.href:'';}catch{return '';}
}
function buildTemplate(row,strict=false){
 const kind=row.category,raw=String(row.style_html||''),tileImages=kind==='cards'&&tileCode(row);
 if(raw.length>20000)throw Error('HTML is too long.');
 const t=document.createElement('template');t.innerHTML=raw;
 const out=document.createDocumentFragment(),fonts=new Set(),styles=[];
 let count=0;
 function copy(n,dest,depth){
  if(++count>500||depth>20)throw Error('HTML is too complex.');
  if(n.nodeType===3){dest.append(document.createTextNode(n.textContent));return;}
  if(n.nodeType!==1)return;
  const tag=n.tagName,isSvg=n.namespaceURI===svgNS;
  if(n.localName==='style'){styles.push(n.textContent);return;}
  if(tag==='LINK'){
   const rel=(n.getAttribute('rel')||'').toLowerCase();
   if(rel==='preconnect'||rel==='dns-prefetch')return;
   const font=rel==='stylesheet'?googleFont(n.getAttribute('href')):'';
   if(font){fonts.add(font);return;}
   if(strict)throw Error('Only Google Fonts stylesheet links are supported.');
   return;
  }
  if(['HTML','HEAD','BODY'].includes(tag)){for(const child of n.childNodes)copy(child,dest,depth+1);return;}
  if(!isSvg&&['META','TITLE'].includes(tag))return;
  if(!(isSvg?svgAllowed.has(n.localName):allowed.has(tag))){if(strict)throw Error('Unsupported HTML/SVG element: '+tag.toLowerCase()+'. Use display-only HTML without scripts, forms or embeds.');return;}
  if(tag==='IMG'&&kind!=='notifications'&&!tileImages){if(strict)throw Error('Image tags are supported in notification templates and profile tile decorations. For other frames, use the image field or inline SVG.');return;}
  const el=isSvg?document.createElementNS(svgNS,n.localName):document.createElement(tag.toLowerCase());
  if(tag==='IMG'&&tileImages){const url=tileImageUrl(n.getAttribute('src'));if(!url){if(strict)throw Error('Use a valid HTTPS image URL in the tile image src attribute.');return;}tileImageSources.set(el,url);}
  for(const a of n.attributes){
   if(a.name==='style'){el.style.cssText=cssSafe(a.value,kind,fonts,tileImages);continue;}
   if(isSvg){
    if(a.name==='xmlns'||a.name==='xmlns:xlink')continue;
    if(a.localName==='href'){
     if(/^#[\w:.-]+$/.test(a.value)){el.setAttribute('href',a.value);continue;}
     if(strict)throw Error('SVG references must be local (#id).');
     continue;
    }
    if(svgAttrs.has(a.name)&&safeSvgValue(a.value)){el.setAttribute(a.name,a.value.slice(0,20000));continue;}
   }
   if(tag==='IMG'&&['src','srcset','loading','decoding','width','height','referrerpolicy','crossorigin'].includes(a.name)){
    if(tileImages&&['width','height'].includes(a.name)&&/^[1-9]\d{0,3}$/.test(a.value))el.setAttribute(a.name,a.value);
    // Notification sample sources and unvalidated srcset are never loaded.
    continue;
   }
   if(safeAttrs.has(a.name)){el.setAttribute(a.name,a.value.slice(0,500));continue;}
   if(strict)throw Error('Unsupported HTML/SVG attribute: '+a.name+'. Scripts and interactive attributes are not allowed.');
  }
  for(const child of n.childNodes)copy(child,el,depth+1);
  dest.append(el);
 }
 for(const n of t.content.childNodes)copy(n,out,0);
 const css=cssSafe([...styles,row.style_css||''].join('\n'),kind,fonts,tileImages);
 if(/font-family\s*:[^;{}]*Berkshire\s+Swash/i.test(css))fonts.add('https://fonts.googleapis.com/css2?family=Berkshire+Swash&display=swap');
 return {fragment:out,css,fonts};
}
function validate(row){
 buildTemplate(row,true);
 return true;
}
function safeTemplate(row){
 try{return buildTemplate(row,false);}catch{return {fragment:document.createDocumentFragment(),css:'',fonts:new Set()};}
}
function nameMarkup(fragment,text){
 const nodes=[...fragment.querySelectorAll('[data-slot="name"],[data-rt-slot="name"],h1,h2,h3,h4,h5,h6,[class*="name"],[class*="nick"]')];
 const explicit=nodes.find(n=>n.matches('[data-slot="name"],[data-rt-slot="name"]'))||nodes.find(n=>n.textContent.trim()&&!n.children.length);
 // A pasted heading with a sample nickname is a template, not a second nickname.
 if(explicit){explicit.textContent=text;return;}
 const walker=document.createTreeWalker(fragment,NodeFilter.SHOW_TEXT);let found=false,node;
 while(node=walker.nextNode()){if(/\{\{\s*(?:name|username|nickname)\s*\}\}/i.test(node.textContent)){node.textContent=node.textContent.replace(/\{\{\s*(?:name|username|nickname)\s*\}\}/gi,()=>text);found=true;}}
 if(found)return;
 const leaves=[...fragment.querySelectorAll('span,strong,b,p,div')].filter(n=>n.textContent.trim()&&!n.children.length);
 if(leaves.length===1){leaves[0].textContent=text;return;}
 fragment.prepend(document.createTextNode(text));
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
 const tile=kind==='cards'&&!!host.dataset.tileType;
 const selector=tile?'.rt-profile-tile':kind==='nameplates'?'.rt-nameplate':kind==='notifications'?'.rt-notification':kind==='cards'?'.rt-profile-frame':'.rt-profile-effect';
 const tpl=safeTemplate({...row,category:kind});for(const font of tpl.fonts)loadFont(font);
 let css=tpl.css;
 if(tile)css=css.replace(/(-?(?:\d+(?:\.\d+)?|\.\d+))((?:[dsl]?v[wh])|vmin|vmax)\b/gi,(_,n,u)=>n+({vw:'cqw',dvw:'cqw',svw:'cqw',lvw:'cqw',vh:'cqh',dvh:'cqh',svh:'cqh',lvh:'cqh',vmin:'cqmin',vmax:'cqmax'}[u.toLowerCase()]||u));
 if(css&&!css.includes('{'))css=selector+'{'+css+'}';
 if(tile)css=tileScopedCss(css);
 // Style remains inside this shadow root. Explicit stacking isolates effects
 // with z-index:-1 from the opaque page background.
 style.textContent=(kind==='nameplates'?'.rt-nameplate{display:inline-block;max-width:100%;font:inherit;color:inherit;position:relative;overflow:visible;overflow-wrap:anywhere;} h1,h2,h3,h4,h5,h6,p{margin:0;font:inherit;}':selector+'{display:block;position:absolute;inset:0;box-sizing:border-box;border-radius:inherit;overflow:'+(kind==='cards'?'visible':'hidden')+';isolation:isolate;z-index:0;}')+'\n'+(kind==='cards'||kind==='effects'?selector+'>svg{display:block;width:100%;height:100%;max-width:100%;max-height:100%;}':'')+(tile?' .rt-profile-tile-scope,.rt-profile-tile-bundle,.rt-profile-tile-group{position:absolute;inset:0;display:block;margin:0;padding:0;overflow:visible;border-radius:inherit;} .rt-profile-tile{width:100%;height:100%;} :where(.rt-profile-tile img){display:block;max-width:calc(100% + 8px);height:auto;max-height:100%;object-fit:contain;} .rt-tile-index-placeholder,.rt-profile-tile img[hidden]{display:none!important;}':'')+'\n'+css+'\n*{pointer-events:none!important;}'+(host.dataset.notificationName==='true'?' .rt-nameplate,.rt-nameplate *{color:#f18cb9!important;}':'');
 const inner=document.createElement('span');inner.className=selector.slice(1)+(tile?' rt-profile-'+host.dataset.tileType+(host.dataset.tileType==='stat'?' stat':' rank-box'):kind==='cards'?' rt-profile-card':'');
 if(tile)for(const m of tpl.fragment.querySelectorAll('[data-rt-slot="profile-tiles"]'))m.remove();
 if(!tpl.fragment.children.length){const alias=css.match(/(?:^|})\s*\.([a-zA-Z_][\w-]*)(?:\s*::(?:before|after))?\s*\{/);if(alias&&(!tile||!/^(?:rt-profile-|rt-bundle-|profile-style-|stat(?:-card|-grid)?$|rank-|medals-box$)/.test(alias[1])))inner.classList.add(alias[1]);}
 if(kind==='nameplates')nameMarkup(tpl.fragment,content);
 else if(content)inner.append(document.createTextNode(content));
 inner.append(tpl.fragment);
 if(tile){
  root.append(style,tileScope(host,inner,css));
  for(const image of inner.querySelectorAll('img')){const url=tileImageSources.get(image);if(!url)continue;
   image.alt='';image.setAttribute('aria-hidden','true');image.referrerPolicy='no-referrer';image.decoding='async';image.draggable=false;
   image.addEventListener('error',()=>{image.hidden=true;host.dispatchEvent(new CustomEvent('rt-cosmetic-image-error',{bubbles:true,detail:{url}}));},{once:true});
   image.src=url;
  }
 }else root.append(style,inner);
}
// Legacy profile CSS runs in a miniature copy of the tile's selector context,
// never against the real profile DOM. CSSOM rewrites the body theme selector
// to the local scope without rewriting data URLs or declaration strings.
function tileScopedCss(css){
 if(!css||!/\bbody\b/i.test(css))return css;
 try{
  const sheet=new CSSStyleSheet();sheet.replaceSync(css);
  function visit(rules){for(const rule of rules){
   if(typeof rule.selectorText==='string')rule.selectorText=rule.selectorText.replace(/(^|,\s*)body(?=[.#:\[\s>+~]|$)/gi,'$1.rt-profile-tile-scope');
   if(rule.cssRules)visit(rule.cssRules);
  }}
  visit(sheet.cssRules);
  return [...sheet.cssRules].map(r=>r.cssText).join('\n');
 }catch{return css;}
}
function tileScope(host,inner,css){
 const scope=document.createElement('div');scope.className='rt-profile-tile-scope';
 for(const c of document.body.classList)if(c.startsWith('profile-style-'))scope.classList.add(c);
 const bundle=document.createElement('div');bundle.className='rt-profile-tile-bundle';
 for(const m of css.matchAll(/\.((?:rt-bundle-)[a-zA-Z0-9_-]+)/g))bundle.classList.add(m[1]);
 const group=document.createElement('div'),isStat=host.dataset.tileType==='stat';
 group.className='rt-profile-tile-group '+(isStat?'stat-grid':'rank-row');
 if(isStat)inner.classList.add('stat-card');
 else{inner.id='eventMedalsBox';inner.classList.add('medals-box');}
 // Hidden sibling shells preserve :nth-child(), :nth-last-child() and
 // variation rules while the real tile stays completely independent.
 const index=Math.max(1,Number(host.dataset.tileIndex)||1),count=Math.min(20,Math.max(index,Number(host.dataset.tileCount)||1));
 for(let i=1;i<=count;i++){
  if(i===index)group.append(inner);
  else{const dummy=document.createElement('span');dummy.className='rt-tile-index-placeholder '+(isStat?'stat-card stat':'rank-box');dummy.hidden=true;group.append(dummy);}
 }
 bundle.append(group);scope.append(bundle);return scope;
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
 const host=document.createElement('span');host.className='rt-shop-name-host';if(target.classList.contains('rt-notification-name'))host.dataset.notificationName='true';host.style.cssText='display:inline-block;position:relative;max-width:100%;overflow:visible;contain:style;vertical-align:baseline;pointer-events:none;';
 host.setAttribute('aria-hidden','true');host.inert=true;
 const original=document.createElement('span');original.style.cssText='position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0;';original.textContent=text;target.replaceChildren(original,host);names.set(target,{host,text,signature});
 renderCode(host,row,'nameplates',text);
}
// A card frame is a perimeter decoration, not a second card background.
// Container units keep ornaments proportional even in a tiny store preview.
let frameStylesReady=false;
function frameStyles(){
 if(frameStylesReady)return;frameStylesReady=true;
 const sheet=document.createElement('style');
 sheet.textContent=`
  [data-rt-framed="true"]{overflow:visible!important;isolation:isolate;}
  .stat-grid:has([data-rt-shop-layer="profile-tile"]){overflow:visible!important;row-gap:max(9px,.7vw)!important;}
  .rt-cos-preview-stats:has([data-rt-shop-layer="profile-tile"]){row-gap:9px;}
  [data-rt-shop-layer="profile-tile"]{margin:0!important;padding:0!important;border:0!important;background:none!important;box-shadow:none!important;display:block!important;pointer-events:none!important;}
  [data-rt-frame-art="true"]#profilePanel>.profile-main,[data-rt-frame-art="true"]#profilePanel>.profile-side{position:relative;z-index:1;}
  [data-rt-shop-layer="cards"]{position:absolute!important;inset:calc(-1 * var(--rt-frame-outset,clamp(5px,1vw,10px)))!important;display:block!important;pointer-events:none!important;overflow:visible!important;contain:layout style!important;container-type:size;z-index:3!important;border-radius:inherit;--rt-frame-band:clamp(10px,min(5cqw,10cqh),28px);}
  [data-rt-shop-layer="cards"]>.rt-card-frame-image,[data-rt-shop-layer="cards"]>.rt-card-frame-code{position:absolute;inset:0;display:block;box-sizing:border-box;pointer-events:none;}
  [data-rt-shop-layer="cards"]>.rt-card-frame-image{border-style:solid;border-color:transparent;border-image-repeat:stretch;--rt-art-size:min(24cqw,34cqh,var(--rt-frame-art-limit,96px));}
  [data-rt-frame-art="true"]>[data-rt-shop-layer="cards"]{z-index:0!important;}
  [data-rt-frame-art="true"].rt-cos-preview-card>:not([data-rt-shop-layer]),#authorProfileModal .modal[data-rt-frame-art="true"]>:not([data-rt-shop-layer]){position:relative;z-index:1;}
  #profilePanel[data-rt-frame-art="true"]{padding:clamp(22px,3.2vw,40px);--rt-frame-outset:clamp(7px,1.5vw,12px);}
  @media(max-width:600px){#profilePanel[data-rt-frame-art="true"] #avatarWrap,#profilePanel[data-rt-frame-art="true"] .profile-title-row>div,#profilePanel[data-rt-frame-art="true"] .profile-main>div:not(.profile-title-row),#profilePanel[data-rt-frame-art="true"] .creator-tags-list{position:relative;z-index:1;}}
  [data-rt-shop-layer="cards"]>.rt-card-frame-code{border-radius:inherit;padding:var(--rt-frame-band);overflow:hidden;contain:layout paint style;mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);mask-composite:exclude;-webkit-mask-composite:xor;}
 `;
 document.head.append(sheet);
}
// Pure inline SVG frame artwork is treated as an image too: slicing the
// perimeter avoids blowing up the corners on tall or wide cards.
function svgFrameImage(row){
 const tpl=safeTemplate({...row,category:'cards'});
 const nodes=[...tpl.fragment.childNodes].filter(n=>n.nodeType===1||n.textContent.trim());
 if(nodes.length!==1||nodes[0].namespaceURI!==svgNS||nodes[0].localName!=='svg'||/\.rt-profile-(?:frame|card)\b/i.test(tpl.css))return null;
 const svg=nodes[0],box=(svg.getAttribute('viewBox')||'').trim().split(/[\s,]+/).map(Number);
 if(box.length!==4||!box.every(Number.isFinite)||box[2]<=0||box[3]<=0)return null;
 if(tpl.css.trim()){
  const style=document.createElementNS(svgNS,'style');style.textContent=tpl.css.includes('{')?tpl.css:'svg{'+tpl.css+'}';svg.prepend(style);
 }
 return {src:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg)),width:box[2],height:box[3]};
}
// Decorative frames can have large corner illustrations, not just thin borders.
 // Cut broad corner areas and scale both axes by the same factor. Only the
 // central edge strips stretch; source corner artwork retains its aspect ratio.
function fitFrameImage(image,src,width,height){
 if(!width||!height)return;
 const x=Math.max(1,Math.round(width*.36)),top=Math.max(1,Math.round(height*.48)),bottom=Math.max(1,Math.round(height*.42));
 const largest=Math.max(x,top,bottom);
 const size=n=>'calc(var(--rt-art-size) * '+(n/largest).toFixed(6)+')';
 const widths=[size(top),size(x),size(bottom),size(x)].join(' ');
 image.style.borderImageSlice=[top,x,bottom,x].join(' ');
 image.style.borderWidth=widths;image.style.borderImageWidth=widths;
 image.style.borderImageSource='url('+JSON.stringify(src)+')';
}
function drawCardFrame(host,row,asset,coded){
 host.replaceChildren();
 const svgAsset=coded?svgFrameImage(row):null;
 const art=!!(asset||svgAsset);
 if(art)host.parentElement.dataset.rtFrameArt='true';else delete host.parentElement.dataset.rtFrameArt;
 for(const entry of [asset?{src:asset}:null,svgAsset].filter(Boolean)){
  const image=document.createElement('span');image.className='rt-card-frame-image';host.append(image);
  if(entry.width&&entry.height)fitFrameImage(image,entry.src,entry.width,entry.height);
  else{
   const dimensions=new Image();dimensions.referrerPolicy='no-referrer';
   dimensions.onload=()=>fitFrameImage(image,entry.src,dimensions.naturalWidth,dimensions.naturalHeight);
   dimensions.src=entry.src;
  }
 }
 if(coded&&!svgAsset){
  const code=document.createElement('span');code.className='rt-card-frame-code';host.append(code);
  renderCode(code,row,'cards');
 }
}
const tileMarker='<span data-rt-slot="profile-tiles"></span>';
function tileCode(row){return String(row?.style_html||'').includes(tileMarker);}
function decorateTiles(target,row){
 const slots=target.querySelectorAll('.rank-row .rank-box,.stat-grid>.stat,.rt-cos-preview-awards,.rt-cos-preview-stats>span');
 for(const node of slots){
  const current=[...node.children].find(n=>n.dataset.rtShopLayer==='profile-tile');
  if(!tileCode(row)){current?.remove();continue;}
  const type=node.matches('.rank-box,.rt-cos-preview-awards')?'awards':'stat';
  const peers=type==='stat'?[...node.parentElement.children].filter(n=>n.matches('.stat,.rt-cos-preview-stats>span')):[node];
  const index=Math.max(1,peers.indexOf(node)+1),count=peers.length;
  const sig=JSON.stringify([row.style_html,row.style_css,type,index,count,[...document.body.classList].filter(c=>c.startsWith('profile-style-')).join(' ')]);
  if(current?.dataset.rtShopSignature===sig)continue;
  const layer=makeLayer(node,'profile-tile');
  layer.dataset.rtShopSignature=sig;layer.dataset.tileType=type;layer.dataset.tileIndex=String(index);layer.dataset.tileCount=String(count);
  Object.assign(layer.style,{inset:'0 0 auto',height:'clamp(12px,30%,22px)',overflow:'visible',contain:'layout style',containerType:'size',zIndex:'4',borderRadius:'inherit'});
  renderCode(layer,row,'cards');
 }
}
function overlay(target,row,kind){
 if(!target)return;
 const existing=[...target.children].find(n=>n.dataset.rtShopLayer===kind);
 const asset=validUrl(row?.asset_url),coded=!!(row?.style_html||row?.style_css);
 if(kind==='cards')decorateTiles(target,row);
 if(!row||(!coded&&(kind!=='cards'||!asset))){
  existing?.remove();if(kind==='cards'){delete target.dataset.rtFramed;delete target.dataset.rtFrameArt;}return;
 }
 const sig=JSON.stringify([row.id||row.product_id,asset,row.style_html,row.style_css]);
 if(existing?.dataset.rtShopSignature===sig)return;
 const host=makeLayer(target,kind);host.dataset.rtShopSignature=sig;
 if(kind==='cards'){
  frameStyles();target.dataset.rtFramed='true';drawCardFrame(host,row,asset,coded&&!tileCode(row));
 } else renderCode(host,row,kind);
}
function avatar(node,part,shape){
 const url=validUrl(shape==='square'?part?.avatar_square_url:part?.avatar_round_url);
 if(!url)return;
 const layer=makeLayer(node,'avatars');
 // The source is never cropped or stretched; use the same proportional outsets as equipped frames.
 Object.assign(layer.style,{inset:'var(--rt-avatar-frame-inset, -20%)',overflow:'visible',contain:'layout style',borderRadius:'0',backgroundPosition:'center',backgroundSize:'contain',backgroundRepeat:'no-repeat'});
 layer.style.backgroundImage='url('+JSON.stringify(url)+')';
}

const notificationHosts=new WeakMap();
const avatarSource=v=>validUrl(v)||(/^data:image\/(?:jpeg|png|gif|webp);base64,[a-z0-9+/=]+$/i.test(v||'')?v:'');
let notificationStyleReady=false;
function notificationStyle(){
 if(notificationStyleReady)return;notificationStyleReady=true;
 const style=document.createElement('style');
 style.textContent='.rt-shop-notification-custom{display:block!important;min-width:0!important;min-height:0!important;padding:0!important;border:0!important;background:transparent!important;box-shadow:none!important;text-align:left!important;} .rt-shop-notification-custom > :not([data-rt-notification-host]){display:none!important;} .rt-shop-notification-custom > [data-rt-notification-host]{display:block!important;width:100%!important;min-width:0!important;pointer-events:none!important;}';
 document.head.append(style);
}
function removeNotificationTemplate(target){
 const old=notificationHosts.get(target);
 old?.observer?.disconnect();old?.host?.remove();notificationHosts.delete(target);
 target.classList.remove('rt-shop-notification-custom');
 if(old?.previousLabel!==undefined){if(old.previousLabel===null)target.removeAttribute('aria-label');else target.setAttribute('aria-label',old.previousLabel);}
}
function notificationMarkup(tpl,data){
 // A copied panel normally includes the sample panel heading. The cosmetic is
 // for one notification card, not for duplicating the Notifications drawer.
 const found=tpl.fragment.querySelector('.rt-notif-card,[data-rt-slot="notification"],[data-slot="notification"],article,.notification-card')||
  (tpl.fragment.querySelector('time,img,[data-slot="name"],[data-rt-slot="name"]')?[...tpl.fragment.children].find(n=>n.matches('div,section,article')):null);
 let card=found;
 if(!card){
  card=document.createElement('div');card.className='rt-notif-card';
  const face=document.createElement('div');face.className='rt-notif-avatar-frame';
  const img=document.createElement('img');img.className='rt-notif-avatar';face.append(img);
  const frame=document.createElement('img');frame.className='rt-notif-frame';face.append(frame);
  const content=document.createElement('div');content.className='rt-notif-content';
  const name=document.createElement('div');name.className='rt-notif-author';content.append(name);
  const meta=document.createElement('div');meta.className='rt-notif-meta';
  const msg=document.createElement('span');msg.className='rt-notif-message';const dot=document.createElement('span');dot.className='rt-notif-dot';dot.textContent='·';dot.setAttribute('aria-hidden','true');
  const time=document.createElement('time');meta.append(msg,dot,time);content.append(meta);card.append(face,content);
  card.append(tpl.fragment);
 }
 card.classList.add('rt-notif-card');
 const content=card.querySelector('.rt-notif-content,[data-slot="content"],[data-rt-slot="content"]')||card;
 let name=card.querySelector('[data-slot="name"],[data-rt-slot="name"],.rt-notif-author,.notification-author,.notification-name,[class*="author-name"]');
 if(!name){name=document.createElement('div');name.className='rt-notif-author';content.prepend(name);}
 name.classList.add('rt-notification-name');name.textContent=data.name||'Member';
 if(data.nameplate)decorateName(name,data.nameplate);
 let meta=card.querySelector('.rt-notif-meta,[data-slot="meta"],[data-rt-slot="meta"]');
 if(!meta){meta=document.createElement('div');meta.className='rt-notif-meta';content.append(meta);}
 let msg=card.querySelector('[data-slot="message"],[data-rt-slot="message"],[data-slot="text"],[data-rt-slot="text"],.rt-notif-message,.notification-message,.notification-text');
 if(!msg)msg=[...meta.querySelectorAll('span')].find(n=>!n.matches('.rt-notif-dot,[aria-hidden="true"]'));
 if(!msg){msg=document.createElement('span');msg.className='rt-notif-message';meta.prepend(msg);}
 msg.textContent=data.message||'';
 let time=card.querySelector('time,[data-slot="time"],[data-rt-slot="time"],.notification-time');
 if(!time){time=document.createElement('time');meta.append(time);}
 time.textContent=data.time||'';time.removeAttribute('datetime');
 let excerpt=card.querySelector('.rt-notification-comment,[data-slot="comment"],[data-rt-slot="comment"]');
 if(data.commentExcerpt){if(!excerpt){excerpt=document.createElement('span');content.append(excerpt);}excerpt.classList.add('rt-notification-comment');excerpt.textContent=data.commentExcerpt;excerpt.hidden=false;}else excerpt?.remove();
 let image=card.querySelector('img.rt-notif-avatar,img[data-slot="avatar"],img[data-rt-slot="avatar"]')||[...card.querySelectorAll('img')].find(n=>!/(frame|decoration|overlay)/i.test(n.className));
 let frame=card.querySelector('img.rt-notif-frame,img[data-slot="frame"],img[data-rt-slot="frame"],img[class*="frame"]');
 let wrap=card.querySelector('.rt-notif-avatar-frame')||image?.parentElement;
 if(!wrap||wrap===card){wrap=document.createElement('div');wrap.className='rt-notif-avatar-frame';card.prepend(wrap);if(image)wrap.append(image);}
 if(!image){image=document.createElement('img');image.className='rt-notif-avatar';wrap.prepend(image);}
 if(!frame){frame=document.createElement('img');frame.className='rt-notif-frame';wrap.append(frame);}
 if(frame.parentElement!==wrap)wrap.append(frame);
 wrap.classList.add('rt-notif-avatar-frame');image.classList.add('rt-notif-avatar');frame.classList.add('rt-notif-frame');
 image.alt=data.name||'';image.referrerPolicy='no-referrer';image.dataset.rtCosImage='avatar';
 frame.alt='';frame.referrerPolicy='no-referrer';frame.setAttribute('aria-hidden','true');frame.dataset.rtCosImage='frame';
 const avatarUrl=avatarSource(data.avatarUrl),frameUrl=validUrl(data.frameUrl);
 if(avatarUrl)image.src=avatarUrl;else{image.hidden=true;const fallback=document.createElement('span');fallback.className='rt-notif-avatar-fallback';fallback.textContent=(data.name||'M').slice(0,1).toUpperCase();wrap.prepend(fallback);}
 if(frameUrl)frame.src=frameUrl;else{frame.hidden=true;frame.style.setProperty('display','none','important');}
 // Any extra sample image was copied without its src, so remove it rather
 // than accidentally presenting a broken image or a hard-coded identity.
 for(const img of card.querySelectorAll('img'))if(img!==image&&img!==frame)img.remove();
 return {card,image,frame,wrap};
}
function renderNotificationTemplate(target,row,data){
 if(!target)return;
 if(!row||(!row.style_html&&!row.style_css)){removeNotificationTemplate(target);return;}
 const signature=JSON.stringify([row.id||row.product_id,row.style_html,row.style_css,data.name,data.message,data.time,data.commentExcerpt,data.avatarUrl,data.frameUrl,data.nameplate?.id||data.nameplate?.product_id,data.nameplate?.style_html,data.nameplate?.style_css,data.unread]);
 const old=notificationHosts.get(target);if(old?.signature===signature&&old.host.parentElement===target)return;
 const tpl=safeTemplate({...row,category:'notifications'});for(const font of tpl.fonts)loadFont(font);
 const {card,image,frame,wrap}=notificationMarkup(tpl,data);
 removeNotificationTemplate(target);notificationStyle();
 // Keep the original notification/button in the light DOM, including its
 // click handler, original actual text, read status and delete controls.
 const previousLabel=target.getAttribute('aria-label');
 if(target.tagName==='BUTTON')target.setAttribute('aria-label',[data.name,data.message,data.time,data.commentExcerpt,data.unread?'Unread':''].filter(Boolean).join(' '));
 target.classList.add('rt-shop-notification-custom');
 const host=document.createElement('span');host.dataset.rtNotificationHost='true';host.inert=true;host.setAttribute('aria-hidden','true');
 host.style.cssText='display:block;position:relative;max-width:100%;width:100%;overflow:hidden;isolation:isolate;contain:layout paint style;';
 target.append(host);const root=host.attachShadow({mode:'open'});
 const style=document.createElement('style');let css=tpl.css;if(css&&!css.includes('{'))css='.rt-notification{'+css+'}';
 // Default layout also supports CSS-only products. Classes match the
 // notification-card template exposed to moderation.
 style.textContent='.rt-notification{display:block;position:relative;box-sizing:border-box;overflow:hidden;border-radius:12px;color:#eef5f1;font:inherit;background:#13251e;} .rt-notification *, .rt-notification *::before,.rt-notification *::after{box-sizing:border-box;} .rt-notif-card{display:flex;align-items:center;gap:12px;padding:12px;min-width:0;width:100%;background:transparent;} .rt-notif-avatar-frame{position:relative;flex:0 0 90px;width:90px;height:90px;display:grid;place-items:center;} .rt-notif-avatar{width:64px;height:64px;object-fit:cover;display:block;} .rt-notif-avatar-fallback{display:grid;place-items:center;width:64px;height:64px;border-radius:14%;background:#21392f;color:#f6d2e0;font-weight:700;} .rt-notif-frame{position:absolute;inset:auto;top:50%;left:50%;transform:translate(-50%,-50%);width:90px;height:90px;object-fit:contain;pointer-events:none;} .rt-notif-content{min-width:0;display:grid;gap:4px;} .rt-notif-author{font-size:14px;font-weight:700;overflow-wrap:anywhere;} .rt-notif-meta{display:flex;align-items:center;flex-wrap:wrap;gap:5px;font-size:12px;color:#9cb0a6;overflow-wrap:anywhere;} .rt-notif-dot{font-size:11px;} [hidden]{display:none!important;} \n'+css+'\n  .rt-notification-name{color:#f18cb9!important;} .rt-notification-comment{display:block;color:#e7cbd7;font-size:12px;line-height:1.35;white-space:pre-wrap;overflow-wrap:anywhere;max-width:100%;} .rt-notif-avatar-frame{min-width:90px!important;min-height:90px!important;flex-basis:90px!important;} img[data-rt-cos-image="avatar"],.rt-notif-avatar-fallback{min-width:64px!important;min-height:64px!important;border-radius:14%!important;} img[data-rt-cos-image="frame"]{border-radius:0!important;object-fit:contain!important;} *{pointer-events:none!important;} .rt-notif-unread-marker{position:absolute;right:9px;top:9px;width:7px;height:7px;border-radius:50%;background:#ff4d94;}';
 const inner=document.createElement('div');inner.className='rt-notification';inner.append(card);
 if(data.unread){const marker=document.createElement('span');marker.className='rt-notif-unread-marker';inner.append(marker);}
 root.append(style,inner);
 function fitFrame(){
  if(frame.hidden||!host.isConnected)return;
  const rect=image.hidden?wrap.querySelector('.rt-notif-avatar-fallback')?.getBoundingClientRect():image.getBoundingClientRect();
  if(rect?.width&&rect?.height){
   for(const [key,value] of Object.entries({inset:'auto',left:'50%',top:'50%',transform:'translate(-50%,-50%)',width:(rect.width*1.4)+'px',height:(rect.height*1.4)+'px'}))frame.style.setProperty(key,value,'important');
  }
 }
 const observer=typeof ResizeObserver==='function'?new ResizeObserver(fitFrame):null;observer?.observe(image.hidden?wrap:image);requestAnimationFrame(fitFrame);
 notificationHosts.set(target,{host,signature,observer,previousLabel});
}
function realNotificationData(node,key,record){
 const text=node.querySelector('.rt-notif-item-text,.notif-item-text')?.textContent?.trim()||'';
 const time=node.querySelector('.rt-notif-item-time,.notif-item-time')?.textContent?.trim()||'';
 const leading=text.match(/^@([^\s]+)\s*/);
 const avatar=node.querySelector('.rt-notice-picture');
 const frame=node.querySelector('.rt-avatar-frame-layer');
 return {name:leading?leading[1]:(record.get('notifications')?.username||(!/^[a-f0-9-]{36}$/i.test(key)?key:'Member')),message:leading?text.slice(leading[0].length):text,time,commentExcerpt:node.querySelector('.rt-notification-comment')?.textContent||'',avatarUrl:avatar?.getAttribute('src')||'',frameUrl:frame?.dataset.frameUrl||'',nameplate:record.get('nameplates'),unread:node.classList.contains('is-unread')};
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
 if(context==='notifications'){const note=document.createElement('div');note.className='rt-cos-preview-note';note.textContent='Started following you. · Just now';card.append(note);renderNotificationTemplate(card,rows.get('notifications'),{name,message:'Started following you.',time:'Just now',avatarUrl:profile?.avatarUrl||'',frameUrl:rows.get('avatars')?.avatar_square_url||'',nameplate:rows.get('nameplates'),unread:false});}
 else if(context==='post'){const note=document.createElement('div');note.className='rt-cos-preview-note';note.textContent='Sample post';card.append(note);}
 else{if(context!=='frame-only'||tileCode(rows.get('cards'))){const awards=document.createElement('div');awards.className='rt-cos-preview-awards';awards.textContent='Creator · Awards';card.append(awards);const stats=document.createElement('div');stats.className='rt-cos-preview-stats';for(const [key,label] of [['followers','Followers'],['characters','Characters'],['chats','Chats'],['messages','Messages']]){const n=document.createElement('span');n.textContent=(profile?.stats?.[key]??'—')+' '+label;stats.append(n);}card.append(stats);}overlay(card,rows.get('cards'),'cards');}
 if(context==='profile-card'){const page=document.createElement('div');page.className='rt-cos-profile-page';const bg=document.createElement('span');bg.className='rt-cos-profile-bg';page.append(bg,card);overlay(bg,rows.get('effects'),'effects');el.append(page);}else if(context==='frame-only'){const stage=document.createElement('div');stage.className='rt-cos-frame-preview';stage.append(card);el.append(stage);}else el.append(card);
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
  else if(kind==='notifications')renderNotificationTemplate(node,record.get('notifications'),realNotificationData(node,key,record));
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
 new MutationObserver(()=>schedule()).observe(document.body,{attributes:true,attributeFilter:['class']});
 new MutationObserver(records=>{
  for(const r of records){
   if(r.type==='attributes'){schedule();return;}
   if([...r.addedNodes].some(n=>n.nodeType===1&&(n.matches(selector)||n.matches('.rt-avatar-frame-layer')||n.querySelector(selector)))){schedule();return;}
  }
 }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-rt-avatar-owner','data-rt-profile-owner','data-rt-name-owner','data-rt-notification-owner','data-frame-url']});
 window.addEventListener('rt-avatar-frame-changed',refresh);window.addEventListener('rt-shop-equipped-changed',refresh);
 window.addEventListener('online',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});setInterval(()=>{if(!document.hidden)schedule();},60000);
}
window.RTCosmetics={validate,splitCode,renderPreview,overlay,decorateName,renderNotificationTemplate,refresh};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
