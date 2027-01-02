// Shared chat links and persistence for the character page, chat, and My Chats.
window.RosethornChats = (() => {
  const { endpoints, headers } = window.ROSETHORN_API;
  const storageKey = 'rosethorn_local_chats_v2:' + window.RT.owner();
  const idOf = chat => chat.id ?? chat.chat_id;
  // Keep the entry point in the link, so each tab has its own return destination.
  function href(id,origin=null){
    const params=new URLSearchParams({id});
    if(origin){
      params.set('from','character');
      if(origin.characterId)params.set('return_id',origin.characterId);
      if(origin.draft)params.set('return_draft','1');
    }
    return 'chat.html?'+params;
  }
  function returnOrigin(search){
    const params=new URLSearchParams(search);
    return params.get('from')==='character'
      ? {characterId:params.get('return_id'),draft:params.get('return_draft')==='1'}
      : null;
  }
  function backHref(origin){
    if(!origin?.characterId)return 'my_chats.html';
    return 'character.html?'+new URLSearchParams({[origin.draft?'draft':'id']:origin.characterId});
  }
  const isLocal = id => String(id).startsWith('local:');
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, '0')).join('');

  // Count only the selected conversation path, not sibling swipes or inactive branches.
  function countMessages(messages,head) {
    // Older local chats have a linear history until their first load upgrades it.
    if(head===undefined)return messages.length;
    const nodes=new Map(messages.map(message=>[message.id,message]));
    const seen=new Set();
    for(let id=head;id!=null&&!seen.has(id)&&nodes.has(id);id=nodes.get(id).parent_id)seen.add(id);
    return seen.size;
  }

  function localChats() {
    const rows=JSON.parse(sessionStorage.getItem(storageKey) || '[]');
    return rows.map(chat=>Array.isArray(chat.messages)
      ? {...chat,message_count:countMessages(chat.messages,chat.head)} : chat);
  }

  function saveLocal(chat, id = chat.id) {
    const remaining = localChats().filter(item => item.id !== id);
    if (chat) remaining.push(chat);
    sessionStorage.setItem(storageKey, JSON.stringify(remaining));
    return chat;
  }

  function getLocal(id) {
    const chat = localChats().find(item => item.id === id);
    if (!chat) throw Object.assign(new Error('Chat not found.'), { status: 404 });
    return chat;
  }

  async function request(url, method = 'GET', body) {
    const response = await fetch(url, {
      method, headers, credentials: 'include',
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const json = (response.headers.get('Content-Type') || '').includes('json');
    if (response.status === 204) return null;
    if (!response.ok || !json) {
      const unavailable = [405, 501].includes(response.status)
        || (!json && (response.ok || response.status === 404));
      throw Object.assign(new Error('Chat request failed.'), { status: response.status, unavailable });
    }
    return response.json();
  }

  async function personas() {
    let rows;
    try {
      const res = await fetch(endpoints.personas(), { credentials: 'include', headers });
      if (res.ok) {
        const data = await res.json();
        rows = data.personas || data.data || data;
      }
    } catch {}
    const local = !Array.isArray(rows);
    if (local) {
      try { rows = JSON.parse(localStorage.getItem('rosethorn_personas_v1:' + window.RT.owner())); }
      catch { return []; }
    }
    if (!Array.isArray(rows)) return [];
    return rows.filter(p => p?.id != null && typeof p.name==='string' && p.name.trim()).map(p => ({
      id: String(p.id), local,
      name: p.name.trim(), pronouns: p.pronouns || '',
      avatar: p.avatar || p.avatarUrl || p.avatar_url || '',
      desc: p.appearance || p.description || p.desc || '',
      isDefault: Boolean(p.isDefault ?? p.is_default)
    }));
  }

  // Local personas live only in this browser. Save their snapshot without a foreign key.
  function personaFields(p, settings = {}) {
    const id=String(p?.id??'').trim(),name=typeof p?.name==='string'?p.name.trim():'';
    if(!id||!name||(!p.local&&!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)))throw Object.assign(new Error('Create or choose a persona first.'),{status:422,code:'PERSONA_REQUIRED'});
    return {
      settings: { ...settings, localPersonaId: p?.local ? String(p.id) : null },
      persona_id: p.local ? null : id,
      persona_name: name,
      persona_avatar: p?.avatar || p?.avatarUrl || p?.avatar_url || '',
      persona_description: p?.appearance || p?.description || p?.desc || ''
    };
  }

  async function start(character, persona, greetingIndex) {
    const fields=personaFields(persona);
    if (!character.isLocalDraft) {
      const data = await request(endpoints.createChat(), 'POST', {
        character_id: character.id, greeting_index: greetingIndex, ...fields
      });
      const id = idOf(data?.chat || data?.data || data || {});
      if (id == null || id === '') throw new Error('Chat ID missing.');
      return id;
    }

    const openings=(character.definition.greetings||[]).map((g,index)=>{
      const greeting=document.createElement('template');
      greeting.innerHTML=g||'';
      greeting.content.querySelectorAll('script, style').forEach(node=>node.remove());
      greeting.content.querySelectorAll('br, p, div').forEach(node=>node.after('\n'));
      return {index,content:greeting.content.textContent.trim()};
    }).filter(g=>g.content);
    const chosen=Math.max(0,openings.findIndex(g=>g.index===Number(greetingIndex||0)));
    const now=new Date().toISOString();
    const messages=openings.map(g=>({id:newId(),parent_id:null,role:'assistant',content:g.content,created_at:now}));
    const head=messages[chosen]?.id||null,content=messages[chosen]?.content||'';
    const chat = {
      id: 'local:' + newId(), character_id: character.id,
      character_bio: character.bioHtml || character.customBio || character.description || '',
      soundtrack: character.soundtrack || null,
      character_context: { scenario: character.definition.scenario, personality: character.definition.personality, examples: character.definition.examples },
      character_name: character.chatName || character.name, character_avatar: character.avatarUrl,
      character_status: character.isLocalDraft ? 'unpublished' : 'public',
      character_is_draft: character.isLocalDraft,
      ...personaFields(persona),
      created_at:now,updated_at:now,last_message:content,message_count:countMessages(messages,head),
      greeting_index:openings[chosen]?.index||0,opening_options:openings,head,messages
    };
    return saveLocal(chat).id;
  }

  async function open(id) {
    if(isLocal(id)){
      const page=await history(id,'read');
      return {...getLocal(id),messages:page.messages,head:page.head,summary_text:page.memory};
    }
    const payload = await request(endpoints.chatById(id));
    const chat = payload?.chat || payload?.data || payload;
    if (!chat || typeof chat !== 'object' || Array.isArray(chat)) throw new Error('Chat not found.');
    return { ...chat, messages: payload.messages || chat.messages || [] };
  }

  async function history(id,op,args={}){
    if(!isLocal(id)){
      const page=await RT.chatHistory(id,op,args);
      for(const m of page.messages||[])if(m.portrait)m.persona_avatar=page.portraits[m.portrait];
      return page;
    }
    const c=getLocal(id);
    if(c.head===undefined){
      c.head=null;
      for(const m of c.messages){m.id ||= newId();m.parent_id=c.head;c.head=m.id}
      if(c.head&&c.summary_text){c.messages.at(-1).memory=c.summary_text;c.summary_text=''}
      saveLocal(c);
    }
    const nodes=new Map(c.messages.map(m=>[m.id,m]));
    const target=nodes.get(args.target);
    if(args.target&&!target)throw Error('Missing message');
    if(op==='read'){
      const messages=[];let memory;
      for(let m=target||nodes.get(c.head);m;m=nodes.get(m.parent_id)){
        if(messages.length<60)messages.unshift(m.role==='assistant'?{...m,swipes:c.messages.filter(x=>x.role==='assistant'&&x.parent_id===m.parent_id).map(x=>x.id)}:m);
        memory??=m.memory;
        if(messages.length===60&&memory!=null)break;
      }
      let num=0;for(let m=target||nodes.get(c.head);m;m=nodes.get(m.parent_id))num++;
      messages.forEach((m,i)=>m.num=num-messages.length+i+1);
      return {messages,head:c.head,memory:memory??((!args.target||args.target===c.head)?c.summary_text:'')??''};
    }
    if(op==='branches'){
      const parents=new Set(c.messages.map(m=>m.parent_id));
      return c.messages.filter(m=>!parents.has(m.id)).reverse().slice(args.offset,args.offset+40).map(m=>({...m,preview:RT.visibleMessage(m.content).slice(0,150)}));
    }
    if(['turn','reroll','edit'].includes(op)&&args.key&&c.messages.some(m=>m.client_message_id===args.key))return {head:c.head,ids:[]};
    if(args.head!==c.head)throw Error('Reload the chat.');
    const ids=[];
    const append=(role,content,parent_id,persona=c)=>{
      const m={id:newId(),parent_id,role,content,created_at:new Date().toISOString()};
      if(role==='user')Object.assign(m,{persona_name:persona.persona_name,persona_avatar:persona.persona_avatar});
      c.messages.push(m);return m.id;
    };
    if(op==='memory'){if(c.head)nodes.get(c.head).memory=args.text;else c.summary_text=args.text}
    if(op==='remove'){
      const ids=new Set(args.ids);
      function kept(id){while(ids.has(id))id=nodes.get(id).parent_id;return id}
      c.head=kept(c.head);c.messages=c.messages.filter(m=>!ids.has(m.id));
      for(const m of c.messages)m.parent_id=kept(m.parent_id);
    }
    if(op==='select')c.head=target.id;
    let revision, revisedMemory;
    if(op==='revise'){
      if(target.content!==args.original||!args.text.trim())throw Error('Message changed. Reload the chat.');
      if(args.regenerate&&(target.role!=='assistant'||target.id!==c.head||!target.parent_id))throw Error('Only the last generated reply can be regenerated.');
      target.content=args.text;
      if(args.regenerate)target.stats={...args.stats};
      else if(target.stats){delete target.stats.tokens;delete target.stats.note;}
      revision=newId();
      const children=new Map();
      for(const row of c.messages){
        const list=children.get(row.parent_id)||[];
        list.push(row);children.set(row.parent_id,list);
      }
      const stack=[target],seen=new Set();
      while(stack.length){
        const row=stack.pop();
        if(seen.has(row.id))continue;
        seen.add(row.id);
        delete row.memory;
        row.stats={...row.stats,rt_context_revision:revision};
        for(const child of children.get(row.id)||[])stack.push(child);
      }
      c.summary_text='';
      for(let row=nodes.get(c.head);row;row=nodes.get(row.parent_id)){
        if(row.memory!=null){revisedMemory=row.memory;break}
      }
    }
    if(op==='edit'){
      c.head=append(target.role,args.text,target.parent_id,target);
      if(args.key)c.messages.at(-1).client_message_id=args.key;
      if(args.text===target.content)Object.assign(c.messages.at(-1),{memory:target.memory,stats:target.stats});
    }
    if(op==='turn'||op==='reroll'){
      const base=op==='turn'?append('user',args.text,c.head):target.role==='assistant'?target.parent_id:target.id;
      if(op==='turn'&&args.key)c.messages.at(-1).client_message_id=args.key;
      for(const [i,answer] of args.answers.entries()){
        ids.push(append('assistant',answer,base));c.messages.at(-1).stats=args.stats?.[i];
        if(op==='reroll'&&i===0&&args.key)c.messages.at(-1).client_message_id=args.key;
      }
      c.head=ids[0]||base;
    }
    c.updated_at=new Date().toISOString();c.message_count=countMessages(c.messages,c.head);
    c.last_message=c.messages.find(m=>m.id===c.head)?.content;
    saveLocal(c);return {head:c.head,ids,...(revision?{revision,memory:revisedMemory??''}:{})};
  }

  async function context(chat,target=null){
    // Always use persisted history, including for summaries and plugin requests.
    const page=await history(chat.id,'read',{target:target||chat.head||undefined,context:true});
    let messages=page.messages;
    const budget=RosethornProxy.budget();
    let size=messages.reduce((n,m)=>n+RT.estimateCharacterTokens(m.content)+4,0);
    while(messages[0]?.parent_id&&(!budget||size<budget)){
      const prev=await history(chat.id,'read',{target:messages[0].parent_id});
      if(!prev.messages.length)break;
      size+=prev.messages.reduce((n,m)=>n+RT.estimateCharacterTokens(m.content)+4,0);
      messages=prev.messages.concat(messages);
    }
    const substitute=text=>String(text??'').replace(/\{\{\s*user\s*\}\}/gi,()=>chat.persona_name||chat.persona?.name||'You');
    return {...chat,messages:messages.map(m=>({...m,rtSourceContent:m.content,content:substitute(m.content)})),summary_text:page.memory??''};
  }

  async function generate(chat,pending,target,hooks={}){
    const proxy=RosethornProxy,signal=hooks.signal;
    const check=()=>{if(signal?.aborted)throw signal.reason||new DOMException('Generation stopped.','AbortError');};
    check();
    const origin=chat.messages?.find(m=>m.id===target);
    if(hooks.replace&&(!origin||origin.role!=='assistant'||origin.id!==chat.head||!origin.parent_id))throw Error('Only the last generated reply can be regenerated.');
    if(origin?.role==='assistant'&&!origin.parent_id)throw Error('Only author-written openings are available.');
    const enabled=hooks.enabled??await proxy.enabled();
    check();
    if(target&&!enabled)throw Error('Connect and save a proxy first.');
    if(!pending.answers){
      if(enabled){
        // For a swipe, build the request from the parent of the old answer.
        // This excludes the old answer and any branch-specific memory after it.
        const ctx=await context(chat,origin?.role==='assistant'?origin.parent_id:target);
        check();
        const previous=target&&ctx.messages.at(-1)?.role==='user'?ctx.messages.pop():null;
        const content=previous?.content??(target?'Continue in character.':pending.content);
        pending.answers=await proxy.reply(ctx,content,false,hooks.onChunk,signal);
      }else pending.answers=[];
    }
    check();
    if(hooks.replace){
      if(!pending.answers.length)throw Error('The provider returned no reply.');
      if(pending.choice==null)pending.choice=pending.answers.length>1?await proxy.pick(pending.answers):0;
      check();
      const index=Number.isInteger(pending.choice)&&pending.choice>=0&&pending.choice<pending.answers.length?pending.choice:0;
      const content=pending.answers[index],stats=pending.answers.stats?.[index]||{};
      if(typeof content!=='string'||!content.trim())throw Error('The provider returned no reply.');
      hooks.onCommit?.();
      const saved=await history(chat.id,'revise',{head:chat.head,target,original:origin.content,text:content,regenerate:true,stats});
      const result={...saved,replaced:true,content,stats};
      await hooks.onSaved?.(result,pending.answers,target);
      return result;
    }
    // Once persistence begins the reply is no longer generating and cannot be cancelled.
    hooks.onCommit?.();
    const result=await history(chat.id,target?'reroll':'turn',{head:chat.head,key:pending.id,text:pending.content,target,answers:pending.answers,stats:pending.answers.stats});
    // Publish the saved response before a choice dialog or another network read.
    await hooks.onSaved?.(result,pending.answers,target);
    if(result.ids.length>1){
      const index=await proxy.pick(pending.answers);
      if(index>0){
        const selected=await history(chat.id,'select',{head:result.head,target:result.ids[index]});
        result.head=selected.head;
        await hooks.onSaved?.(result,pending.answers,target);
      }
    }
    return result;
  }

  function moveLocal(id, folderId) {
    saveLocal({ ...getLocal(id), folder_id: folderId });
  }

  return {
    href, returnOrigin, backHref, isLocal, newId, personas, personaFields, start, open, history, context, generate, localChats, moveLocal,
    async update(id, patch) {
      if (!isLocal(id)) return request(endpoints.chatById(id),'PATCH',patch);
      const chat=getLocal(id);
      return saveLocal(Object.assign(chat,patch));
    },
    removeChat:id=>isLocal(id)?saveLocal(null,id):request(endpoints.chatById(id),'DELETE'),
    forkLocal(id,title,items){
      const c=getLocal(id),now=new Date().toISOString();
      const greeting=c.messages.find(m=>!m.parent_id&&m.role==='assistant');
      const options=c.opening_options||(greeting?[{index:c.greeting_index||0,content:greeting.content}]:[]);
      const messages=items||options.map(g=>({role:'assistant',content:g.content,created_at:now}));
      let head=null;
      if(items){
        for(const row of messages){
          row.parent_id=head;row.id=head=newId();row.created_at ||= now;
        }
      }else{
        for(const row of messages){row.parent_id=null;row.id=newId()}
        const chosen=Math.max(0,options.findIndex(g=>g.index===c.greeting_index));
        head=messages[chosen]?.id||null;
      }
      return saveLocal({...c,id:'local:'+newId(),title,messages,head,summary_text:'',
        created_at:now,updated_at:now,last_message:messages.find(m=>m.id===head)?.content||'',message_count:countMessages(messages,head)}).id;
    },
    deleteLocal: id => saveLocal(null, id),
    clearLocalFolder: folderId => localChats().filter(chat => chat.folder_id === folderId)
      .forEach(chat => moveLocal(chat.id, null))
  };
})();
