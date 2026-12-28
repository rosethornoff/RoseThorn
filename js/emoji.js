/* RoseThorn emoji presentation. Text remains Unicode; asset layers never enter saved messages.
 * Fluent Emoji artwork © Microsoft Corporation (MIT).
 * Unicode-organized Fluent assets: https://github.com/shuding/fluentui-emoji-unicode
 * Twemoji fallback graphics by Twitter, Inc. and contributors (CC BY 4.0):
 * https://github.com/jdecked/twemoji — https://creativecommons.org/licenses/by/4.0/
 * Full attribution: ../licenses/emoji.txt
 */
(()=>{
'use strict';
if(window.RTEmoji)return;
const marker='[data-rt-emoji]';
const skip='script,style,noscript,template,textarea,input,select,option,pre,code,kbd,samp,canvas,svg,math,iframe,object,embed,[contenteditable],[role="textbox"],[data-rt-no-emoji],.rt-live-message,'+marker;
const htmlNS='http://www.w3.org/1999/xhtml';
const presentation=/\p{Emoji_Presentation}|\p{Regional_Indicator}|\uFE0F|\u20E3/u;
const pictographic=/\p{Extended_Pictographic}/u;
const keycap=/^[#*0-9]\uFE0F?\u20E3$/u;
const flag=/^\p{Regional_Indicator}{2}$/u;
const textStyle=/\uFE0E/u;
const fallbackPattern=/\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}[\uFE0E\uFE0F]?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}[\uFE0E\uFE0F]?\p{Emoji_Modifier}?)*(?:[\u{E0020}-\u{E007E}]+\u{E007F})?/gu;
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
const fluentBase='https://cdn.jsdelivr.net/gh/shuding/fluentui-emoji-unicode@7a40f1a2d064d76e436813edc0f09b6c8cde5da8/assets/';
const twemojiBase='https://cdn.jsdelivr.net/gh/jdecked/twemoji@v17.0.3/assets/svg/';
const fluentRaw='https://raw.githubusercontent.com/shuding/fluentui-emoji-unicode/7a40f1a2d064d76e436813edc0f09b6c8cde5da8/assets/';
const css="span[data-rt-emoji]{display:inline-block!important;position:relative!important;box-sizing:content-box!important;width:1.16em!important;height:1.16em!important;line-height:1.16em!important;vertical-align:-.18em!important;white-space:nowrap!important;padding:0!important;margin:0!important;border:0!important;box-shadow:none!important;text-decoration:none!important;overflow:visible!important;pointer-events:none!important;flex:0 0 1.16em!important;}\nspan[data-rt-emoji].rt-emoji-ready{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;background:var(--rt-emoji-image) center/contain no-repeat!important;background-clip:border-box!important;-webkit-background-clip:border-box!important;}\nspan[data-rt-emoji].rt-emoji-ready>span[data-rt-emoji-source]{opacity:0!important;position:absolute!important;inset:0!important;pointer-events:none!important;}";
function isEmoji(value){
 return !textStyle.test(value)&&(flag.test(value)||keycap.test(value)||(pictographic.test(value)&&presentation.test(value)));
}
function matches(value){
 if(!presentation.test(value))return [];
 if(segmenter){
  const result=[];
  for(const part of segmenter.segment(value))if(isEmoji(part.segment))result.push({value:part.segment,index:part.index});
  return result;
 }
 return [...value.matchAll(fallbackPattern)].filter(match=>isEmoji(match[0])).map(match=>({value:match[0],index:match.index}));
}
function codepoints(value){return Array.from(value,c=>c.codePointAt(0).toString(16)).join('-');}
function sources(emoji){
 const exact=codepoints(emoji),plain=codepoints(emoji.replace(/\uFE0F/g,''));
 const urls=[];
 // Fluent does not provide most country flags; use the complete fallback directly.
 if(!flag.test(emoji)){
  urls.push(fluentBase+plain+'_3d.png');
  if(exact!==plain)urls.push(fluentBase+exact+'_3d.png');
  // Pinned raw asset as a fallback if the CDN does not serve the large repository.
  urls.push(fluentRaw+plain+'_3d.png');
 }
 const twKey=emoji.includes('\u200D')?exact:plain;
 urls.push(twemojiBase+twKey+'.svg');
 if(twKey!==plain)urls.push(twemojiBase+plain+'.svg');
 return [...new Set(urls)];
}
const assets=new Map();
function testImage(url){
 return new Promise(resolve=>{
  const img=new Image();img.referrerPolicy='no-referrer';
  let done=false;
  const finish=ok=>{if(done)return;done=true;clearTimeout(timer);img.onload=img.onerror=null;resolve(ok);};
  const timer=setTimeout(()=>finish(false),8000);
  img.onload=()=>finish(img.naturalWidth>0);img.onerror=()=>finish(false);img.src=url;
 });
}
function asset(emoji){
 if(assets.has(emoji))return assets.get(emoji);
 const promise=(async()=>{for(const url of sources(emoji))if(await testImage(url))return url;return '';})();
 assets.set(emoji,promise);return promise;
}
function applyImage(node){
 if(!node.isConnected||node.dataset.rtEmojiLoading==='true')return;
 node.dataset.rtEmojiLoading='true';
 const original=node.textContent;
 asset(original).then(url=>{
  if(!url||!node.isConnected||node.textContent!==original)return;
  node.style.setProperty('--rt-emoji-image','url('+JSON.stringify(url)+')');
  const source=node.querySelector('[data-rt-emoji-source]');
  if(source)source.style.setProperty('opacity','0','important');
  node.classList.add('rt-emoji-ready');
 }).catch(()=>{});
}
const viewport=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
 for(const item of entries)if(item.isIntersecting){viewport.unobserve(item.target);applyImage(item.target);}
},{rootMargin:'180px'}):null;
function styleRoot(root){
 if(styledRoots.has(root))return;styledRoots.add(root);
 const style=document.createElement('style');style.setAttribute('data-rt-emoji-style','');style.textContent=css;
 if(root.nodeType===9)(root.head||root.documentElement).append(style);else root.prepend(style);
}
const styledRoots=new WeakSet(),observedRoots=new WeakSet();
function blocked(node){
 const el=node.nodeType===1?node:node.parentElement;
 if(!el)return false;
 return el.namespaceURI!==htmlNS||el.isContentEditable||!!el.closest(skip);
}
function wrap(node){
 if(node.nodeType!==3||!node.isConnected||blocked(node))return;
 const value=node.nodeValue||'',parts=matches(value);if(!parts.length)return;
 const root=node.getRootNode();styleRoot(root);
 const fragment=document.createDocumentFragment(),created=[];let cursor=0;
 for(const part of parts){
  if(part.index>cursor)fragment.append(value.slice(cursor,part.index));
  const span=document.createElement('span');span.dataset.rtEmoji='';span.className='rt-emoji';
  const source=document.createElement('span');source.dataset.rtEmojiSource='';source.textContent=part.value;span.append(source);
  fragment.append(span);created.push(span);cursor=part.index+part.value.length;
 }
 if(cursor<value.length)fragment.append(value.slice(cursor));
 node.replaceWith(fragment);
 for(const span of created)if(viewport)viewport.observe(span);else applyImage(span);
}
const pending=new Set();let frame=0;
function enqueue(node){
 if(!node||!node.isConnected||blocked(node))return;
 pending.add(node);if(!frame)frame=requestAnimationFrame(flush);
}
function inspectShadow(el){if(el.shadowRoot&&!observedRoots.has(el.shadowRoot)){observe(el.shadowRoot);enqueue(el.shadowRoot);}}
function scan(node){
 if(!node.isConnected||blocked(node))return;
 if(node.nodeType===3){wrap(node);return;}
 if(node.nodeType!==1&&node.nodeType!==11)return;
 if(node.nodeType===1)inspectShadow(node);
 const walker=document.createTreeWalker(node,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
  acceptNode(n){
   if(n.nodeType===1){
    if(n.namespaceURI!==htmlNS||n.isContentEditable||n.matches(skip))return NodeFilter.FILTER_REJECT;
    return NodeFilter.FILTER_ACCEPT;
   }
   return presentation.test(n.nodeValue||'')?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_SKIP;
  }
 });
 const texts=[];let current;
 while(current=walker.nextNode()){if(current.nodeType===1)inspectShadow(current);else texts.push(current);}
 texts.forEach(wrap);
}
function flush(){
 frame=0;const work=[...pending];pending.clear();
 // A parent mutation already covers its descendants; avoid repeated subtree walks.
 const roots=new Set(work);
 for(const node of work){
  let covered=false;
  for(let parent=node.parentNode;parent;parent=parent.parentNode)if(roots.has(parent)){covered=true;break;}
  if(!covered)scan(node);
 }
}
const mutation=new MutationObserver(records=>{
 for(const rec of records){
  if(rec.type==='characterData'){enqueue(rec.target);continue;}
  for(const n of rec.addedNodes)if(n.nodeType===1||n.nodeType===3)enqueue(n);
  if(viewport)for(const n of rec.removedNodes)if(n.nodeType===1&&!n.isConnected){
   if(n.matches(marker))viewport.unobserve(n);
   n.querySelectorAll(marker).forEach(span=>viewport.unobserve(span));
  }
 }
});
// A rich clipboard copy must contain the original characters rather than decorative wrappers.
document.addEventListener('copy',event=>{
 if(!event.clipboardData||event.defaultPrevented)return;
 const selection=document.getSelection();if(!selection||selection.isCollapsed||!selection.rangeCount)return;
 const container=document.createElement('div');
 for(let i=0;i<selection.rangeCount;i++)container.append(selection.getRangeAt(i).cloneContents());
 const wrapped=container.querySelectorAll(marker);if(!wrapped.length)return;
 wrapped.forEach(n=>n.replaceWith(document.createTextNode(n.textContent)));
 event.clipboardData.setData('text/plain',selection.toString());
 event.clipboardData.setData('text/html',container.innerHTML);
 event.preventDefault();
});
function observe(root){
 if(observedRoots.has(root))return;observedRoots.add(root);
 mutation.observe(root,{childList:true,subtree:true,characterData:true});
}
function start(){if(!document.body)return;observe(document.body);enqueue(document.body);}
window.RTEmoji={refresh:()=>enqueue(document.body)};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();