const postFonts = [
  'Play', 'Montserrat Alternates', 'Press Start 2P', 'Caveat',
  'Yeseva One', 'Marck Script', 'Alumni Sans Collegiate One',
  'Comic Sans MS', 'Comic Neue', 'Lobster', 'Roboto Slab', 'Great Vibes'
];

function normalizeFontName(raw) {
  const primary = String(raw || '').split(',')[0].replace(/["']/g, '').trim();
  return postFonts.find(f => f.toLowerCase() === primary.toLowerCase()) || '';
}

function postImageUrl(value) {
  const raw=String(value||'').trim();
  return /^(https:\/\/[^\s"'<>]+|data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=]+)$/i.test(raw)&&(!raw.startsWith('data:')||raw.length<=6990550)?raw:'';
}
// Keep the outer rounded stroke intact and draw each internal grid line once.
function syncPostTableFrame(table){
  const rows=[...table.rows],slots=[],positions=[];
  for(let r=0;r<rows.length;r++){
    slots[r]||=[];let c=0;
    for(const cell of rows[r].cells){
      while(slots[r][c])c++;
      const h=Math.min(Math.max(1,cell.rowSpan||1),rows.length-r),w=Math.max(1,cell.colSpan||1);
      positions.push({cell,r,c,h,w});
      for(let y=r;y<r+h;y++){slots[y]||=[];for(let x=c;x<c+w;x++)slots[y][x]=cell}
      c+=w;
    }
  }
  const width=Math.max(0,...slots.map(row=>row.length)),sample=positions[0]?.cell;
  if(!sample)return;
  // Inline cell border styles survive the HTML sanitizer; derive the frame from them.
  const noBorder=sample.style.borderTopStyle==='none'||sample.style.borderTopWidth==='0px';
  const size=noBorder?'0px':sample.style.borderTopWidth||'1px';
  const color=sample.style.borderTopColor||'#687d74';
  table.style.border=noBorder?'0 none':size+' solid '+color;
  for(const {cell,r,c,h,w} of positions){
    cell.classList.toggle('rt-table-edge-right',c+w===width);
    cell.classList.toggle('rt-table-edge-bottom',r+h===rows.length);
  }
}
function sanitizeRichHtml(dirty) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(dirty || '', 'text/html');
  // Editor-only buttons, navigation and menus must never enter the saved post.
  doc.querySelectorAll('[data-rt-gallery-ui]').forEach(node=>node.remove());
  for(const n of doc.querySelectorAll('span[data-rt-emoji]'))n.replaceWith(doc.createTextNode(n.textContent));
  const allowed = new Set(['DIV','P','BR','B','STRONG','I','EM','U','S','STRIKE','UL','OL','LI','BLOCKQUOTE','SPAN','FONT','A','IMG','TABLE','THEAD','TBODY','TFOOT','TR','TD','TH','CAPTION']);
  const walker = (node) => {
    [...node.childNodes].forEach(child => {
      if (child.nodeType === Node.COMMENT_NODE) { child.remove(); return; }
      if(child.nodeType===Node.TEXT_NODE){
        const text=child.textContent,pattern=/!\[([^\]\n]*)\]\((https:\/\/[^\s)]+)\)/g;
        let match,pos=0,changed=false;
        const fragment=doc.createDocumentFragment();
        while((match=pattern.exec(text))){
          const src=postImageUrl(match[2]);if(!src)continue;
          fragment.append(text.slice(pos,match.index));
          const img=doc.createElement('img');img.src=src;img.alt=match[1].slice(0,200);img.loading='lazy';img.referrerPolicy='no-referrer';
          fragment.append(img);pos=pattern.lastIndex;changed=true;
        }
        if(changed){fragment.append(text.slice(pos));child.replaceWith(fragment)}
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return;
      if(child.tagName==='IMG'){
        const src=postImageUrl(child.getAttribute('src')),alt=String(child.getAttribute('alt')||'').slice(0,200);
        const width=child.style.width||child.getAttribute('width')||'';
        const left=child.style.marginLeft,right=child.style.marginRight;
        const spoiler=child.getAttribute('data-rt-spoiler')==='true';
        if(!src){child.remove();return}
        for(const attr of [...child.attributes])child.removeAttribute(attr.name);
        child.src=src;child.alt=alt;child.loading='lazy';child.referrerPolicy='no-referrer';
        if(spoiler)child.dataset.rtSpoiler='true';
        if(/^\d{1,3}%$/.test(width))child.style.width=Math.max(10,Math.min(100,parseInt(width)))+'%';
        else if(width==='auto')child.style.width='auto';
        else if(/^\d{1,4}(?:px)?$/.test(width))child.style.width=Math.max(10,Math.min(1600,parseInt(width)))+'px';
        child.style.display='block';child.style.maxWidth='100%';child.style.height='auto';
        child.style.marginLeft=left==='auto'?'auto':'0';
        child.style.marginRight=right==='auto'?'auto':'0';
        return;
      }
      if (!allowed.has(child.tagName)) {
        if (['SCRIPT', 'STYLE'].includes(child.tagName)) { child.remove(); return; }
        walker(child);
        child.replaceWith(...child.childNodes);
        return;
      }
      const align = child.style.textAlign || child.getAttribute('align');
      const color = child.style.color || child.getAttribute('color') || '';
      const font = normalizeFontName(child.style.fontFamily || child.getAttribute('face') || '');
      const href = child.getAttribute('href');
      const size = child.style.fontSize;
      const bg = child.style.backgroundColor;
      const bold = child.style.fontWeight;
      const italic = child.style.fontStyle;
      const decoration = child.style.textDecorationLine || child.style.textDecoration;
      const cell = ['TD','TH'].includes(child.tagName);
      const borderWidth = child.style.borderTopWidth;
      const borderStyle = child.style.borderTopStyle;
      const borderColor = child.style.borderTopColor;
      const vertical = child.style.verticalAlign;
      const colspan = Number(child.getAttribute('colspan'));
      const rowspan = Number(child.getAttribute('rowspan'));
      const galleryMode=['DIV','SPAN'].includes(child.tagName)&&['collage','carousel'].includes(child.dataset.rtPostGallery)?child.dataset.rtPostGallery:'';
      const galleryTrack=['DIV','SPAN'].includes(child.tagName)&&child.dataset.rtGalleryTrack==='1'&&child.parentElement?.hasAttribute('data-rt-post-gallery');
      const galleryItem=['DIV','SPAN'].includes(child.tagName)&&child.dataset.rtGalleryItem==='1'&&child.parentElement?.dataset.rtGalleryTrack==='1';

      for (const attr of [...child.attributes]) child.removeAttribute(attr.name);
      if(galleryMode)child.dataset.rtPostGallery=galleryMode;
      if(galleryTrack)child.dataset.rtGalleryTrack='1';
      if(galleryItem)child.dataset.rtGalleryItem='1';
      if (child.tagName === 'A' && /^https?:\/\/[^\s"'<>]+$/i.test(href || '')) {child.href=href;child.target='_blank';child.rel='noopener noreferrer';}
      if (/^#[a-f0-9]{3,8}$|^rgba?\([\d.,%\s]+\)$/i.test(color)) child.style.color = color;
      if (['left','center','right','justify'].includes(align)) child.style.textAlign = align;
      if (/^\d+px$/.test(size) && parseInt(size, 10) >= 8 && parseInt(size, 10) <= 96) child.style.fontSize = size;
      if (/^#[a-f0-9]{3,8}$|^rgba?\([\d.,%\s]+\)$/i.test(bg)) child.style.backgroundColor = bg;
      if (font) child.style.fontFamily = '"' + font + '"';
      if (child.tagName === 'TABLE') child.className = 'rt-post-table';
      if (cell) {
        if (Number.isInteger(colspan) && colspan > 1 && colspan <= 30) child.colSpan = colspan;
        if (Number.isInteger(rowspan) && rowspan > 1 && rowspan <= 30) child.rowSpan = rowspan;
        if (['top','middle','bottom'].includes(vertical)) child.style.verticalAlign = vertical;
        if (bg === 'transparent') child.style.backgroundColor = bg;
        if (borderStyle === 'none' || borderWidth === '0px') child.style.border = '0 none';
        else if (borderStyle === 'solid' && /^\d{1,2}(?:\.\d+)?px$/.test(borderWidth) && parseFloat(borderWidth) <= 12) {
          child.style.borderWidth = borderWidth;
          child.style.borderStyle = 'solid';
          if (/^#[a-f0-9]{3,8}$|^rgba?\([\d.,%\s]+\)$/i.test(borderColor)) child.style.borderColor = borderColor;
        }
      }
      if (['bold', '700'].includes(bold)) child.style.fontWeight = 'bold';
      if (italic === 'italic') child.style.fontStyle = 'italic';
      if (decoration && /(underline|line-through)/i.test(decoration)) {
        child.style.textDecorationLine = /line-through/i.test(decoration) ? 'line-through' : 'underline';
      }
      walker(child);
    });
  };
  walker(doc.body);
  for (const table of doc.body.querySelectorAll('table.rt-post-table')) {
    syncPostTableFrame(table);
    if (table.parentElement?.tagName === 'DIV' && table.parentElement.childNodes.length === 1) {
      table.parentElement.className = 'rt-post-table-wrap';
    } else {
      const wrap = doc.createElement('div');
      wrap.className = 'rt-post-table-wrap';
      table.before(wrap); wrap.append(table);
    }
  }
  return doc.body.innerHTML;
}

function decoratePostGifs(content,id){
  if(!content||!window.RT?.gifButtons||!/^[a-f0-9-]{36}$/i.test(id))return;
  for(const img of content.querySelectorAll('img[src]')){
    const src=postImageUrl(img.getAttribute('src'));
    if(!src||!(/^GIF/i.test(img.alt)||/^data:image\/gif;|\.gif(?:[?#]|$)|[?&]format=gif\b/i.test(src)))continue;
    const target=img.closest('a')||img;
    target.insertAdjacentHTML('afterend',RT.gifButtons(id));
    const actions=target.nextElementSibling;actions.dataset.inlineGif='true';
    actions.querySelector('[data-post-gif="save"]').dataset.gifSrc=src;
  }
}
window.RosethornPostTags = (() => {
  const CORE = [
    { id: 'anons', label: 'Anons', tone: 'anons' },
    { id: 'shield-post', label: 'Shield_post', tone: 'shield' },
    { id: 'spoiler', label: 'Spoiler', tone: 'spoiler' },
    { id: 'series', label: 'Series', tone: 'series' },
    { id: 'collab', label: 'Collab', tone: 'collab' },
    { id: 'help', label: 'Help', tone: 'help' },
    { id: 'lore', label: 'Lore', tone: 'lore' }
  ];
  const CORE_BY_KEY = new Map(CORE.map(t => [t.label.toLowerCase(), t]));
  const CORE_BY_ID = new Map(CORE.map(t => [t.id, t]));
  const MAX_PER_POST = 8;

  function normalize(raw) {
    const clean = String(raw ?? '').trim().replace(/^#+/, '').replace(/\s+/g, '_').slice(0, 28).trim();
    if (!clean) return '';
    const hit = CORE_BY_KEY.get(clean.toLowerCase());
    if (hit) return hit.label;
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }

  function extract(post) {
    if (!post || typeof post !== 'object') return [];
    const source = post.postTags ?? post.post_tags ?? post.flairs ?? post.tags ?? [];
    const arr = Array.isArray(source) ? source : (typeof source === 'string' ? source.split(',') : []);
    const seen = new Set();
    const out = [];
    for (const item of arr) {
      const raw = typeof item === 'string' ? item : (item && (item.label || item.name || item.tag));
      const clean = normalize(raw);
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
      if (out.length >= MAX_PER_POST) break;
    }
    return out;
  }

  function toneOf(tag) {
    const hit = CORE_BY_KEY.get(normalize(tag).toLowerCase());
    return hit ? hit.tone : 'custom';
  }

  function isCore(tag) {
    return CORE_BY_KEY.has(normalize(tag).toLowerCase());
  }

  function matchesCoreFilter(post, filterId) {
    if (!filterId || filterId === 'all') return true;
    const core = CORE_BY_ID.get(filterId);
    if (!core) return true;
    const target = core.label.toLowerCase();
    return extract(post).some(t => t.toLowerCase() === target);
  }

  return { CORE, MAX_PER_POST, normalize, extract, toneOf, isCore, matchesCoreFilter };
})();


/* Shared published-post image carousel and long-post collapse, independent of source HTML. */
window.RTPostPresentation=(()=>{
  const groupSelector='[data-rt-post-gallery]';
  const groupStates=new WeakMap(),editorStates=new WeakMap(),measurements=new WeakMap();
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(entries=>{for(const {target} of entries){if(!target.isConnected){observer.unobserve(target);measurements.delete(target);}else measurements.get(target)?.();}}):null;
  const paths={
    plus:'<path d="M12 5v14M5 12h14"/>',
    more:'<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
    gallery:'<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M2 7v10M22 7v10"/>',
    collage:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M13 3v18M13 12h8"/>',
    previous:'<path d="m15 6-6 6 6 6"/>',next:'<path d="m9 6 6 6-6 6"/>',
    replace:'<path d="M20 7v5h-5M4 17v-5h5M5 8a7 7 0 0 1 12-3l3 4M19 16a7 7 0 0 1-12 3l-3-4"/>',
    paste:'<rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 5V3h6v2M8 16l3-3 2 2 3-3"/>',
    edit:'<path d="M4 8h13a3 3 0 0 1 3 3v9M8 4v13a3 3 0 0 0 3 3h9M4 8h4M8 4v4"/>',
    spoiler:'<path d="M3 3l18 18M10 10a3 3 0 0 0 4 4M2 12s4-6 10-6a12 12 0 0 1 10 6s-1 2-3 4M6 17c-2-2-4-5-4-5"/>',
    trash:'<path d="M4 7h16M9 7V4h6v3m3 0-1 14H7L6 7M10 10v7m4-7v7"/>'
  };
  const svg=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[name]+'</svg>';
  function iconButton(icon,label,fn){
    const b=document.createElement('button');b.type='button';b.innerHTML=svg(icon);b.title=label;b.setAttribute('aria-label',label);
    b.addEventListener('pointerdown',e=>e.preventDefault());
    b.onclick=e=>{e.preventDefault();e.stopPropagation();fn?.(e);};return b;
  }
  const imagesIn=el=>el?[...el.querySelectorAll('img[src]')].filter(img=>!img.closest('[data-rt-emoji],[data-rt-gallery-ui]')):[];
  function nodeFor(img){
    const anchor=img.parentElement?.tagName==='A'&&img.parentElement.textContent.trim()===''&&img.parentElement.querySelectorAll('img').length===1?img.parentElement:img;
    return img.closest('.post-attachment')||anchor;
  }
  function createGroup(mode){
    const group=document.createElement('span');group.dataset.rtPostGallery=mode;
    const track=document.createElement('span');track.dataset.rtGalleryTrack='1';group.append(track);return {group,track};
  }
  function galleryTile(img){return img.closest('[data-rt-gallery-item]');}
  function makeTile(node){
    const tile=document.createElement('span');tile.dataset.rtGalleryItem='1';tile.append(node);return tile;
  }
  function addToTrack(track,img,published=false){
    const node=nodeFor(img),old=galleryTile(img);
    const gif=published&&node.nextElementSibling?.matches('[data-inline-gif],.gif-actions,.rt-gif-buttons,[data-post-gif]')?node.nextElementSibling:null;
    const tile=old||makeTile(node);if(gif)tile.append(gif);track.append(tile);
  }
  function ensureTiles(track,editing){
    for(const img of imagesIn(track)){
      const node=nodeFor(img);let tile=galleryTile(img);
      if(!tile||tile.parentElement!==track){
        const previous=node.parentElement?.matches('.rt-gallery-tile')?node.parentElement:null;
        const gif=!editing&&node.nextElementSibling?.matches('[data-inline-gif],.gif-actions,.rt-gif-buttons,[data-post-gif]')?node.nextElementSibling:null;
        if(previous){tile=previous;tile.dataset.rtGalleryItem='1';tile.classList.remove('rt-gallery-tile');}
        else {tile=document.createElement('span');tile.dataset.rtGalleryItem='1';node.before(tile);tile.append(node);}
        if(gif)tile.append(gif);
      }
    }
    for(const tile of [...track.children])if(tile.matches('[data-rt-gallery-item]')&&!imagesIn(tile).length)tile.remove();
  }
  function initGroup(group,editing=false,layout=()=>{}){
    let state=groupStates.get(group);
    if(!state){
      let track=group.querySelector(':scope > [data-rt-gallery-track]');
      if(!track){track=document.createElement('span');track.dataset.rtGalleryTrack='1';const imgs=imagesIn(group);group.append(track);imgs.forEach(img=>addToTrack(track,img,!editing));}
      ensureTiles(track,editing);
      group.querySelectorAll(':scope > [data-rt-gallery-ui]').forEach(n=>n.remove());
      const nav=document.createElement('span');nav.className='rt-inline-gallery-nav';nav.dataset.rtGalleryUi='1';nav.contentEditable='false';
      const dots=document.createElement('span');dots.className='rt-inline-gallery-dots';
      const index=()=>Math.min(Math.max(0,imagesIn(track).length-1),Math.max(0,Math.round(track.scrollLeft/Math.max(1,track.clientWidth))));
      const go=(i,behavior='smooth')=>track.scrollTo({left:track.clientWidth*Math.max(0,Math.min(imagesIn(track).length-1,i)),behavior});
      const previous=iconButton('previous','Previous image',()=>go(index()-1)),next=iconButton('next','Next image',()=>go(index()+1));
      previous.className='rt-gallery-previous';next.className='rt-gallery-next';nav.append(previous,next,dots);group.append(nav);
      function sync(){const i=index(),n=imagesIn(track).length;previous.disabled=i<=0;next.disabled=i>=n-1;[...dots.children].forEach((b,j)=>b.setAttribute('aria-current',String(i===j)));layout();}
      track.addEventListener('scroll',sync,{passive:true});
      state={track,nav,dots,sync,go,lastCount:-1,lastMode:'',layout};groupStates.set(group,state);
    }
    ensureTiles(state.track,editing);
    const count=imagesIn(state.track).length,mode=group.dataset.rtPostGallery;
    if(editing&&group.getAttribute('contenteditable')!=='false')group.contentEditable='false';
    if(group.dataset.rtGalleryCount!==String(count))group.dataset.rtGalleryCount=String(count);
    if(state.lastCount!==count||state.lastMode!==mode){
      const changedMode=state.lastMode!==mode;state.lastCount=count;state.lastMode=mode;
      state.nav.hidden=mode!=='carousel'||count<2;
      state.dots.replaceChildren(...Array.from({length:count},(_,i)=>{
        const b=document.createElement('button');b.type='button';b.setAttribute('aria-label','View image '+(i+1));b.onclick=e=>{e.preventDefault();e.stopPropagation();state.go(i);};return b;
      }));
      if(changedMode)state.go(0,'auto');
      state.sync();
    }
    return state;
  }
  function toolbarIcons(root){
    root.querySelectorAll('[data-post-table],[data-post-link],[data-post-image],#postTagsToggleBtn,[data-inline-tags-toggle]').forEach(b=>{
      if(!b.hasAttribute('aria-label'))b.setAttribute('aria-label',b.title||b.textContent.trim());
      for(const node of [...b.childNodes]){
        if(node.nodeType===3&&/^(?:table|link|image|tags)\s*$/i.test(node.textContent.trim()))node.remove();
        if(node.nodeType===1&&node.tagName==='SPAN'&&/^(?:table|link|image|tags)$/i.test(node.textContent.trim()))node.remove();
      }
      b.classList.add('rt-post-tool-icon');
    });
  }
  function control(container,checked=false){
    const root=container.closest('#postComposer,[data-inline-editor]')||container;
    if(editorStates.has(root))return editorStates.get(root);
    toolbarIcons(root);
    const field=root.querySelector('#postEditor,.inline-rich-editor');if(!field)return;
    const tray=root.querySelector('#attachmentTray,[data-edit-attachments]');
    root.classList.add('rt-gallery-editor-host');
    root.querySelector('.rt-post-carousel-toggle')?.remove();
    field.querySelectorAll('[data-rt-gallery-ui]').forEach(n=>n.remove());
    const overlay=document.createElement('div');overlay.className='rt-gallery-controls-layer';
    overlay.contentEditable='false';root.append(overlay);
    let frame=0,legacy=checked,menu=null,observed=new Set();
    const controls=new Map(),resizer=typeof ResizeObserver==='function'?new ResizeObserver(queue):null;
    function changed(){field.dispatchEvent(new Event('input',{bubbles:true}));queue();}
    function closeMenu(){menu?.remove();menu=null;}
    function makeImage(src){const img=document.createElement('img');img.src=src;img.alt=/^data:image\/gif;|\.gif(?:[?#]|$)/i.test(src)?'GIF':'';img.referrerPolicy='no-referrer';img.style.width='100%';img.style.maxWidth='100%';img.style.height='auto';return img;}
    function replaceImage(img,paste=false){
      closeMenu();window.RosethornPostImages?.clear();
      const dlg=window.RTEditorMedia?.pickImage({approvedOnly:true,apply:src=>{if(!field.contains(img))return;img.src=src;img.alt=makeImage(src).alt;changed();}});
      if(paste)dlg?.querySelector('[data-media-paste]')?.click();
    }
    async function editImage(img){
      closeMenu();if(!field.contains(img))return;
      if(window.RTImageCrop&&!/^GIF/i.test(img.alt)&&!/^data:image\/gif;|\.gif(?:[?#]|$)/i.test(img.src)){
        try{
          const r=await fetch(img.src,{credentials:'omit'});if(!r.ok)throw Error();
          const blob=await r.blob();if(!/^image\/(?:png|jpeg|webp)$/.test(blob.type)||blob.size>5*1024*1024)throw Error();
          const file=new File([blob],'post-image',{type:blob.type}),cropped=await window.RTImageCrop(file);
          if(cropped&&cropped!==file&&field.contains(img)){const src=await RT.prepareImage(cropped,1600);if(postImageUrl(src)){img.src=src;changed();}}
          return;
        }catch{}
      }
      window.RosethornPostImages?.select(field,img);
    }
    function normalize(group){
      if(!group?.isConnected)return;
      const imgs=imagesIn(group);
      if(imgs.length>1){initGroup(group,true,queue);return;}
      if(imgs.length===1){const node=nodeFor(imgs[0]);group.before(node);}
      group.remove();
    }
    function removeImage(img){
      closeMenu();window.RosethornPostImages?.clear();
      const group=img.closest(groupSelector);(galleryTile(img)||nodeFor(img)).remove();normalize(group);changed();
    }
    function addImage(target){
      closeMenu();window.RosethornPostImages?.clear();
      window.RTEditorMedia?.pickImage({approvedOnly:true,apply:src=>{
        if(!field.contains(target))return;
        let group=target.matches(groupSelector)?target:target.closest(groupSelector),track;
        if(!group){
          const {group:g,track:t}=createGroup('collage');group=g;track=t;
          nodeFor(target).before(group);addToTrack(track,target);if(!group.nextSibling)group.after(document.createElement('br'));
        }else track=initGroup(group,true,queue).track;
        track.append(makeTile(makeImage(src)));legacy=false;
        initGroup(group,true,queue);changed();
      }});
    }
    function toggleGroup(group){
      closeMenu();group.dataset.rtPostGallery=group.dataset.rtPostGallery==='collage'?'carousel':'collage';
      initGroup(group,true,queue);changed();
    }
    function showMenu(img,anchor){
      if(menu){const same=menu.dataset.anchor===anchor.dataset.key;closeMenu();if(same)return;}
      menu=document.createElement('div');menu.className='rt-gallery-image-menu';menu.dataset.anchor=anchor.dataset.key;
      const options=[['replace','Replace image',()=>replaceImage(img)],['paste','Paste from clipboard',()=>replaceImage(img,true)],['edit','Edit image',()=>editImage(img)],['spoiler',img.dataset.rtSpoiler==='true'?'Remove spoiler':'Hide under spoiler',()=>{closeMenu();if(img.dataset.rtSpoiler==='true')delete img.dataset.rtSpoiler;else img.dataset.rtSpoiler='true';changed();}],['trash','Delete image',()=>removeImage(img)]];
      for(const [icon,label,action] of options){const btn=iconButton(icon,label,action);btn.append(document.createTextNode(label));if(icon==='trash')btn.classList.add('rt-gallery-delete');menu.append(btn);}
      overlay.append(menu);
      const rect=root.getBoundingClientRect(),ar=anchor.getBoundingClientRect();
      menu.style.left=Math.max(4,Math.min(ar.left-rect.left,rect.width-menu.offsetWidth-5))+'px';
      const room=Math.min(rect.bottom,window.innerHeight)-ar.bottom;menu.style.top=Math.max(4,room<menu.offsetHeight+4&&ar.top-rect.top>menu.offsetHeight?ar.top-rect.top-menu.offsetHeight-4:ar.bottom-rect.top+4)+'px';
    }
    function elementControls(target,kind){
      let entry=controls.get(target);if(!entry){entry={};controls.set(target,entry);}
      if(entry[kind])return entry[kind];
      const box=document.createElement('span');box.className='rt-gallery-image-controls';box.dataset.key=String(++control.serial);
      if(kind==='image'){
        const more=iconButton('more','Image options',()=>showMenu(target,box));box.append(more);
      }else{
        if(target.matches(groupSelector)){
          const modeButton=iconButton('gallery','Switch to carousel',()=>toggleGroup(target));modeButton.dataset.modeButton='1';box.append(modeButton);
        }
        box.append(iconButton('plus','Add image to collage',()=>addImage(target)));
      }
      overlay.append(box);entry[kind]=box;return box;
    }
    function position(box,target,side,clip){
      const r=target.getBoundingClientRect(),rr=root.getBoundingClientRect(),f=field.getBoundingClientRect();
      const top=Math.max(r.top,f.top,clip?.top??-Infinity),left=Math.max(r.left,f.left,clip?.left??-Infinity),right=Math.min(r.right,f.right,clip?.right??Infinity),bottom=Math.min(r.bottom,f.bottom,clip?.bottom??Infinity);
      box.hidden=right-left<8||bottom-top<8||!root.getClientRects().length;
      if(box.hidden)return;
      const w=box.offsetWidth;
      const at=side==='right'?Math.max(left+36,right-w-5):left+3;
      box.style.top=(Math.min(top+4,f.bottom-box.offsetHeight-2)-rr.top)+'px';
      box.style.left=(Math.max(f.left+2,Math.min(at,f.right-w-2))-rr.left)+'px';
    }
    function queue(){if(!frame)frame=requestAnimationFrame(refresh);}
    function refresh(){
      frame=0;
      if(!root.isConnected){watch.disconnect();resizer?.disconnect();document.removeEventListener('scroll',queue,true);document.removeEventListener('pointerdown',onOutside,true);window.removeEventListener('resize',queue);window.visualViewport?.removeEventListener('resize',queue);window.visualViewport?.removeEventListener('scroll',queue);return;}
      const imgs=imagesIn(field),groups=[...field.querySelectorAll(groupSelector)],live=new Set([...imgs,...groups]);
      for(const [node,entry] of controls)if(!live.has(node)){Object.values(entry).forEach(box=>box.remove());controls.delete(node);closeMenu();}
      if(resizer){
        const next=new Set([field,root,...imgs,...groups]);
        for(const node of observed)if(!next.has(node))resizer.unobserve(node);
        for(const node of next)if(!observed.has(node))resizer.observe(node);
        observed=next;
      }
      for(const group of groups){
        if(imagesIn(group).length<2){normalize(group);queue();continue;}
        const state=initGroup(group,true,queue);
        const right=elementControls(group,'add'),btn=right.querySelector('[data-mode-button]');
        const carousel=group.dataset.rtPostGallery==='carousel',label=carousel?'Switch to collage':'Switch to carousel';
        if(btn.title!==label){btn.innerHTML=svg(carousel?'collage':'gallery');btn.title=label;btn.setAttribute('aria-label',label);}
        position(right,group,'right');
        const clip=state.track.getBoundingClientRect();
        for(const img of imagesIn(group))position(elementControls(img,'image'),galleryTile(img)||img,'left',clip);
      }
      for(const img of imgs){
        if(!img.isConnected)continue;
        if(img.closest(groupSelector)){
          controls.get(img)?.add?.remove();if(controls.get(img))delete controls.get(img).add;
          continue;
        }
        const more=elementControls(img,'image'),add=elementControls(img,'add');
        position(more,img,'left');position(add,img,'right');
        if(!more.hidden&&!add.hidden){const a=more.getBoundingClientRect(),b=add.getBoundingClientRect(),f=field.getBoundingClientRect(),rr=root.getBoundingClientRect();if(a.right>b.left&&a.left<b.right)more.style.left=Math.max(f.left+2,b.left-more.offsetWidth-4)-rr.left+'px';}
      }
    }
    const watch=new MutationObserver(queue);watch.observe(field,{childList:true,subtree:true,attributes:true,attributeFilter:['src','alt','style','data-rt-post-gallery','data-rt-spoiler']});
    document.addEventListener('scroll',queue,true);window.addEventListener('resize',queue);window.visualViewport?.addEventListener('resize',queue);window.visualViewport?.addEventListener('scroll',queue);
    field.addEventListener('input',queue);
    const onOutside=e=>{if(!overlay.contains(e.target))closeMenu();};document.addEventListener('pointerdown',onOutside,true);
    root.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu();});
    // Existing editor image selection handles individual image sizing and alignment.
    // Avoid opening it over gallery controls when tapping a tile.
    const choose=img=>{if(document.activeElement===field)field.blur();window.RosethornPostImages?.select(field,img);};
    field.addEventListener('click',e=>{const img=e.target.closest?.('img');if(img&&imagesIn(field).includes(img)){e.preventDefault();e.stopPropagation();choose(img);}},true);
    // On iOS a tap inside contenteditable can open the keyboard before click.
    // Cancel only a stationary image tap; a horizontal carousel swipe is untouched.
    let tap=null;
    field.addEventListener('touchstart',e=>{const img=e.target.closest?.('img');const t=e.touches[0];tap=img&&t&&e.touches.length===1?{img,x:t.clientX,y:t.clientY}:null;},{passive:true});
    field.addEventListener('touchmove',e=>{const t=e.touches[0];if(tap&&t&&Math.hypot(t.clientX-tap.x,t.clientY-tap.y)>8)tap=null;},{passive:true});
    field.addEventListener('touchend',e=>{if(!tap)return;const {img}=tap;tap=null;if(!field.contains(img))return;if(e.cancelable)e.preventDefault();e.stopPropagation();choose(img);},{passive:false});
    field.addEventListener('touchcancel',()=>{tap=null;},{passive:true});
    editorStates.set(root,{legacy:()=>legacy,reset:()=>{legacy=false;closeMenu();queue();}});
    if(checked)queueMicrotask(()=>{const imgs=imagesIn(field);if(!field.querySelector(groupSelector)&&imgs.length>1&&!imagesIn(tray).length){const {group,track}=createGroup('carousel');nodeFor(imgs[0]).before(group);imgs.forEach(img=>addToTrack(track,img));if(!group.nextSibling)group.after(document.createElement('br'));legacy=false;changed();}});
    queue();return editorStates.get(root);
  }
  control.serial=0;
  function enabled(container){const state=container&&editorStates.get(container);return !!state?.legacy()&&!container.querySelector(groupSelector);}
  function reset(container){editorStates.get(container)?.reset();}
  function decorate(body,attachmentRoot,carousel,includeGalleriesInFold=false){
    if(!body||body.dataset.rtPresentation)return;
    body.dataset.rtPresentation='1';
    const groups=[...body.querySelectorAll(groupSelector)];
    for(const group of groups){const imgs=imagesIn(group);if(imgs.length>1)initGroup(group);else{if(imgs.length===1)group.before(nodeFor(imgs[0]));group.remove();}}
    // Compatibility for posts created with the former all-post carousel checkbox.
    // Keep that gallery inside the editable post body, not as a separate block.
    if(carousel&&!groups.length){
      const imgs=[...imagesIn(body),...(attachmentRoot?[...attachmentRoot.querySelectorAll(':scope > .post-attachment img, :scope > img')]:[])];
      if(imgs.length>1){
        const {group,track}=createGroup('carousel');
        const first=imgs.find(img=>body.contains(img));if(first)nodeFor(first).before(group);else body.append(group);
        imgs.forEach(img=>addToTrack(track,img,true));initGroup(group);
      }
    }
    for(const img of body.querySelectorAll('img[data-rt-spoiler="true"]')){img.tabIndex=0;img.setAttribute('aria-label','Spoiler image — select to reveal');}
    const more=document.createElement('button');more.type='button';more.className='rt-post-read-more';more.textContent='Read more';more.setAttribute('aria-expanded','false');more.hidden=true;
    body.after(more);let expanded=false;
    const measure=()=>{if(!body.isConnected)return;const galleryHeight=[...body.querySelectorAll(groupSelector)].reduce((sum,g)=>sum+g.offsetHeight,0);const long=body.scrollHeight-(includeGalleriesInFold?0:galleryHeight)>380;if(!long&&!expanded){more.hidden=true;body.classList.remove('rt-post-folded');return;}more.hidden=false;body.classList.toggle('rt-post-folded',!expanded);};
    more.onclick=()=>{expanded=!expanded;more.textContent=expanded?'Show less':'Read more';more.setAttribute('aria-expanded',String(expanded));body.classList.toggle('rt-post-folded',!expanded);};
    requestAnimationFrame(measure);
    for(const image of body.querySelectorAll('img'))image.addEventListener('load',measure,{once:true});
    if(observer){measurements.set(body,measure);observer.observe(body);}
  }
  document.addEventListener('click',e=>{
    const img=e.target.closest?.('img[data-rt-spoiler="true"]');
    if(!img||img.closest('#postEditor,.inline-rich-editor')||img.dataset.rtSpoilerRevealed==='true')return;
    if(!img.closest('.post-body,.rt-post-content'))return;
    e.preventDefault();e.stopImmediatePropagation();img.dataset.rtSpoilerRevealed='true';img.removeAttribute('aria-label');
  },true);
  document.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)&&e.target.matches?.('img[data-rt-spoiler="true"]:not([data-rt-spoiler-revealed])')){e.preventDefault();e.target.click();}});
  return {control,enabled,reset,decorate};
})();
