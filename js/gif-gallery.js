/* Shared approved GIF gallery: moderator upload, member selection. */
(()=>{
  const style=document.createElement('style');style.textContent=`
  .rt-approved-gif-popup{position:fixed;inset:auto;margin:0;box-sizing:border-box;width:min(310px,calc(100vw - 16px));max-height:min(350px,calc(100dvh - 16px));padding:10px;background:#10251c;color:#f7d6e6;border:1px solid #ff8fbe66;border-radius:14px;box-shadow:0 12px 40px #0009;z-index:2147483000;overflow:auto;scrollbar-width:thin}
  .rt-approved-gif-head{display:flex;align-items:center;justify-content:space-between;font-size:13px;margin:0 0 8px;gap:8px}
  .rt-approved-gif-gallery{display:flex;flex-direction:column;gap:8px;min-width:0;width:100%;box-sizing:border-box}
  .rt-approved-gif-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;align-items:start}
  .rt-approved-gif-item{position:relative;min-width:0}
  .rt-approved-gif-gallery button,.rt-approved-gif-close{color:#f7d6e6;background:#142b22;border:1px solid #ff8fbe45;border-radius:8px;padding:5px 8px;cursor:pointer;font:inherit}
  .rt-approved-gif-gallery button:hover,.rt-approved-gif-close:hover{border-color:#ff8fbe}
  .rt-approved-gif-gallery .rt-approved-gif-thumb{display:block;width:100%;aspect-ratio:4/3;padding:0;overflow:hidden}
  .rt-approved-gif-thumb img{display:block;width:100%;height:100%;object-fit:contain}
  .rt-approved-gif-gallery .rt-approved-gif-remove{position:absolute;top:3px;right:3px;padding:1px 5px;background:#0b1412df;font-size:16px;line-height:1.2}
  .rt-approved-gif-status{font-size:12px;color:#b5c7bf;text-align:center;margin:4px 0}
  .rt-approved-gif-add{align-self:flex-start;font-size:12px!important}
  `;document.head.append(style);
  let current=null,currentObserver=null;
  function mount(root,select){
    const wrapper=document.createElement('div');wrapper.className='rt-approved-gif-gallery';
    const toolbar=document.createElement('div'),grid=document.createElement('div'),status=document.createElement('p'),more=document.createElement('button');
    grid.className='rt-approved-gif-grid';status.className='rt-approved-gif-status';status.setAttribute('role','status');
    more.type='button';more.textContent='Load more';more.hidden=true;
    wrapper.append(toolbar,grid,status,more);root.replaceChildren(wrapper);
    let offset=0,staff=false,loading=false,epoch=0;
    async function load(reset=false){
      if(loading&&!reset)return;
      const run=++epoch;loading=true;more.disabled=true;
      if(reset){offset=0;grid.replaceChildren();}
      status.textContent='Loading…';
      try{
        const rows=await RT.approvedGifs(offset);
        if(run!==epoch||!wrapper.isConnected)return;
        for(const row of rows){
          const item=document.createElement('div'),button=document.createElement('button'),img=new Image();
          item.className='rt-approved-gif-item';button.type='button';button.className='rt-approved-gif-thumb';
          button.title=row.name;button.setAttribute('aria-label','Insert '+row.name);img.alt=row.name;img.loading='lazy';img.decoding='async';img.src=row.src;
          button.append(img);button.onclick=()=>select(row.src);item.append(button);
          if(staff){
            const remove=document.createElement('button');remove.type='button';remove.className='rt-approved-gif-remove';remove.textContent='×';remove.title='Remove from gallery';
            remove.onclick=async()=>{if(!await RT.ask('Remove GIF?','It will no longer be available for new attachments. Existing messages keep it.','Remove'))return;remove.disabled=true;try{await RT.removeApprovedGif(row.id);await load(true)}catch{status.textContent='Could not remove GIF.';remove.disabled=false}};
            item.append(remove);
          }
          grid.append(item);
        }
        offset+=rows.length;more.hidden=rows.length<60;status.textContent=offset?'':'No approved GIFs yet.';
      }catch{if(run===epoch)status.textContent='Could not load GIFs.';}
      finally{if(run===epoch){loading=false;more.disabled=false;}}
    }
    more.onclick=()=>load();
    (async()=>{
      staff=await RT.isAdmin().catch(()=>false);if(!wrapper.isConnected)return;
      if(staff){
        const add=document.createElement('button'),input=document.createElement('input');add.type='button';add.className='rt-approved-gif-add';add.textContent='+ Add GIF';
        input.type='file';input.accept='image/gif,.gif';input.hidden=true;toolbar.append(add,input);
        add.onclick=()=>input.click();
        input.onchange=async()=>{const file=input.files[0];input.value='';if(!file)return;add.disabled=true;status.textContent='Uploading…';try{await RT.addApprovedGif(file);await load(true)}catch(e){status.textContent=e.message||'Could not upload GIF.'}finally{add.disabled=false}};
      }else toolbar.hidden=true;
      await load(true);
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
    const r=anchor.getBoundingClientRect(),width=panel.offsetWidth||310;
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
