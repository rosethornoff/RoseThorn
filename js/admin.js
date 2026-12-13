(() => {
  const $=id=>document.getElementById(id);
  const tabs={reports:'Reports',profiles:'Profiles',characters:'Characters',posts:'Posts',character_comments:'Character comments',post_comments:'Post comments',scripts:'Scripts'};
  const node=(type,label)=>{const n=document.createElement(type);n.textContent=label;return n;};
  let active='reports',offset=0,request=0;
  function row(r,kind){
    const article=node('article','');
    article.append(node('h2',r.name||r.username||r.title||r.reason||tabs[kind]),
      node('small',new Date(r.created_at).toLocaleString()+' · '+r.id),
      node('p',kind==='reports'?[r.target_type,r.target_id,r.details].join(' · '):String(r.content||r.display_name||r.description||r.user_id||'').slice(0,2000)));
    const actions=node('div','');actions.className='actions';
    if(kind==='profiles'||kind==='characters'){
      const path=kind==='profiles'?'profile.html?user='+encodeURIComponent(r.username):'character.html?id='+r.id;
      const link=node('a','Public view');link.href=path;
      const author=node('a','Author preview');author.href=path+'&authorPreview='+r.id;
      actions.append(link,author);
    }
    if(kind==='reports'){
      const link=node('a','Review reported page');
      link.href=(r.target_type==='profile'?'profile.html?user=preview':'character.html?id='+r.target_id)+'&authorPreview='+r.target_id;
      actions.append(link);
    }else{
      const remove=node('button','Delete');remove.className='danger';
      remove.onclick=async()=>{
        const warning=kind==='profiles'?'This permanently removes the profile and linked data including its private chats. The Auth identity remains. ':'This permanently deletes this item and dependent records. ';
        if(prompt(warning+'Type DELETE to confirm '+r.id)!=='DELETE')return;
        remove.disabled=true;
        try{await RT.mod('delete',kind,r.id);await load();}
        catch{$('status').textContent='Delete failed.';remove.disabled=false;}
      };
      actions.append(remove);
    }
    article.append(actions);return article;
  }
  async function load(){
    const seq=++request;
    $('items').replaceChildren();$('status').textContent='Loading…';
    $('prev').disabled=$('next').disabled=true;
    for(const b of $('tabs').children)b.setAttribute('aria-pressed',String(b.textContent===tabs[active]));
    try{
      const rows=await RT.mod('list:'+offset,active);
      if(seq!==request)return;
      $('status').textContent=rows.length?tabs[active]+' · '+(offset+1)+'–'+(offset+rows.length):'No more records.';
      $('items').replaceChildren(...rows.map(r=>row(r,active)));
      $('prev').disabled=!offset;$('next').disabled=rows.length<20;
    }catch{$('status').textContent='Access denied or request failed.';}
  }
  RT.isAdmin().then(ok=>{
    if(!ok)throw Error();
    $('controls').hidden=false;
    for(const [key,title] of Object.entries(tabs)){
      const b=node('button',title);b.onclick=()=>{active=key;offset=0;load();};$('tabs').append(b);
    }
    $('prev').onclick=()=>{offset=Math.max(0,offset-20);load();};
    $('next').onclick=()=>{offset+=20;load();};
    load();
  }).catch(()=>$('status').textContent='Sign in with the verified support account.');
})();
