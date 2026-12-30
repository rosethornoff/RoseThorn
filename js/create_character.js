// =========================================================================
// DATABASE CONFIGURATION, STATE & CONSTANTS
// =========================================================================
const API = window.ROSETHORN_API || {
  baseUrl: '/api',
  headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
  endpoints: {
    me: () => '/api/auth/me',
    tags: () => '/api/tags',
    favoriteColors: () => '/api/me/favorite-colors',
    characters: () => '/api/characters',
    characterById: id => `/api/characters/${encodeURIComponent(id)}`
  }
};

const CREATOR_DB_CONFIG = {
  meUrl: API.endpoints.me(),
  tagsUrl: API.endpoints.tags(),
  favoriteColorsUrl: API.endpoints.favoriteColors(),
  charactersUrl: API.endpoints.characters(),
  headers: API.headers
};

const STORAGE_KEY='rt-create-v6:'+RT.owner()+':'+(new URLSearchParams(location.search).get('id')||new URLSearchParams(location.search).get('draft')||'new');
const FAV_COLORS_KEY = 'rosethorn_favorite_colors_v1:'+RT.owner();
const SITE_TAGS_CACHE_KEY = 'rosethorn_site_tags_v1';
const EDITOR_LAYOUT_KEY = 'rosethorn_editor_layout_v1';
const urlQueryParams = new URLSearchParams(window.location.search);
const editingCharId = urlQueryParams.get('id') || '';
if(editingCharId){
  const link=document.getElementById('viewBot');
  link.href='character.html?id='+encodeURIComponent(editingCharId);
  link.hidden=false;
}
const editingDraftId = urlQueryParams.get('draft') || '';
const DEFAULT_CARD_BG = '#122D23';
const DEFAULT_PRESET_COLORS = ['#122D23', '#3B1528', '#FF2F87', '#1E293B', '#F5E6D3', '#D8F3DC'];
const MAX_TAGS = 12;
const MAX_COLOR_SLOTS = 6;

// 29 Primary / Core Tags (always ordered first with emojis)
const CORE_TAGS = window.ROSETHORN_CORE_TAGS;

// Site-wide additional custom tags loaded dynamically from the database (GET /api/tags)
let siteCustomTags = [];
let savedCustomTags=[], savedTagsRevision=0, savedTagsReady=false,savedTagsBusy=false;
const equivalentTag=value=>RosethornTagVisual.key(value).replace(/[-_\s]/gu,'');
async function loadSavedCustomTags(){
  try{await RT.ready;const owner=RT.owner();if(owner==='guest')return;const r=await RT.chatConfig(owner,'character_tags',-1);savedTagsRevision=r.version;savedCustomTags=Array.isArray(r.value?.tags)?r.value.tags.filter(t=>typeof t==='string'):[];savedTagsReady=true;if(tagsControlWrap.classList.contains('is-open'))renderTagsDropdown();renderTags();}catch{showToast('Saved tags unavailable. Reload to try again.',true);}
}
async function toggleSavedTag(tag){
  if(!savedTagsReady||savedTagsBusy)return;const owner=RT.owner();if(owner==='guest')return;
  savedTagsBusy=true;const key=equivalentTag(tag),remove=savedCustomTags.some(t=>equivalentTag(t)===key);
  try{const update=async()=>{const next=remove?savedCustomTags.filter(t=>equivalentTag(t)!==key):[...savedCustomTags.filter(t=>equivalentTag(t)!==key),tag];if(next.length>500)throw Error('Maximum saved tags reached');const r=await RT.chatConfig(owner,'character_tags',savedTagsRevision,{tags:next});savedCustomTags=next;savedTagsRevision=r.version;};try{await update();}catch{const r=await RT.chatConfig(owner,'character_tags',-1);savedTagsRevision=r.version;savedCustomTags=Array.isArray(r.value?.tags)?r.value.tags:[];await update();}showToast(remove?'Tag removed from saved tags':'Tag saved');}catch{showToast('Could not save tag. Try again.',true);}finally{savedTagsBusy=false;renderTags();if(tagsControlWrap.classList.contains('is-open'))renderTagsDropdown();}
}
function savedTagButton(tag){const button=document.createElement('button');button.type='button';button.className='rt-save-tag';const starred=savedCustomTags.some(t=>equivalentTag(t)===equivalentTag(tag));button.textContent=starred?'★':'☆';button.setAttribute('aria-label',(starred?'Unsave ':'Save ')+'#'+tag);button.title=button.getAttribute('aria-label');button.setAttribute('aria-pressed',String(starred));button.disabled=!savedTagsReady||savedTagsBusy;button.onclick=e=>{e.preventDefault();e.stopPropagation();toggleSavedTag(tag)};return button;}
let currentUser = null;
let existingRecordStatus = 'draft';
let existingRecordIsPublic = false;

function getDefaultState() {
  return {
    avatarDataUrl: '',
    name: '',
    chatName: '',
    bioHtml: '',
    bioCollapsed: false,
    bioHeight: 340,
    tags: [],
    musicPlatform: 'spotify',
    musicUrl: '',
    musicVolume: 70,
    rating: 'Limitless',
    cardBgHex: DEFAULT_CARD_BG,
    tagBioOverride: false,
    tagBioBase: '',

    cardHue: 158,
    cardSat: 43,
    cardLight: 12,
    personality: '',
    scenario: '',
    firstMessages: [''],
    activeMsgIndex: 0,
    exampleDialogs: '',
    importedLorebooks: [],
    textareaHeights: {}
  };
}

let state = getDefaultState();
let tagBioRules=[];
const tagBioKey=v=>String(v||'').trim().replace(/^#/,'').toLowerCase();
function selectedTagBioRule(){
  const keys=new Set(state.tags.map(tagBioKey));
  const rule=tagBioRules.find(r=>keys.has(r.tag));
  return rule&&RT.tagBioColor(rule.bio_color)?rule:null;
}
function syncTagBioColor(){
  if(state.tagBioOverride)return;
  const rule=selectedTagBioRule();
  if(rule){
    if(!state.tagBioBase)state.tagBioBase=state.cardBgHex;
    const hex=RT.tagBioColor(rule.bio_color).hex;
    if(state.cardBgHex.toUpperCase()!==hex)selectHexColor(hex,false);
    else syncCharacterTagPreview();
  }else if(state.tagBioBase){
    const base=state.tagBioBase;state.tagBioBase='';selectHexColor(base,false);
  }
}
let favoriteColors = [];
let bioMode = 'visual'; // 'visual' | 'html'
let msgMode = 'write';  // 'write' | 'preview'
let inlineBarAction = null;
let isRestoring = true;
let draftReady=false, draftSaved=false;
const draftStore=RTDrafts.for(STORAGE_KEY,()=>{document.getElementById('autosaveText').textContent='Draft storage is full or unavailable. Save your character before leaving.';});

// Audio / Embed Playback State
let isMusicPlaying = false;
let isMusicMuted = false;
let lastNonZeroVolume = 70;
let currentMusicParsed = null;
let scWidgetInstance = null;
let fsScWidgetInstance = null;

// =========================================================================
// DOM REFERENCES
// =========================================================================
const previewCard = document.getElementById('previewCard');
const previewCoverImg = document.getElementById('previewCoverImg');
const previewMonogram = document.getElementById('previewMonogram');
const previewRatingBadge = document.getElementById('previewRatingBadge');
const previewMusicBadge = document.getElementById('previewMusicBadge');
const previewName = document.getElementById('previewName');
const previewBioExcerpt = document.getElementById('previewBioExcerpt');
const previewTags = document.getElementById('previewTags');
const previewTokens = document.getElementById('previewTokens');
const previewFavBtn = document.getElementById('previewFavBtn');

// Fullscreen Bot Card Elements
const cardFullscreenOverlay = document.getElementById('cardFullscreenOverlay');
const cardFsShell = document.getElementById('cardFsShell');
const openCardFullscreenBtn = document.getElementById('openCardFullscreenBtn');
const closeCardFullscreenBtn = document.getElementById('closeCardFullscreenBtn');
const fsRatingBadge = document.getElementById('fsRatingBadge');
const fsFavBtn = document.getElementById('fsFavBtn');
const fsMonogram = document.getElementById('fsMonogram');
const fsAvatarImg = document.getElementById('fsAvatarImg');
const fsMetaRating = document.getElementById('fsMetaRating');
const fsMetaTokens = document.getElementById('fsMetaTokens');
const fsCardTitle = document.getElementById('fsCardTitle');
const fsChatNameLine = document.getElementById('fsChatNameLine');
const fsTags = document.getElementById('fsTags');
const fsBioContent = document.getElementById('fsBioContent');
const fsSoundtrackBox = document.getElementById('fsSoundtrackBox');
const fsSoundtrackLabel = document.getElementById('fsSoundtrackLabel');
const fsMusicEmbedWrap = document.getElementById('fsMusicEmbedWrap');
const fsPlayBtn = document.getElementById('fsPlayBtn');
const fsMuteBtn = document.getElementById('fsMuteBtn');
const fsVolumeSlider = document.getElementById('fsVolumeSlider');
const fsVolumePct = document.getElementById('fsVolumePct');

// Color Wheel & Favorite Color Elements
const colorWheelCanvas = document.getElementById('colorWheelCanvas');
const colorWheelWrap = document.getElementById('colorWheelWrap');
const wheelHandle = document.getElementById('wheelHandle');
const brightnessSlider = document.getElementById('brightnessSlider');
const brightnessVal = document.getElementById('brightnessVal');
const hexSwatch = document.getElementById('hexSwatch');
const hexInput = document.getElementById('hexInput');
const saveColorFavBtn = document.getElementById('saveColorFavBtn');
const savedColorsCount = document.getElementById('savedColorsCount');
const presetDotsRow = document.getElementById('presetDotsRow');

// Avatar & Identity Elements
const avatarDropzone = document.getElementById('avatarDropzone');
const avatarFileInput = document.getElementById('avatarFileInput');
const dropzonePreview = document.getElementById('dropzonePreview');
const removeAvatarBtn = document.getElementById('removeAvatarBtn');
const charNameInput = document.getElementById('charName');
const chatNameInput = document.getElementById('chatName');

// Bio Elements
const bioWrapper = document.getElementById('bioWrapper');
const bioSplit = document.getElementById('bioSplit');
const bioCollapseBtn = document.getElementById('bioCollapseBtn');
const bioExpandFromBarBtn = document.getElementById('bioExpandFromBarBtn');
const bioVisualEditor = document.getElementById('bioVisualEditor');
const bioHtmlEditor = document.getElementById('bioHtmlEditor');
const bioLivePreview = document.getElementById('bioLivePreview');
const tagBioFrame = document.getElementById('tagBioFrame') || bioLivePreview;
const bioModeToggle = document.getElementById('bioModeToggle');
const bioEditorModeLabel = document.getElementById('bioEditorModeLabel');
const bioInlineBar = document.getElementById('bioInlineBar');
const bioInlineInput = document.getElementById('bioInlineInput');

// Tags Elements
const tagsControlWrap = document.getElementById('tagsControlWrap');
const tagsBox = document.getElementById('tagsBox');
const tagInput = document.getElementById('tagInput');
const tagsDropdownToggle = document.getElementById('tagsDropdownToggle');
const tagsDropdownContent = document.getElementById('tagsDropdownContent');
const tagCountLabel = document.getElementById('tagCountLabel');

// Music Elements
const musicUrlInput = document.getElementById('musicUrlInput');
const clearMusicBtn = document.getElementById('clearMusicBtn');
const musicStatusHint = document.getElementById('musicStatusHint');
const musicControlsBar = document.getElementById('musicControlsBar');
const musicPlayBtn = document.getElementById('musicPlayBtn');
const musicTrackTitle = document.getElementById('musicTrackTitle');
const musicTrackSub = document.getElementById('musicTrackSub');
const musicMuteBtn = document.getElementById('musicMuteBtn');
const musicVolumeSlider = document.getElementById('musicVolumeSlider');
const musicVolumePct = document.getElementById('musicVolumePct');
const musicEmbedPreview = document.getElementById('musicEmbedPreview');
const toggleMusicTagBtn = document.getElementById('toggleMusicTagBtn');

// Definition Elements
const personalityWrapper = document.getElementById('personalityWrapper');
const personalityFullscreenBtn = document.getElementById('personalityFullscreenBtn');
const personalityExitFullscreenBtn = document.getElementById('personalityExitFullscreenBtn');
const personalityFsTokens = document.getElementById('personalityFsTokens');
const personalityInput = document.getElementById('personality');
const scenarioInput = document.getElementById('scenario');
const exampleDialogsInput = document.getElementById('exampleDialogs');
const msgTabsBar = document.getElementById('msgTabsBar');
const msgCountLabel = document.getElementById('msgCountLabel');
const firstMessageInput = document.getElementById('firstMessageInput');
const firstMessagePreview = document.getElementById('firstMessagePreview');
const msgWriteBtn = document.getElementById('msgWriteBtn');
const msgPreviewBtn = document.getElementById('msgPreviewBtn');

// =========================================================================
// TOAST HELPER
// =========================================================================
let toastTimer;
function showToast(message, isError = false) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.toggle('error', isError);
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2700);
}

// =========================================================================
// COLOR CONVERSION, LUMINANCE CONTRAST, WHEEL & FAVORITE COLOR SLOTS
// =========================================================================
function hslToRgb(h, s, l) {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(255 * f(0)), Math.round(255 * f(8)), Math.round(255 * f(4))];
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function hexToRgb(hex) {
  const clean = (hex || '').replace('#', '');
  if (!/^[0-9A-Fa-f]{6}$/.test(clean)) return null;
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

function getRelativeLuminance(r, g, b) {
  const toLinear = c => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function loadFavoriteColorsLocal() {
  try {
    const raw = localStorage.getItem(FAV_COLORS_KEY);
    if (!raw) { favoriteColors = []; return; }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      favoriteColors = parsed
        .map(c => String(c).toUpperCase())
        .filter(c => /^#[0-9A-F]{6}$/.test(c))
        .slice(0, MAX_COLOR_SLOTS);
    }
  } catch (_) {
    favoriteColors = [];
  }
}

/**
 * Loads the user's saved favorite card/bio colors from the database API when connected,
 * falling back seamlessly to localStorage while offline/unconnected.
 */
async function loadFavoriteColorsFromDB() {
  loadFavoriteColorsLocal();
  if (!CREATOR_DB_CONFIG.favoriteColorsUrl) return;
  try {
    const res = await fetch(CREATOR_DB_CONFIG.favoriteColorsUrl, {
      headers: CREATOR_DB_CONFIG.headers,
      credentials: 'include'
    });
    if (!res.ok) return;
    const data = await res.json();
    const remoteColors = Array.isArray(data) ? data : (data.favoriteColors || data.colors || []);
    if(paletteChanged)return;
    const valid = remoteColors
      .map(c => String(c).toUpperCase())
      .filter(c => /^#[0-9A-F]{6}$/.test(c))
      .slice(0, MAX_COLOR_SLOTS);
    if (Array.isArray(remoteColors)) {
      favoriteColors = valid;
      localStorage.setItem(FAV_COLORS_KEY, JSON.stringify(favoriteColors));
      renderColorSlots();
    }
  } catch (err) {
    console.info('Favorite colors DB sync skipped (using local storage):', err);
  }
}

/**
 * Persists favorite colors locally and pushes them to the future database endpoint.
 */
let paletteChanged=false;
async function persistFavoriteColors() {
  paletteChanged=true;
  try {
    localStorage.setItem(FAV_COLORS_KEY, JSON.stringify(favoriteColors));
  } catch (_) {}

  if (!CREATOR_DB_CONFIG.favoriteColorsUrl) return;
  try {
    const result=await fetch(CREATOR_DB_CONFIG.favoriteColorsUrl, {
      method: 'PUT',
      headers: CREATOR_DB_CONFIG.headers,
      credentials: 'include',
      body: JSON.stringify({ favoriteColors })
    });
    if(!result.ok)throw Error();
  } catch (err) {
    showToast('Could not sync your colors. Please retry.',true);
  }
}

// Build 6 color slots: user's liked favorites first, backfilled with default presets to always show 6
function renderColorSlots() {
  const slots = [];
  favoriteColors.forEach(hex => slots.push({ hex, isFav: true }));
  for (const defHex of DEFAULT_PRESET_COLORS) {
    if (slots.length >= MAX_COLOR_SLOTS) break;
    if (!slots.some(s => s.hex === defHex)) {
      slots.push({ hex: defHex, isFav: false });
    }
  }

  presetDotsRow.innerHTML = '';
  slots.slice(0, MAX_COLOR_SLOTS).forEach(slot => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-dot'
      + (slot.isFav ? ' is-saved-fav' : '')
      + (slot.hex === state.cardBgHex ? ' is-active' : '');
    btn.style.backgroundColor = slot.hex;
    btn.title = slot.isFav ? `Saved Favorite · ${slot.hex}` : `Preset · ${slot.hex}`;
    btn.setAttribute('aria-label', btn.title);
    btn.addEventListener('click', () => selectHexColor(slot.hex));
    presetDotsRow.appendChild(btn);
  });

  const isCurrentLiked = favoriteColors.includes(state.cardBgHex);
  saveColorFavBtn.classList.toggle('is-liked', isCurrentLiked);
  saveColorFavBtn.textContent = isCurrentLiked ? '♥' : '♡';
  saveColorFavBtn.setAttribute('aria-pressed', String(isCurrentLiked));
  saveColorFavBtn.title = isCurrentLiked ? 'Remove color from Favorites' : 'Save color to Favorites';
  savedColorsCount.textContent = `${favoriteColors.length} / ${MAX_COLOR_SLOTS} liked`;
}

function selectHexColor(hex,manual=true) {
  const rgb = hexToRgb(hex);
  if (!rgb) return;
  const [h, s, l] = rgbToHsl(...rgb);
  state.cardHue = h;
  state.cardSat = s;
  state.cardLight = l;
  state.cardBgHex = hex.toUpperCase();
  drawColorWheel();
  applyCardColor(manual, hex.toUpperCase());
}

saveColorFavBtn.addEventListener('click', () => {
  const currentHex = state.cardBgHex.toUpperCase();
  const idx = favoriteColors.indexOf(currentHex);
  if (idx !== -1) {
    favoriteColors.splice(idx, 1);
    persistFavoriteColors();
    renderColorSlots();
    showToast(`Removed ${currentHex} from favorite colors`);
  } else {
    favoriteColors.unshift(currentHex);
    if (favoriteColors.length > MAX_COLOR_SLOTS) {
      favoriteColors = favoriteColors.slice(0, MAX_COLOR_SLOTS);
    }
    persistFavoriteColors();
    renderColorSlots();
    showToast(`Saved ${currentHex} to favorite colors ♥`);
  }
});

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
        const [r, g, b] = hslToRgb(angle, sat, state.cardLight);
        const idx = (y * size + x) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

function applyColorTokensToTarget(el, hex, isLightBg, prefix) {
  el.style.setProperty(`--${prefix}-bg`, hex);
  if (isLightBg) {
    el.style.setProperty(`--${prefix}-fg`, '#0D1412');
    el.style.setProperty(`--${prefix}-muted`, 'rgba(13, 20, 18, 0.72)');
    el.style.setProperty(`--${prefix}-tag-bg`, 'rgba(13, 20, 18, 0.10)');
    el.style.setProperty(`--${prefix}-tag-fg`, '#0D1412');
    el.style.setProperty(`--${prefix}-divider`, 'rgba(13, 20, 18, 0.16)');
    el.style.setProperty(`--${prefix}-surface`, 'rgba(13, 20, 18, 0.06)');
    el.style.setProperty(`--${prefix}-link`, '#C81362');
  } else {
    el.style.setProperty(`--${prefix}-fg`, '#F7E6EE');
    el.style.setProperty(`--${prefix}-muted`, 'rgba(247, 230, 238, 0.78)');
    el.style.setProperty(`--${prefix}-tag-bg`, 'rgba(255, 255, 255, 0.14)');
    el.style.setProperty(`--${prefix}-tag-fg`, '#FFFFFF');
    el.style.setProperty(`--${prefix}-divider`, 'rgba(255, 255, 255, 0.16)');
    el.style.setProperty(`--${prefix}-surface`, 'rgba(0, 0, 0, 0.22)');
    el.style.setProperty(`--${prefix}-link`, '#FF8FBE');
  }
}

function applyCardColor(save = true, exactHexOverride = null) {
  if(save&&!isRestoring){state.tagBioOverride=true;state.tagBioBase='';}
  let r, g, b, hex;
  if (exactHexOverride && hexToRgb(exactHexOverride)) {
    [r, g, b] = hexToRgb(exactHexOverride);
    hex = exactHexOverride.toUpperCase();
  } else {
    [r, g, b] = hslToRgb(state.cardHue, state.cardSat, state.cardLight);
    hex = rgbToHex(r, g, b);
  }
  state.cardBgHex = hex;

  const lum = getRelativeLuminance(r, g, b);
  const isLightBg = lum > 0.36;

  // Sync color across sidebar Card Preview, Bio Live Result, and Fullscreen Bot Card
  applyColorTokensToTarget(previewCard, hex, isLightBg, 'card');
  applyColorTokensToTarget(cardFsShell, hex, isLightBg, 'card');
  // Keep the Bio color in sync with the card, without mounting the tag decoration.
  applyColorTokensToTarget(tagBioFrame, hex, isLightBg, 'bio');
  applyColorTokensToTarget(fsBioContent, hex, isLightBg, 'bio');

  hexSwatch.style.background = hex;
  hexInput.value = hex;
  brightnessSlider.value = state.cardLight;
  brightnessVal.textContent = `${state.cardLight}%`;

  const [pureR, pureG, pureB] = hslToRgb(state.cardHue, state.cardSat, 50);
  brightnessSlider.style.background = `linear-gradient(90deg, #000, rgb(${pureR},${pureG},${pureB}), #ffffff)`;

  const radius = colorWheelCanvas.width / 2;
  const rad = (state.cardHue * Math.PI) / 180;
  const dist = (state.cardSat / 100) * (radius - 6);
  wheelHandle.style.left = `${radius + Math.cos(rad) * dist}px`;
  wheelHandle.style.top = `${radius + Math.sin(rad) * dist}px`;
  wheelHandle.style.background = hex;

  renderColorSlots();
  syncCharacterTagPreview();
  if (save) saveDraft();
}

function pickFromWheelEvent(clientX, clientY) {
  const rect = colorWheelWrap.getBoundingClientRect();
  const radius = rect.width / 2;
  const dx = clientX - (rect.left + radius);
  const dy = clientY - (rect.top + radius);
  const dist = Math.min(radius, Math.sqrt(dx * dx + dy * dy));
  let angle = Math.atan2(dy, dx) * (180 / Math.PI);
  if (angle < 0) angle += 360;

  state.cardHue = Math.round(angle);
  state.cardSat = Math.round((dist / radius) * 100);
  applyCardColor();
}

let isDraggingWheel = false;
colorWheelWrap.addEventListener('pointerdown', e => {
  isDraggingWheel = true;
  colorWheelWrap.setPointerCapture(e.pointerId);
  pickFromWheelEvent(e.clientX, e.clientY);
});
colorWheelWrap.addEventListener('pointermove', e => {
  if (isDraggingWheel) pickFromWheelEvent(e.clientX, e.clientY);
});
colorWheelWrap.addEventListener('pointerup', () => { isDraggingWheel = false; });

brightnessSlider.addEventListener('input', () => {
  state.cardLight = Number(brightnessSlider.value);
  drawColorWheel();
  applyCardColor();
});

hexInput.addEventListener('input', () => {
  let val = hexInput.value.trim();
  if (!val.startsWith('#')) val = '#' + val;
  if (hexToRgb(val)) selectHexColor(val);
});

document.getElementById('resetColorBtn').addEventListener('click', () => {
  const rule=selectedTagBioRule();
  if(rule){state.tagBioOverride=false;state.tagBioBase=DEFAULT_CARD_BG;selectHexColor(RT.tagBioColor(rule.bio_color).hex,false);saveDraft();showToast('Bio color reset to tag default');}
  else{selectHexColor(DEFAULT_CARD_BG);showToast('Card & Bio color reset to Rosethorn Emerald');}
});

// =========================================================================
// FULLSCREEN BOT CARD PREVIEW
// =========================================================================
function syncFullscreenCard() {
  const nameVal = state.name.trim();
  const chatVal = state.chatName.trim();

  window.RTCosmetics?.clearTagSlot?.(fsCardTitle);
  fsCardTitle.textContent = nameVal;
  fsMonogram.textContent = (nameVal[0] || 'R').toUpperCase();
  fsRatingBadge.textContent = state.rating;
  fsMetaRating.textContent = state.rating;
  fsMetaTokens.textContent = previewTokens.textContent;

  if (chatVal) {
    fsChatNameLine.textContent = `In-chat name: ${chatVal}`;
    fsChatNameLine.style.display = 'block';
  } else {
    fsChatNameLine.style.display = 'none';
  }

  if (state.avatarDataUrl) {
    fsAvatarImg.src = state.avatarDataUrl;
    fsAvatarImg.classList.add('visible');
    fsMonogram.style.opacity = '0';
  } else {
    fsAvatarImg.classList.remove('visible');
    fsMonogram.style.opacity = '1';
  }

  if (state.tags.length === 0) {
    fsTags.innerHTML = '';
  } else {
    fsTags.innerHTML = getOrderedTags().map(t => `<span class="preview-tag">${formatTagMarkup(t)}</span>`).join('');
  }

  // Strictly Bio content only — no music pill inside Bio
  const html = RT.cleanBio(state.bioHtml.trim());
  fsBioContent.innerHTML = html
    ? html
    : '<p style="opacity:.75; font-style:italic; margin:0;">No bio written yet.</p>';

  // Separate Soundtrack section outside Bio
  if (currentMusicParsed) {
    fsSoundtrackBox.classList.add('visible');
    fsSoundtrackLabel.textContent = `♪ ${currentMusicParsed.label} · ${currentMusicParsed.kindLabel}`;
    if (cardFullscreenOverlay.classList.contains('open')) {
      fsMusicEmbedWrap.innerHTML = currentMusicParsed.iframeHtml.replace('id="mainMusicIframe"', 'id="fsMusicIframe"');
      bindFullscreenSoundCloudWidget();
    }
  } else {
    fsSoundtrackBox.classList.remove('visible');
    fsMusicEmbedWrap.innerHTML = '';
    fsScWidgetInstance = null;
  }
  syncCharacterTagPreview();
}

function openCardFullscreen() {
  cardFullscreenOverlay.classList.add('open');
  document.body.classList.add('no-scroll');
  syncFullscreenCard();
}

function closeCardFullscreen() {
  cardFullscreenOverlay.classList.remove('open');
  document.body.classList.remove('no-scroll');
  fsMusicEmbedWrap.innerHTML = '';
  fsScWidgetInstance = null;
}

openCardFullscreenBtn.addEventListener('click', openCardFullscreen);
closeCardFullscreenBtn.addEventListener('click', closeCardFullscreen);
cardFullscreenOverlay.addEventListener('click', e => {
  if (e.target === cardFullscreenOverlay) closeCardFullscreen();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (personalityWrapper.classList.contains('is-fullscreen')) {
      exitPersonalityFullscreen();
    } else if (cardFullscreenOverlay.classList.contains('open')) {
      closeCardFullscreen();
    }
  }
});

// =========================================================================
// TAGS DROPDOWN (29 CORE EMOJI TAGS + DB-DRIVEN ADDITIONAL TAGS, UP TO 12)
// =========================================================================
function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function loadSiteTagsLocal() {
  try {
    const raw = localStorage.getItem(SITE_TAGS_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      siteCustomTags = parsed
        .map(item => (typeof item === 'string' ? { name: item } : item))
        .filter(item => item && item.name && getCoreTagIndex(item.name) === -1);
    }
  } catch (_) {}
}

function saveSiteTagsLocal() {
  try {
    localStorage.setItem(SITE_TAGS_CACHE_KEY, JSON.stringify(siteCustomTags));
  } catch (_) {}
}

async function loadSiteTagsFromDB() {
  loadSiteTagsLocal();
  if (!CREATOR_DB_CONFIG.tagsUrl) return;
  try {
    const res = await fetch(CREATOR_DB_CONFIG.tagsUrl, {
      headers: CREATOR_DB_CONFIG.headers,
      credentials: 'include'
    });
    if (!res.ok) return;
    const data = await res.json();
    const remote = Array.isArray(data) ? data : (data.tags || data.data || []);
    siteCustomTags = remote
      .map(item => (typeof item === 'string' ? { name: item } : { name: item.name || item.slug, count: item.usageCount ?? item.count }))
      .filter(item => item.name && getCoreTagIndex(item.name) === -1);
    saveSiteTagsLocal();
    if (tagsControlWrap.classList.contains('is-open')) renderTagsDropdown();
  } catch (err) {
    console.info('Site tags DB sync skipped (using local cache):', err);
  }
}

function findCoreTag(rawName) {
  const lower = equivalentTag(rawName);
  return CORE_TAGS.find(t =>
    equivalentTag(t.name) === lower || (t.aliases && t.aliases.some(a=>equivalentTag(a)===lower))
  ) || null;
}

function findExistingSiteTag(rawName) {
  const lower = equivalentTag(rawName);
  return siteCustomTags.find(t => equivalentTag(t.name) === lower) || (tagBioRules.find(r=>equivalentTag(r.tag)===lower)?{name:tagBioRules.find(r=>equivalentTag(r.tag)===lower).tag,count:0}:null);
}

function getCoreTagIndex(tagName) {
  const lower = equivalentTag(tagName);
  return CORE_TAGS.findIndex(t =>
    equivalentTag(t.name) === lower || (t.aliases && t.aliases.some(a=>equivalentTag(a)===lower))
  );
}

function getOrderedTags() {
  state.tags=[...new Set(state.tags.map(t=>/^#?music(ofthorns)?$/i.test(t)?'MusicOfThorns':t))];
  return [...new Map(state.tags.map(tag=>{const name=findCoreTag(tag)?.name||findExistingSiteTag(tag)?.name||RosethornTagVisual.normalize(tag);return [equivalentTag(name),name]})).values()];
}

function formatTagDisplay(tag) {
  const core = findCoreTag(tag);
  if (core) return `${core.emoji} ${core.name}`;
  return `#${tag}`;
}

function formatTagMarkup(tag){const core=findCoreTag(tag);return RosethornTagVisual.label(core?.name||tag,core?.emoji||findExistingSiteTag(tag)?.emoji);}

function openTagsDropdown() {
  tagsControlWrap.classList.add('is-open');
  tagInput.setAttribute('aria-expanded', 'true');
  renderTagsDropdown();
}

function closeTagsDropdown() {
  tagsControlWrap.classList.remove('is-open');
  tagInput.setAttribute('aria-expanded', 'false');
}

function renderTagsDropdown() {
  const query = RosethornTagVisual.key(tagInput.value);
  const matchCore = item =>
    !query ||
    RosethornTagVisual.key(item.name).includes(query) ||
    (item.aliases && item.aliases.some(a => RosethornTagVisual.key(a).includes(query)));

  const matchedCore = CORE_TAGS.filter(matchCore);
  const styledKeys=new Set(tagBioRules.map(r=>r.tag));
  const combinedSite=[...siteCustomTags,...tagBioRules.filter(r=>!siteCustomTags.some(t=>RosethornTagVisual.key(t.name)===r.tag)&&getCoreTagIndex(r.tag)===-1).map(r=>({name:r.tag,count:0}))];
  const needle=equivalentTag(query);const matchedSite = [...new Map(combinedSite.map(item=>[equivalentTag(item.name),item])).values()].filter(item => (query||styledKeys.has(RosethornTagVisual.key(item.name))) && equivalentTag(item.name).includes(needle));

  tagsDropdownContent.innerHTML = '';
  const savedMatches=[...new Map(savedCustomTags.map(t=>{const name=findExistingSiteTag(t)?.name||t;return [equivalentTag(name),name]})).values()].filter(t=>equivalentTag(t).includes(needle));
  if(savedMatches.length){const label=document.createElement('div');label.className='tags-dropdown-group';label.textContent='Saved tags';tagsDropdownContent.append(label);const grid=document.createElement('div');grid.className='tags-dropdown-grid';for(const tag of savedMatches){const wrap=document.createElement('span');wrap.className='rt-tag-save-row';const btn=document.createElement('button');btn.type='button';btn.className='tags-option-btn'+(state.tags.some(t=>equivalentTag(t)===equivalentTag(tag))?' selected':'');btn.textContent='#'+tag;btn.onclick=e=>{e.stopPropagation();toggleTagSelection(tag);tagInput.value='';renderTagsDropdown();tagInput.focus()};wrap.append(btn,savedTagButton(tag));grid.append(wrap);}tagsDropdownContent.append(grid);}

  if (matchedCore.length) {
    const label = document.createElement('div');
    label.className = 'tags-dropdown-group';
    label.textContent = 'Core Tags';
    tagsDropdownContent.appendChild(label);

    const grid = document.createElement('div');
    grid.className = 'tags-dropdown-grid';
    matchedCore.forEach(item => {
      const isSelected = state.tags.some(t => t.toLowerCase() === item.name.toLowerCase());
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tags-option-btn ${isSelected ? 'selected' : ''}`;
      btn.innerHTML = RosethornTagVisual.label(item.name,item.emoji);
      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        toggleTagSelection(item.name);
        tagInput.value = '';
        renderTagsDropdown();
        tagInput.focus();
      });
      grid.appendChild(btn);
    });
    tagsDropdownContent.appendChild(grid);
  }

  // Additional tags loaded from the site's database
  if (matchedSite.length) {
  const extraLabel = document.createElement('div');
  extraLabel.className = 'tags-dropdown-group';
  extraLabel.textContent = 'Additional Site Tags';
  tagsDropdownContent.appendChild(extraLabel);

    const grid = document.createElement('div');
    grid.className = 'tags-dropdown-grid';
    matchedSite.forEach(item => {
      const isSelected = state.tags.some(t => t.toLowerCase() === item.name.toLowerCase());
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tags-option-btn ${isSelected ? 'selected' : ''}`;
      btn.textContent = `#${item.name}`;
      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        toggleTagSelection(item.name);
        tagInput.value = '';
        renderTagsDropdown();
        tagInput.focus();
      });
      const wrap=document.createElement('span');wrap.className='rt-tag-save-row';wrap.append(btn,savedTagButton(item.name));grid.appendChild(wrap);
    });
    tagsDropdownContent.appendChild(grid);
  }

  // If the typed tag does not exist in Core Tags or in the site's DB tags, offer to create it
  const cleanedCustom = sanitizeTagName(tagInput.value);
  const exactCore = findCoreTag(cleanedCustom);
  const exactSite = findExistingSiteTag(cleanedCustom);
  const alreadyAdded = state.tags.some(t => equivalentTag(t) === equivalentTag(cleanedCustom));

  if (cleanedCustom.length >= 2 && equivalentTag(cleanedCustom).length >= 2 && !exactCore && !exactSite && !alreadyAdded) {
    const customBtn = document.createElement('button');
    customBtn.type = 'button';
    customBtn.className = 'tags-custom-create';
    customBtn.innerHTML = `<span>＋ Add new tag <strong>#${escapeHtml(cleanedCustom)}</strong></span><span style="font-size:11px; color:var(--mint);">Enter ↵</span>`;
    customBtn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      addTag(cleanedCustom, true);
      tagInput.value = '';
      renderTagsDropdown();
      tagInput.focus();
    });
    tagsDropdownContent.appendChild(customBtn);
  }

  if (!matchedCore.length && !matchedSite.length && cleanedCustom.length < 2) {
    const empty = document.createElement('div');
    empty.style.cssText = 'padding:12px; text-align:center; font-size:12px; color:var(--sage);';
    empty.textContent = 'Type at least 2 characters to add a new tag.';
    tagsDropdownContent.appendChild(empty);
  }
}

function sanitizeTagName(raw) {
  return String(raw || '')
    .replace(/^#+/, '')
    .replace(/[^\p{L}\p{M}0-9\s_-]/gu, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 26);
}

function renderTags() {
  // Keep selection order
  state.tags = getOrderedTags();
  if(!isRestoring)syncTagBioColor();

  tagsBox.querySelectorAll('.tag-pill').forEach(el => el.remove());
  state.tags.forEach(tag => {
    const isCore = getCoreTagIndex(tag) !== -1;
    const pill = document.createElement('span');
    pill.className = `tag-pill ${isCore ? 'is-core' : ''}`;
    pill.innerHTML = `${formatTagMarkup(tag)} <button type="button" aria-label="Remove ${escapeHtml(tag)}">×</button>`;
    pill.querySelector('button').addEventListener('click', e => {
      e.stopPropagation();
      state.tags = state.tags.filter(t => t !== tag);
      renderTags();
      if (tagsControlWrap.classList.contains('is-open')) renderTagsDropdown();
      saveDraft();
    });
    if(!isCore)pill.append(savedTagButton(tag));
    tagsBox.insertBefore(pill, tagInput);
  });

  tagCountLabel.textContent = `${state.tags.length} / ${MAX_TAGS} tags`;

  const hasMusic = state.tags.some(t => t.toLowerCase() === 'musicofthorns');
  toggleMusicTagBtn.textContent = hasMusic ? 'MusicOfThorns ✓' : 'Add MusicOfThorns';

  if (state.tags.length === 0) {
    previewTags.innerHTML = '';
  } else {
    previewTags.innerHTML = state.tags.slice(0, 6).map(t => `<span class="preview-tag">${formatTagMarkup(t)}</span>`).join('') +
      (state.tags.length > 6 ? `<span class="preview-tag">+${state.tags.length - 6}</span>` : '');
  }
  syncCharacterTagPreview();
}

function toggleTagSelection(tagName) {
  if(/^#?music(ofthorns)?$/i.test(tagName))tagName='MusicOfThorns';
  const core = findCoreTag(tagName);
  const site = findExistingSiteTag(tagName);
  const canonical = core ? core.name : (site ? site.name : sanitizeTagName(tagName));
  const existing = state.tags.find(t => equivalentTag(t) === equivalentTag(canonical));
  if (existing) {
    state.tags = state.tags.filter(t => t !== existing);
    renderTags();
    saveDraft();
  } else {
    addTag(canonical);
  }
}

function addTag(raw, isNewCustom = false) {
  const core = findCoreTag(raw);
  const site = findExistingSiteTag(raw);
  const clean = core ? core.name : (site ? site.name : sanitizeTagName(raw));
  if (equivalentTag(clean).length < 2 || clean.length > 26) {
    showToast('Tag must be 2–26 characters', true);
    return;
  }
  if (state.tags.some(t => equivalentTag(t) === equivalentTag(clean))) {
    showToast(`${formatTagDisplay(clean)} is already added`);
    return;
  }
  if (state.tags.length >= MAX_TAGS) {
    showToast(`Maximum of ${MAX_TAGS} tags reached`, true);
    return;
  }
  state.tags.push(clean);
  if(tagBioRules.some(r=>r.tag===tagBioKey(clean))&&selectedTagBioRule()){
    state.tagBioBase=state.cardBgHex;state.tagBioOverride=false;
  }
  renderTags();
  saveDraft();
}

tagsBox.addEventListener('click', e => {
  if (e.target.closest('button')) return;
  tagInput.focus();
  openTagsDropdown();
});

tagInput.addEventListener('focus', openTagsDropdown);
tagInput.addEventListener('input', ev => {
  if(!ev.isComposing&&/\s/.test(tagInput.value)){const at=tagInput.selectionStart,old=tagInput.value;tagInput.value=old.replace(/\s+/g,'_');const next=old.slice(0,at).replace(/\s+/g,'_').length;tagInput.setSelectionRange(next,next);}
  if (!tagsControlWrap.classList.contains('is-open')) openTagsDropdown();
  else renderTagsDropdown();
});

tagsDropdownToggle.addEventListener('click', e => {
  e.stopPropagation();
  if (tagsControlWrap.classList.contains('is-open')) closeTagsDropdown();
  else {
    tagInput.focus();
    openTagsDropdown();
  }
});

tagInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    if (tagInput.value.trim()) {
      addTag(tagInput.value.trim());
      tagInput.value = '';
      renderTagsDropdown();
    }
  } else if (e.key === 'Backspace' && !tagInput.value && state.tags.length) {
    state.tags.pop();
    renderTags();
    renderTagsDropdown();
    saveDraft();
  } else if (e.key === 'Escape') {
    closeTagsDropdown();
  }
});

document.addEventListener('click', e => {
  if (!tagsControlWrap.contains(e.target)) {
    closeTagsDropdown();
  }
});

toggleMusicTagBtn.addEventListener('click', () => {
  toggleTagSelection('MusicOfThorns');
  if (tagsControlWrap.classList.contains('is-open')) renderTagsDropdown();
});

// =========================================================================
// PERSONALITY FULLSCREEN MODE & QUICK-INSERT MACROS
// =========================================================================
function enterPersonalityFullscreen() {
  personalityWrapper.classList.add('is-fullscreen');
  document.body.classList.add('no-scroll');
  setTimeout(() => personalityInput.focus(), 40);
}

function exitPersonalityFullscreen() {
  personalityWrapper.classList.remove('is-fullscreen');
  document.body.classList.remove('no-scroll');
  if (state.textareaHeights && state.textareaHeights.personality) {
    personalityInput.style.height = `${state.textareaHeights.personality}px`;
  }
}

personalityFullscreenBtn.addEventListener('click', enterPersonalityFullscreen);
personalityExitFullscreenBtn.addEventListener('click', exitPersonalityFullscreen);

document.querySelectorAll('[data-insert-personality]').forEach(btn => {
  btn.addEventListener('click', () => {
    const snippet = btn.dataset.insertPersonality;
    const start = personalityInput.selectionStart ?? personalityInput.value.length;
    const end = personalityInput.selectionEnd ?? personalityInput.value.length;
    const val = personalityInput.value;
    personalityInput.value = val.slice(0, start) + snippet + val.slice(end);
    personalityInput.selectionStart = personalityInput.selectionEnd = start + snippet.length;
    personalityInput.focus();
    state.personality = personalityInput.value;
    updateTokenCounts();
    saveDraft();
  });
});

function toggleFavPreview() {
  const next = !previewFavBtn.classList.contains('active');
  previewFavBtn.classList.toggle('active', next);
  previewFavBtn.textContent = next ? '♥' : '♡';
  fsFavBtn.classList.toggle('active', next);
  fsFavBtn.textContent = next ? '♥' : '♡';
}

previewFavBtn.addEventListener('click', toggleFavPreview);
fsFavBtn.addEventListener('click', toggleFavPreview);

// =========================================================================
// AVATAR UPLOAD
// =========================================================================
function renderAvatar() {
  if (state.avatarDataUrl) {
    dropzonePreview.src = state.avatarDataUrl;
    dropzonePreview.classList.add('visible');
    previewCoverImg.src = state.avatarDataUrl;
    previewCoverImg.classList.add('visible');
    previewMonogram.style.opacity = '0';
    removeAvatarBtn.style.display = 'inline-flex';
  } else {
    dropzonePreview.classList.remove('visible');
    previewCoverImg.classList.remove('visible');
    previewMonogram.style.opacity = '1';
    removeAvatarBtn.style.display = 'none';
  }
}

const divider=document.getElementById('bioDivider');
function setSplit(width){
  const value=Math.round(Math.max(25,Math.min(75,width||50)));
  divider.setAttribute('aria-valuenow',value);
  bioSplit.style.setProperty('--left',value+'%');
}
setSplit(50);
divider.onpointerdown=e=>{e.preventDefault();divider.setPointerCapture(e.pointerId)};
divider.onpointermove=e=>{
  if(!divider.hasPointerCapture(e.pointerId))return;
  const rect=bioSplit.getBoundingClientRect();
  setSplit(matchMedia('(max-width:700px)').matches?(e.clientY-rect.top-11)*100/rect.height:(e.clientX-rect.left-6)*100/rect.width);
};
divider.ondblclick=()=>setSplit(50);
divider.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();setSplit(+divider.getAttribute('aria-valuenow')+(['ArrowRight','ArrowDown'].includes(e.key)?3:-3));
};

async function readCard(file){
  if(file.size>5242880)return;
  const bytes=new Uint8Array(await file.arrayBuffer());
  const view=new DataView(bytes.buffer);
  if(bytes.length<20||view.getUint32(0)!==0x89504e47||view.getUint32(4)!==0x0d0a1a0a)return;
  const decode=arr=>new TextDecoder().decode(arr);
  let candidate;
  for(let pos=8;pos+12<=bytes.length;){
    const len=view.getUint32(pos),end=pos+8+len;
    if(end+4>bytes.length)break;
    const type=decode(bytes.subarray(pos+4,pos+8)),chunk=bytes.subarray(pos+8,end);
    pos=end+4;
    if(type==='IEND')break;
    if(type!=='tEXt'&&type!=='iTXt')continue;
    const key=decode(chunk.subarray(0,5));
    if(!['chara','ccv3\0'].includes(key))continue;
    try{
      let start=chunk.indexOf(0)+1;
      if(type==='iTXt'){
        if(chunk[start])continue;
        start=chunk.indexOf(0,start+2)+1;
        start=chunk.indexOf(0,start)+1;
      }
      const raw=decode(chunk.subarray(start)).trim();
      const json=JSON.parse(raw.startsWith('{')?raw:decode(Uint8Array.from(atob(raw),c=>c.charCodeAt(0))));
      const card=json.data||json;
      if(typeof card.name!=='string'||!card.name.trim())continue;
      if(key.startsWith('ccv3'))return card;
      candidate=card;
    }catch{/* Allow ordinary PNGs even with unreadable metadata. */}
  }
  return candidate;
}
function importCard(card){
  const text=v=>typeof v==='string'?v:'';
  const extra=card.extensions?.rosethorn||{};
  const greetings=Array.isArray(card.first_messages)&&card.first_messages.length?card.first_messages:
    [card.first_mes,...(Array.isArray(card.alternate_greetings)?card.alternate_greetings:[])];
  const intro=text(card.description),traits=text(card.personality);
  state.name=Array.from(text(extra.title)||card.name).slice(0,150).join('');
  state.chatName=card.name.trim().slice(0,60);
  state.personality=[...new Set([intro,traits].filter(Boolean))].join('\n\n');
  state.scenario=text(card.scenario);
  state.exampleDialogs=text(card.mes_example)||text(card.example_dialogs);
  state.firstMessages=greetings.map(text).filter(v=>v.trim()).slice(0,10);
  if(!state.firstMessages.length)state.firstMessages=[''];
  state.activeMsgIndex=0;
  state.tags=[...new Set((Array.isArray(card.tags)?card.tags:[]).map(text).map(sanitizeTagName).filter(Boolean))].slice(0,MAX_TAGS);
  if(/^#[a-f0-9]{6}$/i.test(extra.color)){state.cardBgHex=extra.color;state.tagBioOverride=true;state.tagBioBase='';}
  if(['Shield','Limitless'].includes(extra.rating))state.rating=extra.rating;
  if(['spotify','soundcloud'].includes(extra.soundtrack?.platform)){
    state.musicPlatform=extra.soundtrack.platform;
    state.musicUrl=text(extra.soundtrack.url);
    state.musicVolume=Math.max(0,Math.min(100,Number(extra.soundtrack.volume)||0));
  }
  const books=Array.isArray(extra.lorebooks)&&extra.lorebooks.length?extra.lorebooks:card.character_book?[card.character_book]:[];
  const words=value=>Array.isArray(value)?value.map(String).join(', '):text(value);
  state.importedLorebooks=books.slice(0,20).filter(b=>b&&Array.isArray(b.entries)).map((book,index)=>({
    title:(text(book.title)||text(book.name)||state.name+' lorebook '+(index+1)).slice(0,150),
    description:text(book.description),themeColor:/^#[0-9a-f]{6}$/i.test(book.themeColor)?book.themeColor:'#C084FC',
    depth:Math.max(1,Math.min(100,Math.round(Number(book.depth??book.scan_depth)||3))),
    entries:book.entries.filter(e=>e&&typeof e==='object').slice(0,1000).map((e,i)=>({
      id:crypto.randomUUID(),title:text(e.title||e.comment||e.name),keywords:words(e.keywords??e.keysRaw??e.keys??e.key),
      secondaryKeys:words(e.secondaryKeys??e.secondary_keys??e.keysecondary),content:text(e.content),
      active:!!(e.active??e.enabled??!e.disable),constant:!!e.constant,caseSensitive:!!(e.caseSensitive??e.case_sensitive),
      wholeWords:!!(e.wholeWords??e.match_whole_words??e.extensions?.rosethorn?.wholeWords),
      tag:text(e.tag||e.extensions?.rosethorn?.tag),order:Number(e.order??e.insertion_order??i)||0
    }))
  }));
  hydrateUI();
  if(state.importedLorebooks.length)showToast(state.importedLorebooks.length+' embedded lorebook(s) will be saved and attached.');
}

let avatarVersion=0,loadedAvatar;
const jsonInput=document.getElementById('jsonCard');
document.getElementById('jsonImport').onclick=()=>jsonInput.click();
jsonInput.onchange=()=>{const file=jsonInput.files[0];jsonInput.value='';if(file)handleAvatarFile(file)};
async function handleAvatarFile(file) {
  if(file?.size>5242880)return showToast('Maximum file size is 5 MB.',true);
  if(file?.type==='application/json'||/\.json$/i.test(file?.name)){
    const version=++avatarVersion;
    try{
      const payload=JSON.parse(await file.text());
      const card=payload.data||payload;
      if(typeof card.name!=='string'||!card.name.trim())throw Error();
      if(version===avatarVersion&&await RT.ask('Import JSON card?',card.name+' · Replace the character fields and greetings? Your bio and avatar will stay unchanged.','Import')){
        importCard(card);saveDraft();showToast(state.importedLorebooks.length?'Card and '+state.importedLorebooks.length+' lorebook(s) imported. Save to attach.':'JSON card imported');
      }
    }catch{showToast('Choose a valid character JSON file.',true)}
    return;
  }
  if (!file || !file.type.startsWith('image/')) {
    showToast('Please select a valid image file', true);
    return;
  }
  const version=++avatarVersion;
  try {
    const [src,card]=await Promise.all([RT.prepareImage(file,1200),readCard(file.cardSource||file)]);
    if(version!==avatarVersion)return;
    state.avatarDataUrl=src;
    if(card&&await RT.ask('Import PNG card?',card.name+' · Import character fields, scenario and greetings? Your bio will stay unchanged.','Import','Image only'))importCard(card);
    renderAvatar();
    saveDraft();
    showToast('Avatar image updated');
  } catch { showToast('Choose a valid image up to 5 MB.',true); }
}

avatarDropzone.addEventListener('click', () => avatarFileInput.click());
avatarDropzone.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); avatarFileInput.click(); }
});
avatarFileInput.addEventListener('change', e => {
  if (e.target.files[0]) handleAvatarFile(e.target.files[0]);e.target.value="";
});
avatarDropzone.addEventListener('dragover', e => {
  e.preventDefault();
  avatarDropzone.classList.add('dragover');
});
avatarDropzone.addEventListener('dragleave', () => avatarDropzone.classList.remove('dragover'));
avatarDropzone.addEventListener('drop', e => {
  e.preventDefault();
  avatarDropzone.classList.remove('dragover');
  if (e.dataTransfer.files[0]) handleAvatarFile(e.dataTransfer.files[0]);
});
removeAvatarBtn.addEventListener('click', () => {
  avatarVersion++;state.avatarDataUrl = '';
  avatarFileInput.value = '';
  renderAvatar();
  saveDraft();
  showToast('Avatar removed');
});

// =========================================================================
// NAME & CARD SYNC
// =========================================================================
function syncCharacterTagPreview(){
  const data={tags:state.tags,cardColor:state.cardBgHex,tagBioOverride:state.tagBioOverride};
  tagBioFrame.dataset.rtTagBioColorOnly='true';
  for(const [target,kind] of [[previewCard,'card'],[cardFsShell,'card'],[fsBioContent,'bio'],[tagBioFrame,'bio']]){
    if(!target)continue;target.dataset.rtTagEditorPreview='true';RT.markCharacterTag?.(target,data,kind);
  }
  window.RTCharacterThemes?.refresh();
}
function syncNamePreview() {
  const val = state.name.trim();
  window.RTCosmetics?.clearTagSlot?.(previewName);
  previewName.textContent = val;
  previewName.hidden=!val;
  previewMonogram.textContent = (val[0] || 'R').toUpperCase();
  syncCharacterTagPreview();
}

charNameInput.addEventListener('input', () => {
  // Match PostgreSQL length even for supplementary Unicode letters.
  state.name = Array.from(charNameInput.value).slice(0,150).join('');
  if (state.name !== charNameInput.value) charNameInput.value = state.name;
  syncNamePreview();
  saveDraft();
});

chatNameInput.addEventListener('input', () => {
  state.chatName = chatNameInput.value;
  saveDraft();
});

// =========================================================================
// BIO EDITOR, LIVE RESULT & PERSISTENT COLLAPSE/RESIZE (NO MUSIC PILL IN BIO)
// =========================================================================
function syncBioPreview() {
  RTBioPreview.render(state.bioHtml,'<p class="bio-empty-preview">Start typing in the bio editor to see the final rendered result here...</p>');
  const html = RT.cleanBio(state.bioHtml.trim());
  if (!html) previewBioExcerpt.textContent = "Your character's bio excerpt will appear here as you write...";
  else previewBioExcerpt.innerHTML=html;
}

function applyBioCollapseState(save = true) {
  bioWrapper.classList.toggle('is-collapsed', state.bioCollapsed);
  bioCollapseBtn.textContent = state.bioCollapsed ? '▸ Expand' : '▾ Collapse';
  bioCollapseBtn.setAttribute('aria-expanded', String(!state.bioCollapsed));
  if (!state.bioCollapsed && state.bioHeight) {
    bioSplit.style.height = `${state.bioHeight}px`;
  }
  if (save) { saveEditorLayout(); saveDraft(); }
}

bioCollapseBtn.addEventListener('click', () => {
  state.bioCollapsed = !state.bioCollapsed;
  applyBioCollapseState();
});

bioExpandFromBarBtn.addEventListener('click', () => {
  state.bioCollapsed = false;
  applyBioCollapseState();
});

// Persistent ResizeObserver for Bio split container & Definition textareas
if (typeof ResizeObserver !== 'undefined') {
  const bioResizeObserver = new ResizeObserver(entries => {
    if (isRestoring || state.bioCollapsed || document.body.classList.contains('editing-bio')) return;
    for (const entry of entries) {
      const h = Math.round(entry.target.getBoundingClientRect().height);
      if (h >= 200) {
        state.bioHeight = h;
        saveEditorLayout();
        saveDraft();
      }
    }
  });
  bioResizeObserver.observe(bioSplit);

  const textareaResizeObserver = new ResizeObserver(entries => {
    if (isRestoring) return;
    let changed = false;
    for (const entry of entries) {
      const key = entry.target.dataset.persistHeight;
      if (key === 'personality' && personalityWrapper.classList.contains('is-fullscreen')) continue;
      const h = Math.round(entry.target.getBoundingClientRect().height);
      if (key && h >= 44 && state.textareaHeights[key] !== h) {
        state.textareaHeights[key] = h;
        changed = true;
      }
    }
    if (changed) {
      saveEditorLayout();
      saveDraft();
    }
  });

  document.querySelectorAll('textarea[data-persist-height]').forEach(el => {
    textareaResizeObserver.observe(el);
  });
}

bioVisualEditor.addEventListener('input', () => {
  state.bioHtml = RT.bioSource(bioVisualEditor.innerHTML);
  bioHtmlEditor.value = state.bioHtml;
  syncBioPreview();
  saveDraft();
});

bioHtmlEditor.addEventListener('input', () => {
  state.bioHtml = bioHtmlEditor.value;
  bioVisualEditor.innerHTML = RT.cleanBio(state.bioHtml);
  syncBioPreview();
  saveDraft();
});

bioModeToggle.addEventListener('click', () => {
  bioMode = bioMode === 'visual' ? 'html' : 'visual';
  const isHtml = bioMode === 'html';
  document.getElementById('bioToolbar').classList.toggle('raw-mode',isHtml);
  bioModeToggle.classList.toggle('active', isHtml);
  bioModeToggle.textContent = isHtml ? 'Visual' : 'HTML';
  bioEditorModeLabel.textContent = isHtml ? 'Raw HTML / CSS' : 'Visual Editor';
  bioVisualEditor.classList.toggle('hidden', isHtml);
  bioHtmlEditor.classList.toggle('active', isHtml);
  if (isHtml) {
    bioHtmlEditor.value = state.bioHtml;
    bioHtmlEditor.focus();
  } else {
    bioVisualEditor.innerHTML = RT.cleanBio(state.bioHtml);
    bioVisualEditor.focus();
  }
});

const toolbar=document.getElementById('bioToolbar');
const fontList=document.getElementById('bioFont');
fontList.translate=false;
for(const font of RT.fonts){
  const opt=new Option(font,font);
  opt.style.fontFamily='"'+font+'"';
  fontList.add(opt);
}
let bioRange;
function rememberBio(){
  const selection=getSelection();
  if(selection.rangeCount&&bioVisualEditor.contains(selection.getRangeAt(0).commonAncestorContainer))
    bioRange=selection.getRangeAt(0).cloneRange();
}
function restoreBio(){
  bioVisualEditor.focus({preventScroll:true});
  if(bioRange&&bioVisualEditor.contains(bioRange.commonAncestorContainer)){
    const selection=getSelection();
    selection.removeAllRanges();
    selection.addRange(bioRange);
  }
}
function formatBio(command,value=null){
  if(bioMode==='html')return;
  restoreBio();
  document.execCommand('styleWithCSS',false,true);
  if(command==='removeFormat')RT.resetFormatting(bioVisualEditor);
  else document.execCommand(command,false,command==='fontName'&&value?'"'+value+'"':value);
  rememberBio();
  bioVisualEditor.dispatchEvent(new Event('input'));
}
toolbar.addEventListener('pointerdown',rememberBio);
toolbar.addEventListener('mousedown',e=>{if(e.target.closest('button'))e.preventDefault()});
bioVisualEditor.addEventListener('keyup',rememberBio);
bioVisualEditor.addEventListener('mouseup',rememberBio);
toolbar.querySelectorAll('[data-cmd]').forEach(btn=>btn.onclick=()=>formatBio(btn.dataset.cmd));
fontList.onchange=()=>{
  if(RT.fonts.includes(fontList.value))formatBio('fontName',fontList.value);
  window.RosethornCustomSelect?.sync(fontList);
};
toolbar.querySelectorAll('[data-color-command]').forEach(input=>{
  const paint=()=>input.parentElement.style.setProperty('--ink',input.value);
  paint();input.oninput=paint;
  input.onchange=()=>formatBio(input.dataset.colorCommand,input.value);
});
document.getElementById('bioHeadingSelect').onchange=e=>formatBio('formatBlock',e.target.value);

function openInlineBar(type) {
  inlineBarAction = type;
  bioInlineInput.value = '';
  bioInlineInput.placeholder = type === 'image' ? 'Paste image URL (https://...)' : 'Paste link URL (https://...)';
  bioInlineBar.classList.add('open');
  bioInlineInput.focus();
}

document.getElementById('openImgBarBtn').addEventListener('click', () => window.RTEditorMedia.openImage(bioMode==='html'?bioHtmlEditor:bioVisualEditor));
document.getElementById('openLinkBarBtn').addEventListener('click', () => window.RTEditorMedia.openLink(bioMode==='html'?bioHtmlEditor:bioVisualEditor));
document.getElementById('bioInlineCancel').addEventListener('click', () => bioInlineBar.classList.remove('open'));

document.getElementById('bioInlineApply').addEventListener('click', async () => {
  let url = bioInlineInput.value.trim();
  if(inlineBarAction==='image'){
    const embedded=url.match(/\[img\](https:\/\/[^\s\[]+)\[\/img\]/i)||url.match(/<img\b[^>]*?\bsrc=["'](https:\/\/[^"'<>\s]+)["']/i);
    if(embedded)url=embedded[1].replaceAll('&amp;','&');
  }
  if(!(inlineBarAction==='image'&&/^data:image\/webp;base64,[a-zA-Z0-9+/=]+$/.test(url))&&!/^https:\/\/[^\s"<>]+$/i.test(url)){showToast('Use an HTTPS URL.',true);return;}
  if(inlineBarAction==='image'){
    try{url=await RT.resolveImage(url)}
    catch{return showToast('Cannot load image. Paste a public direct image link or paste the picture.',true)}
  }
  if (bioMode === 'html') {
    const snippet = inlineBarAction === 'image'
      ? `<img referrerpolicy="no-referrer" src="${url}" alt="Bio image" />`
      : `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`;
    bioHtmlEditor.value += snippet;
    state.bioHtml = bioHtmlEditor.value;
    bioVisualEditor.innerHTML = RT.cleanBio(state.bioHtml);
  } else {
    restoreBio();
    if (inlineBarAction === 'image') {
      const img=new Image();img.referrerPolicy='no-referrer';img.src=url;
      document.execCommand('insertHTML', false, img.outerHTML);
    } else {
      if(getSelection().isCollapsed){
        const link=document.createElement('a');link.href=url;link.textContent=url;
        document.execCommand('insertHTML',false,link.outerHTML);
      }else document.execCommand('createLink',false,url);
    }
    state.bioHtml = RT.bioSource(bioVisualEditor.innerHTML);
    bioHtmlEditor.value = state.bioHtml;
  }
  bioInlineBar.classList.remove('open');
  syncBioPreview();
  saveDraft();
});

// =========================================================================
// MUSIC INTEGRATION (SOUNDCLOUD & SPOTIFY + PLAYBACK & VOLUME CONTROLS)
// =========================================================================
function parseMusicEmbed(url) {
  const trimmed = (url || '').trim();
  if (!trimmed) return null;

  // Spotify: track, playlist, album, episode
  const spotifyMatch = trimmed.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|playlist|album|episode)\/([a-zA-Z0-9]+)/i);
  if (spotifyMatch) {
    const type = spotifyMatch[1].toLowerCase();
    const id = spotifyMatch[2];
    const kindLabel = type === 'playlist' ? 'Playlist' : type === 'album' ? 'Album' : 'Track';
    const height = type === 'playlist' || type === 'album' ? 232 : 152;
    return {
      platform: 'spotify',
      label: 'Spotify',
      kindLabel,
      iframeHtml: `<iframe id="mainMusicIframe" src="https://open.spotify.com/embed/${type}/${id}?utm_source=generator&theme=0" height="${height}" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>`
    };
  }

  // SoundCloud: track or playlist (/sets/)
  if (/^https?:\/\/(?:(?:www\.|m\.|on\.)?soundcloud\.com|api\.soundcloud\.com)\/[^/\s]+/i.test(trimmed)) {
    const isPlaylist = /\/sets\//i.test(trimmed);
    const kindLabel = isPlaylist ? 'Playlist' : 'Track';
    const height = isPlaylist ? 298 : 166;
    const encoded = encodeURIComponent(trimmed);
    return {
      platform: 'soundcloud',
      label: 'SoundCloud',
      kindLabel,
      iframeHtml: `<iframe id="mainMusicIframe" height="${height}" scrolling="no" allow="autoplay" src="https://w.soundcloud.com/player/?url=${encoded}&color=%23FF2F87&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false"></iframe>`
    };
  }

  return null;
}

function sendSoundCloudCommand(iframeEl, method, value) {
  if (!iframeEl || !iframeEl.contentWindow) return;
  try {
    const payload = value !== undefined ? { method, value } : { method };
    iframeEl.contentWindow.postMessage(JSON.stringify(payload), 'https://w.soundcloud.com');
  } catch (_) {}
}

function bindMainSoundCloudWidget() {
  scWidgetInstance = null;
  const iframe = document.getElementById('mainMusicIframe');
  if (!iframe || !currentMusicParsed || currentMusicParsed.platform !== 'soundcloud') return;
  if (window.SC && window.SC.Widget) {
    try {
      scWidgetInstance = window.SC.Widget(iframe);
      scWidgetInstance.bind(window.SC.Widget.Events.READY, () => {
        scWidgetInstance.setVolume(isMusicMuted ? 0 : state.musicVolume);
      });
      scWidgetInstance.bind(window.SC.Widget.Events.PLAY, () => {
        isMusicPlaying = true;
        syncPlaybackButtonsUI();
      });
      scWidgetInstance.bind(window.SC.Widget.Events.PAUSE, () => {
        isMusicPlaying = false;
        syncPlaybackButtonsUI();
      });
      scWidgetInstance.bind(window.SC.Widget.Events.FINISH, () => {
        isMusicPlaying = false;
        syncPlaybackButtonsUI();
      });
    } catch (_) {}
  }
}

function bindFullscreenSoundCloudWidget() {
  fsScWidgetInstance = null;
  const iframe = document.getElementById('fsMusicIframe');
  if (!iframe || !currentMusicParsed || currentMusicParsed.platform !== 'soundcloud') return;
  if (window.SC && window.SC.Widget) {
    try {
      fsScWidgetInstance = window.SC.Widget(iframe);
      fsScWidgetInstance.bind(window.SC.Widget.Events.READY, () => {
        fsScWidgetInstance.setVolume(isMusicMuted ? 0 : state.musicVolume);
      });
      fsScWidgetInstance.bind(window.SC.Widget.Events.PLAY, () => {
        isMusicPlaying = true;
        syncPlaybackButtonsUI();
      });
      fsScWidgetInstance.bind(window.SC.Widget.Events.PAUSE, () => {
        isMusicPlaying = false;
        syncPlaybackButtonsUI();
      });
    } catch (_) {}
  }
}

function syncPlaybackButtonsUI() {
  const icon = isMusicPlaying ? '❚❚' : '▶';
  musicPlayBtn.textContent = icon;
  fsPlayBtn.textContent = icon;
  if (currentMusicParsed) {
    musicTrackTitle.textContent = isMusicPlaying
      ? `Playing ${currentMusicParsed.label} ${currentMusicParsed.kindLabel}`
      : `${currentMusicParsed.label} ${currentMusicParsed.kindLabel} Ready`;
  }
}

function applyVolumeUI(vol, save = true) {
  const clamped = Math.max(0, Math.min(100, Math.round(vol)));
  state.musicVolume = clamped;
  if (clamped > 0) {
    lastNonZeroVolume = clamped;
    isMusicMuted = false;
  } else {
    isMusicMuted = true;
  }

  const muteIcon = clamped === 0 ? '🔇' : clamped < 45 ? '🔉' : '🔊';
  musicVolumeSlider.value = clamped;
  musicVolumePct.textContent = `${clamped}%`;
  musicMuteBtn.textContent = muteIcon;

  fsVolumeSlider.value = clamped;
  fsVolumePct.textContent = `${clamped}%`;
  fsMuteBtn.textContent = muteIcon;

  // Apply live volume to SoundCloud widgets (via SC.Widget API + postMessage fallback)
  if (currentMusicParsed && currentMusicParsed.platform === 'soundcloud') {
    if (scWidgetInstance) {
      try { scWidgetInstance.setVolume(clamped); } catch (_) {}
    } else {
      sendSoundCloudCommand(document.getElementById('mainMusicIframe'), 'setVolume', clamped);
    }
    if (fsScWidgetInstance) {
      try { fsScWidgetInstance.setVolume(clamped); } catch (_) {}
    } else {
      sendSoundCloudCommand(document.getElementById('fsMusicIframe'), 'setVolume', clamped);
    }
  }

  if (save) saveDraft();
}

function toggleMusicPlayback(isFromFullscreen = false) {
  if (!currentMusicParsed) return;

  if (currentMusicParsed.platform === 'soundcloud') {
    const widget = isFromFullscreen ? fsScWidgetInstance : scWidgetInstance;
    const iframe = document.getElementById(isFromFullscreen ? 'fsMusicIframe' : 'mainMusicIframe');
    isMusicPlaying = !isMusicPlaying;
    if (widget) {
      try {
        widget.setVolume(isMusicMuted ? 0 : state.musicVolume);
        if (isMusicPlaying) widget.play(); else widget.pause();
      } catch (_) {}
    } else {
      sendSoundCloudCommand(iframe, 'setVolume', isMusicMuted ? 0 : state.musicVolume);
      sendSoundCloudCommand(iframe, isMusicPlaying ? 'play' : 'pause');
    }
    syncPlaybackButtonsUI();
  } else {
    // Spotify embeds require direct click inside the Spotify player due to browser/Spotify DRM policy
    isMusicPlaying = !isMusicPlaying;
    syncPlaybackButtonsUI();
    showToast('Spotify playback & volume are controlled inside the Spotify player below (saved volume preference: ' + state.musicVolume + '%)');
  }
}

musicPlayBtn.addEventListener('click', () => toggleMusicPlayback(false));
fsPlayBtn.addEventListener('click', () => toggleMusicPlayback(true));

musicVolumeSlider.addEventListener('input', () => applyVolumeUI(Number(musicVolumeSlider.value)));
fsVolumeSlider.addEventListener('input', () => applyVolumeUI(Number(fsVolumeSlider.value)));

function toggleMute() {
  if (isMusicMuted || state.musicVolume === 0) {
    applyVolumeUI(lastNonZeroVolume || 70);
  } else {
    applyVolumeUI(0);
  }
}
musicMuteBtn.addEventListener('click', toggleMute);
fsMuteBtn.addEventListener('click', toggleMute);

function setActiveMusicPlatform(platform) {
  state.musicPlatform = platform;
  document.querySelectorAll('.platform-pill').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.platform === platform);
  });
}

function renderMusicPreview(save = true) {
  const url = state.musicUrl.trim();
  clearMusicBtn.style.display = url ? 'inline-flex' : 'none';
  isMusicPlaying = false;

  const parsed = parseMusicEmbed(url);
  currentMusicParsed = parsed;
  const hasTag=state.tags.some(t=>/^#?music(ofthorns)?$/i.test(t));
  if(parsed&&!hasTag){
    if(state.tags.length<MAX_TAGS){
      state.tags.push('MusicOfThorns');state.autoMusicTag=true;renderTags();
    }else if(save)showToast('Remove a tag to make room for MusicOfThorns.',true);
  }else if(!parsed&&state.autoMusicTag){
    state.tags=state.tags.filter(t=>!/^#?music(ofthorns)?$/i.test(t));
    state.autoMusicTag=false;renderTags();
  }

  if (parsed) {
    setActiveMusicPlatform(parsed.platform);
    musicEmbedPreview.innerHTML = parsed.iframeHtml;
    musicEmbedPreview.classList.add('visible');
    musicControlsBar.classList.add('visible');
    musicTrackTitle.textContent = `${parsed.label} ${parsed.kindLabel} Ready`;
    musicTrackSub.textContent = parsed.platform === 'soundcloud'
      ? 'Live play/pause & volume connected'
      : `${parsed.label} · ${parsed.kindLabel} · Volume preference saved`;
    musicStatusHint.textContent = `Connected ${parsed.label} ${parsed.kindLabel.toLowerCase()} — displayed on the Bot Card (never inside Bio).`;
    previewMusicBadge.textContent = `♪ ${parsed.label} · ${parsed.kindLabel}`;
    previewMusicBadge.classList.add('visible');
    syncPlaybackButtonsUI();
    bindMainSoundCloudWidget();
  } else {
    scWidgetInstance = null;
    musicEmbedPreview.innerHTML = '';
    musicEmbedPreview.classList.remove('visible');
    musicControlsBar.classList.remove('visible');
    previewMusicBadge.classList.remove('visible');
    musicStatusHint.textContent = url
      ? 'Enter a valid open.spotify.com or soundcloud.com track or playlist URL.'
      : 'Paste a single track or full playlist link from Spotify or SoundCloud — platform auto-detects.';
  }

  if (save) saveDraft();
}

document.querySelectorAll('.platform-pill').forEach(btn => {
  btn.addEventListener('click', () => {
    setActiveMusicPlatform(btn.dataset.platform);
    musicUrlInput.placeholder = btn.dataset.platform === 'spotify'
      ? 'Paste a Spotify track or playlist URL (open.spotify.com/track/... or /playlist/...)'
      : 'Paste a SoundCloud track or playlist URL (soundcloud.com/artist/track or /sets/...)';
    saveDraft();
  });
});

musicUrlInput.addEventListener('input', () => {
  state.musicUrl = musicUrlInput.value;
  renderMusicPreview();
});

clearMusicBtn.addEventListener('click', () => {
  state.musicUrl = '';
  musicUrlInput.value = '';
  renderMusicPreview();
  showToast('Music link cleared');
});

// =========================================================================
// CONTENT RATING
// =========================================================================
document.querySelectorAll('.rating-card').forEach(card => {
  card.addEventListener('click', () => {
    const val = card.dataset.rating;
    state.rating = val;
    document.querySelectorAll('.rating-card').forEach(c => {
      const isMatch = c.dataset.rating === val;
      c.classList.toggle('active', isMatch);
      c.querySelector('input').checked = isMatch;
    });
    previewRatingBadge.textContent = val;
    saveDraft();
  });
});

// =========================================================================
// PRONOUN MACROS COPY
// =========================================================================
document.querySelectorAll('.macro-chip[data-copy]').forEach(btn => {
  btn.addEventListener('click', () => {
    const text = btn.dataset.copy;
    if (!text) return;
    const temp = document.createElement('textarea');
    temp.value = text;
    temp.style.position = 'fixed';
    temp.style.opacity = '0';
    document.body.appendChild(temp);
    temp.select();
    document.execCommand('copy');
    document.body.removeChild(temp);
    showToast(`Copied ${text} to clipboard`);
  });
});

// =========================================================================
// INITIAL MESSAGES (MULTI-TAB + MARKDOWN PREVIEW)
// =========================================================================
function renderMarkdown(text) {
  const html=RT.messageMarkdown(text);
  return html||'<span style="color:var(--sage);font-style:italic;">Nothing written yet...</span>';
}

function renderMessageTabs() {
  msgTabsBar.innerHTML = '';
  state.firstMessages.forEach((_, idx) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'msg-tab' + (idx === state.activeMsgIndex ? ' active' : '');
    tab.textContent = `Message ${idx + 1}`;
    tab.addEventListener('click', () => {
      state.activeMsgIndex = idx;
      renderMessageTabs();
    });
    msgTabsBar.appendChild(tab);
  });

  if (state.firstMessages.length < 10) {
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'msg-add-btn';
    addBtn.title = 'Add alternate greeting';
    addBtn.textContent = '+';
    addBtn.addEventListener('click', () => {
      state.firstMessages.push('');
      state.activeMsgIndex = state.firstMessages.length - 1;
      renderMessageTabs();
      saveDraft();
    });
    msgTabsBar.appendChild(addBtn);
  }

  msgCountLabel.textContent = `(${state.firstMessages.length}/10)`;
  firstMessageInput.value = state.firstMessages[state.activeMsgIndex] || '';
  firstMessagePreview.innerHTML = renderMarkdown(firstMessageInput.value);
  document.getElementById('msgDeleteBtn').style.display = state.firstMessages.length > 1 ? 'inline-flex' : 'none';
  updateTokenCounts();
}

firstMessageInput.addEventListener('input', () => {
  state.firstMessages[state.activeMsgIndex] = firstMessageInput.value;
  firstMessagePreview.innerHTML = renderMarkdown(firstMessageInput.value);
  updateTokenCounts();
  saveDraft();
});

msgWriteBtn.addEventListener('click', () => {
  msgMode = 'write';
  msgWriteBtn.classList.add('active');
  msgPreviewBtn.classList.remove('active');
  firstMessageInput.style.display = 'block';
  firstMessagePreview.classList.remove('active');
});

msgPreviewBtn.addEventListener('click', () => {
  msgMode = 'preview';
  msgPreviewBtn.classList.add('active');
  msgWriteBtn.classList.remove('active');
  firstMessageInput.style.display = 'none';
  firstMessagePreview.innerHTML = renderMarkdown(firstMessageInput.value);
  firstMessagePreview.classList.add('active');
});

document.getElementById('msgMoveUpBtn').addEventListener('click', () => {
  const i = state.activeMsgIndex;
  if (i <= 0) return;
  [state.firstMessages[i - 1], state.firstMessages[i]] = [state.firstMessages[i], state.firstMessages[i - 1]];
  state.activeMsgIndex = i - 1;
  renderMessageTabs();
  saveDraft();
});

document.getElementById('msgMoveDownBtn').addEventListener('click', () => {
  const i = state.activeMsgIndex;
  if (i >= state.firstMessages.length - 1) return;
  [state.firstMessages[i + 1], state.firstMessages[i]] = [state.firstMessages[i], state.firstMessages[i + 1]];
  state.activeMsgIndex = i + 1;
  renderMessageTabs();
  saveDraft();
});

document.getElementById('msgDeleteBtn').addEventListener('click', () => {
  if (state.firstMessages.length <= 1) return;
  state.firstMessages.splice(state.activeMsgIndex, 1);
  state.activeMsgIndex = Math.max(0, state.activeMsgIndex - 1);
  renderMessageTabs();
  saveDraft();
  showToast('Greeting removed');
});

// =========================================================================
// TOKEN COUNTERS
// =========================================================================
function estimateTokens(str) {
  return RT.estimateCharacterTokens(str);
}

function updateTokenCounts() {
  const pTok = estimateTokens(state.personality);
  const sTok = estimateTokens(state.scenario);
  const mTok = estimateTokens(state.firstMessages[state.activeMsgIndex]);
  const eTok = estimateTokens(state.exampleDialogs);

  const permanent = pTok + sTok;
  const total = permanent + mTok + eTok;

  document.getElementById('personalityTokens').textContent = `~${pTok} tokens`;
  personalityFsTokens.textContent = `~${pTok} tokens`;
  document.getElementById('scenarioTokens').textContent = `~${sTok} tokens`;
  document.getElementById('firstMsgTokens').textContent = `~${mTok} tokens`;
  document.getElementById('exampleTokens').textContent = `~${eTok} tokens`;
  document.getElementById('totalTokenSummary').textContent = `Total: ~${total} tokens · Permanent: ~${permanent} tokens`;
  previewTokens.textContent = RT.characterTokenLabel(permanent);
  previewTokens.title='Estimated permanent tokens · Personality + Scenario';
}

personalityInput.addEventListener('input', () => {
  state.personality = personalityInput.value;
  updateTokenCounts();
  saveDraft();
});
scenarioInput.addEventListener('input', () => {
  state.scenario = scenarioInput.value;
  updateTokenCounts();
  saveDraft();
});
exampleDialogsInput.addEventListener('input', () => {
  state.exampleDialogs = exampleDialogsInput.value;
  updateTokenCounts();
  saveDraft();
});

// =========================================================================
// PERSISTENT EDITOR LAYOUT (SURVIVES CHARACTER SAVE / UPDATE / RELOAD)
// =========================================================================
function getEditorLayoutPayload() {
  return {
    textareaHeights: { ...(state.textareaHeights || {}) },
    personalityHeight: state.textareaHeights?.personality || null,
    scenarioHeight: state.textareaHeights?.scenario || null,
    firstMessageHeight: state.textareaHeights?.firstMessage || null,
    exampleDialogsHeight: state.textareaHeights?.exampleDialogs || null,
    bioHeight: state.bioHeight || 340,
    bioCollapsed: Boolean(state.bioCollapsed)
  };
}

function saveEditorLayout(charIdOverride = '') {
  const layout = getEditorLayoutPayload();
  const targetId = charIdOverride || editingCharId;
  try {
    localStorage.setItem(EDITOR_LAYOUT_KEY, JSON.stringify(layout));
    if (targetId) {
      localStorage.setItem(`${EDITOR_LAYOUT_KEY}:${targetId}`, JSON.stringify(layout));
    }
  } catch (_) {}
}

function loadEditorLayout(charIdOverride = '') {
  const targetId = charIdOverride || editingCharId;
  try {
    const raw = (targetId && localStorage.getItem(`${EDITOR_LAYOUT_KEY}:${targetId}`))
      || localStorage.getItem(EDITOR_LAYOUT_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

function applySavedLayoutToState(layout) {
  if (!layout || typeof layout !== 'object') return;
  if (layout.textareaHeights && typeof layout.textareaHeights === 'object') {
    state.textareaHeights = { ...state.textareaHeights, ...layout.textareaHeights };
  }
  if (typeof layout.personalityHeight === 'number' && layout.personalityHeight >= 44) {
    state.textareaHeights.personality = layout.personalityHeight;
  }
  if (typeof layout.scenarioHeight === 'number' && layout.scenarioHeight >= 44) {
    state.textareaHeights.scenario = layout.scenarioHeight;
  }
  if (typeof layout.firstMessageHeight === 'number' && layout.firstMessageHeight >= 44) {
    state.textareaHeights.firstMessage = layout.firstMessageHeight;
  }
  if (typeof layout.exampleDialogsHeight === 'number' && layout.exampleDialogsHeight >= 44) {
    state.textareaHeights.exampleDialogs = layout.exampleDialogsHeight;
  }
  if (typeof layout.bioHeight === 'number' && layout.bioHeight >= 200) {
    state.bioHeight = layout.bioHeight;
  }
  if (typeof layout.bioCollapsed === 'boolean') {
    state.bioCollapsed = layout.bioCollapsed;
  }
}

// =========================================================================
// LOCALSTORAGE AUTO-SAVE & RESTORE
// =========================================================================
function saveDraft() {
  if(!draftReady||draftSaved||isRestoring)return;
  draftStore.save(state);
}
window.addEventListener('pagehide',saveDraft);

async function loadDraft() {
  try {
    if (editingDraftId && !editingCharId) {
      const drafts = JSON.parse(localStorage.getItem(('rosethorn_character_drafts_v1:' + window.RT.owner())) || '[]');
      const found = drafts.find(d => String(d.id) === String(editingDraftId));
      if (found) {
        const def = found.definition || {};
        const st = found.soundtrack || {};
        state = {
          ...getDefaultState(),
          name: found.name || '',
          chatName: found.chatName || '',
          bioHtml: found.bioHtml || (found.description ? `<p>${found.description}</p>` : ''),
          avatarDataUrl: found.avatarDataUrl || found.avatarUrl || '',
          tags: Array.isArray(found.tags) ? [...found.tags] : [],
          rating: found.ratingType || found.rating || 'Limitless',
          cardBgHex: (found.cardColor || DEFAULT_CARD_BG).toUpperCase(),
          tagBioOverride:found.editorLayout?.tagBioOverride??((found.cardColor||DEFAULT_CARD_BG).toUpperCase()!==DEFAULT_CARD_BG),
          tagBioBase:found.editorLayout?.tagBioBase||'',
          musicPlatform: st.platform || 'spotify',
          musicUrl: st.url || '',
          musicVolume: st.volume ?? 70,
          personality: def.personality || found.personality || '',
          scenario: def.scenario || found.scenario || '',
          firstMessages: Array.isArray(def.greetings) && def.greetings.length ? [...def.greetings] : [''],
          exampleDialogs: def.examples || found.exampleDialogs || ''
        };
        document.getElementById('autosaveText').textContent = `Editing draft "${found.name || 'Untitled'}".`;
        applySavedLayoutToState(loadEditorLayout());
        if (found.editorLayout) applySavedLayoutToState(found.editorLayout);
      }
    }
    const parsed = await draftStore.read();
    if (parsed) {
      state = { ...getDefaultState(), ...state, ...parsed };
      if (!Array.isArray(state.firstMessages) || !state.firstMessages.length) {
        state.firstMessages = [''];
      }
      if (!state.textareaHeights || typeof state.textareaHeights !== 'object') {
        state.textareaHeights = {};
      }
      document.getElementById('autosaveText').textContent = 'This form was restored from auto-save.';
    }
  } catch (_) {}
  // Always apply persistent editor layout (keeps Personality height after saving/updating)
  applySavedLayoutToState(loadEditorLayout());
}

document.getElementById('clearDraftBtn').addEventListener('click', () => {
  draftStore.clear();
  const preservedLayout = getEditorLayoutPayload();
  state = getDefaultState();
  applySavedLayoutToState(preservedLayout);
  document.getElementById('autosaveText').textContent = 'Auto-save enabled — your draft and window sizes are saved locally.';
  hydrateUI();
  showToast('Draft cleared (your saved colors and box sizes are kept)');
});

// =========================================================================
// CURRENT USER SESSION, EDIT MODE LOADER & DB SUBMIT
// =========================================================================
async function loadCurrentUserFromDB() {
  if (!CREATOR_DB_CONFIG.meUrl) return;
  try {
    const res = await fetch(CREATOR_DB_CONFIG.meUrl, {
      headers: CREATOR_DB_CONFIG.headers,
      credentials: 'include'
    });
    if (!res.ok) return;
    const data = await res.json();
    const u = data.user || data;
    if (!u || !u.username) return;
    currentUser = u;
    const handle = `@${u.username}`;
    const previewAuthor = document.getElementById('previewAuthor');
    const fsMetaAuthor = document.getElementById('fsMetaAuthor');
    const headerAvatarBtn = document.getElementById('headerAvatarBtn');
    if (previewAuthor){window.RTCosmetics?.clearTagSlot?.(previewAuthor);previewAuthor.textContent = handle;}
    if (fsMetaAuthor){window.RTCosmetics?.clearTagSlot?.(fsMetaAuthor);fsMetaAuthor.textContent = handle;}
    syncCharacterTagPreview();
    if (headerAvatarBtn) headerAvatarBtn.textContent = u.username.charAt(0).toUpperCase();
  } catch (err) {
    console.info('User session DB check skipped:', err);
  }
}

async function loadExistingCharacterForEdit() {
  if (!editingCharId) return;
  const headH1 = document.querySelector('.page-head h1');
  const submitBtn = document.getElementById('createCharBtn');
  if (headH1) headH1.innerHTML = 'Edit <em>Character</em>';
  if (submitBtn) submitBtn.innerHTML = '<svg class="rt-rose-bud" viewBox="0 0 100 100" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M93.6 70.3Q93.8 64.1 92.4 63.7Q91.0 63.3 87.9 64.8Q84.8 66.4 80.7 66.6Q76.6 66.8 70.7 65.2Q64.8 63.7 63.1 67.4Q61.3 71.1 63.7 73.4Q66.0 75.8 66.6 80.1Q67.2 84.4 64.8 89.1Q62.5 93.8 67.6 94.3Q72.7 94.9 80.9 92.0Q89.1 89.1 91.2 82.8Q93.4 76.6 93.6 70.3ZM16.6 50.4Q12.1 52.7 10.0 56.8Q7.8 60.9 7.6 64.8Q7.4 68.8 10.2 80.1Q12.9 91.4 29.5 93.4Q46.1 95.3 52.1 92.4Q58.2 89.5 60.0 85.7Q61.7 82.0 61.5 78.1Q61.3 74.2 53.5 74.6Q45.7 75.0 42.0 74.0Q38.3 73.0 32.6 68.8Q27.0 64.5 24.0 56.2Q21.1 48.0 16.6 50.4ZM45.7 35.4Q45.3 34.8 43.8 35.7Q42.2 36.7 41.6 38.3Q41.0 39.8 41.2 41.2Q41.4 42.6 42.6 44.3Q43.8 46.1 45.1 46.7Q46.5 47.3 47.7 47.3Q48.8 47.3 51.0 45.9Q53.1 44.5 53.7 43.4Q54.3 42.2 54.3 40.4Q54.3 38.7 53.3 37.3Q52.3 35.9 51.6 35.9Q50.8 35.9 51.2 37.7Q51.6 39.5 51.4 40.2Q51.2 41.0 50.6 41.4Q50.0 41.8 48.4 41.8Q46.9 41.8 45.9 40.8Q44.9 39.8 45.5 37.9Q46.1 35.9 45.7 35.4ZM44.9 28.5Q41.0 27.3 37.3 28.9Q33.6 30.5 30.9 33.4Q28.1 36.3 27.1 39.1Q26.2 41.8 26.4 46.7Q26.6 51.6 30.7 58.4Q34.8 65.2 38.5 67.2Q42.2 69.1 46.3 69.3Q50.4 69.5 53.3 67.8Q56.2 66.0 56.2 63.3Q56.2 60.5 50.6 58.4Q44.9 56.2 42.2 53.5Q39.5 50.8 37.5 46.7Q35.5 42.6 35.7 39.6Q35.9 36.7 37.5 34.8Q39.1 32.8 43.9 31.2Q48.8 29.7 44.9 28.5ZM17.8 29.3Q17.6 26.6 15.4 26.6Q13.3 26.6 11.1 27.3Q9.0 28.1 4.5 31.2Q0.0 34.4 1.0 39.3Q2.0 44.1 3.1 46.3Q4.3 48.4 5.7 49.4Q7.0 50.4 10.0 48.6Q12.9 46.9 15.4 46.3Q18.0 45.7 18.9 41.4Q19.9 37.1 18.9 34.6Q18.0 32.0 17.8 29.3ZM61.3 27.0Q57.8 26.2 56.2 27.0Q54.7 27.7 54.5 28.9Q54.3 30.1 56.8 33.2Q59.4 36.3 59.8 39.1Q60.2 41.8 57.4 45.7Q54.7 49.6 52.3 50.6Q50.0 51.6 52.3 53.3Q54.7 55.1 57.6 55.3Q60.5 55.5 62.9 54.3Q65.2 53.1 66.8 51.4Q68.4 49.6 69.3 47.1Q70.3 44.5 70.3 41.2Q70.3 37.9 69.1 34.6Q68.0 31.2 66.4 29.5Q64.8 27.7 61.3 27.0ZM77.9 21.3Q75.0 21.1 74.2 21.3Q73.4 21.5 73.0 24.8Q72.7 28.1 74.6 32.0Q76.6 35.9 76.6 40.6Q76.6 45.3 75.0 49.6Q73.4 53.9 70.7 56.4Q68.0 59.0 72.3 60.4Q76.6 61.7 80.3 61.7Q84.0 61.7 86.3 60.9Q88.7 60.2 91.8 57.4Q94.9 54.7 97.3 48.4Q99.6 42.2 96.5 36.3Q93.4 30.5 90.8 27.7Q88.3 25.0 84.6 23.2Q80.9 21.5 77.9 21.3ZM68.8 22.9Q68.8 19.5 66.8 16.2Q64.8 12.9 61.7 10.4Q58.6 7.8 54.3 6.2Q50.0 4.7 46.1 4.7Q42.2 4.7 38.3 6.4Q34.4 8.2 30.9 11.7Q27.3 15.2 25.6 18.8Q23.8 22.3 23.6 26.2Q23.4 30.1 24.2 31.4Q25.0 32.8 30.5 28.5Q35.9 24.2 46.1 22.7Q56.2 21.1 60.0 21.7Q63.7 22.3 66.2 24.2Q68.8 26.2 68.8 22.9Z"/></svg> Save';

  let record = null;
  try {
    const res = await fetch(API.endpoints.characterById(editingCharId), {
      headers: CREATOR_DB_CONFIG.headers,
      credentials: 'include'
    });
    if (res.ok) {
      const data = await res.json();
      record = data.character || data.data || data;
    }
  } catch (err) {
    console.info('Edit character DB fetch skipped:', err);
  }

  if (!record) {
    try {
      const cached = JSON.parse(sessionStorage.getItem(('rosethorn_active_bot:' + window.RT.owner())) || 'null');
      if (cached && cached.id === editingCharId) record = cached;
    } catch (_) {}
  }

  if (!record){showToast('Unable to load this character. Reload to retry.',true);return false;}
  document.getElementById('createCharBtn').disabled=false;
  existingRecordStatus = record.status || (record.isPublic === false ? 'private' : 'published');
  existingRecordIsPublic = Boolean(record.isPublic ?? record.settings?.isPublic ?? (existingRecordStatus === 'published'));
  state.name = record.name || '';
  state.chatName = record.chatName || '';
  loadedAvatar=state.avatarDataUrl = record.avatarUrl || record.avatar_url || '';
  state.bioHtml = RT.bioSource(record.bioHtml || record.customBio || '');
  state.tags = Array.isArray(record.tags) ? [...record.tags] : [];
  state.rating = record.ratingType || record.rating || 'Limitless';
  state.cardBgHex = (record.cardColor || record.card_color || DEFAULT_CARD_BG).toUpperCase();
  state.tagBioOverride=record.editorLayout?.tagBioOverride??(state.cardBgHex!==DEFAULT_CARD_BG);
  state.tagBioBase=record.editorLayout?.tagBioBase||'';
  if (record.soundtrack && record.soundtrack.url) {
    state.musicPlatform = record.soundtrack.platform || 'spotify';
    state.musicUrl = record.soundtrack.url;
    state.musicVolume = record.soundtrack.volume ?? 70;
  }
  if (record.definition) {
    state.personality = record.definition.personality || '';
    state.scenario = record.definition.scenario || '';
    state.firstMessages = Array.isArray(record.definition.greetings) && record.definition.greetings.length
      ? [...record.definition.greetings]
      : [''];
    state.exampleDialogs = record.definition.examples || '';
  }

  // Restore author's saved Personality & editor box heights from DB or localStorage
  applySavedLayoutToState(loadEditorLayout(editingCharId));
  if (record.editorLayout) {
    applySavedLayoutToState(record.editorLayout);
  }

  return true;
}

document.getElementById('createCharBtn').addEventListener('click', async () => {
  if(!draftReady||draftSaved)return;
  if (!state.name.trim()) {
    charNameInput.focus();
    showToast('Please enter a Character Name', true);
    return;
  }
  if(!chatNameInput.value.trim()){
    chatNameInput.focus();showToast('Enter a Chat Name',true);return;
  }
  state.chatName=chatNameInput.value.trim();
  const safeBioHtml=RT.cleanBio(bioMode==='html'?bioHtmlEditor.value:bioVisualEditor.innerHTML);
  if (!state.personality.trim()) {
    personalityInput.focus();
    showToast('Please describe your character’s Personality', true);
    return;
  }
  if (!state.firstMessages[0] || !state.firstMessages[0].trim()) {
    state.activeMsgIndex = 0;
    renderMessageTabs();
    firstMessageInput.focus();
    showToast('Please write at least one Initial Message', true);
    return;
  }

  if(tagInput.value.trim()){
    const raw=tagInput.value.trim(),tag=findCoreTag(raw)?.name||findExistingSiteTag(raw)?.name||sanitizeTagName(raw);
    if(!state.tags.some(t=>equivalentTag(t)===equivalentTag(tag))){
      const before=state.tags.length;addTag(raw);
      if(before===state.tags.length)return;
    }
    tagInput.value='';
  }
  if(parseMusicEmbed(state.musicUrl)&&!state.tags.some(t=>/^#?music(ofthorns)?$/i.test(t))){
    if(state.tags.length>=MAX_TAGS)return showToast('Remove a tag to make room for MusicOfThorns.',true);
    state.tags.push('MusicOfThorns');renderTags();
  }
  // Persist current Personality & editor box heights before saving/updating
  const editorLayout = {...getEditorLayoutPayload(),tagBioOverride:!!state.tagBioOverride,tagBioBase:state.tagBioBase||''};
  saveEditorLayout();

  const totalTokensEst =
    estimateTokens(state.personality) +
    estimateTokens(state.scenario) +
    estimateTokens(state.firstMessages.find(m => m.trim()) || '') +
    estimateTokens(state.exampleDialogs);

  const isEdit = Boolean(editingCharId);
  const payload = {
    name: state.name.trim(),
    chatName: state.chatName.trim(),
    avatarUrl: state.avatarDataUrl,
    bioHtml: safeBioHtml,
    tags: getOrderedTags(),
    ratingType: state.rating,
    cardColor: state.cardBgHex,
    totalTokens: totalTokensEst,
    status: isEdit ? existingRecordStatus : 'private',
    isPublic: isEdit ? existingRecordIsPublic : false,
    editorLayout,
    soundtrack: state.musicUrl.trim() ? {
      platform: state.musicPlatform,
      url: state.musicUrl.trim(),
      volume: state.musicVolume
    } : null,
    scriptChanges:scriptChanges(),
    importedLorebooks:state.importedLorebooks||[],
    definition: {
      personality: state.personality,
      scenario: state.scenario,
      greetings: state.firstMessages.filter(m => m.trim()),
      examples: state.exampleDialogs
    }
  };

  const btn = document.getElementById('createCharBtn');
  if(isEdit&&loadedAvatar!==undefined&&state.avatarDataUrl===loadedAvatar)delete payload.avatarUrl;
  const endpoint = isEdit ? API.endpoints.characterById(editingCharId) : CREATOR_DB_CONFIG.charactersUrl;
  const method = isEdit ? 'PATCH' : 'POST';

  btn.disabled = true;
  btn.textContent = 'Saving...';
  try {
    const res = await fetch(endpoint, {
      method,
      headers: CREATOR_DB_CONFIG.headers,
      credentials: 'include',
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const saved = await res.json();
    const savedId = saved.id || saved.character?.id || editingCharId;
    saveEditorLayout(savedId);
    draftSaved=true;
    await draftStore.clear();
    showToast(isEdit ? `"${payload.name}" saved!` : `"${payload.name}" saved to Private!`);
    window.location.href='character.html?id='+encodeURIComponent(savedId);
  } catch (err) {
    saveDraft();
    showToast('Could not save your character. Your changes are still in the editor. Please retry.',true);
  } finally {
    btn.disabled = false;
    btn.innerHTML = isEdit ? '<svg class="rt-rose-bud" viewBox="0 0 100 100" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M93.6 70.3Q93.8 64.1 92.4 63.7Q91.0 63.3 87.9 64.8Q84.8 66.4 80.7 66.6Q76.6 66.8 70.7 65.2Q64.8 63.7 63.1 67.4Q61.3 71.1 63.7 73.4Q66.0 75.8 66.6 80.1Q67.2 84.4 64.8 89.1Q62.5 93.8 67.6 94.3Q72.7 94.9 80.9 92.0Q89.1 89.1 91.2 82.8Q93.4 76.6 93.6 70.3ZM16.6 50.4Q12.1 52.7 10.0 56.8Q7.8 60.9 7.6 64.8Q7.4 68.8 10.2 80.1Q12.9 91.4 29.5 93.4Q46.1 95.3 52.1 92.4Q58.2 89.5 60.0 85.7Q61.7 82.0 61.5 78.1Q61.3 74.2 53.5 74.6Q45.7 75.0 42.0 74.0Q38.3 73.0 32.6 68.8Q27.0 64.5 24.0 56.2Q21.1 48.0 16.6 50.4ZM45.7 35.4Q45.3 34.8 43.8 35.7Q42.2 36.7 41.6 38.3Q41.0 39.8 41.2 41.2Q41.4 42.6 42.6 44.3Q43.8 46.1 45.1 46.7Q46.5 47.3 47.7 47.3Q48.8 47.3 51.0 45.9Q53.1 44.5 53.7 43.4Q54.3 42.2 54.3 40.4Q54.3 38.7 53.3 37.3Q52.3 35.9 51.6 35.9Q50.8 35.9 51.2 37.7Q51.6 39.5 51.4 40.2Q51.2 41.0 50.6 41.4Q50.0 41.8 48.4 41.8Q46.9 41.8 45.9 40.8Q44.9 39.8 45.5 37.9Q46.1 35.9 45.7 35.4ZM44.9 28.5Q41.0 27.3 37.3 28.9Q33.6 30.5 30.9 33.4Q28.1 36.3 27.1 39.1Q26.2 41.8 26.4 46.7Q26.6 51.6 30.7 58.4Q34.8 65.2 38.5 67.2Q42.2 69.1 46.3 69.3Q50.4 69.5 53.3 67.8Q56.2 66.0 56.2 63.3Q56.2 60.5 50.6 58.4Q44.9 56.2 42.2 53.5Q39.5 50.8 37.5 46.7Q35.5 42.6 35.7 39.6Q35.9 36.7 37.5 34.8Q39.1 32.8 43.9 31.2Q48.8 29.7 44.9 28.5ZM17.8 29.3Q17.6 26.6 15.4 26.6Q13.3 26.6 11.1 27.3Q9.0 28.1 4.5 31.2Q0.0 34.4 1.0 39.3Q2.0 44.1 3.1 46.3Q4.3 48.4 5.7 49.4Q7.0 50.4 10.0 48.6Q12.9 46.9 15.4 46.3Q18.0 45.7 18.9 41.4Q19.9 37.1 18.9 34.6Q18.0 32.0 17.8 29.3ZM61.3 27.0Q57.8 26.2 56.2 27.0Q54.7 27.7 54.5 28.9Q54.3 30.1 56.8 33.2Q59.4 36.3 59.8 39.1Q60.2 41.8 57.4 45.7Q54.7 49.6 52.3 50.6Q50.0 51.6 52.3 53.3Q54.7 55.1 57.6 55.3Q60.5 55.5 62.9 54.3Q65.2 53.1 66.8 51.4Q68.4 49.6 69.3 47.1Q70.3 44.5 70.3 41.2Q70.3 37.9 69.1 34.6Q68.0 31.2 66.4 29.5Q64.8 27.7 61.3 27.0ZM77.9 21.3Q75.0 21.1 74.2 21.3Q73.4 21.5 73.0 24.8Q72.7 28.1 74.6 32.0Q76.6 35.9 76.6 40.6Q76.6 45.3 75.0 49.6Q73.4 53.9 70.7 56.4Q68.0 59.0 72.3 60.4Q76.6 61.7 80.3 61.7Q84.0 61.7 86.3 60.9Q88.7 60.2 91.8 57.4Q94.9 54.7 97.3 48.4Q99.6 42.2 96.5 36.3Q93.4 30.5 90.8 27.7Q88.3 25.0 84.6 23.2Q80.9 21.5 77.9 21.3ZM68.8 22.9Q68.8 19.5 66.8 16.2Q64.8 12.9 61.7 10.4Q58.6 7.8 54.3 6.2Q50.0 4.7 46.1 4.7Q42.2 4.7 38.3 6.4Q34.4 8.2 30.9 11.7Q27.3 15.2 25.6 18.8Q23.8 22.3 23.6 26.2Q23.4 30.1 24.2 31.4Q25.0 32.8 30.5 28.5Q35.9 24.2 46.1 22.7Q56.2 21.1 60.0 21.7Q63.7 22.3 66.2 24.2Q68.8 26.2 68.8 22.9Z"/></svg> Save' : '<svg class="rt-rose-bud" viewBox="0 0 100 100" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M93.6 70.3Q93.8 64.1 92.4 63.7Q91.0 63.3 87.9 64.8Q84.8 66.4 80.7 66.6Q76.6 66.8 70.7 65.2Q64.8 63.7 63.1 67.4Q61.3 71.1 63.7 73.4Q66.0 75.8 66.6 80.1Q67.2 84.4 64.8 89.1Q62.5 93.8 67.6 94.3Q72.7 94.9 80.9 92.0Q89.1 89.1 91.2 82.8Q93.4 76.6 93.6 70.3ZM16.6 50.4Q12.1 52.7 10.0 56.8Q7.8 60.9 7.6 64.8Q7.4 68.8 10.2 80.1Q12.9 91.4 29.5 93.4Q46.1 95.3 52.1 92.4Q58.2 89.5 60.0 85.7Q61.7 82.0 61.5 78.1Q61.3 74.2 53.5 74.6Q45.7 75.0 42.0 74.0Q38.3 73.0 32.6 68.8Q27.0 64.5 24.0 56.2Q21.1 48.0 16.6 50.4ZM45.7 35.4Q45.3 34.8 43.8 35.7Q42.2 36.7 41.6 38.3Q41.0 39.8 41.2 41.2Q41.4 42.6 42.6 44.3Q43.8 46.1 45.1 46.7Q46.5 47.3 47.7 47.3Q48.8 47.3 51.0 45.9Q53.1 44.5 53.7 43.4Q54.3 42.2 54.3 40.4Q54.3 38.7 53.3 37.3Q52.3 35.9 51.6 35.9Q50.8 35.9 51.2 37.7Q51.6 39.5 51.4 40.2Q51.2 41.0 50.6 41.4Q50.0 41.8 48.4 41.8Q46.9 41.8 45.9 40.8Q44.9 39.8 45.5 37.9Q46.1 35.9 45.7 35.4ZM44.9 28.5Q41.0 27.3 37.3 28.9Q33.6 30.5 30.9 33.4Q28.1 36.3 27.1 39.1Q26.2 41.8 26.4 46.7Q26.6 51.6 30.7 58.4Q34.8 65.2 38.5 67.2Q42.2 69.1 46.3 69.3Q50.4 69.5 53.3 67.8Q56.2 66.0 56.2 63.3Q56.2 60.5 50.6 58.4Q44.9 56.2 42.2 53.5Q39.5 50.8 37.5 46.7Q35.5 42.6 35.7 39.6Q35.9 36.7 37.5 34.8Q39.1 32.8 43.9 31.2Q48.8 29.7 44.9 28.5ZM17.8 29.3Q17.6 26.6 15.4 26.6Q13.3 26.6 11.1 27.3Q9.0 28.1 4.5 31.2Q0.0 34.4 1.0 39.3Q2.0 44.1 3.1 46.3Q4.3 48.4 5.7 49.4Q7.0 50.4 10.0 48.6Q12.9 46.9 15.4 46.3Q18.0 45.7 18.9 41.4Q19.9 37.1 18.9 34.6Q18.0 32.0 17.8 29.3ZM61.3 27.0Q57.8 26.2 56.2 27.0Q54.7 27.7 54.5 28.9Q54.3 30.1 56.8 33.2Q59.4 36.3 59.8 39.1Q60.2 41.8 57.4 45.7Q54.7 49.6 52.3 50.6Q50.0 51.6 52.3 53.3Q54.7 55.1 57.6 55.3Q60.5 55.5 62.9 54.3Q65.2 53.1 66.8 51.4Q68.4 49.6 69.3 47.1Q70.3 44.5 70.3 41.2Q70.3 37.9 69.1 34.6Q68.0 31.2 66.4 29.5Q64.8 27.7 61.3 27.0ZM77.9 21.3Q75.0 21.1 74.2 21.3Q73.4 21.5 73.0 24.8Q72.7 28.1 74.6 32.0Q76.6 35.9 76.6 40.6Q76.6 45.3 75.0 49.6Q73.4 53.9 70.7 56.4Q68.0 59.0 72.3 60.4Q76.6 61.7 80.3 61.7Q84.0 61.7 86.3 60.9Q88.7 60.2 91.8 57.4Q94.9 54.7 97.3 48.4Q99.6 42.2 96.5 36.3Q93.4 30.5 90.8 27.7Q88.3 25.0 84.6 23.2Q80.9 21.5 77.9 21.3ZM68.8 22.9Q68.8 19.5 66.8 16.2Q64.8 12.9 61.7 10.4Q58.6 7.8 54.3 6.2Q50.0 4.7 46.1 4.7Q42.2 4.7 38.3 6.4Q34.4 8.2 30.9 11.7Q27.3 15.2 25.6 18.8Q23.8 22.3 23.6 26.2Q23.4 30.1 24.2 31.4Q25.0 32.8 30.5 28.5Q35.9 24.2 46.1 22.7Q56.2 21.1 60.0 21.7Q63.7 22.3 66.2 24.2Q68.8 26.2 68.8 22.9Z"/></svg> Save';
  }
});

// =========================================================================
// NAVIGATION, SEARCH SHORTCUT & MOBILE MENU
// =========================================================================
document.querySelectorAll('[data-scroll-to]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-scroll-to]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const target = document.getElementById(btn.dataset.scrollTo);
    if (target) target.scrollIntoView({ behavior: 'smooth' });
  });
});

document.querySelectorAll('[data-toast]').forEach(el => {
  el.addEventListener('click', e => {
    if (el.tagName === 'A') e.preventDefault();
    showToast(el.dataset.toast);
  });
});

document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    document.getElementById('headerSearch').focus();
  }
});



// =========================================================================
// INITIALIZE UI
// =========================================================================
const bookList=document.getElementById('bookList'),bookSearch=document.getElementById('bookSearch'),bookRetry=document.getElementById('bookRetry');
let libraryRows=null;
function scriptChanges(){
  const changes={add:[],remove:[]};
  for(const [id,on] of Object.entries(state.scriptEdits||{}))changes[on?'add':'remove'].push(id);
  return changes;
}
const bookMenu=document.getElementById('bookMenu'),bookToggle=document.getElementById('bookToggle'),linkedBooks=document.getElementById('linkedBooks');
const isLinked=row=>state.scriptEdits?.[row.id]??row.linked;
function changeLink(row,on){
  state.scriptEdits??={};
  if(on===row.linked)delete state.scriptEdits[row.id];else state.scriptEdits[row.id]=on;
  saveDraft();drawSelectedBooks();
}
function drawSelectedBooks(){
  linkedBooks.replaceChildren();
  for(const row of libraryRows.filter(isLinked)){
    const chip=document.createElement('button');
    chip.type='button';chip.textContent=row.name||'Untitled';
    chip.title='Unlink '+chip.textContent;chip.setAttribute('aria-label',chip.title);
    chip.onclick=()=>{changeLink(row,false);drawLibrary()};
    linkedBooks.append(chip);
  }
  document.getElementById('bookCount').textContent=linkedBooks.childElementCount+' linked';
}
function positionLibrary(){
  if(bookMenu.hidden)return;
  const r=bookSearch.getBoundingClientRect(),below=innerHeight-r.bottom,above=r.top;
  const up=below<215&&above>below;
  Object.assign(bookMenu.style,{left:r.left+'px',width:r.width+'px',top:up?'auto':r.bottom+5+'px',
    bottom:up?innerHeight-r.top+5+'px':'auto',maxHeight:Math.max(0,Math.min(210,(up?above:below)-14))+'px'});
}
function toggleLibrary(open){
  if(open===!bookMenu.hidden)return;
  if(open){
    bookMenu.hidden=false;bookMenu.showPopover?.();positionLibrary();drawLibrary();
  }else{
    bookMenu.hidePopover?.();bookMenu.hidden=true;bookSearch.value='';
  }
  for(const el of [bookSearch,bookToggle])el.setAttribute('aria-expanded',String(open));
}
bookSearch.onclick=()=>toggleLibrary(true);
bookToggle.onclick=()=>{toggleLibrary(bookMenu.hidden);bookSearch.focus()};
const bookPanel=document.getElementById('bookPanel');
for(const event of ['pointerdown','focusin'])document.addEventListener(event,e=>{
  if(!bookPanel.contains(e.target))toggleLibrary(false);
},true);
bookPanel.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!bookMenu.hidden){
    e.preventDefault();e.stopPropagation();toggleLibrary(false);bookSearch.focus();
  }else if(e.target===bookSearch&&['ArrowDown','Enter'].includes(e.key)){
    e.preventDefault();toggleLibrary(true);
    const first=bookList.querySelector('input');
    if(e.key==='Enter')first?.click();else first?.focus();
  }
});
window.addEventListener('resize',positionLibrary);
window.addEventListener('scroll',positionLibrary,true);
function drawLibrary(){
  if(!libraryRows)return;
  const query=bookSearch.value.trim().toLowerCase();
  bookList.replaceChildren();
  drawSelectedBooks();
  if(bookMenu.hidden)return;
  for(const row of libraryRows){
    const checked=isLinked(row);
    const type=row.script_type==='advanced'?'Script':'Lorebook';
    if(!(row.name+' '+type).toLowerCase().includes(query))continue;
    const label=document.createElement('label'),box=document.createElement('input'),badge=document.createElement('small');
    box.type='checkbox';box.checked=checked;badge.textContent=type;
    box.onchange=()=>changeLink(row,box.checked);
    label.append(box,document.createTextNode(row.name||'Untitled'),badge);bookList.append(label);
  }
  if(!bookList.childElementCount)bookList.textContent=libraryRows.length?'No matches':'Your library is empty.';
}
async function loadLibrary(){
  bookRetry.hidden=true;bookList.textContent='Loading…';
  try{libraryRows=await RT.creatorLibrary(editingCharId);drawLibrary()}
  catch{bookList.textContent='Could not load your library.';bookRetry.hidden=false}
}
bookSearch.oninput=()=>{if(bookMenu.hidden)toggleLibrary(true);else drawLibrary();bookMenu.scrollTop=0};bookRetry.onclick=loadLibrary;
function hydrateUI() {
  drawLibrary();
  isRestoring = true;

  charNameInput.value = state.name;
  chatNameInput.value = state.chatName;
  state.bioHtml=RT.bioSource(state.bioHtml);
  bioVisualEditor.innerHTML = RT.cleanBio(state.bioHtml);
  bioHtmlEditor.value = state.bioHtml;
  musicUrlInput.value = state.musicUrl;
  personalityInput.value = state.personality;
  scenarioInput.value = state.scenario;
  exampleDialogsInput.value = state.exampleDialogs;

  if (state.bioHeight) {
    bioSplit.style.height = `${state.bioHeight}px`;
  }
  applyBioCollapseState(false);

  document.querySelectorAll('textarea[data-persist-height]').forEach(el => {
    const key = el.dataset.persistHeight;
    if (state.textareaHeights && state.textareaHeights[key]) {
      el.style.height = `${state.textareaHeights[key]}px`;
    }
  });

  document.querySelectorAll('.rating-card').forEach(c => {
    const isMatch = c.dataset.rating === state.rating;
    c.classList.toggle('active', isMatch);
    c.querySelector('input').checked = isMatch;
  });
  previewRatingBadge.textContent = state.rating;

  setActiveMusicPlatform(state.musicPlatform || 'spotify');
  renderAvatar();
  syncNamePreview();
  syncBioPreview();
  applyVolumeUI(state.musicVolume ?? 70, false);
  renderMusicPreview(false);
  renderTags();
  renderMessageTabs();
  drawColorWheel();
  applyCardColor(false, state.cardBgHex);
  updateTokenCounts();

  isRestoring = false;
  syncTagBioColor();
}

loadFavoriteColorsLocal();
loadSiteTagsLocal();
(async()=>{
  const btn=document.getElementById('createCharBtn');
  btn.disabled=true;
  const form=document.querySelector('.editor-main');
  if(form)form.inert=true;
  try{
    if(editingCharId&&!await loadExistingCharacterForEdit())return;
    await loadDraft();
    try{tagBioRules=await RT.characterTagStyles();}catch{} 
    hydrateUI();
    loadLibrary();
    draftReady=true;
    btn.disabled=false;
  }finally{if(form)form.inert=false;}
})();
loadFavoriteColorsFromDB();
loadSiteTagsFromDB().then(()=>{renderTags();if(tagsControlWrap.classList.contains('is-open'))renderTagsDropdown();});
loadSavedCustomTags();
loadCurrentUserFromDB();


const bioFullButton=document.getElementById('expandBioEditor');
function expandEditor(active){
  document.body.classList.toggle('editing-bio',active);
  bioFullButton.textContent=active?'Exit fullscreen':'⛶ Fullscreen';
  bioFullButton.setAttribute('aria-pressed',String(active));
  if(active)(bioMode==='html'?bioHtmlEditor:bioVisualEditor).focus({preventScroll:true});
}
bioFullButton.onclick=()=>expandEditor(!document.body.classList.contains('editing-bio'));
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&document.body.classList.contains('editing-bio')&&!document.querySelector('dialog[open],.rt-picker,.rt-csel-menu.open'))expandEditor(false);
});
const mobileSplit=matchMedia('(max-width:700px)');
function splitOrientation(){
  divider.setAttribute('aria-orientation',mobileSplit.matches?'horizontal':'vertical');
  divider.setAttribute('aria-label',mobileSplit.matches?'Editor height':'Editor width');
}
mobileSplit.onchange=splitOrientation;splitOrientation();
const heightGrip=document.createElement('button');
heightGrip.type='button';heightGrip.id='bioHeightGrip';
heightGrip.setAttribute('aria-label','Resize bio workspace');bioSplit.after(heightGrip);
let gripStart;
heightGrip.onpointerdown=e=>{
  heightGrip.setPointerCapture(e.pointerId);gripStart=bioSplit.offsetHeight-e.clientY;
};
heightGrip.onpointermove=e=>{
  if(heightGrip.hasPointerCapture(e.pointerId))bioSplit.style.height=Math.max(260,gripStart+e.clientY)+'px';
};
heightGrip.onkeydown=e=>{
  if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();bioSplit.style.height=Math.max(260,bioSplit.offsetHeight+(e.key==='ArrowDown'?35:-35))+'px'}
};

