/* Global character tag cosmetics; previews are local to the moderator's tab. */
(()=>{
'use strict';
if(window.RTCharacterThemes)return;
const marker='[data-rt-character-theme]',storageKey='rt-character-tag-editor-v1';
const fields=['card_code','bio_code','title_code','author_code','stats_code','banner_code'];
const slots={card_code:'card',bio_code:'bio',title_code:'title',author_code:'author',stats_code:'stats',banner_code:'banner'};
const normalize=v=>String(v||'').trim().replace(/^#+/,'').trim().replace(/\s+/gu,'_').toLowerCase();
const byPriority=(a,b)=>(Number(b.priority)||0)-(Number(a.priority)||0)||String(a.tag).localeCompare(String(b.tag));
let rows=[],staff=false,editor=null,button=null,formState=null,scheduled=false,loadError=false,savePending=false,cachedOwner='';
const bioOriginal=new WeakMap();
const mounted=new WeakMap();
const getCosmetics=()=>window.RTCosmetics;
const empty=()=>({tag:'',tag_icon:'',card_code:'',bio_code:'',title_code:'',author_code:'',stats_code:'',banner_code:'',bio_color:null,priority:0,enabled:true});
const defaultState=()=>({open:false,oldTag:null,preview:true,all:false,draft:empty(),position:null});
function readState(){
 try{const item=JSON.parse(sessionStorage.getItem(storageKey)||'null');if(item?.owner===cachedOwner&&item?.state?.draft)return {...defaultState(),...item.state,draft:{...empty(),...item.state.draft}};}catch{}
 return defaultState();
}
function persist(){if(staff)try{sessionStorage.setItem(storageKey,JSON.stringify({owner:cachedOwner,state:formState}));}catch{}}
function themedRows(){
 const active=rows.filter(r=>r.enabled!==false);
 if(staff&&formState?.open&&formState.preview&&normalize(formState.draft.tag)){
  const draft={...formState.draft,tag:normalize(formState.draft.tag),enabled:true};
  try{draft.tag_icon=getCosmetics()?.sanitizeTagIcon(draft.tag_icon)||'';}catch{draft.tag_icon='';}
  return [draft,...active.filter(r=>r.tag!==formState.oldTag&&r.tag!==draft.tag)].sort(byPriority);
 }
 return active.sort(byPriority);
}
function pick(tags,list=themedRows(),editorPreview=false){
 const matched=new Set((Array.isArray(tags)?tags:[]).map(normalize));
 if(staff&&formState?.open&&formState.preview&&(normalize(formState.draft.tag)||(editorPreview&&fields.some(key=>formState.draft[key]))||(editorPreview&&formState.draft.bio_color))&&(editorPreview||formState.all||matched.has(normalize(formState.draft.tag))))return {...formState.draft,tag:normalize(formState.draft.tag)};
 return list.find(r=>matched.has(r.tag))||null;
}
function clearBioColor(target){
 const prior=bioOriginal.get(target);if(!prior)return;
 target.classList.toggle('is-light-bio',prior.light);
 bioOriginal.delete(target);
}
function themeNode(target,list){
 const engine=getCosmetics();if(!engine?.renderTagSlot)return;
 let info;try{info=JSON.parse(target.dataset.rtCharacterTheme);}catch{return;}
 const editorPreview=target.dataset.rtTagEditorPreview==='true',colorOnly=target.dataset.rtTagBioColorOnly==='true';
 const row=pick(info.tags,list,editorPreview),prev=mounted.get(target);
  const draftPreview=staff&&formState?.open&&formState.preview&&row&&row.tag===normalize(formState.draft.tag)&&(editorPreview||formState.all||(Array.isArray(info.tags)&&info.tags.some(tag=>normalize(tag)===row.tag)));
 const sig=JSON.stringify([info,colorOnly,!!draftPreview,row?.tag,row?.card_code,row?.bio_code,row?.title_code,row?.author_code,row?.bio_color,row?.stats_code,row?.banner_code]);
 // New card descendants can be mounted before the shared script arrives.
 if(prev?.sig===sig)return;
 mounted.set(target,{sig});
 if(['stats','banner','title','author'].includes(info.kind)){
  const field=info.kind+'_code';
  engine.renderTagSlot(target,row?.[field],info.kind);return;
 }
 if(info.kind==='bio'){
  engine.clearTagSlot(target);clearBioColor(target);
  const legacyColor=String(info.color||'').toUpperCase();
  const override=!draftPreview&&(info.override===true||(info.override===undefined&&legacyColor&&legacyColor!=='#122D23'&&legacyColor!=='#131F1B'));
  const background=RT.tagBioColor(row?.bio_color),color=background?.value||'';
  if(row&&background&&!override){bioOriginal.set(target,{light:target.classList.contains('is-light-bio')});target.classList.toggle('is-light-bio',background.light);}
  engine.renderTagSlot(target,colorOnly?'':row?.bio_code,'bio',{color,colorOverride:!!override,editorBio:editorPreview});
  return;
 }
 engine.renderTagSlot(target,row?.card_code,'card');
 const title=target.querySelector('.bot-title,.char-card-name,#previewName,#fsCardTitle,[data-rt-tag-title]');
 const author=target.querySelector('.bot-author-btn,.rt-tag-author-label,#previewAuthor,#fsMetaAuthor,[data-rt-tag-author]');
 engine.renderTagSlot(title,row?.title_code,'title');
 engine.renderTagSlot(author,row?.author_code,'author');
}
function reconcile(){
 scheduled=false;const list=themedRows();window.RosethornTagVisual?.setIcons(list);
 if(!getCosmetics()?.renderTagSlot)return;
 document.querySelectorAll(marker).forEach(n=>themeNode(n,list));
}
function schedule(){if(!scheduled){scheduled=true;requestAnimationFrame(reconcile);}}
function refresh(){
 document.querySelectorAll(marker).forEach(n=>mounted.delete(n));schedule();
}
window.RTCharacterThemes={rules:()=>rows.filter(r=>r.enabled!==false).slice().sort(byPriority),pick:tags=>pick(tags),refresh};
function make(tag,opts={},children=[]){
 const el=document.createElement(tag);for(const [key,value] of Object.entries(opts)){if(key==='text')el.textContent=value;else if(key==='class')el.className=value;else if(key==='checked')el.checked=value;else if(key==='value')el.value=value;else el.setAttribute(key,value);}
 for(const child of children)el.append(child);return el;
}
function installStyles(){
 if(document.getElementById('rt-tag-editor-style'))return;
 const style=make('style',{id:'rt-tag-editor-style'});
 style.textContent=
 '.rt-tag-author-label{font-size:12px;line-height:1.35;color:inherit;opacity:.78;min-width:0;overflow-wrap:anywhere;}'+
 '#rtTagStylesButton{position:fixed;right:14px;bottom:62px;z-index:501;border:1px solid #ff85b4;background:#182c25;color:#ffafcb;border-radius:20px;padding:9px 16px;font:inherit;cursor:pointer;box-shadow:0 6px 20px #0006;}'+
 '#rtTagStylesEditor{position:fixed;z-index:12000;width:min(460px,calc(100vw - 20px));max-height:calc(100dvh - 24px);top:12px;right:12px;display:flex;flex-direction:column;border:1px solid #94546b;border-radius:16px;background:#10251eea;color:#fff0f8;box-shadow:0 16px 70px #000a;backdrop-filter:blur(16px);font:13px/1.4 system-ui,sans-serif;overflow:hidden;}'+
 '#rtTagStylesEditor[hidden]{display:none!important;}#rtTagStylesEditor *{box-sizing:border-box;}'+
 '.rt-tag-editor-head{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:11px 12px;border-bottom:1px solid #ffffff20;cursor:grab;touch-action:none;user-select:none;}.rt-tag-editor-head strong{font-size:16px;}.rt-tag-editor-head button{cursor:pointer;}'+
 '.rt-tag-editor-body{display:grid;gap:9px;overflow:auto;overscroll-behavior:contain;padding:12px;min-height:0;}'+
 '#rtTagStylesEditor button,#rtTagStylesEditor input,#rtTagStylesEditor select,#rtTagStylesEditor textarea{font:inherit;color:inherit;border:1px solid #ffffff28;border-radius:8px;background:#0b1c16;padding:8px;min-width:0;}'+
 '#rtTagStylesEditor input[type=checkbox]{accent-color:#ff2f87;}#rtTagStylesEditor textarea{display:block;width:100%;height:100px;resize:vertical;font:12px/1.4 ui-monospace,monospace;white-space:pre;tab-size:2;}'+
 '.rt-tag-editor-row{display:flex;gap:7px;align-items:center;flex-wrap:wrap;}.rt-tag-editor-row>*{min-width:0;}.rt-tag-editor-row select{flex:1;}.rt-tag-editor-label{display:grid;gap:4px;}.rt-tag-editor-label>span{font-weight:600;}.rt-tag-editor-status{color:#ffb6d2;white-space:pre-wrap;overflow-wrap:anywhere;}.rt-tag-editor-note{color:#b4c9bf;font-size:12px;margin:0;}'+
 '#rtTagStylesEditor .rt-tag-save{background:#ff2f87;border-color:#ff2f87;color:white;flex:1;font-weight:650;}#rtTagStylesEditor button{cursor:pointer;}#rtTagStylesEditor button:disabled{opacity:.55;cursor:wait;}'+
 '#rtTagStylesEditor details{border:1px solid #ffffff20;border-radius:9px;padding:7px;}#rtTagStylesEditor summary{cursor:pointer;font-weight:650;}#rtTagStylesEditor details textarea{margin-top:7px;}'+
 '@media(max-width:600px){#rtTagStylesEditor{width:min(420px,calc(100vw - 16px));max-height:calc(100dvh - 16px);}#rtTagStylesButton{bottom:62px;right:12px;}}';
 document.head.append(style);
}
function renderEditor(){
 if(!staff||!editor)return;
 editor.hidden=!formState.open;if(editor.hidden)return;
 const draft=formState.draft;
 const select=editor.querySelector('[data-field=existing]');select.replaceChildren(make('option',{value:'',text:'+ New tag style'}));
 for(const row of rows.slice().sort(byPriority))select.append(make('option',{value:row.tag,text:'#'+row.tag+(row.enabled?'':' · Draft')}));
 select.value=formState.oldTag||'';
 for(const key of ['tag','tag_icon','priority','bio_color',...fields]){
  const el=editor.querySelector('[data-field="'+key+'"]');el.value=draft[key]??'';
 }
 renderIconPreview();
 for(const key of ['enabled','preview','all'])editor.querySelector('[data-field="'+key+'"]').checked=key==='enabled'?draft.enabled!==false:!!formState[key];
 editor.querySelector('[data-action=delete]').disabled=!formState.oldTag||savePending;
 editor.querySelector('[data-action=save]').disabled=savePending||loadError;
 if(loadError)status('Could not load tag styles. Reopen or refresh the page before saving.');
 if(formState.position)place(formState.position.x,formState.position.y);
}
function renderIconPreview(){
 const node=editor?.querySelector('[data-tag-icon-preview]');if(!node)return;
 node.replaceChildren();
 try{
  const icon=getCosmetics()?.sanitizeTagIcon(formState.draft.tag_icon);
  if(!icon){node.textContent='#'+(normalize(formState.draft.tag)||'tag');return;}
  if(/^(?:https:|data:image\/)/i.test(icon)){const img=make('img',{src:icon,alt:'',width:'22',height:'22',referrerpolicy:'no-referrer'});img.style.cssText='object-fit:contain;vertical-align:middle;flex:0 0 22px';node.append(img);}
  else node.append(icon);
  node.append(' '+(normalize(formState.draft.tag)||'tag'));
 }catch{node.textContent='Invalid icon';}
}
async function loadTagIcon(file){
 if(!file)return;
 if(file.size>2*1024*1024)throw Error('Choose a PNG or SVG up to 2 MB.');
 if(file.type==='image/svg+xml'||/\.svg$/i.test(file.name))return getCosmetics().sanitizeTagIcon(await file.text());
 if(file.type!=='image/png'&&!/\.png$/i.test(file.name))throw Error('Choose a PNG or SVG file.');
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=url;await img.decode();
  if(!img.naturalWidth||!img.naturalHeight)throw Error('Invalid PNG.');
  const ratio=Math.min(1,96/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  return getCosmetics().sanitizeTagIcon(canvas.toDataURL('image/png'));
 }finally{URL.revokeObjectURL(url);}
}
function status(text){const node=editor?.querySelector('.rt-tag-editor-status');if(node)node.textContent=text;}
function place(x,y){
 if(!editor||editor.hidden)return;
 const maxX=Math.max(4,innerWidth-editor.offsetWidth-4),maxY=Math.max(4,innerHeight-editor.offsetHeight-4);
 editor.style.left=Math.max(4,Math.min(maxX,x))+'px';editor.style.top=Math.max(4,Math.min(maxY,y))+'px';editor.style.right='auto';
}
function setOpen(value){formState.open=value;persist();renderEditor();if(button)button.setAttribute('aria-expanded',String(value));schedule();if(value)reloadStyles();}
function choose(tag){
 const row=rows.find(r=>r.tag===tag);formState.oldTag=row?.tag||null;formState.draft=row?{...row}:empty();formState.all=false;persist();renderEditor();status('');schedule();
}
function validate(){
 const draft=formState.draft,tag=normalize(draft.tag);
 if(!/^\S{2,26}$/u.test(tag)||tag.includes('#'))throw Error('Use a hashtag of 2–26 characters, without spaces.');
 const background=RT.tagBioColor(draft.bio_color);if(String(draft.bio_color??'').trim()&&!background)throw Error('Bio color must be #RRGGBB or a CSS gradient with at least two HEX color stops.');
 if(!getCosmetics()?.validateTagCode)throw Error('Cosmetics engine is still loading.');
 for(const field of fields){try{getCosmetics().validateTagCode(draft[field],slots[field]);}catch(e){throw Error(field.replace('_code','')+': '+e.message);}}
 return {...draft,tag,tag_icon:getCosmetics().sanitizeTagIcon(draft.tag_icon)||null,bio_color:background?.value||null,priority:Math.max(-10000,Math.min(10000,Math.trunc(Number(draft.priority)||0)))};
}
async function save(){
 if(savePending||loadError)return;
 try{
  const value=validate();savePending=true;renderEditor();status('Saving…');
  const old=formState.oldTag||rows.find(row=>row.tag===value.tag)?.tag||null,saved=await RT.saveCharacterTagStyle(old,value);
  rows=rows.filter(r=>r.tag!==old&&r.tag!==saved.tag);rows.push(saved);
  formState.oldTag=saved.tag;formState.draft={...saved};formState.all=false;persist();status(saved.enabled?'Saved for everyone.':'Saved as an unpublished style.');
 }catch(e){status(e.message||'Could not save tag style.');}
 finally{savePending=false;renderEditor();schedule();}
}
async function remove(){
 if(!formState.oldTag||savePending)return;
 if(!await RT.ask('Delete tag style?','The hashtag stays on characters; only its cosmetics are removed.','Delete'))return;
 try{savePending=true;renderEditor();await RT.deleteCharacterTagStyle(formState.oldTag);rows=rows.filter(r=>r.tag!==formState.oldTag);choose('');status('Style deleted.');}
 catch(e){status(e.message||'Could not delete the style.');}finally{savePending=false;renderEditor();schedule();}
}
function createEditor(){
 installStyles();
 button=make('button',{id:'rtTagStylesButton',type:'button',text:'Tag styles','aria-controls':'rtTagStylesEditor','aria-expanded':String(formState.open)});
 button.addEventListener('click',()=>setOpen(!formState.open));document.body.append(button);
 editor=make('section',{id:'rtTagStylesEditor',role:'region','aria-label':'Character tag styles'});
 const close=make('button',{type:'button',text:'×','aria-label':'Close editor'});
 close.addEventListener('click',()=>setOpen(false));
 const header=make('div',{class:'rt-tag-editor-head'},[make('strong',{text:'Character tag styles'}),close]);
 const existing=make('select',{'data-field':'existing','data-native-select':'true','aria-label':'Saved styles'});existing.addEventListener('change',()=>choose(existing.value));
 const fresh=make('button',{type:'button',text:'New'});fresh.addEventListener('click',()=>choose(''));
 const body=make('div',{class:'rt-tag-editor-body'},[make('div',{class:'rt-tag-editor-row'},[existing,fresh])]);
 const label=(title,el)=>make('label',{class:'rt-tag-editor-label'},[make('span',{text:title}),el]);
 const input=(key,opts={})=>make('input',{'data-field':key,...opts});
 const check=(key,title)=>make('label',{class:'rt-tag-editor-row'},[input(key,{type:'checkbox'}),make('span',{text:title})]);
 const iconField=make('textarea',{'data-field':'tag_icon','aria-label':'Tag icon',placeholder:'🎄, https://…/icon.png or <svg>…</svg>',maxlength:'100000',spellcheck:'false',rows:'2',style:'min-height:54px;max-height:100px'});
 const iconFile=make('input',{type:'file',accept:'image/png,image/svg+xml,.png,.svg','aria-label':'Upload PNG or SVG icon'});
 const iconPreview=make('span',{'data-tag-icon-preview':'true',class:'rt-tag-editor-row'});
 const clearIcon=make('button',{type:'button',text:'Clear icon'});
 iconFile.addEventListener('change',async()=>{const file=iconFile.files[0];iconFile.value='';if(!file)return;try{formState.draft.tag_icon=await loadTagIcon(file);iconField.value=formState.draft.tag_icon;renderIconPreview();persist();status('Unsaved icon · preview is local.');schedule();}catch(e){status(e.message);}});
 clearIcon.addEventListener('click',()=>{iconField.value='';formState.draft.tag_icon='';persist();renderIconPreview();schedule();});
 body.append(label('Hashtag',input('tag',{placeholder:'#MidnightHearth',maxlength:'27'})),
  label('Tag icon (emoji / PNG / SVG)',iconField),make('div',{class:'rt-tag-editor-row'},[iconFile,clearIcon]),iconPreview,
  make('div',{class:'rt-tag-editor-row'},[label('Priority',input('priority',{type:'number',min:'-10000',max:'10000',step:'1'})),check('enabled','Published')]),
  label('Default bio color (optional)',input('bio_color',{placeholder:'#182A44 or linear-gradient(180deg, #233B9A, #4BA8FF)',maxlength:'1000',spellcheck:'false'})),
  make('p',{class:'rt-tag-editor-note',text:'Use HTML, CSS, inline SVG and HTTPS images/GIFs (img or CSS url). The highest priority matching tag wins. Default bio accepts HEX or a CSS gradient with HEX stops. The author can override it.'}));
 const labels={card_code:['Character card — all pages','.rt-tag-card { border: 1px solid gold; box-shadow: 0 0 14px #cba35a66; }'],bio_code:['Bio decoration','.rt-tag-bio { border: 1px solid gold; }'],title_code:['Character name','.rt-tag-title { color: gold; font-family: Georgia; }'],author_code:['Author nickname','.rt-tag-author { color: #ffc0dc; font-family: Georgia; }'],stats_code:['Character statistics','.rt-tag-stats { border: 1px solid gold; box-shadow: 0 0 12px #fae09466; }\n.rt-tag-stats .stat-value { color: gold; }'],banner_code:['Bottom banner decoration','.rt-tag-banner-edge { --rt-banner-edge-height: 36px; --rt-banner-edge-offset: 0px; background: repeating-linear-gradient(90deg, transparent 0 20px, #f8d895 21px 24px, transparent 25px 42px); }']};
 for(const field of fields){
  const [title,example]=labels[field],area=make('textarea',{'data-field':field,'aria-label':title,placeholder:example,spellcheck:'false',maxlength:'30000'});
  const details=make('details',{},[make('summary',{text:title}),area]);if(field==='card_code')details.open=true;body.append(details);
 }
 body.append(make('p',{class:'rt-tag-editor-note',text:'For text templates use {{name}} or data-slot="name". On Create Character, the open editor previews the current draft even before the tag is saved. Scripts and interactive HTML are blocked.'}),
 make('div',{class:'rt-tag-editor-row'},[check('preview','Live preview'),check('all','Preview all characters')]),
 make('div',{class:'rt-tag-editor-status',role:'status','aria-live':'polite'}));
 const saveBtn=make('button',{type:'button','data-action':'save',class:'rt-tag-save',text:'Save style'}),delBtn=make('button',{type:'button','data-action':'delete',text:'Delete'});
 saveBtn.addEventListener('click',save);delBtn.addEventListener('click',remove);
 body.append(make('div',{class:'rt-tag-editor-row'},[saveBtn,delBtn]));
 body.addEventListener('input',e=>{
  const field=e.target.dataset.field;if(!field||field==='existing')return;
  if(field==='preview'||field==='all')formState[field]=e.target.checked;
  else formState.draft[field]=field==='enabled'?e.target.checked:field==='priority'?Number(e.target.value)||0:e.target.value;
  persist();if(field==='tag'||field==='tag_icon')renderIconPreview();status('Unsaved changes · preview is local.');
  // Debounce compilation while pasting or typing CSS.
  clearTimeout(editor._tagTimer);editor._tagTimer=setTimeout(()=>{if(fields.includes(field)&&formState.preview){try{getCosmetics()?.validateTagCode?.(formState.draft[field],slots[field]);}catch(error){status(field.replace('_code','')+': '+error.message);}}schedule();},130);
 });
 editor.append(header,body);document.body.append(editor);
 let drag=null;
 header.addEventListener('pointerdown',e=>{
  if(e.target.closest('button'))return;
  const r=editor.getBoundingClientRect();drag={id:e.pointerId,x:e.clientX-r.left,y:e.clientY-r.top};
  header.setPointerCapture(e.pointerId);e.preventDefault();
 });
 header.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId)place(e.clientX-drag.x,e.clientY-drag.y);});
 function endDrag(e){if(drag?.id!==e.pointerId)return;const r=editor.getBoundingClientRect();formState.position={x:r.left,y:r.top};drag=null;persist();}
 header.addEventListener('pointerup',endDrag);header.addEventListener('pointercancel',endDrag);
 window.addEventListener('resize',()=>{if(!editor.hidden&&formState.position)place(formState.position.x,formState.position.y);});
 renderEditor();
}
async function reloadStyles(){
 if(!staff||savePending)return;
 try{const next=await RT.characterTagStyles(true);if(savePending)return;rows=next;loadError=false;renderEditor();schedule();}catch(e){status('Could not reload saved styles. Try opening the editor again.');}
}
async function load(){
 try{staff=await RT.isAdmin().catch(()=>false);cachedOwner=String(RT.owner()||'');if(staff)formState=readState();rows=await RT.characterTagStyles(staff);loadError=false;}catch(e){loadError=true;console.warn('Tag styles unavailable:',e.message);}
 installStyles();if(staff)createEditor();schedule();
 // Re-read published styles on a new visit/focus; drafts never leave the tab.
 let last=Date.now();
 document.addEventListener('visibilitychange',async()=>{if(document.hidden||Date.now()-last<30000||savePending)return;last=Date.now();try{rows=await RT.characterTagStyles(staff);loadError=false;renderEditor();schedule();}catch{}});
}
function start(){
 new MutationObserver(records=>{
  for(const record of records){
   if(record.type==='attributes'){mounted.delete(record.target);schedule();return;}
   if([...record.addedNodes].some(n=>n.nodeType===1&&(n.matches(marker)||n.querySelector(marker)))){schedule();return;}
  }
 }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-rt-character-theme']});
 const engine=document.getElementById('rtShopCosmeticsScript');
 if(engine&&!getCosmetics()?.renderTagSlot)engine.addEventListener('load',schedule,{once:true});
 window.addEventListener('pageshow',schedule);load();
}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
