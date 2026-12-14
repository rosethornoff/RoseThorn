const API = window.ROSETHORN_API || {
  baseUrl: '/api',
  headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
  endpoints: {
    myCharacters: () => '/api/me/characters',
    characterById: id => `/api/characters/${encodeURIComponent(id)}`
  }
};

const DRAFTS_STORAGE_KEY = ('rosethorn_character_drafts_v1:' + window.RT.owner());
const PAGE_SIZE = 12;

let allCharacters = [];
let selectedTags = new Set();
let privacyFilter = 'all';
let sortMode = 'newest';
let currentPage = 1;
let pendingDeleteTarget = null;

const gridEl = document.getElementById('myCharsGrid');
const filterSearch = document.getElementById('filterSearch');
const headerSearch = document.getElementById('headerSearch');
const filterSort = document.getElementById('filterSort');
const tagFilterInput = document.getElementById('tagFilterInput');
const selectedTagsRow = document.getElementById('selectedTagsRow');
const availableTagsList = document.getElementById('availableTagsList');
const totalCharsBadge = document.getElementById('totalCharsBadge');
const paginationBar = document.getElementById('paginationBar');
const deleteModal = document.getElementById('deleteModal');

let toastTimer;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}
window.showToast = showToast;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function stripHtml(html) {
  const tmp = document.createElement('div');
  tmp.innerHTML = html || '';
  return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
}

function formatCompact(n) {
  const num = Number(n || 0);
  if (num >= 1000) return `${(num / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(num);
}

function isLightHex(hex) {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6;
}

function normalizeRecord(raw, isLocalDraft = false) {
  const statusRaw = String(raw.status || '').toLowerCase();
  const scheduledAt = raw.scheduledPublishAt || raw.scheduled_publish_at || '';
  const scheduledTs = scheduledAt ? Date.parse(scheduledAt) : NaN;
  let visibility = 'public';
  if (statusRaw === 'scheduled' && Number.isFinite(scheduledTs)) {
    visibility = scheduledTs > Date.now() ? 'scheduled' : 'public';
  } else if (statusRaw === 'published') {
    visibility = (raw.isPublic === false || raw.is_public === false || raw.settings?.isPublic === false) ? 'private' : 'public';
  } else if (isLocalDraft || statusRaw === 'draft' || statusRaw === 'private') {
    visibility = 'private';
  } else if (raw.isPublic === false || raw.is_public === false || raw.settings?.isPublic === false || statusRaw === 'private') {
    visibility = 'private';
  }

  const tags = Array.isArray(raw.tags)
    ? raw.tags.map(t => (typeof t === 'string' ? t : (t.name || t.slug || ''))).filter(Boolean)
    : [];

  const plainDesc = stripHtml(raw.description || raw.bioHtml || raw.customBio || '');
  const chats = Number(raw.stats?.chats ?? raw.stats?.chat ?? raw.chatsCount ?? 0);
  const messages = Number(raw.stats?.messages ?? raw.stats?.message ?? raw.messagesCount ?? 0);
  const tokens = Number(raw.totalTokens ?? raw.total_tokens ?? 0);

  return {
    id: String(raw.id || ''),
    name: raw.name || 'Untitled Character',
    emojis:raw.emojis,description: plainDesc,
    avatarUrl: raw.avatarUrl || raw.avatar_url || raw.avatarDataUrl || '',
    rating: raw.ratingType || raw.rating || 'Limitless',
    cardColor: raw.cardColor || raw.card_color || '',
    visibility,
    scheduledPublishAt: scheduledAt,
    isLocalDraft,
    chats,
    messages,
    tokens,
    tags,
    createdAt: raw.createdAt || raw.created_at || raw.updatedAt || new Date().toISOString()
  };
}

function loadLocalDrafts() {
  try {
    const list = JSON.parse(localStorage.getItem(DRAFTS_STORAGE_KEY) || '[]');
    return Array.isArray(list) ? list.map(item => normalizeRecord(item, true)) : [];
  } catch (_) {
    return [];
  }
}

function showSkeletons() {
  gridEl.innerHTML = Array.from({ length: 6 }, () => '<div class="skeleton-card"></div>').join('');
}

async function loadMyCharacters() {
  showSkeletons();
  let dbItems = [];
  try {
    const endpoint = API.endpoints.myCharacters ? API.endpoints.myCharacters() : '/api/me/characters';
    const res = await fetch(endpoint, { headers: API.headers, credentials: 'include' });
    if (res.ok) {
      const payload = await res.json();
      const list = Array.isArray(payload) ? payload : (payload.characters || payload.data || []);
      dbItems = list.map(item => normalizeRecord(item, false));
    }
  } catch (err) {
    console.info('My Characters DB endpoint not connected yet:', err);
  }

  const localDrafts = loadLocalDrafts();
  const seenIds = new Set(dbItems.map(c => c.id));
  allCharacters = [...dbItems, ...localDrafts.filter(d => !seenIds.has(d.id))];

  updatePrivacyCounts();
  renderTagFilters();
  renderCharacters();
}

function updatePrivacyCounts() {
  document.getElementById('countAll').textContent = String(allCharacters.length);
  document.getElementById('countPublic').textContent = String(allCharacters.filter(c => c.visibility === 'public').length);
  document.getElementById('countPrivate').textContent = String(allCharacters.filter(c => c.visibility === 'private').length);
  const countDraftEl = document.getElementById('countDraft'); if (countDraftEl) countDraftEl.textContent = '0';
}

function renderTagFilters() {
  selectedTagsRow.innerHTML = [...selectedTags].map(t =>
    `<span class="selected-tag-chip">#${escapeHtml(t)} <button type="button" data-remove-tag="${escapeHtml(t)}" aria-label="Remove tag">×</button></span>`
  ).join('');

  selectedTagsRow.querySelectorAll('[data-remove-tag]').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedTags.delete(btn.dataset.removeTag);
      currentPage = 1;
      renderTagFilters();
      renderCharacters();
    });
  });

  availableTagsList.replaceChildren(new Option('Choose a core tag', ''));
  window.ROSETHORN_CORE_TAGS.forEach(({ name, emoji }) => {
    if (!selectedTags.has(normalizeTagFilter(name))) {
      availableTagsList.add(new Option(emoji + ' ' + name, name));
    }
  });
}

function normalizeTagFilter(value) {
  const tag = value.trim().replace(/^#+/, '').trim().toLowerCase();
  const core = window.ROSETHORN_CORE_TAGS.find(({ name, aliases }) =>
    [name, ...(aliases || [])].some(label => label.toLowerCase() === tag)
  );
  return core ? core.name.toLowerCase() : tag;
}

function addTagFilter(value) {
  const tag = normalizeTagFilter(value);
  if (!tag) return;
  selectedTags.add(tag);
  currentPage = 1;
  renderTagFilters();
  renderCharacters();
}

function getFilteredCharacters() {
  const q = filterSearch.value.trim().toLowerCase();
  let list = allCharacters.filter(c => {
    if (privacyFilter === 'draft') { if (c.visibility !== 'draft' && c.visibility !== 'scheduled') return false; }
    else if (privacyFilter !== 'all' && c.visibility !== privacyFilter) return false;
    if (q) {
      const hay = [c.name, c.description, ...c.tags].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (selectedTags.size) {
      const lowerTags = new Set(c.tags.map(normalizeTagFilter));
      for (const st of selectedTags) {
        if (!lowerTags.has(st.toLowerCase())) return false;
      }
    }
    return true;
  });

  list.sort((a, b) => {
    if (sortMode === 'newest') return new Date(b.createdAt) - new Date(a.createdAt);
    if (sortMode === 'oldest') return new Date(a.createdAt) - new Date(b.createdAt);
    if (sortMode === 'chats_desc') return b.chats - a.chats;
    if (sortMode === 'messages_desc') return b.messages - a.messages;
    if (sortMode === 'name_asc') return a.name.localeCompare(b.name);
    return 0;
  });

  return list;
}

function renderCharacters() {
  const filtered = getFilteredCharacters();
  totalCharsBadge.textContent = `(${filtered.length})`;

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = totalPages;

  const slice = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  if (!slice.length) {
    const hasFilters = Boolean(filterSearch.value.trim() || privacyFilter !== 'all' || selectedTags.size);
    gridEl.innerHTML = `
      <div class="empty-box">
        <span class="empty-icon"><svg class="rt-rose-bud" viewBox="0 0 100 100" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M93.6 70.3Q93.8 64.1 92.4 63.7Q91.0 63.3 87.9 64.8Q84.8 66.4 80.7 66.6Q76.6 66.8 70.7 65.2Q64.8 63.7 63.1 67.4Q61.3 71.1 63.7 73.4Q66.0 75.8 66.6 80.1Q67.2 84.4 64.8 89.1Q62.5 93.8 67.6 94.3Q72.7 94.9 80.9 92.0Q89.1 89.1 91.2 82.8Q93.4 76.6 93.6 70.3ZM16.6 50.4Q12.1 52.7 10.0 56.8Q7.8 60.9 7.6 64.8Q7.4 68.8 10.2 80.1Q12.9 91.4 29.5 93.4Q46.1 95.3 52.1 92.4Q58.2 89.5 60.0 85.7Q61.7 82.0 61.5 78.1Q61.3 74.2 53.5 74.6Q45.7 75.0 42.0 74.0Q38.3 73.0 32.6 68.8Q27.0 64.5 24.0 56.2Q21.1 48.0 16.6 50.4ZM45.7 35.4Q45.3 34.8 43.8 35.7Q42.2 36.7 41.6 38.3Q41.0 39.8 41.2 41.2Q41.4 42.6 42.6 44.3Q43.8 46.1 45.1 46.7Q46.5 47.3 47.7 47.3Q48.8 47.3 51.0 45.9Q53.1 44.5 53.7 43.4Q54.3 42.2 54.3 40.4Q54.3 38.7 53.3 37.3Q52.3 35.9 51.6 35.9Q50.8 35.9 51.2 37.7Q51.6 39.5 51.4 40.2Q51.2 41.0 50.6 41.4Q50.0 41.8 48.4 41.8Q46.9 41.8 45.9 40.8Q44.9 39.8 45.5 37.9Q46.1 35.9 45.7 35.4ZM44.9 28.5Q41.0 27.3 37.3 28.9Q33.6 30.5 30.9 33.4Q28.1 36.3 27.1 39.1Q26.2 41.8 26.4 46.7Q26.6 51.6 30.7 58.4Q34.8 65.2 38.5 67.2Q42.2 69.1 46.3 69.3Q50.4 69.5 53.3 67.8Q56.2 66.0 56.2 63.3Q56.2 60.5 50.6 58.4Q44.9 56.2 42.2 53.5Q39.5 50.8 37.5 46.7Q35.5 42.6 35.7 39.6Q35.9 36.7 37.5 34.8Q39.1 32.8 43.9 31.2Q48.8 29.7 44.9 28.5ZM17.8 29.3Q17.6 26.6 15.4 26.6Q13.3 26.6 11.1 27.3Q9.0 28.1 4.5 31.2Q0.0 34.4 1.0 39.3Q2.0 44.1 3.1 46.3Q4.3 48.4 5.7 49.4Q7.0 50.4 10.0 48.6Q12.9 46.9 15.4 46.3Q18.0 45.7 18.9 41.4Q19.9 37.1 18.9 34.6Q18.0 32.0 17.8 29.3ZM61.3 27.0Q57.8 26.2 56.2 27.0Q54.7 27.7 54.5 28.9Q54.3 30.1 56.8 33.2Q59.4 36.3 59.8 39.1Q60.2 41.8 57.4 45.7Q54.7 49.6 52.3 50.6Q50.0 51.6 52.3 53.3Q54.7 55.1 57.6 55.3Q60.5 55.5 62.9 54.3Q65.2 53.1 66.8 51.4Q68.4 49.6 69.3 47.1Q70.3 44.5 70.3 41.2Q70.3 37.9 69.1 34.6Q68.0 31.2 66.4 29.5Q64.8 27.7 61.3 27.0ZM77.9 21.3Q75.0 21.1 74.2 21.3Q73.4 21.5 73.0 24.8Q72.7 28.1 74.6 32.0Q76.6 35.9 76.6 40.6Q76.6 45.3 75.0 49.6Q73.4 53.9 70.7 56.4Q68.0 59.0 72.3 60.4Q76.6 61.7 80.3 61.7Q84.0 61.7 86.3 60.9Q88.7 60.2 91.8 57.4Q94.9 54.7 97.3 48.4Q99.6 42.2 96.5 36.3Q93.4 30.5 90.8 27.7Q88.3 25.0 84.6 23.2Q80.9 21.5 77.9 21.3ZM68.8 22.9Q68.8 19.5 66.8 16.2Q64.8 12.9 61.7 10.4Q58.6 7.8 54.3 6.2Q50.0 4.7 46.1 4.7Q42.2 4.7 38.3 6.4Q34.4 8.2 30.9 11.7Q27.3 15.2 25.6 18.8Q23.8 22.3 23.6 26.2Q23.4 30.1 24.2 31.4Q25.0 32.8 30.5 28.5Q35.9 24.2 46.1 22.7Q56.2 21.1 60.0 21.7Q63.7 22.3 66.2 24.2Q68.8 26.2 68.8 22.9Z"/></svg></span>
        <strong>${hasFilters ? 'No matching characters' : 'No characters yet'}</strong>
        <p>${hasFilters
          ? 'Try clearing your search, privacy filter, or selected tags.'
          : 'Your created characters will appear here automatically once loaded from the database or saved.'}</p>

      </div>
    `;
    paginationBar.hidden = true;
    return;
  }

  gridEl.innerHTML = '';
  slice.forEach(c => {
    const card = document.createElement('article');
    card.className = 'char-card';
    if (c.cardColor) {
      card.style.setProperty('--card-bg', c.cardColor);
      if (isLightHex(c.cardColor)) card.classList.add('is-light-card');
    }

    const viewHref = c.isLocalDraft
      ? `character.html?draft=${encodeURIComponent(c.id)}`
      : `character.html?id=${encodeURIComponent(c.id)}`;
    const editHref = c.isLocalDraft
      ? `create_character.html?draft=${encodeURIComponent(c.id)}`
      : `create_character.html?id=${encodeURIComponent(c.id)}`;

    const privLabel = c.visibility === 'scheduled'
      ? '⏳ Scheduled'
      : c.visibility === 'draft'
        ? '✎ Draft'
        : c.visibility === 'private'
          ? '<svg width="13" height="13" viewBox="0 0 56 56" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:inline-block;vertical-align:-2px;flex-shrink:0;"><path d="M 28 3.2969 C 20.5 3.2969 14.5 9.2969 14.5 16.7969 L 14.5 24.9063 L 7.246 24.9063 C 4.1288 24.9063 2.6757 26.3828 2.6757 29.7344 L 2.6757 47.875 C 2.6757 51.2266 4.1288 52.7031 7.246 52.7031 L 48.754 52.7031 C 51.8712 52.7031 53.3243 51.2266 53.3243 47.875 L 53.3243 29.7344 C 53.3243 26.3828 51.8712 24.9063 48.754 24.9063 L 41.5 24.9063 L 41.5 16.7969 C 41.5 9.2969 35.5 3.2969 28 3.2969 Z M 18.5 16.7969 C 18.5 11.5078 22.7109 7.2969 28 7.2969 C 33.2891 7.2969 37.5 11.5078 37.5 16.7969 L 37.5 24.9063 L 18.5 24.9063 Z M 28 33 C 30.2091 33 32 34.7909 32 37 C 32 38.4805 31.1968 39.7734 30 40.4648 L 30 45 C 30 46.1046 29.1046 47 28 47 C 26.8954 47 26 46.1046 26 45 L 26 40.4648 C 24.8032 39.7734 24 38.4805 24 37 C 24 34.7909 25.7909 33 28 33 Z"/></svg> Private'
          : '<svg width="13" height="13" viewBox="0 0 72 72" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:inline-block;vertical-align:-2px;flex-shrink:0;"><path d="M58.818,13.181C52.725,7.087,44.621,3.73,36.002,3.73C18.208,3.73,3.731,18.207,3.73,36c0.001,17.793,14.478,32.27,32.272,32.27c8.619,0,16.723-3.357,22.816-9.453C64.915,52.723,68.271,44.619,68.27,36C68.271,27.381,64.914,19.277,58.818,13.181z M53.851,47.952c0.817-3.186,1.319-6.634,1.439-10.245h8.924c-0.309,5.214-2.029,10.155-4.976,14.389C58.105,50.524,56.254,49.117,53.851,47.952z M41.529,63.731c-1.414,0.279-2.859,0.448-4.324,0.509V46.491c5.469,0.126,10.487,1.1,14.28,2.598C49.451,55.936,45.874,61.251,41.529,63.731z M20.517,49.088c3.887-1.535,9.062-2.518,14.688-2.603v17.764c-1.621-0.045-3.21-0.222-4.752-0.529C26.117,61.233,22.548,55.924,20.517,49.088z M12.771,52.083c-2.869-4.13-4.665-9.056-4.984-14.376h8.925c0.121,3.61,0.623,7.059,1.44,10.244C15.754,49.113,13.905,50.516,12.771,52.083z M7.737,35.707c0.058-5.603,1.753-10.818,4.631-15.194c1.033,1.756,2.944,3.33,5.519,4.618c-0.758,3.3-1.18,6.862-1.201,10.576H7.737z M18.713,37.707h2.607c0.553,0,1-0.447,1-1c0-0.553-0.447-1-1-1h-2.634c0.02-3.42,0.386-6.703,1.046-9.749c4.116,1.66,9.492,2.683,15.474,2.767v6.982H26.32c-0.553,0-1,0.447-1,1c0,0.553,0.447,1,1,1h8.885v6.778c-5.857,0.082-11.133,1.063-15.215,2.664C19.271,44.21,18.827,41.033,18.713,37.707z M30.452,8.28c1.543-0.309,3.132-0.485,4.753-0.53v18.975c-5.774-0.087-11.076-1.119-14.996-2.724C22.175,16.643,25.888,10.897,30.452,8.28z M51.792,24.001c-3.826,1.567-8.972,2.589-14.587,2.718V7.759c1.465,0.061,2.91,0.229,4.325,0.509C46.103,10.879,49.823,16.631,51.792,24.001z M37.205,28.72c5.818-0.124,11.043-1.139,15.065-2.762c0.66,3.046,1.025,6.329,1.046,9.749H37.205V28.72z M37.205,44.49v-6.783h16.084c-0.114,3.326-0.559,6.504-1.277,9.443C48.024,45.587,42.899,44.611,37.205,44.49z M55.315,35.707c-0.021-3.714-0.442-7.276-1.2-10.576c2.583-1.293,4.498-2.873,5.529-4.637c2.955,4.486,4.563,9.725,4.618,15.212H55.315z M58.313,18.647c-0.542,1.676-2.222,3.228-4.702,4.514c-1.541-5.514-4.04-10.177-7.153-13.435c3.527,1.403,6.768,3.519,9.533,6.284C56.826,16.846,57.596,17.73,58.313,18.647z M25.52,9.753c-3.102,3.256-5.591,7.909-7.128,13.408c-2.472-1.282-4.149-2.827-4.697-4.497C16.755,14.735,20.828,11.634,25.52,9.753z M14.034,53.768c0.792-1.439,2.421-2.765,4.665-3.879c1.552,5.042,3.919,9.311,6.821,12.357C21,60.436,17.054,57.493,14.034,53.768z M46.457,62.273c2.914-3.049,5.29-7.327,6.846-12.383c2.25,1.117,3.883,2.448,4.672,3.893c-0.621,0.763-1.281,1.5-1.986,2.205C53.224,58.754,49.984,60.87,46.457,62.273z"/></svg> Public';
    const privClass = c.visibility === 'scheduled'
      ? 'is-scheduled'
      : c.visibility === 'draft'
        ? 'is-draft'
        : c.visibility === 'private'
          ? 'is-private'
          : 'is-public';
    const initial = c.name ? c.name.charAt(0).toUpperCase() : 'R';
    const mediaHtml = c.avatarUrl
      ? `<img src="${escapeHtml(c.avatarUrl)}" alt="${escapeHtml(c.name)}" loading="lazy" />`
      : `<span class="char-card-monogram">${escapeHtml(initial)}</span>`;

    const tagsHtml = c.tags.slice(0, 6).map(t => `<span class="char-tag">${escapeHtml(c.emojis?.[t]||"🏷️")} ${escapeHtml(t.replace(/^#/, ''))}</span>`).join('');

    card.innerHTML = `
      <div class="char-card-top">
        <span class="privacy-pill ${privClass}">${privLabel}</span>
        <span class="tokens-pill">${c.tokens ? `${formatCompact(c.tokens)} tokens` : (c.visibility === 'draft' ? 'Draft' : '—')}</span>
      </div>
      <a href="${viewHref}" class="char-card-media" aria-label="Open ${escapeHtml(c.name)}">
        ${mediaHtml}
        <span class="chats-ribbon" title="Messages">${RT.messageIcon} ${formatCompact(c.messages)}</span>
        <span class="rating-corner">${escapeHtml(c.rating)}</span>
      </a>
      <div class="char-card-body">
        <a href="${viewHref}"><h3 class="char-card-name">${escapeHtml(c.name)}</h3></a>
        <p class="char-card-desc">${escapeHtml(c.description || 'No description yet.')}</p>
        <div class="char-card-tags">${tagsHtml}</div>
      </div>
      <div class="char-card-actions">
        <a class="card-edit-btn" href="${editHref}">✎ Edit</a>
        <button type="button" class="card-del-btn" data-delete-id="${escapeHtml(c.id)}" aria-label="Delete ${escapeHtml(c.name)}" title="Delete">🗑</button>
      </div>
    `;

    card.addEventListener('click', e => {
      if (e.target.closest('.char-card-actions')) return;
      if (e.target.closest('a')) return;
      window.location.href = viewHref;
    });

    card.querySelector('[data-delete-id]').addEventListener('click', e => {
      e.stopPropagation();
      pendingDeleteTarget = c;
      document.getElementById('deleteTargetName').textContent = c.name;
      deleteModal.classList.add('open');
      document.body.classList.add('no-scroll');
    });

    gridEl.appendChild(card);
  });

  renderPagination(totalPages);
}

function renderPagination(totalPages) {
  if (totalPages <= 1) {
    paginationBar.hidden = true;
    return;
  }
  paginationBar.hidden = false;
  paginationBar.innerHTML = '';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'pg-btn';
  prevBtn.textContent = '‹';
  prevBtn.disabled = currentPage <= 1;
  prevBtn.addEventListener('click', () => { currentPage--; renderCharacters(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
  paginationBar.appendChild(prevBtn);

  for (let i = 1; i <= totalPages; i++) {
    const pBtn = document.createElement('button');
    pBtn.type = 'button';
    pBtn.className = `pg-btn ${i === currentPage ? 'active' : ''}`;
    pBtn.textContent = String(i);
    pBtn.addEventListener('click', () => { currentPage = i; renderCharacters(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    paginationBar.appendChild(pBtn);
  }

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'pg-btn';
  nextBtn.textContent = '›';
  nextBtn.disabled = currentPage >= totalPages;
  nextBtn.addEventListener('click', () => { currentPage++; renderCharacters(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
  paginationBar.appendChild(nextBtn);
}

// Delete Modal Handlers
function closeDeleteModal() {
  pendingDeleteTarget = null;
  deleteModal.classList.remove('open');
  document.body.classList.remove('no-scroll');
}
document.getElementById('closeDeleteModal').addEventListener('click', closeDeleteModal);
document.getElementById('cancelDeleteBtn').addEventListener('click', closeDeleteModal);
deleteModal.addEventListener('click', e => { if (e.target === deleteModal) closeDeleteModal(); });

document.getElementById('confirmDeleteBtn').addEventListener('click', async () => {
  if (!pendingDeleteTarget) return;
  const target = pendingDeleteTarget;
  closeDeleteModal();

  if (target.isLocalDraft) {
    try {
      const list = JSON.parse(localStorage.getItem(DRAFTS_STORAGE_KEY) || '[]');
      const next = list.filter(item => String(item.id) !== target.id);
      localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(next));
    } catch (_) {}
  } else {
    try {
      await fetch(API.endpoints.characterById(target.id), {
        method: 'DELETE',
        headers: API.headers,
        credentials: 'include'
      });
    } catch (err) {
      console.info('Delete API not connected yet:', err);
    }
  }

  allCharacters = allCharacters.filter(c => c.id !== target.id);
  updatePrivacyCounts();
  renderTagFilters();
  renderCharacters();
  showToast(`Deleted "${target.name}"`);
});

// Filter Events
filterSearch.addEventListener('input', () => {
  headerSearch.value = filterSearch.value;
  currentPage = 1;
  renderCharacters();
});
headerSearch.addEventListener('input', () => {
  filterSearch.value = headerSearch.value;
  currentPage = 1;
  renderCharacters();
});
filterSort.addEventListener('change', () => {
  sortMode = filterSort.value;
  currentPage = 1;
  renderCharacters();
});
document.querySelectorAll('input[name="privacyFilter"]').forEach(radio => {
  radio.addEventListener('change', () => {
    privacyFilter = radio.value;
    document.querySelectorAll('.privacy-option').forEach(lbl => {
      lbl.classList.toggle('active', lbl.querySelector('input').checked);
    });
    currentPage = 1;
    renderCharacters();
  });
});
availableTagsList.addEventListener('change', () => addTagFilter(availableTagsList.value));
document.getElementById('customTagFilter').addEventListener('submit', event => {
  event.preventDefault();
  addTagFilter(tagFilterInput.value);
  tagFilterInput.value = '';
});

document.getElementById('resetFiltersBtn').addEventListener('click', () => {
  filterSearch.value = '';
  headerSearch.value = '';
  filterSort.value = 'newest';
  sortMode = 'newest';
  privacyFilter = 'all';
  selectedTags.clear();
  tagFilterInput.value = '';
  document.querySelector('input[name="privacyFilter"][value="all"]').checked = true;
  document.querySelectorAll('.privacy-option').forEach(lbl => {
    lbl.classList.toggle('active', lbl.querySelector('input').value === 'all');
  });
  currentPage = 1;
  renderTagFilters();
  renderCharacters();
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && deleteModal.classList.contains('open')) closeDeleteModal();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    filterSearch.focus();
  }
});

loadMyCharacters();
