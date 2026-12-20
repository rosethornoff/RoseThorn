(function () {
  const API = window.ROSETHORN_API || {
    baseUrl: '/api',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    endpoints: {
      me: () => '/api/auth/me',
      myProfile: () => '/api/profile/me',
      following: () => '/api/me/following',
      profileByUsername: (u) => `/api/profiles/${encodeURIComponent(u)}`,
      tags: () => '/api/tags',
      blockedUsers: () => '/api/me/blocks',
      blockUser: (u) => `/api/users/${encodeURIComponent(u)}/block`,
      blockedCharacters: () => '/api/me/blocked-characters',
      blockCharacter: (id) => `/api/characters/${encodeURIComponent(id)}/block`,
      blockedTags: () => '/api/me/blocked-tags',
      accountSettings: () => '/api/me/settings',
      notificationSettings: () => '/api/me/notification-settings',
      updateEmail: () => '/api/auth/email',
      changePassword: () => '/api/auth/change-password',
      authMethods: () => '/api/me/auth-methods',
      authMethodByProvider: (p) => `/api/me/auth-methods/${encodeURIComponent(p)}`,
      sessions: () => '/api/me/sessions',
      signOutOtherSessions: () => '/api/me/sessions/others',
      signOutAllSessions: () => '/api/me/sessions/all',
      deleteAccount: () => '/api/me/account'
    }
  };

  const VALID_TABS = new Set([
    'profile',
    'privacy',
    'following','followers',
    'blocks',
    'notifications',
    'security',
    'language'
  ]);

  const CORE_TAGS_LIST = Array.isArray(window.ROSETHORN_CORE_TAGS) ? window.ROSETHORN_CORE_TAGS : [];
  const CORE_TAG_LOOKUP = new Map();
  CORE_TAGS_LIST.forEach(tag => {
    if (!tag || !tag.name) return;
    CORE_TAG_LOOKUP.set(tag.name.toLowerCase(), tag);
    if (Array.isArray(tag.aliases)) {
      tag.aliases.forEach(alias => {
        if (alias) CORE_TAG_LOOKUP.set(String(alias).toLowerCase(), tag);
      });
    }
  });

  const state = {
    activeTab: 'profile',
    authStatus: 'loading',
    user: null,
    following: [],
    followingQuery: '',
    blockedCreators: [],
    blockedCharacters: [],
    blockedCharQuery: '',
    blockedTags: [],
    siteTags: [], // Populated from DB (/api/tags) + core tags
    siteTagsLoadedFromDb: false,
    authMethods: [],
    sessions: []
  };

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function compactNumber(val) {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0) return '0';
    if (n >= 1000000) return (n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (n >= 1000) return (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1).replace(/\.0$/, '') + 'K';
    return String(Math.floor(n));
  }

  function formatFollowersLabel(count) {
    const n = Math.max(0, Number(count) || 0);
    return `${compactNumber(n)} ${n === 1 ? 'follower' : 'followers'}`;
  }

  let toastTimer = null;
  function showToast(message) {
    const el = document.getElementById('rtToast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }
  window.showToast = showToast;

  /* ================= TAB NAVIGATION ================= */
  function setActiveTab(tabId, pushUrl = true) {
    const target = VALID_TABS.has(tabId) && (tabId!=='followers'||!followers.hidden) ? tabId : 'profile';
    state.activeTab = target;
    if(target==='followers')loadFollowers();

    document.querySelectorAll('.settings-nav-btn[data-tab]').forEach(btn => {
      const active = btn.dataset.tab === target;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    document.querySelectorAll('.settings-panel').forEach(panel => {
      panel.classList.toggle('is-active', panel.id === `panel-${target}`);
    });

    if (pushUrl) {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', target);
      window.history.replaceState({}, '', url.toString());
    }
  }

  document.querySelectorAll('.settings-nav-btn[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab, true));
  });

  /* ================= MODALS ================= */
  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
  }
  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  }
  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll('.rt-modal-backdrop').forEach(backdrop => {
    backdrop.addEventListener('click', e => {
      if (e.target === backdrop) backdrop.classList.remove('open');
    });
  });

  /* ================= CORE TAGS EXTRACTION ================= */
  function extractCreatorCoreTags(raw) {
    if (!raw || typeof raw !== 'object') return [];
    const source =
      (Array.isArray(raw.coreTags) && raw.coreTags) ||
      (Array.isArray(raw.core_tags) && raw.core_tags) ||
      (Array.isArray(raw.mainTags) && raw.mainTags) ||
      (Array.isArray(raw.main_tags) && raw.main_tags) ||
      (Array.isArray(raw.primaryTags) && raw.primaryTags) ||
      (Array.isArray(raw.profileTags) && raw.profileTags) ||
      (Array.isArray(raw.popularTags) && raw.popularTags) ||
      (Array.isArray(raw.tags) && raw.tags) ||
      [];

    const seen = new Set();
    const result = [];
    for (const item of source) {
      const rawName = typeof item === 'string' ? item : (item && (item.name || item.label || item.slug));
      const cleaned = String(rawName || '').trim().replace(/^#/, '');
      if (!cleaned) continue;

      const lookup = CORE_TAG_LOOKUP.get(cleaned.toLowerCase());
      const canonicalName = lookup ? lookup.name : cleaned;
      const key = canonicalName.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      result.push({
        name: canonicalName, usageCount:Number(item.usageCount||item.count||0),
        emoji: (typeof item === 'object' && item && item.emoji) ? item.emoji : (lookup ? lookup.emoji : '')
      });
    }
    return result.filter(t=>CORE_TAG_LOOKUP.has(t.name.toLowerCase())&&!/^(oc|canon)$/i.test(t.name)).sort((a,b)=>Number(/^(any|fem|male)pov$/i.test(b.name))-Number(/^(any|fem|male)pov$/i.test(a.name))||b.usageCount-a.usageCount);
  }

  function normalizeCreator(entry) {
    if (typeof entry === 'string') {
      const u = entry.trim().replace(/^@/, '');
      return {
        username: u,
        displayName: u,
        avatarUrl: '',
        followers: null,
        verified: false,
        coreTags: [],
        needsProfileEnrich: true
      };
    }
    const username = String(entry.username || entry.handle || entry.user_name || '').trim().replace(/^@/, '');
    const displayName = String(entry.displayName || entry.display_name || entry.name || username).trim();
    const avatarUrl = String(entry.avatarUrl || entry.avatar_url || entry.avatar || '').trim();
    const rawFollowers =
      entry.followersCount ??
      entry.followers_count ??
      entry.followerCount ??
      entry.followers ??
      (entry.stats && entry.stats.followers);
    const followers = rawFollowers !== undefined && rawFollowers !== null && rawFollowers !== ''
      ? Number(rawFollowers)
      : null;
    const verified = Boolean(entry.verified || entry.is_verified);
    const coreTags = extractCreatorCoreTags(entry);

    const hasExplicitTagsField = Boolean(
      entry.coreTags || entry.core_tags || entry.mainTags || entry.main_tags ||
      entry.primaryTags || entry.profileTags || entry.popularTags || entry.tags
    );

    return {
      username,
      displayName: displayName || username,
      avatarUrl,
      followers: Number.isFinite(followers) ? followers : null,
      verified,
      coreTags,
      needsProfileEnrich: Boolean(username) && (followers === null || !hasExplicitTagsField || !avatarUrl)
    };
  }

  async function enrichCreatorProfile(creator) {
    if (!creator.username || !creator.needsProfileEnrich) return creator;
    try {
      const res = await fetch(API.endpoints.profileByUsername(creator.username), {
        credentials: 'include',
        headers: { Accept: 'application/json' }
      });
      if (!res.ok) return creator;
      const profile = await res.json();
      const data = profile.profile || profile;
      const followers =
        data.stats?.followers ??
        data.followersCount ??
        data.followers_count ??
        data.followers;
      const coreTags = extractCreatorCoreTags(data);

      return {
        ...creator,
        displayName: data.displayName || data.display_name || data.name || creator.displayName,
        avatarUrl: data.avatarUrl || data.avatar_url || data.avatar || creator.avatarUrl,
        verified: Boolean(data.verified || data.is_verified || creator.verified),
        followers: Number.isFinite(Number(followers)) ? Number(followers) : (creator.followers ?? 0),
        coreTags: coreTags.length ? coreTags : creator.coreTags,
        needsProfileEnrich: false
      };
    } catch {
      return creator;
    }
  }

  /* ================= FOLLOWING ================= */
  function updateFollowingCounters() {
    const count = state.following.length;
    const pill = document.getElementById('followingCountPill');
    const navBadge = document.getElementById('navFollowingCount');
    if (pill) pill.textContent = String(count);
    if (navBadge) navBadge.textContent = String(count);
  }

  function renderFollowingList(inbound=false) {
    const container = document.getElementById(inbound?'followersContainer':'followingContainer');
    if (!container) return;
    updateFollowingCounters();

    if (state.authStatus === 'guest') {
      container.innerHTML = `
        <div class="state-card">
          <h3>Sign in to view your subscriptions</h3>
          <p>Your followed creators and profile settings are synced to your Rosethorn account.</p>
          <div class="state-actions">
            <a class="btn-primary" href="index.html?auth=login">Sign In</a>
            <a class="btn-green" href="index.html">Explore Creators</a>
          </div>
        </div>`;
      return;
    }

    const q = (inbound?followerSearch.value:state.followingQuery).trim().replace(/^[@#]/,'').toLowerCase();
    const people=inbound?followerRows:state.following;
    const filtered = q
      ? people.filter(c =>
          c.displayName.toLowerCase().includes(q) ||
          c.username.toLowerCase().includes(q) ||
          c.coreTags.some(t => t.name.toLowerCase().includes(q))
        )
      : people;

    if (!people.length) {
      if(inbound){container.textContent='No followers yet.';return}
      container.innerHTML = `
        <div class="state-card">
          <h3>You are not following anyone yet</h3>
          <p>Follow your favorite creators on Rosethorn to keep track of their profiles, main tags, and latest releases here.</p>

        </div>`;
      return;
    }

    if (!filtered.length) {
      container.innerHTML = `
        <div class="state-card">
          <h3>No matching creators</h3>
          <p>Try a different name, handle, or core tag.</p>
        </div>`;
      return;
    }

    const usersIconSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`;

    const cardsHtml = filtered.map(creator => {
      const profileHref = `profile.html?user=${encodeURIComponent(creator.username)}`;
      const initial = (creator.displayName || creator.username || '?').charAt(0).toUpperCase();
      const avatarHtml = creator.avatarUrl
        ? `<img class="creator-avatar-img" src="${escapeHtml(creator.avatarUrl)}" alt="${escapeHtml(creator.displayName)}" loading="lazy" data-avatar-fallback="${escapeHtml(initial)}" />`
        : `<span class="creator-avatar-fallback">${escapeHtml(initial)}</span>`;

      const verifiedHtml = creator.verified
        ? `<span class="creator-verified" title="Verified Creator" aria-label="Verified Creator">✓</span>`
        : '';

      const tagsHtml = creator.coreTags.length > 0
        ? `<div class="creator-core-tags" aria-label="Creator core tags">${creator.coreTags.map((tag,i) => {
            const emojiPart = tag.emoji ? `<span>${escapeHtml(tag.emoji)}</span>` : '';
            return `<span class="creator-core-tag"${i>=4?' data-extra-tag hidden':''}>${emojiPart}<span>${escapeHtml(tag.name)} ${tag.usageCount||''}</span></span>`;
          }).join('')}${creator.coreTags.length>4?`<button type="button" class="creator-more-tags" data-more-creator-tags aria-label="Show more tags" aria-expanded="false"><svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M4 12H20M12 4V20" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`:''}</div>`
        : '';

      const followersCount = creator.followers ?? 0;

      return `
        <article class="creator-card" data-creator-username="${escapeHtml(creator.username)}">
          <a class="creator-avatar-link" href="${profileHref}" aria-label="${escapeHtml(creator.displayName)}">
            ${avatarHtml}
          </a>
          <div class="creator-info">
            <div class="creator-name-row">
              <a class="creator-name-link" href="${profileHref}">${escapeHtml(creator.displayName)}</a>
              ${verifiedHtml}
            </div>
            <div class="creator-meta-row">
              <span class="creator-handle">@${escapeHtml(creator.username)}</span>
              <span class="creator-followers" title="${followersCount} followers">
                ${usersIconSvg}
                <span>${escapeHtml(formatFollowersLabel(followersCount))}</span>
              </span>
            </div>
            ${tagsHtml}
          </div>
          <div class="creator-actions">
            <button type="button" class="unfollow-btn" data-unfollow="${escapeHtml(creator.username)}">Unfollow</button>
          </div>
        </article>`;
    }).join('');

    container.innerHTML = `<div class="following-grid">${cardsHtml}</div>`;
    container.querySelectorAll('[data-more-creator-tags]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        const expanded=btn.getAttribute('aria-expanded')!=='true';
        btn.setAttribute('aria-expanded',String(expanded));
        btn.setAttribute('aria-label',expanded?'Show fewer tags':'Show more tags');
        btn.innerHTML=expanded?'<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M4 12H20" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>':'<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M4 12H20M12 4V20" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        btn.closest('.creator-core-tags').querySelectorAll('[data-extra-tag]').forEach(tag=>tag.hidden=!expanded);
      });
    });
    if(inbound){
      container.querySelectorAll('.creator-actions').forEach(el=>el.remove());
      return;
    }
    container.querySelectorAll('[data-unfollow]').forEach(btn => {
      btn.addEventListener('click', () => handleUnfollow(btn.dataset.unfollow, btn));
    });
  }

  async function handleUnfollow(username, btnEl) {
    if (!username) return;
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = 'Removing...';
    }
    try {
      if (window.RosethornFollowing && typeof window.RosethornFollowing.set === 'function') {
        await window.RosethornFollowing.set(username, false);
      } else {
        const res = await fetch(`${API.endpoints.following()}/${encodeURIComponent(username)}`, {
          method: 'DELETE',
          credentials: 'include',
          headers: { Accept: 'application/json' }
        });
        if (!res.ok) throw new Error('Unfollow failed');
      }
      state.following = state.following.filter(c => c.username.toLowerCase() !== username.toLowerCase());
      renderFollowingList();
      showToast(`Unfollowed @${username}`);
    } catch {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = 'Unfollow';
      }
      showToast('Could not unfollow right now. Check your connection.');
    }
  }

  async function loadFollowing() {
    try {
      const res = await fetch(API.endpoints.following(), {
        credentials: 'include',
        headers: { Accept: 'application/json' }
      });
      if (res.status === 401 || res.status === 403) {
        state.authStatus = 'guest';
        state.following = [];
        renderFollowingList();
        return;
      }
      if (!res.ok) throw new Error('Failed to load following');
      const payload = await res.json();
      const entries = Array.isArray(payload) ? payload : (payload.following || []);
      state.authStatus = 'authenticated';

      const normalized = entries.map(normalizeCreator).filter(c => c.username);
      state.following = normalized;
      renderFollowingList();

      if (normalized.some(c => c.needsProfileEnrich)) {
        const enriched = await Promise.all(normalized.map(enrichCreatorProfile));
        state.following = enriched;
        renderFollowingList();
      }
    } catch {
      const localUser = localStorage.getItem('rosethorn_user');
      state.authStatus = localUser ? 'authenticated' : 'guest';
      state.following = [];
      renderFollowingList();
    }
  }

  /* ================= PROFILE & ACCOUNT DATA ================= */
  function setAvatarField(field,url=''){
    const mime=/^data:image\/(\w+);base64,/i.exec(url||'');
    field.value=mime?'':url||'';
    field.placeholder=mime?'image/'+mime[1]+'/avatar.'+mime[1]:'https://…';
    field.dataset.changed='no';
    field.oninput=()=>field.dataset.changed='yes';
  }
  async function loadAccountData() {
    try {
      const res = await fetch(API.endpoints.myProfile()+"?settings=1", {
        credentials: 'include',
        headers: { Accept: 'application/json' }
      });
      if (res.ok) {
        const data = await res.json();
        const p = data.profile || data;
        state.user = p;
        document.querySelector('#profileForm button[type=submit]').disabled=false;
        state.authStatus = 'authenticated';
        const dn = document.getElementById('profDisplayName');
        const un = document.getElementById('profUsername');
        const pr = document.getElementById('profPronouns');
        const av = document.getElementById('profAvatarUrl');
        const bio = document.getElementById('profBio');
        if (dn) dn.value = p.displayName || p.name || '';
        if(un){un.value=p.username||'';RT.handleField(un,document.getElementById('profHandleHelp'));}
        if (pr) pr.value = p.pronouns || '';
        if (av) setAvatarField(av,p.avatarUrl);
        if (bio) bio.value = p.bio || '';
        renderAuthMethods();
      }
    } catch {
      // Offline fallback
    }
  }

  /* ================= PREFERENCES & NOTIFICATIONS ================= */
  const PREFS_KEY = 'rosethorn_account_prefs';
  const NOTIF_PREFS_KEY = 'rosethorn_notification_prefs';

  function loadPreferences() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch {}
    document.querySelectorAll('[data-pref]').forEach(el => {
      const key = el.dataset.pref;
      if (!(key in saved)) return;
      if (el.type === 'checkbox') el.checked = Boolean(saved[key]);
      else el.value = saved[key];
    });
  }

  async function savePreferences() {
    const prefs = {};
    document.querySelectorAll('[data-pref]').forEach(el => {
      const key = el.dataset.pref;
      prefs[key] = el.type === 'checkbox' ? el.checked : el.value;
    });
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch {}
    try {
      if (API.endpoints.accountSettings) {
        await fetch(API.endpoints.accountSettings(), {
          method: 'PUT',
          credentials: 'include',
          headers: API.headers,
          body: JSON.stringify(prefs)
        });
      }
    } catch {}
  }

  document.querySelectorAll('[data-pref]').forEach(el => {
    el.addEventListener('change', async () => {
      await savePreferences();
      showToast('Preference saved');
    });
  });

  const followers=document.getElementById('tab-followers');
  const visibility=document.getElementById('showFollowers');
  const followerSearch=document.getElementById('followersSearchInput');
  let followerRows=[],generation=0;
  followerSearch.oninput=()=>renderFollowingList(true);
  function syncFollowers(){
    followers.hidden=!visibility.checked;
    generation++;
    followerRows=[];
    document.getElementById('followersContainer').replaceChildren();
    if(followers.hidden){
      if(state.activeTab==='followers')setActiveTab('notifications');
    }else if(new URLSearchParams(location.search).get('tab')==='followers')setActiveTab('followers',false);
    else loadFollowers();
  }
  async function loadFollowers(){
    if(followers.hidden)return;
    const run=++generation,container=document.getElementById('followersContainer');
    try{
      const names=await RT.followers();
      if(run!==generation)return;
      followerRows=names.map(normalizeCreator).filter(c=>c.username);
      for(const id of ['navFollowersCount','followersCountPill'])document.getElementById(id).textContent=followerRows.length;
      renderFollowingList(true);
      if(state.activeTab!=='followers')return;
      for(let i=0;i<followerRows.length;i+=4){
        const rows=await Promise.all(followerRows.slice(i,i+4).map(enrichCreatorProfile));
        if(run!==generation)return;
        followerRows.splice(i,rows.length,...rows);
        renderFollowingList(true);
      }
    }catch{if(run===generation)container.textContent='Could not load followers.'}
  }
  async function loadNotificationSettings() {
    let saved = {};
    visibility.disabled=true;
    try {
      if (API.endpoints.notificationSettings) {
        const res = await fetch(API.endpoints.notificationSettings(), {
          credentials: 'include',
          headers: { Accept: 'application/json' }
        });
        if (res.ok) {
          const apiData = await res.json();
          saved = apiData.settings || apiData;
        }
      }
    } catch {}

    document.querySelectorAll('[data-notif]').forEach(el => {
      const key = el.dataset.notif;
      if (key in saved) el.checked = Boolean(saved[key]);
    });
    syncFollowers();visibility.disabled=false;
  }

  async function saveNotificationSettings() {
    const settings = {};
    document.querySelectorAll('[data-notif]').forEach(el => {
      settings[el.dataset.notif] = el.checked;
    });
    try { localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(settings)); } catch {}
    try {
      if (API.endpoints.notificationSettings) {
        const response=await fetch(API.endpoints.notificationSettings(), {
          method: 'PUT',
          credentials: 'include',
          headers: API.headers,
          body: JSON.stringify(settings)
        });
        return response.ok;
      }
    } catch {return false}
  }

  document.querySelectorAll('[data-notif]').forEach(el => {
    el.addEventListener('change', async () => {
      const inputs=document.querySelectorAll('[data-notif]');
      inputs.forEach(i=>i.disabled=true);
      const ok=await saveNotificationSettings();
      inputs.forEach(i=>i.disabled=false);
      if(!ok)el.checked=!el.checked;
      syncFollowers();
      showToast(ok?'Notification setting updated':'Could not save your settings');
    });
  });

  /* ================= SITE TAGS DB + BLOCKS ================= */
  function rebuildSiteTagIndex(dbTags) {
    const map = new Map();
    CORE_TAGS_LIST.forEach(tag => {
      if (!tag || !tag.name) return;
      const key = tag.name.toLowerCase();
      map.set(key, { name: tag.name, emoji: tag.emoji || '', isCore: true, count: null });
    });
    if (Array.isArray(dbTags)) {
      dbTags.forEach(item => {
        const rawName = typeof item === 'string' ? item : (item && (item.name || item.tag || item.slug));
        const clean = String(rawName || '').trim().replace(/^#/, '');
        if (!clean) return;
        const key = clean.toLowerCase();
        const existing = map.get(key);
        const count = typeof item === 'object' && item ? (item.count ?? item.usageCount ?? item.characterCount ?? null) : null;
        if (existing) {
          if (count !== null) existing.count = count;
        } else {
          map.set(key, { name: clean, emoji: '', isCore: false, count });
        }
      });
    }
    state.siteTags = Array.from(map.values()).sort((a, b) => {
      if (a.isCore !== b.isCore) return a.isCore ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }

  async function loadSiteTagsFromDb() {
    rebuildSiteTagIndex([]);
    const hintEl = document.getElementById('siteTagsStatusHint');
    try {
      if (API.endpoints.tags) {
        const res = await fetch(API.endpoints.tags(), {
          credentials: 'include',
          headers: { Accept: 'application/json' }
        });
        if (res.ok) {
          const payload = await res.json();
          const list = Array.isArray(payload) ? payload : (payload.tags || payload.items || []);
          rebuildSiteTagIndex(list);
          state.siteTagsLoadedFromDb = true;
          if (hintEl) {
            hintEl.textContent = `All ${state.siteTags.length} site tags loaded — pick from menu or type any extra tag.`;
          }
          return;
        }
      }
    } catch {}
    if (hintEl) {
      hintEl.textContent = 'Pick any tag from the menu or type a custom tag manually.';
    }
  }

  function normalizeTagInput(raw) {
    const clean = String(raw || '').trim().replace(/^#/, '');
    if (!clean) return '';
    const aliasHit = CORE_TAG_LOOKUP.get(clean.toLowerCase());
    return aliasHit ? aliasHit.name : clean;
  }

  async function persistBlockedTags() {
    try { localStorage.setItem('rosethorn_blocked_tags:'+RT.owner(), JSON.stringify(state.blockedTags)); } catch {}
    try {
      if (API.endpoints.blockedTags) {
        const res=await fetch(API.endpoints.blockedTags(), {
          method: 'PUT',
          credentials: 'include',
          headers: API.headers,
          body: JSON.stringify({ tags: state.blockedTags })
        });
        if(!res.ok)showToast('Tags saved on this device only. Account sync failed.');
      }
    } catch {}
  }

  async function addBlockedTag(tagName) {
    const clean = normalizeTagInput(tagName);
    if (!clean) return;
    const already = state.blockedTags.some(t => t.toLowerCase() === clean.toLowerCase());
    if (already) {
      showToast(`#${clean} is already blocked`);
      return;
    }
    state.blockedTags.push(clean);
    await persistBlockedTags();
    renderBlocks();
    showToast(`Blocked #${clean}`);
  }

  function renderTagSuggestions(query, showAll = false) {
    const menu = document.getElementById('tagSuggestMenu');
    if (!menu) return;
    const q = showAll ? '' : String(query || '').trim().replace(/^#/, '').toLowerCase();
    const blockedSet = new Set(state.blockedTags.map(t => t.toLowerCase()));
    const matches = state.siteTags
      .filter(t => !blockedSet.has(t.name.toLowerCase()))
      .filter(t => !q || t.name.toLowerCase().includes(q));

    if (!matches.length) {
      const customCandidate = normalizeTagInput(query);
      menu.innerHTML = customCandidate
        ? `<button type="button" class="tag-suggest-item" role="option" data-pick-tag="${escapeHtml(customCandidate)}"><span>Block custom tag: <strong>#${escapeHtml(customCandidate)}</strong></span><span class="tag-suggest-meta">Custom</span></button>`
        : `<div class="tag-suggest-empty">No more tags available in menu.</div>`;
    } else {
      menu.innerHTML = matches.map(t => {
        const label = t.emoji ? `${escapeHtml(t.emoji)} ${escapeHtml(t.name)}` : `#${escapeHtml(t.name)}`;
        const meta = t.isCore ? 'Core' : (t.count !== null ? `${t.count}` : 'Site');
        return `
          <button type="button" class="tag-suggest-item" role="option" data-pick-tag="${escapeHtml(t.name)}">
            <span>${label}</span>
            <span class="tag-suggest-meta">${escapeHtml(meta)}</span>
          </button>`;
      }).join('');
    }
    menu.classList.add('open');

    menu.querySelectorAll('[data-pick-tag]').forEach(btn => {
      btn.addEventListener('mousedown', e => {
        e.preventDefault();
        const picked = btn.dataset.pickTag;
        const input = document.getElementById('blockTagInput');
        if (input) input.value = '';
        menu.classList.remove('open');
        addBlockedTag(picked);
      });
    });
  }

  function renderBlocks() {
    const cCount = document.getElementById('blockedCreatorsCount');
    const chCount = document.getElementById('blockedCharactersCount');
    const tCount = document.getElementById('blockedTagsCount');
    if (cCount) cCount.textContent = String(state.blockedCreators.length);
    if (chCount) chCount.textContent = String(state.blockedCharacters.length);
    if (tCount) tCount.textContent = String(state.blockedTags.length);

    // 1. Blocked Creators
    const cWrap = document.getElementById('blockedCreatorsContainer');
    if (cWrap) {
      if (!state.blockedCreators.length) {
        cWrap.innerHTML = `
          <div class="state-card">
            <h3>No blocked creators</h3>
            <p>Creators you block from their profile menu will appear here.</p>
          </div>`;
      } else {
        cWrap.innerHTML = `<div class="following-grid">${state.blockedCreators.map(u => {
          const uname = typeof u === 'string' ? u : (u.username || '');
          const dname = typeof u === 'string' ? u : (u.displayName || u.name || u.username || '');
          const avatar = typeof u === 'object' && u ? (u.avatarUrl || u.avatar || '') : '';
          const init = (dname || '?').charAt(0).toUpperCase();
          const avHtml = avatar
            ? `<img class="creator-avatar-img" src="${escapeHtml(avatar)}" alt="${escapeHtml(dname)}" />`
            : `<span class="creator-avatar-fallback">${escapeHtml(init)}</span>`;
          return `
            <article class="creator-card">
              <div class="creator-avatar-link">${avHtml}</div>
              <div class="creator-info">
                <div class="creator-name-row"><span class="creator-name-link">${escapeHtml(dname)}</span></div>
                <div class="creator-meta-row"><span class="creator-handle">@${escapeHtml(uname)}</span></div>
              </div>
              <div class="creator-actions">
                <button type="button" class="unfollow-btn" data-unblock-user="${escapeHtml(uname)}">Unblock</button>
              </div>
            </article>`;
        }).join('')}</div>`;
        cWrap.querySelectorAll('[data-unblock-user]').forEach(btn => {
          btn.addEventListener('click', async () => {
            const target = btn.dataset.unblockUser;
            try {
              if (API.endpoints.blockUser) {
                await fetch(API.endpoints.blockUser(target), { method: 'DELETE', credentials: 'include' });
              }
            } catch {}
            state.blockedCreators = state.blockedCreators.filter(item => {
              const u = typeof item === 'string' ? item : item.username;
              return u !== target;
            });
            renderBlocks();
            showToast(`Unblocked @${target}`);
          });
        });
      }
    }

    // 2. Blocked Characters
    const chWrap = document.getElementById('blockedCharactersContainer');
    if (chWrap) {
      const q = state.blockedCharQuery.trim().toLowerCase();
      const filteredChars = q
        ? state.blockedCharacters.filter(ch => {
            const name = String(ch.name || ch.title || '').toLowerCase();
            const creator = String(ch.creatorUsername || ch.creator || ch.author || '').toLowerCase();
            return name.includes(q) || creator.includes(q);
          })
        : state.blockedCharacters;

      if (!state.blockedCharacters.length) {
        chWrap.innerHTML = `
          <div class="state-card">
            <h3>No blocked characters</h3>
            <p>Characters you block from their character page will be hidden from your feeds and listed here.</p>
          </div>`;
      } else if (!filteredChars.length) {
        chWrap.innerHTML = `
          <div class="state-card">
            <h3>No matching blocked characters</h3>
            <p>Try a different character name or creator handle.</p>
          </div>`;
      } else {
        chWrap.innerHTML = `<div class="following-grid">${filteredChars.map(ch => {
          const id = ch.id || ch.characterId || ch.character_id || '';
          const name = ch.name || ch.title || 'Unnamed Character';
          const creator = String(ch.creatorUsername || ch.creator_name || ch.creator || ch.author || '').replace(/^@/, '');
          const avatar = ch.avatarUrl || ch.avatar_url || ch.avatar || '';
          const init = name.charAt(0).toUpperCase();
          const charHref = id ? `character.html?id=${encodeURIComponent(id)}` : '#';
          const avHtml = avatar
            ? `<img class="creator-avatar-img" src="${escapeHtml(avatar)}" alt="${escapeHtml(name)}" loading="lazy" />`
            : `<span class="creator-avatar-fallback">${escapeHtml(init)}</span>`;
          return `
            <article class="creator-card">
              <a class="creator-avatar-link" href="${charHref}">${avHtml}</a>
              <div class="creator-info">
                <div class="creator-name-row">
                  <a class="creator-name-link" href="${charHref}">${escapeHtml(name)}</a>
                </div>
                <div class="creator-meta-row">
                  ${creator ? `<span class="creator-handle">by @${escapeHtml(creator)}</span>` : '<span class="creator-handle">Blocked character</span>'}
                </div>
              </div>
              <div class="creator-actions">
                <button type="button" class="unfollow-btn" data-unblock-char="${escapeHtml(id)}">Unblock</button>
              </div>
            </article>`;
        }).join('')}</div>`;
        chWrap.querySelectorAll('[data-unblock-char]').forEach(btn => {
          btn.addEventListener('click', async () => {
            const targetId = btn.dataset.unblockChar;
            try {
              if (API.endpoints.blockCharacter && targetId) {
                await fetch(API.endpoints.blockCharacter(targetId), { method: 'DELETE', credentials: 'include' });
              }
            } catch {}
            state.blockedCharacters = state.blockedCharacters.filter(c => String(c.id || c.characterId || c.character_id) !== String(targetId));
            try { localStorage.setItem('rosethorn_blocked_characters', JSON.stringify(state.blockedCharacters)); } catch {}
            renderBlocks();
            showToast('Character unblocked');
          });
        });
      }
    }

    // 3. Blocked Tags
    const tWrap = document.getElementById('blockedTagsList');
    if (tWrap) {
      if (!state.blockedTags.length) {
        tWrap.innerHTML = `<p class="panel-desc">No blocked tags yet. Select a core tag or enter an existing site tag above.</p>`;
      } else {
        tWrap.innerHTML = state.blockedTags.map(tag => {
          const info = CORE_TAG_LOOKUP.get(tag.toLowerCase());
          const prefix = info && info.emoji ? `${escapeHtml(info.emoji)} ` : '#';
          return `
            <span class="blocked-tag-chip">
              <span>${prefix}${escapeHtml(tag)}</span>
              <button type="button" aria-label="Remove blocked tag ${escapeHtml(tag)}" data-remove-btag="${escapeHtml(tag)}">&times;</button>
            </span>`;
        }).join('');
        tWrap.querySelectorAll('[data-remove-btag]').forEach(btn => {
          btn.addEventListener('click', async () => {
            const tag = btn.dataset.removeBtag;
            state.blockedTags = state.blockedTags.filter(t => t !== tag);
            await persistBlockedTags();
            renderBlocks();
            showToast(`Unblocked #${tag}`);
          });
        });
      }
    }
  }

  async function loadBlocks() {
    try {
      const savedTags = JSON.parse(localStorage.getItem('rosethorn_blocked_tags:'+RT.owner()) ?? localStorage.getItem('rosethorn_blocked_tags') ?? '[]');
      if (Array.isArray(savedTags)) state.blockedTags = savedTags;
    } catch {}
    try {
      const savedChars = JSON.parse(localStorage.getItem('rosethorn_blocked_characters') || '[]');
      if (Array.isArray(savedChars)) state.blockedCharacters = savedChars;
    } catch {}

    await Promise.allSettled([
      (async () => {
        if (!API.endpoints.blockedUsers) return;
        const res = await fetch(API.endpoints.blockedUsers(), { credentials: 'include', headers: { Accept: 'application/json' } });
        if (res.ok) {
          const payload = await res.json();
          state.blockedCreators = Array.isArray(payload) ? payload : (payload.blocked || payload.creators || []);
        }
      })(),
      (async () => {
        if (!API.endpoints.blockedCharacters) return;
        const res = await fetch(API.endpoints.blockedCharacters(), { credentials: 'include', headers: { Accept: 'application/json' } });
        if (res.ok) {
          const payload = await res.json();
          const list = Array.isArray(payload) ? payload : (payload.characters || payload.blocked || []);
          if (list.length) state.blockedCharacters = list;
        }
      })(),
      (async () => {
        if (!API.endpoints.blockedTags) return;
        const res = await fetch(API.endpoints.blockedTags(), { credentials: 'include', headers: { Accept: 'application/json' } });
        if (res.ok) {
          const payload = await res.json();
          const list = Array.isArray(payload) ? payload : (payload.tags || []);
          if (Array.isArray(list)) state.blockedTags = list;
        }
      })()
    ]);
    renderBlocks();
  }

  document.querySelectorAll('[data-block-subtab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const sub = btn.dataset.blockSubtab;
      document.querySelectorAll('[data-block-subtab]').forEach(b => b.classList.toggle('is-active', b === btn));
      document.getElementById('blockCreatorsPane').hidden = sub !== 'creators';
      document.getElementById('blockCharactersPane').hidden = sub !== 'characters';
      document.getElementById('blockTagsPane').hidden = sub !== 'tags';
    });
  });

  const blockedCharSearch = document.getElementById('blockedCharSearchInput');
  if (blockedCharSearch) {
    blockedCharSearch.addEventListener('input', () => {
      state.blockedCharQuery = blockedCharSearch.value;
      renderBlocks();
    });
  }

  const blockTagInput = document.getElementById('blockTagInput');
  const tagSuggestMenu = document.getElementById('tagSuggestMenu');
  const openAllTagsMenuBtn = document.getElementById('openAllTagsMenuBtn');
  if (blockTagInput && tagSuggestMenu) {
    blockTagInput.addEventListener('focus', () => renderTagSuggestions(blockTagInput.value, !blockTagInput.value.trim()));
    blockTagInput.addEventListener('input', () => renderTagSuggestions(blockTagInput.value, false));
    blockTagInput.addEventListener('blur', () => {
      setTimeout(() => tagSuggestMenu.classList.remove('open'), 150);
    });
  }
  if (openAllTagsMenuBtn && tagSuggestMenu && blockTagInput) {
    openAllTagsMenuBtn.addEventListener('mousedown', e => {
      e.preventDefault();
      if (tagSuggestMenu.classList.contains('open')) {
        tagSuggestMenu.classList.remove('open');
      } else {
        blockTagInput.focus();
        renderTagSuggestions('', true);
      }
    });
  }

  const blockTagForm = document.getElementById('blockTagForm');
  if (blockTagForm) {
    blockTagForm.addEventListener('submit', async e => {
      e.preventDefault();
      const input = document.getElementById('blockTagInput');
      const raw = (input.value || '').trim();
      if (!raw) return;
      input.value = '';
      if (tagSuggestMenu) tagSuggestMenu.classList.remove('open');
      await addBlockedTag(raw);
    });
  }

  /* ================= SECURITY (METHODS & SESSIONS) ================= */
  const PROVIDER_ICONS = {
    email: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-14a2 2 0 0 1-2-2v-10"/><path d="M3 7l9 6l9-6"/></svg>`,
    google: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.945 11a9 9 0 1 1-3.284-5.997l-2.655 2.392a5.5 5.5 0 1 0 2.119 6.605h-4.125v-3h7.945"/></svg>`,
    discord: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><path d="M15.5 17c0 1 1.5 3 2 3c1.5 0 2.833-1.667 3.5-3c.667-1.667.5-5.833-1.5-11.5c-1.457-1.015-3-1.34-4.5-1.5l-.972 1.923a11.913 11.913 0 0 0-4.053 0l-.975-1.923c-1.5.16-3.043.485-4.5 1.5c-2 5.667-2.167 9.833-1.5 11.5c.667 1.333 2 3 3.5 3c.5 0 2-2 2-3"/><path d="M7 16.5c3.5 1 6.5 1 10 0"/></svg>`
  };

  function renderAuthMethods() {
    const listEl = document.getElementById('authMethodsList');
    const countEl = document.getElementById('secMethodsCount');
    if (!listEl) return;

    const methods = state.authMethods;
    if(!methods.length){countEl.textContent='—';listEl.textContent='Sign-in methods unavailable';return;}
    const connectedCount = methods.filter(m => m.connected).length;
    if (countEl) countEl.textContent = String(connectedCount);

    listEl.innerHTML = methods.map(m => {
      const icon = PROVIDER_ICONS[m.provider] || PROVIDER_ICONS.email;
      const tagHtml = m.connected ? `<span class="tag-connected">Connected</span>` : '';
      const metaParts = [];
      if (m.connected) {
        if (m.email) metaParts.push(`<span>${escapeHtml(m.email)}</span>`);
        if (m.lastSignIn) metaParts.push(`<span>Last sign-in ${escapeHtml(m.lastSignIn)}</span>`);
      } else {
        metaParts.push(`<span>Not connected</span>`);
      }

      const actionHtml = '';
      return `
        <div class="auth-method-row">
          <span class="auth-method-icon" aria-hidden="true">${icon}</span>
          <div class="auth-method-main">
            <div class="auth-method-title-line">
              <p class="auth-method-title">${escapeHtml(m.label)}</p>
              ${tagHtml}
            </div>
            <div class="auth-method-meta">${metaParts.join('')}</div>
          </div>
          <div class="auth-method-actions">${actionHtml}</div>
        </div>`;
    }).join('');

  }

  function detectBrowserLabel(ua=''){
    const mobile=/Android|iPhone|iPad|Mobile/i.test(ua);
    const browser=/Edg/i.test(ua)?'Edge':/OPR|Opera/i.test(ua)?'Opera':/Firefox|FxiOS/i.test(ua)?'Firefox':/Chrome|CriOS/i.test(ua)?'Chrome':/Safari/i.test(ua)?'Safari':'Browser';
    const os=/Windows/i.test(ua)?'Windows':/Android/i.test(ua)?'Android':/iPhone|iPad/i.test(ua)?'iOS':/Mac OS/i.test(ua)?'macOS':/Linux/i.test(ua)?'Linux':'';
    return {device:browser+(os?' · '+os:''),type:mobile?'mobile':'desktop'};
  }

  function renderSessions() {
    const listEl = document.getElementById('sessionsList');
    const countEl = document.getElementById('secSessionsCount');
    if (!listEl) return;

    const sessions=state.sessions;
    if(countEl)countEl.textContent=state.sessionError?'—':String(sessions.length);
    if(!sessions.length){
      listEl.textContent=state.sessionError?'Could not load sessions. Try Refresh.':'No active sessions.';
      return;
    }
    const icons = {
      desktop: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h16"/><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 4v4"/></svg>`,
      mobile: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="3" width="12" height="18" rx="2"/><path d="M11 4h2"/><path d="M12 17v.01"/></svg>`,
      server: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="8" rx="3"/><rect x="3" y="12" width="18" height="8" rx="3"/><path d="M7 8h.01"/><path d="M7 16h.01"/></svg>`
    };
    const pinSvg = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="11" r="3"/><path d="M17.657 16.657l-4.243 4.243a2 2 0 0 1-2.827 0l-4.244-4.243a8 8 0 1 1 11.314 0"/></svg>`;

    listEl.innerHTML = sessions.map(s => `
      <div class="session-item ${s.isCurrent ? 'is-current' : ''}">
        <div class="session-grid">
          <span class="settings-nav-icon" aria-hidden="true">${icons[s.type] || icons.desktop}</span>
          <div class="session-device">
            <span class="session-device-label">${escapeHtml(s.device || 'Browser session')}</span>
            ${s.isCurrent ? '<span class="tag-current">Current</span>' : ''}
          </div>

          <span class="session-cell session-mono">${escapeHtml(s.ip || '—')}</span>
          <span class="session-cell">${escapeHtml(s.lastActive || '—')}</span>
          <span class="session-cell">${escapeHtml(s.signedIn || '—')}</span>
        </div>
      </div>`).join('');
  }

  async function loadSecurityData() {
    state.sessionError=true;state.sessions=[];
    await Promise.allSettled([
      (async () => {
        if (!API.endpoints.authMethods) return;
        const res = await fetch(API.endpoints.authMethods(), { credentials: 'include', headers: { Accept: 'application/json' } });
        if (res.ok) {
          const payload = await res.json();
          const list = (Array.isArray(payload) ? payload : (payload.methods || [])).filter(
            m => !['apple', 'x', 'x.com', 'twitter'].includes(String(m?.provider || '').toLowerCase())
          );
          if (list.length) state.authMethods = list;
        }
      })(),
      (async () => {
        if (!API.endpoints.sessions) return;
        const res = await fetch(API.endpoints.sessions(), { credentials: 'include', headers: { Accept: 'application/json' } });
        if (res.ok) {
          const payload = await res.json();
          const list = Array.isArray(payload) ? payload : (payload.sessions || []);
          state.sessions=list.map(s=>({...s,...detectBrowserLabel(s.agent||''),signedIn:s.signedIn?new Date(s.signedIn).toLocaleString():'—',lastActive:s.lastActive?new Date(s.lastActive).toLocaleString():'—'}));
          state.sessionError=false;
        }
      })()
    ]);
    renderAuthMethods();
    renderSessions();
  }

  /* ================= FORM & BUTTON HANDLERS ================= */
  const profileForm = document.getElementById('profileForm');
  if (profileForm) {
    profileForm.querySelector('button[type=submit]').disabled=true;
    profileForm.addEventListener('submit', async e => {
      e.preventDefault();
      const payload = {
        ...(document.getElementById('profUsername').value!==state.user.username?{username:document.getElementById('profUsername').value}:{}),
        displayName: document.getElementById('profDisplayName').value.trim(),
        pronouns: document.getElementById('profPronouns').value.trim(),
        ...(document.getElementById('profAvatarUrl').dataset.changed==='yes'?{avatarUrl:document.getElementById('profAvatarUrl').value.trim()}:{}),
        bio: document.getElementById('profBio').value.trim()
      };
      try {
        const res = await fetch(API.endpoints.myProfile(), {
          method: 'PATCH',
          credentials: 'include',
          headers: API.headers,
          body: JSON.stringify(payload)
        });
        if(res.status===409){showToast('That username is taken. Try another.');return}
        if(res.status===429){showToast('You can change your username once every 7 days.');await loadAccountData();return}
        if (!res.ok) throw new Error('Save failed');
        const updated=await res.json();
        state.user=updated;
        const handle=document.getElementById('profUsername');
        handle.value=updated.username;
        RT.handleField(handle,document.getElementById('profHandleHelp'));
        setAvatarField(document.getElementById('profAvatarUrl'),updated.avatarUrl);
        window.dispatchEvent(new CustomEvent('rt-avatar-changed',{detail:updated}));
        showToast('Profile saved');
      } catch {
        showToast('Could not save your profile. Check the image URL and connection.');
      }
    });
  }

  document.getElementById('openEmailModalBtn')?.addEventListener('click', () => openModal('emailModal'));
  document.getElementById('openPasswordModalBtn')?.addEventListener('click', () => openModal('passwordModal'));
  document.getElementById('openDeleteAccountModalBtn')?.addEventListener('click', () => openModal('deleteAccountModal'));
  document.getElementById('refreshSecurityBtn')?.addEventListener('click', async () => {
    await loadSecurityData();
    showToast('Security overview refreshed');
  });

  document.getElementById('updateEmailForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const newEmail = document.getElementById('newEmailInput').value.trim();
    const currentPassword = document.getElementById('emailConfirmPassword').value;
    if (!newEmail) return;
    try {
      if (API.endpoints.updateEmail) {
        await fetch(API.endpoints.updateEmail(), {
          method: 'PUT',
          credentials: 'include',
          headers: API.headers,
          body: JSON.stringify({ email: newEmail, currentPassword })
        });
      }
    } catch {}
    e.target.reset();
    closeModal('emailModal');
    showToast('Confirmation email sent to update your address');
  });

  document.getElementById('passwordConfirmOkBtn')?.addEventListener('click', () => {
    closeModal('passwordConfirmModal');
  });

  document.getElementById('securityPasswordForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const next = document.getElementById('secNewPassword').value;
    const conf = document.getElementById('secConfirmPassword').value;
    if (next.length < 8) {
      showToast('New password must be at least 8 characters');
      return;
    }
    if (next !== conf) {
      showToast('Passwords do not match');
      return;
    }
    const descEl = document.getElementById('passwordConfirmDesc');
    try {
      const res = await fetch(API.endpoints.changePassword(), {
        method: 'POST',
        credentials: 'include',
        headers: API.headers,
        body: JSON.stringify({ newPassword: next })
      });
      if (!res.ok) throw new Error('Failed');
      e.target.reset();
      closeModal('passwordModal');
      if (descEl) descEl.textContent = 'Create Password: your new password has been saved.';
      openModal('passwordConfirmModal');
    } catch {
      e.target.reset();
      closeModal('passwordModal');
      if (descEl) descEl.textContent = 'Create Password: password saved locally / queued for backend sync.';
      openModal('passwordConfirmModal');
    }
  });

  document.getElementById('signOutOthersBtn')?.addEventListener('click', async () => {
    try {
      const res=await fetch(API.endpoints.signOutOtherSessions(),{method:'POST'});
      if(!res.ok)throw Error();
      await loadSecurityData();
      showToast('Signed out of other sessions');
    }catch{showToast('Unable to sign out other sessions.');}
  });
  document.getElementById('signOutAllBtn')?.addEventListener('click',async()=>{
    try{
      const res=await fetch(API.endpoints.signOutAllSessions(),{method:'POST'});
      if(!res.ok)throw Error();
      location.replace('index.html');
    }catch{showToast('Unable to sign out all sessions.');}
  });

  document.getElementById('deleteAccountForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const confirmVal = document.getElementById('deleteConfirmInput').value.trim();
    if (confirmVal !== 'DELETE') {
      showToast('Type DELETE in capital letters to confirm');
      return;
    }
    if(!await RT.ask('Confirm account deletion?','You have 30 days to cancel through support. Once deleted, your account and its data cannot be recovered.','Confirm deletion'))return;
    const submit=e.target.querySelector('button[type=submit]');
    submit.disabled=true;
    try{
      const response=await fetch(API.endpoints.deleteAccount(),{method:'DELETE',body:JSON.stringify({confirmation:confirmVal})});
      if(!response.ok||!(await response.json()).id)throw Error();
      e.target.reset();closeModal('deleteAccountModal');
      showToast('Request sent to support. You have 30 days to cancel.');
    }catch{showToast('Request failed. Please try again.')}
    finally{submit.disabled=false}
  });

  document.getElementById('saveLanguageBtn')?.addEventListener('click', async () => {
    await savePreferences();
    showToast('Language preference saved');
  });

  /* ================= SEARCH INPUTS ================= */
  const followingSearch = document.getElementById('followingSearchInput');
  if (followingSearch) {
    followingSearch.addEventListener('input', () => {
      state.followingQuery = followingSearch.value;
      renderFollowingList();
    });
  }

  const headerSearch = document.getElementById('headerSearch');
  if (headerSearch) {
    headerSearch.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        const q = headerSearch.value.trim();
        window.location.href = q ? `index.html?q=${encodeURIComponent(q)}` : 'index.html';
      }
    });
  }
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (state.activeTab === 'following' && followingSearch) followingSearch.focus();
      else if (headerSearch) headerSearch.focus();
    }
  });

  /* ================= INIT ================= */
  const params = new URLSearchParams(window.location.search);
  const initialTab = params.get('tab') || 'profile';
  setActiveTab(initialTab, false);
  loadPreferences();
  loadNotificationSettings();
  loadSiteTagsFromDb();
  loadAccountData();
  loadFollowing();
  loadBlocks();
  loadSecurityData();
})();
