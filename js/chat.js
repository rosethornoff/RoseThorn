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

  function renderMessages(history) {
    const fragment = document.createDocumentFragment();
    for (const message of history) {
      const content = message.content ?? message.text;
      if (typeof content !== 'string' || !content.trim()) continue;
      const user = message.role === 'user';
      const row = document.createElement('li');
      row.className = user ? 'message user' : 'message';
      const author = document.createElement('strong');
      author.className = 'message-meta';
      author.textContent = user ? (message.persona_name || personaName) : characterName;
      const body = document.createElement('p');
      body.className = 'message-body';
      const escaped = content
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      body.innerHTML = escaped
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*]+)\*/g, '<em>$1</em>')
        .replace(/(«[^»]+»|"[^"]+")/g, '<span class="chat-dialogue">$1</span>');
      const face=document.createElement('div'); face.className='portrait';
      portrait(face,author.textContent,user ? (message.persona_avatar || activeChat.persona_avatar || activeChat.persona?.avatar || accountAvatar) : characterAvatar);
      const copy=document.createElement('div'); copy.className='turn-copy'; copy.append(author,body);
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
      renderMessages(chat.messages);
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
      const history = await store.send(chatId, content, pending.id);
      renderMessages(history);
      draft.value = '';
      pending = null;
      sendStatus.textContent = 'Message sent.';
    } catch (error) {
      sendStatus.textContent = error.proxyMessage|| (error.status === 401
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
      const chat=await store.open(chatId);
      const task={improve:'Edit the following player draft. Preserve its voice and intent. Return only the revised draft.',write:'Draft the next message as the player persona. Return only the draft.',summary:'Summarize the conversation so far, preserving important events and relationships.'}[action];
      const result=await window.RosethornProxy.reply(chat,action==='improve'?task+'\n'+draft.value:task,action);
      if(action==='summary'){await store.update(chatId,{summary_text:result});get('summaryText').textContent=result;get('summaryBox').hidden=false;get('summaryBox').open=true;}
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
