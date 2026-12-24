const STORAGE_KEY = 'rosethorn-shop-state-v1';

const SHOP_CATEGORIES = [
  { id: 'avatars', label: 'Avatar Decorations' },
  { id: 'cards', label: 'Profile Card Frames' },
  { id: 'effects', label: 'Profile Effects' },
  { id: 'nameplates', label: 'Nameplates' },
  { id: 'bundles', label: 'Bundles' }
];

// The published catalog is loaded from Supabase; there is no local product source.
let SHOP_CATALOG = [];
let catalogLoaded = false;
let catalogError = false;
let catalogRequest = 0;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const safeUrl = value => typeof value === 'string' && /^https:\/\/[^\s"'<>]+$/i.test(value) ? value : '';
const safeAvatar = value => safeUrl(value) || (typeof value === 'string' && /^data:image\/(?:jpeg|png|gif|webp);base64,[a-z0-9+/=]+$/i.test(value) ? value : '');
const validItemId = id => typeof id === 'string' && /^[a-z0-9][a-z0-9_-]{0,95}$/.test(id);
function catalogProduct(row) {
  return {...row,image_url:safeUrl(row.image_url),asset_url:safeUrl(row.asset_url),avatar_square_url:safeUrl(row.avatar_square_url),avatar_round_url:safeUrl(row.avatar_round_url),
    variants:[{id:'default',label:'Default',assetUrl:safeUrl(row.asset_url),cssClass:''}]};
}

const DEFAULT_STATE = {
  balance: 2500,
  owned: [],
  wishlist: [],
  equipped: {
    avatars: null,
    cards: null,
    effects: null,
    nameplates: null
  }
};

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    return {
      ...DEFAULT_STATE,
      ...(raw || {}),
      equipped: { ...DEFAULT_STATE.equipped, ...(raw?.equipped || {}) }
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

let state = loadState();
let activeCategory = 'all';
let searchQuery = '';
let sortMode = 'featured';
let modalItem = null;
let modalMode = 'product';
let avatarInventory = new Map();
let equipBusy = false;
let tryOnProfileRequest = 0;
let modalVariantId = null;
let modalContext = 'profile-card';
let toastTimer = null;

const sectionsEl = document.getElementById('shopSections');
const chipsEl = document.getElementById('categoryChips');
const searchEl = document.getElementById('shopSearch');
const sortEl = document.getElementById('shopSort');
const balanceEl = document.getElementById('balanceValue');
const wishlistCountEl = document.getElementById('wishlistCount');
const previewDialog = document.getElementById('previewDialog');
const previewStage = document.getElementById('previewStage');

function saveState() {
  try {
    const { wishlist, ...stored } = state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {}
}

const WISH_STORAGE_PREFIX = 'rosethorn-shop-wishlist-v2:';
const WISH_LEGACY_IMPORT = 'rosethorn-shop-wishlist-legacy-imported';
const heartIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78Z"/></svg>';
const giftIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8H8.5a2.5 2.5 0 1 1 2.4-3.1L12 8Zm0 0h3.5a2.5 2.5 0 1 0-2.4-3.1L12 8Z"/></svg>';
const wishlistDialog = document.getElementById('wishlistDialog');
const wishlistBtn = document.getElementById('wishlistBtn');
const wishlistItems = document.getElementById('wishlistItems');
const wishlistStatus = document.getElementById('wishlistStatus');
const giftDialog = document.getElementById('giftDialog');
const giftSearch = document.getElementById('giftRecipientSearch');
const giftResults = document.getElementById('giftRecipientResults');
const giftStatus = document.getElementById('giftRecipientStatus');
const giftSelected = document.getElementById('giftRecipientSelected');
const knownItem = id => typeof id === 'string' && SHOP_CATALOG.some(item => item.id === id);
const normalizeWishlist = list => Array.isArray(list) ? [...new Set(list.filter(validItemId))] : [];
const legacyWishlist = normalizeWishlist(state.wishlist);
let wishlistOwner = 'guest';
let wishlistPending = new Map();
let wishlistSyncing = false;
let wishlistSyncAgain = false;
let wishlistSyncStatus = '';
let giftItem = null;
let giftRecipient = null;
let giftSearchVersion = 0;
let giftSearchTimer;

function saveWishlistCache() {
  try {
    localStorage.setItem(WISH_STORAGE_PREFIX + wishlistOwner, JSON.stringify({
      items: state.wishlist,
      pending: [...wishlistPending]
    }));
  } catch {}
}

function loadWishlistOwner(owner) {
  wishlistOwner = owner || 'guest';
  wishlistPending = new Map();
  let cache = null;
  let imported = false;
  try {
    cache = JSON.parse(localStorage.getItem(WISH_STORAGE_PREFIX + wishlistOwner) || 'null');
    imported = localStorage.getItem(WISH_LEGACY_IMPORT) === '1';
  } catch {}
  if (cache && Array.isArray(cache.items)) {
    state.wishlist = normalizeWishlist(cache.items);
    if (wishlistOwner !== 'guest' && Array.isArray(cache.pending)) {
      for (const pair of cache.pending) {
        if (Array.isArray(pair) && validItemId(pair[0]) && typeof pair[1] === 'boolean') wishlistPending.set(pair[0], pair[1]);
      }
    }
  } else {
    state.wishlist = imported ? [] : [...legacyWishlist];
    if (wishlistOwner !== 'guest' && state.wishlist.length) {
      for (const id of state.wishlist) wishlistPending.set(id, true);
      try { localStorage.setItem(WISH_LEGACY_IMPORT, '1'); } catch {}
    }
  }
  wishlistSyncStatus = wishlistOwner === 'guest' ? 'Saved on this device. Sign in to sync your wishlist.' : '';
  saveWishlistCache();
}

function setWishlist(itemId, saved) {
  if (!knownItem(itemId)) return;
  const before = state.wishlist.includes(itemId);
  if (before === saved) return;
  state.wishlist = saved ? [...state.wishlist, itemId] : state.wishlist.filter(id => id !== itemId);
  if (wishlistOwner !== 'guest') wishlistPending.set(itemId, saved);
  saveWishlistCache();
  renderSections();
  renderWishlistDialog();
  syncModalActionButtons();
  showToast(saved ? 'Added to wishlist.' : 'Removed from wishlist.');
  syncWishlist();
}

async function syncWishlist() {
  if (wishlistSyncing) { wishlistSyncAgain = true; return; }
  wishlistSyncing = true;
  try {
    if (!window.RT) throw new Error('Shop API unavailable');
    await RT.ready;
    const owner = RT.owner();
    if (owner !== wishlistOwner) loadWishlistOwner(owner);
    if (owner === 'guest') {
      wishlistSyncStatus = 'Saved on this device. Sign in to sync your wishlist.';
      renderSections();
      renderWishlistDialog();
      return;
    }
    wishlistSyncStatus = 'Syncing wishlist…';
    renderWishlistDialog();
    for (const [id, desired] of [...wishlistPending]) {
      await RT.setShopWishlist(id, desired);
      if (wishlistPending.get(id) === desired) wishlistPending.delete(id);
      saveWishlistCache();
    }
    const remote = new Set(normalizeWishlist(await RT.shopWishlist()));
    // A concurrent click during a network request must not be overwritten by the response.
    for (const [id, desired] of wishlistPending) desired ? remote.add(id) : remote.delete(id);
    state.wishlist = [...remote];
    wishlistSyncStatus = wishlistPending.size ? 'Syncing wishlist…' : 'Saved to your account.';
    saveWishlistCache();
    renderSections();
    renderWishlistDialog();
    syncModalActionButtons();
  } catch {
    wishlistSyncStatus = 'Saved on this device. Account sync is temporarily unavailable.';
    renderWishlistDialog();
  } finally {
    wishlistSyncing = false;
    const again = wishlistSyncAgain;
    wishlistSyncAgain = false;
    if (again) syncWishlist();
  }
}

function renderWishlistDialog() {
  wishlistStatus.textContent = wishlistSyncStatus;
  wishlistItems.replaceChildren();
  const saved = state.wishlist.map(id => SHOP_CATALOG.find(item => item.id === id)).filter(Boolean);
  if (!saved.length) {
    const empty = document.createElement('p');
    empty.className = 'rt-wishlist-empty';
    empty.textContent = 'Your wishlist is empty. Tap the heart on a cosmetic to save it.';
    wishlistItems.append(empty);
    return;
  }
  for (const item of saved) {
    const row = document.createElement('article');
    row.className = 'rt-wishlist-row';
    const preview = document.createElement('div');
    preview.className = 'rt-wishlist-thumbnail';
    setProductThumbnail(preview, item);
    const details = document.createElement('div');
    details.className = 'rt-wishlist-details';
    const name = document.createElement('strong');
    name.textContent = item.name;
    const price = document.createElement('span');
    price.textContent = item.price + ' Thorns';
    details.append(name, price);
    const inspect = document.createElement('button');
    inspect.type = 'button';
    inspect.className = 'rt-btn rt-btn-primary';
    inspect.textContent = 'Preview';
    inspect.addEventListener('click', () => { wishlistDialog.close(); openPreview(item.id); });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'rt-card-heart rt-wishlist-remove is-saved';
    remove.setAttribute('aria-pressed', 'true');
    remove.setAttribute('aria-label', 'Remove ' + item.name + ' from wishlist');
    remove.title = 'Remove from wishlist';
    remove.innerHTML = heartIcon;
    remove.addEventListener('click', () => setWishlist(item.id, false));
    row.append(preview, details, inspect, remove);
    wishlistItems.append(row);
  }
}

function openGift(itemId) {
  giftItem = SHOP_CATALOG.find(item => item.id === itemId) || null;
  if (!giftItem) return;
  giftRecipient = null;
  giftSearchVersion++;
  clearTimeout(giftSearchTimer);
  document.getElementById('giftItemName').textContent = giftItem.name;
  document.getElementById('giftPrice').textContent = String(giftItem.price);
  giftSearch.value = '';
  giftResults.replaceChildren();
  giftSelected.textContent = '';
  giftSelected.hidden = true;
  giftStatus.textContent = 'Enter a username to find a recipient.';
  if (!giftDialog.open) giftDialog.showModal();
  giftSearch.focus();
}

function giftUserIdentity(match) {
  const avatar = document.createElement('span');
  avatar.className = 'rt-gift-avatar';
  avatar.textContent = (match.label || match.handle || 'U').trim().slice(0, 1).toUpperCase();
  const url = safeAvatar(match.avatarUrl);
  if (url) {
    const img = document.createElement('img');
    img.src = url;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => img.remove(), {once:true});
    avatar.append(img);
  }
  const info = document.createElement('span');
  info.className = 'rt-gift-user-info';
  const name = document.createElement('strong');
  name.textContent = match.label || match.handle || 'User';
  const handle = document.createElement('span');
  handle.textContent = '@' + (match.handle || '').replace(/^@/, '');
  info.append(name, handle);
  return [avatar, info];
}
async function findGiftRecipients(term, version) {
  try {
    const matches = await RT.shopRecipients(term);
    if (version !== giftSearchVersion || !giftDialog.open) return;
    giftResults.replaceChildren();
    giftStatus.textContent = matches.length ? 'Select a recipient.' : 'No users found.';
    for (const match of matches) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'rt-gift-user';
      row.append(...giftUserIdentity(match));
      row.addEventListener('click', () => {
        giftRecipient = match;
        giftSelected.replaceChildren(...giftUserIdentity(match));
        giftSelected.hidden = false;
        giftResults.replaceChildren();
        giftStatus.textContent = 'Recipient selected.';
      });
      giftResults.append(row);
    }
  } catch {
    if (version === giftSearchVersion && giftDialog.open) {
      giftResults.replaceChildren();
      giftStatus.textContent = 'Search unavailable. Try again.';
    }
  }
}

function showToast(message) {
  const toast = document.getElementById('shopToast');
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2400);
}

function renderHeaderMeta() {
  balanceEl.textContent = String(state.balance);
  wishlistCountEl.textContent = String(state.wishlist.filter(knownItem).length);
}

function renderChips() {
  const allChip = `<button type="button" class="rt-chip ${activeCategory === 'all' ? 'is-active' : ''}" data-cat="all">All</button>`;
  const catChips = SHOP_CATEGORIES.map(c =>
    `<button type="button" class="rt-chip ${activeCategory === c.id ? 'is-active' : ''}" data-cat="${c.id}">${c.label}</button>`
  ).join('');
  chipsEl.innerHTML = allChip + catChips;
}

function getFilteredItems() {
  const q = searchQuery.trim().toLowerCase();
  let list = SHOP_CATALOG.filter(item => {
    if (activeCategory !== 'all' && item.category !== activeCategory) return false;
    if (q) {
      const hay = `${item.name} ${item.description} ${item.category}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (sortMode === 'featured') list = [...list].sort((a,b) => Number(b.featured)-Number(a.featured));
  else if (sortMode === 'price-asc') list = [...list].sort((a, b) => a.price - b.price);
  else if (sortMode === 'price-desc') list = [...list].sort((a, b) => b.price - a.price);
  else if (sortMode === 'name') list = [...list].sort((a, b) => a.name.localeCompare(b.name));

  return list;
}

function renderCard(item) {
  const wished = state.wishlist.includes(item.id);
  return `
    <article class="rt-card rt-shop-product" data-id="${item.id}">
      <button type="button" class="rt-product-open" data-preview="${item.id}" aria-haspopup="dialog" aria-label="Preview ${escapeHtml(item.name)}"></button>
      <div class="rt-card-preview" data-slot="card-preview-${item.id}">
        ${item.image_url || item.asset_url || item.avatar_square_url || item.avatar_round_url ? `<img class="rt-card-image" src="${escapeHtml(item.image_url || item.asset_url || item.avatar_square_url || item.avatar_round_url)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="rt-eyebrow">${escapeHtml(SHOP_CATEGORIES.find(c=>c.id===item.category)?.label || item.category)}</span>`}
      </div>
      <div class="rt-card-body">
        <h3 class="rt-card-title">${escapeHtml(item.name)}</h3>
        <div class="rt-product-bottom">
          <span class="rt-card-price">${item.price} Thorns</span>
          <div class="rt-card-actions">
            <button type="button" class="rt-card-heart ${wished ? 'is-saved' : ''}" data-wish="${item.id}" aria-pressed="${wished}" aria-label="${wished ? 'Remove from wishlist' : 'Add to wishlist'}" title="${wished ? 'Remove from wishlist' : 'Add to wishlist'}">${heartIcon}</button>
            <button type="button" class="rt-btn rt-btn-ghost rt-card-gift" data-gift="${item.id}" aria-label="Gift ${escapeHtml(item.name)}" title="Send a gift">${giftIcon}</button>
          </div>
        </div>
      </div>
    </article>
  `;
}

// A single, lazy-loaded identity is reused by all desktop hover previews.
// No mock cosmetic is invented when a catalog item has no uploaded overlay.
let hoverProfile = null;
let hoverProfileLoaded = false;
let hoverProfilePending = null;
let activeHover = null;
const canHover = window.matchMedia('(hover: hover) and (pointer: fine)');

function fillHoverIdentity(preview,profile) {
  const name=profile?.displayName || 'Guest';
  const handle=profile?.username ? '@'+profile.username : '';
  const nameNode=preview.querySelector('[data-hover-name]');
  const handleNode=preview.querySelector('[data-hover-handle]');
  if(nameNode)nameNode.textContent=name;
  if(handleNode)handleNode.textContent=handle;
  for(const avatar of preview.querySelectorAll('[data-hover-avatar]')){
    avatar.replaceChildren((name.trim().slice(0,1)||'G').toUpperCase());
    if(safeAvatar(profile?.avatarUrl)) {
      const img=document.createElement('img');img.src=profile.avatarUrl;img.alt='';img.referrerPolicy='no-referrer';
      img.addEventListener('error',()=>img.remove(),{once:true});avatar.append(img);
    }
  }
  const stats=preview.querySelector('.rt-hover-stats');
  if(stats){
    stats.hidden=!profile?.stats;
    for(const node of stats.querySelectorAll('[data-hover-stat]')) {
      const n=profile?.stats?.[node.dataset.hoverStat];
      node.textContent=typeof n==='number'?n.toLocaleString('en-US'):'—';
    }
  }
}
function hoverMarkup(category) {
  const avatar='<div class="rt-hover-avatar" data-hover-avatar data-hover-cosmetic="avatars"></div>';
  const identity='<div class="rt-hover-identity" data-hover-cosmetic="nameplates"><strong data-hover-name></strong><span data-hover-handle></span></div>';
  const person='<div class="rt-hover-person">'+avatar+identity+'</div>';
  const stats='<div class="rt-hover-stats" hidden><div><strong data-hover-stat="followers"></strong><span>Followers</span></div><div><strong data-hover-stat="characters"></strong><span>Characters</span></div><div><strong data-hover-stat="chats"></strong><span>Chats</span></div></div>';
  const effect='<div class="rt-hover-effect" data-hover-cosmetic="effects"></div>';
  if(category==='avatars')return '<div class="rt-hover-avatar-pair"><div><div class="rt-hover-avatar rt-hover-avatar-square" data-hover-avatar data-hover-cosmetic="avatars" data-avatar-shape="square"></div><span>Square</span></div><div><div class="rt-hover-avatar" data-hover-avatar data-hover-cosmetic="avatars" data-avatar-shape="round"></div><span>Round</span></div></div>';
  if(category==='nameplates')return '<div class="rt-hover-nameplate-only">'+identity+'</div>';
  if(category==='effects')return '<div class="rt-hover-effect-only" data-hover-cosmetic="effects"><span class="rt-eyebrow">Profile Effects</span></div>';
  if(category==='cards')return '<div class="rt-hover-profile rt-hover-frame-only" data-hover-cosmetic="cards">'+person+'</div>';
  return '<div class="rt-hover-profile" data-hover-cosmetic="cards">'+person+stats+effect+'</div>';
}
function fetchHoverProfile() {
  if(hoverProfileLoaded)return Promise.resolve(hoverProfile);
  if(!hoverProfilePending)hoverProfilePending=RT.shopTryOnProfile()
    .then(profile=>{hoverProfile=profile;hoverProfileLoaded=true;return profile;})
    .catch(()=>null).finally(()=>{hoverProfilePending=null;});
  return hoverProfilePending;
}
function clearHoverPreview() {
  if(activeHover)activeHover.remove();
  activeHover=null;
}
function openHoverPreview(card) {
  if(!canHover.matches)return;
  if(activeHover?.parentElement?.closest('.rt-shop-product')===card)return;
  clearHoverPreview();
  const item=SHOP_CATALOG.find(row=>row.id===card.dataset.id);
  const target=card.querySelector('.rt-card-preview');
  if(!item||!target)return;
  const preview=document.createElement('div');
  preview.className='rt-hover-preview';
  preview.setAttribute('aria-hidden','true');
  preview.dataset.category=item.category;
  preview.innerHTML=hoverMarkup(item.category);
  const overlay=safeUrl(item.variants[0]?.assetUrl);
  const cats=item.category==='bundles'?(item.includes||['cards','nameplates']):[item.category];
  for(const node of preview.querySelectorAll('[data-hover-cosmetic]'))if(cats.includes(node.dataset.hoverCosmetic)){
    const asset=item.category==='avatars'?(node.dataset.avatarShape==='square'?item.avatar_square_url:item.avatar_round_url):overlay;
    if(safeUrl(asset)){node.classList.add('has-hover-overlay');node.style.setProperty('--mini-overlay','url('+JSON.stringify(asset)+')');}
  }
  if(item.category==='effects'&&overlay)preview.classList.add('rt-has-effect');
  fillHoverIdentity(preview,hoverProfile);
  target.append(preview);
  activeHover=preview;
  if(item.category!=='effects')fetchHoverProfile().then(profile=>{if(activeHover===preview&&preview.isConnected)fillHoverIdentity(preview,profile);});
}
sectionsEl.addEventListener('pointerover',event=>{
  if(event.pointerType==='touch'||!canHover.matches)return;
  const card=event.target.closest('.rt-shop-product');
  if(card&&!card.contains(event.relatedTarget))openHoverPreview(card);
});
sectionsEl.addEventListener('pointerout',event=>{
  const card=event.target.closest('.rt-shop-product');
  if(card&&!card.contains(event.relatedTarget)&&activeHover?.parentElement?.closest('.rt-shop-product')===card)clearHoverPreview();
});
canHover.addEventListener?.('change',()=>{if(!canHover.matches)clearHoverPreview();});

function renderSections() {
  clearHoverPreview();
  renderHeaderMeta();
  renderChips();

  if (!catalogLoaded) {
    sectionsEl.innerHTML = '<p class="rt-catalog-message" role="status">' + (catalogError ? 'The catalog could not be loaded. Please try again.' : 'Loading cosmetics…') + '</p>';
    return;
  }
  const items = getFilteredItems();
  if (!items.length) {
    sectionsEl.innerHTML = '<div class="rt-card"><div class="rt-card-body"><p class="rt-card-desc">No items match the current filter.</p></div></div>';
    return;
  }

  if (activeCategory === 'all' && !searchQuery) {
    const groups = SHOP_CATEGORIES
      .map(cat => ({ cat, items: items.filter(i => i.category === cat.id) }))
      .filter(g => g.items.length);

    sectionsEl.innerHTML = groups.map(({ cat, items: groupItems }) => `
      <div class="rt-section">
        <div class="rt-section-head">
          <h2>${cat.label}</h2>
        </div>
        <div class="rt-grid">${groupItems.map(renderCard).join('')}</div>
      </div>
    `).join('');
  } else {
    const heading = SHOP_CATEGORIES.find(c => c.id === activeCategory)?.label || 'Catalog';
    sectionsEl.innerHTML = `
      <div class="rt-section">
        <div class="rt-section-head">
          <h2>${heading}</h2>
        </div>
        <div class="rt-grid">${items.map(renderCard).join('')}</div>
      </div>
    `;
  }
}

function applyCosmeticToStage(item, variant) {
  const shapesTab=document.getElementById('avatarShapesTab');
  shapesTab.hidden=item?.category!=='avatars';
  if(shapesTab.hidden&&modalContext==='avatar-shapes')modalContext='profile-card';
  document.querySelectorAll('.rt-stage-tab').forEach(t=>t.classList.toggle('is-active',t.dataset.context===modalContext));
  previewStage.dataset.context = modalContext;
  previewStage.querySelectorAll('[data-view]').forEach(view => {
    view.hidden = view.dataset.view !== modalContext;
  });

  previewStage.querySelectorAll('[data-cosmetic-target]').forEach(el => {
    el.className = el.className
      .split(/\s+/)
      .filter(cls => !cls.startsWith('rt-cosmetic-'))
      .join(' ');
    el.style.removeProperty('--cosmetic-asset');
    el.classList.remove('has-shop-overlay');
  });

  if (!item || !variant) return;

  const targets = item.category === 'bundles'
    ? (item.includes || ['cards', 'nameplates'])
    : [item.category];

  for (const cat of targets) {
    const selector = cat === 'avatars'
      ? '[data-cosmetic-target="avatar"]'
      : cat === 'cards'
        ? '[data-cosmetic-target="card"]'
        : cat === 'effects'
          ? '[data-cosmetic-target="effect"]'
          : cat === 'nameplates'
            ? '[data-cosmetic-target="nameplate"]'
            : '[data-cosmetic-target="card"]';

    previewStage.querySelectorAll(selector).forEach(el => {
      if (variant.cssClass) el.classList.add(variant.cssClass);
      const asset=item.category==='avatars'?(el.dataset.avatarShape==='square'?item.avatar_square_url:item.avatar_round_url):variant.assetUrl;
      if (safeUrl(asset)) { el.style.setProperty('--cosmetic-asset', 'url(' + JSON.stringify(asset) + ')'); el.classList.add('has-shop-overlay'); }
    });
  }
}

async function renderTryOnProfile() {
  const request = ++tryOnProfileRequest;
  try {
    const profile = await RT.shopTryOnProfile();
    if(request!==tryOnProfileRequest)return;
    const name=profile?.displayName || 'Guest';
    const handle=profile?.username ? '@'+profile.username : '';
    document.querySelectorAll('[data-tryon-name]').forEach(el=>{el.textContent=name;});
    document.querySelectorAll('[data-tryon-handle]').forEach(el=>{el.textContent=handle;});
    for(const avatar of document.querySelectorAll('[data-tryon-avatar]')) {
      avatar.replaceChildren((name.trim().slice(0,1)||'G').toUpperCase());
      if(safeAvatar(profile?.avatarUrl)) {
        const image=document.createElement('img');image.src=profile.avatarUrl;image.alt='';image.referrerPolicy='no-referrer';
        image.addEventListener('error',()=>image.remove(),{once:true});avatar.append(image);
      }
    }
    const bio=document.getElementById('tryOnBio');
    const template=document.createElement('template');template.innerHTML=String(profile?.bio||'');
    bio.textContent=profile ? (template.content.textContent||'').trim().slice(0,200) : 'Sign in to see your own profile.';
    bio.hidden=!bio.textContent;
    document.getElementById('tryOnStats').hidden=!profile?.stats;
    document.querySelectorAll('[data-tryon-stat]').forEach(el=>{
      const value=profile?.stats?.[el.dataset.tryonStat];
      el.textContent=typeof value==='number'?value.toLocaleString('en-US'):'—';
    });
  } catch {
    document.getElementById('tryOnBio').textContent='Your profile could not be loaded.';
    document.getElementById('tryOnBio').hidden=false;
  }
}
function setPreviewMode(mode) {
  modalMode=mode;
  document.getElementById('tryOnControls').hidden=mode!=='tryon';
  document.getElementById('productPreviewControls').hidden=mode==='tryon';
  renderTryOnProfile();
}
function updateTryOnChoices() {
  const select=document.getElementById('tryOnProduct');
  const previous=select.value;
  select.replaceChildren(new Option('No cosmetic',''));
  for(const item of SHOP_CATALOG)select.add(new Option(item.name,item.id));
  select.value=SHOP_CATALOG.some(item=>item.id===previous)?previous:'';
}
function openMyTryOn() {
  modalItem=null;modalVariantId=null;modalContext='profile-card';
  setPreviewMode('tryon');
  document.getElementById('previewCategory').textContent='Profile preview';
  document.getElementById('previewTitle').textContent='My Try-On';
  document.getElementById('previewDescription').textContent='See how cosmetics look on your own profile before purchasing.';
  document.getElementById('tryOnProduct').value='';
  updateTryOnChoices();
  applyCosmeticToStage(null,null);
  if(!previewDialog.open)previewDialog.showModal();
}
document.getElementById('myTryOnBtn').addEventListener('click',openMyTryOn);
document.getElementById('tryOnProduct').addEventListener('change',e=>{
  if(modalMode!=='tryon')return;
  modalItem=SHOP_CATALOG.find(item=>item.id===e.target.value)||null;
  modalVariantId=modalItem?.variants[0]?.id||null;
  if(modalItem?.category==='avatars')modalContext='avatar-shapes';
  applyCosmeticToStage(modalItem,modalItem?.variants[0]);
});

function openPreview(itemId) {
  const item = SHOP_CATALOG.find(entry => entry.id === itemId);
  if (!item) return;

  setPreviewMode('product');
  modalItem = item;
  modalContext=item.category==='avatars'?'avatar-shapes':'profile-card';
  modalVariantId = item.variants[0]?.id || null;

  document.getElementById('previewCategory').textContent = SHOP_CATEGORIES.find(c=>c.id===item.category)?.label || item.category;
  document.getElementById('previewTitle').textContent = item.name;
  document.getElementById('previewDescription').textContent = item.description;
  document.getElementById('previewPrice').textContent = String(item.price);

  const variantPicker = document.getElementById('variantPicker');
  variantPicker.hidden=item.variants.length<=1;
  variantPicker.innerHTML = item.variants.map(v =>
    `<button type="button" class="rt-variant-btn ${v.id === modalVariantId ? 'is-selected' : ''}" data-variant="${v.id}">${v.label}</button>`
  ).join('');

  syncModalActionButtons();
  const variant = item.variants.find(v => v.id === modalVariantId);
  applyCosmeticToStage(item, variant);

  if (!previewDialog.open) previewDialog.showModal();
}

function syncModalActionButtons() {
  if (!modalItem) return;
  const wished = state.wishlist.includes(modalItem.id);
  document.getElementById('toggleWishlistBtn').textContent = wished ? 'Remove from Wishlist' : 'Save to Wishlist';
  const actionBtn = document.getElementById('equipOrBuyBtn');
  const owned=modalItem.category==='avatars'&&avatarInventory.has(modalItem.id)&&modalItem.avatar_square_url&&modalItem.avatar_round_url;
  actionBtn.disabled = !owned || equipBusy;
  actionBtn.textContent = owned ? (avatarInventory.get(modalItem.id)?'Unequip':'Equip both frames') : 'Purchasing unavailable';
  actionBtn.title=owned?'Both shapes are included.':'Purchasing requires a real Thorns balance';
}

async function refreshAvatarInventory() {
  try {
    const rows=await RT.shopAvatarInventory();
    avatarInventory=new Map(rows.map(row=>[row.product_id,!!row.equipped]));
    syncModalActionButtons();
  } catch {}
}
document.getElementById('equipOrBuyBtn').addEventListener('click',async()=>{
  if(equipBusy||!modalItem||modalItem.category!=='avatars'||!avatarInventory.has(modalItem.id)||!modalItem.avatar_square_url||!modalItem.avatar_round_url)return;
  const id=modalItem.id;
  const unequip=avatarInventory.get(id);
  equipBusy=true;syncModalActionButtons();
  try{
    await RT.equipShopAvatar(unequip?null:id);
    await refreshAvatarInventory();
    window.dispatchEvent(new Event('rt-avatar-frame-changed'));
    showToast(unequip?'Avatar frames unequipped.':'Both avatar frames equipped.');
  }catch{showToast('Unable to equip avatar frames.');}
  finally{equipBusy=false;syncModalActionButtons();}
});
refreshAvatarInventory();

chipsEl.addEventListener('click', e => {
  const chip = e.target.closest('[data-cat]');
  if (!chip) return;
  activeCategory = chip.dataset.cat;
  renderSections();
});

searchEl.addEventListener('input', e => {
  searchQuery = e.target.value;
  renderSections();
});

sortEl.addEventListener('change', e => {
  sortMode = e.target.value;
  renderSections();
});

wishlistBtn.addEventListener('click', () => {
  renderWishlistDialog();
  if (!wishlistDialog.open) wishlistDialog.showModal();
  wishlistBtn.setAttribute('aria-expanded', 'true');
  syncWishlist();
});
document.getElementById('closeWishlistBtn').addEventListener('click', () => wishlistDialog.close());
wishlistDialog.addEventListener('close', () => wishlistBtn.setAttribute('aria-expanded', 'false'));
wishlistDialog.addEventListener('click', event => { if (event.target === wishlistDialog) wishlistDialog.close(); });

document.getElementById('closeGiftBtn').addEventListener('click', () => giftDialog.close());
giftDialog.addEventListener('click', event => { if (event.target === giftDialog) giftDialog.close(); });
giftDialog.addEventListener('close', () => { giftSearchVersion++; clearTimeout(giftSearchTimer); });
giftSearch.addEventListener('input', () => {
  clearTimeout(giftSearchTimer);
  const version = ++giftSearchVersion;
  const term = giftSearch.value.trim().replace(/^@/, '');
  giftRecipient = null;
  giftSelected.hidden = true;
  giftResults.replaceChildren();
  if (!term) { giftStatus.textContent = 'Enter a username to find a recipient.'; return; }
  giftStatus.textContent = 'Searching…';
  giftSearchTimer = setTimeout(() => findGiftRecipients(term, version), 220);
});

document.getElementById('heroInspectBtn').addEventListener('click', () => {
  document.querySelector('.rt-catalog-controls').scrollIntoView({behavior:'smooth',block:'start'});
});

sectionsEl.addEventListener('click', e => {
  const giftBtn = e.target.closest('[data-gift]');
  if (giftBtn) { openGift(giftBtn.dataset.gift); return; }
  const wishBtn = e.target.closest('[data-wish]');
  if (wishBtn) {
    const id = wishBtn.dataset.wish;
    setWishlist(id, !state.wishlist.includes(id));
    return;
  }
  const card = e.target.closest('.rt-shop-product');
  if (card) { clearHoverPreview(); openPreview(card.dataset.id); }
});

document.querySelector('.rt-stage-tabs').addEventListener('click', e => {
  const tab = e.target.closest('[data-context]');
  if (!tab) return;
  modalContext = tab.dataset.context;
  document.querySelectorAll('.rt-stage-tab').forEach(t => t.classList.toggle('is-active', t === tab));
  const variant = modalItem?.variants.find(v => v.id === modalVariantId);
  applyCosmeticToStage(modalItem, variant);
});

document.getElementById('variantPicker').addEventListener('click', e => {
  const btn = e.target.closest('[data-variant]');
  if (!btn || !modalItem) return;
  modalVariantId = btn.dataset.variant;
  document.querySelectorAll('.rt-variant-btn').forEach(b => b.classList.toggle('is-selected', b === btn));
  const variant = modalItem.variants.find(v => v.id === modalVariantId);
  applyCosmeticToStage(modalItem, variant);
  syncModalActionButtons();
});

document.getElementById('toggleWishlistBtn').addEventListener('click', () => {
  if (!modalItem) return;
  setWishlist(modalItem.id, !state.wishlist.includes(modalItem.id));
});

document.getElementById('closePreviewBtn').addEventListener('click', () => previewDialog.close());
previewDialog.addEventListener('click', e => {
  if (e.target === previewDialog) previewDialog.close();
});

function setProductThumbnail(el,item) {
  el.replaceChildren();
  const url = safeUrl(item.image_url || item.asset_url || item.avatar_square_url || item.avatar_round_url);
  if (!url) {
    el.textContent = SHOP_CATEGORIES.find(c => c.id === item.category)?.label || item.category || 'Product image';
    return;
  }
  const img = document.createElement('img');
  img.src = url; img.alt = ''; img.referrerPolicy = 'no-referrer';
  img.addEventListener('error', () => { el.textContent = 'Image unavailable'; }, {once:true});
  el.append(img);
}

async function refreshCatalog() {
  const version = ++catalogRequest;
  try {
    const rows = await RT.shopCatalog();
    if (version !== catalogRequest) return;
    SHOP_CATALOG = rows.filter(row => row.published && validItemId(row.id)).map(catalogProduct);
    catalogLoaded = true;
    catalogError = false;
    if(modalMode==='tryon' && previewDialog.open)updateTryOnChoices();
    renderSections();
    renderWishlistDialog();
  } catch {
    if (version !== catalogRequest) return;
    catalogError = true;
    if (!catalogLoaded) renderSections();
  }
}

const manageButton = document.getElementById('manageShopBtn');
const manageDialog = document.getElementById('manageShopDialog');
const manageList = document.getElementById('manageProductList');
const productForm = document.getElementById('productForm');
const formStatus = document.getElementById('productFormStatus');
const saveProductBtn = document.getElementById('saveProductBtn');
const getField = id => document.getElementById(id);
let manageProducts = [];
let editProductId = null;
let productBusy = false;
function renderManageList() {
  manageList.replaceChildren();
  for (const item of manageProducts) {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'rt-manage-item';
    btn.classList.toggle('is-selected', item.id === editProductId);
    btn.disabled = productBusy;
    const name = document.createElement('strong'); name.textContent = item.name;
    const status = document.createElement('span'); status.textContent = (item.published ? 'Published' : 'Hidden') + ' · ' + item.price + ' Thorns';
    btn.append(name,status);
    btn.addEventListener('click', () => editProduct(item));
    manageList.append(btn);
  }
}
function refreshProductImage() {
  setProductThumbnail(getField('productImagePreview'), {image_url:getField('productImageUrl').value, asset_url:getField('productCategory').value==='avatars'?(getField('productSquareUrl').value||getField('productRoundUrl').value):getField('productAssetUrl').value,category:getField('productCategory').value});
}
function editProduct(item=null) {
  if(productBusy)return;
  editProductId = item?.id || null;
  getField('productFormTitle').textContent = item ? 'Edit product' : 'New product';
  getField('productName').value = item?.name || '';
  getField('productCategory').value = item?.category || 'avatars';
  getField('productCategory').dispatchEvent(new Event('change'));
  getField('productPrice').value = item?.price ?? 0;
  getField('productDescription').value = item?.description || '';
  getField('productImageUrl').value = item?.image_url || '';
  getField('productAssetUrl').value = item?.asset_url || '';
  getField('productSquareUrl').value = item?.avatar_square_url || '';
  getField('productRoundUrl').value = item?.avatar_round_url || '';
  getField('productSquareFile').value='';getField('productRoundFile').value='';
  updateAssetFields();
  getField('productImageFile').value = '';
  getField('productAssetFile').value = '';
  getField('productFeatured').checked = !!item?.featured;
  getField('productPublished').checked = item ? item.published : true;
  formStatus.textContent = '';
  refreshProductImage();
  renderManageList();
}
function setProductBusy(value) {
  productBusy = value;
  productForm.querySelectorAll('input,textarea,select,button').forEach(el => {el.disabled = value;});
  getField('newProductBtn').disabled = value;
  getField('closeManageShopBtn').disabled = value;
  renderManageList();
}
async function reloadManageProducts() {
  manageProducts = await RT.shopCatalog(true);
  renderManageList();
}
manageButton.addEventListener('click', async () => {
  editProduct();
  manageList.replaceChildren();
  if(!manageDialog.open)manageDialog.showModal();
  setProductBusy(true);
  formStatus.textContent = 'Loading products…';
  try { await reloadManageProducts(); formStatus.textContent = ''; }
  catch { formStatus.textContent = 'Cannot load products. Check your moderator access and connection.'; manageDialog.close(); showToast('Cannot load product manager.'); }
  finally { setProductBusy(false); }
});
getField('closeManageShopBtn').addEventListener('click', () => { if(!productBusy)manageDialog.close(); });
manageDialog.addEventListener('cancel', e => { if(productBusy)e.preventDefault(); });
manageDialog.addEventListener('click', e => { if(e.target === manageDialog && !productBusy)manageDialog.close(); });
getField('newProductBtn').addEventListener('click', () => editProduct());
getField('cancelProductBtn').addEventListener('click', () => editProduct());
function updateAssetFields(){
  const avatar=getField('productCategory').value==='avatars';
  getField('productAvatarPairFields').hidden=!avatar;
  getField('productGenericAssetFields').hidden=avatar;
}
getField('productCategory').addEventListener('change',updateAssetFields);
for (const id of ['productImageUrl','productAssetUrl','productSquareUrl','productRoundUrl','productCategory']) getField(id).addEventListener(id==='productCategory'?'change':'input', refreshProductImage);
for (const [fileId,urlId] of [['productImageFile','productImageUrl'],['productAssetFile','productAssetUrl'],['productSquareFile','productSquareUrl'],['productRoundFile','productRoundUrl']]) {
  getField(fileId).addEventListener('change', async () => {
    const file = getField(fileId).files[0];
    if(!file || productBusy)return;
    setProductBusy(true);formStatus.textContent='Uploading image…';
    try {
      getField(urlId).value = await RT.uploadShopImage(file);
      refreshProductImage();formStatus.textContent = 'Image uploaded. Save the product to publish your changes.';
    } catch { formStatus.textContent = 'Upload failed. Use PNG, JPG, WebP or GIF up to 5 MB.'; }
    finally { getField(fileId).value='';setProductBusy(false); }
  });
}
productForm.addEventListener('submit', async e => {
  e.preventDefault();
  if(productBusy)return;
  const name = getField('productName').value.trim();
  const price = getField('productPrice').valueAsNumber;
  const imageUrl = getField('productImageUrl').value.trim();
  const category=getField('productCategory').value;
  const avatar=category==='avatars';
  const assetUrl = avatar?'':getField('productAssetUrl').value.trim();
  const squareUrl=avatar?getField('productSquareUrl').value.trim():'';
  const roundUrl=avatar?getField('productRoundUrl').value.trim():'';
  if(avatar&&getField('productPublished').checked&&(!squareUrl||!roundUrl)){formStatus.textContent='Upload both square and round frames before publishing.';return;}
  if(!name||!Number.isInteger(price)||price<0||price>100000000||(imageUrl&&!safeUrl(imageUrl))||(assetUrl&&!safeUrl(assetUrl))||(squareUrl&&!safeUrl(squareUrl))||(roundUrl&&!safeUrl(roundUrl))) {
    formStatus.textContent='Enter a name, valid price and HTTPS image links.';return;
  }
  const payload = {name,price,category,description:getField('productDescription').value.trim(),image_url:imageUrl,asset_url:assetUrl,avatar_square_url:squareUrl,avatar_round_url:roundUrl,featured:getField('productFeatured').checked,published:getField('productPublished').checked};
  setProductBusy(true);formStatus.textContent='Saving product…';
  try {
    const row = await RT.saveShopProduct(editProductId,payload);
    editProductId = row.id;
    getField('productFormTitle').textContent='Edit product';
    manageProducts = [row,...manageProducts.filter(item=>item.id!==row.id)];
    formStatus.textContent = row.published ? 'Saved and published to the shop.' : 'Saved as hidden.';
    await refreshCatalog();
  } catch { formStatus.textContent='Could not save product. Check moderator access and try again.'; }
  finally { setProductBusy(false); }
});
RT.isAdmin().then(isAdmin => { manageButton.hidden = !isAdmin; }).catch(()=>{});
refreshCatalog();
window.addEventListener('online', refreshCatalog);
window.addEventListener('pageshow', event => { if(event.persisted)refreshCatalog(); });
document.addEventListener('visibilitychange', () => { if(!document.hidden)refreshCatalog(); });
setInterval(() => { if(!document.hidden)refreshCatalog(); }, 60000);

loadWishlistOwner(window.RT?.owner?.() || 'guest');
renderSections();
renderWishlistDialog();
syncWishlist();
window.addEventListener('online', syncWishlist);
window.addEventListener('pageshow', event => { if (event.persisted) syncWishlist(); });