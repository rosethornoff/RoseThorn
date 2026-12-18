(()=>{
 const pages=new Set('admin character chat create_character create_script index my_characters my_chats my_personas polls posts profile profile_settings script script_editor scripts'.split(' '));
 const path=location.pathname,page=path.split('/').pop().replace(/\.html$/,'')||'index';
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
 if(page==='index'){
   const k=kinds.find(key=>p.get(key)?.includes('_'+key+'-'));
   const target=k==='lorebook'?'script':k||p.get('page');
   if(target!=='index'&&pages.has(target)){
     if(k){p.set(k==='profile'?'user':'id',p.get(k).split('_'+k+'-')[0]);p.delete(k)}
     if(target==='profile')p.set('_rtv','clear3');
     p.delete('page');u.pathname=root.pathname+target+'.html';location.replace(u.href);return
   }
 }else if(pages.has(page)){
   if(page==='profile')p.delete('_rtv');
   u.pathname=root.pathname;p.set('page',page);history.replaceState(history.state,'',u)
 }
 function clean(a){
   if(!a.matches('a[href]')||a.hasAttribute('download'))return;
   let v;try{v=new URL(a.href)}catch{return}
   const file=v.pathname.slice(root.pathname.length);
   if(v.origin!==root.origin||!v.pathname.startsWith(root.pathname)||!file.endsWith('.html'))return;
   const dest=file.slice(0,-5);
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
