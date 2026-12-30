// Render only publicly equipped, server-authorized avatar decorations.
(()=>{
  'use strict';
  const selector='[data-rt-avatar-owner][data-rt-avatar-shape]';
  const cache=new Map();
  const validKey=key=>typeof key==='string'&&/^[a-z0-9_-]{1,96}$/i.test(key)?key.toLowerCase():'';
  const validUrl=url=>typeof url==='string'&&/^https:\/\/[^\s"'<>]+$/i.test(url)?url:'';
  let timer=0,retryTimer=0,retryDelay=1500,running=false,again=false;
  function retry(){if(retryTimer||document.hidden)return;retryTimer=setTimeout(()=>{retryTimer=0;schedule();},retryDelay);retryDelay=Math.min(30000,retryDelay*2);}
  function paint(node,record){
    const shape=node.dataset.rtAvatarShape;
    const url=validUrl(shape==='square'?record?.square_url:shape==='round'?record?.round_url:'');
    let layer=node.querySelector(':scope > .rt-avatar-frame-layer');
    if(!url){
      layer?.remove();node.classList.remove('rt-equipped-avatar-frame');
      return;
    }
    node.classList.add('rt-equipped-avatar-frame');
    if(!layer){
      layer=document.createElement('span');layer.className='rt-avatar-frame-layer';layer.setAttribute('aria-hidden','true');node.append(layer);
    }
    if(layer.dataset.frameUrl!==url){
      layer.dataset.frameUrl=url;
      layer.style.backgroundImage='url('+JSON.stringify(url)+')';
    }
  }
  function applyCached(){
    for(const node of document.querySelectorAll(selector)){
      const key=validKey(node.dataset.rtAvatarOwner);
      const entry=cache.get(key);if(entry&&entry.record!==undefined)paint(node,entry.record);
    }
  }
  async function run(){
    if(running){again=true;return;}
    running=true;
    try{
      const keys=[...new Set([...document.querySelectorAll(selector)].map(node=>validKey(node.dataset.rtAvatarOwner)).filter(Boolean))];
      const now=Date.now();
      const missing=keys.filter(key=>!cache.has(key)||cache.get(key).expires<now);
      applyCached();
      for(let i=0;i<missing.length;i+=75){
        const batch=missing.slice(i,i+75);
        try{
          const rows=await RT.avatarFrames(batch);if(!Array.isArray(rows))throw Error('Avatar frame data unavailable');
          retryDelay=1500;const found=new Map();
          for(const row of rows||[]){
            if(!validUrl(row.square_url)||!validUrl(row.round_url))continue;
            for(const key of [row.user_id,row.username].map(validKey).filter(Boolean))found.set(key,row);
          }
          for(const key of batch)cache.set(key,{record:found.get(key)||null,expires:Date.now()+60000});
        }catch{
          // Retry transient failures without repeatedly hammering the API.
          for(const key of batch){const old=cache.get(key);cache.set(key,{record:old?.record,expires:Date.now()+retryDelay});}retry();
        }
      }
      applyCached();
      if(cache.size>1000){const active=new Set(keys);for(const key of cache.keys())if(!active.has(key))cache.delete(key);}
    }finally{
      running=false;
      if(again){again=false;schedule();}
    }
  }
  function schedule(){if(!timer)timer=setTimeout(()=>{timer=0;run();},35);}
  function refresh(){for(const entry of cache.values())entry.expires=0;schedule();}
  function start(){
    schedule();
    new MutationObserver(records=>{
      for(const r of records){
        if(r.type==='attributes'&&r.target.matches(selector)){schedule();return;}
        if(r.type==='childList'&&(r.target.nodeType===1&&r.target.matches(selector)||[...r.addedNodes].some(n=>n.nodeType===1&&(n.matches(selector)||n.querySelector(selector))))){schedule();return;}
      }
    }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-rt-avatar-owner','data-rt-avatar-shape']});
    window.addEventListener('rt-avatar-frame-changed',refresh);
    window.addEventListener('online',refresh);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
    setInterval(()=>{if(!document.hidden)schedule();},60000);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
