const API = window.ROSETHORN_API || {
      baseUrl: '/api',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      endpoints: {
        myChats: () => '/api/me/chats',
        chatById: id => `/api/chats/${encodeURIComponent(id)}`,
        chatPublish: id => `/api/chats/${encodeURIComponent(id)}/publish`,
        chatFolders: () => '/api/me/chat-folders',
        chatFolderById: id => `/api/me/chat-folders/${encodeURIComponent(id)}`,
        chatSettings: () => '/api/me/chat-settings'
      }
    };

    const RECENT_LIMIT = 15;
    const SETTINGS_KEY = ('rosethorn_chat_settings:' + window.RT.owner());
    const FOLDERS_KEY = ('rosethorn_chat_folders:' + window.RT.owner());

    let allChats = [];
    document.addEventListener('click',async e=>{
      const btn=e.target.closest('[data-start-chat]');
      if(!btn||btn.disabled)return;
      const item=allChats.find(row=>String(row.id)===btn.dataset.startChat);
      if(!item)return;
      btn.disabled=true;
      try{
        const s=window.RosethornChats;
        let character={id:item.characterId};
        if(s.isLocal(item.id)){
          const local=await s.open(item.id);
          character={...local.character,id:item.characterId,name:item.characterName,isLocalDraft:true};
        }
        location.assign(s.href(await s.start(character,null,0)));
      }catch{btn.disabled=false;btn.textContent='Retry new chat'}
    });
    let folders = [];
    let activeView = 'all';
    let searchQuery = '';
    let sortMode = 'newest';
    let expandedChars = new Set();
    let editingFolderId = null;
    let assigningChatId = null;
    let pendingDelete = null;

    const account=RT.owner();
    let settingsVersion=-1,saves=Promise.resolve();
    async function readSettings(){
      const remote=await RT.chatConfig(account,'list',settingsVersion);
      settingsVersion=remote.version;
      if(!remote.version&&localStorage.getItem(SETTINGS_KEY)){
        settingsVersion=(await RT.chatConfig(account,'list',0,settings)).version;
      }
      return {ok:true,json:async()=>remote.value};
    }
    let settings = {
      showContinue: true,
      showPreviews: true,
      confirmDelete: true,
      defaultSort: 'newest'
    };

    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
      if (saved && typeof saved === 'object') settings = { ...settings, ...saved };
      sortMode = settings.defaultSort || 'newest';
    } catch {}

    const panelTitle = document.getElementById('panelTitle');
    const panelSub = document.getElementById('panelSub');
    const panelToolbar = document.getElementById('panelToolbar');
    const panelBody = document.getElementById('panelBody');
    const chatSearchInput = document.getElementById('chatSearchInput');
    const headerSearch = document.getElementById('headerSearch');
    const chatSortSelect = document.getElementById('chatSortSelect');
    const folderListEl = document.getElementById('folderList');
    const folderOnboardingEl = document.getElementById('folderOnboarding');

    chatSortSelect.value = sortMode;

    window.showToast = function (msg) {
      const el = document.getElementById('rtToast');
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.remove('show'), 2600);
    };

    function escapeHtml(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function formatRelativeTime(iso) {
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
      if (days < 30) return `${days}d ago`;
      return new Date(ts).toLocaleDateString();
    }

    function normalizeChat(raw) {
      const ch = raw.character || {};
      const id = String(raw.id ?? raw.chat_id ?? '');
      return {
        id,
        characterId: String(raw.character_id || ch.id || raw.characterId || ''),
        characterName: raw.character_name || ch.name || raw.characterName || 'Unknown Character',
        characterAvatar: raw.character_avatar || ch.avatar || raw.characterAvatar || 'https://i.postimg.cc/qvBGm0Y6/2.png',
        characterStatus: raw.character_status || (ch.is_deleted ? 'deleted' : (ch.is_public === false ? 'unpublished' : 'public')),
        title: raw.title || '',
        lastMessage: raw.last_message || raw.summary || raw.lastMessage || '',
        updatedAt: raw.updated_at || raw.last_message_at || raw.created_at || new Date().toISOString(),
        messageCount: Number(raw.message_count ?? raw.messages_count ?? 0),
        personaName: raw.persona_name || raw.persona?.name || 'User',
        personaAvatar: raw.persona_avatar || raw.persona?.avatar || '',
        isPublic: Boolean(raw.is_public ?? raw.published),
        folderId: raw.folder_id ? String(raw.folder_id) : (raw.folderId ? String(raw.folderId) : null),
        url: window.RosethornChats.href(id)
      };
    }

    function getFolderName(folderId) {
      const f = folders.find(item => String(item.id) === String(folderId));
      return f ? f.name : '';
    }

    function updateCounts() {
      document.getElementById('countAll').textContent = allChats.length;
      document.getElementById('countRecent').textContent = Math.min(allChats.length, RECENT_LIMIT);
    }

    function renderFoldersSidebar() {
      folderListEl.innerHTML = '';
      folderOnboardingEl.style.display = folders.length ? 'none' : 'block';
      folders.forEach(folder => {
        const count = allChats.filter(c => String(c.folderId) === String(folder.id)).length;
        const isActive = activeView === `folder:${folder.id}`;
        const row = document.createElement('div');
        row.className = `folder-item${isActive ? ' active' : ''}`;
        row.innerHTML = `
          <button type="button" class="folder-btn" data-open-folder="${escapeHtml(folder.id)}">
            <svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" width="16" height="16" style="color:var(--rose);flex-shrink:0;"><path d="M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2"></path></svg>
            <span class="folder-name">${escapeHtml(folder.name)}</span>
            <span class="nav-tab-count">${count}</span>
          </button>
          <div class="folder-item-actions">
            <button type="button" class="folder-mini-btn" data-rename-folder="${escapeHtml(folder.id)}" title="Rename folder" aria-label="Rename folder">✎</button>
            <button type="button" class="folder-mini-btn danger" data-delete-folder="${escapeHtml(folder.id)}" title="Delete folder" aria-label="Delete folder">×</button>
          </div>
        `;
        folderListEl.appendChild(row);
      });
    }

    function matchesSearch(chat) {
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return (
        Routes.matches([chat.characterName],q) ||
        Routes.matches([chat.lastMessage],q) ||
        Routes.matches([chat.title],q) ||
        Routes.matches([chat.personaName],q)
      );
    }

    function renderPersonaChip(chat) {
      const img = chat.personaAvatar
        ? `<img src="${escapeHtml(chat.personaAvatar)}" alt="" loading="lazy" />`
        : '';
      return `<span class="persona-chip" title="as ${escapeHtml(chat.personaName)}">${img}<span>${escapeHtml(chat.personaName)}</span></span>`;
    }

    function renderStatusChip(status) {
      if (status === 'deleted') return `<span class="status-chip deleted">Deleted by creator</span>`;
      if (status === 'unpublished') return `<span class="status-chip">Unpublished</span>`;
      return '';
    }

    function renderChatActions(chat) {
      const pubTitle = chat.isPublic ? 'Unpublish chat' : 'Publish chat';
      return `
        <div class="chat-row-actions">
          <a class="btn btn-outline btn-sm" href="${escapeHtml(chat.url)}">Open</a>
          ${chat.characterId?'<button type="button" class="btn btn-outline btn-sm start-another" data-start-chat="'+escapeHtml(chat.id)+'">New chat</button><a class="btn btn-outline btn-sm" href="character.html?'+(window.RosethornChats.isLocal(chat.id)?'draft':'id')+'='+encodeURIComponent(chat.characterId)+'">View character</a>':''}
          <button type="button" class="icon-btn" data-assign-folder="${escapeHtml(chat.id)}" title="Move to folder" aria-label="Move to folder">
            <svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" width="15" height="15"><path d="M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2"></path></svg>
          </button>
          <button type="button" class="icon-btn danger" data-delete-chat="${escapeHtml(chat.id)}" title="Delete chat" aria-label="Delete chat">
            <svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" width="15" height="15"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12M9 7v-3h6v3"></path></svg>
          </button>
        </div>
      `;
    }

    function renderAllChatsView() {
      const filtered = allChats.filter(matchesSearch);
      const uniqueChars = new Set(allChats.map(c => c.characterId)).size;
      panelTitle.textContent = 'All Chats';
      panelSub.textContent = `Characters: ${uniqueChars} · Chats: ${allChats.length}`;
      panelToolbar.style.display = 'flex';
      chatSortSelect.style.display = '';

      if (!allChats.length) {
        panelBody.innerHTML = `
          <div class="empty-state">
            <h3>No chats yet</h3>
            <p>Start a conversation with any character on Rosethorn and it will appear here.</p>
            <a class="btn btn-primary" href="index.html">Explore Characters</a>
          </div>
        `;
        return;
      }

      if (!filtered.length) {
        panelBody.innerHTML = `<div class="empty-state"><h3>No matching chats</h3><p>Try a different character name or keyword.</p></div>`;
        return;
      }

      let html = '';

      if (settings.showContinue && !searchQuery) {
        const latest3 = [...allChats]
          .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
          .slice(0, 3);
        if (latest3.length) {
          html += `
            <div class="continue-section">
              <h3 class="sub-heading">Continue</h3>
              <div class="continue-grid">
                ${latest3.map(c => {
                  const fName = c.folderId ? getFolderName(c.folderId) : '';
                  return `
                    <a class="continue-card" href="${escapeHtml(c.url)}">
                      <div class="continue-head">
                        <img class="chat-avatar" src="${escapeHtml(c.characterAvatar)}" alt="" loading="lazy" />
                        <div class="continue-meta">
                          <span class="continue-name">${escapeHtml(c.characterName)}</span>
                          <span class="continue-time">${escapeHtml(formatRelativeTime(c.updatedAt))}</span>
                        </div>
                      </div>
                      ${settings.showPreviews && c.lastMessage ? `<div class="chat-preview">${escapeHtml(c.lastMessage)}</div>` : ''}
                      <div class="card-footer-chips">
                        ${renderPersonaChip(c)}

                        ${fName ? `<span class="meta-pill folder">${escapeHtml(fName)}</span>` : ''}
                      </div>
                    </a>
                  `;
                }).join('')}
              </div>
            </div>
          `;
        }
      }

      const groupsMap = new Map();
      filtered.forEach(c => {
        if (!groupsMap.has(c.characterId)) {
          groupsMap.set(c.characterId, {
            characterId: c.characterId,
            characterName: c.characterName,
            characterAvatar: c.characterAvatar,
            characterStatus: c.characterStatus,
            latestAt: c.updatedAt,
            chats: []
          });
        }
        const g = groupsMap.get(c.characterId);
        g.chats.push(c);
        if (new Date(c.updatedAt) > new Date(g.latestAt)) g.latestAt = c.updatedAt;
      });

      const groups = Array.from(groupsMap.values());
      groups.forEach(g => g.chats.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)));

      if (sortMode === 'newest') groups.sort((a, b) => new Date(b.latestAt) - new Date(a.latestAt));
      else if (sortMode === 'oldest') groups.sort((a, b) => new Date(a.latestAt) - new Date(b.latestAt));
      else if (sortMode === 'most_chats') groups.sort((a, b) => b.chats.length - a.chats.length);
      else if (sortMode === 'name_asc') groups.sort((a, b) => a.characterName.localeCompare(b.characterName));

      html += `
        <div class="list-heading">
          <h3>All Characters</h3>
          <div class="divider-line"></div>
        </div>
        <div class="accordion-list">
          ${groups.map(g => {
            const isOpen = expandedChars.has(g.characterId);
            return `
              <div class="accordion-item${isOpen ? ' open' : ''}" data-char-id="${escapeHtml(g.characterId)}">
                <button type="button" class="accordion-trigger" aria-expanded="${isOpen}" data-toggle-char="${escapeHtml(g.characterId)}">
                  <img class="char-thumb" src="${escapeHtml(g.characterAvatar)}" alt="" loading="lazy" />
                  <div class="char-info">
                    <div class="char-name-row">
                      <span class="char-name">${escapeHtml(g.characterName)}</span>
                      ${renderStatusChip(g.characterStatus)}
                    </div>
                    <div class="char-stats">Chats: <strong>${g.chats.length}</strong> · Last active ${escapeHtml(formatRelativeTime(g.latestAt))}</div>
                  </div>
                  <svg class="accordion-chevron" stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24"><path d="M6 9l6 6l6 -6"></path></svg>
                </button>
                <div class="accordion-body">
                  <div class="accordion-chats">
                    ${g.chats.map(c => {
                      const fName = c.folderId ? getFolderName(c.folderId) : '';
                      return `
                        <div class="chat-row">
                          <div class="chat-row-main">
                            <div class="chat-row-top">
                              <a class="chat-row-title" href="${escapeHtml(c.url)}">${escapeHtml(c.title || `Chat · ${formatRelativeTime(c.updatedAt)}`)}</a>
                              <span class="continue-time">${escapeHtml(formatRelativeTime(c.updatedAt))}</span>
                              ${c.messageCount ? `<span class="meta-pill">${c.messageCount} msgs</span>` : ''}

                              ${fName ? `<span class="meta-pill folder">${escapeHtml(fName)}</span>` : ''}
                            </div>
                            ${settings.showPreviews && c.lastMessage ? `<div class="chat-preview">${escapeHtml(c.lastMessage)}</div>` : ''}
                            <div class="card-footer-chips">${renderPersonaChip(c)}</div>
                          </div>
                          ${renderChatActions(c)}
                        </div>
                      `;
                    }).join('')}
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
      panelBody.innerHTML = html;
    }

    function renderRecentChatsView() {
      const latest15 = [...allChats]
        .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
        .slice(0, RECENT_LIMIT);
      const visible = latest15.filter(matchesSearch);

      panelTitle.textContent = 'Recent Chats';
      panelSub.textContent = `Showing latest ${latest15.length} of ${RECENT_LIMIT} most recent chats`;
      panelToolbar.style.display = 'flex';
      chatSortSelect.style.display = 'none';

      if (!latest15.length) {
        panelBody.innerHTML = `
          <div class="empty-state">
            <h3>No recent chats</h3>
            <p>Your 15 most recently active chats will appear here automatically.</p>
            <a class="btn btn-primary" href="index.html">Explore Characters</a>
          </div>
        `;
        return;
      }

      if (!visible.length) {
        panelBody.innerHTML = `<div class="empty-state"><h3>No matches in recent chats</h3><p>Try clearing the search query.</p></div>`;
        return;
      }

      panelBody.innerHTML = `
        <div class="recent-list">
          ${visible.map((c, idx) => {
            const fName = c.folderId ? getFolderName(c.folderId) : '';
            return `
              <div class="recent-card">
                <span class="recent-rank">${String(idx + 1).padStart(2, '0')}</span>
                <img class="char-thumb" src="${escapeHtml(c.characterAvatar)}" alt="" loading="lazy" />
                <div class="chat-row-main">
                  <div class="chat-row-top">
                    <a class="chat-row-title" href="${escapeHtml(c.url)}">${escapeHtml(c.characterName)}</a>
                    ${renderStatusChip(c.characterStatus)}
                    <span class="continue-time">${escapeHtml(formatRelativeTime(c.updatedAt))}</span>
                    ${c.messageCount ? `<span class="meta-pill">${c.messageCount} msgs</span>` : ''}

                    ${fName ? `<span class="meta-pill folder">${escapeHtml(fName)}</span>` : ''}
                  </div>
                  ${settings.showPreviews && c.lastMessage ? `<div class="chat-preview">${escapeHtml(c.lastMessage)}</div>` : ''}
                  <div class="card-footer-chips">${renderPersonaChip(c)}</div>
                </div>
                ${renderChatActions(c)}
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    function renderFlatChatsView(title, subtitle, list, emptyTitle, emptyDesc) {
      const visible = list.filter(matchesSearch);
      if (sortMode === 'newest') visible.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
      else if (sortMode === 'oldest') visible.sort((a, b) => new Date(a.updatedAt) - new Date(b.updatedAt));
      else if (sortMode === 'name_asc') visible.sort((a, b) => a.characterName.localeCompare(b.characterName));

      panelTitle.textContent = title;
      panelSub.textContent = subtitle;
      panelToolbar.style.display = 'flex';
      chatSortSelect.style.display = '';

      if (!list.length) {
        panelBody.innerHTML = `<div class="empty-state"><h3>${escapeHtml(emptyTitle)}</h3><p>${escapeHtml(emptyDesc)}</p></div>`;
        return;
      }
      if (!visible.length) {
        panelBody.innerHTML = `<div class="empty-state"><h3>No matching chats</h3><p>Try another search term.</p></div>`;
        return;
      }

      panelBody.innerHTML = `
        <div class="recent-list">
          ${visible.map(c => {
            const fName = c.folderId ? getFolderName(c.folderId) : '';
            return `
              <div class="recent-card">
                <img class="char-thumb" src="${escapeHtml(c.characterAvatar)}" alt="" loading="lazy" />
                <div class="chat-row-main">
                  <div class="chat-row-top">
                    <a class="chat-row-title" href="${escapeHtml(c.url)}">${escapeHtml(c.characterName)}</a>
                    ${renderStatusChip(c.characterStatus)}
                    <span class="continue-time">${escapeHtml(formatRelativeTime(c.updatedAt))}</span>
                    ${c.messageCount ? `<span class="meta-pill">${c.messageCount} msgs</span>` : ''}

                    ${fName ? `<span class="meta-pill folder">${escapeHtml(fName)}</span>` : ''}
                  </div>
                  ${settings.showPreviews && c.lastMessage ? `<div class="chat-preview">${escapeHtml(c.lastMessage)}</div>` : ''}
                  <div class="card-footer-chips">${renderPersonaChip(c)}</div>
                </div>
                ${renderChatActions(c)}
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    function renderSettingsView() {
      panelTitle.textContent = 'Chat Settings';
      panelSub.textContent = 'Customize how your chats list behaves.';
      panelToolbar.style.display = 'none';

      panelBody.innerHTML = `
        <div class="settings-list">
          <div class="setting-card">
            <div class="setting-info">
              <h4>Show "Continue" section</h4>
              <p>Display your 3 most recent chats at the top of All Chats.</p>
            </div>
            <label class="switch">
              <input type="checkbox" id="setShowContinue" ${settings.showContinue ? 'checked' : ''} />
              <span class="slider"></span>
            </label>
          </div>
          <div class="setting-card">
            <div class="setting-info">
              <h4>Show message previews</h4>
              <p>Display a short snippet of the last message on chat cards.</p>
            </div>
            <label class="switch">
              <input type="checkbox" id="setShowPreviews" ${settings.showPreviews ? 'checked' : ''} />
              <span class="slider"></span>
            </label>
          </div>
          <div class="setting-card">
            <div class="setting-info">
              <h4>Confirm before deleting chats</h4>
              <p>Ask for confirmation before permanently removing a chat.</p>
            </div>
            <label class="switch">
              <input type="checkbox" id="setConfirmDelete" ${settings.confirmDelete ? 'checked' : ''} />
              <span class="slider"></span>
            </label>
          </div>
          <div class="setting-card">
            <div class="setting-info">
              <h4>Default sort order</h4>
              <p>Choose how characters and chats are ordered by default.</p>
            </div>
            <select id="setDefaultSort" class="sort-select">
              <option value="newest" ${settings.defaultSort === 'newest' ? 'selected' : ''}>Newest</option>
              <option value="oldest" ${settings.defaultSort === 'oldest' ? 'selected' : ''}>Oldest</option>
              <option value="most_chats" ${settings.defaultSort === 'most_chats' ? 'selected' : ''}>Most Chats</option>
              <option value="name_asc" ${settings.defaultSort === 'name_asc' ? 'selected' : ''}>Name (A → Z)</option>
            </select>
          </div>
        </div>
      `;

      const saveSettings = async () => {
        settings.showContinue = document.getElementById('setShowContinue').checked;
        settings.showPreviews = document.getElementById('setShowPreviews').checked;
        settings.confirmDelete = document.getElementById('setConfirmDelete').checked;
        settings.defaultSort = document.getElementById('setDefaultSort').value;
        sortMode = settings.defaultSort;
        chatSortSelect.value = sortMode;
        const value={...settings};
        saves=saves.then(async()=>{
          if(settingsVersion<0)throw Error();
          settingsVersion=(await RT.chatConfig(account,'list',settingsVersion,value)).version;
          localStorage.setItem(SETTINGS_KEY,JSON.stringify(value));
          window.showToast('Chat settings saved');
        }).catch(()=>window.showToast('Settings not saved. Reload to sync changes.'));
      };

      ['setShowContinue', 'setShowPreviews', 'setConfirmDelete', 'setDefaultSort']
        .forEach(id => document.getElementById(id).addEventListener('change', saveSettings));
    }

    function renderActiveView() {
      document.querySelectorAll('.nav-tab-btn').forEach(btn => {
        const active = btn.dataset.navId === activeView;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', String(active));
      });
      renderFoldersSidebar();
      updateCounts();

      if (activeView === 'all') renderAllChatsView();
      else if (activeView === 'recent') renderRecentChatsView();
else if (activeView === 'settings') {
        renderSettingsView();
      } else if (activeView.startsWith('folder:')) {
        const fid = activeView.slice(7);
        const f = folders.find(x => String(x.id) === fid);
        const inFolder = allChats.filter(c => String(c.folderId) === fid);
        renderFlatChatsView(f ? f.name : 'Folder', `Chats in folder: ${inFolder.length}`, inFolder, 'Folder is empty', 'Use the folder icon on any chat to move it here.');
      }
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

    document.querySelectorAll('.nav-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        activeView = btn.dataset.navId;
        renderActiveView();
      });
    });

    function handleSearch(val) {
      searchQuery = val.trim();
      if (chatSearchInput.value !== val) chatSearchInput.value = val;
      if (headerSearch.value !== val) headerSearch.value = val;
      renderActiveView();
    }
    chatSearchInput.addEventListener('input', e => handleSearch(e.target.value));
    headerSearch.addEventListener('input', e => handleSearch(e.target.value));
    chatSortSelect.addEventListener('change', e => {
      sortMode = e.target.value;
      renderActiveView();
    });

    document.getElementById('newFolderBtn').addEventListener('click', () => {
      editingFolderId = null;
      document.getElementById('folderModalTitle').textContent = 'New Folder';
      document.getElementById('folderNameInput').value = '';
      openModal('folderModal');
      setTimeout(() => document.getElementById('folderNameInput').focus(), 40);
    });

    document.getElementById('folderForm').addEventListener('submit', async e => {
      e.preventDefault();
      const name = document.getElementById('folderNameInput').value.trim();
      if (!name) return;

      if (editingFolderId) {
        const target = folders.find(f => String(f.id) === String(editingFolderId));
        try{
          const res=await fetch(API.endpoints.chatFolderById(editingFolderId),{method:'PATCH',credentials:'include',headers:API.headers,body:JSON.stringify({name})});
          if(!res.ok)throw Error();
          if(target)target.name=name;
        }catch{return window.showToast('Could not rename folder.')}
        window.showToast('Folder renamed');
      }else{
        let created;
        try{
          const res=await fetch(API.endpoints.chatFolders(),{method:'POST',credentials:'include',headers:API.headers,body:JSON.stringify({name})});
          if(!res.ok)throw Error();
          created=await res.json();
        }catch{return window.showToast('Could not create folder.')}
        folders.push({ id: String(created.id), name: created.name || name });
        window.showToast('Folder created');
      }

      localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
      closeModal('folderModal');
      renderActiveView();
    });

    folderListEl.addEventListener('click', e => {
      const openBtn = e.target.closest('[data-open-folder]');
      if (openBtn) {
        activeView = `folder:${openBtn.dataset.openFolder}`;
        renderActiveView();
        return;
      }
      const renameBtn = e.target.closest('[data-rename-folder]');
      if (renameBtn) {
        const f = folders.find(x => String(x.id) === renameBtn.dataset.renameFolder);
        if (!f) return;
        editingFolderId = f.id;
        document.getElementById('folderModalTitle').textContent = 'Rename Folder';
        document.getElementById('folderNameInput').value = f.name;
        openModal('folderModal');
        return;
      }
      const delBtn = e.target.closest('[data-delete-folder]');
      if (delBtn) {
        const f = folders.find(x => String(x.id) === delBtn.dataset.deleteFolder);
        if (!f) return;
        pendingDelete = { type: 'folder', id: f.id };
        document.getElementById('confirmModalTitle').textContent = `Delete "${f.name}"?`;
        document.getElementById('confirmModalText').textContent = 'Chats inside this folder will not be deleted — they will stay in All Chats.';
        openModal('confirmModal');
      }
    });

    panelBody.addEventListener('click', async e => {
      const toggleChar = e.target.closest('[data-toggle-char]');
      if (toggleChar) {
        const cid = toggleChar.dataset.toggleChar;
        if (expandedChars.has(cid)) expandedChars.delete(cid);
        else expandedChars.add(cid);
        renderActiveView();
        return;
      }

      const assignBtn = e.target.closest('[data-assign-folder]');
      if (assignBtn) {
        assigningChatId = assignBtn.dataset.assignFolder;
        const chat = allChats.find(c => c.id === assigningChatId);
        const sel = document.getElementById('assignFolderSelect');
        sel.innerHTML = `<option value="">No folder</option>` +
          folders.map(f => `<option value="${escapeHtml(f.id)}" ${chat && String(chat.folderId) === String(f.id) ? 'selected' : ''}>${escapeHtml(f.name)}</option>`).join('');
        openModal('assignFolderModal');
        return;
      }

      const pubBtn = e.target.closest('[data-toggle-publish]');
      if (pubBtn) {
        const chat = allChats.find(c => c.id === pubBtn.dataset.togglePublish);
        if (!chat) return;
        chat.isPublic = !chat.isPublic;
        renderActiveView();
        window.showToast(chat.isPublic ? 'Chat published' : 'Chat set to private');
        try {
          await fetch(API.endpoints.chatPublish(chat.id), {
            method: 'PUT', credentials: 'include', headers: API.headers,
            body: JSON.stringify({ is_public: chat.isPublic })
          });
        } catch {}
        return;
      }

      const delChatBtn = e.target.closest('[data-delete-chat]');
      if (delChatBtn) {
        const id = delChatBtn.dataset.deleteChat;
        if (!settings.confirmDelete) {
          await performDeleteChat(id);
        } else {
          pendingDelete = { type: 'chat', id };
          document.getElementById('confirmModalTitle').textContent = 'Delete chat?';
          document.getElementById('confirmModalText').textContent = 'This conversation will be permanently deleted.';
          openModal('confirmModal');
        }
      }
    });

    document.getElementById('confirmAssignFolderBtn').addEventListener('click', async () => {
      if (!assigningChatId) return;
      const folderId = document.getElementById('assignFolderSelect').value || null;
      const chat = allChats.find(c => c.id === assigningChatId);
      if (!chat) return;
      const local = window.RosethornChats.isLocal(chat.id);
      if (local) {
        try {
          window.RosethornChats.moveLocal(chat.id, folderId);
        } catch {
          window.showToast('Could not move chat.');
          return;
        }
      }
      if(!local){
        try{await window.RosethornChats.update(chat.id,{folder_id:folderId})}
        catch{return window.showToast('Could not move chat.')}
      }
      chat.folderId = folderId;
      closeModal('assignFolderModal');
      renderActiveView();
      window.showToast(folderId ? 'Chat moved to folder' : 'Chat removed from folder');

    });

    async function performDeleteChat(id) {
      const local = window.RosethornChats.isLocal(id);
      if (local) {
        try {
          window.RosethornChats.deleteLocal(id);
        } catch {
          window.showToast('Could not delete chat.');
          return;
        }
      }
      allChats = allChats.filter(c => c.id !== id);
      renderActiveView();
      window.showToast('Chat deleted');
      if (local) return;
      try {
        await fetch(API.endpoints.chatById(id), { method: 'DELETE', credentials: 'include', headers: API.headers });
      } catch {}
    }

    document.getElementById('confirmDeleteBtn').addEventListener('click', async () => {
      if (!pendingDelete) return;
      const task = pendingDelete;
      pendingDelete = null;
      closeModal('confirmModal');

      if (task.type === 'chat') {
        await performDeleteChat(task.id);
      } else if (task.type === 'folder') {
        try {
          const res=await fetch(API.endpoints.chatFolderById(task.id),{method:'DELETE',credentials:'include',headers:API.headers});
          if(!res.ok)throw Error();
          window.RosethornChats.clearLocalFolder(task.id);
        } catch {
          window.showToast('Could not delete folder.');
          return;
        }
        folders = folders.filter(f => String(f.id) !== String(task.id));
        allChats.forEach(c => { if (String(c.folderId) === String(task.id)) c.folderId = null; });
        localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
        if (activeView === `folder:${task.id}`) activeView = 'all';
        renderActiveView();
        window.showToast('Folder deleted');

      }
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        ['folderModal', 'assignFolderModal', 'confirmModal'].forEach(closeModal);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        chatSearchInput.focus();
      }
    });

    async function loadChatsData() {
      panelBody.innerHTML = '<div class="skeleton-row"></div><div class="skeleton-row"></div><div class="skeleton-row"></div>';
      allChats = [];

      try {
        const cachedFolders = JSON.parse(localStorage.getItem(FOLDERS_KEY) || '[]');
        if (Array.isArray(cachedFolders)) folders = cachedFolders;
      } catch {}

      try {
        const [chatsRes, foldersRes, settingsRes] = await Promise.allSettled([
          fetch(API.endpoints.myChats(), { credentials: 'include', headers: API.headers }),
          fetch(API.endpoints.chatFolders(), { credentials: 'include', headers: API.headers }),
          readSettings()
        ]);

        if (chatsRes.status === 'fulfilled' && chatsRes.value.ok) {
          const data = await chatsRes.value.json();
          const list = Array.isArray(data) ? data : (data.chats || []);
          allChats = list.map(normalizeChat);
        }
        if (foldersRes.status === 'fulfilled' && foldersRes.value.ok) {
          const data = await foldersRes.value.json();
          const list = Array.isArray(data) ? data : (data.folders || []);
          folders = list.map(f => ({ id: String(f.id), name: f.name || 'Folder' }));
          localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
        }
        if (settingsRes.status === 'fulfilled' && settingsRes.value.ok) {
          const data = await settingsRes.value.json();
          if (data && typeof data === 'object') {
            settings = { ...settings, ...(data.settings || data) };
            sortMode = settings.defaultSort || sortMode;
            chatSortSelect.value = sortMode;
          }
        }
      } catch {}

      try {
        allChats.push(...window.RosethornChats.localChats().map(normalizeChat));
      } catch {}

      renderActiveView();
    }

    loadChatsData();
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden&&!document.body.classList.contains('no-scroll'))saves.then(loadChatsData);
    });
    window.addEventListener('pageshow', event => {
      if (event.persisted) loadChatsData();
    });
