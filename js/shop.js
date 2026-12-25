const STORAGE_KEY = 'rosethorn-shop-state-v1';

const SHOP_CATEGORIES = [
  { id: 'bundles', label: 'Bundles' },
  { id: 'avatars', label: 'Avatar Decorations' },
  { id: 'cards', label: 'Profile Card Frames' },
  { id: 'effects', label: 'Profile Effects' },
  { id: 'nameplates', label: 'Nameplates' },
  { id: 'notifications', label: 'Notification Cards' }
];

// The published catalog is loaded from Supabase; there is no local product source.
let SHOP_CATALOG = [];
let catalogLoaded = false;
let catalogError = false;
let catalogRequest = 0;
let pendingShopProduct = new URLSearchParams(location.search).get('product');
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const safeUrl = value => typeof value === 'string' && /^https:\/\/[^\s"'<>]+$/i.test(value) ? value : '';
const safeAvatar = value => safeUrl(value) || (typeof value === 'string' && /^data:image\/(?:jpeg|png|gif|webp);base64,[a-z0-9+/=]+$/i.test(value) ? value : '');
const validItemId = id => typeof id === 'string' && /^[a-z0-9][a-z0-9_-]{0,95}$/.test(id);
function catalogProduct(row) {
  return {...row,image_url:safeUrl(row.image_url),asset_url:safeUrl(row.asset_url),avatar_square_url:safeUrl(row.avatar_square_url),avatar_round_url:safeUrl(row.avatar_round_url),
    variants:[{id:'default',label:'Default',assetUrl:safeUrl(row.asset_url),cssClass:''}]};
}

// Presentation styling is separate from the equipped effect.
const HEX_COLOR=/^#[0-9a-f]{6}$/i;
function normalizeEffectPresentation(value){
  if(typeof value==='string'){try{value=JSON.parse(value);}catch{value={};}}
  const p=value&&typeof value==='object'?value:{};
  return {enabled:p.enabled===true,useProductCode:p.useProductCode!==false,
    style_html:typeof p.style_html==='string'?p.style_html:'',style_css:typeof p.style_css==='string'?p.style_css:'',
    background:['solid','gradient','image'].includes(p.background)?p.background:'solid',
    color1:HEX_COLOR.test(p.color1)?p.color1:'#13251E',color2:HEX_COLOR.test(p.color2)?p.color2:'#35162B',
    angle:Number.isFinite(+p.angle)?Math.min(360,Math.max(0,+p.angle)):135};
}
function presentationEffectRow(item,p){return {category:'effects',style_html:p.useProductCode?item?.style_html||'':p.style_html,style_css:p.useProductCode?item?.style_css||'':p.style_css};}
function hasEffectPresentation(item){return item?.category==='effects'&&normalizeEffectPresentation(item.presentation).enabled;}
function drawEffectPresentation(el,item,previewImage=''){
  if(!el||!hasEffectPresentation(item)||!window.RTCosmetics)return false;
  const p=normalizeEffectPresentation(item.presentation),stage=el.firstElementChild?.classList.contains('rt-effect-presentation-stage')?el.firstElementChild:document.createElement('div');
  stage.className='rt-effect-presentation-stage';
  const img=previewImage||safeUrl(item.image_url);
  stage.style.background=p.background==='gradient'?'linear-gradient('+p.angle+'deg,'+p.color1+','+p.color2+')':p.color1;
  if(p.background==='image'&&(safeUrl(img)||img.startsWith('blob:'+location.origin+'/'))){stage.style.backgroundImage='url('+JSON.stringify(img)+')';stage.style.backgroundSize='cover';stage.style.backgroundPosition='center';}
  if(stage.parentElement!==el)el.replaceChildren(stage);
  RTCosmetics.overlay(stage,presentationEffectRow(item,p),'effects');
  return true;
}
const DEFAULT_STATE = {
  balance: 0,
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
state.balance=0;
let wardrobe=new Map(), wardrobeReady=false, wardrobeLoaded=false;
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
let shopConfirmationPending = false;
async function shopConfirm(title, body, accept) {
  if (shopConfirmationPending) return false;
  shopConfirmationPending = true;
  try { return await RT.ask(title, body, accept); }
  finally { shopConfirmationPending = false; }
}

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
let shopModerator=false,giftBusy=false;
const giftSend=document.getElementById('sendGiftBtn');
function syncGiftAction(){giftSend.disabled=giftBusy||!shopModerator||!giftRecipient||!sellable(giftItem);}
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
  clearHoverPreview();
  giftItem = SHOP_CATALOG.find(item => item.id === itemId) || null;
  if (!giftItem) return;
  giftRecipient = null;
  giftSearchVersion++;
  clearTimeout(giftSearchTimer);
  document.getElementById('giftItemName').textContent = giftItem.name;
  document.getElementById('giftPrice').textContent = shopModerator?'0':String(giftItem.price);
  document.querySelector('.rt-gift-note').textContent=shopModerator?'Moderator gift — no Thorns will be spent.':'Gift sending will be enabled separately.';
  giftSend.textContent=shopModerator?'Give for free':'Send gift';syncGiftAction();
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
        giftStatus.textContent = 'Recipient selected.';syncGiftAction();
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
  const walletBalance=document.getElementById('walletCurrentBalance');if(walletBalance)walletBalance.textContent=String(state.balance);
  wishlistCountEl.textContent = String(state.wishlist.filter(knownItem).length);
}

function renderChips() {
  const allChip = `<button type="button" class="rt-chip ${activeCategory === 'all' ? 'is-active' : ''}" data-cat="all">All</button>`;
  const catChips = SHOP_CATEGORIES.map(c =>
    `<button type="button" class="rt-chip ${activeCategory === c.id ? 'is-active' : ''}" data-cat="${c.id}">${c.label}</button>`
  ).join('');
  const scroll = chipsEl.scrollLeft;
  chipsEl.innerHTML = allChip + catChips;
  chipsEl.scrollLeft = scroll;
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

function catalogAction(item) {
  const owned=wardrobe.get(item.id);
  return {disabled:equipBusy||!wardrobeReady||(!owned&&(!sellable(item)||state.balance<item.price)),label:!wardrobeLoaded?'Loading…':!wardrobeReady?'Sign in to purchase':owned?(item.category==='bundles'?'Apply set':owned.equipped?'Unequip':'Apply'):!sellable(item)?'Not available':state.balance<item.price?'Not enough Thorns':'Buy for '+item.price+' Thorns'};
}
function syncCatalogActions(){
  for(const btn of sectionsEl.querySelectorAll('[data-buy]')){
    const item=SHOP_CATALOG.find(row=>row.id===btn.dataset.buy);if(!item)continue;
    const action=catalogAction(item);btn.disabled=action.disabled;btn.textContent=action.label;btn.title=action.label;
  }
}
function renderCard(item) {
  const action=catalogAction(item);
  const wished = state.wishlist.includes(item.id);
  const fullCover=!!item.image_url||hasEffectPresentation(item);
  const coverImage=item.image_url?'<img src="'+escapeHtml(item.image_url)+'" alt="" loading="lazy" referrerpolicy="no-referrer">':'';
  return `
    <article class="rt-card rt-shop-product ${fullCover?'has-product-cover':''}" data-id="${item.id}">
      ${fullCover?'<div class="rt-product-cover" aria-hidden="true">'+coverImage+'</div>':''}
      <button type="button" class="rt-product-open" data-preview="${item.id}" aria-haspopup="dialog" aria-label="Preview ${escapeHtml(item.name)}"></button>
      <div class="rt-card-preview" data-slot="card-preview-${item.id}">
        ${!fullCover&&(item.asset_url || item.avatar_square_url || item.avatar_round_url) ? `<img class="rt-card-image" src="${escapeHtml(item.asset_url || item.avatar_square_url || item.avatar_round_url)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
      </div>
      <button type="button" class="rt-card-heart rt-product-wish ${wished ? 'is-saved' : ''}" data-wish="${item.id}" aria-pressed="${wished}" aria-label="${wished ? 'Remove from wishlist' : 'Add to wishlist'}" title="${wished ? 'Remove from wishlist' : 'Add to wishlist'}">${heartIcon}</button>
      <div class="rt-card-body">
        <h3 class="rt-card-title">${escapeHtml(item.name)}</h3>
        <div class="rt-product-bottom">
          <span class="rt-card-price">${item.price} Thorns</span>
          <div class="rt-card-actions">
            <button type="button" class="rt-btn rt-btn-primary rt-card-buy" data-buy="${item.id}" ${action.disabled?'disabled':''} title="${escapeHtml(action.label)}">${escapeHtml(action.label)}</button>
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
let hoverProfileLoaded = false,hoverProfileFetchedAt=0;
let hoverProfilePending = null;
let activeHover = null, hoverCard = null;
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
  if(hoverProfileLoaded&&Date.now()-hoverProfileFetchedAt<30000)return Promise.resolve(hoverProfile);
  if(!hoverProfilePending)hoverProfilePending=RT.shopTryOnProfile()
    .then(profile=>{hoverProfile=profile;hoverProfileLoaded=true;hoverProfileFetchedAt=Date.now();return profile;})
    .catch(()=>null).finally(()=>{hoverProfilePending=null;});
  return hoverProfilePending;
}
function clearHoverPreview() {
  if(activeHover)activeHover.remove();
  activeHover=null;
  if(hoverCard)hoverCard.classList.remove('is-hovering');
  hoverCard=null;
}

function cosmeticParts(item, catalog=SHOP_CATALOG) {
  if(!item)return [];
  return item.category==='bundles'?catalog.filter(row=>row.bundle_id===item.id&&row.bundle_active!==false&&(catalog!==SHOP_CATALOG||row.published)):[item];
}
function sellable(item){
  if(!item)return false;
  if(item.category==='bundles')return cosmeticParts(item).length>0;
  if(item.category==='avatars')return !!(item.avatar_square_url&&item.avatar_round_url);
  if(item.category==='cards')return !!(item.asset_url||item.style_html||item.style_css);
  return !!(item.style_html||item.style_css);
}
const previewContextFor=item=>({avatars:'avatar-shapes',nameplates:'nameplate-only',effects:'effect-only',cards:'frame-only',notifications:'notifications',bundles:'profile-card'}[item?.category]||'profile-card');
function hasNewPreview(item){return !!item&&(['effects','cards'].includes(item.category)||item.bundle_id||item.style_html||item.style_css||item.category==='bundles'&&cosmeticParts(item).length||item.category==='notifications');}

function openHoverPreview(card) {
  if(!canHover.matches||document.querySelector('dialog[open]'))return;
  if(hoverCard===card)return;
  clearHoverPreview();
  hoverCard=card;card.classList.add('is-hovering');
  const item=SHOP_CATALOG.find(row=>row.id===card.dataset.id);
  const target=card.querySelector('.rt-card-preview');
  if(!item||!target||hasEffectPresentation(item))return;
  const preview=document.createElement('div');
  preview.className='rt-hover-preview';
  preview.setAttribute('aria-hidden','true');
  preview.dataset.category=item.category;
  if(window.RTCosmetics){
    const inner=document.createElement('div');inner.className='rt-cos-live-preview rt-cos-hover';preview.append(inner);
    RTCosmetics.renderPreview(inner,cosmeticParts(item),hoverProfile,previewContextFor(item));target.append(preview);activeHover=preview;
    fetchHoverProfile().then(profile=>{if(activeHover===preview&&preview.isConnected)RTCosmetics.renderPreview(inner,cosmeticParts(item),profile,previewContextFor(item));});return;
  }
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
  if(card&&!card.contains(event.relatedTarget)&&hoverCard===card)clearHoverPreview();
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
  for(const card of sectionsEl.querySelectorAll('.rt-shop-product')){
    const item=SHOP_CATALOG.find(row=>row.id===card.dataset.id);
    if(!item)continue;
    const target=card.querySelector('.rt-product-cover')||card.querySelector('.rt-card-preview');
    drawEffectPresentation(target,item);
  }
}

function applyCosmeticToStage(item, variant) {
  const shapesTab=document.getElementById('avatarShapesTab');
  const onlyProfile=item?.category==='effects';
  const onlyNotify=item?.category==='notifications';
  const onlyCard=item?.category==='cards';
  if(onlyProfile||onlyCard)modalContext='profile-card';
  if(onlyNotify)modalContext='notifications';
  document.querySelectorAll('.rt-stage-tab').forEach(t=>{
    if(t===shapesTab)return;
    t.hidden=onlyProfile||onlyNotify||(onlyCard&&t.dataset.context!=='profile-card');
  });
  shapesTab.parentElement.hidden=onlyProfile||onlyNotify;
  shapesTab.hidden=item?.category!=='avatars'&&!(item?.category==='bundles'&&cosmeticParts(item).some(row=>row.category==='avatars'));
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

  previewStage.querySelector('.rt-cos-modal-preview')?.remove();
  if(window.RTCosmetics){
    previewStage.querySelectorAll('[data-view]').forEach(view=>view.hidden=true);
    const host=document.createElement('div');host.className='rt-cos-live-preview rt-cos-modal-preview';previewStage.append(host);
    RTCosmetics.renderPreview(host,cosmeticParts(item),hoverProfile,modalContext);
    fetchHoverProfile().then(profile=>{if(host.isConnected)RTCosmetics.renderPreview(host,cosmeticParts(item),profile,modalContext);});return;
  }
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
    const profile = await fetchHoverProfile();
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
  previewDialog.classList.toggle('rt-product-sheet',mode==='product');
  document.getElementById('tryOnControls').hidden=mode!=='tryon';
  document.getElementById('productPreviewControls').hidden=mode==='tryon';
  if(!window.RTCosmetics)renderTryOnProfile();
}
function updateTryOnChoices() {
  const select=document.getElementById('tryOnProduct');
  const previous=select.value;
  select.replaceChildren(new Option('No cosmetic',''));
  for(const item of SHOP_CATALOG)select.add(new Option(item.name,item.id));
  select.value=SHOP_CATALOG.some(item=>item.id===previous)?previous:'';
}
function openMyTryOn() {
  clearHoverPreview();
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
document.getElementById('tryOnProduct').addEventListener('change',e=>{
  if(modalMode!=='tryon')return;
  modalItem=SHOP_CATALOG.find(item=>item.id===e.target.value)||null;
  modalVariantId=modalItem?.variants[0]?.id||null;
  if(modalItem?.category==='avatars')modalContext='avatar-shapes';else if(modalItem?.category==='notifications')modalContext='notifications';else modalContext='profile-card';
  applyCosmeticToStage(modalItem,modalItem?.variants[0]);
});

function openPreview(itemId) {
  const item = SHOP_CATALOG.find(entry => entry.id === itemId);
  if (!item) return;
  clearHoverPreview();

  setPreviewMode('product');
  modalItem = item;
  modalContext=item.category==='avatars'?'avatar-shapes':item.category==='notifications'?'notifications':'profile-card';
  modalVariantId = item.variants[0]?.id || null;

  document.getElementById('previewCategory').textContent = SHOP_CATEGORIES.find(c=>c.id===item.category)?.label || item.category;
  document.getElementById('previewTitle').textContent = item.name;
  document.getElementById('mobileProductName').textContent = item.name;
  document.getElementById('mobileProductCategory').textContent = SHOP_CATEGORIES.find(c=>c.id===item.category)?.label || item.category;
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
  syncCatalogActions();
  if (!modalItem) return;
  const wished = state.wishlist.includes(modalItem.id);
  document.getElementById('toggleWishlistBtn').textContent = wished ? 'Remove from Wishlist' : 'Save to Wishlist';
  const actionBtn = document.getElementById('equipOrBuyBtn');
  const owned=wardrobe.get(modalItem.id);
  const action=catalogAction(modalItem);
  actionBtn.disabled=action.disabled;
  actionBtn.textContent=action.label;
  actionBtn.title=owned?'Manage your cosmetics in Customize profile style.':!sellable(modalItem)?'This item does not have its cosmetic assets yet.':'Purchase with your Thorns balance.';
}
async function refreshAvatarInventory(){
  try{
    await RT.ready;
    const data=await RT.shopWardrobe();
    wardrobe=new Map((data.items||[]).map(row=>[row.id,row]));
    avatarInventory=new Map((data.items||[]).filter(row=>row.category==='avatars').map(row=>[row.id,!!row.equipped]));
    state.balance=Number(data.balance)||0;wardrobeLoaded=true;wardrobeReady=!!RT.owner()&&RT.owner()!=='guest';
    renderHeaderMeta();syncModalActionButtons();
  }catch{wardrobeLoaded=true;wardrobeReady=false;state.balance=0;renderHeaderMeta();syncModalActionButtons();}
}
document.getElementById('equipOrBuyBtn').addEventListener('click',async()=>{
  if(equipBusy||!modalItem||!wardrobeReady)return;
  const item=modalItem,owned=wardrobe.get(item.id);
  if(!owned&&(!sellable(item)||state.balance<item.price))return;
  if(!owned){
    if(!await shopConfirm('Confirm purchase','Buy '+item.name+' for '+item.price+' Thorns?','Buy'))return;
    if(equipBusy||!previewDialog.open||modalItem?.id!==item.id||!wardrobeReady||wardrobe.has(item.id)||!sellable(modalItem)||state.balance<item.price)return;
  }
  equipBusy=true;syncModalActionButtons();
  try{
    if(owned){
      await RT.shopApply(owned.equipped&&item.category!=='bundles'?null:item.id,item.category);
      window.dispatchEvent(new Event('rt-avatar-frame-changed'));window.dispatchEvent(new Event('rt-shop-equipped-changed'));
      showToast(owned.equipped&&item.category!=='bundles'?'Cosmetic unequipped.':'Cosmetic applied.');
    }else{await RT.shopAcquire(item.id);showToast('Purchased. Find it in your profile cosmetics.');}
    await refreshAvatarInventory();
  }catch{showToast('Could not complete the action. Refresh and try again.');}
  finally{equipBusy=false;syncModalActionButtons();}
});
refreshAvatarInventory();
window.addEventListener('online',refreshAvatarInventory);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshAvatarInventory();});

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

document.getElementById('closeGiftBtn').addEventListener('click', () => {if(!giftBusy)giftDialog.close();});
giftDialog.addEventListener('click', event => { if (event.target === giftDialog&&!giftBusy) giftDialog.close(); });
giftDialog.addEventListener('cancel',e=>{if(giftBusy)e.preventDefault();});
giftDialog.addEventListener('close', () => { giftSearchVersion++; clearTimeout(giftSearchTimer); });
giftSearch.addEventListener('input', () => {
  clearTimeout(giftSearchTimer);
  const version = ++giftSearchVersion;
  const term = giftSearch.value.trim().replace(/^@/, '');
  giftRecipient = null;
  syncGiftAction();giftSelected.hidden = true;
  giftResults.replaceChildren();
  if (!term) { giftStatus.textContent = 'Enter a username to find a recipient.'; return; }
  giftStatus.textContent = 'Searching…';
  giftSearchTimer = setTimeout(() => findGiftRecipients(term, version), 220);
});

giftSend.addEventListener('click',async()=>{
 if(giftBusy||!shopModerator||!giftRecipient||!sellable(giftItem))return;
 const item=giftItem,recipient=giftRecipient;
 if(!await shopConfirm('Give a gift','Give '+item.name+' to @'+(recipient.handle||recipient.label)+' for free?','Give for free'))return;
 if(giftBusy||!shopModerator||!giftDialog.open||giftRecipient?.id!==recipient.id||giftItem?.id!==item.id||!sellable(giftItem))return;
 giftBusy=true;giftSearch.disabled=true;syncGiftAction();giftStatus.textContent='Giving gift…';
 try{await RT.shopAcquire(item.id,recipient.id);giftDialog.close();showToast('Gift granted. No Thorns were spent.');await refreshAvatarInventory();}
 catch{giftStatus.textContent='Could not give this product. Check moderator access and try again.';}
 finally{giftBusy=false;giftSearch.disabled=false;syncGiftAction();}
});

sectionsEl.addEventListener('click', e => {
  const buyBtn=e.target.closest('[data-buy]');
  if(buyBtn){if(!buyBtn.disabled){clearHoverPreview();openPreview(buyBtn.dataset.buy);document.getElementById('equipOrBuyBtn').click();}return;}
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

document.getElementById('previewGiftBtn').innerHTML=giftIcon;
document.getElementById('previewGiftBtn').addEventListener('click',()=>{if(modalItem)openGift(modalItem.id);});
document.getElementById('closePreviewBtn').addEventListener('click', () => previewDialog.close());
previewDialog.addEventListener('click', e => {
  if (e.target === previewDialog) previewDialog.close();
});
let shopPointerInput=true;
document.addEventListener('pointerdown',()=>{shopPointerInput=true;},true);
document.addEventListener('keydown',()=>{shopPointerInput=false;},true);
previewDialog.addEventListener('close',()=>{
  clearHoverPreview();
  const focused=document.activeElement;
  if(shopPointerInput&&focused?.closest('.rt-shop-product'))focused.blur();
});
document.addEventListener('pointermove',event=>{
  if(event.pointerType==='touch'||!canHover.matches)return;
  const card=event.target.closest?.('.rt-shop-product');
  if(document.querySelector('dialog[open]')||!card){if(hoverCard)clearHoverPreview();return;}
  if(card!==hoverCard)openHoverPreview(card);
},{passive:true});
window.addEventListener('blur',clearHoverPreview);

function setProductThumbnail(el,item) {
  if(drawEffectPresentation(el,item))return;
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
  refreshShopBanner();
  const version = ++catalogRequest;
  try {
    const rows = await RT.shopCatalog();
    if (version !== catalogRequest) return;
    SHOP_CATALOG = rows.filter(row => row.published && validItemId(row.id)).map(catalogProduct);
    catalogLoaded = true;
    catalogError = false;
    renderShopBanner();
    if(modalMode==='tryon' && previewDialog.open)updateTryOnChoices();
    renderSections();
    renderWishlistDialog();
    if(pendingShopProduct){
      const linked=SHOP_CATALOG.find(row=>row.id===pendingShopProduct);
      pendingShopProduct=null;
      if(linked&&!document.querySelector('dialog[open]'))openPreview(linked.id);
      else if(!linked)showToast('This collection is no longer available.');
    }
  } catch {
    if (version !== catalogRequest) return;
    catalogError = true;
    if (!catalogLoaded) renderSections();
  }
}

const manageButton = document.getElementById('manageShopBtn');
const manageDialog = document.getElementById('manageShopDialog');
const manageList = document.getElementById('manageProductList');
const bundleForm=document.getElementById('bundleForm');
const productForm = document.getElementById('productForm');
const formStatus = document.getElementById('productFormStatus');
const saveProductBtn = document.getElementById('saveProductBtn');
const getField = id => document.getElementById(id);
let manageProducts = [];
let editProductId = null;
let productBusy = false;
let manageExpandedBundleId=null,manageStandaloneExpanded=false;
function groupedManageProducts(products){
  const rows=products.filter(row=>row.bundle_active!==false&&!row.archived_at);
  const bundles=rows.filter(row=>row.category==='bundles');
  const children=new Map(bundles.map(bundle=>[bundle.id,[]])),standalone=[];
  const order=(a,b)=>SHOP_CATEGORIES.findIndex(c=>c.id===a.category)-SHOP_CATEGORIES.findIndex(c=>c.id===b.category);
  for(const row of rows){if(row.category==='bundles')continue;(children.get(row.bundle_id)||standalone).push(row);}
  for(const parts of children.values())parts.sort(order);
  standalone.sort(order);
  return {bundles,children,standalone};
}
function renderManageList() {
  const priorScroll=manageList.scrollTop;manageList.replaceChildren();
  const {bundles,children,standalone}=groupedManageProducts(manageProducts);
  const createProductButton=(item,handler)=>{
    const btn=document.createElement('button');btn.type='button';btn.className='rt-manage-item';
    btn.classList.toggle('is-selected',item.id===editProductId);btn.disabled=productBusy;
    const name=document.createElement('strong');name.textContent=item.name;
    const status=document.createElement('span');status.textContent=(SHOP_CATEGORIES.find(c=>c.id===item.category)?.label||item.category)+' · '+(item.published?'Published':'Hidden')+' · '+item.price+' Thorns';
    btn.append(name,status);btn.addEventListener('click',handler);return btn;
  };
  for(const bundle of bundles){
    const group=document.createElement('div');group.className='rt-manage-product-group';
    const parts=children.get(bundle.id)||[],expanded=manageExpandedBundleId===bundle.id;
    const btn=createProductButton(bundle,()=>{
      if(editProductId===bundle.id){manageExpandedBundleId=expanded?null:bundle.id;renderManageList();}
      else editBundle(bundle);
    });
    btn.classList.add('rt-manage-bundle-root');
    btn.classList.toggle('is-parent-active',parts.some(row=>row.id===editProductId));
    btn.setAttribute('aria-expanded',String(expanded));
    btn.setAttribute('aria-controls','manage-bundle-parts-'+bundle.id);
    group.append(btn);
    const list=document.createElement('div');list.className='rt-manage-product-children';list.id='manage-bundle-parts-'+bundle.id;list.hidden=!expanded;
    if(expanded)for(const part of parts){
      const child=createProductButton(part,()=>editProduct(part));child.classList.add('rt-manage-component');list.append(child);
    }
    group.append(list);manageList.append(group);
  }
  if(standalone.length){
    const group=document.createElement('div');group.className='rt-manage-product-group';
    const btn=document.createElement('button');btn.type='button';btn.className='rt-manage-item rt-manage-bundle-root';btn.disabled=productBusy;
    const name=document.createElement('strong');name.textContent='Individual products';const count=document.createElement('span');count.textContent=String(standalone.length)+' products';btn.append(name,count);
    btn.setAttribute('aria-expanded',String(manageStandaloneExpanded));btn.setAttribute('aria-controls','manage-individual-products');
    btn.addEventListener('click',()=>{manageStandaloneExpanded=!manageStandaloneExpanded;renderManageList();});
    const list=document.createElement('div');list.id='manage-individual-products';list.className='rt-manage-product-children';list.hidden=!manageStandaloneExpanded;
    if(manageStandaloneExpanded)for(const item of standalone)list.append(createProductButton(item,()=>editProduct(item)));
    group.append(btn,list);manageList.append(group);
  }
  manageList.scrollTop=priorScroll;
}
function refreshProductImage() {
  setProductThumbnail(getField('productImagePreview'), {image_url:getField('productImageUrl').value, asset_url:getField('productCategory').value==='avatars'?(getField('productSquareUrl').value||getField('productRoundUrl').value):getField('productAssetUrl').value,category:getField('productCategory').value,presentation:normalizeEffectPresentation(getField('productEffectPresentation').value),...RTCosmetics.splitCode(getField('productCode').value)});
}
function editProduct(item=null) {
  if(productBusy)return;
  productForm.hidden=false;bundleForm.hidden=true;grantForm.hidden=true;
  editProductId = item?.id || null;
  manageExpandedBundleId=item?.bundle_id||null;
  if(item&&!manageProducts.some(row=>row.id===item.bundle_id&&row.category==='bundles'&&row.bundle_active!==false&&!row.archived_at))manageStandaloneExpanded=true;
  getField('productFormTitle').textContent = item ? 'Edit product' : 'New product';
  getField('productName').value = item?.name || '';
  getField('productCategory').value = item?.category || 'avatars';
  getField('productCategory').disabled=!!item;
  getField('deleteProductBtn').hidden=!item;
  getField('productPrice').value = item?.price ?? 0;
  getField('productDescription').value = item?.description || '';
  getField('productImageUrl').value = item?.image_url || '';
  getField('productEffectPresentation').value=JSON.stringify(item?.presentation||{});
  getField('productAssetUrl').value = item?.asset_url || '';
  getField('productCode').value=editableCode(item);getField('productTileFields').innerHTML=tileEditorFields(item);
  getField('productSquareUrl').value = item?.avatar_square_url || '';
  getField('productRoundUrl').value = item?.avatar_round_url || '';
  getField('productSquareFile').value='';getField('productRoundFile').value='';
  updateAssetFields();
  getField('productAssetFile').value = '';
  getField('productFeatured').checked = !!item?.featured;
  getField('productPublished').checked = item ? item.published : true;
  formStatus.textContent = '';
  refreshProductImage();
  renderLegacyCodePreview();
  renderManageList();
}
function setProductBusy(value) {
  productBusy = value;
  productForm.querySelectorAll('input,textarea,select,button').forEach(el => {el.disabled = value;});
  bundleForm.querySelectorAll('input,textarea,select,button').forEach(el=>{el.disabled=value;});
  getField('productCategory').disabled=value||!!editProductId;
  getField('grantBundleBtn').disabled=value;
  getField('newSingleProductBtn').disabled=value;
  getField('newProductBtn').disabled = value;
  getField('closeManageShopBtn').disabled = value;
  renderManageList();
}
async function reloadManageProducts() {
  manageProducts = await RT.shopCatalog(true);
  renderManageList();
}
manageButton.addEventListener('click', async () => {
  editBundle();
  manageList.replaceChildren();
  if(!manageDialog.open)manageDialog.showModal();
  setProductBusy(true);
  getField('bundleStatus').textContent = 'Loading products…';
  try { await reloadManageProducts(); getField('bundleStatus').textContent = ''; }
  catch { formStatus.textContent = 'Cannot load products. Check your moderator access and connection.'; manageDialog.close(); showToast('Cannot load product manager.'); }
  finally { setProductBusy(false); }
});
getField('closeManageShopBtn').addEventListener('click', () => { if(!productBusy)manageDialog.close(); });
manageDialog.addEventListener('cancel', e => { if(productBusy)e.preventDefault(); });
manageDialog.addEventListener('click', e => { if(e.target === manageDialog && !productBusy)manageDialog.close(); });
getField('newProductBtn').addEventListener('click', () => editBundle());
getField('newSingleProductBtn').addEventListener('click', () => editProduct());
getField('cancelProductBtn').addEventListener('click', () => editBundle());
const codeText=row=>[row?.style_html||'',row?.style_css||''].filter(Boolean).join('\n\n');
function editableCode(row){return codeText(row?.category==='cards'?RTCosmetics.readCardFrame(row).outer:row);}
function tileEditorFields(row){
 const frame=RTCosmetics.readCardFrame(row?.category==='cards'?row:null);
 const controls=(type,t,label,description)=>{
  const input=(key,title,min,max)=>'<label>'+title+'<input type="number" data-tile-prop="'+key+'" min="'+min+'" max="'+max+'" step="1" value="'+t[key]+'"></label>';
  return '<details class="rt-tile-editor" data-tile-editor="'+type+'" '+(t.style_html||t.style_css||t.image_url?'open':'')+'><summary>'+label+'</summary><div class="rt-tile-editor-body"><small class="rt-bundle-hint">'+description+' Target: <code>.rt-profile-'+type+'</code>.</small>'+
   '<label>Decoration image (optional)<input type="url" data-tile-prop="image_url" maxlength="2048" placeholder="https://…" value="'+escapeHtml(t.image_url)+'"></label><input type="file" data-tile-file accept="image/png,image/jpeg,image/webp,image/gif" aria-label="Upload '+label.toLowerCase()+' image">'+
   '<div class="rt-tile-placement">'+input('top','Top (px)',-100,100)+input('x','Horizontal offset (px)',-100,100)+input('width','Width (%)',10,200)+input('height','Height (px, 0 = auto)',0,150)+'</div>'+
   '<label>Image fit<select data-tile-prop="fit"><option value="contain" '+(t.fit==='contain'?'selected':'')+'>Keep proportions</option><option value="stretch" '+(t.fit==='stretch'?'selected':'')+'>Stretch to fit</option></select></label>'+
   '<label>Code (HTML / CSS / SVG)<textarea data-tile-code rows="8" maxlength="50000" spellcheck="false" placeholder="Paste independent tile code here.">'+escapeHtml(codeText(t))+'</textarea></label></div></details>';
 };
 return '<small class="rt-bundle-hint">Decorate the wide status tile and the small statistics tiles independently. Position and size controls affect only the chosen group.</small>'+
  controls('awards',frame.awards,'Status & awards (wide tile)','Only the long status and awards tile.')+controls('stat',frame.stat,'Statistics (four tiles)','The same decoration is fitted to each statistic tile.');
}
function readTileEditor(root,type){
 const editor=root.querySelector('[data-tile-editor="'+type+'"]');if(!editor)return {};
 const tile=RTCosmetics.splitCode(editor.querySelector('[data-tile-code]').value);
 for(const input of editor.querySelectorAll('[data-tile-prop]'))tile[input.dataset.tileProp]=input.value;
 return tile;
}
function formCode(category,root,input){
 const outer=RTCosmetics.splitCode(input);
 return category==='cards'?RTCosmetics.writeCardFrame(outer,readTileEditor(root,'awards'),readTileEditor(root,'stat')):outer;
}
const codedCategories=['cards','effects','notifications','nameplates'];
let legacyPreviewTimer=0,legacyPreviewToken=0;
function renderLegacyCodePreview(){
 const category=getField('productCategory').value;
 if(productForm.hidden||!codedCategories.includes(category)||!window.RTCosmetics)return;
 const token=++legacyPreviewToken;
 const part={category,...formCode(category,productForm,getField('productCode').value),asset_url:category==='cards'?getField('productAssetUrl').value:''};
 // Both the image and the isolated code can be previewed together.
 if(category==='effects')refreshProductImage();
 const warning=getField('productCodeWarning');try{RTCosmetics.validate(part);warning.textContent='';}catch(err){warning.textContent=err.message;}
 const target=getField('productCodePreview'),context=previewContextFor(part);
 RTCosmetics.renderPreview(target,[part],hoverProfile,context);
 fetchHoverProfile().then(profile=>{if(token===legacyPreviewToken&&!productForm.hidden)RTCosmetics.renderPreview(target,[part],profile,context);}).catch(()=>{});
}
function updateAssetFields(){
  const category=getField('productCategory').value,avatar=category==='avatars',coded=codedCategories.includes(category);
  getField('productAvatarPairFields').hidden=!avatar;
  getField('productGenericAssetFields').hidden=avatar||(coded&&category!=='cards');
  getField('productCodeFields').hidden=!coded;
  getField('legacyCardNote').hidden=category!=='cards';getField('productTileFields').hidden=category!=='cards';getField('productCodeLabel').textContent=category==='cards'?'Outer frame code (HTML / CSS / SVG)':'Code (HTML / CSS / SVG)';productForm.querySelector('[data-presentation-target="productImageUrl"]').textContent=category==='effects'?'Presentation':'Presentation image';
  getField('productCodeTarget').textContent=({cards:'.rt-profile-frame',effects:'.rt-profile-effect',notifications:'.rt-notification',nameplates:'.rt-nameplate'})[category]||'';
  renderLegacyCodePreview();
}
for(const id of ['productCode','productAssetUrl'])getField(id).addEventListener('input',()=>{clearTimeout(legacyPreviewTimer);legacyPreviewTimer=setTimeout(renderLegacyCodePreview,100);});
getField('productCategory').addEventListener('change',updateAssetFields);
getField('productTileFields').addEventListener('input',()=>{clearTimeout(legacyPreviewTimer);legacyPreviewTimer=setTimeout(renderLegacyCodePreview,100);});
getField('productTileFields').addEventListener('change',e=>{if(e.target.matches('[data-tile-prop]'))renderLegacyCodePreview();});
for (const id of ['productImageUrl','productAssetUrl','productSquareUrl','productRoundUrl','productCategory']) getField(id).addEventListener(id==='productCategory'?'change':'input', refreshProductImage);
for (const [fileId,urlId] of [['productAssetFile','productAssetUrl'],['productSquareFile','productSquareUrl'],['productRoundFile','productRoundUrl']]) {
  getField(fileId).addEventListener('change', async () => {
    const file = getField(fileId).files[0];
    if(!file || productBusy)return;
    setProductBusy(true);formStatus.textContent='Uploading image…';
    try {
      getField(urlId).value = await RT.uploadShopImage(file);
      refreshProductImage();renderLegacyCodePreview();formStatus.textContent = 'Image uploaded. Save the product to publish your changes.';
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
  const code=codedCategories.includes(category)?formCode(category,productForm,getField('productCode').value):{style_html:'',style_css:''};
  const assetUrl = category==='cards'?getField('productAssetUrl').value.trim():'';
  try{RTCosmetics.validate({category,...code});}catch(err){formStatus.textContent=err.message;return;}
  if(codedCategories.includes(category)&&getField('productPublished').checked&&!(code.style_html||code.style_css||(category==='cards'&&assetUrl))){formStatus.textContent=category==='cards'?'Add a frame image or code before publishing, or save as hidden.':'Add cosmetic code before publishing, or save as hidden.';return;}
  const squareUrl=avatar?getField('productSquareUrl').value.trim():'';
  const roundUrl=avatar?getField('productRoundUrl').value.trim():'';
  if(avatar&&getField('productPublished').checked&&(!squareUrl||!roundUrl)){formStatus.textContent='Upload both square and round frames before publishing.';return;}
  if(!name||!Number.isInteger(price)||price<0||price>100000000||(imageUrl&&!safeUrl(imageUrl))||(assetUrl&&!safeUrl(assetUrl))||(squareUrl&&!safeUrl(squareUrl))||(roundUrl&&!safeUrl(roundUrl))) {
    formStatus.textContent='Enter a name, valid price and HTTPS image links.';return;
  }
  const presentation=category==='effects'?normalizeEffectPresentation(getField('productEffectPresentation').value):{};
  if(presentation.enabled)try{RTCosmetics.validate(presentationEffectRow(code,presentation));}catch(err){formStatus.textContent=err.message;return;}
  const payload = {name,price,category,...code,presentation,description:getField('productDescription').value.trim(),image_url:imageUrl,asset_url:assetUrl,avatar_square_url:squareUrl,avatar_round_url:roundUrl,featured:getField('productFeatured').checked,published:getField('productPublished').checked};
  setProductBusy(true);formStatus.textContent='Saving product…';
  try {
    const row = await RT.saveShopProduct(editProductId,payload);
    editProductId = row.id;
    if(row.bundle_id)manageExpandedBundleId=row.bundle_id;else manageStandaloneExpanded=true;
    getField('deleteProductBtn').hidden=false;
    getField('productFormTitle').textContent='Edit product';
    manageProducts = [row,...manageProducts.filter(item=>item.id!==row.id)];
    formStatus.textContent = row.published ? 'Saved and published to the shop.' : 'Saved as hidden.';
    await refreshCatalog();
  } catch (err) { console.error('Shop product save failed',err); formStatus.textContent='Could not save product. Check the image links, required fields and moderator access, then try again.'; }
  finally { setProductBusy(false); }
});

const componentDefs=[
 {id:'avatars',label:'Avatar Decorations',files:[['avatar_square_url','Square frame'],['avatar_round_url','Round frame']]},
 {id:'cards',label:'Profile Card Frames',target:'.rt-profile-frame',hint:'Add a transparent outer frame image, HTML/CSS/SVG code, or both. The tile decorations below are independent of the perimeter.'},
 {id:'effects',label:'Profile Effects',target:'.rt-profile-effect',hint:'Profile page background only.'},
 {id:'notifications',label:'Notification Cards',target:'.rt-notification',hint:'Notification card template. The actual avatar, frame, name, message and time are filled automatically.'},
 {id:'nameplates',label:'Nameplates',target:'.rt-nameplate',hint:'The actual display name replaces the sample nickname in your code.'}
];
const grantForm=getField('grantBundleForm');
let bundlePreviewProfile=null,bundlePreviewTimer=0,grantRecipient=null,grantSearchTimer=0,grantVersion=0;
const bundleFiles=new Map();
function purgeBundleFiles(){for(const f of bundleFiles.values())URL.revokeObjectURL(f.url);bundleFiles.clear();}
function fileFields(key,label,value=''){
 return '<div class="rt-bundle-file-row"><label>'+label+'</label><input type="url" data-bundle-url="'+key+'" maxlength="2048" placeholder="https://…" value="'+escapeHtml(value)+'"><input type="file" data-bundle-file="'+key+'" accept="image/png,image/jpeg,image/webp,image/gif"><small data-file-caption="'+key+'"></small></div>';
}
function componentFields(def,part,checked){
 const id=def.id;
 return '<section class="rt-bundle-component" data-component="'+id+'"><header><label><input type="checkbox" data-component-enabled '+(checked?'checked':'')+'> '+def.label+'</label></header><div class="rt-bundle-component-inputs" '+(!checked?'hidden':'')+'><div class="rt-product-fields"><div><label>Name</label><input data-part-name maxlength="100" placeholder="Item name" value="'+escapeHtml(part?.name||'')+'"></div><div><label>Price (Thorns)</label><input type="number" data-part-price min="0" max="100000000" step="1" value="'+(part?.price??0)+'"></div></div>'+
 '<input type="hidden" data-part-description value="'+escapeHtml(part?.description||'')+'"><div class="rt-presentation-field"><input type="hidden" id="presentation-'+id+'" data-bundle-url="'+id+':image_url" value="'+escapeHtml(part?.image_url||'')+'">'+(id==='effects'?'<input type="hidden" data-effect-presentation value="'+escapeHtml(JSON.stringify(part?.presentation||{}))+'"><div class="rt-presentation-thumb" data-part-presentation="'+id+'" hidden></div>':'<img class="rt-presentation-thumb" data-part-presentation="'+id+'" alt="" hidden>')+'<button type="button" class="rt-btn rt-btn-ghost" data-presentation-target="presentation-'+id+'">'+(id==='effects'?'Presentation':'Presentation image')+'</button></div>'+ 
 (def.files?def.files.map(([key,label])=>fileFields(id+':'+key,label,part?.[key])).join(''):
  '<small class="rt-bundle-hint">'+def.hint+' Style target: <code>'+escapeHtml(def.target)+'</code></small>'+(id==='cards'?fileFields(id+':asset_url','Profile frame image (optional)',part?.asset_url):'')+'<label>'+(id==='cards'?'Outer frame code (HTML / CSS / SVG)':'Code (HTML / CSS / SVG)')+'</label><textarea data-part-code rows="12" maxlength="50000" spellcheck="false" placeholder="Paste HTML, CSS, inline SVG, or any combination. Style tags are optional.">'+escapeHtml(editableCode(part))+'</textarea>'+(id==='cards'?tileEditorFields(part):'')+'<p class="rt-card-desc" data-part-code-warning role="status" hidden></p>')+'</div></section>';
}
function currentParts(useLocal=true){
 const rows=[];
 for(const node of bundleForm.querySelectorAll('[data-component]')){
  if(!node.querySelector('[data-component-enabled]').checked)continue;
  const category=node.dataset.component;
  const part={category,name:node.querySelector('[data-part-name]').value.trim(),price:node.querySelector('[data-part-price]').valueAsNumber,description:node.querySelector('[data-part-description]')?.value||'',...(codedCategories.includes(category)?formCode(category,node,node.querySelector('[data-part-code]')?.value||''):{style_html:'',style_css:''})};
  for(const input of node.querySelectorAll('[data-bundle-url]')){
   const key=input.dataset.bundleUrl,field=key.split(':')[1];part[field]=(useLocal&&bundleFiles.get(key)?.url)||input.value.trim();
  }
  if(category==='cards')part.asset_url||='';
  if(category==='effects')part.presentation=normalizeEffectPresentation(node.querySelector('[data-effect-presentation]')?.value);
  rows.push(part);
 }
 return rows;
}
function currentBundle(useLocal=true){
 return {name:getField('bundleName').value.trim(),price:getField('bundlePrice').valueAsNumber,description:getField('bundleDescription').value.trim(),image_url:(useLocal&&bundleFiles.get('cover')?.url)||getField('bundleCoverUrl').value.trim(),featured:getField('bundleFeatured').checked,published:getField('bundlePublished').checked};
}
function renderBundlePreview(){
 if(bundleForm.hidden||!window.RTCosmetics)return;
 const parts=currentParts();
 let warning='';
 for(const el of bundleForm.querySelectorAll('[data-part-code-warning]')){el.textContent='';el.hidden=true;}
 for(const p of parts)if(p.style_html||p.style_css)try{RTCosmetics.validate(p);}catch(e){const msg=(SHOP_CATEGORIES.find(category=>category.id===p.category)?.label||p.category)+': '+e.message;const inline=bundleForm.querySelector('[data-component="'+p.category+'"] [data-part-code-warning]');if(inline){inline.textContent=e.message;inline.hidden=false;}if(!warning)warning=msg;}
 getField('bundlePreviewWarning').textContent=warning;
 const contexts=[['bundleAvatarPreview','avatar-shapes'],['bundleProfilePreview','profile-card'],['bundleEffectPreview','effect-only'],['bundleNotificationPreview','notifications'],['bundleNameplatePreview','nameplate-only'],['bundlePostPreview','post']];
 for(const [id,context] of contexts)RTCosmetics.renderPreview(getField(id),parts,bundlePreviewProfile,context);
 for(const p of parts){const thumb=bundleForm.querySelector('[data-part-presentation="'+p.category+'"]');if(thumb){
  if(p.category==='effects'){thumb.hidden=!hasEffectPresentation(p)&&!safeUrl(p.image_url);if(!drawEffectPresentation(thumb,p))setProductThumbnail(thumb,p);}
  else{const url=safeUrl(p.image_url);thumb.hidden=!url;if(url)thumb.src=url;else thumb.removeAttribute('src');}
 }}
 const cover=currentBundle().image_url;
 const img=getField('bundleCoverPreview');
 if(cover&&(safeUrl(cover)||cover.startsWith('blob:'+location.origin+'/'))){img.src=cover;img.hidden=false;}else{img.removeAttribute('src');img.hidden=true;}
}
// A failed external tile image is different from invalid cosmetic code.
document.addEventListener('rt-cosmetic-image-error',e=>{
 const message='Tile decoration image could not load. Check the HTTPS image URL.';
 if(e.target.closest('#productCodePreview')){const warning=getField('productCodeWarning');if(!warning.textContent)warning.textContent=message;}
 if(e.target.closest('#bundleProfilePreview')){const warning=bundleForm.querySelector('[data-component="cards"] [data-part-code-warning]');if(warning&&!warning.textContent){warning.textContent=message;warning.hidden=false;}}
});
function scheduleBundlePreview(){clearTimeout(bundlePreviewTimer);bundlePreviewTimer=setTimeout(renderBundlePreview,150);}
// Upload tile artwork into the same moderator-only storage as other product
// images; the independent editor keeps the returned URL until the product saves.
for(const form of [productForm,bundleForm])form.addEventListener('change',async e=>{
 const input=e.target;if(!input.matches('[data-tile-file]')||productBusy)return;
 const file=input.files[0];if(!file)return;
 const status=form===productForm?formStatus:getField('bundleStatus');
 const field=input.closest('[data-tile-editor]').querySelector('[data-tile-prop="image_url"]');
 if(!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)||!file.size||file.size>5*1024*1024){input.value='';status.textContent='Use PNG, JPG, WebP or GIF up to 5 MB.';return;}
 setProductBusy(true);status.textContent='Uploading tile decoration…';
 try{
  field.value=await RT.uploadShopImage(file);
  if(form===productForm)renderLegacyCodePreview();else renderBundlePreview();
  status.textContent='Tile image uploaded. Save to publish your changes.';
 }catch{status.textContent='Tile image upload failed. Try again.';}
 finally{input.value='';setProductBusy(false);}
});
function editBundle(item=null){
 if(productBusy)return;
 purgeBundleFiles();
 editProductId=item?.id||null;
 manageExpandedBundleId=item?.id||null;manageStandaloneExpanded=false;
 productForm.hidden=true;grantForm.hidden=true;bundleForm.hidden=false;
 getField('bundleFormTitle').textContent=item?'Edit bundle':'New bundle';
 getField('bundleName').value=item?.name||'';
 getField('bundlePrice').value=item?.price??0;
 getField('bundleDescription').value=item?.description||'';
 getField('bundleCoverUrl').value=item?.image_url||'';
 getField('deleteBundleBtn').hidden=!item;
 getField('bundleFeatured').checked=!!item?.featured;
 getField('bundlePublished').checked=item?item.published:true;
 getField('bundleStatus').textContent='';
 const children=manageProducts.filter(x=>x.bundle_id===item?.id&&x.bundle_active!==false&&!x.archived_at);
 getField('bundleParts').innerHTML=componentDefs.map(def=>{const part=children.find(x=>x.category===def.id);return componentFields(def,part,children.length?!!part:true);}).join('');
 bundleForm.querySelectorAll('[data-component-enabled]').forEach(check=>check.addEventListener('change',()=>{check.closest('[data-component]').querySelector('.rt-bundle-component-inputs').hidden=!check.checked;scheduleBundlePreview();}));
 renderManageList();renderBundlePreview();
 fetchHoverProfile().then(profile=>{bundlePreviewProfile=profile;renderBundlePreview();});
}
bundleForm.addEventListener('input',e=>{
 const key=e.target.dataset.bundleUrl;
 if(key&&bundleFiles.has(key)){URL.revokeObjectURL(bundleFiles.get(key).url);bundleFiles.delete(key);const f=bundleForm.querySelector('[data-bundle-file="'+key+'"]');if(f)f.value='';}
 scheduleBundlePreview();
});
bundleForm.addEventListener('change',e=>{
 const key=e.target.dataset.bundleFile;
 if(!key)return;
 const file=e.target.files[0];if(!file)return;
 if(!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)||file.size>5*1024*1024||!file.size){e.target.value='';getField('bundleStatus').textContent='Use PNG, JPG, WebP or GIF up to 5 MB.';return;}
 if(bundleFiles.has(key))URL.revokeObjectURL(bundleFiles.get(key).url);
 bundleFiles.set(key,{file,url:URL.createObjectURL(file)});getField('bundleStatus').textContent='Image ready for preview. It will upload when you save.';
 renderBundlePreview();
});
getField('cancelBundleBtn').addEventListener('click',()=>editBundle());
bundleForm.addEventListener('submit',async e=>{
 e.preventDefault();if(productBusy)return;
 const bundle=currentBundle(false),parts=currentParts(false),previewParts=currentParts(true);
 const status=getField('bundleStatus');
 const validPrice=n=>Number.isInteger(n)&&n>=0&&n<=100000000;
 if(!bundle.name||!validPrice(bundle.price)||(!bundleFiles.has('cover')&&bundle.image_url&&!safeUrl(bundle.image_url))||!parts.length){status.textContent='Enter a bundle name, valid price, and at least one component.';return;}
 for(const p of parts){
  if(!p.name||!validPrice(p.price)){status.textContent='Enter a name and a valid price for every included component.';return;}
  const preview=previewParts.find(x=>x.category===p.category);
  for(const field of ['image_url','asset_url','avatar_square_url','avatar_round_url'])if(p[field]&&!safeUrl(p[field])&&!bundleFiles.has(p.category+':'+field)){status.textContent='Image links must use HTTPS.';return;}
  if(bundle.published&&((p.category==='avatars'&&(!preview.avatar_square_url||!preview.avatar_round_url))||(p.category==='cards'&&!preview.asset_url&&!(p.style_html.trim()||p.style_css.trim()))||(['effects','notifications','nameplates'].includes(p.category)&&!(p.style_html.trim()||p.style_css.trim())))){status.textContent='Complete all included components before publishing, or save as hidden.';return;}
  try{RTCosmetics.validate(p);if(hasEffectPresentation(p))RTCosmetics.validate(presentationEffectRow(p,p.presentation));}catch(err){status.textContent=err.message;return;}
 }
 setProductBusy(true);status.textContent='Uploading images and saving the bundle…';
 try{
  for(const [key,value] of bundleFiles){
   if(key==='cover'){bundle.image_url=await RT.uploadShopImage(value.file);continue;}
   const [cat,field]=key.split(':');const part=parts.find(p=>p.category===cat);
   if(part)part[field]=await RT.uploadShopImage(value.file);
  }
  const id=await RT.saveShopBundle(editProductId,bundle,parts);
  await reloadManageProducts();await refreshCatalog();
  const saved=manageProducts.find(p=>p.id===id);
  setProductBusy(false);editBundle(saved||null);
  status.textContent=bundle.published?'Bundle and components published to their categories.':'Bundle and components saved as hidden.';
 }catch(err){status.textContent='Could not save the bundle. Check the images, code and moderator access.';}
 finally{setProductBusy(false);}
});
function staffSellable(item){
 if(item.category==='bundles'){const parts=manageProducts.filter(p=>p.bundle_id===item.id&&p.bundle_active!==false&&!p.archived_at);return !!parts.length&&parts.every(sellable);}
 return sellable(item);
}
function openGrantBundle(){
 if(productBusy)return;
 bundleForm.hidden=true;productForm.hidden=true;grantForm.hidden=false;editProductId=null;renderManageList();
 const select=getField('grantBundleSelect');select.replaceChildren(new Option('Select a product',''));
 for(const item of manageProducts.filter(p=>p.bundle_active!==false&&!p.archived_at&&staffSellable(p)))select.add(new Option(item.name+' · '+(SHOP_CATEGORIES.find(c=>c.id===item.category)?.label||item.category),item.id));
 getField('grantUserSearch').value='';getField('grantUserResults').replaceChildren();getField('grantUserSelected').replaceChildren();getField('grantUserSelected').hidden=true;grantRecipient=null;getField('grantStatus').textContent='';
}
getField('grantBundleBtn').addEventListener('click',openGrantBundle);
getField('cancelGrantBtn').addEventListener('click',()=>editBundle());
getField('grantUserSearch').addEventListener('input',()=>{
 const term=getField('grantUserSearch').value.trim().replace(/^@/,'');const token=++grantVersion;grantRecipient=null;
 getField('grantUserResults').replaceChildren();getField('grantUserSelected').hidden=true;
 clearTimeout(grantSearchTimer);
 if(term.length<2)return;
 grantSearchTimer=setTimeout(async()=>{
  try{
   const matches=await RT.shopRecipients(term,true);
   if(token!==grantVersion||grantForm.hidden)return;
   for(const match of matches){
    const row=document.createElement('button');row.type='button';row.className='rt-gift-user';row.append(...giftUserIdentity(match));row.addEventListener('click',()=>{grantRecipient=match;const chosen=getField('grantUserSelected');chosen.replaceChildren(...giftUserIdentity(match));chosen.hidden=false;getField('grantUserResults').replaceChildren();});getField('grantUserResults').append(row);
   }
   if(!matches.length)getField('grantStatus').textContent='No users found.';
  }catch{if(token===grantVersion)getField('grantStatus').textContent='Search unavailable.';}
 },220);
});
grantForm.addEventListener('submit',async e=>{
 e.preventDefault();if(productBusy)return;
 const id=getField('grantBundleSelect').value,status=getField('grantStatus');
 if(!id||!grantRecipient){status.textContent='Select a product and a recipient.';return;}
 const recipient=grantRecipient,product=manageProducts.find(p=>p.id===id);
 if(!await shopConfirm('Give a gift','Give '+(product?.name||'this product')+' to '+(recipient.label||recipient.handle)+' for free?','Give for free'))return;
 if(productBusy||!manageDialog.open||getField('grantBundleSelect').value!==id||grantRecipient?.id!==recipient.id)return;
 setProductBusy(true);grantForm.querySelectorAll('input,select,button').forEach(el=>el.disabled=true);status.textContent='Giving product…';
 try{await RT.shopAcquire(id,recipient.id);status.textContent='Gift granted. No Thorns were spent.';await refreshAvatarInventory();}
 catch{status.textContent='Could not give product. Check moderator access and try again.';}
 finally{grantForm.querySelectorAll('input,select,button').forEach(el=>el.disabled=false);setProductBusy(false);}
});
const presentationDialog=getField('presentationDialog'),presentationForm=getField('presentationForm');
let presentationTarget=null,presentationObjectUrl='',presentationBusy=false,presentationConfigTarget=null,presentationColors=['#13251e','#35162b'],presentationColorStop=0,presentationPreviewTimer=0;
function effectProductCode(){
 const input=presentationTarget?.id==='productImageUrl'?getField('productCode'):presentationTarget?.closest('[data-component]')?.querySelector('[data-part-code]');
 return RTCosmetics.splitCode(input?.value||'');
}
function readPresentationConfig(){
 return normalizeEffectPresentation({enabled:getField('effectPresentationEnabled').checked,useProductCode:getField('effectUseProductCode').checked,...RTCosmetics.splitCode(getField('effectPresentationCode').value),background:getField('effectPresentationBackground').value,color1:presentationColors[0],color2:presentationColors[1],angle:getField('effectGradientAngle').valueAsNumber});
}
function syncPresentationControls(){
 const effect=!!presentationConfigTarget,active=effect&&getField('effectPresentationEnabled').checked,bg=getField('effectPresentationBackground').value;
 getField('effectPresentationSettings').hidden=!effect;getField('effectPresentationControls').hidden=!active;
 getField('effectCustomCodeFields').hidden=!active||getField('effectUseProductCode').checked;
 getField('effectPresentationColors').hidden=!active||bg==='image';getField('effectGradientFields').hidden=bg!=='gradient';
 presentationDialog.querySelector('[data-effect-stop="2"]').hidden=bg!=='gradient';
 if(bg!=='gradient')presentationColorStop=0;
 getField('presentationImageFields').hidden=active&&bg!=='image';getField('clearPresentation').hidden=active&&bg!=='image';
 getField('presentationTitle').textContent=effect?'Effect presentation':'Presentation image';
 getField('applyPresentationBtn').textContent=effect?'Apply presentation':'Apply image';
 syncColorPicker();
}
function refreshPresentationPreview(){
 if(presentationObjectUrl)URL.revokeObjectURL(presentationObjectUrl);
 const file=getField('presentationFile').files[0];
 presentationObjectUrl=file?URL.createObjectURL(file):'';
 const url=presentationObjectUrl||safeUrl(getField('presentationUrl').value.trim());
 const image=getField('presentationPreview'),stage=getField('effectPresentationPreview'),p=presentationConfigTarget?readPresentationConfig():null;
 stage.hidden=!p?.enabled;image.hidden=!!p?.enabled||!url;
 if(p?.enabled){
  const row={category:'effects',...effectProductCode(),presentation:p,image_url:url};
  try{RTCosmetics.validate(presentationEffectRow(row,p));getField('presentationStatus').textContent=(!presentationEffectRow(row,p).style_html&&!presentationEffectRow(row,p).style_css)?'Add effect code to see the animation.':'';}
  catch(e){getField('presentationStatus').textContent=e.message;}
  drawEffectPresentation(stage,row,url);
  image.removeAttribute('src');
 }else{
  stage.replaceChildren();if(url)image.src=url;else image.removeAttribute('src');
 }
}
function hexHSV(hex){
 const [r,g,b]=hex.slice(1).match(/../g).map(s=>parseInt(s,16)/255),v=Math.max(r,g,b),d=v-Math.min(r,g,b);
 let h=!d?0:v===r?(g-b)/d:v===g?(b-r)/d+2:(r-g)/d+4;
 return {h:(h*60+360)%360,s:v?d/v:0,v};
}
function hsvHEX(h,s,v){
 const f=n=>{const k=(n+h/60)%6;return Math.round(255*(v-v*s*Math.max(0,Math.min(k,4-k,1)))).toString(16).padStart(2,'0');};
 return '#'+f(5)+f(3)+f(1);
}
function syncColorPicker(){
 const hex=presentationColors[presentationColorStop],{h,s,v}=hexHSV(hex);
 getField('effectColorHex').value=hex;getField('effectColorNative').value=hex;getField('effectColorBrightness').value=Math.round(v*100);
 const wheel=getField('effectColorWheel'),marker=wheel.querySelector('.rt-effect-color-marker');
 wheel.style.setProperty('--wheel-dim',1-v);marker.style.left=(50+50*s*Math.sin(h*Math.PI/180))+'%';marker.style.top=(50-50*s*Math.cos(h*Math.PI/180))+'%';
 for(const button of presentationDialog.querySelectorAll('[data-effect-stop]')){const i=Number(button.dataset.effectStop)-1;button.style.setProperty('--stop-color',presentationColors[i]);button.setAttribute('aria-pressed',String(i===presentationColorStop));}
}
function setPresentationColor(hex){if(!HEX_COLOR.test(hex))return;presentationColors[presentationColorStop]=hex;syncColorPicker();refreshPresentationPreview();}
const wheel=getField('effectColorWheel');
function pickWheel(e){const rect=wheel.getBoundingClientRect(),dx=e.clientX-rect.left-rect.width/2,dy=e.clientY-rect.top-rect.height/2,h=(Math.atan2(dx,-dy)*180/Math.PI+360)%360,s=Math.min(1,Math.hypot(dx,dy)/(rect.width/2));setPresentationColor(hsvHEX(h,s,getField('effectColorBrightness').valueAsNumber/100));}
wheel.addEventListener('pointerdown',e=>{wheel.setPointerCapture(e.pointerId);pickWheel(e);});
wheel.addEventListener('pointermove',e=>{if(wheel.hasPointerCapture(e.pointerId))pickWheel(e);});
for(const button of presentationDialog.querySelectorAll('[data-effect-stop]'))button.addEventListener('click',()=>{presentationColorStop=Number(button.dataset.effectStop)-1;syncColorPicker();});
getField('effectColorNative').addEventListener('input',e=>setPresentationColor(e.target.value));
getField('effectColorHex').addEventListener('change',e=>{setPresentationColor(e.target.value.trim());syncColorPicker();});
getField('effectColorBrightness').addEventListener('input',e=>{const {h,s}=hexHSV(presentationColors[presentationColorStop]);setPresentationColor(hsvHEX(h,s,e.target.valueAsNumber/100));});
for(const id of ['effectPresentationEnabled','effectUseProductCode','effectPresentationBackground'])getField(id).addEventListener('change',()=>{syncPresentationControls();refreshPresentationPreview();});
getField('effectGradientAngle').addEventListener('input',refreshPresentationPreview);
getField('effectPresentationCode').addEventListener('input',()=>{clearTimeout(presentationPreviewTimer);presentationPreviewTimer=setTimeout(refreshPresentationPreview,120);});
manageDialog.addEventListener('click',e=>{
 const button=e.target.closest('[data-presentation-target]');if(!button||productBusy)return;
 const target=getField(button.dataset.presentationTarget);if(!target)return;
 presentationTarget=target;getField('presentationUrl').value=target.value;getField('presentationFile').value='';
 presentationConfigTarget=target.id==='productImageUrl'&&getField('productCategory').value==='effects'?getField('productEffectPresentation'):target.closest('[data-component="effects"]')?.querySelector('[data-effect-presentation]')||null;
 if(presentationConfigTarget){let raw={};try{raw=JSON.parse(presentationConfigTarget.value||'{}');}catch{}const p=normalizeEffectPresentation(raw);
  getField('effectPresentationEnabled').checked=Object.hasOwn(raw,'enabled')?p.enabled:true;getField('effectUseProductCode').checked=p.useProductCode;
  getField('effectPresentationCode').value=[p.style_html,p.style_css].filter(Boolean).join('\n\n');getField('effectPresentationBackground').value=raw.background|| (target.value?'image':'solid');
  presentationColors=[p.color1,p.color2];presentationColorStop=0;getField('effectGradientAngle').value=p.angle;
 }
 getField('presentationStatus').textContent='';syncPresentationControls();presentationDialog.showModal();refreshPresentationPreview();
});
getField('presentationUrl').addEventListener('input',()=>{getField('presentationFile').value='';refreshPresentationPreview();});
getField('presentationFile').addEventListener('change',refreshPresentationPreview);
getField('clearPresentation').addEventListener('click',()=>{getField('presentationUrl').value='';getField('presentationFile').value='';refreshPresentationPreview();});
getField('closePresentation').onclick=()=>{if(!presentationBusy)presentationDialog.close();};
presentationDialog.addEventListener('cancel',e=>{if(presentationBusy)e.preventDefault();});
presentationDialog.addEventListener('close',()=>{clearTimeout(presentationPreviewTimer);if(presentationObjectUrl)URL.revokeObjectURL(presentationObjectUrl);presentationObjectUrl='';presentationTarget=null;presentationConfigTarget=null;getField('effectPresentationPreview').replaceChildren();});
presentationForm.addEventListener('submit',async e=>{
 e.preventDefault();if(!presentationTarget||presentationBusy)return;
 const target=presentationTarget,p=presentationConfigTarget?readPresentationConfig():null,file=(!p?.enabled||p.background==='image')?getField('presentationFile').files[0]:null,status=getField('presentationStatus');
 let url=getField('presentationUrl').value.trim();
 if(!file&&url&&!safeUrl(url)){status.textContent='Use a valid HTTPS image URL.';return;}
 if(p?.enabled){try{RTCosmetics.validate(presentationEffectRow(effectProductCode(),p));}catch(e){status.textContent=e.message;return;}
  if(p.background==='image'&&!url&&!file){status.textContent='Choose a background image or another background.';return;}
 }
 if(file&&(!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)||!file.size||file.size>5*1024*1024)){status.textContent='Use PNG, JPG, WebP or GIF up to 5 MB.';return;}
 presentationBusy=true;presentationForm.querySelectorAll('input,button,select,textarea').forEach(x=>x.disabled=true);
 try{
  if(file){status.textContent='Uploading…';url=await RT.uploadShopImage(file);}
  if(presentationConfigTarget)presentationConfigTarget.value=JSON.stringify(p);
  target.value=url;target.dispatchEvent(new Event('input',{bubbles:true}));
  refreshProductImage();renderBundlePreview();presentationDialog.close();
 }catch{status.textContent='Could not apply presentation. Try again.';}
 finally{presentationBusy=false;presentationForm.querySelectorAll('input,button,select,textarea').forEach(x=>x.disabled=false);}
});
async function archiveSelected(){
 if(productBusy||!editProductId)return;
 const item=manageProducts.find(p=>p.id===editProductId);if(!item)return;
 if(!await shopConfirm('Delete product?','Delete '+item.name+' from the shop?'+(item.category==='bundles'?' All components will also be removed from sale.':'')+' Existing owners keep their cosmetics.','Delete'))return;
 if(productBusy||!manageDialog.open||editProductId!==item.id)return;
 setProductBusy(true);
 try{await RT.shopStaffArchive(item.id);await reloadManageProducts();await refreshCatalog();await refreshAvatarInventory();setProductBusy(false);editBundle();showToast('Product removed from the shop.');}
 catch{showToast('Could not delete the product.');}finally{setProductBusy(false);}
}
getField('deleteBundleBtn').onclick=archiveSelected;
getField('deleteProductBtn').onclick=archiveSelected;
manageDialog.addEventListener('close',()=>{purgeBundleFiles();grantVersion++;clearTimeout(grantSearchTimer);});


/* Shared, moderator-managed collection carousel. */
const defaultBanner={id:'default',title:'Custom Cosmetics',description:'Find your style and preview decorations for your avatar, profile and nameplate before unlocking them.',image_url:'',bundle_id:null,bundle_ids:[],published:true,sort_order:0};
let bannerSlides=[],bannerIndex=0,bannerRequest=0;
const shopHero=getField('shopHero'),heroTrack=getField('heroTrack'),bannerDialog=getField('manageBannerDialog'),bannerForm=getField('bannerSlideForm');
let activeBannerSlide=heroTrack.firstElementChild,bannerMotion=null;
const bannerSlideTemplate=activeBannerSlide.cloneNode(true);
const bannerTitleInput=getField('bannerTitleInput'),bannerDescriptionInput=getField('bannerDescriptionInput'),bannerImageUrl=getField('bannerImageUrl'),bannerImageFile=getField('bannerImageFile'),bannerBundleChoices=getField('bannerBundleSelect'),bannerOrderInput=getField('bannerOrderInput'),bannerPublishedInput=getField('bannerPublishedInput'),bannerStatus=getField('bannerFormStatus');
const bannerTitleCode=getField('bannerTitleCode'),bannerDescriptionCode=getField('bannerDescriptionCode'),bannerCodeStatus=getField('bannerCodeStatus');
let bannerAdminSlides=[],bannerAdminCatalog=[],bannerSelectedIds=[],bannerEditId=null,bannerFile=null,bannerFilePreview='',bannerBusy=false,bannerReady=false;
function slideBundleIds(slide){
  const ids=Array.isArray(slide?.bundle_ids)&&slide.bundle_ids.length?slide.bundle_ids:[slide?.bundle_id];
  return [...new Set(ids.filter(validItemId))].slice(0,50);
}
function bannerCollectionItems(bundleIds,catalog){
  const ids=Array.isArray(bundleIds)?bundleIds:[bundleIds];
  return [...new Set(ids)].map(id=>catalog.find(row=>row.id===id&&row.category==='bundles'&&row.bundle_active!==false&&!row.archived_at)).filter(Boolean);
}
function setBannerImage(el,url){
  if(url){el.src=url;el.hidden=false;}else{el.removeAttribute('src');el.hidden=true;}
}
function drawBannerProducts(el,bundleIds,catalog,interactive=true){
  const scroll=el.scrollLeft;
  const items=bannerCollectionItems(bundleIds,catalog);el.replaceChildren();el.hidden=!items.length;
  for(const item of items){
    const button=document.createElement(interactive?'button':'div');
    button.className='rt-banner-product';
    if(interactive){button.type='button';button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-label','Preview '+item.name);button.addEventListener('click',()=>openPreview(item.id));}
    const thumb=document.createElement('span');thumb.className='rt-banner-thumb';
    const name=document.createElement('strong');name.textContent=item.name;
    const price=document.createElement('span');price.className='rt-banner-item-price';price.textContent=item.price+' Thorns';
    button.append(thumb,name,price);el.append(button);
    if(drawEffectPresentation(thumb,item))continue;
    const url=safeUrl(item.image_url||item.asset_url||item.avatar_square_url||item.avatar_round_url);
    if(url){const img=document.createElement('img');img.src=url;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';thumb.append(img);}
    else if(window.RTCosmetics){
      const live=document.createElement('div');live.className='rt-banner-thumb-live';thumb.append(live);
      const parts=cosmeticParts(item,catalog);
      RTCosmetics.renderPreview(live,parts,hoverProfile,previewContextFor(item));
      fetchHoverProfile().then(profile=>{if(live.isConnected)RTCosmetics.renderPreview(live,parts,profile,previewContextFor(item));});
    }
  }
  el.scrollLeft=scroll;
}
function renderBannerCopy(slide,title,description){
  const titleText=slide.title||'Collection name',descriptionText=slide.description||'';
  if(!window.RTCosmetics?.renderBannerText(title,slide.title_code,titleText,'title')){
    if(titleText===defaultBanner.title){const em=document.createElement('em');em.textContent='Cosmetics';title.replaceChildren('Custom ',em);}else title.textContent=titleText;
  }
  const customDescription=window.RTCosmetics?.renderBannerText(description,slide.description_code,descriptionText,'description');
  if(!customDescription)description.textContent=descriptionText;
  description.hidden=!descriptionText&&!customDescription;
}
function bannerCodeDraft(){
  return {title_code:bannerTitleCode.value.trim(),description_code:bannerDescriptionCode.value.trim()};
}
function validateBannerCodes(codes){
  for(const [key,label] of [['title_code','Title'],['description_code','Description']]){
    try{if(codes[key])RTCosmetics.validateBannerText(codes[key]);}catch(err){throw Error(label+': '+err.message);}
  }
}
function refreshBannerDraftCopy(){
  const codes=bannerCodeDraft();
  try{validateBannerCodes(codes);bannerCodeStatus.textContent='';}catch(err){bannerCodeStatus.textContent=err.message;}
  renderBannerCopy({title:bannerTitleInput.value.trim(),description:bannerDescriptionInput.value.trim(),...codes},getField('bannerDraftTitle'),getField('bannerDraftDescription'));
}
function paintBannerSlide(stage,slide){
  renderBannerCopy(slide,stage.querySelector('#shopTitle'),stage.querySelector('#heroDescription'));
  const url=safeUrl(slide.image_url);setBannerImage(stage.querySelector('#heroBackground'),url);stage.classList.toggle('has-banner-image',!!url);
  drawBannerProducts(stage.querySelector('#heroProducts'),slideBundleIds(slide),SHOP_CATALOG);
}
function renderBannerNav(slides){
  const nav=getField('heroCarouselNav');nav.hidden=slides.length<2;
  const dots=getField('heroSlideDots');dots.replaceChildren();
  if(slides.length>1)slides.forEach((row,index)=>{
    const dot=document.createElement('button');dot.type='button';dot.className='rt-banner-dot';dot.setAttribute('aria-label','Slide '+(index+1)+': '+row.title);
    if(index===bannerIndex)dot.setAttribute('aria-current','true');
    dot.addEventListener('click',()=>goBanner(index,index>bannerIndex?1:-1));dots.append(dot);
  });
}
function finishBannerMotion(){
  const moving=bannerMotion;if(!moving)return;
  bannerMotion=null;moving.old.remove();
  for(const animation of moving.animations)animation.cancel();
}
function renderShopBanner(){
  finishBannerMotion();
  const slides=bannerSlides.length?bannerSlides:[defaultBanner];
  bannerIndex=Math.max(0,Math.min(bannerIndex,slides.length-1));
  paintBannerSlide(activeBannerSlide,slides[bannerIndex]);renderBannerNav(slides);
}
function goBanner(index,direction){
  const slides=bannerSlides;if(slides.length<2||index<0||index>=slides.length||index===bannerIndex)return;
  finishBannerMotion();
  bannerIndex=index;
  if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||typeof activeBannerSlide.animate!=='function'){
    activeBannerSlide.querySelector('#heroProducts').scrollLeft=0;
    renderShopBanner();return;
  }
  const old=activeBannerSlide,next=bannerSlideTemplate.cloneNode(true);
  const oldHeight=heroTrack.getBoundingClientRect().height;
  // Retire the outgoing slide from the accessibility tree and keep IDs unique.
  old.inert=true;old.setAttribute('aria-hidden','true');
  for(const el of old.querySelectorAll('[id]'))el.removeAttribute('id');
  next.style.alignSelf='start';heroTrack.append(next);activeBannerSlide=next;
  paintBannerSlide(next,slides[index]);renderBannerNav(slides);
  const newHeight=next.getBoundingClientRect().height;next.style.alignSelf='';
  const sign=direction<0?-1:1,options={duration:380,easing:'cubic-bezier(.22,.75,.22,1)',fill:'both'};
  const animations=[
    old.animate([{transform:'translateX(0)'},{transform:'translateX('+(-sign*100)+'%)'}],options),
    next.animate([{transform:'translateX('+(sign*100)+'%)'},{transform:'translateX(0)'}],options)
  ];
  if(Math.abs(oldHeight-newHeight)>1)animations.push(heroTrack.animate([{height:oldHeight+'px'},{height:newHeight+'px'}],options));
  const moving={old,animations};bannerMotion=moving;
  Promise.allSettled(animations.map(animation=>animation.finished)).then(()=>{if(bannerMotion===moving)finishBannerMotion();});
}
async function refreshShopBanner(){
  const request=++bannerRequest;
  try{
    const rows=await RT.shopBannerSlides();
    if(request!==bannerRequest)return;
    const prior=bannerSlides[bannerIndex]?.id;
    bannerSlides=(Array.isArray(rows)?rows:[]).filter(row=>row.published&&typeof row.title==='string');
    const index=bannerSlides.findIndex(row=>row.id===prior);bannerIndex=index>=0?index:Math.min(bannerIndex,Math.max(0,bannerSlides.length-1));renderShopBanner();
  }catch(err){console.warn('Banner could not be refreshed',err);}
}
function stepBanner(step){if(bannerSlides.length<2)return;goBanner((bannerIndex+step+bannerSlides.length)%bannerSlides.length,step);}
getField('heroPrevSlide').addEventListener('click',()=>stepBanner(-1));
getField('heroNextSlide').addEventListener('click',()=>stepBanner(1));
let bannerTouch=null;
shopHero.addEventListener('touchstart',e=>{bannerTouch=e.touches.length===1&&!e.target.closest('.rt-banner-products,button')?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null;},{passive:true});
shopHero.addEventListener('touchend',e=>{if(!bannerTouch)return;const t=e.changedTouches[0];const dx=t.clientX-bannerTouch.x,dy=t.clientY-bannerTouch.y;bannerTouch=null;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.5)stepBanner(dx<0?1:-1);},{passive:true});
shopHero.addEventListener('touchcancel',()=>{bannerTouch=null;},{passive:true});

function clearBannerFile(){if(bannerFilePreview)URL.revokeObjectURL(bannerFilePreview);bannerFilePreview='';bannerFile=null;bannerImageFile.value='';}
function renderBannerEditorList(){
  const list=getField('bannerSlideList');list.replaceChildren();
  for(const slide of bannerAdminSlides.slice().sort((a,b)=>a.sort_order-b.sort_order||String(a.created_at).localeCompare(String(b.created_at))||a.id.localeCompare(b.id))){
    const btn=document.createElement('button');btn.type='button';btn.className='rt-manage-item';btn.classList.toggle('is-selected',slide.id===bannerEditId);btn.disabled=bannerBusy;
    const name=document.createElement('strong');name.textContent=slide.title;const detail=document.createElement('span');detail.textContent='Order '+slide.sort_order+' · '+(slide.published?'Published':'Hidden');btn.append(name,detail);btn.addEventListener('click',()=>editBannerSlide(slide));list.append(btn);
  }
}
function refreshBannerDraft(renderItems=true){
  setBannerImage(getField('bannerDraftImage'),bannerFilePreview||safeUrl(bannerImageUrl.value.trim()));
  refreshBannerDraftCopy();
  if(renderItems)drawBannerProducts(getField('bannerDraftProducts'),bannerSelectedIds,bannerAdminCatalog,false);
}
const bannerBundleSearch=getField('bannerBundleSearch'),bannerBundleToggle=getField('bannerBundleToggle'),bannerBundlePicker=getField('bannerBundlePicker');
let bannerBundleMenuOpen=false;
function availableBannerBundles(){
  return bannerAdminCatalog.filter(row=>row.category==='bundles'&&row.bundle_active!==false&&!row.archived_at);
}
function bannerBundleMatches(query,bundles){
  const q=String(query||'').trim().toLowerCase();
  return bundles.filter(bundle=>!q||String(bundle.name).toLowerCase().includes(q)||String(bundle.id).toLowerCase().includes(q));
}
function setBannerBundleMenu(open){
  bannerBundleMenuOpen=!!open;
  bannerBundleChoices.hidden=!bannerBundleMenuOpen;
  bannerBundleToggle.setAttribute('aria-expanded',String(bannerBundleMenuOpen));
  bannerBundleToggle.setAttribute('aria-label',bannerBundleMenuOpen?'Hide bundles':'Show bundles');
  if(bannerBundleMenuOpen)renderBannerBundleChoices();
}
function renderBannerSelectedBundles(){
  const target=getField('bannerSelectedBundles');
  const bundles=availableBannerBundles();target.replaceChildren();target.hidden=!bannerSelectedIds.length;
  for(const id of bannerSelectedIds){
    const bundle=bundles.find(row=>row.id===id);
    const label=bundle?.name||'Unavailable bundle ('+id+')';
    const chip=document.createElement('span');chip.className='rt-banner-bundle-chip';
    const text=document.createElement('span');text.textContent=label;
    const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','Remove '+label);
    remove.addEventListener('click',()=>setBannerBundleSelected(id,false));
    chip.append(text,remove);target.append(chip);
  }
  getField('bannerBundleCount').textContent=bannerSelectedIds.length+' selected';
}
function setBannerBundleSelected(id,selected){
  if(selected&&!bannerSelectedIds.includes(id)){
    if(!availableBannerBundles().some(row=>row.id===id))return false;
    if(bannerSelectedIds.length>=50){bannerStatus.textContent='Choose up to 50 bundles per collection.';return false;}
    bannerSelectedIds.push(id);
  }else if(!selected)bannerSelectedIds=bannerSelectedIds.filter(value=>value!==id);
  for(const checkbox of bannerBundleChoices.querySelectorAll('input[type=checkbox]'))checkbox.checked=bannerSelectedIds.includes(checkbox.value);
  bannerStatus.textContent='';renderBannerSelectedBundles();refreshBannerDraft();return true;
}
function renderBannerBundleChoices(){
  bannerBundleChoices.replaceChildren();
  const options=bannerBundleMatches(bannerBundleSearch.value,availableBannerBundles());
  for(const bundle of options){
    const label=document.createElement('label');label.className='rt-banner-bundle-option';
    const input=document.createElement('input');input.type='checkbox';input.value=bundle.id;input.checked=bannerSelectedIds.includes(bundle.id);
    const name=document.createElement('span');name.textContent=bundle.name+(bundle.published?'':' (hidden)');
    input.addEventListener('change',()=>{if(!setBannerBundleSelected(bundle.id,input.checked))input.checked=bannerSelectedIds.includes(bundle.id);});
    label.append(input,name);bannerBundleChoices.append(label);
  }
  if(!options.length){const empty=document.createElement('p');empty.className='rt-card-desc';empty.textContent=bannerBundleSearch.value.trim()?'No matching bundle.':'No bundles available.';bannerBundleChoices.append(empty);}
  getField('bannerBundleCount').textContent=bannerSelectedIds.length+' selected';
}
bannerBundleSearch.addEventListener('focus',()=>setBannerBundleMenu(true));
bannerBundleSearch.addEventListener('input',()=>setBannerBundleMenu(true));
bannerBundleToggle.addEventListener('click',()=>{const open=!bannerBundleMenuOpen;setBannerBundleMenu(open);if(open)bannerBundleSearch.focus();});
bannerBundleSearch.addEventListener('keydown',e=>{
  if(e.key!=='Enter')return;
  e.preventDefault();
  const query=bannerBundleSearch.value.trim().toLowerCase();if(!query)return;
  const bundles=availableBannerBundles(),matches=bannerBundleMatches(query,bundles);
  const exactId=bundles.find(row=>row.id.toLowerCase()===query);
  const exactNames=bundles.filter(row=>row.name.toLowerCase()===query);
  const bundle=exactId||(exactNames.length===1?exactNames[0]:matches.length===1?matches[0]:null);
  if(!bundle){setBannerBundleMenu(true);bannerStatus.textContent=matches.length?'Choose a matching bundle from the list.':'Bundle not found. Enter an existing name or ID.';return;}
  if(setBannerBundleSelected(bundle.id,true)){bannerBundleSearch.value='';setBannerBundleMenu(true);}
});
bannerBundlePicker.addEventListener('keydown',e=>{if(e.key==='Escape'&&bannerBundleMenuOpen){e.preventDefault();e.stopPropagation();setBannerBundleMenu(false);}});
document.addEventListener('pointerdown',e=>{if(bannerBundleMenuOpen&&!bannerBundlePicker.contains(e.target))setBannerBundleMenu(false);},true);
bannerDialog.addEventListener('close',()=>setBannerBundleMenu(false));
function editBannerSlide(slide=null){
  clearBannerFile();bannerEditId=slide?.id||null;
  bannerTitleInput.value=slide?.title||'';bannerDescriptionInput.value=slide?.description||'';bannerImageUrl.value=slide?.image_url||'';
  bannerTitleCode.value=slide?.title_code||'';bannerDescriptionCode.value=slide?.description_code||'';getField('bannerCodeDetails').open=!!(bannerTitleCode.value||bannerDescriptionCode.value);
  bannerOrderInput.value=String(slide?.sort_order??Math.min(9999,bannerAdminSlides.length?Math.max(...bannerAdminSlides.map(r=>r.sort_order))+1:0));
  bannerPublishedInput.checked=slide?!!slide.published:true;
  bannerSelectedIds=slideBundleIds(slide);bannerBundleSearch.value='';setBannerBundleMenu(false);renderBannerSelectedBundles();renderBannerBundleChoices();
  getField('deleteBannerSlideBtn').hidden=!slide;bannerStatus.textContent='';renderBannerEditorList();refreshBannerDraft();
}
function setBannerBusy(value){
  bannerBusy=value;if(value)setBannerBundleMenu(false);getField('bannerFields').disabled=value||!bannerReady;
  getField('newBannerSlideBtn').disabled=value||!bannerReady;
  getField('saveBannerSlideBtn').disabled=value||!bannerReady;
  getField('deleteBannerSlideBtn').disabled=value||!bannerReady;
  getField('closeBannerBtn').disabled=value;
  renderBannerEditorList();
}
getField('manageBannerBtn').addEventListener('click',async()=>{
  if(!shopModerator||bannerBusy)return;
  bannerReady=false;bannerAdminSlides=[];bannerAdminCatalog=[];editBannerSlide();setBannerBusy(true);bannerStatus.textContent='Loading slides…';bannerDialog.showModal();
  try{const [slides,catalog]=await Promise.all([RT.shopBannerSlides(true),RT.shopCatalog(true)]);bannerAdminSlides=slides;bannerAdminCatalog=catalog.map(catalogProduct);bannerReady=true;editBannerSlide(slides[0]||null);}
  catch(err){console.error(err);bannerStatus.textContent='Could not load banner. Check your connection and moderator access.';}
  finally{setBannerBusy(false);}
});
getField('newBannerSlideBtn').addEventListener('click',()=>{if(!bannerBusy&&bannerReady)editBannerSlide();});
getField('closeBannerBtn').addEventListener('click',()=>{if(!bannerBusy)bannerDialog.close();});
bannerDialog.addEventListener('cancel',e=>{if(bannerBusy)e.preventDefault();});
bannerDialog.addEventListener('click',e=>{if(e.target===bannerDialog&&!bannerBusy)bannerDialog.close();});
bannerDialog.addEventListener('close',clearBannerFile);
bannerImageFile.addEventListener('change',()=>{
  const file=bannerImageFile.files[0];if(!file)return;
  if(!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)||!file.size||file.size>5*1024*1024){clearBannerFile();bannerStatus.textContent='Choose PNG, JPG, WebP or GIF up to 5 MB.';refreshBannerDraft();return;}
  if(bannerFilePreview)URL.revokeObjectURL(bannerFilePreview);bannerFile=file;bannerFilePreview=URL.createObjectURL(file);bannerImageUrl.value='';bannerStatus.textContent='';refreshBannerDraft(false);
});
bannerImageUrl.addEventListener('input',()=>{clearBannerFile();refreshBannerDraft(false);});
for(const el of [bannerTitleInput,bannerDescriptionInput,bannerTitleCode,bannerDescriptionCode])el.addEventListener('input',refreshBannerDraftCopy);
bannerForm.addEventListener('submit',async e=>{
  e.preventDefault();if(bannerBusy||!bannerReady||!shopModerator)return;
  let url=bannerImageUrl.value.trim();const title=bannerTitleInput.value.trim(),sortOrder=bannerOrderInput.valueAsNumber;
  if(!title||!Number.isInteger(sortOrder)||sortOrder<0||sortOrder>9999||(!bannerFile&&url&&!safeUrl(url))){bannerStatus.textContent='Enter a title, valid slide order and HTTPS image URL.';return;}
  const codes=bannerCodeDraft();try{validateBannerCodes(codes);}catch(err){bannerStatus.textContent=err.message;getField('bannerCodeDetails').open=true;return;}
  setBannerBusy(true);bannerStatus.textContent='Saving slide…';
  try{
    if(bannerFile){bannerStatus.textContent='Uploading background…';url=await RT.uploadShopImage(bannerFile);}
    const saved=await RT.saveShopBannerSlide(bannerEditId,{title,description:bannerDescriptionInput.value.trim(),...codes,image_url:url,bundle_ids:bannerSelectedIds.slice(),sort_order:sortOrder,published:bannerPublishedInput.checked});
    bannerAdminSlides=[...bannerAdminSlides.filter(r=>r.id!==saved.id),saved];editBannerSlide(saved);bannerStatus.textContent='Slide saved.';await refreshShopBanner();
  }catch(err){console.error(err);bannerStatus.textContent='Could not save slide. Check access and image link, then try again.';}
  finally{setBannerBusy(false);}
});
getField('deleteBannerSlideBtn').addEventListener('click',async()=>{
  const id=bannerEditId;if(!id||bannerBusy||!bannerReady||!shopModerator)return;
  if(!await shopConfirm('Delete banner slide?','Remove this slide from the banner for everyone?','Delete'))return;
  if(bannerBusy||!bannerDialog.open||id!==bannerEditId)return;
  setBannerBusy(true);bannerStatus.textContent='Deleting slide…';
  try{await RT.deleteShopBannerSlide(id);bannerAdminSlides=bannerAdminSlides.filter(r=>r.id!==id);editBannerSlide(bannerAdminSlides[0]||null);bannerStatus.textContent='Slide deleted.';await refreshShopBanner();}
  catch(err){console.error(err);bannerStatus.textContent='Could not delete slide.';}
  finally{setBannerBusy(false);}
});

RT.isAdmin().then(isAdmin => {shopModerator=!!isAdmin;manageButton.hidden = !isAdmin;getField('manageBannerBtn').hidden=!isAdmin;if(giftDialog.open&&giftItem){document.getElementById('giftPrice').textContent=shopModerator?'0':String(giftItem.price);document.querySelector('.rt-gift-note').textContent=shopModerator?'Moderator gift — no Thorns will be spent.':'Gift sending will be enabled separately.';giftSend.textContent=shopModerator?'Give for free':'Send gift';syncGiftAction();}}).catch(()=>{});
refreshCatalog();
window.addEventListener('online', refreshCatalog);
window.addEventListener('pageshow', event => { if(event.persisted)refreshCatalog(); });
document.addEventListener('visibilitychange', () => { if(!document.hidden){refreshCatalog();hoverProfileFetchedAt=0;fetchHoverProfile().then(profile=>{if(manageDialog.open){bundlePreviewProfile=profile;if(!bundleForm.hidden)renderBundlePreview();else if(!productForm.hidden)renderLegacyCodePreview();}if(previewDialog.open)applyCosmeticToStage(modalItem,modalItem?.variants.find(v=>v.id===modalVariantId));});} });
fetchHoverProfile();
setInterval(() => { if(!document.hidden){refreshCatalog();refreshAvatarInventory();} }, 60000);

loadWishlistOwner(window.RT?.owner?.() || 'guest');
renderSections();
renderWishlistDialog();
syncWishlist();
window.addEventListener('online', syncWishlist);
window.addEventListener('pageshow', event => { if (event.persisted) syncWishlist(); });
const walletDialog=getField('walletDialog'),walletInput=getField('walletAmountInput');
getField('walletOpenBtn').addEventListener('click',()=>{getField('walletCurrentBalance').textContent=String(state.balance);if(!walletDialog.open)walletDialog.showModal();refreshAvatarInventory();});
for(const id of ['closeWalletBtn','cancelWalletBtn'])getField(id).addEventListener('click',()=>walletDialog.close());
walletDialog.addEventListener('click',e=>{if(e.target===walletDialog)walletDialog.close();});
const icon=getField('walletOpenBtn').querySelector('svg');if(icon)walletDialog.querySelector('[data-slot="currency-icon"]').append(icon.cloneNode(true));
walletDialog.querySelectorAll('[data-amount]').forEach(btn=>btn.addEventListener('click',()=>{walletInput.value=btn.dataset.amount;walletInput.dispatchEvent(new Event('input'));}));
walletInput.addEventListener('input',()=>walletDialog.querySelectorAll('[data-amount]').forEach(btn=>{const selected=btn.dataset.amount===walletInput.value;btn.classList.toggle('is-selected',selected);btn.setAttribute('aria-pressed',String(selected));}));
getField('walletTopupForm').addEventListener('submit',e=>e.preventDefault());
