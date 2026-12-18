const API = window.ROSETHORN_API || {
  baseUrl: '/api',
  headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
  endpoints: {
    scripts: () => '/api/me/scripts',
    scriptById: id => `/api/me/scripts/${encodeURIComponent(id)}`,
    scriptThemeColors: () => '/api/me/script-theme-colors'
  }
};

const SCRIPTS_KEY = 'rosethorn_scripts_v1';
// Dedicated localStorage key — completely separate from character creator favorite colors
const SCRIPT_COLORS_KEY = 'rosethorn_script_theme_colors_v1:'+window.RT.owner();
const MAX_COLOR_SLOTS = 6;
const DEFAULT_THEME_HEX = '#C084FC';
const FALLBACK_QUICK_COLORS = ['#C084FC', '#FB923C', '#F472B6', '#818CF8', '#39FF9E', '#38BDF8'];

const NAMED_THEME_TO_HEX = {
  purple: '#C084FC',
  orange: '#FB923C',
  sunset: '#F472B6',
  midnight: '#818CF8',
  red: '#FB7185',
  candy: '#FF2F87',
  forest: '#39FF9E',
  sky: '#38BDF8'
};

const ADVANCED_TEMPLATES = {
  basic: {
    label: 'Basic Template',
    code: `// Basic Script Template\nconst recent = context.chat.last_messages || [];\nif (recent.length > 0) {\n  // Modify context.character.scenario or personality here\n}`
  },
  relationship_full: {
    label: 'Relationship Progression',
    code: `// Relationship Progression Template\nconst recent = (context.chat.last_messages || []).map(m => m.message || '').join(' ').toLowerCase();\nlet stage = 'Acquaintance';\nif (recent.includes('trust') || recent.includes('friend')) stage = 'Close Ally';\nif (recent.includes('love') || recent.includes('kiss')) stage = 'Romantic Partner';\ncontext.character.scenario += '\n[Relationship Stage: ' + stage + ']';`
  },
  scenario_full: {
    label: 'Dynamic Scenarios',
    code: `// Dynamic Scenarios Template\nconst lastMsg = (context.chat.last_messages?.[0]?.message || '').toLowerCase();\nif (lastMsg.includes('storm') || lastMsg.includes('rain')) {\n  context.character.scenario += '\nA sudden storm changes the atmosphere outside.';\n}`
  },
  memory_full: {
    label: 'Memory System',
    code: `// Memory System Template\nconst messages = context.chat.last_messages || [];\nconst highlights = messages.slice(0, 3).map(m => m.message).filter(Boolean);\nif (highlights.length) {\n  context.character.scenario += '\n[Recent Memory Focus]: ' + highlights[0].slice(0, 140);\n}`
  },
  lore_full: {
    label: 'Dynamic Lorebook',
    code: `// Dynamic Lorebook Template\nconst text = (context.chat.last_messages || []).map(m => m.message || '').join(' ').toLowerCase();\nconst entries = [\n  { keys: ['academy', 'campus'], lore: 'The ancient academy hides secrets behind every corridor.' }\n];\nfor (const entry of entries) {\n  if (entry.keys.some(k => text.includes(k))) {\n    context.character.scenario += '\n' + entry.lore;\n  }\n}`
  },
  advanced_lore_full: {
    label: 'Advanced Lorebook',
    code: `// Advanced Lorebook Template (Priority & Token-Aware)\nconst text = (context.chat.last_messages || []).map(m => m.message || '').join(' ').toLowerCase();\nconst entries = [\n  { keys: ['resort', 'mountain'], priority: 10, lore: 'A secluded alpine resort surrounded by pine forests and snow.' }\n];\nentries\n  .filter(e => e.keys.some(k => text.includes(k)))\n  .sort((a, b) => b.priority - a.priority)\n  .forEach(e => { context.character.scenario += '\n' + e.lore; });`
  },
  time_based_full: {
    label: 'Time-Based Scenario',
    code: `// Time-Based Scenario Template\nconst count = context.chat.message_count || (context.chat.last_messages || []).length;\nconst phase = count < 10 ? 'Morning' : count < 25 ? 'Afternoon' : 'Late Evening';\ncontext.character.scenario += '\n[Current Time of Day: ' + phase + ']';`
  }
};

const state = {
  editingId: new URLSearchParams(window.location.search).get('id') || null,
  type: 'lorebook',
  template: 'basic',
  existingCode: '',
  hue: 270,
  sat: 95,
  light: 75,
  themeHex: DEFAULT_THEME_HEX,
  thumbnailDataUrl: '',
  savedScriptColors: []
};

const titleInput = document.getElementById('scriptTitle');
const titleCount = document.getElementById('titleCount');
const descInput = document.getElementById('scriptDesc');
const descCount = document.getElementById('descCount');
const depthInput = document.getElementById('messageDepth');
const depthDesc = document.getElementById('depthDesc');
const templateSection = document.getElementById('templateSection');
const templateSelect = document.getElementById('scriptTemplate');
const submitBtn = document.getElementById('submitScriptBtn');

const colorWheelWrap = document.getElementById('colorWheelWrap');
const colorWheelCanvas = document.getElementById('colorWheelCanvas');
const wheelHandle = document.getElementById('wheelHandle');
const brightnessSlider = document.getElementById('brightnessSlider');
const brightnessVal = document.getElementById('brightnessVal');
const hexSwatch = document.getElementById('hexSwatch');
const hexInput = document.getElementById('hexInput');
const saveColorFavBtn = document.getElementById('saveColorFavBtn');
const presetDotsRow = document.getElementById('presetDotsRow');
const savedColorsCount = document.getElementById('savedColorsCount');
const liveScriptPreview = document.getElementById('liveScriptPreview');
const previewTitle = document.getElementById('previewTitle');
const previewTypeBadge = document.getElementById('previewTypeBadge');
const previewMeta = document.getElementById('previewMeta');

window.showToast = function (msg) {
  const el = document.getElementById('rtToast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2600);
};

// ================= COLOR MATH =================
function hslToRgb(h, s, l) {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(255 * f(0)), Math.round(255 * f(8)), Math.round(255 * f(4))];
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function hexToRgb(hex) {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0, l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) * 60; break;
      case g: h = ((b - r) / d + 2) * 60; break;
      case b: h = ((r - g) / d + 4) * 60; break;
    }
  }
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}

function drawColorWheel() {
  const ctx = colorWheelCanvas.getContext('2d');
  const size = colorWheelCanvas.width;
  const radius = size / 2;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - radius;
      const dy = y - radius;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= radius) {
        let angle = Math.atan2(dy, dx) * (180 / Math.PI);
        if (angle < 0) angle += 360;
        const sat = Math.min(100, (dist / radius) * 100);
        const [r, g, b] = hslToRgb(angle, sat, state.light);
        const idx = (y * size + x) * 4;
        data[idx] = r; data[idx + 1] = g; data[idx + 2] = b; data[idx + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

function applyThemeColor(exactHexOverride = null) {
  let r, g, b, hex;
  if (exactHexOverride && hexToRgb(exactHexOverride)) {
    [r, g, b] = hexToRgb(exactHexOverride);
    hex = exactHexOverride.toUpperCase();
  } else {
    [r, g, b] = hslToRgb(state.hue, state.sat, state.light);
    hex = rgbToHex(r, g, b);
  }
  state.themeHex = hex;

  hexSwatch.style.background = hex;
  hexInput.value = hex;
  brightnessSlider.value = state.light;
  brightnessVal.textContent = `${state.light}%`;

  const [pureR, pureG, pureB] = hslToRgb(state.hue, state.sat, 50);
  brightnessSlider.style.background = `linear-gradient(90deg, #101010, rgb(${pureR},${pureG},${pureB}), #ffffff)`;

  const radius = colorWheelCanvas.width / 2;
  const rad = (state.hue * Math.PI) / 180;
  const dist = (state.sat / 100) * (radius - 6);
  wheelHandle.style.left = `${radius + Math.cos(rad) * dist}px`;
  wheelHandle.style.top = `${radius + Math.sin(rad) * dist}px`;
  wheelHandle.style.background = hex;

  document.documentElement.style.setProperty('--accent', hex);
  liveScriptPreview.style.setProperty('--accent', hex);
  liveScriptPreview.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.18)`);
  liveScriptPreview.style.setProperty('--accent-border', `rgba(${r}, ${g}, ${b}, 0.44)`);

  renderSavedColorSlots();
}

function setThemeFromHex(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return;
  const [h, s, l] = rgbToHsl(...rgb);
  state.hue = h;
  state.sat = s;
  state.light = Math.min(86, Math.max(16, l));
  drawColorWheel();
  applyThemeColor(hex.toUpperCase());
}

function handleWheelPointer(e) {
  const rect = colorWheelCanvas.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const dx = e.clientX - cx;
  const dy = e.clientY - cy;
  const maxR = rect.width / 2;
  const dist = Math.min(maxR, Math.sqrt(dx * dx + dy * dy));
  let angle = Math.atan2(dy, dx) * (180 / Math.PI);
  if (angle < 0) angle += 360;
  state.hue = Math.round(angle);
  state.sat = Math.round((dist / maxR) * 100);
  applyThemeColor();
}

let wheelDragging = false;
colorWheelWrap.addEventListener('pointerdown', e => {
  wheelDragging = true;
  colorWheelWrap.setPointerCapture(e.pointerId);
  handleWheelPointer(e);
});
colorWheelWrap.addEventListener('pointermove', e => {
  if (wheelDragging) handleWheelPointer(e);
});
colorWheelWrap.addEventListener('pointerup', () => { wheelDragging = false; });
colorWheelWrap.addEventListener('pointercancel', () => { wheelDragging = false; });

brightnessSlider.addEventListener('input', () => {
  state.light = Number(brightnessSlider.value);
  drawColorWheel();
  applyThemeColor();
});

hexInput.addEventListener('input', () => {
  let val = hexInput.value.trim();
  if (val && !val.startsWith('#')) val = '#' + val;
  if (/^#[0-9a-fA-F]{6}$/.test(val)) {
    setThemeFromHex(val);
  }
});

document.getElementById('resetColorBtn').addEventListener('click', () => {
  setThemeFromHex(DEFAULT_THEME_HEX);
  window.showToast('Theme color reset');
});

// ================= INDEPENDENT SCRIPT THEME FAVORITE COLORS (DB + LOCAL) =================
async function loadScriptFavoriteColors() {
  try {
    const local = JSON.parse(localStorage.getItem(SCRIPT_COLORS_KEY) || '[]');
    if (Array.isArray(local)) {
      state.savedScriptColors = local.filter(c => hexToRgb(c)).map(c => c.toUpperCase()).slice(0, MAX_COLOR_SLOTS);
    }
  } catch {}

  try {
    const endpoint = API.endpoints.scriptThemeColors ? API.endpoints.scriptThemeColors() : '/api/me/script-theme-colors';
    const res = await fetch(endpoint, { credentials: 'include', headers: API.headers });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : (data.colors || data.scriptThemeColors || []);
      if (Array.isArray(list)) {
        state.savedScriptColors = list.filter(c => hexToRgb(c)).map(c => c.toUpperCase()).slice(0, MAX_COLOR_SLOTS);
        localStorage.setItem(SCRIPT_COLORS_KEY, JSON.stringify(state.savedScriptColors));
      }
    }
  } catch {}

  renderSavedColorSlots();
}

async function persistScriptFavoriteColors() {
  try { localStorage.setItem(SCRIPT_COLORS_KEY, JSON.stringify(state.savedScriptColors)); } catch {}
  try {
    const endpoint = API.endpoints.scriptThemeColors ? API.endpoints.scriptThemeColors() : '/api/me/script-theme-colors';
    await fetch(endpoint, {
      method: 'PUT',
      credentials: 'include',
      headers: API.headers,
      body: JSON.stringify({ colors: state.savedScriptColors })
    });
  } catch {}
}

function renderSavedColorSlots() {
  const currentHex = state.themeHex.toUpperCase();
  const isLiked = state.savedScriptColors.includes(currentHex);

  saveColorFavBtn.classList.toggle('is-liked', isLiked);
  saveColorFavBtn.textContent = isLiked ? '♥' : '♡';
  saveColorFavBtn.setAttribute('aria-pressed', String(isLiked));
  savedColorsCount.textContent = `${state.savedScriptColors.length} / ${MAX_COLOR_SLOTS} liked`;

  const slots = [...state.savedScriptColors];
  for (const fallback of FALLBACK_QUICK_COLORS) {
    if (slots.length >= MAX_COLOR_SLOTS) break;
    if (!slots.includes(fallback)) slots.push(fallback);
  }

  presetDotsRow.innerHTML = slots.map(hex => {
    const saved = state.savedScriptColors.includes(hex);
    const active = hex === currentHex;
    return `<button type="button" class="preset-dot ${saved ? 'is-saved-fav' : ''} ${active ? 'is-active' : ''}" data-pick-hex="${hex}" style="background:${hex};" title="${hex}${saved ? ' (Saved)' : ''}" aria-label="Pick ${hex}"></button>`;
  }).join('');
}

presetDotsRow.addEventListener('click', e => {
  const btn = e.target.closest('[data-pick-hex]');
  if (btn) setThemeFromHex(btn.dataset.pickHex);
});

saveColorFavBtn.addEventListener('click', () => {
  const currentHex = state.themeHex.toUpperCase();
  const idx = state.savedScriptColors.indexOf(currentHex);
  if (idx !== -1) {
    state.savedScriptColors.splice(idx, 1);
    persistScriptFavoriteColors();
    renderSavedColorSlots();
    window.showToast(`Removed ${currentHex} from Script colors`);
  } else {
    state.savedScriptColors.unshift(currentHex);
    if (state.savedScriptColors.length > MAX_COLOR_SLOTS) {
      state.savedScriptColors = state.savedScriptColors.slice(0, MAX_COLOR_SLOTS);
    }
    persistScriptFavoriteColors();
    renderSavedColorSlots();
    window.showToast(`Saved ${currentHex} to Script colors ♥`);
  }
});

// ================= FORM INTERACTIONS =================
function syncTypeUI() {
  const isAdvanced = state.type === 'advanced';
  document.querySelectorAll('.type-card').forEach(c => {
    const active = c.dataset.type === state.type;
    c.classList.toggle('selected', active);
    c.setAttribute('aria-pressed', String(active));
  });
  templateSection.style.display = isAdvanced ? 'flex' : 'none';
  depthDesc.innerHTML = isAdvanced
    ? 'How many recent chat messages are available to <code>context.chat.last_messages</code>, starting from the newest. Choose a value from 1 to 10.'
    : 'How many recent chat messages the Lorebook checks, starting from the newest. Choose a value from 1 to 10.';
}

function syncPreviewAndSubmit() {
  const t = titleInput.value;
  titleCount.textContent = `${t.length}/100`;
  descCount.textContent = `${descInput.value.length}/120000`;
  previewTitle.textContent = t.trim() || 'Untitled Script';
  previewTypeBadge.textContent = state.type === 'advanced' ? 'Advanced' : 'Lorebook';
  const depthVal = depthInput.value || 3;
  if (state.type === 'advanced') {
    const tplName = (ADVANCED_TEMPLATES[state.template] || ADVANCED_TEMPLATES.basic).label;
    previewMeta.textContent = `${tplName} · Depth: ${depthVal}`;
  } else {
    previewMeta.textContent = `Live theme preview · Depth: ${depthVal}`;
  }
  submitBtn.disabled = !t.trim();
}

titleInput.addEventListener('input', syncPreviewAndSubmit);
descInput.addEventListener('input', syncPreviewAndSubmit);
depthInput.addEventListener('input', syncPreviewAndSubmit);
templateSelect.addEventListener('change', () => {
  state.template = templateSelect.value || 'basic';
  syncTypeUI();
  syncPreviewAndSubmit();
});

document.getElementById('typeSelector').addEventListener('click', e => {
  const card = e.target.closest('.type-card');
  if (!card) return;
  state.type = card.dataset.type;
  syncTypeUI();
  syncPreviewAndSubmit();
});

// Image upload
const thumbFileInput = document.getElementById('thumbFileInput');
const thumbDropzone = document.getElementById('thumbDropzone');
const thumbPreviewImg = document.getElementById('thumbPreviewImg');
const thumbActions = document.getElementById('thumbActions');

function setThumbnail(dataUrl) {
  state.thumbnailDataUrl = dataUrl || '';
  if (state.thumbnailDataUrl) {
    thumbPreviewImg.src = state.thumbnailDataUrl;
    thumbDropzone.classList.add('has-image');
    thumbActions.classList.add('visible');
  } else {
    thumbPreviewImg.removeAttribute('src');
    thumbDropzone.classList.remove('has-image');
    thumbActions.classList.remove('visible');
    thumbFileInput.value = '';
  }
}

thumbFileInput.addEventListener('change', e => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) {
    window.showToast('Please choose an image under 5 MB');
    e.target.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => setThumbnail(String(reader.result || ''));
  reader.readAsDataURL(file);
});
document.getElementById('removeThumbBtn').addEventListener('click', () => setThumbnail(''));

// Docs Modal
const docsModal = document.getElementById('docsModal');
document.getElementById('openDocsBtn').addEventListener('click', () => {
  docsModal.classList.add('open');
  document.body.classList.add('no-scroll');
});
function closeDocs() {
  docsModal.classList.remove('open');
  document.body.classList.remove('no-scroll');
}
document.getElementById('closeDocsBtn').addEventListener('click', closeDocs);
docsModal.addEventListener('click', e => { if (e.target === docsModal) closeDocs(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDocs(); });

// Submit form
document.getElementById('createScriptForm').addEventListener('submit', async e => {
  e.preventDefault();
  const title = titleInput.value.trim();
  if (!title) return;

  const depth = Math.min(10, Math.max(1, Number(depthInput.value) || 3));
  const starterCode = state.type === 'advanced'
    ? (state.existingCode || (ADVANCED_TEMPLATES[state.template] || ADVANCED_TEMPLATES.basic).code)
    : '';
  const payload = {
    title,
    type: state.type,
    template: state.type === 'advanced' ? state.template : null,
    code: starterCode,
    themeColor: state.themeHex,
    theme: state.themeHex,
    ...window.RTDescription(descInput),
    thumbnailUrl: state.thumbnailDataUrl,
    settings: { depth },
    depth,
    updatedAt: new Date().toISOString()
  };

  submitBtn.disabled = true;

  let localList = [];
  try { localList = JSON.parse(localStorage.getItem(SCRIPTS_KEY) || '[]'); } catch {}
  if (!Array.isArray(localList)) localList = [];

  if (state.editingId) {
    const idx = localList.findIndex(x => String(x.id) === String(state.editingId));
    if (idx !== -1) localList[idx] = { ...localList[idx], ...payload };
    try {
      await fetch(API.endpoints.scriptById(state.editingId), {
        method: 'PATCH', credentials: 'include', headers: API.headers, body: JSON.stringify(payload)
      });
    } catch {}
    window.showToast('Script updated!');
  } else {
    const initialEntries = payload.type === 'lorebook'
      ? [{
          id: 'ent_' + Date.now(),
          title: '',
          keywords: '',
          secondaryKeys: '',
          content: '',
          tag: '',
          active: true,
          constant: false,
          caseSensitive: false,
          wholeWords: false,
          order: 100
        }]
      : [];
    let created = {
      id: 'scr_' + Date.now(),
      ...payload,
      entries: initialEntries,
      messageCount: 0,
      characters: [],
      createdAt: new Date().toISOString()
    };
    try {
      const res = await fetch(API.endpoints.scripts(), {
        method: 'POST', credentials: 'include', headers: API.headers, body: JSON.stringify(payload)
      });
      if (res.ok) {
        const data = await res.json();
        created = { ...created, ...(data.script || data) };
      }
    } catch {}
    localList.unshift(created);
    window.showToast('Script created!');
  }

  try { localStorage.setItem(SCRIPTS_KEY, JSON.stringify(localList)); } catch {}
  const targetId = state.editingId || (localList[0] && localList[0].id) || '';
  setTimeout(() => {
    window.location.href = targetId ? `script_editor.html?id=${encodeURIComponent(targetId)}` : 'scripts.html';
  }, 350);
});

// Hydrate edit mode if ?id=... is provided
async function initPage() {
  drawColorWheel();
  setThemeFromHex(DEFAULT_THEME_HEX);
  await loadScriptFavoriteColors();

  if (state.editingId) {
    let existing = null;
    try {
      const localList = JSON.parse(localStorage.getItem(SCRIPTS_KEY) || '[]');
      existing = localList.find(x => String(x.id) === String(state.editingId)) || null;
    } catch {}

    if (!existing) {
      try {
        const res = await fetch(API.endpoints.scriptById(state.editingId), { credentials: 'include', headers: API.headers });
        if (res.ok) {
          const data = await res.json();
          existing = data.script || data;
        }
      } catch {}
    }

    if (existing) {
      document.getElementById('pageHeading').innerHTML = 'Edit <em>Script</em>';
      document.getElementById('formHeading').textContent = 'Edit Script';
      submitBtn.textContent = 'Save Changes';
      titleInput.value = existing.title || '';
      descInput.value = existing.aboutHtml || existing.description || '';
      depthInput.value = existing.settings?.depth ?? existing.depth ?? 3;
      state.type = existing.type === 'advanced' ? 'advanced' : 'lorebook';
      state.template = existing.template && ADVANCED_TEMPLATES[existing.template] ? existing.template : 'basic';
      state.existingCode = existing.code || '';
      templateSelect.value = state.template;
      syncTypeUI();
      const rawColor = existing.themeColor || existing.theme || DEFAULT_THEME_HEX;
      const resolvedHex = NAMED_THEME_TO_HEX[rawColor] || (hexToRgb(rawColor) ? rawColor : DEFAULT_THEME_HEX);
      setThemeFromHex(resolvedHex);
      if (existing.thumbnailUrl) setThumbnail(existing.thumbnailUrl);
    }
  }

  syncPreviewAndSubmit();
}

initPage();
