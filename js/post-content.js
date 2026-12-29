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
        if(!src){child.remove();return}
        for(const attr of [...child.attributes])child.removeAttribute(attr.name);
        child.src=src;child.alt=alt;child.loading='lazy';child.referrerPolicy='no-referrer';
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

      for (const attr of [...child.attributes]) child.removeAttribute(attr.name);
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
  const measurements=new WeakMap();const observer=typeof ResizeObserver==='function'?new ResizeObserver(entries=>{for(const {target} of entries){if(!target.isConnected){observer.unobserve(target);measurements.delete(target);}else measurements.get(target)?.();}}):null;
  const controls=new WeakMap();
  const galleryIcon='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="14" height="14" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v11M3 16l4-4 3 3 2-2 5 5"/><circle cx="12" cy="10" r="1"/></svg>';
  const imagesIn=el=>el?[...el.querySelectorAll('img[src]')].filter(img=>!img.closest('[data-rt-emoji]')):[];
  function gallery(images,{preview=false,onRemove,onAdd,selected=0}={}){
    const shell=document.createElement('div');shell.className='rt-post-carousel'+(preview?' rt-gallery-preview':'');
    const track=document.createElement('div');track.className='rt-post-carousel-track';track.setAttribute('aria-label',preview?'Gallery preview':'Post images');track.tabIndex=0;
    const nav=document.createElement('div');nav.className='rt-post-carousel-nav';
    const previous=document.createElement('button'),next=document.createElement('button'),counter=document.createElement('span');
    const thumbList=document.createElement('div');thumbList.className='rt-gallery-thumbs';thumbList.setAttribute('aria-label','Image thumbnails');
    previous.type=next.type='button';previous.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>';next.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';previous.setAttribute('aria-label','Previous image');next.setAttribute('aria-label','Next image');
    let active=Math.max(0,Math.min(images.length-1,selected));
    const thumbs=[];
    function sync(){
      if(track.clientWidth)active=Math.max(0,Math.min(images.length-1,Math.round(track.scrollLeft/track.clientWidth)));
      counter.textContent=images.length?(active+1)+' / '+images.length:'0 / 0';
      previous.disabled=active===0;next.disabled=active>=images.length-1;
      thumbs.forEach((b,i)=>b.setAttribute('aria-current',String(i===active)));
    }
    const go=(i,behavior='smooth')=>{if(!images.length)return;active=Math.max(0,Math.min(images.length-1,i));track.scrollTo({left:track.clientWidth*active,behavior});if(behavior==='auto')sync();};
    function cloneImage(img){const copy=document.createElement('img');copy.src=img.src;copy.alt=img.alt||'Post image';copy.decoding='async';copy.draggable=false;return copy;}
    images.forEach((img,i)=>{
      const slide=document.createElement('div');slide.className='rt-post-carousel-slide';slide.setAttribute('aria-label','Image '+(i+1)+' of '+images.length);
      if(preview)slide.append(cloneImage(img));
      else{
        const wrapper=img.closest('.post-attachment');
        const node=wrapper||(img.parentElement?.tagName==='A'&&img.parentElement.textContent.trim()===''?img.parentElement:img);
        const gifControls=node.nextElementSibling?.matches('[data-inline-gif],.gif-actions,.rt-gif-buttons,[data-post-gif]')?node.nextElementSibling:null;
        img.style.width='';img.style.maxWidth='';img.style.height='';img.style.float='';img.style.margin='';
        slide.append(node);if(gifControls)slide.append(gifControls);
      }
      track.append(slide);
      const thumb=document.createElement('button');thumb.type='button';thumb.setAttribute('aria-label','View image '+(i+1));const pic=cloneImage(img);pic.loading='lazy';pic.alt='';thumb.append(pic);thumb.onclick=()=>go(i);thumbs.push(thumb);thumbList.append(thumb);
    });
    previous.onclick=()=>go(active-1);next.onclick=()=>go(active+1);track.addEventListener('scroll',sync,{passive:true});
    track.addEventListener('keydown',e=>{if(e.target!==track)return;if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();go(active+(e.key==='ArrowRight'?1:-1));}});
    if(images.length){nav.append(previous,counter,next);shell.append(track,nav);if(images.length>1)shell.append(thumbList);}
    if(preview){
      const toolbar=document.createElement('div');toolbar.className='rt-gallery-preview-actions';
      const add=document.createElement('button');add.type='button';add.className='tool-button';add.textContent='+ Add images';add.onclick=onAdd;toolbar.append(add);
      if(images.length){
        const remove=document.createElement('button');remove.type='button';remove.className='tool-button';remove.textContent='Remove image';remove.onclick=()=>onRemove?.(images[active],active);toolbar.append(remove);
      }else{const hint=document.createElement('span');hint.textContent='Add at least two images to create a gallery.';toolbar.prepend(hint);}
      shell.append(toolbar);
    }
    requestAnimationFrame(()=>{go(active,'auto');sync()});
    return {shell,index:()=>active};
  }
  function control(container,checked=false){
    const root=container.closest('#postComposer,[data-inline-editor]')||container;
    const existing=root.querySelector('.rt-post-carousel-toggle');if(existing)return existing;
    const field=root.querySelector('#postEditor,.inline-rich-editor');
    const tray=root.querySelector('#attachmentTray,[data-edit-attachments]');
    const imageButton=root.querySelector('[data-post-image]');
    const button=document.createElement('button');button.type='button';button.className='rt-post-carousel-toggle tool-button';button.setAttribute('aria-pressed',String(checked));button.title='Switch between individual images and a swipeable image gallery';button.innerHTML=galleryIcon+'<span>Gallery</span>';
    if(imageButton)imageButton.after(button);else container.append(button);
    if(!field)return button;
    const preview=document.createElement('div');preview.className='rt-gallery-draft';preview.hidden=true;field.after(preview);
    let last=[],lastSources=[],lastEnabled=null,current=null,frame=0,selected=0;
    const onAdd=()=>{
      const fileInput=root.querySelector('#postFiles');
      if(fileInput){fileInput.click();}else imageButton?.click();
    };
    const onRemove=(img,i)=>{
      selected=i;
      if(field.contains(img)){
        window.RosethornPostImages?.clear();
        const wrapper=img.parentElement?.tagName==='A'&&img.parentElement.textContent.trim()===''?img.parentElement:img;wrapper.remove();
        field.dispatchEvent(new Event('input',{bubbles:true}));
      }else img.closest('[data-file-id],[data-keep-attachment]')?.querySelector('button')?.click();
    };
    function repaint(){
      frame=0;const isEnabled=enabled(root);
      const images=isEnabled?[...imagesIn(field),...imagesIn(tray)]:[];
      const sources=images.map(img=>img.getAttribute('src')+'|'+img.alt);
      if(lastEnabled===isEnabled&&images.length===last.length&&images.every((img,i)=>img===last[i]&&sources[i]===lastSources[i]))return;
      selected=current?.index()??selected;
      last=images;lastSources=sources;lastEnabled=isEnabled;
      root.classList.toggle('rt-gallery-mode',isEnabled&&images.length>0);
      preview.hidden=!isEnabled;
      if(!isEnabled){preview.replaceChildren();current=null;selected=0;return;}
      current=gallery(images,{preview:true,onRemove,onAdd,selected});
      preview.replaceChildren(current.shell);
    }
    function queue(){if(!frame)frame=requestAnimationFrame(repaint);}
    const watch=new MutationObserver(queue);watch.observe(field,{childList:true,subtree:true,attributes:true,attributeFilter:['src','alt']});if(tray)watch.observe(tray,{childList:true,subtree:true,attributes:true,attributeFilter:['src','alt']});
    field.addEventListener('input',queue);
    button.onclick=()=>{window.RosethornPostImages?.clear();button.setAttribute('aria-pressed',String(!enabled(root)));repaint();};
    controls.set(button,repaint);repaint();return button;
  }
  function enabled(container){return container?.querySelector('.rt-post-carousel-toggle')?.getAttribute('aria-pressed')==='true';}
  function reset(container){const b=container?.querySelector('.rt-post-carousel-toggle');if(b){b.setAttribute('aria-pressed','false');controls.get(b)?.();}}
  function decorate(body,attachmentRoot,carousel){
    if(!body||body.dataset.rtPresentation)return;
    body.dataset.rtPresentation='1';
    if(carousel){
      const imgs=[...imagesIn(body),...(attachmentRoot?[...attachmentRoot.querySelectorAll(':scope > .post-attachment img, :scope > img')]:[])];
      if(imgs.length>1)body.after(gallery(imgs).shell);
    }
    const more=document.createElement('button');more.type='button';more.className='rt-post-read-more';more.textContent='Read more';more.setAttribute('aria-expanded','false');more.hidden=true;
    body.after(more);let expanded=false;
    const measure=()=>{if(!body.isConnected)return;const long=body.scrollHeight>380;if(!long&&!expanded){more.hidden=true;body.classList.remove('rt-post-folded');return;}more.hidden=false;body.classList.toggle('rt-post-folded',!expanded);};
    more.onclick=()=>{expanded=!expanded;more.textContent=expanded?'Show less':'Read more';more.setAttribute('aria-expanded',String(expanded));body.classList.toggle('rt-post-folded',!expanded);};
    requestAnimationFrame(measure);
    for(const image of body.querySelectorAll('img'))image.addEventListener('load',measure,{once:true});
    if(observer){measurements.set(body,measure);observer.observe(body);}
  }
  return {control,enabled,reset,decorate};
})();
