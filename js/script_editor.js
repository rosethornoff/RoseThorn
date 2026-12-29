const API = window.ROSETHORN_API || {
  baseUrl: '/api',
  headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
  endpoints: {
    scripts: () => '/api/me/scripts',
    scriptById: id => `/api/me/scripts/${encodeURIComponent(id)}`,
    scriptVersions: id => `/api/me/scripts/${encodeURIComponent(id)}/versions`,
    scriptCharacters: id => `/api/me/scripts/${encodeURIComponent(id)}/characters`,
    myCharacters: () => '/api/me/characters'
  }
};

const SCRIPTS_KEY = 'rosethorn_scripts_v1:'+RT.owner();
const NAMED_THEMES = {
  purple: '#C084FC', orange: '#FB923C', sunset: '#F472B6', midnight: '#818CF8',
  red: '#FB7185', candy: '#FF2F87', forest: '#39FF9E', sky: '#38BDF8'
};

let scripts = [];
let currentScript = null;
let userCharacters = [];
let activeTestCharId = null;
let testMessages = [];
let testUseProxy=false,testBusy=false,testRequest=null,testConnection=null,testConnectionRevision=-1,testConnectionOwner='';
let hasUnsaved = false;

// Lorebook UI state
let lbViewMode = 'visual'; // 'visual' | 'cards' | 'json'
let lbTagFilterVal = 'all';
let lbSortVal = 'insertion_order';
let expandedEntryIds = new Set();


const ideLayout = document.getElementById('ideLayout');
const sidebarList = document.getElementById('sidebarList');
const editorTitle = document.getElementById('editorTitle');
const editorTypeIcon = document.getElementById('editorTypeIcon');
const unsavedDot = document.getElementById('unsavedDot');
const codeStage = document.getElementById('codeStage');
const lorebookStage = document.getElementById('lorebookStage');
const codeEditor = document.getElementById('codeEditor');
const codeGutter = document.getElementById('codeGutter');
const syntaxStatus = document.getElementById('syntaxStatus');
const editorStats = document.getElementById('editorStats');
const configureBtn = document.getElementById('configureBtn');

const tabCharacterBtn = document.getElementById('tabCharacterBtn');
const tabTestBtn = document.getElementById('tabTestBtn');
const mobileTestTabBtn = document.getElementById('mobileTestTabBtn');
const rightCharacterView = document.getElementById('rightCharacterView');
const rightTestView = document.getElementById('rightTestView');

window.showToast = function (msg) {
  const el = document.getElementById('rtToast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2600);
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function hexToRgb(hex) {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [31, 77, 60];
  return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
}

function resolveThemeHex(s) {
  const raw = s?.themeColor || s?.theme || '#1F4D3C';
  return NAMED_THEMES[raw] || (/^#[0-9a-fA-F]{6}$/.test(raw) ? raw : '#1F4D3C');
}

function estimateTokens(str) {
  const txt = String(str || '').trim();
  return txt ? Math.max(1, Math.ceil(txt.length / 4)) : 0;
}

function formatRelativeDate(iso) {
  if (!iso) return 'Just now';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'Just now';
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 60) return 'Less than a minute ago';
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `~${h}h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function defaultStarterCode(title) {
  return `/**\n * ${title || 'Untitled Script'}\n *\n * Your custom script to modify character behavior\n */\n\n// Example: Modify character based on message count\nif (context.chat.message_count < 5) {\n    // New conversation - be more formal\n    context.character.personality += ", polite and formal";\n} else {\n    // Established conversation - be more casual\n    context.character.personality += ", relaxed and friendly";\n}\n\n// Example: React to last message\nif (context.chat.last_message.toLowerCase().includes('hello')) {\n    context.character.scenario += " They greet you warmly.";\n}`;
}

function normalizeLorebookEntry(raw, idx = 0) {
  const words = (...values) => values.map(value => [value].flat().map(v=>String(v ?? '').trim()).filter(Boolean).join(', ')).find(Boolean) || '';
  const rt=raw.extensions?.rosethorn||{};
  const kw = words(raw.keywords, raw.keysRaw, raw.key, raw.keys);
  const sec = words(raw.secondaryKeys, raw.keysecondary, raw.secondary_keys);
  const order=Number(raw.order ?? raw.insertion_order ?? (100 - idx));
  return {
    id: String(rt.id || raw.id || ('ent_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).slice(2, 6))),
    title: String(raw.title ?? raw.comment ?? raw.name ?? ''),
    keywords: kw,
    secondaryKeys: sec,
    content: String(raw.content ?? ''),
    tag: String(raw.tag ?? raw.category ?? rt.tag ?? ''),
    active: Boolean(raw.active ?? raw.enabled ?? !raw.disable),
    constant: Boolean(raw.constant),
    caseSensitive: Boolean(raw.caseSensitive ?? raw.case_sensitive ?? raw.extensions?.case_sensitive),
    wholeWords: Boolean(raw.wholeWords ?? raw.matchWholeWords ?? raw.match_whole_words ?? raw.extensions?.match_whole_words ?? rt.wholeWords),
    order: Number.isFinite(order)?order:100-idx
  };
}

function lorebookEntriesFromJson(parsed) {
  const book=parsed?.data?.character_book??parsed?.character_book??parsed;
  const source=Array.isArray(book)?book:book?.entries;
  if(!source||typeof source!=='object')throw Error('Missing lorebook entries');
  const arr=Array.isArray(source)?source:Object.values(source);
  if(arr.some(entry=>!entry||typeof entry!=='object'||Array.isArray(entry)))throw Error('Invalid lorebook entry');
  if(!Array.isArray(source)&&arr.every(entry=>Number.isFinite(entry.displayIndex)))arr.sort((a,b)=>a.displayIndex-b.displayIndex);
  return arr;
}

function normalizeScript(raw, idx = 0) {
  const title = raw.title || 'Untitled Script';
  const type = raw.type === 'advanced' ? 'advanced' : 'lorebook';
  const hex = resolveThemeHex(raw);
  const rawEntries = Array.isArray(raw.entries) ? raw.entries : [];
  return {
    publicId: raw.publicId,
    id: String(raw.id || ('scr_' + Date.now() + '_' + idx)),
    title,
    type,
    template: raw.template || 'basic',
    theme: hex,
    themeColor: hex,
    description: raw.description || '',
    aboutHtml: raw.aboutHtml || '',
    thumbnailUrl: raw.thumbnailUrl || raw.thumbnail_url || '',
    depth: Number(raw.settings?.depth ?? raw.depth ?? 3),
    code: typeof raw.code === 'string' && raw.code.trim() ? raw.code : (type === 'advanced' ? defaultStarterCode(title) : ''),
    entries: rawEntries.map((e, i) => normalizeLorebookEntry(e, i)),
    versions: Array.isArray(raw.versions) ? raw.versions : [],
    characters: Array.isArray(raw.characters) ? raw.characters : [],
    isPublic: Boolean(raw.isPublic ?? raw.is_public ?? false),
    allowCopyDownload: Boolean(raw.allowCopyDownload ?? raw.isCodePublic ?? raw.is_code_public ?? false),
    allowComments: raw.allowComments !== undefined ? Boolean(raw.allowComments) : true,
    messageCount: Number(raw.message_count ?? raw.messageCount ?? 0),
    updatedAt: raw.updated_at || raw.updatedAt || new Date().toISOString(),
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString()
  };
}

function persistLocal() {
  try { localStorage.setItem(SCRIPTS_KEY, JSON.stringify(scripts)); } catch {}
}

let saveDelay, editRevision=0, saving=null, creatingId=null;
const pendingDrafts=new Set(),draftStores=new Map();
function entryDraft(id){
  if(!draftStores.has(id))draftStores.set(id,RTDrafts.for('rt-script-content-v1:'+RT.owner()+':'+id,()=>window.showToast('Local draft storage unavailable. Press Save before leaving.')));
  return draftStores.get(id);
}
function setUnsaved(flag) {
  hasUnsaved = flag;
  if(flag&&currentScript){
    editRevision++;
    pendingDrafts.add(currentScript.id);
    entryDraft(currentScript.id).save({code:currentScript.code,entries:currentScript.entries});
  }
  clearTimeout(saveDelay);
  if(flag && currentScript)saveDelay=setTimeout(()=>saveCurrentScript(null,true),1800);
  unsavedDot.classList.toggle('visible', flag);
}

function typeSvg(type, size = 14) {
  if (type === 'advanced') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8.75 4.25C7.15 4.25 6.4 5 6.4 6.55V9.5C6.4 10.95 5.75 11.7 4.25 12C5.75 12.3 6.4 13.05 6.4 14.5V17.45C6.4 19 7.15 19.75 8.75 19.75"></path><path d="M15.25 4.25C16.85 4.25 17.6 5 17.6 6.55V9.5C17.6 10.95 18.25 11.7 19.75 12C18.25 12.3 17.6 13.05 17.6 14.5V17.45C17.6 19 16.85 19.75 15.25 19.75"></path><circle cx="12" cy="12" r="1.5" fill="currentColor"></circle></svg>`;
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7.2C10.1 5.75 7.55 5.1 4.25 5.25V17.9C7.55 17.75 10.1 18.4 12 19.85C13.9 18.4 16.45 17.75 19.75 17.9V5.25C16.45 5.1 13.9 5.75 12 7.2Z"></path><path d="M12 7.2V19.85"></path></svg>`;
}

// ================= SIDEBAR RENDER =================
function renderSidebar() {
  if (!scripts.length) {
    sidebarList.innerHTML = `<div style="padding:20px 10px; text-align:center; color:var(--sage); font-size:13px;">No scripts yet.</div>`;
    return;
  }
  sidebarList.innerHTML = scripts.map(s => {
    const hex = resolveThemeHex(s);
    const [r, g, b] = hexToRgb(hex);
    const selected = currentScript && s.id === currentScript.id;
    const typeLabel = s.type === 'advanced' ? 'Script' : 'Lorebook';
    return `
      <div class="sb-card ${selected ? 'selected' : ''}" data-select-script="${escapeHtml(s.id)}" style="--c-accent:${hex};--c-soft:rgba(${r},${g},${b},0.16);--c-border:rgba(${r},${g},${b},0.4);" role="button" tabindex="0">
        <div class="sb-card-top">
          <h3 class="sb-card-title">${escapeHtml(s.title)}</h3>
          <span class="sb-type-pill">${typeSvg(s.type, 11)} ${typeLabel}</span>
          <button type="button" class="sb-icon-btn danger" data-del-sb="${escapeHtml(s.id)}" title="Delete script" aria-label="Delete script">
            <svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" width="13" height="13"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>
          </button>
        </div>
        <div class="sb-card-meta">
          <span>${escapeHtml(formatRelativeDate(s.updatedAt))} · ${s.messageCount.toLocaleString()} msgs</span>
          ${s.characters.length ? `<span class="sb-char-badge">${s.characters.length}</span>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

// ================= CODE EDITOR GUTTER & SYNTAX =================
function updateCodeGutterAndStats() {
  const val = codeEditor.value || '';
  const lines = val.split('\n').length;
  let gutterHtml = '';
  for (let i = 1; i <= lines; i++) gutterHtml += i + '\n';
  codeGutter.textContent = gutterHtml;
  editorStats.textContent = `Lines: ${lines} · Chars: ${val.length} · Depth: ${currentScript?.depth || 3}`;

  try {
    new Function('context', val);
    syntaxStatus.className = 'syntax-ok';
    syntaxStatus.textContent = '● JavaScript Valid';
  } catch (err) {
    syntaxStatus.className = 'syntax-err';
    syntaxStatus.textContent = `▲ Syntax: ${err.message}`;
  }
}

codeEditor.addEventListener('scroll', () => { codeGutter.scrollTop = codeEditor.scrollTop; });
codeEditor.addEventListener('input', () => {
  if (!currentScript) return;
  currentScript.code = codeEditor.value;
  setUnsaved(true);
  updateCodeGutterAndStats();
});
codeEditor.addEventListener('keydown', e => {
  if (e.key === 'Tab') {
    e.preventDefault();
    const start = codeEditor.selectionStart;
    const end = codeEditor.selectionEnd;
    codeEditor.value = codeEditor.value.substring(0, start) + '    ' + codeEditor.value.substring(end);
    codeEditor.selectionStart = codeEditor.selectionEnd = start + 4;
    if (currentScript) {
      currentScript.code = codeEditor.value;
      setUnsaved(true);
      updateCodeGutterAndStats();
    }
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    saveCurrentScript();
  }
});

// ================= LOREBOOK DIAGNOSTICS & RENDERING =================
function evaluateEntryWarnings(ent, allEntries) {
  const warnings = [];
  const keys = String(ent.keywords || '').split(',').map(k => k.trim().toLowerCase()).filter(Boolean);
  if (!keys.length && !ent.constant) {
    warnings.push('No keywords set (entry will not trigger unless marked Constant).');
  }
  if (!String(ent.content || '').trim()) {
    warnings.push('Entry content is empty.');
  }
  if (estimateTokens(ent.content) > 800) {
    warnings.push(`Large entry (~${estimateTokens(ent.content)} tokens) may consume significant context.`);
  }
  if (keys.length) {
    const dup = [...new Set(allEntries.filter(other => other.id !== ent.id).flatMap(other => String(other.keywords || '').split(',').map(x => x.trim().toLowerCase()).filter(k => keys.includes(k))))];
    if (dup.length) warnings.push('Shared keywords: '+dup.join(', ')+'. Multiple entries can activate together.');
  }
  return warnings;
}

function updateLorebookChecksAndStats() {
  if (!currentScript) return;
  const entries = currentScript.entries || [];
  const checksPanel = document.getElementById('lbChecksPanel');
  const checksCount = document.getElementById('lbChecksCount');
  const checksList = document.getElementById('lbChecksList');

  let warnedEntriesCount = 0;
  const notes = [];
  entries.forEach((ent, idx) => {
    const w = evaluateEntryWarnings(ent, entries);
    if (w.length) {
      warnedEntriesCount++;
      const label = ent.title.trim() || (ent.keywords.trim() ? ent.keywords.split(',')[0].trim() : `Entry #${idx + 1}`);
      notes.push(...w.map(note=>`<li><strong>${escapeHtml(label)}:</strong> ${escapeHtml(note)}</li>`));
    }
  });

  checksCount.textContent = `Entries with warnings: ${warnedEntriesCount}`;
  if (warnedEntriesCount > 0) {
    checksPanel.classList.remove('all-clear');
    checksList.style.display = 'flex';
    checksList.innerHTML = notes.join('');
  } else {
    checksPanel.classList.add('all-clear');
    checksList.style.display = 'none';
    checksList.innerHTML = '';
  }

  const activeCount = entries.filter(e => e.active).length;
  const totalTokens = entries.reduce((sum, e) => sum + estimateTokens(e.content), 0);
  syntaxStatus.className = 'syntax-ok';
  syntaxStatus.textContent = `● Lorebook Ready · ${activeCount}/${entries.length} active`;
  editorStats.textContent = `Entries: ${entries.length} · ~${totalTokens.toLocaleString()} tokens · Depth: ${currentScript.depth || 3}`;
}

const loreTags = ["👤 Character","📍 Location","🎒 Item","📜 Lore","⚡ Event","🏛️ Faction","💞 Relationships","📖 Backstory","🔒 Secret","🌍 World","✨ Magic","⚙️ Technology","🎭 Culture","🏺 History","⭐ Important"];
const legacyTags = new Map(['👤 Персонаж','📍 Локация','🎒 Предмет','📜 Лор','⚡ Событие','🏛️ Фракция','💞 Отношения','📖 Предыстория','🔒 Секрет','🌍 Мир','✨ Магия','⚙️ Технология','🎭 Культура','🏺 История','⭐ Важное'].map((tag,i)=>[tag,loreTags[i]]));
function normalizeOrgTag(value) {
  const tag = value.trim();
  const normalized = legacyTags.get(tag) || tag;
  if (/^(?:📍|\uFFFD+|[\uFFFD\s]+)?\s*(?:Location|Локация)$/iu.test(normalized)) return loreTags[1];
  if (/^(?:🏛\uFE0F?|[\uFFFD\s]+)?\s*(?:Fact\s*ion|Фракция)$/iu.test(normalized)) return loreTags[5];
  return normalized;
}
function entryTags(ent) {
  return [...new Set(String(ent.tag || '').split(' | ').map(normalizeOrgTag).filter(Boolean))];
}
function orgTagText(tag) {
  return tag === loreTags[1] ? 'Location' : tag === loreTags[5] ? 'Faction' : tag;
}
function orgTagLabel(tag) {
  const icon = tag === loreTags[1] ? '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>' :
    tag === loreTags[5] ? '<path d="m3 8 9-5 9 5M3 9h18M5 19h14M3 22h18M7 10v8m5-8v8m5-8v8"/>' : '';
  return '<span class="lb-org-tag-label">'+(icon?'<svg data-org-icon="'+(tag===loreTags[1]?'location':'faction')+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icon+'</svg>':'')+escapeHtml(orgTagText(tag))+'</span>';
}
function tagPicker(ent) {
  const selected = entryTags(ent);
  const options = [...new Set([...loreTags,...selected])];
  return `<details class="lb-tags">
    <summary><span>${escapeHtml(selected.map(orgTagText).join(' · ') || 'Choose tags…')}</span></summary>
    <div class="lb-tag-options">${options.map(tag=>`<label><input type="checkbox" data-org-tag value="${escapeHtml(tag)}" ${selected.includes(tag)?'checked':''}>${orgTagLabel(tag)}</label>`).join('')}</div>
  </details>`;
}

function syncTagFilterOptions() {
  if (!currentScript) return;
  const select = document.getElementById('lbTagFilter');
  const tags = [...new Set((currentScript.entries || []).flatMap(entryTags))];
  const prev = lbTagFilterVal;
  select.innerHTML = `<option value="all">Filter by tag: All</option>` +
    tags.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(orgTagText(t))}</option>`).join('');
  if (tags.includes(prev)) {
    select.value = prev;
  } else {
    lbTagFilterVal = 'all';
    select.value = 'all';
  }
}

function getVisibleLorebookEntries() {
  if (!currentScript) return [];
  let list = currentScript.entries.map((ent, originalIndex) => ({ ent, originalIndex }));
  if (lbTagFilterVal !== 'all') {
    list = list.filter(item => entryTags(item.ent).includes(lbTagFilterVal));
  }
  if (lbSortVal === 'keys') {
    list.sort((a, b) => (a.ent.title || '\uffff').localeCompare(b.ent.title || '\uffff'));
  }
  return list;
}

function renderLorebookEditor() {
  if (!currentScript) return;
  syncTagFilterOptions();
  updateLorebookChecksAndStats();

  const mount = document.getElementById('lbEntriesMount');
  const priorityNotice = document.getElementById('lbPriorityNotice');
  const total = currentScript.entries.length;

  if (lbViewMode === 'json') {
    priorityNotice.style.display = 'none';
    const jsonPayload = JSON.stringify(RT.exportLorebook(currentScript), null, 2);
    mount.innerHTML = `
      <div class="lb-json-box">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <span style="font-size:12.5px; color:var(--sage);">Edit SillyTavern-compatible Lorebook entries (auto-syncs with Visual &amp; Cards views).</span>
          <button type="button" class="btn btn-outline btn-sm" id="exportJsonBtn">Export JSON</button>
        </div>
        <textarea id="lbRawJsonEditor" class="lb-json-textarea" spellcheck="false">${escapeHtml(jsonPayload)}</textarea>
      </div>
    `;
    return;
  }

  priorityNotice.style.display = 'block';
  const visible = getVisibleLorebookEntries();

  if (!visible.length) {
    mount.innerHTML = `
      <div style="padding:32px 20px; text-align:center; border-radius:16px; border:1px dashed var(--line); color:var(--sage);">
        ${total === 0 ? 'No entries yet. Click <strong>+ Add Entry</strong> or drop a <code>.json</code> / <code>.txt</code> file here.' : 'No entries match the selected tag filter.'}
      </div>
    `;
    return;
  }

  if (lbViewMode === 'cards') {
    mount.innerHTML = `
      <div class="lb-cards-grid">
        ${visible.map(({ ent, originalIndex }) => {
          const warns = evaluateEntryWarnings(ent, currentScript.entries);
          const kwText = ent.title.trim() || 'Untitled entry';
          return `
            <div class="lb-grid-card" data-card-open-entry="${escapeHtml(ent.id)}">
              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                <span style="font-size:11.5px; color:var(--sage); font-family:monospace;">#${originalIndex + 1}</span>
                ${ent.tag ? `<span class="lb-cat-pill">${escapeHtml(entryTags(ent).map(orgTagText).join(" · "))}</span>` : ''}
                ${warns.length ? `<span class="lb-warn-badge" title="${escapeHtml(warns.join('\n'))}" style="white-space:normal">⚠ ${escapeHtml(warns.join(' • '))}</span>` : ''}
              </div>
              <div style="font-weight:720; color:#fff; font-size:14px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(kwText)}</div>
              <div style="font-size:12.5px; color:var(--muted); display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden;">
                ${escapeHtml(ent.content || 'Empty content...')}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
    return;
  }

  // Default: Visual Accordion View
  mount.innerHTML = `
    <div class="lb-entries-list">
      ${visible.map(({ ent, originalIndex }) => {
        const isExpanded = expandedEntryIds.has(ent.id);
        const warns = evaluateEntryWarnings(ent, currentScript.entries);
        const kwDisplay = `<span class="lb-kw-preview">${escapeHtml(ent.title.trim() || `Entry #${originalIndex+1}`)}</span>`;

        return `
          <div class="lb-entry-item ${isExpanded ? 'is-expanded' : ''} ${!ent.active ? 'is-inactive' : ''}" data-entry-id="${escapeHtml(ent.id)}" data-entry-idx="${originalIndex}">
            <div class="lb-entry-header" role="button" tabindex="0" aria-expanded="${isExpanded}">
              <div class="lb-reorder-group">
                <div class="lb-arrows">
                  <button type="button" class="sb-icon-btn" data-move-entry="up" ${originalIndex === 0 ? 'disabled' : ''} title="Move up" aria-label="Move up">
                    <svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" width="15" height="15"><path d="m5 12 7-7 7 7"></path><path d="M12 19V5"></path></svg>
                  </button>
                  <button type="button" class="sb-icon-btn" data-move-entry="down" ${originalIndex === total - 1 ? 'disabled' : ''} title="Move down" aria-label="Move down">
                    <svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" width="15" height="15"><path d="M12 5v14"></path><path d="m19 12-7 7-7-7"></path></svg>
                  </button>
                </div>
                <div class="lb-pos-wrap">
                  <input type="number" class="lb-pos-input" data-pos-input="true" min="1" max="${total}" value="${originalIndex + 1}" aria-label="Position" title="Position ${originalIndex + 1} of ${total}" />
                  <span>/${total}</span>
                </div>
              </div>

              <span class="lb-drag-grip" title="Drag to reorder" aria-hidden="true">
                <svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" width="17" height="17"><circle cx="9" cy="12" r="1"></circle><circle cx="9" cy="5" r="1"></circle><circle cx="9" cy="19" r="1"></circle><circle cx="15" cy="12" r="1"></circle><circle cx="15" cy="5" r="1"></circle><circle cx="15" cy="19" r="1"></circle></svg>
              </span>

              <div class="lb-entry-summary">
                ${kwDisplay}
                ${ent.tag ? `<span class="lb-cat-pill">${escapeHtml(entryTags(ent).map(orgTagText).join(" · "))}</span>` : ''}
                ${ent.constant ? `<span class="lb-const-pill">Constant</span>` : ''}
                ${warns.length ? `<span class="lb-warn-badge" title="${escapeHtml(warns.join('\n'))}" style="white-space:normal">⚠ ${escapeHtml(warns.join(' • '))}</span>` : ''}
              </div>

              <div class="lb-entry-actions">
                <label class="lb-active-label" title="Toggle entry active">
                  <input type="checkbox" data-toggle-active="true" ${ent.active ? 'checked' : ''} />
                  <span>Active</span>
                </label>
                <button type="button" class="sb-icon-btn danger" data-delete-entry="true" title="Delete entry" aria-label="Delete entry">
                  <svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" width="15" height="15"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path><line x1="10" x2="10" y1="11" y2="17"></line><line x1="14" x2="14" y1="11" y2="17"></line></svg>
                </button>
              </div>
            </div>

            ${isExpanded ? `
              <div class="lb-entry-body">
                <div class="lb-grid-2">
                  <div class="lb-field">
                    <label>Entry Title</label>
                    <input type="text" class="lb-input" data-ent-field="title" value="${escapeHtml(ent.title)}" placeholder="Optional label for organization" />
                  </div>
                  <div class="lb-field">
                    <label>Tags · for organization only</label>
                    ${tagPicker(ent)}
                  </div>
                </div>

                <div class="lb-grid-2">
                  <div class="lb-field">
                    <label>Keywords (comma-separated)</label>
                    <input type="text" class="lb-input" data-ent-field="keywords" value="${escapeHtml(ent.keywords)}" placeholder="e.g. resort, mountain, winter, lodge" />
                  </div>
                  <div class="lb-field">
                    <label>Secondary / Optional Keys</label>
                    <input type="text" class="lb-input" data-ent-field="secondaryKeys" value="${escapeHtml(ent.secondaryKeys)}" placeholder="Optional filter keywords..." />
                  </div>
                </div>

                <div class="lb-field">
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <label>Entry Content</label>
                    <span style="font-size:11.5px; color:var(--sage); font-family:monospace;">~${estimateTokens(ent.content)} tokens</span>
                  </div>
                  <textarea class="lb-textarea" data-ent-field="content" placeholder="Lore injected into character context when keywords match...">${escapeHtml(ent.content)}</textarea>
                </div>

                <div class="lb-flags-row">
                  <label><input type="checkbox" data-ent-bool="constant" ${ent.constant ? 'checked' : ''} /> Constant (Always active)</label>
                  <label><input type="checkbox" data-ent-bool="caseSensitive" ${ent.caseSensitive ? 'checked' : ''} /> Case-sensitive</label>
                  <label><input type="checkbox" data-ent-bool="wholeWords" ${ent.wholeWords ? 'checked' : ''} /> Match whole words</label>
                </div>
              </div>
            ` : ''}
          </div>
        `;
      }).join('')}
    </div>
  `;
}

// Lorebook Controls Events
document.getElementById('lbViewToggle').addEventListener('click', e => {
  const btn = e.target.closest('[data-lb-view]');
  if (!btn) return;
  lbViewMode = btn.dataset.lbView;
  document.querySelectorAll('#lbViewToggle .lb-view-btn').forEach(b => b.classList.toggle('active', b === btn));
  renderLorebookEditor();
});

document.getElementById('lbTagFilter').addEventListener('change', e => {
  lbTagFilterVal = e.target.value;
  renderLorebookEditor();
});

document.getElementById('lbSortSelect').addEventListener('change', e => {
  lbSortVal = e.target.value;
  renderLorebookEditor();
});

document.getElementById('addLbEntryBtn').addEventListener('click', () => {
  if (!currentScript) return;
  const newEnt = normalizeLorebookEntry({ title: '', keywords: '', content: '' }, currentScript.entries.length);
  currentScript.entries.push(newEnt);
  expandedEntryIds.add(newEnt.id);
  if (lbViewMode === 'json') lbViewMode = 'visual';
  setUnsaved(true);
  renderLorebookEditor();
});

// Import JSON (supports SillyTavern & Rosethorn formats)
const importJsonInput = document.getElementById('importJsonInput');
document.getElementById('importJsonBtn').addEventListener('click', () => importJsonInput.click());

async function handleImportedFiles(fileList) {
  if (!currentScript || !fileList?.length) return;
  let added = 0;

  for (const file of fileList) {
    const text = await file.text();
    if (file.name.toLowerCase().endsWith('.json')) {
      try {
        const parsed = JSON.parse(text);
        const items=lorebookEntriesFromJson(parsed).map((item,i)=>normalizeLorebookEntry(item,currentScript.entries.length+i));
        const ids=new Set(currentScript.entries.map(entry=>entry.id));
        for(const entry of items){
          if(ids.has(entry.id))entry.id=crypto.randomUUID();
          ids.add(entry.id);currentScript.entries.push(entry);added++;
        }
      } catch {
        window.showToast(`Invalid JSON in ${file.name}`);
      }
    } else {
      const baseName = file.name.replace(/\.(txt|md|markdown)$/i, '').replace(/[_-]+/g, ' ').trim();
      const ent = normalizeLorebookEntry({
        title: baseName,
        keywords: baseName.toLowerCase(),
        content: text.trim()
      }, currentScript.entries.length);
      currentScript.entries.push(ent);
      added++;
    }
  }

  if (added > 0) {
    setUnsaved(true);
    renderLorebookEditor();
    window.showToast(`Imported ${added} lorebook ${added === 1 ? 'entry' : 'entries'}`);
  }
}

importJsonInput.addEventListener('change', async e => {
  await handleImportedFiles(e.target.files);
  e.target.value = '';
});

const uploadTextInput = document.getElementById('uploadTextInput');
document.getElementById('uploadTextBtn').addEventListener('click', () => uploadTextInput.click());
uploadTextInput.addEventListener('change', async e => {
  await handleImportedFiles(e.target.files);
  e.target.value = '';
});

// Drag & Drop files onto Lorebook Stage
lorebookStage.addEventListener('dragover', e => {
  if (e.dataTransfer?.types?.includes('Files')) {
    e.preventDefault();
    lorebookStage.classList.add('drag-over');
  }
});
lorebookStage.addEventListener('dragleave', e => {
  if (e.target === lorebookStage) lorebookStage.classList.remove('drag-over');
});
lorebookStage.addEventListener('drop', async e => {
  if (e.dataTransfer?.files?.length) {
    e.preventDefault();
    lorebookStage.classList.remove('drag-over');
    await handleImportedFiles(e.dataTransfer.files);
  }
});

// Entries Mount Interactions (expand, move, position input, active toggle, field edits, drag-reorder, JSON edit)
const lbEntriesMount = document.getElementById('lbEntriesMount');

lbEntriesMount.addEventListener('click', e => {
  if (!currentScript) return;

  if (e.target.id === 'exportJsonBtn') {
    const blob = new Blob([JSON.stringify(RT.exportLorebook(currentScript), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(currentScript.title || 'lorebook').replace(/[^a-z0-9_-]+/gi, '_')}.json`;
    a.click();
    return;
  }

  const cardOpen = e.target.closest('[data-card-open-entry]');
  if (cardOpen) {
    expandedEntryIds.add(cardOpen.dataset.cardOpenEntry);
    lbViewMode = 'visual';
    document.querySelectorAll('#lbViewToggle .lb-view-btn').forEach(b => b.classList.toggle('active', b.dataset.lbView === 'visual'));
    renderLorebookEditor();
    return;
  }

  const item = e.target.closest('[data-entry-id]');
  if (!item) return;
  const idx = Number(item.dataset.entryIdx);
  const entId = item.dataset.entryId;

  if (e.target.closest('[data-pos-input]') || e.target.closest('.lb-active-label, .lb-drag-grip')) {
    e.stopPropagation();
    return;
  }

  const moveBtn = e.target.closest('[data-move-entry]');
  if (moveBtn) {
    e.stopPropagation();
    const dir = moveBtn.dataset.moveEntry;
    const targetIdx = dir === 'up' ? idx - 1 : idx + 1;
    if (targetIdx >= 0 && targetIdx < currentScript.entries.length) {
      const [moved] = currentScript.entries.splice(idx, 1);
      currentScript.entries.splice(targetIdx, 0, moved);
      setUnsaved(true);
      renderLorebookEditor();
    }
    return;
  }

  if (e.target.closest('[data-delete-entry]')) {
    e.stopPropagation();
    currentScript.entries.splice(idx, 1);
    expandedEntryIds.delete(entId);
    setUnsaved(true);
    renderLorebookEditor();
    return;
  }

  if (e.target.closest('.lb-entry-header')) {
    if (expandedEntryIds.has(entId)) expandedEntryIds.delete(entId);
    else expandedEntryIds.add(entId);
    renderLorebookEditor();
  }
});

lbEntriesMount.addEventListener('change', e => {
  if (!currentScript) return;
  const item = e.target.closest('[data-entry-id]');
  if (!item) return;
  const idx = Number(item.dataset.entryIdx);
  const ent = currentScript.entries[idx];
  if (!ent) return;

  if (e.target.hasAttribute('data-org-tag')) {
    const picker = e.target.closest('.lb-tags');
    const selected = [...picker.querySelectorAll('input:checked')].map(input=>input.value);
    ent.tag = selected.join(' | ');
    picker.querySelector('summary span').textContent = selected.map(orgTagText).join(' · ') || 'Choose tags…';
    const header = item.querySelector('.lb-entry-summary');
    header.querySelector('.lb-cat-pill')?.remove();
    if (selected.length) {
      const pill = document.createElement('span');
      pill.className = 'lb-cat-pill';
      pill.textContent = selected.map(orgTagText).join(' · ');
      header.querySelector('.lb-kw-preview').after(pill);
    }
    syncTagFilterOptions();
    setUnsaved(true);
    return;
  }
  if (e.target.dataset.toggleActive) {
    ent.active = e.target.checked;
    setUnsaved(true);
    renderLorebookEditor();
    return;
  }

  if (e.target.dataset.posInput) {
    const total = currentScript.entries.length;
    const newPos = Math.min(total, Math.max(1, Number(e.target.value) || 1)) - 1;
    if (newPos !== idx) {
      const [moved] = currentScript.entries.splice(idx, 1);
      currentScript.entries.splice(newPos, 0, moved);
      setUnsaved(true);
    }
    renderLorebookEditor();
    return;
  }

  if (e.target.dataset.entBool) {
    ent[e.target.dataset.entBool] = e.target.checked;
    setUnsaved(true);
    renderLorebookEditor();
  }
});

lbEntriesMount.addEventListener('input', e => {
  if (!currentScript) return;

  if (e.target.id === 'lbRawJsonEditor') {
    try {
      const parsed = JSON.parse(e.target.value);
      const arr = lorebookEntriesFromJson(parsed);
      currentScript.entries = arr.map((x, i) => normalizeLorebookEntry(x, i));
      setUnsaved(true);
      updateLorebookChecksAndStats();
    } catch (err) {
      syntaxStatus.className = 'syntax-err';
      syntaxStatus.textContent = `▲ JSON: ${err.message}`;
    }
    return;
  }

  const item = e.target.closest('[data-entry-id]');
  if (!item) return;
  const idx = Number(item.dataset.entryIdx);
  const ent = currentScript.entries[idx];
  const field = e.target.dataset.entField;
  if (ent && field) {
    ent[field] = e.target.value;
    setUnsaved(true);
    updateLorebookChecksAndStats();
    // Live update header keyword/tag preview without collapsing input focus
    const header = item.querySelector('.lb-entry-summary');
    if (header) {
      const warns = evaluateEntryWarnings(ent, currentScript.entries);
      header.innerHTML = `
        <span class="lb-kw-preview">${escapeHtml(ent.title.trim() || `Entry #${idx+1}`)}</span>
        ${ent.tag ? `<span class="lb-cat-pill">${escapeHtml(entryTags(ent).map(orgTagText).join(" · "))}</span>` : ''}
        ${ent.constant ? `<span class="lb-const-pill">Constant</span>` : ''}
        ${warns.length ? `<span class="lb-warn-badge" title="${escapeHtml(warns.join('\n'))}" style="white-space:normal">⚠ ${escapeHtml(warns.join(' • '))}</span>` : ''}
      `;
    }
    const tokenBadge = item.querySelector('.lb-entry-body span[style*="monospace"]');
    if (tokenBadge) tokenBadge.textContent = `~${estimateTokens(ent.content)} tokens`;
  }
});

// Keep layout stable while the grip moves. Only commit on pointerup.
let entryDragActive = false;
lbEntriesMount.addEventListener('pointerdown', e => {
  const grip = e.target.closest('.lb-drag-grip');
  if (!grip || entryDragActive || !e.isPrimary || e.button !== 0 || !currentScript) return;
  const row = grip.closest('.lb-entry-item');
  const list = row.parentElement;
  const rows = [...list.children];
  if (rows.length < 2) return;
  e.preventDefault();
  grip.setPointerCapture(e.pointerId);
  entryDragActive = true;
  const script = currentScript;
  const from = rows.indexOf(row);
  const boxes = rows.map(node => node.getBoundingClientRect());
  const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
  const stride = boxes[from].height + gap;
  const startScroll = lorebookStage.scrollTop;
  const startTop = lorebookStage.getBoundingClientRect().top;
  let y = e.clientY, target = from, frame, moving = false;
  const events = new AbortController();
  const opts = {signal:events.signal};

  function update() {
    const delta = y - e.clientY + lorebookStage.scrollTop - startScroll
      + startTop - lorebookStage.getBoundingClientRect().top;
    if (!moving && Math.abs(delta) < 3) return;
    if (!moving) {
      moving = true;
      list.classList.add('lb-sorting');
      row.classList.add('lb-lifted');
    }
    const box = boxes[from];
    row.style.transform = 'translateY(' + delta + 'px)';
    let next = from;
    while (next+1 < rows.length && box.bottom+delta > boxes[next+1].top + boxes[next+1].height/2) next++;
    while (next > 0 && next <= from && box.top+delta < boxes[next-1].top + boxes[next-1].height/2) next--;
    if (next === target) return;
    target = next;
    rows.forEach((node,i)=>{
      if (i === from) return;
      const offset = from < i && i <= target ? -stride : target <= i && i < from ? stride : 0;
      node.style.transform = offset ? 'translateY('+offset+'px)' : '';
    });
  }

  function tick() {
    if (!row.isConnected || currentScript !== script) return finish(false);
    const bounds = lorebookStage.getBoundingClientRect();
    const edge = Math.min(48,bounds.height/4);
    const distance = y < bounds.top+edge ? y-bounds.top-edge : Math.max(0,y-bounds.bottom+edge);
    if (moving && distance) lorebookStage.scrollTop += Math.max(-16,Math.min(16,distance/3));
    update();
    frame = requestAnimationFrame(tick);
  }

  function finish(commit) {
    events.abort();
    cancelAnimationFrame(frame);
    entryDragActive = false;
    if (grip.hasPointerCapture(e.pointerId)) grip.releasePointerCapture(e.pointerId);
    if (!moving) return;
    const before = new Map(rows.map(n=>[n.dataset.entryId,n.getBoundingClientRect().top]));
    list.classList.remove('lb-sorting');
    row.classList.remove('lb-lifted');
    rows.forEach(n=>n.style.transform='');
    if (!row.isConnected || currentScript !== script) return;
    if (commit && target !== from) {
      const index = Number(row.dataset.entryIdx);
      const destination = Number(rows[target].dataset.entryIdx);
      const [entry] = script.entries.splice(index,1);
      script.entries.splice(destination,0,entry);
      setUnsaved(true);
      renderLorebookEditor();
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const node of lbEntriesMount.querySelectorAll('.lb-entry-item')) {
      const dy = before.get(node.dataset.entryId) - node.getBoundingClientRect().top;
      if (Math.abs(dy) > .5) node.animate([{transform:'translateY('+dy+'px)'},{transform:'none'}],
        {duration:180,easing:'cubic-bezier(.2,.8,.2,1)'});
    }
  }
  grip.addEventListener('pointermove',ev=>{
    if (ev.pointerId === e.pointerId) y = ev.clientY;
  },opts);
  grip.addEventListener('pointerup',ev=>{
    if (ev.pointerId !== e.pointerId) return;
    y = ev.clientY; update(); finish(true);
  },opts);
  for (const type of ['pointercancel','lostpointercapture']) grip.addEventListener(type,ev=>{
    if (ev.pointerId === e.pointerId) finish(false);
  },opts);
  window.addEventListener('blur',()=>finish(false),opts);
  window.addEventListener('keydown',ev=>{if(ev.key==='Escape')finish(false)},opts);
  frame = requestAnimationFrame(tick);
});

// ================= LOAD SCRIPT INTO WORKSPACE =================
function selectScript(id) {
  const found = scripts.find(s => s.id === String(id)) || scripts[0];
  if (!found) {
    editorTitle.textContent = 'No Script Selected';
    codeEditor.value = '';
    renderSidebar();
    renderRightPanel();
    return;
  }
  currentScript = found;
  setUnsaved(pendingDrafts.has(found.id));

  const url = new URL(window.location.href);
  url.searchParams.set('id', found.id);
  window.history.replaceState({}, '', url);

  document.title = `${found.title} — Script Editor — Rosethorn`;
  const hex = resolveThemeHex(found);
  const [r, g, b] = hexToRgb(hex);
  document.documentElement.style.setProperty('--accent', hex);
  document.documentElement.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.18)`);
  document.documentElement.style.setProperty('--accent-border', `rgba(${r}, ${g}, ${b}, 0.44)`);

  editorTitle.textContent = found.title;
  editorTypeIcon.innerHTML = typeSvg(found.type, 17);
  configureBtn.href = `create_script.html?id=${encodeURIComponent(found.id)}`;

  if (found.type === 'advanced') {
    codeStage.style.display = 'flex';
    lorebookStage.style.display = 'none';
    codeEditor.value = found.code || defaultStarterCode(found.title);
    updateCodeGutterAndStats();
  } else {
    codeStage.style.display = 'none';
    lorebookStage.style.display = 'flex';
    lbViewMode = 'visual';
    document.querySelectorAll('#lbViewToggle .lb-view-btn').forEach(b => b.classList.toggle('active', b.dataset.lbView === 'visual'));
    renderLorebookEditor();
  }

  if (found.characters.length && !found.characters.some(c => String(c.id) === String(activeTestCharId))) {
    activeTestCharId = String(found.characters[0].id);
  } else if (!found.characters.length) {
    activeTestCharId = null;
  }

  testRequest?.abort();testRequest=null;testBusy=false;testMessages = [];
  syncEditorVisibilityButtons();
  renderSidebar();
  renderRightPanel();
}

// ================= RIGHT PANEL: CHARACTERS & TEST CHAT =================
function renderRightPanel() {
  const chars = currentScript ? currentScript.characters : [];
  const hasChars = chars.length > 0;
  tabTestBtn.disabled = !hasChars;
  mobileTestTabBtn.disabled = !hasChars;
  if (!hasChars && rightTestView.style.display !== 'none') {
    switchRightTab('character');
  }

  if (!hasChars) {
    rightCharacterView.innerHTML = `
      <div class="assign-empty">
        <button type="button" class="btn btn-outline" id="openAssignBtn">Assign to your characters</button>
        <p>Start by assigning this script to some of your characters.</p>
      </div>
    `;
  } else {
    rightCharacterView.innerHTML = `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
        <span style="font-size:12.5px; font-weight:700; color:var(--rose); text-transform:uppercase; letter-spacing:.08em;">Assigned (${chars.length})</span>
        <button type="button" class="btn btn-outline btn-sm" id="openAssignBtn">Manage</button>
      </div>
      <div class="assigned-list">
        ${chars.map(ch => {
          const isSelected = String(ch.id) === String(activeTestCharId);
          return `
            <div class="assigned-char-card ${isSelected ? 'active-test' : ''}" data-pick-test-char="${escapeHtml(ch.id)}">
              ${ch.avatar ? `<img class="assigned-av" src="${escapeHtml(ch.avatar)}" alt="" />` : `<span class="assigned-av">${escapeHtml(Array.from(ch.name || 'C')[0].toUpperCase())}</span>`}
              <div class="assigned-info">
                <div class="assigned-name">${escapeHtml(ch.name || 'Character')}</div>
                <div class="assigned-sub">${isSelected ? 'Active for Test Chat' : 'Click to test with'}</div>
              </div>
              <button type="button" class="sb-icon-btn danger" data-unassign-char="${escapeHtml(ch.id)}" title="Remove">×</button>
            </div>
          `;
        }).join('')}
      </div>
      <button type="button" class="btn btn-mint btn-sm" id="jumpToTestBtn">Open Test Chat →</button>
    `;
  }

  renderTestChatView();
}

function renderTestChatView() {
  if (!currentScript || !currentScript.characters.length) {
    rightTestView.innerHTML = `<div class="assign-empty"><p>Assign a character first to run Test Chat.</p></div>`;
    return;
  }
  const ch = currentScript.characters.find(c => String(c.id) === String(activeTestCharId)) || currentScript.characters[0];
  rightTestView.innerHTML = `
    <div class="test-chat-wrap">
      <div style="font-size:12.5px; color:var(--sage);">
        Testing with <strong style="color:#fff;">${escapeHtml(ch.name)}</strong> · Depth: ${currentScript.depth || 3}
      </div>
      <label class="rt-test-proxy"><input type="checkbox" id="testUseProxy" role="switch" ${testUseProxy?'checked':''} ${testBusy?'disabled':''}><span></span>Use proxy</label>
      <div class="test-messages" id="testMessagesBox">
        ${testMessages.length ? testMessages.map(m => `
          <div class="test-msg ${m.kind}">
            ${m.label ? `<div class="test-msg-label">${escapeHtml(m.label)}</div>` : ''}
            <div>${escapeHtml(m.text)}</div>
          </div>
        `).join('') : `<div style="margin:auto; text-align:center; color:var(--sage); font-size:12.5px;">Send a sample message below to test how your ${currentScript.type === 'advanced' ? 'script' : 'lorebook'} triggers.</div>`}
      </div>
      <form class="test-form" id="testChatForm">
        <input type="text" id="testMsgInput" class="test-input" placeholder="Send a test message..." autocomplete="off" />
        <button type="submit" class="btn btn-primary btn-sm" ${testBusy?'disabled':''}>${testBusy?'Running…':'Run'}</button>
      </form>
    </div>
  `;
  const box = document.getElementById('testMessagesBox');
  if (box) box.scrollTop = box.scrollHeight;
}

async function runScriptSandbox(userText) {
  if (!currentScript||testBusy) return;
  const script=currentScript;const useProxy=testUseProxy;testBusy=true;
  const ch = currentScript.characters.find(c => String(c.id) === String(activeTestCharId)) || currentScript.characters[0];
  testMessages.push({ kind: 'user', text: userText });

  renderTestChatView();
  let definition={};
  const controller=new AbortController();testRequest=controller;
  if(useProxy&&ch?.id){try{const r=await fetch('/api/characters/'+encodeURIComponent(ch.id),{signal:controller.signal,credentials:'include'});if(r.ok)definition=(await r.json()).definition||{};}catch{}}
  if(controller.signal.aborted||currentScript!==script)return;
  const userHistory = testMessages.filter(m => m.kind === 'user').map(m => ({ message: m.text }));
  const depth = Math.min(10, Math.max(1, currentScript.depth || 3));
  const recentSlice = userHistory.slice(-depth).reverse();

  const context = {
    chat: {
      message_count: userHistory.length,
      last_message: userText,
      last_messages: recentSlice
    },
    character: {
      name: ch?.name || 'Character',
      personality: definition.personality || ch?.personality || 'Base personality',
      scenario: definition.scenario || ch?.scenario || 'Base scenario'
    }
  };

  let matchedContext='';
  if (currentScript.type === 'advanced') {
    try {
      const fn = new Function('context', currentScript.code || '');
      fn(context);
      const diff = [];
      if (context.character.personality !== (definition.personality || ch?.personality || 'Base personality')) {
        diff.push(`Personality: ${context.character.personality}`);
      }
      if (context.character.scenario !== (definition.scenario || ch?.scenario || 'Base scenario')) {
        diff.push(`Scenario: ${context.character.scenario}`);
      }
      testMessages.push({
        kind: 'result',
        label: 'Script Executed Successfully',
        text: diff.length ? diff.join('\n') : 'No context changes triggered by this message.'
      });
    } catch (err) {
      testMessages.push({
        kind: 'error',
        label: 'Runtime Error',
        text: err.message
      });
    }
  } else {
    const recentText = recentSlice.map(m => m.message).join('\n');
    const matched = (currentScript.entries || []).filter(ent => {
      if (!ent.active) return false;
      if (ent.constant) return true;
      const keys = String(ent.keywords || '').split(',').map(k => k.trim()).filter(Boolean);
      if (!keys.length) return false;
      return keys.some(k => {
        const hay = ent.caseSensitive ? recentText : recentText.toLowerCase();
        const needle = ent.caseSensitive ? k : k.toLowerCase();
        if (ent.wholeWords) {
          const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          return new RegExp(`\\b${escaped}\\b`).test(hay);
        }
        return hay.includes(needle);
      });
    });
    matchedContext=matched.map(m=>m.content||'').filter(Boolean).join('\n\n');
    testMessages.push({
      kind: 'result',
      label: `Lorebook Matches (${matched.length})`,
      text: matched.length
        ? matched.map((m, i) => `${i + 1}. [${m.title || m.keywords || 'Entry'}]: ${m.content || '(empty)'}`).join('\n')
        : 'No active Lorebook entries matched in recent messages.'
    });
  }

  try{
    if(!useProxy)testMessages.push({kind:'error',label:'Proxy disabled',text:'Enable Use proxy and connect a proxy/model in your chat settings to receive a real character reply.'});
    else{
      renderTestChatView();
      await RT.ready;const owner=RT.owner();if(owner==='guest')throw Error('Sign in and connect your chat proxy.');
      if(testConnectionOwner!==owner){testConnection=null;testConnectionRevision=-1;testConnectionOwner=owner;}
      const result=await RT.chatConfig(owner,'options',testConnectionRevision);testConnectionRevision=result.version;
      if(result.value){const v=result.value;testConnection=Object.fromEntries(['proxyEnabled','endpoint','modelName','provider','apiKey','context','systemPrompt','maxTokens','temperature'].map(k=>[k,v[k]]));}
      const p=testConnection||{};
      if(!p.proxyEnabled||!p.endpoint||!p.modelName)throw Error('Connect and save a proxy/model in chat settings first.');
      const endpoint=new URL(p.endpoint);if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.search||endpoint.hash)throw Error('Use a trusted HTTPS proxy endpoint.');
      if(controller.signal.aborted||script!==currentScript)return;
      const instructions=[p.systemPrompt||'', 'Respond in character as '+context.character.name+'.',context.character.personality,context.character.scenario,matchedContext].filter(Boolean).join('\n\n');
      const history=testMessages.filter(m=>m.kind==='user'||m.kind==='assistant').map(m=>({role:m.kind==='assistant'?'assistant':'user',content:m.text}));
      const maxTokens=Math.min(Math.max(1,Number(p.maxTokens)||2048),4096);
      const budget=Math.max(1024,Number(p.context)||16384)-maxTokens-Math.ceil(instructions.length/3);
      if(budget<0)throw Error('Increase the context budget in chat settings.');
      let used=0;const recent=[];for(const m of history.slice().reverse()){used+=Math.ceil(m.content.length/3)+4;if(used>budget)break;recent.unshift(m);}
      if(!recent.length)throw Error('The message exceeds the proxy context budget.');
      const body={model:p.modelName,messages:[{role:'system',content:instructions},...recent],max_tokens:maxTokens,stream:false};
      if(Number.isFinite(Number(p.temperature)))body.temperature=Number(p.temperature);
      const headers={'Content-Type':'application/json'};if(p.apiKey)headers.Authorization='Bearer '+p.apiKey;if(p.provider==='Claude')headers['anthropic-dangerous-direct-browser-access']='true';
      const timeout=setTimeout(()=>controller.abort(),180000);
      try{const response=await fetch(endpoint.href,{method:'POST',headers,body:JSON.stringify(body),credentials:'omit',redirect:'error',signal:controller.signal});if(!response.ok)throw Error('Provider HTTP '+response.status+'. Check your proxy, key and model access.');const data=await response.json();const answer=data.choices?.[0]?.message?.content;if(typeof answer!=='string'||!answer.trim())throw Error('The provider returned an empty reply.');if(script===currentScript&&!controller.signal.aborted)testMessages.push({kind:'assistant',label:context.character.name,text:answer.replace(/^\s*<think>[\s\S]*?<\/think>\s*/i,'')});}finally{clearTimeout(timeout);}
    }
  }catch(error){if(script===currentScript&&testRequest===controller)testMessages.push({kind:'error',label:'Proxy error',text:controller.signal.aborted?'Request stopped or timed out.':(/^Provider HTTP |^Connect |^Use |^Sign in |^Increase |^The /.test(error.message)?error.message:'Could not reach the model. Check your saved proxy settings and network.')});}
  finally{if(testRequest===controller){testRequest=null;testBusy=false;renderTestChatView();}}
}

function switchRightTab(tab) {
  const isTest = tab === 'test';
  tabCharacterBtn.classList.toggle('active', !isTest);
  tabTestBtn.classList.toggle('active', isTest);
  rightCharacterView.style.display = isTest ? 'none' : 'flex';
  rightTestView.style.display = isTest ? 'flex' : 'none';
}

tabCharacterBtn.addEventListener('click', () => switchRightTab('character'));
tabTestBtn.addEventListener('click', () => { if (!tabTestBtn.disabled) switchRightTab('test'); });

rightCharacterView.addEventListener('click', async e => {
  if (e.target.closest('#openAssignBtn')) { openAssignModal(); return; }
  if (e.target.closest('#jumpToTestBtn')) { switchRightTab('test'); return; }
  const rmBtn = e.target.closest('[data-unassign-char]');
  if (rmBtn && currentScript) {
    e.stopPropagation();
    const cid = rmBtn.dataset.unassignChar;
    const next=currentScript.characters.filter(c=>String(c.id)!==String(cid));
    if(!await saveAssignedCharactersToDb(next))return;
    currentScript.characters=next;
    persistLocal();
    renderSidebar();
    renderRightPanel();
    window.showToast('Character unassigned');
    return;
  }
  const card = e.target.closest('[data-pick-test-char]');
  if (card) {
    if(activeTestCharId!==card.dataset.pickTestChar){testRequest?.abort();testRequest=null;testBusy=false;testMessages=[];}
    activeTestCharId = card.dataset.pickTestChar;
    renderRightPanel();
  }
});

rightTestView.addEventListener('change',e=>{if(e.target.id==='testUseProxy')testUseProxy=e.target.checked;});
rightTestView.addEventListener('submit', e => {
  if (e.target.id !== 'testChatForm') return;
  e.preventDefault();
  const input = document.getElementById('testMsgInput');
  const txt = input.value.trim();
  if (!txt) return;
  input.value = '';
  runScriptSandbox(txt);
});

// Mobile tab switcher
document.getElementById('mobileTabs').addEventListener('click', e => {
  const btn = e.target.closest('[data-mob-tab]');
  if (!btn || btn.disabled) return;
  const view = btn.dataset.mobTab;
  ideLayout.dataset.mobileView = view;
  document.querySelectorAll('.mobile-tab-btn').forEach(b => b.classList.toggle('active', b === btn));
  if (view === 'character') switchRightTab('character');
  if (view === 'test') switchRightTab('test');
});

// ================= MODALS =================
function openModal(id) {
  document.getElementById(id).classList.add('open');
  document.body.classList.add('no-scroll');
}
function closeModal(id) {
  document.getElementById(id).classList.remove('open');
  document.body.classList.remove('no-scroll');
}
document.querySelectorAll('[data-close-modal]').forEach(btn => {
  btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
});
document.querySelectorAll('.modal-backdrop').forEach(bg => {
  bg.addEventListener('click', e => { if (e.target === bg) closeModal(bg.id); });
});

async function loadUserCharacters() {
  const collected = [];
  const seen = new Set();
  function addChar(c) {
    if (!c?.id || !c.name || /^вы$/i.test(c.name.trim())) return;
    const id = String(c.id || c.name);
    if (seen.has(id)) return;
    seen.add(id);
    collected.push({
      id,
      name: c.name,
      avatar: c.avatarUrl || c.imageUrl || c.avatar || c.image || '',
      personality: c.personality || '',
      scenario: c.scenario || ''
    });
  }

  try {
    const res = await fetch(API.endpoints.myCharacters(), { credentials: 'include', headers: API.headers });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : (data.characters || data.data || []);
      list.forEach(addChar);
    }
  } catch {}

  userCharacters = collected;
}

async function openAssignModal() {
  await loadUserCharacters();
  const mount = document.getElementById('assignModalList');
  const assignedIds = new Set((currentScript?.characters || []).map(c => String(c.id)));

  if (!userCharacters.length) {
    mount.innerHTML = `
      <div style="padding:20px; text-align:center; color:var(--sage); font-size:13.5px;">
        You don't have any characters created yet.<br/>
        <a href="create_character.html" class="btn btn-primary btn-sm" style="margin-top:12px;">Create Character</a>
      </div>
    `;
  } else {
    mount.innerHTML = userCharacters.map(ch => `
      <label class="assign-check-row">
        <input type="checkbox" value="${escapeHtml(ch.id)}" ${assignedIds.has(String(ch.id)) ? 'checked' : ''} />
        ${ch.avatar ? `<img class="assigned-av" src="${escapeHtml(ch.avatar)}" alt="" />` : `<span class="assigned-av">${escapeHtml(Array.from(ch.name)[0].toUpperCase())}</span>`}
        <span style="font-weight:650; color:#fff; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(ch.name)}</span>
      </label>
    `).join('');
  }
  openModal('assignModal');
}

async function saveAssignedCharactersToDb(chars) {
  const book=currentScript;
  if(!book||book.readOnly)return false;
  // A new local draft is saved privately; association never publishes it.
  if(!/^[a-f0-9-]{36}$/i.test(book.id)&&!await saveCurrentScript(null,true))return false;
  if(saving&&!await saving)return false;
  if(book!==currentScript)return false;
  if(!await RT.saveItem('script',book.id,{characterIds:chars.map(c=>c.id)},'assign')||book!==currentScript)return false;
  // Sync the visibility indicator from the server, not from stale local data.
  try{
    const res=await fetch(API.endpoints.scriptById(book.id),{credentials:'include',headers:API.headers});
    if(res.ok&&book===currentScript){
      const data=await res.json(),saved=data.script||data;
      if(typeof saved.isPublic==='boolean')book.isPublic=saved.isPublic;
      syncEditorVisibilityButtons();
    }
  }catch{}
  return book===currentScript;
}

document.getElementById('saveAssignedBtn').addEventListener('click', async () => {
  if (!currentScript) return;
  const checkedIds = [...document.querySelectorAll('#assignModalList input[type="checkbox"]:checked')].map(el => el.value);
  const next=userCharacters.filter(c=>checkedIds.includes(String(c.id)));
  if(!await saveAssignedCharactersToDb(next))return;
  currentScript.characters=next;
  if (currentScript.characters.length && !activeTestCharId) {
    activeTestCharId = String(currentScript.characters[0].id);
  }
  persistLocal();

  closeModal('assignModal');
  renderSidebar();
  renderRightPanel();
  window.showToast('Assigned characters updated');
});

document.getElementById('historyBtn').addEventListener('click', () => {
  const mount = document.getElementById('historyList');
  const versions = currentScript?.versions || [];
  if (!versions.length) {
    mount.innerHTML = `<div style="padding:18px; text-align:center; color:var(--sage); font-size:13.5px;">No saved snapshots yet. Click <strong>Save</strong> to record a version.</div>`;
  } else {
    mount.innerHTML = versions.map((v, idx) => `
      <div class="history-item">
        <div class="history-meta">
          <strong>Version ${versions.length - idx}</strong>
          <span>${escapeHtml(new Date(v.savedAt).toLocaleString())}</span>
        </div>
        <button type="button" class="btn btn-outline btn-sm" data-restore-ver="${idx}">Restore</button>
      </div>
    `).join('');
  }
  openModal('historyModal');
});

document.getElementById('historyList').addEventListener('click', e => {
  const btn = e.target.closest('[data-restore-ver]');
  if (!btn || !currentScript) return;
  const v = currentScript.versions[Number(btn.dataset.restoreVer)];
  if (!v) return;
  if (currentScript.type === 'advanced') {
    currentScript.code = v.code || '';
    codeEditor.value = currentScript.code;
    updateCodeGutterAndStats();
  } else {
    currentScript.entries = Array.isArray(v.entries) ? v.entries.map((x, i) => normalizeLorebookEntry(x, i)) : [];
    renderLorebookEditor();
  }
  setUnsaved(true);
  closeModal('historyModal');
  window.showToast('Restored version snapshot');
});

document.getElementById('scriptPageBtn').addEventListener('click', async () => {
  if (!currentScript || ((hasUnsaved||!currentScript.id.includes('-')) && !await saveCurrentScript())) return;
  persistLocal();
  window.location.href = `script.html?id=${encodeURIComponent(currentScript.id)}`;
});

configureBtn.addEventListener('click', async e => {
  if (!currentScript || !window.RosethornScriptConfigModal) return;
  e.preventDefault();
  if((hasUnsaved||!currentScript.id.includes('-'))&&!await saveCurrentScript())return;
  const book = currentScript;
  window.RosethornScriptConfigModal.open(book, async patch => {
    if (book.readOnly || currentScript !== book) return;
    if(!await RT.saveItem('script',book.id,patch)||currentScript!==book)return;
    Object.assign(currentScript, patch);
    persistLocal();
    selectScript(currentScript.id);
    window.showToast('Settings saved');
  });
});

// ================= PUBLISH / COPY / SIDEBAR ACTIONS =================
function syncEditorVisibilityButtons() {
  const unpubBtn = document.getElementById('unpublishBtn');
  const isPub = Boolean(currentScript?.isPublic);
  if (unpubBtn) unpubBtn.style.display = isPub ? 'inline-flex' : 'none';
}

async function saveCurrentScript(makePublic = null, automatic=false) {
  const book=currentScript;
  if(!book||book.readOnly)return false;
  clearTimeout(saveDelay);
  if(saving && !automatic){
    if(!await saving||currentScript!==book)return false;
    // A manual save must still be able to record a snapshot after an autosave.
  }
  const version=editRevision, draftId=book.id;
  const fresh=!/^[a-f0-9-]{36}$/i.test(book.id);
  const changes={entries:book.entries,code:book.code};
  if(fresh)Object.assign(changes,{title:book.title,type:book.type,themeColor:book.themeColor,depth:book.depth,isPublic:false});
  if(makePublic===false)changes.isPublic=false;
  // Refresh only an already-public shared version. The database ignores this flag for private books.
  if(!automatic&&makePublic!==false)changes.publishNow=true;
  // Manual Save records a distinct snapshot without changing access.
  const prior=book.versions[0];
  if(!automatic&&(!prior||prior.code!==book.code||JSON.stringify(prior.entries)!==JSON.stringify(book.entries))){
    changes.versions=[{savedAt:new Date().toISOString(),code:book.code,entries:book.entries.map(e=>({...e}))},...book.versions].slice(0,20);
  }
  const btn=document.getElementById('cloudSave');
  btn.textContent='Saving…';btn.disabled=true;
  const creating=fresh&&!creatingId;
  if(creating)creatingId=crypto.randomUUID();
  const task=RT.saveItem('script',fresh?creatingId:book.id,changes,creating?'create':'update');
  saving=task;
  let id;
  try{id=await task}finally{
    if(creating)creatingId=null;
    if(task===saving){saving=null;btn.disabled=false;btn.textContent='Save'}
  }
  if(!id)return false;
  book.id=id;
  if(fresh&&makePublic===null)book.isPublic=false;
  if(makePublic===false)book.isPublic=false;
  if(changes.versions)book.versions=changes.versions;
  book.updatedAt=new Date().toISOString();
  persistLocal();
  if(book===currentScript){
    if(fresh){const url=new URL(location.href);url.searchParams.set('id',id);window.history.replaceState({},'',url)}
    if(version===editRevision){pendingDrafts.delete(draftId);entryDraft(draftId).clear();setUnsaved(false);}
    else if(!saving){clearTimeout(saveDelay);saveDelay=setTimeout(()=>saveCurrentScript(null,true),600)}
    syncEditorVisibilityButtons();renderSidebar();
  }
  if(!automatic)window.showToast(makePublic===false?'Hidden (Private)':'Saved to your account');
  return true;
}
document.getElementById('cloudSave').onclick=()=>saveCurrentScript();
window.addEventListener('beforeunload',event=>{
  if(hasUnsaved){event.preventDefault();event.returnValue=''}
});

function openEditorHideConfirm() {
  if(!currentScript?.isPublic)return;
  const kind=currentScript.type==='advanced'?'Script':'Lorebook';
  document.getElementById('sePubConfirmTitle').textContent=`Hide ${kind} (Make Private)?`;
  document.getElementById('sePubConfirmText').textContent=`Make "${currentScript.title}" private? It will no longer be visible to other users.`;
  document.getElementById('sePubConfirmSubmit').textContent='Yes, Make Private';
  openModal('publishConfirmModal');
}
document.getElementById('unpublishBtn')?.addEventListener('click',openEditorHideConfirm);
document.getElementById('sePubConfirmSubmit').addEventListener('click',()=>{
  closeModal('publishConfirmModal');
  if(currentScript?.isPublic)saveCurrentScript(false);
});

document.getElementById('copyCodeBtn').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(codeEditor.value || '');
    window.showToast('Script copied to clipboard');
  } catch {
    window.showToast('Copy failed');
  }
});

document.getElementById('collapseSidebarBtn').addEventListener('click', () => {
  document.getElementById('scriptsSidebar').classList.toggle('collapsed');
});

sidebarList.addEventListener('click', async e => {
  const delBtn = e.target.closest('[data-del-sb]');
  if (delBtn) {
    e.stopPropagation();
    const id = delBtn.dataset.delSb;
    if(saving && !await saving)return;
    if(!scripts.some(x=>x.id===id))return;
    if(/^[a-f0-9-]{36}$/i.test(id)&&!await RT.saveItem('script',id,{},'delete'))return;
    pendingDrafts.delete(id);entryDraft(id).clear();
    scripts = scripts.filter(s=>s.id!==id);
    persistLocal();
    if(currentScript?.id===id){setUnsaved(false);if(!scripts.length)currentScript=null}
    window.showToast('Deleted');
    if (!currentScript || currentScript.id === id) {
      selectScript(scripts[0]?.id || null);
    } else {
      renderSidebar();
    }
    return;
  }
  const card = e.target.closest('[data-select-script]');
  if (card && (!hasUnsaved || await saveCurrentScript())) selectScript(card.dataset.selectScript);
});

// ================= RESIZABLE RIGHT PANE =================
const resizeHandle = document.getElementById('resizeHandle');
const rightPane = document.getElementById('rightPane');
let resizing = false;

resizeHandle.addEventListener('pointerdown', e => {
  resizing = true;
  resizeHandle.classList.add('dragging');
  resizeHandle.setPointerCapture(e.pointerId);
});
resizeHandle.addEventListener('pointermove', e => {
  if (!resizing) return;
  const newWidth = Math.min(560, Math.max(260, window.innerWidth - e.clientX));
  rightPane.style.width = `${newWidth}px`;
});
resizeHandle.addEventListener('pointerup', () => {
  resizing = false;
  resizeHandle.classList.remove('dragging');
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') ['assignModal', 'historyModal', 'overviewModal', 'publishConfirmModal'].forEach(closeModal);
});

// ================= INITIALIZE =================
async function initEditor() {
  try {
    const cached = JSON.parse(localStorage.getItem(SCRIPTS_KEY) || '[]');
    if (Array.isArray(cached)) scripts = cached.map((s, i) => normalizeScript(s, i));
  } catch {}

  try {
    const res = await fetch(API.endpoints.scripts(), { credentials: 'include', headers: API.headers });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : (data.scripts || data.data || []);
      if (Array.isArray(list)) {
        const localNew=scripts.filter(s=>s.id.startsWith('scr_'));
        scripts = [...list.map((s, i) => normalizeScript(s, i)),...localNew];
        persistLocal();
      }
    }
  } catch {}

  await Promise.all(scripts.map(async book=>{const restored=await entryDraft(book.id).read();if(restored){book.code=typeof restored.code==='string'?restored.code:book.code;book.entries=Array.isArray(restored.entries)?restored.entries.map((e,i)=>normalizeLorebookEntry(e,i)):book.entries;pendingDrafts.add(book.id)}}));
  const targetId = new URLSearchParams(window.location.search).get('id');
  if (scripts.length) {
    if(targetId&&!scripts.some(s=>s.id===targetId))window.showToast('Script unavailable. Showing your first script.');
    selectScript(targetId || scripts[0].id);
  } else {
    const starter = normalizeScript({
      title: 'New Lorebook',
      type: 'lorebook',
      themeColor: '#1F4D3C',
      entries: [{ title: '', keywords: '', content: '', active: true }]
    });
    scripts.push(starter);
    persistLocal();
    selectScript(starter.id);
  }
}

initEditor();
