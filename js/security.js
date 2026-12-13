(() => {
  'use strict';
  const base='https://wuebrdrxozateabercxv.supabase.co';
  const apikey='sb_publishable_dKnWb5hA4dqOy-fcjDH1YQ_KPF0w-9r';
  const callback='https://rosethornoff.github.io/RoseThorn/index.html';
  const store='rt-session-v1', verifier='rt-proof-v1';
  const send=window.fetch.bind(window);
  const params=new URLSearchParams(location.search);
  const preview=params.get('authorPreview');
  const enc=encodeURIComponent;
  const fail=(status)=>{throw Object.assign(Error('Request failed'),{status});};
  let session=JSON.parse(sessionStorage.getItem(store)||'null'), refreshing;
  function save(data){
    session=data?.access_token?{access_token:data.access_token,refresh_token:data.refresh_token,
      expires_at:data.expires_at||Date.now()/1000+data.expires_in,id:data.user.id}:null;
    if(session){
      sessionStorage.setItem(store,JSON.stringify(session));
      localStorage.removeItem('rosethorn_logged_out');
    }
    else sessionStorage.removeItem(store);
    localStorage.removeItem('rosethorn_user');
  }
  async function call(path,method='GET',body,token){
    const headers={apikey,'Content-Type':'application/json'};
    if(token)headers.Authorization='Bearer '+token;
    if(path.startsWith('/rest/')&&method!=='GET')headers.Prefer='return=representation';
    const response=await send(base+path,{method,headers,body:JSON.stringify(body),credentials:'omit',redirect:'error',cache:'no-store'});
    if(!response.ok){
      if(path.startsWith('/auth/v1/')){
        const detail=await response.json().catch(()=>null);
        const code=detail?.error_code||response.headers.get('x-sb-error-code')||detail?.code;
        throw Object.assign(Error('Authentication failed'),{status:response.status,code});
      }
      fail(response.status);
    }
    const raw=await response.text();
    return raw?JSON.parse(raw):null;
  }
  const auth=(path,body)=>call('/auth/v1/'+path,'POST',body);
  async function token(){
    if(!session)return;
    if(session.expires_at<Date.now()/1000+60){
      refreshing??=auth('token?grant_type=refresh_token',{refresh_token:session.refresh_token})
        .then(save).catch(e=>{if(e.status===400||e.status===401)save(null);throw e;}).finally(()=>refreshing=null);
      await refreshing;
    }
    return session?.access_token;
  }
  const db=async(path,method,body)=>call('/rest/v1/'+path,method,body,await token());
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
    if(!settings.external[provider])throw Error('This provider is not enabled yet.');
    const query=new URLSearchParams({provider,redirect_to:callback,...await challenge(provider)});
    location.assign(base+'/auth/v1/authorize?'+query);
  }
  async function signin(mode,email,password,username,captcha){
    if(!captcha)fail(400);
    const data={email,gotrue_meta_security:{captcha_token:captcha}};
    if(mode==='resend')return auth('resend?redirect_to='+enc(callback),{...data,type:'signup'});
    if(mode==='login'){
      save(await auth('token?grant_type=password',{...data,password}));
      location.replace('index.html');
      return;
    }
    await auth((mode==='forgot'?'recover':'signup')+'?redirect_to='+enc(callback),{
      ...data,...await challenge(mode),...(mode==='register'?{password,data:{username}}:{})});
  }
  async function callbackFlow(){
    const fragment=new URLSearchParams(location.hash.slice(1));
    if(location.pathname.endsWith('/index.html')&&fragment.get('type')==='signup'&&fragment.has('access_token')){
      // Discard implicit tokens. Ask for a fresh login after email verification.
      history.replaceState(null,'','index.html?auth=login');
      return;
    }
    if(!params.has('code')||!location.pathname.endsWith('/index.html'))return;
    history.replaceState(null,'','index.html');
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
  const ready=callbackFlow().catch(()=>alert('The link could not be used. Open the latest link in the same browser or sign in again.'));
  async function logout(){
    const t=session?.access_token;
    if(session)sessionStorage.removeItem('rosethorn_local_chats_v2:'+session.id);
    save(null);
    if(t)try{await call('/auth/v1/logout?scope=local','POST',{},t);}catch{alert('Local sign-out only. The server could not be reached.');}
    location.replace('index.html');
  }
  const columns='id,username,display_name,avatar_url,pronouns,bio,account_status,verified,created_at,theme,customization';
  const image=s=>/^(https:\/\/[^\s"'<>]+|data:image\/(?:jpeg|png|gif|webp);base64,[a-z0-9+/=]+)$/i.test(s)?s:'';
  function rich(raw){
    const t=document.createElement('template');t.innerHTML=String(raw||'');
    for(const node of t.content.querySelectorAll('*')){
      if(!['B','P','STRONG','I','EM','U','S','SPAN','BR','DIV','UL','OL','LI','BLOCKQUOTE','H2','H3','PRE','CODE'].includes(node.tagName)){
        node.replaceWith(document.createTextNode(node.textContent));continue;
      }
      for(const a of [...node.attributes])node.removeAttribute(a.name);
    }
    return t.innerHTML;
  }
  function card(c){
    const active=c.is_public&&(!c.publish_at||Date.parse(c.publish_at)<=Date.now());
    return {id:c.id,authorId:c.user_id,author:c.profiles?.username||'creator',name:c.name,chatName:c.chat_name,
      avatarUrl:image(c.avatar_url),imageUrl:image(c.avatar_url),bioHtml:rich(c.bio_html),ratingType:c.rating_type,
      cardColor:/^#[0-9a-f]{6}$/i.test(c.card_color)?c.card_color:'#122D23',createdAt:c.created_at,updatedAt:c.updated_at,
      isPublic:active,settings:{isPublic:active,allowDownload:!!c.character_definitions?.allow_download,
        showDefinition:!!c.character_definitions?.is_visible},status:active?'public':c.is_public?'scheduled':'private',
      scheduledPublishAt:c.publish_at,tags:(c.character_tags||[]).map(t=>t.tags?.name).filter(Boolean),
      definition:c.character_definitions||{},soundtrack:c.soundtrack,editorLayout:c.editor_layout};
  }
  const cardQuery='characters?select=*,profiles!characters_user_id_fkey(username),character_tags!character_tags_character_id_fkey(tags!character_tags_tag_id_fkey(name))';
  const first=a=>a?.[0]||fail(404);
  const uuid=s=>/^[a-f0-9-]{36}$/i.test(s)?s:fail(400);
  function byHandle(raw){
    const handle=decodeURIComponent(raw).replace(/^@/,'');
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
  function profilePost(t){
    const items=Array.isArray(t.attachments)?t.attachments.filter(Boolean):[];
    return {id:t.id,title:t.title,contentHtml:rich(t.content),createdAt:t.created_at,
      postTags:items.find(a=>a.kind==='tags')?.values||[],
      attachments:items.filter(a=>image(a.url))};
  }
  async function route(path,method,b,query){
    await ready;
    const uid=session?.id;
    if(preview&&method!=='GET')fail(403);
    if(path==='/auth/me'){
      if(!uid)fail(401);
      const u=await call('/auth/v1/user','GET',undefined,await token());
      const p=first(await db('profiles?select='+columns+'&id=eq.'+uuid(u.id)));
      return {user:{id:u.id,email:u.email,username:p.username,avatarUrl:image(p.avatar_url),displayName:p.display_name}};
    }
    if(path==='/reports'&&method==='POST'){
      if(!uid)fail(401);
      return {id:await rpc('rt_report',{kind:b.characterId?'character':'profile',target:b.characterId||b.targetUsername,reason_text:b.reason,detail_text:b.details||''})};
    }
    if(path==='/notifications')return uid?(await db('notifications?order=created_at.desc&limit=100')).map(n=>({
      id:n.id,icon:'✉',text:n.payload.message,time:new Date(n.created_at).toLocaleString(),unread:!n.read_at})):[];
    if(path==='/tags')return db('tags?select=id,name,emoji,aliases');
    if(path==='/me/chats'||path==='/chats'||path.startsWith('/chats/')){
      if(!uid)fail(401);
      if(path==='/me/chats')return db('chats?order=updated_at.desc');
      if(path==='/chats'&&method==='POST'){
        const c=first(await db('characters?select=id,name,avatar_url,character_definitions(greetings)&id=eq.'+uuid(b.character_id)));
        const persona=/^[a-f0-9-]{36}$/i.test(b.persona_id||'')?(await db('personas?id=eq.'+uuid(b.persona_id)))[0]||{}:{};
        const chat=first(await db('chats','POST',{character_id:c.id,character_name:c.name,
          character_avatar:image(c.avatar_url),persona_id:persona.id,persona_name:persona.name||b.persona_name||'User',
          persona_avatar:image(persona.avatar_url||b.persona_avatar),persona_description:persona.description||b.persona_description,greeting_index:b.greeting_index||0}));
        const greeting=c.character_definitions?.greetings?.[b.greeting_index||0];
        if(greeting){
          const t=document.createElement('template');t.innerHTML=rich(greeting);
          await db('messages','POST',{chat_id:chat.id,role:'assistant',content:t.content.textContent});
        }
        return {chat};
      }
      const cid=uuid(path.split('/')[2]);
      const filter='chats?id=eq.'+cid+'&user_id=eq.'+uuid(uid);
      if(method==='DELETE')return first(await db(filter,'DELETE'));
      if(method==='PATCH'&&path==='/chats/'+cid){
        const patch={};
        for(const k of ['persona_id','persona_name','persona_description','persona_avatar','summary_text','folder_id','title']){
          if(k in b)patch[k]=b[k];
        }
        return first(await db(filter,'PATCH',patch));
      }
      if(method==='POST'&&path==='/chats/'+cid+'/messages'){
        await rpc('rt_turn',{cid,client_id:b.client_message_id,question:b.content,answer:b.assistant_reply||null});
      }else if(method!=='GET')fail(404);
      const chat=first(await db(filter));
      const messages=[];
      for(;;){
        const rows=await db('messages?chat_id=eq.'+cid+'&order=created_at.asc,id.asc&limit=500&offset='+messages.length);
        messages.push(...rows);
        if(rows.length<500)break;
      }
      if(chat.character_id){
        const [c]=await db('characters?select=bio_html,soundtrack,character_definitions(personality,scenario,examples)&id=eq.'+chat.character_id);
        chat.soundtrack=c?.soundtrack??null;
        chat.character_context=c?.character_definitions||{};
        chat.character_bio=rich(c?.bio_html);
      }
      return {chat,messages};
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
      return {ok:true};
    }
    if((path.endsWith('/posts')&&path.split('/').length===4)||path.startsWith('/posts/')){
      if(!uid)fail(401);
      const creating=!path.startsWith('/posts/');
      const target=creating?'posts':'posts?id=eq.'+uuid(path.split('/').pop())+'&user_id=eq.'+uuid(uid);
      if(!creating&&method==='DELETE')return first(await db(target,'DELETE'));
      if(method!==(creating?'POST':'PATCH'))fail(405);
      const existing=creating?[]:first(await db(target)).attachments;
      const attachments=Array.isArray(existing)?existing.filter(a=>a?.kind!=='tags'):[];
      const tags=JSON.parse(b.postTags||'[]');
      if(Array.isArray(tags)&&tags.length)attachments.push({kind:'tags',values:tags});
      for(const file of b.files||[]){
        if(file.size>5242880)fail(413);
        const url=image(await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(file);}));
        if(!url)fail(415);
        attachments.push({url,mimeType:file.type,fileName:file.name});
      }
      return profilePost(first(await db(target,method,{content:rich(b.contentHtml),attachments,...(creating?{is_public:true}:{})})));
    }
    if(path==='/profile/me'||/^\/profiles\/[^/]+$/.test(path)){
      const handle=decodeURIComponent(path.split('/').pop()).replace(/^@/,'');
      if(path==='/profile/me'&&!uid)fail(401);
      if(method==='PATCH'){
        if(!uid||path!=='/profile/me')fail(403);
        const patch={display_name:b.displayName,bio:b.bio,pronouns:b.pronouns,username:b.username,
          customization:b.customization,account_status:b.accountStatus||undefined};
        if('avatarUrl' in b){
          if(b.avatarUrl&&!image(b.avatarUrl))fail(400);
          patch.avatar_url=b.avatarUrl||null;
        }
        if(b.avatar instanceof File){
          if(b.avatar.size>5242880)fail(413);
          patch.avatar_url=image(await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(b.avatar);}));
        }
        first(await db('profiles?id=eq.'+uuid(uid)+'&select=id','PATCH',patch));
      }
      const snap=preview?await mod('preview','profiles',uuid(preview)):null;
      const p=snap?.profile||first(await db('profiles?select='+columns+'&'+(path==='/profile/me'?'id=eq.'+uuid(uid):byHandle(enc(handle)))));
      const own=!!snap||p.id===uid;
      const filter='user_id=eq.'+uuid(p.id)+'&is_public=eq.true&or=(publish_at.is.null,publish_at.lte.now)&order=created_at.desc,id.desc';
      const unavailable=[];
      const section=(key,request,fallback)=>request.catch(()=>{unavailable.push(key);return fallback;});
      const [stats,chars,books,posts]=await Promise.all([
        section('statistics',rpc('rt_profile_summary',{author_id:p.id}),{}),
        snap?.characters||section('characters',allRows(cardQuery+'&'+filter),[]),
        section('lorebooks',allRows('scripts?script_type=eq.lorebook&'+filter),[]),
        snap?.posts||(uid?section('posts',allRows('posts?'+filter),[]):[])
      ]);
      const counts=new Map();
      const characters=chars.map(c=>{
        const item=card({...c,profiles:p});
        const t=document.createElement('template');t.innerHTML=item.bioHtml;
        item.description=t.content.textContent;
        if(!snap||item.isPublic)for(const tag of new Set(item.tags))counts.set(tag,(counts.get(tag)||0)+1);
        return item;
      });
      const popularTags=Array.from(counts,([name,usageCount])=>({name,usageCount})).sort((a,b)=>b.usageCount-a.usageCount);
      return {id:p.id,displayName:p.display_name,username:p.username,avatarUrl:image(p.avatar_url),bio:p.bio,pronouns:p.pronouns,
        joinedAt:p.created_at,verified:p.verified,accountStatus:p.account_status,isOwner:own,statusLocked:stats.statusLocked,
        customization:p.customization||{},theme:p.theme,unavailable,
        viewer:{isAuthenticated:!!uid,isFollowing:stats.isFollowing,canInteract:!!uid&&(own||stats.isFollowing)},
        stats,characters,popularTags,eventMedals:[],posts:posts.map(profilePost),
        lorebooks:books.map(t=>({id:t.id,title:t.name,description:t.description,updatedAt:t.updated_at}))};
    }
    if(path==='/me/characters'||path==='/characters'&&method==='GET'){
      const mine=path.startsWith('/me/');
      if(mine&&!uid)fail(401);
      const rows=await db(cardQuery+(mine?'&user_id=eq.'+uuid(uid):'&is_public=eq.true')+'&order=created_at.desc');
      return rows.map(card).filter(c=>mine||c.isPublic&&c.name.toLowerCase().includes((query.get('q')||'').toLowerCase()));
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
        return card(first(await db(cardQuery.replace('*,','*,character_definitions(*),')+'&id=eq.'+id)));
      }
      if(!uid)fail(401);
      const filter='characters?id=eq.'+id+'&user_id=eq.'+uuid(uid);
      if(method==='DELETE')return first(await db(filter,'DELETE'));
      if(method==='PATCH'&&id&&('allowDownload' in b||'showDefinition' in b)){
        first(await db(filter+'&select=id'));
        const flags={};
        if('allowDownload' in b)flags.allow_download=!!b.allowDownload;
        if('showDefinition' in b)flags.is_visible=!!b.showDefinition;
        return first(await db('character_definitions?character_id=eq.'+id,'PATCH',flags));
      }
      if(b.name&&b.definition)return {id:await rpc('rt_save_character',{cid:id,doc:b})};
      const patch={};
      if('isPublic' in b||'scheduledPublishAt' in b){
        patch.is_public=!!(b.isPublic||b.scheduledPublishAt);
        patch.publish_at=b.scheduledPublishAt||null;
      }
      if(!Object.keys(patch).length)fail(400);
      return first(await db(filter,'PATCH',patch));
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
      catch(e){return Response.json({}, {status:e.status||503});}
    }
    if(!/^\/api\/(auth\/me|reports|notifications|tags|(?:profile\/me|profiles\/[^/]+)(?:\/posts)?|posts\/[^/]+|me\/(chats|characters|following(?:\/[^/]+)?)|chats(?:\/[^/]+(?:\/messages)?)?|characters(?:\/[^/]+(?:\/publish)?)?)$/.test(url.pathname)){
      if(preview&&opts.method&&opts.method!=='GET')return Response.json({}, {status:403});
      return send(input,opts);
    }
    try{
      const data=opts.body instanceof FormData?{...Object.fromEntries(opts.body),files:opts.body.getAll('attachments')}:JSON.parse(opts.body||'{}');
      return Response.json(await route(url.pathname.slice(4),opts.method||'GET',data,url.searchParams));
    }catch(e){return Response.json({error:'Request failed'},{status:e.status||503});}
  };
  window.RT={ready,signin,oauth,logout,mod,owner:()=>session?.id||'guest',isAdmin:async()=>{await ready;return !!session&&await rpc('rt_admin');},
    read:id=>db('notifications?id=eq.'+uuid(id),'PATCH',{read_at:new Date().toISOString()})};
  addEventListener('DOMContentLoaded',async()=>{
    if(preview){
      document.body.inert=true;
      const banner=document.createElement('dialog');
      banner.textContent='Author preview · Read only · ';
      const back=document.createElement('a');back.href='admin.html';back.textContent='Exit';
      banner.append(back);document.documentElement.append(banner);banner.show();
      banner.style.cssText='position:fixed;top:0;z-index:999999;background:#143927;color:white;padding:10px';
    }else if(!location.pathname.endsWith('/admin.html')&&await RT.isAdmin().catch(()=>false)){
      const a=document.createElement('a');a.textContent='Moderation';a.href='admin.html';
      a.style.cssText='position:fixed;right:14px;bottom:15px;z-index:500;background:#ff2f87;color:white;border-radius:20px;padding:10px 18px';
      document.body.append(a);
    }
  });
})();
