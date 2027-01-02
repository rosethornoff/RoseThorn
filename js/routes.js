(()=>{
 const pages=new Set('admin awards character chat create_character create_script index my_characters my_chats my_personas polls feed privacy profile profile_settings script script_editor scripts shop community'.split(' '));
 const path=location.pathname,actualPage=path.split('/').pop().replace(/\.html$/,'')||'index',page=actualPage==='posts'?'feed':actualPage;
 const root=new URL('./',location.href);
 const slug=s=>String(s||'').trim().replace(/[^\p{L}\p{N}\p{M}]+/gu,'-').replace(/^-|-$/g,'');
 const norm=s=>String(s||'').normalize('NFKC').toLowerCase().trim().replace(/^[@#]/,'');
 const matches=(values,q)=>norm(values.join(' ')).includes(norm(q));
 const kinds=['profile','character','script','lorebook'];
 function url(kind,id,name,base=root){
   const u=new URL(base),p=u.searchParams;
   u.pathname=root.pathname;
   for(const k of [...kinds,'page','id','user','author'])p.delete(k);
   p.set(kind,id+'_'+kind+(kind==='profile'?'-of':'')+'-'+slug(name));
   return u.href
 }
 function show(kind,id,name){
   if(id&&name)history.replaceState(history.state,'',url(kind,id,name,location.href))
 }
 window.Routes={page,path,matches,url,show,norm};
 if(location.protocol==='file:')return;
 const u=new URL(location.href),p=u.searchParams;
 if(actualPage==='posts'){p.delete('page');u.pathname=root.pathname+'feed.html';location.replace(u.href);return;}
 if(page==='index'){
   const k=kinds.find(key=>p.get(key)?.includes('_'+key+'-'));
   const target=k==='lorebook'?'script':k||(p.get('page')==='posts'?'feed':p.get('page'));
   if(target!=='index'&&pages.has(target)){
     if(k){p.set(k==='profile'?'user':'id',p.get(k).split('_'+k+'-')[0]);p.delete(k)}
     if(target==='profile')p.set('_rtv','clear3');
     p.delete('page');u.pathname=root.pathname+target+'.html';location.replace(u.href);return
   }
   if(path.endsWith('/index.html')){u.pathname=root.pathname;history.replaceState(history.state,'',u)}
 }else if(pages.has(page)){
   if(page==='profile')p.delete('_rtv');
   u.pathname=root.pathname;p.set('page',page);history.replaceState(history.state,'',u)
 }
 function clean(a){
   if(!a.matches('a[href]')||a.hasAttribute('download'))return;
   let v;try{v=new URL(a.href)}catch{return}
   const file=v.pathname.slice(root.pathname.length);
   if(v.origin!==root.origin||!v.pathname.startsWith(root.pathname)||!file.endsWith('.html'))return;
   const dest=file==='posts.html'?'feed':file.slice(0,-5);
   if(!pages.has(dest))return;
   v.pathname=root.pathname;
   if(dest!=='index')v.searchParams.set('page',dest);
   a.href=v.href
 }
 document.addEventListener('DOMContentLoaded',()=>{
   document.querySelectorAll('a[href]').forEach(clean);
   new MutationObserver(rs=>{for(const r of rs){
     if(r.type==='attributes')clean(r.target);
     else for(const n of r.addedNodes)if(n.nodeType===1){clean(n);n.querySelectorAll('a[href]').forEach(clean)}
   }}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['href']});
   for(const input of document.querySelectorAll('#headerSearch,#quickSearch,#searchInput')){
     const list=document.createElement('div');list.className='rt-results';list.hidden=true;
     document.body.append(list);
     let timer,seq=0,index=-1;
     const hide=()=>{seq++;clearTimeout(timer);list.hidden=true};
     function place(){
       const b=input.getBoundingClientRect();
       if(b.bottom>innerHeight-130){list.style.cssText='bottom:'+Math.max(8,innerHeight-b.top+6)+'px;left:'+Math.max(8,Math.min(innerWidth-368,b.left))+'px;max-height:45vh';return}
       list.style.cssText='top:'+(b.bottom+6)+'px;left:'+Math.max(8,Math.min(innerWidth-368,b.left))+'px;max-height:'+Math.max(80,innerHeight-b.bottom-25)+'px'
     }
     function search(){
       hide();const q=norm(input.value),n=seq;index=-1;if(!q)return;
       timer=setTimeout(async()=>{
         try{
           const rows=await RT.search(q);
           if(seq!==n)return;
           list.replaceChildren();
           for(const row of rows){
             const a=document.createElement('a');
             a.textContent=row.label+' · '+row.kind+' @'+row.handle;
             a.href=url(row.kind,row.id,row.kind==='profile'?row.handle:row.label);list.append(a)
           }
           if(!rows.length)list.textContent='No matches';
         }catch{if(seq!==n)return;list.textContent='Search unavailable. Try again.'}
         place();list.hidden=false
       },240)
     }
     input.addEventListener('input',search);
     input.addEventListener('focus',search);
     input.addEventListener('keydown',e=>{
       if(e.isComposing)return;
       if(e.key==='Escape')return hide();
       if(e.key==='Enter'){
         e.stopImmediatePropagation();e.preventDefault();
         const selected=list.hidden?null:list.children[index];hide();
         if(selected)selected.click();
         else if(page!=='index')location.assign('./?q='+encodeURIComponent(input.value.trim()));
         else input.blur();
       }else if(!list.hidden&&list.children.length&&['ArrowUp','ArrowDown'].includes(e.key)){
         e.preventDefault();const links=list.children;
         links[index]?.classList.remove('chosen');
         index=(index+(e.key==='ArrowDown'?1:-1)+links.length)%links.length;
         links[index].classList.add('chosen');links[index].scrollIntoView({block:'nearest'})
       }
     },true);
     document.addEventListener('pointerdown',e=>{if(e.target!==input&&!list.contains(e.target))hide()});
     window.addEventListener('scroll',()=>{if(!list.hidden)place()},{passive:true});
   }
 })
})();

// Shared close control for native dialogs, custom overlays, and dynamically built popups.
(()=>{
  const style=document.createElement('link');
  style.rel='stylesheet';
  style.href=new URL('css/modal-close.css?v=dec21-close3',new URL('./',location.href)).href;
  document.head.append(style);
  const namespace='http://www.w3.org/2000/svg';
  const pathData='M6.99486 7.00636C6.60433 7.39689 6.60433 8.03005 6.99486 8.42058L10.58 12.0057L6.99486 15.5909C6.60433 15.9814 6.60433 16.6146 6.99486 17.0051C7.38538 17.3956 8.01855 17.3956 8.40907 17.0051L11.9942 13.4199L15.5794 17.0051C15.9699 17.3956 16.6031 17.3956 16.9936 17.0051C17.3841 16.6146 17.3841 15.9814 16.9936 15.5909L13.4084 12.0057L16.9936 8.42059C17.3841 8.03007 17.3841 7.3969 16.9936 7.00638C16.603 6.61585 15.9699 6.61585 15.5794 7.00638L11.9942 10.5915L8.40907 7.00636C8.01855 6.61584 7.38538 6.61584 6.99486 7.00636Z';
  const popup='dialog,[role="dialog"],.modal,.modal-backdrop,.rt-modal,.rt-modal-backdrop,.rt-table-context,.rt-popover';
  const heads='header,.modal-head,.modal-header,.rt-modal-header,.rt-modal-head';
  const rich='[contenteditable="true"],.rt-bio,.post-body,.rt-post-content';
  const glyph=/^(?:[×✕✖⨉╳☓xX]|(?:close|dismiss)\s*[×✕✖⨉╳☓xX]|[×✕✖⨉╳☓xX]\s*(?:close|dismiss))$/i;
  function decorate(button){
    if(!button?.matches('button')||button.closest(rich))return;
    if(button.classList.contains('rt-close-control')&&button.querySelector(':scope > .rt-close-icon'))return;
    const label=(button.getAttribute('aria-label')||'').trim();
    const title=(button.getAttribute('title')||'').trim();
    const text=button.textContent.trim();
    const metadata=[label,title,button.id,button.getAttribute('class')||'',...Object.keys(button.dataset)].join(' ');
    // A cross on a delete/remove chip is not a window-close control.
    if(/(?:remove|delete|clear[-_ ]?image|unassign)/i.test(metadata)&&!(/^(close|dismiss)\b/i.test(label)||/^(close|dismiss)\b/i.test(title)))return;
    const named=button.matches('.modal-close,.rt-modal-close,.rt-editor-media-close,.rt-scfg-close,.emoji-picker-close,[data-close-modal],[data-close-dialog],[data-close-author],[data-close]')||
      /^(?:close|dismiss)\b/i.test(label)||/^(?:close|dismiss)\b/i.test(title)||
      /^(?:close|dismiss)|(?:close|dismiss)$/i.test(button.id)||
      /(?:^|[-_\s])(?:close|dismiss)(?:[-_\s]|$)/i.test(button.className)||
      /^discard preview$/i.test(label);
    const insideHeader=button.closest(popup)&&button.closest(heads);
    const fullscreenExit=button.id==='closeCardFullscreenBtn'&&/^[×✕✖]\s*Exit Fullscreen$/i.test(text);
    const iconOnly=fullscreenExit||glyph.test(text)||(!text&&!!button.querySelector('svg'))||
      (!!button.querySelector('svg')&&/^(close|dismiss)$/i.test(text));
    if(!iconOnly||(!named&&!insideHeader))return;
    const svg=document.createElementNS(namespace,'svg');
    svg.setAttribute('class','rt-close-icon');svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.setAttribute('fill','none');
    const path=document.createElementNS(namespace,'path');path.setAttribute('d',pathData);path.setAttribute('fill','currentColor');svg.append(path);
    if(!label)button.setAttribute('aria-label',fullscreenExit?'Exit fullscreen':/^(?:close|dismiss)\b/i.test(title)?title:'Close');
    if(fullscreenExit&&!title)button.title='Exit fullscreen';
    button.classList.add('rt-close-control');button.replaceChildren(svg);
  }
  function scan(node){
    if(node.nodeType!==1)return;
    if(node.matches('button'))decorate(node);
    else node.querySelectorAll('button').forEach(decorate);
  }
  function start(){
    scan(document.body);
    // Keep existing button elements, event handlers, placement and keyboard behavior intact.
    new MutationObserver(records=>{
      for(const record of records){
        if(record.type==='attributes'){if(record.target.matches('button'))decorate(record.target);continue}
        const target=record.target.nodeType===1?record.target:record.target.parentElement;
        if(target?.closest('button'))decorate(target.closest('button'));
        for(const node of record.addedNodes)scan(node);
      }
    }).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-label','title','id']});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
