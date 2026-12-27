const API = window.ROSETHORN_API || {
  baseUrl: '/api',
  headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
  endpoints: {
    personas: () => '/api/me/personas',
    personaById: id => `/api/me/personas/${encodeURIComponent(id)}`,
    personaDefault: id => `/api/me/personas/${encodeURIComponent(id)}/default`,
    personaGroups: () => '/api/me/persona-groups',
    personaGroupById: id => `/api/me/persona-groups/${encodeURIComponent(id)}`
  }
};

const PERSONAS_KEY = ('rosethorn_personas_v1:' + window.RT.owner());
const GROUPS_KEY = ('rosethorn_persona_groups_v1:' + window.RT.owner());

let personas = [];
let groups = [];
let activeGroupId = 'all';
let searchQuery = '';
let sortMode = 'default';
let expandedIds = new Set();

let editingPersonaId = null;
let draftAvatarData = '';
let editingGroupId = null;
let pendingDelete = null;

const filterSearch = document.getElementById('filterSearch');
const headerSearch = document.getElementById('headerSearch');
const filterSort = document.getElementById('filterSort');
const groupTabsBar = document.getElementById('groupTabsBar');
const personasListMount = document.getElementById('personasListMount');
const totalPersonasBadge = document.getElementById('totalPersonasBadge');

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

function estimateTokens(text) {
  const s = String(text || '').trim();
  return s ? Math.max(1, Math.round(s.length / 4)) : 0;
}

function normalizePersona(raw, idx = 0) {
  return {
    id: String(raw.id || ('persona_' + Date.now() + '_' + idx)),
    name: raw.name || 'Unnamed Persona',
    appearance: raw.appearance || raw.description || raw.desc || '',
    avatar: raw.avatar || raw.avatarUrl || raw.avatar_url || '',
    pronouns: raw.pronouns || '',
    groupId: raw.groupId ? String(raw.groupId) : (raw.group_id ? String(raw.group_id) : null),
    isDefault: Boolean(raw.isDefault ?? raw.is_default),
    order: Number(raw.order ?? idx),
    createdAt: raw.createdAt || raw.created_at || new Date().toISOString()
  };
}

function persistLocal() {
  try {
    localStorage.setItem(PERSONAS_KEY, JSON.stringify(personas));
    localStorage.setItem(GROUPS_KEY, JSON.stringify(groups));
  } catch {}
}

function getGroupName(groupId) {
  const g = groups.find(item => String(item.id) === String(groupId));
  return g ? g.name : '';
}

function updateSidebarStats() {
  document.getElementById('statTotalPersonas').textContent = personas.length;
  document.getElementById('statTotalGroups').textContent = groups.length;
  const def = personas.find(p => p.isDefault);
  document.getElementById('statDefaultName').textContent = def ? def.name : '—';
}

function renderGroupTabs() {
  let html = `
    <button type="button" role="tab" aria-selected="${activeGroupId === 'all'}" class="group-tab${activeGroupId === 'all' ? ' active' : ''}" data-select-group="all">
      <span>All</span>
      <span class="group-tab-count">${personas.length}</span>
    </button>
  `;

  groups.forEach(g => {
    const count = personas.filter(p => String(p.groupId) === String(g.id)).length;
    const isActive = String(activeGroupId) === String(g.id);
    html += `
      <div class="group-tab${isActive ? ' active' : ''}" role="tab" aria-selected="${isActive}" data-select-group="${escapeHtml(g.id)}" style="cursor:pointer;">
        <span>${escapeHtml(g.name)}</span>
        <span class="group-tab-count">${count}</span>
        <span class="group-tab-actions">
          <button type="button" class="group-tab-mini" data-rename-group="${escapeHtml(g.id)}" title="Rename group" aria-label="Rename group">✎</button>
          <button type="button" class="group-tab-mini danger" data-delete-group="${escapeHtml(g.id)}" title="Delete group" aria-label="Delete group">×</button>
        </span>
      </div>
    `;
  });

  html += `
    <button type="button" class="group-tab-add" id="addGroupTabBtn" title="Create group">
      <svg stroke="currentColor" fill="none" stroke-width="2.2" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
      <span>New Group</span>
    </button>
  `;

  groupTabsBar.innerHTML = html;
}

function getFilteredPersonas() {
  let list = personas.filter(p => {
    if (activeGroupId !== 'all' && String(p.groupId) !== String(activeGroupId)) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const hay = `${p.name} ${p.appearance} ${p.pronouns} ${getGroupName(p.groupId)}`.toLowerCase();
      if (!Routes.matches([hay],q)) return false;
    }
    return true;
  });

  list.sort((a, b) => {
    if (sortMode === 'default') {
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      return (a.order ?? 0) - (b.order ?? 0);
    }
    if (sortMode === 'newest') return new Date(b.createdAt) - new Date(a.createdAt);
    if (sortMode === 'oldest') return new Date(a.createdAt) - new Date(b.createdAt);
    if (sortMode === 'name_asc') return a.name.localeCompare(b.name);
    if (sortMode === 'name_desc') return b.name.localeCompare(a.name);
    return 0;
  });

  return list;
}

function renderPersonas() {
  updateSidebarStats();
  renderGroupTabs();

  const visible = getFilteredPersonas();
  totalPersonasBadge.textContent = `(${visible.length})`;

  if (!personas.length) {
    personasListMount.innerHTML = `
      <div class="empty-state">
        <h3>No personas yet</h3>
        <p>Create your first persona so characters know who you are in chats.</p>
        <button type="button" class="btn btn-primary" id="emptyNewPersonaBtn">＋ Create Your First Persona</button>
      </div>
    `;
    document.getElementById('emptyNewPersonaBtn').addEventListener('click', () => openPersonaModal());
    return;
  }

  if (!visible.length) {
    personasListMount.innerHTML = `
      <div class="empty-state">
        <h3>No matching personas</h3>
        <p>Try clearing your search or switching to another group.</p>
      </div>
    `;
    return;
  }

  personasListMount.innerHTML = `
    <div class="persona-list">
      ${visible.map(p => {
        const isOpen = expandedIds.has(p.id);
        const gName = p.groupId ? getGroupName(p.groupId) : '';
        const tokens = estimateTokens(p.appearance);
        const avatarInner = p.avatar
          ? `<img src="${escapeHtml(p.avatar)}" alt="${escapeHtml(p.name)}" loading="lazy" />`
          : escapeHtml((p.name || 'P').charAt(0).toUpperCase());

        return `
          <article class="persona-card${p.isDefault ? ' is-default' : ''}${isOpen ? ' open' : ''}" data-persona-id="${escapeHtml(p.id)}">
            <button type="button" class="persona-row-trigger" aria-expanded="${isOpen}" data-toggle-persona="${escapeHtml(p.id)}">
              <span class="row-chevron" aria-hidden="true">
                <svg stroke="currentColor" fill="none" stroke-width="2.4" viewBox="0 0 24 24" width="18" height="18"><path d="M9 6l6 6l-6 6"></path></svg>
              </span>
              <span class="persona-avatar">${avatarInner}</span>
              <span class="persona-identity">
                <span class="persona-name-row">
                  <span class="persona-name">${escapeHtml(p.name)}</span>
                  ${p.pronouns ? `<span class="pronoun-chip">${escapeHtml(p.pronouns)}</span>` : ''}
                  ${gName ? `<span class="group-chip">${escapeHtml(gName)}</span>` : ''}
                </span>
                <span class="persona-preview">${escapeHtml(p.appearance || 'No description added yet.')}</span>
              </span>
              <span class="persona-trailing">
                ${p.isDefault ? `<span class="default-badge">★ Default</span>` : ''}
              </span>
            </button>
            <div class="persona-details">
              <div class="persona-full-desc">${escapeHtml(p.appearance || 'No appearance or personality description yet. Click Edit to add details.')}</div>
              <div class="persona-details-footer">
                <span class="persona-meta-note">~${tokens} tokens · ${p.appearance.length} chars</span>
                <div class="persona-actions">
                  <button type="button" class="btn btn-outline btn-sm" data-edit-persona="${escapeHtml(p.id)}">✎ Edit</button>
                  ${!p.isDefault ? `<button type="button" class="btn btn-mint btn-sm" data-set-default="${escapeHtml(p.id)}">★ Set as Default</button>` : ''}
                  <button type="button" class="btn btn-outline btn-sm" data-duplicate-persona="${escapeHtml(p.id)}" style="display:inline-flex;align-items:center;justify-content:center;gap:5px"><svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true" style="display:block;flex:none;pointer-events:none"><path d="M8 8H7.2C6.0799 8 5.51984 8 5.09202 8.21799C4.71569 8.40973 4.40973 8.71569 4.21799 9.09202C4 9.51984 4 10.0799 4 11.2V16.8C4 17.9201 4 18.4802 4.21799 18.908C4.40973 19.2843 4.71569 19.5903 5.09202 19.782C5.51984 20 6.0799 20 7.2 20H12.8C13.9201 20 14.4802 20 14.908 19.782C15.2843 19.5903 15.5903 19.2843 15.782 18.908C16 18.4802 16 17.9201 16 16.8V16M11.2 16H16.8C17.9201 16 18.4802 16 18.908 15.782C19.2843 15.5903 19.5903 15.2843 19.782 14.908C20 14.4802 20 13.9201 20 12.8V7.2C20 6.0799 20 5.51984 19.782 5.09202C19.5903 4.71569 19.2843 4.40973 18.908 4.21799C18.4802 4 17.9201 4 16.8 4H11.2C10.0799 4 9.51984 4 9.09202 4.21799C8.71569 4.40973 8.40973 4.71569 8.21799 5.09202C8 5.51984 8 6.07989 8 7.2V12.8C8 13.9201 8 14.4802 8.21799 14.908C8.40973 15.2843 8.71569 15.5903 9.09202 15.782C9.51984 16 10.0799 16 11.2 16Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>Duplicate</button>
                  <button type="button" class="btn btn-danger btn-sm" data-delete-persona="${escapeHtml(p.id)}">🗑 Delete</button>
                </div>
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

function updateModalAvatarPreview(src, fallbackName) {
  const box = document.getElementById('modalAvatarPreview');
  const removeBtn = document.getElementById('removePersonaAvatarBtn');
  if (src) {
    box.innerHTML = `<img src="${escapeHtml(src)}" alt="Avatar preview" />`;
    removeBtn.style.display = 'inline-flex';
  } else {
    box.textContent = (fallbackName || 'P').charAt(0).toUpperCase();
    removeBtn.style.display = 'none';
  }
}

function updateModalTokenCounter() {
  const val = document.getElementById('personaDescInput').value;
  document.getElementById('personaTokenCount').textContent = `${val.length} chars · ~${estimateTokens(val)} tokens`;
}

function syncPronounPresetHighlights() {
  const cur = document.getElementById('personaPronounsInput').value.trim().toLowerCase();
  document.querySelectorAll('#pronounPresets .preset-pill').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.pronoun === cur);
  });
}

function openPersonaModal(persona = null) {
  editingPersonaId = persona ? persona.id : null;
  document.getElementById('personaModalTitle').textContent = persona ? 'Edit Persona' : 'New Persona';
  document.getElementById('personaNameInput').value = persona ? persona.name : '';
  document.getElementById('personaPronounsInput').value = persona ? persona.pronouns : '';
  document.getElementById('personaDescInput').value = persona ? persona.appearance : '';
  document.getElementById('personaDefaultCheck').checked = persona ? persona.isDefault : personas.length === 0;
  document.getElementById('personaAvatarFile').value = '';

  draftAvatarData = persona ? (persona.avatar || '') : '';
  document.getElementById('personaAvatarUrl').value = draftAvatarData.startsWith('http') ? draftAvatarData : '';
  updateModalAvatarPreview(draftAvatarData, persona ? persona.name : 'P');

  const groupSel = document.getElementById('personaGroupSelect');
  const selectedGroup = persona ? (persona.groupId || '') : (activeGroupId !== 'all' ? activeGroupId : '');
  groupSel.innerHTML = `<option value="">No group</option>` +
    groups.map(g => `<option value="${escapeHtml(g.id)}" ${String(selectedGroup) === String(g.id) ? 'selected' : ''}>${escapeHtml(g.name)}</option>`).join('');

  updateModalTokenCounter();
  syncPronounPresetHighlights();
  openModal('personaModal');
  setTimeout(() => document.getElementById('personaNameInput').focus(), 40);
}

document.getElementById('newPersonaBtn').addEventListener('click', () => openPersonaModal());

document.getElementById('personaAvatarFile').addEventListener('change', e => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) {
    window.showToast('Choose an image under 5 MB');
    e.target.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    draftAvatarData = String(reader.result || '');
    document.getElementById('personaAvatarUrl').value = '';
    updateModalAvatarPreview(draftAvatarData, document.getElementById('personaNameInput').value);
  };
  reader.readAsDataURL(file);
});

document.getElementById('personaAvatarUrl').addEventListener('input', e => {
  draftAvatarData = e.target.value.trim();
  updateModalAvatarPreview(draftAvatarData, document.getElementById('personaNameInput').value);
});

document.getElementById('removePersonaAvatarBtn').addEventListener('click', () => {
  draftAvatarData = '';
  document.getElementById('personaAvatarFile').value = '';
  document.getElementById('personaAvatarUrl').value = '';
  updateModalAvatarPreview('', document.getElementById('personaNameInput').value);
});

document.getElementById('personaNameInput').addEventListener('input', e => {
  if (!draftAvatarData) updateModalAvatarPreview('', e.target.value);
});

document.getElementById('personaDescInput').addEventListener('input', updateModalTokenCounter);
document.getElementById('personaPronounsInput').addEventListener('input', syncPronounPresetHighlights);

document.getElementById('pronounPresets').addEventListener('click', e => {
  const btn = e.target.closest('[data-pronoun]');
  if (!btn) return;
  document.getElementById('personaPronounsInput').value = btn.dataset.pronoun;
  syncPronounPresetHighlights();
});

document.getElementById('personaForm').addEventListener('submit', async e => {
  e.preventDefault();
  const name = document.getElementById('personaNameInput').value.trim();
  if (!name) return;

  const payload = {
    name,
    appearance: document.getElementById('personaDescInput').value.trim(),
    pronouns: document.getElementById('personaPronounsInput').value.trim(),
    avatar: draftAvatarData,
    groupId: document.getElementById('personaGroupSelect').value || null,
    isDefault: document.getElementById('personaDefaultCheck').checked
  };

  const editing=editingPersonaId;
  payload.order=personas.length;
  payload.isDefault=payload.isDefault||!personas.some(x=>x.isDefault&&x.id!==editing);
  const sourceForm=e.currentTarget;
  if(sourceForm.dataset.syncing)return;
  sourceForm.dataset.syncing='1';
  const saved=await RT.saveItem('persona',editing,payload);
  delete sourceForm.dataset.syncing;
  if(!saved)return;
  if(payload.isDefault)personas.forEach(p=>p.isDefault=false);
  if(editing){
    const row=personas.find(p=>p.id===editing);
    if(row)Object.assign(row,{...payload,order:row.order});
  }else{
    personas.push(normalizePersona({...payload,id:saved}));
    expandedIds.add(saved);
  }
  window.showToast(editing?'Persona updated':'Persona created');

  persistLocal();
  closeModal('personaModal');
  renderPersonas();
});

// Group Tabs interactions
groupTabsBar.addEventListener('click', e => {
  if (e.target.closest('#addGroupTabBtn')) {
    editingGroupId = null;
    document.getElementById('groupModalTitle').textContent = 'New Group';
    document.getElementById('groupNameInput').value = '';
    openModal('groupModal');
    setTimeout(() => document.getElementById('groupNameInput').focus(), 40);
    return;
  }

  const renameBtn = e.target.closest('[data-rename-group]');
  if (renameBtn) {
    e.stopPropagation();
    const g = groups.find(x => String(x.id) === renameBtn.dataset.renameGroup);
    if (!g) return;
    editingGroupId = g.id;
    document.getElementById('groupModalTitle').textContent = 'Rename Group';
    document.getElementById('groupNameInput').value = g.name;
    openModal('groupModal');
    setTimeout(() => document.getElementById('groupNameInput').focus(), 40);
    return;
  }

  const delBtn = e.target.closest('[data-delete-group]');
  if (delBtn) {
    e.stopPropagation();
    const g = groups.find(x => String(x.id) === delBtn.dataset.deleteGroup);
    if (!g) return;
    pendingDelete = { type: 'group', id: g.id };
    document.getElementById('confirmModalTitle').textContent = `Delete "${g.name}"?`;
    document.getElementById('confirmModalText').textContent = 'Personas in this group will not be deleted — they will stay in All.';
    openModal('confirmModal');
    return;
  }

  const tab = e.target.closest('[data-select-group]');
  if (tab) {
    activeGroupId = tab.dataset.selectGroup;
    renderPersonas();
  }
});

document.getElementById('groupForm').addEventListener('submit', async e => {
  e.preventDefault();
  const name = document.getElementById('groupNameInput').value.trim();
  if (!name) return;

  const editing=editingGroupId;
  const sourceForm=e.currentTarget;
  if(sourceForm.dataset.syncing)return;
  sourceForm.dataset.syncing='1';
  const saved=await RT.saveItem('group',editing,{name});
  delete sourceForm.dataset.syncing;
  if(!saved)return;
  if(editing){
    const group=groups.find(g=>g.id===saved);
    if(group)group.name=name;
  }else{groups.push({id:saved,name});activeGroupId=saved}
  window.showToast(editing?'Group renamed':'Group created');
  persistLocal();
  closeModal('groupModal');
  renderPersonas();
});

// Persona list actions
personasListMount.addEventListener('click', async e => {
  const toggleBtn = e.target.closest('[data-toggle-persona]');
  if (toggleBtn) {
    const id = toggleBtn.dataset.togglePersona;
    if (expandedIds.has(id)) expandedIds.delete(id);
    else expandedIds.add(id);
    renderPersonas();
    return;
  }

  const editBtn = e.target.closest('[data-edit-persona]');
  if (editBtn) {
    const p = personas.find(x => x.id === editBtn.dataset.editPersona);
    if (p) openPersonaModal(p);
    return;
  }

  const defBtn = e.target.closest('[data-set-default]');
  if (defBtn) {
    const id = defBtn.dataset.setDefault;
    if(!await RT.saveItem('persona',id,{},'default'))return;
    personas.forEach(p => { p.isDefault = p.id === id; });
    persistLocal();
    renderPersonas();
    window.showToast('Default persona updated');

    return;
  }

  const dupBtn = e.target.closest('[data-duplicate-persona]');
  if (dupBtn) {
    const src = personas.find(x => x.id === dupBtn.dataset.duplicatePersona);
    if (!src) return;
    const copyPayload = {
      name: `${src.name} (Copy)`,
      appearance: src.appearance,
      pronouns: src.pronouns,
      avatar: src.avatar,
      groupId: src.groupId,
      isDefault: false
    };
    const saved=await RT.saveItem('persona',null,{...copyPayload,order:personas.length});
    if(!saved)return;
    const created=normalizePersona({...copyPayload,id:saved,order:personas.length});
    personas.push(created);
    expandedIds.add(created.id);
    persistLocal();
    renderPersonas();
    window.showToast('Persona duplicated');
    return;
  }

  const delBtn = e.target.closest('[data-delete-persona]');
  if (delBtn) {
    const p = personas.find(x => x.id === delBtn.dataset.deletePersona);
    if (!p) return;
    pendingDelete = { type: 'persona', id: p.id };
    document.getElementById('confirmModalTitle').textContent = `Delete "${p.name}"?`;
    document.getElementById('confirmModalText').textContent = 'This persona will be permanently removed from your account.';
    openModal('confirmModal');
  }
});

document.getElementById('confirmDeleteBtn').addEventListener('click', async () => {
  if (!pendingDelete) return;
  const task = pendingDelete;
  pendingDelete = null;
  closeModal('confirmModal');

  if(!await RT.saveItem(task.type,task.id,{},'delete'))return;
  if (task.type === 'persona') {
    personas = personas.filter(p => p.id !== task.id);
    if (personas.length && !personas.some(p => p.isDefault)) personas[0].isDefault = true;
    persistLocal();
    renderPersonas();
    window.showToast('Persona deleted');

  } else if (task.type === 'group') {
    groups = groups.filter(g => String(g.id) !== String(task.id));
    personas.forEach(p => { if (String(p.groupId) === String(task.id)) p.groupId = null; });
    if (String(activeGroupId) === String(task.id)) activeGroupId = 'all';
    persistLocal();
    renderPersonas();
    window.showToast('Group deleted');

  }
});

function syncSearch(val) {
  searchQuery = val.trim();
  if (filterSearch.value !== val) filterSearch.value = val;
  if (headerSearch.value !== val) headerSearch.value = val;
  renderPersonas();
}
filterSearch.addEventListener('input', e => syncSearch(e.target.value));
headerSearch.addEventListener('input', e => syncSearch(e.target.value));
filterSort.addEventListener('change', e => {
  sortMode = e.target.value;
  renderPersonas();
});

document.getElementById('resetFiltersBtn').addEventListener('click', () => {
  searchQuery = '';
  filterSearch.value = '';
  headerSearch.value = '';
  sortMode = 'default';
  filterSort.value = 'default';
  activeGroupId = 'all';
  renderPersonas();
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    ['personaModal', 'groupModal', 'confirmModal'].forEach(closeModal);
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    filterSearch.focus();
  }
});

async function loadPersonasData() {
  personasListMount.innerHTML = '<div class="skeleton-row"></div><div class="skeleton-row"></div>';

  try {
    const cachedP = JSON.parse(localStorage.getItem(PERSONAS_KEY) || '[]');
    const cachedG = JSON.parse(localStorage.getItem(GROUPS_KEY) || '[]');
    if (Array.isArray(cachedP)) personas = cachedP.map((p, i) => normalizePersona(p, i));
    if (Array.isArray(cachedG)) groups = cachedG.map(g => ({ id: String(g.id), name: g.name || 'Group' }));
  } catch {}

  try {
    const [pRes, gRes] = await Promise.allSettled([
      fetch(API.endpoints.personas(), { credentials: 'include', headers: API.headers }),
      fetch(API.endpoints.personaGroups(), { credentials: 'include', headers: API.headers })
    ]);

    if (pRes.status === 'fulfilled' && pRes.value.ok) {
      const data = await pRes.value.json();
      const list = Array.isArray(data) ? data : (data.personas || data.data || []);
      personas = list.map((p, i) => normalizePersona(p, i));
      persistLocal();
    }
    if (gRes.status === 'fulfilled' && gRes.value.ok) {
      const data = await gRes.value.json();
      const list = Array.isArray(data) ? data : (data.groups || data.data || []);
      groups = list.map(g => ({ id: String(g.id), name: g.name || 'Group' }));
      persistLocal();
    }
  } catch {}

  renderPersonas();
}

loadPersonasData();
