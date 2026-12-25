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
  function label(name,emoji){
    const clean=normalize(name);
    const icon=pov(clean);
    if(icon)return icon+' '+escape(clean);
    // A seasonal custom tag retains its emoji in editors that only have a tag name, not a joined DB row.
    const shown=emoji&&!/^🏷️?$/.test(emoji)?emoji:(key(clean)==='christmassthorn'?'🎄':null);
    return shown?escape(shown)+' '+escape(clean):'#'+escape(clean);
  }
  return {pov,label,normalize,key,href};
})();

