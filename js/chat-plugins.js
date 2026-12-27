window.createChatPlugins=({chatId,context,refresh,alertError,expand})=>{
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n};
 const btn=(title,fn)=>{const b=el('button',title);b.type='button';b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){alertError(e.message)}finally{b.disabled=false}};return b};
 const panel=document.getElementById('pluginsPanel'),form=document.getElementById('optionsForm');
 const prefix='rt.plugins.v1:'+RT.owner()+':'+chatId;
 let cfg=JSON.parse(localStorage.getItem(prefix)||'{"blocks":[]}');
 let secret=sessionStorage.getItem(prefix+':key')||'';
 const fields={},cache=new Map(),busy=new Set();
 const box=(label)=>{const d=el('details');d.open=true;d.append(el('summary',label));panel.append(d);return d};
 function field(parent,label,key,type='text',value=cfg[key]){
  const l=el('label',label),n=el(type==='area'?'textarea':Array.isArray(type)?'select':'input');
  if(Array.isArray(type))for(const [v,t] of type)n.add(new Option(t,v));
  else if(type!=='area')n.type=type;
  if(type==='checkbox'){n.checked=!!value;l.prepend(n)}else{n.value=value??'';l.append(n)}
  parent.append(l);if(key)fields[key]=n;return n;
 }
 const val=n=>n.type==='checkbox'?n.checked:n.value.trim();
 let list;
 function add(b={}){
  const row=el('fieldset');row.dataset.id=b.id||crypto.randomUUID();
  row.enabled=field(row,'Enabled',null,'checkbox',b.enabled!==false);
  row.titleInput=field(row,'Name',null,'text',b.name);
  row.prompt=field(row,'Prompt',null,'area',b.prompt);
  row.image=field(row,'Use output as image prompt',null,'checkbox',b.image);
  row.append(btn('Remove',()=>row.remove()));list.append(row);
 }
 function draw(){
  panel.replaceChildren();
  const a=box('External blocks');
  field(a,'Enable external blocks','ext','checkbox');

  a.append(el('small','Uses your chat connection. Each enabled block sends a separate request. Use {{message}} for the selected reply.'));
  list=el('div');a.append(list);cfg.blocks.forEach(add);
  a.append(btn('+ Add block',()=>add()));
  const p=box('Image generation');
  field(p,'Enable images','images','checkbox');
  field(p,'Also use external blocks','link','checkbox');
  field(p,'Generate automatically for new replies','autoImage','checkbox');
  field(p,'API type','api',[['','Choose API'],['openai','OpenAI-compatible'],['gemini','Gemini-compatible'],['novelai','NovelAI Diffusion'],['custom','Custom (URL)']]);
  field(p,'Full HTTPS generation endpoint','url');
  field(p,'API key · this tab only','secret','password',secret).autocomplete='off';
  field(p,'Model','model');
  field(p,'Style / extra instructions','style','area');
  field(p,'Aspect ratio','ratio',[['','Provider default'],...['1:1','16:9','9:16','3:4','4:3'].map(v=>[v,v])]);
  field(p,'Gemini resolution','resolution',[['','Provider default'],...['1K','2K','4K'].map(v=>[v,v])]);
  field(p,'Extra request parameters (JSON)','params','area');
  const refs=el('details');refs.append(el('summary','References · Gemini / OpenAI chat'));
  for(let i=0;i<6;i++){
   const k='ref'+i,area=el('fieldset');refs.append(area);
   const name=field(area,['Character','Persona'][i]||'NPC '+(i-1),k,'text',cfg[k]);
   name.placeholder='Names, comma-separated';
   const file=el('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';
   const info=el('small');record(k).then(v=>info.textContent=v?.file?'Saved':'').catch(()=>{});
   file.onchange=async()=>{const f=file.files[0];if(!f)return;
    try{if(f.size>5000000||!/^image\/(png|jpeg|webp)$/.test(f.type))throw Error('Use PNG, JPG or WebP up to 5 MB.');
    await record(k,{file:f});info.textContent='Saved'}catch(e){info.textContent=e.message}};
   area.append(file,info,btn('Remove reference',async()=>{await record(k,{});file.value='';info.textContent=''}))
  }
  p.append(refs);
  p.append(el('small','Preset tags: <image>prompt</image> or [IMG:GEN] with data-iig-instruction. Automatic requests may incur charges. Settings and results stay in this browser.'));
 }
 function save(){
  const next=Object.fromEntries(Object.entries(fields).map(([k,n])=>[k,val(n)]));
  const key=next.secret;delete next.secret;
  next.blocks=[...list.children].map(r=>({id:r.dataset.id,enabled:r.enabled.checked,name:val(r.titleInput),prompt:val(r.prompt),image:r.image.checked}));
  if(next.blocks.some(b=>!b.name||!b.prompt))throw Error('Enter a name and prompt for each block.');
  if(next.images){
   if(!next.api||!/^https:\/\//i.test(next.url)||!next.model&&next.api!=='custom')throw Error('Choose an API, HTTPS endpoint and model.');
   const u=new URL(next.url);if(u.username||u.password)throw Error('Use the key field.');
   if(next.params){const obj=JSON.parse(next.params);if(!obj||Array.isArray(obj)||typeof obj!=='object')throw Error('Expected a JSON object.')}
  }
  localStorage.setItem(prefix,JSON.stringify(next));sessionStorage.setItem(prefix+':key',key);
  cfg=next;secret=key;refresh();
 }
 form.addEventListener('submit',e=>{
  if(panel.hidden||document.getElementById('chatTabs').hidden)return;
  try{save()}catch(err){e.preventDefault();e.stopImmediatePropagation();document.getElementById('optionStatus').textContent=err.message}
 },true);
 document.getElementById('optionsDialog').addEventListener('close',draw);
 let db;
 async function record(id,data){
  db??=new Promise((res,rej)=>{const q=indexedDB.open('rt-chat-plugins',1);q.onupgradeneeded=()=>q.result.createObjectStore('results');q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)});
  const d=await db;
  return new Promise((res,rej)=>{const t=d.transaction('results',data?'readwrite':'readonly'),s=t.objectStore('results'),k=prefix+':'+id,q=data?s.put(data,k):s.get(k);t.oncomplete=()=>res(q.result);t.onabort=()=>rej(t.error)});
 }
 function state(m){
  if(!cache.has(m.id))cache.set(m.id,record(m.id).then(v=>v?.source===m.content?v:{source:m.content,blocks:{},pictures:{}}));
  return cache.get(m.id)
 }
 function prompts(text){
  const out=[];
  String(text).replace(/<image\b[^>]*>([\s\S]*?)<\/image>|<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi,(tag,plain)=>{
   if(plain?.trim())out.push(plain.trim());
   else if(/data-iig-instruction/i.test(tag)){
    const tmp=el('template');tmp.innerHTML=tag;
    try{const p=JSON.parse(tmp.content.firstElementChild.dataset.iigInstruction).prompt;if(typeof p==='string'&&p.trim())out.push(p.trim())}catch{}
   }
   return tag;
  });return out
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
 draw();
 async function image(prompt){
  const {api,url,model,style,ratio,resolution,params}=cfg;
  if(!api||!url)throw Error('Configure Image generation first.');
  const extra=JSON.parse(params||'{}'),headers={'Content-Type':'application/json'};
  if(secret)headers[api==='gemini'?'x-goog-api-key':'Authorization']=api==='gemini'?secret:'Bearer '+secret;
  prompt=[prompt,style].filter(Boolean).join('\n');
  const [w,h]=({'1:1':[1024,1024],'3:4':[768,1024],'4:3':[1024,768],'16:9':[1536,864],'9:16':[864,1536]})[ratio]||[1024,1024];
  let payload={model,prompt,...(ratio?{size:w+'x'+h}:{}),...extra};
  if(api==='gemini'){
   const imageConfig={...(ratio?{aspectRatio:ratio}:{}),...(resolution?{imageSize:resolution}:{})};
   payload={contents:[{parts:[{text:prompt}]}],generationConfig:{responseModalities:['TEXT','IMAGE'],imageConfig},...extra};
  }else if(api==='novelai'){
   payload={action:'generate',model,input:prompt,...extra,parameters:{width:w,height:h,n_samples:1,...extra.parameters}};
  }else if(api==='custom')payload={model,prompt,...(ratio?{aspect_ratio:ratio}:{}),...extra};
  else if(/\/chat\/completions(?:\?|$)/i.test(url))payload={model,messages:[{role:'user',content:prompt}],...extra};
  const partsList=api==='gemini'?payload.contents?.[0]?.parts:null;
  const chatMsg=api==='openai'?payload.messages?.[0]:null;
  if(partsList||chatMsg)for(let i=0;i<6;i++){
   const names=(cfg['ref'+i]||'').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean);
   if(!names.some(n=>prompt.toLowerCase().includes(n)))continue;
   const file=(await record('ref'+i))?.file;if(!file)continue;
   const src=await new Promise((ok,fail)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=()=>fail(reader.error);reader.readAsDataURL(file)});
   if(partsList)partsList.push({inlineData:{mimeType:file.type,data:src.split(',')[1]}});
   else{if(typeof chatMsg.content==='string')chatMsg.content=[{type:'text',text:chatMsg.content}];chatMsg.content.push({type:'image_url',image_url:{url:src}})}
  }
  const endpoint=url.replace(/\{model\}/g,encodeURIComponent(model));
  const res=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify(payload),credentials:'omit',redirect:'error',signal:AbortSignal.timeout(180000)});
  if(!res.ok)throw Error('Image API · HTTP '+res.status);
  const type=res.headers.get('content-type')||'';
  if(type.startsWith('image/'))return res.blob();
  if(/zip/i.test(type)||api==='novelai'&&!type.includes('json'))return unzip(await res.arrayBuffer());
  const j=await res.json(),parts=j.candidates?.[0]?.content?.parts||[],msg=j.choices?.[0]?.message;
  const inline=parts.map(p=>p.inlineData||p.inline_data).find(p=>p?.data);
  const src=inline?.data||j.data?.[0]?.b64_json||j.data?.[0]?.url||j.images?.[0]?.url||j.images?.[0]||j.image||j.url||msg?.images?.[0]?.image_url?.url||msg?.content?.match?.(/(?:https:\/\/|data:image\/)[^\s)"]+/)?.[0];
  if(typeof src!=='string'||!src)throw Error('Image API returned no image.');
  if(/^https:\/\//i.test(src))return src;
  const raw=atob(src.replace(/^data:image\/[\w.+-]+;base64,/,''));return new Blob([Uint8Array.from(raw,x=>x.charCodeAt(0))],{type:inline?.mimeType||'image/png'})
 }
 const views=new Map();
 function sources(m,v){
  const all=prompts(m.content);
  if(cfg.ext&&cfg.link)for(const b of cfg.blocks)if(b.enabled){
   const t=v.blocks[b.id]?.text||'',tags=prompts(t);
   all.push(...(tags.length?tags:b.image&&t.trim()?[t.trim()]:[]))
  }
  if(v.manual)all.push(v.manual);
  return [...new Set(all)]
 }
 function repaint(m,v){
  const root=views.get(m.id);if(!root)return;
  for(const img of root.querySelectorAll('img'))if(img.src.startsWith('blob:'))URL.revokeObjectURL(img.src);
  root.replaceChildren();
  if(cfg.ext)for(const b of cfg.blocks){
   const t=v.blocks[b.id]?.text;if(!b.enabled||!t)continue;
   const d=el('details');d.append(el('summary',b.name));const body=el('div');body.innerHTML=RT.cleanBio(t);d.append(body);root.append(d)
  }
  if(cfg.images)for(const p of sources(m,v)){
   const src=v.pictures['p:'+p];
   if(src){const img=el('img');img.referrerPolicy='no-referrer';img.alt=p;img.src=typeof src==='string'?src:URL.createObjectURL(src);root.append(img)}
   root.append(btn(src?'Regenerate image':'Generate image',()=>run(m,[],[p])))
  }
  if(busy.has(m.id))root.append(el('small','Generating…'));
  root.hidden=!root.childElementCount
 }
 async function run(m,blocks,pics,automatic=false){
  if(busy.has(m.id))throw Error('Generation already in progress.');
  busy.add(m.id);let v;
  try{
   v=await state(m);repaint(m,v);
   for(const b of blocks){
    if(!cfg.ext)break;
    try{
     if(!await RosethornProxy.enabled())throw Error('Connect a chat provider first.');
     const ctx=await context(),idx=ctx.messages.findIndex(x=>x.id===m.id);
     ctx.messages=idx>=0?ctx.messages.slice(0,idx+1):[m];
     const prompt=v.blocks[b.id]?.prompt||b.prompt;
     const task=expand(prompt.replaceAll('{{message}}',()=>RT.visibleMessage(m.content)));
     const text=await RosethornProxy.reply(ctx,task,'extblock');
     v.blocks[b.id]={prompt,text};await record(m.id,v);repaint(m,v)
    }catch(e){alertError(b.name+' · '+e.message)}
   }
   if(automatic&&cfg.autoImage)pics=sources(m,v).filter(p=>!v.pictures['p:'+p]).slice(0,6);
   for(const p of pics){
    if(!cfg.images)break;
    try{v.pictures['p:'+p]=await image(p);await record(m.id,v);repaint(m,v)}catch(e){alertError(e.message)}
   }
  }finally{busy.delete(m.id);if(v)repaint(m,v)}
 }

 async function edit(m,images=false){
  const v=await state(m),d=el('dialog');d.className='rt-plugin-editor';
  const head=el('h3',images?'Image prompt':'External blocks');d.append(head);
  const rows=[];
  if(images){
   const input=field(d,'Prompt',null,'area',v.manual||sources(m,v)[0]||'');
   d.append(btn('Generate',async()=>{if(!val(input))throw Error('Enter a prompt.');v.manual=val(input);await record(m.id,v);d.close();await run(m,[],[v.manual])}))
  }else{
   if(!cfg.blocks.some(b=>b.enabled))d.append(el('p','Add a block in Chat settings → Plugins.'));
   for(const b of cfg.blocks.filter(b=>b.enabled)){
    const prompt=field(d,b.name+' · Prompt',null,'area',v.blocks[b.id]?.prompt||b.prompt);
    const output=field(d,'Result',null,'area',v.blocks[b.id]?.text||'');
    rows.push({b,prompt,output});
    d.append(btn('Run '+b.name,()=>commit([b])))
   }
   async function commit(blocks){
    if(busy.has(m.id))throw Error('Wait for generation to finish.');
    for(const {b,prompt,output} of rows)v.blocks[b.id]={prompt:val(prompt)||b.prompt,text:output.value};
    await record(m.id,v);d.close();repaint(m,v);if(blocks.length)await run(m,blocks,[],true)
   }
   if(rows.length)d.append(btn('Save',()=>commit([])))
  }
  d.append(btn('Close',()=>d.close()));d.onclose=()=>d.remove();document.body.append(d);d.showModal()
 }
 return {
  reset(){for(const r of views.values())for(const img of r.querySelectorAll('img'))if(img.src.startsWith('blob:'))URL.revokeObjectURL(img.src);views.clear()},
  mount(m,body,tools){
   if(m.role!=='assistant'||!cfg.ext&&!cfg.images)return;
   if(cfg.ext){
    const b=btn('',()=>edit(m));b.title='Edit extblocks';b.setAttribute('aria-label',b.title);
    b.innerHTML='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>';tools.prepend(b)
   }
   if(cfg.images)tools.append(btn('Image',()=>edit(m,true)));
   const root=el('div');root.className='rt-plugin-results';root.hidden=true;body.after(root);views.set(m.id,root);
   state(m).then(v=>repaint(m,v)).catch(e=>alertError(e.message))
  },
  saved(m){
   if(!m||m.role!=='assistant'||busy.has(m.id))return;
   const blocks=cfg.ext?cfg.blocks.filter(b=>b.enabled):[];
   if(blocks.length||cfg.images&&cfg.autoImage)run(m,blocks,[],true).catch(e=>alertError(e.message))
  }
 }
};
