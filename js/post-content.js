    function sanitizeRichHtml(dirty) {
      const parser = new DOMParser();
      const doc = parser.parseFromString(dirty || '', 'text/html');
      const allowed = new Set(['DIV','P','BR','B','STRONG','I','EM','U','S','STRIKE','UL','OL','LI','BLOCKQUOTE','SPAN','FONT','A']);
      const walker = (node) => {
        [...node.childNodes].forEach(child => {
          if (child.nodeType === Node.COMMENT_NODE) { child.remove(); return; }
          if (child.nodeType !== Node.ELEMENT_NODE) return;
          if (!allowed.has(child.tagName)) {
            if (['SCRIPT', 'STYLE'].includes(child.tagName)) { child.remove(); return; }
            walker(child);
            child.replaceWith(...child.childNodes);
            return;
          }
          [...child.attributes].forEach(attr => {
            const safeColor = ((child.tagName === 'SPAN' && attr.name === 'style') && /^color:\s*(#[0-9a-f]{3,8}|rgb\([\d\s,%.]+\))\s*;?$/i.test(attr.value)) || (child.tagName === 'FONT' && attr.name === 'color' && /^#[0-9a-f]{3,8}$/i.test(attr.value));
            const safeHref = child.tagName === 'A' && attr.name === 'href' && /^https?:\/\//i.test(attr.value);
            if (!safeColor && !safeHref && !(child.tagName === 'A' && attr.name === 'target' && attr.value === '_blank')) child.removeAttribute(attr.name);
          });
          walker(child);
        });
      };
      walker(doc.body);
      return doc.body.innerHTML;
    }

window.RosethornPostTags = (() => {
  const CORE = [
    { id: 'anons', label: 'Anons', tone: 'anons' },
    { id: 'shield-post', label: 'Shield post', tone: 'shield' },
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
    const clean = String(raw ?? '').trim().replace(/^#+/, '').replace(/\s+/g, ' ').slice(0, 28).trim();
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
    const hit = CORE_BY_KEY.get(String(tag ?? '').trim().toLowerCase());
    return hit ? hit.tone : 'custom';
  }

  function isCore(tag) {
    return CORE_BY_KEY.has(String(tag ?? '').trim().toLowerCase());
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
