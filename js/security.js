(() => {
  'use strict';
  const base='https://wuebrdrxozateabercxv.supabase.co';
  const apikey='sb_publishable_dKnWb5hA4dqOy-fcjDH1YQ_KPF0w-9r';
  const callback=location.hostname==='rosethornoff.com'?'https://rosethornoff.com/index.html':'https://rosethornoff.github.io/RoseThorn/index.html';
  const store='rt-session-v1', verifier='rt-proof-v1';
  const send=window.fetch.bind(window);
  const params=new URLSearchParams(location.search);
  const preview=params.get('authorPreview');
  const enc=encodeURIComponent;
  const fail=(status)=>{throw Object.assign(Error('Request failed'),{status});};
  const persisted=()=>{try{return JSON.parse(localStorage.getItem(store)||'null')}catch{return null}};
  if(!localStorage.getItem(store)&&sessionStorage.getItem(store))localStorage.setItem(store,sessionStorage.getItem(store));
  sessionStorage.removeItem(store);
  let session=persisted(),refreshing;
  addEventListener('storage',e=>{
    if(e.key!==store&&e.key!==null)return;
    const next=persisted();
    if(next?.id!==session?.id)location.reload();
    else session=next;
  });
  function save(data){
    session=data?.access_token?{access_token:data.access_token,refresh_token:data.refresh_token,
      expires_at:data.expires_at||Date.now()/1000+data.expires_in,id:data.user.id}:null;
    if(session){
      localStorage.setItem(store,JSON.stringify(session));
      localStorage.removeItem('rosethorn_logged_out');
    }
    else localStorage.setItem(store,'null');
    localStorage.removeItem('rosethorn_user');
  }
  // Cloudinary media gateway: stored references and application-facing data URIs are unchanged.
  const mediaOrigin='https://media.rosethornoff.workers.dev';
  const mediaWritesEnabled=true; // New raster uploads are stored in Cloudinary.
  const mediaTimeout=ms=>window.AbortSignal?.timeout?AbortSignal.timeout(ms):undefined;
  const mediaRefPattern=()=>/https:\/\/media\.rosethornoff\.workers\.dev\/ref\/[a-f0-9]{64}\.(?:jpg|png|gif|webp)\?proof=[a-f0-9]{64}/g;
  const embeddedPattern=()=>/data:image\/(?:jpeg|png|gif|webp);base64,[A-Za-z0-9+/=]+/gi;
  const mediaCache=new Map(), uploadCache=new Map(), mediaPending=new Map();let mediaCacheBytes=0;
  function rememberMedia(ref,src,owner){const key=owner+'\n'+ref;if(mediaCache.has(key))mediaCacheBytes-=mediaCache.get(key).length;mediaCache.set(key,src);mediaCacheBytes+=src.length;while(mediaCacheBytes>32*1024*1024&&mediaCache.size>1){const oldest=mediaCache.keys().next().value;mediaCacheBytes-=mediaCache.get(oldest).length;mediaCache.delete(oldest);}}
  const currentMediaOwner=()=>session?.id||'guest';
  function mediaHeaders(access,type='application/json'){return {...(access?{Authorization:'Bearer '+access}:{}),'Content-Type':type};}
  function walkMedia(value,fn){if(typeof value==='string')return fn(value);if(Array.isArray(value))return value.map(v=>walkMedia(v,fn));if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,walkMedia(v,fn)]));return value;}
  async function limitedMap(items,concurrency,fn){let cursor=0;await Promise.all(Array.from({length:Math.min(concurrency,items.length)},async()=>{while(cursor<items.length)await fn(items[cursor++])}));}
  function blobDataUrl(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});}
  async function hydrateMedia(value,access){
    const owner=currentMediaOwner(),refs=new Set();walkMedia(value,s=>{for(const m of s.matchAll(mediaRefPattern()))refs.add(m[0]);return s;});if(!refs.size)return value;
    const resolved=new Map();for(const ref of refs){const src=mediaCache.get(owner+'\n'+ref);if(src)resolved.set(ref,src);}
    const pending=[...refs].filter(ref=>!mediaCache.has(owner+'\n'+ref));
    const groups=[];for(let i=0;i<pending.length;i+=40)groups.push(pending.slice(i,i+40));
    await limitedMap(groups,2,async group=>{
      const missing=group.filter(ref=>!mediaCache.has(owner+'\n'+ref));if(!missing.length)return;
      try{
        const q=await send(mediaOrigin+'/resolve',{method:'POST',headers:mediaHeaders(access),body:JSON.stringify({refs:missing}),credentials:'omit',redirect:'error',signal:mediaTimeout(12000)});
        if(q.ok){const {urls}=await q.json();await limitedMap(missing,4,async ref=>{
          const url=urls?.[ref];if(typeof url!=='string'||!url.startsWith(mediaOrigin+'/media/'))return;
          const key=owner+'\n'+ref;if(mediaPending.has(key)){await mediaPending.get(key);return;}
          const request=(async()=>{try{const r=await send(url,{credentials:'omit',redirect:'error',signal:mediaTimeout(15000)});if(!r.ok)return;const b=await r.blob();if(!/^image\/(?:jpeg|png|gif|webp)$/.test(b.type)||b.size>5*1024*1024)return;const src=await blobDataUrl(b);if(currentMediaOwner()===owner)rememberMedia(ref,src,owner);}catch{}})();mediaPending.set(key,request);try{await request}finally{mediaPending.delete(key)}
        });}
      }catch{}
      for(const ref of missing){const src=mediaCache.get(owner+'\n'+ref);if(src)resolved.set(ref,src);}
    });
    if(currentMediaOwner()!==owner)return value;
    return walkMedia(value,s=>s.replace(mediaRefPattern(),ref=>resolved.get(ref)||mediaCache.get(owner+'\n'+ref)||ref));
  }
  const mediaFields={characters:['avatar_url','avatar_display','banner_url','bio_html'],profiles:['avatar_url','avatar_display','customization','bio'],chats:['persona_avatar','character_avatar'],personas:['avatar_url'],posts:['content','attachments'],rt_community_news:['body_html'],character_comments:['gif_url'],post_comments:['gif_url'],rt_saved_gifs:['src'],scripts:['thumbnail_url','cover_url','about_html','description']};
  async function uploadMedia(src,access,owner){
    if(!access||currentMediaOwner()!==owner)throw Error('Sign in before uploading media.');
    try{
      // Reuse already-hydrated protected references instead of re-uploading their data.
      for(const [key,val] of mediaCache)if(key.startsWith(owner+'\n')&&val===src)return key.slice(owner.length+1);
      const m=src.match(/^data:(image\/(?:jpeg|png|gif|webp));base64,([A-Za-z0-9+/=]+)$/i);if(!m)return src;if(m[2].length>6990530)throw Error('Image must be 5 MB or smaller.');
      const raw=atob(m[2]),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));if(bytes.byteLength>5242880)throw Error('Image must be 5 MB or smaller.');const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
      const key=owner+'\n'+digest+'.'+m[1],cached=uploadCache.get(key);if(cached)return cached;
      const r=await send(mediaOrigin+'/upload',{method:'POST',headers:mediaHeaders(access,m[1].toLowerCase()),body:bytes,credentials:'omit',redirect:'error',signal:mediaTimeout(22000)});if(!r.ok)throw Error(r.status===413?'Image must be 5 MB or smaller.':'Image upload failed. Try again.');
      const {ref}=await r.json();if(typeof ref!=='string'||!new RegExp('^'+mediaRefPattern().source+'$').test(ref)||currentMediaOwner()!==owner)throw Error('Invalid media response.');
      uploadCache.set(key,ref);while(uploadCache.size>200)uploadCache.delete(uploadCache.keys().next().value);rememberMedia(ref,src,owner);return ref;
    }catch(e){throw Error(e?.message||'Image upload failed. Try again.');}
  }
  const pluginMediaUrlCache=new Map();
  function validPluginMediaRef(ref){return typeof ref==='string'&&new RegExp('^'+mediaRefPattern().source+'$').test(ref);}
  async function postPluginMedia(path,body,mime){
    await ready;if(preview||!session)fail(403);
    const owner=currentMediaOwner(),access=await token();
    if(currentMediaOwner()!==owner)fail(403);
    const response=await send(mediaOrigin+path,{method:'POST',headers:mediaHeaders(access,mime),body,credentials:'omit',redirect:'error',signal:mediaTimeout(path==='/plugin-import'?65000:45000)});
    if(!response.ok)throw Object.assign(Error(response.status===413?'Image exceeds 5 MB.':response.status===429?'Image upload limit reached.':response.status===415?'Unsupported image format.':'Cloudinary image upload failed. Try again.'),{status:response.status});
    const {ref}=await response.json();
    if(!validPluginMediaRef(ref)||currentMediaOwner()!==owner)throw Error('Invalid media response.');
    return ref;
  }
  async function offloadMediaBody(path,body,access){
    if(!body||!access||!path.startsWith('/rest/v1/'))return body;
    const endpoint=path.slice('/rest/v1/'.length).split('?')[0];const owner=currentMediaOwner();
    async function transform(value){if(typeof value==='string'){const matches=[...new Set(value.match(embeddedPattern())||[])];if(!matches.length)return value;const replacements=new Map();await limitedMap(matches,2,async s=>replacements.set(s,await uploadMedia(s,access,owner)));return value.replace(embeddedPattern(),m=>replacements.get(m)||m);}
      if(Array.isArray(value))return Promise.all(value.map(transform));if(value&&typeof value==='object')return Object.fromEntries(await Promise.all(Object.entries(value).map(async([k,v])=>[k,await transform(v)])));return value;}
    async function fields(row,names){if(!row||typeof row!=='object')return row;const out={...row};for(const k of names)if(Object.prototype.hasOwnProperty.call(out,k))out[k]=await transform(out[k]);return out;}
    if(mediaFields[endpoint])return Array.isArray(body)?Promise.all(body.map(row=>fields(row,mediaFields[endpoint]))):fields(body,mediaFields[endpoint]);
    if(endpoint==='rpc/rt_save_character'||endpoint==='rpc/rt_save_character_with_lorebooks')return {...body,doc:await fields(body.doc,['avatarUrl','bioHtml'])};
    if(endpoint==='rpc/rt_save_library')return {...body,payload:await fields(body.payload,body.kind==='persona'?['avatar']:['thumbnailUrl','aboutHtml','description'])};
    return body;
  }

  async function call(path,method='GET',body,token){
    if(mediaWritesEnabled&&method!=='GET'&&body)body=await offloadMediaBody(path,body,token);
    const headers={apikey,'Content-Type':'application/json'};
    if(token)headers.Authorization='Bearer '+token;
    if(path.startsWith('/rest/')&&method!=='GET')headers.Prefer='return=representation';
    const response=await send(base+path,{method,headers,body:JSON.stringify(body),credentials:'omit',redirect:'error',cache:'no-store',signal:path.endsWith('/rt_save_library')&&window.AbortSignal?.timeout?AbortSignal.timeout(30000):undefined});
    if(!response.ok){
      if(path.startsWith('/auth/v1/')){
        const detail=await response.json().catch(()=>null);
        const code=detail?.error_code||response.headers.get('x-sb-error-code')||detail?.code;
        throw Object.assign(Error('Authentication failed'),{status:response.status,code});
      }
      fail(response.status);
    }
    const raw=await response.text();
    const parsed=raw?JSON.parse(raw):null;
    const pluginSettings=path==='/rest/v1/rpc/rt_chat_config'&&body?.slot_name==='plugins'||['/rest/v1/rpc/rt_plugin_chat_images_read','/rest/v1/rpc/rt_plugin_chat_image_put'].includes(path);
    return !pluginSettings&&path.startsWith('/rest/v1/')&&raw.includes(mediaOrigin+'/ref/')?hydrateMedia(parsed,token):parsed;
  }
  const auth=(path,body)=>call('/auth/v1/'+path,'POST',body);
  async function renew(force=false){
    const latest=persisted();
    if(!latest||latest.id!==session?.id)fail(401);
    const changed=latest.access_token!==session.access_token;
    session=latest;
    if((!force||changed)&&latest.expires_at>Date.now()/1000+60)return;
    try{
      const data=await auth('token?grant_type=refresh_token',{refresh_token:latest.refresh_token});
      if(persisted()?.access_token===latest.access_token)save(data);
      else session=persisted();
    }catch(error){
      const current=persisted();
      if(current?.id===latest.id&&current.access_token!==latest.access_token){session=current;return;}
      if(current?.access_token===latest.access_token&&['refresh_token_not_found','refresh_token_already_used','session_not_found','session_expired'].includes(error.code))save(null);
      throw error;
    }
  }
  async function token(){
    if(!session)return;
    if(session.expires_at<=Date.now()/1000+60){
      refreshing??=(navigator.locks?navigator.locks.request(store,renew):renew()).finally(()=>refreshing=null);
      await refreshing;
    }
    return session?.access_token;
  }
  const maintain=()=>{if(!document.hidden&&session)token().catch(()=>{});};
  setInterval(maintain,30000);
  document.addEventListener('visibilitychange',maintain);
  const reads=new Map();
  async function db(path,method='GET',body){
    const access=await token();
    if(method!=='GET'){
      if(!path.startsWith('rpc/'))reads.clear();
      return call('/rest/v1/'+path,method,body,access);
    }
    const key=(session?.id||'guest')+':'+path;
    if(reads.has(key))return reads.get(key);
    const pending=call('/rest/v1/'+path,method,body,access)
      .finally(()=>{if(reads.get(key)===pending)reads.delete(key)});
    reads.set(key,pending);
    return pending;
  }
  const rpc=(name,data={})=>db('rpc/'+name,'POST',data);
  const mod=(operation,kind,record_id=null)=>rpc('rt_moderate',{operation,kind,record_id});
  async function challenge(mode){
    const value=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
    localStorage.setItem(verifier,JSON.stringify({value,mode,time:Date.now()}));
    return {code_challenge:btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,''),code_challenge_method:'s256'};
  }
  async function oauth(provider){
    const settings=await call('/auth/v1/settings');
    if(!settings.external?.[provider])throw Object.assign(Error('Provider not configured'),{disabled:true});
    const query=new URLSearchParams({provider,redirect_to:callback,...await challenge(provider)});
    location.assign(base+'/auth/v1/authorize?'+query);
  }
  async function signin(mode,email,password,username,captcha,nickname){
    if(!captcha)fail(400);
    const data={email,gotrue_meta_security:{captcha_token:captcha}};
    if(mode==='resend')return auth('resend?redirect_to='+enc(callback),{...data,type:'signup'});
    if(mode==='login'){
      save(await auth('token?grant_type=password',{...data,password}));
      location.replace('index.html');
      return;
    }
    if(mode==='forgot')return auth('recover?redirect_to='+enc(callback),{...data,...await challenge(mode)});
    const result=await auth('signup?redirect_to='+enc(callback),{...data,password,data:{username,display_name:nickname}});
    if(result?.access_token){save(result);location.replace('./')}
    else if(result?.identities?.length===0)throw Object.assign(Error(),{code:'user_already_exists'});
  }
  async function handleField(input,hint){
    const original=input.value;
    input.readOnly=true;
    hint.textContent='Checking username availability…';
    try{
      const info=await rpc('rt_handle_info');
      if(!input.isConnected||original!==input.value)return;
      const unlocked=()=>{input.readOnly=false;hint.textContent='3–24 letters (A–Z), digits or underscores. Changing your username updates your link and locks it for 7 days.'};
      const next=new Date(info.next||0);
      if(next>Date.now()){
        hint.textContent='You can change your username again on '+next.toLocaleString()+'.';
        setTimeout(()=>{if(input.isConnected&&input.value===original)unlocked()},next-Date.now()+250);
      }else unlocked();
    }catch{hint.textContent='Could not check the next change date. Reopen to retry.'}
  }
  function chooseName(user,profile){
    if(document.getElementById('chooseName'))return;
    const d=document.createElement('dialog');
    d.id='chooseName';d.setAttribute('aria-labelledby','chooseNameTitle');
    d.innerHTML = '<form><h2 id="chooseNameTitle">Choose your name</h2><label>Display name<input name="nickname" autocomplete="nickname" maxlength="40" required></label><label>Username<input name="handle" pattern="[A-Za-z0-9_]{3,24}" maxlength="24" required placeholder="your_username" autocapitalize="none" spellcheck="false"></label><small>Use 3–24 letters (A–Z), digits or underscores. This sets your profile link. You can change it once every 7 days.</small><label style="display:flex;align-items:center;gap:10px;flex-direction:row;cursor:pointer"><input type="checkbox" required style="width:auto;flex:none;margin:0"><span>I am 18 or older</span></label><p role="alert"></p><button type="submit">Send verification email</button><button type="button">Sign out</button></form>';
    const f=d.querySelector('form'),msg=f.querySelector('p'),saveBtn=f.querySelector('button');
    if(profile.display_name!==profile.username)f.elements.nickname.value=profile.display_name||'';
    f.querySelector('[type=button]').onclick=logout;
    d.oncancel=e=>e.preventDefault();
    f.onsubmit=async e=>{
      e.preventDefault();
      const username=f.elements.handle.value,display_name=f.elements.nickname.value.trim();
      if(!display_name){msg.textContent='Enter a display name.';return}
      if(username===profile.username){msg.textContent='Choose a new username.';return}
      saveBtn.disabled=true;msg.textContent='';
      try{
        await rpc('rt_finish_name',{nickname:display_name,handle:username});
        d.remove();verifyMail(user,true);
      }catch(err){
        msg.textContent=err.status===409?'That username is taken. Try another.':err.status===429?'Your username was updated in another window. Reload the page.':'Could not save your name. Please try again.';
        saveBtn.disabled=false;
      }
    };
    document.body.append(d);d.showModal();
  }
  function verifyMail(user,auto=false){
    if(document.getElementById('chooseName'))return;
    if(typeof window.loadCheck!=='function'){location.replace('./');return}
    const d=document.createElement('dialog');
    d.id='chooseName';
    d.innerHTML='<form><h2>Confirm your email</h2><p></p><div></div><p role="status"></p><button type="submit">Send link</button><button type="button">Sign out</button></form>';
    const [address,msg]=d.querySelectorAll('p'),btn=d.querySelector('button'),box=d.querySelector('div');
    address.textContent='Open the latest email link for '+user.email+' to finish registration. Check spam if needed.';
    d.querySelector('[type=button]').onclick=logout;
    d.oncancel=e=>e.preventDefault();
    let widget,busy=false;
    const check=async()=>{
      if(busy)return;
      busy=btn.disabled=true;msg.textContent='Checking…';
      const retry=message=>{msg.textContent=message;busy=btn.disabled=false};
      try{
        await window.loadCheck();
        if(widget!==undefined)turnstile.remove(widget);
        widget=turnstile.render(box,{sitekey:window.ROSETHORN_API.turnstileSiteKey,theme:'dark',size:'flexible',
          'error-callback':()=>retry('Verification failed. Try again.'),
          callback:async captcha_token=>{
            if(!d.isConnected||!busy)return;
            msg.textContent='Sending…';
            try{
              await auth('otp?redirect_to='+enc(callback),{email:user.email,create_user:false,gotrue_meta_security:{captcha_token}});
              msg.textContent='Link sent. Return here after confirming.';
              btn.textContent='Resend link';box.hidden=true;
              setTimeout(()=>{busy=btn.disabled=box.hidden=false},60000);
            }catch(err){
              retry(err.status===429?'Please wait before requesting another link.':err.code==='email_address_not_authorized'?'Email delivery is restricted. Contact support.':'Could not send the link. Try again.');
            }
          }});
      }catch{retry('Security check unavailable. Reload to try again.')}
    };
    d.querySelector('form').onsubmit=e=>{e.preventDefault();check()};
    document.body.append(d);d.showModal();
    const refresh=async()=>{
      if(!d.isConnected){removeEventListener('focus',refresh);return}
      const state=await rpc('rt_handle_info').catch(()=>null);
      if(state?.email===false)location.reload();
    };
    addEventListener('focus',refresh);
    if(auto)check();
  }
  let mailVerified=false;
  async function callbackFlow(){
    const fragment=new URLSearchParams(location.hash.slice(1));
    if((params.has('error')||fragment.has('error'))&&(Routes.path.endsWith('/index.html')||Routes.path.endsWith('/'))){
      history.replaceState(null,'','./');
      localStorage.removeItem(verifier);
      const note=document.createElement('dialog');
      note.id='signinFailure';
      note.innerHTML='<form method="dialog"><h2>Sign-in failed</h2><p>We could not complete the sign-in. Please try again or use email.</p><button>Close</button></form>';
      document.body.append(note);note.showModal();return;
    }
    if((Routes.path.endsWith('/index.html')||Routes.path.endsWith('/'))&&['signup','magiclink','email'].includes(fragment.get('type'))&&fragment.has('access_token')){
      // Discard implicit tokens. Ask for a fresh login after email verification.
      history.replaceState(null,'',session?'./':'./?auth=login');
      const verified=await call('/auth/v1/user','GET',undefined,fragment.get('access_token'));
      if(!verified?.email_confirmed_at)fail(400);
      mailVerified=true;
      if(session)window.addEventListener('load',()=>ask('Email verified','Your email has been confirmed.','Done'),{once:true});
      return;
    }
    if(!params.has('code')||!(Routes.path.endsWith('/index.html')||Routes.path.endsWith('/')))return;
    history.replaceState(null,'','./');
    const proof=JSON.parse(localStorage.getItem(verifier)||'null');
    if(!proof||Date.now()-proof.time>86400000)fail(400);
    localStorage.removeItem(verifier);
    save(await auth('token?grant_type=pkce',{auth_code:params.get('code'),code_verifier:proof.value}));
    if(proof.mode==='forgot'){
      const d=document.createElement('dialog');
      d.innerHTML='<form><label>New password <input type="password" minlength="12" autocomplete="new-password" required></label> <button>Save password</button><p></p></form>';
      document.body.append(d);d.showModal();
      d.querySelector('form').onsubmit=async e=>{
        e.preventDefault();
        try{await call('/auth/v1/user','PUT',{password:d.querySelector('input').value},await token());d.remove();}
        catch{d.querySelector('p').textContent='Password could not be updated.';}
      };
    }
  }
  const ready=callbackFlow().catch(()=>siteNotice('Link unavailable','The link could not be used. Open the latest link in the same browser or sign in again.'));
  async function logout(){
    if(!await ask('Log out?', 'End your session on this device?', 'Log out'))return;
    localStorage.removeItem('rosethorn_user');
    localStorage.setItem('rosethorn_logged_out','1');
    const t=await token().catch(()=>session?.access_token);
    if(session)sessionStorage.removeItem('rosethorn_local_chats_v2:'+session.id);
    save(null);
    if(t)try{await call('/auth/v1/logout?scope=local','POST',{},t);}catch{await siteNotice('Connection unavailable','Local sign-out only. The server could not be reached.');}
    location.replace('index.html');
  }
  const columns='id,username,display_name,avatar_url:avatar_display,pronouns,bio,account_status,verified,created_at,theme,customization';
  const image=s=>/^(https:\/\/[^\s"'<>]+|data:image\/(?:jpeg|png|gif|webp);base64,[a-z0-9+/=]+)$/i.test(s)?s:'';
  const maxBytes=5*1024*1024;
  const tagName=t=>String(t||'').trim().replace(/^#+/,'').trim().replace(/\s+/gu,'_');
  const tagKey=t=>tagName(t).toLowerCase();
  function checkImageSize(src){
    if(typeof src!=='string'||!/^data:image\//i.test(src))return;
    const length=src.length-src.indexOf(',')-1;
    if(Math.floor(length*3/4)-(src.endsWith('==')?2:src.endsWith('=')?1:0)>maxBytes)fail(413);
  }
  // Reject large files before FileReader, draft storage, paste or drag previews.
  for(const name of ['change','drop','paste'])document.addEventListener(name,event=>{
    const files=event.target.files||event.dataTransfer?.files||event.clipboardData?.files||[];
    if(!Array.from(files).some(f=>f.size>maxBytes&&(f.type.startsWith('image/')||/\.(avif|bmp|gif|heic|jpe?g|png|svg|webp)$/i.test(f.name))))return;
    event.preventDefault();event.stopImmediatePropagation();
    if(event.target.type==='file')event.target.value='';
    if(typeof showToast==='function')showToast('Maximum image size is 5 MB.',true);
    else void siteNotice('Image too large','Maximum image size is 5 MB.');
  },true);
  async function prepareImage(file,side=960){
    if(file.size>maxBytes)fail(413);
    const original=()=>new Promise((resolve,reject)=>{
      const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file);
    });
    if(file.type==='image/gif')return original();
    // Keep animated WebP and APNG intact.
    if(['image/webp','image/png'].includes(file.type)){
      const markers=new TextDecoder('latin1').decode(await file.slice(0,65536).arrayBuffer());
      if(markers.includes(file.type==='image/png'?'acTL':'ANIM'))return original();
    }
    const url=URL.createObjectURL(file);
    try{
      const img=new Image();img.src=url;await img.decode();
      const ratio=Math.min(1,side/Math.max(img.naturalWidth,img.naturalHeight));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));
      canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
      const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      const result=canvas.toDataURL('image/webp',.86);
      if(!result.startsWith('data:image/'))fail(415);
      if(result.length>=file.size*4/3&&/^image\/(png|jpeg|webp)$/.test(file.type))return original();
      checkImageSize(result);return result;
    }finally{URL.revokeObjectURL(url)}
  }

  // Group only the covers requested by rendered cards. Invalidate on edits.
  const covers=new Map(),pendingCovers=new Map();
  let coverTimer;
  function mergeUpcoming(rows,future,author=null){
    const today=new Date().toDateString(),seen=new Set(rows.map(r=>r.id));
    return [...future.filter(r=>!seen.has(r.id)&&(author||new Date(r.publish_at).toDateString()===today)),...rows];
  }
  async function upcoming(rows,author=null){
    return mergeUpcoming(rows,await rpc('rt_upcoming_cards',{author}).catch(()=>[]),author);
  }
  function cover(item,placeholder){
    if(placeholder&&item?.status==='scheduled'){
      const img=new Image(),clock=document.createElement('time');
      img.alt='Scheduled';img.style.cssText='width:100%;height:100%;object-fit:cover';
      img.src='https://i.postimg.cc/hvdYz4vx/462d149d-fe46-4d85-806f-c72409cba8bf.webp';
      clock.style.cssText='position:absolute;bottom:10%;left:0;width:100%;text-align:center;z-index:2;color:white;font:bold 17px monospace;text-shadow:0 1px 5px #000;pointer-events:none';
      clock.dateTime=item.scheduledPublishAt;
      placeholder.replaceWith(img,clock);
      const target=Date.parse(item.scheduledPublishAt);
      function tick(){
        const n=Math.max(0,Math.ceil((target-Date.now())/1000));
        clock.textContent=[Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(v=>String(v).padStart(2,'0')).join(':');
        if(!n){if(target>Date.now()-5000)dispatchEvent(new Event('rt-release'));return}
        setTimeout(()=>{if(img.isConnected)tick()},1000);
      }
      tick();return;
    }
    if(!placeholder||!item?.id||item.avatarUrl||item.imageUrl)return;
    const key=[session?.id,item.id,item.updatedAt].join(':');
    if(!covers.has(key)){
      const promise=new Promise(resolve=>{
        pendingCovers.set(key,{id:item.id,resolve});
        coverTimer??=setTimeout(flushCovers,0);
      });
      if(covers.size>=72)covers.delete(covers.keys().next().value);
      covers.set(key,promise);
    }
    covers.get(key).then(src=>{
      if(!src)return;
      const img=new Image();img.alt=item.name||'';img.decoding='async';img.loading='lazy';
      img.style.cssText='width:100%;height:100%;object-fit:cover';
      img.src=src;placeholder.replaceWith(img);
    });
  }
  async function flushCovers(){
    coverTimer=null;
    const requests=[...pendingCovers];pendingCovers.clear();
    while(requests.length){
      const batch=requests.splice(0,24);
      const found=new Map();
      try{
        const ids=batch.map(([,r])=>uuid(r.id)).join(',');
        const rows=await db('characters?select=id,avatar_display&id=in.('+ids+')');
        for(const row of rows)found.set(row.id,image(row.avatar_display));
      }catch{for(const [key] of batch)covers.delete(key)}
      for(const [,r] of batch)r.resolve(found.get(r.id));
    }
  }

  const fonts=[
  'Play', 'Montserrat Alternates', 'Press Start 2P', 'Caveat',
  'Yeseva One', 'Marck Script', 'Alumni Sans Collegiate One',
  'Comic Sans MS', 'Comic Neue', 'Lobster', 'Roboto Slab', 'Great Vibes'
];
  // Rebuild supported HTML. Only copy presentational CSS, never arbitrary attributes.
  if(!document.getElementById('rt-bio-fx')){
    const s=document.createElement('style');s.id='rt-bio-fx';
    s.textContent='.rt-bio summary::-webkit-details-marker{display:none}@keyframes swipe-out-left{0%{opacity:1;transform:translateX(0)}100%{opacity:0;transform:translateX(-24px)}}@keyframes swipe-out-right{0%{opacity:1;transform:translateX(0)}100%{opacity:0;transform:translateX(24px)}}@keyframes loading{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}@keyframes pulse{0%,100%{opacity:1}50%{opacity:.5}}@keyframes bounce{0%,100%{transform:translateY(-25%)}50%{transform:none}}@keyframes ping{75%,100%{transform:scale(2);opacity:0}}@keyframes fade-in{from{opacity:0}to{opacity:1}}@keyframes fade-out{from{opacity:1}to{opacity:0}}';
    (document.head||document.documentElement).append(s);
  }
  const SVG_NS='http://www.w3.org/2000/svg';
  const allowedBio=new Set('A IMG P DIV SPAN BR HR B I U S STRIKE STRONG EM SUB SUP SMALL BIG FONT CENTER H1 H2 H3 H4 H5 H6 BLOCKQUOTE CODE PRE UL OL LI TABLE THEAD TBODY TFOOT TR TD TH CAPTION COLGROUP COL FIGURE FIGCAPTION DETAILS SUMMARY SECTION ARTICLE MARK HEADER FOOTER MAIN ASIDE NAV ADDRESS TIME Q DL DT DD ABBR DEL INS KBD SAMP VAR WBR RUBY RT RP BDI BDO LABEL INPUT BUTTON'.split(' '));
  const allowedSvgTags=new Set('svg g defs symbol use path circle ellipse rect line polyline polygon text tspan textpath lineargradient radialgradient stop pattern clippath mask filter fegaussianblur fedropshadow feoffset feblend fecolormatrix fecomposite feflood femerge femergenode femorphology feturbulence fedisplacementmap fecomponenttransfer fefuncr fefuncg fefuncb fefunca animate animatetransform animatemotion mpath title desc'.split(' '));
  const allowedSvgAttrs=new Set('viewbox preserveaspectratio xmlns d cx cy r rx ry x y x1 y1 x2 y2 width height points transform transform-origin gradientunits gradienttransform patternunits patterncontentunits patterntransform clippathunits maskunits maskcontentunits filterunits primitiveunits spreadmethod offset stop-color stop-opacity fill fill-opacity fill-rule clip-rule stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-opacity stroke-miterlimit opacity color vector-effect paint-order text-anchor dominant-baseline font-family font-size font-weight font-style letter-spacing startoffset method spacing in in2 result mode operator type values stddeviation dx dy flood-color flood-opacity basefrequency numoctaves seed stitchtiles scale xchannelselector ychannelselector k1 k2 k3 k4 radius slope intercept amplitude exponent tablevalues from to by dur begin end repeatcount repeatdur calcmode keytimes keysplines additive accumulate path rotate aria-hidden role'.split(' '));
  const allowedSvgAnimAttrs=new Set('transform opacity fill stroke stroke-dashoffset stroke-dasharray stroke-width r cx cy rx ry x y x1 y1 x2 y2 dx dy width height d points stddeviation basefrequency scale stop-color stop-opacity offset viewbox gradienttransform patterntransform'.split(' '));
  const allowedStyleProps=new Set((
    'position top right bottom left inset inset-block inset-block-start inset-block-end inset-inline inset-inline-start inset-inline-end z-index ' +
    'transform transform-origin transform-style perspective perspective-origin backface-visibility rotate scale translate clip-path opacity filter backdrop-filter -webkit-backdrop-filter mix-blend-mode isolation ' +
    'display flex flex-flow flex-direction flex-wrap flex-grow flex-basis flex-shrink order ' +
    'grid grid-auto-flow grid-auto-columns grid-auto-rows grid-template-columns grid-template-rows grid-template-areas grid-area grid-column grid-row grid-column-start grid-column-end grid-row-start grid-row-end ' +
    'align-items align-self align-content justify-content justify-items justify-self place-items place-content place-self gap row-gap column-gap ' +
    'container container-type container-name box-sizing aspect-ratio width min-width max-width height min-height max-height ' +
    'margin margin-top margin-right margin-bottom margin-left margin-inline margin-inline-start margin-inline-end margin-block margin-block-start margin-block-end ' +
    'padding padding-top padding-right padding-bottom padding-left padding-inline padding-inline-start padding-inline-end padding-block padding-block-start padding-block-end ' +
    'overflow overflow-x overflow-y overscroll-behavior overscroll-behavior-x overscroll-behavior-y scroll-behavior scroll-snap-type scroll-snap-align scroll-snap-stop scroll-padding scroll-padding-top scroll-padding-right scroll-padding-bottom scroll-padding-left scroll-padding-inline scroll-padding-block scrollbar-width scrollbar-color -webkit-overflow-scrolling float clear vertical-align ' +
    'border border-width border-style border-color ' +
    'border-top border-top-width border-top-style border-top-color ' +
    'border-right border-right-width border-right-style border-right-color ' +
    'border-bottom border-bottom-width border-bottom-style border-bottom-color ' +
    'border-left border-left-width border-left-style border-left-color ' +
    'border-radius border-top-left-radius border-top-right-radius border-bottom-right-radius border-bottom-left-radius ' +
    'border-collapse border-spacing border-image-slice box-shadow outline outline-width outline-style outline-color outline-offset ' +
    'color background background-color background-image background-position background-position-x background-position-y background-size background-repeat background-repeat-x background-repeat-y background-attachment background-clip -webkit-background-clip background-origin background-blend-mode -webkit-text-fill-color accent-color ' +
    'fill fill-opacity fill-rule clip-rule stroke stroke-width stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-opacity stop-color stop-opacity vector-effect paint-order dominant-baseline text-anchor mask ' +
    'font font-family font-weight font-style font-size font-variant font-variant-numeric font-variant-caps font-stretch font-kerning ' +
    'line-height letter-spacing word-spacing text-align text-align-last text-transform text-indent text-overflow text-wrap text-size-adjust -webkit-text-size-adjust ' +
    'text-decoration text-decoration-color text-decoration-line text-decoration-style text-decoration-thickness text-underline-offset text-shadow -webkit-text-stroke -webkit-text-stroke-width -webkit-text-stroke-color ' +
    'white-space overflow-wrap word-wrap word-break hyphens writing-mode direction tab-size ' +
    'list-style list-style-type list-style-position object-fit object-position table-layout columns column-count column-width column-rule ' +
    'cursor pointer-events user-select -webkit-user-select -webkit-tap-highlight-color ' +
    'transition transition-property transition-duration transition-timing-function transition-delay ' +
    'animation animation-name animation-duration animation-timing-function animation-delay animation-iteration-count animation-direction animation-fill-mode animation-play-state animation-timeline animation-range animation-range-start animation-range-end ' +
    'timeline-scope scroll-timeline scroll-timeline-name scroll-timeline-axis view-timeline view-timeline-name view-timeline-axis'
  ).split(/\s+/).filter(Boolean));

  const hasVw=val=>/(?:\d|\.)(?:d|s|l)?v[wi]\b/i.test(val);
  const isBreakoutMargin=val=>hasVw(val)&&val.includes('-');

  function fitViewportUnits(key,val){
    if(!hasVw(val))return val;
    if(key==='width'){
      const cap=val.match(/^min\(\s*(\d+(?:\.\d+)?px)\s*,.*v[wi]\b.*\)$/i)
             || val.match(/^min\(.*v[wi]\b.*,\s*(\d+(?:\.\d+)?px)\s*\)$/i);
      if(cap)return `min(${cap[1]}, 100%)`;
      if(/^(?:calc\()?\s*(?:-\d+(?:\.\d+)?px\s*\+\s*)?100(?:d|s|l)?v[wi](?:\s*-\s*\d+(?:\.\d+)?px)?\s*\)?$/i.test(val))return '100%';
      return `min(${val.replace(/(\d)(?:d|s|l)?v[wi]\b/gi,'$1cqi')}, 100%)`;
    }
    return val.replace(/(\d)(?:d|s|l)?v[wi]\b/gi,'$1cqi');
  }

  function isSafeSvgBg(meta,body){
    let svg;
    try{svg=/;\s*base64/i.test(meta)?atob(body.trim()):decodeURIComponent(body);}catch{return false}
    if(/<script|foreignobject|javascript:|vbscript:|\bon[a-z]+\s*=|@import|expression\s*\(|(?:xlink:)?href\s*=|url\s*\(\s*["']?\s*https?:/i.test(svg))return false;
    return /^\s*<svg\b/i.test(svg);
  }
  function isSafeBgImage(val){
    let ok=true;
    const checkUrl=raw=>{
      const u=raw.trim();
      if(/^https:\/\/[^\s"'<>\\)]+$/i.test(u))return 'none';
      if(/^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/i.test(u))return 'none';
      const svg=u.match(/^data:image\/svg\+xml([^,]*),([\s\S]+)$/i);
      if(svg&&isSafeSvgBg(svg[1],svg[2]))return 'none';
      ok=false;return 'bad';
    };
    const cleaned=val
      .replace(/url\(\s*"([^"]*)"\s*\)/gi,(_,u)=>checkUrl(u))
      .replace(/url\(\s*'([^']*)'\s*\)/gi,(_,u)=>checkUrl(u))
      .replace(/url\(\s*([^"'\s)]+)\s*\)/gi,(_,u)=>checkUrl(u));
    if(!ok||/url\s*\(|image-set|cross-fade|element\(|expression|[\\<>@]/i.test(cleaned))return false;
    return true;
  }

  const loadedBioFonts=new Set(['serif','sans-serif','monospace','cursive','fantasy','system-ui','ui-serif','ui-sans-serif','ui-monospace','inherit','initial','unset','arial','helvetica','helvetica neue','georgia','times','times new roman','verdana','tahoma','courier','courier new','trebuchet ms','impact','comic sans ms','segoe ui','-apple-system','blinkmacsystemfont']);
  function loadBioFonts(val){
    for(const raw of val.split(',')){
      const name=raw.trim().replace(/^["']|["']$/g,'').trim();
      const key=name.toLowerCase();
      if(!name||loadedBioFonts.has(key)||!/^[a-z0-9 ]{2,40}$/i.test(name))continue;
      loadedBioFonts.add(key);
      const link=document.createElement('link');
      link.rel='stylesheet';
      link.href='https://fonts.googleapis.com/css2?family='+encodeURIComponent(name)+'&display=swap';
      (document.head||document.documentElement).append(link);
    }
  }

  // CSS stays live, but only on the sanitized elements of one Bio instance.
  // Never run author scripts, event handlers, arbitrary CSS selectors or at-rules.
  const bioIdent=/^[a-z_-][a-z0-9_-]{0,80}$/i;
  const bioId=value=>{
    const v=String(value||'').replace(/^(?:rt-bio-\d+-)+/,'');
    return /^[a-z][\w-]{0,60}$/i.test(v)?v:'';
  };
  const bioClasses=value=>String(value||'').split(/\s+/).filter(v=>bioIdent.test(v)).slice(0,100).join(' ');
  const bioNames=value=>bioIdent.test(String(value||''))?String(value):'';
  const svgUrlRefProps=new Set(['fill','stroke','filter','clip-path','mask']);
  function rewriteLocalUrlRef(val,prefix){
    const m=val.match(/^url\(\s*["']?#([^"'\s)]+)["']?\s*\)$/i);
    if(!m)return null;
    const target=bioId(m[1]);
    return target?'url(#'+prefix+target+')':null;
  }
  // CSSOM exposes empty pending-substitution longhands for background:var(...).
  // Preserve the validated shorthand instead of silently losing that paint.
  function bioDeclarations(style){
    const rows=[];
    const pending=style.getPropertyValue('background').trim();
    const hasPending=/\bvar\(/i.test(pending)&&Array.from(style).some(key=>key.startsWith('background-')&&!style.getPropertyValue(key));
    let inserted=false;
    for(const key of style){
      const val=style.getPropertyValue(key).trim();
      if(hasPending&&!val&&key.startsWith('background-')){
        if(!inserted){rows.push(['background',pending,style.getPropertyPriority('background')]);inserted=true;}
        continue;
      }
      rows.push([key,val,style.getPropertyPriority(key)]);
    }
    return rows;
  }
  function safeBioCss(style,rootOnly=false,prefix=''){
    const out=document.createElement('span').style;
    for(const [key,val,priority] of bioDeclarations(style)){
      const custom=/^--[a-z0-9_-]{1,60}$/i.test(key);
      if(rootOnly&&!custom||!custom&&!allowedStyleProps.has(key)&&key!=='content'||!val||/[<>]/.test(val))continue;
      let nextVal=val;
      if(key==='background-image'){if(!isSafeBgImage(val))continue;}
      else if(svgUrlRefProps.has(key)&&/^url\s*\(/i.test(val)){
        const ref=rewriteLocalUrlRef(val,prefix);
        if(!ref)continue;
        nextVal=ref;
      }else if(/url\s*\(|image-set|cross-fade|element\(|expression|[\\<>@]/i.test(val))continue;
      if(key==='content'&&!/^(?:none|normal|["'][^"'<>]*["'])$/i.test(nextVal))continue;
      if(key==='display'&&!/^(inline|block|inline-block|table|inline-table|table-row|table-cell|inline-flex|flex|grid|inline-grid|list-item|flow-root|table-row-group|contents|none)$/.test(nextVal))continue;
      if(key==='position'&&!/^(static|relative|absolute)$/.test(nextVal))continue;
      if(/^margin-(?:left|right|inline(?:-start|-end)?)$/.test(key)&&isBreakoutMargin(nextVal))continue;
      out.setProperty(key,fitViewportUnits(key,nextVal),priority);
      if(key==='font-family')loadBioFonts(nextVal);
      if(key==='width'&&hasVw(nextVal))out.setProperty('max-width','100%');
    }
    return out.cssText;
  }
  function bioSelectorParts(selector){
    const parts=[];let start=0,depth=0,quote='';
    for(let i=0;i<selector.length;i++){
      const ch=selector[i];
      if(quote){if(ch===quote)quote='';continue;}
      if(ch==='"'||ch==="'"){quote=ch;continue;}
      if(ch==='('||ch==='[')depth++;
      if(ch===')'||ch===']')depth--;
      if(ch===','&&!depth){parts.push(selector.slice(start,i).trim());start=i+1;}
    }
    parts.push(selector.slice(start).trim());return parts;
  }
  const bioSimplePseudos=new Set('checked hover active focus focus-within focus-visible target open first-child last-child only-child empty first-of-type last-of-type only-of-type enabled disabled indeterminate'.split(' '));
  function rewriteBioSelector(selector,bioPrefix){
    if(!selector||selector.length>500||/[\\{};<>]/.test(selector.replaceAll('>','')))return null;
    // A small CSS selector grammar; class/id tokens target inert, namespaced Bio data
    // attributes instead of any of the application's own classes or IDs.
    const token=/\s+|[>+~,*()]|[#.][-a-z_][\w-]*|\[(?:open|checked|type|id|class|for|name)(?:\s*(?:~=|=)\s*(?:"[-\w ]+"|'[-\w ]+'|[-\w]+))?\s*\]|::(?:before|after|marker)(?![\w-])|:(?:nth-child|nth-last-child|nth-of-type|nth-last-of-type)\(\s*(?:odd|even|[+\-\d n]+)\s*\)|:(?:not|is|where|has)\(|:[a-z-]+|[a-z][\w-]*/iy;
    let pos=0,out='';
    while(pos<selector.length){
      token.lastIndex=pos;const match=token.exec(selector);
      if(!match)return null;
      const t=match[0];pos=token.lastIndex;
      if(t[0]==='.'||t[0]==='#'){
        if(!bioIdent.test(t.slice(1)))return null;
        out+=t[0]==='.'?'[data-rt-bio-class~="'+t.slice(1)+'"]':'#'+bioPrefix+t.slice(1);
      }else if(t[0]==='['){
        const m=t.match(/^\[(open|checked|type|id|class|for|name)\s*(?:(~=|=)\s*["']?([-\w ]+)["']?)?\s*\]$/i);
        if(!m)return null;
        const key=m[1].toLowerCase(),op=m[2],val=m[3]?.trim();
        if(['open','checked'].includes(key)){if(op)return null;out+='['+key+']';}
        else if(key==='type'){if(op!=='='||!['radio','checkbox','text','button'].includes(val))return null;out+='[type="'+val+'"]';}
        else{if(!op||!val||!val.split(' ').every(v=>bioIdent.test(v)))return null;out+='[data-rt-bio-'+key+op+'"'+val+'"]';}
      }else if(t[0]===':'&&!t.startsWith('::')&&!t.includes('(')){
        if(!bioSimplePseudos.has(t.slice(1).toLowerCase()))return null;out+=t;
      }else if(/^[a-z]/i.test(t)){
        if(!allowedBio.has(t.toUpperCase())&&!allowedSvgTags.has(t.toLowerCase()))return null;out+=t;
      }else out+=t;
    }
    return out;
  }
  function collectBioRules(root,scope,bioPrefix){
    const plain=[],scoped=[];let count=0;
    if(typeof CSSStyleSheet==='undefined')return {plain:'',scoped:''};
    function scan(rules,depth=0){
      const a=[],b=[];
      if(depth>4)return [a,b];
      for(const rule of rules){
        if(++count>600)break;
        if(rule.selectorText&&rule.style){
          for(const selector of bioSelectorParts(rule.selectorText)){
            const isRoot=/^(?::root|html|body)$/i.test(selector),sel=isRoot?'':rewriteBioSelector(selector,bioPrefix);
            if(!isRoot&&!sel)continue;
            const cssPlain=safeBioCss(rule.style,isRoot,''),cssScoped=safeBioCss(rule.style,isRoot,bioPrefix);
            if(!cssPlain)continue;
            a.push(selector+'{'+cssPlain+'}');b.push(scope+(isRoot?'':' '+sel)+'{'+cssScoped+'}');
          }
        }else if(rule.type===4&&rule.cssRules&&!/<\/style/i.test(rule.conditionText)&&/^[\w\s:().,/%+\-<>=]+$/.test(rule.conditionText)){
          const [innerA,innerB]=scan(rule.cssRules,depth+1);
          if(innerA.length){a.push('@media '+rule.conditionText+'{'+innerA.join('\n')+'}');b.push('@media '+rule.conditionText+'{'+innerB.join('\n')+'}');}
        }
      }
      return [a,b];
    }
    for(const style of root.querySelectorAll('style')){
      const sheet=new CSSStyleSheet();
      try{sheet.replaceSync(style.getAttribute('data-rt-bio-rules')||style.textContent)}catch{continue}
      const [a,b]=scan(sheet.cssRules);plain.push(...a);scoped.push(...b);
    }
    return {plain:plain.join('\n'),scoped:scoped.join('\n')};
  }

  let bioSeq=0;
  function cleanBio(raw,options={}){
    const source=options.source===true;
    const bioPrefix='rt-bio-'+(++bioSeq)+'-';
    const refPrefix=source?'':bioPrefix;
    const scope='[data-rt-bio-scope="'+bioPrefix+'"]';
    const t=document.createElement('template');t.innerHTML=String(raw||'');
    // Presentation-only emoji wrappers must never become part of saved rich text.
    for(const n of t.content.querySelectorAll('span[data-rt-emoji]'))n.replaceWith(document.createTextNode(n.textContent));
    // Re-sanitizing a saved/rendered Bio must not keep the old instance's IDs.
    for(const host of t.content.querySelectorAll('[data-rt-bio-scope]'))host.replaceWith(...host.childNodes);
    const rules=collectBioRules(t.content,scope,bioPrefix);
    for(const node of t.content.querySelectorAll('*')){
      if(node.namespaceURI===SVG_NS){
        const ltag=node.localName.toLowerCase();
        if(!allowedSvgTags.has(ltag)){node.remove();continue}
        const attrs=[...node.attributes].map(a=>[a.name,a.value]);
        const css=[];
        for(const [key,val,priority] of bioDeclarations(node.style)){
          if(!allowedStyleProps.has(key)&&!/^--[a-z0-9_-]{1,60}$/i.test(key))continue;
          css.push([key,val,priority]);
        }
        for(const [k] of attrs)node.removeAttribute(k);
        const attrMap=Object.fromEntries(attrs.map(([k,v])=>[k.toLowerCase(),v]));
        if(options.inspect===true&&/^\d{1,7}$/.test(attrMap['data-rt-bio-source-index']))
          node.setAttribute('data-rt-bio-source-index',attrMap['data-rt-bio-source-index']);
        if(ltag==='animate'||ltag==='animatetransform'){
          const targetAttr=String(attrMap.attributename||'').trim().toLowerCase();
          if(!allowedSvgAnimAttrs.has(targetAttr)){node.remove();continue}
          node.setAttribute('attributeName',attrMap.attributename.trim());
        }
        const classes=bioClasses(attrMap['data-rt-bio-class']||attrMap.class);
        if(classes)node.setAttribute(source?'class':'data-rt-bio-class',classes);
        const id=bioId(attrMap['data-rt-bio-id']||attrMap.id);
        if(id){
          node.setAttribute('id',refPrefix+id);
          if(!source)node.setAttribute('data-rt-bio-id',id);
        }
        for(const [origName,rawVal] of attrs){
          const k=origName.toLowerCase(),val=String(rawVal||'').trim();
          if(!val||k==='id'||k==='class'||k==='style'||k==='attributename'||k.startsWith('data-rt-bio-')||k.startsWith('on'))continue;
          if(k==='href'||k==='xlink:href'){
            if(val.startsWith('#')){
              const target=bioId(val.slice(1));
              if(target)node.setAttribute('href','#'+refPrefix+target);
            }
            continue;
          }
          if(!allowedSvgAttrs.has(k))continue;
          if(/javascript:|vbscript:|expression\s*\(|@import/i.test(val))continue;
          if(svgUrlRefProps.has(k)&&/^url\s*\(/i.test(val)){
            const ref=rewriteLocalUrlRef(val,refPrefix);
            if(ref)node.setAttribute(origName,ref);
            continue;
          }
          if(/url\s*\(/i.test(val))continue;
          node.setAttribute(origName,val);
          if(!source&&k==='font-family')loadBioFonts(val);
        }
        for(const [key,val,priority] of css){
          if(!val)continue;
          let nextVal=val;
          if(svgUrlRefProps.has(key)&&/^url\s*\(/i.test(val)){
            const ref=rewriteLocalUrlRef(val,refPrefix);
            if(!ref)continue;
            nextVal=ref;
          }else if(/url\s*\(|image-set|cross-fade|element\(|expression|[\\<>@]/i.test(val))continue;
          node.style.setProperty(key,fitViewportUnits(key,nextVal),priority);
          if(!source&&key==='font-family')loadBioFonts(nextVal);
        }
        if(ltag==='svg'&&!node.style.getPropertyValue('max-width'))node.style.setProperty('max-width','100%');
        continue;
      }
      const tag=node.tagName;
      if(node.namespaceURI!=='http://www.w3.org/1999/xhtml'||['SCRIPT','STYLE','TEMPLATE','IFRAME','OBJECT','EMBED','FORM','NOSCRIPT'].includes(tag)){node.remove();continue}
      if(!allowedBio.has(tag)){node.replaceWith(...node.childNodes);continue}
      const attrs=Object.fromEntries([...node.attributes].map(a=>[a.name,a.value]));
      const css=[];
      for(const [key,val,priority] of bioDeclarations(node.style)){
          if(!allowedStyleProps.has(key)&&!/^--[a-z0-9_-]{1,60}$/i.test(key))continue;
          css.push([key,val,priority]);
        }
      for(const k of Object.keys(attrs))node.removeAttribute(k);
      const classes=bioClasses(attrs['data-rt-bio-class']||attrs.class);
      if(classes)node.setAttribute(source?'class':'data-rt-bio-class',classes);
      const id=bioId(attrs['data-rt-bio-id']||attrs.id);
      if(id){
        node.id=refPrefix+id;
        if(!source)node.setAttribute('data-rt-bio-id',id);
      }
      if(options.inspect===true&&/^\d{1,7}$/.test(attrs['data-rt-bio-source-index']))
        node.setAttribute('data-rt-bio-source-index',attrs['data-rt-bio-source-index']);

      let hadVwWidth=false, hadBreakoutMargin=false;
      for(const [key,val,priority] of css){
        if(!val)continue;
        let nextVal=val;
        if(key==='background-image'){if(!isSafeBgImage(val))continue;}
        else if(svgUrlRefProps.has(key)&&/^url\s*\(/i.test(val)){
          const ref=rewriteLocalUrlRef(val,refPrefix);
          if(!ref)continue;
          nextVal=ref;
        }else if(/url\s*\(|image-set|cross-fade|element\(|expression|[\\<>@]/i.test(val))continue;
        if(key==='display'&&!/^(inline|block|inline-block|table|inline-table|table-row|table-cell|inline-flex|flex|grid|inline-grid|list-item|flow-root|table-row-group|contents|none)$/.test(nextVal))continue;
        if(key==='position'&&!/^(static|relative|absolute)$/.test(nextVal))continue;
        if(key==='width'&&hasVw(nextVal))hadVwWidth=true;
        if(/^margin-(?:left|right|inline(?:-start|-end)?)$/.test(key)&&isBreakoutMargin(nextVal)){hadBreakoutMargin=true;continue;}
        node.style.setProperty(key,fitViewportUnits(key,nextVal),priority);
        if(!source&&key==='font-family')loadBioFonts(nextVal);
      }
      if(hadVwWidth){
        node.style.setProperty('max-width','100%');
        const ml=node.style.getPropertyValue('margin-left');
        const mr=node.style.getPropertyValue('margin-right');
        if(!ml||ml==='0px')node.style.setProperty('margin-left','auto');
        if(!mr||mr==='0px')node.style.setProperty('margin-right','auto');
      }
      if(hadBreakoutMargin){
        node.style.setProperty('margin-left','auto');
        node.style.setProperty('margin-right','auto');
      }
      if((hadVwWidth||hadBreakoutMargin)&&node.style.getPropertyValue('position')==='relative'&&node.style.getPropertyValue('left')==='50%'){
        node.style.removeProperty('left');
        node.style.removeProperty('right');
        if(/^translatex\(\s*-50%\s*\)$/i.test(node.style.getPropertyValue('transform')))node.style.removeProperty('transform');
      }

      for(const k of ['width','height','align','valign','cellspacing','cellpadding','colspan','rowspan','border','bgcolor','color','face']){
        if(attrs[k]&&/^[\w#%, .-]{1,60}$/.test(attrs[k]))node.setAttribute(k,attrs[k]);
      }
      if(tag==='A'){
        if(/^https?:\/\/[^\s"'<>]+$/i.test(attrs.href)){
          node.href=attrs.href;node.target='_blank';node.rel='noopener noreferrer';
        }else if(String(attrs.href||'').startsWith('#')){
          const target=bioId(attrs.href.slice(1));
          if(target)node.setAttribute('href','#'+refPrefix+target);
        }
      }
      if(tag==='IMG'){
        if(!image(attrs.src)){node.remove();continue}
        node.src=attrs.src;node.alt=attrs.alt||'';node.referrerPolicy='no-referrer';node.loading='lazy';node.decoding='async';
      }
      if('hidden' in attrs)node.hidden=true;
      if(tag==='DETAILS'&&'open' in attrs)node.open=true;
      if(tag==='INPUT'){
        const type=String(attrs.type||'').toLowerCase();
        if(type==='radio'||type==='checkbox'){
          node.type=type;
          if('checked' in attrs)node.defaultChecked=true;
          if('disabled' in attrs)node.disabled=true;
        }else{
          if(!id){node.remove();continue;}
          node.type='text';node.readOnly=true;node.tabIndex=-1;node.setAttribute('inputmode','none');
        }
      }
      if(tag==='BUTTON'){
        node.type='button';
        if('disabled' in attrs)node.disabled=true;
      }
      if(tag==='INPUT'||tag==='DETAILS'){
        const name=bioNames(attrs['data-rt-bio-name']||String(attrs.name||'').replace(/^(?:rt-bio-\d+-)+/,''));
        if(name){
          node.setAttribute('name',refPrefix+name);
          if(!source)node.setAttribute('data-rt-bio-name',name);
        }
      }
      if(tag==='LABEL'){
        const target=bioId(attrs['data-rt-bio-for']||attrs.for);
        if(target){
          node.setAttribute('for',refPrefix+target);
          if(!source)node.setAttribute('data-rt-bio-for',target);
          node.style.cursor='pointer';
        }
      }
    }

    // Second pass: contain layout inside the bio box while preserving horizontal scroll galleries
    const isScrollHost=el=>/^(?:auto|scroll)$/i.test(el.style.getPropertyValue('overflow-x'));
    const isHTrack=el=>/^(?:inline-)?flex$/i.test(el.style.getPropertyValue('display'))
      && !/^column/i.test(el.style.getPropertyValue('flex-direction'))
      && /^max-content$/i.test(el.style.getPropertyValue('width'));

    for(const node of t.content.querySelectorAll('*')){
      if(node.namespaceURI===SVG_NS)continue;
      if(isHTrack(node)){
        if(node.style.getPropertyValue('max-width')==='100%')node.style.removeProperty('max-width');
        let p=node.parentElement, hasScroll=false;
        while(p){if(isScrollHost(p)){hasScroll=true;break}p=p.parentElement;}
        if(!hasScroll&&node.parentElement){
          node.parentElement.style.setProperty('overflow-x','auto');
          node.parentElement.style.setProperty('max-width','100%');
        }
      }
      if(isScrollHost(node)){
        if(!node.style.getPropertyValue('max-width')||node.style.getPropertyValue('max-width')==='none'){
          node.style.setProperty('max-width','100%');
        }
      }
    }

    for(const node of t.content.querySelectorAll('*')){
      if(node.namespaceURI===SVG_NS)continue;
      let insideScroll=false, p=node.parentElement;
      while(p){
        if(isScrollHost(p)||isHTrack(p)){insideScroll=true;break}
        p=p.parentElement;
      }
      if(insideScroll){
        const mw=node.style.getPropertyValue('min-width');
        if(mw&&/^min\((\d+(?:\.\d+)?px),\s*100%\)$/i.test(mw)){
          node.style.setProperty('min-width',mw.replace('100%','90cqi'));
        }
        continue;
      }
      if(node.style.getPropertyValue('max-width')==='none'){
        node.style.setProperty('max-width','100%');
      }
      const w=node.style.getPropertyValue('width');
      if(/^\d+(?:\.\d+)?px$/i.test(w)&&parseFloat(w)>260&&!node.style.getPropertyValue('max-width')){
        node.style.setProperty('max-width','100%');
      }
      const mw=node.style.getPropertyValue('min-width');
      if(/^\d+(?:\.\d+)?px$/i.test(mw)&&parseFloat(mw)>260){
        node.style.setProperty('min-width',`min(${mw}, 100%)`);
      }
    }
    if(rules.plain){
      const style=document.createElement('style');
      if(source){
        style.textContent=rules.plain;
        t.content.prepend(style);
      }else{
        const host=document.createElement('div');
        host.setAttribute('data-rt-bio-scope',bioPrefix);
        host.style.cssText='position:relative;isolation:isolate;display:flow-root;max-width:100%;overflow:clip';
        host.append(...t.content.childNodes);
        style.setAttribute('data-rt-bio-rules',rules.plain);
        style.textContent=rules.scoped;
        t.content.append(style,host);
      }
    }
    return t.innerHTML;
  }
  // Recover readable, unscoped code only for a textarea, never for innerHTML.
  function bioSource(raw){
    const value=String(raw||'');
    return /data-rt-bio-(?:scope|rules|class|id|name|for)\s*=/.test(value)?cleanBio(value,{source:true}):value;
  }


  // Janitor-style reference comments are private to the display layer, not removed from prompts or storage.
  function visibleMessage(value){
    const text=String(value??'').replace(/\r\n?/g,'\n');
    const marker=/(?:^[\t ]*|[\t ])\[\/\/\][\t ]*\\?:[\t ]*#[\t ]*\(/gm;
    let cursor=0,match,result='';
    while((match=marker.exec(text))){
      result+=text.slice(cursor,match.index);
      let i=marker.lastIndex,depth=1;
      for(;i<text.length&&depth;i++){
        if(text[i]==='\\'&&i+1<text.length){i++;continue;}
        if(text[i]==='(')depth++;else if(text[i]===')')depth--;
      }
      if(depth){cursor=text.length;break;} // incomplete streaming/truncated comment
      const end=/^[\t ]*(?:\n|$)/.exec(text.slice(i));
      if(end){i+=end[0].length;if(match.index>0&&text[match.index-1]!=='\n'&&end[0].endsWith('\n'))result+='\n';}
      cursor=i;marker.lastIndex=i;
    }
    return (result+text.slice(cursor)).replace(/^[\t ]*\[\/\/\](?:[\t ]*\\?:[\t ]*#?[\t ]*)?$/gm,'');
  }
  function messageMarkdown(value,options={}){
    const text=visibleMessage(value);
    const escape=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    function inline(s){
      return s.split(/(\x60[^\x60\n]+\x60)/g).map(part=>{
        if(part.startsWith('\x60')&&part.endsWith('\x60')&&part.length>2)return '<code>'+escape(part.slice(1,-1))+'</code>';
        let html=escape(part)
          .replace(/\*\*\*([^*\n]+)\*\*\*/g,'<strong><em>$1</em></strong>')
          .replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>')
          .replace(/\*([^*\n]+)\*/g,'<em>$1</em>')
          .replace(/(^|[\s(])__([^_\n]+)__(?=$|[\s.,!?;:)])/g,'$1<strong>$2</strong>')
          .replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s.,!?;:)])/g,'$1<em>$2</em>')
          .replace(/~~([^~\n]+)~~/g,'<s>$1</s>');
        if(options.dialogue)html=html.replace(/(«[^»]+»|"[^"\n]+")/g,'<span class="chat-dialogue">$1</span>');
        return html;
      }).join('');
    }
    const result=[],paragraph=[],items=[];let list='',fence=null;
    function flushParagraph(){if(paragraph.length){result.push('<p class="rt-chat-paragraph">'+paragraph.map(inline).join('<br>')+'</p>');paragraph.length=0;}}
    function flushList(){if(list){result.push('<'+list+'>'+items.map(x=>'<li>'+inline(x)+'</li>').join('')+'</'+list+'>');items.length=0;list='';}}
    for(const line of text.split('\n')){
      if(fence!==null){if(/^\s*\x60{3,}\s*$/.test(line)){result.push('<pre><code>'+escape(fence.join('\n'))+'</code></pre>');fence=null;}else fence.push(line);continue;}
      if(/^\s*\x60{3,}/.test(line)){flushParagraph();flushList();fence=[];continue;}
      if(!line.trim()){flushParagraph();flushList();continue;}
      const bullet=/^\s*([-+*]|\d+[.)])\s+(.+)$/.exec(line);
      const heading=/^\s*(#{1,6})\s+(.+)$/.exec(line),quote=/^\s*>\s?(.*)$/.exec(line);
      if(bullet){flushParagraph();const type=/^\d/.test(bullet[1])?'ol':'ul';if(list!==type){flushList();list=type;}items.push(bullet[2]);continue;}
      flushList();
      if(/^\s*(?:\*{3,}|-{3,}|_{3,})\s*$/.test(line)){flushParagraph();result.push('<hr>');continue;}
      if(heading){flushParagraph();const n=heading[1].length;result.push('<h'+n+'>'+inline(heading[2])+'</h'+n+'>');continue;}
      if(quote){flushParagraph();result.push('<blockquote>'+inline(quote[1])+'</blockquote>');continue;}
      paragraph.push(line);
    }
    if(fence!==null)result.push('<pre><code>'+escape(fence.join('\n'))+'</code></pre>');
    flushParagraph();flushList();return result.join('');
  }

  // Render model HTML without interpreting ordinary narrative or code as markup.
  function messageRich(value,options={}){
    const text=visibleMessage(value);
    const htmlHint=/<(?:div|p|span|section|article|header|footer|main|aside|table|thead|tbody|tr|td|th|ul|ol|li|blockquote|h[1-6]|strong|em|b|i|u|s|small|font|br|hr|img|a|details|summary|figure|svg|style)\b[^>]*>/i;
    const blockTags=new Set('DIV P SECTION ARTICLE HEADER FOOTER MAIN ASIDE NAV TABLE THEAD TBODY TR TD TH UL OL LI BLOCKQUOTE H1 H2 H3 H4 H5 H6 HR DETAILS SUMMARY FIGURE FIGCAPTION PRE STYLE SVG CENTER'.split(' '));
    let serial=0,prefix='RTHTMLSLOT';
    while(text.includes(prefix))prefix+='X';
    const wrap=raw=>{
      const safe=cleanBio(raw);
      return safe?'<div class="rt-chat-rich-fragment">'+safe+'</div>':'';
    };
    function mixed(raw){
      if(!htmlHint.test(raw))return messageMarkdown(raw,options);
      const inlineCode=new Map(),inlineHtml=new Map();
      const token=()=>prefix+(++serial)+'END';
      // Code written between backticks must remain text, including HTML examples.
      const source=raw.replace(/\x60[^\x60\n]+\x60/g,part=>{const k=token();inlineCode.set(k,part);return k;});
      const template=document.createElement('template');template.innerHTML=source;
      let plain='',html='',out='';
      const restore=(value,map)=>{for(const [k,v] of map)value=value.split(k).join(v);return value;};
      const restoreCode=value=>restore(value,inlineCode);
      const restoreHtmlCode=value=>{for(const [k,v] of inlineCode)value=value.split(k).join('<code>'+v.slice(1,-1).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')+'</code>');return value;};
      const flushPlain=()=>{if(plain.trim())out+=restore(messageMarkdown(restoreCode(plain),options),inlineHtml);plain='';};
      const flushHtml=()=>{if(html.trim())out+=wrap(restoreHtmlCode(html));html='';};
      for(const node of [...template.content.childNodes]){
        if(node.nodeType===3){
          const value=node.textContent||'';
          if(html&& !value.trim()){html+=value;continue;}
          flushHtml();plain+=value;continue;
        }
        if(node.nodeType!==1)continue;
        const tag=node.tagName.toUpperCase();
        if(blockTags.has(tag)||node.namespaceURI==='http://www.w3.org/2000/svg'||tag==='SCRIPT'||tag==='IFRAME'||tag==='OBJECT'||tag==='FORM'||tag==='EMBED'||tag==='TEMPLATE'){
          flushPlain();html+=node.outerHTML;continue;
        }
        if(html){html+=node.outerHTML;continue;}
        const k=token(),safe=cleanBio(restoreHtmlCode(node.outerHTML));
        if(safe){inlineHtml.set(k,'<span class="rt-chat-rich-inline">'+safe+'</span>');plain+=k;}
      }
      flushPlain();flushHtml();return out;
    }
    const fences=/^ {0,3}(\x60{3,})([^\n]*)\n/gm;
    let cursor=0,out='',match;
    while((match=fences.exec(text))){
      const end=new RegExp('^ {0,3}\\x60{'+match[1].length+',}[\\t ]*$', 'gm');
      end.lastIndex=fences.lastIndex;const close=end.exec(text);
      if(!close)return out+mixed(text.slice(cursor,match.index))+messageMarkdown(text.slice(match.index),options);
      out+=mixed(text.slice(cursor,match.index));
      const body=text.slice(fences.lastIndex,close.index),language=match[2].trim().toLowerCase();
      out+=/^(?:html?|xml)$/.test(language)&&htmlHint.test(body)?wrap(body):messageMarkdown(text.slice(match.index,end.lastIndex),options);
      cursor=end.lastIndex;fences.lastIndex=cursor;
    }
    return out+mixed(text.slice(cursor));
  }

  let questionSequence=0;
  function ask(title,body,accept,cancel='Cancel'){
    return new Promise(resolve=>{
      const dialog=document.createElement('dialog');dialog.className='rt-question';
      dialog.innerHTML='<form method="dialog"><h3></h3><p></p><footer><button type="submit" value="cancel" autofocus></button><button type="submit" value="yes"></button></footer></form>';
      const heading=dialog.querySelector('h3'),message=dialog.querySelector('p'),suffix=++questionSequence;
      heading.id='rt-question-title-'+suffix;message.id='rt-question-body-'+suffix;
      heading.textContent=title;message.textContent=body;
      dialog.setAttribute('aria-labelledby',heading.id);dialog.setAttribute('aria-describedby',message.id);
      const buttons=dialog.querySelectorAll('button');buttons[0].textContent=cancel??'';buttons[1].textContent=accept;
      if(cancel===null){buttons[0].hidden=true;buttons[0].removeAttribute('autofocus');buttons[1].autofocus=true;}
      dialog.onclick=e=>{
        if(e.target!==dialog)return;
        const r=dialog.getBoundingClientRect();
        if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close('cancel');
      };
      dialog.oncancel=e=>{e.preventDefault();dialog.close('cancel');};
      dialog.onclose=()=>{dialog.remove();resolve(dialog.returnValue==='yes')};
      document.body.append(dialog);dialog.showModal();
    });
  }
  function isShopPage(){return document.body?.classList.contains('rt-shop-page');}
  function siteNotice(title,body){
    if(isShopPage())return ask(title,body,'OK',null);
    alert(body);
  }
  async function checkLink(e){
    const link=e.target.closest?.('a[href]');
    if(!link||!/^https?:$/.test(link.protocol)||e.button===2||link.closest('#bioLivePreview[data-rt-inspect="true"]'))return;
    if(link.closest('[contenteditable="true"]')){e.preventDefault();return}
    const dest=link.href;
    if(link.origin===location.origin&&!link.closest('.rt-bio,#bioRichContent,#fsBioContent,#bioLivePreview,#bioVisualEditor,.post-content,.post-body,.rt-post-content'))return;
    e.preventDefault();e.stopImmediatePropagation();
    if(await ask('Open link?',dest,'Open link'))window.open(dest,'_blank','noopener,noreferrer');
  }
  for(const name of ['click','auxclick'])document.addEventListener(name,checkLink,true);

  let popup,source,openTimer,closeTimer;
  function dismiss(){clearTimeout(openTimer);clearTimeout(closeTimer);popup?.remove();popup=source=null}
  function showBio(box){
    dismiss();source=box;
    const rect=box.getBoundingClientRect();
    popup=document.createElement('div');popup.className='rt-bio rt-hover-bio';popup.tabIndex=0;
    const color=box.dataset.bioColor;
    if(/^#[0-9a-f]{6}$/i.test(color)){
      popup.style.backgroundColor=color;
      const [r,g,b]=color.slice(1).match(/../g).map(x=>parseInt(x,16));
      if(.299*r+.587*g+.114*b>255*.58)popup.style.color='#19141b';
    }
    popup.innerHTML=cleanBio(box.innerHTML);
    document.body.append(popup);
    const space=Math.max(rect.top,innerHeight-rect.bottom);
    popup.style.maxHeight=Math.min(innerHeight*.68,Math.max(180,space-16))+'px';
    const {width,height}=popup.getBoundingClientRect();
    popup.style.left=Math.max(8,Math.min(innerWidth-width-8,rect.left+(rect.width-width)/2))+'px';
    popup.style.top=Math.max(8,Math.min(innerHeight-height-8,rect.top>=height+5?rect.top-height-4:rect.bottom+4))+'px';
    popup.onmouseenter=()=>clearTimeout(closeTimer);
    popup.onmouseleave=()=>{closeTimer=setTimeout(dismiss,180)};
  }
  document.addEventListener('pointerover',e=>{
    const box=e.target.closest('.rt-excerpt');
    if(!box||e.pointerType==='touch'||box.contains(e.relatedTarget))return;
    clearTimeout(closeTimer);clearTimeout(openTimer);
    if(source!==box)openTimer=setTimeout(()=>showBio(box),250);
  });
  document.addEventListener('pointerout',e=>{
    const box=e.target.closest('.rt-excerpt');
    if(box&&!box.contains(e.relatedTarget)){clearTimeout(openTimer);closeTimer=setTimeout(dismiss,180)}
  });
  document.addEventListener('click',e=>{
    const box=e.target.closest('.rt-excerpt');
    if(box&&!e.target.closest('a')){e.stopImmediatePropagation();if(source===box)dismiss();else showBio(box)}
    else if(!popup?.contains(e.target))dismiss();
  },true);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape')dismiss();
    if(e.target.matches?.('.rt-excerpt')&&['Enter',' '].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();showBio(e.target);popup.focus()}
  },true);
  window.addEventListener('scroll',dismiss,{passive:true});
  window.addEventListener('resize',dismiss);
  function resetFormatting(editor){
    const sel=getSelection();
    if(!sel.rangeCount||!editor.contains(sel.anchorNode)||!editor.contains(sel.focusNode))return;
    if(!sel.isCollapsed){
      const range=sel.getRangeAt(0);
      for(const node of editor.querySelectorAll('[style],[border],[bgcolor],[color]')){
        if(!range.intersectsNode(node))continue;
        // A border belongs to the entire element. Keep surrounding table layouts intact.
        const whole=sel.containsNode(node,false)||range.toString().trim()===node.textContent.trim();
        if(!whole&&!node.matches('span,font,b,i,strong,em,mark,u,s'))continue;
        for(const key of ['border','outline','box-shadow','text-shadow','-webkit-text-stroke'])node.style.removeProperty(key);
        node.removeAttribute('border');
        if(whole){
          node.style.removeProperty('color');node.style.removeProperty('background');
          node.removeAttribute('bgcolor');node.removeAttribute('color');
        }
      }
    }
    document.execCommand('removeFormat',false,null);
    editor.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function cardBio(c,cls){
    const color=/^#[0-9a-f]{6}$/i.test(c.cardColor)?c.cardColor:'';
    return '<div class="rt-bio rt-excerpt '+cls+'" data-bio-color="'+color+'" tabindex="0" aria-label="Preview bio">'+(c.bioHtml?cleanBio(visibleMessage(c.bioHtml)):visibleMessage(c.description).replaceAll('&','&amp;').replaceAll('<','&lt;'))+'</div>';
  }

  function rich(raw,bio=false){
    if(bio)return cleanBio(raw);
    const t=document.createElement('template');t.innerHTML=String(raw||'');
    for(const node of t.content.querySelectorAll('*')){
      const tag=node.tagName;
      if(!['B','P','STRONG','I','EM','U','S','SPAN','BR','DIV','UL','OL','LI','BLOCKQUOTE','H2','H3','PRE','CODE'].includes(tag)){
        node.replaceWith(document.createTextNode(node.textContent));continue;
      }
      for(const a of [...node.attributes])node.removeAttribute(a.name);
    }
    return t.innerHTML;
  }
  async function activity(rows,kind){
    if(!rows.length)return rows;
    const counts=await rpc('rt_activity',{ids:rows.map(r=>r.id),kind});
    for(const row of rows){
      const stats=counts[row.id];
      if(!stats)continue;
      if(kind==='post')Object.assign(row,stats);
      else Object.assign(row,{stats,messagesCount:stats.messages,chatsCount:stats.chats,chats7d:stats.chats7d,messages7d:stats.messages7d,likesCount:stats.likes,liked:stats.liked,permanentTokens:typeof stats.permanentTokens==='number'?stats.permanentTokens:row.permanentTokens});
    }
    return rows;
  }
  function cardBioData(raw){
    if(!raw)return {bioHtml:'',description:''};
    const t=document.createElement('template');
    const bioHtml=cleanBio(raw);
    t.innerHTML=(bioHtml||String(raw||'')).replace(/<br>|<\/(p|div|li|h2|h3)>/gi,' ');
    t.content.querySelectorAll('style').forEach(node=>node.remove());
    const description=Array.from(visibleMessage(t.content.textContent).replace(/\s+/g,' ').trim().slice(0,960)).slice(0,480).join('');
    return {bioHtml,description};
  }
  function card(c){
    const {bioHtml,description}=cardBioData(c.bio_html);
    const emojis=Object.fromEntries((c.character_tags||[]).filter(x=>x.tags?.name).map(x=>[x.tags.name,x.tags.emoji||null]));
    const active=c.is_public&&(!c.publish_at||Date.parse(c.publish_at)<=Date.now());
    return {description,emojis,messagesCount:c.scheduled_messages||0,publishedAt:c.publish_at||c.created_at,authorAvatarUrl:image(c.profiles?.avatar_url),authorDisplayName:c.profiles?.display_name,authorAvatar:image(c.profiles?.avatar_url),id:c.id,authorId:c.user_id,author:c.profiles?.username||'creator',name:c.name,chatName:c.chat_name,
      avatarUrl:image(c.avatar_url),imageUrl:image(c.avatar_url),bioHtml,ratingType:c.rating_type,totalTokens:Number.isFinite(c.total_tokens)?Math.max(0,c.total_tokens):null,permanentTokens:Number.isFinite(c.permanent_tokens)?Math.max(0,c.permanent_tokens):null,
      cardColor:/^#[0-9a-f]{6}$/i.test(c.card_color)?c.card_color:'#122D23',createdAt:c.created_at,updatedAt:c.updated_at,
      isPublic:active,settings:{isPublic:active,allowDownload:!!c.character_definitions?.allow_download,
        showDefinition:!!c.character_definitions?.is_visible},status:active?'public':c.is_public?'scheduled':'private',
      scheduledPublishAt:active?null:c.publish_at,tags:[...(c.character_tags||[])].sort((a,b)=>a.position-b.position).map(t=>t.tags?.name).filter(Boolean),
      definition:c.character_definitions||{},soundtrack:c.soundtrack,editorLayout:c.editor_layout};
  }
  const cardQuery='characters?select=*,profiles!characters_user_id_fkey(username),character_tags!character_tags_character_id_fkey(position,tags!character_tags_tag_id_fkey(name,emoji,is_core))';
  const cardFields='id,user_id,name,chat_name,bio_html,rating_type,card_color,created_at,updated_at,is_public,publish_at,total_tokens';
  const compactCards=cardQuery.replace('*,',cardFields+',');
  const first=a=>a?.[0]||fail(404);
  const uuid=s=>/^[a-f0-9-]{36}$/i.test(s)?s:fail(400);
  function byHandle(raw){
    const handle=decodeURIComponent(raw).replace(/^@/,'');
    if(/^[0-9a-f-]{36}$/i.test(handle))return 'id=eq.'+uuid(handle);
    if(!/^[a-z0-9_]{3,24}$/i.test(handle))fail(400);
    return 'username=ilike.'+enc(handle.replaceAll('_','\\_'));
  }
  async function allRows(path){
    const rows=[];
    for(;;){
      const page=await db(path+'&limit=100&offset='+rows.length);
      rows.push(...page);
      if(page.length<100)return rows;
    }
  }
  // Catalogue pagination: only the current page needs rich bios and protected portraits.
  // Cache is account/version scoped, in memory, and bounded; no media is written to storage.
  const catalogCache=new Map(),catalogPending=new Map();
  let catalogBytes=0;
  function cacheCatalog(key,value){
    const bytes=2*((value.avatarUrl||'').length+(value.bioHtml||'').length+(value.description||'').length);
    if(bytes>24*1024*1024||new RegExp(mediaRefPattern().source).test((value.avatarUrl||'')+(value.bioHtml||'')))return;
    if(catalogCache.has(key))catalogBytes-=catalogCache.get(key).bytes;
    catalogCache.delete(key);catalogCache.set(key,{value,bytes});catalogBytes+=bytes;
    while(catalogCache.size>64||catalogBytes>24*1024*1024){
      const oldest=catalogCache.keys().next().value;
      catalogBytes-=catalogCache.get(oldest).bytes;catalogCache.delete(oldest);
    }
  }
  async function catalogCards(items){
    await ready;
    const owner=session?.id||'guest',keyOf=c=>[owner,c.id,c.updatedAt||''].join(':');
    const needs=new Map(),promises=new Map();
    for(const c of items){
      if(!c||!c.catalogPreview)continue;
      const key=keyOf(c);
      if(promises.has(key))continue;
      const cached=catalogCache.get(key);
      if(cached){
        catalogCache.delete(key);catalogCache.set(key,cached);
        promises.set(key,Promise.resolve(cached.value));
      }else if(catalogPending.has(key))promises.set(key,catalogPending.get(key));
      else needs.set(key,c);
    }
    const missing=[...needs];
    for(let i=0;i<missing.length;i+=32){
      const batch=missing.slice(i,i+32);
      const ids=batch.map(([,c])=>uuid(c.id)).join(',');
      // RLS and the existing media gateway still authorize every record and file.
      const request=db('characters?select=id,avatar_display,bio_html&id=in.('+ids+')&is_public=eq.true&or=(publish_at.is.null,publish_at.lte.now)').then(rows=>new Map(rows.map(row=>[row.id,row])));
      for(const [key,c] of batch){
        const pending=request.then(rows=>{
          if((session?.id||'guest')!==owner)return null;
          const row=rows.get(c.id);
          if(!row)return null;
          const src=image(row.avatar_display);
          const value={...cardBioData(row.bio_html),avatarUrl:src,imageUrl:src};
          cacheCatalog(key,value);
          return value;
        }).finally(()=>{if(catalogPending.get(key)===pending)catalogPending.delete(key);});
        catalogPending.set(key,pending);promises.set(key,pending);
      }
    }
    return Promise.all(items.map(async c=>{
      if(!c||!c.catalogPreview)return c;
      const details=await promises.get(keyOf(c));
      return details?{...c,...details,catalogPreview:false}:null;
    }));
  }
  function profilePost(t){
    const items=Array.isArray(t.attachments)?t.attachments.filter(Boolean):[];
    return {id:t.id,isPinned:!!t.is_pinned,isOwner:t.user_id===session?.id,title:t.title,contentHtml:sanitizeRichHtml(t.content),createdAt:t.created_at,
      postTags:items.find(a=>a.kind==='tags')?.values||[],imageCarousel:items.some(a=>a.kind==='carousel'),
      attachments:items.filter(a=>image(a.url))};
  }
  // Back up legacy browser-only records before a successful list request can replace them.
  // Never infer ownership of unscoped scripts or upload them in the background.
  const recoveryJobs = new Map();
  function protectDrafts(uid, people) {
    const key = people ? 'rosethorn_personas_v1:'+uid : 'rosethorn_scripts_v1';
    if (recoveryJobs.has(key)) return recoveryJobs.get(key);
    const job = (async()=>{
      const read = k => JSON.parse(localStorage.getItem(k)||'[]');
      const local = read(key).filter(x=>x?.id && !/^[a-f0-9-]{36}$/i.test(x.id) &&
        (people || x.type==='lorebook'));
      const archive = 'rt-recover-v1:'+key;
      const saved = read(archive);
      const groups = people ? read('rosethorn_persona_groups_v1:'+uid) : [];
      let changed=false;
      for(const row of local){
        const copy = {...row};
        if(people) copy.oldGroup=groups.find(g=>g.id===row.groupId)?.name;
        const i=saved.findIndex(x=>x.id===row.id);
        if(i<0) saved.push(copy); else saved[i]=copy;
        changed=true;
      }
      if(!saved.length)return;
      const panel=document.createElement('details');
      panel.style.cssText='position:fixed;bottom:16px;left:16px;max-width:min(400px,90vw);max-height:60vh;overflow:auto;z-index:9000;padding:14px;border:1px solid #ff83b6;border-radius:16px;background:#10251f;color:#fff';
      const title=document.createElement('summary');
      title.textContent=people?'Restore local personas':'Restore local lorebooks';
      title.style.cursor='pointer';panel.append(title);
      const note=document.createElement('p');
      note.textContent='Restore only your own items. Copies will be private.';
      panel.append(note);
      const marker=x=>archive+':done:'+x.id;
      for(const x of saved){
        if(localStorage.getItem(marker(x)))continue;
        const btn=document.createElement('button');
        btn.type='button';btn.className='btn btn-outline';
        btn.style.cssText='display:block;margin:8px 0;white-space:normal;overflow-wrap:anywhere';
        const label=people?x.name:(x.title+' · '+(x.entries?.length||0)+' entries');
        btn.textContent=label;
        btn.onclick=async()=>{
          if(btn.disabled||session?.id!==uid)return;
          btn.disabled=true;
          try{
            const profile=first(await db('profiles?select=username&id=eq.'+uuid(uid)));
            const restoreMessage='Restore “'+label+'” as a private copy for @'+profile.username+'?';
            if(!(isShopPage()?await ask('Restore private copy?',restoreMessage,'Restore'):confirm(restoreMessage)))return;
            if(session?.id!==uid||persisted()?.id!==uid)fail(401);
            if(people){
              const rows=await db('personas?user_id=eq.'+uuid(uid));
              const desc=x.appearance||x.description||x.desc||'',avatar=x.avatar||x.avatar_url||'';
              if(!rows.some(p=>p.name===x.name&&(p.description||'')===desc&&(p.avatar_url||'')===avatar&&(p.pronouns||'')===(x.pronouns||''))){
                let group=null;
                if(x.oldGroup){
                  const list=await db('persona_groups?user_id=eq.'+uuid(uid));
                  group=list.find(g=>g.name===x.oldGroup)||first(await db('persona_groups','POST',{user_id:uid,name:x.oldGroup}));
                }
                checkImageSize(avatar);
                await db('personas','POST',{user_id:uid,name:x.name,description:desc,avatar_url:image(avatar)||null,
                  group_id:group?.id||null,pronouns:x.pronouns||'',sort_order:Number(x.order||0),is_default:false});
              }
            }else{
              await db('scripts','POST',{user_id:uid,name:x.title||'Recovered lorebook',script_type:'lorebook',
                description:x.description||'',about_html:x.aboutHtml||'',theme_color:x.themeColor||x.theme||'#1F4D3C',
                message_depth:Math.min(10,Math.max(1,Number(x.depth)||3)),entries:x.entries||[],versions:x.versions||[],
                thumbnail_url:image(x.thumbnailUrl)||'',is_public:false,allow_copy_download:false});
            }
            try{localStorage.setItem(marker(x),'1')}catch{btn.remove();note.textContent='Restored. Storage full. Do not import this item again.';return}
            btn.remove();note.textContent='Restored. Reload the page to see your items.';
          }catch{note.textContent='Restore failed. Your local copy is still available.'}
          finally{btn.disabled=false}
        };
        panel.append(btn);
      }
      if(panel.querySelector('button'))document.body.append(panel);
      if(changed)localStorage.setItem(archive,JSON.stringify(saved));
    })();
    recoveryJobs.set(key,job);
    return job;
  }
  let paletteWrite=Promise.resolve();
  // Openings are alternative roots of the same conversation, never sequential turns.
  function chatOpenings(definition){
    const rows=Array.isArray(definition?.greetings)?definition.greetings:[];
    return rows.map((g,index)=>{
      const t=document.createElement('template');t.innerHTML=rich(g);
      return {index,content:t.content.textContent};
    }).filter(g=>g.content.trim());
  }
  async function addOpeningSwipes(cid,root,alternatives,chosen=0){
    if(!alternatives.length)return;
    const result=await rpc('rt_history',{cid,op:'reroll',args:{
      target:root,head:root,key:crypto.randomUUID().replaceAll('-',''),answers:alternatives
    }});
    const selected=[root,...result.ids][chosen]||root;
    if(result.head!==selected)await rpc('rt_history',{cid,op:'select',args:{head:result.head,target:selected}});
  }
  async function route(path,method,b,query){
    await ready;
    if(/^\/me\/(scripts|personas|persona-groups)(\/|$)/.test(path))await libraryReady;
    const uid=session?.id;
    if(uid && !preview && method==='GET'){
      if(Routes.path.endsWith('/my_personas.html') && (path==='/me/personas'||path==='/me/persona-groups'))await protectDrafts(uid,true);
      if(path==='/me/scripts' && /\/(scripts|script_editor)\.html$/.test(Routes.path))await protectDrafts(uid,false);
    }
    if(preview&&method!=='GET')fail(403);
    if(uid&&method!=='GET'&&document.documentElement.classList.contains('rt-frozen-viewer')){
      const allowed=path==='/characters'&&b?.definition||/^\/characters\/[^/]+\/like$/.test(path)||
        /^\/chats(?:\/|$)/.test(path)&&method!=='DELETE';
      if(!allowed){
        if(!document.querySelector('.rt-follow-toast')){
          const notice=document.createElement('div');notice.className='rt-follow-toast';notice.setAttribute('role','status');
          notice.textContent='❄ Frozen · Only favorites, chats and new private characters are available.';
          document.body.append(notice);setTimeout(()=>notice.remove(),3500);
        }
        fail(403);
      }
    }
    if(path==='/me/auth-methods'&&method==='GET'){
      if(!uid)fail(401);
      const u=await call('/auth/v1/user','GET',undefined,await token());
      return (u.identities||[]).filter(i=>['email','google','discord'].includes(i.provider)).map(i=>({
        provider:i.provider,label:{email:'Email',google:'Google',discord:'Discord'}[i.provider],connected:true,
        email:i.identity_data?.email||u.email,lastSignIn:i.last_sign_in_at?new Date(i.last_sign_in_at).toLocaleString():''
      }));
    }
    if(path==='/me/sessions'&&method==='GET'){
      if(!uid)fail(401);
      return rpc('rt_my_sessions');
    }
    if(path==='/me/sessions/others'||path==='/me/sessions/all'){
      if(!uid||method!=='POST')fail(403);
      const all=path.endsWith('/all');
      await call('/auth/v1/logout?scope='+(all?'global':'others'),'POST',{},await token());
      if(all){sessionStorage.removeItem('rosethorn_local_chats_v2:'+uid);save(null)}
      return {ok:true};
    }
    if(path==='/auth/me'){
      if(!uid)fail(401);
      rpc('rt_frozen',{target:uid}).then(flag=>document.documentElement.classList.toggle('rt-frozen-viewer',flag===true)).catch(()=>{});
      const headerProfile=db('profiles?select='+(Routes.path.endsWith('/profile.html')&&!params.has('user')&&!params.has('author')?columns:'id,username,display_name,avatar_url:avatar_display')+'&id=eq.'+uuid(uid)).catch(()=>null);
      let u;
      try{u=await call('/auth/v1/user','GET',undefined,await token())}
      catch(err){
        if(!session||err.status!==401)throw err;
        session.expires_at=0;
        refreshing??=(navigator.locks?navigator.locks.request(store,()=>renew(true)):renew(true)).finally(()=>refreshing=null);
        await refreshing;
        u=await call('/auth/v1/user','GET',undefined,await token());
      }
      if(u.id!==uid)fail(401);
      const p=first(await headerProfile||await db('profiles?select=id,username,display_name,avatar_url:avatar_display&id=eq.'+uuid(uid)));
      if(!preview&&['discord','google'].includes(u.app_metadata?.provider)){
        const info=await rpc('rt_handle_info').catch(()=>null);
        if(session?.id===uid){
          if(info?.pending)chooseName(u,p);
          else if(info?.email)verifyMail(u);
        }
      }
      return {user:{id:u.id,email:u.email,username:p.username,avatarUrl:image(p.avatar_url),displayName:p.display_name}};
    }
    if(path==='/reports'&&method==='POST'){
      if(!uid)fail(401);
      return {id:await rpc('rt_report',{kind:b.characterId?'character':'profile',target:b.characterId||b.targetUsername,reason_text:b.reason,detail_text:b.details||''})};
    }
    if(path==='/me/account'){
      if(!uid||method!=='DELETE'||b.confirmation!=='DELETE')fail(403);
      return {id:await rpc('rt_request_closure',{confirmation:b.confirmation})};
    }
    if(path==='/me/blocks'&&method==='GET'){
      if(!uid)fail(401);
      const rows=await allRows('blocked_users?select=profiles!blocked_users_blocked_id_fkey(username,display_name,avatar_display)&user_id=eq.'+uuid(uid)+'&order=created_at.desc');
      return rows.map(({profiles:p})=>p&&({username:p.username,displayName:p.display_name,avatarUrl:image(p.avatar_display)})).filter(Boolean);
    }
    const blockMatch=path.match(/^\/users\/([^/]+)\/block$/);
    if(blockMatch){
      if(!uid)fail(401);
      const target=first(await db('profiles?select=id&'+byHandle(blockMatch[1])));
      if(target.id===uid)fail(400);
      const filter='blocked_users?user_id=eq.'+uuid(uid)+'&blocked_id=eq.'+uuid(target.id);
      if(method==='POST'){if(!(await db(filter+'&select=blocked_id')).length)await db('blocked_users','POST',{user_id:uid,blocked_id:target.id});}
      else if(method==='DELETE')await db(filter,'DELETE');
      else fail(405);
      return {blocked:method==='POST'};
    }
    if(path==='/me/blocked-tags'){
      if(!uid)fail(401);
      const key='rosethorn_blocked_tags:'+uid;
      const normalizeTags=items=>Array.isArray(items)?[...new Set(items.filter(t=>typeof t==='string').map(tagName).filter(Boolean))].slice(0,500):[];
      const local=()=>{try{return normalizeTags(JSON.parse(localStorage.getItem(key)??localStorage.getItem('rosethorn_blocked_tags')??'[]'))}catch{return []}};
      const row=(await db('user_settings?select=account&user_id=eq.'+uuid(uid)))[0];
      const account=row?.account||{};
      const write=async tags=>{
        const next={...account,blockedTags:tags};
        if(row)await db('user_settings?user_id=eq.'+uuid(uid),'PATCH',{account:next});
        else await db('user_settings','POST',{user_id:uid,account:next});
        try{localStorage.setItem(key,JSON.stringify(tags));localStorage.removeItem('rosethorn_blocked_tags')}catch{}
        return {tags};
      };
      if(method==='PUT')return write(normalizeTags(b.tags));
      if(method!=='GET')fail(405);
      if(Array.isArray(account.blockedTags)){
        const tags=normalizeTags(account.blockedTags);
        try{localStorage.setItem(key,JSON.stringify(tags));localStorage.removeItem('rosethorn_blocked_tags')}catch{}
        return {tags};
      }
      const tags=local();
      if(tags.length)return write(tags).catch(()=>({tags}));
      return {tags:[]};
    }
    if(path==='/me/notification-settings'){
      if(!uid)fail(401);
      if(method==='GET')return {settings:(await db('rt_preferences?select=prefs'))[0]?.prefs||{}};
      await rpc('rt_save_preferences',{settings:b});return {settings:b};
    }
    if(path==='/notifications'){
      if(!uid)return [];
      const [list,preferences]=await Promise.all([db('notifications?user_id=eq.'+uuid(uid)+'&order=created_at.desc&limit=100'),db('rt_preferences?select=prefs').catch(()=>[])]);
      const reveal=preferences[0]?.prefs?.['show-followers']===true;
      for(const n of list){
        n.payload=n.payload&&typeof n.payload==='object'?{...n.payload}:{};
        if(n.kind==='follows'&&!reveal)n.payload={message:'Someone followed you.'};
        if(n.kind==='character_likes'&&typeof n.payload.message==='string')n.payload.message=n.payload.message.replace(/^@\S+ /,'Someone ');
      }
      // A visible follow notification is person-to-person, like a post reaction.
      // Keep anonymous follows anonymous, including the avatar lookup.
      const actor=n=>{
        if(n.kind==='follows'&&!reveal)return null;
        // A notification's visible author is independent of the thumbnail:
        // publications and character comments keep their bot portraits.
        // Never infer an anonymous liker/follower from the target author.
        if(n.kind==='character_likes')return null;
        const named=typeof n.payload.message==='string'?n.payload.message.match(/^@([a-z0-9_-]{1,96})(?=\s|$)/i)?.[1]:null;
        if(named)return named;
        const author=n.payload.author;
        return /^(characters|posts|follows)$/.test(n.kind)&&typeof author==='string'&&/^[a-z0-9_-]{1,96}$/i.test(author)?author:null;
      };
      async function pictures(table,key,ids){
        const values=[...new Set(ids.filter(v=>v&&/^[\w-]+$/.test(v)))];
        if(!values.length)return new Map();
        const rows=await db(table+'?select='+key+',avatar_display&'+key+'=in.('+values.join(',')+')').catch(()=>[]);
        return new Map(rows.map(row=>[row[key],image(row.avatar_display)]));
      }
      const [bots,people]=await Promise.all([pictures('characters','id',list.map(n=>n.payload.characterId)),pictures('profiles','username',list.map(actor))]);
      return list.map(n=>({id:n.id,targetCharId:n.payload.characterId,targetAuthor:n.payload.author,postId:n.payload.postId,pollId:n.payload.pollId,
        targetAwards:n.kind==='award',targetShop:n.kind==='shop_collection',targetCosmetics:n.kind==='shop_gift',shopProductId:n.kind==='shop_collection'?n.payload.shopProductId:null,notificationOwner:actor(n),
        avatar:image(n.payload.medal)||(n.kind==='shop_collection'?image(n.payload.shopImage):'')||bots.get(n.payload.characterId)||people.get(actor(n)),avatarOwner:!n.payload.characterId&&!image(n.payload.medal)?actor(n):null,text:n.payload.message,commentExcerpt:typeof n.payload.commentExcerpt==='string'?n.payload.commentExcerpt.slice(0,280):'',time:new Date(n.created_at).toLocaleString(),unread:!n.read_at}));
    }
    if(['/me/favorite-colors','/me/script-theme-colors'].includes(path)){
      if(!uid)fail(401);
      const kind=path.slice(4);
      if(method==='GET'){
        await paletteWrite.catch(()=>{});
        return (await db('rt_palettes?select=colors&kind=eq.'+kind+'&user_id=eq.'+uuid(uid)))[0]?.colors||[];
      }
      const colors=b.favoriteColors||b.colors;
      if(method!=='PUT'||!Array.isArray(colors)||colors.some(c=>!/^#[a-f0-9]{6}$/i.test(c)))fail(400);
      paletteWrite=paletteWrite.catch(()=>{}).then(()=>rpc('rt_store_palette',{p_kind:kind,p_colors:colors}));
      await paletteWrite;return colors;
    }
    if(path==='/tags')return db('tags?select=id,name,emoji,aliases');
    if(path==='/me/chat-folders'||path.startsWith('/me/chat-folders/')){
      if(!uid)fail(401);
      const table='chat_folders',id=path.split('/')[3];
      const filter=table+'?user_id=eq.'+uuid(uid);
      if(method==='GET')return db(filter+'&order=created_at');
      if(method==='POST')return first(await db(table,'POST',{name:b.name}));
      if(method==='PATCH'||method==='DELETE')return first(await db(filter+'&id=eq.'+uuid(id),method,method==='PATCH'?{name:b.name}:undefined));
      fail(405);
    }
    if(path==='/me/chats'||path==='/chats'||path.startsWith('/chats/')){
      if(!uid)fail(401);
      if(path==='/me/chats'){
        const [stats,rows,personas,[me]]=await Promise.all([rpc('rt_chat_stats').catch(()=>({})),allRows('chats?order=updated_at.desc,id'),db('personas?select=id,name,avatar_url').catch(()=>[]),db('profiles?select=username,display_name,avatar_display&id=eq.'+uuid(uid)).catch(()=>[])]);
        const byId=new Map(personas.map(p=>[p.id,p]));
        for(const row of rows){
          Object.assign(row,stats[row.id]);
          const p=byId.get(row.persona_id);
          const account=!row.persona_id&&!row.settings?.localPersonaId&&(!row.persona_name||row.persona_name==='User');
          row.persona_name=account?(me?.display_name||me?.username||'User'):(p?.name||row.persona_name);
          row.persona_avatar=image(p?.avatar_url)||image(row.persona_avatar)||(account?image(me?.avatar_display):'');
        }
        return rows;
      }
      if(path==='/chats'&&method==='POST'){
        const c=first(await db('characters?select=id,name,chat_name,avatar_url:avatar_display&id=eq.'+uuid(b.character_id)));
        const persona=/^[a-f0-9-]{36}$/i.test(b.persona_id||'')?(await db('personas?id=eq.'+uuid(b.persona_id)+'&user_id=eq.'+uuid(uid)))[0]||{}:{};
        const localPersonaId=!b.persona_id&&typeof b.settings?.localPersonaId==='string'&&b.settings.localPersonaId.trim()&&typeof b.persona_name==='string'&&b.persona_name.trim()?b.settings.localPersonaId:null;
        if(!persona.id&&!localPersonaId)fail(422);
        const greetingIndex=Math.max(0,Number.isSafeInteger(Number(b.greeting_index))?Number(b.greeting_index):0);
        const chat=first(await db('chats','POST',{character_id:c.id,character_name:c.chat_name?.trim()||c.name,
          character_avatar:image(c.avatar_url),settings:{localPersonaId:persona.id?null:localPersonaId},persona_id:persona.id||null,persona_name:persona.id?persona.name:b.persona_name.trim(),
          persona_avatar:image(persona.id?persona.avatar_url:b.persona_avatar),persona_description:(persona.id?persona.description:b.persona_description)||'',greeting_index:greetingIndex}));
        await rpc('rt_initialize_chat_openings',{cid:chat.id});
        return {chat};
      }
      const cid=uuid(path.split('/')[2]);
      const filter='chats?id=eq.'+cid+'&user_id=eq.'+uuid(uid);
      if(method==='DELETE')return first(await db(filter,'DELETE'));
      if(method==='PATCH'&&path==='/chats/'+cid){
        if('persona_id' in b&&!b.persona_id&&!(typeof b.settings?.localPersonaId==='string'&&b.settings.localPersonaId.trim()&&typeof b.persona_name==='string'&&b.persona_name.trim()))fail(422);
        const patch={};
        for(const k of ['persona_id','persona_name','persona_description','persona_avatar','settings','summary_text','folder_id','title']){
          if(k in b)patch[k]=b[k];
        }
        return first(await db(filter,'PATCH',patch));
      }
      if(method==='POST'&&path==='/chats/'+cid+'/messages'){
        await rpc('rt_turn',{cid,client_id:b.client_message_id,question:b.content,answer:b.assistant_reply||null});
      }else if(method!=='GET')fail(404);
      const chat=first(await db(filter));
      let page=await rpc('rt_history',{cid,op:'read',args:{}});
      if(chat.character_id&&!chat.settings?.openingAlternatesLoaded&&!page.head&&!page.messages?.length){
        await rpc('rt_initialize_chat_openings',{cid});
        page=await rpc('rt_history',{cid,op:'read',args:{}});
        chat.settings={...chat.settings,openingAlternatesLoaded:true,openingSeedVersion:1};
      }
      // Recover legacy chats only if the untouched opening is still the current turn.
      // Do not change established conversations, edited openings, or user-deleted swipes.
      const opening=page.messages?.length===1?page.messages[0]:null;
      if(chat.character_id&&!chat.settings?.openingAlternatesLoaded&&opening?.role==='assistant'
         &&!opening.parent_id&&opening.id===page.head&&opening.swipes?.length===1){
        try{
          const [source]=await db('characters?select=character_definitions(greetings)&id=eq.'+chat.character_id);
          const openings=chatOpenings(source?.character_definitions);
          const selected=openings.find(g=>g.index===Number(chat.greeting_index||0));
          if(selected?.content===opening.content){
            const rest=openings.filter(g=>g.index!==selected.index).map(g=>g.content);
            await addOpeningSwipes(cid,opening.id,rest);
            chat.settings={...chat.settings,openingAlternatesLoaded:true};
            await db(filter,'PATCH',{settings:chat.settings});
            page=await rpc('rt_history',{cid,op:'read',args:{}});
          }
        }catch{page=await rpc('rt_history',{cid,op:'read',args:{}});}
      }
      const messages=page.messages;
      for(const m of messages)if(m.portrait)m.persona_avatar=page.portraits[m.portrait];
      chat.head=page.head;chat.summary_text=page.memory;
      if(chat.character_id){
        const [c]=await db('characters?select=chat_name,name,bio_html,soundtrack,character_definitions(personality,scenario,examples)&id=eq.'+chat.character_id);
        chat.character_name=c?.chat_name?.trim()||c?.name||chat.character_name;
        chat.soundtrack=c?.soundtrack??null;
        chat.character_context=c?.character_definitions||{};
        chat.character_context_hidden=!c||!c.character_definitions||(Array.isArray(c.character_definitions)&&!c.character_definitions.length);
        chat.character_bio=cleanBio(c?.bio_html);
      }
      return {chat,messages};
    }
    if(path==='/me/feed'&&method==='GET'){
      if(!uid)fail(401);
      const [follows,ownRows]=await Promise.all([
        allRows('follows?select=creator_id,profiles!follows_creator_id_fkey(username,avatar_display)&user_id=eq.'+uuid(uid)+'&order=creator_id'),
        db('profiles?select=username,avatar_display&id=eq.'+uuid(uid))
      ]);
      const authors=new Map(follows.filter(f=>f.profiles).map(f=>[uuid(f.creator_id),{username:f.profiles.username,avatar:image(f.profiles.avatar_display)}]));
      const own=ownRows[0];
      if(own)authors.set(uuid(uid),{username:own.username,avatar:image(own.avatar_display)});
      for(const row of await db('blocked_users?select=blocked_id&user_id=eq.'+uuid(uid)).catch(()=>[]))authors.delete(row.blocked_id);
      const ids=[...authors.keys()],chunks=[];
      for(let i=0;i<ids.length;i+=75){
        chunks.push(allRows('posts?is_public=eq.true&or=(publish_at.is.null,publish_at.lte.now)&order=created_at.desc,id&user_id=in.('+ids.slice(i,i+75).join(',')+')'));
      }
      const rows=(await Promise.all(chunks)).flat();
      const posts=await activity(rows.map(profilePost),'post');
      return posts.map((post,i)=>({author:authors.get(rows[i].user_id)?.username||'Member',authorAvatar:authors.get(rows[i].user_id)?.avatar||'',post}));
    }
    if(path.startsWith('/me/following')){
      if(!uid)fail(401);
      if(method==='GET'){
        const rows=await allRows('follows?select=profiles!follows_creator_id_fkey(username)&user_id=eq.'+uuid(uid)+'&order=creator_id');
        return rows.map(f=>f.profiles).filter(Boolean);
      }
      const target=first(await db('profiles?select=id&'+byHandle(path.split('/').pop())));
      if(target.id===uid)fail(400);
      if(method==='PUT')await db('follows','POST',{creator_id:target.id});
      else if(method==='DELETE')await db('follows?user_id=eq.'+uuid(uid)+'&creator_id=eq.'+uuid(target.id),'DELETE');
      else fail(405);
      const toast=document.createElement('div');
      toast.className='rt-follow-toast';toast.setAttribute('role','status');
      toast.textContent=(method==='PUT'?'Following @':'Unfollowed @')+decodeURIComponent(path.split('/').pop()).replace(/^@/,'');
      document.querySelector('.rt-follow-toast')?.remove();
      document.body.append(toast);setTimeout(()=>toast.remove(),2600);
      return {ok:true};
    }
    const reaction=path.match(/^\/(characters|posts)\/([^/]+)\/(like|comments)(?:\/([^/]+))?$/);
    if(reaction){
      const kind=reaction[1]==='posts'?'post':'character',id=uuid(reaction[2]),fk=kind+'_id';
      const filter='?'+fk+'=eq.'+id;
      if(kind==='character'&&reaction[3]==='comments'){
        if(method==='DELETE')return first(await db('character_comments'+filter+'&id=eq.'+uuid(reaction[4]),'DELETE'));
        if(method==='POST'){
          const content=String(b.text||'').trim(),gif=image(b.gifUrl)||null;
          if((!content&&!gif)||content.length>600)fail(400);
          checkImageSize(gif);
          await db('character_comments','POST',{character_id:id,content:content||'\u200b',gif_url:gif});
        }
        const rows=await allRows('character_comments'+filter+'&select=*,profiles!character_comments_user_id_fkey(username,account_status,avatar_display)&order=created_at.desc,id');
        const roots=rows.map(x=>({id:x.id,authorId:x.user_id,avatar:image(x.profiles?.avatar_display),author:x.profiles?.username||'Member',authorStatus:x.profiles?.account_status,
          gifUrl:image(x.gif_url),text:x.content,time:new Date(x.created_at).toLocaleString(),color:'#ff8fbe',reactions:{},replies:[],likes:0}));
        if(uid&&roots.length){
          const events=await rpc('rt_thread',{cid:id}).catch(()=>[]);
          const handles=[...new Set(events.filter(e=>e.kind==='reply').map(e=>e.author).filter(n=>/^[a-z0-9_]{3,24}$/i.test(n)))];
          const portraits=new Map();
          for(let i=0;i<handles.length;i+=50){
            const people=await db('profiles?select=id,username,avatar_display&username=in.('+handles.slice(i,i+50).join(',')+')').catch(()=>[]);
            for(const p of people)portraits.set(p.username,p)
          }
          const nodes=new Map(roots.map(c=>[c.id,c]));
          for(const e of events){
            const root=nodes.get(e.root),parent=nodes.get(e.parent||e.root);
            if(!root||!parent)continue;
            if(e.kind==='reply'){
              const reply={id:e.id,authorId:portraits.get(e.author)?.id,avatar:image(portraits.get(e.author)?.avatar_display),author:e.author,isCreator:e.creator,replyTo:e.parent?parent.author:'',text:e.body,gifUrl:image(e.gifUrl),time:new Date(e.created).toLocaleString(),reactions:{},likes:0};
              nodes.set(e.id,reply);root.replies.push(reply);
            }else if(e.kind==='pin')root.pinned=true;
            else{
              const r=parent.reactions[e.body]??={count:0,active:false};
              r.count++;parent.likes++;r.active||=e.active;
            }
          }
        }
        return roots;
      }
      if(!uid)fail(401);
      if(reaction[3]==='like'&&method==='POST'){
        const table=kind+'_likes',own=table+filter+'&user_id=eq.'+uuid(uid);
        const liked=(await db(own)).length>0;
        if(liked)await db(own,'DELETE');
        else await db(table,'POST',{[fk]:id});
        const [row]=await activity([{id}],kind);
        return {...row,liked:!liked};
      }
      if(kind!=='post'||reaction[3]!=='comments')fail(405);
      const target='post_comments'+filter;
      if(method==='DELETE')return first(await db(target+'&id=eq.'+uuid(reaction[4]),'DELETE'));
      let saved;
      if(method==='POST'){
        const content=String(b.text||'').trim(),gif=image(b.gifUrl)||null;
        if((!content&&!gif)||content.length>1000)fail(400);
        checkImageSize(gif);
        saved=first(await db('post_comments','POST',{post_id:id,content:content||'\u200b',gif_url:gif,parent_id:b.parentCommentId?uuid(b.parentCommentId):null}));
      }
      const rows=await allRows(target+'&select=*,profiles!post_comments_user_id_fkey(username,display_name,account_status,avatar_display),post_comment_pins(comment_id),post_comment_likes(user_id),rt_reactions(user_id,emoji)&order=created_at,id');
      const map=new Map(rows.map(x=>[x.id,{id:x.id,authorName:x.profiles?.display_name||x.profiles?.username,authorStatus:x.profiles?.account_status,
        likesCount:x.post_comment_likes?.length||0,likedByViewer:x.post_comment_likes?.some(l=>l.user_id===uid)||false,
        pinned:!!x.post_comment_pins?.comment_id,authorId:x.user_id,authorHandle:x.profiles?.username,authorAvatar:image(x.profiles?.avatar_display),
        reactions:(x.rt_reactions||[]).reduce((out,r)=>{
          const item=out[r.emoji]??={count:0,active:false};
          item.count++;if(r.user_id===uid)item.active=true;return out;
        },{}),text:x.content,gifUrl:image(x.gif_url),createdAt:x.created_at,isOwn:x.user_id===uid,replies:[]}]));
      if(saved)return {comment:map.get(saved.id),commentsCount:rows.length};
      const roots=[];
      for(const row of rows){
        const parent=map.get(row.parent_id);
        if(parent)parent.replies.push(map.get(row.id));else roots.push(map.get(row.id));
      }
      return roots.sort((a,b)=>Number(b.pinned)-Number(a.pinned));
    }
    if(path.endsWith('/books')&&method==='GET'){
      const author=uuid(query.get('author'));
      const books=await allRows('scripts?select=id,name,description,updated_at,is_public,theme_color&script_type=eq.lorebook&user_id=eq.'+author+'&is_public=eq.true&or=(publish_at.is.null,publish_at.lte.now)&order=created_at.desc,id.desc');
      return books.map(t=>({id:t.id,title:t.name,description:t.description,updatedAt:t.updated_at,themeColor:t.theme_color,isPublic:t.is_public===true}));
    }
    if(path.endsWith('/posts')&&method==='GET'&&path.split('/').length===4){
      if(!uid)fail(401);
      const author=query.has('author')?uuid(query.get('author')):path.startsWith('/profile/')?uid:first(await db('profiles?select=id&'+byHandle(path.split('/')[2]))).id;
      const posts=await allRows('posts?user_id=eq.'+uuid(author)+'&is_public=eq.true&or=(publish_at.is.null,publish_at.lte.now)&order=created_at.desc,id');
      return activity(posts.map(profilePost),'post');
    }
    if((path.endsWith('/posts')&&path.split('/').length===4)||path.startsWith('/posts/')){
      if(!uid)fail(401);
      const creating=!path.startsWith('/posts/');
      const target=creating?'posts':'posts?id=eq.'+uuid(path.split('/').pop())+'&user_id=eq.'+uuid(uid);
      if(!creating&&method==='DELETE')return first(await db(target,'DELETE'));
      if(method!==(creating?'POST':'PATCH'))fail(405);
      const existing=creating?[]:first(await db(target)).attachments;
      let attachments=Array.isArray(existing)?existing.filter(a=>a?.kind!=='tags'&&(b.imageCarousel===undefined||a?.kind!=='carousel')):[];
      if(b.imageCarousel==='true')attachments.push({kind:'carousel'});
      if(!creating&&b.keepAttachmentIndices!==undefined){
        const keep=JSON.parse(b.keepAttachmentIndices);
        if(!Array.isArray(keep)||keep.some(i=>!Number.isInteger(i)||i<0))fail(400);
        let i=0;
        attachments=attachments.filter(a=>!image(a?.url)||keep.includes(i++));
      }
      for(const src of String(b.contentHtml||'').matchAll(/data:image\/[^"'< >]+/gi))checkImageSize(src[0]);
      const tags=JSON.parse(b.postTags||'[]');
      if(Array.isArray(tags)&&tags.length)attachments.push({kind:'tags',values:[...new Set(tags.map(tagName).filter(Boolean))]});
      for(const file of b.files||[]){
        if(file.size>5242880)fail(413);
        const url=image(await prepareImage(file,1600));
        if(!url)fail(415);
        attachments.push({url,mimeType:url.slice(5,url.indexOf(';')),fileName:file.name});
      }
      return profilePost(first(await db(target,method,{content:sanitizeRichHtml(b.contentHtml),attachments,...(creating?{is_public:true}:{})})));
    }
    if(path==='/profile/me'||/^\/profiles\/[^/]+$/.test(path)){
      const handle=decodeURIComponent(path.split('/').pop()).replace(/^@/,'');
      if(path==='/profile/me'&&!uid)fail(401);
      let saved;
      if(method==='PATCH'){
        if(!uid||path!=='/profile/me')fail(403);
        const patch={display_name:b.displayName,bio:b.bio,pronouns:b.pronouns,username:b.username,
          customization:b.customization,account_status:b.accountStatus||undefined};
        checkImageSize(b.customization?.bgImageUrl);
        if('avatarUrl' in b){
          checkImageSize(b.avatarUrl);
          if(b.avatarUrl&&!image(b.avatarUrl))fail(400);
          patch.avatar_url=b.avatarUrl||null;
        }
        if(b.avatar instanceof File){
          if(b.avatar.size>5242880)fail(413);
          patch.avatar_url=image(await prepareImage(b.avatar));
        }
        saved=first(await db('profiles?id=eq.'+uuid(uid)+'&select='+columns,'PATCH',patch));
      }
      const snap=preview?await mod('preview','profiles',uuid(preview)):null;
      const profileRow=saved||snap?.profile||db('profiles?select='+columns+'&'+(path==='/profile/me'?'id=eq.'+uuid(uid):byHandle(enc(handle)))).then(first);
      const direct=path==='/profile/me'&&!snap&&method==='GET'&&!query.has('settings');
      const p=direct?{id:uid}:await profileRow;
      if(uid&&p.id!==uid&&!snap&&(await db('blocked_users?select=blocked_id&user_id=eq.'+uuid(uid)+'&blocked_id=eq.'+uuid(p.id))).length)fail(404);
      if(method==='PATCH'||query.has('settings'))return {id:p.id,displayName:p.display_name,username:p.username,avatarUrl:image(p.avatar_url),bio:p.bio,pronouns:p.pronouns,accountStatus:p.account_status,customization:p.customization,theme:p.theme,isOwner:p.id===uid};
      const own=!!snap||p.id===uid;
      const filter='user_id=eq.'+uuid(p.id)+'&is_public=eq.true&or=(publish_at.is.null,publish_at.lte.now)&order=created_at.desc,id.desc';
      const unavailable=[];
      const section=(key,request,fallback)=>request.catch(()=>{unavailable.push(key);return fallback;});
      const [stats,chars,feed,fullProfile,eventMedals,frozen,slayTags]=await Promise.all([
        section('statistics',rpc('rt_profile_summary',{author_id:p.id}),{}),
        section('characters',Promise.resolve(snap?.characters||allRows(compactCards+'&'+filter).then(rows=>upcoming(rows,p.id))).then(async rows=>{
          const items=rows.map(c=>card(c));
          await section('character statistics',activity(items,'character'));
          return rows.map((row,i)=>({row,item:items[i]}));
        }),[]),
        snap&&uid&&typeof sanitizeRichHtml==='function'?section('posts',Promise.resolve(snap?.posts||allRows('posts?'+filter)).then(async rows=>{
          const items=rows.map(profilePost);
          await section('post statistics',activity(items,'post'));
          return items;
        }),[]):[],
        profileRow,section('awards',profileMedals(p.id),[]),rpc('rt_frozen',{target:p.id}),
        db('award_catalog?select=tag&code=like.slay-*&tag=not.is.null').catch(()=>[])
      ]);
      if(direct)Object.assign(p,fullProfile);
      const slay=new Set((slayTags.length?slayTags.map(a=>a.tag):
        ['Fantasy','Non-human','Royalty','Smut','Fluff','Angst','Dead Dove']).map(t=>t.toLowerCase()));
      const counts=new Map();
      const characters=chars.map(({row:c,item})=>{
        item.author=p.username;
        if(!snap||item.isPublic)for(const {tags} of c.character_tags||[]){
          if(!tags?.is_core)continue;
          const record=counts.get(tags.name)||{name:tags.name,emoji:tags.emoji,slay:slay.has(tags.name.toLowerCase()),usageCount:0};
          record.usageCount++;
          counts.set(tags.name,record);
        }
        return item;
      });
      const popularTags=[...counts.values()].sort((a,b)=>b.usageCount-a.usageCount);
      return {id:p.id,displayName:p.display_name,username:p.username,avatarUrl:image(p.avatar_url),bio:p.bio,pronouns:p.pronouns,
        frozen,joinedAt:p.created_at,verified:p.verified,accountStatus:p.account_status,isOwner:own,statusLocked:stats.statusLocked,
        customization:p.customization||{},theme:p.theme,unavailable,
        viewer:{isAuthenticated:!!uid,isFollowing:stats.isFollowing,canInteract:!!uid&&(own||stats.isFollowing)},
        stats,characters,popularTags,eventMedals,posts:feed,
        lazyPosts:!!uid&&!snap,lazyBooks:true,lorebooks:[]};
    }
    if(path==='/me/characters'||path==='/characters'&&method==='GET'){
      const mine=path.startsWith('/me/');
      if(mine&&!uid)fail(401);
      const summary=!mine&&Routes.page==='index'&&query.get('catalog')==='summary';
      const feed=Routes.page==='polls'?compactCards.replace('(username)','(username,avatar_url:avatar_display)').replace('id,user_id','avatar_url:avatar_display,id,user_id'):compactCards.replace('(username)','(username,display_name)');
      const select=mine?compactCards.replace('id,user_id','avatar_url:avatar_display,id,user_id'):summary?feed.replace('bio_html,',''):feed;
      const includeScheduled=!mine&&query.has('tab');
      const normal=t=>tagKey(t).replace(/[-_\s]/gu,'');
      const blockedUsers=!mine&&uid?db('blocked_users?select=blocked_id&user_id=eq.'+uuid(uid)).catch(()=>[]):Promise.resolve([]);
      const blockedTags=!mine&&uid?route('/me/blocked-tags','GET',{},new URLSearchParams()).then(({tags})=>tags).catch(()=>{
        try{return JSON.parse(localStorage.getItem('rosethorn_blocked_tags:'+uid)??localStorage.getItem('rosethorn_blocked_tags')??'[]')}catch{return []}
      }):Promise.resolve([]);
      const [rows,future,blockedRows,tagRows]=await Promise.all([
        allRows(select+(mine?'&user_id=eq.'+uuid(uid):'&is_public=eq.true&or=(publish_at.is.null,publish_at.lte.now)')+'&order=created_at.desc,id'),
        includeScheduled?rpc('rt_upcoming_cards',{author:null}).catch(()=>[]):Promise.resolve([]),
        blockedUsers,blockedTags
      ]);
      const cards=includeScheduled?mergeUpcoming(rows,future):rows;
      const blocked=new Set((Array.isArray(tagRows)?tagRows:[]).map(normal)),blockedCreators=new Set(blockedRows.map(row=>row.blocked_id));
      const items=cards.map(card).filter(c=>mine||(c.isPublic||includeScheduled&&c.status==='scheduled')&&!blockedCreators.has(c.authorId)&&!c.tags.some(t=>blocked.has(normal(t)))&&Routes.matches([c.name,c.author,c.authorDisplayName,...c.tags],query.get('q')));
      if(summary)for(const item of items)if(item.status==='public')item.catalogPreview=true;
      return activity(items,'character');
    }
    const match=path.match(/^\/characters\/([^/]+)(\/publish)?$/);
    if(match||path==='/characters'){
      const id=match?uuid(match[1]):null;
      if(method==='GET'){
        if(preview){
          const snap=await mod('preview','characters',uuid(preview));
          window.rtAuthorPreview=true;
          return card({...snap.character,profiles:snap.author,character_definitions:snap.definition});
        }
        const avatarField=Routes.path.endsWith('/create_character.html')?'avatar_url':'avatar_url:avatar_display';
        const detail=compactCards.replace('(username)','(username,avatar_url:avatar_display)').replace('id,user_id',avatarField+',banner_url,banner_position_y,soundtrack,editor_layout,character_definitions(*),id,user_id');
        const [record,metrics,lorebooks]=await Promise.all([db(detail+'&id=eq.'+id),activity([{id}],'character').catch(()=>[{}]),rpc('rt_linked_lorebooks',{cid:id}).catch(()=>null)]);
        const item=card(first(record));
        const definitionTokenCounts=!item.settings.showDefinition?await rpc('rt_definition_token_counts',{cid:id}).catch(()=>null):null;
        return {...item,...metrics[0],bannerUrl:image(record[0].banner_url),bannerPositionY:record[0].banner_position_y,lorebooks,definitionTokenCounts};
      }
      if(!uid)fail(401);
      const filter='characters?id=eq.'+id+'&user_id=eq.'+uuid(uid);
      if(method==='DELETE')return first(await db(filter,'DELETE'));
      if(method==='PATCH'&&id&&'bannerUrl' in b){
        const src=image(b.bannerUrl);
        if(b.bannerUrl&&!src)fail(400);
        checkImageSize(src);
        return first(await db(filter+'&select=id','PATCH',{banner_url:src||null,banner_position_y:Math.round(b.bannerPositionY??35)}));
      }
      if(method==='PATCH'&&id&&('allowDownload' in b||'showDefinition' in b)){
        first(await db(filter+'&select=id'));
        const flags={};
        if('allowDownload' in b)flags.allow_download=!!b.allowDownload;
        if('showDefinition' in b)flags.is_visible=!!b.showDefinition;
        return first(await db('character_definitions?character_id=eq.'+id,'PATCH',flags));
      }
      if(b.name&&b.definition){
        checkImageSize(b.avatarUrl);
        for(const m of String(b.bioHtml||'').matchAll(/data:image\/[^"'<>\s]+/gi))checkImageSize(m[0]);
        return {id:await rpc(b.importedLorebooks?.length?'rt_save_character_with_lorebooks':'rt_save_character',{cid:id,doc:b})};
      }
      const patch={};
      if('isPublic' in b||'scheduledPublishAt' in b){
        patch.is_public=!!(b.isPublic||b.scheduledPublishAt);
        patch.publish_at=b.scheduledPublishAt||null;
      }
      if(!Object.keys(patch).length)fail(400);
      const result=first(await db(filter+'&select=id,is_public,publish_at','PATCH',patch));
      try{localStorage.setItem('rt-publication',JSON.stringify({author:uid,at:Date.now()}))}catch{}
      return result;
    }
    if(path==='/me/personas'||path.startsWith('/me/personas/')){
      if(!uid)fail(401);
      const mapP=r=>({id:r.id,name:r.name,appearance:r.description||'',description:r.description||'',
        avatar:image(r.avatar_url),avatar_url:image(r.avatar_url),pronouns:r.pronouns||'',
        groupId:r.group_id||null,isDefault:!!r.is_default,order:Number(r.sort_order||0),createdAt:r.created_at});
      if(path==='/me/personas'&&method==='GET'){
        return (await allRows('personas?user_id=eq.'+uuid(uid)+'&order=sort_order.asc,created_at.asc,id')).map(mapP);
      }
      if(path==='/me/personas'&&method==='POST'){
        checkImageSize(b.avatar);
        if(b.isDefault)await db('personas?user_id=eq.'+uuid(uid)+'&is_default=eq.true','PATCH',{is_default:false});
        const row=first(await db('personas','POST',{
          name:b.name||'Unnamed Persona',description:b.appearance||b.description||'',
          avatar_url:image(b.avatar)||null,pronouns:b.pronouns||'',
          group_id:/^[a-f0-9-]{36}$/i.test(b.groupId||'')?b.groupId:null,
          is_default:!!b.isDefault,sort_order:Number(b.order||0)
        }));
        return {persona:mapP(row)};
      }
      const pm=path.match(/^\/me\/personas\/([^/]+)(\/default)?$/);
      if(pm){
        const pid=uuid(pm[1]),filt='personas?id=eq.'+pid+'&user_id=eq.'+uuid(uid);
        if(pm[2]&&method==='PUT'){
          await db('personas?user_id=eq.'+uuid(uid)+'&is_default=eq.true','PATCH',{is_default:false});
          await db(filt,'PATCH',{is_default:true});
          return {ok:true};
        }
        if(method==='DELETE'){await db(filt,'DELETE');return {ok:true};}
        if(method==='PATCH'){
          checkImageSize(b.avatar);
          if(b.isDefault)await db('personas?user_id=eq.'+uuid(uid)+'&is_default=eq.true','PATCH',{is_default:false});
          const patch={};
          if('name' in b)patch.name=b.name;
          if('appearance' in b||'description' in b)patch.description=b.appearance??b.description??'';
          if('avatar' in b)patch.avatar_url=image(b.avatar)||null;
          if('pronouns' in b)patch.pronouns=b.pronouns||'';
          if('groupId' in b)patch.group_id=/^[a-f0-9-]{36}$/i.test(b.groupId||'')?b.groupId:null;
          if('isDefault' in b)patch.is_default=!!b.isDefault;
          return {persona:mapP(first(await db(filt,'PATCH',patch)))};
        }
      }
    }
    if(path==='/me/persona-groups'||path.startsWith('/me/persona-groups/')){
      if(!uid)fail(401);
      if(path==='/me/persona-groups'&&method==='GET'){
        return {groups:await db('persona_groups?user_id=eq.'+uuid(uid)+'&order=created_at.asc')};
      }
      if(path==='/me/persona-groups'&&method==='POST'){
        return {group:first(await db('persona_groups','POST',{name:b.name||'Group'}))};
      }
      const gid=uuid(path.split('/').pop()),filt='persona_groups?id=eq.'+gid+'&user_id=eq.'+uuid(uid);
      if(method==='PATCH')return {group:first(await db(filt,'PATCH',{name:b.name||'Group'}))};
      if(method==='DELETE'){await db(filt,'DELETE');return {ok:true};}
    }
    if(path==='/me/scripts'||path.startsWith('/me/scripts/')){
      if(!uid)fail(401);
      const mapS=(s,chars=[])=>({
        id:s.id,publicId:s.is_public?s.id:undefined,title:s.name||'Untitled Script',
        type:s.script_type==='advanced'?'advanced':'lorebook',template:s.template||'basic',
        theme:s.theme_color||'#1F4D3C',themeColor:s.theme_color||'#1F4D3C',
        description:s.description||'',aboutHtml:s.about_html||'',thumbnailUrl:image(s.thumbnail_url),
        depth:Number(s.message_depth??3),code:s.rt_library_drafts?.code??s.code??'',
        entries:s.rt_library_drafts?.entries??s.entries??[],versions:s.rt_library_drafts?.versions??s.versions??[],
        characters:chars,isPublic:!!s.is_public,allowCopyDownload:!!s.allow_copy_download,
        allowComments:s.allow_comments!==false,messageCount:Number(s.message_count||0),
        updatedAt:s.updated_at,createdAt:s.created_at
      });
      if(path==='/me/scripts'&&method==='GET'){
        const [rows,links]=await Promise.all([
          allRows('scripts?select=*,rt_library_drafts(entries,versions,code)&user_id=eq.'+uuid(uid)+'&order=updated_at.desc,id'),
          db('character_scripts?select=script_id,characters(id,name,avatar_url:avatar_display)&user_id=eq.'+uuid(uid)).catch(()=>[])
        ]);
        const byScript=new Map();
        for(const l of links){
          if(!l.characters)continue;
          const arr=byScript.get(l.script_id)||[];
          arr.push({id:l.characters.id,name:l.characters.name,avatar:image(l.characters.avatar_url)});
          byScript.set(l.script_id,arr);
        }
        return rows.map(s=>mapS(s,byScript.get(s.id)||[]));
      }
      if(path==='/me/scripts'&&method==='POST'){
        checkImageSize(b.thumbnailUrl);
        const id=crypto.randomUUID();
        await rpc('rt_save_library',{owner_id:uid,request_id_in:crypto.randomUUID(),kind:'script',item:id,op:'create',payload:{
          title:b.title||'Untitled Script',type:b.type==='advanced'?'advanced':'lorebook',
          template:b.template||'basic',themeColor:b.themeColor||b.theme||'#1F4D3C',
          description:b.description||'',aboutHtml:b.aboutHtml||'',thumbnailUrl:image(b.thumbnailUrl)||'',
          depth:Number(b.settings?.depth??b.depth??3),code:b.code||'',
          entries:Array.isArray(b.entries)?b.entries:[],isPublic:!!b.isPublic,
          allowCopyDownload:!!b.allowCopyDownload
        }});
        return route('/me/scripts/'+id,'GET',{},new URLSearchParams());
      }
      const sm=path.match(/^\/me\/scripts\/([^/]+)(\/characters)?$/);
      if(sm){
        const sid=uuid(sm[1]),filt='scripts?id=eq.'+sid+'&user_id=eq.'+uuid(uid);
        if(sm[2]&&method==='PUT'){
          await db('character_scripts?script_id=eq.'+sid+'&user_id=eq.'+uuid(uid),'DELETE');
          const links=(b.characterIds||[]).filter(c=>/^[a-f0-9-]{36}$/i.test(c)).map(cid=>({script_id:sid,character_id:cid}));
          if(links.length)await db('character_scripts','POST',links);
          return {ok:true};
        }
        if(method==='GET'){
          const [row,links]=await Promise.all([
            db(filt+'&select=*,rt_library_drafts(entries,versions,code)').then(first),
            db('character_scripts?select=characters(id,name,avatar_url:avatar_display)&script_id=eq.'+sid).catch(()=>[])
          ]);
          const chars=links.filter(l=>l.characters).map(l=>({id:l.characters.id,name:l.characters.name,avatar:image(l.characters.avatar_url)}));
          return {script:mapS(row,chars)};
        }
        if(method==='DELETE'){await db(filt,'DELETE');return {ok:true};}
        if(method==='PATCH'){
          checkImageSize(b.thumbnailUrl);
          const patch={};
          if('title' in b)patch.title=b.title;
          if('type' in b)patch.type=b.type==='advanced'?'advanced':'lorebook';
          if('themeColor' in b||'theme' in b)patch.themeColor=b.themeColor||b.theme;
          if('description' in b)patch.description=b.description||'';
          if('aboutHtml' in b)patch.aboutHtml=b.aboutHtml||'';
          if('thumbnailUrl' in b)patch.thumbnailUrl=image(b.thumbnailUrl)||'';
          if('depth' in b||b.settings?.depth!=null)patch.depth=Number(b.settings?.depth??b.depth??3);
          if('code' in b)patch.code=b.code||'';
          if('entries' in b)patch.entries=Array.isArray(b.entries)?b.entries:[];
          if('versions' in b)patch.versions=Array.isArray(b.versions)?b.versions:[];
          if('isPublic' in b)patch.isPublic=!!b.isPublic;
          if('allowCopyDownload' in b)patch.allowCopyDownload=!!b.allowCopyDownload;
          if('allowComments' in b)patch.allowComments=!!b.allowComments;
          await rpc('rt_save_library',{owner_id:uid,request_id_in:crypto.randomUUID(),kind:'script',item:sid,op:'update',payload:patch});
          return route('/me/scripts/'+sid,'GET',{},new URLSearchParams());
        }
      }
    }
    fail(404);
  }
  // Restrict compatibility routing to local legacy API paths. No token is forwarded to arbitrary URLs.
  let memberRequest;
  window.fetch=async (input,opts={})=>{
    if(typeof input!=='string'||!input.startsWith('/api/'))return send(input,opts);
    const url=new URL(input,location.origin);
    if(url.pathname==='/api/auth/me'&&(!opts.method||opts.method==='GET')){
      memberRequest??=route('/auth/me','GET',{},url.searchParams);
      try{return Response.json(await memberRequest);}
      catch(e){memberRequest=null;return Response.json({}, {status:e.status||503});}
    }
    if(!/^\/api\/(auth\/me|reports|notifications|tags|(?:profile\/me|profiles\/[^/]+)(?:\/(?:posts|books))?|posts\/[^/]+(?:\/(?:like|comments(?:\/[^/]+)?))?|users\/[^/]+\/block|me\/(account|blocks|blocked-tags|notification-settings|favorite-colors|script-theme-colors|feed|auth-methods|sessions(?:\/(?:others|all))?|chats|chat-folders(?:\/[^/]+)?|characters|following(?:\/[^/]+)?|personas(?:\/[^/]+(?:\/default)?)?|persona-groups(?:\/[^/]+)?|scripts(?:\/[^/]+(?:\/(?:characters|versions|publish))?)?)|chats(?:\/[^/]+(?:\/messages)?)?|characters(?:\/[^/]+(?:\/(?:publish|like|comments(?:\/[^/]+)?))?)?)$/.test(url.pathname)){
      if(preview&&opts.method&&opts.method!=='GET')return Response.json({}, {status:403});
      return send(input,opts);
    }
    try{
      const data=opts.body instanceof FormData?{...Object.fromEntries(opts.body),files:opts.body.getAll('attachments')}:JSON.parse(opts.body||'{}');
      return Response.json(await route(url.pathname.slice(4),opts.method||'GET',data,url.searchParams));
    }catch(e){return Response.json({error:'Request failed'},{status:e.status||503});}
  };
  function pages(nav,total,current,size,go){
    const count=Math.ceil(total/size);
    nav.classList.add('rt-pages');nav.replaceChildren();nav.hidden=count<2;
    if(nav.hidden)return;
    nav.setAttribute('aria-label','Pagination');
    const button=(label,n,description)=>{
      const b=document.createElement('button');b.type='button';b.textContent=label;
      b.setAttribute('aria-label',description||'Page '+n);
      b.disabled=n<1||n>count||n===current;
      if(n===current)b.setAttribute('aria-current','page');
      b.onclick=()=>go(n);nav.append(b);
    };
    button('‹',current-1,'Previous page');
    let last=0;
    for(const n of new Set([1,current-1,current,current+1,count])){
      if(n<1||n>count)continue;
      if(n>last+1)nav.append('…');
      button(String(n),n);last=n;
    }
    button('›',current+1,'Next page');
    const summary=document.createElement('small');summary.textContent='Page '+current+' of '+count;
    nav.append(summary);
  }
  const characterPageSize=()=>30;
  function jumpToCharacterPage(count,current,go){
    const dialog=document.createElement('dialog');
    dialog.className='rt-character-jump';dialog.setAttribute('aria-labelledby','rt-character-jump-title');
    dialog.innerHTML='<form class="rt-character-jump-form"><header><strong id="rt-character-jump-title">Go to page</strong><button type="button" class="rt-character-jump-close" aria-label="Close">×</button></header><label>Enter a page number (1–'+count+'):<input type="number" inputmode="numeric" min="1" max="'+count+'" step="1" placeholder="1 – '+count+'" required></label><div class="rt-character-jump-actions"><button type="submit">Go to page</button><button type="button" class="rt-character-jump-cancel">Cancel</button></div></form>';
    const form=dialog.querySelector('form'),input=dialog.querySelector('input');
    const close=()=>dialog.close();
    dialog.querySelector('.rt-character-jump-close').onclick=close;
    dialog.querySelector('.rt-character-jump-cancel').onclick=close;
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();}});
    form.addEventListener('submit',e=>{e.preventDefault();const page=Number(input.value);if(!Number.isInteger(page)||page<1||page>count)return;close();if(page!==current)go(page);});
    document.body.append(dialog);dialog.showModal();input.focus();
  }
  function characterPages(nav,total,current,size,go){
    total=Math.max(0,Math.floor(total));
    const count=Math.ceil(total/size);
    current=Math.max(1,Math.min(current,Math.max(1,count)));
    nav.classList.add('rt-pages','rt-character-pages');
    nav.hidden=false;
    nav.setAttribute('role','navigation');
    nav.setAttribute('aria-label','Character pagination');
    nav.replaceChildren();
    if(count){
      const controls=document.createElement('div');controls.className='rt-character-page-buttons';
      const button=(label,n,description,active=false)=>{
        const b=document.createElement('button');b.type='button';
        if(label==='‹'||label==='›'){
          b.innerHTML='<svg class="rt-character-page-arrow" viewBox="-4.5 0 20 20" fill="currentColor" aria-hidden="true" focusable="false"><g transform="'+(label==='‹'?'translate(11 0) scale(-1 1) ':'')+'translate(-249 -6519)"><path d="M249.365851,6538.70769 L249.365851,6538.70769 C249.770764,6539.09744 250.426289,6539.09744 250.830166,6538.70769 L259.393407,6530.44413 C260.202198,6529.66364 260.202198,6528.39747 259.393407,6527.61699 L250.768031,6519.29246 C250.367261,6518.90671 249.720021,6518.90172 249.314072,6519.28247 L249.314072,6519.28247 C248.899839,6519.67121 248.894661,6520.31179 249.302681,6520.70653 L257.196934,6528.32352 C257.601847,6528.71426 257.601847,6529.34685 257.196934,6529.73759 L249.365851,6537.29462 C248.960938,6537.68437 248.960938,6538.31795 249.365851,6538.70769"/></g></svg>';
        }else b.textContent=label;
        b.setAttribute('aria-label',description);
        b.disabled=n<1||n>count||active;
        if(active)b.setAttribute('aria-current','page');
        b.onclick=()=>{if(!b.disabled)go(n);};
        controls.append(b);
      };
      button('‹',current-1,'Previous page');
      const width=matchMedia('(max-width: 600px)').matches?3:5;
      const start=Math.max(1,Math.min(current-Math.floor(width/2),count-width+1));
      const end=Math.min(count,start+width-1);
      const numbers=[...new Set([1,...Array.from({length:Math.max(0,end-start+1)},(_,i)=>start+i),count])].sort((a,b)=>a-b);
      let last=0;
      for(const n of numbers){
        if(n>last+1){const dots=document.createElement('button');dots.type='button';dots.className='rt-character-page-gap';dots.textContent='…';dots.setAttribute('aria-label','Go to page');dots.onclick=()=>jumpToCharacterPage(count,current,go);controls.append(dots);}
        button(String(n),n,'Page '+n,n===current);last=n;
      }
      button('›',current+1,'Next page');
      nav.append(controls);
    }
    const summary=document.createElement('span');
    summary.className='rt-character-count';
    summary.textContent=new Intl.NumberFormat('en-US').format(total)+(total===1?' character':' characters');
    summary.setAttribute('role','status');
    nav.append(summary);
    return current;
  }
  function watchPublications(author,refresh){
    let last='',dirty=false,busy=false,day=new Date().toDateString(),release;
    const update=()=>{if(document.hidden)dirty=true;else{dirty=false;refresh()}};
    addEventListener('rt-release',()=>{clearTimeout(release);release=setTimeout(update,350)});
    addEventListener('storage',e=>{
      if(e.key==='rt-publication')update();
    });
    async function check(){
      const id=author();
      if(busy||document.hidden||id===undefined)return;
      if(dirty||day!==new Date().toDateString()){day=new Date().toDateString();update();return}
      busy=true;
      try{
        const rows=await db('characters?select=id,publish_at&is_public=eq.true&or=(publish_at.is.null,publish_at.lte.now)'+(id?'&user_id=eq.'+uuid(id):'')+'&order=publish_at.desc.nullslast,created_at.desc&limit=1');
        const signature=JSON.stringify(rows);
        if(last&&signature!==last)update();
        last=signature;
      }catch{}finally{busy=false}
    }
    document.addEventListener('visibilitychange',check);
    addEventListener('pageshow',e=>{if(e.persisted)update()});
    setTimeout(check,1800);setInterval(check,20000);
  }
  async function profileMedals(id){
    const rows=await allRows('profile_awards?select=id,code,earned_at,poll_id,award_catalog(title,image_url)&revoked_at=is.null&recipient=eq.'+uuid(id)+'&order=earned_at.desc,id');
    return rows.map(a=>({id:a.id,code:a.code,title:a.award_catalog.title,imageUrl:image(a.award_catalog.image_url),
      earnedAt:a.earned_at,eventName:a.poll_id?'Poll winner':'Community award',
      description:a.poll_id?'Won a Rosethorn community vote.':'Granted by the Rosethorn team.'}));
  }
  // Durable outbox. The RPC commits data and the request receipt together.
  let libraryDb, running, retryTimer, backoff=2500;
  const waiting=new Map();
  function notice(message,retry=false){
    let el=document.getElementById('rt-sync-status');
    if(!el){
      el=document.createElement('div');el.id='rt-sync-status';el.setAttribute('role','status');
      el.style.cssText='position:fixed;z-index:2147483646;top:14px;left:50%;transform:translateX(-50%);width:max-content;max-width:90vw;background:#14291f;color:white;border:1px solid #ff85ba;border-radius:14px;padding:12px 16px;box-shadow:0 6px 24px #0006';
      document.body.append(el);
    }
    clearTimeout(el.timer);el.textContent=message;
    if(retry){
      const b=document.createElement('button');b.type='button';b.textContent='Retry';
      b.style.cssText='color:white;background:#b8175a;padding:6px 12px;border:0;border-radius:10px;margin-left:10px;cursor:pointer';
      b.onclick=flushLibrary;el.append(b);
    }else el.timer=setTimeout(()=>el.remove(),6500);
  }
  async function outbox(method,arg){
    libraryDb??=new Promise((resolve,reject)=>{
      const req=indexedDB.open('rosethorn-library-outbox',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('jobs',{keyPath:'seq',autoIncrement:true}).createIndex('owner','owner_id');
      req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result);
    });
    const database=await libraryDb;
    return new Promise((resolve,reject)=>{
      const tx=database.transaction('jobs',method==='next'?'readonly':'readwrite');
      const jobs=tx.objectStore('jobs');
      const req=method==='next'?jobs.index('owner').get(arg):jobs[method](arg);
      tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error);
    });
  }
  async function commitJob(job){
    const {seq,...params}=job;
    if(!session || session.id!==job.owner_id || persisted()?.id!==job.owner_id || preview)fail(401);
    const access=await token();
    if(session?.id!==job.owner_id || !access)fail(401);
    const id=await call('/rest/v1/rpc/rt_save_library','POST',params,access);
    if(id!==job.item)fail(503);
    reads.clear();
    return id;
  }
  let again=false;
  async function drain(){
    const uid=session?.id;
    if(!uid||preview)return;
    for(;;){
      const job=await outbox('next',uid);
      if(!job)return;
      const done=waiting.get(job.request_id_in);
      try{
        await commitJob(job);
      }catch(err){
        if(!err.status||[401,408,425,429].includes(err.status)||err.status>=500){
          notice('Saved on this device. Waiting to sync with your account.',true);
          clearTimeout(retryTimer);retryTimer=setTimeout(flushLibrary,backoff);
          backoff=Math.min(120000,backoff*2);
          return;
        }
        // Keep rejected data for manual recovery after a reload.
        const {seq,...copy}=job;
        await outbox('add',{...copy,owner_id:'rejected:'+uid});
        await outbox('delete',seq);
        waiting.delete(job.request_id_in);done?.(null);
        notice('Not synced ('+err.status+'). Check your data and permissions before saving again.');
        continue;
      }
      await outbox('delete',job.seq);
      waiting.delete(job.request_id_in);backoff=2500;
      if(done)done(job.item);
      else notice('Pending changes synced. Refresh to see the latest version.');
      if(!waiting.size)document.querySelector('#rt-sync-status button')?.parentElement.remove();
    }
  }
  function flushLibrary(){
    if(running){again=true;return running}
    clearTimeout(retryTimer);
    const run=async()=>{do{again=false;await drain()}while(again)};
    running=Promise.resolve().then(()=>navigator.locks?navigator.locks.request('rt-library-sync',run):run())
      .catch(()=>{for(const resolve of waiting.values())resolve(null);waiting.clear();notice('Sync unavailable. Check browser storage and retry.',true)})
      .finally(()=>{running=null;if(again)flushLibrary()});
    return running;
  }
  async function saveItem(kind,id,payload={},op=id?'update':'create'){
    await ready;
    const owner_id=session?.id;
    if(!owner_id||preview||owner_id!==persisted()?.id){notice('Sign in to save changes.');return null}
    if(id&&!/^[a-f0-9-]{36}$/i.test(id)){notice('Restore this local item before editing.');return null}
    const item=id||crypto.randomUUID(),request_id_in=crypto.randomUUID();
    const job={owner_id,request_id_in,kind,item,op,payload:JSON.parse(JSON.stringify(payload))};
    try{
      checkImageSize(payload.avatar);checkImageSize(payload.thumbnailUrl);
      if(payload.avatar&&!image(payload.avatar))throw Error();
    }catch{notice('Check image format and file size. Changes not saved.');return null}
    const result=new Promise(resolve=>waiting.set(request_id_in,resolve));
    try{await outbox('add',job)}
    catch{
      waiting.delete(request_id_in);
      try{return await commitJob(job)}catch{notice('Save failed. Check your connection and browser storage.');return null}
    }
    flushLibrary();
    return result;
  }
  // A second tap while offline must not enqueue a second create.
  const pendingCreates=new Map();
  function writeLibrary(kind,id,payload,op){
    if(id)return saveItem(kind,id,payload,op);
    const key=kind+JSON.stringify(payload);
    if(pendingCreates.has(key))return Promise.resolve(null);
    pendingCreates.set(key,saveItem(kind,id,payload,op).finally(()=>pendingCreates.delete(key)));
    return pendingCreates.get(key);
  }
  const libraryReady=ready.then(()=>session&&!preview?flushLibrary():undefined);
  window.addEventListener('online',flushLibrary);
  window.addEventListener('pageshow',e=>{if(e.persisted)flushLibrary()});

  // Standalone SillyTavern World Info format, shared by source view and editor.
  function exportLorebook(book){
    const words=value=>(Array.isArray(value)?value:String(value??'').split(',')).map(v=>String(v??'').trim()).filter(Boolean);
    const number=(value,fallback)=>value!=null&&Number.isFinite(Number(value))?Number(value):fallback;
    const name=String(book.title||'Lorebook'),scanDepth=Math.max(1,Math.min(100,number(book.depth??book.settings?.depth,3)));
    const entries=Object.fromEntries((book.entries||[]).map((entry,index)=>{
      const key=words(entry.keywords??entry.keysRaw??entry.key??entry.keys);
      const keysecondary=words(entry.secondaryKeys??entry.keysecondary??entry.secondary_keys);
      const comment=String(entry.title??entry.comment??entry.name??'');
      return [index,{
        uid:index,key,keysecondary,comment,content:String(entry.content??''),
        constant:!!entry.constant,selective:keysecondary.length>0,selectiveLogic:0,addMemo:!!comment,
        order:number(entry.order??entry.insertion_order,100-index),displayIndex:index,position:0,
        disable:!(entry.active??entry.enabled??!entry.disable),probability:100,useProbability:true,
        scanDepth,caseSensitive:!!(entry.caseSensitive??entry.case_sensitive),
        matchWholeWords:!!(entry.wholeWords??entry.matchWholeWords??entry.match_whole_words),
        extensions:{rosethorn:{id:String(entry.id??''),tag:String(entry.tag??entry.category??'')}}
      }];
    }));
    return {name,title:name,description:String(book.description??''),scan_depth:scanDepth,entries};
  }

  // Accept a single CSS gradient with hexadecimal stops, never URLs, variables or nested functions.
  function tagBioColor(value){
    const raw=String(value??'').trim();
    if(!raw||raw.length>1000)return null;
    const solid=/^#[0-9a-f]{6}$/i.test(raw);
    if(!solid&&(!/^(?:repeating-)?(?:linear|radial|conic)-gradient\([#a-z0-9.,%+\s-]+\)$/i.test(raw)||!CSS.supports('background-image',raw)))return null;
    const stops=(raw.match(/#(?:[\da-f]{6}|[\da-f]{3})(?![\da-f])/gi)||[]).map(hex=>hex.length===4?'#'+[...hex.slice(1)].map(c=>c+c).join(''):hex);
    if(stops.length<(solid?1:2))return null;
    const lights=stops.map(hex=>{const [r,g,b]=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255);return .299*r+.587*g+.114*b;});
    return {value:raw,hex:stops[0].toUpperCase(),gradient:!solid,light:lights.reduce((a,b)=>a+b,0)/lights.length>.58};
  }

  window.RT={
    async communityStats(){await ready;return rpc('rt_community_stats');},
    async communityGrowth(range='30d'){await ready;return rpc('rt_community_growth',{p_range:['7d','30d','all'].includes(range)?range:'30d'});},
    async communityNewsAll(){await ready;return allRows('rt_community_news?select=id,title,body,body_html,category,version,created_at&order=created_at.desc,id.desc');},
    async communityCategories(){await ready;return allRows('rt_community_news_categories?select=id,label,created_at&order=created_at.asc,id.asc');},
    async createCommunityCategory(label){
      await ready;if(preview||!session||!await RT.isAdmin())fail(403);
      const n=String(label||'').trim();if(!n||n.length>40||n.toLowerCase()==='all')fail(400);
      return db('rt_community_news_categories','POST',{label:n});
    },
    async communityNews(offset=0,limit=20){
      await ready;
      const start=Math.max(0,Math.floor(Number(offset)||0)),size=Math.min(50,Math.max(1,Math.floor(Number(limit)||20)));
      return db('rt_community_news?select=id,title,body,body_html,category,version,created_at&order=created_at.desc,id.desc&offset='+start+'&limit='+size);
    },
    async publishCommunityNews(title,body,category='features',version='',bodyHtml=null){
      await ready;if(preview||!session||!await RT.isAdmin())fail(403);
      const t=String(title||'').trim(),b=String(body||'').trim();
      if(!t||t.length>160||!b||b.length>20000)fail(400);
      const v=String(version||'').trim();if(typeof category!=='string'||!category.trim()||category.length>40||v.length>32)fail(400);
      const rich=bodyHtml==null?null:sanitizeRichHtml(String(bodyHtml)).trim();
      if(rich!==null&&(!rich||rich.length>30000000))fail(400);
      return db('rt_community_news','POST',{title:t,body:b,category,version:v||null,body_html:rich});
    },
    chatLorebooks:id=>rpc('rt_linked_lorebooks',{cid:uuid(id)}),
    async creatorLibrary(id){
      await ready;
      const owner=uuid(window.RT.owner());
      const [rows,links]=await Promise.all([
        allRows('scripts?select=id,name,script_type&user_id=eq.'+owner+'&order=name,id'),
        id?allRows('character_scripts?select=script_id&character_id=eq.'+uuid(id)+'&user_id=eq.'+owner+'&order=script_id'):[]
      ]);
      const selected=new Set(links.map(l=>l.script_id));
      return rows.map(r=>({...r,linked:selected.has(r.id)}));
    },
    saveItem:writeLibrary,libraryReady,exportLorebook,tagBioColor,
    markCharacterTag(target,c,kind='card'){
      if(!target||!c)return;
      target.dataset.rtCharacterTheme=JSON.stringify({kind,tags:Array.isArray(c.tags)?c.tags:[],color:c.cardColor||'',override:c.tagBioOverride??c.editorLayout?.tagBioOverride});
    },
    async characterTagStyles(manage=false){
      await ready;if(manage&&(preview||!session||!await RT.isAdmin()))fail(403);
      return allRows('rt_character_tag_styles?select=*'+(manage?'':'&enabled=eq.true')+'&order=priority.desc,tag.asc');
    },
    async saveCharacterTagStyle(oldTag,value){
      await ready;if(preview||!session||!await RT.isAdmin())fail(403);
      const tag=String(value.tag||'').trim().replace(/^#/,'').toLowerCase();
      if(!/^\S{2,26}$/u.test(tag)||tag.includes('#'))fail(400);
      const bio=tagBioColor(value.bio_color);if(String(value.bio_color??'').trim()&&!bio)fail(400);
      const body={tag,enabled:value.enabled!==false,priority:Math.max(-10000,Math.min(10000,Number(value.priority)||0)),bio_color:bio?.value||null,updated_at:new Date().toISOString()};
      for(const field of ['card_code','bio_code','title_code','author_code','stats_code','banner_code'])if(Object.hasOwn(value,field))body[field]=String(value[field]||'');
      if(Object.hasOwn(value,'tag_icon'))body.tag_icon=window.RTCosmetics.sanitizeTagIcon(value.tag_icon)||null;
      const rows=await db('rt_character_tag_styles'+(oldTag?'?tag=eq.'+enc(oldTag):''),oldTag?'PATCH':'POST',body);
      return first(rows);
    },
    async deleteCharacterTagStyle(tag){
      await ready;if(preview||!session||!await RT.isAdmin())fail(403);
      const rows=await db('rt_character_tag_styles?tag=eq.'+enc(tag),'DELETE');if(!rows?.length)fail(404);
    },
    async shopTryOnProfile() {
      await ready;
      if(!session)return null;
      const uid=uuid(session.id);
      const [rows,stats]=await Promise.all([
        db('profiles?select=id,username,display_name,avatar_display,bio,theme,customization&id=eq.'+uid),
        rpc('rt_profile_summary',{author_id:uid}).catch(()=>null)
      ]);
      const row=rows[0]; if(!row)return null;
      return {displayName:row.display_name||row.username,username:row.username,avatarUrl:image(row.avatar_display),bio:row.bio,stats,theme:row.theme,customization:row.customization||{}};
    },
    async shopRecipients(term,includeSelf=false) {
      await ready;
      const matches=(await rpc('rt_site_search',{term})).filter(row=>row.kind==='profile'&&(includeSelf||row.id!==session?.id));
      if(!matches.length)return [];
      const profiles=await db('profiles?select=id,avatar_display&id=in.('+matches.map(row=>uuid(row.id)).join(',')+')').catch(()=>[]);
      const avatars=new Map(profiles.map(row=>[row.id,image(row.avatar_display)]));
      return matches.map(row=>({...row,avatarUrl:avatars.get(row.id)||''}));
    },
    async shopCatalog(manage=false) {
      await ready;
      if(manage&&(preview||!session||!await RT.isAdmin()))fail(403);
      return allRows('rt_shop_products?select=id,category,name,description,price,featured,published,image_url,asset_url,avatar_square_url,avatar_round_url,bundle_id,bundle_active,style_html,style_css,presentation,created_at,archived_at&archived_at=is.null'+(manage?'':'&published=eq.true&bundle_active=eq.true')+'&order=featured.desc,created_at.desc,id');
    },
    async policyPages(){
      await ready;
      return allRows('rt_policy_pages?select=id,kicker,title,description,published_on,sort_order,sections,revision,banner_color,rules_color,banner_text_colors,rules_text_colors&order=sort_order.asc,id.asc');
    },
    async savePolicyPage(id,value,revision){
      await ready;
      if(preview||!session||!await RT.isAdmin())fail(403);
      const kicker=String(value.kicker||'').trim(),title=String(value.title||'').trim(),description=String(value.description||''),published_on=String(value.published_on||''),sort_order=Number(value.sort_order);
      if(!kicker||kicker.length>80||!title||title.length>160||description.length>12000||!/^\d{4}-\d{2}-\d{2}$/.test(published_on)||!Number.isInteger(sort_order)||sort_order<0||sort_order>100000||!Array.isArray(value.sections)||value.sections.length>100)fail(400);
      const paint=raw=>{
        const text=String(raw??'').trim();if(!text)return null;
        const color=tagBioColor(text);if(!color)fail(400);return color.value;
      };
      const textColors=raw=>{
        if(raw==null)return {};
        if(typeof raw!=='object'||Array.isArray(raw))fail(400);
        const result={};
        for(const key of ['heading','body']){
          if(!Object.hasOwn(raw,key))continue;
          if(raw[key]===null){result[key]=null;continue;}
          if(typeof raw[key]!=='string'||!/^#[0-9a-f]{6}$/i.test(raw[key]))fail(400);
          result[key]=raw[key].toLowerCase();
        }
        return result;
      };
      const sections=value.sections.map(section=>{
        const rule={title:String(section.title||'').trim(),body:String(section.body||'')};
        const color=paint(section.color);if(color)rule.color=color;
        const text=textColors(section.text_colors);if(Object.keys(text).length)rule.text_colors=text;
        return rule;
      });
      if(sections.some(section=>!section.title||section.title.length>160||section.body.length>20000)||new TextEncoder().encode(JSON.stringify(sections)).length>190000)fail(400);
      const body={kicker,title,description,published_on,sort_order,sections};
      if(Object.hasOwn(value,'banner_color'))body.banner_color=paint(value.banner_color);
      if(Object.hasOwn(value,'rules_color'))body.rules_color=paint(value.rules_color);
      if(Object.hasOwn(value,'banner_text_colors'))body.banner_text_colors=textColors(value.banner_text_colors);
      if(Object.hasOwn(value,'rules_text_colors'))body.rules_text_colors=textColors(value.rules_text_colors);
      if(id){
        const version=Number(revision);
        if(!Number.isSafeInteger(version)||version<1||version>=2147483647)fail(400);
        const rows=await db('rt_policy_pages?id=eq.'+uuid(id)+'&revision=eq.'+version,'PATCH',{...body,revision:version+1});
        if(!rows?.length)fail(409);
        return rows[0];
      }
      const rows=await db('rt_policy_pages','POST',body);
      if(!rows?.length)fail(403);
      return rows[0];
    },
    async shopBannerSlides(manage=false) {
      await ready;
      if(manage&&(preview||!session||!await RT.isAdmin()))fail(403);
      return allRows('rt_shop_banner_slides?select=id,title,description,title_code,description_code,image_url,bundle_id,bundle_ids,sort_order,published,created_at'+(manage?'':'&published=eq.true')+'&order=sort_order.asc,created_at.asc,id');
    },
    async saveShopBannerSlide(id,payload) {
      await ready;
      if(preview||!session||!await RT.isAdmin())fail(403);
      const bundleIds=[...new Set(Array.isArray(payload.bundle_ids)?payload.bundle_ids:payload.bundle_id?[payload.bundle_id]:[])];
      if(bundleIds.length>50||bundleIds.some(id=>typeof id!=='string'||!/^[a-z0-9][a-z0-9_-]{0,95}$/.test(id)))fail(400);
      const body={title:String(payload.title||'').trim(),description:String(payload.description||'').trim(),image_url:String(payload.image_url||'').trim(),bundle_id:bundleIds[0]||null,bundle_ids:bundleIds,sort_order:payload.sort_order,published:payload.published===true};
      // An older editor must not erase saved code when updating a banner.
      for(const field of ['title_code','description_code'])if(Object.hasOwn(payload,field)){
        if(typeof payload[field]!=='string'||payload[field].length>30000)fail(400);
        body[field]=payload[field];
      }
      if(!body.title||body.title.length>120||body.description.length>1000||body.image_url.length>2048||(body.image_url&&!/^https:\/\/[^\s"'<>]+$/i.test(body.image_url))||(body.bundle_id&&!/^[a-z0-9][a-z0-9_-]{0,95}$/.test(body.bundle_id))||!Number.isInteger(body.sort_order)||body.sort_order<0||body.sort_order>9999)fail(400);
      const rows=await db('rt_shop_banner_slides'+(id?'?id=eq.'+enc(uuid(id)):''),id?'PATCH':'POST',body);
      if(!Array.isArray(rows)||rows.length!==1)fail(403);
      return rows[0];
    },
    async deleteShopBannerSlide(id) {
      await ready;
      if(preview||!session||!await RT.isAdmin())fail(403);
      const rows=await db('rt_shop_banner_slides?id=eq.'+enc(uuid(id)),'DELETE');
      if(!Array.isArray(rows)||rows.length!==1)fail(403);
      return true;
    },
    async saveShopBundle(id,bundle,parts) {
      await ready;
      if(preview||!session||!await RT.isAdmin())fail(403);
      return rpc('rt_shop_save_bundle',{p_id:id,p_bundle:bundle,p_parts:parts});
    },
    async shopStaffUser(id) {
      await ready;
      if(preview||!session||!await RT.isAdmin())fail(403);
      return rpc('rt_shop_staff_user',{p_user_id:uuid(id)});
    },
    async shopStaffCredit(id,amount) {
      await ready;
      if(preview||!session||!await RT.isAdmin())fail(403);
      if(!Number.isSafeInteger(amount)||amount<1||amount>1000000000)fail(400);
      return rpc('rt_shop_staff_credit',{p_user_id:uuid(id),p_amount:amount});
    },
    async shopStaffRevoke(id,productId) {
      await ready;
      if(preview||!session||!await RT.isAdmin())fail(403);
      if(!/^[a-z0-9][a-z0-9_-]{0,95}$/.test(productId))fail(400);
      return rpc('rt_shop_staff_revoke',{p_user_id:uuid(id),p_product_id:productId});
    },
    async shopStaffArchive(productId) {
      await ready;
      if(preview||!session||!await RT.isAdmin())fail(403);
      if(!/^[a-z0-9][a-z0-9_-]{0,95}$/.test(productId))fail(400);
      return rpc('rt_shop_staff_archive',{p_product_id:productId});
    },
    async shopWardrobe() {
      await ready;
      if(preview||!session)return {balance:0,items:[]};
      return rpc('rt_shop_wardrobe');
    },
    async shopAcquire(id,recipient=null) {
      await ready;
      if(preview||!session||(recipient&&!await RT.isAdmin()))fail(403);
      return rpc('rt_shop_acquire',{p_product_id:id,p_recipient:recipient?uuid(recipient):null});
    },
    async shopApply(id,category=null) {
      await ready;
      if(preview||!session)fail(403);
      return rpc('rt_shop_apply',{p_product_id:id,p_category:category});
    },
    async shopPublicEquipped(keys) {
      await ready;
      const requested=[...new Set((Array.isArray(keys)?keys:[]).filter(key=>typeof key==='string'&&/^[a-z0-9_-]{1,96}$/i.test(key)).map(key=>key.toLowerCase()))].slice(0,100);
      return requested.length?rpc('rt_shop_public_equipped',{requested}):[];
    },
    async saveShopProduct(id,payload) {
      await ready;
      if(preview||!session||!await RT.isAdmin())fail(403);
      if(id!==null&&!/^[a-z0-9][a-z0-9_-]{0,95}$/.test(id))fail(400);
      const body={category:payload.category,name:payload.name,description:payload.description,price:payload.price,featured:payload.featured,published:payload.published,image_url:payload.image_url,asset_url:payload.asset_url,avatar_square_url:payload.avatar_square_url||'',avatar_round_url:payload.avatar_round_url||'',style_html:payload.style_html||'',style_css:payload.style_css||'',presentation:payload.presentation||{}};
      const rows=await db('rt_shop_products'+(id?'?id=eq.'+enc(id):''),id?'PATCH':'POST',body);
      if(!Array.isArray(rows)||rows.length!==1)fail(403);
      return rows[0];
    },
    async uploadShopImage(file) {
      await ready;
      if(preview||!session||!await RT.isAdmin())fail(403);
      const extensions={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'};
      const ext=extensions[file?.type];
      if(!ext||!file.size||file.size>5*1024*1024)fail(400);
      const id=crypto.randomUUID(),access=await token();
      if(!access)fail(401);
      const response=await send(mediaOrigin+'/public-upload?kind=shop-cosmetics&id='+id,{method:'POST',headers:mediaHeaders(access,file.type),body:file,credentials:'omit',redirect:'error',cache:'no-store'});
      if(!response.ok)fail(response.status);
      const {url}=await response.json();if(typeof url!=='string'||!/^https:\/\//.test(url))fail(502);
      return url;
    },
    async avatarFrames(keys) {
      await ready;
      const requested=[...new Set((Array.isArray(keys)?keys:[]).filter(key=>typeof key==='string'&&/^[a-z0-9_-]{1,96}$/i.test(key)).map(key=>key.toLowerCase()))].slice(0,100);
      if(!requested.length)return [];
      return rpc('rt_shop_avatar_frames',{requested});
    },
    async shopAvatarInventory() {
      await ready;
      if(!session||preview)return [];
      return db('rt_shop_avatar_inventory?select=product_id,equipped&user_id=eq.'+uuid(session.id));
    },
    async equipShopAvatar(id) {
      await ready;
      if(!session||preview)fail(403);
      if(id!==null&&(typeof id!=='string'||!/^[a-z0-9][a-z0-9_-]{0,95}$/.test(id)))fail(400);
      return rpc('rt_shop_equip_avatar',{p_product_id:id});
    },
    async shopWishlist() {
      await ready;
      if (!session || preview) fail(403);
      const rows = await db('rt_shop_wishlist?select=item_id&user_id=eq.'+uuid(session.id)+'&order=created_at.desc,item_id');
      return rows.map(row=>row.item_id);
    },
    async setShopWishlist(itemId, saved) {
      await ready;
      if (!session || preview) fail(403);
      if (typeof itemId !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,95}$/.test(itemId) || typeof saved !== 'boolean') fail(400);
      const uid = uuid(session.id);
      const filter = 'rt_shop_wishlist?user_id=eq.'+uid+'&item_id=eq.'+enc(itemId)+'&select=item_id';
      if (saved) {
        try {
          await db('rt_shop_wishlist','POST',{user_id:uid,item_id:itemId});
        } catch (error) {
          if (error.status !== 409 || !(await db(filter)).length) throw error;
        }
      } else {
        const deleted = await db(filter,'DELETE');
        if (!deleted?.length && (await db(filter)).length) fail(403);
      }
      return true;
    },
    async protectedChatReply(payload,signal){
      await ready;if(preview||!session)fail(403);
      const access=await token();if(!access)fail(401);
      return send(base+'/functions/v1/protected-chat',{method:'POST',headers:{apikey,Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify(payload),credentials:'omit',redirect:'error',cache:'no-store',signal});
    },
    // A model-independent estimate; count original prompt text, never rendered HTML.
    estimateCharacterTokens(value){
      const text=String(value??'').replace(/\r\n?/g,'\n').trim();
      return text ? Math.max(1,Math.round(new TextEncoder().encode(text).length/4)) : 0;
    },
    characterTokenLabel(total){return total==null||!Number.isFinite(Number(total))?'— tokens':'~'+Math.max(0,Number(total)).toLocaleString()+' tokens';},
    notificationDeleteButton(onClick){
      const button=document.createElement('button');
      button.type='button';button.className='rt-notif-delete';
      button.title='Delete notification';button.setAttribute('aria-label','Delete notification');
      button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7"/></svg>';
      button.addEventListener('click',event=>{event.stopPropagation();onClick()});
      return button;
    },
    characterTag(name,emoji){
      const label=String(name).replace(/^#+/,'');
      if(/^malepov$/i.test(label))return '🚹 '+label;
      if(/^fempov$/i.test(label))return '🚺 '+label;
      return emoji && !/^🏷️?$/.test(emoji) ? emoji+' '+label : '#'+label;
    },
    async resolveImage(value){
      let src=value.trim();
      if(!image(src))throw Error();
      const u=new URL(src);
      if(['ibb.co','postimg.cc'].includes(u.hostname)){
        const result=await call('/functions/v1/gallery-image','POST',{url:u.origin+u.pathname},await token());
        src=image(result.src);
        if(!src)throw Error();
      }
      const img=new Image();
      img.referrerPolicy='no-referrer';
      img.src=src;
      await img.decode();
      return src;
    },
    pollBoard:async()=>{await ready;return rpc('rt_poll_board')},
    vote:async(round,choice)=>{
      await ready;
      if(preview||!session)fail(403);
      return rpc('rt_vote',{round_id:uuid(round),choice:uuid(choice)});
    },
    templates:()=>db('bio_templates?select=id,title,html,category&order=created_at.desc'),
    templateFavorites:async()=>{await ready;if(!session||preview) return [];return (await db('bio_template_favorites?select=template_id')).map(row=>row.template_id)},
    setTemplateFavorite:async(id,enabled)=>{
      await ready;if(!session||preview)fail(403);const target=uuid(id);
      if(enabled){try{await db('bio_template_favorites','POST',{template_id:target})}catch(err){if(err.status!==409)throw err}}
      else await db('bio_template_favorites?template_id=eq.'+target,'DELETE');
    },
    async uploadPluginReference(file){
      if(!(file instanceof Blob)||file.size>5000000||!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error('Use PNG, JPG or WebP up to 5 MB.');
      return postPluginMedia('/plugin-upload',file,file.type);
    },
    async uploadPluginImage(file){
      if(!(file instanceof Blob)||file.size>5000000||!/^image\/(png|jpeg|gif|webp)$/.test(file.type))throw Error('Use PNG, JPG, GIF or WebP up to 5 MB.');
      return postPluginMedia('/plugin-upload',file,file.type);
    },
    async importPluginImage(url){
      let parsed;try{parsed=new URL(url)}catch{throw Error('Invalid image URL.')}
      if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.hash||parsed.port||parsed.href.length>8192)throw Error('Invalid image URL.');
      return postPluginMedia('/plugin-import',JSON.stringify({url:parsed.href}),'application/json');
    },
    isPluginMediaRef:validPluginMediaRef,
    async pluginMediaUrls(refs){
      await ready;if(preview||!session)fail(403);
      const owner=currentMediaOwner(),access=await token(),out={},pending=[];
      for(const ref of new Set(refs)){
        if(!validPluginMediaRef(ref))continue;
        const key=owner+'\n'+ref,cached=pluginMediaUrlCache.get(key);
        if(cached&&cached.until>Date.now())out[ref]=cached.url;else pending.push(ref);
      }
      for(let i=0;i<pending.length;i+=40){
        const group=pending.slice(i,i+40),response=await send(mediaOrigin+'/resolve',{method:'POST',headers:mediaHeaders(access),body:JSON.stringify({refs:group}),credentials:'omit',redirect:'error',signal:mediaTimeout(15000)});
        if(!response.ok)throw Error('Cloudinary image unavailable.');
        const {urls}=await response.json();
        if(currentMediaOwner()!==owner)fail(403);
        for(const ref of group){
          const url=urls?.[ref];if(typeof url!=='string'||!url.startsWith(mediaOrigin+'/media/'))continue;
          out[ref]=url;pluginMediaUrlCache.set(owner+'\n'+ref,{url,until:Date.now()+240000});
        }
      }
      while(pluginMediaUrlCache.size>200)pluginMediaUrlCache.delete(pluginMediaUrlCache.keys().next().value);
      if(currentMediaOwner()!==owner)fail(403);
      return out;
    },
    async pluginChatImages(chatId,messageIds){
      await ready;if(preview||!session)fail(403);
      const owner=currentMediaOwner(),result=await rpc('rt_plugin_chat_images_read',{chat_ref:uuid(chatId),message_refs:messageIds.map(uuid)});
      if(currentMediaOwner()!==owner)fail(403);return Array.isArray(result)?result:[];
    },
    async savePluginChatImage(chatId,messageId,sourceHash,prompt,ref,replace=true){
      await ready;if(preview||!session||!validPluginMediaRef(ref))fail(403);
      const owner=currentMediaOwner(),result=await rpc('rt_plugin_chat_image_put',{chat_ref:uuid(chatId),message_ref:uuid(messageId),message_hash:sourceHash,image_prompt:prompt,media_ref:ref,replace_existing:replace});
      if(currentMediaOwner()!==owner||!validPluginMediaRef(result?.ref))throw Error('Could not save image link.');return result.ref;
    },
    async downloadPluginReference(ref,name){
      await ready;
      if(preview||!session||typeof ref!=='string'||!new RegExp('^'+mediaRefPattern().source+'$').test(ref))fail(403);
      const owner=currentMediaOwner(),source=await hydrateMedia(ref,await token());
      const m=String(source).match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/i);
      if(!m||currentMediaOwner()!==owner)throw Error('Reference image is unavailable. Try again.');
      const bytes=Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0));
      if(bytes.byteLength>5000000)throw Error('Reference image exceeds 5 MB.');
      return new File([bytes],String(name||'reference').replace(/[^a-zA-Z0-9._ -]/g,'_').slice(0,200),{type:m[1].toLowerCase()});
    },
    chatConfig:async(account_id,slot_name,known=-1,changes=null)=>{
      if(session?.id!==account_id||persisted()?.id!==account_id)throw Error('Sign in again.');
      const result=await rpc('rt_chat_config',{account_id,slot_name,known,changes});
      if(session?.id!==account_id||persisted()?.id!==account_id)throw Error('Account changed.');
      if(result.conflict)throw Error('Settings changed on another device. Reload before saving.');
      return result;
    },
    async latestCharacterChat(characterId){
      await ready;
      if(!session||preview)return null;
      const uid=session.id;
      const [row]=await db('chats?select=id&user_id=eq.'+uuid(uid)+'&character_id=eq.'+uuid(characterId)+'&order=updated_at.desc,created_at.desc,id.desc&limit=1');
      return session?.id===uid?row?.id:null;
    },
    characterChats:id=>rpc('rt_character_chats',{source_id:uuid(id)}),
    importChat:(id,title,items)=>rpc('rt_import_chat',{source_id:uuid(id),chat_title:title,items}),
    exportChat:async id=>allRows('messages?select=id,parent_id,role,content,created_at,persona_name,memory_note&chat_id=eq.'+uuid(id)+'&order=created_at,id'),
    chatHistory:(cid,op,args)=>rpc('rt_history',{cid:uuid(cid),op,args}),
    deleteTemplate:id=>rpc('rt_delete_bio_template',{target:uuid(id)}),
    publishTemplate:(title,html,category)=>db('bio_templates','POST',{title,html,category}),
    freeze:(target,enabled)=>rpc('rt_freeze',{target:uuid(target),enabled}),
    notice(kind,target){
      const ban=['character','profile'].includes(kind);
      const d=document.createElement('dialog');d.className='rt-question rt-moderator';
      d.innerHTML='<form><h3></h3><p></p><label>Reason<select required><option value="">Select a reason</option><option>Community rules violation</option><option>Harassment</option><option>Spam</option><option>Inappropriate media</option><option>Other</option></select></label><textarea maxlength="500" placeholder="Details"></textarea><output></output><footer><button type="button">Cancel</button><button type="submit">Send report</button></footer></form>';
      const form=d.firstChild,select=form.querySelector('select'),note=form.querySelector('textarea'),send=form.querySelector('[type=submit]');
      form.querySelector('h3').textContent=ban?'Request '+kind+' ban':'Warn comment author';
      form.querySelector('p').textContent=ban?'Creates a report and notifies the author on site and by email. A ban requires review.':'Creates a report and sends the author a warning on site.';
      form.querySelector('button').onclick=()=>d.close();
      form.onsubmit=async e=>{
        e.preventDefault();
        if(select.value==='Other'&&!note.value.trim()){note.focus();return}
        send.disabled=true;
        try{
          await rpc('rt_notice',{kind,target:uuid(target),reason_text:[select.value,note.value.trim()].filter(Boolean).join(' — ')});
          form.textContent='Report submitted';setTimeout(()=>d.close(),1300);
        }catch{form.querySelector('output').textContent='Report failed. Please try again.';send.disabled=false}
      };
      d.onclose=()=>d.remove();document.body.append(d);d.showModal();
    },
    canAward:async()=>{
      await ready;
      return !preview&&await RT.isAdmin();
    },
    medalCatalog:()=>db('award_catalog?select=code,title,image_url&order=title'),
    awardCatalogPage:()=>allRows('award_catalog?select=code,title,image_url,description,category_id,sort_order&order=sort_order.asc,title.asc,code.asc'),
    awardCategories:()=>allRows('award_categories?select=id,title,sort_order&order=sort_order.asc,title.asc,id.asc'),
    awardOwnershipPercent:code=>rpc('rt_award_ownership_percent',{p_code:String(code)}),
    async saveAwardCatalog(oldCode,value){
      if(!await RT.canAward())fail(403);
      const code=String(oldCode||value.code||'').trim(),title=String(value.title||'').trim(),description=String(value.description||''),sort_order=Number(value.sort_order),category_id=value.category_id?uuid(value.category_id):null;
      let image_url=image(String(value.image_url||'').trim());
      if(!/^[A-Za-z0-9_-]{1,100}$/.test(code)||!title||title.length>160||description.length>12000||!Number.isSafeInteger(sort_order)||Math.abs(sort_order)>2147483647||!image_url)fail(400);
      checkImageSize(image_url);
      if(/^data:image\//i.test(image_url)&&image_url.length>700000)fail(413);
      const body={title,description,image_url,category_id,sort_order};
      return oldCode?db('award_catalog?code=eq.'+enc(oldCode),'PATCH',body):db('award_catalog','POST',{code,...body});
    },
    async saveAwardCategory(id,value){
      if(!await RT.canAward())fail(403);
      const title=String(value.title||'').trim(),sort_order=Number(value.sort_order);
      if(!title||title.length>80||!Number.isSafeInteger(sort_order)||Math.abs(sort_order)>2147483647)fail(400);
      const body={title,sort_order};
      return id?db('award_categories?id=eq.'+uuid(id),'PATCH',body):db('award_categories','POST',body);
    },
    grantMedal:async(recipient,code)=>{
      if(preview||!await RT.canAward())fail(403);
      const filter='profile_awards?recipient=eq.'+uuid(recipient)+'&code=eq.'+enc(code)+'&poll_id=is.null&revoked_at=not.is.null';
      const [old]=await db(filter+'&select=id');
      if(old){
        const restored=await db(filter+'&id=eq.'+uuid(old.id),'PATCH',{revoked_at:null});
        if(!restored?.length)fail(409);
      }else await db('profile_awards','POST',{recipient:uuid(recipient),code});
      return profileMedals(recipient);
    },
    revokeMedal:async(recipient,id)=>{
      if(preview||!await RT.canAward())fail(403);
      const changed=await db('profile_awards?id=eq.'+uuid(id)+'&recipient=eq.'+uuid(recipient)+'&revoked_at=is.null','PATCH',{revoked_at:new Date().toISOString()});
      if(!changed?.length)fail(409);
      return profileMedals(recipient);
    },
    handleField,
    search:async term=>{await ready;return rpc('rt_site_search',{term})},
    async publishBook(book) {
      await ready;
      if (!session || preview || book.readOnly || book.type!=='lorebook') fail(403);
      const id=book.publicId || (/^[a-f0-9-]{36}$/i.test(book.id)?book.id:null);
      if (!book.isPublic && !id) return;
      const payload={title:book.title,type:'lorebook',description:book.description||'',
        themeColor:book.themeColor||'#1F4D3C',depth:book.depth||3,isPublic:!!book.isPublic,
        allowCopyDownload:!!book.allowCopyDownload,publishNow:!!book.isPublic};
      if(Array.isArray(book.entries))payload.entries=book.entries;
      return rpc('rt_save_library',{owner_id:session.id,request_id_in:crypto.randomUUID(),kind:'script',
        item:id?uuid(id):crypto.randomUUID(),op:id?'update':'create',payload});
    },
    async removeBook(book) {
      await ready;
      if (!session || preview || !book.publicId) fail(403);
      return db('scripts?id=eq.'+uuid(book.publicId)+'&user_id=eq.'+uuid(session.id)+'&script_type=eq.lorebook','DELETE');
    },
    scriptInfo:async id=>{
      await ready;
      const s=first(await db('scripts?select=id,name,description,about_html,thumbnail_url,script_type,user_id,is_public,publish_at,theme_color,message_depth,allow_copy_download,shared_entries,created_at,updated_at,profiles(username)&id=eq.'+uuid(id)));
      const visible=s.is_public&&(!s.publish_at||Date.parse(s.publish_at)<=Date.now());
      const canShare=visible&&s.allow_copy_download&&Array.isArray(s.shared_entries);
      const staffAccess=s.user_id!==session?.id&&!!session&&!preview&&(!canShare||s.script_type==='advanced')&&await RT.isAdmin().catch(()=>false);
      return {staffAccess,id:s.id,publicId:visible?s.id:undefined,depth:s.message_depth,allowCopyDownload:canShare,entries:canShare?s.shared_entries:[],title:s.name,type:s.script_type,description:s.description,aboutHtml:s.about_html||'',thumbnailUrl:image(s.thumbnail_url),themeColor:s.theme_color,isPublic:visible,createdAt:s.created_at,updatedAt:s.updated_at,creatorName:s.profiles?.username,readOnly:s.user_id!==session?.id}
    },
    staffScriptSource:async id=>{
      await ready;if(preview||!await RT.isAdmin())fail(403);
      const s=first(await db('scripts?select=id,code,entries,rt_library_drafts(code,entries)&id=eq.'+uuid(id)));
      const d=Array.isArray(s.rt_library_drafts)?s.rt_library_drafts[0]:s.rt_library_drafts;
      return {entries:d?.entries??s.entries??[],code:d?.code??s.code??''};
    },
    followers:()=>rpc('rt_my_followers'),
    thread:async(cid,action,item,value_text)=>{
      if(action==='reply_media'){const data=JSON.parse(value_text);checkImageSize(data.gifUrl);const access=await token();data.gifUrl=await uploadMedia(data.gifUrl,access,currentMediaOwner());value_text=JSON.stringify(data)}
      return rpc('rt_thread',{cid,action,item,value_text});
    },
    gifButtons:id=>'<div class="gif-actions"><button type="button" data-post-gif="save">♡ Save GIF</button><button type="button" data-post-gif="report" data-post="'+uuid(id)+'">Report GIF</button></div>',
    approvedGifs:(offset=0)=>db('rt_approved_gifs?select=id,name,src&active=eq.true&order=created_at.desc,id.desc&limit=60&offset='+Math.max(0,Number(offset)||0)),
    isApprovedGif:async src=>typeof src==='string'&&/^https:\/\//i.test(src)&&(await db('rt_approved_gifs?select=id&active=eq.true&src=eq.'+encodeURIComponent(src)+'&limit=1')).length>0,
    async addApprovedGif(file){
      await ready;if(preview||!session||!await RT.isAdmin())fail(403);
      if(!file?.size||file.size>5242880||!/^GIF8[79]a$/.test(new TextDecoder().decode(await file.slice(0,6).arrayBuffer())))throw Error('Choose a GIF file up to 5 MB.');
      const id=crypto.randomUUID(),access=await token();
      const response=await send(mediaOrigin+'/public-upload?kind=approved-gifs&id='+id,{method:'POST',headers:mediaHeaders(access,'image/gif'),body:file,credentials:'omit',redirect:'error',cache:'no-store'});
      if(!response.ok)fail(response.status);
      const {url}=await response.json();if(typeof url!=='string'||!/^https:\/\//.test(url)||!/\.gif$/i.test(new URL(url).pathname))fail(502);
      return db('rt_approved_gifs','POST',{id,name:(file.name||'GIF').replace(/\.gif$/i,'').trim().slice(0,120)||'GIF',external_src:url});
    },
    async removeApprovedGif(id){await ready;if(preview||!session||!await RT.isAdmin())fail(403);return db('rt_approved_gifs?id=eq.'+uuid(id),'PATCH',{active:false});},
    async addApprovedGifLink(value){
      await ready;if(preview||!session||!await RT.isAdmin())fail(403);
      let url;try{url=new URL(String(value).trim());}catch{throw Error('Use a direct HTTPS .gif link.');}
      if(url.protocol!=='https:'||url.username||url.password||!/\.gif$/i.test(url.pathname)||url.href.length>2048||/[\s<>"']/.test(url.href))throw Error('Use a direct HTTPS .gif link.');
      let name=url.pathname.split('/').pop();try{name=decodeURIComponent(name);}catch{}
      return db('rt_approved_gifs','POST',{id:crypto.randomUUID(),name:(name.replace(/\.gif$/i,'').trim().slice(0,120)||'GIF'),external_src:url.href});
    },
    async approvedGifFavorites(){
      await ready;if(!session||preview)return [];
      return allRows('rt_approved_gif_favorites?select=gif_id,rt_approved_gifs!inner(id,name,src)&rt_approved_gifs.active=eq.true&order=created_at.asc,gif_id.asc');
    },
    async setApprovedGifFavorite(id,selected){
      await ready;if(!session||preview)fail(403);
      return selected?db('rt_approved_gif_favorites','POST',{gif_id:uuid(id)}):db('rt_approved_gif_favorites?gif_id=eq.'+uuid(id),'DELETE');
    },
    gifs:()=>db('rt_saved_gifs?select=key,src&order=created_at.desc&limit=30'),
    saveGif:async src=>{checkImageSize(src);if(!image(src))fail(400);const rows=await db('rt_saved_gifs?select=key&limit=30');if(rows.length>=30)throw Error('Maximum 30 saved GIFs. Remove one before saving another.');return db('rt_saved_gifs?select=key','POST',{src});},
    forgetGif:key=>db('rt_saved_gifs?key=eq.'+encodeURIComponent(key),'DELETE'),
    reviewPostGifs:async id=>{
      const row=(await db('posts?select=attachments,content&id=eq.'+uuid(id)))[0];if(!row)return [];
      const urls=(row.attachments||[]).filter(a=>a.mimeType==='image/gif').map(a=>image(a.url));
      const doc=new DOMParser().parseFromString(row.content||'','text/html');
      for(const img of doc.body.querySelectorAll('img[src]')){const src=img.getAttribute('src');if(/^GIF/i.test(img.alt)||/^data:image\/gif;|\.gif(?:[?#]|$)|[?&]format=gif\b/i.test(src))urls.push(image(src))}
      return [...new Set(urls.filter(Boolean))];
    },
    reportPostGif:id=>rpc('rt_report',{kind:'post_gif',target:uuid(id),reason_text:'GIF in post',detail_text:'Review embedded or attached GIFs.'}),
    reviewGif:async id=>image((await db('post_comments?select=gif_url&id=eq.'+uuid(id)))[0]?.gif_url),
    reportGif:id=>rpc('rt_report',{kind:'gif',target:uuid(id),reason_text:'GIF in post comment',detail_text:'Review the attached GIF.'}),
    pinPost:async(id,pinned)=>first(await db('posts?id=eq.'+uuid(id)+'&user_id=eq.'+uuid(session.id)+'&select=id,is_pinned','PATCH',{is_pinned:pinned})),
    pinPostComment:async(id,pinned)=>first(await (pinned
      ? db('post_comment_pins','POST',{comment_id:uuid(id)})
      : db('post_comment_pins?comment_id=eq.'+uuid(id),'DELETE'))),
    likePostComment:(id,like)=>like
      ? db('post_comment_likes','POST',{comment_id:uuid(id)})
      : db('post_comment_likes?comment_id=eq.'+uuid(id)+'&user_id=eq.'+uuid(session.id),'DELETE'),
    react:(id,emoji)=>emoji?rpc('rt_react',{cid:uuid(id),reaction:emoji}):db('rt_reactions?comment_id=eq.'+uuid(id)+'&user_id=eq.'+uuid(session.id),'DELETE'),
    watchPublications,resetFormatting,cleanBio,bioSource,visibleMessage,messageMarkdown,messageRich,ask,cardBio,prepareImage,cover,originalAvatar:async id=>image(first(await db("characters?select=avatar_url&id=eq."+uuid(id))).avatar_url),fonts,pages,characterPageSize,characterPages,catalogCards,activity,messageIcon:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ff9bc6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:middle"><path d="M18 9V7.2Q18 4 14.8 4H7.2Q4 4 4 7.2V18L8 16M20 20L17.8 18.54Q17 18 16 18H11.2Q8 18 8 14.8V12.2Q8 9 11.2 9H16.8Q20 9 20 12.2V20Z"/></svg>',get mailVerified(){return mailVerified},ready,signin,oauth,logout,mod,review:(resource,term,page_no)=>rpc('rt_review_page',{resource,term,page_no}),owner:()=>session?.id||'guest',isAdmin:async()=>{await ready;return !!session&&await rpc('rt_admin');},
    markAll:async()=>{
      await ready;if(!session||preview)fail(403);
      return db('notifications?user_id=eq.'+uuid(session.id)+'&read_at=is.null','PATCH',{read_at:new Date().toISOString()});
    },
    clear:async()=>{
      await ready;if(!session||preview)fail(403);
      const filter='notifications?user_id=eq.'+uuid(session.id)+'&select=id';
      const deleted=await db(filter,'DELETE');
      // RLS can deny a delete without returning an HTTP error.
      if(!deleted?.length&&(await db(filter+'&limit=1')).length)fail(403);
      return deleted;
    },
    deleteNotification:async id=>{
      await ready;if(!session||preview)fail(403);
      const filter='notifications?user_id=eq.'+uuid(session.id)+'&id=eq.'+uuid(id)+'&select=id';
      const deleted=await db(filter,'DELETE');
      if(!deleted?.length&&(await db(filter)).length)fail(403);
      return deleted;
    },
    read:async id=>{
      await ready;if(!session||preview)fail(403);
      return db('notifications?user_id=eq.'+uuid(session.id)+'&id=eq.'+uuid(id),'PATCH',{read_at:new Date().toISOString()});
    }};
  addEventListener('DOMContentLoaded',async()=>{
    if(preview){
      document.body.inert=true;
      const banner=document.createElement('dialog');
      banner.textContent='Author preview · Read only · ';
      const back=document.createElement('a');back.href='admin.html';back.textContent='Exit';
      banner.append(back);document.documentElement.append(banner);banner.show();
      banner.style.cssText='position:fixed;top:0;z-index:999999;background:#143927;color:white;padding:10px';
    }else if(!Routes.path.endsWith('/admin.html')&&await RT.isAdmin().catch(()=>false)){
      document.documentElement.classList.add('rt-staff');
      document.addEventListener('click',e=>{
        const b=e.target.closest('[data-rt-warn]');
        if(b)RT.notice(b.dataset.rtWarn,b.dataset.target);
      });
      const a=document.createElement('a');a.textContent='Moderation';a.href='admin.html';
      a.style.cssText='position:fixed;right:14px;bottom:15px;z-index:500;background:#ff2f87;color:white;border-radius:20px;padding:10px 18px';
      const tools=document.getElementById('toolsMenu');
      if(tools){a.style.cssText='display:block;color:#ff93bd;padding:9px';tools.append(a)}
      else document.body.append(a);
    }
  });
})();

document.addEventListener('click',async e=>{
 const btn=e.target.closest('[data-post-gif]');
 if(!btn)return;
 btn.disabled=true;
 try{
   if(btn.dataset.postGif==='save'){
     const prior=btn.parentElement.previousElementSibling;
     await RT.saveGif(btn.dataset.gifSrc||prior?.src||prior?.querySelector('img')?.src);
     btn.textContent='Saved ✓';
   }else if(await RT.ask('Report GIF?','Moderators will review GIFs in this post.','Report')){
     await RT.reportPostGif(btn.dataset.post);btn.textContent='Reported ✓';
   }else btn.disabled=false;
 }catch(error){btn.textContent=error.status===409?'Already saved':'Could not complete';btn.disabled=false}
});

if(Routes.path.endsWith('/index.html')){
  const home=new URL(location.href);home.pathname=home.pathname.slice(0,-10);
  history.replaceState(history.state,'',home);
}


// Shared equipment renderer is loaded independently of editor styles.
(()=>{
  if(document.getElementById('rtAvatarFramesScript'))return;
  const root=new URL('./',location.href);
  const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('css/avatar-frames.css?v=dec30-fit2',root).href;document.head.append(css);
  const script=document.createElement('script');script.id='rtAvatarFramesScript';script.src=new URL('js/avatar-frames.js?v=dec30-stable2',root).href;document.head.append(script);
  if(!document.getElementById('rtShopCosmeticsScript')){const cosmetics=document.createElement('script');cosmetics.id='rtShopCosmeticsScript';cosmetics.src=new URL('js/shop-cosmetics.js?v=dec30-stable2',root).href;document.head.append(cosmetics);}
  if(!document.getElementById('rtCharacterTagsScript')){const tags=document.createElement('script');tags.id='rtCharacterTagsScript';tags.src=new URL('js/tag-cosmetics.js?v=dec26-bio-preview2',root).href;document.head.append(tags);}
  if(!document.getElementById('rtEmojiScript')){const emoji=document.createElement('script');emoji.id='rtEmojiScript';emoji.src=new URL('js/emoji.js?v=dec28-emoji-layer1',root).href;document.head.append(emoji);}
})();



// A browser's native file picker cannot provide a clipboard choice. Put the
// choice before it, and feed pasted images through the original file input.
(()=>{
  'use strict';
  const nativeOnce=new WeakSet();
  const imageTypes={
    png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',jfif:'image/jpeg',
    webp:'image/webp',gif:'image/gif',bmp:'image/bmp',avif:'image/avif',
    heic:'image/heic',heif:'image/heif',tif:'image/tiff',tiff:'image/tiff',svg:'image/svg+xml',ico:'image/x-icon'
  };
  const maxBytes=5*1024*1024;
  let active=null;
  const tokens=input=>String(input.accept||'').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
  function isImageInput(input){
    return input instanceof HTMLInputElement&&input.type==='file'&&!input.disabled&&!input.webkitdirectory&&
      input.id!=='jsonCard'&&!input.hasAttribute('data-rt-native-picker')&&
      tokens(input).some(t=>t.startsWith('image/')||t[0]==='.'&&Object.hasOwn(imageTypes,t.slice(1)));
  }
  function accepts(input,type){
    type=String(type||'').toLowerCase();
    return type.startsWith('image/')&&tokens(input).some(t=>t==='image/*'||t===type||t[0]==='.'&&imageTypes[t.slice(1)]===type);
  }
  function extension(type){return Object.keys(imageTypes).find(k=>imageTypes[k]===type)||'png';}
  function fromTransfer(data,input){
    const files=[...(data?.files||[])];
    if(!files.length)for(const item of data?.items||[]){if(item.kind==='file'){const file=item.getAsFile();if(file)files.push(file);}}
    return files.filter(file=>accepts(input,file.type));
  }
  function addStyle(){
    if(document.getElementById('rt-image-source-style'))return;
    const style=document.createElement('style');style.id='rt-image-source-style';
    style.textContent=`
      dialog.rt-image-source-dialog{box-sizing:border-box;width:min(420px,calc(100vw - 28px));max-height:calc(100dvh - 28px);overflow:auto;padding:20px;margin:auto;border:1px solid var(--line,#355044);border-radius:18px;background:var(--panel,#10241d);color:var(--text,#f7e6ee);box-shadow:0 20px 70px #0008;font:inherit}
      .rt-image-source-dialog::backdrop{background:#0009}
      .rt-image-source-dialog h3{margin:0 0 14px;font-size:18px;color:inherit}
      .rt-image-source-actions{display:grid;gap:8px}
      .rt-image-source-dialog button{min-height:44px;font:inherit;font-weight:650;cursor:pointer;border:1px solid var(--line,#355044);border-radius:10px;padding:9px 13px;background:rgba(255,255,255,.045);color:inherit}
      .rt-image-source-dialog button[data-clipboard]{background:var(--profile-btn-bg,rgba(236,53,127,.17));color:var(--filter-ink,var(--blush,#ff9ec5));border-color:color-mix(in srgb,var(--pink,#ec357f) 55%,transparent)}
      .rt-image-source-dialog button:hover{border-color:var(--pink,#ec357f)}
      .rt-image-source-dialog button:disabled{opacity:.55;cursor:wait}
      .rt-image-source-dialog textarea{display:block;box-sizing:border-box;width:100%;margin-top:9px;padding:10px;border:1px dashed var(--line,#466355);border-radius:10px;resize:vertical;min-height:60px;font:inherit;color:inherit;background:rgba(0,0,0,.2)}
      .rt-image-source-dialog textarea[hidden],.rt-image-source-dialog p[hidden]{display:none!important}
      .rt-image-source-dialog p{font-size:13px;line-height:1.45;margin:10px 0;color:inherit;opacity:.85}
      .rt-image-source-dialog .rt-image-source-cancel{display:block;margin:10px 0 0 auto;min-height:36px;font-weight:500}
    `;
    document.head.append(style);
  }
  function chooseDevice(input){
    if(!input.isConnected||input.disabled)return;
    nativeOnce.add(input);
    try{input.click();}finally{nativeOnce.delete(input);}
  }
  function open(input,{clipboard=false}={}){
    if(!isImageInput(input))return false;
    if(active?.dialog.open)active.dialog.close();
    addStyle();
    const d=document.createElement('dialog');d.className='rt-image-source-dialog';
    d.setAttribute('aria-label','Choose image source');
    d.innerHTML='<h3>Choose image source</h3><div class="rt-image-source-actions"><button type="button" data-device>Choose from device</button><button type="button" data-clipboard>Paste from clipboard</button></div><p data-status role="status" hidden></p><textarea data-manual hidden rows="2" placeholder="Press Ctrl+V here to paste an image" aria-label="Paste image from clipboard"></textarea><button type="button" class="rt-image-source-cancel">Cancel</button>';
    const status=d.querySelector('[data-status]'),manual=d.querySelector('[data-manual]'),pasteButton=d.querySelector('[data-clipboard]');
    const state={dialog:d,input,fromPaste:null};active=state;
    const current=()=>active===state&&d.open&&input.isConnected&&!input.disabled;
    function help(message){
      if(!current())return;
      status.textContent=message;status.hidden=false;manual.hidden=false;manual.focus();
    }
    function apply(files){
      if(!current())return;
      files=files.filter(f=>accepts(input,f.type));
      if(!files.length){help('No supported image found. Copy the image itself, then press Ctrl+V here.');return;}
      if(files.some(f=>f.size>maxBytes)){help('An image exceeds the 5 MB upload limit. Copy or choose a smaller image.');return;}
      try{
        const transfer=new DataTransfer();
        for(const file of input.multiple?files:files.slice(0,1))transfer.items.add(file);
        input.files=transfer.files;
      }catch{help('The browser could not attach the image. Try choosing it from your device.');return;}
      d.close();
      input.dispatchEvent(new Event('input',{bubbles:true}));
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }
    state.fromPaste=data=>apply(fromTransfer(data,input));
    async function readClipboard(){
      if(!current()||pasteButton.disabled)return;
      if(!navigator.clipboard?.read){help('Use Ctrl+V here or the Paste action on your device.');return;}
      pasteButton.disabled=true;status.hidden=false;status.textContent='Reading clipboard…';
      try{
        const items=await navigator.clipboard.read(),files=[];
        for(const item of items){
          const type=item.types.find(t=>accepts(input,t));if(!type)continue;
          const blob=await item.getType(type);
          files.push(new File([blob],'clipboard-image-'+(files.length+1)+'.'+extension(type),{type}));
          if(!input.multiple)break;
        }
        apply(files);
      }catch{
        help('Clipboard access is unavailable or was not allowed. Press Ctrl+V here to paste instead.');
      }finally{if(current())pasteButton.disabled=false;}
    }
    d.querySelector('[data-device]').onclick=()=>{d.close();chooseDevice(input);};
    pasteButton.onclick=readClipboard;
    d.querySelector('.rt-image-source-cancel').onclick=()=>d.close();
    d.addEventListener('close',()=>{if(active===state)active=null;d.remove();},{once:true});
    document.body.append(d);
    try{d.showModal();}catch{d.remove();if(active===state)active=null;chooseDevice(input);return true;}
    if(clipboard)void readClipboard();
    return true;
  }
  // Delegation also covers dynamically-created inputs (shop items, plugin
  // references, post dialogs) and labels/buttons that call input.click().
  window.addEventListener('click',e=>{
    const input=e.target;
    if(!isImageInput(input)||nativeOnce.has(input)||e.defaultPrevented)return;
    e.preventDefault();e.stopImmediatePropagation();open(input);
  },true);
  window.addEventListener('paste',e=>{
    if(!active?.dialog.open||!active.dialog.contains(e.target))return;
    e.preventDefault();e.stopImmediatePropagation();active.fromPaste(e.clipboardData);
  },true);
  window.RTImageSource={open};
})();
