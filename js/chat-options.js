(() => {
  const el = id => document.getElementById(id);
  const defaults = {
    provider:'Custom connection',projectId:'',region:'global',modelIds:[],proxyEnabled:false, endpoint:'', apiKey:'', modelName:'', mode:'preset', library:[], selected:'',
    systemPrompt:'', proxyPrompt:'', promptSets:[], selectedPrompt:'', temperature:1, maxTokens:'',
    canvasColor:'#1a0a12', canvasColors:['#1a0a12'], canvasDir:'135deg',
    characterColor:'#14251e', characterColors:['#14251e'], characterDir:'135deg',
    userColor:'#382734', userColors:['#382734'], userDir:'135deg',
    noContainers:false, pattern:'Rose', appearanceThemes:[], appearanceByChat:{}, mobileFormatShortcuts:true,
    image:null, imageRef:null, bgBlur:0, bgDim:35, bgBrightness:100,
    fontSize:16, fontFamily:'inherit',
    textColor:'#f7e6ee', italicColor:'#b8a8b2', editedColor:'#c2b3ff',
    boldColor:'#ffffff', codeColor:'#39ff9e', dialogueColor:'#ffd6e8'
  };
  let saved = structuredClone(defaults), editing, db, owner, wallURL, section;
  const dialog = el('optionsDialog');
  const chatId=new URLSearchParams(location.search).get('id')||'';
  const chatKey=/^(?:local:)?[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(chatId)?chatId:'';
  const patternTypes=['Rose','Star','Heart','Flame','Cat','Flower','Wings','None'];
  const appearanceKeys=['canvasColor','canvasColors','canvasDir','characterColor','characterColors','characterDir','userColor','userColors','userDir','noContainers','pattern','image','imageRef','bgBlur','bgDim','bgBrightness','fontSize','fontFamily','textColor','italicColor','editedColor','boldColor','codeColor','dialogueColor'];
  const patternPair=name=>name==='Rose'?['bloom','bud']:['chat-pattern-'+name.toLowerCase()+'-a','chat-pattern-'+name.toLowerCase()+'-b'];
  let selectedAppearance='',wallSource=null,wallPending=false,wallSequence=0;
  const wallpaperCache=new Map();
  function appearanceSnapshot(source){
    const value={};
    for(const key of appearanceKeys)value[key]=structuredClone(Object.hasOwn(source||{},key)?source[key]:defaults[key]);
    ensureGradientArrays(value);
    if(!patternTypes.includes(value.pattern))value.pattern='Rose';
    return value;
  }
  function appearanceThemes(data=saved){return Array.isArray(data.appearanceThemes)?data.appearanceThemes.filter(theme=>theme&&typeof theme.id==='string'&&typeof theme.name==='string'&&theme.style):[];}
  function appearanceForChat(data=saved){
    const entry=chatKey&&data.appearanceByChat?.[chatKey];
    return appearanceSnapshot(entry?.style?{...data,...entry.style}:data);
  }
  function appliedTheme(data=saved){
    const entry=chatKey&&data.appearanceByChat?.[chatKey];
    const theme=appearanceThemes(data).find(item=>item.id===entry?.themeId);
    return theme&&JSON.stringify(appearanceSnapshot(theme.style))===JSON.stringify(appearanceForChat(data))?theme.id:'';
  }
  // Encode the private reference so older open tabs cannot hydrate every saved wallpaper.
  function wallpaperRef(value){
    if(typeof value!=='string')return null;
    let ref=value;
    if(value.startsWith('rtref:'))try{ref=decodeURIComponent(value.slice(6));}catch{return null;}
    return RT.isPluginMediaRef(ref)?ref:null;
  }
  function storedWallpaperRef(ref){return 'rtref:'+encodeURIComponent(ref);}
  function rememberWallpaper(ref,blob){
    wallpaperCache.delete(ref);wallpaperCache.set(ref,blob);
    while(wallpaperCache.size>3)wallpaperCache.delete(wallpaperCache.keys().next().value);
  }
  function setWallpaper(blob){
    if(wallURL)URL.revokeObjectURL(wallURL);
    wallURL=blob?URL.createObjectURL(blob):null;
    document.body.classList.toggle('has-wallpaper',!!wallURL);
    document.documentElement.style.setProperty('--wall',wallURL?'url("'+wallURL+'")':'none');
  }
  function showWallpaper(src){
    const source=src.image instanceof Blob?src.image:wallpaperRef(src.imageRef);
    if(source===wallSource&&(wallURL||wallPending||!source))return;
    wallSource=source;wallPending=false;const sequence=++wallSequence;
    if(source instanceof Blob){setWallpaper(source);return;}
    if(!source){setWallpaper(null);return;}
    const cached=wallpaperCache.get(source);
    if(cached){setWallpaper(cached);return;}
    setWallpaper(null);wallPending=true;
    RT.downloadPluginReference(source,'chat-background').then(blob=>{
      if(!owner||RT.owner()!==owner.slice(5))return;
      rememberWallpaper(source,blob);
      if(sequence===wallSequence){wallPending=false;setWallpaper(blob);}
    }).catch(()=>{if(sequence===wallSequence){wallPending=false;if(dialog.open&&section==='appearance')el('optionStatus').textContent='Background image unavailable. Reopen the chat to retry.';}});
  }
  async function durableAppearance(source){
    const style=appearanceSnapshot(source);
    if(style.image instanceof Blob){
      if(style.image.size>5000000)throw Error('Choose a background image up to 5 MB.');
      const ref=await RT.uploadPluginReference(style.image);
      rememberWallpaper(ref,style.image);style.imageRef=storedWallpaperRef(ref);style.image=null;
    }
    if(style.imageRef){const ref=wallpaperRef(style.imageRef);if(!ref)throw Error('Invalid background reference.');style.imageRef=storedWallpaperRef(ref);}
    return style;
  }
  function chatThemeAssignments(data,style,themeId){
    if(!chatKey){Object.assign(data,style);return;}
    data.appearanceByChat={...(data.appearanceByChat||{}),[chatKey]:{themeId:themeId||'',style}};
  }
  function updatePattern(name){
    if(!patternTypes.includes(name))name='Rose';
    const wall=el('chatPatternWall');if(!wall)return;
    wall.toggleAttribute('hidden',name==='None');
    if(name!=='None'){
      const pair=patternPair(name);
      wall.querySelectorAll('#roseTile > use').forEach((use,index)=>{
        const id='#'+pair[index%2];
        use.setAttributeNS('http://www.w3.org/1999/xlink','xlink:href',id);
        use.setAttribute('href',id);
      });
    }
    el('chatPatternOptions')?.querySelectorAll('button[data-pattern]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.pattern===name)));
  }
  function forStorage(data){
    const value=structuredClone(data);
    for(const entry of [value,...(value.profiles||[])]){
      if(entry.apiKey)entry.proxyEnabled=false;
      delete entry.apiKey;
      if(entry.endpoint){
        try{
          const url=new URL(entry.endpoint);
          if(url.search||url.hash||url.username||url.password||url.protocol!=='https:')entry.endpoint='';
        }catch{entry.endpoint='';}
      }
    }
    return value;
  }
  let wrappingKey;
  async function protect(data){
    const value=forStorage(data);
    if(!owner.startsWith('user:'))throw Error('Sign in before saving a connection.');
    wrappingKey??=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    const source=[data,...(data.profiles||[])];
    const entries=[value,...(value.profiles||[])];
    for(const [i,entry] of entries.entries()){
      delete entry.sealed;
      const secret=source[i].apiKey?.trim();
      if(!secret||!entry.endpoint)continue;
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const additionalData=new TextEncoder().encode(owner+'|'+entry.endpoint);
      const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},wrappingKey,new TextEncoder().encode(secret));
      entry.sealed={iv,bytes};entry.proxyEnabled=source[i].proxyEnabled;
    }
    return value;
  }
  async function restoreSecrets(data){
    if(!data)return;
    for(const entry of [data,...(data.profiles||[])]){
      if(!entry.sealed)continue;
      try{
        const {iv,bytes}=entry.sealed;
        const additionalData=new TextEncoder().encode(owner+'|'+entry.endpoint);
        entry.apiKey=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData},wrappingKey,bytes));
      }catch{entry.apiKey='';entry.proxyEnabled=false}
      delete entry.sealed;
    }
  }
  window.rtChatQuestion=function(title,action='OK',initial,limit=70){
    return new Promise(resolve=>{
      const d=document.createElement('dialog');
      d.className='rt-plugin-editor rt-chat-question';
      d.setAttribute('aria-label',title);
      d.innerHTML='<form novalidate><h3></h3><div role="alert"></div><footer><button type="button">Cancel</button><button type="submit"></button></footer></form>';
      const form=d.firstChild,error=form.querySelector('[role=alert]');
      form.querySelector('h3').textContent=title;
      const cancel=form.querySelector('button');
      if(action==='OK')cancel.remove();
      else cancel.onclick=()=>d.close();
      form.querySelector('[type=submit]').textContent=action;
      let input;
      if(initial!==undefined){
        input=document.createElement('input');
        input.value=initial;input.autocomplete='off';input.setAttribute('aria-label',title);
        input.oninput=()=>error.textContent='';
        error.before(input);
      }
      form.onsubmit=e=>{
        e.preventDefault();
        if(input&&(!input.value.trim()||input.value.trim().length>limit)){
          error.textContent='Enter a name between 1 and '+limit+' characters.';
          input.focus();return;
        }
        d.close('save');
      };
      d.onclose=()=>{d.remove();resolve(d.returnValue==='save'?(input?input.value.trim():true):null)};
      document.body.append(d);d.showModal();if(input){input.focus();input.select()}
    });
  };
  const promptName=title=>window.rtChatQuestion(title,'Save','');
  const askRemove=title=>window.rtChatQuestion(title,'Remove');
  async function initialize() {
    try {
      const res = await fetch(window.ROSETHORN_API.endpoints.me(), {credentials:'include'});
      const data = res.ok ? await res.json() : {};
      owner = (data.user || data).id;
    } catch {}
    if(!owner||owner!==RT.owner())throw Error('Account unavailable');
    owner='user:'+owner;
    try{
    db = await new Promise((resolve,reject) => {
      const q = indexedDB.open('rosethorn-chat-preferences',2);
      q.onupgradeneeded = () => {
        if(!q.result.objectStoreNames.contains('profiles')){q.result.createObjectStore('profiles');return;}
        const scan=q.transaction.objectStore('profiles').openCursor();
        scan.onsuccess=()=>{const cursor=scan.result;if(cursor){cursor.update(forStorage(cursor.value));cursor.continue();}};
      };
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    });
    const data = await new Promise((resolve,reject) => {
      const q = db.transaction('profiles').objectStore('profiles').get(owner);
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    });
    wrappingKey=await new Promise((resolve,reject)=>{
      const q=db.transaction('profiles').objectStore('profiles').get('key:'+owner);
      q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
    });
    await restoreSecrets(data);
    Object.assign(saved,data);
    legacy=!!data&&data.syncRevision==null;
    }catch{db=null}
    await syncOptions();
    if (!saved.roseTheme && saved.canvasColor==='#101e18') saved.canvasColor='#1a0a12';
    saved.roseTheme=true; delete saved.panelColor;
    apply();
  }
  function buildBgCss(colors, dir, fallback) {
    const arr = Array.isArray(colors) && colors.length ? colors.slice(0, 3) : [fallback];
    if (arr.length === 1) return arr[0];
    return dir === 'radial'
      ? `radial-gradient(circle at 50% 45%, ${arr.join(', ')})`
      : `linear-gradient(${dir || '135deg'}, ${arr.join(', ')})`;
  }
  function ensureGradientArrays(obj) {
    if (!Array.isArray(obj.canvasColors) || !obj.canvasColors.length) obj.canvasColors = [obj.canvasColor || '#1a0a12'];
    if (!Array.isArray(obj.characterColors) || !obj.characterColors.length) obj.characterColors = [obj.characterColor || '#14251e'];
    if (!Array.isArray(obj.userColors) || !obj.userColors.length) obj.userColors = [obj.userColor || '#382734'];
    if (obj.canvasColors.length > 3) obj.canvasColors.length = 3;
    if (obj.characterColors.length > 3) obj.characterColors.length = 3;
    if (obj.userColors.length > 3) obj.userColors.length = 3;
    obj.canvasColor = obj.canvasColors[0];
    obj.characterColor = obj.characterColors[0];
    obj.userColor = obj.userColors[0];
  }
  function apply(src = saved) {
    // Account preference, independent of the current chat's named appearance.
    document.body.classList.toggle('rt-hide-mobile-format',src.mobileFormatShortcuts===false);
    if(src===saved)src=appearanceForChat(saved);
    ensureGradientArrays(src);
    const css = document.documentElement.style;
    css.setProperty('--canvas', src.canvasColors[0]);
    css.setProperty('--canvas-bg', buildBgCss(src.canvasColors, src.canvasDir, '#1a0a12'));
    css.setProperty('--character', src.characterColors[0]);
    css.setProperty('--character-bg', buildBgCss(src.characterColors, src.characterDir, '#14251e'));
    css.setProperty('--user', src.userColors[0]);
    css.setProperty('--user-bg', buildBgCss(src.userColors, src.userDir, '#382734'));

    const rgb = (src.canvasColors[0] || '#1a0a12').match(/[0-9a-f]{2}/gi)?.map(hex => parseInt(hex, 16) / 255);
    if (rgb?.length === 3) {
      const linear = rgb.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      const luminance = linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
      css.setProperty('--rose-pattern', luminance > 0.6 ? 'color-mix(in srgb,var(--canvas),#6c2948 24%)' : 'color-mix(in srgb,var(--canvas),#fff1f6 23%)');
      css.setProperty('--canvas-ink', luminance > 0.38 ? '#26131d' : '#fff0f7');
    }

    updatePattern(src.pattern);
    showWallpaper(src);
    css.setProperty('--wall-blur', `${Number(src.bgBlur ?? 0)}px`);
    css.setProperty('--wall-dim', String((Number(src.bgDim ?? 35)) / 100));
    css.setProperty('--wall-bright', `${Number(src.bgBrightness ?? 100)}%`);

    css.setProperty('--chat-font-size', `${Number(src.fontSize ?? 16)}px`);
    css.setProperty('--chat-font-family', src.fontFamily || 'inherit');
    css.setProperty('--chat-text-color', src.textColor || '#f7e6ee');
    css.setProperty('--chat-italic-color', src.italicColor || '#b8a8b2');
    css.setProperty('--chat-edited-color', src.editedColor || '#c2b3ff');
    css.setProperty('--chat-bold-color', src.boldColor || '#ffffff');
    css.setProperty('--chat-code-color', src.codeColor || '#39ff9e');
    css.setProperty('--chat-dialogue-color', src.dialogueColor || '#ffd6e8');
    document.body.classList.toggle('no-message-containers', Boolean(src.noContainers));

  }
  let revision=-1,pulling,legacy=false,localOnly=false;
  async function pack(value){
    // Migrate an existing account wallpaper when it fits the site limit. If offline,
    // keep the previous wallpaper rather than losing it while saving other settings.
    if(value.image instanceof Blob&&value.image.size<=5000000){
      try{const ref=await RT.uploadPluginReference(value.image);rememberWallpaper(ref,value.image);value.imageRef=storedWallpaperRef(ref);value.image=null;}catch{}
    }
    const data=structuredClone(value);
    delete data.syncRevision;
    if(data.image){
      if(data.image.size>11*1024*1024)throw Error('Choose a background under 11 MB to sync.');
      data.image=await new Promise((resolve,reject)=>{
        const reader=new FileReader();reader.onload=()=>resolve(reader.result);
        reader.onerror=()=>reject(reader.error);reader.readAsDataURL(value.image);
      });
    }
    return data;
  }
  async function cache(value){
    if(!db)return;
    const protectedData=await protect({...value,syncRevision:revision});
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('profiles','readwrite');
      tx.objectStore('profiles').put(wrappingKey,'key:'+owner);
      tx.objectStore('profiles').put(protectedData,owner);
      tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error);
    });
  }
  async function upload(value){
    if(revision<0)throw Error('Account settings unavailable. Reload before saving.');
    const result=await RT.chatConfig(owner.slice(5),'options',revision,await pack(value));
    revision=result.version;legacy=false;localOnly=false;
    await cache(value).catch(()=>{});
  }
  async function pull(){
    if(!owner||dialog.open||!previewBar.hidden)return;
    const account=owner.slice(5);
    const remote=await RT.chatConfig(account,'options',revision);
    if(dialog.open||!previewBar.hidden||remote.version<revision)return;
    if(remote.value){
      const data=remote.value;
      if(data.image){
        if(!/^data:image\/(png|jpeg|webp);base64,/i.test(data.image))throw Error('Invalid background');
        const [type,raw]=data.image.split(',');
        data.image=new Blob([Uint8Array.from(atob(raw),c=>c.charCodeAt(0))],{type:type.slice(5,-7)});
      }
      if((legacy||localOnly)&&saved.proxyEnabled&&!data.proxyEnabled&&await RT.ask('Sync this connection?',
        'Replace the account connection with this device’s saved connection and encrypted keys?','Sync connection')){
        revision=remote.version;
        for(const k of [...connectionFields,'proxyEnabled','profiles','profileId','modelIds'])data[k]=saved[k];
        await upload(data);
      }
      saved={...structuredClone(defaults),...data};
      revision=Math.max(revision,remote.version);
      if(!legacy&&!localOnly)await cache(saved).catch(()=>{});
      apply();document.dispatchEvent(new Event('chat-display-change'));
    }else{
      revision=remote.version;
      if(!revision&&legacy){
        const secret=[saved,...(saved.profiles||[])].some(p=>p.apiKey);
        if(!secret||await RT.ask('Sync chat settings?',
          'Save your connections, API keys, presets and appearance encrypted on your account for use on other devices?','Sync settings')){
          await upload(saved);
        }else {legacy=false;localOnly=true;}
      }
    }
  }
  function syncOptions(){
    return pulling??=pull().catch(()=>{
      providerNotice('warning','Chat settings could not sync. Reconnect and reload.');
    }).finally(()=>{pulling=null});
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)ready.then(syncOptions)});
  const ready = initialize().catch(() => { db=null; });
  const fields = ['endpoint','apiKey','modelName','systemPrompt','temperature','maxTokens','bgBlur','bgDim','bgBrightness','fontFamily','textColor','italicColor','editedColor','boldColor','codeColor','dialogueColor'];
  const tuning = {
    alternatives:['Reply alternatives',1,8,1],context:['Context budget (approx. tokens)',1,2000000,1],top_p:['Top P',0,1,0.01],
    top_k:['Top K',0,10000,1],frequency_penalty:['Frequency penalty',-2,2,0.01],
    presence_penalty:['Presence penalty',-2,2,0.01],repetition_penalty:['Repetition penalty',0,4,0.01],
    seed:['Seed',-1,2147483647,1]
  };
  for(const [key,[title,min,max,step]] of Object.entries(tuning)){
    const label=document.createElement('label');label.textContent=title;
    const input=document.createElement('input');Object.assign(input,{id:key,type:'number',min,max,step,placeholder:'Provider default'});
    label.append(input);if(key==='context')input.placeholder='16384';el('advancedFields').append(label);
  }
  for(const [key,title,values] of [['reasoning_effort','Reasoning effort',['low','medium','high']],['showReasoning','Show provider reasoning',['on','off']],['verbosity','Verbosity',['low','medium','high']]]){
    const label=document.createElement('label');label.textContent=title;
    const select=document.createElement('select');select.id=key;select.add(new Option(key==='showReasoning'?'On by default':'Provider default',''));
    for(const value of values)select.add(new Option(value,value));label.append(select);el('advancedFields').append(label);
  }
  const parameters=['temperature','maxTokens',...Object.keys(tuning),'reasoning_effort','verbosity','delivery','mergeSystem','logitBias'];
  fields.push('showReasoning',...parameters.slice(2),'banned','prefill','proxyPrompt');
  const currentPreset=()=>editing.library.find(p=>p.id===editing.selected);
  function remember(){const p=currentPreset();if(p)p.params=Object.fromEntries(parameters.map(k=>[k,el(k).value]));}
  function restore(){for(const k of parameters)el(k).value=currentPreset()?.params?.[k]??saved[k]??'';}
  function tabs(mode) {
    editing.mode = mode;
    const preset = mode === 'preset';
    el('presets').hidden = !preset;
    el('promptPanel').hidden = preset; el('promptExtra').hidden=preset;
    el('presetTab').setAttribute('aria-pressed',preset);
    el('promptTab').setAttribute('aria-pressed',!preset);
  }
  function renderBlocks() {
    const list = el('blocks');
    list.replaceChildren();
    const preset = editing.library.find(p => p.id === editing.selected);
    if (!preset) return;
    preset.blocks.forEach((block,i) => {
      const row = document.createElement('div');
      if(!block.name.toLowerCase().includes(el('blockSearch').value.toLowerCase()))return;
      row.className='block';
      const check=document.createElement('input');
      check.type='checkbox'; check.checked=block.enabled;
      check.setAttribute('aria-label','Enable '+block.name);
      check.onchange=() => {block.enabled=check.checked;};
      const name=document.createElement('span'); name.textContent=block.name;
      check.setAttribute('role','switch');
      row.dataset.index=i;
      function control(text,label,action){
        const button=document.createElement('button');button.type='button';button.textContent=text;
        button.title=label;button.setAttribute('aria-label',label);
        if(action)button.onclick=action;return button;
      }
      const handle=control('☰','Reorder '+block.name+' (drag or use arrow keys)');
      handle.className='drag-handle';
      function move(to){
        if(to<0||to>=preset.blocks.length||to===i)return;
        preset.blocks.splice(to,0,preset.blocks.splice(i,1)[0]);renderBlocks();
        list.querySelector('[data-index="'+to+'"] .drag-handle')?.focus({preventScroll:true});
      }
      handle.onkeydown=e=>{
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();move(i+(e.key==='ArrowDown'?1:-1));}
      };
      handle.onpointerdown=e=>{
        if(e.button!==0)return;
        handle.setPointerCapture(e.pointerId);row.classList.add('dragging');
        const box=row.getBoundingClientRect();
        const ghost=row.cloneNode(true);ghost.classList.add('drag-ghost');ghost.setAttribute('aria-hidden','true');ghost.inert=true;
        Object.assign(ghost.style,{width:box.width+'px',height:box.height+'px',left:box.left+'px',top:box.top+'px'});
        dialog.append(ghost);
        let target=i;
        function over(event){
          ghost.style.transform='translate('+ (event.clientX-e.clientX)+'px,'+(event.clientY-e.clientY)+'px)';
          const scroll=dialog.querySelector('.options-scroll'),bounds=scroll.getBoundingClientRect();
          if(event.clientY<bounds.top+36)scroll.scrollTop-=24;
          if(event.clientY>bounds.bottom-36)scroll.scrollTop+=24;
          const hit=document.elementFromPoint(event.clientX,event.clientY)?.closest('#blocks .block');
          if(hit)target=Number(hit.dataset.index);
          list.querySelectorAll('.drop-target').forEach(n=>n.classList.remove('drop-target'));
          if(hit!==row)hit?.classList.add('drop-target');
          for(const node of list.children){
            const index=Number(node.dataset.index);
            node.style.translate=(i<index&&index<=target?'0 -4px':target<=index&&index<i?'0 4px':'');
          }
        }
        handle.onpointermove=over;
        handle.onlostpointercapture=()=>{ghost.remove();list.querySelectorAll('.block').forEach(n=>n.style.translate='');handle.onpointermove=null;handle.onpointerup=null;row.classList.remove('dragging');list.querySelector('.drop-target')?.classList.remove('drop-target');};
        handle.onpointerup=event=>{over(event);ghost.remove();move(target);};
      };
      const pencil=control('✎','Edit '+block.name,()=>{
        el('editName').value=block.name;el('editRole').value=block.role;
        el('editTrigger').value=block.trigger||'';el('editPosition').value=block.position||'relative';
        el('editDepth').value=block.depth??0;el('editContent').value=block.content;
        el('editPosition').onchange=()=>{el('depthLabel').hidden=el('editPosition').value!=='depth';};
        el('editPosition').onchange();
        el('blockForm').onsubmit=event=>{
          event.preventDefault();
          Object.assign(block,{name:el('editName').value.trim(),role:el('editRole').value,trigger:el('editTrigger').value,
            position:el('editPosition').value,depth:Number(el('editDepth').value),content:el('editContent').value});
          el('blockDialog').close();renderBlocks();
        };
        el('blockDialog').showModal();
      });
      const duplicate=control('','Duplicate '+block.name,()=>{
        const copy=structuredClone(block);copy.name+=' (copy)';if(!copy.marker)copy.identifier=window.RosethornChats.newId();
        preset.blocks.splice(i+1,0,copy);renderBlocks();
      });
      duplicate.classList.add('rt-block-duplicate');duplicate.innerHTML='<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 8H7.2C6.0799 8 5.51984 8 5.09202 8.21799C4.71569 8.40973 4.40973 8.71569 4.21799 9.09202C4 9.51984 4 10.0799 4 11.2V16.8C4 17.9201 4 18.4802 4.21799 18.908C4.40973 19.2843 4.71569 19.5903 5.09202 19.782C5.51984 20 6.0799 20 7.2 20H12.8C13.9201 20 14.4802 20 14.908 19.782C15.2843 19.5903 15.5903 19.2843 15.782 18.908C16 18.4802 16 17.9201 16 16.8V16M11.2 16H16.8C17.9201 16 18.4802 16 18.908 15.782C19.2843 15.5903 19.5903 15.2843 19.782 14.908C20 14.4802 20 13.9201 20 12.8V7.2C20 6.0799 20 5.51984 19.782 5.09202C19.5903 4.71569 19.2843 4.40973 18.908 4.21799C18.4802 4 17.9201 4 16.8 4H11.2C10.0799 4 9.51984 4 9.09202 4.21799C8.71569 4.40973 8.40973 4.71569 8.21799 5.09202C8 5.51984 8 6.07989 8 7.2V12.8C8 13.9201 8 14.4802 8.21799 14.908C8.40973 15.2843 8.71569 15.5903 9.09202 15.782C9.51984 16 10.0799 16 11.2 16Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      const remove=control('×','Remove '+block.name,async()=>{if(await askRemove('Remove '+block.name+'?')){preset.blocks.splice(i,1);renderBlocks();}});
      row.append(handle,name,duplicate,remove,pencil,check);list.append(row);
    });
  }
  const connectionFields=['provider','projectId','region','endpoint','apiKey','modelName'];
  let discovery;
  for(const name of ChatProviders.names)el('provider').add(new Option(name,name));
  const modelInput=el('modelName'),modelResults=el('modelResults');
  let visibleModels=[],modelIndex=-1;
  function closeModels(){modelResults.hidden=true;modelInput.setAttribute('aria-expanded','false');modelInput.removeAttribute('aria-activedescendant')}
  function showModels(all=false){
    const q=all?'':modelInput.value.trim().toLowerCase();
    visibleModels=[...new Set(editing.modelIds||[])].filter(id=>id.toLowerCase().includes(q)||q.split(/[ /_-]+/).every(t=>id.toLowerCase().includes(t)));
    modelResults.replaceChildren();modelIndex=-1;
    for(const [i,id] of visibleModels.entries()){
      const button=document.createElement('button');button.type='button';button.id='rt-model-'+i;button.setAttribute('role','option');button.setAttribute('aria-selected',String(id===modelInput.value));button.textContent=id;
      button.onpointerdown=e=>e.preventDefault();button.onclick=()=>chooseModel(id);modelResults.append(button);
    }
    if(!visibleModels.length){const empty=document.createElement('p');empty.textContent='No matching model. Enter the exact model ID to use it.';modelResults.append(empty)}
    modelResults.hidden=false;modelInput.setAttribute('aria-expanded','true');
  }
  function chooseModel(id){modelInput.value=id;editing.proxyEnabled=!!id;closeModels();connectionUI()}
  function modelList(ids,selected){editing.modelIds=ids||[];modelInput.value=selected||'';closeModels()}
  modelInput.oninput=()=>{editing.proxyEnabled=!!modelInput.value.trim();showModels();connectionUI()};
  modelInput.onfocus=()=>showModels(true);
  el('modelToggle').onclick=()=>modelResults.hidden?showModels(true):closeModels();
  modelInput.onkeydown=e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeModels();return}
    if(e.key==='Enter'){e.preventDefault();chooseModel(visibleModels[modelIndex]||modelInput.value.trim());return}
    if(!['ArrowDown','ArrowUp'].includes(e.key))return;e.preventDefault();
    if(modelResults.hidden)showModels(true);
    if(!visibleModels.length)return;
    modelIndex=(modelIndex+(e.key==='ArrowDown'?1:-1)+visibleModels.length)%visibleModels.length;
    const button=modelResults.children[modelIndex];modelInput.setAttribute('aria-activedescendant',button.id);
    for(const [i,b] of [...modelResults.children].entries())b.setAttribute('aria-selected',String(i===modelIndex));button.scrollIntoView({block:'nearest'});
  };
  document.addEventListener('pointerdown',e=>{if(!e.target.closest('.rt-model-picker'))closeModels()});
  function connectionUI(){
    const vertex=el('provider').value==='Google Vertex AI';
    el('vertexFields').hidden=!vertex;
    el('credentialLabel').textContent=vertex?'OAuth access token':'API key';
    el('endpoint').readOnly=el('provider').value!=='Custom connection';
    el('disconnectProvider').disabled=!editing.proxyEnabled;
  }
  function invalidate(){
    discovery?.abort();el('connectProvider').disabled=false;
    editing.proxyEnabled=false;editing.modelIds=[];modelList([],'');el('connectionStatus').textContent='Connect to load models.';
    connectionUI();
  }
  function updateEndpoint(){
    el('endpoint').value=ChatProviders.endpoint(el('provider').value,el('projectId').value.trim(),el('region').value.trim());
    invalidate();
  }
  el('provider').onchange=()=>{el('apiKey').value='';editing.profileId='';profileList();updateEndpoint();};
  el('projectId').oninput=el('region').oninput=updateEndpoint;
  el('endpoint').oninput=()=>{el('apiKey').value='';invalidate();};el('apiKey').oninput=invalidate;
  el('disconnectProvider').onclick=()=>{el('apiKey').value='';invalidate()};
  el('connectProvider').onclick=async()=>{
    const previous=modelInput.value.trim();invalidate();
    discovery=new AbortController();const request=discovery;
    el('connectProvider').disabled=true;el('connectionStatus').textContent='Connecting…';
    try{
      const ids=await ChatProviders.list(Object.fromEntries(connectionFields.map(k=>[k,el(k).value])),request.signal);
      if(request.signal.aborted)return;
      editing.modelIds=ids;editing.proxyEnabled=true;
      modelList(ids,previous||ids[0]);
      el('connectionStatus').textContent='Connected · '+ids.length+' models';
    }catch(error){if(!request.signal.aborted)el('connectionStatus').textContent=error.message==='Failed to fetch'?'Connection failed. Check the URL, network and browser access (CORS).':error.message;}
    finally{if(!request.signal.aborted){el('connectProvider').disabled=false;connectionUI();}}
  };
  function restoreConnection(p){
    discovery?.abort();el('connectProvider').disabled=false;
    for(const k of connectionFields)if(k!=='modelName')el(k).value=p[k]||(k==='provider'?'Custom connection':k==='region'?'global':'');
    editing.proxyEnabled=!!p.proxyEnabled;editing.modelIds=p.modelIds||[];
    modelList(editing.modelIds,p.manualModel||p.modelName);connectionUI();
    el('connectionStatus').textContent=editing.proxyEnabled?'Saved connection':'Connect to load models.';
  }
  function profileList(){
    editing.profiles??=[];
    el('profileList').replaceChildren(new Option('Unsaved connection',''),...editing.profiles.map(p=>new Option(p.name,p.id)));
    el('profileList').value=editing.profileId||'';
  }
  el('profileList').onchange=e=>{
    editing.profileId=e.target.value;
    const profile=editing.profiles.find(p=>p.id===editing.profileId);
    restoreConnection(profile||{});
  };
  el('saveProfile').onclick=async()=>{
    const name=await promptName('Connection profile name');if(!name?.trim())return;
    const profile={name:name.trim(),id:window.RosethornChats.newId()};
    for(const k of connectionFields)profile[k]=el(k).value;
    Object.assign(profile,{modelIds:editing.modelIds,proxyEnabled:editing.proxyEnabled});editing.profiles.push(profile);editing.profileId=profile.id;profileList();
  };
  el('removeProfile').onclick=async()=>{if(!editing.profileId||!await RT.ask('Remove connection?','The saved connection profile will be removed.','Remove'))return;editing.profiles=editing.profiles.filter(p=>p.id!==editing.profileId);editing.profileId='';profileList();};
  // Named prompt collections belong to the account options, not the connection profile.
  const PROMPT_LIMIT=40000, PROMPT_SLOTS=6;
  const promptKeys=['systemPrompt','proxyPrompt','prefill','banned'];
  const promptValues=source=>Object.fromEntries(promptKeys.map(k=>[k,String(source?.[k]??'')]));
  const promptId=()=>window.RosethornChats.newId();
  function ensurePromptSets(data){
    if(!Array.isArray(data.promptSets)||!data.promptSets.length){
      const initial={id:promptId(),name:'Default',...promptValues(data)};
      data.promptSets=[initial];data.selectedPrompt=initial.id;
      // Preserve connection-specific instructions from older versions as independent prompts.
      const seen=new Set([initial.proxyPrompt]);
      for(const profile of data.profiles||[]){
        const legacy=String(profile.proxyPrompt??'');
        if(!legacy||seen.has(legacy))continue;
        seen.add(legacy);
        data.promptSets.push({...initial,id:promptId(),name:String(profile.name||'Imported connection')+' (prompt)',proxyPrompt:legacy});
      }
    }
    if(!data.promptSets.some(p=>p.id===data.selectedPrompt))data.selectedPrompt=data.promptSets[0].id;
  }
  const activePrompt=()=>editing.promptSets.find(p=>p.id===editing.selectedPrompt);
  function promptCounts(){
    for(const k of ['systemPrompt','proxyPrompt'])el(k+'Count').textContent=el(k).value.length.toLocaleString('en-US')+' / 40,000';
  }
  function rememberPrompt(){
    const p=activePrompt();
    if(p)for(const k of promptKeys)p[k]=el(k).value;
    for(const k of promptKeys)editing[k]=el(k).value;
  }
  function loadPrompt(){
    const p=activePrompt();
    for(const k of promptKeys)el(k).value=editing[k]=String(p?.[k]??'');
    el('promptChoice').replaceChildren(...editing.promptSets.map(item=>new Option(item.name,item.id)));
    el('promptChoice').value=editing.selectedPrompt;
    el('deletePrompt').disabled=editing.promptSets.length<=1;
    for(const id of ['newPrompt','duplicatePrompt']){el(id).disabled=editing.promptSets.length>=PROMPT_SLOTS;el(id).title=el(id).disabled?'Maximum 6 saved prompts':'';}
    el('promptSlots').textContent=editing.promptSets.length+' / '+PROMPT_SLOTS;
    promptCounts();
  }
  el('promptChoice').onchange=e=>{const next=e.target.value;rememberPrompt();editing.selectedPrompt=next;loadPrompt();};
  for(const k of promptKeys)el(k).addEventListener('input',()=>{if(editing){rememberPrompt();promptCounts();}});
  for(const k of ['systemPrompt','proxyPrompt']){
    const field=el(k);field.maxLength=PROMPT_LIMIT;
    field.addEventListener('paste',event=>{
      const text=event.clipboardData?.getData('text/plain');if(!text)return;
      // Do not let mobile browsers truncate native paste at an old field limit.
      event.preventDefault();
      const start=field.selectionStart,end=field.selectionEnd;
      const available=Math.max(0,PROMPT_LIMIT-field.value.length+end-start);
      field.setRangeText(text.slice(0,available),start,end,'end');
      field.dispatchEvent(new Event('input',{bubbles:true}));
      if(text.length>available)el('optionStatus').textContent='Prompt limited to 40,000 characters.';
    });
  }
  for(const field of ['systemPrompt','proxyPrompt']){
    const file=el(field+'File');dialog.querySelector('[data-import-prompt="'+field+'"]').onclick=()=>file.click();
    file.onchange=async()=>{
      const f=file.files[0],slot=activePrompt(),current=editing;file.value='';if(!f)return;
      try{
        if(f.size>200000)throw Error('Choose a text file with up to 40,000 characters.');
        const value=await f.text();if(value.length>PROMPT_LIMIT)throw Error('Text exceeds 40,000 characters.');
        if(editing!==current||activePrompt()!==slot||!dialog.open)return;
        if(el(field).value&&!await RT.ask('Replace this prompt?','Importing text replaces only the selected prompt field.','Import'))return;
        if(editing!==current||activePrompt()!==slot||!dialog.open)return;
        el(field).value=value;rememberPrompt();promptCounts();
      }catch(error){el('optionStatus').textContent=error.message||'Could not import the text file.';}
    };
  }
  el('newPrompt').onclick=async()=>{
    if(editing.promptSets.length>=PROMPT_SLOTS)return;
    const draft=editing,name=await promptName('New prompt name');
    if(!name||editing!==draft||!dialog.open||editing.promptSets.length>=PROMPT_SLOTS)return;
    rememberPrompt();const p={id:promptId(),name,...promptValues({})};
    editing.promptSets.push(p);editing.selectedPrompt=p.id;loadPrompt();el('systemPrompt').focus();
  };
  el('renamePrompt').onclick=async()=>{
    const draft=editing,p=activePrompt(),name=await promptName('Rename saved prompt');
    if(!name||editing!==draft||!dialog.open||!editing.promptSets.includes(p))return;
    rememberPrompt();p.name=name;loadPrompt();
  };
  el('duplicatePrompt').onclick=async()=>{
    if(editing.promptSets.length>=PROMPT_SLOTS)return;
    const draft=editing,p=activePrompt(),name=await promptName('Copy prompt as');
    if(!name||editing!==draft||!dialog.open||!editing.promptSets.includes(p))return;
    if(editing.promptSets.length>=PROMPT_SLOTS)return;
    rememberPrompt();const copy={...p,id:promptId(),name};
    editing.promptSets.push(copy);editing.selectedPrompt=copy.id;loadPrompt();
  };
  el('deletePrompt').onclick=async()=>{
    const draft=editing,p=activePrompt();
    if(editing.promptSets.length<=1||!await RT.ask('Delete saved prompt?','Only this prompt collection will be removed. Your connections are unchanged.','Delete'))return;
    if(editing!==draft||!dialog.open||editing.promptSets.length<=1)return;
    const index=editing.promptSets.indexOf(p);if(index<0)return;
    editing.promptSets.splice(index,1);
    editing.selectedPrompt=editing.promptSets[Math.min(index,editing.promptSets.length-1)].id;loadPrompt();
  };
  dialog.querySelectorAll('.rt-prompt-help-button').forEach(button=>{
    button.addEventListener('click',()=>button.setAttribute('aria-expanded',String(button.getAttribute('aria-expanded')!=='true')));
    button.addEventListener('blur',()=>button.setAttribute('aria-expanded','false'));
    button.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();button.setAttribute('aria-expanded','false');button.blur();}});
  });
  dialog.querySelectorAll('[data-resize-prompt]').forEach(handle=>{
    handle.addEventListener('pointerdown',e=>{
      if(e.button!==0)return;e.preventDefault();
      const field=el(handle.dataset.resizePrompt),start=e.clientY,height=field.getBoundingClientRect().height;
      handle.setPointerCapture(e.pointerId);handle.classList.add('is-dragging');
      handle.onpointermove=event=>{field.style.height=Math.round(Math.max(100,Math.min(900,height+start-event.clientY)))+'px';};
      handle.onlostpointercapture=()=>{handle.onpointermove=null;handle.classList.remove('is-dragging');};
    });
  });
  function choices() {
    el('presetChoice').replaceChildren(new Option('None',''),...editing.library.map(p => new Option(p.name,p.id)));
    el('presetChoice').value=editing.selected;
    renderBlocks();
    window.ChatTools?.selectDraftPreset(editing.selected);
  }

  const TEXT_COLOR_KEYS = ['textColor','italicColor','editedColor','boldColor','codeColor','dialogueColor'];
  const GRAD_GROUPS = [
    { key:'canvas', colorsKey:'canvasColors', dirKey:'canvasDir', fallback:'#1a0a12', defaults:['#2d1322','#14251e'] },
    { key:'character', colorsKey:'characterColors', dirKey:'characterDir', fallback:'#14251e', defaults:['#1d382d','#2b1a28'] },
    { key:'user', colorsKey:'userColors', dirKey:'userDir', fallback:'#382734', defaults:['#592544','#28192a'] }
  ];

let activeColorPop = null;
  function closeChatColorPicker() {
    if (activeColorPop) { activeColorPop.remove(); activeColorPop = null; }
  }
  function hexToHsv(hex) {
    const c = String(hex || '#ff2f87').replace('#', '');
    const r = parseInt(c.slice(0, 2), 16) / 255 || 0;
    const g = parseInt(c.slice(2, 4), 16) / 255 || 0;
    const b = parseInt(c.slice(4, 6), 16) / 255 || 0;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d) {
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
      else if (max === g) h = ((b - r) / d + 2) * 60;
      else h = ((r - g) / d + 4) * 60;
    }
    return [Math.round(h), max ? d / max : 0, max];
  }
  function hsvToHex(h, s, v) {
    const f = n => {
      const k = (n + h / 60) % 6;
      return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
    };
    return '#' + [f(5), f(3), f(1)].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  function openChatColorPicker(anchor, initialHex, resetHex, onChange) {
    closeChatColorPicker();
    let [h, s, v] = hexToHsv(initialHex);
    const pop = document.createElement('div');
    pop.className = 'rt-cpick-pop';
    pop.innerHTML = `
      <div class="rt-cpick-sv"><div class="rt-cpick-knob"></div></div>
      <input type="range" class="rt-cpick-hue" min="0" max="360" value="${h}">
      <div class="rt-cpick-hex-row"><span>HEX</span><input type="text" maxlength="7" value="${initialHex.toLowerCase()}" spellcheck="false"></div>
      <div class="rt-cpick-actions">
        <button type="button" class="rt-cpick-reset">↺ Reset</button>
        <button type="button" class="rt-cpick-apply">Apply</button>
      </div>`;
    dialog.append(pop);
    activeColorPop = pop;

    const r = anchor.getBoundingClientRect();
    const pw = 264, ph = 290;
    const left = Math.max(10, Math.min(r.left, window.innerWidth - pw - 10));
    const top = r.bottom + ph + 10 > window.innerHeight ? Math.max(10, r.top - ph - 8) : r.bottom + 8;
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';

    const svBox = pop.querySelector('.rt-cpick-sv');
    const knob = pop.querySelector('.rt-cpick-knob');
    const hueEl = pop.querySelector('.rt-cpick-hue');
    const hexEl = pop.querySelector('.rt-cpick-hex-row input');

    function sync(emit = true) {
      const hex = hsvToHex(h, s, v);
      svBox.style.backgroundColor = `hsl(${h}, 100%, 50%)`;
      knob.style.left = (s * 100) + '%';
      knob.style.top = ((1 - v) * 100) + '%';
      knob.style.background = hex;
      hueEl.value = h;
      if (document.activeElement !== hexEl) hexEl.value = hex;
      if (emit) onChange(hex);
    }
    sync(false);

    function pickSV(e) {
      const b = svBox.getBoundingClientRect();
      s = Math.max(0, Math.min(1, (e.clientX - b.left) / b.width));
      v = 1 - Math.max(0, Math.min(1, (e.clientY - b.top) / b.height));
      sync(true);
    }
    let drag = false;
    svBox.addEventListener('pointerdown', e => { drag = true; svBox.setPointerCapture(e.pointerId); pickSV(e); });
    svBox.addEventListener('pointermove', e => { if (drag) pickSV(e); });
    svBox.addEventListener('pointerup', () => { drag = false; });

    hueEl.oninput = () => { h = Number(hueEl.value); sync(true); };
    hexEl.oninput = () => {
      let val = hexEl.value.trim();
      if (val && !val.startsWith('#')) val = '#' + val;
      if (/^#[0-9a-f]{6}$/i.test(val)) { [h, s, v] = hexToHsv(val); sync(true); }
    };
    pop.querySelector('.rt-cpick-reset').onclick = () => { [h, s, v] = hexToHsv(resetHex); sync(true); };
    pop.querySelector('.rt-cpick-apply').onclick = closeChatColorPicker;

    const onOutside = e => {
      if (!pop.contains(e.target) && !anchor.contains(e.target)) {
        closeChatColorPicker();
        document.removeEventListener('pointerdown', onOutside, true);
      }
    };
    setTimeout(() => document.addEventListener('pointerdown', onOutside, true), 0);
  }

  function renderGradientControl(g) {
    if (!editing) return;
    ensureGradientArrays(editing);
    const colors = editing[g.colorsKey];
    const dir = editing[g.dirKey] || '135deg';
    const isGrad = colors.length > 1;
    el(g.key + 'ModeTag').textContent = isGrad ? `Gradient (${colors.length})` : 'Solid';
    el(g.key + 'PreviewBar').style.background = buildBgCss(colors, dir, g.fallback);
    const dirRow = el(g.key + 'DirRow');
    dirRow.hidden = !isGrad;
    const dirSel = el(g.key + 'Dir');
    dirSel.value = dir;
    if (window.RosethornCustomSelect) window.RosethornCustomSelect.sync(dirSel);

    const row = el(g.key + 'StopsRow');
    row.replaceChildren();
    colors.forEach((hex, idx) => {
      const chip = document.createElement('span');
      chip.className = 'chat-stop-chip';
      const sw = document.createElement('span');
      sw.className = 'chat-stop-swatch';
      sw.style.background = hex;
      const lbl = document.createElement('span');
      lbl.textContent = `Color ${idx + 1}`;
      chip.append(sw, lbl);

      chip.onclick = e => {
        if (e.target.closest('.chat-stop-del')) return;
        e.preventDefault();
        e.stopPropagation();
        const resetColor = idx === 0 ? g.fallback : (g.defaults[idx - 1] || '#ff2f87');
        openChatColorPicker(chip, editing[g.colorsKey][idx], resetColor, newHex => {
          editing[g.colorsKey][idx] = newHex;
          sw.style.background = newHex;
          el(g.key + 'PreviewBar').style.background = buildBgCss(editing[g.colorsKey], editing[g.dirKey], g.fallback);
          apply(editing);
        });
      };

      if (colors.length > 1) {
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'chat-stop-del';
        rm.textContent = '×';
        rm.title = 'Remove color';
        rm.onclick = e => {
          e.preventDefault();
          e.stopPropagation();
          closeChatColorPicker();
          editing[g.colorsKey].splice(idx, 1);
          renderGradientControl(g);
          apply(editing);
        };
        chip.append(rm);
      }
      row.append(chip);
    });

    if (colors.length < 3) {
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'chat-stop-add';
      addBtn.textContent = colors.length === 1 ? '＋ Add 2nd color' : '＋ Add 3rd color';
      addBtn.onclick = e => {
        e.preventDefault();
        e.stopPropagation();
        const cur = editing[g.colorsKey];
        if (cur.length >= 3) return;
        cur.push(g.defaults[cur.length - 1] || '#ff2f87');
        renderGradientControl(g);
        apply(editing);
      };
      row.append(addBtn);
    }
  }

  function syncTextPreview() {
    if (!editing) return;
    const sz = Math.min(24, Math.max(8, Number(editing.fontSize) || 16));
    editing.fontSize = sz;
    el('fontSizeSlider').value = sz;
    el('fontSizeValue').value = `${sz}px`;
    const box = el('textPreviewContent');
    box.style.fontSize = `${sz}px`;
    box.style.fontFamily = editing.fontFamily || 'inherit';
    box.style.color = editing.textColor || '#f7e6ee';
    el('prevItalic').style.color = editing.italicColor || '#b8a8b2';
    el('prevBold').style.color = editing.boldColor || '#ffffff';
    el('prevCode').style.color = editing.codeColor || '#39ff9e';
    el('prevDialogue').style.color = editing.dialogueColor || '#ffd6e8';
    el('prevEdited').style.color = editing.editedColor || '#c2b3ff';

    for (const k of TEXT_COLOR_KEYS) {
      const val = (editing[k] || '#ffffff').toUpperCase();
      if (el(k)) el(k).value = editing[k] || '#ffffff';
      if (el('tcDot_' + k)) el('tcDot_' + k).style.background = val;
      if (el('tcHex_' + k)) el('tcHex_' + k).textContent = val;
    }
  }

  function syncWallpaperSliders() {
    if (!editing) return;
    el('bgBlur').value = editing.bgBlur ?? 0;
    el('bgBlurVal').textContent = `${editing.bgBlur ?? 0}px`;
    el('bgDim').value = editing.bgDim ?? 35;
    el('bgDimVal').textContent = `${editing.bgDim ?? 35}%`;
    el('bgBrightness').value = editing.bgBrightness ?? 100;
    el('bgBrightnessVal').textContent = `${editing.bgBrightness ?? 100}%`;
  }

  GRAD_GROUPS.forEach(g => {
    el(g.dirKey).onchange = () => {
      if (!editing) return;
      editing[g.dirKey] = el(g.dirKey).value;
      renderGradientControl(g);
      apply(editing);
    };
  });

  ['bgBlur','bgDim','bgBrightness'].forEach(k => {
    el(k).oninput = () => {
      if (!editing) return;
      editing[k] = Number(el(k).value);
      syncWallpaperSliders();
      apply(editing);
    };
  });

  el('fontSizeSlider').oninput = () => {
    if (!editing) return;
    editing.fontSize = Number(el('fontSizeSlider').value);
    syncTextPreview();
    apply(editing);
  };
  el('fontSizeValue').onchange = () => {
    if (!editing) return;
    const n = parseInt(el('fontSizeValue').value, 10);
    if (Number.isFinite(n)) editing.fontSize = Math.min(24, Math.max(8, n));
    syncTextPreview();
    apply(editing);
  };
  el('fontFamilySelect').onchange = () => {
    if (!editing) return;
    editing.fontFamily = el('fontFamilySelect').value;
    syncTextPreview();
    apply(editing);
  };
  TEXT_COLOR_KEYS.forEach(k => {
    el(k).oninput = () => {
      if (!editing) return;
      editing[k] = el(k).value;
      syncTextPreview();
      apply(editing);
    };
  });
  document.querySelectorAll('[data-tc-toggle]').forEach(btn => {
    btn.onclick = () => {
      const k = btn.dataset.tcToggle;
      const body = el('tcBody_' + k);
      const row = btn.closest('.text-color-row');
      const willOpen = body.hidden;
      body.hidden = !willOpen;
      row.classList.toggle('open', willOpen);
    };
  });
  el('resetTextSettings').onclick = () => {
    if (!editing) return;
    Object.assign(editing, {
      fontSize: 16, fontFamily: 'inherit',
      textColor: '#f7e6ee', italicColor: '#b8a8b2', editedColor: '#c2b3ff',
      boldColor: '#ffffff', codeColor: '#39ff9e', dialogueColor: '#ffd6e8'
    });
    el('fontFamilySelect').value = 'inherit';
    syncTextPreview();
    apply(editing);
  };

  if (el('appearance') && !el('noContainersToggle')) {
    const row = document.createElement('label');
    row.className = 'chat-toggle-card';
    row.innerHTML = '<span>No message containers (text only)</span><input type="checkbox" id="noContainersToggle">';
    const legend = el('appearance').querySelector('legend');
    if (legend) legend.after(row); else el('appearance').prepend(row);
    el('noContainersToggle').onchange = e => {
      if (!editing) return;
      editing.noContainers = e.target.checked;
      apply(editing);
    };
  }
  el('mobileFormatShortcuts').onchange=e=>{
    if(!editing||savingOptions)return;
    editing.mobileFormatShortcuts=e.target.checked;
    apply(editing);
  };
  const previewBar=document.createElement('div');
  previewBar.className='rt-preview-bar';previewBar.hidden=true;
  previewBar.innerHTML='<span>Chat preview</span><button type="button" data-expand>↑ Continue editing</button><button type="button" data-save>Save</button><button type="button" data-cancel aria-label="Discard preview">×</button>';
  document.body.append(previewBar);
  let savingOptions=false;
  const patternOptions=el('chatPatternOptions');
  for(const name of patternTypes){
    const button=document.createElement('button');button.type='button';button.dataset.pattern=name;button.setAttribute('aria-pressed','false');
    if(name!=='None'){
      const icons=document.createElement('span');icons.className='chat-pattern-icons';
      for(const id of patternPair(name)){
        const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
        svg.setAttribute('viewBox','0 0 512 512');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','currentColor');
        const use=document.createElementNS('http://www.w3.org/2000/svg','use');use.setAttribute('href','#'+id);svg.append(use);icons.append(svg);
      }
      button.append(icons);
    }
    const label=document.createElement('span');label.textContent=name;button.append(label);
    button.onclick=()=>{if(!editing||savingOptions)return;editing.pattern=name;apply(editing);};
    patternOptions.append(button);
  }
  function syncThemeChoices(){
    const select=el('chatThemeChoice');
    select.replaceChildren(new Option('Current customization',''),...appearanceThemes().map(theme=>new Option(theme.name,theme.id)));
    select.value=selectedAppearance;
    if(window.RosethornCustomSelect)window.RosethornCustomSelect.sync(select);
  }
  function syncAppearanceControls(){
    for(const key of appearanceKeys)if(el(key)&&editing[key]!=null)el(key).value=editing[key];
    el('fontFamilySelect').value=editing.fontFamily||'inherit';
    if(window.RosethornCustomSelect)window.RosethornCustomSelect.sync(el('fontFamilySelect'));
    GRAD_GROUPS.forEach(renderGradientControl);
    syncWallpaperSliders();syncTextPreview();
    el('noContainersToggle').checked=Boolean(editing.noContainers);
    el('mobileFormatShortcuts').checked=editing.mobileFormatShortcuts!==false;
    el('backgroundFile').value='';
    el('removeImage').disabled=!(editing.image||editing.imageRef);
    updatePattern(editing.pattern);
  }
  function readAppearanceControls(){
    for(const key of fields)if(el(key)&&!el(key).closest('#connection,#instructions')&&appearanceKeys.includes(key))editing[key]=el(key).value;
  }
  el('chatThemeChoice').onchange=()=>{
    if(!editing||savingOptions)return;
    const id=el('chatThemeChoice').value,theme=appearanceThemes().find(item=>item.id===id);
    selectedAppearance=theme?.id||'';
    Object.assign(editing,theme?appearanceSnapshot(theme.style):appearanceForChat(saved));
    syncAppearanceControls();apply(editing);
    el('optionStatus').textContent='Theme preview. Save to apply to this chat.';
  };
  async function saveNamedTheme(){
    if(!editing||savingOptions||section!=='appearance')return;
    const draft=editing;
    const name=await window.rtChatQuestion('Chat theme name','Save','');
    if(!name||draft!==editing||!dialog.open||savingOptions)return;
    const existing=appearanceThemes().find(theme=>theme.name.toLowerCase()===name.toLowerCase());
    if(existing&&!await window.rtChatQuestion('Replace "'+existing.name+'"?','Replace'))return;
    const button=el('saveChatTheme');
    savingOptions=true;button.disabled=true;el('chatThemeChoice').disabled=true;
    try{
      readAppearanceControls();
      if(localOnly&&!await RT.ask('Sync chat settings?','Saving will sync your connections and encrypted keys across your account.','Save and sync'))return;
      const style=await durableAppearance(editing),id=existing?.id||crypto.randomUUID();
      const next=structuredClone(saved),themes=appearanceThemes(next);
      next.mobileFormatShortcuts=editing.mobileFormatShortcuts!==false;
      next.appearanceThemes=existing?themes.map(theme=>theme.id===id?{id,name,style}:theme):[...themes,{id,name,style}];
      chatThemeAssignments(next,style,id);
      await upload(next);
      saved=next;selectedAppearance=id;
      Object.assign(editing,appearanceSnapshot(style));
      syncThemeChoices();syncAppearanceControls();apply(editing);
      el('optionStatus').textContent='Theme saved.';
      document.dispatchEvent(new Event('chat-display-change'));
    }catch(error){el('optionStatus').textContent=error.message||'Could not save theme.';}
    finally{savingOptions=false;button.disabled=false;el('chatThemeChoice').disabled=false;if(window.RosethornCustomSelect)window.RosethornCustomSelect.sync(el('chatThemeChoice'));}
  }
  el('saveChatTheme').onclick=saveNamedTheme;
  function expandPreview(){
    previewBar.hidden=true;dialog.showModal();el('previewChatStyle').focus();
  }
  el('previewChatStyle').onclick=()=>{
    if(section!=='appearance'||savingOptions)return;
    readAppearanceControls();
    apply(editing);dialog.close();previewBar.hidden=false;previewBar.querySelector('[data-expand]').focus();
  };
  previewBar.querySelector('[data-expand]').onclick=expandPreview;
  previewBar.querySelector('[data-save]').onclick=()=>el('optionsForm').requestSubmit();
  previewBar.querySelector('[data-cancel]').onclick=()=>{previewBar.hidden=true;apply(saved)};
  function open(which) {
    if(!previewBar.hidden){if(which==='appearance'){expandPreview();return}previewBar.hidden=true;apply(saved)}
    ready.then(syncOptions).then(() => {
      if(dialog.open)return;
      section=which; dialog.dataset.side=which==='appearance'?'right':'left';
      editing=structuredClone(saved);
      if(which==='appearance'){Object.assign(editing,appearanceForChat(saved));selectedAppearance=appliedTheme(saved);}
      ensurePromptSets(editing);
      for(const key of fields) if(el(key)) el(key).value=editing[key]??'';
      loadPrompt();
      GRAD_GROUPS.forEach(renderGradientControl);
      syncWallpaperSliders();
      syncTextPreview();
      if (el('noContainersToggle')) el('noContainersToggle').checked = Boolean(editing.noContainers);
      restoreConnection(editing);
      el('connection').hidden=el('instructions').hidden=which==='appearance';
      el('connection').disabled=which==='appearance';
      el('appearance').hidden=el('chatAppearanceThemes').hidden=el('mobileFormatPreference').hidden=which!=='appearance';
      if(which==='appearance'){syncThemeChoices();syncAppearanceControls();}
      el('dialogTitle').textContent=which==='appearance'?'Customize chat':'Chat settings';
      el('previewChatStyle').hidden=which!=='appearance';
      el('optionStatus').textContent='';
      el('presetFile').value=el('backgroundFile').value='';
      el('removeImage').disabled=!(editing.image||editing.imageRef);
      profileList(); tabs(editing.mode); choices(); window.ChatTools.open(which);dialog.showModal();
      dialog.querySelector('.options-scroll').scrollTop=0;
    });
  }
  el('back').onclick=e => {
    if(document.referrer && new URL(document.referrer).origin===location.origin && history.length>1) {e.preventDefault();history.back();}
  };
  el('appearanceButton').onclick=() => open('appearance');
  el('settingsButton').onclick=() => open('settings');
  function closeDrawer(){
    discovery?.abort();
    previewBar.hidden=true;
    if(!dialog.open){apply(saved);return}
    if(dialog.dataset.closing)return;
    dialog.dataset.closing='true';
    const offset=dialog.dataset.side==='right'?'100%':'-100%';
    apply(saved);
    dialog.animate([{transform:'translateX(0)'},{transform:'translateX('+offset+')'}],{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:170,easing:'ease-in'}).finished.then(()=>{dialog.close();delete dialog.dataset.closing;});
  }
  dialog.oncancel=e=>{e.preventDefault();closeDrawer();};
  el('closeOptions').onclick=closeDrawer;
  el('presetTab').onclick=() => tabs('preset');
  el('promptTab').onclick=() => tabs('prompt');
  el('presetChoice').onchange=e => {remember();editing.selected=e.target.value;restore();choices();};
  el('blockSearch').oninput=renderBlocks;
  async function createPreset(){
    remember();const name=await promptName('Preset name');if(!name?.trim())return;
    const preset={id:window.RosethornChats.newId(),name:name.trim(),blocks:[]};
    editing.library.push(preset);editing.selected=preset.id;choices();return preset;
  }
  el('newPreset').onclick=createPreset;
  el('addBlock').onclick=async()=>{const p=currentPreset()||await createPreset();if(p){p.blocks.push({name:'New instruction',content:'',role:'system',enabled:true});el('blockSearch').value='';renderBlocks();}};
  el('deletePreset').onclick=async()=>{if(currentPreset()&&await askRemove('Remove this preset?')){editing.library=editing.library.filter(p=>p.id!==editing.selected);editing.selected='';choices();}};
  el('exportPreset').onclick=()=>{
    const p=currentPreset();if(!p)return;remember();
    const data={name:p.name,prompts:p.blocks,...p.params};
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=p.name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  };
  el('presetFile').onchange=async e => {
    const file=e.target.files[0]; if(!file)return;
    const draft=editing;
    try {
      const raw=JSON.parse(await file.text());
      const prompts=Array.isArray(raw)?raw:raw.prompts;
      if(!Array.isArray(prompts))throw Error();
      const order=raw.prompt_order?.find(item=>Number(item.character_id)===100001)?.order||raw.prompt_order?.at(-1)?.order;
      const ordered=Array.isArray(order)?order.map(item=>{const prompt=prompts.find(p=>p.identifier===item.identifier);return prompt?{...prompt,enabled:item.enabled??prompt.enabled}:null}).filter(Boolean):prompts;
      const blocks=ordered.filter(p=>p && (p.content?.trim() || p.marker || ['chatHistory','charPersonality','scenario','dialogueExamples','charDescription','personaDescription','worldInfoBefore','worldInfoAfter'].includes(p.identifier))).map(p=>({
        identifier:p.identifier,marker:!!p.marker, trigger:p.trigger||'',position:p.position||(p.injection_position===1?'depth':'relative'),depth:Math.max(0,Number(p.depth??p.injection_depth)||0),
        name:String(p.name||p.identifier||'Instruction'), content:p.content||'', enabled:p.enabled!==false,
        role:['assistant','user'].includes(p.role)?p.role:'system'
      }));
      if(!blocks.length)throw Error();
      if(draft!==editing||!dialog.open)return;
      remember();const id=window.RosethornChats.newId();
      const regexCount=window.ChatTools.stagePresetRules(raw,id);
      editing.library.push({id,name:raw.name||file.name,blocks}); editing.selected=id;
      for(const k of parameters)el(k).value=raw[k]??'';
      el('temperature').value=raw.temperature??1;
      if(raw.openai_max_context)el('context').value=raw.openai_max_context;
      if(Number.isFinite(raw.temperature))el('temperature').value=raw.temperature;
      if(Number.isInteger(raw.openai_max_tokens))el('maxTokens').value=raw.openai_max_tokens;
      choices(); el('optionStatus').textContent=regexCount?'Preset imported · '+regexCount+' regex rules added. Review in Regex and Save.':'Preset imported. Save to apply.';
    } catch(error) {el('optionStatus').textContent=error.message||'Choose a JSON preset containing prompt blocks.';} finally {e.target.value='';}
  };
  el('backgroundFile').onchange=e=>{
    const file=e.target.files[0]; if(!file)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5000000){el('optionStatus').textContent='Choose a PNG, JPEG or WebP image up to 5 MB.';e.target.value='';return;}
    editing.image=file;editing.imageRef=null;el('removeImage').disabled=false;apply(editing);
  };
  el('removeImage').onclick=async()=>{if(!await askRemove('Remove this background image?'))return;editing.image=null;editing.imageRef=null;el('backgroundFile').value='';el('removeImage').disabled=true;apply(editing);};
  el('optionsForm').onsubmit=async e=>{
    e.preventDefault();
    if(savingOptions)return;
    const saveImportedRegex=section==='settings'&&['proxy','regex'].includes(window.ChatTools.tab())&&window.ChatTools.hasPresetRules();
    if(section==='settings'&&window.ChatTools.tab()!=='proxy'&&!saveImportedRegex){
      try{await window.ChatTools.save();closeDrawer()}catch(err){el('optionStatus').textContent=err.message}
      return;
    }
    const previewSave=previewBar.querySelector('[data-save]');
    savingOptions=true;previewSave.disabled=true;previewSave.textContent='Saving…';
    try {
      if(section==='appearance'){
        readAppearanceControls();
        if(localOnly&&!await RT.ask('Sync chat settings?','Saving will sync your connections and encrypted keys across your account.','Save and sync'))return;
        const style=await durableAppearance(editing);
        const next=structuredClone(saved);
        next.mobileFormatShortcuts=editing.mobileFormatShortcuts!==false;
        const theme=appearanceThemes(next).find(item=>item.id===selectedAppearance);
        const themeId=theme&&JSON.stringify(appearanceSnapshot(theme.style))===JSON.stringify(style)?theme.id:'';
        chatThemeAssignments(next,style,themeId);
        await upload(next);
        saved=next;apply();closeDrawer();document.dispatchEvent(new Event('chat-display-change'));
        return;
      }
      if(section==="settings" && editing.mode==="preset")remember();
      if(section==='settings'){
        rememberPrompt();
        if(editing.promptSets.some(p=>promptKeys.some(k=>String(p[k]||'').length>PROMPT_LIMIT)))throw Error('Each prompt field allows up to 40,000 characters.');
      }
      for(const key of fields) if(el(key)) editing[key]=el(key).value;
      for(const key of connectionFields)editing[key]=el(key).value;
      delete editing.manualModel;
      editing.modelName=editing.modelName.trim();
      if(section==='settings' && editing.proxyEnabled) {
        editing.apiKey=editing.apiKey.trim();
        editing.endpoint=editing.endpoint.trim().replace(/\/+$/,'').replace(/\/models$/,'');
        if(/\/v\d+(?:beta)?$/i.test(editing.endpoint))editing.endpoint+='/chat/completions';
        const url=new URL(editing.endpoint);
        if(url.protocol!=='https:'||url.search||url.hash||url.username||url.password||!editing.modelName.trim())throw Error('Enter a valid HTTPS endpoint without query parameters and model.');
      }
      if(editing.logitBias?.trim()){
        const bias=JSON.parse(editing.logitBias);
        if(!bias||Array.isArray(bias)||typeof bias!=='object'||Object.entries(bias).some(([k,v])=>!/^\d+$/.test(k)||!Number.isFinite(v)||Math.abs(v)>100))throw Error('Use numeric token IDs and biases from -100 to 100.');
      }
      const profile=editing.profiles?.find(p=>p.id===editing.profileId);
      if(profile){delete profile.manualModel;for(const k of connectionFields)profile[k]=editing[k];profile.modelIds=editing.modelIds;profile.proxyEnabled=editing.proxyEnabled;}
      if(localOnly&&!await RT.ask('Sync chat settings?','Saving will sync your connections and encrypted keys across your account.','Save and sync'))return;
      await upload(editing);localOnly=false;
      saved=structuredClone(editing);apply();
      if(saveImportedRegex)await window.ChatTools.savePresetRules();
      closeDrawer();document.dispatchEvent(new Event('chat-display-change'));
    } catch(err){
      if(!previewBar.hidden)expandPreview();
      el('optionStatus').textContent=err.message||'Could not save settings.';
    }finally{savingOptions=false;previewSave.disabled=false;previewSave.textContent='Save';}
  };
  async function chooseReply(values){
    const choices=values.filter(text=>typeof text==='string' && text.trim());
    if(!choices.length)throw Error('Empty response.');
    if(choices.length===1)return choices[0];
    const panel=document.createElement('dialog');panel.className='reply-picker';
    const title=document.createElement('h2');title.textContent='Choose a reply';panel.append(title);
    document.body.append(panel);
    return new Promise((resolve,reject)=>{
      panel.onclose=()=>{panel.remove();if(panel.returnValue==='')reject(Error('Cancelled'));else resolve(choices[Number(panel.returnValue)]);};
      choices.forEach((value,i)=>{const button=document.createElement('button');button.textContent=value;button.onclick=()=>panel.close(String(i));panel.append(button);});
      panel.showModal();
    });
  }
  function providerNotice(level,message){
    window.dispatchEvent(new CustomEvent('rt-provider-notice',{detail:{level,message}}));
  }
  function providerError(status,detail=''){
    const hint=({400:'Check model and generation settings.',401:'Check the API key.',403:'Check model access.',404:'Check endpoint and model ID.',402:'Insufficient credits.',408:'The provider timed out.',409:'The provider reported a conflict.',422:'Check request parameters.',429:'Rate limit reached. Try later.',503:'The provider is temporarily unavailable.'})[status]||'Check provider availability.';
    let safe=typeof detail==='string'?detail:'';
    if(saved.apiKey)safe=safe.split(saved.apiKey).join('[redacted]');
    safe=safe.replace(/https?:\/\/[^\s]+/gi,'[URL]').replace(/(?:Bearer\s+|(?:api[_ -]?key|token)\s*[:=]\s*)[^\s,;]+/gi,'[redacted]').replace(/\b(?:sk|AIza)[-_A-Za-z0-9]{12,}\b/g,'[redacted]').replace(/\s+/g,' ').slice(0,320);
    return Object.assign(Error((status?'Provider HTTP '+status+'. ':'Provider error. ')+hint+(safe?' '+safe:'')),{providerLevel:[402,408,429,503].includes(status)?'warning':'error'});
  }
  const notifyFinish=reason=>{
    if(reason==='length'||reason==='max_tokens')providerNotice('warning','The provider reached its output limit. The reply may be incomplete.');
    if(reason==='content_filter'||reason==='safety')providerNotice('warning','The provider filtered part or all of the reply.');
  };
function activeLore(books,turns){
  const found=[];
  const words=value=>[value].flat().flatMap(v=>String(v??'').split(',')).map(x=>x.trim()).filter(Boolean);
  for(const book of books){
    if(book.type!=='lorebook'||!Array.isArray(book.entries))continue;
    const text=turns.slice(-Math.max(1,Math.min(100,Number(book.depth)||3))).join('\n');
    const lower=text.toLowerCase();
    for(const entry of book.entries){
      if(!entry||!(entry.active??entry.enabled??!entry.disable)||typeof entry.content!=='string'||!entry.content.trim())continue;
      const sensitive=entry.caseSensitive??entry.case_sensitive;
      const hay=sensitive?text:lower;
      const matches=key=>{
        const k=sensitive?key:key.toLowerCase();
        if(!(entry.wholeWords??entry.match_whole_words))return hay.includes(k);
        for(let i=hay.indexOf(k);i>=0;i=hay.indexOf(k,i+1)){
          if(!/[\p{L}\p{N}_]$/u.test(hay.slice(0,i))&&!/^[\p{L}\p{N}_]/u.test(hay.slice(i+k.length)))return true;
        }
        return false;
      };
      const extra=words(entry.secondaryKeys??entry.keysecondary??entry.secondary_keys);
      if(entry.constant||(words(entry.keywords??entry.keys??entry.key).some(matches)&&(!extra.length||extra.some(matches))))found.push(entry);
    }
  }
  return found.sort((a,b)=>(Number(b.order)||0)-(Number(a.order)||0)).map(e=>e.content.trim());
}
  function blockConnection(base,id){
    if(!id)return base;
    if(typeof id==='object'){
      if(!id.endpoint||!id.modelName)throw Error('Configure the external block proxy first.');
      return {...base,provider:'Custom connection',endpoint:ChatProviders.pluginEndpoint(id.endpoint,'chat'),apiKey:id.apiKey||'',modelName:id.modelName,proxyEnabled:true};
    }
    const profile=base.profiles?.find(x=>x.id===id);
    if(!profile?.endpoint||!profile.modelName||!profile.proxyEnabled)throw Error('Connect and save the selected block profile in Proxy first.');
    const result={...base,proxyEnabled:true};
    for(const k of connectionFields)result[k]=profile[k]??'';
    return result;
  }
  window.RosethornProxy={
    async blockProfiles(){await ready;await pulling;return (saved.profiles||[]).map(({id,name,modelName})=>({id,name,modelName}))},
    async enabled(){await ready;await pulling;return saved.proxyEnabled;},
    preset:()=>saved.selected||'default',
    budget:()=>Number(saved.context)||16384,
    async pick(answers){
      if(answers.length<2)return 0;
      const chosen=await chooseReply(answers).catch(()=>answers[0]);
      return answers.indexOf(chosen);
    },
    reasoningVisible:()=>saved.showReasoning!=='off',
    async reply(chat,content,utility=false,onChunk=null,signal=null,blockProfile=""){
      let idleTimer,timedOut=false;
      const controller=new AbortController();
      const cancel=()=>controller.abort(signal?.reason);
      const check=()=>{if(signal?.aborted)throw signal.reason||new DOMException('Generation stopped.','AbortError');};
      if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});
      const armTimeout=()=>{
        clearTimeout(idleTimer);
        idleTimer=setTimeout(()=>{timedOut=true;controller?.abort()},180000);
      };
      try{
      const notes=[],started=performance.now(),choiceTokens=[];let tokens;
      const validCount=value=>Number.isSafeInteger(value)&&value>=0;
      const readUsage=(usage,choice)=>{
        const count=usage?.completion_tokens??usage?.output_tokens;
        if(!validCount(count))return;
        if(choice==null)tokens=count;else choiceTokens[choice]=count;
      };
      function capture(i,item){
        if(saved.showReasoning==='off'||utility)return;
        const value=item?.reasoning_content??item?.reasoning??item?.reasoning_summary??item?.reasoning_details;
        const note=typeof value==='string'?value:Array.isArray(value)?value.map(x=>typeof x==='string'?x:x?.text||x?.summary||'').join(''):value?.text||value?.summary||'';
        if(typeof note==='string'&&note)notes[i]=((notes[i]||'')+note).slice(0,32000);
      }
      await ready;
      check();
      if(utility==='extblock')await pulling;
      const p=utility==='extblock'?blockConnection(saved,blockProfile):saved;
      if(!p.proxyEnabled)throw Error('Connect and save a proxy first.');
      // Only separate reasoning explicitly returned by the provider, including a leading <think> block.
      const separate=(value,streaming=false)=>{
        const raw=typeof value==='string'?value:'';
        const tag=raw.match(/^\s*<(think|reasoning)>/i);
        if(!tag){
          if(streaming&&/^\s*<\/?[a-z]*$/i.test(raw)&&['<think>','<reasoning>'].some(t=>t.startsWith(raw.trim().toLowerCase())))return {text:'',note:'',thinking:true};
          return {text:raw,note:'',thinking:false};
        }
        const rest=raw.slice(tag[0].length),end=new RegExp('</'+tag[1]+'>','i').exec(rest);
        return end?{text:rest.slice(end.index+end[0].length).trimStart(),note:rest.slice(0,end.index).trim(),thinking:false}:{text:'',note:rest.replace(/<\/?[a-z]*$/i,'').trim(),thinking:streaming};
      };
      const getNote=(i,parsed)=>saved.showReasoning==='off'||utility?'':[notes[i],parsed.note].filter(Boolean).join('\n\n').slice(0,32000);
      const finish=values=>{
        const parsed=values.map(v=>separate(v)),texts=parsed.map(x=>x.text);
        const choices=texts.filter(x=>typeof x==='string'&&x.trim());
        if(!choices.length)throw Error('Empty response.');
        if(utility)return choices[0];
        choices.stats=texts.flatMap((v,i)=>typeof v==='string'&&v.trim()?[{
          ms:Math.round(performance.now()-started),tokens:choiceTokens[i]??(values.length===1&&Number(body.n||1)===1?tokens:undefined),
          note:getNote(i,parsed[i])||undefined
        }]:[]);
        return choices;
      };
      const preset=utility==='extblock'?null:p.library.find(item=>item.id===p.selected);
      const character=chat.character_name||chat.character?.name||'Character';
      const rawContext=chat.character_context;
      const availableDefinition={...(chat.character?.definition||{}),...(Array.isArray(rawContext)?rawContext[0]:rawContext)};
      let protectedContext=!utility&&!!chat.character_id&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(chat.id||'')&&(chat.character_context_hidden===true||(!Object.keys(availableDefinition).length&&chat.character_context_hidden!==false));
      let books=[];
      if(!utility&&!protectedContext&&/^[a-f0-9-]{36}$/i.test(chat.character_id||'')){
        books=await RT.chatLorebooks(chat.character_id);
        check();
        if(books.some(b=>b.type==='lorebook'&&!Array.isArray(b.entries))){
          if(!/^[a-f0-9-]{36}$/i.test(chat.id||''))throw Error('Private lorebooks require a saved chat.');
          protectedContext=true;
        }
      }
      const definition=protectedContext?{}:availableDefinition;
      const examples=Array.isArray(definition.examples)?definition.examples.map(v=>typeof v==='string'?v:JSON.stringify(v)).join('\n'):definition.examples;
      const characterFields=[
        ['Character personality',definition.personality,'charPersonality'],
        ['Scenario',definition.scenario,'scenario'],
        ['Example dialogues',examples,'dialogueExamples']
      ];
      const markerText={scenario:definition.scenario,charPersonality:definition.personality,charDescription:chat.character?.description||chat.character_bio,dialogueExamples:examples,personaDescription:[chat.persona_name,chat.persona_description].filter(Boolean).join(': '),worldInfoBefore:chat.world_info_before,worldInfoAfter:chat.world_info_after};
      const expand=text=>String(text||'').replace(/\{\{char\}\}/gi,()=>character).replace(/\{\{user\}\}/gi,()=>chat.persona_name||'User');
      const presetBlocks=p.mode==='preset'?(preset?.blocks||[]):[];
      const markerKeys=new Set([...Object.keys(markerText),'chatHistory']);
      const isMarker=b=>b.marker||markerKeys.has(b.identifier);
      const declared=id=>presetBlocks.some(b=>b.identifier===id&&isMarker(b));
      const enabled=presetBlocks.filter(b=>b.enabled!==false && (!b.trigger||b.trigger===(utility||'reply')));
      const markerEnabled=id=>!declared(id)||enabled.some(b=>b.identifier===id&&isMarker(b));
      const useHistory=!!utility||markerEnabled('chatHistory');
      const blockText=b=>isMarker(b)&&Object.hasOwn(markerText,b.identifier)?markerText[b.identifier]:b.content;
      const depthBlocks=p.mode==='preset'?enabled.filter(b=>b.position==='depth' && b.identifier!=='chatHistory'):[];
      let instructions=p.mode==='prompt'?(p.systemPrompt?[{role:'system',content:p.systemPrompt}]:[]):
        enabled.filter(b=>!depthBlocks.includes(b)).map(block=>isMarker(block) && block.identifier==='chatHistory'?{role:'history',content:''}:{role:block.role,content:expand(blockText(block))}).filter(m=>m.content||m.role==='history');
      // A custom system prompt supplements the character definition; it must
      // never replace it. A default connection without a preset needs it too.
      // Imported presets keep their explicit marker order and enable switches.
      if(!utility){
        // Missing imported markers must not silently erase the character; an explicit disabled marker still wins.
        const available=characterFields.filter(([,value,id])=>!declared(id)&&typeof value==='string'&&value.trim());
        instructions.push(...available.map(([name,value])=>({role:'system',content:name+':\n'+expand(value)})));
        if(!declared('worldInfoBefore')&&typeof chat.world_info_before==='string'&&chat.world_info_before.trim())instructions.push({role:'system',content:'World information:\n'+expand(chat.world_info_before)});
        if(!declared('worldInfoAfter')&&typeof chat.world_info_after==='string'&&chat.world_info_after.trim())instructions.push({role:'system',content:'Additional world information:\n'+expand(chat.world_info_after)});
      }
      if(!utility&&!protectedContext&&!characterFields.some(([,value])=>typeof value==='string'&&value.trim())&&chat.character_id){
        providerNotice('warning','The character definition is unavailable for this chat. The provider will receive only accessible context.');
      }
      if(utility==='extblock'){instructions=[{role:'system',content:'Read the conversation below and perform only the block task. Character: '+character+'. Keep facts consistent with this conversation.'}];depthBlocks.length=0;}
      if(utility==='improve'||utility==='write'){
        instructions=enabled.filter(b=>b.trigger===utility&&!isMarker(b)).map(b=>({role:'system',content:expand(b.content)})).filter(b=>b.content);
        depthBlocks.length=0;
      }
      const system = utility==='extblock'?'Perform the external block task using the supplied conversation. Return the actual requested result, not a placeholder or a continuation of the conversation.':utility?'Help the player with the writing task in the final message.':'Respond as '+(chat.character_name||chat.character?.name||'the character')+'.';
      const intro=[{role:'system',content:system},...instructions];
      if(!utility&&window.rtBlockInjections)intro.push(...await window.rtBlockInjections(chat.messages||[]));
      const persona=[chat.persona_name,chat.persona_description].filter(Boolean).join(': ');
      if(persona&&!(utility==='extblock'&&chat.externalBlockContext)&&(utility||(!declared('personaDescription')&&markerEnabled('personaDescription'))))intro.push({role:'system',content:'Player persona: '+persona});
      if(useHistory&&chat.summary_text&&!(utility==='extblock'&&chat.externalBlockContext))intro.push({role:'system',content:'Conversation summary: '+chat.summary_text});
      if(!utility && p.mode==='prompt' && p.proxyPrompt)intro.push({role:'system',content:p.proxyPrompt});
      if(!utility && p.mode==='prompt' && p.banned)intro.push({role:'system',content:'Avoid these words and phrases: '+p.banned});
      const history=(useHistory?(chat.messages||[]):[]).map(m=>({role:m.role,content:String(m.content??m.text??'')}));
      const tail=[{role:'user',content}];
      const processed=utility==='extblock'?history.map(m=>m.content):await ChatTools.transform([...history,...(utility?[]:tail)],'prompt');
      check();
      history.forEach((m,i)=>m.content=processed[i]);
      if(!utility)tail[0].content=processed.at(-1);
      if(!utility && p.mode==='prompt' && p.prefill)tail.push({role:'assistant',content:p.prefill});
      if(!protectedContext&&books.length){
        for(const text of activeLore(books,[...history,tail[0]].map(m=>m.content))){
          intro.push({role:'system',content:'World context: '+expand(text)});
        }
      }
      const injections=depthBlocks.map(b=>({depth:b.depth||0,role:b.role,content:expand(blockText(b))})).filter(m=>m.content);
      const blockOutput=Math.max(256,Math.min(4096,Math.floor((Number(p.context)||16384)/4)));
      if(history.length){
        const cost=m=>RT.estimateCharacterTokens(m.content)+4;
        let remaining=(Number(p.context)||16384)-(utility==='extblock'?blockOutput:utility?Math.min(Number(p.maxTokens)||2048,4096):Number(p.maxTokens||0))-[...intro,...injections,...tail].reduce((n,m)=>n+cost(m),0);
        if(remaining<0)throw Error('Increase context budget.');
        if(utility==='extblock'&&chat.externalBlockContext&&remaining<history.reduce((n,m)=>n+cost(m),0))throw Error('Increase the context budget or reduce the external block context settings.');
        if(utility==='extblock'&&history.length&&remaining<cost(history.at(-1)))throw Error('Increase the context budget to include the selected character reply.');
        let i=history.length;
        while(i>0 && remaining>=cost(history[i-1]))remaining-=cost(history[--i]);
        history.splice(0,i);
      }
      const historyRows=new Set(history);
      const turns=history.length;
      for(const item of injections.slice().reverse().sort((a,b)=>a.depth-b.depth)){
        history.splice(Math.max(0,turns-item.depth),0,{role:item.role,content:item.content});
      }
      const hasHistoryMarker=intro.some(m=>m.role==='history');
      let historyInserted=false;
      const messages=intro.flatMap(m=>{if(m.role!=='history')return [m];if(historyInserted)return [];historyInserted=true;return history;});
      if(!hasHistoryMarker)messages.push(...history);
      messages.push(...tail);
      const body={model:p.modelName,messages};
      if(utility==='extblock'){
        // A block is a separate task, not a continuation of the main model's
        // reply preset. Do not copy model-specific sampling or stop settings.
        body.max_tokens=blockOutput;
      }else{
        body.temperature=Number(p.temperature);
        if(p.maxTokens)body.max_tokens=utility?Math.min(Number(p.maxTokens),4096):Number(p.maxTokens);
        for(const k of Object.keys(tuning))if(!['context','alternatives'].includes(k) && p[k]!==undefined && p[k]!=='' && !(k==='seed'&&Number(p[k])===-1))body[k]=Number(p[k]);
        for(const k of ['verbosity','reasoning_effort'])if(p[k])body[k]=p[k];
      }
      const historyIndices=protectedContext?messages.flatMap((m,i)=>historyRows.has(m)?[i]:[]):[];
      if(p.mergeSystem==='on'&&!protectedContext){
        const merged=[];
        for(const m of body.messages){
          if(m.role==='system'&&merged.at(-1)?.role==='system')merged.at(-1).content+='\n\n'+m.content;
          else merged.push({...m});
        }
        body.messages=merged;
      }
      if(utility!=='extblock'&&!protectedContext&&p.logitBias?.trim())body.logit_bias=JSON.parse(p.logitBias);
      if(!utility && Number(p.alternatives)>1)body.n=Number(p.alternatives);
      if(p.delivery==='stream'&&!utility&&!protectedContext){
        body.stream=true;
        body.stream_options={include_usage:true};
      }
      const headers={'Content-Type':'application/json'};
      if(p.provider==='Claude')headers['anthropic-dangerous-direct-browser-access']='true';
      if(p.apiKey)headers.Authorization='Bearer '+p.apiKey;
      const checked=new URL(p.endpoint);
      if(checked.protocol!=='https:'||checked.search||checked.hash||checked.username||checked.password)throw Error('Use a trusted HTTPS endpoint.');
      const submit=()=>{
        check();armTimeout();
        if(protectedContext)return RT.protectedChatReply({chatId:chat.id,endpoint:checked.href,providerKey:p.apiKey||'',request:body,contextBudget:Number(p.context)||16384,historyIndices,definitionSwitches:{personality:markerEnabled('charPersonality'),scenario:markerEnabled('scenario'),examples:markerEnabled('dialogueExamples')},mergeSystem:p.mergeSystem==='on'},controller.signal);
        return fetch(checked.href,{method:'POST',headers,body:JSON.stringify(body),credentials:'omit',redirect:'error',signal:controller.signal});
      };
      let response;
      try{response=await submit()}catch{throw Object.assign(Error('Could not reach the provider. Check the network and HTTPS endpoint.'),{providerLevel:'error'})}
      check();armTimeout();
      if(response.status===400||response.status===422){
        const errorData=await response.clone().json().catch(()=>({}));
        const info=JSON.stringify(errorData?.error??errorData);
        check();
        const rejected= /unsupported|not supported|not permitted|unknown (?:parameter|field)|unrecognized|unexpected|extra (?:inputs?|fields?)|not allowed|does not support/i.test(info)
          ?Object.keys(body).filter(k=>!['model','messages'].includes(k)&&new RegExp('(?:^|[^a-zA-Z0-9_])'+k+'(?:$|[^a-zA-Z0-9_])','i').test(info)):[];
        if(body.stream_options&&(/\b(?:stream_options|include_usage)\b/i.test(info))&&!rejected.includes('stream_options'))rejected.push('stream_options');
        if(rejected.length){
          if(rejected.includes('max_tokens')&&info.includes('max_completion_tokens'))body.max_completion_tokens=body.max_tokens;
          for(const k of rejected)delete body[k];
          if(!body.stream)delete body.stream_options;
          providerNotice('info','The provider rejected unsupported parameters. Retrying with compatible settings.');
          response=await submit();
        }
      }
      if(!response.ok){
        const payload=await response.json().catch(()=>({}));
        throw providerError(response.status,payload.error?.message??payload.message??'');
      }
      if(body.stream && response.headers.get('content-type')?.includes('text/event-stream')){
        const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer='',finished=false,completeAt=null;const alternatives=[],completed=new Set();
        const expected=Math.max(1,Number(body.n)||1);
        // Usage may arrive in a separate chunk after all choices have finished.
        // Bound the drain for compatible endpoints that never close their stream.
        const readNext=async()=>{
          if(completeAt===null)return reader.read();
          const remaining=completeAt+3000-performance.now();
          if(remaining<=0)return null;
          let timer;
          try{return await Promise.race([reader.read(),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),remaining)})]);}
          finally{clearTimeout(timer);}
        };
        try{
          while(!finished){
            const frame=await readNext();
            if(frame===null)break;
            const {value,done}=frame;
            check();
            if(value)armTimeout();
            buffer+=(value||'')+(done?'\n':'');
            const lines=buffer.split('\n');buffer=lines.pop();
            for(const line of lines){
              if(!line.startsWith('data:'))continue;
              const data=line.slice(5).trim();
              if(data==='[DONE]'){finished=true;break;}
              if(!data)continue;
              const chunk=JSON.parse(data);
              if(chunk.error)throw providerError(Number(chunk.error.code)||0,chunk.error.message);
              readUsage(chunk.usage);
              for(const choice of chunk.choices||[]){
                capture(choice.index||0,choice.delta);
                notifyFinish(choice.finish_reason);
                const index=choice.index||0;readUsage(choice.usage,index);alternatives[index]=(alternatives[index]||'')+(choice.delta?.content||'');
                if(choice.finish_reason)completed.add(index);
              }
              if(!utility){
                const parsed=separate(alternatives[0],true),note=getNote(0,parsed);
                if(parsed.text||note||parsed.thinking)onChunk?.(parsed.text,note,!parsed.text&&(!!note||parsed.thinking));
              }
              if(completed.size>=expected&&completeAt===null)completeAt=performance.now();
            }
            if(done)break;
          }
        }finally{reader.cancel().catch(()=>{});}
        check();return finish(alternatives);
      }
      const payload=await response.json();
      check();
      if(payload.error)throw providerError(Number(payload.error.code)||0,payload.error.message);
      readUsage(payload.usage);
      return finish((payload.choices||[]).map((choice,i)=>{
        notifyFinish(choice.finish_reason);
        if(utility==='extblock'&&['content_filter','safety'].includes(choice.finish_reason))throw Error('The provider filtered the external block result.');
        capture(i,choice.message);
        readUsage(choice.usage,i);
        const text=choice.message?.content??choice.text;
        return Array.isArray(text)?text.map(item=>item.text||'').join(''):text;
      }));
      }catch(error){
        check();
        if(timedOut)error=Object.assign(Error('The provider stopped responding. Try generating the reply again.'),{providerLevel:'warning'});
        providerNotice(error.providerLevel||'error',error.message||'The provider could not complete this request.');
        throw error;
      }finally{clearTimeout(idleTimer);signal?.removeEventListener('abort',cancel);}
    }
  };

  // Click outside (empty backdrop) closes Chat settings / Customize drawer & dialogs
  (function () {
    const optDialog = document.getElementById('optionsDialog');
    if (optDialog) {
      optDialog.addEventListener('click', e => {
        if (e.target === optDialog) closeDrawer();
      });

      // Draggable width resize handle for Chat settings / Customize drawer
      const handle = document.createElement('div');
      handle.className = 'drawer-resize-handle';
      handle.title = 'Drag to resize width';
      handle.setAttribute('aria-hidden', 'true');
      optDialog.appendChild(handle);

      const WIDTH_KEY = 'rosethorn_chat_drawer_width_v1';
      function applyDrawerWidth(px) {
        const maxAllowed = Math.max(340, Math.round(window.innerWidth * 0.9));
        const clamped = Math.max(340, Math.min(maxAllowed, Math.round(px)));
        optDialog.style.setProperty('width', clamped + 'px', 'important');
        const isRight = optDialog.dataset.side === 'right';
        handle.style.left = isRight ? '0px' : (clamped - 12) + 'px';
        return clamped;
      }

      try {
        const savedW = Number(localStorage.getItem(WIDTH_KEY));
        if (savedW >= 340) applyDrawerWidth(savedW);
        else applyDrawerWidth(470);
      } catch (_) {}

      new MutationObserver(() => {
        const curW = parseFloat(optDialog.style.width) || 470;
        applyDrawerWidth(curW);
      }).observe(optDialog, { attributes: true, attributeFilter: ['data-side', 'open'] });

      let dragging = false;
      handle.addEventListener('pointerdown', e => {
        dragging = true;
        handle.classList.add('is-dragging');
        handle.setPointerCapture(e.pointerId);
        e.preventDefault();
      });
      handle.addEventListener('pointermove', e => {
        if (!dragging) return;
        const isRight = optDialog.dataset.side === 'right';
        const rawW = isRight ? (window.innerWidth - e.clientX) : e.clientX;
        const clamped = applyDrawerWidth(rawW);
        try { localStorage.setItem(WIDTH_KEY, String(clamped)); } catch (_) {}
      });
      const stopDrag = () => {
        if (!dragging) return;
        dragging = false;
        handle.classList.remove('is-dragging');
      };
      handle.addEventListener('pointerup', stopDrag);
      handle.addEventListener('pointercancel', stopDrag);
    }

    // Also allow clicking backdrop to close bioDialog / personaDialog
    ['bioDialog', 'personaDialog'].forEach(id => {
      const dlg = document.getElementById(id);
      if (dlg) dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    });
  })();
})();

