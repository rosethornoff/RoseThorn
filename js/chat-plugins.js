window.createChatPlugins=({chatId,context,refresh,alertError,expand})=>{
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n};
 const btn=(title,fn)=>{const b=el('button',title);b.type='button';b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){alertError(e.message)}finally{b.disabled=false}};return b};
 const pluginDialog=window.rtChatQuestion;
 const panel=document.getElementById('pluginsPanel'),dialog=document.getElementById('optionsDialog');
 const account=RT.owner(),legacyPrefix='rt.plugins.v1:'+account+':',prefix=legacyPrefix+chatId;
 const accountPrefix='rt.plugins.v2:'+account,referencePrefix=accountPrefix+':refs';
 const refIds=Array.from({length:6},(_,i)=>'ref'+i);
 const refKeys=Array.from({length:6},(_,i)=>['ref'+i,'always'+i]).flat();
 const readJSON=(storage,key,fallback=null)=>{try{return JSON.parse(storage.getItem(key)||'null')??fallback}catch{return fallback}};
 const writeJSON=(storage,key,value)=>{try{storage.setItem(key,JSON.stringify(value))}catch{}};
 const getSecret=key=>{try{return sessionStorage.getItem(key+':key')||''}catch{return ''}};
 const hasConfig=value=>!!(value&&typeof value==='object'&&(value.images||value.ext||value.api||value.url||value.model||value.blocks?.length||(Array.isArray(value.sets)&&value.sets.some(set=>set.blocks?.length))||refKeys.some(k=>value[k])));
 function normalizeConfig(value){
  const data=value&&typeof value==='object'&&!Array.isArray(value)?structuredClone(value):{};
  delete data.secret;delete data.apiKey;delete data.blockSecret;delete data.resolution;
  const presets=Array.isArray(data.sets)?data.sets.filter(set=>set&&Array.isArray(set.blocks)):[];
  data.sets=presets.length?presets:[{name:'Default',blocks:Array.isArray(data.blocks)?data.blocks:[]}];
  data.current=Math.max(0,Math.min(data.sets.length-1,Number.isInteger(data.current)?data.current:0));
  data.blocks=data.sets[data.current].blocks;
  return data;
 }
 const legacyCurrent=readJSON(localStorage,prefix);
 let accountCache=readJSON(localStorage,accountPrefix),base=normalizeConfig(accountCache?.config||legacyCurrent),cfg=base;
 let secret='',blockSecret='',version=-1,pulling,saving,lastSync=0,legacySource=accountCache?.source||prefix,references={};
 const pendingRefs=new Map(),previewUrls=new Set(),referenceFiles=new Map();
 const setSessionSecret=(key,value)=>writeJSON(sessionStorage,accountPrefix+':secret',{api:value.api||'',url:value.url||'',key});
 function sessionSecret(value){
  const session=readJSON(sessionStorage,accountPrefix+':secret');
  return session?.api===(value.api||'')&&session?.url===(value.url||'')?String(session.key||''):'';
 }
 function legacyRecords(){
  const rows=[];try{for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(!key?.startsWith(legacyPrefix))continue;const value=readJSON(localStorage,key);if(hasConfig(value))rows.push({key,value})}}catch{}
  return rows.sort((a,b)=>(b.key===prefix)-(a.key===prefix)||a.key.localeCompare(b.key));
 }
 function matchingSecret(config,rows=legacyRecords()){
  return sessionSecret(config)||rows.filter(row=>row.value.api===config.api&&row.value.url===config.url).map(row=>getSecret(row.key)).find(Boolean)||'';
 }
 function recovered(){
  const rows=legacyRecords();
  const priority=hasConfig(accountCache?.config)?{key:accountCache.source||prefix,value:accountCache.config}:rows[0]||{key:prefix,value:legacyCurrent||{}};
  const config=normalizeConfig(priority?.value||{}),known=new Set(config.sets.map(p=>JSON.stringify(p.blocks)));
  for(const {value} of rows)for(const preset of normalizeConfig(value).sets){
   const signature=JSON.stringify(preset.blocks);
   if(!preset.blocks.length||known.has(signature))continue;
   known.add(signature);let name=preset.name||'Recovered';if(config.sets.some(p=>p.name===name)){const initial=name;let n=2;while(config.sets.some(p=>p.name===name))name=initial+' · recovered '+n++;}
   config.sets.push({...preset,name});
  }
  const key=matchingSecret(config,rows);
  return {config,key,source:priority?.key||prefix};
 }
 function cacheAccount(config,source=accountCache?.source||prefix){
  accountCache={config,source};writeJSON(localStorage,accountPrefix,accountCache);
 }
 function install(config,key,blockKey=''){
  base=normalizeConfig(config);cfg=base;secret=String(key||'');blockSecret=String(blockKey||'');setSessionSecret(secret,base);
 }
 async function pull(initial=false){
  if(pulling)return pulling;
  pulling=(async()=>{
   const remote=await RT.chatConfig(account,'plugins',initial?-1:version);
   if(!initial&&dialog.open)return;
   if(remote.value){
    const config=normalizeConfig(remote.value.config||remote.value);
    const key=typeof remote.value.secret==='string'?remote.value.secret:matchingSecret(config);
    version=remote.version;references=remote.value.references&&typeof remote.value.references==='object'?remote.value.references:{};
    install(config,key,remote.value.blockSecret);cacheAccount(base);
    if(initial){
     const migrated=await prepareReferences(true);
     if(Object.keys(migrated).length>Object.keys(references).length){
      try{const changes={config:base,references:migrated};if(typeof remote.value.secret==='string')changes.secret=remote.value.secret;if(typeof remote.value.blockSecret==='string')changes.blockSecret=remote.value.blockSecret;const saved=await RT.chatConfig(account,'plugins',version,changes);version=saved.version;references=migrated;await cacheReferenceLinks();}catch{}
     }
    }
    if(!initial){draw();refresh();}
   }else if(remote.version===0&&version<0){
    const old=recovered();legacySource=old.source;install(old.config,old.key);cacheAccount(base,old.source);
    const migrated=await prepareReferences(true);
    if(hasConfig(base)||Object.keys(migrated).length){
      // Legacy API keys remain session-only until a user explicitly saves the encrypted key.
      const saved=await RT.chatConfig(account,'plugins',0,{config:base,references:migrated});version=saved.version;references=migrated;await cacheReferenceLinks();
    }else version=0;
   }else version=remote.version;
   lastSync=Date.now();
  })().finally(()=>{pulling=null});
  return pulling;
 }
 const fields={},modelLists={},cache=new Map(),busy=new Set();
 const box=(label)=>{const d=el('details');d.open=true;d.append(el('summary',label));panel.append(d);return d};
 function field(parent,label,key,type='text',value=cfg[key]){
  const l=el(Array.isArray(type)?'div':'label',label),n=el(type==='area'?'textarea':Array.isArray(type)?'select':'input');
  if(Array.isArray(type)){l.className="rt-select-field";n.setAttribute("aria-label",label)}
  if(Array.isArray(type))for(const [v,t] of type)n.add(new Option(t,v));
  else if(type!=='area')n.type=type;
  if(type==='checkbox'){n.checked=!!value;l.prepend(n)}else{n.value=value??'';l.append(n)}
  parent.append(l);if(key)fields[key]=n;return n;
 }
 const val=n=>n.type==='checkbox'?n.checked:n.value.trim();
 let list;
 let sets,current;
 const types=['generated','accumulation','rewrite','template'];
 function normalize(b){
  if(!b||typeof b!=='object'||Array.isArray(b))throw Error('Invalid block');
  const type=String(b.type||b.blockType||b.block_type||'generated').toLowerCase().replace('injectable','generated');
  if(!types.includes(type)||b.script)throw Error('Unsupported block type. Scripts cannot run here.');
  const prompt=b.prompt??b.blockPrompt??b.content??'',name=b.name??b.blockName??'';
  if(typeof name!=='string'||typeof prompt!=='string')throw Error('Expected text fields.');
  const contexts=Array.isArray(b.context)?normalizeBlockContext(b.context):null;
  const recent=contexts?.find(c=>c.type==='last_messages'&&!c.disabled);
  const role=['system','assistant','user'].includes(b.role)?b.role:({0:'system',1:'user',2:'assistant'}[b.injection_role]||'system');
  return {id:crypto.randomUUID(),sourceId:String(b.sourceId||b.id||''),type,name,prompt,enabled:b.enabled!==false&&!b.disabled,
   template:String(b.template||b.blockTemplate||''),trigger:['manual','keyword','periodic'].includes(b.trigger)?b.trigger:b.keyword?'keyword':'periodic',
   period:Math.max(1,Math.floor(+b.period||1)),keyword:String(b.keyword||''),hide:!!(b.hide??b.hideFromDisplay??b.hide_display),inject:!!(b.inject??b.inject_block),
   role,count:Math.max(0,Math.floor(+(b.count??recent?.messages_count??10)||0)),extra:String(b.extra||''),previous:!!(b.previous??contexts?.some(c=>c.type==='previous_block'&&!c.disabled)),regex:!!(b.regex??b.apply_regex),
   ...(contexts?{context:contexts}:{}),...(b.char_message===false?{char_message:false}:{}),...(b.user_message===true?{user_message:true}:{}),
   ...(b.api_preset?{api_preset:String(b.api_preset)}:{}),...(b.generation_order?{generation_order:String(b.generation_order)}:{}),...(Object.hasOwn(b,'generation_pause')?{generation_pause:!!b.generation_pause}:{}),
   ...(b.keyword_is_regex?{keyword_is_regex:true}:{})}
 }
 function normalizeBlockContext(rows){
  if(!Array.isArray(rows)||rows.some(row=>!row||typeof row!=='object'||Array.isArray(row)))throw Error('Invalid external block context.');
  return rows.map(row=>({...structuredClone(row),type:String(row.type||''),role:['system','user','assistant'].includes(row.role)?row.role:'user',disabled:!!row.disabled}));
 }
 function download(name,value){
  const a=el('a');a.download=name+(typeof value==='string'?'.txt':'.json');
  a.href=URL.createObjectURL(new Blob([typeof value==='string'?value:JSON.stringify(value,null,2)]));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
 }
 function add(b={}){
  const row=el('details'),head=el('summary'),title=el('span'),controls=el('div'),id=b.id||crypto.randomUUID();
  head.append(title);row.append(head,controls);list.append(row);row.open=!b.id;
  const inputs={};
  function f(label,k,type='text',fallback=''){return inputs[k]=field(row,label,null,type,b[k]??fallback)}
  f('Enabled','enabled','checkbox',true);f('Block name','name');
  f('Type','type',[['generated','Generated'],['accumulation','Accumulate'],['rewrite','Rewrite · display only'],['template','Template · no API']],'generated');
  f('Block prompt','prompt','area');
  f('Output template · {{output}}','template','area').placeholder='<image>{{output}}</image>';
  f('Run','trigger',[['periodic','Every N character replies'],['keyword','Keyword in reply'],['manual','Manual only']],'periodic');
  f('Period','period','number',1);inputs.period.min=1;
  f('Keywords · comma separated','keyword');
  const advanced=el('details');advanced.append(el('summary','Context & display'));row.append(advanced);
  f('Recent messages · 0 for none','count','number',10).min=0;
  f('Extra context','extra','area');
  f('Include previous result','previous','checkbox',false);
  f('Apply display regex','regex','checkbox',false);
  f('Hide result in chat','hide','checkbox',false);
  f('Inject latest result into next replies','inject','checkbox',false);
  f('Injection role','role',[['system','System'],['user','User'],['assistant','Assistant']],'system');
  for(const k of ['count','extra','previous','regex','hide','inject','role'])advanced.append(inputs[k].parentElement);
  // Preserve imported context and metadata when changing ordinary controls or exporting.
  const contextField=Array.isArray(b.context)?field(advanced,'Imported context · JSON',null,'area',JSON.stringify(b.context,null,2)):null;
  if(contextField){contextField.rows=7;inputs.count.parentElement.hidden=true;inputs.previous.parentElement.hidden=true;}
  const metadata=Object.fromEntries(['sourceId','char_message','user_message','api_preset','generation_order','generation_pause','keyword_is_regex'].filter(k=>Object.hasOwn(b,k)).map(k=>[k,b[k]]));
  row.read=(validate=false)=>({id,...metadata,...Object.fromEntries(Object.entries(inputs).map(([k,n])=>[k,n.type==='number'?Number(n.value):val(n)])),
    ...(contextField?{context:validate?normalizeBlockContext(JSON.parse(contextField.value)):b.context}:{})});
  const update=()=>{
   const v=row.read();title.textContent=(v.enabled?'':'Off · ')+(v.name||'New block')+' · '+v.type;
   for(const [k,show] of Object.entries({period:v.trigger==='periodic',keyword:v.trigger==='keyword',role:v.inject,previous:!contextField&&v.type!=='accumulation',count:!contextField&&v.type!=='template',extra:v.type!=='template'}))inputs[k].parentElement.hidden=!show;
   inputs.prompt.placeholder=v.type==='template'?'{{message}} · {{previous}} · {{block:name}}':'{{char}} · {{user}} · {{message}} · {{previous}} · {{block:name}}'
  };
  row.oninput=update;row.onchange=update;update();
  controls.append(btn('↑',()=>{if(row.previousElementSibling)list.insertBefore(row,row.previousElementSibling)}),btn('↓',()=>{if(row.nextElementSibling)list.insertBefore(row.nextElementSibling,row)}),
   btn('Export',()=>download(val(inputs.name)||'block',row.read(true))),btn('Prompt',()=>download(val(inputs.name)||'prompt',val(inputs.prompt))),btn('Remove',async()=>{if(await pluginDialog('Remove this block?','Remove'))row.remove()}))
 }
 function snapshot(){sets[current].blocks=[...list.children].map(r=>r.read(true));return sets[current]}
 function presets(a){
  sets=structuredClone(cfg.sets||[{name:'Default',blocks:cfg.blocks}]);current=cfg.current||0;
  const picker=el('div'),pick=el('select');picker.append(pick);pick.setAttribute('aria-label','Block preset');list=el('div');list.className='rt-block-list';
  const show=()=>{picker.style.display=sets.length===1&&sets[0].name==='Default'?'none':'';pick.replaceChildren();sets.forEach((v,i)=>pick.add(new Option(v.name,i)));pick.value=current;window.RosethornCustomSelect?.sync(pick);list.replaceChildren();sets[current].blocks.forEach(add)};
  pick.onchange=()=>{snapshot();current=Number(pick.value);show()};
  const file=el('input');file.type='file';file.accept='.json';file.multiple=true;file.hidden=true;
  file.onchange=async()=>{try{
   const imported=[];
   for(const f of file.files){
    const data=JSON.parse(await f.text()),array=Array.isArray(data)?data:data.blocks;
    const blocks=(array||[data]).map(normalize);
    if(blocks.some(b=>!b.name||!b.prompt))throw Error('Missing block name or prompt.');
    imported.push({set:!!array,name:String(data.name||f.name.replace(/\.json$/i,'')),blocks})
   }
   snapshot();for(const x of imported){if(x.set){sets.push({name:x.name,blocks:x.blocks});current=sets.length-1}else for(const b of x.blocks){
     const rows=sets[current].blocks,match=rows.findIndex(old=>b.sourceId&&(old.sourceId===b.sourceId||old.name===b.name&&!old.sourceId));
     if(match>=0)rows[match]={...b,id:rows[match].id};else rows.push(b);
    }}show()
  }catch(e){await pluginDialog(e.message,'OK')}finally{file.value=''}};
  const bar=el('div');bar.className='rt-preset-actions';
  bar.append(btn('New preset',async()=>{const name=await pluginDialog('Preset name','Create','');if(name){snapshot();current=sets.push({name,blocks:[]})-1;show()}}),
   btn('Rename',async()=>{const name=await pluginDialog('Preset name','Rename',sets[current].name);if(name){snapshot().name=name;show()}}),
   btn('Import JSON',()=>file.click()),btn('Export preset',()=>download(sets[current].name,snapshot())),
   btn('Delete preset',async()=>{if(await pluginDialog('Delete this preset?','Delete')){sets.splice(current,1);if(!sets.length)sets.push({name:'Default',blocks:[]});current=0;show()}}),btn('+ Add block',()=>add()));a.append(picker,file,bar,list);show()
 }
 function connectControls(parent,{api,endpoint,key,model,slot}){
  let controller;const input=fields[model];input.autocomplete='off';input.placeholder='Type or choose a model ID';
  const actions=el('div');actions.className='rt-preset-actions';
  const choices=el('div');choices.className='rt-plugin-model-results';choices.hidden=true;choices.setAttribute('role','listbox');
  const status=el('small');status.setAttribute('role','status');status.textContent='Connect to load models, or enter a model ID manually.';
  modelLists[slot]=Array.isArray(cfg[slot])?cfg[slot]:[];
  const render=(all=false)=>{
   const q=all?'':input.value.trim().toLowerCase();choices.replaceChildren();
   const ids=modelLists[slot].filter(id=>id.toLowerCase().includes(q)).slice(0,250);
   for(const id of ids){const option=el('button',id);option.type='button';option.setAttribute('role','option');option.onclick=()=>{input.value=id;choices.hidden=true;};choices.append(option)}
   if(!ids.length)choices.append(el('small','No matching model. Enter the exact model ID manually.'));
   choices.hidden=false;
  };
  const connect=btn('Connect',async()=>{
   controller?.abort();controller=new AbortController();const current=controller;
   status.textContent='Connecting…';choices.hidden=true;
   try{
    const type=typeof api==='function'?api():api;
    const timer=setTimeout(()=>current.abort('timeout'),25000);
    let ids;try{ids=await ChatProviders.pluginModels(fields[endpoint].value,fields[key].value.trim(),type,current.signal);}finally{clearTimeout(timer);}
    if(current.signal.aborted||!parent.isConnected)return;
    modelLists[slot]=ids;status.textContent='Connected · '+ids.length+' models available';if(slot!=='modelIds'&&!input.value.trim())input.value=ids[0];render(true);
   }catch(e){if((!current.signal.aborted||current.signal.reason==='timeout')&&parent.isConnected){modelLists[slot]=[];status.textContent=(current.signal.reason==='timeout'?'Connection timed out.':e.message==='Failed to fetch'?'Connection failed · check HTTPS, browser access (CORS) and credentials.':e.message)+' You can still enter the model manually.';}}
  });
  const browse=btn('Models ▾',()=>choices.hidden?render(true):choices.hidden=true);
  input.addEventListener('input',()=>{if(modelLists[slot].length)render();});
  input.addEventListener('keydown',e=>{if(e.key==='Escape'){choices.hidden=true;e.stopPropagation()}if(e.key==='Enter'){e.preventDefault();choices.hidden=true}});
  for(const fieldKey of [endpoint,key,...(typeof api==='function'?['api']:[])])fields[fieldKey]?.addEventListener('input',()=>{controller?.abort();modelLists[slot]=[];choices.hidden=true;status.textContent='Connect to load models.';});
  actions.append(connect,browse);parent.append(actions,status,choices);
 }
 function draw(){
  for(const k of Object.keys(fields))delete fields[k];
  for(const url of previewUrls)URL.revokeObjectURL(url);previewUrls.clear();
  panel.replaceChildren();
  panel.append(el('small','Plugin settings, presets and references sync across your account. Generated results stay in their own conversation.'));
  const a=box('External blocks');
  field(a,'Enable external blocks','ext','checkbox');

  const profile=field(a,'Block proxy','blockProfile',[['','Use chat proxy'],['custom','Custom proxy']]);
  if(cfg.blockProfile&&cfg.blockProfile!=='custom')profile.add(new Option('Saved profile · unavailable',cfg.blockProfile,true,true));
  profile.value=cfg.blockProfile||'';
  RosethornProxy.blockProfiles().then(rows=>{
   const selected=profile.value;
   profile.replaceChildren(new Option('Use chat proxy',''),new Option('Custom proxy','custom'));
   for(const r of rows)profile.add(new Option(r.name+' · '+(r.modelName||'No model'),r.id));
   if(selected&&selected!=='custom'&&!rows.some(r=>r.id===selected))profile.add(new Option('Unavailable profile',selected));
   profile.value=selected;window.RosethornCustomSelect?.sync(profile);
  }).catch(e=>alertError(e.message));
  const custom=el('div');custom.className='rt-plugin-connection';a.append(custom);
  field(custom,'HTTPS endpoint','blockEndpoint');field(custom,'API key · encrypted on save','blockSecret','password',blockSecret).autocomplete='off';field(custom,'Model','blockModel');
  connectControls(custom,{api:'chat',endpoint:'blockEndpoint',key:'blockSecret',model:'blockModel',slot:'blockModelIds'});
  const syncBlock=()=>{custom.hidden=profile.value!=='custom';};profile.addEventListener('change',syncBlock);syncBlock();
  a.append(el('small','The selected proxy receives the block prompt and actual conversation history. The main chat connection is unchanged.'));
  presets(a);
  const p=box('Image generation');
  field(p,'Enable images','images','checkbox');
  field(p,'Also use external blocks','link','checkbox');
  field(p,'Generate automatically for new replies','autoImage','checkbox');
  field(p,'API type','api',[['','Choose API'],['openai','Auto · detect image API'],['images','OpenAI Images'],['imageChat','Chat Completions'],['router','OpenRouter-compatible'],['gemini','Gemini-compatible'],['novelai','NovelAI Diffusion'],['custom','Custom (URL)']]);
  field(p,'HTTPS base URL or full generation endpoint','url');
  field(p,'API key · encrypted on save','secret','password',secret).autocomplete='off';
  field(p,'Model','model');
  connectControls(p,{api:()=>fields.api.value,endpoint:'url',key:'secret',model:'model',slot:'modelIds'});

  field(p,'Aspect ratio','ratio',[['','Provider default'],...['1:1','16:9','9:16','3:4','4:3'].map(v=>[v,v])]);
  const testStatus=el('small');testStatus.setAttribute('role','status');
  p.append(btn('Test image generation',async()=>{
   if(!await pluginDialog('Send a small test image request? The provider may charge for generation. No chat or reference images will be sent.','Test'))return;
   testStatus.textContent='Testing image API…';
   try{
    const sample=await image('A red ceramic cup on a plain white table.',{settings:{api:fields.api.value,url:fields.url.value.trim(),model:fields.model.value.trim(),ratio:fields.ratio.value},key:fields.secret.value.trim(),includeReferences:false});
    if(sample instanceof Blob)await normalizePicture(sample);
    testStatus.textContent='Success · the provider returned an image.';
   }catch(error){testStatus.textContent=error.message;throw error;}
  }),testStatus);
  const refs=el('details');refs.append(el('summary','References · Gemini / OpenAI'));
  const grid=el('div');grid.className='plugin-refs';refs.append(grid);
  const previews=[];
  for(let i=0;i<6;i++){
   const k='ref'+i,area=el('fieldset');grid.append(area);
   const portrait=el('div');portrait.className='plugin-ref-portrait';
   const thumb=el('img');thumb.className='plugin-ref-thumb';thumb.alt='Reference preview';thumb.hidden=true;
   const empty=el('span');empty.className='plugin-ref-empty';empty.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4.5 21v-2a7.5 7.5 0 0 1 15 0v2"/></svg>';
   portrait.append(thumb,empty);area.append(portrait);
   const name=field(area,['Character','Persona'][i]||'NPC '+(i-1),k,'text',cfg[k]);
   name.placeholder='Names, comma-separated';
   field(area,'Always include','always'+i,'checkbox');
   const file=el('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';
   const info=el('small');info.className='plugin-ref-status';
   let shownUrl='',sequence=0;
   function showFile(blob){
    if(shownUrl){URL.revokeObjectURL(shownUrl);previewUrls.delete(shownUrl);shownUrl='';}
    thumb.hidden=!blob;empty.hidden=!!blob;
    if(blob){shownUrl=URL.createObjectURL(blob);previewUrls.add(shownUrl);thumb.src=shownUrl;}else thumb.removeAttribute('src');
   }
   async function preview(){
    const n=++sequence;
    try{
     const item=await referenceRecord(k,true);
     if(n!==sequence||!area.isConnected)return;
     showFile(item?.file);info.textContent=pendingRefs.has(k)?(item?.file?'Ready to save':'Will be removed on save'):(item?.file?'Saved':'');
    }catch{if(n===sequence&&area.isConnected){showFile(null);info.textContent='Reference unavailable. Try again.';}}
   }
   previews.push(preview);
   file.onchange=async()=>{const f=file.files[0];if(!f)return;
    if(f.size>5000000||!/^image\/(png|jpeg|webp)$/.test(f.type)){info.textContent='Use PNG, JPG or WebP up to 5 MB.';file.value='';return;}
    pendingRefs.set(k,{file:f});await preview();
   };
   area.append(file,info,btn('Remove reference',async()=>{pendingRefs.set(k,null);file.value='';await preview()}))
  }
  refs.addEventListener('toggle',()=>{if(refs.open)previews.forEach(fn=>fn())});
  p.append(refs);
 }
 async function save(){
  if(saving)return saving;
  saving=(async()=>{
  await ready;
  if(version<0)throw Error('Plugin settings could not sync. Reload before saving.');
  if(RT.owner()!==account)throw Error('Account changed. Reload before saving.');
  const next=Object.fromEntries(Object.entries(fields).map(([k,n])=>[k,val(n)]));
  const key=next.secret,blockKey=next.blockSecret;delete next.secret;delete next.blockSecret;
  Object.assign(next,modelLists);
  if(next.blockProfile==='custom'&&next.ext){if(!next.blockEndpoint||!next.blockModel)throw Error('Enter the external block proxy endpoint and model.');next.blockEndpoint=ChatProviders.pluginEndpoint(next.blockEndpoint,'chat');}
  next.blocks=snapshot().blocks;next.sets=sets;next.current=current;
  for(const set of sets)for(const b of set.blocks){
   if(!b.name||!b.prompt||b.trigger==='keyword'&&!b.keyword||!Number.isInteger(b.period)||b.period<1||!Number.isInteger(b.count)||b.count<0)throw Error('Check block fields in '+set.name);
  }
  if(next.images){
   if(!next.api||!/^https:\/\//i.test(next.url)||!next.model&&next.api!=='custom')throw Error('Choose an API, HTTPS endpoint and model.');
   ChatProviders.imageRoute(next.url,next.api,next.model);
  }
  const accountConfig=normalizeConfig(next),nextReferences=await prepareReferences(false);
  const saved=await RT.chatConfig(account,'plugins',version,{config:accountConfig,secret:key,blockSecret:blockKey,references:nextReferences});version=saved.version;
  references=nextReferences;await cacheReferenceLinks();pendingRefs.clear();
  install(accountConfig,key,blockKey);cacheAccount(base);lastSync=Date.now();refresh();
  })().finally(()=>{saving=null});
  return saving;
 }
 dialog.addEventListener('close',()=>{if(!saving){pendingRefs.clear();draw()}});
 ChatTools.attachPlugins(save);
 let db;
 function pluginDatabase(){
  db??=new Promise((res,rej)=>{const q=indexedDB.open('rt-chat-plugins',1);q.onupgradeneeded=()=>q.result.createObjectStore('results');q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)});
  return db;
 }
 async function stored(key,data){
  const d=await pluginDatabase();
  return new Promise((res,rej)=>{const t=d.transaction('results',data!==undefined?'readwrite':'readonly'),store=t.objectStore('results'),q=data!==undefined?store.put(data,key):store.get(key);t.oncomplete=()=>res(q.result);t.onabort=()=>rej(t.error);t.onerror=()=>rej(t.error)});
 }
 async function storedKeys(){
  const d=await pluginDatabase();
  return new Promise((res,rej)=>{const t=d.transaction('results','readonly'),q=t.objectStore('results').getAllKeys(IDBKeyRange.bound(legacyPrefix,legacyPrefix+'\uffff'));q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);t.onabort=()=>rej(t.error)});
 }
 async function referenceRecord(id,includeDraft=false){
  if(includeDraft&&pendingRefs.has(id))return pendingRefs.get(id);
  const key=referencePrefix+':'+id,descriptor=references[id];
  if(Object.hasOwn(references,id)&&!descriptor)return null;
  let cached;try{cached=await stored(key)}catch{}
  if(descriptor?.ref){
    const memory=referenceFiles.get(id);if(memory?.ref===descriptor.ref&&memory.file)return memory;
    let file;
    try{file=await RT.downloadPluginReference(descriptor.ref,descriptor.name);}
    catch(error){
      if(cached?.ref!==descriptor.ref||!cached.file)throw error;
      // Recover ownership of legacy files which were uploaded before plugin grants existed.
      const granted=await RT.uploadPluginReference(cached.file);
      if(granted!==descriptor.ref)throw error;
      file=cached.file;
    }
    const result={file,ref:descriptor.ref};referenceFiles.set(id,result);
    await stored(key,{ref:descriptor.ref,name:descriptor.name}).catch(()=>{});return result;
  }
  if(cached?.file)return cached;
  const oldKey=legacySource+':'+id,legacy=await stored(oldKey).catch(()=>null);
  return legacy?.file?legacy:null;
 }
 async function prepareReferences(migration){
  const next={...references};
  for(const id of refIds){
   const draft=pendingRefs.has(id);
   if(!draft&&Object.hasOwn(references,id))continue;
   if(draft&&!pendingRefs.get(id)){next[id]=null;continue;}
   const item=await referenceRecord(id,draft);
   if(!item?.file){if(!migration&&draft)next[id]=null;continue;}
   try{
    const ref=await RT.uploadPluginReference(item.file);
    next[id]={ref,name:String(item.file.name||'reference').slice(0,200)};
    referenceFiles.set(id,{file:item.file,ref});
    // Keep an unsaved legacy file until the encrypted reference configuration is committed.
   }catch(error){if(!migration)throw error;}
  }
  return next;
 }
 async function cacheReferenceLinks(){
  for(const id of refIds){
   const descriptor=references[id];if(!Object.hasOwn(references,id))continue;
   if(descriptor?.ref)await stored(referencePrefix+':'+id,{ref:descriptor.ref,name:descriptor.name}).catch(()=>{});
   else{referenceFiles.delete(id);await stored(referencePrefix+':'+id,{}).catch(()=>{});}
  }
 }
 const chatUuid=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id);
 const sourceDigest=async source=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(String(source??''))))).map(b=>b.toString(16).padStart(2,'0')).join('');
 let readQueue=new Map(),readScheduled=false;
 async function flushImageReads(){
  const queue=readQueue;readQueue=new Map();readScheduled=false;
  const ids=[...queue.keys()];
  for(let i=0;i<ids.length;i+=100){
   const batch=ids.slice(i,i+100);
   try{
    const rows=await RT.pluginChatImages(chatId,batch);
    for(const id of batch)for(const {resolve} of queue.get(id))resolve(rows.filter(row=>row.message_id===id));
   }catch(error){for(const id of batch)for(const {reject} of queue.get(id))reject(error);}
  }
 }
 function readCloudImages(id){
  if(!chatUuid(chatId)||!chatUuid(id))return Promise.resolve([]);
  return new Promise((resolve,reject)=>{
   if(!readQueue.has(id))readQueue.set(id,[]);readQueue.get(id).push({resolve,reject});
   if(!readScheduled){readScheduled=true;setTimeout(flushImageReads,10);}
  });
 }
 async function record(id,data){
  const current=cache.get(id);
  if(data?.source!==undefined&&current&&(current.source!==data.source||current.revision!==(data.revision??null)))throw Error('Message context changed. Generate the block again.');
  if(data)data.localRevision=crypto.randomUUID();
  return stored(prefix+':'+id,data);
 }
 function state(m){
  const source=m.rtSourceContent??m.content,revision=m.stats?.rt_context_revision??null;
  const cached=cache.get(m.id);
  if(cached?.source===source&&cached.revision===revision)return cached.promise;
  const promise=Promise.all([record(m.id).catch(()=>null),readCloudImages(m.id).catch(()=>[]),sourceDigest(source)]).then(([old,remote,hash])=>{
   const same=!!old&&old.source===source;
   const v=same&&(old.revision??null)===revision?old:{source,revision,blocks:{},pictures:same?old.pictures||{}:{},pendingPictures:same?old.pendingPictures||{}:{},...(same&&old.manual?{manual:old.manual}:{})};
   v.blocks||={};v.pictures||={};v.pendingPictures||={};v.blockErrors||={};
   for(const row of remote){
    if(row.source_hash!==hash||typeof row.prompt!=='string'||!RT.isPluginMediaRef(row.ref))continue;
    const k='p:'+row.prompt;if(!v.pendingPictures[k])v.pictures[k]=row.ref;
   }
   return v;
  });
  cache.set(m.id,{source,revision,promise});
  return promise;
 }
 function stripBlockReasoning(text){
  return String(text??'').replace(/^\s*<(think|reasoning)>[\s\S]*?<\/\1>\s*/i,'').trim();
 }
 function promptText(raw){
  const t=el('template');t.innerHTML=String(raw||'');
  t.content.querySelectorAll('script,style,template,think,reasoning').forEach(n=>n.remove());
  return t.content.textContent.trim();
 }
 function placeholder(text){
  const flat=String(text??'').replace(/\s+/g,' ').trim();
  return !flat||/^(?:\[\s*)?(?:[.\u2026]+|placeholder|(?:insert|your|image|output|compiled)(?:[\w\s_-]{0,80})\b(?:here|placeholder)|n\/a|none)(?:\s*\])?$/i.test(flat);
 }
 const unusableImagePrompt=value=>placeholder(value)||/^(?:sorry[,\s]*|i(?:['’]m| am) sorry[,\s]*)?(?:i (?:cannot|can['’]t|am unable to|won['’]t) (?:assist|help|provide|generate|fulfill|comply|create)|request (?:was )?(?:blocked|refused)|content (?:was )?filtered)\b/i.test(String(value??'').trim());
 function prompts(text){
  const out=[],add=value=>{const p=typeof value==='string'?value.trim():'';if(!unusableImagePrompt(p)&&p.length<=40000&&!out.includes(p))out.push(p);};
  const source=stripBlockReasoning(text);
  source.replace(/<(image(?:[_-][a-z0-9_-]+)?)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi,(_,tag,value)=>{add(promptText(value));return _;});
  source.replace(/<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi,tag=>{
    if(/data-iig-instruction/i.test(tag)){
      const tmp=el('template');tmp.innerHTML=tag;
      try{const instruction=JSON.parse(tmp.content.firstElementChild.dataset.iigInstruction);add(instruction.prompt)}catch{}
    }
    return tag;
  });
  return out;
 }
 const imageBlock=b=>/(?:^|[^a-z])(?:img|image)(?:[^a-z]|$)|изображ|картин/i.test(b.name||'')||/<image(?:[_-][a-z0-9_-]+)?\b/i.test(b.template||'');
 function blockPrompts(b,text){
  const extracted=prompts(text);
  if(extracted.length||!imageBlock(b))return extracted;
  // A named image block may return the description directly instead of XML.
  // Never send an empty example, diagnostic, or literal ellipsis as a prompt.
  const source=stripBlockReasoning(text).replace(/^```(?:json|html|xml)?\s*\n([\s\S]*?)\n?```\s*$/i,'$1').trim();
  if(/<image(?:[_-][a-z0-9_-]+)?\b/i.test(source))return [];
  const plain=promptText(source);
  if(/^\s*\{/.test(source))try{const parsed=JSON.parse(source);return typeof parsed.prompt==='string'&&!unusableImagePrompt(parsed.prompt)&&parsed.prompt.length<=40000?[parsed.prompt.trim()]:[];}catch{}
  return !unusableImagePrompt(plain)&&plain.length<=40000?[plain]:[];
 }
 function validBlockResult(b,text){
  // Instruction-only <img> markup has no visible text, but its JSON prompt is the result.
  return imageBlock(b)?blockPrompts(b,text).length>0:!placeholder(promptText(text))||prompts(text).length>0;
 }
 function blockResult(b,generated,fill){
  let text=stripBlockReasoning(generated);
  // A sample template containing "..." must not erase the actual model output.
  if(b.template&&/\{\{(?:output|prompt)\}\}/i.test(b.template))
    text=fill(b.template).replace(/\{\{(?:output|prompt)\}\}/gi,()=>text);
  return text;
 }

 async function unzip(buf){
  const v=new DataView(buf);let end=v.byteLength-22;
  while(end>=0&&v.getUint32(end,true)!==0x06054b50)end--;
  if(end<0)throw Error('Invalid image archive.');
  let i=v.getUint32(end+16,true);
  while(i<end&&v.getUint32(i,true)===0x02014b50){
   const n=v.getUint16(i+28,true),name=new TextDecoder().decode(buf.slice(i+46,i+46+n));
   if(/\.(png|jpe?g|webp)$/i.test(name)){
    const pos=v.getUint32(i+42,true),start=pos+30+v.getUint16(pos+26,true)+v.getUint16(pos+28,true);
    if(v.getUint32(i+24,true)>32000000)throw Error('Image too large.');
    const blob=new Blob([buf.slice(start,start+v.getUint32(i+20,true))]);
    return v.getUint16(i+10,true)===0?blob:new Response(blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob()
   }
   i+=46+n+v.getUint16(i+30,true)+v.getUint16(i+32,true)
  }
  throw Error('Archive contains no image.')
 }
 const ready=(async()=>{
  try{await pull(true)}catch{
   if(version<0){const old=recovered();legacySource=old.source;install(old.config,old.key);cacheAccount(base,old.source);}
   document.getElementById('optionStatus').textContent='Plugin settings could not sync; saved device settings are available. Reload before saving.';
  }
  draw();
 })();
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!dialog.open&&Date.now()-lastSync>30000)pull().then(()=>{if(!busy.size){cache.clear();refresh();}startMigration();}).catch(()=>{});});
 function imageError(status,j,key,prompt){
  const error=j?.error,detail=typeof error==='string'?error:error?.message??j?.message??j?.detail??j?.msg;
  let safe=typeof detail==='string'?detail:'';
  if(key)safe=safe.split(key).join('[redacted]');
  if(prompt)safe=safe.split(prompt).join('[prompt]');
  safe=safe.replace(/https?:\/\/[^\s]+/gi,'[URL]').replace(/(?:Bearer\s+|(?:api[_ -]?key|token)\s*[:=]\s*)[^\s,;"']+/gi,'[redacted]').replace(/\b(?:sk|AIza)[-_A-Za-z0-9]{12,}\b/g,'[redacted]').replace(/\s+/g,' ').slice(0,350).trim();
  const hint=({400:'Check the image model, endpoint and request parameters.',401:'Check the API key.',403:'Check model access.',404:'Check the API type, endpoint and model.',402:'Check provider credits.',413:'The request or reference image is too large.',422:'Check the image parameters.',429:'The provider rate limit was reached.',500:'The provider could not process the request. Check the model, API type and references.',502:'The provider gateway failed.',503:'The provider is unavailable.',504:'The provider timed out.'})[status]||'The provider rejected the request.';
  return Error('Image API'+(status?' · HTTP '+status:'')+' · '+(safe?safe+' · ':'')+hint);
 }
 function imageSize(model,ratio,w,h){
  if(!ratio)return undefined;
  const id=String(model||'').toLowerCase(),landscape=w>h;
  if(/(?:^|\/)gpt-image-1(?:[.-]|$)/.test(id))return w===h?'1024x1024':landscape?'1536x1024':'1024x1536';
  if(/(?:^|\/)dall-e-3(?:[.-]|$)/.test(id))return w===h?'1024x1024':landscape?'1792x1024':'1024x1792';
  if(/(?:^|\/)dall-e-2(?:[.-]|$)/.test(id))return '1024x1024';
  return w+'x'+h;
 }
 async function image(prompt,{settings=cfg,key=secret,includeReferences=true}={}){
  const {model,ratio}=settings;
  const route=settings.url&&settings.api?ChatProviders.imageRoute(settings.url,settings.api,model):{};
  const {api,url}=route;
  const imagesRoute=route.auto&&/\/images\/(?:generations|edits)$/i.test(url);
  if(!api||!url||!model&&api!=='custom')throw Error('Configure the image API endpoint and image model first.');
  if(typeof prompt!=='string'||!prompt.trim())throw Error('Enter an image prompt.');
  const headers={'Content-Type':'application/json'};
  if(key)headers[api==='gemini'?'x-goog-api-key':'Authorization']=api==='gemini'?key:'Bearer '+key;

  const [w,h]=({'1:1':[1024,1024],'3:4':[768,1024],'4:3':[1024,768],'16:9':[1536,864],'9:16':[864,1536]})[ratio]||[1024,1024];
  let payload={model,prompt,...(ratio?{size:imageSize(model,ratio,w,h)}:{})};
  if(api==='gemini'){
   const imageConfig={...(ratio?{aspectRatio:ratio}:{})};
   payload={contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{responseModalities:['TEXT','IMAGE'],...(ratio?{imageConfig}:{})}};
  }else if(api==='novelai'){
   payload={action:'generate',model,input:prompt,parameters:{width:w,height:h,n_samples:1}};
  }else if(api==='custom')payload={model,prompt,...(ratio?{aspect_ratio:ratio}:{})};
  else if(route.chat){
   payload={model,messages:[{role:'user',content:prompt}]};
   if(route.modalities){payload.modalities=['image','text'];if(ratio)payload.image_config={aspect_ratio:ratio};}
  }
  const partsList=api==='gemini'?payload.contents?.[0]?.parts:null;
  const chatMsg=api==='openai'?payload.messages?.[0]:null;
  const files=[];
  for(let i=0;includeReferences&&i<6;i++){
   const names=(settings['ref'+i]||'').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean);
   if(!settings['always'+i]&&!names.some(n=>prompt.toLowerCase().includes(n)))continue;
   const file=(await referenceRecord('ref'+i))?.file;if(!file)continue;
   if(!partsList&&!chatMsg){files.push(file);continue}
   const src=await new Promise((ok,fail)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=()=>fail(reader.error);reader.readAsDataURL(file)});
   if(partsList)partsList.push({inlineData:{mimeType:file.type,data:src.split(',')[1]}});
   else{if(typeof chatMsg.content==='string')chatMsg.content=[{type:'text',text:chatMsg.content}];chatMsg.content.push({type:'image_url',image_url:{url:src}})}
  }
  let endpoint=url.replace(/\{model\}/g,encodeURIComponent(model));
  let body=JSON.stringify(payload);
  if(files.length){
   const u=new URL(endpoint);
   if(api!=='openai'||! /\/images\/(generations|edits)\/?$/i.test(u.pathname))throw Error('This endpoint cannot send references. Choose Gemini, OpenAI chat or Images Edits.');
   u.pathname=u.pathname.replace(/\/generations\/?$/i,'/edits');endpoint=u.href;
   body=new FormData();delete headers['Content-Type'];
   for(const [k,v] of Object.entries(payload))body.append(k,v);
   files.forEach(file=>body.append(files.length===1?'image':'image[]',file,file.name));
  }

  if(api==='openai'&&/\/images\/edits\/?$/i.test(new URL(endpoint).pathname)&&!files.length)throw Error('Images Edits requires a reference image. Select Images Generations for text-to-image.');
  let res;
  try{res=await fetch(endpoint,{method:'POST',headers,body,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(180000)});}
  catch(error){throw Error(error.name==='TimeoutError'||error.name==='AbortError'?'Image API timed out.':'Could not reach the image API. Check HTTPS, browser access (CORS) and endpoint.');}
  if(!res.ok){
   const failure=await res.json().catch(()=>null);
   // Only retry a definitive protocol rejection, never an ambiguous timeout or 5xx.
   if(imagesRoute&&[400,422,500].includes(res.status)&&/only imagen models are supported/i.test(JSON.stringify(failure))){
    const native=ChatProviders.imageRoute(url,'gemini',model).url;
    if(new URL(native).origin===new URL(url).origin&&native.endsWith(':generateContent'))
     return image(prompt,{settings:{...settings,api:'gemini',url:native},key,includeReferences});
   }
   throw imageError(res.status,failure,key,prompt);
  }
  const type=res.headers.get('content-type')||'';
  if(type.startsWith('image/'))return res.blob();
  if(/zip/i.test(type)||api==='novelai'&&!type.includes('json'))return unzip(await res.arrayBuffer());
  const j=await res.json().catch(()=>{throw Error('Image API returned an invalid response. Check the endpoint.');});
  if(j?.error)throw imageError(0,j,key,prompt);
  const parts=(j.candidates||[]).flatMap(c=>c.content?.parts||[]),msg=j.choices?.[0]?.message;
  const inline=parts.map(p=>p.inlineData||p.inline_data).find(p=>p?.data);
  const imgValue=value=>typeof value==='string'?value:value?.b64_json||value?.url||value?.image_url?.url||value?.image_url||value?.data;
  const src=inline?.data||imgValue(j.data?.[0])||imgValue(j.images?.[0])||imgValue(j.image)||j.url||imgValue(msg?.images?.[0])||imgValue(msg?.content?.find?.(part=>part.image_url)?.image_url)||msg?.content?.match?.(/(?:https:\/\/|data:image\/)[^\s)"]+/)?.[0];
  if(typeof src!=='string'||!src){
   const reason=j.promptFeedback?.blockReason||j.prompt_feedback?.block_reason||j.candidates?.[0]?.finishReason||j.choices?.[0]?.finish_reason;
   throw Error('Image API returned no image.'+(reason?' Provider status: '+String(reason).slice(0,100)+'.':' Check that the selected model generates images.'));
  }
  if(/^https:\/\//i.test(src))return src;
  try{const mime=src.match(/^data:(image\/[\w.+-]+);base64,/i)?.[1]||inline?.mimeType||inline?.mime_type||'image/png';const raw=atob(src.replace(/^data:image\/[\w.+-]+;base64,/i,''));return new Blob([Uint8Array.from(raw,x=>x.charCodeAt(0))],{type:mime});}
  catch{throw Error('Image API returned invalid image data.');}
 }
 const imageLimit=5000000;
 async function normalizePicture(raw){
  if(typeof raw==='string'&&raw.startsWith('data:image/')){
   const match=raw.match(/^data:image\/[\w.+-]+;base64,([\s\S]+)$/i);if(!match)throw Error('Invalid image data.');
   raw=new Blob([Uint8Array.from(atob(match[1]),x=>x.charCodeAt(0))]);
  }
  if(!(raw instanceof Blob))throw Error('Invalid image.');
  const bytes=new Uint8Array(await raw.slice(0,16).arrayBuffer()),header=String.fromCharCode(...bytes);
  const mime=bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'image/jpeg':header.startsWith('\x89PNG\r\n\x1a\n')?'image/png':/^GIF8[79]a/.test(header)?'image/gif':header.startsWith('RIFF')&&header.slice(8,12)==='WEBP'?'image/webp':'';
  if(!mime)throw Error('Unsupported image format.');
  const blob=raw.type===mime?raw:new Blob([raw],{type:mime});
  if(blob.size<=imageLimit)return blob;
  if(mime==='image/gif'||mime==='image/webp'&&await containsWebpAnimation(blob)||mime==='image/png'&&await containsAnimation(blob))throw Error('Animated or oversized image exceeds 5 MB.');
  if(blob.size>32000000)throw Error('Image exceeds 5 MB.');
  const bitmap=await createImageBitmap(blob);
  try{
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   if(!ctx)throw Error('Image exceeds 5 MB.');
   const scale=Math.min(1,4096/Math.max(bitmap.width,bitmap.height),Math.sqrt(16000000/(bitmap.width*bitmap.height)));
   for(const size of [scale,scale*.8,scale*.64,scale*.5]){
    canvas.width=Math.max(1,Math.floor(bitmap.width*size));canvas.height=Math.max(1,Math.floor(bitmap.height*size));
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    for(const quality of [.92,.8,.68]){
     const output=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',quality));
     if(output?.size&&output.size<=imageLimit)return output;
    }
   }
   throw Error('Image exceeds 5 MB.');
  }finally{bitmap.close()}
 }
 async function containsWebpAnimation(blob){
  const bytes=new Uint8Array(await blob.slice(0,21).arrayBuffer()),header=String.fromCharCode(...bytes.slice(12,16));
  return header==='VP8X'?bytes.length<21||!!(bytes[20]&2):!['VP8 ','VP8L'].includes(header);
 }
 async function containsAnimation(blob){
  if(blob.size>32000000)return true;
  const bytes=new Uint8Array(await blob.arrayBuffer()),view=new DataView(bytes.buffer);
  for(let offset=8;offset+12<=bytes.length;){
   const length=view.getUint32(offset);if(length>bytes.length-offset-12)return true;
   const type=String.fromCharCode(...bytes.subarray(offset+4,offset+8));if(type==='acTL')return true;if(type==='IDAT')return false;
   offset+=length+12;
  }
  return true;
 }
 async function cloudPicture(raw){
  if(RT.isPluginMediaRef(raw))return raw;
  if(typeof raw==='string'&&/^https:\/\//i.test(raw)){
   try{return await RT.importPluginImage(raw)}catch(error){
    if(error.status!==413)throw error;
    const response=await fetch(raw,{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)});
    if(!response.ok||!response.body)throw error;
    const reader=response.body.getReader(),chunks=[];let total=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>32000000)throw error;chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
    raw=new Blob(chunks);
   }
  }
  return RT.uploadPluginImage(await normalizePicture(raw));
 }
 async function syncPicture(targetChat,messageId,source,prompt,raw,replace=true){
  if(RT.owner()!==account)throw Error('Account changed.');
  const ref=await cloudPicture(raw);
  if(RT.owner()!==account)throw Error('Account changed.');
  if(!chatUuid(targetChat)||!chatUuid(messageId))return ref;
  try{return await RT.savePluginChatImage(targetChat,messageId,await sourceDigest(source),prompt,ref,replace);}
  catch(error){error.mediaRef=ref;throw error;}
 }
 let migrating=false,lastMigration=0;
 async function migrateDevicePictures(){
  if(migrating||RT.owner()!==account||Date.now()-lastMigration<30000)return;
  migrating=true;lastMigration=Date.now();let refreshCurrent=false;
  try{
   for(const key of await storedKeys()){
    const match=String(key).slice(legacyPrefix.length).match(/^((?:local:)?[a-f0-9-]{36}):([a-f0-9-]{36})$/i);
    if(!match)continue;
    const [,cid,mid]=match;
    if(RT.owner()!==account)break;
    if(cid===chatId&&busy.has(mid))continue;
    const old=await stored(key);if(!old?.pictures||typeof old.source!=='string')continue;
    let revision=old.localRevision;
    for(const [k,raw] of Object.entries(old.pictures)){
     if(!k.startsWith('p:')||!raw||(RT.isPluginMediaRef(raw)&&!old.pendingPictures?.[k]))continue;
     try{
      const ref=await syncPicture(cid,mid,old.source,k.slice(2),raw,!!old.pendingPictures?.[k]);
      const latest=await stored(key);
      if(!latest||latest.localRevision!==revision||latest.source!==old.source||cid===chatId&&busy.has(mid))break;
      latest.pictures[k]=ref;if(latest.pendingPictures)delete latest.pendingPictures[k];
      latest.localRevision=crypto.randomUUID();revision=latest.localRevision;await stored(key,latest);
      if(cid===chatId)refreshCurrent=true;
     }catch(error){if(error.status===429)return;}
    }
   }
  }finally{migrating=false;if(refreshCurrent&&!busy.size){cache.clear();refresh();}}
 }
 function startMigration(){
  if(navigator.locks?.request)navigator.locks.request('rt.plugin.media.migrate:'+account,{ifAvailable:true},lock=>lock?migrateDevicePictures():null).catch(()=>{});
  else migrateDevicePictures().catch(()=>{});
 }
 ready.then(()=>setTimeout(startMigration,1000));
 const views=new Map(),bodies=new Map();
 async function eligible(b,m,n){
  if(!b.enabled||b.trigger==='manual'||b.char_message===false)return false;
  if(b.trigger==='keyword'&&b.keyword_is_regex)return ChatTools.keywordMatches(b.keyword,m.content);
  if(b.trigger==='keyword')return b.keyword.split(',').map(x=>x.trim().toLowerCase()).some(k=>k&&m.content.toLowerCase().includes(k));
  return n%(b.period||1)===0
 }
 async function previousResults(messages,b,count=1){
  const values=[];
  for(let i=messages.length-1;i>=0&&values.length<count;i--){
   const item=messages[i];if(item.role!=='assistant'||!item.id)continue;
   const value=(await state(item)).blocks[b.id]?.text;if(value&&validBlockResult(b,value))values.unshift(value);
  }
  return values.join('\n\n');
 }
 const previous=(messages,b)=>previousResults(messages,b);
 function contextText(ctx,value){
  const raw=ctx.character_context,definition={...(ctx.character?.definition||{}),...(Array.isArray(raw)?raw[0]:raw)};
  const description=[ctx.character?.description||ctx.character_bio,definition.personality,definition.scenario].filter(v=>typeof v==='string'&&v.trim()).map(v=>RT.visibleMessage(v)).join('\n\n');
  const replacements={char:ctx.character_name||ctx.character?.name||'Character',user:ctx.persona_name||'User',persona:ctx.persona_description||ctx.persona?.description||'',description};
  return String(value??'').replace(/\{\{\s*(char|user|persona|description)\s*\}\}/gi,(_,key)=>String(replacements[key.toLowerCase()]??''));
 }
 async function importedContext(b,ctx,all,fill){
  const result=[];
  for(const row of b.context||[]){
   if(row.disabled)continue;
   let content='';
   if(row.type==='last_messages'){
    const offset=Math.max(0,Math.floor(Number(row.messages_offset)||0)),count=Math.max(0,Math.floor(Number(row.messages_count??10)||0)),end=Math.max(0,all.length-offset);
    const separator=({double_newline:'\n\n',newline:'\n',space:' ',none:''})[row.messages_separator]??'\n\n';
    content=all.slice(Math.max(0,end-count),end).map(item=>{
     const char=item.role==='assistant',prefix=char?row.char_prefix:row.user_prefix,suffix=char?row.char_suffix:row.user_suffix;
     return (prefix?fill(prefix):(char?(ctx.character_name||'Character'):(ctx.persona_name||'User'))+': ')+RT.visibleMessage(item.content)+fill(suffix||'');
    }).join(separator);
   }else if(row.type==='previous_block'){
    const target=row.block_name?cfg.blocks.find(x=>x.name===row.block_name):b;
    if(target)content=await previousResults(all.slice(0,-1),target,Math.max(0,Math.floor(Number(row.block_count??1)||0)));
   }else if(row.type==='text')content=fill(row.text);
   else throw Error('Unsupported imported context type: '+row.type);
   if(content.trim())result.push({role:row.role||'user',content});
  }
  return result;
 }
 window.rtBlockInjections=async messages=>{
  await ready;
  const out=[];if(cfg.ext)for(const b of cfg.blocks)if(b.enabled&&b.inject){
   const text=await previous(messages,b);if(text)out.push({role:b.role||'system',content:text})
  }
  return out
 };
 function sources(m,v){
  const all=prompts(m.content);
  if(cfg.ext&&cfg.link)for(const b of cfg.blocks)if(b.enabled){
   const t=v.blocks[b.id]?.text||'',tags=blockPrompts(b,t);
   all.push(...tags)
  }
  if(v.manual)all.push(v.manual);
  for(const key of Object.keys(v.pictures||{}))if(key.startsWith('p:'))all.push(key.slice(2));
  return [...new Set(all)]
 }
 function renderMessage(body,content){
  const slots=[],prefix='RTIMG'+crypto.randomUUID().replaceAll('-','')+'X';
  const marked=content.replace(/<(image(?:[_-][a-z0-9_-]+)?)\b[^>]*>[\s\S]*?<\/\1\s*>|<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi,tag=>{
   const values=prompts(tag);
   return values.length?values.map(value=>prefix+(slots.push(value)-1)+'Z').join(''):tag;
  });
  body.innerHTML=RT.messageRich(marked,{dialogue:true});
  if(!slots.length)return;
  const walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT),nodes=[];
  while(walker.nextNode())if(walker.currentNode.data.includes(prefix))nodes.push(walker.currentNode);
  for(const node of nodes){
   const parts=node.data.split(new RegExp(prefix+'(\\d+)Z','g'));
   node.replaceWith(...parts.map((part,i)=>{
    if(i%2===0)return part;
    const slot=el('span');slot.className='rt-image-slot';slot.rtPrompt=slots[Number(part)];return slot;
   }));
  }
 }
 function clearPictures(container){
  for(const item of container.querySelectorAll('.rt-inline-picture')){
   for(const img of item.querySelectorAll('img'))if(img.src.startsWith('blob:'))URL.revokeObjectURL(img.src);
   item.remove();
  }
 }
 function repaint(m,v){
  const root=views.get(m.id);if(!root||(root.rtContextRevision??null)!==(v.revision??null))return;
  const body=bodies.get(m.id);if(!body)return;
  const opened=new Map([...root.querySelectorAll('details')].map(d=>[d.rtBlockId,d.open]));
  clearPictures(root);clearPictures(body);root.replaceChildren();body.hidden=false;
  const cloudImages=[],placed=new Set();
  function place(parent,prompt,linked=true){
   if(!prompt)return;
   placed.add(prompt);
   const item=el('span');item.className='rt-inline-picture';
   const src=v.pictures['p:'+prompt];
   if(src){
    const img=el('img');img.referrerPolicy='no-referrer';img.alt='Generated image';img.loading='lazy';
    if(RT.isPluginMediaRef(src))cloudImages.push({img,ref:src});
    else img.src=typeof src==='string'?src:URL.createObjectURL(src);
    item.append(img);
   }
   const action=btn(src?'Regenerate image':'Generate image',()=>{
    if(!cfg.images||!linked)return alertError('Enable Image generation'+(!linked?' and Also use external blocks':'')+' in Chat settings → Plugins.');
    return run(m,[],[prompt]);
   });
   action.disabled=busy.has(m.id);item.append(action);parent.append(item);
  }
  for(const slot of body.querySelectorAll('.rt-image-slot'))place(slot,slot.rtPrompt);
  for(const prompt of prompts(m.content))if(!placed.has(prompt))place(body,prompt);
  // Reserve block-owned pictures even when a block is hidden or unlinked.
  for(const b of cfg.blocks)for(const prompt of blockPrompts(b,v.blocks[b.id]?.text||''))placed.add(prompt);
  if(cfg.ext)for(const b of cfg.blocks){
   if(!b.enabled)continue;
   const t=stripBlockReasoning(v.blocks[b.id]?.text||''),picturePrompts=blockPrompts(b,t);
   const invalid=t&&!validBlockResult(b,t);
   const error=v.blockErrors[b.id]||(invalid?'The model returned a placeholder instead of a usable result. Retry the block or check its prompt and model.':'');
   if(b.hide&&!error||!t&&!error)continue;
   if(b.type==='rewrite'&&body&&!invalid&&t&&!b.hide){body.hidden=true;const replacement=el('div');replacement.className='message-body';renderMessage(replacement,t);if(cfg.link)for(const slot of replacement.querySelectorAll('.rt-image-slot'))place(slot,slot.rtPrompt);root.append(replacement);continue}
   const d=el('details');d.rtBlockId=b.id;d.open=opened.get(b.id)??(picturePrompts.length>0);d.append(el('summary',b.name));
   if(error){const notice=el('div');notice.className='rt-block-error';notice.append(el('span',error),btn('Retry block',()=>run(m,[b],[],true)));d.append(notice);}
   if(t&&!invalid&&!b.hide){
     if(picturePrompts.length){
      for(const prompt of picturePrompts)place(d,prompt,!!cfg.link);
     }else{
      const output=el('div');output.innerHTML=RT.messageRich(t,{dialogue:true});d.append(output);
     }
   }
   root.append(d)
  }
  if(cfg.images)for(const prompt of sources(m,v))if(!placed.has(prompt))place(body,prompt);
  if(cloudImages.length)RT.pluginMediaUrls(cloudImages.map(item=>item.ref)).then(urls=>{for(const {img,ref} of cloudImages)if((root.contains(img)||body.contains(img))&&urls[ref]){img.onerror=()=>{img.onerror=null;RT.pluginMediaUrls([ref]).then(next=>{if((root.contains(img)||body.contains(img))&&next[ref]&&next[ref]!==img.src)img.src=next[ref];}).catch(()=>{});};img.src=urls[ref];}}).catch(()=>{});
  if(busy.has(m.id))root.append(el('small','Generating…'));
  root.hidden=!root.childElementCount
 }
 async function run(m,blocks,pics,automatic=false){
  await ready;
  if(busy.has(m.id))throw Error('Generation already in progress.');
  busy.add(m.id);let v;
  try{
   v=await state(m);repaint(m,v);
   for(const b of blocks){
    if(!cfg.ext)break;
    try{

     const ctx={...await context(m.id)},idx=ctx.messages.findIndex(x=>x.id===m.id);
     if(idx<0)throw Error('The selected message is no longer in this conversation. Reload the chat.');
     ctx.messages=ctx.messages.slice(0,idx+1);
     const prompt=b.prompt;
     const old=b.previous||b.type==='accumulation'||prompt.includes('{{previous}}')?await previous(ctx.messages.slice(0,-1),b):'';
     const selected=RT.visibleMessage(ctx.messages.at(-1).content);
     const fill=str=>contextText(ctx,String(str??'').replace(/\{\{\s*(message|previous|block:([^}]+))\s*\}\}/gi,(_,k,name)=>name?v.blocks[cfg.blocks.find(x=>x.name===name.trim())?.id]?.text||'':k.toLowerCase()==='previous'?old:selected));
     const all=ctx.messages;
     if(Array.isArray(b.context)){ctx.messages=await importedContext(b,ctx,all,fill);ctx.externalBlockContext=true;}
     else ctx.messages=b.count===0?[]:all.slice(-(b.count??10));
     const template=b.type!=='template'&&!/\{\{(?:output|prompt)\}\}/i.test(b.template||'')?stripBlockReasoning(fill(b.template||'')):'';
     const task=[!Array.isArray(b.context)&&b.count===0?'Current character reply:\n'+selected:'',b.extra&&fill(b.extra),!Array.isArray(b.context)&&b.previous&&!prompt.includes('{{previous}}')&&old,template?'Output structure (use this as a template, replace example placeholders with real content):\n'+template:'',fill(prompt)].filter(Boolean).join('\n\n');
     let text=b.type==='template'?fill(prompt):await RosethornProxy.reply(ctx,task,'extblock',null,null,cfg.blockProfile==='custom'?{endpoint:cfg.blockEndpoint,modelName:cfg.blockModel,apiKey:blockSecret}:cfg.blockProfile);
     if(b.regex)text=(await ChatTools.transform([{role:'assistant',content:text}],'display'))[0]??text;
     text=blockResult(b,text,fill);
     if(!validBlockResult(b,text))throw Error('The model returned no usable block result. Check the prompt, output format and model, then retry.');
     if(b.type==='accumulation'&&old)text=old+'\n'+text;
     v.blocks[b.id]={text};delete v.blockErrors[b.id];await record(m.id,v);repaint(m,v)
    }catch(e){v.blockErrors[b.id]=e.message||'External block failed.';await record(m.id,v).catch(()=>{});repaint(m,v);alertError(b.name+' · '+v.blockErrors[b.id])}
   }
   if(automatic&&cfg.autoImage)pics=sources(m,v).filter(p=>!v.pictures['p:'+p]).slice(0,6);
   for(const p of pics){
    if(!cfg.images)break;
    try{
     const raw=await image(p),k='p:'+p;
     v.pictures[k]=raw;v.pendingPictures[k]=true;await record(m.id,v);repaint(m,v);
     try{v.pictures[k]=await syncPicture(chatId,m.id,v.source,p,raw);delete v.pendingPictures[k];}
     catch(error){v.pictures[k]=error.mediaRef||raw;v.pendingPictures[k]=true;alertError('Image generated but cloud sync failed. Kept on this device for retry. '+error.message);}
     await record(m.id,v);repaint(m,v);
    }catch(e){alertError(e.message)}
   }
  }finally{busy.delete(m.id);if(v)repaint(m,v)}
 }

 async function edit(m,images=false){
  const v=await state(m),d=el('dialog');d.className='rt-plugin-editor';
  const head=el('h3',images?'Image prompt':'External blocks');d.append(head);
  if(images){
   const input=field(d,'Prompt',null,'area',v.manual||sources(m,v)[0]||'');
   d.append(btn('Generate',async()=>{if(!val(input))throw Error('Enter a prompt.');v.manual=val(input);await record(m.id,v);d.close();await run(m,[],[v.manual])}))
  }else{
   const enabled=cfg.blocks.filter(b=>b.enabled);
   if(!enabled.length)d.append(el('p','Add a block in Chat settings → Plugins.'));
   else{
    const choice=el('select');choice.setAttribute('aria-label','External block');
    for(const b of enabled)choice.add(new Option(b.name,b.id));
    if(enabled.length>1)d.append(choice);
    const label=el('label'),caption=el('span'),result=el('textarea');
    result.rows=14;result.setAttribute('aria-label','Generated external block content');label.append(caption,result);d.append(label);
    const status=el('small');status.setAttribute('role','status');d.append(status);
    const drafts=new Map();let selected=enabled[0];
    const show=()=>{caption.textContent=selected.name+' · Generated result';result.value=drafts.get(selected.id)??v.blocks[selected.id]?.text??'';result.placeholder='No generated result yet. Run '+selected.name+' to generate it from this message.';runBtn.textContent='Run '+selected.name;status.textContent=v.blockErrors[selected.id]||'';};
    const runBtn=btn('Run '+selected.name,async()=>{
      if(busy.has(m.id))throw Error('Wait for generation to finish.');
      const target=selected;choice.disabled=result.disabled=saveBtn.disabled=true;status.textContent='Generating '+target.name+'…';
      try{
       await run(m,[target],[],false);
       drafts.delete(target.id);show();
      }finally{choice.disabled=result.disabled=saveBtn.disabled=false;}
    });
    choice.onchange=()=>{drafts.set(selected.id,result.value);selected=enabled.find(b=>b.id===choice.value)||enabled[0];show();};
    const saveBtn=btn('Save',async()=>{
      if(busy.has(m.id))throw Error('Wait for generation to finish.');
      drafts.set(selected.id,result.value);
      for(const [id,value] of drafts){const b=enabled.find(b=>b.id===id);if(!b)continue;const text=value.trim();if(text&&!validBlockResult(b,text))throw Error(b.name+' · Enter a usable result or clear it.');}
      for(const [id,value] of drafts){const text=value.trim();if(text)v.blocks[id]={text};else delete v.blocks[id];delete v.blockErrors[id];}
      await record(m.id,v);d.close();repaint(m,v);
    });
    d.append(runBtn,saveBtn);show();
   }
  }
  d.append(btn('Close',()=>d.close()));d.onclose=()=>d.remove();document.body.append(d);d.showModal()
 }
 return {
  ready,
  renderMessage,
  reset(){for(const r of [...views.values(),...bodies.values()])clearPictures(r);views.clear();bodies.clear()},
  mount(m,body,tools){
   if(m.role!=='assistant'||!cfg.ext&&!cfg.images)return;
   if(cfg.ext){
    const b=btn('',()=>edit(m));b.title='Edit extblocks';b.setAttribute('aria-label',b.title);
    b.innerHTML='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>';tools.prepend(b)
   }
   if(cfg.images)tools.append(btn('Image',()=>edit(m,true)));
   const root=el('div');root.className='rt-plugin-results';root.rtContextRevision=m.stats?.rt_context_revision??null;root.hidden=true;body.after(root);views.set(m.id,root);bodies.set(m.id,body);
   state(m).then(v=>repaint(m,v)).catch(e=>alertError(e.message))
  },
  async saved(m){
   await ready;
   if(!m||m.role!=='assistant'||busy.has(m.id))return;
   let n=1;
   if(cfg.ext&&cfg.blocks.some(b=>b.period>1)){
    try{const ctx=await context(m.id);n=ctx.messages.filter(x=>x.role==='assistant').length||1}catch(e){alertError(e.message);return}
   }
   const blocks=cfg.ext?(await Promise.all(cfg.blocks.map(async b=>{try{return await eligible(b,m,n)?b:null}catch(error){alertError(b.name+' · '+error.message);return null;}}))).filter(Boolean):[];
   if(blocks.length||cfg.images&&cfg.autoImage)run(m,blocks,[],true).catch(e=>alertError(e.message))
  }
 }
};
