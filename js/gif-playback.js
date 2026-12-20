(()=>{
  const key='rt-manual-gif';
  const root=document.documentElement;
  const blobs=new Set();
  const create=URL.createObjectURL, revoke=URL.revokeObjectURL;
  URL.createObjectURL=function(file){
    const src=create.call(URL,file);
    if(file.type==='image/gif')blobs.add(src);
    return src;
  };
  URL.revokeObjectURL=function(src){blobs.delete(src);revoke.call(URL,src)};
  const gif=src=>blobs.has(src)||/^(?:data:image\/gif[;,])|\.gif(?:[?#]|$)|[?&]format=gif\b/i.test(src);
  const state=new WeakMap();
  function update(img){
    const src=img.getAttribute('src')||'';
    const old=state.get(img);
    if(old?.src===src&&root.hasAttribute('data-manual-gif'))return;
    if(old){
      for(const [attr,v] of old.attrs)v===null?img.removeAttribute(attr):img.setAttribute(attr,v);
      state.delete(img);
    }
    if(img.closest('#bioVisualEditor,#postEditor,.inline-rich-editor,.rt-editor-media-dialog')||!root.hasAttribute('data-manual-gif')||!(gif(src)||img.matches('.comment-gif-display,[alt^="GIF" i]')))return;
    const attrs=['role','tabindex','aria-label','aria-pressed','data-gif-state'].map(a=>[a,img.getAttribute(a)]);
    state.set(img,{src,attrs});
    img.setAttribute('role','button');img.tabIndex=0;
    toggle(img,false);
  }
  function toggle(img,on){
    img.dataset.gifState=on?'playing':'still';
    img.setAttribute('aria-pressed',String(on));
    img.setAttribute('aria-label',on?'Pause GIF':'Play GIF');
  }
  const observer=new MutationObserver(records=>{
    for(const r of records){
      if(r.type==='attributes'&&r.target.matches('img'))update(r.target);
      for(const n of r.addedNodes)if(n.nodeType===1){
        if(n.matches('img'))update(n);
        n.querySelectorAll('img').forEach(update);
      }
    }
  });
  function set(on){
    root.toggleAttribute('data-manual-gif',on);
    if(on)observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});
    else observer.disconnect();
    document.querySelectorAll('img').forEach(update);
    const box=document.getElementById('manualGif');
    if(box)box.checked=on;
  }
  try{set(localStorage.getItem(key)==='1')}catch{}
  addEventListener('DOMContentLoaded',()=>{
    const box=document.getElementById('manualGif');
    if(!box)return;
    box.checked=root.hasAttribute('data-manual-gif');
    box.onchange=()=>{
      set(box.checked);
      try{localStorage.setItem(key,box.checked?'1':'0')}catch{box.parentElement.after('This preference could not be saved.')}
    };
  });
  addEventListener('storage',e=>{if(e.key===key)set(e.newValue==='1')});
  for(const name of ['click','keydown'])addEventListener(name,e=>{
    if(name==='keydown'&&(!['Enter',' '].includes(e.key)||e.repeat))return;
    const img=e.target;
    if(!state.has(img))return;
    e.preventDefault();e.stopImmediatePropagation();
    toggle(img,img.dataset.gifState!=='playing');
  },true);
})();
