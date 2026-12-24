const STORAGE_KEY = 'rosethorn-shop-state-v1';

const SHOP_CATEGORIES = [
  { id: 'avatars', label: 'Avatar Decorations' },
  { id: 'cards', label: 'Profile Card Frames' },
  { id: 'effects', label: 'Profile Effects' },
  { id: 'nameplates', label: 'Nameplates' },
  { id: 'bundles', label: 'Bundles' }
];

// Empty cosmetic entries: drop your own asset URLs/classes into variants when ready.
const SHOP_CATALOG = [
  {
    id: 'avatar-slot-1',
    category: 'avatars',
    featured: true,
    name: 'Avatar Slot 01',
    description: 'Placeholder slot for a custom avatar decoration.',
    price: 450,
    variants: [
      { id: 'v1', label: 'Default', assetUrl: '', cssClass: '' },
      { id: 'v2', label: 'Alt A', assetUrl: '', cssClass: '' }
    ]
  },
  {
    id: 'card-slot-1',
    category: 'cards',
    featured: true,
    name: 'Card Frame 01',
    description: 'Placeholder slot for a profile card border or frame.',
    price: 700,
    variants: [
      { id: 'v1', label: 'Default', assetUrl: '', cssClass: '' },
      { id: 'v2', label: 'Alt A', assetUrl: '', cssClass: '' }
    ]
  },
  {
    id: 'effect-slot-1',
    category: 'effects',
    featured: true,
    name: 'Profile Effect 01',
    description: 'Placeholder slot for a profile card overlay effect.',
    price: 900,
    variants: [
      { id: 'v1', label: 'Default', assetUrl: '', cssClass: '' }
    ]
  },
  {
    id: 'nameplate-slot-1',
    category: 'nameplates',
    featured: false,
    name: 'Nameplate 01',
    description: 'Placeholder slot for profile, notification, and post nameplates.',
    price: 550,
    variants: [
      { id: 'v1', label: 'Default', assetUrl: '', cssClass: '' }
    ]
  },
  {
    id: 'bundle-slot-1',
    category: 'bundles',
    featured: true,
    name: 'Creator Bundle 01',
    description: 'Bundle slot combining card, nameplate, and notification styling.',
    price: 1600,
    includes: ['cards', 'nameplates', 'avatars'],
    variants: [
      { id: 'v1', label: 'Standard', assetUrl: '', cssClass: '' }
    ]
  }
];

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
const normalizeWishlist = list => Array.isArray(list) ? [...new Set(list.filter(knownItem))] : [];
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
        if (Array.isArray(pair) && knownItem(pair[0]) && typeof pair[1] === 'boolean') wishlistPending.set(pair[0], pair[1]);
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
    preview.textContent = SHOP_CATEGORIES.find(cat => cat.id === item.category)?.label || item.category;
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

async function findGiftRecipients(term, version) {
  try {
    await RT.ready;
    const ownId = RT.owner();
    const matches = (await RT.search(term)).filter(row => row.kind === 'profile' && row.id !== ownId);
    if (version !== giftSearchVersion || !giftDialog.open) return;
    giftResults.replaceChildren();
    giftStatus.textContent = matches.length ? 'Select a recipient.' : 'No users found.';
    for (const match of matches) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'rt-gift-user';
      const name = document.createElement('strong');
      name.textContent = match.label || match.handle || 'User';
      const handle = document.createElement('span');
      handle.textContent = '@' + (match.handle || '').replace(/^@/, '');
      row.append(name, handle);
      row.addEventListener('click', () => {
        giftRecipient = { id: match.id, label: name.textContent, handle: handle.textContent };
        giftSelected.textContent = 'Selected: ' + giftRecipient.label + ' ' + giftRecipient.handle;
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
  wishlistCountEl.textContent = String(state.wishlist.length);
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

  if (sortMode === 'price-asc') list = [...list].sort((a, b) => a.price - b.price);
  else if (sortMode === 'price-desc') list = [...list].sort((a, b) => b.price - a.price);
  else if (sortMode === 'name') list = [...list].sort((a, b) => a.name.localeCompare(b.name));

  return list;
}

function renderCard(item) {
  const owned = state.owned.includes(item.id);
  const wished = state.wishlist.includes(item.id);
  return `
    <article class="rt-card" data-id="${item.id}">
      <div class="rt-card-preview" data-slot="card-preview-${item.id}">
        <button type="button" class="rt-card-heart ${wished ? 'is-saved' : ''}" data-wish="${item.id}" aria-pressed="${wished}" aria-label="${wished ? 'Remove from wishlist' : 'Add to wishlist'}" title="${wished ? 'Remove from wishlist' : 'Add to wishlist'}">${heartIcon}</button>
        <span class="rt-eyebrow">${item.category}</span>
      </div>
      <div class="rt-card-body">
        <div class="rt-card-top">
          <h3 class="rt-card-title">${item.name}</h3>
          <span class="rt-card-price">${owned ? 'Owned' : `${item.price} Thorns`}</span>
        </div>
        <p class="rt-card-desc">${item.description}</p>
        <div class="rt-card-footer">
          <button type="button" class="rt-btn rt-btn-primary" data-preview="${item.id}">Preview</button>
          <button type="button" class="rt-btn rt-btn-ghost rt-card-gift" data-gift="${item.id}" aria-label="Gift ${item.name}" title="Send a gift">${giftIcon}</button>
        </div>
      </div>
    </article>
  `;
}

function renderSections() {
  renderHeaderMeta();
  renderChips();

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
      if (variant.assetUrl) el.style.setProperty('--cosmetic-asset', `url("${variant.assetUrl}")`);
    });
  }
}

function openPreview(itemId) {
  const item = SHOP_CATALOG.find(entry => entry.id === itemId);
  if (!item) return;

  modalItem = item;
  modalVariantId = item.variants[0]?.id || null;

  document.getElementById('previewCategory').textContent = item.category;
  document.getElementById('previewTitle').textContent = item.name;
  document.getElementById('previewDescription').textContent = item.description;
  document.getElementById('previewPrice').textContent = String(item.price);

  const variantPicker = document.getElementById('variantPicker');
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
  const owned = state.owned.includes(modalItem.id);
  const wished = state.wishlist.includes(modalItem.id);
  const actionBtn = document.getElementById('equipOrBuyBtn');
  const wishBtn = document.getElementById('toggleWishlistBtn');

  wishBtn.textContent = wished ? 'Remove from Wishlist' : 'Save to Wishlist';
  if (owned) {
    const isEquipped = state.equipped[modalItem.category] === modalVariantId;
    actionBtn.textContent = isEquipped ? 'Equipped' : 'Equip';
  } else {
    actionBtn.textContent = `Unlock (${modalItem.price} Thorns)`;
  }
}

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

document.getElementById('resetFiltersBtn').addEventListener('click', () => {
  activeCategory = 'all';
  searchQuery = '';
  sortMode = 'featured';
  searchEl.value = '';
  sortEl.value = 'featured';
  renderSections();
});

document.getElementById('heroInspectBtn').addEventListener('click', () => {
  const first = SHOP_CATALOG.find(i => i.featured) || SHOP_CATALOG[0];
  if (first) openPreview(first.id);
});

sectionsEl.addEventListener('click', e => {
  const previewBtn = e.target.closest('[data-preview]');
  if (previewBtn) {
    openPreview(previewBtn.dataset.preview);
    return;
  }
  const giftBtn = e.target.closest('[data-gift]');
  if (giftBtn) { openGift(giftBtn.dataset.gift); return; }
  const wishBtn = e.target.closest('[data-wish]');
  if (wishBtn) {
    const id = wishBtn.dataset.wish;
    setWishlist(id, !state.wishlist.includes(id));
  }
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

document.getElementById('equipOrBuyBtn').addEventListener('click', () => {
  if (!modalItem) return;
  const owned = state.owned.includes(modalItem.id);
  if (!owned) {
    if (state.balance < modalItem.price) {
      showToast('Not enough Thorns.');
      return;
    }
    state.balance -= modalItem.price;
    state.owned.push(modalItem.id);
    showToast(`Unlocked ${modalItem.name}.`);
  }
  const targets = modalItem.category === 'bundles'
    ? (modalItem.includes || ['cards', 'nameplates'])
    : [modalItem.category];
  for (const cat of targets) {
    state.equipped[cat] = modalVariantId;
  }
  saveState();
  renderSections();
  syncModalActionButtons();
  showToast(`Equipped ${modalItem.name}.`);
});

document.getElementById('closePreviewBtn').addEventListener('click', () => previewDialog.close());
previewDialog.addEventListener('click', e => {
  if (e.target === previewDialog) previewDialog.close();
});

loadWishlistOwner(window.RT?.owner?.() || 'guest');
renderSections();
renderWishlistDialog();
syncWishlist();
window.addEventListener('online', syncWishlist);
window.addEventListener('pageshow', event => { if (event.persisted) syncWishlist(); });