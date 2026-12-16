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
    if(kind==='reports'&&['gif','post_gif'].includes(r.target_type)){
      const view=node('button','Review GIF');
      view.onclick=async()=>{
        if(r.target_type==='post_gif'){
          const urls=await RT.reviewPostGifs(r.target_id).catch(()=>[]);
          view.textContent=urls.length?'GIFs':'GIF unavailable';view.disabled=true;
          for(const url of urls){
            const pic=new Image();pic.src=url;pic.style.maxWidth='min(100%,340px)';view.after(pic);
          }
          return;
        }
        const src=await RT.reviewGif(r.target_id).catch(()=>null);
        if(!src){view.textContent='GIF unavailable';return}
        const img=new Image();img.referrerPolicy='no-referrer';img.src=src;img.style.maxWidth='min(100%,340px)';
        view.replaceWith(img);
      };
      if(r.target_type==='post_gif'){actions.append(view);article.append(actions);return article}
      const remove=node('button','Delete comment');
      remove.onclick=async()=>{
        if(await RT.ask('Delete reported comment?','This removes the comment and its GIF.','Delete')){
          try{await RT.mod('delete','post_comments',r.target_id);load()}catch{$('status').textContent='Could not remove comment'}
        }
      };
      actions.append(view,remove);
    }else if(kind==='reports'){
      const link=node('a','Review reported page');
      link.href=(['profile','account_closure'].includes(r.target_type)?'profile.html?user=preview':'character.html?id='+r.target_id)+'&authorPreview='+r.target_id;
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
    $('reviewPages').hidden=true;
    for(const b of $('tabs').children)b.setAttribute('aria-pressed',String(b.textContent===tabs[active]));
    try{
      const {rows,total}=await RT.review(active,$('reviewSearch').value,1+offset/20);
      if(seq!==request)return;
      if(total&&offset>=total){offset=Math.floor((total-1)/20)*20;return load();}
      $('status').textContent=total?tabs[active]+' · '+total:'No matching records';
      $('items').replaceChildren(...rows.map(r=>row(r,active)));
      RT.pages($('reviewPages'),total,offset/20+1,20,page=>{offset=(page-1)*20;load();$('tabs').scrollIntoView();});
    }catch{$('status').textContent='Access denied or request failed.';}
  }
  RT.isAdmin().then(ok=>{
    if(!ok)throw Error();
    $('controls').hidden=false;
    for(const [key,title] of Object.entries(tabs)){
      const b=node('button',title);b.onclick=()=>{active=key;$('reviewSearch').value='';offset=0;load();};$('tabs').append(b);
    }
    let timer;
    $('reviewSearch').oninput=()=>{request++;offset=0;clearTimeout(timer);timer=setTimeout(load,250);};
    load();
  }).catch(()=>$('status').textContent='Sign in with the verified support account.');
})();
