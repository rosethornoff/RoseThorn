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
  const formatRow=document.createElement('div');formatRow.className='rt-mobile-format';formatRow.setAttribute('aria-label','Message formatting');
  for(const [mark,label] of [['"','Quotation marks'],['*','Asterisks']]){const button=document.createElement('button');button.type='button';button.textContent=mark+mark;button.setAttribute('aria-label',label);button.addEventListener('pointerdown',e=>e.preventDefault());button.addEventListener('click',()=>{if(draft.disabled||draft.readOnly)return;const start=draft.selectionStart,end=draft.selectionEnd,selected=draft.value.slice(start,end);draft.focus();draft.setRangeText(mark+selected+mark,start,end,'end');draft.setSelectionRange(start+1,end+1);draft.dispatchEvent(new Event('input',{bubbles:true}));});formatRow.append(button);}composer.append(formatRow);
  const providerAlert=(message,level='warning')=>window.dispatchEvent(new CustomEvent('rt-provider-notice',{detail:{level,message}}));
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
  let activeChat, characterAvatar, plugins;
  // Downsample large portraits once, keeping the original for animated images and small sources.
  function smoothPersona(img) {
    const src=img.getAttribute('src')||'';
    if(/^(?:data:image\/(?:gif|apng)|blob:)|\.(?:gif|apng)(?:[?#]|$)/i.test(src))return;
    if(/^data:image\/(?:webp|png);base64,/i.test(src)){
      const start=src.indexOf(',')+1;
      const header=atob(src.slice(start,start+512));
      if(header.includes('acTL')||header.includes('ANIM'))return;
    }
    const scale=Math.max(2,window.devicePixelRatio||1);
    const w=Math.ceil(img.clientWidth*scale),h=Math.ceil(img.clientHeight*scale);
    const ratio=Math.max(w/img.naturalWidth,h/img.naturalHeight);
    if(!w||!h||ratio>=1)return;
    const canvas=document.createElement('canvas');
    canvas.width=Math.ceil(img.naturalWidth*ratio);canvas.height=Math.ceil(img.naturalHeight*ratio);
    if(canvas.width>2048||canvas.height>2048)return;
    const ctx=canvas.getContext('2d');
    if(!ctx)return;
    ctx.imageSmoothingEnabled=true;
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    canvas.setAttribute('aria-hidden','true');
    canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:cover;image-rendering:auto;pointer-events:none';
    img.replaceWith(canvas);
  }
  function portrait(node, name, url) {
    node.replaceChildren();const letter=document.createElement('span');letter.textContent=(name||'?').slice(0,1);node.append(letter);
    if(url) {
      const img=document.createElement('img'); img.alt=''; img.src=url;
      img.onload=()=>{letter.hidden=true;if(node.id==='personaPick')smoothPersona(img)};img.onerror=()=>img.remove(); node.append(img);
    }
  }
  let submitting = false;
  let pending,replyRetry,liveTurn;
  let generation=null,spinnerAnimation=null;
  const sendGlyph=send.firstElementChild;
  const spinner=document.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [key,value] of Object.entries({width:'20',height:'20',viewBox:'0 0 16 16',fill:'currentColor','aria-hidden':'true'}))spinner.setAttribute(key,value);
  const spinnerPath=document.createElementNS(spinner.namespaceURI,'path');
  spinnerPath.setAttribute('d',"M7.706 0.290 C 7.484 0.362,7.356 0.490,7.294 0.699 C 7.259 0.816,7.253 1.088,7.253 2.508 C 7.253 4.389,7.251 4.365,7.443 4.557 C 7.700 4.813,8.300 4.813,8.557 4.557 C 8.749 4.365,8.747 4.389,8.747 2.508 C 8.747 0.688,8.744 0.656,8.596 0.480 C 8.472 0.333,8.339 0.284,8.040 0.276 C 7.893 0.272,7.743 0.278,7.706 0.290 M2.753 2.266 C 2.595 2.338,2.362 2.566,2.281 2.728 C 2.197 2.897,2.193 3.085,2.269 3.253 C 2.343 3.418,4.667 5.750,4.850 5.843 C 5.109 5.976,5.375 5.911,5.643 5.649 C 5.907 5.391,5.977 5.111,5.843 4.850 C 5.750 4.667,3.418 2.343,3.253 2.269 C 3.101 2.200,2.901 2.199,2.753 2.266 M12.853 2.282 C 12.730 2.339,12.520 2.536,11.518 3.541 C 10.597 4.464,10.316 4.762,10.271 4.860 C 10.195 5.025,10.196 5.216,10.272 5.378 C 10.342 5.528,10.572 5.764,10.727 5.845 C 10.884 5.927,11.117 5.926,11.280 5.843 C 11.447 5.757,13.757 3.447,13.843 3.280 C 13.926 3.118,13.927 2.884,13.846 2.729 C 13.764 2.572,13.552 2.364,13.392 2.283 C 13.213 2.192,13.048 2.192,12.853 2.282 M0.699 7.292 C 0.404 7.385,0.258 7.620,0.258 7.999 C 0.259 8.386,0.403 8.618,0.698 8.706 C 0.816 8.741,1.079 8.747,2.508 8.747 C 3.997 8.747,4.196 8.742,4.318 8.702 C 4.498 8.644,4.644 8.498,4.702 8.318 C 4.788 8.053,4.745 7.677,4.608 7.491 C 4.578 7.451,4.492 7.384,4.417 7.343 L 4.280 7.267 2.547 7.261 C 1.152 7.257,0.791 7.263,0.699 7.292 M11.745 7.278 C 11.622 7.308,11.452 7.411,11.392 7.492 C 11.255 7.677,11.212 8.053,11.298 8.318 C 11.356 8.498,11.502 8.644,11.682 8.702 C 11.804 8.742,12.003 8.747,13.492 8.747 C 14.921 8.747,15.184 8.741,15.302 8.706 C 15.597 8.618,15.741 8.386,15.742 7.999 C 15.742 7.614,15.595 7.383,15.290 7.291 C 15.187 7.260,14.864 7.254,13.496 7.256 C 12.578 7.258,11.790 7.268,11.745 7.278 M4.853 10.282 C 4.730 10.339,4.520 10.536,3.518 11.541 C 2.597 12.464,2.316 12.762,2.271 12.860 C 2.195 13.025,2.196 13.216,2.272 13.378 C 2.342 13.528,2.572 13.764,2.727 13.845 C 2.884 13.927,3.117 13.926,3.280 13.843 C 3.447 13.757,5.757 11.447,5.843 11.280 C 5.926 11.118,5.927 10.884,5.846 10.729 C 5.764 10.572,5.552 10.364,5.392 10.283 C 5.213 10.192,5.048 10.192,4.853 10.282 M10.753 10.266 C 10.595 10.338,10.362 10.566,10.281 10.728 C 10.197 10.897,10.193 11.085,10.269 11.253 C 10.343 11.418,12.667 13.750,12.850 13.843 C 13.109 13.976,13.375 13.911,13.643 13.649 C 13.907 13.391,13.977 13.111,13.843 12.850 C 13.750 12.667,11.418 10.343,11.253 10.269 C 11.101 10.200,10.901 10.199,10.753 10.266 M7.745 11.277 C 7.620 11.309,7.451 11.412,7.392 11.492 C 7.254 11.678,7.253 11.691,7.253 13.489 C 7.253 14.921,7.259 15.184,7.294 15.302 C 7.382 15.597,7.615 15.741,8.000 15.741 C 8.385 15.741,8.618 15.597,8.706 15.302 C 8.768 15.090,8.767 11.875,8.704 11.690 C 8.644 11.514,8.575 11.430,8.420 11.346 C 8.310 11.286,8.246 11.271,8.057 11.264 C 7.930 11.259,7.790 11.265,7.745 11.277");
  spinnerPath.setAttribute('fill-rule','evenodd');spinner.append(spinnerPath);spinner.style.transformOrigin='center';
  const stopped=()=>new DOMException('Generation stopped.','AbortError');
  function startGeneration(controller){
    generation=controller;
    send.type='button';send.disabled=false;send.title='Stop generation';send.setAttribute('aria-label','Stop generation');
    send.replaceChildren(spinner);
    if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches&&spinner.animate)
      spinnerAnimation=spinner.animate([{transform:'rotate(0deg)'},{transform:'rotate(360deg)'}],{duration:900,iterations:Infinity});
  }
  function finishGeneration(controller){
    if(generation!==controller)return;
    generation=null;spinnerAnimation?.cancel();spinnerAnimation=null;
    send.replaceChildren(sendGlyph);send.type='submit';send.title='Send';send.setAttribute('aria-label','Send');
    send.disabled=submitting||!draft.value.trim();
  }
  send.addEventListener('click',event=>{
    if(!generation)return;
    event.preventDefault();
    send.disabled=true;generation.abort(stopped());
  });
  let renderVersion=0;

  function reasoningBlock(text='',thinking=false){
    const details=document.createElement('details'),summary=document.createElement('summary'),label=document.createElement('span'),content=document.createElement('div');
    details.className='rt-reasoning';summary.className='rt-reasoning-summary';label.textContent=thinking?'Thinking…':'Thought for some time';
    content.className='rt-reasoning-content';content.innerHTML=RT.messageMarkdown(text,{dialogue:false});
    summary.append(label);details.append(summary,content);
    return {details,label,content};
  }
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
    messages.classList.toggle('rt-generating-turn',items.length>0);
    const replaced=liveTurn?.bot?.replaceId;
    for(const row of messages.children)if(row.dataset.messageId)
      row.classList.toggle('rt-swipe-replaced',row.dataset.messageId===replaced);
    const rows=items.map(item=>item.row||liveRow(item));
    for(const row of messages.querySelectorAll('.rt-live-message'))if(!rows.includes(row))row.remove();
    for(const item of items){
      item.labelNode.textContent=item.label;
      const showNote=!!item.note&&window.RosethornProxy.reasoningVisible();
      item.labelNode.hidden=showNote;
      if(showNote){
        if(!item.reasoning){item.reasoning=reasoningBlock('',item.thinking);item.bodyNode.before(item.reasoning.details);}
        item.reasoning.label.textContent=item.thinking?'Thinking…':'Thought for some time';
        item.reasoning.content.textContent=item.note;
      }else if(item.reasoning){item.reasoning.details.remove();item.reasoning=null;}
      item.bodyNode.hidden=!!item.thinking&&!item.content;
      const raw=personaText(RT.visibleMessage(item.content));
      if(item.raw!==raw){item.bodyNode.textContent=raw;item.raw=raw}
      if(item.row.parentNode!==messages){
        const anchor=item.replaceId&&[...messages.children].find(r=>r.dataset.messageId===item.replaceId);
        messages.insertBefore(item.row,anchor||null);
      }
    }
    chatState.hidden=messages.childElementCount>0;
    if(forceScroll||nearBottom)conversation.scrollTop=conversation.scrollHeight;
    syncRegenerationMenu();
  }

  function syncMemory(){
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
    }catch(error){providerAlert(error.message||'Could not load provider settings.','error');throw error;}
    finally{clearTimeout(timer);}
  }

  async function generateReply(target,knownEnabled,replace=false){
    const origin=activeChat.messages.find(m=>m.id===target);
    if(!origin)throw Error('Message unavailable. Reload the conversation.');
    if(replace&&(origin.role!=='assistant'||origin.id!==activeChat.head||!origin.parent_id))throw Error('Only the last generated reply can be regenerated.');
    if(origin.role==='assistant'&&!origin.parent_id)throw Error('Only author-written openings are available.');
    const base=origin.role==='user'?origin.id:origin.parent_id;
    const at=activeChat.messages.findIndex(m=>m.id===base);
    const prefix=base==null?[]:at>=0?activeChat.messages.slice(0,at+1):null;
    const previous=activeChat.messages.find(m=>m.role==='assistant'&&m.parent_id===base);
    const existing=previous?.swipes|| (previous?[previous.id]:[]);
    const attempt=replyRetry?.target===target&&replyRetry.head===activeChat.head&&replyRetry.replace===replace
      ? replyRetry : {id:store.newId(),target,head:activeChat.head,replace};
    replyRetry=attempt;
    let committed=false;
    const controller=new AbortController(),signal=controller.signal;
    startGeneration(controller);
    const cancelled=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason||stopped()),{once:true}));
    liveTurn={bot:{role:'assistant',content:'Waiting for the provider…',label:replace?'Regenerating reply…':previous?'Generating alternative…':'Generating reply',replaceId:previous?.id}};
    paintLive(true);
    const started=Date.now();
    const updateStatus=()=>{sendStatus.textContent='Generating reply… '+Math.floor((Date.now()-started)/1000)+'s'};
    updateStatus();const ticker=setInterval(updateStatus,1000);
    try{
      if(!(knownEnabled??await Promise.race([providerEnabled(),cancelled]))){providerAlert('Connect and save a proxy first.');throw Error('Connect and save a proxy first.');}
      if(signal.aborted)throw signal.reason||stopped();
      await Promise.race([store.generate(activeChat,attempt,target,{
        enabled:true,signal,replace,
        onCommit(){
          finishGeneration(controller);clearInterval(ticker);
          sendStatus.textContent='Saving reply…';
        },
        onChunk(text,note='',thinking=false){
          if(signal.aborted||generation!==controller||!liveTurn?.bot)return;
          liveTurn.bot.content=text;liveTurn.bot.note=note;liveTurn.bot.thinking=thinking;
          paintLive();
        },
        async onSaved(result,answers){
          committed=true;replyRetry=null;clearInterval(ticker);
          liveTurn=null;
          if(result.replaced){
            const changed=activeChat.messages.find(m=>m.id===target);
            if(changed){
              changed.content=result.content;
              changed.stats={...(result.stats||{}),rt_context_revision:result.revision};
              activeChat.summary_text=result.memory??'';
              pending=null;
              await renderMessages(activeChat.messages);
            }else await refresh();
            paintLive();
            sendStatus.textContent='Reply regenerated.';
            plugins?.saved(activeChat.messages.find(m=>m.id===target));
            return;
          }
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
          if(index>=0)plugins?.saved(activeChat.messages.find(m=>m.id===result.head));
        }
      }),cancelled]);
    }catch(error){
      liveTurn=null;paintLive();
      if(signal.aborted){replyRetry=null;throw signal.reason||stopped();}
      if(committed){
        throw Error(replace?'Reply was saved. Reload to refresh the conversation.':'Reply was saved. Use the reply arrows if an alternative could not be selected.');
      }
      throw error;
    }finally{clearInterval(ticker);finishGeneration(controller);liveTurn=null;paintLive();}
  }
  ChatTools.attach(()=>activeChat,async text=>{
    const current=activeChat;
    await store.history(chatId,'memory',{head:current.head,text});
    current.summary_text=text;syncMemory();
  },()=>renderMessages(activeChat.messages));
  async function operate(fn){
    if(submitting||generation||liveTurn)return;
    submitting=true;draft.readOnly=true;send.disabled=true;sendStatus.textContent='Working…';
    try{await fn();sendStatus.textContent='';pending=null}
    catch(e){sendStatus.textContent=e.message||'Could not update chat. Reload and retry.'}
    finally{submitting=false;draft.readOnly=false;send.disabled=!draft.value.trim();syncRegenerationMenu()}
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
          const label=(row.id===activeChat.head?'✓ ':'')+new Date(row.created_at).toLocaleString()+' · '+row.role+' — '+RT.visibleMessage(row.preview);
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
        let result;
        try{
          result=await store.history(chatId,'revise',{head:activeChat.head,target:m.id,original:m.content,text:input.value});
        }catch{
          sendStatus.textContent='Could not save. Check the connection or reload if the message changed.';
          save.disabled=cancel.disabled=input.readOnly=false;return;
        }
        m.content=input.value;
        if(m.stats){delete m.stats.tokens;delete m.stats.note;}
        // A failed previous generation must not reuse a reply precomputed from old text.
        replyRetry=null;pending=null;
        activeChat.summary_text=result.memory??'';
        if(result.revision){
          const at=activeChat.messages.findIndex(row=>row.id===m.id);
          for(const row of activeChat.messages.slice(at<0?activeChat.messages.length:at))
            row.stats={...row.stats,rt_context_revision:result.revision};
        }
        const top=conversation.scrollTop;
        try{
          // The save returned the authoritative revision and memory. Keep all loaded
          // earlier messages visible, including history beyond the first page.
          if(result.revision)await renderMessages(activeChat.messages);
          else await refresh();
          conversation.scrollTop=top;
        }catch{
          providerAlert('Message saved. Reload to refresh the conversation.','info');
        }finally{close()}
      };
    });
  }

  function actions(m,header){
    const tools=document.createElement('span');tools.className='turn-tools';
    const more=icon('more','Message actions',null);more.setAttribute('aria-expanded','false');
    more.onclick=()=>{tools.hidden=!tools.hidden;more.setAttribute('aria-expanded',String(!tools.hidden))};
    tools.hidden=true;header.append(tools,more);
    const copyBtn=icon('copy','Copy message',null);
    copyBtn.onclick=async()=>{
      try{await navigator.clipboard.writeText(RT.visibleMessage(m.content));}
      catch{
        const ta=document.createElement('textarea');
        ta.value=m.content;ta.style.position='fixed';ta.style.opacity='0';
        document.body.append(ta);ta.select();document.execCommand('copy');ta.remove();
      }
      sendStatus.textContent='Copied';
      setTimeout(()=>{if(sendStatus.textContent==='Copied')sendStatus.textContent=''},1500);
    };
    tools.append(
      icon('edit','Edit message',()=>revise(activeChat.messages.find(x=>x.id===m.id)||m,header,more,tools)),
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
    return replyActions(m);
  }
  function replyActions(m){
    const bar=document.createElement('div');bar.className='rt-turn-actions';
    if(m.role==='user'&&m.id===activeChat.head){
      const gen=button('Generate reply',async()=>{
        await generateReply(m.id);
      });
      gen.title='Generate reply';gen.setAttribute('aria-label','Generate reply');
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
          if(m.parent_id)await generateReply(m.id);
        });
        b.title=label;b.setAttribute('aria-label',label);return b;
      };
      const opening=!m.parent_id;
      if(index>0)group.append(arrow(-1,opening?'Previous opening':'Previous reply'));
      if(ids.length>1||!opening)group.append(count);
      if(index+1<ids.length||!opening)group.append(arrow(1,index+1<ids.length?(opening?'Next opening':'Next reply'):'Generate another reply'));
      if(group.childElementCount)bar.append(group);

    }
    return bar;
  }
  document.addEventListener('chat-display-change',()=>{if(activeChat&&!editingMessage)renderMessages(activeChat.messages)});
  async function renderMessages(history,refreshPlugins=false) {
    const version=++renderVersion;
    const nearBottom=conversation.scrollHeight-conversation.scrollTop-conversation.clientHeight<140;
    get('older').hidden=!history[0]?.parent_id;
    const displayHistory=history.map(m=>({...m,content:RT.visibleMessage(m.content)}));
    const displayed=await ChatTools.transform(displayHistory,'display').catch(()=>displayHistory.map(m=>m.content));
    if(version!==renderVersion)return;
    const oldRows=new Map([...messages.children].filter(row=>row.dataset.messageId).map(row=>[row.dataset.messageId,row]));
    const rows=[];
    let pluginRefresh=refreshPlugins;
    for (const [i,message] of history.entries()) {
      const transformed=displayed[i]??displayHistory[i].content;
      if(typeof transformed!=='string'||(!transformed.trim()&&!message.content?.trim()))continue;
      const content=RT.visibleMessage(transformed);
      const user = message.role === 'user';
      const navKey=JSON.stringify([message.id===activeChat.head,message.swipes||[],message.parent_id]);
      const name=user?(message.persona_name||'User'):characterName;
      const faceUrl=user?message.persona_avatar:characterAvatar;
      const originalTokenEstimate=RT.estimateCharacterTokens(message.content);
      const signature=[content,originalTokenEstimate,transformed!==displayHistory[i].content,personaText(content),name,faceUrl,user,message.num||i+1,JSON.stringify([message.stats?.tokens,message.stats?.ms,message.stats?.note]),RosethornProxy.reasoningVisible()];
      const prior=oldRows.get(String(message.id));
      const revision=message.stats?.rt_context_revision??null;
      if(prior&&prior.rtSignature?.every((value,n)=>value===signature[n])){
        if(prior.rtContextRevision!==revision){pluginRefresh=true;prior.rtContextRevision=revision;}
        if(prior.rtNavKey!==navKey){
          prior.querySelector('.rt-turn-actions').replaceWith(replyActions(message));
          prior.rtNavKey=navKey;
        }
        rows.push(prior);continue;
      }
      pluginRefresh=true;
      const row = document.createElement('li');
      row.dataset.messageId=message.id;
      row.rtSignature=signature;row.rtNavKey=navKey;row.rtContextRevision=revision;
      row.className = user ? 'message user' : 'message';
      const author = document.createElement('strong');
      author.className = 'message-meta';
      author.textContent = user ? (message.persona_name || 'User') : characterName;
      const body = document.createElement('div');
      body.className = 'message-body';
      if(!user||transformed!==displayHistory[i].content){
        if(!user&&plugins?.renderMessage)plugins.renderMessage(body,content);
        else body.innerHTML=RT.messageRich(content,{dialogue:true});
        for(const img of body.querySelectorAll('img'))img.referrerPolicy='no-referrer';
      }else body.innerHTML=RT.messageMarkdown(content,{dialogue:true});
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
      const exact=!user&&Number.isSafeInteger(stats?.tokens)&&stats.tokens>=0;
      badge((exact?stats.tokens:'≈'+originalTokenEstimate)+' tok',exact?'Output tokens reported by the provider (may include reasoning tokens)':'Estimated tokens from original message; the tokenizer varies by model');
      if(!user&&stats?.ms!=null)badge((stats.ms/1000).toFixed(1)+' s','Generation time');
      const copy=document.createElement('div');copy.className='turn-copy';
      const header=document.createElement('div');header.className='turn-head';header.append(side,identity);
      const controls=actions(message,header);
      copy.append(header);
      if(!user&&stats?.note&&RosethornProxy.reasoningVisible()){
        copy.append(reasoningBlock(stats.note).details);
      }
      copy.append(body,controls);
      row.append(copy);selectable(row,message);
      rows.push(row);
    }
    const keep=new Set(rows);
    if([...oldRows.values()].some(row=>!keep.has(row)))pluginRefresh=true;
    if(pluginRefresh)plugins?.reset();
    for(const row of oldRows.values())if(!keep.has(row))row.remove();
    // Keep existing text nodes attached. Browser translators modify them in place.
    let cursor=messages.firstElementChild;
    for(const row of rows){
      while(cursor?.classList.contains('rt-live-message'))cursor=cursor.nextElementSibling;
      if(row===cursor)cursor=cursor.nextElementSibling;
      else messages.insertBefore(row,cursor);
    }
    if(pluginRefresh&&plugins){
      const byId=new Map(history.map(m=>[String(m.id),m]));
      for(const row of rows){
        const body=row.querySelector('.message-body'),tools=row.querySelector('.turn-tools');
        row.querySelector('.rt-plugin-results')?.remove();
        tools.querySelectorAll('.rt-plugin-action').forEach(n=>n.remove());
        body.hidden=false;
        const before=new Set(tools.children);
        plugins.mount(byId.get(row.dataset.messageId),body,tools);
        for(const child of tools.children)if(!before.has(child))child.classList.add('rt-plugin-action');
      }
    }
    chatState.hidden = rows.length > 0;
    if(loadStatus.textContent!=='Send a message to begin.'&&!rows.length)loadStatus.textContent='Send a message to begin.';
    paintLive(nearBottom);
    if(!oldRows.size||nearBottom)conversation.scrollTop=conversation.scrollHeight;
  }

  async function load() {
    retryLoad.hidden = true;
    signIn.hidden = true;
    loadStatus.textContent = chatId ? 'Loading conversation…' : 'Choose a conversation from My Chats.';
    if (!chatId) return;

    try {
      const [chat]=await Promise.all([store.open(chatId),account]);
      activeChat=chat;
      plugins??=window.createChatPlugins?.({chatId,context:(target)=>store.context(activeChat,target),refresh:()=>renderMessages(activeChat.messages||[],true),alertError:providerAlert,expand:s=>personaText(s).replace(/\{\{char\}\}/gi,()=>characterName)});
      syncBack(chat);
      await Promise.all([ChatTools.sync(),plugins?.ready]);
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
      updatePersonaPortrait(personaName,chat.persona_avatar || chat.persona?.avatar || (isAccount(chat) ? accountAvatar : ''));
      composer.hidden = false;resizeDraft();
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

  function resizeDraft(){
    if(composer.hidden)return;
    const atBottom=conversation.scrollHeight-conversation.scrollTop-conversation.clientHeight<140;
    const cap=Math.max(80,Math.min(300,Math.round((window.visualViewport?.height||innerHeight)*.42)));
    const style=getComputedStyle(draft);
    const border=parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth);
    const base=(parseFloat(style.lineHeight)||24)*draft.rows+parseFloat(style.paddingTop)+parseFloat(style.paddingBottom)+border;
    composer.style.setProperty('--rt-composer-base',Math.min(base,cap)+'px');
    draft.style.height='auto';
    const needed=draft.scrollHeight+border;
    draft.style.height=Math.min(needed,cap)+'px';
    draft.style.overflowY=needed>cap?'auto':'hidden';
    placeToolsMenu();
    if(atBottom)conversation.scrollTop=conversation.scrollHeight;
  }
  function placeToolsMenu(){
    const menu=get('toolsMenu'),button=get('toolsButton');
    if(!menu.matches(':popover-open'))return;
    const gap=10;
    const viewport=window.visualViewport;
    const viewTop=viewport?.offsetTop??0;
    const viewLeft=viewport?.offsetLeft??0;
    const viewRight=viewLeft+(viewport?.width??innerWidth);
    const viewBottom=viewTop+(viewport?.height??innerHeight);
    const r=button.getBoundingClientRect();
    // Anchor above the entire composer, not the shorter menu button.
    const bottom=Math.min(composer.getBoundingClientRect().top-gap,viewBottom-gap);
    menu.style.bottom=(innerHeight-bottom)+'px';
    menu.style.maxHeight=Math.max(0,bottom-viewTop-gap)+'px';
    menu.style.maxWidth=Math.max(0,viewRight-viewLeft-gap*2)+'px';
    const width=menu.getBoundingClientRect().width;
    menu.style.left=Math.max(viewLeft+gap,Math.min(r.left,viewRight-gap-width))+'px';
  }
  function regenerationTarget(){
    if(!activeChat||submitting||selecting||editingMessage||generation||liveTurn)return null;
    const message=activeChat.messages.find(m=>m.id===activeChat.head);
    return message?.role==='assistant'&&message.parent_id?message:null;
  }
  function syncRegenerationMenu(){
    get('menuRegenerate').hidden=!regenerationTarget();
  }
  get('toolsMenu').addEventListener('beforetoggle',event=>{
    if(event.newState==='open')syncRegenerationMenu();
  });
  get('toolsMenu').addEventListener('toggle',()=>{
    syncRegenerationMenu();
    placeToolsMenu();
  });
  window.addEventListener('resize',resizeDraft);
  window.visualViewport?.addEventListener('resize',resizeDraft);
  window.visualViewport?.addEventListener('scroll',placeToolsMenu);
  if(typeof ResizeObserver==='function')new ResizeObserver(placeToolsMenu).observe(composer);
  draft.addEventListener('input', () => {resizeDraft();if(!generation)send.disabled = submitting || !draft.value.trim(); });

  const isTouchDevice = () =>
    window.matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  draft.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
    if (isTouchDevice() || event.shiftKey) return;
    event.preventDefault();
    if (!generation&&!send.disabled) composer.requestSubmit();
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
    draft.value='';resizeDraft();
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
        providerAlert('Message sent. Connect a provider to generate a reply.');
      }
    } catch (error) {
      liveTurn=null;paintLive();
      if(error.name==='AbortError'&&error.message==='Generation stopped.'){sendStatus.textContent=error.message;return;}
      const reason=error.proxyMessage||error.message||'Check the connection and try again.';
      if(saved){
        sendStatus.textContent='Message saved. '+reason+' Use Generate reply to retry if needed.';
      }else{
        draft.value=content;resizeDraft();
        sendStatus.textContent='Message delivery was not confirmed. '+reason+' Retry sending the same message.';
      }
    } finally {
      liveTurn=null;paintLive();
      submitting=false;
      draft.readOnly=false;
      send.disabled=!draft.value.trim();syncRegenerationMenu();
      draft.focus({preventScroll:true});
    }
  });

  function isAccount(chat) {
    return !chat.persona_id && !chat.settings?.localPersonaId &&
      (!chat.persona_name || chat.persona_name === 'User');
  }

  function currentPersona(chat, people) {
    if (chat.persona_id) return people.find(p=>p.id===chat.persona_id && !p.local);
    const key=chat.settings?.localPersonaId;
    if (key) return people.find(p=>p.local && p.id===key);
    if (isAccount(chat)) return null;
    const matches=people.filter(p=>p.name===chat.persona_name);
    return matches.find(p=>(p.avatar||'')===(chat.persona_avatar||'') &&
      (p.desc||'')===(chat.persona_description||'')) || (matches.length===1 ? matches[0] : null);
  }

  function updatePersonaPortrait(name,url){
    for(const id of ['personaPick','menuPersonaAvatar']){
      const node=get(id),key=[name,url||''];
      if(node.rtPortrait?.[0]===key[0]&&node.rtPortrait?.[1]===key[1])continue;
      node.rtPortrait=key;portrait(node,name,url);
    }
    get('menuPersona').title=name||'Choose persona';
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
    const manage=dialog.querySelector('a[href="my_personas.html"]');
    if(manage)manage.textContent=people.length?'Manage personas':'＋ Create persona';
    if(!people.length){list.textContent='No personas yet. Create your own persona to use in chats.';panel.hidden=true;return;}
    const options=people;
    const original=currentPersona(activeChat,people)||null;
    let selected=original;
    function select(person){
      selected=person;
      options.forEach((p,i)=>list.children[i].setAttribute('aria-pressed',String(p===person)));
      panel.hidden=!person||person===original;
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
      if(submitting||!selected||selected===original)return;
      submitting=true;apply.disabled=cancel.disabled=true;
      try{
        const patch=store.personaFields(selected,activeChat.settings);
        await store.update(chatId,patch);
        Object.assign(activeChat,patch);
        personaName=patch.persona_name;
        updatePersonaPortrait(personaName,patch.persona_avatar);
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
      if(![title,RT.visibleMessage(row.preview)].join(' ').toLowerCase().includes(query))continue;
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
        const value=await window.rtChatQuestion('Rename chat','Save',title,100);
        if(!value||value===title)return;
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
        if(!await RT.ask('Delete chat','Permanently delete “'+title+'” and all its messages?','Delete permanently'))return;
        await store.removeChat(row.id);
        sessions=sessions.filter(c=>c.id!==row.id);
        if(row.id===chatId)location.replace(sessions.length?store.href(sessions[0].id,returnOrigin):store.backHref(returnOrigin));
        else renderSessions();
      });
      node('div','historyPreview',RT.visibleMessage(row.preview).trim()||'No messages yet');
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
      }catch{return window.rtChatQuestion('Choose a valid JSON or JSONL chat with 1–10,000 messages, up to 16 MB.')}
      const title=file.name.replace(/\.jsonl?$/i,'').replace(/\s*-\s*\d{4}-\d\d-\d\d@.*$/,'').trim().slice(0,100)||characterName;
      openSession(localSession?store.forkLocal(chatId,title,items):await RT.importChat(chatId,title,items));
    });
  };

  get('toolsMenu').onclick=async event=>{
    const action=event.target.closest('[data-action]')?.dataset.action;if(!action||submitting)return;
    if(action==='regenerate'){
      const target=regenerationTarget();
      if(!target){syncRegenerationMenu();return;}
      get('toolsMenu').hidePopover();
      return operate(()=>generateReply(target.id,undefined,true));
    }
    get('toolsMenu').hidePopover();
    if(action==='persona')return get('personaPick').onclick();
    if(action==='new-chat')return newSession();
    if(action==='all-chats')return showSessions();
    if(selecting)return;
    if(!await window.RosethornProxy.enabled()){providerAlert('Connect a provider in Chat settings and save your selection first.');return;}
    if(action==='improve'&&!draft.value.trim()){sendStatus.textContent='Write a draft first.';draft.focus();return;}
    submitting=true;draft.readOnly=true;send.disabled=true;sendStatus.textContent='Working…';
    try{
      const before=draft.value;
      const chat=await store.context(activeChat);
      const task={improve:'Edit the following player draft. Preserve its voice and intent. Return only the revised draft.',write:'Draft the next message as the player persona. Return only the draft.'}[action];
      if(!task)return;
      const answer=await window.RosethornProxy.reply(chat,action==='improve'?task+'\n\n'+before:task,action);
      if(typeof answer!=='string'||!answer.trim())throw Error('The provider returned no draft.');
      draft.value=answer;draft.dispatchEvent(new Event('input',{bubbles:true}));
      sendStatus.textContent='';
    }catch(error){sendStatus.textContent=error?.message||'Could not complete the action. Check the proxy connection.';}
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
      replyRetry=null;
      activeChat=latest;personaName=latest.persona_name||'You';
      updatePersonaPortrait(personaName,latest.persona_avatar||(isAccount(latest)?accountAvatar:''));
      syncMemory();await renderMessages(latest.messages);syncBranches();
    }catch{sendStatus.textContent='Could not refresh chat. Reload to retry.'}
  });
  retryLoad.addEventListener('click', load);
  load();
})();

