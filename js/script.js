const API = window.ROSETHORN_API || {
  baseUrl: '/api',
  headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
  endpoints: {
    authMe: () => '/api/auth/me',
    scripts: () => '/api/me/scripts',
    scriptById: id => `/api/me/scripts/${encodeURIComponent(id)}`,
    publicScriptById: id => `/api/scripts/${encodeURIComponent(id)}`,
    scriptPublish: id => `/api/me/scripts/${encodeURIComponent(id)}/publish`
  }
};

const SCRIPTS_KEY = 'rosethorn_scripts_v1';
const NAMED_THEMES = {
  purple: '#C084FC', orange: '#FB923C', sunset: '#F472B6', midnight: '#818CF8',
  red: '#FB7185', candy: '#FF2F87', forest: '#39FF9E', sky: '#38BDF8'
};

let scripts = [];
let currentScript = null;
let currentUserHandle = 'creator';
let hasUnsaved = false;
let rawSourceText = '';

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
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [192, 132, 252];
  return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
}

function resolveThemeHex(s) {
  const raw = s?.themeColor || s?.theme || '#C084FC';
  return NAMED_THEMES[raw] || (/^#[0-9a-fA-F]{6}$/.test(raw) ? raw : '#C084FC');
}

function formatRelativeTime(iso) {
  if (!iso) return 'less than a minute ago';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'less than a minute ago';
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 60) return 'less than a minute ago';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function typeSvg(type, size = 18, strokeWidth = 1.5) {
  if (type === 'advanced') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.75 4.25C7.15 4.25 6.4 5 6.4 6.55V9.5C6.4 10.95 5.75 11.7 4.25 12C5.75 12.3 6.4 13.05 6.4 14.5V17.45C6.4 19 7.15 19.75 8.75 19.75"></path><path d="M15.25 4.25C16.85 4.25 17.6 5 17.6 6.55V9.5C17.6 10.95 18.25 11.7 19.75 12C18.25 12.3 17.6 13.05 17.6 14.5V17.45C17.6 19 16.85 19.75 15.25 19.75"></path><path d="M12 9.1C12.25 10.75 12.6 11.4 13.9 12C12.6 12.6 12.25 13.25 12 14.9C11.75 13.25 11.4 12.6 10.1 12C11.4 11.4 11.75 10.75 12 9.1Z" fill="currentColor" stroke-width="1"></path></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 7.2C10.1 5.75 7.55 5.1 4.25 5.25V17.9C7.55 17.75 10.1 18.4 12 19.85C13.9 18.4 16.45 17.75 19.75 17.9V5.25C16.45 5.1 13.9 5.75 12 7.2Z"></path><path d="M12 7.2V19.85"></path><path d="M2.75 8V19.4C6.6 19.25 9.7 19.8 12 21.25C14.3 19.8 17.4 19.25 21.25 19.4V8" opacity="0.55"></path><path d="M14.75 6.05V11.75L16.1 10.55L17.45 11.75V5.5"></path></svg>`;
}

function defaultStarterCode(title) {
  return `/**\n * ${title || 'Untitled Script'}\n *\n * Your custom script to modify character behavior\n */\n\n// Example: Modify character based on message count\nif (context.chat.message_count < 5) {\n    // New conversation - be more formal\n    context.character.personality += ", polite and formal";\n} else {\n    // Established conversation - be more casual\n    context.character.personality += ", relaxed and friendly";\n}\n\n// Example: React to last message\nif (context.chat.last_message.toLowerCase().includes('hello')) {\n    context.character.scenario += " They greet you warmly.";\n}`;
}

function sanitizeAboutHtml(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = String(html || '');
  tpl.content.querySelectorAll('script, style, iframe, object, embed').forEach(n => n.remove());
  tpl.content.querySelectorAll('*').forEach(el => {
    [...el.attributes].forEach(attr => {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || (name === 'href' && attr.value.trim().toLowerCase().startsWith('javascript:'))) {
        el.removeAttribute(attr.name);
      }
    });
  });
  return tpl.innerHTML.trim();
}

function formatLorebookSourceJson(script) {
  const entries = (script.entries || []).map((e, i) => {
    const keysRaw = String(e.keywords || '');
    const keyArr = keysRaw.split(',').map(k => k.trim()).filter(Boolean);
    const obj = {
      category: e.tag || 'general',
      content: String(e.content || ''),
      enabled: e.active !== undefined ? Boolean(e.active) : true,
      id: String(e.id || `entry_${i + 1}`),
      key: keyArr,
      keysRaw,
      minMessages: Number(e.minMessages ?? 0),
      priority: Number(e.priority ?? Math.max(1, 10 - i)),
      probability: Number(e.probability ?? 100)
    };
    if (e.constant) obj.constant = true;
    if (e.secondaryKeys) obj.secondaryKeys = String(e.secondaryKeys);
    return obj;
  });
  return JSON.stringify(entries, null, 2);
}

function highlightJsonLine(line) {
  const esc = escapeHtml(line);
  return esc
    .replace(/^(\s*)(&quot;[^&]*?&quot;)(\s*:)/, '$1<span class="tok-string">$2</span><span class="tok-punct">$3</span>')
    .replace(/(:\s*)(&quot;(?:\\.|[^&]|&(?!quot;))*?&quot;)/g, '$1<span class="tok-string">$2</span>')
    .replace(/(\[\s*|,\s*)(&quot;(?:\\.|[^&]|&(?!quot;))*?&quot;)/g, '$1<span class="tok-string">$2</span>')
    .replace(/\b(true|false|null)\b/g, '<span class="tok-bool">$1</span>')
    .replace(/(:\s*)(-?\d+(?:\.\d+)?)/g, '$1<span class="tok-number">$2</span>');
}

function highlightJsLine(line) {
  const trimmed = line.trim();
  if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*') || trimmed.endsWith('*/')) {
    return `<span class="tok-comment">${escapeHtml(line)}</span>`;
  }
  // Tokenize strings, comments, keywords, numbers, and method calls safely
  const tokenRe = /(\/\/.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:if|else|for|while|return|const|let|var|function|new|switch|case|break|continue|of|in|try|catch|throw)\b|\b(?:true|false|null|undefined)\b|\b\d+(?:\.\d+)?\b|\.[A-Za-z_$][\w$]*(?=\s*\()|\b(?:context|chat|character|Math|Date|Array|Object|String|RegExp)\b)/g;
  let out = '';
  let last = 0;
  let m;
  while ((m = tokenRe.exec(line)) !== null) {
    if (m.index > last) out += escapeHtml(line.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('//')) out += `<span class="tok-comment">${escapeHtml(tok)}</span>`;
    else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith('`')) out += `<span class="tok-string">${escapeHtml(tok)}</span>`;
    else if (/^(true|false|null|undefined)$/.test(tok)) out += `<span class="tok-bool">${escapeHtml(tok)}</span>`;
    else if (/^\d/.test(tok)) out += `<span class="tok-number">${escapeHtml(tok)}</span>`;
    else if (tok.startsWith('.')) out += `.<span class="tok-fn">${escapeHtml(tok.slice(1))}</span>`;
    else if (/^(context|chat|character|Math|Date|Array|Object|String|RegExp)$/.test(tok)) out += `<span class="tok-ident">${escapeHtml(tok)}</span>`;
    else out += `<span class="tok-keyword">${escapeHtml(tok)}</span>`;
    last = tokenRe.lastIndex;
  }
  if (last < line.length) out += escapeHtml(line.slice(last));
  return out || '&nbsp;';
}

function renderSourceCode(script) {
  const isAdvanced = script.type === 'advanced';
  rawSourceText = isAdvanced
    ? (script.code && script.code.trim() ? script.code : defaultStarterCode(script.title))
    : formatLorebookSourceJson(script);

  document.getElementById('sourceHeading').textContent = isAdvanced ? 'Script Source' : 'Lorebook Source';
  const canCopyDl = Boolean(script.allowCopyDownload ?? script.isCodePublic ?? false);
  document.getElementById('accessLabel').textContent = script.isPublic
    ? (canCopyDl ? 'Public · Copy & download enabled' : 'Public · Copy & download disabled')
    : (canCopyDl ? 'Private · Copy & download enabled' : 'Owner access');
  const copyBtn = document.getElementById('copySourceBtn');
  const dlBtn = document.getElementById('downloadSourceBtn');
  if (copyBtn) copyBtn.style.display = canCopyDl ? 'inline-flex' : 'none';
  if (dlBtn) dlBtn.style.display = canCopyDl ? 'inline-flex' : 'none';
  document.getElementById('depthLabel').textContent = `Context depth ${script.depth || 3}`;
  document.getElementById('extraSourceMeta').textContent = isAdvanced
    ? ` · ${rawSourceText.split('\n').length} lines`
    : ` · ${(script.entries || []).length} ${(script.entries || []).length === 1 ? 'entry' : 'entries'}`;

  const lines = rawSourceText.split('\n');
  const gutterEl = document.getElementById('sourceGutter');
  const linesEl = document.getElementById('sourceCodeLines');

  gutterEl.innerHTML = lines.map((ln, idx) => {
    const foldable = /[\{\[]\s*$/.test(ln) || ln.trim().startsWith('/**');
    return `<div class="code-gutter-line"><span>${idx + 1}</span><span class="fold-mark">${foldable ? '⌄' : ''}</span></div>`;
  }).join('');

  linesEl.innerHTML = lines.map(ln => {
    const html = isAdvanced ? highlightJsLine(ln) : highlightJsonLine(ln);
    return `<div class="code-line">${html || '&nbsp;'}</div>`;
  }).join('');
}

function setUnsaved(flag) {
  hasUnsaved = flag;
  document.getElementById('unsavedPill').classList.toggle('visible', flag);
}

function renderPage() {
  if (!currentScript) return;
  const s = currentScript;
  Routes.show(s.type==='lorebook'?'lorebook':'script',s.id,s.title);
  const isAdvanced = s.type === 'advanced';
  const hex = resolveThemeHex(s);
  const [r, g, b] = hexToRgb(hex);

  document.documentElement.style.setProperty('--accent', hex);
  document.documentElement.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.18)`);
  document.documentElement.style.setProperty('--accent-border', `rgba(${r}, ${g}, ${b}, 0.44)`);
  const isLightAccent = (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.66;
  document.documentElement.style.setProperty('--cover-icon-ink', isLightAccent ? '#121016' : '#FFFFFF');

  document.title = `${s.title} — Scripts — Rosethorn`;

  // Top bar
  document.getElementById('barTypeIcon').innerHTML = typeSvg(s.type, 18, 1.6);
  document.getElementById('barTitle').textContent = s.title;
  document.getElementById('editScriptLink').href = `script_editor.html?id=${encodeURIComponent(s.id)}`;
  document.getElementById('configureLink').href = `create_script.html?id=${encodeURIComponent(s.id)}`;

  const publishBtn = document.getElementById('publishBtn');
  const publishBtnLabel = document.getElementById('publishBtnLabel');
  const unpublishBtn = document.getElementById('unpublishBtn');
  publishBtn.classList.toggle('is-live', Boolean(s.isPublic) && !hasUnsaved);
  publishBtnLabel.textContent = s.isPublic ? (hasUnsaved ? 'Publish Updates' : 'Published') : 'Publish';
  if (unpublishBtn) unpublishBtn.style.display = s.isPublic ? 'inline-flex' : 'none';

  // Cover
  const coverBox = document.getElementById('coverBox');
  const coverFallback = document.getElementById('coverFallback');
  const oldImg = coverBox.querySelector('img.cover-img-el');
  if (oldImg) oldImg.remove();
  if (s.thumbnailUrl) {
    coverFallback.style.display = 'none';
    const img = document.createElement('img');
    img.className = 'cover-img-el';
    img.src = s.thumbnailUrl;
    img.alt = s.title;
    coverBox.prepend(img);
  } else {
    coverFallback.style.display = 'grid';
    coverFallback.innerHTML = typeSvg(s.type, 74, 1.05);
  }

  // Stats ribbon
  document.getElementById('statMessages').textContent = Number(s.messageCount || 0).toLocaleString();
  document.getElementById('statBots').textContent = String((s.characters || []).length);

  // Hero copy
  document.getElementById('heroTitle').textContent = s.title;
  document.getElementById('heroTypeBadge').innerHTML = `${typeSvg(s.type, 14, 1.6)} ${isAdvanced ? 'Advanced Script' : 'Lorebook'}`;

  const creatorName = s.creatorName || currentUserHandle || 'creator';
  const authorLink = document.getElementById('authorLink');
  authorLink.textContent = `@${creatorName.replace(/^@/, '')}`;
  authorLink.href = `profile.html?user=${encodeURIComponent(creatorName.replace(/^@/, ''))}`;

  document.getElementById('createdLabel').textContent = `Created ${formatRelativeTime(s.createdAt)}`;
  document.getElementById('updatedLabel').textContent = `Updated ${formatRelativeTime(s.updatedAt)}`;

  const visChip = document.getElementById('visibilityChip');
  visChip.textContent = s.isPublic ? 'Public' : 'Private';
  visChip.classList.toggle('public', Boolean(s.isPublic));

  // Linked characters
  const charsStrip = document.getElementById('assignedCharsStrip');
  const chars = s.characters || [];
  if (chars.length) {
    charsStrip.innerHTML = chars.map(ch => `
      <a class="assigned-chip" href="character.html?id=${encodeURIComponent(ch.id || '')}">
        ${ch.avatar ? `<img src="${escapeHtml(ch.avatar)}" alt="" />` : `<span class="assigned-chip-av">${escapeHtml((ch.name || 'C').charAt(0).toUpperCase())}</span>`}
        <span>${escapeHtml(ch.name || 'Character')}</span>
      </a>
    `).join('');
  } else {
    charsStrip.innerHTML = '';
  }

  // About this script
  const aboutView = document.getElementById('aboutContentView');
  const richDesc = s.aboutHtml || (s.description ? `<p>${escapeHtml(s.description).replace(/\n/g, '<br>')}</p>` : '');
  aboutView.innerHTML = richDesc ? sanitizeAboutHtml(richDesc) : `<p class="empty-desc">No description yet.</p>`;

  // Source viewer
  renderSourceCode(s);
}

// ================= INLINE ABOUT EDITOR =================
const aboutView = document.getElementById('aboutContentView');
const aboutEditorWrap = document.getElementById('aboutEditorWrap');
const aboutEditable = document.getElementById('aboutEditable');
const editAboutBtn = document.getElementById('editAboutBtn');

editAboutBtn.addEventListener('click', () => {
  if (!currentScript) return;
  const existing = currentScript.aboutHtml || (currentScript.description ? `<p>${escapeHtml(currentScript.description).replace(/\n/g, '<br>')}</p>` : '');
  aboutEditable.innerHTML = sanitizeAboutHtml(existing);
  aboutView.style.display = 'none';
  aboutEditorWrap.classList.add('open');
  editAboutBtn.style.display = 'none';
  aboutEditable.focus();
});

document.getElementById('richToolbar').addEventListener('click', e => {
  const btn = e.target.closest('[data-cmd]');
  if (!btn) return;
  const cmd = btn.dataset.cmd;
  if (cmd === 'createLink') {
    const url = prompt('Enter URL (https://...)');
    if (url && /^https?:\/\//i.test(url.trim())) {
      document.execCommand('createLink', false, url.trim());
    }
  } else if (cmd === 'formatBlock') {
    document.execCommand('formatBlock', false, btn.dataset.val || 'p');
  } else {
    document.execCommand(cmd, false, null);
  }
  aboutEditable.focus();
});

function closeAboutEditor() {
  aboutEditorWrap.classList.remove('open');
  aboutView.style.display = 'block';
  editAboutBtn.style.display = 'inline-flex';
}

document.getElementById('cancelAboutBtn').addEventListener('click', closeAboutEditor);

document.getElementById('applyAboutBtn').addEventListener('click', () => {
  if (!currentScript) return;
  const cleaned = sanitizeAboutHtml(aboutEditable.innerHTML);
  const plainText = aboutEditable.textContent.trim();
  currentScript.aboutHtml = plainText ? cleaned : '';
  currentScript.description = plainText;
  setUnsaved(true);
  closeAboutEditor();
  renderPage();
  window.showToast('Description updated — click Save or Publish to persist');
});

// ================= SAVE & PUBLISH =================
function persistLocal() {
  try { localStorage.setItem(SCRIPTS_KEY, JSON.stringify(scripts)); } catch {}
}

async function saveScript(makePublic = null) {
  if (!currentScript) return;
  if (makePublic !== null) currentScript.isPublic = makePublic;
  currentScript.updatedAt = new Date().toISOString();

  const idx = scripts.findIndex(x => String(x.id) === String(currentScript.id));
  if (idx !== -1) scripts[idx] = currentScript;
  else scripts.unshift(currentScript);
  persistLocal();
  setUnsaved(false);
  renderPage();

  try {
    await fetch(API.endpoints.scriptById(currentScript.id), {
      method: 'PATCH',
      credentials: 'include',
      headers: API.headers,
      body: JSON.stringify({
        description: currentScript.description,
        aboutHtml: currentScript.aboutHtml,
        isPublic: Boolean(currentScript.isPublic),
        updatedAt: currentScript.updatedAt
      })
    });
    if (makePublic === true && API.endpoints.scriptPublish) {
      await fetch(API.endpoints.scriptPublish(currentScript.id), {
        method: 'POST', credentials: 'include', headers: API.headers
      });
    }
  } catch {}

  window.showToast(
    makePublic === true ? 'Published!' : (makePublic === false ? 'Hidden (Private)' : 'Saved changes')
  );
}

let pendingPublishAction = null;
const pubConfirmModal = document.getElementById('publishConfirmModal');
function openPublishConfirm(action) {
  if (!currentScript) return;
  pendingPublishAction = action;
  const kind = currentScript.type === 'advanced' ? 'Script' : 'Lorebook';
  const titleEl = document.getElementById('publishConfirmTitle');
  const textEl = document.getElementById('publishConfirmText');
  const submitEl = document.getElementById('submitPublishConfirmBtn');
  if (action === 'unpublish') {
    titleEl.textContent = `Hide ${kind} (Make Private)?`;
    textEl.innerHTML = `Are you sure you want to hide <strong style="color:#fff;">${escapeHtml(currentScript.title)}</strong>? It will become Private and no longer visible to other users.`;
    submitEl.className = 'bar-btn unpublish';
    submitEl.textContent = 'Yes, Make Private';
  } else {
    titleEl.textContent = currentScript.isPublic ? `Publish ${kind} Updates?` : `Publish ${kind}?`;
    textEl.innerHTML = `Are you sure you want to publish <strong style="color:#fff;">${escapeHtml(currentScript.title)}</strong>? It will be publicly visible on Rosethorn.`;
    submitEl.className = 'bar-btn publish';
    submitEl.textContent = 'Confirm Publish';
  }
  pubConfirmModal.classList.add('open');
}
function closePublishConfirm() {
  pendingPublishAction = null;
  pubConfirmModal.classList.remove('open');
}
document.getElementById('closePublishConfirmBtn').addEventListener('click', closePublishConfirm);
document.getElementById('cancelPublishConfirmBtn').addEventListener('click', closePublishConfirm);
pubConfirmModal.addEventListener('click', e => { if (e.target === pubConfirmModal) closePublishConfirm(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && pubConfirmModal.classList.contains('open')) closePublishConfirm(); });
document.getElementById('submitPublishConfirmBtn').addEventListener('click', () => {
  const act = pendingPublishAction;
  closePublishConfirm();
  if (act === 'publish') saveScript(true);
  else if (act === 'unpublish') saveScript(false);
});

document.getElementById('savePrivateBtn').addEventListener('click', () => saveScript(null));
document.getElementById('publishBtn').addEventListener('click', () => {
  if (!currentScript) return;
  if (currentScript.isPublic && !hasUnsaved) openPublishConfirm('unpublish');
  else openPublishConfirm('publish');
});
document.getElementById('unpublishBtn')?.addEventListener('click', () => {
  if (!currentScript) return;
  openPublishConfirm('unpublish');
});

// ================= CONFIGURE MODAL =================
document.getElementById('configureLink')?.addEventListener('click', e => {
  if (!currentScript || !window.RosethornScriptConfigModal) return;
  e.preventDefault();
  window.RosethornScriptConfigModal.open(currentScript, async patch => {
    Object.assign(currentScript, patch);
    const idx = scripts.findIndex(x => String(x.id) === String(currentScript.id));
    if (idx !== -1) scripts[idx] = currentScript;
    persistLocal();
    renderPage();
    try {
      await fetch(API.endpoints.scriptById(currentScript.id), {
        method: 'PATCH', credentials: 'include', headers: API.headers, body: JSON.stringify(patch)
      });
    } catch {}
    window.showToast('Settings saved');
  });
});

// ================= COPY & DOWNLOAD SOURCE =================
document.getElementById('copySourceBtn').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(rawSourceText);
    window.showToast('Source copied to clipboard');
  } catch {
    window.showToast('Copy failed');
  }
});

document.getElementById('downloadSourceBtn').addEventListener('click', () => {
  if (!currentScript) return;
  const isAdv = currentScript.type === 'advanced';
  const ext = isAdv ? 'js' : 'json';
  const mime = isAdv ? 'application/javascript' : 'application/json';
  const blob = new Blob([rawSourceText], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${(currentScript.title || 'script').replace(/[^a-z0-9_-]+/gi, '_')}.${ext}`;
  a.click();
});

// ================= INIT =================
async function initScriptPage() {
  // Load signed-in handle if available
  try {
    const meRes = await fetch(API.endpoints.authMe(), { credentials: 'include', headers: API.headers });
    if (meRes.ok) {
      const me = await meRes.json();
      const u = me.user || me;
      if (u?.username || u?.name) currentUserHandle = u.username || u.name;
    }
  } catch {}

  try {
    const cached = JSON.parse(localStorage.getItem(SCRIPTS_KEY) || '[]');
    if (Array.isArray(cached)) scripts = cached;
  } catch {}

  const targetId = new URLSearchParams(window.location.search).get('id');

  // Try fetching from DB
  try {
    const endpoint = targetId
      ? (API.endpoints.scriptById ? API.endpoints.scriptById(targetId) : `/api/me/scripts/${encodeURIComponent(targetId)}`)
      : API.endpoints.scripts();
    const res = await fetch(endpoint, { credentials: 'include', headers: API.headers });
    if (res.ok) {
      const data = await res.json();
      if (targetId) {
        const fetched = data.script || data;
        if (fetched && fetched.id) currentScript = fetched;
      } else {
        const list = Array.isArray(data) ? data : (data.scripts || data.data || []);
        if (list.length) {
          scripts = list;
          currentScript = list[0];
        }
      }
    }
  } catch {}

  if (!currentScript && scripts.length) {
    currentScript = scripts.find(s => String(s.id) === String(targetId)) || (!targetId && scripts[0]);
  }

  if(!currentScript&&targetId){
    try{currentScript=await RT.scriptInfo(targetId)}catch{}
  }
  if(!currentScript&&targetId){document.getElementById('heroTitle').textContent='Script unavailable';return}
  if (!currentScript) {
    currentScript = {
      id: targetId || 'scr_preview',
      title: 'New Lorebook',
      type: 'lorebook',
      themeColor: '#C084FC',
      description: '',
      depth: 3,
      isPublic: false,
      messageCount: 0,
      characters: [],
      entries: [{ id: 'ent_1', keywords: '', content: '', tag: 'general', active: true }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  }

  renderPage();
  if(currentScript.readOnly)document.querySelectorAll('.bar-btn,#downloadSourceBtn,#copySourceBtn').forEach(el=>el.style.display='none');
}

initScriptPage();
