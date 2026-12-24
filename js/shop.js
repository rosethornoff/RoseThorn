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
let activeNav = 'featured';
let activeCategory = 'all';
let searchQuery = '';
let sortMode = 'featured';
let onlyWishlist = false;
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
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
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
    if (activeNav !== 'featured' && item.category !== activeNav) return false;
    if (activeCategory !== 'all' && item.category !== activeCategory) return false;
    if (onlyWishlist && !state.wishlist.includes(item.id)) return false;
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
          <button type="button" class="rt-btn rt-btn-ghost" data-wish="${item.id}">${wished ? 'Saved' : '♡'}</button>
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

  if (activeNav === 'featured' && activeCategory === 'all' && !searchQuery && !onlyWishlist) {
    const groups = SHOP_CATEGORIES
      .map(cat => ({ cat, items: items.filter(i => i.category === cat.id) }))
      .filter(g => g.items.length);

    sectionsEl.innerHTML = groups.map(({ cat, items: groupItems }) => `
      <div class="rt-section">
        <div class="rt-section-head">
          <h2>${cat.label}</h2>
          <span class="rt-card-desc">${groupItems.length}</span>
        </div>
        <div class="rt-grid">${groupItems.map(renderCard).join('')}</div>
      </div>
    `).join('');
  } else {
    const heading = onlyWishlist ? 'Wishlist' : (SHOP_CATEGORIES.find(c => c.id === activeCategory)?.label || 'Catalog');
    sectionsEl.innerHTML = `
      <div class="rt-section">
        <div class="rt-section-head">
          <h2>${heading}</h2>
          <span class="rt-card-desc">${items.length}</span>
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

document.querySelector('.rt-shop-nav').addEventListener('click', e => {
  const btn = e.target.closest('[data-tab]');
  if (!btn) return;
  activeNav = btn.dataset.tab;
  activeCategory = 'all';
  onlyWishlist = false;
  document.querySelectorAll('.rt-nav-btn').forEach(b => b.classList.toggle('is-active', b === btn));
  renderSections();
});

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

document.getElementById('wishlistBtn').addEventListener('click', () => {
  onlyWishlist = !onlyWishlist;
  renderSections();
});

document.getElementById('resetFiltersBtn').addEventListener('click', () => {
  activeNav = 'featured';
  activeCategory = 'all';
  searchQuery = '';
  sortMode = 'featured';
  onlyWishlist = false;
  searchEl.value = '';
  sortEl.value = 'featured';
  document.querySelectorAll('.rt-nav-btn').forEach(b => b.classList.toggle('is-active', b.dataset.tab === 'featured'));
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
  const wishBtn = e.target.closest('[data-wish]');
  if (wishBtn) {
    const id = wishBtn.dataset.wish;
    const idx = state.wishlist.indexOf(id);
    if (idx === -1) state.wishlist.push(id);
    else state.wishlist.splice(idx, 1);
    saveState();
    renderSections();
    showToast(idx === -1 ? 'Added to wishlist.' : 'Removed from wishlist.');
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
  const idx = state.wishlist.indexOf(modalItem.id);
  if (idx === -1) state.wishlist.push(modalItem.id);
  else state.wishlist.splice(idx, 1);
  saveState();
  renderHeaderMeta();
  syncModalActionButtons();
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

renderSections();