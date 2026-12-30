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
function cssSafe(raw,kind,fonts=new Set(),tileImages=false,tagImages=false){
 let s=String(raw||'').trim();
 if(s.length>30000)throw Error('CSS is too long.');
 // Permit only a narrowly validated Google Fonts import, never arbitrary stylesheets.
 // Ignore comments (but preserve quoted CSS strings). In particular, a
 // comment about fixed positioning or URLs must not invalidate an effect.
 if(kind==='effects')s=s.replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\/\*[\s\S]*?\*\//g,(match,quoted)=>quoted||' ');
 s=takeImports(s,fonts);
 if(kind==='effects'){
  // Fixed descendants are bounded by the effect host's paint/layout
  // containment, so they keep their original positioning semantics.
  s=s.replace(/(-?(?:\d+(?:\.\d+)?|\.\d+))((?:[dsl]?v[wh])|vmin|vmax)\b/gi,(_,n,u)=>n+({vw:'cqw',dvw:'cqw',svw:'cqw',lvw:'cqw',vh:'cqh',dvh:'cqh',svh:'cqh',lvh:'cqh',vmin:'cqmin',vmax:'cqmax'}[u.toLowerCase()]||u));
 }
 // Tag decorations may use validated HTTPS images, including GIFs, in CSS.
 // Embedded SVGs remain rebuilt from the safe allowlist. Other external resources stay blocked.
 const urlToken=/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]+))\s*\)/gi,approved=new Set();
 if(tileImages||kind==='effects'||tagImages)s=s.replace(urlToken,(full,dq,sq,bare)=>{
  const raw=dq??sq??bare??'';
  if(/^#[\w:.-]+$/.test(raw))return full;
  const image=/^data:/i.test(raw)?safeTileSvgData(raw):tagImages?tileImageUrl(raw):'';
  if(!image)return full;
  const safe='url('+JSON.stringify(image)+')';
  approved.add(safe);return safe;
 });
 const inspected=s.replace(/\/\*[\s\S]*?\*\//g,'').replace(urlToken,(full,dq,sq,bare)=>approved.has(full)||/^#[\w:.-]+$/.test(dq??sq??bare??'')?'local-svg-resource':full);
 if((kind==='effects'?/\\/.test(inspected):/[\\<]/.test(s))||/(?:url\s*\(|image\s*\(|image-set\s*\(|@import\b|@font-face\b|@namespace\b|@property\b|@document\b|expression\s*\(|javascript\s*:|:host\b|::slotted\b|::part\b)/i.test(inspected)||(kind!=='effects'&&/position\s*:\s*fixed\b/i.test(inspected)))throw Error('CSS contains an unsupported external resource, global selector or fixed positioning.');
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

function sanitizeTagIcon(value){
 const raw=String(value??'').trim();
 if(!raw)return '';
 if(/^(?:<\?xml[^?]*\?>\s*)?<svg[\s>]/i.test(raw))return safeTileSvgData('data:image/svg+xml,'+encodeURIComponent(raw));
 if(/^data:image\/svg\+xml(?:;charset=utf-8)?(?:;base64)?,/i.test(raw))return safeTileSvgData(raw);
 if(/^data:image\/png;base64,[a-z0-9+/]+={0,2}$/i.test(raw)&&raw.length<=100000)return raw;
 const https=tileImageUrl(raw);if(https)return https;
 if(Array.from(raw).length<=16&&!/[\s<>&]/u.test(raw)&&!/[a-z0-9]/i.test(raw.replace(/[0-9]\uFE0F?\u20E3/g,'')))return raw;
 throw Error('Use an emoji, a direct HTTPS image URL, a PNG file or inline SVG.');
}

function buildTemplate(row,strict=false){
 const kind=row.category,tileImages=kind==='cards'&&tileCode(row),effect=kind==='effects',tagImages=row.tag_images===true;
 let raw=String(row.style_html||''),rowCss=String(row.style_css||'');
 if(raw.length>20000)throw Error('HTML is too long.');
 // Accept older saved effects with markup and raw CSS in one field, as
 // well as separate HTML/CSS fields and explicit style tags.
 if(effect){
  const first=splitCode(raw),second=/^\s*<(?:style\b|div\b|span\b|svg\b|html\b|!doctype\b)/i.test(rowCss)?splitCode(rowCss):{style_html:'',style_css:rowCss};
  raw=[first.style_html,second.style_html].filter(Boolean).join('\n');rowCss=[first.style_css,second.style_css].filter(Boolean).join('\n');
 }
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
  if(tag==='IMG'&&kind!=='notifications'&&!tileImages&&!effect&&!tagImages){if(strict)throw Error('Image tags are supported in notifications, effects and profile tile decorations. For other frames, use the image field or inline SVG.');return;}
  const el=isSvg?document.createElementNS(svgNS,n.localName):document.createElement(tag.toLowerCase());
  if(tag==='IMG'&&(tileImages||effect||tagImages)){const url=tileImageUrl(n.getAttribute('src'));if(!url){if(strict)throw Error('Use a valid HTTPS image URL in the image src attribute.');return;}tileImageSources.set(el,url);}
  for(const a of n.attributes){
   if(a.name==='style'){el.style.cssText=cssSafe(a.value,kind,fonts,tileImages,tagImages);continue;}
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
    if((tileImages||effect||tagImages)&&['width','height'].includes(a.name)&&/^[1-9]\d{0,3}$/.test(a.value))el.setAttribute(a.name,a.value);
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
 const css=cssSafe([...styles,rowCss].join('\n'),kind,fonts,tileImages,tagImages);
 if(/font-family\s*:[^;{}]*Berkshire\s+Swash/i.test(css))fonts.add('https://fonts.googleapis.com/css2?family=Berkshire+Swash&display=swap');
 return {fragment:out,css,fonts};
}
function validate(row){
 if(row.category==='cards'&&isSplitCardFrame(row)){
  if(String(row.style_html||'').length>20000||String(row.style_css||'').length>30000)throw Error('Combined frame HTML or CSS exceeds the product code limit. Shorten the code in one of the sections.');
  const frame=readCardFrame(row);
  if(frame.invalid)throw Error('Invalid saved frame data.');
  buildTemplate({...frame.outer,category:'cards'},true);
  for(const [type,label] of [['awards','Status & awards'],['stat','Statistics']]){
   const tile=frame[type];
   try{
    if(tile.image_url&&!tileImageUrl(tile.image_url))throw Error('Use a valid HTTPS image URL.');
    buildTemplate({category:'cards',style_html:tileMarker+tile.style_html,style_css:tile.style_css},true);
   }catch(e){throw Error(label+': '+e.message);}
  }
 }else buildTemplate(row,true);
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
  if(key==='effects'){host.style.containerType='size';host.style.isolation='isolate';host.style.borderRadius='0';}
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
 if(kind==='effects')css=effectScopedCss(css);
 // Style remains inside this shadow root. Explicit stacking isolates effects
 // with z-index:-1 from the opaque page background.
 style.textContent=(kind==='nameplates'?'.rt-nameplate{display:inline-block;max-width:100%;font:inherit;color:inherit;position:relative;overflow:visible;overflow-wrap:anywhere;} h1,h2,h3,h4,h5,h6,p{margin:0;font:inherit;}':selector+'{display:block;position:absolute;inset:0;box-sizing:border-box;border-radius:inherit;overflow:'+(kind==='cards'?'visible':'hidden')+';isolation:isolate;z-index:0;}')+'\n'+(kind==='cards'||kind==='effects'?selector+'>svg{display:block;width:100%;height:100%;max-width:100%;max-height:100%;}':'')+(tile?' .rt-profile-tile-scope,.rt-profile-tile-bundle,.rt-profile-tile-group{position:absolute;inset:0;display:block;margin:0;padding:0;overflow:visible;border-radius:inherit;} .rt-profile-tile{width:100%;height:100%;} :where(.rt-profile-tile img){display:block;max-width:calc(100% + 8px);height:auto;max-height:100%;object-fit:contain;} .rt-tile-index-placeholder,.rt-profile-tile img[hidden]{display:none!important;}':'')+'\n'+css+'\n*{pointer-events:none!important;}'+(host.dataset.notificationName==='true'?' .rt-nameplate,.rt-nameplate *{color:#f18cb9!important;}':'');
 const inner=document.createElement(kind==='effects'?'div':'span');inner.className=selector.slice(1)+(tile?' rt-profile-'+host.dataset.tileType+(host.dataset.tileType==='stat'?' stat':' rank-box'):kind==='cards'?' rt-profile-card':'');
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
 }else if(kind==='effects'){
  // The fake document/body live entirely in the isolated effect layer.
  // Common full-page CSS (html, body, :root, fixed children, CSS variables)
  // works without targeting the profile page or other previews.
  const doc=document.createElement('html'),body=document.createElement('body');
  doc.className='rt-effect-document';body.className='rt-effect-body';
  body.append(inner);doc.append(body);
  const base=document.createElement('style');base.textContent=':where(.rt-effect-document,.rt-effect-body){display:block;position:absolute;inset:0;width:100%;height:100%;margin:0;padding:0;box-sizing:border-box;overflow:visible;background:transparent;}';
  root.append(base,style,doc);
  mountEffectImages(inner);
 }else root.append(style,inner);
}
function effectScopedCss(css){
 if(!css||!/:root\b/i.test(css))return css;
 try{
  const sheet=new CSSStyleSheet();sheet.replaceSync(css);
  function visit(rules){for(const rule of rules){
   if(typeof rule.selectorText==='string')rule.selectorText=rule.selectorText.replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|:root\b/gi,(m,quoted)=>quoted||'.rt-effect-document');
   if(rule.cssRules)visit(rule.cssRules);
  }}
  visit(sheet.cssRules);
  return [...sheet.cssRules].map(r=>r.cssText).join('\n');
 }catch{return css;}
}
function mountEffectImages(inner){
 for(const image of inner.querySelectorAll('img')){
  const url=tileImageSources.get(image);if(!url)continue;
  image.alt='';image.setAttribute('aria-hidden','true');image.referrerPolicy='no-referrer';image.decoding='async';image.draggable=false;image.src=url;
 }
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
 for(const c of (host.dataset.tileTheme||'').split(' ').filter(Boolean))scope.classList.add(c);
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
  .stat-grid:has([data-rt-shop-layer="profile-tile"]){overflow:visible!important;row-gap:clamp(16px,2.4vw,25px)!important;}
  body.profile-style-liquid-glass #profilePanel :is(.rank-row>.rank-box,.stat-grid>.stat):has(>[data-rt-shop-layer="profile-tile"]){overflow:visible!important;}
  .rt-cos-preview-stats:has([data-rt-shop-layer="profile-tile"]){row-gap:16px;margin-top:8px;}
  #profilePanel .rank-row:has([data-rt-shop-layer="profile-tile"]){margin-top:7px;margin-bottom:18px;}
  @media(max-width:600px){#profilePanel .rank-row:has([data-rt-shop-layer="profile-tile"]){margin-top:9px;margin-bottom:8px;}#profilePanel .stat-grid:has([data-rt-shop-layer="profile-tile"]){margin-top:4px;}}
  [data-rt-shop-layer="profile-tile"]{margin:0!important;padding:0!important;border:0!important;background:none!important;box-shadow:none!important;display:block!important;pointer-events:none!important;}
  [data-rt-frame-art="true"]#profilePanel>.profile-main,[data-rt-frame-art="true"]#profilePanel>.profile-side{position:relative;z-index:1;}
  [data-rt-shop-layer="cards"]{position:absolute!important;inset:calc(-1 * var(--rt-frame-outset,clamp(5px,1vw,10px)))!important;display:block!important;pointer-events:none!important;overflow:visible!important;contain:layout style!important;container-type:size;z-index:3!important;border-radius:inherit;--rt-frame-band:clamp(10px,min(5cqw,10cqh),28px);}
  [data-rt-shop-layer="cards"]>.rt-card-frame-image,[data-rt-shop-layer="cards"]>.rt-card-frame-code{position:absolute;inset:0;display:block;box-sizing:border-box;pointer-events:none;}
  [data-rt-shop-layer="cards"]>.rt-card-frame-image{border-style:solid;border-color:transparent;border-image-repeat:stretch;--rt-art-size:min(32cqw,50cqh,var(--rt-frame-art-limit,164px));}
  [data-rt-frame-art="true"]>[data-rt-shop-layer="cards"]{z-index:0!important;}
  [data-rt-frame-art="true"].rt-cos-preview-card>:not([data-rt-shop-layer]){position:relative;z-index:1;}
  #profilePanel[data-rt-frame-art="true"]{padding:clamp(24px,3.7vw,46px);--rt-frame-outset:clamp(7px,1.6vw,16px);--rt-frame-art-limit:clamp(108px,15vw,184px);}
  @media(max-width:600px){#profilePanel[data-rt-frame-art="true"]{--rt-frame-art-limit:clamp(92px,27vw,140px);--rt-frame-outset:clamp(5px,1.5vw,9px);}}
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
// Two independent tile templates live in the existing code columns. JSON is
// kept in inert comments, so older clients never mistake the data for markup.
const frameHtmlPrefix=tileMarker+'<!--rt-frame-v2:',frameCssPrefix='/*rt-frame-v2:';
function isSplitCardFrame(row){return String(row?.style_html||'').startsWith(frameHtmlPrefix);}
function tileCode(row){return String(row?.style_html||'').includes(tileMarker);}
const stringValue=v=>typeof v==='string'?v:'';
function normalizedTile(input={}){
 const number=(v,f,min,max)=>v===''||v==null||!Number.isFinite(Number(v))?f:Math.max(min,Math.min(max,Number(v)));
 return {style_html:stringValue(input.style_html),style_css:stringValue(input.style_css),image_url:stringValue(input.image_url).trim(),
  top:number(input.top,0,-100,100),x:number(input.x,0,-100,100),width:number(input.width,100,10,200),height:number(input.height,0,0,150),fit:input.fit==='stretch'?'stretch':'contain'};
}
const hasTile=t=>!!(t.style_html.trim()||t.style_css.trim()||t.image_url);
function readCardFrame(row){
 const html=stringValue(row?.style_html),css=stringValue(row?.style_css);
 if(isSplitCardFrame(row)){
  try{
   if(!html.endsWith('-->')||!css.startsWith(frameCssPrefix)||!css.endsWith('*/'))throw Error('Invalid frame data');
   const h=JSON.parse(html.slice(frameHtmlPrefix.length,-3)),c=JSON.parse(css.slice(frameCssPrefix.length,-2));
   if(!h||!c||typeof h!=='object'||typeof c!=='object')throw Error('Invalid frame data');
   return {outer:{style_html:stringValue(h.outer),style_css:stringValue(c.outer)},
    awards:normalizedTile({...h.awards,style_css:c.awards}),stat:normalizedTile({...h.stat,style_css:c.stat})};
  }catch{return {outer:{style_html:'',style_css:''},awards:normalizedTile(),stat:normalizedTile(),invalid:true};}
 }
 const shared=tileCode(row)?{style_html:html.replace(tileMarker,''),style_css:css}:null;
 return {outer:shared?{style_html:'',style_css:''}:{style_html:html,style_css:css},awards:normalizedTile(shared||{}),stat:normalizedTile(shared||{}),legacy:!!shared};
}
function writeCardFrame(outer,awards,stat){
 const a=normalizedTile(awards),s=normalizedTile(stat);
 outer={style_html:stringValue(outer?.style_html),style_css:stringValue(outer?.style_css)};
 if(!hasTile(a)&&!hasTile(s))return outer;
 // Only store a shared legacy template once when both sections are identical.
 // They are still decoded into independent objects in the editor.
 if(JSON.stringify(a)===JSON.stringify(s)&&!a.image_url&&a.top===0&&a.x===0&&a.width===100&&a.height===0&&a.fit==='contain'&&!outer.style_html&&!outer.style_css)return {style_html:tileMarker+a.style_html,style_css:a.style_css};
 const {style_css:aCss,...aHtml}=a,{style_css:sCss,...sHtml}=s;
 return {style_html:frameHtmlPrefix+JSON.stringify({outer:outer.style_html,awards:aHtml,stat:sHtml}).replace(/</g,'\\u003c')+'-->',
  style_css:frameCssPrefix+JSON.stringify({outer:outer.style_css,awards:aCss,stat:sCss}).replace(/\*/g,'\\u002a')+'*/'};
}
function decorateTiles(target,row,frame=readCardFrame(row)){
 const slots=target.querySelectorAll('.rank-row .rank-box,.stat-grid>.stat,.rt-cos-preview-awards,.rt-cos-preview-stats>span');
 for(const node of slots){
  const current=[...node.children].find(n=>n.dataset.rtShopLayer==='profile-tile');
  const type=node.matches('.rank-box,.rt-cos-preview-awards')?'awards':'stat',tile=frame[type];
  if(!hasTile(tile)){current?.remove();continue;}
  const peers=type==='stat'?[...node.parentElement.children].filter(n=>n.matches('.stat,.rt-cos-preview-stats>span')):[node];
  const index=Math.max(1,peers.indexOf(node)+1),count=peers.length;
  const preset=node.closest('[data-rt-preview-style]')?.dataset.rtPreviewStyle;
  const theme=preset?(preset==='default'?'':'profile-style-'+preset):[...document.body.classList].filter(c=>c.startsWith('profile-style-')).join(' ');
  const sig=JSON.stringify([tile,type,index,count,theme]);
  if(current?.dataset.rtShopSignature===sig)continue;
  current?.remove();
  const layer=makeLayer(node,'profile-tile');
  layer.dataset.rtShopSignature=sig;layer.dataset.tileType=type;layer.dataset.tileIndex=String(index);layer.dataset.tileCount=String(count);layer.dataset.tileTheme=theme;
  Object.assign(layer.style,{inset:'auto',top:tile.top+'px',left:'calc(50% + '+tile.x+'px)',width:tile.width+'%',transform:'translateX(-50%)',height:tile.height?tile.height+'px':(tile.image_url?'clamp(18px,55%,40px)':'clamp(12px,30%,22px)'),overflow:'visible',contain:'layout style',containerType:'size',zIndex:'4',borderRadius:'inherit'});
  const src=tileImageUrl(tile.image_url);
  if(src){
   const image=document.createElement('img');image.alt='';image.setAttribute('aria-hidden','true');image.referrerPolicy='no-referrer';image.decoding='async';image.draggable=false;
   Object.assign(image.style,{position:'absolute',inset:'0',width:'100%',height:'100%',objectFit:tile.fit==='stretch'?'fill':'contain',pointerEvents:'none',display:'block',border:'0',borderRadius:'0',margin:'0',padding:'0',boxShadow:'none',maxWidth:'none',maxHeight:'none'});
   image.addEventListener('error',()=>{image.hidden=true;image.style.display='none';layer.dispatchEvent(new CustomEvent('rt-cosmetic-image-error',{bubbles:true,detail:{url:src}}));},{once:true});
   layer.append(image);image.src=src;
  }
  if(tile.style_html||tile.style_css){
   const code=document.createElement('span');Object.assign(code.dataset,{tileType:type,tileIndex:String(index),tileCount:String(count),tileTheme:theme});
   Object.assign(code.style,{position:'absolute',inset:'0',display:'block',overflow:'visible',borderRadius:'inherit',pointerEvents:'none'});
   layer.append(code);renderCode(code,{category:'cards',style_html:tileMarker+tile.style_html,style_css:tile.style_css},'cards');
  }
 }
}
function overlay(target,row,kind){
 if(!target)return;
 const existing=[...target.children].find(n=>n.dataset.rtShopLayer===kind);
 const asset=validUrl(row?.asset_url),frame=kind==='cards'?readCardFrame(row):null;
 if(frame)decorateTiles(target,row,frame);
 const outer=frame?frame.outer:row,coded=!!(outer?.style_html||outer?.style_css);
 const tiles=frame&&(hasTile(frame.awards)||hasTile(frame.stat));
 if(!row||(!coded&&(kind!=='cards'||(!asset&&!tiles)))){
  existing?.remove();if(kind==='cards'){delete target.dataset.rtFramed;delete target.dataset.rtFrameArt;}return;
 }
 const sig=JSON.stringify([row.id||row.product_id,asset,outer?.style_html,outer?.style_css]);
 if(existing?.dataset.rtShopSignature===sig)return;
 const host=makeLayer(target,kind);host.dataset.rtShopSignature=sig;
 if(kind==='cards'){
  frameStyles();target.dataset.rtFramed='true';drawCardFrame(host,outer,asset,coded);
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

// A notification cosmetic is a decorative background, not a replacement row.
 // Real text, thumbnail, timestamp, avatar frame, unread and delete controls
 // retain their original layout and accessibility on every page.
const notificationHosts=new WeakMap();
let notificationStyleReady=false;
function notificationStyle(){
 if(notificationStyleReady)return;notificationStyleReady=true;
 const style=document.createElement('style');
 style.textContent=`
 .rt-shop-notification-custom{position:relative!important;isolation:isolate;border-radius:0!important;}
 .rt-shop-notification-custom>[data-rt-notification-host]{position:absolute!important;inset:0!important;display:block!important;pointer-events:none!important;overflow:hidden!important;contain:layout paint style!important;z-index:-1!important;border-radius:0!important;margin:0!important;padding:0!important;width:100%!important;height:100%!important;}
 `;
 document.head.append(style);
}
function removeNotificationTemplate(target){
 const old=notificationHosts.get(target);old?.host?.remove();notificationHosts.delete(target);
 target.classList.remove('rt-shop-notification-custom');
}
function notificationBackdrop(tpl){
 const found=tpl.fragment.querySelector('.rt-notif-card,[data-rt-slot="notification"],[data-slot="notification"],article,.notification-card')||
  (tpl.fragment.querySelector('time,img,[data-slot="name"],[data-rt-slot="name"]')?[...tpl.fragment.children].find(n=>n.matches('div,section,article')):null);
 const card=found||document.createElement('div');card.classList.add('rt-notif-card');
 if(!found)card.append(tpl.fragment);
 // Only retain decorative markup (particles, SVG, pseudo-elements, etc.).
 // Template sample identity and message must not duplicate the real row.
 const sample='.rt-notif-avatar-frame,.rt-notif-content,.rt-notif-author,.rt-notif-meta,.rt-notif-heading,.notification-author,.notification-name,.notification-message,.notification-text,.notification-time,.rt-notification-comment,[data-slot="avatar"],[data-rt-slot="avatar"],[data-slot="frame"],[data-rt-slot="frame"],[data-slot="name"],[data-rt-slot="name"],[data-slot="message"],[data-rt-slot="message"],[data-slot="content"],[data-rt-slot="content"],[data-slot="time"],[data-rt-slot="time"],img,time';
 for(const n of card.querySelectorAll(sample))n.remove();
 const walker=document.createTreeWalker(card,NodeFilter.SHOW_TEXT);let text;
 while(text=walker.nextNode())if(text.textContent.trim()&&!text.parentElement?.closest('svg,[aria-hidden="true"],[data-slot="decoration"],[data-rt-slot="decoration"]'))text.textContent='';
 return card;
}
function renderNotificationTemplate(target,row){
 if(!target)return;
 if(!row||(!row.style_html&&!row.style_css)){removeNotificationTemplate(target);return;}
 const signature=JSON.stringify([row.id||row.product_id,row.style_html,row.style_css]);
 const old=notificationHosts.get(target);if(old?.signature===signature&&old.host.parentElement===target)return;
 const tpl=safeTemplate({...row,category:'notifications'});for(const font of tpl.fonts)loadFont(font);
 const card=notificationBackdrop(tpl);
 removeNotificationTemplate(target);notificationStyle();
 target.classList.add('rt-shop-notification-custom');
 const host=document.createElement('span');host.dataset.rtNotificationHost='true';host.inert=true;host.setAttribute('aria-hidden','true');
 target.append(host);const root=host.attachShadow({mode:'open'}),style=document.createElement('style');
 let css=tpl.css;if(css&&!css.includes('{'))css='.rt-notification{'+css+'}';
 // Preserve product backgrounds, outlines, CSS animations, and SVG art,
 // but do not allow cosmetic layout rules to resize/round a notification.
 style.textContent='.rt-notification{background:#13251e;color:#eef5f1;font:inherit;} .rt-notif-card{background:transparent;isolation:isolate;} .rt-notification *, .rt-notification *::before,.rt-notification *::after{box-sizing:border-box;}\n'+css+'\n*{pointer-events:none!important;}';
 const inner=document.createElement('div');inner.className='rt-notification';inner.append(card);
 const fit={position:'absolute',inset:'0',width:'100%',height:'100%','min-width':'0','min-height':'0','max-width':'none','max-height':'none',margin:'0',padding:'0','box-sizing':'border-box','border-radius':'0',overflow:'hidden',display:'block',transform:'none'};
 for(const el of [inner,card])for(const [key,value] of Object.entries(fit))el.style.setProperty(key,value,'important');
 root.append(style,inner);
 notificationHosts.set(target,{host,signature});
}
function previewNotification(el,parts,profile,name,handle){
 const rows=new Map((parts||[]).map(r=>[r.category,r]));
 const list=document.createElement('div');list.className='rt-notif-preview-list';
 const row=document.createElement('div');row.className='rt-notif-row';
 const button=document.createElement('div');button.className='rt-notif-item';
 const icon=document.createElement('span');icon.className='rt-notif-item-icon';
 const src=validUrl(profile?.avatarUrl)||(/^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(profile?.avatarUrl||'')?profile.avatarUrl:'');
 if(src){const img=document.createElement('img');img.className='rt-notice-picture';img.src=src;img.alt='';img.referrerPolicy='no-referrer';icon.append(img);}else{const fallback=document.createElement('span');fallback.className='rt-notif-preview-fallback';fallback.textContent=name.slice(0,1).toUpperCase();icon.append(fallback);}
 avatar(icon,rows.get('avatars'),'square');
 const content=document.createElement('span');content.className='rt-notif-item-body';
 const message=document.createElement('p');message.className='rt-notif-item-text';
 const author=document.createElement('span');author.className='rt-notification-name';author.textContent=handle||name;decorateName(author,rows.get('nameplates'));
 message.append(author,document.createTextNode(' followed you.'));
 const time=document.createElement('span');time.className='rt-notif-item-time';time.textContent='Just now';content.append(message,time);
 button.append(icon,content);row.append(button);
 if(typeof window.RT?.notificationDeleteButton==='function'){
  const sample=RT.notificationDeleteButton(()=>{});sample.inert=true;sample.setAttribute('aria-hidden','true');sample.tabIndex=-1;row.append(sample);
 }
 list.append(row);el.append(list);renderNotificationTemplate(button,rows.get('notifications'));
}
const previewCardSymbols={
 Rose:null,
 Star:['59 205 881 588','M677 205 622 384H940L632 547 503 760 416 613 59 793 335 538 217 384H458Z M601 310 474 423H302L391 537 269 652 432 572 499 685 595 524 788 423H562Z'],
 Wings:['116.276 155 727.4 667','M470 289A195 215 0 0 0 292 405A188 205 0 0 1 470 300Z M490 289A195 215 0 0 1 668 405A188 205 0 0 0 490 300Z M470 681A195 195 0 0 1 325 612A190 185 0 0 0 470 670Z M490 681A195 195 0 0 0 635 612A190 185 0 0 1 490 670Z M480 155Q483 210 510 218Q483 226 481 260L484 395Q487 425 552 432Q488 438 485 480L483 732Q485 752 510 760Q485 768 480 822Q475 768 450 760Q475 752 477 732L475 480Q472 438 408 432Q473 425 476 395L479 260Q477 226 450 218Q477 210 480 155Z M450 582C425 510 210 440 118 218C105 310 165 405 315 472C385 505 428 538 450 582Z M328 480C225 445 152 395 120 342C138 425 215 478 328 480Z M358 502C275 492 198 475 158 455C192 508 265 535 358 502Z M385 524C320 528 262 532 222 528C258 562 318 568 385 524Z M412 545C365 558 325 572 295 576C332 595 378 588 412 545Z M434 564C405 582 382 602 362 612C395 616 425 598 434 564Z M510 582C535 510 750 440 842 218C855 310 795 405 645 472C575 505 532 538 510 582Z M632 480C735 445 808 395 840 342C822 425 745 478 632 480Z M602 502C685 492 762 475 802 455C768 508 695 535 602 502Z M575 524C640 528 698 532 738 528C702 562 642 568 575 524Z M548 545C595 558 635 572 665 576C628 595 582 588 548 545Z M526 564C555 582 578 602 598 612C565 616 535 598 526 564Z'],
 Heart:['0 0 12 12','M3.5 2.5h2v1h1v-1h2v1h1v1h1v2h-1v1h-1v1h-1v1h-1v1h-1v-1h-1v-1h-1v-1h-1v-1h-1v-2h1v-1h1Z M3.5 3.5v1h-1v2h1v1h1v1h1v1h1v-1h1v-1h1v-1h1v-2h-1v-1h-2v1h-1v-1Z'],
 Flame:['0 0 16 16','M9.32 15.653a.812.812 0 0 1-.086-.855c.176-.342.245-.733.2-1.118a2.106 2.106 0 0 0-.267-.779 2.027 2.027 0 0 0-.541-.606 3.96 3.96 0 0 1-1.481-2.282c-1.708 2.239-1.053 3.51-.235 4.63a.748.748 0 0 1-.014.901.87.87 0 0 1-.394.283.838.838 0 0 1-.478.023c-1.105-.27-2.145-.784-2.85-1.603a4.686 4.686 0 0 1-.906-1.555 4.811 4.811 0 0 1-.263-1.797s-.133-2.463 2.837-4.876c0 0 3.51-2.978 2.292-5.18a.621.621 0 0 1 .112-.653.558.558 0 0 1 .623-.147l.146.058a7.63 7.63 0 0 1 2.96 3.5c.58 1.413.576 3.06.184 4.527.325-.292.596-.641.801-1.033l.029-.064c.198-.477.821-.325 1.055-.013.086.137 2.292 3.343 1.107 6.048a5.516 5.516 0 0 1-1.84 2.027 6.127 6.127 0 0 1-2.138.893.834.834 0 0 1-.472-.038.867.867 0 0 1-.381-.29zM7.554 7.892a.422.422 0 0 1 .55.146c.04.059.066.126.075.198l.045.349c.02.511.014 1.045.213 1.536.206.504.526.95.932 1.298a3.06 3.06 0 0 1 1.16 1.422c.22.564.25 1.19.084 1.773a4.123 4.123 0 0 0 1.39-.757l.103-.084c.336-.277.613-.623.813-1.017.201-.393.322-.825.354-1.269.065-1.025-.284-2.054-.827-2.972-.248.36-.59.639-.985.804-.247.105-.509.17-.776.19a.792.792 0 0 1-.439-.1.832.832 0 0 1-.321-.328.825.825 0 0 1-.035-.729c.412-.972.54-2.05.365-3.097a5.874 5.874 0 0 0-1.642-3.16c-.156 2.205-2.417 4.258-2.881 4.7a3.537 3.537 0 0 1-.224.194c-2.426 1.965-2.26 3.755-2.26 3.834a3.678 3.678 0 0 0 .459 2.043c.365.645.89 1.177 1.52 1.54C4.5 12.808 4.5 10.89 7.183 8.14l.372-.25z'],
 Cat:['0 0 236.62 236.62','M197.023 225.545c-1.145-9.533-11.68-10.614-17.805-9.958c-6.521-24.554 16.225-61.151 17.563-69.82c1.438-9.312-6.658-63.5-7.513-90.938C188.389 26.662 147.48-4.433 140.65.524c-6.768 7.484 9.748 17.585 1.054 26.245c-8.398 8.367-10.588 13.99-16.824 23.46c-15.976 24.255 27.318 24.558 27.318 24.558s-33.882 25.112-41.421 37.768c-6.943 11.656-9.854 24.696-18.232 35.688c-19.094 25.051-14.791 68.729-14.791 68.729s-36.17-11.839-16.264-53.133C76.643 132.406 84.107 86.02 50.016 97.95c-13.189 4.616 2.949 14.325 5.734 17.435c9.318 10.4 1.441 27.896-4.174 38.012c-15.037 27.091-20.496 55.475 11.154 72.978c14.063 7.776 33.055 9.7 52.17 9.982l48.64.14C179.564 237.294 197.689 234.298 197.023 225.545Z'],
 Flower:['200 200 624 624','M512 471.893c-65.77-40.107-98.667-120.32-65.77-180.48C479.104 251.307 512 231.253 512 211.2c0 20.053 32.896 40.107 65.77 80.213 32.897 60.16 0 140.373-65.77 180.48Z'],
 None:null
};

const PREVIEW_ROSE_MASK="url(\"data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20viewBox%3D%220%200%20100%20100%22%20fill%3D%22%23000%22%20fill-rule%3D%22evenodd%22%3E%3Cpath%20d%3D%22M93.6%2070.3Q93.8%2064.1%2092.4%2063.7Q91.0%2063.3%2087.9%2064.8Q84.8%2066.4%2080.7%2066.6Q76.6%2066.8%2070.7%2065.2Q64.8%2063.7%2063.1%2067.4Q61.3%2071.1%2063.7%2073.4Q66.0%2075.8%2066.6%2080.1Q67.2%2084.4%2064.8%2089.1Q62.5%2093.8%2067.6%2094.3Q72.7%2094.9%2080.9%2092.0Q89.1%2089.1%2091.2%2082.8Q93.4%2076.6%2093.6%2070.3ZM16.6%2050.4Q12.1%2052.7%2010.0%2056.8Q7.8%2060.9%207.6%2064.8Q7.4%2068.8%2010.2%2080.1Q12.9%2091.4%2029.5%2093.4Q46.1%2095.3%2052.1%2092.4Q58.2%2089.5%2060.0%2085.7Q61.7%2082.0%2061.5%2078.1Q61.3%2074.2%2053.5%2074.6Q45.7%2075.0%2042.0%2074.0Q38.3%2073.0%2032.6%2068.8Q27.0%2064.5%2024.0%2056.2Q21.1%2048.0%2016.6%2050.4ZM45.7%2035.4Q45.3%2034.8%2043.8%2035.7Q42.2%2036.7%2041.6%2038.3Q41.0%2039.8%2041.2%2041.2Q41.4%2042.6%2042.6%2044.3Q43.8%2046.1%2045.1%2046.7Q46.5%2047.3%2047.7%2047.3Q48.8%2047.3%2051.0%2045.9Q53.1%2044.5%2053.7%2043.4Q54.3%2042.2%2054.3%2040.4Q54.3%2038.7%2053.3%2037.3Q52.3%2035.9%2051.6%2035.9Q50.8%2035.9%2051.2%2037.7Q51.6%2039.5%2051.4%2040.2Q51.2%2041.0%2050.6%2041.4Q50.0%2041.8%2048.4%2041.8Q46.9%2041.8%2045.9%2040.8Q44.9%2039.8%2045.5%2037.9Q46.1%2035.9%2045.7%2035.4ZM44.9%2028.5Q41.0%2027.3%2037.3%2028.9Q33.6%2030.5%2030.9%2033.4Q28.1%2036.3%2027.1%2039.1Q26.2%2041.8%2026.4%2046.7Q26.6%2051.6%2030.7%2058.4Q34.8%2065.2%2038.5%2067.2Q42.2%2069.1%2046.3%2069.3Q50.4%2069.5%2053.3%2067.8Q56.2%2066.0%2056.2%2063.3Q56.2%2060.5%2050.6%2058.4Q44.9%2056.2%2042.2%2053.5Q39.5%2050.8%2037.5%2046.7Q35.5%2042.6%2035.7%2039.6Q35.9%2036.7%2037.5%2034.8Q39.1%2032.8%2043.9%2031.2Q48.8%2029.7%2044.9%2028.5ZM17.8%2029.3Q17.6%2026.6%2015.4%2026.6Q13.3%2026.6%2011.1%2027.3Q9.0%2028.1%204.5%2031.2Q0.0%2034.4%201.0%2039.3Q2.0%2044.1%203.1%2046.3Q4.3%2048.4%205.7%2049.4Q7.0%2050.4%2010.0%2048.6Q12.9%2046.9%2015.4%2046.3Q18.0%2045.7%2018.9%2041.4Q19.9%2037.1%2018.9%2034.6Q18.0%2032.0%2017.8%2029.3ZM61.3%2027.0Q57.8%2026.2%2056.2%2027.0Q54.7%2027.7%2054.5%2028.9Q54.3%2030.1%2056.8%2033.2Q59.4%2036.3%2059.8%2039.1Q60.2%2041.8%2057.4%2045.7Q54.7%2049.6%2052.3%2050.6Q50.0%2051.6%2052.3%2053.3Q54.7%2055.1%2057.6%2055.3Q60.5%2055.5%2062.9%2054.3Q65.2%2053.1%2066.8%2051.4Q68.4%2049.6%2069.3%2047.1Q70.3%2044.5%2070.3%2041.2Q70.3%2037.9%2069.1%2034.6Q68.0%2031.2%2066.4%2029.5Q64.8%2027.7%2061.3%2027.0ZM77.9%2021.3Q75.0%2021.1%2074.2%2021.3Q73.4%2021.5%2073.0%2024.8Q72.7%2028.1%2074.6%2032.0Q76.6%2035.9%2076.6%2040.6Q76.6%2045.3%2075.0%2049.6Q73.4%2053.9%2070.7%2056.4Q68.0%2059.0%2072.3%2060.4Q76.6%2061.7%2080.3%2061.7Q84.0%2061.7%2086.3%2060.9Q88.7%2060.2%2091.8%2057.4Q94.9%2054.7%2097.3%2048.4Q99.6%2042.2%2096.5%2036.3Q93.4%2030.5%2090.8%2027.7Q88.3%2025.0%2084.6%2023.2Q80.9%2021.5%2077.9%2021.3ZM68.8%2022.9Q68.8%2019.5%2066.8%2016.2Q64.8%2012.9%2061.7%2010.4Q58.6%207.8%2054.3%206.2Q50.0%204.7%2046.1%204.7Q42.2%204.7%2038.3%206.4Q34.4%208.2%2030.9%2011.7Q27.3%2015.2%2025.6%2018.8Q23.8%2022.3%2023.6%2026.2Q23.4%2030.1%2024.2%2031.4Q25.0%2032.8%2030.5%2028.5Q35.9%2024.2%2046.1%2022.7Q56.2%2021.1%2060.0%2021.7Q63.7%2022.3%2066.2%2024.2Q68.8%2026.2%2068.8%2022.9Z%22/%3E%3C/svg%3E\")";
function previewGlassFluidSvg(strength = 0.72) {
  const op1 = (0.12 + strength * 0.24).toFixed(2);
  const op2 = (0.06 + strength * 0.16).toFixed(2);
  const op3 = (0.08 + strength * 0.18).toFixed(2);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 420" preserveAspectRatio="none"><defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fff" stop-opacity="${op1}"/><stop offset="45%" stop-color="#fff" stop-opacity="0"/><stop offset="100%" stop-color="#fff" stop-opacity="${op2}"/></linearGradient><linearGradient id="g2" x1="1" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fff" stop-opacity="${op3}"/><stop offset="55%" stop-color="#fff" stop-opacity="0"/></linearGradient><filter id="b" filterUnits="userSpaceOnUse" x="-80" y="-80" width="1360" height="580"><feGaussianBlur stdDeviation="14"/></filter></defs><path d="M-40,30 C220,-10 380,140 640,70 C860,10 980,110 1240,40 L1240,-30 L-40,-30 Z" fill="url(#g1)" filter="url(#b)"/><path d="M560,440 C680,290 860,260 1020,160 C1100,110 1160,120 1240,90 L1240,440 Z" fill="url(#g2)" filter="url(#b)"/><path d="M720,10 C820,95 760,200 910,270 C1020,320 1120,250 1220,310" fill="none" stroke="#fff" stroke-opacity="${op2}" stroke-width="18" filter="url(#b)"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function previewPalette(colors){
  const rgb=colors.map(previewRGB);
  const lum=c=>c.reduce((s,n,i)=>s+[.2126,.7152,.0722][i]*(n<=10?n/3294.6:((n/255+.055)/1.055)**2.4),0);
  const levels=rgb.map(lum);
  const low=Math.min(...levels),high=Math.max(...levels);
  const dark=(low+.05)/.05>=1.05/(high+.05);
  function tone(amount){
    for(let i=amount;i>0;i-=.02){
      const c=rgb[0].map(v=>Math.round((dark?0:255)*(1-i)+i*v));
      if((dark?(low+.05)/(lum(c)+.05):(lum(c)+.05)/(high+.05))>=4.5)return 'rgb('+c.join(',')+')';
    }
    return dark?'black':'white';
  }
  return {ink:tone(.15),tone:tone(.38),veil:dark?'#ffffffba':'#000000aa',mixed:low<.18&&high>.18};
}

function previewColorFill(colors, dir) {
  const valid = Array.isArray(colors) ? colors.filter(c => /^#[0-9a-f]{6}$/i.test(c)) : [];
  if (!valid.length) return '';
  if (valid.length === 1) return valid[0];
  const d = /^(radial|-?\d{1,3}deg)$/.test(dir) ? dir : '135deg';
  return d === 'radial'
    ? `radial-gradient(circle at 50% 45%, ${valid.join(', ')})`
    : `linear-gradient(${d}, ${valid.join(', ')})`;
}

// Same user-selected HEX colors, rendered with alpha only while Liquid Glass is active.
function previewGlassFill(colors, dir, alpha = .72) {
  const valid = Array.isArray(colors) ? colors.filter(c => /^#[0-9a-f]{6}$/i.test(c)) : [];
  if (!valid.length) return '';
  const a = Math.max(.10, Math.min(.94, Number(alpha) || .72));
  const rgba = valid.map(hex => {
    const value = hex.slice(1);
    const r = parseInt(value.slice(0, 2), 16);
    const g = parseInt(value.slice(2, 4), 16);
    const b = parseInt(value.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
  });
  if (rgba.length === 1) return `linear-gradient(${rgba[0]}, ${rgba[0]})`;
  const d = /^(radial|-?\d{1,3}deg)$/.test(dir) ? dir : '135deg';
  return d === 'radial'
    ? `radial-gradient(circle at 50% 45%, ${rgba.join(', ')})`
    : `linear-gradient(${d}, ${rgba.join(', ')})`;
}

// Read the viewer's saved appearance, never apply it to the shop document.
const previewThemes={
 emerald:{fill:'linear-gradient(135deg,rgba(16,40,31,.9),rgba(11,22,18,.94) 65%,rgba(35,14,26,.42))',base:'#1f5a44',border:'rgba(247,214,230,.12)',glass:['16,40,31','11,22,18','35,14,26']},
 rosewood:{fill:'linear-gradient(135deg,rgba(57,20,42,.94),rgba(17,22,19,.94) 64%,rgba(53,16,39,.62))',base:'#7a1c46',border:'rgba(255,93,168,.32)',glass:['57,20,42','17,22,19','53,16,39']},
 moonlit:{fill:'linear-gradient(135deg,rgba(26,35,48,.94),rgba(12,21,19,.94) 64%,rgba(42,23,48,.62))',base:'#3b5272',border:'rgba(180,164,255,.28)',glass:['26,35,48','12,21,19','42,23,48']}
};
const previewRGB=hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16));
const previewColors=value=>Array.isArray(value)?value.filter(c=>typeof c==='string'&&/^#[a-f0-9]{6}$/i.test(c)).slice(0,3):[];
const previewRange=(value,fallback,min=0,max=100)=>Number.isFinite(Number(value??fallback))?Math.max(min,Math.min(max,Number(value??fallback))):fallback;
function previewAppearance(profile){
 const raw=profile?.customization,custom=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
 const theme=Object.hasOwn(previewThemes,profile?.theme)?previewThemes[profile.theme]:previewThemes.emerald;
 const colors=previewColors(custom.cardColors),bgColors=previewColors(custom.bgColors);
 const preset=['liquid-glass','chrome','no-containers'].includes(custom.profileStyle)?custom.profileStyle:'default';
 const strength=previewRange(custom.effectIntensity,72)/100;
 const light=colors.length>0&&colors.filter(hex=>previewRGB(hex).map(n=>n/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,n,i)=>s+[.2126,.7152,.0722][i]*n,0)>.42).length>colors.length/2;
 const fill=previewColorFill(colors,custom.gradientDir||'135deg');
 const palette=colors.length?previewPalette(colors):{ink:'#fff7fa',tone:'#e9e2e8',mixed:false,veil:''};
 const img=validUrl(custom.bgImageUrl)||(/^data:image\/(?:jpeg|png|gif|webp);base64,[a-z0-9+/=]+$/i.test(custom.bgImageUrl||'')?custom.bgImageUrl:'');
 return {custom,theme,colors,preset,strength,light,fill,palette,base:colors[0]||theme.base,bgFill:previewColorFill(bgColors,custom.bgDir||'135deg'),bgImage:img};
}
function previewSymbolMask(name){
 if(name==='None')return '';
 if(!Object.hasOwn(previewCardSymbols,name)||name==='Rose')return PREVIEW_ROSE_MASK;
 const item=previewCardSymbols[name];if(!item)return '';
 const path='<path fill-rule="evenodd" d="'+item[1]+'"/>';
 const body=name==='Flower'?Array.from({length:6},(_,i)=>'<g transform="rotate('+i*60+' 512 512)">'+path+'</g>').join('')+'<circle cx="512" cy="512" r="47"/>':path;
 return 'url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+item[0]+'">'+body+'</svg>')+'")';
}
function paintPreviewBackground(stage,background,appearance){
 if(!appearance)return;
 if(appearance.bgFill)stage.style.background=appearance.bgFill;
 if(!appearance.bgImage)return;
 const image=document.createElement('span');image.className='rt-cos-preview-bg-image';
 image.style.backgroundImage='url('+JSON.stringify(appearance.bgImage)+')';
 image.style.filter='brightness('+previewRange(appearance.custom.bgBrightness,100,0,200)+'%)';
 image.style.opacity=String(previewRange(appearance.custom.bgOpacity,100)/100);
 const dim=document.createElement('span');dim.className='rt-cos-preview-bg-dim';dim.style.opacity=String(previewRange(appearance.custom.bgDim,55)/100);
 background.append(image,dim);
}
function paintPreviewCard(card,appearance){
 if(!appearance)return;
 const {theme,preset,colors,fill,light,strength,palette,base,custom}=appearance;
 card.dataset.rtPreviewStyle=preset;card.classList.toggle('rt-preview-light',light&&preset!=='no-containers');
 const st=card.style;
 st.setProperty('--rt-preview-fill',fill||theme.fill);
 st.setProperty('--rt-preview-border',theme.border);st.setProperty('--rt-preview-base',base);
 st.setProperty('--rt-preview-ink',light&&preset!=='no-containers'?'#0e1814':'#fff7fa');
 st.setProperty('--rt-preview-tone',light&&preset!=='no-containers'?'rgba(14,24,20,.72)':'rgba(255,240,246,.84)');
 if(preset==='liquid-glass'){
  const alpha=Math.max(.14,.34-strength*.18),t=theme.glass;
  const glass=fill?previewGlassFill(colors,custom.gradientDir||'135deg',alpha):'linear-gradient(135deg,rgba('+t[0]+','+alpha+'),rgba('+t[1]+','+alpha+') 64%,rgba('+t[2]+','+Math.max(.22,alpha*.66)+'))';
  st.setProperty('--rt-preview-glass-fill',glass);
  st.setProperty('--rt-preview-fluid',previewGlassFluidSvg(strength));
  st.setProperty('--rt-preview-glass-reflection',String(.30+strength*.70));
  st.setProperty('--rt-preview-glass-blur',(0.5+strength*1.3).toFixed(2)+'px');
  st.setProperty('--rt-preview-glass-saturation',(128+strength*45)+'%');
  st.setProperty('--rt-preview-ink',light?'#101414':'#fff7fa');
  st.setProperty('--rt-preview-tone',light?'rgba(16,20,20,.74)':'rgba(255,240,246,.84)');
 }else if(preset==='chrome'){
  const pig=colors.length?colors:[base],mid=previewRGB(pig[Math.floor(pig.length/2)]),floor=Math.min(...mid),span=Math.max(...mid)-floor;
  const tint=mid.map(c=>Math.round(144+110*(c-floor)/Math.max(span,32)));
  st.setProperty('--rt-preview-chrome-tint',tint.join(' '));
  st.setProperty('--rt-preview-chrome-opacity',String(.36+strength*.64));
  st.setProperty('--rt-preview-shine','rgb('+tint.join(' ')+' / '+(.5*strength)+')');
  st.setProperty('--rt-preview-shade','rgb(0 0 0 / '+(.42*strength)+')');
  st.setProperty('--rt-preview-fill',fill?(palette.mixed?'linear-gradient('+palette.veil+','+palette.veil+'),'+(colors.length===1?'linear-gradient('+colors[0]+','+colors[0]+')':fill):fill):base);
  st.setProperty('--rt-preview-ink',palette.ink);st.setProperty('--rt-preview-tone',palette.tone);
  requestAnimationFrame(()=>{if(card.isConnected)previewChromePlates(card,tint);});
 }
 const mask=previewSymbolMask(custom.symbol);
 if(mask&&preset!=='no-containers'){
  const symbol=document.createElement('span');symbol.className='rt-cos-preview-symbol';symbol.setAttribute('aria-hidden','true');symbol.style.maskImage=mask;card.prepend(symbol);
 }
}
// Same reflected rim math as the profile's chrome plates, at miniature scale.
const chromePreviewCache=new WeakMap(),chromePreviewInfo=new WeakMap();
const chromePreviewCanvas=document.createElement('canvas'),chromePreviewCtx=chromePreviewCanvas.getContext('2d');
const chromePreviewClamp=x=>Math.min(1,Math.max(0,x)),chromePreviewBell=(x,w)=>Math.exp(-((x/w)**2));
function drawPreviewChrome(el,depth,tint){
 if(!el.isConnected||!chromePreviewCtx)return;
 const w=el.offsetWidth,h=el.offsetHeight;if(!w||!h)return;
 const css=getComputedStyle(el),radii=['TopLeft','TopRight','BottomLeft','BottomRight'].map(c=>Math.min(w/2,h/2,parseFloat(css['border'+c+'Radius'])||0));
 const scale=Math.min(2,Math.max(1.5,devicePixelRatio)),key=[w,h,depth,scale,...radii,...tint].join('/');
 if(chromePreviewCache.get(el)===key)return;chromePreviewCache.set(el,key);
 const W=chromePreviewCanvas.width=Math.round(w*scale),H=chromePreviewCanvas.height=Math.round(h*scale);
 const image=chromePreviewCtx.createImageData(W,H),pixels=image.data,margin=Math.ceil((Math.max(depth,...radii)+1)*scale);
 for(let j=0;j<H;j++){const y=(j+.5)/scale,dy=Math.min(y,h-y);
  for(let i=0;i<W;i++){
   if(dy>depth+1&&i===margin&&W>2*margin)i=W-margin;
   const x=(i+.5)/scale,dx=Math.min(x,w-x),r=radii[(y>h/2?2:0)+(x>w/2?1:0)],a=Math.max(0,r-dx),b=Math.max(0,r-dy),len=Math.sqrt(a*a+b*b),d=len?r-len:Math.min(dx,dy);
   if(d<0||d>depth)continue;
   const nx=(x<w/2?-1:1)*(len?a/len:dx<dy?1:0),ny=(y<h/2?-1:1)*(len?b/len:dx<dy?0:1),z=d/depth,u=x/w,v=y/h;
   const sweep=.53+.31*Math.cos(u*6.4+v*2.7+.9)+.14*Math.sin(u*11-v*6)+.72*chromePreviewBell(u-.86,.17)*(1-v)+.55*chromePreviewBell(u-.69,.15)*v,top=chromePreviewClamp(.53-.46*ny+.18*nx);
   const light=.28+.13*top+.19*sweep+.18*chromePreviewBell(z-.64,.12)*v+.12*Math.abs(nx)*chromePreviewBell(z-.51,.21)+(.22+.16*top)*chromePreviewBell(z-.12,.098)-.14*chromePreviewBell(z-.27,.1)+(.17+.16*top)*chromePreviewBell(z-.47,.23)+(.18+.41*top)*chromePreviewBell(z-.62,.108)-.24*chromePreviewBell(z-.84,.13)+.11*chromePreviewBell(z-.96,.055);
   const k=(j*W+i)*4,bright=light>.55,peak=chromePreviewClamp((light-1.09)*3.2);
   for(let c=0;c<3;c++)pixels[k+c]=bright?tint[c]+(255-tint[c])*peak:0;
   pixels[k+3]=255*chromePreviewClamp(bright?(light-.55)*1.26:(.55-light)*1.1)*chromePreviewClamp((1-z)*12)*chromePreviewClamp(d*scale);
  }
 }
 chromePreviewCtx.putImageData(image,0,0);el.style.setProperty('--rt-preview-relief','url('+chromePreviewCanvas.toDataURL()+')');
}
const chromePreviewResize=typeof ResizeObserver==='function'?new ResizeObserver(entries=>{for(const entry of entries){const el=entry.target,info=chromePreviewInfo.get(el);if(!el.isConnected){chromePreviewResize.unobserve(el);continue;}if(info)drawPreviewChrome(el,info.depth,info.tint);}}):null;
function previewChromePlates(card,tint){
 for(const [el,depth] of [[card,8],...[...card.querySelectorAll('.rt-cos-preview-awards,.rt-cos-preview-stats>span,.rt-cos-face.square')].map(el=>[el,4])]){
  chromePreviewInfo.set(el,{depth,tint});drawPreviewChrome(el,depth,tint);chromePreviewResize?.observe(el);
 }
}

function renderPreview(el,parts,profile,context){
 for(const old of el.querySelectorAll('.rt-cos-preview-card[data-rt-preview-style="chrome"],.rt-cos-preview-card[data-rt-preview-style="chrome"] .rt-cos-preview-awards,.rt-cos-preview-card[data-rt-preview-style="chrome"] .rt-cos-preview-stats>span,.rt-cos-preview-card[data-rt-preview-style="chrome"] .rt-cos-face.square'))chromePreviewResize?.unobserve(old);
 el.replaceChildren();
 const appearance=profile?previewAppearance(profile):null;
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
 if(context==='notifications'){previewNotification(el,parts,profile,name,handle);return;}
 if(context==='effect-only'){const stage=document.createElement('div');stage.className='rt-cos-effect-sample';const bg=document.createElement('span');bg.className='rt-cos-profile-bg';stage.append(bg);paintPreviewBackground(stage,bg,appearance);el.append(stage);overlay(stage,rows.get('effects'),'effects');return;}
 const card=document.createElement('div');card.className='rt-cos-preview-card';
 const head=document.createElement('div');head.className='rt-cos-person';
 head.append(face(context==='post'?'round':'square'),identity());card.append(head);
 if(context==='post'){const note=document.createElement('div');note.className='rt-cos-preview-note';note.textContent='Sample post';card.append(note);}
 else{if(context==='profile-card'||context==='frame-only'){const awards=document.createElement('div');awards.className='rt-cos-preview-awards';awards.textContent='Creator · Awards';card.append(awards);const stats=document.createElement('div');stats.className='rt-cos-preview-stats';for(const [key,label] of [['followers','Followers'],['characters','Characters'],['chats','Chats'],['messages','Messages']]){const n=document.createElement('span');if(el.classList.contains('rt-cos-hover')){const value=document.createElement('strong');value.textContent=String(profile?.stats?.[key]??'—');const caption=document.createElement('small');caption.textContent=label;n.append(value,caption);}else n.textContent=(profile?.stats?.[key]??'—')+' '+label;stats.append(n);}card.append(stats);if(context==='profile-card'&&el.classList.contains('rt-cos-modal-preview')){const t=document.createElement('template');t.innerHTML=String(profile?.bio||'');const text=profile?(t.content.textContent||'').trim().slice(0,200):'Sign in to see your own profile.';if(text){const bio=document.createElement('div');bio.className='rt-cos-preview-note';bio.textContent=text;card.append(bio);}}}paintPreviewCard(card,appearance);overlay(card,rows.get('cards'),'cards');}
 if(context==='profile-card'||context==='frame-only'){const page=document.createElement('div');page.className=context==='profile-card'?'rt-cos-profile-page':'rt-cos-frame-preview';const bg=document.createElement('span');bg.className='rt-cos-profile-bg';page.append(bg,card);paintPreviewBackground(page,bg,appearance);if(context==='profile-card')overlay(bg,rows.get('effects'),'effects');el.append(page);}else el.append(card);
}
const keyOf=v=>typeof v==='string'&&/^[a-z0-9_-]{1,96}$/i.test(v)?v.toLowerCase():'';
const cache=new Map(),pendingEquipped=new Map();let timer=0,retryTimer=0,retryDelay=1500,running=false,again=false;
function retryEquipped(){if(retryTimer||document.hidden)return;retryTimer=setTimeout(()=>{retryTimer=0;schedule();},retryDelay);retryDelay=Math.min(30000,retryDelay*2);}
const selector='[data-rt-avatar-owner][data-rt-avatar-shape],[data-rt-profile-owner],[data-rt-name-owner],[data-rt-notification-owner]';
function targets(root=document){
 const map=new Map();
 function add(node,key,kind){if(!node||!key)return;map.set(node,{key,kind});}
 for(const n of root.querySelectorAll(selector)){
  const key=keyOf(n.dataset.rtAvatarOwner||n.dataset.rtProfileOwner||n.dataset.rtNameOwner||n.dataset.rtNotificationOwner);
  if(!key)continue;
  if(n.dataset.rtProfileOwner){if(n.id==='profilePanel'&&document.documentElement.hasAttribute('data-profile-page'))add(n,key,'profile');continue;}
  if(n.dataset.rtNameOwner){add(n,key,'nameplates');continue;}
  if(n.dataset.rtNotificationOwner){add(n,key,'notifications');continue;}
  const notice=n.closest('.rt-notif-item,.notif-item');
  if(notice){add(notice,key,'notifications');continue;}
  const panel=n.closest('#profilePanel');
  if(panel){if(document.documentElement.hasAttribute('data-profile-page'))add(panel,key,'profile');add(panel.querySelector('#profileName'),key,'nameplates');continue;}
  const authorModal=n.closest('#authorProfileModal');
  if(authorModal){add(authorModal.querySelector('#authorModalName'),key,'nameplates');continue;}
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
  const record=cache.get(key)?.rows;
  if(!record)continue;
  if(kind==='profile'){if(node.id==='profilePanel'&&document.documentElement.hasAttribute('data-profile-page')){overlay(node,record.get('cards'),'cards');let bg=document.getElementById('rtShopProfileEffect');if(!bg&&record.has('effects')){bg=document.createElement('div');bg.id='rtShopProfileEffect';bg.className='profile-fx-layer';bg.setAttribute('aria-hidden','true');document.body.style.isolation='isolate';const dim=document.getElementById('profileBgDimLayer');if(dim)dim.after(bg);else document.body.prepend(bg);}overlay(bg,record.get('effects'),'effects');}}
  else if(kind==='notifications')renderNotificationTemplate(node,record.get('notifications'));
  else if(kind==='nameplates')decorateName(node,record.get('nameplates'));
 }
}
async function ensureEquipped(keys){
 const now=Date.now(),waiting=new Set(),missing=[];
 for(const k of new Set(keys)){
  if(pendingEquipped.has(k))waiting.add(pendingEquipped.get(k));
  else if(!cache.has(k)||cache.get(k).expires<now)missing.push(k);
 }
 for(let offset=0;offset<missing.length;offset+=75){
  const batch=missing.slice(offset,offset+75);
  const request=Promise.resolve().then(async()=>{
   try{
    const rows=await RT.shopPublicEquipped(batch);if(!Array.isArray(rows))throw Error('Cosmetic data unavailable');
    retryDelay=1500;const found=new Map();
    for(const row of rows||[])for(const k of [keyOf(row.user_id),keyOf(row.username)].filter(Boolean)){if(!found.has(k))found.set(k,new Map());found.get(k).set(row.category,row);}
    for(const k of batch)cache.set(k,{rows:found.get(k)||new Map(),expires:Date.now()+60000});
   }catch{for(const k of batch)cache.set(k,{rows:cache.get(k)?.rows,expires:Date.now()+retryDelay});retryEquipped();}
   finally{for(const k of batch)pendingEquipped.delete(k);}
  });
  for(const k of batch)pendingEquipped.set(k,request);
  waiting.add(request);
 }
 await Promise.all(waiting);
}
function prepareNotificationOwners(items){
 return ensureEquipped(items.flatMap(item=>[keyOf(item.notificationOwner),keyOf(item.avatarOwner)]).filter(Boolean));
}
function paintNotificationRow(row){paintTargets(targets(row));}
async function scan(){
 if(running){again=true;return;}running=true;
 try{
  const map=targets(),keys=[...new Set([...map.values()].map(x=>x.key))];
  paintTargets(map);
  await ensureEquipped(keys);
  paintTargets(targets());
  if(cache.size>1000){const active=new Set(keys);for(const k of cache.keys())if(!active.has(k))cache.delete(k);}
 }finally{running=false;if(again){again=false;schedule();}}
}
function schedule(){if(!timer)timer=setTimeout(()=>{timer=0;scan();},60);}
function refresh(){for(const entry of cache.values())entry.expires=0;schedule();}
function start(){
 schedule();
 new MutationObserver(()=>schedule()).observe(document.body,{attributes:true,attributeFilter:['class']});
 new MutationObserver(records=>{
  for(const r of records){
   if(r.type==='attributes'){schedule();return;}
   if(r.target.nodeType===1&&r.target.matches('#profileName,#avatarWrap,.rank-box,.stat-grid,.stat')&&[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===3||n.nodeType===1&&!n.matches('[data-rt-shop-layer],.rt-avatar-frame-layer,.rt-shop-name-host'))){schedule();return;}
   if([...r.addedNodes].some(n=>n.nodeType===1&&(n.matches(selector)||n.matches('.rt-avatar-frame-layer')||n.querySelector(selector)))){schedule();return;}
  }
 }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-rt-avatar-owner','data-rt-profile-owner','data-rt-name-owner','data-rt-notification-owner','data-frame-url']});
 document.addEventListener('rt-profile-render',schedule);window.addEventListener('rt-avatar-frame-changed',refresh);window.addEventListener('rt-shop-equipped-changed',refresh);
 window.addEventListener('online',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});setInterval(()=>{if(!document.hidden)schedule();},60000);
}

 // Banner text runs inside its own decorative shadow root. The saved
 // plain title/description remains available to the menu and as a fallback.
 function bannerTextTemplate(code){
  const raw=String(code||'');
  if(raw.length>30000)throw Error('Banner text code is too long.');
  const tpl=buildTemplate({category:'banner-text',...splitCode(raw)},true);
  // Dropped link/style metadata must not leave newlines at the edges of
  // visible banner markup (each newline was rendered as a full text line).
  for(const [edge,pattern] of [['firstChild',/^[\t\n\f\r ]+/],['lastChild',/[\t\n\f\r ]+$/]]){
   while(tpl.fragment[edge]?.nodeType===3){
    const node=tpl.fragment[edge],text=node.textContent.replace(pattern,'');
    if(!text){node.remove();continue;}
    node.textContent=text;break;
   }
  }
  return tpl;
 }
 function validateBannerText(code){bannerTextTemplate(code);return true;}
 function renderBannerText(target,code,text,slot){
  if(!String(code||'').trim())return false;
  try{
   const tpl=bannerTextTemplate(code);
   const name=slot==='description'?'description':'title',selector='.rt-banner-'+name;
   const content=String(text||'');
   for(const node of tpl.fragment.querySelectorAll('[data-slot="'+name+'"],[data-slot="text"],[data-rt-slot="'+name+'"],[data-rt-slot="text"]'))node.textContent=content;
   const walker=document.createTreeWalker(tpl.fragment,NodeFilter.SHOW_TEXT);let node;
   while(node=walker.nextNode())node.textContent=node.textContent.replace(/\{\{\s*(?:title|description|text)\s*\}\}/gi,()=>content);
   const hasMarkup=tpl.fragment.children.length>0;
   const inner=document.createElement(hasMarkup?'div':name==='title'?'h1':'p');inner.className='rt-banner-text rt-banner-'+name;
   if(!tpl.fragment.textContent.trim()&&!tpl.fragment.querySelector('svg')){
    const leaf=tpl.fragment.children.length===1&&!tpl.fragment.children[0].children.length?tpl.fragment.children[0]:null;
    if(leaf)leaf.textContent=content;else inner.textContent=content;
   }
   inner.append(tpl.fragment);
   let css=tpl.css;if(css&&!css.includes('{'))css=selector+'{'+css+'}';
   for(const font of tpl.fonts)loadFont(font);
   const host=document.createElement('span');host.style.cssText='display:block;position:relative;max-width:100%;min-width:0;isolation:isolate;contain:layout style;overflow:visible;pointer-events:none;';
   host.dataset.rtBannerText=name;host.inert=true;
   // The original heading/description remains in the accessibility tree.
   host.setAttribute('aria-hidden','true');
   const accessible=document.createElement('span');accessible.textContent=content||inner.textContent;
   accessible.style.cssText='position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0;';
   const shadow=host.attachShadow({mode:'open'}),style=document.createElement('style');
   style.textContent=':where(.rt-banner-text){display:block;position:relative;min-width:0;max-width:100%;box-sizing:border-box;overflow-wrap:anywhere;white-space:'+(hasMarkup?'normal':'pre-line')+';} :where(.rt-banner-text,.rt-banner-text h1,.rt-banner-text h2,.rt-banner-text h3,.rt-banner-text h4,.rt-banner-text h5,.rt-banner-text h6,.rt-banner-text p){margin:0;font:inherit;color:inherit;} :where(.rt-banner-text svg){max-width:100%;height:auto;}'+'\n'+css+'\n*{pointer-events:none!important;}'+(name==='title'?'\n@media(max-width:680px){.rt-banner-title,.rt-banner-title *{max-inline-size:100%!important;white-space:normal!important;overflow-wrap:anywhere!important;box-sizing:border-box;} .rt-banner-title,.rt-banner-title :is(span,h1,h2,h3,h4,h5,h6,p,strong,b,div){font-size:clamp(18px,7vw,32px)!important;line-height:1.2!important;} .rt-banner-title svg{width:100%;height:auto;}}':'');
   shadow.append(style,inner);target.replaceChildren(accessible,host);return true;
  }catch{return false;}
 }

 // Character tag decorations are always inert, and their HTML/CSS stays in a
 // contained shadow root. Only visual declarations can affect the real card/bio.
 const tagSlots=new WeakMap(),tagCompiled=new Map();
 function installTagOverflowStyles(){
  if(document.getElementById('rt-tag-overflow-style'))return;const el=document.createElement('style');el.id='rt-tag-overflow-style';el.textContent='[data-rt-tag-overflow] > :is(.bot-cover,.bot-art,.char-card-cover,.char-cover,.preview-cover,.card-fs-topbar){border-top-left-radius:inherit;border-top-right-radius:inherit;} [data-rt-tag-overflow] > :is(.bot-info,.char-card-info,.preview-info,.card-fs-body){border-bottom-left-radius:inherit;border-bottom-right-radius:inherit;}';document.head.append(el);
 }
 const tagAliases={card:['.rt-tag-card','.bot-card','.char-card','.rt-char-card','.preview-card','.card-fs-shell'],bio:['.rt-tag-bio','#bioCard','.rt-bio-box','.rt-bio-card','.bio-card','.bio-live-preview','.card-fs-bio'],title:['.rt-tag-title','.bot-title','.char-card-name','.preview-name','.card-fs-title','.hero-char-name','#heroCharName'],author:['.rt-tag-author','.bot-author-btn','.rt-tag-author-label','.preview-author','#fsMetaAuthor','#heroCreatorName'],stats:['.rt-tag-stats','.hero-stats-card','.rt-stat-card','.rt-stats-card','#heroStatsCard'],banner:['.rt-tag-banner-edge','.rt-banner-trim','#heroBannerTrim']};
 const visualProperty=/^(?:background(?:-color|-image|-size|-position|-repeat|-clip|-origin|-blend-mode)?|border(?:-(?:top|right|bottom|left|block|inline))?(?:-color|-style|-width|-radius)?|border-(?:top-left|top-right|bottom-left|bottom-right)-radius|border-image(?:-source|-slice|-width|-outset|-repeat)?|box-shadow|outline(?:-color|-style|-width|-offset)?|color|text-shadow|font(?:-family|-size|-style|-weight|-variant|-stretch)?|letter-spacing|text-transform|--(?:card-bg|bot-fill|bot-ink|bio-bg|rt-banner-edge-height|rt-banner-edge-offset))$/i;
 function compileTag(code,slot){
  code=String(code||'').trim();const signature=slot+'\n'+code;
  if(tagCompiled.has(signature))return tagCompiled.get(signature);
  if(code.length>30000)throw Error('Code must be under 30,000 characters.');
  const decor=['card','bio','stats','banner'].includes(slot);
  const tpl=buildTemplate({category:decor?'effects':'banner-text',tag_images:true,...splitCode(code)},true);
  const selector=tagAliases[slot][0],aliases=tagAliases[slot];
  let css=tpl.css.trim();if(css&&!css.includes('{'))css=selector+'{'+css+'}';
  const sheet=new CSSStyleSheet();sheet.replaceSync(css);
  const declarations=[],childDeclarations=[];
  // Allow visual styles on explicitly known statistics elements, never arbitrary page selectors.
  function statSelector(raw){
   if(slot!=='stats')return null;
   let value=raw.trim();
   for(const alias of aliases){if(value.startsWith(alias+' ')||value.startsWith(alias+'>')){value=value.slice(alias.length).trim().replace(/^>\s*/,'');break;}}
   return /^(?:\.stat-(?:cell(?:\:nth-child\([123]\))?|icon|value|label)|#stat(?:Messages|Chats|Favorites|FavIcon|FavBtn))$/.test(value)?value:null;
  }
  function walk(rules,conditions=[]){
   const parts=[];
   for(const rule of rules){
    if(rule.type===1){
     const selects=rule.selectorText.split(',').map(x=>x.trim());
     const root=selects.filter(x=>aliases.includes(x)||x===selector+':root'||x===':root');
     const realChildren=selects.map(x=>[x,statSelector(x)]).filter(x=>x[1]);
     if(decor&&(root.length||realChildren.length)){
      for(const prop of Array.from(rule.style))if(visualProperty.test(prop)){
       const entry={prop,value:rule.style.getPropertyValue(prop),conditions};
       if(root.length)declarations.push(entry);
       for(const [,child] of realChildren)childDeclarations.push({...entry,selector:child});
      }
      const rest=selects.filter(x=>!root.includes(x)&&!realChildren.some(([original])=>original===x));
      if(rest.length)parts.push(rest.join(',')+'{'+rule.style.cssText+'}');
     }else parts.push(rule.cssText);
    }else if(rule.type===4||rule.type===12){
     const kind=rule.type===4?'media':'supports',inner=walk(rule.cssRules,[...conditions,{kind,query:rule.conditionText}]);
     if(inner)parts.push('@'+kind+' '+rule.conditionText+'{'+inner+'}');
    }else if(rule.type===7)parts.push(rule.cssText);
   }
   return parts.join('\n');
  }
  const isolated=walk(sheet.cssRules);
  const out={...tpl,css:isolated,declarations,childDeclarations,signature,decor};
  if(tagCompiled.size>=64)tagCompiled.delete(tagCompiled.keys().next().value);
  tagCompiled.set(signature,out);return out;
 }
 function validateTagCode(code,slot){if(String(code||'').trim())compileTag(code,slot);return true;}
 // A template's media wrapper represents the actual avatar area, not an empty
 // decoration div. Keep it aligned across the feed, profile, My Characters,
 // and both editor card previews.
 const tagMediaSelector='[data-rt-tag-media-anchor],.char-card-media,.bot-cover,.bot-art,.char-card-cover,.char-cover,.preview-cover,.card-fs-avatar';
 function tagMediaBox(media,parent){
  const m=media.getBoundingClientRect(),p=parent.getBoundingClientRect();
  if(!m.width||!m.height||!p.width||!p.height)return null;
  const sx=p.width/(parent.offsetWidth||p.width),sy=p.height/(parent.offsetHeight||p.height);
  return {left:(m.left-p.left)/sx-(parent.clientLeft||0),top:(m.top-p.top)/sy-(parent.clientTop||0),width:m.width/sx,height:m.height/sy};
 }
 function bindTagMedia(target,inner,state){
  const anchors=[...inner.querySelectorAll('.rt-char-card__media,.rt-tag-card__media,[data-slot="media"],[data-rt-slot="media"],.char-card-media,.bot-cover,.bot-art,.char-card-cover,.char-cover,.preview-cover,.card-fs-avatar')];
  if(!anchors.length)return;
  const media=target.querySelector(tagMediaSelector);
  if(!media)return;
  for(const node of anchors){
   for(const [prop,value] of Object.entries({position:'absolute',inset:'auto',margin:'0','box-sizing':'border-box','max-width':'none','max-height':'none'}))node.style.setProperty(prop,value,'important');
  }
  const sync=()=>{
   if(!target.isConnected){state.mediaObserver?.disconnect();return;}
   for(const node of anchors){
    const box=tagMediaBox(media,node.offsetParent||inner);if(!box)continue;
    for(const [prop,value] of Object.entries(box))node.style.setProperty(prop,value+'px','important');
   }
  };
  sync();
  if(window.ResizeObserver){state.mediaObserver=new ResizeObserver(sync);state.mediaObserver.observe(target);state.mediaObserver.observe(media);}
 }
 // Empty, in-flow wrappers with pseudo-elements or absolutely positioned
 // children need the real slot's dimensions. Explicitly positioned/ sized
 // ornaments keep their own geometry (e.g. a banner's bottom strip).
 const tagShellElement=/^(?:DIV|SECTION|ASIDE|ARTICLE|HEADER|FOOTER|MAIN|SPAN|FIGURE)$/;
 function fitTagTemplateRoots(inner,state,onFit){
  const candidates=[...inner.children].filter(node=>tagShellElement.test(node.tagName)&&!node.dataset.rtTagTemplateRoot);
  if(!candidates.length){onFit?.();return;}
  const sync=()=>{
   if(!inner.isConnected){state.rootObserver?.disconnect();return;}
   if(!inner.offsetWidth||!inner.offsetHeight)return;
   for(const node of candidates){
    const css=getComputedStyle(node);
    if(!['static','relative'].includes(css.position)||css.display==='none')continue;
    const edge=['paddingTop','paddingBottom','borderTopWidth','borderBottomWidth'].reduce((sum,key)=>sum+(parseFloat(css[key])||0),0);
    if(node.offsetHeight<=edge+1)node.dataset.rtTagTemplateRoot='true';
   }
   state.rootObserver?.disconnect();onFit?.();
  };
  if(inner.offsetWidth&&inner.offsetHeight)sync();
  else if(window.ResizeObserver){state.rootObserver=new ResizeObserver(sync);state.rootObserver.observe(inner);}
 }
 // A full-size bio template is a frame, not another opaque bio. Move its
 // own background behind the real text, leaving independently positioned decals intact.
 function promoteBioBackground(inner,property,allow){
  for(const node of inner.children){
   if(!node.dataset.rtTagTemplateRoot)continue;
   const css=getComputedStyle(node);
   if(allow&&(css.backgroundImage!=='none'||!['transparent','rgba(0, 0, 0, 0)'].includes(css.backgroundColor))){
    for(const key of ['background-color','background-image','background-size','background-repeat','background-position','background-origin','background-clip','background-blend-mode']){
     const value=css.getPropertyValue(key);if(value)property(key,value);
    }
   }
   node.style.setProperty('background','transparent','important');
  }
 }
 function clearTagSlot(target){
  if(!target)return;const old=tagSlots.get(target);if(!old)return;
  old.mediaObserver?.disconnect();old.rootObserver?.disconnect();
  if(old.text!==undefined&&old.host?.parentNode===target){
   target.replaceChildren(document.createTextNode(old.text));
  }else old.host?.remove();
  if(old.overflowFlag)delete target.dataset.rtTagOverflow;
  if(old.bioColored)delete target.dataset.rtTagBioColored;
  function restore(node,map){for(const [prop,entry] of map||[]){
   if(node.style.getPropertyValue(prop)!==entry.applied)continue;
   if(entry.value)node.style.setProperty(prop,entry.value,entry.priority);else node.style.removeProperty(prop);
  }}
  restore(target,old.originals);for(const [node,map] of old.children||[])restore(node,map);
  tagSlots.delete(target);
 }
 function renderTagSlot(target,code,slot,options={}){
  if(!target)return;
  const raw=String(code||'').trim(),old=tagSlots.get(target);
  const signature=JSON.stringify([slot,raw,!!options.colorOverride,options.color||'',!!options.editorBio]);
  const intact=(node,map)=>[...map].every(([prop,entry])=>node.style.getPropertyValue(prop)===entry.applied);
  if(old?.signature===signature&&(!old.host||old.host.parentNode===target)&&intact(target,old.originals)&&[...(old.children||[])].every(([node,map])=>target.contains(node)&&intact(node,map)))return;
  clearTagSlot(target);
  if(!raw&&!options.color)return;
  const originals=new Map(),children=new Map(),state={signature,originals,children};
  function property(prop,value,node=target){
   let map=originals;if(node!==target){if(!children.has(node))children.set(node,new Map());map=children.get(node);}
   if(!map.has(prop))map.set(prop,{value:node.style.getPropertyValue(prop),priority:node.style.getPropertyPriority(prop)});
   node.style.setProperty(prop,value,'important');map.get(prop).applied=node.style.getPropertyValue(prop);
  }
  try{
   const tpl=compileTag(raw,slot),bioColor=slot==='bio'&&!options.colorOverride?window.RT?.tagBioColor?.(options.color):null;
   for(const font of tpl.fonts)loadFont(font);
   if(tpl.decor){
    for(const entry of tpl.declarations){
     if(slot==='bio'&&(options.colorOverride||bioColor)&&/^(?:background|color$|--bio-bg)/i.test(entry.prop))continue;
     if(entry.conditions.every(c=>c.kind==='media'?matchMedia(c.query).matches:CSS.supports(c.query)))property(entry.prop,entry.value);
    }
    for(const entry of tpl.childDeclarations){
     if(entry.conditions.every(c=>c.kind==='media'?matchMedia(c.query).matches:CSS.supports(c.query)))for(const node of target.querySelectorAll(entry.selector))property(entry.prop,entry.value,node);
    }
    if(bioColor){
     property('--bio-bg',bioColor.hex);property('background-color',bioColor.hex);
     property('background-image',bioColor.gradient?bioColor.value:'none');
     if(bioColor.gradient){property('background-size','cover');property('background-repeat','no-repeat');}
     if(options.editorBio){
      const light=bioColor.light;
      property('--bio-fg',light?'#0D1412':'#F7E6EE');property('--bio-muted',light?'rgba(13,20,18,.72)':'rgba(247,230,238,.78)');property('--bio-link',light?'#C81362':'#FF8FBE');
      target.dataset.rtTagBioColored='true';state.bioColored=true;
     }
    }
   }
   const inner=document.createElement('span');
   inner.dataset.rtTagGeometry='true';
   inner.className=tagAliases[slot].filter(x=>x.startsWith('.')).map(x=>x.slice(1)).join(' ');
   if(slot==='bio')inner.id='bioCard';else if(slot==='stats')inner.id='heroStatsCard';else if(slot==='banner')inner.id='heroBannerTrim';else if((slot==='title'||slot==='author')&&target.id&&tagAliases[slot].includes('#'+target.id))inner.id=target.id;
   const fragment=tpl.fragment.cloneNode(true);
   const originalsImg=tpl.fragment.querySelectorAll('img');
   [...fragment.querySelectorAll('img')].forEach((img,i)=>{const url=tileImageSources.get(originalsImg[i]);if(url){img.referrerPolicy='no-referrer';img.src=url;}});
   if(tpl.decor){
    // Sample markup for a real card/stats panel often wraps the perimeter around
    // an imaginary content block. Fit that wrapper to the real target, and never
    // display the sample content ("…", "...", {{content}}) over the actual data.
    const nodes=[...fragment.children],shell=nodes.length===1?nodes[0]:null;
    const sample=/^(?:\.{3}|…|\{\{\s*(?:content|stats|bio|card)\s*\}\})$/i;
    const contentSlots='.rt-char-card__inner,.rt-stat-card__inner,.rt-stats-card__inner,.rt-bio-box__inner,.rt-bio-card__inner,.rt-tag-bio__inner,[data-slot="content"],[data-rt-slot="content"]';
    const samples=[];
    const walker=document.createTreeWalker(fragment,NodeFilter.SHOW_TEXT);let sampleNode;
    while(sampleNode=walker.nextNode())if(sample.test(sampleNode.textContent.trim()))samples.push(sampleNode);
    const hasSample=samples.length>0||!!shell?.querySelector(contentSlots);
    if(shell){
     const known=shell.matches(['article','.rt-char-card','.rt-card-garland-wrap',...tagAliases[slot],'[data-slot="'+slot+'"]','[data-rt-slot="'+slot+'"]'].join(','));
     const looksLikeShell=tagShellElement.test(shell.tagName)&&shell.children.length>0&&/(?:^|[-_\s])(?:wrap(?:per)?|shell|card|panel|container)(?:$|[-_\s])/i.test(shell.className||'');
     if(known||hasSample||looksLikeShell){
      shell.dataset.rtTagTemplateRoot='true';
      // Do not paint the same alias's pseudo-elements on both virtual roots.
      for(const cls of [...inner.classList])if(shell.classList.contains(cls))inner.classList.remove(cls);
      if(inner.id&&shell.id===inner.id)inner.removeAttribute('id');
     }
    }
    for(const placeholder of [...fragment.querySelectorAll(contentSlots)]){
     if(!placeholder.querySelector('img,svg')&&(!placeholder.textContent.trim()||sample.test(placeholder.textContent.trim())))placeholder.remove();
    }
    for(const node of samples){
     if(!node.parentNode)continue;
     const parent=node.parentElement;
     if(parent&&parent!==shell&&!parent.children.length&&sample.test(parent.textContent.trim()))parent.remove();
     else node.remove();
    }
   }
   if(!tpl.decor){
    state.text=target.textContent;
    if(fragment.children.length)nameMarkup(fragment,state.text);else if(!fragment.textContent.trim())fragment.append(document.createTextNode(state.text));else fragment.textContent=state.text;
   }
   inner.append(fragment);
   if(!tpl.decor||inner.childNodes.length||tpl.css.trim()){
    const host=document.createElement('span');host.dataset.rtTagLayer=slot;host.inert=true;host.setAttribute('aria-hidden','true');state.host=host;
    if(tpl.decor){
     const computed=getComputedStyle(target);
     if(computed.position==='static')property('position','relative');
     // Allow a bounded amount of paint around the card; do not turn scrolling bios into non-scrolling containers.
     if(!/auto|scroll/.test(computed.overflowX+' '+computed.overflowY)){
      installTagOverflowStyles();property('overflow','visible');target.dataset.rtTagOverflow='true';state.overflowFlag=true;
     }
     host.style.cssText='display:block;position:absolute;inset:'+(slot==='banner'?'-96px 0':'-20px')+';z-index:3;overflow:hidden;pointer-events:none;contain:layout paint style;container-type:size;border-radius:0;';
     target.append(host);
    }else{
     host.style.cssText='display:inline-block;max-inline-size:100%;position:relative;vertical-align:baseline;pointer-events:none;overflow:visible;contain:layout style;';
     const accessible=document.createElement('span');accessible.textContent=state.text;accessible.style.cssText='position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;';
     target.replaceChildren(accessible,host);
    }
    const root=host.attachShadow({mode:'open'}),style=document.createElement('style');
    const base=tpl.decor?'position:absolute;inset:'+(slot==='banner'?'96px 0':'20px')+';display:block;box-sizing:border-box;border-radius:inherit;isolation:isolate;overflow:visible;':'display:inline-block;max-width:100%;font:inherit;color:inherit;position:relative;overflow-wrap:anywhere;';
    style.textContent=':where([data-rt-tag-geometry]){'+base+'} :where(h1,h2,h3,h4,h5,h6,p){margin:0;font:inherit;} :where(svg){max-width:100%;'+(tpl.decor?'width:100%;height:100%;':'height:auto;')+'} ' +tpl.css+'\n'+(tpl.decor?'[data-rt-tag-template-root]{position:absolute!important;inset:0!important;width:auto!important;height:auto!important;display:block!important;box-sizing:border-box!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;margin:0!important;}':'')+'\n*{pointer-events:none!important;}';
    if(tpl.decor){inner.style.borderRadius=getComputedStyle(target).borderRadius;}
    root.append(style,inner);
    if(tpl.decor)fitTagTemplateRoots(inner,state,slot==='bio'?()=>promoteBioBackground(inner,property,!options.colorOverride&&!bioColor):undefined);
    if(slot==='card'&&tpl.decor)bindTagMedia(target,inner,state);
   }
   tagSlots.set(target,state);
  }catch(e){tagSlots.set(target,state);clearTagSlot(target);console.warn('Character tag style skipped:',e.message);}
 }
window.RTCosmetics={sanitizeTagIcon,validateTagCode,renderTagSlot,clearTagSlot,validate,splitCode,readCardFrame,writeCardFrame,renderPreview,overlay,decorateName,renderNotificationTemplate,prepareNotificationOwners,paintNotificationRow,refresh,validateBannerText,renderBannerText};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
