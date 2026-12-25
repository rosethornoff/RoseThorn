window.ROSETHORN_CORE_TAGS = [
      { name: 'Platonic', emoji: '🤝' },
      { name: 'OC', emoji: '🎨' },
      { name: 'Canon', emoji: '📖' },
      { name: 'Male', emoji: '👨' },
      { name: 'Female', emoji: '👩' },
      { name: 'MalePov', emoji: '🚹' },
      { name: 'FemPov', emoji: '🚺' },
      { name: 'AnyPov', emoji: '👤' },
      { name: 'WLW', emoji: '👩‍❤️‍👩' },
      { name: 'MLM', emoji: '👨‍❤️‍👨' },
      { name: 'Smut', emoji: '🔥' },
      { name: 'Angst', emoji: '💔' },
      { name: 'Dead Dove', emoji: '🕊️' },
      { name: 'Fluff', emoji: '🌸' },
      { name: 'Dominant', emoji: '⛓️' },
      { name: 'Switch', emoji: '🔄' },
      { name: 'Submissive', emoji: '🎀' },
      { name: 'Multiple', emoji: '👥', aliases: ['miltiple'] },
      { name: 'Non-human', emoji: '👽', aliases: ['nonhuman'] },
      { name: 'Demi-human', emoji: '🐾', aliases: ['demihuman'] },
      { name: 'Fantasy', emoji: '🧚' },
      { name: 'Sci-Fi', emoji: '🛸', aliases: ['scifi', 'sci fi'] },
      { name: 'Magical', emoji: '🪄' },
      { name: 'Villain', emoji: '😈' },
      { name: 'Hero', emoji: '🦸' },
      { name: 'Monster', emoji: '👹' },
      { name: 'Royalty', emoji: '👑' },
      { name: 'Historical', emoji: '🏛️' },
      { name: 'RPG', emoji: '🎲' },
      { name: 'Scenario', emoji: '🎭' }
    ];

/* POV symbols as vector artwork; independent of iOS emoji/font fallback. */
window.RosethornTagVisual=(()=>{
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normalize=value=>String(value??'').trim().replace(/^#+/,'').trim().replace(/\s+/gu,'_');
  const key=value=>normalize(value).toLowerCase();
  const href=value=>'./?tag='+encodeURIComponent(normalize(value));
  function pov(name){
    const key=String(name??'').trim().replace(/^#+/,'').toLowerCase();
    const shape=key==='malepov'?'<circle cx="10" cy="14" r="6"/><path d="m14.25 9.75 6-6M15 3.75h5.25V9"/>':key==='fempov'?'<circle cx="12" cy="8" r="5.75"/><path d="M12 14v8M8.25 18.5h7.5"/>':'';
    return shape?'<svg class="rt-pov-tag-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+shape+'</svg>':'';
  }
  let customIcons=new Map();
  function safeIcon(value){
    const raw=String(value||'').trim();
    if(!raw)return '';
    if(/^https:\/\/[^\s"'<>\\]+$/i.test(raw)&&raw.length<=2048){try{const u=new URL(raw);if(u.protocol==='https:'&&u.hostname&&!u.username&&!u.password)return u.href;}catch{}}
    if(raw.length<=100000&&/^data:image\/png;base64,[a-z0-9+/]+={0,2}$/i.test(raw))return raw;
    if(raw.length<=50000&&/^data:image\/svg\+xml;charset=utf-8,%3Csvg(?:%20|%3E)/i.test(raw))return raw;
    return Array.from(raw).length<=16&&!/[\s<>&]/u.test(raw)&&!/[a-z0-9]/i.test(raw.replace(/[0-9]\uFE0F?\u20E3/g,''))?raw:'';
  }
  function contents(clean,emoji){
    const custom=safeIcon(customIcons.get(key(clean)));
    if(custom){
      const icon=/^(?:https:|data:image\/)/i.test(custom)
        ?'<img class="rt-custom-tag-icon" src="'+escape(custom)+'" alt="" width="17" height="17" referrerpolicy="no-referrer" style="display:inline-block;width:17px;height:17px;max-width:17px;max-height:17px;object-fit:contain;vertical-align:middle;flex:0 0 17px">'
        :escape(custom);
      return icon+' '+escape(clean);
    }
    const icon=pov(clean);
    if(icon)return icon+' '+escape(clean);
    const shown=emoji&&!/^🏷️?$/.test(emoji)?emoji:(key(clean)==='christmassthorn'?'🎄':null);
    return shown?escape(shown)+' '+escape(clean):'#'+escape(clean);
  }
  function label(name,emoji){
    const clean=normalize(name);
    return '<span data-rt-tag-visual="'+escape(clean)+'" data-rt-tag-emoji="'+escape(emoji||'')+'" style="display:inline-flex;align-items:center;gap:3px;min-width:0;vertical-align:middle">'+contents(clean,emoji)+'</span>';
  }
  function setIcons(rows){
    customIcons=new Map((rows||[]).filter(r=>r.tag_icon).map(r=>[key(r.tag),r.tag_icon]));
    document.querySelectorAll('[data-rt-tag-visual]').forEach(node=>{
      const name=node.dataset.rtTagVisual,emoji=node.dataset.rtTagEmoji;
      const signature=JSON.stringify([name,emoji,customIcons.get(key(name))||'']);
      if(node._rtTagIconSignature===signature)return;
      node._rtTagIconSignature=signature;node.innerHTML=contents(name,emoji);
    });
  }
  return {pov,label,normalize,key,href,setIcons};
})();

