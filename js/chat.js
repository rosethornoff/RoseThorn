(() => {
  const store = window.RosethornChats;
  const chatId = new URLSearchParams(location.search).get('id');
  const get = id => document.getElementById(id);
  let returnOrigin=store.returnOrigin(location.search);
  const back=get('back');
  function syncBack(chat){
    // Use the conversation's actual character once loaded, not an arbitrary return URL.
    const cid=chat?.character_id??chat?.characterId??chat?.character?.id;
    if(returnOrigin&&cid)returnOrigin={characterId:cid,draft:!!chat.character_is_draft};
    back.href=store.backHref(returnOrigin);
    back.setAttribute('aria-label',returnOrigin?.characterId?'Back to character':'Back to My Chats');
  }
  syncBack();
  const gear=get('chatGear');
  const closeOptions=()=>gear.setAttribute('aria-expanded','false');
  gear.onclick=()=>gear.setAttribute('aria-expanded',String(gear.getAttribute('aria-expanded')!=='true'));
  document.addEventListener('click',event=>{
    if(!gear.contains(event.target))closeOptions();
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&gear.getAttribute('aria-expanded')==='true'){closeOptions();gear.focus()}
  });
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
  const providerBanner=document.createElement('aside');
  providerBanner.className='rt-provider-notice';providerBanner.hidden=true;
  const providerCopy=document.createElement('div'),providerTitle=document.createElement('strong'),providerText=document.createElement('p'),providerClose=document.createElement('button');
  providerText.setAttribute('role','status');providerText.setAttribute('aria-live','polite');
  providerClose.type='button';providerClose.textContent='×';providerClose.setAttribute('aria-label','Dismiss provider notification');
  providerCopy.append(providerTitle,providerText);providerBanner.append(providerCopy,providerClose);document.body.append(providerBanner);
  let bannerTimer;
  providerClose.onclick=()=>{clearTimeout(bannerTimer);providerBanner.hidden=true};
  window.addEventListener('rt-provider-notice',event=>{
    const level=['error','warning','info'].includes(event.detail?.level)?event.detail.level:'error';
    providerBanner.dataset.level=level;providerTitle.textContent=level==='error'?'Provider error':level==='warning'?'Provider warning':'Provider notice';
    providerText.textContent=String(event.detail?.message||'').slice(0,700);
    providerBanner.style.setProperty('--notice-top',Math.max(12,(document.querySelector('.site-bar')?.getBoundingClientRect().bottom||0)+10)+'px');
    providerBanner.hidden=false;clearTimeout(bannerTimer);
    if(level==='info')bannerTimer=setTimeout(()=>providerBanner.hidden=true,6500);
  });
  const account=fetch('/api/auth/me').then(r=>r.json()).then(data=>accountAvatar=data.user?.avatarUrl||'').catch(()=>'');
  let personaName;
  const personaText=value=>String(value??'').replace(/\{\{\s*user\s*\}\}/gi,()=>personaName||'You');
  let activeChat, characterAvatar;
  function portrait(node, name, url) {
    node.replaceChildren();const letter=document.createElement('span');letter.textContent=(name||'?').slice(0,1);node.append(letter);
    if(url) {
      const img=document.createElement('img'); img.alt=''; img.src=url;
      img.onload=()=>letter.hidden=true;img.onerror=()=>img.remove(); node.append(img);
    }
  }
  let submitting = false;
  let pending,replyRetry,liveTurn;
  let renderVersion=0;

  // In-flight turns live in the conversation, not in the composer/status bar.
  function liveRow(item){
    const row=document.createElement('li');
    const user=item.role==='user';
    row.className='message'+(user?' user':'')+' rt-live-message';
    const copy=document.createElement('div');copy.className='turn-copy';
    const header=document.createElement('div');header.className='turn-head';
    const face=document.createElement('div');face.className='portrait';
    portrait(face,user?personaName:characterName,user?(activeChat?.persona_avatar||(isAccount(activeChat)?accountAvatar:'')):characterAvatar);
    const side=document.createElement('div');side.className='turn-side';side.append(face);
    const identity=document.createElement('div');identity.className='turn-identity';
    const author=document.createElement('strong');author.className='message-meta';author.textContent=user?(personaName||'User'):characterName;
    const label=document.createElement('span');label.className='rt-live-label';identity.append(author,label);
    const body=document.createElement('div');body.className='message-body';
    header.append(side,identity);copy.append(header,body);row.append(copy);
    item.row=row;item.labelNode=label;item.bodyNode=body;
    return row;
  }
  function paintLive(forceScroll=false){
    const nearBottom=conversation.scrollHeight-conversation.scrollTop-conversation.clientHeight<140;
    const items=[liveTurn?.user,liveTurn?.bot].filter(Boolean);
    const rows=items.map(item=>item.row||liveRow(item));
    for(const row of messages.querySelectorAll('.rt-live-message'))if(!rows.includes(row))row.remove();
    for(const item of items){
      item.labelNode.textContent=item.label;
      item.bodyNode.textContent=personaText(item.content);
      if(item.row.parentNode!==messages)messages.append(item.row);
    }
    chatState.hidden=messages.childElementCount>0;
    if(forceScroll||nearBottom)conversation.scrollTop=conversation.scrollHeight;
  }

  function syncMemory(){
    get('summaryBox').hidden=!activeChat.summary_text;
    get('summaryText').textContent=activeChat.summary_text||'';
  }
  async function syncBranches(){
    const btn=get('branches');
    if(!btn||!activeChat)return;
    try{
      const rows=await store.history(chatId,'branches',{offset:0});
      btn.hidden=rows.length<=1;
    }catch{btn.hidden=true;}
  }
  async function refresh(){
    // A turn only changes the message tree and memory. Avoid waiting on another
    // full conversation/character/settings load before displaying a saved reply.
    const page=await store.history(chatId,'read');
    activeChat={...activeChat,head:page.head,messages:page.messages,summary_text:page.memory??activeChat.summary_text};
    syncMemory();
    await renderMessages(activeChat.messages);
    syncBranches();
  }

  async function providerEnabled(){
    let timer;
    try{
      return await Promise.race([
        RosethornProxy.enabled(),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Could not load the provider settings. Check the connection and try again.')),45000)})
      ]);
    }finally{clearTimeout(timer);}
  }

  async function generateReply(target,knownEnabled){
    const origin=activeChat.messages.find(m=>m.id===target);
    if(!origin)throw Error('Message unavailable. Reload the conversation.');
    const base=origin.role==='user'?origin.id:origin.parent_id;
    const at=activeChat.messages.findIndex(m=>m.id===base);
    const prefix=base==null?[]:at>=0?activeChat.messages.slice(0,at+1):null;
    const previous=activeChat.messages.find(m=>m.role==='assistant'&&m.parent_id===base);
    const existing=previous?.swipes|| (previous?[previous.id]:[]);
    const attempt=replyRetry?.target===target&&replyRetry.head===activeChat.head
      ? replyRetry : {id:store.newId(),target,head:activeChat.head};
    replyRetry=attempt;
    let committed=false;
    liveTurn={bot:{role:'assistant',content:'Waiting for the provider…',label:'Generating reply'}};
    paintLive(true);
    const started=Date.now();
    const updateStatus=()=>{sendStatus.textContent='Generating reply… '+Math.floor((Date.now()-started)/1000)+'s'};
    updateStatus();const ticker=setInterval(updateStatus,1000);
    try{
      if(!(knownEnabled??await providerEnabled()))throw Error('Connect and save a proxy first.');
      await store.generate(activeChat,attempt,target,{
        enabled:true,
        onChunk(text){
          if(!liveTurn?.bot)return;
          liveTurn.bot.content=text;
          paintLive();
        },
        async onSaved(result,answers){
          committed=true;replyRetry=null;clearInterval(ticker);
          liveTurn=null;
          const index=result.ids?.indexOf(result.head)??-1;
          if(prefix&&index>=0){
            const reply={id:result.head,parent_id:base,role:'assistant',content:answers[index],
              created_at:new Date().toISOString(),stats:answers.stats?.[index],
              num:(prefix.at(-1)?.num||prefix.length)+1,swipes:[...new Set([...existing,...result.ids])]};
            activeChat={...activeChat,head:reply.id,messages:[...prefix,reply]};
            await renderMessages(activeChat.messages);
            syncBranches();
          }else{
            // A retry can return a previously committed turn without new IDs.
            await refresh();
          }
          paintLive();
          sendStatus.textContent='Reply received.';
        }
      });
    }catch(error){
      liveTurn=null;paintLive();
      if(committed){
        throw Error('Reply was saved. Use the reply arrows if an alternative could not be selected.');
      }
      throw error;
    }finally{clearInterval(ticker);liveTurn=null;paintLive();}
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
  get('branches').onclick=()=>{
    get('toolsMenu').hidePopover();
    operate(async()=>{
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
  };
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
  const selecting=false;function selectable(){}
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
    const copyBtn=icon('copy','Copy message',null);
    copyBtn.onclick=async()=>{
      try{await navigator.clipboard.writeText(m.content);}
      catch{
        const ta=document.createElement('textarea');
        ta.value=m.content;ta.style.position='fixed';ta.style.opacity='0';
        document.body.append(ta);ta.select();document.execCommand('copy');ta.remove();
      }
      sendStatus.textContent='Copied';
      setTimeout(()=>{if(sendStatus.textContent==='Copied')sendStatus.textContent=''},1500);
    };
    tools.append(
      icon('edit','Edit message',()=>revise(m,header,more,tools)),
      copyBtn,
      icon('branch','Create branch',async()=>{
        await store.history(chatId,'edit',{target:m.id,text:m.content,key:store.newId(),head:activeChat.head});await refresh();
      }),
      icon('trash','Delete message',async()=>{
        const idx=activeChat.messages.findIndex(x=>x.id===m.id);
        const ids=idx>=0?activeChat.messages.slice(idx).map(x=>x.id):[m.id];
        const below=ids.length-1;
        const msg=below>0
          ? 'This message and all '+below+' message'+(below===1?'':'s')+' below it will be permanently deleted.'
          : 'This message will be permanently removed from this conversation.';
        if(!await RT.ask('Delete message?',msg,'Delete'))return;
        await store.history(chatId,'remove',{ids,head:activeChat.head});await refresh();
      })
    );
    if(m.role==='user'&&m.id===activeChat.head){
      const gen=button('',async()=>{
        await generateReply(m.id);
      });
      gen.title='Generate reply';gen.setAttribute('aria-label','Generate reply');
      gen.innerHTML='<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12,3A9,9,0,0,0,6,5.32V3A1,1,0,0,0,4,3V8a1,1,0,0,0,.92,1H10a1,1,0,0,0,0-2H7.11A7,7,0,0,1,19,12a1,1,0,0,0,2,0A9,9,0,0,0,12,3Z"/><path d="M19.08,15H14a1,1,0,0,0,0,2h2.89A7,7,0,0,1,5,12a1,1,0,0,0-2,0,9,9,0,0,0,15,6.68V21a1,1,0,0,0,2,0V16A1,1,0,0,0,19.08,15Z"/></svg>';
      bar.append(gen);
    }
    if(m.role==='assistant'&&m.id===activeChat.head){
      const ids=m.swipes?.includes(m.id)?m.swipes:[m.id],index=ids.indexOf(m.id);
      const group=document.createElement('span');group.className='rt-swipes';
      const count=document.createElement('span');count.textContent=(index+1)+'/'+ids.length;
      const arrow=(direction,label)=>{
        const b=button(direction<0?'‹':'›',async()=>{
          const next=ids[index+direction];
          if(next)return select(next);
          await generateReply(m.parent_id||m.id);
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
    const version=++renderVersion;
    get('older').hidden=!history[0]?.parent_id;
    const displayed=await ChatTools.transform(history,'display').catch(()=>history.map(m=>m.content));
    if(version!==renderVersion)return;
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
      }else {
        // Use actual paragraph and line-break nodes, not whitespace-only formatting;
        // browser page translation can normalize whitespace inside a single text node.
        body.innerHTML=escaped.replace(/\r\n?/g,'\n').split(/\n[\t ]*\n/).map(paragraph=>
          '<p class="rt-chat-paragraph">'+paragraph
            .replace(/`([^`]+)`/g,'<code>$1</code>')
            .replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>')
            .replace(/\*([^*]+)\*/g,'<em>$1</em>')
            .replace(/(«[^»]+»|"[^"]+")/g,'<span class="chat-dialogue">$1</span>')
            .replace(/\n/g,'<br>')+'</p>'
        ).join('');
      }
      // Replace macros after formatting/sanitizing: names are plain text, never HTML.
      const walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT,{
        acceptNode:node=>node.parentElement?.closest('style,script')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT
      });
      while(walker.nextNode())walker.currentNode.nodeValue=personaText(walker.currentNode.nodeValue);
      const face=document.createElement('div'); face.className='portrait';
      portrait(face,author.textContent,user ? message.persona_avatar : characterAvatar);
      const side=document.createElement('div');side.className='turn-side';side.append(face);
      const identity=document.createElement('div');identity.className='turn-identity';
      const metrics=document.createElement('div');metrics.className='turn-metrics';
      identity.append(author,metrics);
      const badge=(value,title)=>{const chip=document.createElement('span');chip.title=title;chip.textContent=value;metrics.append(chip)};
      badge('#'+(message.num||i+1),'Message number');
      const stats=message.stats;
      if(!user){
        badge((stats?.tokens||'≈'+Math.ceil(message.content.length/3))+' tok','Response tokens');
        if(stats?.ms!=null)badge((stats.ms/1000).toFixed(1)+' s','Generation time');
      }
      const copy=document.createElement('div');copy.className='turn-copy';
      const header=document.createElement('div');header.className='turn-head';header.append(side,identity);
      const controls=actions(message,header);
      copy.append(header);
      if(!user&&stats?.note&&RosethornProxy.reasoningVisible()){
        const details=document.createElement('details'),label=document.createElement('summary');
        details.className='turn-note';label.textContent='Reasoning';details.append(label,document.createTextNode(stats.note));copy.append(details);
      }
      copy.append(body,controls);
      row.append(copy);selectable(row,message);
      fragment.append(row);
    }
    chatState.hidden = fragment.childElementCount > 0;
    loadStatus.textContent = 'Send a message to begin.';
    messages.replaceChildren(fragment);
    paintLive(true);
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
      syncBack(chat);
      await ChatTools.sync();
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
      syncBranches();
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

  const isTouchDevice = () =>
    window.matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  draft.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
    if (isTouchDevice() || event.shiftKey) return;
    event.preventDefault();
    if (!send.disabled) composer.requestSubmit();
  });

  composer.addEventListener('submit', async event => {
    event.preventDefault();
    const content = draft.value.trim();
    if (!activeChat || !content || submitting || selecting || editingMessage) return;
    if (pending?.content !== content) pending = {content,id:store.newId(),baseHead:activeChat.head};
    const request=pending;
    const retry=Boolean(request.attempted);
    request.attempted=true;
    submitting=true;send.disabled=true;draft.readOnly=true;
    draft.value='';
    liveTurn={user:{role:'user',label:'Sending…',content}};
    paintLive(true);
    sendStatus.textContent='Sending message…';
    let saved=false;
    try {
      // Save the player turn first, with its stable idempotency key.
      const result=await store.history(chatId,'turn',{head:request.baseHead,key:request.id,text:content,answers:[]});
      if(!result?.head)throw Error('Could not confirm message delivery.');
      saved=true;pending=null;
      liveTurn=null;
      if(retry){
        await refresh();
        const head=activeChat.messages.at(-1);
        // A lost network response may mean the original request succeeded.
        // Never resend or generate from a different branch on an ambiguous retry.
        if(head?.id!==result.head||head.role!=='user'||head.parent_id!==request.baseHead||head.content!==content){
          sendStatus.textContent='Conversation updated. Check the latest messages.';
          return;
        }
      }else{
        const previous=activeChat.messages.at(-1);
        const user={id:result.head,parent_id:request.baseHead,role:'user',content,
          created_at:new Date().toISOString(),persona_name:activeChat.persona_name||personaName||'User',
          persona_avatar:activeChat.persona_avatar||(isAccount(activeChat)?accountAvatar:''),
          num:(previous?.num||activeChat.messages.length)+1};
        activeChat={...activeChat,head:user.id,messages:[...activeChat.messages,user]};
        await renderMessages(activeChat.messages);
        syncBranches();
      }
      sendStatus.textContent='Message sent. Checking the provider…';
      if(await providerEnabled()){
        await generateReply(activeChat.head,true);
      }else{
        sendStatus.textContent='Message sent. Connect a provider to generate a reply.';
      }
    } catch (error) {
      liveTurn=null;paintLive();
      const reason=error.proxyMessage||error.message||'Check the connection and try again.';
      if(saved){
        sendStatus.textContent='Message saved. '+reason+' Use Generate reply to retry if needed.';
      }else{
        draft.value=content;
        sendStatus.textContent='Message delivery was not confirmed. '+reason+' Retry sending the same message.';
      }
    } finally {
      liveTurn=null;paintLive();
      submitting=false;
      draft.readOnly=false;
      send.disabled=!draft.value.trim();
      draft.focus({preventScroll:true});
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
        await renderMessages(activeChat.messages);
      }catch{notice.textContent='Could not switch persona. Please try again.'}
      finally{submitting=false;apply.disabled=cancel.disabled=false}
    };
  };
  function activePath(rows,head){
    if(!head)return rows;
    const index=new Map(rows.map(m=>[m.id,m])),path=[];
    for(let id=head;id;){
      const m=index.get(id);
      if(!m)throw Error('Incomplete history');
      index.delete(id);path.push(m);id=m.parent_id;
    }
    return path.reverse();
  }

  function parseHistory(raw,jsonl){
    const data=jsonl?raw.trim().split(/\r?\n/).filter(x=>x.trim()).map(x=>JSON.parse(x)):JSON.parse(raw);
    const rows=Array.isArray(data)?data:data.messages;
    if(!Array.isArray(rows))throw Error();
    const meta=rows[0];
    const header=meta && !meta.role && meta.mes==null && ('chat_metadata' in meta || 'character_name' in meta || 'head' in meta);
    const path=activePath(header?rows.slice(1):rows,data.head || (header && meta.head));
    if(!path.length||path.length>10000)throw Error();
    return path.map(m=>{
      const role=m.role ?? (m.is_system?'system':m.is_user===true?'user':m.is_user===false?'assistant':null);
      const content=m.content??m.mes;
      if(!['assistant','user','system'].includes(role)||typeof content!=='string'||!content.trim())throw Error();
      const date=Date.parse(m.created_at||m.send_date);
      const name=m.persona_name??m.name;
      return {role,content,created_at:Number.isFinite(date)?new Date(date).toISOString():undefined,
        persona_name:role==='user'&&typeof name==='string'?name.slice(0,120):undefined};
    });
  }

  const historyPopup=get('allChats'),historyStatus=get('historyStatus'),searchChats=get('historySearch');
  let sessions=[],historyBusy=false;
  const localSession=store.isLocal(chatId);
  const openSession=id=>location.assign(store.href(id,returnOrigin));
  function sessionTitle(row){return row.title?.trim()||characterName}
  async function historyTask(run){
    if(historyBusy)return;
    historyBusy=true;historyStatus.textContent='Working…';
    historyPopup.setAttribute('aria-busy','true');
    try{await run();historyStatus.textContent=''}
    catch(error){
      const message=error.name==='QuotaExceededError'?'Local storage is full.':'Could not complete this action. Please try again.';
      (historyPopup.open?historyStatus:sendStatus).textContent=message;
    }finally{historyBusy=false;historyPopup.removeAttribute('aria-busy')}
  }

  async function newSession(){
    if(!activeChat||historyBusy||!await RT.ask('New chat','Start a new chat with '+characterName+'? Your current chat will be kept.','Start chat'))return;
    historyTask(async()=>{
      const c=activeChat,local=c.settings?.localPersonaId;
      const id=localSession?store.forkLocal(chatId,null):await store.start({id:c.character_id},{
        id:local||c.persona_id,local:!!local,name:c.persona_name,avatar:c.persona_avatar,description:c.persona_description
      },c.greeting_index||0);
      openSession(id);
    });
  }

  function showSessions(){
    sessions=[];searchChats.value='';get('historyResults').replaceChildren();
    get('historyTitle').textContent='Chat history · '+characterName;
    historyPopup.showModal();searchChats.focus();
    historyTask(async()=>{
      sessions=localSession?store.localChats().filter(c=>c.id===chatId||(
        activeChat.character_id&&c.character_id===activeChat.character_id)).map(c=>({
          id:c.id,title:c.title,updated_at:c.updated_at,n:c.message_count,active_message:c.head,
          preview:(c.messages.find(m=>m.id===c.head)||c.messages.at(-1))?.content,
          bytes:new Blob(c.messages.map(m=>m.content)).size
        })).sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at)):await RT.characterChats(chatId);
      renderSessions();
    });
  }

  const historyPaths={
    edit:'M4 16 16 4a2.83 2.83 0 0 1 4 4L8 20l-5 1z M14 6l4 4',
    export:'M13 3H4v18h12v-5 M10 10h12 M18 6l4 4-4 4',
    text:'M5 3h10l4 4v14H5z M14 3v5h5 M9 12h6 M9 16h6',
    trash:'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
    count:'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2z'
  };
  function historySvg(key){
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',historyPaths[key]);svg.append(path);return svg;
  }
  async function downloadSession(row,format){
    const rows=localSession?store.localChats().find(c=>c.id===row.id).messages:await RT.exportChat(row.id);
    const title=sessionTitle(row);
    const value=format==='jsonl'?[{character_name:characterName,title,head:row.active_message},...rows].map(m=>JSON.stringify(m)).join('\n'):
      activePath(rows,row.active_message).map(m=>(m.role==='user'?m.persona_name||'User':m.role==='system'?'System':characterName)+': '+m.content).join('\n\n');
    const link=document.createElement('a');
    link.download=title.replace(/[\\/:*?"<>|]/g,'_')+'.'+format;
    link.href=URL.createObjectURL(new Blob([value],{type:format==='txt'?'text/plain;charset=utf-8':'application/x-ndjson'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  function renderSessions(){
    const results=get('historyResults'),query=searchChats.value.trim().toLowerCase();
    results.replaceChildren();
    for(const row of sessions){
      const title=sessionTitle(row);
      if(![title,row.preview].join(' ').toLowerCase().includes(query))continue;
      const card=document.createElement('article');
      if(row.id===chatId)card.setAttribute('aria-current','true');
      function node(tag,cls,value){
        const el=document.createElement(tag);el.className=cls;el.textContent=value;card.append(el);return el;
      }
      function action(key,label,fn){
        const btn=node('button','historyIcon','');
        btn.title=label;btn.setAttribute('aria-label',label);btn.append(historySvg(key));
        btn.onclick=()=>historyTask(fn);
      }
      const open=node('button','historyName',title);
      open.onclick=()=>{if(!historyBusy)row.id===chatId?historyPopup.close():openSession(row.id)};
      action('edit','Rename chat',async()=>{
        const value=prompt('Chat name (up to 100 characters)',title)?.trim();
        if(!value||value===title)return;
        if(value.length>100)return alert('Please use up to 100 characters.');
        await store.update(row.id,{title:value});row.title=value;renderSessions();
      });
      const size=row.bytes<1024?row.bytes+' B':row.bytes<1048576?(row.bytes/1024).toFixed(2)+' KB':(row.bytes/1048576).toFixed(2)+' MB';
      const when=new Date(row.updated_at).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'});
      const info=node('span','historyInfo',when+' · '+size+' · '+row.n);
      info.title='Last updated · Message text size · Messages (all branches)';
      info.append(historySvg('count'));
      action('export','Export JSONL',()=>downloadSession(row,'jsonl'));
      action('text','Download TXT',()=>downloadSession(row,'txt'));
      action('trash','Delete chat',async()=>{
        if(!await RT.ask('Delete chat','Permanently delete “'+title+'” and all its messages?','Delete'))return;
        await store.removeChat(row.id);
        sessions=sessions.filter(c=>c.id!==row.id);
        if(row.id===chatId)location.replace(sessions.length?store.href(sessions[0].id,returnOrigin):store.backHref(returnOrigin));
        else renderSessions();
      });
      node('div','historyPreview',row.preview||'No messages yet');
      results.append(card);
    }
    if(!results.childElementCount)results.textContent=query?'No matching chats.':'No chats yet.';
  }
  searchChats.oninput=renderSessions;
  get('historyClose').onclick=()=>historyPopup.close();
  get('historyNew').onclick=newSession;
  get('historyImport').onclick=()=>{if(!historyBusy)get('historyFile').click()};
  get('historyFile').onchange=event=>{
    const file=event.target.files[0];event.target.value='';
    if(!file)return;
    historyTask(async()=>{
      let items;
      try{
        if(file.size>16*1024*1024)throw Error();
        items=parseHistory(await file.text(),/\.jsonl$/i.test(file.name));
      }catch{return alert('Choose a valid JSON or JSONL chat with 1–10,000 messages, up to 16 MB.')}
      const title=file.name.replace(/\.jsonl?$/i,'').replace(/\s*-\s*\d{4}-\d\d-\d\d@.*$/,'').trim().slice(0,100)||characterName;
      openSession(localSession?store.forkLocal(chatId,title,items):await RT.importChat(chatId,title,items));
    });
  };

  get('toolsMenu').onclick=async event=>{
    const action=event.target.dataset.action;if(!action||submitting)return;
    get('toolsMenu').hidePopover();
    if(action==='new-chat')return newSession();
    if(action==='all-chats')return showSessions();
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
  document.addEventListener('visibilitychange',async()=>{
    if(document.hidden||!activeChat||localSession||submitting||selecting||document.querySelector('dialog[open],#messages textarea'))return;
    const before=activeChat;
    try{
      const [latest]=await Promise.all([store.open(chatId),ChatTools.sync()]);
      if(before!==activeChat||submitting||selecting||document.querySelector('dialog[open],#messages textarea'))return;
      if(latest.updated_at===before.updated_at&&latest.head===before.head){
        await renderMessages(before.messages);return;
      }
      activeChat=latest;personaName=latest.persona_name||'You';
      portrait(get('personaPick'),personaName,latest.persona_avatar||(isAccount(latest)?accountAvatar:''));
      syncMemory();await renderMessages(latest.messages);syncBranches();
    }catch{sendStatus.textContent='Could not refresh chat. Reload to retry.'}
  });
  retryLoad.addEventListener('click', load);
  load();
})();
