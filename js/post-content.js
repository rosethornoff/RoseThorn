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

