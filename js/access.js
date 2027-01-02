(() => {
  const root=document.documentElement;
  const page=Routes.path.split('/').pop()||'index.html';
  const params=new URLSearchParams(location.search);
  const ownProfile=page==='profile.html'&&!(params.get('user')||params.get('author'));
  const protectedPage=ownProfile||page==='script.html'&&!params.get('id')||root.hasAttribute('data-members-only');
  if(protectedPage)root.dataset.membersOnly='';
  const publicPages=new Set(['index.html','character.html','profile.html','polls.html','script.html','privacy.html','community.html']);
  const loginURL='index.html?auth=login';
  let member=false;
  function login(){
    if(page==='index.html'&&typeof window.setAuthMode==='function'){
      window.closeModals();
      window.setAuthMode('login');
      window.openModal(document.getElementById('loginModal'));
    }else location.assign(loginURL);
  }
  const requiresAccount=[
    '.guest-login','[data-open-create]','[data-tab="favorites"]','[data-tab="following"]',
    '.favorite','#authorModalFollowBtn','#followCreatorBtn','#followButton','#statFavBtn','#sideFavBtn',
    '#startChatBtn','#openPersonaModalBtn','#downloadCharCardBtn','#openLorebookBtn',
    '#openReportCharBtn','#openBlockCharBtn','#openReportProfileBtn','#openBlockProfileBtn',
    '#editProfileButton','#customizeStyleButton','#postComposer','[data-tab="postsPanel"]',
    '#commentForm','.reply-form','.c-react-pill','.c-act-btn','.tg-react-emoji',
    '[data-open-poll]','#submitVoteBtn','#finalConfirmVoteBtn','a[download]',
    '#createForm','#creatorPanel','#editProfileForm','#customizeStyleForm'
  ].join(',');
  function guard(event){
    if(member||!(event.target instanceof Element))return;
    const link=event.target.closest('a[href]');
    let restricted=event.target.closest(requiresAccount);
    if(link){
      const url=new URL(link.href,location.href);
      const file=url.searchParams.has('page')?url.searchParams.get('page')+'.html':url.pathname.split('/').pop();
      if(url.origin===location.origin&&file.endsWith('.html')&&(!publicPages.has(file)||
        file==='profile.html'&&!(url.searchParams.get('user')||url.searchParams.get('author'))||
        file==='script.html'&&!url.searchParams.get('id')))restricted=true;
    }
    if(!restricted)return;
    event.preventDefault();event.stopImmediatePropagation();
    login();
  }
  for(const name of ['click','submit','auxclick'])window.addEventListener(name,guard,true);
  async function boot(){
    await RT.ready;
    if(RT.owner()!=='guest'){
      try{
        const ctrl=new AbortController();
const t=setTimeout(()=>ctrl.abort(),4000);
const res=await fetch('/api/auth/me',{signal:ctrl.signal}).finally(()=>clearTimeout(t));
        if(!res.ok&&res.status>=500&&protectedPage){
          root.removeAttribute('data-members-only');
          const retry=document.createElement('button');
          retry.textContent='Connection interrupted · Retry';
          retry.onclick=()=>location.reload();
          document.body.replaceChildren(retry);return;
        }
        member=res.ok&&!!(await res.json()).user?.id;
      }catch{member=false;}
    }
    if(!member&&protectedPage){location.replace(loginURL);return;}
    root.dataset.access=member?'member':'guest';
    window.dispatchEvent(new Event('rt-access-ready'));
    for(const placeholder of document.querySelectorAll('script[data-member-src]')){
      if(!member&&!(page==='script.html'&&placeholder.hasAttribute('data-public-script')))continue;
      await new Promise((resolve,reject)=>{
        const tag=document.createElement('script');
        tag.src=placeholder.dataset.memberSrc;
        tag.onload=resolve;tag.onerror=reject;placeholder.replaceWith(tag);
      });
    }
    if(!member){
      const input=document.querySelector('#commentInput');
      if(input){input.readOnly=true;input.placeholder='Log in to comment';}
      const create=document.querySelector('[data-open-create]');
      if(create)create.textContent='Log In';
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
})();
