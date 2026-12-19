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
    finally{submitting=false;draft.readOnly=selecting;send.disabled=selecting||!draft.value.trim()}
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
  const paths={
    save:'M4 12l5 5L20 6',
    cancel:'M5 5l14 14M19 5L5 19',
    more:'M4 12h.1M12 12h.1M20 12h.1',
    edit:'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',
    copy:'M9 9h12v12H9zM5 15H3V3h12v2',
    branch:'M6 3v13m0 0c0-7 12-2 12-8M3 19a3 3 0 1 0 6 0 3 3 0 1 0-6 0M15 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
    trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7'
  };
  function icon(key,title,fn){
    const b=button('',fn);b.title=title;b.setAttribute('aria-label',title);
    b.innerHTML='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(key==='more'?4:1.8)+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[key]+'"/></svg>';
    return b;
  }
  let selecting=false;
  const selected=new Set(),removeBar=get('removeBar');
  const trash=icon('trash','Delete selected messages',async()=>{
    if(!selected.size||!await RT.ask('Delete '+selected.size+' messages?','These messages will be removed permanently from all branches that share them. Other messages will stay.','Delete'))return;
    await store.history(chatId,'remove',{ids:[...selected],head:activeChat.head});
    mode(false);await refresh();
  });
  const total=document.createElement('span');
  removeBar.append(total,trash,button('Cancel',async()=>mode(false)));
  function mode(on){
    selecting=on;selected.clear();messages.classList.toggle('picking',on);
    removeBar.hidden=!on;draft.readOnly=on;send.disabled=on||!draft.value.trim();
    for(const row of messages.children){row.classList.remove('chosen');row.querySelector('input.pick').checked=false}
    countPicked();
  }
  function countPicked(){total.textContent=selected.size+' selected';trash.disabled=!selected.size}
  function selectable(row,m){
    const check=document.createElement('input');check.type='checkbox';check.className='pick';check.setAttribute('aria-label','Select message '+m.num);
    check.checked=selected.has(m.id);row.classList.toggle('chosen',check.checked);row.append(check);
    row.addEventListener('click',e=>{
      if(!selecting)return;
      e.stopPropagation();if(e.target!==check)e.preventDefault();
      if(submitting)return;
      if(selected.has(m.id))selected.delete(m.id);else selected.add(m.id);
      check.checked=selected.has(m.id);row.classList.toggle('chosen',check.checked);countPicked();
    },true);
  }
  let editingMessage=false;
  async function revise(m,header,more,tools){
    const row=header.closest('.message'),body=row.querySelector('.message-body');
    const input=document.createElement('textarea'),controls=document.createElement('span');
    input.className='message-body turn-input';input.value=m.content;input.setAttribute('aria-label','Edit message');
    controls.className='turn-tools';
    const copy=icon('copy','Copy message'),save=icon('save','Save changes'),cancel=icon('cancel','Cancel editing');
    controls.append(copy,save,cancel);
    more.setAttribute('aria-expanded','false');tools.hidden=true;more.replaceWith(controls);
    editingMessage=true;row.classList.add('editing-turn');body.replaceWith(input);
    sendStatus.textContent='';
    const size=()=>{input.style.height='auto';input.style.height=input.scrollHeight+4+'px';save.disabled=!input.value.trim()};
    input.oninput=size;size();input.focus({preventScroll:true});
    await new Promise(resolve=>{
      function close(){
        row.classList.remove('editing-turn');input.replaceWith(body);controls.replaceWith(more);
        editingMessage=false;resolve();
      }
      copy.onclick=async()=>{
        try{await navigator.clipboard.writeText(input.value);sendStatus.textContent='Copied'}
        catch{input.select();sendStatus.textContent='Copy the selected text manually.'}
      };
      cancel.onclick=close;
      input.onkeydown=e=>{
        if(e.isComposing)return;
        if(e.key==='Escape'){e.preventDefault();cancel.click()}
        if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();save.click()}
      };
      save.onclick=async()=>{
        if(input.value===m.content)return close();
        if(!input.value.trim())return;
        save.disabled=cancel.disabled=input.readOnly=true;
        try{
          await store.history(chatId,'revise',{head:activeChat.head,target:m.id,original:m.content,text:input.value});
        }catch{
          sendStatus.textContent='Could not save. Check the connection or reload if the message changed.';
          save.disabled=cancel.disabled=input.readOnly=false;return;
        }
        m.content=input.value;
        if(m.stats)delete m.stats.tokens;
        const top=conversation.scrollTop;
        try{await renderMessages(activeChat.messages);conversation.scrollTop=top}finally{close()}
      };
    });
  }
  function actions(m,header){
    const bar=document.createElement('div');bar.className='rt-turn-actions';
    const tools=document.createElement('span');tools.className='turn-tools';
    const more=icon('more','Message actions',null);more.setAttribute('aria-expanded','false');
    more.onclick=()=>{tools.hidden=!tools.hidden;more.setAttribute('aria-expanded',String(!tools.hidden))};
    tools.hidden=true;header.append(tools,more);
    tools.append(icon('edit','Edit message',()=>revise(m,header,more,tools)),
      icon('copy','Copy message',()=>navigator.clipboard.writeText(m.content)),
      icon('branch','Create branch',async()=>{
        await store.history(chatId,'edit',{target:m.id,text:m.content,key:store.newId(),head:activeChat.head});await refresh();
      }));
    if(m.role==='user'&&m.id===activeChat.head)bar.append(button('Generate reply',async()=>{
      await store.generate(activeChat,{id:store.newId()},m.id);await refresh();
    }));
    if(m.role==='assistant'&&m.id===activeChat.head){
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
  document.addEventListener('chat-display-change',()=>{if(activeChat&&!editingMessage)renderMessages(activeChat.messages)});
  async function renderMessages(history) {
    get('older').hidden=!history[0]?.parent_id;
    const displayed=await ChatTools.transform(history,'display');
    await RosethornProxy.enabled().catch(()=>false);
    const fragment = document.createDocumentFragment();
    for (const [i,message] of history.entries()) {
      const content = displayed[i] ?? message.content;
      if (typeof content !== 'string' || !content.trim()) continue;
      const user = message.role === 'user';
      const row = document.createElement('li');
      row.className = user ? 'message user' : 'message';
      const author = document.createElement('strong');
      author.className = 'message-meta';
      author.textContent = user ? (message.persona_name || 'User') : characterName;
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
      portrait(face,author.textContent,user ? message.persona_avatar : characterAvatar);
      const side=document.createElement('div');side.className='turn-side';side.append(face);
      const badge=(value,title)=>{const chip=document.createElement('span');chip.title=title;chip.textContent=value;side.append(chip)};
      badge('#'+(message.num||i+1),'Message number');
      const stats=message.stats;
      if(!user){
        badge((stats?.tokens||'≈'+Math.ceil(message.content.length/3))+' tok','Response tokens');
        if(stats?.ms!=null)badge((stats.ms/1000).toFixed(1)+' s','Generation time');
      }
      const copy=document.createElement('div');copy.className='turn-copy';
      const header=document.createElement('div');header.className='turn-head';header.append(author);
      const controls=actions(message,header);
      copy.append(header);
      if(!user&&stats?.note&&RosethornProxy.reasoningVisible()){
        const details=document.createElement('details'),label=document.createElement('summary');
        details.className='turn-note';label.textContent='Reasoning';details.append(label,document.createTextNode(stats.note));copy.append(details);
      }
      copy.append(body,controls);
      row.append(side,copy);selectable(row,message);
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
      portrait(get('personaPick'),personaName,chat.persona_avatar || chat.persona?.avatar || (isAccount(chat) ? accountAvatar : ''));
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
    if (!content || submitting || selecting) return;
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

  function isAccount(chat) {
    return !chat.persona_id && !chat.settings?.localPersonaId &&
      (!chat.persona_name || chat.persona_name === 'User');
  }

  function currentPersona(chat, people, user) {
    if (chat.persona_id) return people.find(p=>p.id===chat.persona_id && !p.local);
    const key=chat.settings?.localPersonaId;
    if (key) return people.find(p=>p.local && p.id===key);
    if (isAccount(chat)) return user;
    // Chats created before local IDs were saved only have a persona snapshot.
    const matches=people.filter(p=>p.name===chat.persona_name);
    return matches.find(p=>(p.avatar||'')===(chat.persona_avatar||'') &&
      (p.desc||'')===(chat.persona_description||'')) || (matches.length===1 ? matches[0] : null);
  }

  let pickerVersion=0;
  get('personaPick').onclick=async()=>{
    if(submitting || !activeChat)return;
    const version=++pickerVersion;
    const dialog=get('personaDialog'),list=get('personaList'),panel=get('personaConfirm');
    const apply=get('personaSwitch'),cancel=get('personaCancel'),notice=panel.querySelector('p');
    list.textContent='Loading…';panel.hidden=true;dialog.showModal();
    const people=await store.personas();
    if(!dialog.open || version!==pickerVersion)return;
    const user={id:null,name:'User',avatar:accountAvatar};
    const current=currentPersona(activeChat,people,user);
    const options=[user,...people];
    if(!current)options.push({name:personaName,avatar:activeChat.persona_avatar});
    const original=current||options.at(-1);
    let selected=original;
    function select(person){
      selected=person;
      options.forEach((p,i)=>list.children[i].setAttribute('aria-pressed',String(p===person)));
      panel.hidden=person===original;
      notice.textContent=panel.hidden?'':'Switch to '+person.name+'? Previous messages will keep their original names and avatars.';
    }
    list.replaceChildren();
    for(const person of options){
      const btn=document.createElement('button'),face=document.createElement('span');
      btn.type='button';face.className='portrait';
      portrait(face,person.name,person.avatar);
      const label=document.createElement('span');label.textContent=person.name;
      btn.append(face,label);
      if(person===original){
        const tag=document.createElement('small');tag.textContent='Current';btn.append(tag);
      }
      btn.onclick=()=>{if(!submitting)select(person)};
      list.append(btn);
    }
    select(original);
    cancel.onclick=()=>{if(!submitting)select(original)};
    apply.onclick=async()=>{
      if(submitting||selected===original)return;
      submitting=true;apply.disabled=cancel.disabled=true;
      try{
        const patch=store.personaFields(selected,activeChat.settings);
        await store.update(chatId,patch);
        Object.assign(activeChat,patch);
        personaName=patch.persona_name;
        portrait(get('personaPick'),personaName,patch.persona_avatar);
        dialog.close();
      }catch{notice.textContent='Could not switch persona. Please try again.'}
      finally{submitting=false;apply.disabled=cancel.disabled=false}
    };
  };
  get('toolsMenu').onclick=async event=>{
    const action=event.target.dataset.action;if(!action||submitting)return;
    get('toolsMenu').hidePopover();
    if(action==='delete'){mode(!selecting);return}
    if(selecting)return;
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
