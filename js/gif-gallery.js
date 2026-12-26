/* Shared approved GIF gallery: moderator upload, member selection. */
(()=>{
  const style=document.createElement('style');style.textContent=`
  .rt-approved-gif-popup{position:fixed;inset:auto;margin:0;box-sizing:border-box;width:min(420px,calc(100vw - 16px));max-height:min(350px,calc(100dvh - 16px));padding:10px;background:#10251c;color:#f7d6e6;border:1px solid #ff8fbe66;border-radius:14px;box-shadow:0 12px 40px #0009;z-index:2147483000;overflow:auto;scrollbar-width:thin;scrollbar-color:#b56e92 transparent}
  .rt-approved-gif-head{display:flex;align-items:center;justify-content:space-between;font-size:13px;margin:0 0 8px;gap:8px}
  .rt-approved-gif-gallery{display:flex;flex-direction:column;gap:8px;min-width:0;width:100%;box-sizing:border-box}
  .rt-approved-gif-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;align-items:start}
  .rt-approved-gif-item{position:relative;min-width:0}
  .rt-approved-gif-gallery button,.rt-approved-gif-close{color:#f7d6e6;background:#142b22;border:1px solid #ff8fbe45;border-radius:8px;padding:5px 8px;cursor:pointer;font:inherit}
  .rt-approved-gif-gallery button:hover,.rt-approved-gif-close:hover{border-color:#ff8fbe}
  .rt-approved-gif-gallery .rt-approved-gif-thumb{display:block;width:100%;aspect-ratio:4/3;padding:0;overflow:hidden}
  .rt-approved-gif-thumb img{display:block;width:100%;height:100%;object-fit:contain}
  .rt-approved-gif-gallery .rt-approved-gif-remove,.rt-approved-gif-gallery .rt-approved-gif-favorite{position:absolute;top:3px;width:21px;height:21px;display:grid;place-items:center;padding:0;background:#0b1412df;font-size:14px;line-height:1;border-radius:6px}
  .rt-approved-gif-remove{right:3px}.rt-approved-gif-favorite{left:3px}
  .rt-approved-gif-gallery .rt-approved-gif-favorite[aria-pressed=true]{color:#ff78b1;border-color:#ff78b1}
  @supports selector(::-webkit-scrollbar){.rt-approved-gif-popup,.rt-approved-gif-links textarea{scrollbar-width:auto;scrollbar-color:auto}}
  .rt-approved-gif-popup::-webkit-scrollbar,.rt-approved-gif-links textarea::-webkit-scrollbar{width:6px;height:6px}
  .rt-approved-gif-popup::-webkit-scrollbar-track,.rt-approved-gif-links textarea::-webkit-scrollbar-track{background:transparent}
  .rt-approved-gif-popup::-webkit-scrollbar-thumb,.rt-approved-gif-links textarea::-webkit-scrollbar-thumb{background:#b56e92;border-radius:10px}
  .rt-approved-gif-popup::-webkit-scrollbar-button,.rt-approved-gif-links textarea::-webkit-scrollbar-button{display:none!important;width:0!important;height:0!important}
  .rt-approved-gif-tabs,.rt-approved-gif-toolbar{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
  .rt-approved-gif-tabs button{font-size:12px;border-radius:999px}
  .rt-approved-gif-tabs button[aria-pressed=true]{background:#ff2f872b;border-color:#ff8fbe;color:#fff}
  .rt-approved-gif-links{display:grid;gap:6px;width:100%}
  .rt-approved-gif-links textarea{width:100%;min-height:64px;box-sizing:border-box;resize:vertical;border:1px solid #ff8fbe45;border-radius:8px;background:#0c1a14;color:#f7d6e6;font:inherit;font-size:12px;padding:7px;scrollbar-width:thin;scrollbar-color:#b56e92 transparent}
  .rt-approved-gif-notice{margin:0;color:#b5c7bf;font-size:11px;overflow-wrap:anywhere}
  .rt-approved-gif-gallery [hidden]{display:none!important}
  .rt-approved-gif-status{font-size:12px;color:#b5c7bf;text-align:center;margin:4px 0}
  .rt-approved-gif-add{align-self:flex-start;font-size:12px!important}
  `;document.head.append(style);
  let current=null,currentObserver=null;
  function mount(root,select){
    const wrapper=document.createElement('div');wrapper.className='rt-approved-gif-gallery';
    const tabs=document.createElement('div'),toolbar=document.createElement('div'),grid=document.createElement('div'),status=document.createElement('p'),more=document.createElement('button');
    tabs.className='rt-approved-gif-tabs';tabs.hidden=true;toolbar.className='rt-approved-gif-toolbar';toolbar.hidden=true;
    grid.className='rt-approved-gif-grid';status.className='rt-approved-gif-status';status.setAttribute('role','status');
    more.type='button';more.textContent='Load more';more.hidden=true;
    wrapper.append(tabs,toolbar,grid,status,more);root.replaceChildren(wrapper);
    let offset=0,staff=false,member=false,loading=false,epoch=0,view='all';
    const favorites=new Map();
    function makeButton(text,klass=''){const b=document.createElement('button');b.type='button';b.textContent=text;if(klass)b.className=klass;return b;}
    const allTab=makeButton('All GIFs'),favTab=makeButton('♥ Favorites');tabs.append(allTab,favTab);
    function syncTabs(){allTab.setAttribute('aria-pressed',String(view==='all'));favTab.setAttribute('aria-pressed',String(view==='favorites'));}
    async function switchTab(next){view=next;syncTabs();await load(true);}
    allTab.onclick=()=>switchTab('all');favTab.onclick=async()=>{try{await readFavorites();await switchTab('favorites')}catch{status.textContent='Could not load favorites.';}};
    async function readFavorites(){
      const rows=await RT.approvedGifFavorites();
      favorites.clear();for(const r of rows){const a=r.rt_approved_gifs;if(a?.id)favorites.set(a.id,a);}
    }
    function renderItem(row){
      const item=document.createElement('div'),button=makeButton('','rt-approved-gif-thumb'),img=new Image();
      item.className='rt-approved-gif-item';
      button.title=row.name;button.setAttribute('aria-label','Insert '+row.name);img.alt=row.name;img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';img.src=row.src;
      button.append(img);button.onclick=()=>select(row.src);item.append(button);
      if(member){
        const heart=makeButton('','rt-approved-gif-favorite');
        function syncHeart(){const selected=favorites.has(row.id);heart.textContent=selected?'♥':'♡';heart.setAttribute('aria-pressed',String(selected));heart.title=selected?'Remove from favorites':'Add to favorites';heart.setAttribute('aria-label',heart.title);}
        syncHeart();
        heart.onclick=async()=>{if(heart.disabled)return;heart.disabled=true;const selected=!favorites.has(row.id);
          try{await RT.setApprovedGifFavorite(row.id,selected);if(selected)favorites.set(row.id,row);else favorites.delete(row.id);syncHeart();if(wrapper.isConnected&&(view==='favorites'||!item.isConnected))await load(true);}
          catch{status.textContent='Could not update favorites.';}finally{heart.disabled=false;}
        };item.append(heart);
      }
      if(staff){
        const remove=makeButton('×','rt-approved-gif-remove');remove.title='Remove from gallery';remove.setAttribute('aria-label',remove.title);
        remove.onclick=async()=>{if(!await RT.ask('Remove GIF?','It will no longer be available for new attachments. Existing messages keep it.','Remove'))return;remove.disabled=true;try{await RT.removeApprovedGif(row.id);favorites.delete(row.id);await load(true)}catch{status.textContent='Could not remove GIF.';remove.disabled=false}};
        item.append(remove);
      }
      return item;
    }
    async function load(reset=false){
      if(loading&&!reset)return;
      const run=++epoch;loading=true;more.disabled=true;
      if(reset){offset=0;grid.replaceChildren();}
      status.textContent='Loading…';
      try{
        const rows=view==='favorites'?[...favorites.values()].reverse():await RT.approvedGifs(offset);
        if(run!==epoch||!wrapper.isConnected)return;
        for(const row of rows)grid.append(renderItem(row));
        offset+=rows.length;more.hidden=view==='favorites'||rows.length<60;status.textContent=offset?'':view==='favorites'?'No favorite GIFs yet.':'No approved GIFs yet.';
      }catch{if(run===epoch)status.textContent='Could not load GIFs.';}
      finally{if(run===epoch){loading=false;more.disabled=false;}}
    }
    more.onclick=()=>load();
    function initModeration(){
      const add=makeButton('+ Add GIFs','rt-approved-gif-add'),links=makeButton('+ Links','rt-approved-gif-add'),input=document.createElement('input');
      input.type='file';input.accept='image/gif,.gif';input.multiple=true;input.hidden=true;
      const box=document.createElement('div'),textarea=document.createElement('textarea'),save=makeButton('Add links','rt-approved-gif-add'),notice=document.createElement('p');
      box.className='rt-approved-gif-links';box.hidden=true;textarea.rows=3;textarea.placeholder='HTTPS .gif URLs, one per line';textarea.setAttribute('aria-label','GIF links');notice.className='rt-approved-gif-notice';notice.setAttribute('role','status');
      box.append(textarea,save);toolbar.append(add,links,input,box,notice);toolbar.hidden=false;
      let busy=false;
      function errorText(e){return e?.status===409?'Already in gallery':e?.message||'Could not add GIF.';}
      async function batch(items,work){
        if(busy||!items.length)return null;
        busy=true;add.disabled=links.disabled=save.disabled=textarea.disabled=true;
        const failed=[];let added=0,done=0;
        try{
          for(const item of items){
            notice.textContent='Adding '+(done+1)+' / '+items.length+'…';
            try{await work(item);added++;}catch(e){failed.push({item,error:errorText(e)});}
            done++;
          }
          if(added&&wrapper.isConnected)await switchTab('all');
          notice.textContent=added+' added'+(failed.length?', '+failed.length+' failed: '+failed[0].error:'')+'.';
          return failed;
        }finally{busy=false;add.disabled=links.disabled=save.disabled=textarea.disabled=false;}
      }
      add.onclick=()=>input.click();links.onclick=()=>{box.hidden=!box.hidden;if(!box.hidden)textarea.focus();};
      input.onchange=async()=>{const files=Array.from(input.files||[]);input.value='';await batch(files,file=>RT.addApprovedGif(file));};
      save.onclick=async()=>{const urls=[...new Set(textarea.value.trim().split(/\s+/).filter(Boolean))];if(!urls.length){notice.textContent='Paste direct HTTPS .gif links.';return;}const failed=await batch(urls,url=>RT.addApprovedGifLink(url));if(failed){textarea.value=failed.map(x=>x.item).join('\n');if(!failed.length)box.hidden=true;}};
    }
    (async()=>{
      try{await RT.ready;member=RT.owner()!=='guest';const result=await Promise.allSettled([RT.isAdmin(),member?readFavorites():Promise.resolve()]);staff=result[0].status==='fulfilled'&&!!result[0].value;
        if(!wrapper.isConnected)return;
        if(member){tabs.hidden=false;syncTabs();}
        if(staff)initModeration();
        await load(true);
      }catch{if(wrapper.isConnected)status.textContent='Could not load GIFs.';}
    })();
  }
  function close(){
    if(!current)return;const {panel,anchor}=current;current=null;
    anchor?.setAttribute('aria-expanded','false');
    currentObserver?.disconnect();currentObserver=null;if(panel.hidePopover&&panel.matches(':popover-open'))panel.hidePopover();panel.remove();
  }
  function place(){
    if(!current)return;const {panel,anchor}=current;
    if(!anchor?.isConnected){close();return;}
    const r=anchor.getBoundingClientRect(),width=panel.offsetWidth||420;
    const availableTop=r.top-8,availableBottom=window.innerHeight-r.bottom-8;
    const above=availableTop>=Math.min(350,availableBottom);const room=Math.max(100,above?availableTop:availableBottom);
    panel.style.maxHeight=Math.min(350,room,window.innerHeight-16)+'px';
    const h=panel.offsetHeight;
    panel.style.left=Math.max(8,Math.min(r.left,window.innerWidth-width-8))+'px';
    panel.style.top=Math.max(8,Math.min(above?r.top-h-6:r.bottom+6,window.innerHeight-h-8))+'px';
  }
  function open(anchor,select){
    if(current?.anchor===anchor){close();return;}close();
    anchor=anchor?.getBoundingClientRect?anchor:document.activeElement;
    if(!anchor?.getBoundingClientRect)return;
    const panel=document.createElement('div');panel.className='rt-approved-gif-popup';panel.setAttribute('role','dialog');panel.setAttribute('aria-label','GIF gallery');
    panel.innerHTML='<header class="rt-approved-gif-head"><strong>GIF gallery</strong><button type="button" class="rt-approved-gif-close" aria-label="Close">×</button></header><div data-gallery></div>';
    (anchor.closest('dialog[open]')||document.body).append(panel);current={panel,anchor};
    anchor.setAttribute('aria-expanded','true');panel.querySelector('button').onclick=close;
    if(panel.showPopover){panel.setAttribute('popover','manual');panel.showPopover();}
    mount(panel.querySelector('[data-gallery]'),src=>{close();select(src)});
    place();if(window.ResizeObserver){currentObserver=new ResizeObserver(()=>{if(current?.panel===panel)place()});currentObserver.observe(panel);}
    return panel;
  }
  document.addEventListener('pointerdown',e=>{if(current&&!current.panel.contains(e.target)&&!current.anchor.contains(e.target)&&!e.target.closest('dialog[open]'))close()},true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&current){e.preventDefault();e.stopPropagation();close()}},true);
  window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
  window.RTGifGallery={open,close,mount};
})();
