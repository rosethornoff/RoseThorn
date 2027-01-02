(()=>{
'use strict';
const one=(s,root=document)=>root.querySelector(s);
function make(tag,cls,html=''){const node=document.createElement(tag);node.className=cls;node.innerHTML=html;return node}
function modal(cls,html){
 const d=make('dialog','rt-tools '+cls,html);
 document.body.append(d);d.showModal();return d;
}
function fullscreen(source){
 if(!source)return;
 const d=modal('rt-full','<header><strong>Character bio</strong><button type="button">Close ×</button></header><article class="rt-bio"></article>');
 const body=one('article',d);
 body.innerHTML=RT.cleanBio(source.innerHTML);
 body.style.backgroundColor=getComputedStyle(source.closest('#bioCard')||source).backgroundColor;
 body.style.color=getComputedStyle(source).color;
 one('button',d).onclick=()=>d.close();
 d.onclose=()=>d.remove();
}
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-full-bio]');
 if(button){e.preventDefault();e.stopImmediatePropagation();fullscreen(one(button.dataset.fullBio))}
},true);
document.addEventListener('dblclick',e=>{
 const preview=e.target.closest('.rt-hover-bio');
 if(preview&&!e.target.closest('a'))fullscreen(preview);
});
const editors='#bioVisualEditor,#postEditor,.inline-rich-editor';
let saved;
const ALIGN={justifyLeft:'left',justifyCenter:'center',justifyRight:'right',justifyFull:'justify'};
function alignment(owner,range){
 if(!range||!owner.contains(range.startContainer))return null;
 const n=range.startContainer,element=n.nodeType===1?n:n.parentElement;
 const computed=getComputedStyle(element||owner),value=computed.textAlign;
 return value==='start'?(computed.direction==='rtl'?'right':'left'):value==='end'?(computed.direction==='rtl'?'left':'right'):value.replace(/^-webkit-/,'');
}
function reflectSelection(owner,range=saved?.owner===owner?saved.range:null){
 const area=owner.closest('[data-inline-editor]')||one(owner.id==='bioVisualEditor'?'#bioToolbar':'#postComposer');
 if(!area)return;
 for(const b of area.querySelectorAll('[data-cmd],[data-format],[data-inline-format]')){
   const cmd=b.dataset.cmd||b.dataset.format||b.dataset.inlineFormat;
   if(/^justify/.test(cmd)&&window.RosethornPostImages?.isSelected(owner))continue;
   b.setAttribute('aria-pressed',String(ALIGN[cmd]?alignment(owner,range)===ALIGN[cmd]:document.queryCommandState(cmd)));
 }
 const select=one('#bioFont,.post-font',area);
 if(!select)return;
 const family=document.queryCommandValue('fontName').split(',')[0].replace(/["']/g,'').trim();
 const next=[...select.options].find(o=>o.value.toLowerCase()===family.toLowerCase())?.value||'';
 if(select.value!==next){select.value=next;window.RosethornCustomSelect?.sync(select)}
}
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-cmd],[data-format],[data-inline-format]');
 if(button&&field(button))reflectSelection(field(button));
});
function remember(){
 const s=getSelection();if(!s.rangeCount)return;
 const range=s.getRangeAt(0);
 const owner=(range.commonAncestorContainer.parentElement?.closest(editors)||range.commonAncestorContainer.closest?.(editors));
 if(owner){saved={owner,range:range.cloneRange()};reflectSelection(owner)}
}
document.addEventListener('selectionchange',remember);
window.RTEditorAlignment={refresh:owner=>{remember();reflectSelection(owner)},apply(owner,command){
 if(!ALIGN[command])return false;
 const sel=getSelection(),range=sel?.rangeCount?sel.getRangeAt(0).cloneRange():null;
 if(!range||!owner.contains(range.commonAncestorContainer))return false;
 document.execCommand(command,false,null);
 // Native selection state on mobile Chromium/Yandex is inconsistent. Read
 // the real DOM alignment instead of queryCommandState; apply a fallback
 // to the current paragraph when the browser did not honor the command.
 const live=sel.rangeCount?sel.getRangeAt(0):range;
 if(alignment(owner,live)!==ALIGN[command]){
   const n=live.startContainer,e=n.nodeType===1?n:n.parentElement;
   const block=e?.closest('p,div,li,blockquote,h1,h2,h3,h4,td,th');
   if(block&&block!==owner&&owner.contains(block))block.style.textAlign=ALIGN[command];
 }
 owner.dispatchEvent(new Event('input',{bubbles:true}));remember();reflectSelection(owner);return true;
}};
function field(btn){return btn.closest('[data-inline-editor]')?.querySelector('.inline-rich-editor')||one(btn.closest('#bioToolbar')?'#bioVisualEditor':'#postEditor')}
function apply(target,selection,prop,value){
 if(!target||!selection||selection.owner!==target||!target.contains(selection.range.commonAncestorContainer))return;
 const r=selection.range,s=getSelection();target.focus({preventScroll:true});s.removeAllRanges();s.addRange(r);
 if(r.collapsed){
   if(prop==='fontSize'){
     const span=make('span','');span.style.fontSize=value;span.textContent='\u200b';r.insertNode(span);s.collapse(span.firstChild,1);
   }else document.execCommand(prop==='color'?'foreColor':'hiliteColor',false,value|| (prop==='color'?getComputedStyle(target).color:'transparent'));
 }else{
   // Split the selected runs, keeping unrelated styles and links on each side.
   const walker=document.createTreeWalker(target,NodeFilter.SHOW_TEXT),runs=[];
   while(walker.nextNode()){
     const n=walker.currentNode;if(!r.intersectsNode(n))continue;
     const a=r.startContainer===n?r.startOffset:0,b=r.endContainer===n?r.endOffset:n.length;
     if(b>a)runs.push([n,a,b]);
   }
   const selected=[];
   for(let [n,a,b] of runs){
     if(b<n.length)n.splitText(b);if(a)n=n.splitText(a);
     selected.push(n);
     if(!value){
       let child=n;
       while(child.parentElement!==target&&child.parentElement.matches('span,font,b,i,strong,em,s,u,a,mark,small,big')){
         const p=child.parentElement;
         if(child.previousSibling){const left=p.cloneNode(false);while(p.firstChild!==child)left.append(p.firstChild);p.before(left)}
         if(child.nextSibling){const right=p.cloneNode(false);while(child.nextSibling)right.append(child.nextSibling);p.after(right)}
         p.style[prop]='';
         if(prop==='color')p.removeAttribute('color');
         if(prop==='backgroundColor'){p.style.background='';p.style.border='';p.style.outline='';p.removeAttribute('bgcolor')}
         if(prop==='fontSize')p.removeAttribute('size');
         if(prop==='fontFamily')p.removeAttribute('face');
         child=p;
       }
     }else{
       const span=document.createElement('span');span.style[prop]=prop==='fontFamily'?'"'+value+'"':value;n.replaceWith(span);span.append(n);
     }
   }
   if(selected.length)s.setBaseAndExtent(selected[0],0,selected.at(-1),selected.at(-1).length);
 }
 target.dispatchEvent(new Event('input',{bubbles:true}));remember();
}
// Restore the actual text selection before a native or custom menu steals focus.
document.addEventListener('change',e=>{
 const menu=e.target;
 if(!menu.matches('.post-font,#bioFont')||!saved)return;
 const target=field(menu),choice=menu.value;
 if(!target||target!==saved.owner||!target.contains(saved.range.commonAncestorContainer))return;
 if(choice&&!RT.fonts.includes(choice))return;
 const selection=saved;
 if(selection.range.collapsed)return;
 e.stopImmediatePropagation();
 apply(target,selection,'fontFamily',choice);
 if(choice)document.fonts?.load('16px "' + choice + '"','Hello Привет').catch(()=>{});
},true);
function color(h,s,v){
 const part=n=>{const k=(n+h/60)%6;return Math.round(255*v*(1-s*Math.max(0,Math.min(k,4-k,1)))).toString(16).padStart(2,'0')};
 return '#'+part(5)+part(3)+part(1);
}
let panel, pickerAnchor;
function openPicker(button,prop){
 if(panel?.isConnected && pickerAnchor===button){panel.remove();return}
 pickerAnchor=button;
 panel?.remove();
 const size=prop==='fontSize',target=field(button),range=saved;
 const p=panel=make('div','rt-picker',size?
 '<label>Font size (px)<input type="number" min="8" max="96" value="16"></label><div class="rt-sizes"></div>':
 '<div class="rt-sv"><i></i></div><input type="range" min="0" max="359" aria-label="Hue"><label>HEX<input type="text" maxlength="7" aria-label="HEX"></label>');
 p.insertAdjacentHTML('beforeend','<div class="rt-decide"><button type="button" class="reset">↶ Reset</button><button type="button" class="ok">Apply</button></div>');
 (button.closest('dialog')||document.body).append(p);
 const input=one('label input',p);
 const commit=value=>{
   apply(target,range,prop,value);
   if(!size)button.style.setProperty('--swatch',value||'currentColor');
   if(size)button.textContent=value?parseInt(value)+' px':'Size';
   p.remove();
 };
 if(size){
   for(const px of [10,12,14,16,18,20,24,28,32,36,48,64]){
     const b=make('button','',String(px));b.type='button';b.onclick=()=>commit(px+'px');one('.rt-sizes',p).append(b);
   }
 }else{
   const sv=one('.rt-sv',p),hue=one('[type=range]',p);
   let sat=.8,val=1;
   function paint(){
     sv.style.backgroundColor=color(+hue.value,1,1);
     one('i',sv).style.cssText='left:'+sat*100+'%;top:'+(1-val)*100+'%';
     input.value=color(+hue.value,sat,val).toUpperCase();
   }
   function fromHex(hex){
     if(!/^#[a-f0-9]{6}$/i.test(hex))return;
     const [r,g,b]=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255);
     val=Math.max(r,g,b);const d=val-Math.min(r,g,b);sat=val?d/val:0;
     hue.value=d?((val===r?(g-b)/d:val===g?2+(b-r)/d:4+(r-g)/d)*60+360)%360:0;
     paint();input.value=hex;
   }
   fromHex(button.style.getPropertyValue('--swatch')?.match(/#[a-f0-9]{6}/i)?.[0]||'#ff8fbe');
   input.oninput=()=>fromHex(input.value);hue.oninput=paint;
   sv.onpointerdown=e=>{sv.setPointerCapture(e.pointerId);sv.onpointermove(e)};
   sv.onpointermove=e=>{if(!sv.hasPointerCapture(e.pointerId))return;const r=sv.getBoundingClientRect();
     sat=Math.min(1,Math.max(0,(e.clientX-r.left)/r.width));val=1-Math.min(1,Math.max(0,(e.clientY-r.top)/r.height));paint()};
 }
 one('.reset',p).onclick=()=>commit('');
 one('.ok',p).onclick=()=>{
   if(size&&(+input.value<8||+input.value>96)||!size&&!/^#[a-f0-9]{6}$/i.test(input.value)){input.focus();return}
   commit(size?Math.round(input.value)+'px':input.value);
 };
 input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();one('.ok',p).click()}};
 const r=button.getBoundingClientRect();
 p.style.left=Math.max(6,Math.min(r.left,innerWidth-p.offsetWidth-8))+'px';
 p.style.top=Math.max(6,r.bottom+p.offsetHeight+10>innerHeight?r.top-p.offsetHeight-6:r.bottom+6)+'px';
}
document.addEventListener('pointerdown',e=>{if(!panel?.contains(e.target)&&!pickerAnchor?.contains(e.target))panel?.remove()},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')panel?.remove()},true);
function bind(root){
 for(const input of root.querySelectorAll('input[data-color-command],#postTextColor,[data-inline-color]')){
   if(input.dataset.palette)continue;
   input.dataset.palette='1';
   const label=input.parentElement,highlight=input.dataset.colorCommand==='hiliteColor';
   const bindButton=(btn,prop)=>{
     btn.onmousedown=e=>{remember();e.preventDefault()};
     btn.onclick=e=>{e.preventDefault();e.stopPropagation();openPicker(btn,prop)};
   };
   const button=make('button','rt-paint',one('svg',label)?.outerHTML||'A');
   button.type='button';button.title=highlight?'Highlight':'Text color';button.style.setProperty('--swatch',input.value);
   label.before(button);label.style.setProperty('display','none','important');bindButton(button,highlight?'backgroundColor':'color');
   if(!highlight){
     const size=make('button','rt-size','Size');size.type='button';size.title='Font size';button.after(size);bindButton(size,'fontSize');
     if(!input.dataset.colorCommand){
       const marker=make('button','rt-paint','<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 14 16 3l5 5-11 11zM7 16l-4 5h6l1-2"/></svg>');marker.type='button';marker.title='Highlight';button.before(marker);bindButton(marker,'backgroundColor');
     }
   }
 }
}
bind(document);
new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)if(n.nodeType===1&&n.matches('label,[data-inline-editor],.inline-editor-toolbar,.post-card')||n.nodeType===1&&n.querySelector('[data-inline-color]'))bind(n)}).observe(document.body,{subtree:true,childList:true});

document.addEventListener('click',async e=>{
 const launch=e.target.closest('#rtTemplates,[data-description-templates]');
 if(!launch)return;
 const desc=document.getElementById(launch.dataset.descriptionTemplates||'');
 const d=modal('rt-library',`
   <header><strong>Bio templates</strong><button type="button" aria-label="Close">×</button></header>
   <div class="rt-categories"></div><input type="search" placeholder="Search templates" aria-label="Search templates">
   <div class="rt-library-grid"><nav aria-label="Templates"></nav><section>
   <article class="rt-bio"></article><details open><summary>Edit HTML</summary><textarea spellcheck="false" aria-label="HTML"></textarea></details>
   <div class="rt-colors" hidden>
     <div class="rt-sv" title="Saturation and brightness"><i></i></div>
     <div class="rt-color-tools"><div class="rt-swatches"></div>
       <input class="rt-hue" type="range" min="0" max="360" aria-label="Hue">
       <div class="rt-hex"><i></i><input aria-label="Hex color" maxlength="7" spellcheck="false"></div>
     </div></div>
   <footer><button type="button" disabled>Copy HTML</button><button type="button" disabled>Insert template</button></footer>
   </section></div><output>Loading…</output>
   <details hidden><summary>＋ Publish a template</summary><form>
   <select data-native-select="true" aria-label="Category"></select><input required maxlength="90" placeholder="Template name"><textarea required maxlength="60000" placeholder="HTML"></textarea>
   <button>Publish for everyone</button></form></details>`);
 const nav=one('nav',d),preview=one('article',d),code=one('textarea',d),search=one('input',d),status=one('output',d);
 const [copy,insert]=d.querySelectorAll('footer button'),form=one('form',d);
 one('header button',d).onclick=()=>d.close();d.onclose=()=>d.remove();
 let entries=[],category='All',activeColor=0,hue=0,sat=0;
 let favorites=new Set(),favoritesReady=false,changingFavorite=false;
 const tabs=one('.rt-categories',d),choice=one('select',form),square=one('.rt-sv',d),swatches=one('.rt-swatches',d),slider=one('.rt-hue',d),picker=one('.rt-hex input',d);
 let val=1;
 const drafts=new Map();
 let selected,removing=false;
 const favorite=make('button','rt-template-favorite','♡ Favorite');favorite.type='button';favorite.disabled=true;favorite.setAttribute('aria-pressed','false');
 copy.before(favorite);
 function paintFavorite(){const on=!!selected&&favorites.has(selected.id);favorite.disabled=!favoritesReady||!selected?.id||changingFavorite;favorite.setAttribute('aria-pressed',String(on));favorite.textContent=on?'♥ Favorited':'♡ Favorite'}
 favorite.onclick=async()=>{
   if(!selected?.id||!favoritesReady||changingFavorite)return;
   const entry=selected,enable=!favorites.has(entry.id);changingFavorite=true;paintFavorite();
   try{
     await RT.setTemplateFavorite(entry.id,enable);
     if(enable)favorites.add(entry.id);else favorites.delete(entry.id);
     draw();status.textContent=enable?'Saved to favorites.':'Removed from favorites.';
   }catch{status.textContent='Could not save your favorite. Please try again.'}
   finally{changingFavorite=false;paintFavorite()}
 };
 const remove=make('button','rt-delete-template','Delete template');
 remove.type='button';remove.disabled=true;
 remove.style.cssText='color:#ff95ae;border-color:#ff658a80';
 remove.onclick=async()=>{
   const entry=selected;
   if(!entry?.id||removing)return;
   if(!await RT.ask('Delete template?', 'Remove “'+entry.title+'” from the library for everyone? This cannot be undone. Existing bios and descriptions will stay unchanged.', 'Delete'))return;
   removing=true;remove.disabled=true;
   try{
     const deleted=await RT.deleteTemplate(entry.id);
     entries=entries.filter(t=>t.id!==entry.id);
     drafts.delete(entry);draw();
     status.textContent=deleted?'Template deleted.':'Template already removed.';
   }catch{status.textContent='Could not delete the template. Please try again.'}
   finally{removing=false;remove.disabled=!selected?.id}
 };
 for(const name of ['All','Favorites','Text','Panels','Buttons','Tables','Tags','Headings','Dividers','Image frames','Link buttons']){
   if(name!=='All'&&name!=='Favorites')choice.add(new Option(name,name));
   const b=make('button','',name);b.type='button';tabs.append(b);
   b.onclick=()=>{category=name;if(name!=='All'&&name!=='Favorites')choice.value=name;draw()};
 }
 // Only replace the selected color token in a style attribute, never text or fragment links.
 function tokens(){
   const out=[];
   for(const attr of code.value.matchAll(/\bstyle\s*=\s*(["'])(.*?)\1/gis)){
     for(const m of attr[0].matchAll(/#[a-f\d]{6}\b|#[a-f\d]{3}\b|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)/gi))
       out.push({start:attr.index+m.index,raw:m[0]});
   }
   return out;
 }
 function choose(i){
   activeColor=i;
   const buttons=[...swatches.children];
   buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
   const [r,g,b]=buttons[i].style.backgroundColor.match(/\d+/g).map(Number);
   const max=Math.max(r,g,b),delta=max-Math.min(r,g,b);
   sat=max?delta/max:0;
   hue=delta?((max===r?(g-b)/delta:max===g?2+(b-r)/delta:4+(r-g)/delta)*60+360)%360:0;
   val=max/255;slider.value=hue;
   picker.value='#'+[r,g,b].map(x=>x.toString(16).padStart(2,'0')).join('');
   syncColor();
 }
 function syncColor(){
   square.style.backgroundColor=color(hue,1,1);
   one('i',square).style.cssText='left:'+sat*100+'%;top:'+(1-val)*100+'%';
   one('.rt-hex i',d).style.backgroundColor=picker.value;
 }
 function repaint(){
   preview.innerHTML=RT.cleanBio(code.value);
   copy.disabled=insert.disabled=!preview.innerHTML.trim();
   if(selected)drafts.set(selected,code.value);
 }
 code.oninput=()=>{
   repaint();swatches.replaceChildren();
   tokens().forEach(({raw},i)=>{
     const btn=make('button','');btn.type='button';btn.style.backgroundColor=raw;btn.title=raw;btn.setAttribute('aria-label','Color '+(i+1)+' '+raw);
     btn.onclick=()=>choose(i);swatches.append(btn);
   });
   square.parentElement.hidden=!swatches.children.length;
   if(swatches.children.length)choose(0);
 };
 function paint(hex){
   const t=tokens()[activeColor];if(!t)return;
   code.setRangeText(hex,t.start,t.start+t.raw.length,'preserve');
   const btn=swatches.children[activeColor];btn.style.backgroundColor=hex;btn.title=hex;btn.setAttribute('aria-label','Color '+(activeColor+1)+' '+hex);picker.value=hex;syncColor();repaint();
 }
 picker.oninput=()=>{
   if(!/^#?[a-f0-9]{6}$/i.test(picker.value))return;
   paint('#'+picker.value.replace('#',''));choose(activeColor);
 };
 picker.onblur=()=>{if(swatches.children[activeColor])choose(activeColor)};
 slider.oninput=()=>{hue=+slider.value;paint(color(hue,sat,val))};
 square.onpointerdown=e=>{square.setPointerCapture(e.pointerId);square.onpointermove(e)};
 square.onpointermove=e=>{
   if(!square.hasPointerCapture(e.pointerId))return;
   const r=square.getBoundingClientRect();
   sat=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));
   val=1-Math.max(0,Math.min(1,(e.clientY-r.top)/r.height));
   paint(color(hue,sat,val));
 };
 function draw(){
   for(const b of tabs.children)b.setAttribute('aria-pressed',String(category===b.textContent));
   const prior=selected?.id;
   square.parentElement.hidden=true;selected=null;remove.disabled=true;paintFavorite();
   nav.replaceChildren();preview.replaceChildren();code.value='';copy.disabled=insert.disabled=true;
   for(const t of entries.filter(t=>(category==='All'||(category==='Favorites'?favorites.has(t.id):t.category===category))&&t.title.toLowerCase().includes(search.value.trim().toLowerCase()))){
     const b=make('button','');b.type='button';b.dataset.templateId=t.id;b.textContent=(favorites.has(t.id)?'♥ ':'')+t.title;
     b.onclick=()=>{
       for(const entry of nav.children)entry.setAttribute('aria-pressed',String(entry===b));
       selected=t;remove.disabled=removing||!t.id;code.value=drafts.get(t)??t.html;code.oninput();paintFavorite();
     };
     nav.append(b);
   }
   status.textContent=nav.children.length?'':'No matching templates';
   ([...nav.children].find(b=>b.dataset.templateId===prior)||nav.firstChild)?.click();
 }
 copy.onclick=async()=>{try{await navigator.clipboard.writeText(code.value);status.textContent='Copied'}catch{code.parentElement.open=true;code.select()}};
 insert.onclick=()=>{
   const raw=one('#bioHtmlEditor'),clean=RT.cleanBio(code.value);
   const block='<div style="padding:8px 0">'+clean+'</div>';
   if(desc){
     const prior=window.RTDescription(desc).aboutHtml;
     const next=[prior,block].filter(Boolean).join('\n\n');
     if(window.RTEditorMedia?!RTEditorMedia.bioWithinLimits(next):(desc.maxLength>0&&next.length>desc.maxLength)){status.textContent='Description is too long.';return}
     desc.value=next;desc.dispatchEvent(new Event('input',{bubbles:true}));d.close();desc.focus();return;
   }
   if(raw.classList.contains('active'))raw.setRangeText('\n\n'+block+'\n\n',raw.selectionStart,raw.selectionEnd,'end');
   else raw.value=one('#bioVisualEditor').innerHTML+'\n\n'+block;
   raw.dispatchEvent(new Event('input',{bubbles:true}));d.close();
 };
 const draftHtml=one('textarea',form),live=make('article','rt-bio');
 live.style.cssText='grid-column:1/-1;width:100%;max-height:42vh;overflow:auto;contain:paint';
 live.hidden=true;draftHtml.after(live);
 draftHtml.oninput=()=>{live.innerHTML=RT.cleanBio(draftHtml.value);live.hidden=!draftHtml.value.trim()};
 form.addEventListener('reset',()=>{live.hidden=true;live.replaceChildren()});
 search.oninput=draw;
 form.onsubmit=async ev=>{
   ev.preventDefault();const send=one('button',form);send.disabled=true;
   try{
     const title=one('input',form).value.trim(),html=RT.cleanBio(one('textarea',form).value.trim());
     if(!title||!html)throw Error();
     const [published]=await RT.publishTemplate(title,html,choice.value);category=published.category;entries.unshift(published);
     form.reset();form.parentElement.open=false;search.value='';draw();status.textContent='Published';
   }catch{status.textContent='Could not publish. Check the name and HTML.'}
   finally{send.disabled=false}
 };
 try{entries=await RT.templates();draw();try{favorites=new Set(await RT.templateFavorites());favoritesReady=RT.owner()!=='guest';draw()}catch{status.textContent='Could not load favorites.'}if(await RT.isAdmin()){form.parentElement.hidden=false;copy.after(remove)}}
 catch{status.textContent='Could not load template library.'}
});

// Store formatted descriptions separately from plain card text and search results.
window.RTDescription=field=>{
 const value=field.value.trim(),box=document.createElement('div');
 if(/<[a-z][^>]*>/i.test(value))box.innerHTML=RT.cleanBio(value);
 else{box.textContent=value;box.innerHTML=box.innerHTML.replace(/\n/g,'<br>')}
 return {aboutHtml:box.innerHTML,description:(box.innerText||box.textContent).trim().slice(0,500)};
};

// Preserve original metadata for PNG card import while using the cropped image for display.
async function crop(file){
 const url=URL.createObjectURL(file),img=new Image();img.src=url;
 try{
  await img.decode();
  const d=modal('rt-crop','<h3>Crop image</h3><canvas></canvas><div class="rt-ratios"><button data-r="0">Reset</button><button data-r="1">1:1</button><button data-r=".75">3:4</button><button data-r="1.77778">16:9</button></div><p>Drag any edge or corner to crop. Drag inside to move. Cropping an animation saves a still image.</p><div class="rt-decide"><button class="cancel">Cancel</button><button class="skip">Keep original</button><button class="ok">Crop</button></div>');
  const canvas=one('canvas',d),ctx=canvas.getContext('2d');
  const scale=Math.min(1000/img.width,950/img.height);
  const W=canvas.width=Math.max(1,Math.round(img.width*scale)),H=canvas.height=Math.max(1,Math.round(img.height*scale));
  let x,y,w,h,l=0,r=W,t=0,b=H,drag;
  const clamp=(v,min,max)=>Math.max(min,Math.min(v,max));
  function paint(){
    x=(l+r)/2/W;y=(t+b)/2/H;w=(r-l)*img.width/W;h=(b-t)*img.height/H;
    ctx.clearRect(0,0,W,H);ctx.drawImage(img,0,0,W,H);
    ctx.beginPath();ctx.rect(0,0,W,H);ctx.rect(l,t,r-l,b-t);
    ctx.fillStyle='#070311ad';ctx.fill('evenodd');
    const unit=W/(canvas.clientWidth||W);
    ctx.lineWidth=unit;ctx.strokeStyle='#ffffff66';ctx.beginPath();
    for(const f of [1/3,2/3]){
      const a=l+f*(r-l),c=t+f*(b-t);
      ctx.moveTo(a,t);ctx.lineTo(a,b);ctx.moveTo(l,c);ctx.lineTo(r,c);
    }
    ctx.stroke();ctx.strokeStyle=ctx.fillStyle='#ff70ac';ctx.lineWidth=2*unit;ctx.strokeRect(l,t,r-l,b-t);
    for(const a of [l,(l+r)/2,r])for(const c of [t,(b+t)/2,b]){
      if(a!==l&&a!==r&&c!==t&&c!==b)continue;
      const s=Math.min(13*unit,W,H);
      ctx.fillRect(clamp(a-s/2,0,W-s),clamp(c-s/2,0,H-s),s,s);
    }
  }
  for(const btn of d.querySelectorAll('[data-r]'))btn.onclick=()=>{
    const ratio=+btn.dataset.r||W/H;
    l=(W-Math.min(W,H*ratio))/2;r=W-l;t=(H-Math.min(H,W/ratio))/2;b=H-t;paint()
  };
  canvas.onpointerdown=e=>{
    if(drag)return;
    const rect=canvas.getBoundingClientRect(),u=W/rect.width,v=H/rect.height;
    const a=(e.clientX-rect.left)*u,c=(e.clientY-rect.top)*v;
    const edge=(p,start,end,k)=>Math.min(Math.abs(p-start),Math.abs(p-end))>18*k?0:p<(start+end)/2?-1:1;
    const i=edge(a,l,r,u),j=edge(c,t,b,v);
    if(!i&&!j&&(a<l||a>r||c<t||c>b))return;
    canvas.setPointerCapture(e.pointerId);
    drag={e,l,r,t,b,i,j,u,v}
  };
  canvas.onlostpointercapture=()=>drag=null;
  canvas.onpointermove=e=>{
    if(!drag||drag.e.pointerId!==e.pointerId)return;
    const {i,j,u,v}=drag,dx=(e.clientX-drag.e.clientX)*u,dy=(e.clientY-drag.e.clientY)*v;
    if(!i&&!j){
      const mx=clamp(dx,-drag.l,W-drag.r),my=clamp(dy,-drag.t,H-drag.b);
      l=drag.l+mx;r=drag.r+mx;t=drag.t+my;b=drag.b+my;
    }else{
      if(i<0)l=clamp(drag.l+dx,0,r-Math.min(32*u,drag.r-drag.l));
      if(i>0)r=clamp(drag.r+dx,l+Math.min(32*u,drag.r-drag.l),W);
      if(j<0)t=clamp(drag.t+dy,0,b-Math.min(32*v,drag.b-drag.t));
      if(j>0)b=clamp(drag.b+dy,t+Math.min(32*v,drag.b-drag.t),H);
    }
    paint()
  };
  paint();
  return await new Promise(resolve=>{
    let settled=false;
    const finish=result=>{if(settled)return;settled=true;if(d.open)d.close();d.remove();resolve(result);};
    d.onclose=()=>finish(null);
    d.oncancel=e=>{e.preventDefault();finish(null)};
    one('.cancel',d).onclick=()=>finish(null);
    const keep=one('.skip',d);
    if(file.size>5242880){keep.disabled=true;one('p',d).textContent='This image exceeds 5 MB. Crop it to fit the limit. Cropping an animation saves a still image.';}
    keep.onclick=()=>{if(file.size<=5242880)finish(file)};
    one('.ok',d).onclick=()=>{
      const out=document.createElement('canvas'),s=Math.min(1,2048/Math.max(w,h));
      out.width=Math.max(1,Math.round(w*s));out.height=Math.max(1,Math.round(h*s));
      const c=out.getContext('2d');c.imageSmoothingQuality='high';
      c.drawImage(img,x*img.width-w/2,y*img.height-h/2,w,h,0,0,out.width,out.height);
      out.toBlob(blob=>{
        if(!blob||blob.size>5242880){one('p',d).textContent='Crop exceeds 5 MB. Select a smaller area or keep the original.';return}
        if(settled)return;
        const result=new File([blob],String(file.name||'image').replace(/\.[^.]*$/,'')+'.webp',{type:blob.type});
        result.cardSource=file;finish(result);
      },'image/webp',.94);
    };
  });
 }finally{URL.revokeObjectURL(url)}
}
window.RTImageCrop=crop;
const replay=new WeakSet(),uploadBusy=new WeakSet();
const richUploadSelector='#bioVisualEditor,#bioHtmlEditor,#postEditor,.inline-rich-editor,.rt-editor-media-dialog,.rt-gif-picker,#commentEmojiPicker';
function uploadActive(input){
 const scope=input.dataset.rtImageScope?one(input.dataset.rtImageScope):document.body;
 const zone=input.dataset.rtImageZone?one(input.dataset.rtImageZone):input.parentElement;
 return Boolean(input.isConnected&&scope&&zone&&scope.contains(input)&&zone.getClientRects().length);
}
function clipboardFile(data){
 const image=f=>f&&/^image\//i.test(f.type);
 return [...(data?.files||[])].find(image)||[...(data?.items||[])].filter(i=>i.kind==='file').map(i=>i.getAsFile()).find(image);
}
function uploadInputFor(event,drop=false){
 const target=event.target,focus=document.activeElement;
 if(target.closest?.(richUploadSelector)||(!drop&&focus?.closest?.(richUploadSelector))||target.closest?.('.rt-image-paste'))return null;
 const inputs=[...document.querySelectorAll('input[data-rt-image-input]')].filter(uploadActive);
 const modal=target.closest?.('dialog[open],.modal-backdrop.open')||focus?.closest?.('dialog[open],.modal-backdrop.open')||one('dialog[open],.modal-backdrop.open');
 const eligible=inputs.filter(input=>!modal||modal.contains(input));
 const direct=eligible.find(input=>{
   const zone=one(input.dataset.rtImageZone);
   return zone&&(zone.contains(target)||(!drop&&zone.contains(focus)))||
      target.closest?.('[data-rt-image-paste]')?.dataset.rtImagePaste===input.id;
 });
 if(direct||drop)return direct||null;
 // Route only to the visible field in the current form.
 const scoped=eligible.filter(input=>{
   const scope=one(input.dataset.rtImageScope);
   return scope&&(modal?modal.contains(input):scope.contains(target)||scope.contains(focus));
 });
 return scoped.length===1?scoped[0]:null;
}
function uploadNotice(message){
 if(typeof window.showToast==='function')window.showToast(message);
 else window.RT?.ask?.('Image upload',message,'OK');
}
async function applyUpload(input,file){
 if(!file||!uploadActive(input)||uploadBusy.has(input))return;
 input.value='';
 if(!/^image\/(?:png|jpeg|webp|gif|bmp|x-ms-bmp|avif|heic|heif|tiff)$/i.test(file.type)||file.size>30*1024*1024){
   uploadNotice('Choose a supported image under 30 MB. The cropped image must be under 5 MB.');return;
 }
 uploadBusy.add(input);
 try{
   const result=await crop(file);
   if(!result||!uploadActive(input))return;
   const dt=new DataTransfer();dt.items.add(result);input.files=dt.files;
   const event=new Event('change',{bubbles:true});replay.add(event);input.dispatchEvent(event);input.value='';
 }catch{uploadNotice('Could not open this image. Choose a browser-supported image.');}
 finally{uploadBusy.delete(input)}
}
function openPasteDialog(input){
 if(!uploadActive(input)||uploadBusy.has(input))return;
 const d=modal('rt-image-paste','<h3>Paste image</h3><p>Copy an image, then paste here using Ctrl+V or your device’s Paste action.</p><textarea rows="3" aria-label="Paste image from clipboard" placeholder="Paste image here…"></textarea><p class="rt-paste-status" role="status"></p><div class="rt-decide"><button type="button" class="cancel">Cancel</button><button type="button" class="ok">Choose file</button></div>');
 d.dataset.input=input.id;d.onclose=()=>d.remove();
 one('.cancel',d).onclick=()=>d.close();
 one('.ok',d).onclick=()=>{d.close();input.click()};
 one('textarea',d).focus();
}
document.addEventListener('click',async e=>{
 const button=e.target.closest?.('[data-rt-image-paste]');
 if(!button)return;
 e.preventDefault();
 const input=document.getElementById(button.dataset.rtImagePaste);
 if(!input||!uploadActive(input)||uploadBusy.has(input))return;
 if(window.RTImageSource?.open(input,{clipboard:true}))return;
 button.disabled=true;
 try{
   if(navigator.clipboard?.read){
     const items=await navigator.clipboard.read();
     for(const item of items){
       const type=item.types.find(t=>t.startsWith('image/'));
       if(type){const blob=await item.getType(type);await applyUpload(input,new File([blob],'Clipboard image.'+type.split('/')[1],{type}));return;}
     }
   }
 }catch{}
 finally{button.disabled=false}
 openPasteDialog(input);
});
window.addEventListener('dragover',e=>{
 if(uploadInputFor(e,true)&&[...(e.dataTransfer?.types||[])].includes('Files'))e.preventDefault();
},true);
for(const name of ['change','drop','paste'])window.addEventListener(name,async e=>{
 if(replay.has(e))return;
 const manual=e.target.closest?.('.rt-image-paste');
 if(name==='paste'&&manual){
   e.preventDefault();e.stopImmediatePropagation();
   const input=document.getElementById(manual.dataset.input),file=clipboardFile(e.clipboardData);
   if(!file){one('.rt-paste-status',manual).textContent='Clipboard does not contain an image. Copy the image itself.';return;}
   manual.close();if(input)await applyUpload(input,file);return;
 }
 const bound=name==='change'&&e.target.matches?.('input[data-rt-image-input]')?e.target:name!=='change'?uploadInputFor(e,name==='drop'):null;
 if(bound){
   const image=name==='change'?e.target.files?.[0]:clipboardFile(name==='paste'?e.clipboardData:e.dataTransfer);
   if(image){e.preventDefault();e.stopImmediatePropagation();await applyUpload(bound,image);return;}
 }
 if(e.target.id==='jsonCard'||e.target.id==='commentGifFile'||e.target.closest?.('[data-rt-editor-file],.rt-editor-media-dialog,.rt-gif-picker,#commentEmojiPicker')||((name==='paste'||name==='drop')&&(e.target.closest?.('#bioVisualEditor,#bioHtmlEditor,#postEditor,.inline-rich-editor')||document.activeElement?.closest?.('#bioVisualEditor,#bioHtmlEditor,#postEditor,.inline-rich-editor'))))return;
 const el=e.target,files=[...(el.files||e.clipboardData?.files||e.dataTransfer?.files||[])];
 const eligible=f=>f.type.startsWith('image/')&&f.type!=='image/gif'&&f.size<=5242880;
 if(!files.some(eligible)||files.some(f=>f.type.startsWith('image/')&&f.size>5242880))return;
 e.preventDefault();e.stopImmediatePropagation();
 const dt=new DataTransfer();
 for(const f of files){
   let result=f;
   if(eligible(f))try{result=await crop(f)}catch{result=f}
   if(result)dt.items.add(result);
 }
 if(name==='change')el.files=dt.files;
 if(name==='paste'&&el.closest('#bioVisualEditor')&&dt.files[0]?.type.startsWith('image/')){
   const r=new FileReader();r.onload=()=>{one('#bioVisualEditor').focus();document.execCommand('insertImage',false,r.result)};r.readAsDataURL(dt.files[0]);return;
 }
 if(!dt.files.length)return;
 const event=new Event(name,{bubbles:true,cancelable:true});
 if(name!=='change')Object.defineProperty(event,name==='paste'?'clipboardData':'dataTransfer',{value:dt});
 replay.add(event);el.dispatchEvent(event);
},true);
async function cropUrl(src){
 if(!/^https:\/\/|^data:image\//i.test(src))throw Error();
 const res=await fetch(src,{credentials:'omit',referrerPolicy:'no-referrer'});
 if(!res.ok||Number(res.headers.get('content-length'))>5242880)throw Error();
 const blob=await res.blob();
 if(blob.size>5242880||!blob.type.startsWith('image/'))throw Error();
 const result=await crop(blob);
 if(!result||result===blob)return;
 return new Promise((ok,no)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=no;reader.readAsDataURL(result)});
}
function cropError(){RT.ask('Image unavailable','Use an image file up to 5 MB. Some sites block editing linked images.','OK','Close')}
for(const field of document.querySelectorAll('#customBgUrlInput,#profAvatarUrl,#personaAvatarUrl,#bannerUrlInput,#bioInlineInput')){
 const btn=make('button','rt-full-btn','Crop');btn.type='button';field.after(btn);
 const update=()=>btn.hidden=!field.value.trim()||field.id==='bioInlineInput'&&!field.placeholder.includes('image');
 field.addEventListener('input',update);update();
 btn.onclick=async()=>{
   try{
    const url=await cropUrl(field.value.trim());if(!url)return;
    field.value=url;field.dispatchEvent(new Event('input',{bubbles:true}));
    if(field.id==='bioInlineInput')one('#bioInlineApply').click();
   }catch{cropError()}
 };
}
document.addEventListener('dblclick',async e=>{
 const img=e.target.closest('#bioVisualEditor img');if(!img)return;
 try{const src=await cropUrl(img.src);if(src){img.src=src;one('#bioVisualEditor').dispatchEvent(new Event('input'))}}catch{cropError()}
});
})();

// Character tags have several renderers, including the search suggestions.
(()=>{
 const tags='.char-tag,.selected-tag-chip,.pf-tag-btn,#availableTagsList,.tags,.tag-pill,.tags-option-btn,.preview-tag,.hero-tag,.home-selected-chip,.home-tag-opt,.bot-tags,.char-tags,.tag-chip,.tag-option,.tag-badge,.tag-list,.tag-filter,#toggleMusicTagBtn,[data-tag]';
 function decorate(root){
   const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
   const matches=[];
   while(walker.nextNode()){
     const n=walker.currentNode;
     if(!/^(?:\s*Add )?[^a-z0-9]*music(?:ofthorns)?(?:\s*✓)?\s*$/i.test(n.data))continue;
     const el=n.parentElement;
     if(!el?.closest(tags)||el.closest('.rt-bio,[contenteditable],option')||n.previousSibling?.classList?.contains('thorn-music'))continue;
     matches.push(n);
   }
   for(const n of matches){
     const icon=new Image(18,18);icon.className='thorn-music';icon.alt='';
     icon.src='https://i.postimg.cc/Rhr5Y83Y/f6513532-3b69-439f-97a2-f2d6fb4ddf09.webp';
     const before=/Add /i.test(n.data)?'Add ':'',after=n.data.includes('✓')?' ✓':'';
     n.replaceWith(before,icon,' MusicOfThorns'+after);
   }
 }
 decorate(document.body);
 new MutationObserver(records=>{
   for(const record of records)for(const n of record.addedNodes){
     if(n.nodeType===1&&!n.matches('img,script,style,.rt-bio'))decorate(n);
     else if(n.nodeType===3&&/music/i.test(n.data)&&record.target.closest?.(tags))decorate(record.target);
   }
 }).observe(document.body,{childList:true,subtree:true});
})();

