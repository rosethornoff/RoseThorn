const API = window.ROSETHORN_API || {
  baseUrl: '/api',
  headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
  endpoints: {
    scripts: () => '/api/me/scripts',
    scriptById: id => `/api/me/scripts/${encodeURIComponent(id)}`
  }
};

const SCRIPTS_KEY = 'rosethorn_scripts_v1';

let scripts = [];
let searchQuery = '';
let sortMode = 'updated';
let typeFilter = 'all';

let editingScriptId = null;
let selectedTheme = 'purple';
let draftEntries = [];
let renamingId = null;
let deletingId = null;

const filterSearch = document.getElementById('filterSearch');
const headerSearch = document.getElementById('headerSearch');
const filterSort = document.getElementById('filterSort');
const scriptsMount = document.getElementById('scriptsMount');
const scriptsCountBadge = document.getElementById('scriptsCountBadge');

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

function formatRelativeDate(iso) {
  if (!iso) return 'Recently';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'Recently';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const NAMED_THEMES = {
  purple: '#C084FC', orange: '#FB923C', sunset: '#F472B6', midnight: '#818CF8',
  red: '#FB7185', candy: '#FF2F87', forest: '#39FF9E', sky: '#38BDF8'
};

function hexToRgbTuple(hex) {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
}

function buildCardThemeStyle(themeVal) {
  const resolved = NAMED_THEMES[themeVal] || themeVal || '#C084FC';
  const rgb = hexToRgbTuple(resolved);
  if (!rgb) return '';
  return `--accent:${resolved};--accent-soft:rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.18);--accent-border:rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.42);`;
}

function normalizeScript(raw, idx = 0) {
  const rawTheme = raw.themeColor || raw.theme || '#C084FC';
  return {
    publicId: raw.publicId,
    id: String(raw.id || ('scr_' + Date.now() + '_' + idx)),
    isPublic: Boolean(raw.isPublic ?? raw.is_public),
    allowCopyDownload: Boolean(raw.allowCopyDownload ?? raw.isCodePublic ?? raw.is_code_public),
    versions: raw.versions || [],
    title: raw.title || 'Untitled Script',
    type: raw.type === 'advanced' ? 'advanced' : 'lorebook',
    theme: rawTheme,
    themeColor: NAMED_THEMES[rawTheme] || rawTheme,
    thumbnailUrl: raw.thumbnailUrl || raw.thumbnail_url || '',
    depth: Number(raw.settings?.depth ?? raw.depth ?? 3),
    description: raw.description || '',
    aboutHtml: raw.aboutHtml || '',
    code: raw.code || '',
    entries: Array.isArray(raw.entries) ? raw.entries : [],
    messageCount: Number(raw.message_count ?? raw.messageCount ?? 0),
    characters: Array.isArray(raw.characters) ? raw.characters : [],
    updatedAt: raw.updated_at || raw.updatedAt || new Date().toISOString(),
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString()
  };
}

function persistLocal() {
  try { localStorage.setItem(SCRIPTS_KEY, JSON.stringify(scripts)); } catch {}
}

function updateTypeCounts() {
  document.getElementById('countTypeAll').textContent = scripts.length;
  document.getElementById('countTypeAdvanced').textContent = scripts.filter(s => s.type === 'advanced').length;
  document.getElementById('countTypeLorebook').textContent = scripts.filter(s => s.type === 'lorebook').length;
}

function getFilteredScripts() {
  const list = scripts.filter(s => {
    if (typeFilter !== 'all' && s.type !== typeFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const hay = `${s.title} ${s.description} ${s.type}`.toLowerCase();
      if (!Routes.matches([hay],q)) return false;
    }
    return true;
  });

  list.sort((a, b) => {
    if (sortMode === 'updated') return new Date(b.updatedAt) - new Date(a.updatedAt);
    if (sortMode === 'messages') return b.messageCount - a.messageCount;
    if (sortMode === 'newest') return new Date(b.createdAt) - new Date(a.createdAt);
    if (sortMode === 'oldest') return new Date(a.createdAt) - new Date(b.createdAt);
    if (sortMode === 'name_asc') return a.title.localeCompare(b.title);
    return 0;
  });

  return list;
}

function renderTypeIcon(type) {
  if (type === 'advanced') {
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.75 4.25C7.15 4.25 6.4 5 6.4 6.55V9.5C6.4 10.95 5.75 11.7 4.25 12C5.75 12.3 6.4 13.05 6.4 14.5V17.45C6.4 19 7.15 19.75 8.75 19.75"></path><path d="M15.25 4.25C16.85 4.25 17.6 5 17.6 6.55V9.5C17.6 10.95 18.25 11.7 19.75 12C18.25 12.3 17.6 13.05 17.6 14.5V17.45C17.6 19 16.85 19.75 15.25 19.75"></path><circle cx="12" cy="12" r="1.5" fill="currentColor"></circle></svg>`;
  }
  return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 7.2C10.1 5.75 7.55 5.1 4.25 5.25V17.9C7.55 17.75 10.1 18.4 12 19.85C13.9 18.4 16.45 17.75 19.75 17.9V5.25C16.45 5.1 13.9 5.75 12 7.2Z"></path><path d="M12 7.2V19.85"></path></svg>`;
}

function renderScripts() {
  updateTypeCounts();
  const visible = getFilteredScripts();
  scriptsCountBadge.textContent = `(${visible.length})`;

  if (!scripts.length) {
    scriptsMount.innerHTML = `
      <div class="empty-state">
        <h3>No scripts or lorebooks yet</h3>
        <p>Create your first Lorebook or Advanced Script to enrich your characters' worlds.</p>
        <a href="create_script.html" class="btn btn-primary" id="emptyNewScriptBtn">＋ Create New Script</a>
      </div>
    `;
    return;
  }

  if (!visible.length) {
    scriptsMount.innerHTML = `
      <div class="empty-state">
        <h3>No matching scripts</h3>
        <p>Try a different search term or switch the Type filter.</p>
      </div>
    `;
    return;
  }

  scriptsMount.innerHTML = `
    <div class="scripts-cards-grid">
      ${visible.map(s => {
        const typeLabel = s.type === 'advanced' ? 'Script' : 'Lorebook';
        const chars = s.characters || [];
        const charPopoverHtml = chars.length
          ? chars.map(ch => `
              <a class="char-popover-item" href="character.html?id=${encodeURIComponent(ch.id || '')}">
                ${ch.avatar ? `<img class="char-popover-av" src="${escapeHtml(ch.avatar)}" alt="" loading="lazy" />` : `<span class="char-popover-av">${escapeHtml((ch.name || 'C').charAt(0).toUpperCase())}</span>`}
                <span class="char-popover-name">${escapeHtml(ch.name || 'Character')}</span>
              </a>
            `).join('')
          : `<div style="padding:10px; font-size:12px; color:var(--sage); text-align:center;">No characters linked yet</div>`;

        const cardStyle = buildCardThemeStyle(s.themeColor || s.theme);
        const thumbHtml = s.thumbnailUrl
          ? `<img src="${escapeHtml(s.thumbnailUrl)}" alt="" style="width:44px;height:44px;border-radius:12px;object-fit:cover;flex-shrink:0;border:1px solid var(--accent-border);" loading="lazy" />`
          : '';
        return `
          <article class="script-card" style="${cardStyle}" data-open-script="${escapeHtml(s.id)}">
            <div class="card-top">
              ${thumbHtml}
              <div class="card-title-wrap">
                <h3 class="card-title">${escapeHtml(s.title)}</h3>
                <span class="type-badge">${renderTypeIcon(s.type)} ${typeLabel}</span>
              </div>
              <div class="card-actions">
                <a class="card-icon-btn" href="${Routes.url(s.type==='lorebook'?'lorebook':'script',s.id,s.title)}" title="Open Script Page" aria-label="Open Script Page" onclick="event.stopPropagation();">
                  <svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" width="14" height="14"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"></path><circle cx="12" cy="12" r="3"></circle></svg>
                </a>
                <button type="button" class="card-icon-btn" data-rename-script="${escapeHtml(s.id)}" title="Rename" aria-label="Rename script">
                  <svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" width="14" height="14"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
                </button>
                <button type="button" class="card-icon-btn danger" data-delete-script="${escapeHtml(s.id)}" title="Delete" aria-label="Delete script">
                  <svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" width="14" height="14"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>
                </button>
              </div>
            </div>
            ${s.description ? `<p class="card-desc">${escapeHtml(s.description)}</p>` : ''}
            <div class="card-meta">
              <div class="meta-left">
                <span>${escapeHtml(formatRelativeDate(s.updatedAt))}</span>
                <span aria-hidden="true">·</span>
                <span>${s.messageCount.toLocaleString()} messages</span>
                ${s.type === 'lorebook' ? `<span aria-hidden="true">·</span><span>${s.entries.length} entries</span>` : ''}
              </div>
              <div class="char-count-wrap">
                <button type="button" class="char-count-btn" data-toggle-chars="${escapeHtml(s.id)}" aria-expanded="false" title="${chars.length} linked character(s)">
                  <svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" width="13" height="13"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                  <span>${chars.length}</span>
                </button>
                <div class="char-popover" id="charPopover_${escapeHtml(s.id)}">${charPopoverHtml}</div>
              </div>
            </div>
          </article>
        `;
      }).join('')}
    </div>
  `;
}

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

function renderEntriesEditor() {
  const mount = document.getElementById('entriesList');
  if (!draftEntries.length) {
    mount.innerHTML = `<div style="padding:14px; border-radius:12px; border:1px dashed var(--line); color:var(--sage); font-size:13px; text-align:center;">No lorebook entries yet. Click "+ Add Entry" to add one.</div>`;
    return;
  }
  mount.innerHTML = draftEntries.map((ent, idx) => `
    <div class="entry-box" data-entry-idx="${idx}">
      <div class="entry-box-top">
        <input type="text" class="modal-input" data-entry-field="title" value="${escapeHtml(ent.title || '')}" placeholder="Entry title (e.g. Mountain Resort)" style="height:38px;" />
        <button type="button" class="card-icon-btn danger" data-remove-entry="${idx}" title="Remove entry" aria-label="Remove entry">×</button>
      </div>
      <input type="text" class="modal-input" data-entry-field="keywords" value="${escapeHtml(ent.keywords || '')}" placeholder="Keywords (comma separated: resort, cottage, ski)" style="height:36px; font-size:13px;" />
      <textarea class="modal-textarea" data-entry-field="content" placeholder="Lore content injected when keywords appear in chat..." style="min-height:74px;">${escapeHtml(ent.content || '')}</textarea>
    </div>
  `).join('');
}

function syncScriptTypeSections() {
  const t = document.getElementById('scriptTypeSelect').value;
  document.getElementById('lorebookEntriesSection').style.display = t === 'lorebook' ? 'flex' : 'none';
  document.getElementById('advancedCodeSection').style.display = t === 'advanced' ? 'flex' : 'none';
}

function setSelectedTheme(theme) {
  selectedTheme = theme || 'purple';
  document.querySelectorAll('#themeSwatches .swatch-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.theme === selectedTheme);
  });
}

function openScriptModal(script = null) {
  editingScriptId = script ? script.id : null;
  document.getElementById('scriptModalTitle').textContent = script ? 'Edit Script' : 'New Script';
  document.getElementById('scriptTitleInput').value = script ? script.title : '';
  document.getElementById('scriptTypeSelect').value = script ? script.type : 'lorebook';
  document.getElementById('scriptDescInput').value = script ? script.aboutHtml || script.description : '';
  document.getElementById('scriptCodeInput').value = script ? script.code : '';
  setSelectedTheme(script ? script.theme : 'purple');
  draftEntries = script ? script.entries.map(e => ({ ...e })) : [{ title: '', keywords: '', content: '' }];
  syncScriptTypeSections();
  renderEntriesEditor();
  openModal('scriptModal');
  setTimeout(() => document.getElementById('scriptTitleInput').focus(), 40);
}

    document.getElementById('openDocsBtn').addEventListener('click', () => openModal('docsModal'));
document.getElementById('scriptTypeSelect').addEventListener('change', syncScriptTypeSections);

document.getElementById('themeSwatches').addEventListener('click', e => {
  const btn = e.target.closest('[data-theme]');
  if (btn) setSelectedTheme(btn.dataset.theme);
});

document.getElementById('addEntryBtn').addEventListener('click', () => {
  draftEntries.push({ title: '', keywords: '', content: '' });
  renderEntriesEditor();
});

document.getElementById('entriesList').addEventListener('input', e => {
  const box = e.target.closest('[data-entry-idx]');
  if (!box) return;
  const idx = Number(box.dataset.entryIdx);
  const field = e.target.dataset.entryField;
  if (draftEntries[idx] && field) draftEntries[idx][field] = e.target.value;
});

document.getElementById('entriesList').addEventListener('click', e => {
  const btn = e.target.closest('[data-remove-entry]');
  if (!btn) return;
  draftEntries.splice(Number(btn.dataset.removeEntry), 1);
  renderEntriesEditor();
});

document.getElementById('scriptForm').addEventListener('submit', async e => {
  e.preventDefault();
  const title = document.getElementById('scriptTitleInput').value.trim();
  if (!title) return;

  const type = document.getElementById('scriptTypeSelect').value;
  const payload = {
    title,
    type,
    theme: selectedTheme,
    ...window.RTDescription(document.getElementById('scriptDescInput')),
    code: type === 'advanced' ? document.getElementById('scriptCodeInput').value : '',
    entries: type === 'lorebook' ? draftEntries.filter(x => x.title.trim() || x.content.trim()) : [],
    updatedAt: new Date().toISOString()
  };

  if (editingScriptId) {
    const idx = scripts.findIndex(s => s.id === editingScriptId);
    if (idx !== -1) scripts[idx] = { ...scripts[idx], ...payload };
    try {
      await fetch(API.endpoints.scriptById(editingScriptId), {
        method: 'PATCH', credentials: 'include', headers: API.headers, body: JSON.stringify(payload)
      });
    } catch {}
    window.showToast('Script updated');
  } else {
    let created = normalizeScript(payload);
    try {
      const res = await fetch(API.endpoints.scripts(), {
        method: 'POST', credentials: 'include', headers: API.headers, body: JSON.stringify(payload)
      });
      if (res.ok) {
        const data = await res.json();
        created = normalizeScript(data.script || data);
      }
    } catch {}
    scripts.unshift(created);
    window.showToast('Script created');
  }

  persistLocal();
  closeModal('scriptModal');
  renderScripts();
});

// Card interactions
scriptsMount.addEventListener('click', e => {
  const charBtn = e.target.closest('[data-toggle-chars]');
  if (charBtn) {
    e.stopPropagation();
    const pop = document.getElementById(`charPopover_${charBtn.dataset.toggleChars}`);
    const wasOpen = pop.classList.contains('open');
    document.querySelectorAll('.char-popover.open').forEach(p => p.classList.remove('open'));
    if (!wasOpen) pop.classList.add('open');
    return;
  }
  if (e.target.closest('.char-popover')) {
    e.stopPropagation();
    return;
  }

  const renBtn = e.target.closest('[data-rename-script]');
  if (renBtn) {
    e.stopPropagation();
    const s = scripts.find(x => x.id === renBtn.dataset.renameScript);
    if (!s) return;
    renamingId = s.id;
    document.getElementById('renameInput').value = s.title;
    openModal('renameModal');
    setTimeout(() => document.getElementById('renameInput').focus(), 40);
    return;
  }

  const delBtn = e.target.closest('[data-delete-script]');
  if (delBtn) {
    e.stopPropagation();
    const s = scripts.find(x => x.id === delBtn.dataset.deleteScript);
    if (!s) return;
    deletingId = s.id;
    document.getElementById('confirmModalTitle').textContent = `Delete "${s.title}"?`;
    document.getElementById('confirmModalText').textContent = 'This script will be permanently deleted and unlinked from any characters.';
    openModal('confirmModal');
    return;
  }

  const card = e.target.closest('[data-open-script]');
  if (card) {
    window.location.href = `script_editor.html?id=${encodeURIComponent(card.dataset.openScript)}`;
  }
});

document.getElementById('renameForm').addEventListener('submit', async e => {
  e.preventDefault();
  const title = document.getElementById('renameInput').value.trim();
  if (!title || !renamingId) return;
  const target = scripts.find(s => s.id === renamingId);
  if (target) {
    target.title = title;
    target.updatedAt = new Date().toISOString();
  }
  persistLocal();
  closeModal('renameModal');
  renderScripts();
  window.showToast('Script renamed');
  try {
    await fetch(API.endpoints.scriptById(renamingId), {
      method: 'PATCH', credentials: 'include', headers: API.headers, body: JSON.stringify({ title })
    });
  } catch {}
});

document.getElementById('confirmDeleteBtn').addEventListener('click', async () => {
  if (!deletingId) return;
  const id = deletingId;
  deletingId = null;
  closeModal('confirmModal');
  const removing = scripts.find(s=>s.id===id);
    if (removing?.publicId) {
      try { await RT.removeBook(removing); }
      catch { window.showToast('Could not remove the published copy. Please retry.'); return; }
    }
    scripts = scripts.filter(s => s.id !== id);
  persistLocal();
  renderScripts();
  window.showToast('Script deleted');
  try {
    await fetch(API.endpoints.scriptById(id), { method: 'DELETE', credentials: 'include', headers: API.headers });
  } catch {}
});

// Filters
function syncSearch(val) {
  searchQuery = val.trim();
  if (filterSearch.value !== val) filterSearch.value = val;
  if (headerSearch.value !== val) headerSearch.value = val;
  renderScripts();
}
filterSearch.addEventListener('input', e => syncSearch(e.target.value));
headerSearch.addEventListener('input', e => syncSearch(e.target.value));
filterSort.addEventListener('change', e => {
  sortMode = e.target.value;
  renderScripts();
});

document.getElementById('typeFilterGroup').addEventListener('change', e => {
  if (e.target.name !== 'scriptTypeFilter') return;
  typeFilter = e.target.value;
  document.querySelectorAll('#typeFilterGroup .radio-option').forEach(lbl => {
    lbl.classList.toggle('checked', lbl.querySelector('input').checked);
  });
  renderScripts();
});

document.addEventListener('click', e => {
  if (!e.target.closest('.char-count-wrap')) {
    document.querySelectorAll('.char-popover.open').forEach(p => p.classList.remove('open'));
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    ['scriptModal', 'renameModal', 'confirmModal', 'docsModal'].forEach(closeModal);
    document.querySelectorAll('.char-popover.open').forEach(p => p.classList.remove('open'));
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    filterSearch.focus();
  }
});

async function loadScriptsData() {
  scriptsMount.innerHTML = `<div class="scripts-cards-grid"><div class="skeleton-card"></div><div class="skeleton-card"></div></div>`;

  try {
    const cached = JSON.parse(localStorage.getItem(SCRIPTS_KEY) || '[]');
    if (Array.isArray(cached)) scripts = cached.map((s, i) => normalizeScript(s, i));
  } catch {}

  try {
    const res = await fetch(API.endpoints.scripts(), { credentials: 'include', headers: API.headers });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : (data.scripts || data.data || []);
      scripts = list.map((s, i) => normalizeScript(s, i));
      persistLocal();
    }
  } catch {}

  renderScripts();
}

loadScriptsData();
