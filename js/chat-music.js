(() => {
  'use strict';
  const byId=id=>document.getElementById('music'+id);
  const button=byId('Button'), panel=byId('Panel'), volume=byId('Volume');
  const scOrigin='https://w.soundcloud.com';
  let source, frame, timer, lastVolume, index=0, size=0, shuffled=false, bag=[], history=[];

  function parse(attachment){
    const raw=typeof attachment==='string'?attachment:attachment?.url;
    if(typeof raw!=='string'||!raw.trim())return null;
    let url;
    try{url=new URL(raw.trim());}catch{return null;}
    if(!['https:','http:'].includes(url.protocol)||url.port||url.username||url.password)return null;
    url.protocol='https:';
    url.hash='';
    if(url.hostname==='open.spotify.com'){
      const match=url.pathname.match(/^\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|playlist|album|episode)\/([a-z0-9]{22})\/?$/i);
      if(!match)return null;
      const path=match[1].toLowerCase()+'/'+match[2];
      return {platform:'Spotify',list:/^(playlist|album)\//.test(path),
        href:url.origin+'/'+path,src:url.origin+'/embed/'+path+'?theme=0'};
    }
    const short=url.hostname==='on.soundcloud.com';
    if(!short&&!['soundcloud.com','www.soundcloud.com','m.soundcloud.com'].includes(url.hostname))return null;
    const parts=url.pathname.split('/').filter(Boolean);
    if(!parts.length||(!short&&(parts.length<2||parts[1]==='sets'&&!parts[2])))return null;
    if(!short)url.hostname='soundcloud.com';
    const shareToken=url.searchParams.get('secret_token');
    url.search='';
    if(shareToken)url.searchParams.set('secret_token',shareToken);
    const opts=new URLSearchParams({url:url.href,auto_play:'false',color:'#ff2f87',
      visual:'false',show_comments:'false',show_user:'true',show_reposts:'false',
      show_teaser:'false',hide_related:'true',show_artwork:'true',single_active:'true'});
    return {platform:'SoundCloud',list:parts[1]==='sets',href:url.href,src:scOrigin+'/player/?'+opts};
  }

  // The official SoundCloud iframe receives only playback commands. No provider
  // scripts run in the chat document, which also holds the user's model credentials.
  function command(method,value){
    if(source?.platform!=='SoundCloud'||!frame)return;
    frame.contentWindow?.postMessage(JSON.stringify({method,value}),scOrigin);
  }
  function changeVolume(n){
    volume.value=String(n);
    const v=volume.valueAsNumber;
    if(v>0)lastVolume=v;
    byId('Level').value=v+'%';
    byId('Mute').classList.toggle('muted',v===0);
    byId('Mute').setAttribute('aria-label',v?'Mute':'Unmute');
    command('setVolume',v);
  }
  function jump(i){
    if(i===index||i<0||i>=size)return;
    index=i;
    command('skip',i);
    command('play');
  }
  function randomNext(){
    if(size<2)return;
    bag=bag.filter(i=>i!==index);
    if(!bag.length)bag=Array.from({length:size},(_,i)=>i).filter(i=>i!==index);
    history.push(index);
    if(history.length>100)history.shift();
    jump(bag.splice(Math.floor(Math.random()*bag.length),1)[0]);
  }
  function shuffle(on){
    shuffled=on;bag=[];history=[];
    byId('Shuffle').setAttribute('aria-pressed',String(on));
    if(on)randomNext();
  }
  function describe(list){
    byId('Platform').textContent=source.platform+' · '+(list?'Playlist':'Soundtrack');
    frame.height=source.platform==='Spotify'?(list?'352':'152'):(list?'298':'166');
  }
  window.addEventListener('message',event=>{
    if(!frame||event.origin!==scOrigin||event.source!==frame.contentWindow)return;
    let data=event.data;
    try{if(typeof data==='string')data=JSON.parse(data);}catch{return;}
    if(!data||typeof data!=='object')return;
    const value=data.value;
    switch(data.method){
      case 'ready':
        clearTimeout(timer);
        byId('Info').textContent=source.list?'Choose a track above':'Soundtrack';
        for(const name of ['play','finish','error'])command('addEventListener',name);
        command('setVolume',volume.valueAsNumber);
        command('getSounds');command('getCurrentSoundIndex');
        byId('Extras').hidden=false;
        break;
      case 'getSounds':
        if(!Array.isArray(value))break;
        size=value.length;
        byId('Queue').hidden=size<2;
        if(size>1){
          describe(true);
          byId('Info').textContent=size+' tracks';
        }
        break;
      case 'getCurrentSoundIndex':
        if(Number.isInteger(value)&&value>=0)index=value;
        break;
      case 'play':
        command('getCurrentSoundIndex');
        command('setVolume',volume.valueAsNumber);
        break;
      case 'finish':
        if(shuffled)randomNext();
        break;
      case 'error':
        clearTimeout(timer);
        byId('Info').textContent='Unavailable here. Try the full player.';
        break;
    }
  });
  function mount(){
    byId('External').href=source.href;
    byId('External').textContent='Open '+source.platform+' ↗';
    const spotify=source.platform==='Spotify';
    byId('Info').textContent=spotify?(source.list?'More controls in Spotify':'Spotify player'):'Loading player…';
    frame=document.createElement('iframe');
    frame.title=source.platform+' music player';
    frame.referrerPolicy='no-referrer';
    frame.allow='autoplay; encrypted-media; fullscreen; picture-in-picture';
    describe(source.list);
    frame.src=source.src;
    byId('Embed').replaceChildren(frame);
    button.classList.add('has-player');
    if(!spotify)timer=setTimeout(()=>{byId('Info').textContent='Use the player or open SoundCloud.';},10000);
  }
  function fold(){
    panel.hidden=true;
    button.setAttribute('aria-expanded','false');
  }
  function stop(){
    fold();clearTimeout(timer);
    frame?.remove();frame=null;size=0;index=0;shuffle(false);
    byId('Extras').hidden=true;byId('Queue').hidden=true;
    button.classList.remove('has-player');
  }
  function attach(chat,name){
    let st=chat.soundtrack??chat.character?.soundtrack;
    if(chat.character_is_draft){
      try{
        const drafts=JSON.parse(localStorage.getItem('rosethorn_character_drafts_v1:'+RT.owner())||'[]');
        const draft=drafts.find(c=>String(c.id)===String(chat.character_id));
        if(draft)st=draft.soundtrack;
      }catch{}
    }
    const next=parse(st);
    if(next&&source?.src===next.src)return;
    stop();source=next;button.hidden=!source;
    if(!source)return;
    byId('Title').textContent=st.title||name;
    lastVolume=70;
    changeVolume(Number.isFinite(Number(st.volume))?Math.min(100,Math.max(0,Number(st.volume))):70);
  }
  button.onclick=()=>{
    if(!panel.hidden){fold();return;}
    panel.hidden=false;
    button.setAttribute('aria-expanded','true');
    if(!frame)mount();
  };
  byId('Fold').onclick=()=>{fold();button.focus();};
  byId('Stop').onclick=()=>{stop();button.focus();};
  byId('Mute').onclick=()=>changeVolume(volume.valueAsNumber?0:lastVolume);
  volume.oninput=()=>changeVolume(volume.valueAsNumber);
  byId('Next').onclick=()=>shuffled?randomNext():command('next');
  byId('Prev').onclick=()=>shuffled&&history.length?jump(history.pop()):command('prev');
  byId('Shuffle').onclick=()=>shuffle(!shuffled);
  document.addEventListener('pointerdown',event=>{
    if(!panel.hidden&&!panel.contains(event.target)&&!button.contains(event.target))fold();
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!panel.hidden){fold();button.focus();}
  });
  window.RosethornMusic={attach};
})();
