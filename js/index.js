// =========================================================================
// DATABASE / API CONFIGURATION, ROUTES & EVENT HASHTAG THEMES
// =========================================================================
const API = window.ROSETHORN_API || {
  baseUrl: '/api',
  headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
  endpoints: {
    me: () => '/api/auth/me',
    login: () => '/api/auth/login',
    register: () => '/api/auth/register',
    logout: () => '/api/auth/logout',
    googleOAuth: () => '/api/auth/google',
    discordOAuth: () => '/api/auth/discord',
    notifications: () => '/api/notifications',
    characters: () => '/api/characters',
    profileByUsername: u => `/api/profiles/${encodeURIComponent(u)}`
  }
};

const DB_CONFIG = {
  apiUrl: API.endpoints.characters(),
  authorsApiUrl: `${API.baseUrl}/profiles`,
  notificationsUrl: API.endpoints.notifications(),
  headers: API.headers
};

const ROUTES = {
  botPage: id => `character.html?id=${encodeURIComponent(id)}`,
  authorPage: handle => `profile.html?user=${encodeURIComponent(handle)}`,
  profilePage: 'profile.html',
  myCharactersPage: 'my_characters.html',
  myChatsPage: 'my_chats.html',
  myPersonasPage: 'my_personas.html',
  scriptsPage: 'scripts.html',
  settingsPage: 'profile_settings.html?tab=profile',
  followingPage: 'profile_settings.html?tab=following',
  blocksPage: 'profile_settings.html?tab=blocks',
  createPage: 'create_character.html'
};

const AUTH_CONFIG = {
  profileUrl: API.endpoints.me(),
  loginUrl: API.endpoints.login(),
  registerUrl: API.endpoints.register(),
  logoutUrl: API.endpoints.logout(),
  forgotPasswordUrl: API.endpoints.forgotPassword ? API.endpoints.forgotPassword() : '/api/auth/forgot-password',
  googleOAuthUrl: API.endpoints.googleOAuth(),
  discordOAuthUrl: API.endpoints.discordOAuth(),
  turnstileSiteKey: window.ROSETHORN_API.turnstileSiteKey
};

const EVENT_TAG_THEMES = {
  winterball: '#1A2D3D',
  crimsonnight: '#3B1626',
  neonbloom: '#33152C',
  solsticegold: '#2E2614'
};

const NEW_BOT_MAX_MESSAGES = 5000;
const RISING_WINDOW_DAYS = 7;
const DAYS = 24 * 3600 * 1000;

const TAB_CONFIG = {
  trending: {
    kicker: 'Trending Now',
    title: { '24h': 'Trending · Last 24 Hours', '7d': 'Trending · Last 7 Days' },
    sub: 'Characters gaining momentum based on publication time and message velocity.',
    periods: [
      { id: '24h', label: '24 Hours' },
      { id: '7d', label: '7 Days' }
    ],
    defaultPeriod: '24h'
  },
  popular: {
    kicker: 'Top Charts',
    title: {
      '30d': 'Popular · This Month',
      'all': 'Popular · All Time'
    },
    sub: 'Most talked-to characters across Rosethorn.',
    periods: [
      { id: '30d', label: 'This Month' },
      { id: 'all', label: 'All Time' }
    ],
    defaultPeriod: '30d'
  },
  following: {
    kicker: 'Your Feed',
    title: { all: 'From Authors You Follow' },
    sub: 'Latest releases and updates from creators you follow.',
    periods: [],
    defaultPeriod: 'all'
  },
  favorites: {
    kicker: 'Saved Collection',
    title: { all: 'Favorite Characters' },
    sub: 'Characters you liked and saved to come back to.',
    periods: [],
    defaultPeriod: 'all'
  },
  new: {
    kicker: 'Weekly Rising Pool',
    title: { all: 'Rising' },
    sub: 'Freshly published characters from this week receiving test impressions.',
    periods: [],
    defaultPeriod: '7d'
  }
};

// =========================================================================
// STATE & DOM
// =========================================================================
const botsGrid = document.getElementById('botsGrid');
const searchInput = document.getElementById('searchInput');
const feedTabButtons = [...document.querySelectorAll('.feed-tab')];
const subTabsContainer = document.getElementById('subTabsContainer');
const toolbarInfo = document.getElementById('toolbarInfo');
const sortSelect = document.getElementById('sortSelect');
const emptyState = document.getElementById('emptyState');
const errorState = document.getElementById('errorState');
const sectionKicker = document.getElementById('sectionKicker');
const botsHeading = document.getElementById('botsHeading');
const sectionSub = document.getElementById('sectionSub');
const tabFavCount = document.getElementById('tabFavCount');
const followingCount = document.getElementById('followingCount');

let characters = [];
let activeTab = 'trending';
let activePeriod = '24h';
let activeSort = 'messages_desc';

let favoriteIds = new Set(JSON.parse(localStorage.getItem(('rosethorn_favorites:' + RT.owner())) || '[]'));
let selectedHomeTags = new Map();
const linkedTag=new URLSearchParams(location.search).get('tag');
if(linkedTag){const name=RosethornTagVisual.normalize(linkedTag);if(name)selectedHomeTags.set(RosethornTagVisual.key(name),{name,emoji:'',aliases:[]});activePeriod='all';} // lowerKey -> { name, emoji }
let siteDbTagsIndex = new Map();  // lowerKey -> { name, emoji, isCore, count }

function initHomeCoreTagsIndex() {
  const coreList = Array.isArray(window.ROSETHORN_CORE_TAGS) ? window.ROSETHORN_CORE_TAGS : [];
  coreList.forEach(t => {
    if (!t || !t.name) return;
    const key = RosethornTagVisual.key(t.name);
    siteDbTagsIndex.set(key, {
      name: t.name,
      emoji: t.emoji || '',
      isCore: true,
      aliases: Array.isArray(t.aliases) ? t.aliases.map(a => RosethornTagVisual.key(a)) : [],
      count: null
    });
  });
}

function mergeDbTagsIntoIndex(list) {
  if (!Array.isArray(list)) return;
  list.forEach(item => {
    const raw = typeof item === 'string' ? item : (item && (item.name || item.tag || item.slug));
    const clean = String(raw || '').trim().replace(/^#+/, '');
    if (!clean) return;
    const key = RosethornTagVisual.key(clean);
    const equivalent=k=>k.replace(/[-_\s]/gu,'');
    const existing=siteDbTagsIndex.get(key)||[...siteDbTagsIndex.entries()].find(([k])=>equivalent(k)===equivalent(key))?.[1];
    const count = typeof item === 'object' && item ? (item.count ?? item.usageCount ?? item.characterCount ?? null) : null;
    if (existing) {
      if (count !== null) existing.count = count;
    } else {
      siteDbTagsIndex.set(key, { name: clean, emoji: item?.emoji||'', isCore: false, aliases: Array.isArray(item?.aliases)?item.aliases.map(RosethornTagVisual.key):[], count });
    }
  });
}

async function loadSiteTagsForHomeFilter() {
  initHomeCoreTagsIndex();
  renderHomeCoreDrawer();
  try {
    const tagsUrl = API.endpoints.tags ? API.endpoints.tags() : `${API.baseUrl}/tags`;
    const res = await fetch(tagsUrl, { headers: DB_CONFIG.headers, credentials: 'include' });
    if (res.ok) {
      const payload = await res.json();
      const list = Array.isArray(payload) ? payload : (payload.tags || payload.items || payload.data || []);
      mergeDbTagsIntoIndex(list);return;
    }
  } catch (_) {}
  try {
    const cached = JSON.parse(localStorage.getItem('rosethorn_site_tags_v1') || '[]');
    if (Array.isArray(cached)) mergeDbTagsIntoIndex(cached);
  } catch (_) {}
}

function renderHomeCoreDrawer() {
  const drawer = document.getElementById('homeCoreDrawer');
  if (!drawer) return;
  const coreList = Array.isArray(window.ROSETHORN_CORE_TAGS) ? window.ROSETHORN_CORE_TAGS : [];
  drawer.innerHTML = coreList.map(t => {
    const key = RosethornTagVisual.key(t.name);
    const active = selectedHomeTags.has(key);
    const label = RosethornTagVisual.label(t.name,t.emoji);
    return `<button type="button" class="home-core-pill ${active ? 'active' : ''}" data-home-core-tag="${escapeHtml(key)}">${label}</button>`;
  }).join('');
}

function renderHomeSelectedTags() {
  const wrap = document.getElementById('homeSelectedTags');
  if (!wrap) return;
  wrap.innerHTML = Array.from(selectedHomeTags.entries()).map(([key, info]) => {
    const label = RosethornTagVisual.label(info.name,info.emoji);
    return `<button type="button" class="home-selected-chip" data-remove-home-tag="${escapeHtml(key)}" aria-label="Remove ${escapeHtml(info.name)}"><span class="home-selected-label">${label}</span><svg class="home-selected-remove" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
  }).join('');
  renderHomeCoreDrawer();
}

function removeHomeTag(key) {
  if (!selectedHomeTags.delete(key)) return;
  const cfg = TAB_CONFIG[activeTab];
  if (!selectedHomeTags.size && activePeriod !== cfg.defaultPeriod && !cfg.periods.some(p => p.id === activePeriod)) {
    activePeriod = cfg.defaultPeriod;
  }
  renderSubTabs();
  renderHomeSelectedTags();
  updateFeedLink();renderFeed();
}

function toggleHomeTag(key) {
  const normalized = RosethornTagVisual.key(key);
  if (!normalized) return;
  if (selectedHomeTags.has(normalized)) return removeHomeTag(normalized);
  const entry = siteDbTagsIndex.get(normalized);
  if (!entry) return; // Strictly existing site/core tags only — never create new tags
  selectedHomeTags.set(normalized, { name: entry.name, emoji: entry.emoji, aliases: entry.aliases || [] });
  renderSubTabs();
  renderHomeSelectedTags();
  updateFeedLink();renderFeed();
}

function renderHomeTagDropdown(query) {
  const dd = document.getElementById('homeTagDropdown');
  if (!dd) return;
  const q = RosethornTagVisual.key(query);
  const allEntries = Array.from(siteDbTagsIndex.entries())
    .filter(([k]) => !selectedHomeTags.has(k))
    .filter(([k, v]) => !q || k.includes(q) || (v.aliases || []).some(a => a.includes(q)))
    .sort((a, b) => {
      if (a[1].isCore !== b[1].isCore) return a[1].isCore ? -1 : 1;
      return a[1].name.localeCompare(b[1].name);
    })
    .slice(0, 24);

  if (!allEntries.length) {
    dd.innerHTML = `<div class="home-tag-opt-empty">No matching tags found on the site.</div>`;
  } else {
    dd.innerHTML = allEntries.map(([key, v]) => {
      const label = RosethornTagVisual.label(v.name,v.emoji);
      const meta = v.count !== null ? `<span class="home-tag-opt-meta">${escapeHtml(v.count)}</span>` : '';
      return `<button type="button" class="home-tag-opt" role="option" data-pick-home-tag="${escapeHtml(key)}"><span>${label}</span>${meta}</button>`;
    }).join('');
  }
  dd.classList.add('open');
}
let followedAuthors = new Set();

// =========================================================================
// DATABASE SERVICE LAYER
// =========================================================================
function getRisingCutoffISO() {
  return new Date(Date.now() - RISING_WINDOW_DAYS * DAYS).toISOString();
}

async function fetchCharactersFromDB({ tab, period, sort, query }) {
  if (!DB_CONFIG.apiUrl) return [];
  const params = new URLSearchParams({
    tab,
    period,
    sort,
    q: query || '',
    catalog: 'summary',
    ...(tab === 'new'
      ? {
          maxMessages: String(NEW_BOT_MAX_MESSAGES),
          publishedAfter: getRisingCutoffISO(),
          risingWindowDays: String(RISING_WINDOW_DAYS)
        }
      : {})
  });
  try {
    const response = await fetch(`${DB_CONFIG.apiUrl}?${params.toString()}`, {
      headers: DB_CONFIG.headers,
      credentials: 'include'
    });
    if (!response.ok) throw Error('Character feed unavailable');
    const data = await response.json();
    return Array.isArray(data) ? data : (data.characters || data.data || []);
  } catch (err) {
    throw err;
  }
}

function authorPublicBots(list) {
  return (Array.isArray(list) ? list : []).filter(bot => bot && bot.isPublic !== false && bot.status !== 'scheduled' && bot.status !== 'private');
}
function rankAuthorBots(list) {
  return authorPublicBots(list).sort((a,b) => (Number(b.messagesCount)||0) - (Number(a.messagesCount)||0)).slice(0,3);
}

async function fetchAuthorPreviewFromDB(authorHandle) {
  if (DB_CONFIG.authorsApiUrl) {
    try {
      const url = `${DB_CONFIG.authorsApiUrl}/${encodeURIComponent(authorHandle)}?topBots=3&sort=messages_desc`;
      const response = await fetch(url, { headers: DB_CONFIG.headers, credentials: 'include' });
      if (response.ok) {
        const data = await response.json();
        const allByAuthor = authorPublicBots(Array.isArray(data.characters) ? data.characters : data.topBots);
        return {
          username: data.username || authorHandle,
          avatarUrl: data.avatarUrl || data.avatar_url || null,
          totalBots: data.totalBots ?? allByAuthor.length,
          totalMessages: data.totalMessages ?? allByAuthor.reduce((sum,bot)=>sum+(Number(bot.messagesCount)||0),0),
          topBots: rankAuthorBots(allByAuthor)
        };
      }
    } catch (err) {
      console.info('Author preview DB endpoint not connected yet:', err);
    }
  }

  const allByAuthor = authorPublicBots(characters.filter(c=>String(c.author||'').toLowerCase()===String(authorHandle).toLowerCase()));
  const topBots = (await RT.catalogCards(rankAuthorBots(allByAuthor))).filter(Boolean);
  const totalMessages = allByAuthor.reduce((sum,b)=>sum+(Number(b.messagesCount)||0),0);

  return {
    username: authorHandle,
    avatarUrl: null,
    totalBots: allByAuthor.length,
    totalMessages,
    topBots
  };
}

function navigateToBotPage(char) {
  if(char.status==='scheduled'&&char.authorId!==RT.owner())return;
  if (!char || !char.id) return;
  try {
    sessionStorage.setItem(('rosethorn_active_bot:' + window.RT.owner()), JSON.stringify(char));
  } catch (_) {}
  window.location.href = ROUTES.botPage(char.id);
}

async function createCharacterInDB(payload) {
  const response = await fetch(DB_CONFIG.apiUrl, {
    method: 'POST',
    headers: DB_CONFIG.headers,
    credentials: 'include',
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return await response.json();
}

function persistUserSets() {
  localStorage.setItem(('rosethorn_favorites:' + RT.owner()), JSON.stringify([...favoriteIds]));
}

// =========================================================================
// HELPERS
// =========================================================================
function formatCount(num = 0) {
  if (num >= 1000) return `${(num / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(num);
}

function formatRelativeTime(isoDate) {
  if (!isoDate) return '';
  const diffMs = Math.max(0, Date.now() - new Date(isoDate).getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isLightColor(hex) {
  if (!hex || !hex.startsWith('#') || hex.length < 7) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62;
}

function getEventColorForTags(tags = []) {
  for (const raw of tags) {
    const key = String(raw).replace(/^#/, '').toLowerCase();
    if (EVENT_TAG_THEMES[key]) return EVENT_TAG_THEMES[key];
  }
  return null;
}

function matchesTimeframe(publishedAt, period) {
  if (!publishedAt || period === 'all') return true;
  const ageMs = Date.now() - new Date(publishedAt).getTime();
  if (period === '24h') return ageMs <= 1 * DAYS;
  if (period === '7d') return ageMs <= 7 * DAYS;
  if (period === '30d') return ageMs <= 30 * DAYS;
  return true;
}

// =========================================================================
// RENDERING
// =========================================================================
function visibleFeedPeriods(cfg){
  return selectedHomeTags.size&&activeTab==='trending'?[...cfg.periods,{id:'all',label:'All Time'}]:cfg.periods;
}
function renderSubTabs() {
  const cfg = TAB_CONFIG[activeTab];
  const periods=visibleFeedPeriods(cfg);
  subTabsContainer.innerHTML = '';

  if (periods.length) {
    subTabsContainer.style.display = 'flex';
    toolbarInfo.style.display = 'none';
    periods.forEach(p => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sub-tab ${activePeriod === p.id ? 'active' : ''}`;
      btn.textContent = p.label;
      btn.addEventListener('click', () => {
        activePeriod = p.id;updateFeedLink();
        renderSubTabs();
        renderFeed();
      });
      subTabsContainer.appendChild(btn);
    });
  } else {
    subTabsContainer.style.display = 'none';
    toolbarInfo.style.display = 'inline-flex';
    if (activeTab === 'new') {
      toolbarInfo.innerHTML = `<svg class="rt-rose-bud" viewBox="0 0 100 100" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M93.6 70.3Q93.8 64.1 92.4 63.7Q91.0 63.3 87.9 64.8Q84.8 66.4 80.7 66.6Q76.6 66.8 70.7 65.2Q64.8 63.7 63.1 67.4Q61.3 71.1 63.7 73.4Q66.0 75.8 66.6 80.1Q67.2 84.4 64.8 89.1Q62.5 93.8 67.6 94.3Q72.7 94.9 80.9 92.0Q89.1 89.1 91.2 82.8Q93.4 76.6 93.6 70.3ZM16.6 50.4Q12.1 52.7 10.0 56.8Q7.8 60.9 7.6 64.8Q7.4 68.8 10.2 80.1Q12.9 91.4 29.5 93.4Q46.1 95.3 52.1 92.4Q58.2 89.5 60.0 85.7Q61.7 82.0 61.5 78.1Q61.3 74.2 53.5 74.6Q45.7 75.0 42.0 74.0Q38.3 73.0 32.6 68.8Q27.0 64.5 24.0 56.2Q21.1 48.0 16.6 50.4ZM45.7 35.4Q45.3 34.8 43.8 35.7Q42.2 36.7 41.6 38.3Q41.0 39.8 41.2 41.2Q41.4 42.6 42.6 44.3Q43.8 46.1 45.1 46.7Q46.5 47.3 47.7 47.3Q48.8 47.3 51.0 45.9Q53.1 44.5 53.7 43.4Q54.3 42.2 54.3 40.4Q54.3 38.7 53.3 37.3Q52.3 35.9 51.6 35.9Q50.8 35.9 51.2 37.7Q51.6 39.5 51.4 40.2Q51.2 41.0 50.6 41.4Q50.0 41.8 48.4 41.8Q46.9 41.8 45.9 40.8Q44.9 39.8 45.5 37.9Q46.1 35.9 45.7 35.4ZM44.9 28.5Q41.0 27.3 37.3 28.9Q33.6 30.5 30.9 33.4Q28.1 36.3 27.1 39.1Q26.2 41.8 26.4 46.7Q26.6 51.6 30.7 58.4Q34.8 65.2 38.5 67.2Q42.2 69.1 46.3 69.3Q50.4 69.5 53.3 67.8Q56.2 66.0 56.2 63.3Q56.2 60.5 50.6 58.4Q44.9 56.2 42.2 53.5Q39.5 50.8 37.5 46.7Q35.5 42.6 35.7 39.6Q35.9 36.7 37.5 34.8Q39.1 32.8 43.9 31.2Q48.8 29.7 44.9 28.5ZM17.8 29.3Q17.6 26.6 15.4 26.6Q13.3 26.6 11.1 27.3Q9.0 28.1 4.5 31.2Q0.0 34.4 1.0 39.3Q2.0 44.1 3.1 46.3Q4.3 48.4 5.7 49.4Q7.0 50.4 10.0 48.6Q12.9 46.9 15.4 46.3Q18.0 45.7 18.9 41.4Q19.9 37.1 18.9 34.6Q18.0 32.0 17.8 29.3ZM61.3 27.0Q57.8 26.2 56.2 27.0Q54.7 27.7 54.5 28.9Q54.3 30.1 56.8 33.2Q59.4 36.3 59.8 39.1Q60.2 41.8 57.4 45.7Q54.7 49.6 52.3 50.6Q50.0 51.6 52.3 53.3Q54.7 55.1 57.6 55.3Q60.5 55.5 62.9 54.3Q65.2 53.1 66.8 51.4Q68.4 49.6 69.3 47.1Q70.3 44.5 70.3 41.2Q70.3 37.9 69.1 34.6Q68.0 31.2 66.4 29.5Q64.8 27.7 61.3 27.0ZM77.9 21.3Q75.0 21.1 74.2 21.3Q73.4 21.5 73.0 24.8Q72.7 28.1 74.6 32.0Q76.6 35.9 76.6 40.6Q76.6 45.3 75.0 49.6Q73.4 53.9 70.7 56.4Q68.0 59.0 72.3 60.4Q76.6 61.7 80.3 61.7Q84.0 61.7 86.3 60.9Q88.7 60.2 91.8 57.4Q94.9 54.7 97.3 48.4Q99.6 42.2 96.5 36.3Q93.4 30.5 90.8 27.7Q88.3 25.0 84.6 23.2Q80.9 21.5 77.9 21.3ZM68.8 22.9Q68.8 19.5 66.8 16.2Q64.8 12.9 61.7 10.4Q58.6 7.8 54.3 6.2Q50.0 4.7 46.1 4.7Q42.2 4.7 38.3 6.4Q34.4 8.2 30.9 11.7Q27.3 15.2 25.6 18.8Q23.8 22.3 23.6 26.2Q23.4 30.1 24.2 31.4Q25.0 32.8 30.5 28.5Q35.9 24.2 46.1 22.7Q56.2 21.1 60.0 21.7Q63.7 22.3 66.2 24.2Q68.8 26.2 68.8 22.9Z"/></svg> <strong>Weekly Rotation:</strong> bots from the last 7 days`;
    } else if (activeTab === 'following') {
      toolbarInfo.innerHTML = `<svg class="rt-rose-bud" viewBox="0 0 100 100" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M93.6 70.3Q93.8 64.1 92.4 63.7Q91.0 63.3 87.9 64.8Q84.8 66.4 80.7 66.6Q76.6 66.8 70.7 65.2Q64.8 63.7 63.1 67.4Q61.3 71.1 63.7 73.4Q66.0 75.8 66.6 80.1Q67.2 84.4 64.8 89.1Q62.5 93.8 67.6 94.3Q72.7 94.9 80.9 92.0Q89.1 89.1 91.2 82.8Q93.4 76.6 93.6 70.3ZM16.6 50.4Q12.1 52.7 10.0 56.8Q7.8 60.9 7.6 64.8Q7.4 68.8 10.2 80.1Q12.9 91.4 29.5 93.4Q46.1 95.3 52.1 92.4Q58.2 89.5 60.0 85.7Q61.7 82.0 61.5 78.1Q61.3 74.2 53.5 74.6Q45.7 75.0 42.0 74.0Q38.3 73.0 32.6 68.8Q27.0 64.5 24.0 56.2Q21.1 48.0 16.6 50.4ZM45.7 35.4Q45.3 34.8 43.8 35.7Q42.2 36.7 41.6 38.3Q41.0 39.8 41.2 41.2Q41.4 42.6 42.6 44.3Q43.8 46.1 45.1 46.7Q46.5 47.3 47.7 47.3Q48.8 47.3 51.0 45.9Q53.1 44.5 53.7 43.4Q54.3 42.2 54.3 40.4Q54.3 38.7 53.3 37.3Q52.3 35.9 51.6 35.9Q50.8 35.9 51.2 37.7Q51.6 39.5 51.4 40.2Q51.2 41.0 50.6 41.4Q50.0 41.8 48.4 41.8Q46.9 41.8 45.9 40.8Q44.9 39.8 45.5 37.9Q46.1 35.9 45.7 35.4ZM44.9 28.5Q41.0 27.3 37.3 28.9Q33.6 30.5 30.9 33.4Q28.1 36.3 27.1 39.1Q26.2 41.8 26.4 46.7Q26.6 51.6 30.7 58.4Q34.8 65.2 38.5 67.2Q42.2 69.1 46.3 69.3Q50.4 69.5 53.3 67.8Q56.2 66.0 56.2 63.3Q56.2 60.5 50.6 58.4Q44.9 56.2 42.2 53.5Q39.5 50.8 37.5 46.7Q35.5 42.6 35.7 39.6Q35.9 36.7 37.5 34.8Q39.1 32.8 43.9 31.2Q48.8 29.7 44.9 28.5ZM17.8 29.3Q17.6 26.6 15.4 26.6Q13.3 26.6 11.1 27.3Q9.0 28.1 4.5 31.2Q0.0 34.4 1.0 39.3Q2.0 44.1 3.1 46.3Q4.3 48.4 5.7 49.4Q7.0 50.4 10.0 48.6Q12.9 46.9 15.4 46.3Q18.0 45.7 18.9 41.4Q19.9 37.1 18.9 34.6Q18.0 32.0 17.8 29.3ZM61.3 27.0Q57.8 26.2 56.2 27.0Q54.7 27.7 54.5 28.9Q54.3 30.1 56.8 33.2Q59.4 36.3 59.8 39.1Q60.2 41.8 57.4 45.7Q54.7 49.6 52.3 50.6Q50.0 51.6 52.3 53.3Q54.7 55.1 57.6 55.3Q60.5 55.5 62.9 54.3Q65.2 53.1 66.8 51.4Q68.4 49.6 69.3 47.1Q70.3 44.5 70.3 41.2Q70.3 37.9 69.1 34.6Q68.0 31.2 66.4 29.5Q64.8 27.7 61.3 27.0ZM77.9 21.3Q75.0 21.1 74.2 21.3Q73.4 21.5 73.0 24.8Q72.7 28.1 74.6 32.0Q76.6 35.9 76.6 40.6Q76.6 45.3 75.0 49.6Q73.4 53.9 70.7 56.4Q68.0 59.0 72.3 60.4Q76.6 61.7 80.3 61.7Q84.0 61.7 86.3 60.9Q88.7 60.2 91.8 57.4Q94.9 54.7 97.3 48.4Q99.6 42.2 96.5 36.3Q93.4 30.5 90.8 27.7Q88.3 25.0 84.6 23.2Q80.9 21.5 77.9 21.3ZM68.8 22.9Q68.8 19.5 66.8 16.2Q64.8 12.9 61.7 10.4Q58.6 7.8 54.3 6.2Q50.0 4.7 46.1 4.7Q42.2 4.7 38.3 6.4Q34.4 8.2 30.9 11.7Q27.3 15.2 25.6 18.8Q23.8 22.3 23.6 26.2Q23.4 30.1 24.2 31.4Q25.0 32.8 30.5 28.5Q35.9 24.2 46.1 22.7Q56.2 21.1 60.0 21.7Q63.7 22.3 66.2 24.2Q68.8 26.2 68.8 22.9Z"/></svg> Following <strong>${followedAuthors.size}</strong> creator(s)`;
    } else if (activeTab === 'favorites') {
      toolbarInfo.innerHTML = `♥ <strong>${favoriteIds.size}</strong> saved character(s)`;
    }
  }
}

function showSkeletons(count = 5) {
  clearRenderedCards();
  emptyState.style.display = 'none';
  errorState.style.display = 'none';
  for (let i = 0; i < count; i++) {
    const skel = document.createElement('div');
    skel.className = 'skeleton-card';
    botsGrid.insertBefore(skel, emptyState);
  }
}

function clearRenderedCards() {
  botsGrid.querySelectorAll('.bot-card, .skeleton-card').forEach(el => el.remove());
}

const feedCards=new Map();
function feedCard(char){
  const cached=feedCards.get(char.id);
  if(cached&&cached.liked===favoriteIds.has(char.id)&&['updatedAt','name','author','cardColor','status','messagesCount','bioHtml','avatarUrl'].every(key=>cached.data[key]===char[key])&&JSON.stringify(cached.data.tags)===JSON.stringify(char.tags)){

    return cached.element;
  }
  const element=createCardElement(char);
  if(feedCards.size>=72)feedCards.delete(feedCards.keys().next().value);
  feedCards.set(char.id,{data:char,liked:favoriteIds.has(char.id),element});
  return element;
}
function createCardElement(char, options = {}) {
  const { usePersonalColor = false } = options;
  const isFav = favoriteIds.has(char.id);


  const article = document.createElement('article');
  article.className = 'bot-card';
  article.tabIndex=0;
  article.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target===article)navigateToBotPage(char)});
  article.dataset.id = char.id;

  const eventColor = getEventColorForTags(char.tags);
  const appliedColor = usePersonalColor ? char.cardColor : eventColor;
  if (appliedColor) {
    article.style.setProperty('--card-bg', appliedColor);
    if (isLightColor(appliedColor)) article.classList.add('is-light-card');
  }

  // Keep the portrait area empty until the deferred image arrives.
  const coverContent = char.avatarUrl
    ? `<img src="${escapeHtml(char.avatarUrl)}" alt="${escapeHtml(char.name)}" loading="lazy" decoding="async" />`
    : '<div class="portrait-symbol" aria-hidden="true"></div>';

  const tagsHtml = (char.tags || []).slice(0, 6).map(tag => {
    const clean = tag.replace(/^#/, '');
    const isEvent = Boolean(EVENT_TAG_THEMES[clean.toLowerCase()]);
    return `<span role="link" tabindex="0" data-tag-link="${escapeHtml(RosethornTagVisual.href(tag))}" class="tag ${isEvent ? 'event-tag' : ''}">${RosethornTagVisual.label(clean,char.emojis?.[tag])}</span>`;
  }).join('');

  article.addEventListener('click',e=>{const link=e.target.closest('[data-tag-link]');if(link){e.stopImmediatePropagation();location.assign(link.dataset.tagLink)}});
  article.addEventListener('keydown',e=>{const link=e.target.closest('[data-tag-link]');if(link&&['Enter',' '].includes(e.key)){e.preventDefault();e.stopPropagation();location.assign(link.dataset.tagLink)}});
  article.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.dataset.tagLink){e.stopImmediatePropagation();location.assign(e.target.dataset.tagLink)}});
  article.innerHTML = `
    <div class="bot-cover">
      <span class="msg-badge" title="Total messages">${RT.messageIcon} ${formatCount(char.messagesCount)}</span>

      ${coverContent}
      <button class="favorite ${isFav ? 'is-favorite' : ''}" type="button"
        aria-label="${isFav ? 'Remove' : 'Add'} ${escapeHtml(char.name)} ${isFav ? 'from' : 'to'} favorites"
        aria-pressed="${isFav}">${isFav ? '♥' : '♡'}</button>
    </div>
    <div class="bot-info">
      <div class="bot-title-row">
        <h3 class="bot-title">${escapeHtml(char.name)}</h3>
      </div>
      <div class="author-row">
        <button type="button" class="bot-author-btn" data-author-link="@${escapeHtml(char.author || 'anon')}">
          by @${escapeHtml(char.author || 'anon')}
        </button>
      </div>
      ${RT.cardBio(char,'bot-desc')}
      <div class="tags">${tagsHtml}</div>
      <div class="rt-card-token-count" title="Estimated permanent tokens · Personality + Scenario">${RT.characterTokenLabel(char.permanentTokens)}</div>
    </div>
  `;

  RT.cover(char,article.querySelector('.portrait-symbol'));
  article.addEventListener('click', () => navigateToBotPage(char));

  article.querySelector('.bot-author-btn').addEventListener('click', e => {
    e.stopPropagation();
    openAuthorProfile(char.author);
  });

  const favBtn = article.querySelector('.favorite');
  if(char.status==='scheduled')favBtn.style.display='none';
  favBtn.addEventListener('click', e => {
    e.stopPropagation();
    toggleFavorite(char.id);
  });

  RT.markCharacterTag?.(article,char);
  return article;
}

async function toggleFavorite(charId) {
  const res=await fetch('/api/characters/'+encodeURIComponent(charId)+'/like',{method:'POST'});
  if(!res.ok)return showToast('Could not update like.');
  const nowFav=(await res.json()).liked;
  if (nowFav) favoriteIds.add(charId);
  else favoriteIds.delete(charId);
  persistUserSets();
  updateCounters();
  renderSubTabs();
  renderFeed();
  showToast(nowFav ? 'Added to favorites' : 'Removed from favorites');
}

async function refreshFollowedAuthors() {
  followedAuthors = new Set();
  if (currentUser) {
    try { followedAuthors = new Set(await window.RosethornFollowing.list()); }
    catch (_) { /* A missing subscription service leaves the list empty. */ }
  }
  updateCounters();
  if(activeTab==='following')renderFeed();
}

async function toggleFollowAuthor(author) {
  author = window.RosethornFollowing.normalize(author);
  if (!currentUser) {
    setAuthMode('login');
    openModal(loginModal);
    return false;
  }
  const nowFollow = !followedAuthors.has(author);
  try { await window.RosethornFollowing.set(author, nowFollow); }
  catch (_) { showToast('Could not update your subscription.'); return false; }
  if (nowFollow) followedAuthors.add(author);
  else followedAuthors.delete(author);
  persistUserSets();
  updateCounters();
  renderSubTabs();
  renderFeed();
  showToast(nowFollow ? `Following @${author}` : `Unfollowed @${author}`);
  return true;
}

// =========================================================================
// AUTHOR PREVIEW MODAL (TOP 3 MOST POPULAR BOTS + LINK TO FULL PROFILE)
// =========================================================================
const authorProfileModal = document.getElementById('authorProfileModal');
const authorProfileContent = document.getElementById('authorProfileContent');

function openCreatorReport(username){
  const dialog=document.createElement('dialog');dialog.className='rt-creator-report';dialog.innerHTML='<form method="dialog"><h3>Report creator</h3><label>Reason<select required><option>Harassment or hate speech</option><option>Inappropriate or prohibited content</option><option>Spam or scam</option><option>Impersonation or stolen work</option><option>Other</option></select></label><label>Details<textarea maxlength="1000" rows="3" placeholder="Describe the issue"></textarea></label><p role="status"></p><div><button type="button" class="btn btn-secondary">Cancel</button><button type="submit" class="btn btn-primary">Send report</button></div></form>';
  document.body.append(dialog);dialog.querySelector('button[type=button]').onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.querySelector('form').onsubmit=async e=>{e.preventDefault();const send=dialog.querySelector('button[type=submit]');send.disabled=true;const status=dialog.querySelector('[role=status]');try{const r=await fetch('/api/reports',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({targetUsername:username,reason:dialog.querySelector('select').value,details:dialog.querySelector('textarea').value.trim()})});if(!r.ok)throw Error();status.textContent='Report sent to moderation.';send.textContent='Sent';setTimeout(()=>dialog.close(),1000);}catch{status.textContent='Could not send report. Please try again.';send.disabled=false;}};dialog.showModal();
}

async function openAuthorProfile(author) {
  const isFollowing = followedAuthors.has(window.RosethornFollowing.normalize(author));
  const profileHref = ROUTES.authorPage(author);

  authorProfileContent.innerHTML = `
    <div>
      <div class="author-banner">
        <div class="author-id">
          <div class="author-avatar">${escapeHtml((author || '?')[0].toUpperCase())}</div>
          <div>
            <h3 id="authorModalName" style="margin:0;">@${escapeHtml(author)}</h3>
            <div style="font-size:12px; color:var(--sage); margin-top:2px;">Loading creator profile...</div>
          </div>
        </div>
        <button class="modal-close" type="button" data-close-author aria-label="Close">×</button>
      </div>
      <div class="author-modal-grid">
        <div class="skeleton-card" style="height:260px;"></div>
        <div class="skeleton-card" style="height:260px;"></div>
        <div class="skeleton-card" style="height:260px;"></div>
      </div>
    </div>
  `;
  authorProfileContent.querySelector('[data-close-author]').addEventListener('click', closeModals);
  openModal(authorProfileModal);

  try {
    const profile = await fetchAuthorPreviewFromDB(author);

    authorProfileContent.innerHTML = `
      <div>
        <div class="author-banner">
          <div class="author-id">
            <div class="author-avatar">${escapeHtml((profile.username || '?')[0].toUpperCase())}</div>
            <div>
              <h3 id="authorModalName" style="margin:0;">@${escapeHtml(profile.username)}</h3>
              <div style="font-size:12px; color:var(--sage); margin-top:2px;">
                ${profile.totalBots} character(s) · ${RT.messageIcon} ${formatCount(profile.totalMessages)} total messages
              </div>
            </div>
          </div>
          <div class="author-banner-actions">
            <button type="button" class="btn btn-secondary author-mod-icon" id="authorModalBlock" title="Block creator" aria-label="Block creator" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/></svg></button>
            <button type="button" class="btn btn-secondary author-mod-icon" id="authorModalReport" title="Report creator" aria-label="Report creator" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4m0 1c5-4 9 4 14 0v11c-5 4-9-4-14 0"/></svg></button>
            <button type="button" class="btn ${isFollowing ? 'btn-secondary' : 'btn-primary'}" id="authorModalFollowBtn" style="min-height:38px; padding:0 16px;">
              ${isFollowing ? '<svg class="rt-rose-bud" viewBox="0 0 100 100" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M93.6 70.3Q93.8 64.1 92.4 63.7Q91.0 63.3 87.9 64.8Q84.8 66.4 80.7 66.6Q76.6 66.8 70.7 65.2Q64.8 63.7 63.1 67.4Q61.3 71.1 63.7 73.4Q66.0 75.8 66.6 80.1Q67.2 84.4 64.8 89.1Q62.5 93.8 67.6 94.3Q72.7 94.9 80.9 92.0Q89.1 89.1 91.2 82.8Q93.4 76.6 93.6 70.3ZM16.6 50.4Q12.1 52.7 10.0 56.8Q7.8 60.9 7.6 64.8Q7.4 68.8 10.2 80.1Q12.9 91.4 29.5 93.4Q46.1 95.3 52.1 92.4Q58.2 89.5 60.0 85.7Q61.7 82.0 61.5 78.1Q61.3 74.2 53.5 74.6Q45.7 75.0 42.0 74.0Q38.3 73.0 32.6 68.8Q27.0 64.5 24.0 56.2Q21.1 48.0 16.6 50.4ZM45.7 35.4Q45.3 34.8 43.8 35.7Q42.2 36.7 41.6 38.3Q41.0 39.8 41.2 41.2Q41.4 42.6 42.6 44.3Q43.8 46.1 45.1 46.7Q46.5 47.3 47.7 47.3Q48.8 47.3 51.0 45.9Q53.1 44.5 53.7 43.4Q54.3 42.2 54.3 40.4Q54.3 38.7 53.3 37.3Q52.3 35.9 51.6 35.9Q50.8 35.9 51.2 37.7Q51.6 39.5 51.4 40.2Q51.2 41.0 50.6 41.4Q50.0 41.8 48.4 41.8Q46.9 41.8 45.9 40.8Q44.9 39.8 45.5 37.9Q46.1 35.9 45.7 35.4ZM44.9 28.5Q41.0 27.3 37.3 28.9Q33.6 30.5 30.9 33.4Q28.1 36.3 27.1 39.1Q26.2 41.8 26.4 46.7Q26.6 51.6 30.7 58.4Q34.8 65.2 38.5 67.2Q42.2 69.1 46.3 69.3Q50.4 69.5 53.3 67.8Q56.2 66.0 56.2 63.3Q56.2 60.5 50.6 58.4Q44.9 56.2 42.2 53.5Q39.5 50.8 37.5 46.7Q35.5 42.6 35.7 39.6Q35.9 36.7 37.5 34.8Q39.1 32.8 43.9 31.2Q48.8 29.7 44.9 28.5ZM17.8 29.3Q17.6 26.6 15.4 26.6Q13.3 26.6 11.1 27.3Q9.0 28.1 4.5 31.2Q0.0 34.4 1.0 39.3Q2.0 44.1 3.1 46.3Q4.3 48.4 5.7 49.4Q7.0 50.4 10.0 48.6Q12.9 46.9 15.4 46.3Q18.0 45.7 18.9 41.4Q19.9 37.1 18.9 34.6Q18.0 32.0 17.8 29.3ZM61.3 27.0Q57.8 26.2 56.2 27.0Q54.7 27.7 54.5 28.9Q54.3 30.1 56.8 33.2Q59.4 36.3 59.8 39.1Q60.2 41.8 57.4 45.7Q54.7 49.6 52.3 50.6Q50.0 51.6 52.3 53.3Q54.7 55.1 57.6 55.3Q60.5 55.5 62.9 54.3Q65.2 53.1 66.8 51.4Q68.4 49.6 69.3 47.1Q70.3 44.5 70.3 41.2Q70.3 37.9 69.1 34.6Q68.0 31.2 66.4 29.5Q64.8 27.7 61.3 27.0ZM77.9 21.3Q75.0 21.1 74.2 21.3Q73.4 21.5 73.0 24.8Q72.7 28.1 74.6 32.0Q76.6 35.9 76.6 40.6Q76.6 45.3 75.0 49.6Q73.4 53.9 70.7 56.4Q68.0 59.0 72.3 60.4Q76.6 61.7 80.3 61.7Q84.0 61.7 86.3 60.9Q88.7 60.2 91.8 57.4Q94.9 54.7 97.3 48.4Q99.6 42.2 96.5 36.3Q93.4 30.5 90.8 27.7Q88.3 25.0 84.6 23.2Q80.9 21.5 77.9 21.3ZM68.8 22.9Q68.8 19.5 66.8 16.2Q64.8 12.9 61.7 10.4Q58.6 7.8 54.3 6.2Q50.0 4.7 46.1 4.7Q42.2 4.7 38.3 6.4Q34.4 8.2 30.9 11.7Q27.3 15.2 25.6 18.8Q23.8 22.3 23.6 26.2Q23.4 30.1 24.2 31.4Q25.0 32.8 30.5 28.5Q35.9 24.2 46.1 22.7Q56.2 21.1 60.0 21.7Q63.7 22.3 66.2 24.2Q68.8 26.2 68.8 22.9Z"/></svg> Unfollow' : '+ Follow'}
            </button>
            <a class="btn btn-secondary" href="${escapeHtml(profileHref)}" id="goAuthorProfileLink" style="min-height:38px; padding:0 16px;">
              Full Profile →
            </a>
            <button class="modal-close" type="button" data-close-author aria-label="Close">×</button>
          </div>
        </div>
        <div class="author-modal-head-label">
          <span class="section-kicker" style="margin:0;">Top 3 Most Popular Characters</span>
          <span style="font-size:11.5px; color:var(--sage);">Click any card to open bot page</span>
        </div>
        <div class="author-modal-grid" id="authorBotsGrid"></div>
      </div>
    `;

    // Keep the initial as a fallback until the actual profile avatar loads.
    const avatar = authorProfileContent.querySelector('.author-avatar');
    if(avatar){avatar.dataset.rtAvatarOwner=String(profile.username||author);avatar.dataset.rtAvatarShape='square';}
    if (profile.avatarUrl && avatar) {
      const portrait = new Image();
      portrait.alt = '';
      portrait.decoding = 'async';
      portrait.addEventListener('load', () => {for(const node of [...avatar.childNodes])if(node.nodeType===3)node.remove();avatar.prepend(portrait);}, { once: true });
      portrait.src = profile.avatarUrl;
    }

    const grid = authorProfileContent.querySelector('#authorBotsGrid');
    if (!profile.topBots.length) {
      grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:32px; color:var(--sage); font-size:13px;">No public characters yet.</div>`;
    } else {
      profile.topBots.forEach(bot => {
        grid.appendChild(createCardElement(bot, { usePersonalColor: true }));
      });
    }

    authorProfileContent.querySelector('[data-close-author]').addEventListener('click', closeModals);
    const block=authorProfileContent.querySelector('#authorModalBlock'),report=authorProfileContent.querySelector('#authorModalReport');
    const member=await fetch('/api/auth/me',{credentials:'include'}).then(r=>r.ok?r.json():null).catch(()=>null);
    if(!authorProfileContent.contains(block))return;
    if(member&&String(member.username||member.user?.username||'').toLowerCase()!==String(profile.username).toLowerCase()&&RT.owner()!=='guest'){
      block.hidden=report.hidden=false;
      block.onclick=async()=>{if(!await RT.ask('Block creator?',`Hide @${profile.username} and their content from your catalog and feed?`,'Block'))return;block.disabled=true;try{const r=await fetch('/api/users/'+encodeURIComponent(profile.username)+'/block',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(!r.ok)throw Error();closeModals();location.reload();}catch{block.disabled=false;block.title='Could not block creator. Try again.';block.setAttribute('aria-label',block.title);}};
      report.onclick=()=>openCreatorReport(profile.username);
    }
    authorProfileContent.querySelector('#authorModalFollowBtn').addEventListener('click', async event => {
      const button = event.currentTarget;
      button.disabled = true;
      if (await toggleFollowAuthor(author)) openAuthorProfile(author);
      else button.disabled = false;
    });
  } catch (err) {
    console.error('Failed to load author preview:', err);
    authorProfileContent.innerHTML = `
      <div style="padding:28px; text-align:center; color:var(--muted);">
        <strong style="display:block; color:var(--text); margin-bottom:8px;">Could not load @${escapeHtml(author)}</strong>
        <button type="button" class="btn btn-secondary" data-close-author>Close</button>
      </div>
    `;
    authorProfileContent.querySelector('[data-close-author]').addEventListener('click', closeModals);
  }
}

let activeHeroSide = 0, heroTurn = 0;

function setHeroSide(sideIndex) {
  const stage=document.getElementById('heroFlipStage');
  if(!stage)return;
  const faces=[...stage.querySelectorAll('.hero-face')],count=faces.length;
  if(!count)return;
  const normalized=((Number(sideIndex)%count)+count)%count;
  let delta=(normalized-activeHeroSide+count)%count;
  if(delta>count/2)delta-=count;
  heroTurn+=delta*180;
  stage.dataset.previous=String(activeHeroSide);
  activeHeroSide=normalized;
  stage.dataset.side=String(normalized);
  stage.style.setProperty('--hero-turn',heroTurn+'deg');
  faces.forEach((face,i)=>{
    const active=i===normalized;
    face.toggleAttribute('inert',!active);
    face.setAttribute('aria-hidden',String(!active));
  });
  document.querySelectorAll('#heroDots .hero-dot').forEach(dot => {
    const isCurrent = Number(dot.dataset.heroSide) === normalized;
    dot.classList.toggle('is-active', isCurrent);
    dot.setAttribute('aria-selected', String(isCurrent));
  });
}

(function initHeroFlipCard() {
  setHeroSide(0);
  const stage = document.getElementById('heroFlipStage');
  if (stage) {
    stage.addEventListener('click', e => {
      // Allow clicking DonationAlerts/Discord links on side 2 without stealing navigation
      if (e.target.closest('a')) return;
      setHeroSide(activeHeroSide + 1);
    });
    stage.addEventListener('keydown', e => {
      if (e.target===stage && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        setHeroSide(activeHeroSide + 1);
      }
    });
  }
  document.querySelectorAll('#heroDots .hero-dot').forEach(dot => {
    dot.addEventListener('click', e => {
      e.stopPropagation();
      setHeroSide(Number(dot.dataset.heroSide));
    });
  });
})();

function pickCharacterOfTheWeek(list) {
  list=list?.filter(c=>c.status!=='scheduled');
  if (!Array.isArray(list) || !list.length) return null;
  const explicit = list.find(c => c && c.isSpotlight);
  if (explicit) return explicit;

  const cutoff = Date.now() - 7 * DAYS;
  const scored = list.map(c => {
    const weeklyChats = Number(c.chats7d ?? c.chats_7d ?? c.weeklyChats ?? c.chatsCount ?? 0) || 0;
    const weeklyMsgs = Number(c.messages7d ?? c.messages_7d ?? c.weeklyMessages ?? c.messagesCount ?? 0) || 0;
    const pubTime = c.publishedAt ? new Date(c.publishedAt).getTime() : 0;
    const isRecent7d = pubTime >= cutoff;
    return {
      char: c,
      isRecent7d,
      weeklyChats,
      weeklyMsgs,
      combinedScore: weeklyChats * 10 + weeklyMsgs
    };
  });

  const recentPool = scored.filter(item => item.isRecent7d);
  const pool = recentPool.length ? recentPool : scored;
  pool.sort((a, b) => {
    if (b.weeklyChats !== a.weeklyChats) return b.weeklyChats - a.weeklyChats;
    if (b.weeklyMsgs !== a.weeklyMsgs) return b.weeklyMsgs - a.weeklyMsgs;
    return b.combinedScore - a.combinedScore;
  });
  return pool[0]?.char || null;
}

function renderSpotlight(list) {
  const spotCard = document.getElementById('spotlightCard');
  const spotAvatar = document.getElementById('spotAvatar');
  const featured = pickCharacterOfTheWeek(list);
  if (!featured) {
    spotAvatar.innerHTML = ROSE_BUD_SVG;
    document.getElementById('spotName').textContent = 'No featured character yet';
    document.getElementById('spotDesc').textContent = 'Top character by 7-day chats and messages from your database will appear here.';
    spotCard.style.cursor = 'default';
    spotCard.onclick = null;
    return;
  }
  if (featured.avatarUrl) {
    spotAvatar.innerHTML = `<img src="${escapeHtml(featured.avatarUrl)}" alt="${escapeHtml(featured.name)}" />`;
  } else {
    const placeholder=document.createElement('span');
    placeholder.setAttribute('aria-hidden','true');
    spotAvatar.replaceChildren(placeholder);RT.cover(featured,placeholder);
  }
  document.getElementById('spotName').textContent = featured.name;
  const chats7d = Number(featured.chats7d ?? featured.chats_7d ?? featured.weeklyChats ?? featured.chatsCount ?? 0) || 0;
  const msgs7d = Number(featured.messages7d ?? featured.messages_7d ?? featured.weeklyMessages ?? featured.messagesCount ?? 0) || 0;
  const tags = (featured.tags || []).filter(tag =>
    siteDbTagsIndex.get(tag.toLowerCase())?.isCore || featured.emojis?.[tag]
  ).slice(0, 4);
  const desc = document.getElementById('spotDesc');
  desc.replaceChildren();
  if (tags.length) {
    const row = document.createElement('span');
    row.className = 'tags';
    for (const tag of tags) {
      const chip = document.createElement('span');
      chip.className = 'tag';
      chip.innerHTML = RosethornTagVisual.label(tag, featured.emojis?.[tag] || siteDbTagsIndex.get(tag.toLowerCase())?.emoji);
      row.append(chip);
    }
    desc.append(row);
  }
  if (chats7d || msgs7d) desc.append(`${formatCount(chats7d)} chats · ${formatCount(msgs7d)} msgs · `);
  const tokens=document.createElement('span');tokens.textContent=RT.characterTokenLabel(featured.permanentTokens);tokens.title='Estimated permanent tokens · Personality + Scenario';desc.append(tokens);
  spotCard.style.cursor = 'pointer';
  spotCard.onclick = e => {
    e.stopPropagation();
    navigateToBotPage(featured);
  };
}
let feedPage=1,feedFilters='',feedPageSize=0,feedRenderVersion=0,renderedFeedKey='';
const feedPages=document.createElement('nav');
feedPages.hidden=true;
botsGrid.after(feedPages);
async function renderFeed() {
  const version=++feedRenderVersion;
  const query = searchInput.value.trim().toLocaleLowerCase('en');
  const cfg = TAB_CONFIG[activeTab];

  sectionKicker.textContent = cfg.kicker;
  botsHeading.textContent = cfg.title[activePeriod] || cfg.title.all;
  sectionSub.textContent = cfg.sub;
  if(selectedHomeTags.size){botsHeading.textContent='Characters · '+[...selectedHomeTags.values()].map(t=>RosethornTagVisual.normalize(t.name)).join(' + ');sectionSub.textContent='Characters matching the selected tags.';}

  if(!lastFeed){feedPages.hidden=true;return;}
  let list = characters.filter(char => {
    if(char.status==='scheduled'&&!['trending','new'].includes(activeTab))return false;
    if (query) {
      const haystack = [char.name, char.author, ...(char.tags || [])].join(' ').toLocaleLowerCase('en');
      if (!Routes.matches([haystack,char.authorDisplayName],query)) return false;
    }
    if (selectedHomeTags.size) {
      const charTagsLower = new Set((char.tags || []).map(RosethornTagVisual.key));
      for (const [tagKey, info] of selectedHomeTags.entries()) {
        const equivalence=t=>t.replace(/[-_\s]/gu,'');const matchesTag=[...charTagsLower].some(t=>equivalence(t)===equivalence(tagKey)) || (info.aliases || []).some(a => charTagsLower.has(a));
        if (!matchesTag) return false;
      }
    }
    if (activeTab === 'trending' || activeTab === 'popular') {
      return (!selectedHomeTags.size&&!!query) || matchesTimeframe(char.publishedAt, activePeriod);
    }
    if (activeTab === 'following') {
      return followedAuthors.has(window.RosethornFollowing.normalize(char.author));
    }
    if (activeTab === 'favorites') {
      return favoriteIds.has(char.id);
    }
    if (activeTab === 'new') {
      return (char.messagesCount || 0) < NEW_BOT_MAX_MESSAGES && matchesTimeframe(char.publishedAt, '7d');
    }
    return true;
  });

  list.sort((a, b) => {
    if (activeSort === 'messages_desc') return (b.messagesCount || 0) - (a.messagesCount || 0);
    if (activeSort === 'messages_asc') return (a.messagesCount || 0) - (b.messagesCount || 0);
    if (activeSort === 'published_desc') return new Date(b.publishedAt) - new Date(a.publishedAt);
    if (activeSort === 'published_asc') return new Date(a.publishedAt) - new Date(b.publishedAt);
    return 0;
  });

  if (activeTab === 'new' && activeSort === 'published_desc') {
    list.sort((a, b) => (a.impressions || 0) - (b.impressions || 0));
  }

  const filters=JSON.stringify([activeTab,activePeriod,activeSort,query,...selectedHomeTags.keys()]);
  const size=RT.characterPageSize(botsGrid);
  if(filters!==feedFilters)feedPage=1;
  else if(feedPageSize&&feedPageSize!==size)feedPage=Math.floor((feedPage-1)*feedPageSize/size)+1;
  feedFilters=filters;
  feedPageSize=size;
  if(activeTab==='favorites')toolbarInfo.textContent='♥ '+new Intl.NumberFormat('en-US').format(list.length)+' saved character'+(list.length===1?'':'s');
  feedPage=Math.max(1,Math.min(feedPage,Math.max(1,Math.ceil(list.length/size))));
  const wanted=list.slice((feedPage-1)*size,feedPage*size),featured=pickCharacterOfTheWeek(characters);
  const renderKey=JSON.stringify([filters,feedPage,size,list.length,...wanted.map(c=>[c.id,c.updatedAt,c.messagesCount,favoriteIds.has(c.id)])]);
  const request=featured&&!wanted.some(c=>c.id===featured.id)?[...wanted,featured]:wanted;
  if(renderKey!==renderedFeedKey){showSkeletons(5);feedPages.hidden=true;renderedFeedKey='';}
  try{
    // Do not display a partial catalogue: wait for all selected cards, never for other pages.
    const loaded=await RT.catalogCards(request);
    if(version!==feedRenderVersion)return;
    const byId=new Map(loaded.filter(Boolean).map(c=>[c.id,c]));
    const next=wanted.map(c=>byId.get(c.id)).filter(Boolean).map(feedCard);
    feedPage=RT.characterPages(feedPages,list.length,feedPage,size,n=>{feedPage=n;renderFeed();botsHeading.scrollIntoView({block:'center'});});
    const old=botsGrid.querySelectorAll('.bot-card,.skeleton-card');
    if(old.length!==next.length||next.some((el,i)=>el!==old[i])){
      clearRenderedCards();
      emptyState.before(...next);
    }
    const featuredCard=featured&&byId.get(featured.id);
    renderSpotlight(featuredCard?[featuredCard]:[]);
    emptyState.style.display=next.length?'none':'block';
    errorState.style.display='none';
    renderedFeedKey=renderKey;
  }catch(err){
    if(version!==feedRenderVersion)return;
    console.error('Could not load catalogue page',err);
    clearRenderedCards();feedPages.hidden=true;emptyState.style.display='none';errorState.style.display='block';renderedFeedKey='';
  }
}

window.addEventListener('resize',()=>{if(feedPageSize&&RT.characterPageSize(botsGrid)!==feedPageSize)renderFeed();});

function updateCounters() {
  const favText = favoriteIds.size ? `(${favoriteIds.size})` : '';
  if (tabFavCount) tabFavCount.textContent = favText;
  if (followingCount) followingCount.textContent = followedAuthors.size ? `(${followedAuthors.size})` : '';
}

function updateFeedLink(){
  const query=searchInput.value.trim();
  const u=new URL(location.href);
  if(query)u.searchParams.set('q',query);else u.searchParams.delete('q');
  if(selectedHomeTags.size===1)u.searchParams.set('tag',RosethornTagVisual.normalize([...selectedHomeTags.values()][0].name));else u.searchParams.delete('tag');
  if(activeTab==='trending')u.searchParams.delete('tab');else u.searchParams.set('tab',activeTab);
  if(activePeriod&&activePeriod!==TAB_CONFIG[activeTab].defaultPeriod)u.searchParams.set('period',activePeriod);
  else u.searchParams.delete('period');
  history.replaceState(history.state,'',u);
}
function switchTab(tabId,period) {
  activeTab = tabId;
  const cfg=TAB_CONFIG[tabId];
  activePeriod=visibleFeedPeriods(cfg).some(p=>p.id===period)?period:cfg.defaultPeriod;
  updateFeedLink();
  feedTabButtons.forEach(btn => {
    const isActive = btn.dataset.tab === tabId;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });
  renderSubTabs();
  renderFeed();
}

let loadingFeed=false,lastFeed=0;
async function loadCharacters() {
  if(loadingFeed)return;
  loadingFeed=true;
  if(!characters.length)showSkeletons(5);
  try {
    const loaded=await fetchCharactersFromDB({
      tab: activeTab,
      period: activePeriod,
      sort: activeSort,
      query: ''
    });
    characters=[...new Map(loaded.filter(c=>c?.id).map(c=>[c.id,c])).values()];
    lastFeed=Date.now();
    errorState.style.display='none';
    for(const c of characters)if(typeof c.liked==='boolean')c.liked?favoriteIds.add(c.id):favoriteIds.delete(c.id);
    characters.forEach(c => { if (Array.isArray(c.tags)) mergeDbTagsIntoIndex(c.tags); });
    if(linkedTag){for(const [key,info] of selectedHomeTags)if(siteDbTagsIndex.has(key))selectedHomeTags.set(key,siteDbTagsIndex.get(key));renderHomeSelectedTags();}
    updateCounters();
    renderSubTabs();
    await renderFeed();
  } catch (err) {
    console.error('Database load error:', err);
    if(!characters.length){clearRenderedCards();feedPages.hidden=true;errorState.style.display='block';}
  }finally{loadingFeed=false;}
}
function refreshVisibleFeed(){
  if(!document.hidden&&Date.now()-lastFeed>30000){loadCharacters();refreshFollowedAuthors();}
}
document.addEventListener('visibilitychange',refreshVisibleFeed);
window.addEventListener('pageshow',event=>{if(event.persisted)refreshVisibleFeed();});

// =========================================================================
// EVENTS & MODALS
// =========================================================================
feedTabButtons.forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));

sortSelect.addEventListener('change', () => {
  activeSort = sortSelect.value;
  renderFeed();
});

const headerSearchInput = document.getElementById('headerSearch');
function syncHomeSearch(val) {
  updateFeedLink();
  if (searchInput && searchInput.value !== val) searchInput.value = val;
  if (headerSearchInput && headerSearchInput.value !== val) headerSearchInput.value = val;
  renderFeed();
}
searchInput.addEventListener('input', e => syncHomeSearch(e.target.value));
if (headerSearchInput) {
  headerSearchInput.addEventListener('input', e => syncHomeSearch(e.target.value));
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      headerSearchInput.focus();
    }
  });
}
const urlQueryQ = new URLSearchParams(window.location.search).get('q');
if (urlQueryQ) {
  if (searchInput) searchInput.value = urlQueryQ;
  if (headerSearchInput) headerSearchInput.value = urlQueryQ;
}
document.getElementById('retryLoad').addEventListener('click', loadCharacters);

const homeTagInput = document.getElementById('homeTagInput');
const homeTagDropdown = document.getElementById('homeTagDropdown');
const homeCoreToggleBtn = document.getElementById('homeCoreToggleBtn');
const homeCoreDrawer = document.getElementById('homeCoreDrawer');
const homeSelectedTagsEl = document.getElementById('homeSelectedTags');

if (homeTagInput && homeTagDropdown) {
  homeTagInput.addEventListener('focus', () => renderHomeTagDropdown(homeTagInput.value));
  homeTagInput.addEventListener('input', () => renderHomeTagDropdown(homeTagInput.value));
  homeTagInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const firstOpt = homeTagDropdown.querySelector('[data-pick-home-tag]');
      if (firstOpt) {
        toggleHomeTag(firstOpt.dataset.pickHomeTag);
        homeTagInput.value = '';
        homeTagDropdown.classList.remove('open');
      }
    } else if (e.key === 'Escape') {
      homeTagDropdown.classList.remove('open');
    }
  });
  homeTagDropdown.addEventListener('mousedown', e => {
    const btn = e.target.closest('[data-pick-home-tag]');
    if (!btn) return;
    e.preventDefault();
    toggleHomeTag(btn.dataset.pickHomeTag);
    homeTagInput.value = '';
    homeTagDropdown.classList.remove('open');
  });
  homeTagInput.addEventListener('blur', () => {
    setTimeout(() => homeTagDropdown.classList.remove('open'), 150);
  });
}

if (homeCoreToggleBtn && homeCoreDrawer) {
  homeCoreToggleBtn.addEventListener('click', () => {
    const willOpen = !homeCoreDrawer.classList.contains('open');
    homeCoreDrawer.classList.toggle('open', willOpen);
    homeCoreToggleBtn.setAttribute('aria-expanded', String(willOpen));
    homeCoreToggleBtn.textContent = willOpen ? 'Core Tags ▴' : 'Core Tags ▾';
  });
  homeCoreDrawer.addEventListener('click', e => {
    const btn = e.target.closest('[data-home-core-tag]');
    if (btn) toggleHomeTag(btn.dataset.homeCoreTag);
  });
}

if (homeSelectedTagsEl) {
  homeSelectedTagsEl.addEventListener('click', e => {
    const btn = e.target.closest('[data-remove-home-tag]');
    if (!btn) return;
    const wasKeyboard = e.detail === 0;
    const index = [...homeSelectedTagsEl.querySelectorAll('[data-remove-home-tag]')].indexOf(btn);
    removeHomeTag(btn.dataset.removeHomeTag);
    if (wasKeyboard) {
      const remaining = homeSelectedTagsEl.querySelectorAll('[data-remove-home-tag]');
      (remaining[Math.min(index, remaining.length - 1)] || homeTagInput)?.focus({preventScroll:true});
    }
  });
}

document.getElementById('resetFilters').addEventListener('click', event => {
  event.preventDefault();
  searchInput.value = '';
  if (headerSearchInput) headerSearchInput.value = '';
  if (homeTagInput) homeTagInput.value = '';
  selectedHomeTags.clear();
  renderHomeSelectedTags();
  activeSort = 'messages_desc';
  sortSelect.value = 'messages_desc';
  switchTab('trending');
});

const createModal = document.getElementById('createModal');
const loginModal = document.getElementById('loginModal');
function openModal(modal) {
  modal.classList.add('open');
  if(modal===loginModal)requestAnimationFrame(()=>ensureCheck());
  document.body.style.overflow = 'hidden';
  const first = modal.querySelector('input');
  if (first) setTimeout(() => first.focus(), 50);
}
function closeModals() {
  document.querySelectorAll('.modal-backdrop').forEach(modal => modal.classList.remove('open'));
  document.body.style.overflow = '';
}
document.querySelectorAll('[data-open-create]').forEach(button => button.addEventListener('click', event => {
  event.preventDefault();
  openModal(createModal);
  closeMobileNav();
}));
document.querySelectorAll('[data-open-login]').forEach(button => button.addEventListener('click', () => {
  setAuthMode('login');
  openModal(loginModal);
}));
document.querySelectorAll('[data-close-modal]').forEach(button => button.addEventListener('click', closeModals));
document.querySelectorAll('.modal-backdrop').forEach(backdrop => backdrop.addEventListener('click', event => { if (backdrop!==loginModal && event.target === backdrop) closeModals(); }));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !(loginModal.classList.contains('open') && event.target.matches('input'))) {
    closeModals();
    closeHeaderPopovers();
    closeMobileNav();
  }
});

// =========================================================================
// HEADER POPOVERS: NOTIFICATIONS DRAWER & PROFILE DROPDOWN MENU
// =========================================================================
const notifPopoverWrap = document.getElementById('notifPopoverWrap');
const notifBtn = document.getElementById('notifBtn');
const notifDrawer = document.getElementById('notifDrawer');
const notifBadge = document.getElementById('notifBadge');
const notifUnreadCount = document.getElementById('notifUnreadCount');
const notifList = document.getElementById('notifList');
const avatarPopoverWrap = document.getElementById('avatarPopoverWrap');
const avatarMenuBtn = document.getElementById('avatarMenuBtn');
const avatarTriggerImg = document.getElementById('avatarTriggerImg');
const avatarTriggerLabel = document.getElementById('avatarTriggerLabel');
const profileDropdown = document.getElementById('profileDropdown');
const profileMenuAvImg = document.getElementById('profileMenuAvImg');
const profileMenuAvLabel = document.getElementById('profileMenuAvLabel');
const profileMenuName = document.getElementById('profileMenuName');
const profileMenuSub = document.getElementById('profileMenuSub');
const profileAuthActionBtn = document.getElementById('profileAuthActionBtn');
const profileAuthActionLabel = document.getElementById('profileAuthActionLabel');

let notifFilter = 'all';
let notifications = [];
    let notificationBusy = false;
    let notificationRevision = 0;
    let inboxFetchSequence = 0;
    function setNotificationStatus(message){
      const el=document.getElementById('notifStatus');
      if(el)el.textContent=message;
    }
    async function mutateInbox(action,item){
      if(notificationBusy)return;
      notificationBusy=true;notificationRevision++;
      setNotificationStatus(action==='mark'?'Marking as read…':'Deleting…');
      renderNotifications();
      try{
        if(action==='clear'){
          await RT.clear();
          notifications=[];
        }else if(action==='delete'){
          await RT.deleteNotification(item.id);
          notifications=notifications.filter(n=>n.id!==item.id);
        }else{
          await RT.markAll();
          notifications.forEach(n=>{n.unread=false});
        }
        setNotificationStatus('Activity updates');
      }catch(error){
        setNotificationStatus(action==='mark'?'Could not mark as read. Try again.':'Could not delete. Try again.');
      }finally{
        notificationBusy=false;notificationRevision++;
        renderNotifications();
        refreshInbox();
      }
    }

async function fetchNotificationsFromDB() {
  if (!DB_CONFIG.notificationsUrl || !currentUser) return [];
  try {
    const res = await fetch(DB_CONFIG.notificationsUrl, {
      headers: DB_CONFIG.headers,
      credentials: 'include'
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data) ? data : (data.notifications || data.data || []);
  } catch (err) {
    console.info('Notifications DB endpoint not connected yet:', err);
    return null;
  }
}

function closeHeaderPopovers() {
  notifDrawer.classList.remove('open');
  notifBtn.classList.remove('is-open');
  notifBtn.setAttribute('aria-expanded', 'false');
  profileDropdown.classList.remove('open');
  avatarMenuBtn.classList.remove('is-open');
  avatarMenuBtn.setAttribute('aria-expanded', 'false');
}

function renderNotifications() {
  const unreadTotal = notifications.filter(n => n.unread).length;
  notifBadge.textContent = unreadTotal > 9 ? '9+' : String(unreadTotal);
  notifBadge.classList.toggle('hidden', unreadTotal === 0);
  notifUnreadCount.textContent = unreadTotal ? `${unreadTotal} new` : 'All caught up';

  const visible = notifFilter === 'unread'
    ? notifications.filter(n => n.unread)
    : notifications;

  const scrollTop=notifList.scrollTop;
      for(const id of ['clearNotifsBtn','markAllReadBtn']){
        const action=document.getElementById(id);
        if(action)action.disabled=notificationBusy||!notifications.length;
      }
   if (!visible.length) {
    notifList.innerHTML = `<div class="notif-empty">${notifFilter === 'unread' ? 'No unread notifications.' : 'No notifications yet.'}</div>`;
    return;
  }

  // Update existing rows in place so their custom Shadow DOM and animations survive.
  const existing=new Map([...notifList.children].filter(n=>n._rtNoticeKey).map(n=>[n._rtNoticeKey,n]));
  const ordered=[];
  visible.forEach((item,index) => {
    const key=item.id?'id:'+item.id:'row:'+index+':'+String(item.text||'');
    const signature=JSON.stringify({...item,unread:undefined,time:undefined});
    let row=existing.get(key);
    if(row&&row._rtNoticeSignature===signature){
      row._rtNoticeItem=item;
      const btn=row.querySelector('.notif-item');
      btn.classList.toggle('is-unread',!!item.unread);
      const time=btn.querySelector('.notif-item-time');if(time&&time.textContent!==String(item.time||''))time.textContent=item.time||'';
      const dot=btn.querySelector('.notif-unread-dot');
      if(item.unread&&!dot){const next=document.createElement('span');next.className='notif-unread-dot';next.setAttribute('aria-label','Unread');btn.append(next);}
      else if(!item.unread&&dot)dot.remove();
      const remove=row.querySelector('.rt-notif-delete');if(remove)remove.disabled=notificationBusy;
      ordered.push(row);return;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `notif-item ${item.unread ? 'is-unread' : ''}${item.targetCharId&&item.avatar ? ' notif-character' : ''}`;
        if(item.notificationOwner||item.avatarOwner)btn.dataset.rtNotificationOwner=String(item.notificationOwner||item.avatarOwner);
    btn.innerHTML = `
      <span class="notif-item-icon" ${item.avatarOwner?`data-rt-avatar-owner="${escapeHtml(item.avatarOwner)}" data-rt-avatar-shape="square"`:''}><img alt="" class="rt-notice-picture ${item.targetCharId?'rt-portrait':''} ${item.avatar ? '' : 'rt-system'}" src="${escapeHtml(item.avatar || 'https://i.postimg.cc/qvBGm0Y6/2.png')}"></span>
      <span class="notif-item-body">
        <p class="notif-item-text">${/^@[^\s]+/.test(item.text||'')?'<span class="rt-notification-name" data-rt-name-owner="'+escapeHtml((item.text||'').match(/^@[^\s]+/)[0].slice(1))+'">'+escapeHtml((item.text||'').match(/^@[^\s]+/)[0])+'</span>'+escapeHtml((item.text||'').replace(/^@[^\s]+/,'')):escapeHtml(item.text||'')}</p>
        <span class="notif-item-time">${escapeHtml(item.time)}</span>
            ${item.commentExcerpt?'<span class="rt-notification-comment">'+escapeHtml(item.commentExcerpt)+'</span>':''}
      </span>
      ${item.unread ? '<span class="notif-unread-dot" aria-label="Unread"></span>' : ''}
    `;
    btn.addEventListener('click', async () => {
          const item=row._rtNoticeItem;
          if(item.id)await RT.read(item.id).catch(()=>{});
          if(item.targetAwards){location.href='profile.html?awards=1';return;}
        if(item.targetCosmetics){location.href='profile.html?customize=cosmetics';return;}
          if(item.targetShop){location.href='shop.html'+(item.shopProductId?'?product='+encodeURIComponent(item.shopProductId):'');return;}
          if(item.pollId){location.href='polls.html';return;}
          if(item.postId&&item.targetAuthor){
            location.href='profile.html?user='+encodeURIComponent(item.targetAuthor)+'#post-'+encodeURIComponent(item.postId);
            return;
          }
      item.unread = false;
      renderNotifications();
      closeHeaderPopovers();
      if (item.targetCharId) {
        const match = characters.find(c => c.id === item.targetCharId);
        if (match) navigateToBotPage(match);
        else window.location.href = ROUTES.botPage(item.targetCharId);
      } else if (item.targetAuthor) {
        openAuthorProfile(item.targetAuthor);
      }
    });
    row=document.createElement('div');
        row._rtNoticeKey=key;row._rtNoticeSignature=signature;row._rtNoticeItem=item;
        row.className='rt-notif-row';
        row.appendChild(btn);
        if(item.id){
          const remove=RT.notificationDeleteButton(()=>mutateInbox('delete',row._rtNoticeItem));
          remove.disabled=notificationBusy;
          row.appendChild(remove);
        }
        try{window.RTCosmetics?.paintNotificationRow?.(row);}catch(error){console.warn('Notification cosmetic skipped:',error.message);}
        ordered.push(row);
      });
      const keep=new Set(ordered);
      for(const child of [...notifList.children])if(!keep.has(child))child.remove();
      ordered.forEach((row,index)=>{if(notifList.children[index]!==row)notifList.insertBefore(row,notifList.children[index]||null);});
      notifList.scrollTop=scrollTop;
}

async function prepareInboxCosmetics(items){
  if(!items.some(n=>n.notificationOwner||n.avatarOwner))return;
  if(!window.RTCosmetics?.prepareNotificationOwners){
    const script=document.getElementById('rtShopCosmeticsScript');
    if(script)await new Promise(resolve=>{
      let timer;
      const done=()=>{clearTimeout(timer);script.removeEventListener('load',done);script.removeEventListener('error',done);resolve();};
      script.addEventListener('load',done,{once:true});script.addEventListener('error',done,{once:true});
      timer=setTimeout(done,1500);
    });
  }
  await window.RTCosmetics?.prepareNotificationOwners?.(items);
}
async function refreshInbox(){
  if(!currentUser||document.hidden||notificationBusy)return;
  const revision=notificationRevision,owner=RT.owner(),sequence=++inboxFetchSequence;
  const stale=()=>revision!==notificationRevision||notificationBusy||RT.owner()!==owner||sequence!==inboxFetchSequence;
  const data=await fetchNotificationsFromDB();
  if(!data||stale())return;
  try{await prepareInboxCosmetics(data);}catch(error){console.warn('Notification cosmetics unavailable:',error.message);}
  if(stale())return;
  notifications=data;renderNotifications();
}
setInterval(refreshInbox,30000);
notifBtn.addEventListener('click', event => {
  refreshInbox();
  event.stopPropagation();
  const willOpen = !notifDrawer.classList.contains('open');
  closeHeaderPopovers();
  closeMobileNav();
  if (willOpen) {
    renderNotifications();
    notifDrawer.classList.add('open');
    notifBtn.classList.add('is-open');
    notifBtn.setAttribute('aria-expanded', 'true');
  }
});

avatarMenuBtn.addEventListener('click', event => {
  event.stopPropagation();
  const willOpen = !profileDropdown.classList.contains('open');
  closeHeaderPopovers();
  closeMobileNav();
  if (willOpen) {
    profileDropdown.classList.add('open');
    avatarMenuBtn.classList.add('is-open');
    avatarMenuBtn.setAttribute('aria-expanded', 'true');
  }
});

document.querySelectorAll('[data-notif-filter]').forEach(btn => {
  btn.addEventListener('click', () => {
    notifFilter = btn.dataset.notifFilter;
    document.querySelectorAll('[data-notif-filter]').forEach(b => b.classList.toggle('active', b === btn));
    renderNotifications();
  });
});

document.getElementById('markAllReadBtn').addEventListener('click',()=>mutateInbox('mark'));
    document.getElementById('clearNotifsBtn').addEventListener('click',()=>mutateInbox('clear'));

document.getElementById('profileMenuUserHeader').addEventListener('click', () => {
  closeHeaderPopovers();
  if (currentUser) window.location.href = ROUTES.profilePage;
  else { setAuthMode('login'); openModal(loginModal); }
});

document.querySelectorAll('[data-profile-action]').forEach(item => {
  item.addEventListener('click', () => {
    closeHeaderPopovers();
    if (item.tagName !== 'A') {
      const action = item.dataset.profileAction;
      if (action === 'following') window.location.assign(ROUTES.followingPage);
      else if (action === 'profile') window.location.assign(ROUTES.profilePage);
      else if (action === 'my-characters') window.location.assign(ROUTES.myCharactersPage);
      else if (action === 'my-chats') window.location.assign(ROUTES.myChatsPage);
      else if (action === 'my-personas') window.location.assign(ROUTES.myPersonasPage);
      else if (action === 'scripts') window.location.assign(ROUTES.scriptsPage);
      else if (action === 'blocks') window.location.assign(ROUTES.blocksPage);
      else if (action === 'settings') window.location.assign(ROUTES.settingsPage);
    }
  });
});

profileAuthActionBtn.addEventListener('click', () => {
  closeHeaderPopovers();
  if (currentUser) {
          RT.logout();
        } else {
    setAuthMode('login');
    openModal(loginModal);
  }
});

document.addEventListener('click', event => {
  if (!event.target.closest('.header-popover-wrap')) {
    closeHeaderPopovers();
  }
  if (!event.target.closest('.site-header')) {
    closeMobileNav();
  }
});

// =========================================================================
// AUTHENTICATION (GOOGLE, DISCORD, EMAIL+PASSWORD + CLOUDFLARE TURNSTILE)
// =========================================================================
let authMode = 'login';
let captcha = '', widget;
let currentUser = null;

const authHeaderSlot = document.getElementById('authHeaderSlot');
const authModalBox = document.getElementById('authModalBox');
const authModeBadge = document.getElementById('authModeBadge');
const authTitle = document.getElementById('authTitle');
const authSub = document.getElementById('authSub');
const authUsernameField = document.getElementById('authUsernameField');
const authUsername = document.getElementById('authUsername');
const authEmail = document.getElementById('authEmail');
const authPassword = document.getElementById('authPassword');
const authConfirmField = document.getElementById('authConfirmField');
const authPasswordConfirm = document.getElementById('authPasswordConfirm');
const authAgeField = document.getElementById('authAgeField');
const authAgeCheck = document.getElementById('authAgeCheck');
const authSubmitBtn = document.getElementById('authSubmitBtn');
const authSwitchCard = document.getElementById('authSwitchCard');
const authSwitchTitle = document.getElementById('authSwitchTitle');
const authSwitchHint = document.getElementById('authSwitchHint');
const authSwitchBtn = document.getElementById('authSwitchBtn');
const cfTurnstileBox = document.getElementById('cfTurnstileBox');
const cfStatus = document.getElementById('cfTurnstileStatus');
function verificationStatus(message){
  cfStatus.textContent=message;
  cfStatus.hidden=!message;
}
function verificationFailed(code){
  captcha='';
  if(String(code)==='110200'){
    verificationStatus('Cloudflare has not authorized this domain: '+location.hostname);
  }else if(['110100','110110'].includes(String(code))){
    verificationStatus('The Cloudflare site key is invalid. Please contact support.');
  }else{
    verificationStatus('Verification failed. Check your connection and retry.');
  }
}
const retryCheck=document.getElementById('retryCheck');
let timeoutCheck,checkVersion=0,scriptLoad,verifiedAt=0;
function loadCheck(){
  if(window.turnstile?.render)return Promise.resolve();
  if(scriptLoad)return scriptLoad;
  scriptLoad=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async=true;
    script.id='turnstile-sdk';
    script.onload=()=>window.turnstile?.ready?window.turnstile.ready(resolve):reject();
    script.onerror=reject;
    document.head.append(script);
  });
  return scriptLoad;
}
function resetTurnstile(){
  checkVersion++;
  clearTimeout(timeoutCheck);
  captcha='';
  if(widget!==undefined){try{window.turnstile.remove(widget)}catch{}}
  widget=undefined;
  cfTurnstileBox.replaceChildren();
  if(!window.turnstile?.render){document.getElementById('turnstile-sdk')?.remove();scriptLoad=null;}
  ensureCheck();
}
async function ensureCheck(){
  if(!loginModal.classList.contains('open'))return;
  if(widget!==undefined){
    if(captcha&&Date.now()-verifiedAt>285000)resetTurnstile();
    return;
  }
  if(!AUTH_CONFIG.turnstileSiteKey)return verificationStatus('Verification unavailable. Contact support.');
  const version=++checkVersion;
  retryCheck.hidden=true;
  verificationStatus('Loading security check…');
  clearTimeout(timeoutCheck);
  timeoutCheck=setTimeout(()=>{
    if(version!==checkVersion||captcha)return;
    verificationStatus('Still waiting for Cloudflare. You can retry without losing your details.');
    retryCheck.hidden=false;
  },12000);
  const failed=code=>{
    if(version!==checkVersion)return;
    clearTimeout(timeoutCheck);
    verificationFailed(code);
    retryCheck.hidden=false;
  };
  try{
    await loadCheck();
    if(version!==checkVersion||!loginModal.classList.contains('open'))return;
    verificationStatus('');
    widget=window.turnstile.render(cfTurnstileBox,{
      sitekey:AUTH_CONFIG.turnstileSiteKey,theme:'dark',size:'flexible',appearance:'always',
      callback:value=>{
        if(version!==checkVersion)return;
        clearTimeout(timeoutCheck);captcha=value;verifiedAt=Date.now();retryCheck.hidden=true;verificationStatus('');
      },
      'refresh-expired':'manual',
      'expired-callback':()=>{if(version===checkVersion)resetTurnstile()},
      'timeout-callback':()=>failed(),'error-callback':failed
    });
  }catch{failed();}
}
retryCheck.onclick=resetTurnstile;
if(AUTH_CONFIG.turnstileSiteKey&&RT.owner()==='guest')loadCheck().catch(()=>{
  if(!loginModal.classList.contains('open')){document.getElementById('turnstile-sdk')?.remove();scriptLoad=null;}
});

const resendConfirmation=document.getElementById('resendConfirmation');
function authFeedback(message='',canResend=false){
  document.getElementById('authFeedback').hidden=!message;
  document.getElementById('authMessage').textContent=message;
  resendConfirmation.hidden=!canResend;
}
authEmail.addEventListener('input',()=>authFeedback());
function authFailure(error,canResend=false){
  const messages={
    email_address_not_authorized:'Email delivery is restricted by the mail service. Please contact support.',
    user_already_exists:'An account already exists. Sign in or reset your password.',
    email_address_invalid:'Enter a valid email address.',
    user_banned:'This account is blocked.',
    email_not_confirmed:'Confirm your email before logging in. Check your inbox and spam folder for the confirmation link.',
    invalid_credentials:'Incorrect email or password. Check both fields or use Forgot password.',
    captcha_failed:'Security check failed. Complete the new Cloudflare check and try again.',
    over_email_send_rate_limit:'Too many emails requested. Wait before requesting another.',
    over_request_rate_limit:'Too many attempts. Please wait before trying again.',
    weak_password:'Please choose a stronger password.',
    signup_disabled:'Registration is currently unavailable.'
  };
  const code=error.code;
  const fallback=error.status===429?messages.over_request_rate_limit:
    error instanceof TypeError?'Could not reach the sign-in service. Check your connection.':
    'Unable to complete this request. Please try again later.';
  authFeedback(Object.hasOwn(messages,code)?messages[code]:fallback,canResend||code==='email_not_confirmed');
}
resendConfirmation.addEventListener('click',async()=>{
  if(!authEmail.reportValidity()||resendConfirmation.disabled||authSubmitBtn.disabled)return;
  if(!captcha)return showToast('Please complete the Cloudflare check first.');
  const proof=captcha,email=authEmail.value.trim();
  captcha='';
  resendConfirmation.disabled=authSubmitBtn.disabled=true;
  try{
    await RT.signin('resend',email,null,null,proof);
    if(authMode==='login'&&authEmail.value.trim()===email)
      authFeedback('Check your inbox and spam folder. Open the newest confirmation link, then log in.');
  }catch(error){authFailure(error,true);}
  finally{resendConfirmation.disabled=authSubmitBtn.disabled=false;resetTurnstile();}
});
function setAuthMode(mode) {
  authFeedback();
  authMode = mode;
  const isReg = mode === 'register';
  const isForgot = mode === 'forgot';
  authModalBox.classList.toggle('mode-login', !isReg);
  authModalBox.classList.toggle('mode-register', isReg);

  const oauthStack = document.getElementById('authOauthStack');
  const divider = document.getElementById('authDivider');
  const pwField = document.getElementById('authPasswordField');
  const forgotRow = document.getElementById('authForgotRow');

  if (oauthStack) oauthStack.style.display = isForgot ? 'none' : 'grid';
  if (divider) divider.style.display = isForgot ? 'none' : 'flex';
  if (pwField) pwField.style.display = isForgot ? 'none' : 'grid';
  if (forgotRow) forgotRow.style.display = mode === 'login' ? 'flex' : 'none';

  authPassword.required = !isForgot;

  if (isForgot) {
    authModeBadge.innerHTML = `${ROSE_BUD_SVG} Password Recovery`;
    authTitle.textContent = 'Reset Password';
    authSub.textContent = 'Enter your email address and we will send you a password reset link.';
  } else {
    authModeBadge.innerHTML = isReg ? `${ROSE_BUD_SVG} New Account` : `${ROSE_BUD_SVG} Member Sign In`;
    authTitle.textContent = isReg ? 'Create Account' : 'Welcome Back';
    authSub.textContent = isReg
      ? 'Register via Google, Discord, or email to unlock your Rosethorn profile.'
      : 'Sign in with Google, Discord, or your email & password.';
  }

  authUsernameField.style.display = isReg ? 'grid' : 'none';
  authUsername.required = isReg;
  document.getElementById('authNickname').required=isReg;
  authConfirmField.style.display = isReg ? 'grid' : 'none';
  authPasswordConfirm.required = isReg;
  authAgeField.style.display = isReg ? 'flex' : 'none';
  authAgeCheck.required = isReg;
  authPassword.autocomplete = isReg ? 'new-password' : 'current-password';

  authSubmitBtn.className = isReg ? 'btn btn-mint' : 'btn btn-primary';
  authSubmitBtn.innerHTML = isForgot
    ? 'Send Reset Link →'
    : (isReg ? `${ROSE_BUD_SVG} Create Account →` : 'Log In →');

  authSwitchCard.className = `auth-switch-card ${isReg || isForgot ? 'to-login' : 'to-register'}`;
  authSwitchTitle.textContent = isForgot
    ? 'Remembered your password?'
    : (isReg ? 'Already have an account?' : 'No account yet?');
  authSwitchHint.textContent = isForgot
    ? 'Return to the sign-in form.'
    : (isReg
      ? 'Switch back to sign in with your existing credentials.'
      : 'Create a free account to save bots & follow creators.');
  authSwitchBtn.className = `btn ${isReg || isForgot ? 'btn-primary' : 'btn-mint'} auth-switch-btn`;
  authSwitchBtn.textContent = isForgot ? '← Back to Log In' : (isReg ? '→ Log In' : '＋ Create Account');

}

async function fetchCurrentUserFromDB() {
  if (!AUTH_CONFIG.profileUrl) return null;
  try {
    const res = await fetch(AUTH_CONFIG.profileUrl, {
      headers: DB_CONFIG.headers,
      credentials: 'include'
    });
    if (!res.ok) return null;
    const data = await res.json();
    const u = data.user || data;
    if (!u || !u.id) return null;
    return {
      id: u.id,
      username: u.username, displayName:u.displayName,
      email: u.email,
      avatarUrl: u.avatarUrl || u.avatar_url || null
    };
  } catch (err) {
    console.info('Auth DB endpoint not connected yet:', err);
    return null;
  }
}

function renderUserAvatar(imgEl, labelEl, user) {
  if (user?.username === '__ROSE__') { labelEl.innerHTML = ROSE_BUD_SVG; } else { const initial = (user?.username || user?.email || 'U').charAt(0).toUpperCase(); labelEl.textContent = initial; }
  const url = (user?.avatarUrl || user?.avatar_url || '').trim();

  if (url) {
    imgEl.onerror = () => {
      imgEl.classList.remove('visible');
      imgEl.removeAttribute('src');
      labelEl.style.display = 'block';
    };
    imgEl.onload = () => {
      imgEl.classList.add('visible');
      labelEl.style.display = 'none';
    };
    imgEl.src = url;
  } else {
    imgEl.classList.remove('visible');
    imgEl.removeAttribute('src');
    labelEl.style.display = 'block';
  }
}

function renderAuthHeader() {

  authHeaderSlot.hidden = true;
  authHeaderSlot.innerHTML = '';
  notifPopoverWrap.hidden = !currentUser;
  avatarPopoverWrap.hidden = !currentUser;

  if (currentUser) {
    avatarMenuBtn.classList.add('is-signed-in');
    renderUserAvatar(avatarTriggerImg, avatarTriggerLabel, currentUser);
    renderUserAvatar(profileMenuAvImg, profileMenuAvLabel, currentUser);

    profileMenuName.textContent = currentUser.displayName||currentUser.username;
    profileMenuSub.textContent = '@'+currentUser.username;
    profileAuthActionLabel.textContent = 'Log Out';
    profileAuthActionBtn.classList.add('item-danger');
  } else {
    avatarMenuBtn.classList.remove('is-signed-in');
    renderUserAvatar(avatarTriggerImg, avatarTriggerLabel, { username: '__ROSE__' });
    renderUserAvatar(profileMenuAvImg, profileMenuAvLabel, { username: '__ROSE__' });

    profileMenuName.textContent = 'Guest';
    profileMenuSub.textContent = 'Sign in to sync profile';
    profileAuthActionLabel.textContent = 'Log In / Sign Up';
    profileAuthActionBtn.classList.remove('item-danger');
  }
}

function completeAuthSession(user) {
  currentUser = {
    ...user,
    avatarUrl: user.avatarUrl || user.avatar_url || null
  };
  localStorage.removeItem('rosethorn_logged_out');
  localStorage.setItem('rosethorn_user', JSON.stringify(currentUser));
  refreshFollowedAuthors();
  renderAuthHeader();
  renderNotifications();
  closeModals();
  document.getElementById('authForm').reset();
  resetTurnstile();
}

authSwitchBtn.addEventListener('click', () => {
  setAuthMode(authMode === 'login' ? 'register' : 'login');
});

const forgotPwBtn = document.getElementById('forgotPwBtn');
if (forgotPwBtn) {
  forgotPwBtn.addEventListener('click', () => setAuthMode('forgot'));
}

document.getElementById('togglePwBtn').addEventListener('click', () => {
  const hidden = authPassword.type === 'password';
  authPassword.type = hidden ? 'text' : 'password';
  document.getElementById('togglePwBtn').textContent = hidden ? '🙈' : '👁';
});

for(const provider of ['google','discord']){
  document.getElementById(provider+'AuthBtn').addEventListener('click',async()=>{

    const button=document.getElementById(provider+'AuthBtn');
    let note=document.getElementById('oauthStatus');
    if(!note){note=document.createElement('p');note.id='oauthStatus';note.role='status';button.parentElement.after(note)}
    const label=button.textContent.trim();
    note.textContent='Connecting to '+label+'…';button.disabled=true;
    try{await RT.oauth(provider)}catch(error){
      note.textContent=error.disabled?label+' sign-in is not configured yet. Please use email.':'Could not start sign-in. Please check your connection and try again.';
    }finally{button.disabled=false}
  });
}
document.getElementById('authForm').addEventListener('submit',async event=>{
  event.preventDefault();
  if(authSubmitBtn.disabled)return;
  const nickname=document.getElementById('authNickname').value.trim();
  if(authMode==='register'&&!nickname)return showToast('Enter your display name.');
  const username=authUsername.value.trim().replace(/^@/,'');
  if(authMode==='register'){
    if(!/^[a-zA-Z0-9_]{3,24}$/.test(username))return showToast('Username must be 3–24 letters, numbers or underscores.');
    if(authPassword.value.length<12)return showToast('Use at least 12 characters.');
    if(authPassword.value!==authPasswordConfirm.value)return showToast('Passwords do not match.');
    if(!authAgeCheck.checked)return showToast('Please confirm you are 18+');
  }
  if(!captcha)return showToast('Cloudflare verification is required.');
  const mode=authMode;
  authSubmitBtn.disabled=true;
  authFeedback();
  try{
    const proof=captcha,email=authEmail.value.trim();captcha='';
    await RT.signin(mode,email,authPassword.value,username,proof,nickname);
    if(mode!=='login'){
      event.target.reset();setAuthMode('login');
      authEmail.value=email;
      authFeedback(mode==='register'?'Confirm your email before logging in. Use the latest link on any device. Check spam or resend below.':'Check your email for a password reset link. Open it in the same browser.',mode==='register');
    }
  }catch(error){authFailure(error);}
  finally{authSubmitBtn.disabled=false;resetTurnstile();}
});

let quickDraftAvatarDataUrl = '';
const draftAvatarFile = document.getElementById('draftAvatarFile');
const draftAvatarImg = document.getElementById('draftAvatarImg');
const draftAvatarPlaceholder = document.getElementById('draftAvatarPlaceholder');
const removeDraftAvatarBtn = document.getElementById('removeDraftAvatarBtn');

function resetQuickDraftAvatar() {
  quickDraftAvatarDataUrl = '';
  if (draftAvatarFile) draftAvatarFile.value = '';
  if (draftAvatarImg) { draftAvatarImg.removeAttribute('src'); draftAvatarImg.classList.remove('visible'); }
  if (draftAvatarPlaceholder) draftAvatarPlaceholder.style.display = 'block';
  if (removeDraftAvatarBtn) removeDraftAvatarBtn.style.display = 'none';
}

if (draftAvatarFile) {
  draftAvatarFile.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) {
      showToast('Please choose an image under 5 MB');
      e.target.value = '';
      return;
    }
    try {
      quickDraftAvatarDataUrl = await RT.prepareImage(file,1200);
      draftAvatarImg.src = quickDraftAvatarDataUrl;
      draftAvatarImg.classList.add('visible');
      draftAvatarPlaceholder.style.display = 'none';
      removeDraftAvatarBtn.style.display = 'inline-flex';
    } catch { showToast('Choose a valid image up to 5 MB.'); }
  });
}
if (removeDraftAvatarBtn) {
  removeDraftAvatarBtn.addEventListener('click', resetQuickDraftAvatar);
}

document.getElementById('createForm').addEventListener('submit', async event => {
  event.preventDefault();
  const name = document.getElementById('characterName').value.trim();
  const description = document.getElementById('characterStory').value.trim();
  if (!name) return;

  const draftRecord = {
    id: `draft-${Date.now()}`,
    name,
    description,
    bioHtml: `<p>${escapeHtml(description)}</p>`,
    avatarDataUrl: quickDraftAvatarDataUrl,
    status: 'private',
    isPublic: false,
    updatedAt: new Date().toISOString()
  };

  // Save to drafts list and prefill active editor draft for create_character.html
  try {
    const list = JSON.parse(localStorage.getItem(('rosethorn_character_drafts_v1:' + window.RT.owner())) || '[]');
    list.unshift(draftRecord);
    localStorage.setItem(('rosethorn_character_drafts_v1:' + window.RT.owner()), JSON.stringify(list));

    const existingEditorDraft = JSON.parse(localStorage.getItem('rosethorn_character_draft_v5') || '{}');
    localStorage.setItem('rosethorn_character_draft_v5', JSON.stringify({
      ...existingEditorDraft,
      name: draftRecord.name,
      bioHtml: draftRecord.bioHtml,
      avatarDataUrl: draftRecord.avatarDataUrl
    }));
  } catch (_) {}

  // Also attempt to persist draft to DB if backend is connected
  try {
    await createCharacterInDB({
      name: draftRecord.name,
      description: draftRecord.description,
      bioHtml: draftRecord.bioHtml,
      avatarUrl: draftRecord.avatarDataUrl,
      status: 'private',
      isPublic: false
    });
  } catch (_) {}

  closeModals();
  event.target.reset();
  resetQuickDraftAvatar();
  showToast(`"${name}" saved to Private!`);
});

let toastTimer;
function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
}
document.querySelectorAll('[data-toast]').forEach(button => button.addEventListener('click', () => showToast(button.dataset.toast)));

function closeMobileNav() {}

if (new URLSearchParams(window.location.search).get('auth') === 'login' && RT.owner()==='guest') {
  RT.ready.then(()=>{setAuthMode('login'); openModal(loginModal); if(RT.mailVerified)authFeedback('Email verified. Sign in using the same method you registered with.');});
}

// Initial load
async function initApp() {
  const member=fetchCurrentUserFromDB();
  loadSiteTagsForHomeFilter();
  loadCharacters();
  currentUser=await member;
  renderAuthHeader();
  await Promise.all([refreshFollowedAuthors(),refreshInbox()]);
}

initApp();

RT.watchPublications(()=>null,loadCharacters);

{
  const deepLink=new URLSearchParams(location.search);
  const tab=deepLink.get('tab')||'trending';
  if(Object.hasOwn(TAB_CONFIG,tab)&&(deepLink.has('tab')||deepLink.has('period')))switchTab(tab,deepLink.get('period'));
}
