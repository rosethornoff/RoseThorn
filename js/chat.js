(() => {
  const store = window.RosethornChats;
  const chatId = new URLSearchParams(location.search).get('id');
  const get = id => document.getElementById(id);
  const conversation = get('conversation');
  const chatState = get('chatState');
  const loadStatus = get('loadStatus');
  const retryLoad = get('retryLoad');
  const signIn = get('signIn');
  const messages = get('messages');
  const composer = get('composer');
  const draft = get('draft');
  const send = get('send');
  const sendStatus = get('sendStatus');
  let characterName,accountAvatar='';
  const account=fetch('/api/auth/me').then(r=>r.json()).then(data=>accountAvatar=data.user?.avatarUrl||'').catch(()=>'');
  let personaName;
  let activeChat, characterAvatar;
  function portrait(node, name, url) {
    node.replaceChildren();const letter=document.createElement('span');letter.textContent=(name||'?').slice(0,1);node.append(letter);
    if(url) {
      const img=document.createElement('img'); img.alt=''; img.src=url;
      img.onload=()=>letter.hidden=true;img.onerror=()=>img.remove(); node.append(img);
    }
  }
  let submitting = false;
  let pending;

  function syncMemory(){
    get('summaryBox').hidden=!activeChat.summary_text;
    get('summaryText').textContent=activeChat.summary_text||'';
  }
  async function refresh(){
    activeChat=await store.open(chatId);syncMemory();
    await renderMessages(activeChat.messages);
  }
  ChatTools.attach(()=>activeChat,async text=>{
    const current=activeChat;
    await store.history(chatId,'memory',{head:current.head,text});
    current.summary_text=text;syncMemory();
  },()=>renderMessages(activeChat.messages));
  async function operate(fn){
    if(submitting)return;
    submitting=true;draft.readOnly=true;send.disabled=true;sendStatus.textContent='Working…';
    try{await fn();sendStatus.textContent='';pending=null}
    catch(e){sendStatus.textContent=e.message||'Could not update chat. Reload and retry.'}
    finally{submitting=false;draft.readOnly=false;send.disabled=!draft.value.trim()}
  }
  function button(label,fn){
    const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>operate(fn);return b;
  }
  async function select(target){
    await store.history(chatId,'select',{head:activeChat.head,target});await refresh();
  }
  get('older').onclick=()=>operate(async()=>{
    const page=await store.history(chatId,'read',{target:activeChat.messages[0].parent_id});
    const height=conversation.scrollHeight,top=conversation.scrollTop;
    activeChat.messages.unshift(...page.messages);await renderMessages(activeChat.messages);
    conversation.scrollTop=top+conversation.scrollHeight-height;
  });
  get('branches').onclick=()=>operate(async()=>{
    const d=document.createElement('dialog');d.className='rt-history-list';
    const title=document.createElement('h2');title.textContent='Branches & alternatives';
    const close=document.createElement('button');close.textContent='Close ×';close.onclick=()=>d.close();
    d.append(title,close,button('Export all branches · JSON',async()=>{
      const rows=store.isLocal(chatId)?store.localChats().find(c=>c.id===chatId).messages:await RT.exportChat(chatId);
      const data={character:characterName,head:activeChat.head,summary:activeChat.summary_text,messages:rows};
      const a=document.createElement('a');a.download='rosethorn-conversation.json';
      a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    }));let offset=0;
    async function more(){
      const rows=await store.history(chatId,'branches',{offset});
      for(const row of rows){
        const label=(row.id===activeChat.head?'✓ ':'')+new Date(row.created_at).toLocaleString()+' · '+row.role+' — '+row.preview;
        d.append(button(label,async()=>{d.close();await select(row.id)}));
      }
      offset+=rows.length;
      if(rows.length===40){const next=button('More',async()=>{next.remove();await more()});d.append(next)}
      if(!offset)d.append('No saved messages yet.');
    }
    await more();d.onclose=()=>d.remove();document.body.append(d);d.showModal();
  });
  function actions(m){
    const bar=document.createElement('div');bar.className='rt-turn-actions';
    if(m.id!==activeChat.head)bar.append(button('Rewind',async()=>{
      if(await RT.ask('Rewind here?','Later messages will remain available in Branches.','Rewind'))await select(m.id);
    }));
    bar.append(button('Edit',async()=>{
      const d=document.createElement('dialog');d.className='rt-history-list';
      d.innerHTML='<h2>Edit as a new branch</h2><textarea rows="9"></textarea><button>Cancel</button><button>Save version</button>';
      const input=d.querySelector('textarea');input.value=m.content;
      const [cancel,save]=d.querySelectorAll('button');cancel.onclick=()=>d.close();
      save.onclick=()=>{if(input.value.trim())d.close('save')};
      document.body.append(d);d.showModal();await new Promise(r=>d.onclose=r);d.remove();
      if(d.returnValue==='save'&&input.value!==m.content){
        await store.history(chatId,'edit',{target:m.id,text:input.value,key:store.newId(),head:activeChat.head});await refresh();
      }
    }));
    if(m.role==='user'&&m.id===activeChat.head)bar.append(button('Generate reply',async()=>{
      await store.generate(activeChat,{id:store.newId()},m.id);await refresh();
    }));
    if(m.role==='assistant'){
      const ids=m.swipes?.includes(m.id)?m.swipes:[m.id],index=ids.indexOf(m.id);
      const group=document.createElement('span');group.className='rt-swipes';
      const count=document.createElement('span');count.textContent=(index+1)+'/'+ids.length;
      const arrow=(direction,label)=>{
        const b=button(direction<0?'‹':'›',async()=>{
          const next=ids[index+direction];
          if(next)return select(next);
          await store.generate(activeChat,{id:store.newId()},m.parent_id||m.id);await refresh();
        });
        b.title=label;b.setAttribute('aria-label',label);return b;
      };
      if(index>0)group.append(arrow(-1,'Previous reply'));
      group.append(count,arrow(1,index+1<ids.length?'Next reply':'Generate another reply'));
      bar.append(group);
    }
    return bar;
  }
  async function renderMessages(history) {
    get('older').hidden=!history[0]?.parent_id;
    const displayed=await ChatTools.transform(history,'display');
    const fragment = document.createDocumentFragment();
    for (const [i,message] of history.entries()) {
      const content = displayed[i] ?? message.content;
      if (typeof content !== 'string' || !content.trim()) continue;
      const user = message.role === 'user';
      const row = document.createElement('li');
      row.className = user ? 'message user' : 'message';
      const author = document.createElement('strong');
      author.className = 'message-meta';
      author.textContent = user ? (message.persona_name || personaName) : characterName;
      const body = document.createElement('div');
      body.className = 'message-body';
      const escaped = content
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      if(content!==message.content && /<[a-z][^>]*>/i.test(content)){
        body.classList.add('rt-regex-body');
        body.innerHTML=RT.cleanBio(content);
        for(const img of body.querySelectorAll('img'))img.referrerPolicy='no-referrer';
      }else body.innerHTML = escaped
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*]+)\*/g, '<em>$1</em>')
        .replace(/(«[^»]+»|"[^"]+")/g, '<span class="chat-dialogue">$1</span>');
      const face=document.createElement('div'); face.className='portrait';
      portrait(face,author.textContent,user ? (message.persona_avatar || activeChat.persona_avatar || activeChat.persona?.avatar || accountAvatar) : characterAvatar);
      const copy=document.createElement('div'); copy.className='turn-copy'; copy.append(author,body,actions(message));
      row.append(face,copy);
      fragment.append(row);
    }
    chatState.hidden = fragment.childElementCount > 0;
    loadStatus.textContent = 'Send a message to begin.';
    messages.replaceChildren(fragment);
    conversation.scrollTop = conversation.scrollHeight;
  }

  async function load() {
    retryLoad.hidden = true;
    signIn.hidden = true;
    loadStatus.textContent = chatId ? 'Loading conversation…' : 'Choose a conversation from My Chats.';
    if (!chatId) return;

    try {
      const [chat]=await Promise.all([store.open(chatId),account]);
      activeChat=chat;
      if(store.isLocal(chatId))get('historyBar').prepend('Local draft · this session only');
      const cid=chat.character_id??chat.characterId??chat.character?.id;
      if(cid){
        get('viewCharacter').href='character.html?'+(chat.character_is_draft?'draft':'id')+'='+encodeURIComponent(cid);
        get('viewCharacter').hidden=false;
      }
      const character = chat.character || {};
      const characterId = chat.character_id ?? chat.characterId ?? character.id;
      characterName = chat.character_name || chat.characterName || character.name || 'Character';
      personaName = chat.persona_name || chat.persona?.name || 'You';
      get('characterName').textContent = characterName;
      window.RosethornMusic.attach(chat,characterName);
      document.title = characterName + ' · Rosethorn Chat';
      get('characterName').disabled=false;
      characterAvatar=chat.character_avatar || chat.characterAvatar || character.avatar || character.avatar_url || character.avatarUrl;
      portrait(get('personaPick'),personaName,chat.persona_avatar || chat.persona?.avatar || accountAvatar);
      get('summaryBox').hidden=!chat.summary_text;
      get('summaryText').textContent=chat.summary_text||'';
      composer.hidden = false;
      await renderMessages(chat.messages);
    } catch (error) {
      composer.hidden = true;
      if (error.status === 401) {
        loadStatus.textContent = 'Sign in to open this conversation.';
        signIn.hidden = false;
      } else if (error.status === 403 || (error.status === 404 && !error.unavailable)) {
        loadStatus.textContent = 'This conversation is unavailable.';
      } else {
        loadStatus.textContent = 'Could not load this conversation.';
        retryLoad.hidden = false;
      }
    }
  }

  draft.addEventListener('input', () => { send.disabled = submitting || !draft.value.trim(); });
  draft.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      if (!send.disabled) composer.requestSubmit();
    }
  });
  composer.addEventListener('submit', async event => {
    event.preventDefault();
    const content = draft.value.trim();
    if (!content || submitting) return;
    if (pending?.content !== content) pending = { content, id: store.newId() };

    submitting = true;
    send.disabled = true;
    draft.readOnly = true;
    sendStatus.textContent = 'Sending…';
    try {
      await store.generate(activeChat,pending);
      await refresh();
      draft.value = '';
      pending = null;
      sendStatus.textContent = 'Message sent.';
    } catch (error) {
      sendStatus.textContent = error.proxyMessage||error.message|| (error.status === 401
        ? 'Your session expired. Sign in again to send this message.'
        : 'Could not save your message. Check the connection and retry.');
    } finally {
      submitting = false;
      draft.readOnly = false;
      send.disabled = !draft.value.trim();
      draft.focus();
    }
  });

  get('personaPick').onclick=async()=>{
    if(submitting)return;
    const list=get('personaList'); list.replaceChildren();get('personaDialog').showModal();
    let people=[];
    try {
      const res=await fetch(window.ROSETHORN_API.endpoints.personas(),{credentials:'include'});
      if(res.ok){const data=await res.json();people=data.personas||data.data||data;}
    }catch{}
    if(!Array.isArray(people)||!people.length)try{people=JSON.parse(localStorage.getItem(('rosethorn_personas_v1:' + window.RT.owner()))||'[]');}catch{people=[];}
    for(const person of [{id:null,name:'User'},...people]){
      const btn=document.createElement('button');const face=document.createElement('span');face.className='portrait';
      portrait(face,person.name,person.avatar||person.avatarUrl||person.avatar_url||accountAvatar);
      btn.append(face,document.createTextNode(person.name));
      btn.onclick=async()=>{
        try{await store.update(chatId,{persona_id:person.id,persona_name:person.name,persona_avatar:person.avatar||person.avatarUrl||person.avatar_url||'',persona_description:person.appearance||person.desc||''});get('personaDialog').close();await load();}
        catch{btn.textContent='Could not switch persona. Retry';}
      };list.append(btn);
    }
  };
  get('toolsMenu').onclick=async event=>{
    const action=event.target.dataset.action;if(!action||submitting)return;
    get('toolsMenu').hidePopover();
    if(!await window.RosethornProxy.enabled()){sendStatus.textContent='Connect a provider in Chat settings and save your selection first.';return;}
    if(action==='improve'&&!draft.value.trim()){sendStatus.textContent='Write a draft first.';draft.focus();return;}
    submitting=true;draft.readOnly=true;send.disabled=true;sendStatus.textContent='Working…';
    try{
      const chat=action==='summary'?null:await store.context(activeChat);
      const task={improve:'Edit the following player draft. Preserve its voice and intent. Return only the revised draft.',write:'Draft the next message as the player persona. Return only the draft.',summary:'Summarize the conversation so far, preserving important events and relationships.'}[action];
      const result=action==='summary'?await ChatTools.summary():await window.RosethornProxy.reply(chat,action==='improve'?task+'\n'+draft.value:task,action);
      if(action==='summary'){await ChatTools.saveMemory(result);get('summaryText').textContent=result;get('summaryBox').hidden=false;get('summaryBox').open=true;}
      else draft.value=result;
      sendStatus.textContent='';
    }catch{sendStatus.textContent='Could not complete the action. Check the proxy connection.';}
    finally{submitting=false;draft.readOnly=false;send.disabled=!draft.value.trim();draft.focus();}
  };
  get('characterName').onclick=async()=>{
    const chat=activeChat;
    const id=chat.character_id??chat.characterId??chat.character?.id;
    const bioOf=c=>c?.bioHtml||c?.customBio||c?.bio_html||c?.bio||c?.description||'';
    let bio=bioOf(chat.character)||chat.character_bio;
    const output=get('bioText');
    get('bioName').textContent=characterName;
    output.textContent='Loading biography…';get('bioDialog').showModal();
    try{
      if(chat.character_is_draft){
        const drafts=JSON.parse(localStorage.getItem(('rosethorn_character_drafts_v1:' + window.RT.owner()))||'[]');
        bio=bioOf(drafts.find(c=>String(c.id)===String(id)))||bio;
      }else if(!bio&&id!=null){
        const res=await fetch(window.ROSETHORN_API.endpoints.characterById(id),{credentials:'include'});
        if(res.ok){const data=await res.json();bio=bioOf(data.character||data.data||data)||bio;}
      }
      if(!bio){const cached=JSON.parse(sessionStorage.getItem(('rosethorn_active_bot:' + window.RT.owner()))||'null');if(cached && String(cached.id)===String(id))bio=bioOf(cached);}
    }catch{}
    output.innerHTML=RT.cleanBio(bio)||'No author biography available.';
  };
  retryLoad.addEventListener('click', load);
  load();
})();
