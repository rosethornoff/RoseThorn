// =========================================================================
// DATABASE-DRIVEN CHARACTER DATA & CURRENT USER SESSION
// All character info, author info, personas, and comments load from DB API.
// =========================================================================
const API = window.ROSETHORN_API || {
  baseUrl: '/api',
  headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
  endpoints: {
    me: () => '/api/auth/me',
    personas: () => '/api/me/personas',
    characters: () => '/api/characters',
    characterById: id => `/api/characters/${encodeURIComponent(id)}`,
    characterPublish: id => `/api/characters/${encodeURIComponent(id)}/publish`,
    characterLike: id => `/api/characters/${encodeURIComponent(id)}/like`,
    characterComments: id => `/api/characters/${encodeURIComponent(id)}/comments`,
    characterCommentById: (id, cid) => `/api/characters/${encodeURIComponent(id)}/comments/${encodeURIComponent(cid)}`
  }
};

const DB_CONFIG = {
  apiUrl: API.endpoints.characters(),
  meUrl: API.endpoints.me(),
  personasUrl: API.endpoints.personas(),
  headers: API.headers
};

const ROUTES = {
  homePage: 'index.html',
  authorPage: handle => `profile.html?user=${encodeURIComponent(handle)}`
};

// Populated from GET /api/auth/me
let CURRENT_USER = null;

const EVENT_TAG_THEMES = {
  winterball: '#1A2D3D',
  crimsonnight: '#3B1626',
  neonbloom: '#33152C',
  solsticegold: '#2E2614'
};

function createEmptyBotData() {
  return {
    id: '',
    authorId: '',
    name: 'Character not loaded',
    author: 'unknown',
    ratingType: null,
    cardColor: '#131F1B',
    bannerUrl: '',
    bannerPositionY: 35,
    avatarUrl: '',
    status: 'published',
    scheduledPublishAt: null,
    isLocalDraft: false,
    createdAt: '—',
    updatedText: '—',
    publishedAt: '—',
    stats: {
      messages: 0,
      chats: 0,
      likes: 0
    },
    tags: [],
    soundtrack: null,
    lorebook: null,
    settings: {
      isPublic: null,
      showDefinition: true,
      allowDownload: false,
      allowProxy: null,
      allowPublishedChats: null,
      commentPolicy: 'open'
    },
    bioHtml: '',
    definition: {
      tokenCounts: null,
      scenario: '',
      personality: '',
      greetings: [],
      examples: ''
    }
  };
}

let BOT_DATA = createEmptyBotData();
let PERSONAS = [];
let INITIAL_COMMENTS = [];

// =========================================================================
// RUNTIME STATE
// =========================================================================

let isFavorited = false;
let isFollowingCreator = false;
let showAllTags = false;
let activeGreetingIdx = 0;
let activePersonaId = '';
let pendingDeleteCommentId = null;
let comments = [...INITIAL_COMMENTS];

// Soundtrack state
let isMusicPlaying = false;
let isMusicMuted = false;
let isMusicLoop = false;
let musicVolume = 65;
let lastNonZeroVol = 65;
let scWidget = null, scFrame=null, soundtrackTimer;

// Author ownership check (strictly gates Author Studio, banner controls & comment deletion)
function isCurrentUserAuthor() {

  if (BOT_DATA.isLocalDraft || window.rtAuthorPreview) return true;
  const viewer = CURRENT_USER?.id || window.RT?.owner();
  return Boolean(viewer && viewer !== 'guest' && viewer === BOT_DATA.authorId);
}

// =========================================================================
// HELPERS
// =========================================================================
function formatNum(n) {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Definition fields are authored as raw text. Only the rich-text creator bio
// needs conversion, preserving its paragraphs and line breaks.
function exportBioText(html=''){
  const template=document.createElement('template');template.innerHTML=String(html??'');
  template.content.querySelectorAll('style,script,template,noscript').forEach(n=>n.remove());
  for(const br of template.content.querySelectorAll('br'))br.replaceWith(document.createTextNode('\n'));
  for(const block of template.content.querySelectorAll('p,div,section,article,blockquote,pre,li,h1,h2,h3,h4,h5,h6,ul,ol,tr'))block.append(document.createTextNode('\n'));
  return template.content.textContent.replace(/\r\n?/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
}
function exportCardFields(bot){
  const def=bot.definition||{},raw=value=>typeof value==='string'?value:'';
  const greetings=Array.isArray(def.greetings)?def.greetings.filter(g=>typeof g==='string'&&g.trim()):[];
  // RoseThorn has a single full Definition; never repeat it as a summary.
  return {name:bot.chatName||bot.name||'Character',description:raw(def.personality),personality:'',
    scenario:raw(def.scenario),first_mes:greetings[0]||'',alternate_greetings:greetings.slice(1),
    mes_example:raw(def.examples),first_messages:greetings,example_dialogs:raw(def.examples)};
}

// Use the original definition and the currently selected opening, just like the editor.
function computeDefinitionTokens(def) {
  const count = RT.estimateCharacterTokens;
  const scenario = count(def.scenario);
  const personality = count(def.personality);
  const greetings = count(def.greetings?.[activeGreetingIdx]);
  const examples = count(def.examples);
  const permanent = scenario + personality;
  const total = permanent + greetings + examples;
  return { scenario, personality, greetings, examples, permanent, total };
}

function isLightColor(hex) {
  if (!hex || !hex.startsWith('#') || hex.length < 7) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.58;
}

let toastTimer;
function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
}

function copyTextFallback(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch (_) {}
  document.body.removeChild(ta);
}

// =========================================================================
// BANNER, HEADER IDENTITY & TAGS RENDERING
// =========================================================================
const bannerCustomImg = document.getElementById('bannerCustomImg');
const defaultBannerSvg = document.getElementById('defaultBannerSvg');
const bannerPosControl = document.getElementById('bannerPosControl');
const bannerPosSlider = document.getElementById('bannerPosSlider');
let bannerFocusOpen = false;
const resetBannerBtn = document.getElementById('resetBannerBtn');

function syncHeroTagText(id,text,slot){
  const target=document.getElementById(id);if(!target)return;
  const value=String(text??'');
  // Preserve the live shadow decoration when the banner is redrawn without changing the name.
  if(target.textContent!==value){window.RTCosmetics?.clearTagSlot?.(target);target.textContent=value;}
  RT.markCharacterTag?.(target,BOT_DATA,slot);
}
function renderBanner() {
  const hasCustom = Boolean(BOT_DATA.bannerUrl && BOT_DATA.bannerUrl.trim());
  if (hasCustom) {
    bannerCustomImg.referrerPolicy='no-referrer';
    bannerCustomImg.src = BOT_DATA.bannerUrl;
    bannerCustomImg.style.objectPosition = `center ${BOT_DATA.bannerPositionY ?? 35}%`;
    bannerCustomImg.style.setProperty('--banner-focus',`${BOT_DATA.bannerPositionY ?? 35}%`);
    bannerCustomImg.classList.add('visible');
    defaultBannerSvg.style.opacity = '0';
    const toggleFocusBtn = document.getElementById('toggleBannerFocusBtn');
    bannerPosSlider.value = BOT_DATA.bannerPositionY ?? 35;
    bannerPosSlider.style.setProperty('--pos-pct', `${BOT_DATA.bannerPositionY ?? 35}%`);
    const pctEl = document.getElementById('bannerPosPct'); if (pctEl) pctEl.textContent = `${BOT_DATA.bannerPositionY ?? 35}%`;
    if (bannerFocusOpen) {
      bannerPosControl.classList.add('visible');
      if (toggleFocusBtn) { toggleFocusBtn.style.display = 'none'; toggleFocusBtn.setAttribute('aria-expanded', 'true'); }
    } else {
      bannerPosControl.classList.remove('visible');
      if (toggleFocusBtn) { toggleFocusBtn.style.display = 'inline-flex'; toggleFocusBtn.setAttribute('aria-expanded', 'false'); }
    }
    resetBannerBtn.style.display = 'inline-flex';
  } else {
    const toggleFocusBtn = document.getElementById('toggleBannerFocusBtn');
    bannerFocusOpen = false;
    bannerCustomImg.removeAttribute('src');
    bannerCustomImg.classList.remove('visible');
    defaultBannerSvg.style.opacity = '.68';
    bannerPosControl.classList.remove('visible');
    if (toggleFocusBtn) { toggleFocusBtn.style.display = 'none'; toggleFocusBtn.setAttribute('aria-expanded', 'false'); }
    resetBannerBtn.style.display = 'none';
  }

  // Sync hero title, creator, rating, and avatar
  const initial = (BOT_DATA.name || '?').trim().charAt(0).toUpperCase();
  syncHeroTagText('heroCharName',BOT_DATA.name,'title');
  if(!BOT_DATA.isLocalDraft)Routes.show('character',BOT_DATA.id,BOT_DATA.name);
  document.title = `Rosethorn — ${BOT_DATA.name}`;
  const rating = document.getElementById('heroRatingPill');
  rating.hidden = !BOT_DATA.ratingType;
  rating.textContent = BOT_DATA.ratingType || '';
  syncHeroTagText('heroCreatorName',BOT_DATA.author,'author');
  document.getElementById('heroCreatorLink').href = ROUTES.authorPage(BOT_DATA.author);
  document.getElementById('heroCreatorAvatar').textContent = (BOT_DATA.author || '?').charAt(0).toUpperCase();
  document.getElementById('heroUpdatedText').textContent = BOT_DATA.createdAt==='—'?'—':'Created '+BOT_DATA.createdAt;
  if(BOT_DATA.authorAvatar){
    const pic=new Image();pic.alt='';pic.src=BOT_DATA.authorAvatar;
    pic.style.cssText='width:100%;height:100%;border-radius:50%;object-fit:cover';
    document.getElementById('heroCreatorAvatar').replaceChildren(pic);
  }
  document.getElementById('heroAvatarMonogram').textContent = initial;
  const delName = document.getElementById('deleteCharName');
  if (delName) delName.textContent = BOT_DATA.name;
  const editLink = document.getElementById('editCharacterLink');
  if (editLink) {
    editLink.href = BOT_DATA.isLocalDraft
      ? `create_character.html?draft=${encodeURIComponent(BOT_DATA.id)}`
      : (BOT_DATA.id ? `create_character.html?id=${encodeURIComponent(BOT_DATA.id)}` : 'create_character.html');
  }

  const heroAvatarImg = document.getElementById('heroAvatarImg');
  const lightboxImg = document.getElementById('lightboxImg');
  if (BOT_DATA.avatarUrl) {
    heroAvatarImg.src = BOT_DATA.avatarUrl;
    heroAvatarImg.classList.add('visible');
    document.getElementById('heroAvatarMonogram').style.display = 'none';
    lightboxImg.src = BOT_DATA.avatarUrl;
    lightboxImg.style.display = 'block';
  } else {
    heroAvatarImg.classList.remove('visible');
    document.getElementById('heroAvatarMonogram').style.display = 'block';
    lightboxImg.style.display = 'none';
    lightboxImg.removeAttribute('src');
  }
}

function renderHeroTags() {
  const row = document.getElementById('heroTagsRow');
  row.innerHTML = '';
  RT.markCharacterTag?.(document.getElementById('heroStatsCard'),BOT_DATA,'stats');
  RT.markCharacterTag?.(document.getElementById('heroBannerTrim'),BOT_DATA,'banner');
  const allTags = BOT_DATA.tags || [];
  const limit = showAllTags ? allTags.length : 7;

  allTags.slice(0, limit).forEach(rawTag => {
    const clean = String(rawTag).replace(/^#/, '');
    const key = clean.toLowerCase();
    const span = document.createElement('a');span.href=RosethornTagVisual.href(rawTag);
    const isEvent = Boolean(EVENT_TAG_THEMES[key]);
    const isAccent = ['smut', 'dead dove', 'angst'].includes(key);
    span.className = `hero-tag ${isEvent ? 'tag-event' : isAccent ? 'tag-accent' : ''}`;
    span.innerHTML = RosethornTagVisual.label(clean,BOT_DATA.emojis?.[rawTag]);
    row.appendChild(span);
  });

  if (allTags.length > 7) {
    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'hero-tag-more';
    moreBtn.title = showAllTags ? 'Show fewer tags' : `Show all ${allTags.length} tags`;
    moreBtn.textContent = showAllTags ? '−' : '+';
    moreBtn.addEventListener('click', () => {
      showAllTags = !showAllTags;
      renderHeroTags();
    });
    row.appendChild(moreBtn);
  }
}

function renderHeroStats() {
  document.getElementById('statMessages').textContent = formatNum(BOT_DATA.stats.messages);
  document.getElementById('statChats').textContent = formatNum(BOT_DATA.stats.chats);
  document.getElementById('statFavorites').textContent = formatNum(BOT_DATA.stats.likes);
}

function renderBioAndDefinition() {
  const bioCard = document.getElementById('bioCard');
  bioCard.style.setProperty('--bio-bg', BOT_DATA.cardColor);
  bioCard.classList.toggle('is-light-bio', isLightColor(BOT_DATA.cardColor));
  RT.markCharacterTag?.(bioCard,BOT_DATA,'bio');

  const rawBio = (BOT_DATA.bioHtml || '').trim();
  document.getElementById('bioRichContent').innerHTML = rawBio
    ? RT.cleanBio(rawBio)
    : '<p class="bio-empty-state">No bio provided by the creator yet.</p>';

  document.getElementById('metaCreated').textContent = BOT_DATA.createdAt;
  document.getElementById('metaUpdated').textContent = BOT_DATA.updatedText.replace(/^Updated\s+/i, '');
  document.getElementById('metaPublished').textContent = BOT_DATA.publishedAt;

  // Definition contents
  if(BOT_DATA.settings.showDefinition||isCurrentUserAuthor()){
    renderPersonality(BOT_DATA.definition.scenario,'defScenarioBody');renderPersonality(BOT_DATA.definition.personality);
    document.getElementById('defExamplesBody').innerHTML=RT.cleanBio(RT.visibleMessage(BOT_DATA.definition.examples||'<p><em>No example dialogs provided.</em></p>'));renderGreetings();
  }else for(const id of ['defScenarioBody','defPersonalityBody','defExamplesBody','greetingSwitcher','defGreetingContent'])document.getElementById(id).replaceChildren();
  updateDefinitionTokenUI();
}

// Format only the display copy. The editor, prompts and exports keep the source.
function renderPersonality(source,id='defPersonalityBody') {
  const box = document.getElementById(id);
  const template = document.createElement('template');
  template.innerHTML = RT.cleanBio(source || '<em>Empty</em>');
  if (!template.content.querySelector('br,p,div') && !/[\n\r`]|^\s*(?:#|>|[-*_])/.test(template.content.textContent)) {
    box.replaceChildren(template.content);
    return;
  }
  const view = document.createDocumentFragment();
  let list;
  function inline(parent, text) {
    for (const part of text.split(/(`[^`\n]+`)/g)) {
      if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
        const code = document.createElement('code');
        code.textContent = part.slice(1,-1);
        parent.append(code);
      } else if (part) parent.append(part);
    }
  }
  function line(text) {
    const value = text.trim();
    const bullet = /^[-*]\s+(.+)$/.exec(value);
    if (bullet) {
      if (!list) { list = document.createElement('ul'); view.append(list); }
      const li = document.createElement('li');
      inline(li,bullet[1]); list.append(li);
      return;
    }
    list = null;
    if (/^(?:\*{3,}|_{3,}|-{3,})$/.test(value)) {
      view.append(document.createElement('hr'));
      return;
    }
    const heading = /^(#{1,3}\s+|>(?!>)\s*)(.+)$/.exec(value);
    const quote = /^(>{2,3})\s+(.+)$/.exec(value);
    if (heading) {
      const title = document.createElement('div');
      const marker = heading[1].trim();
      title.className = 'persona-heading';
      title.dataset.level = marker === '>' ? 'quote' : String(marker.length);
      title.setAttribute('role','heading');
      title.setAttribute('aria-level', marker === '>' ? '4' : String(marker.length + 1));
      inline(title,heading[2]); view.append(title);
    } else if (quote) {
      let parent = view;
      for (let i=0;i<quote[1].length;i++) {
        const block = document.createElement('blockquote');
        parent.append(block); parent = block;
      }
      inline(parent,quote[2]);
    } else {
      const row = document.createElement('div');
      if (value) inline(row,text);
      else row.append(document.createElement('br'));
      view.append(row);
    }
  }
  // Imported definitions can use HTML line breaks or paragraphs.
  let buffer = '';
  function flush() { if (buffer) line(buffer); buffer = ''; }
  function read(node) {
    if (node.nodeType === 3) {
      const parts = node.data.split(/\r?\n/);
      parts.forEach((part,i)=>{
        if (i) { line(buffer); buffer = ''; }
        buffer += part;
      });
    } else if (node.nodeName === 'BR') {
      line(buffer); buffer = '';
    } else if (node.nodeName === 'P' || node.nodeName === 'DIV') {
      flush(); node.childNodes.forEach(read); flush();
    } else {
      flush(); list = null; view.append(node.cloneNode(true));
    }
  }
  template.content.childNodes.forEach(read);
  flush();
  box.replaceChildren(view);
}

function updateDefinitionTokenUI() {
  const hidden=!BOT_DATA.settings.showDefinition&&!isCurrentUserAuthor();
  const counts = hidden?BOT_DATA.tokenCounts:computeDefinitionTokens(BOT_DATA.definition);
  if(!counts){document.getElementById('defTotalHeading').textContent='Token count unavailable';for(const key of ['Scenario','Personality','Greetings','Examples'])document.getElementById('def'+key+'Tokens').textContent='— tokens';return;}
  document.getElementById('defTotalHeading').textContent =
    `~${counts.total.toLocaleString()} total tokens · ~${counts.permanent.toLocaleString()} permanent`;
  document.getElementById('defScenarioTokens').textContent = `~${counts.scenario.toLocaleString()} tokens`;
  document.getElementById('defPersonalityTokens').textContent = `~${counts.personality.toLocaleString()} tokens`;
  document.getElementById('defGreetingsTokens').textContent = `~${counts.greetings.toLocaleString()} tokens`;
  document.getElementById('defExamplesTokens').textContent = `~${counts.examples.toLocaleString()} tokens`;
}

function renderGreetings() {
  const switcher = document.getElementById('greetingSwitcher');
  switcher.innerHTML = '';
  (BOT_DATA.definition.greetings || []).forEach((_, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `greeting-pill ${idx === activeGreetingIdx ? 'active' : ''}`;
    btn.textContent = `Intro ${idx + 1}`;
    btn.addEventListener('click', () => {
      activeGreetingIdx = idx;
      renderGreetings();
      updateDefinitionTokenUI();
    });
    switcher.appendChild(btn);
  });
  const source=RT.visibleMessage((BOT_DATA.definition.greetings || [])[activeGreetingIdx] || '');
  // Keep existing explicitly formatted greetings; plain text receives Markdown.
  document.getElementById('defGreetingContent').innerHTML=/<\/?(?:p|div|br|em|i|b|strong|ul|ol|li|blockquote|h[1-6]|span|img|table|svg)\b/i.test(source)?RT.cleanBio(source):RT.messageMarkdown(source);
}

// =========================================================================
// CONDITIONAL SOUNDTRACK & LOREBOOK RENDERING
// =========================================================================
function renderSoundtrack() {
  const card=document.getElementById('soundtrackCard');
  const box=document.getElementById('soundtrackEmbedBox');
  const status=document.getElementById('soundtrackStatus');
  const link=document.getElementById('soundtrackExternal');
  const st=BOT_DATA.soundtrack;
  clearTimeout(soundtrackTimer);
  scWidget=null;scFrame=null;isMusicPlaying=false;
  box.replaceChildren();card.classList.add('hidden');
  let url;
  try{url=new URL((st?.url||'').trim())}catch{return}
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.port)return;
  url.protocol='https:';url.hash='';
  // Accept normal shared URLs, Spotify embed URLs, and SoundCloud shortened links.
  if(url.hostname==='w.soundcloud.com'&&url.pathname.startsWith('/player')){
    try{url=new URL(url.searchParams.get('url'))}catch{return}
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.port)return;
    url.protocol='https:';
  }
  const frame=document.createElement('iframe');
  frame.id='soundtrackIframe';frame.allow='autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
  frame.title='Character soundtrack';frame.referrerPolicy='no-referrer';
  let platformLabel;
  const spotify=url.hostname==='open.spotify.com'&&url.pathname.match(/^\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|playlist|album|episode)\/([a-z0-9]+)\/?$/i);
  if(spotify){
    platformLabel='Spotify';
    const path=spotify[1].toLowerCase()+'/'+spotify[2];
    url=new URL('https://open.spotify.com/'+path);
    frame.height=/^(playlist|album)\//.test(path)?'352':'152';
    frame.src='https://open.spotify.com/embed/'+path+'?theme=0';
  } else if(['soundcloud.com','www.soundcloud.com','m.soundcloud.com','on.soundcloud.com','api.soundcloud.com'].includes(url.hostname)){
    const parts=url.pathname.split('/').filter(Boolean);
    if(!parts.length||(url.hostname!=='on.soundcloud.com'&&parts.length<2))return;
    if(['www.soundcloud.com','m.soundcloud.com'].includes(url.hostname))url.hostname='soundcloud.com';
    const secret=url.searchParams.get('secret_token');url.search='';
    if(secret)url.searchParams.set('secret_token',secret);
    platformLabel='SoundCloud';
    frame.height=parts.includes('sets')||parts.includes('playlists')?'298':'166';
    frame.scrolling='no';
    const opts=new URLSearchParams({url:url.href,color:'#ff2f87',auto_play:'false',visual:'false',hide_related:'true',show_comments:'false',show_user:'true',show_reposts:'false',show_teaser:'false'});
    frame.src='https://w.soundcloud.com/player/?'+opts;
  }else return;
  const isSoundCloud=platformLabel==='SoundCloud';
  card.classList.remove('hidden');
  document.getElementById('soundtrackTitle').textContent=st.title||platformLabel+' Soundtrack';
  document.getElementById('soundtrackPlatformBadge').textContent=platformLabel;
  document.getElementById('soundtrackControls').style.display=isSoundCloud?'flex':'none';
  document.getElementById('musicPlayBtn').textContent='▶';
  link.href=url.href;link.textContent='Open '+platformLabel+' ↗';
  status.textContent=isSoundCloud?'Loading player…':'Volume is controlled in Spotify.';
  if(isSoundCloud){
    frame.addEventListener('load',initSoundCloudWidget);
    soundtrackTimer=setTimeout(()=>{if(status.textContent==='Loading player…')status.textContent='If playback is unavailable, open SoundCloud.';},10000);
  }
  box.append(frame);
  if(isSoundCloud){
    updateVolume(st.volume!=null&&Number.isFinite(Number(st.volume))?Number(st.volume):65);
    initSoundCloudWidget();
  }
}

function renderLorebook() {
  const mount=document.getElementById('linkedLorebookCards');
  // Linked private works have a metadata-only badge. Only a public work has a destination.
  const books=(Array.isArray(BOT_DATA.lorebooks)?BOT_DATA.lorebooks:BOT_DATA.lorebook?[BOT_DATA.lorebook]:[]).filter(book=>book&&typeof book==='object');
  document.getElementById('openLorebookBtn').classList.add('hidden');
  mount.replaceChildren();mount.hidden=!books.length;
  for(const book of books){
    const link=book.id&&book.isPublic===true;
    const isScript=book.type==='advanced';
    const card=document.createElement(link?'a':'div');
    card.className='rt-linked-lorebook';
    if(link)card.href=Routes.url(isScript?'script':'lorebook',book.id,book.title);
    const color=/^#[0-9a-f]{6}$/i.test(book.themeColor)?book.themeColor:'#C084FC';
    card.style.setProperty('--book-theme',color);
    const type=document.createElement('span');type.className='rt-linked-type';type.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 7.2C10.1 5.75 7.55 5.1 4.25 5.25V17.9C7.55 17.75 10.1 18.4 12 19.85C13.9 18.4 16.45 17.75 19.75 17.9V5.25C16.45 5.1 13.9 5.75 12 7.2Z"></path><path d="M12 7.2V19.85"></path><path d="M2.75 8V19.4C6.6 19.25 9.7 19.8 12 21.25C14.3 19.8 17.4 19.25 21.25 19.4V8" opacity="0.55"></path><path d="M14.75 6.05V11.75L16.1 10.55L17.45 11.75V5.5"></path></svg>';type.append(document.createTextNode(isScript?'Script':'Lorebook'));
    const name=document.createElement('strong');name.textContent=book.title||'Lorebook';
    card.append(type,name);
    const description=String((book.isPublic===true||book.isOwner===true)?book.description||'':'').trim();
    // Only the plain author description belongs in this card, never HTML source.
    if(description&&!/<\/?[a-z][^>]*>|&lt;\/?[a-z][^&]*&gt;|<!--/i.test(description)){
      const info=document.createElement('small');
      info.className='rt-linked-description';info.textContent=description.replace(/\s+/g,' ');
      card.append(info);
    }
    if(!link&&book.staffId&&/^[a-f0-9-]{36}$/i.test(book.staffId)){
      const staff=document.createElement('a');staff.className='rt-linked-staff';staff.textContent='Moderation: view';
      staff.href=Routes.url(isScript?'script':'lorebook',book.staffId,book.title);
      card.append(staff);
    }
    mount.append(card);
  }
}

// =========================================================================
// VISIBILITY, AUTHOR-ONLY STUDIO & MODERATION SETTINGS SYNC
// =========================================================================
function syncSettingsUI() {
  const s = BOT_DATA.settings;
  const authorAccess = isCurrentUserAuthor();

  // Banner visibility pill
  const visPill = document.getElementById('heroVisibilityPill');
  const PUBLIC_GLOBE_SVG = '<svg width="13" height="13" viewBox="0 0 72 72" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M58.818,13.181C52.725,7.087,44.621,3.73,36.002,3.73C18.208,3.73,3.731,18.207,3.73,36c0.001,17.793,14.478,32.27,32.272,32.27c8.619,0,16.723-3.357,22.816-9.453C64.915,52.723,68.271,44.619,68.27,36C68.271,27.381,64.914,19.277,58.818,13.181z M53.851,47.952c0.817-3.186,1.319-6.634,1.439-10.245h8.924c-0.309,5.214-2.029,10.155-4.976,14.389C58.105,50.524,56.254,49.117,53.851,47.952z M41.529,63.731c-1.414,0.279-2.859,0.448-4.324,0.509V46.491c5.469,0.126,10.487,1.1,14.28,2.598C49.451,55.936,45.874,61.251,41.529,63.731z M20.517,49.088c3.887-1.535,9.062-2.518,14.688-2.603v17.764c-1.621-0.045-3.21-0.222-4.752-0.529C26.117,61.233,22.548,55.924,20.517,49.088z M12.771,52.083c-2.869-4.13-4.665-9.056-4.984-14.376h8.925c0.121,3.61,0.623,7.059,1.44,10.244C15.754,49.113,13.905,50.516,12.771,52.083z M7.737,35.707c0.058-5.603,1.753-10.818,4.631-15.194c1.033,1.756,2.944,3.33,5.519,4.618c-0.758,3.3-1.18,6.862-1.201,10.576H7.737z M18.713,37.707h2.607c0.553,0,1-0.447,1-1c0-0.553-0.447-1-1-1h-2.634c0.02-3.42,0.386-6.703,1.046-9.749c4.116,1.66,9.492,2.683,15.474,2.767v6.982H26.32c-0.553,0-1,0.447-1,1c0,0.553,0.447,1,1,1h8.885v6.778c-5.857,0.082-11.133,1.063-15.215,2.664C19.271,44.21,18.827,41.033,18.713,37.707z M30.452,8.28c1.543-0.309,3.132-0.485,4.753-0.53v18.975c-5.774-0.087-11.076-1.119-14.996-2.724C22.175,16.643,25.888,10.897,30.452,8.28z M51.792,24.001c-3.826,1.567-8.972,2.589-14.587,2.718V7.759c1.465,0.061,2.91,0.229,4.325,0.509C46.103,10.879,49.823,16.631,51.792,24.001z M37.205,28.72c5.818-0.124,11.043-1.139,15.065-2.762c0.66,3.046,1.025,6.329,1.046,9.749H37.205V28.72z M37.205,44.49v-6.783h16.084c-0.114,3.326-0.559,6.504-1.277,9.443C48.024,45.587,42.899,44.611,37.205,44.49z M55.315,35.707c-0.021-3.714-0.442-7.276-1.2-10.576c2.583-1.293,4.498-2.873,5.529-4.637c2.955,4.486,4.563,9.725,4.618,15.212H55.315z M58.313,18.647c-0.542,1.676-2.222,3.228-4.702,4.514c-1.541-5.514-4.04-10.177-7.153-13.435c3.527,1.403,6.768,3.519,9.533,6.284C56.826,16.846,57.596,17.73,58.313,18.647z M25.52,9.753c-3.102,3.256-5.591,7.909-7.128,13.408c-2.472-1.282-4.149-2.827-4.697-4.497C16.755,14.735,20.828,11.634,25.52,9.753z M14.034,53.768c0.792-1.439,2.421-2.765,4.665-3.879c1.552,5.042,3.919,9.311,6.821,12.357C21,60.436,17.054,57.493,14.034,53.768z M46.457,62.273c2.914-3.049,5.29-7.327,6.846-12.383c2.25,1.117,3.883,2.448,4.672,3.893c-0.621,0.763-1.281,1.5-1.986,2.205C53.224,58.754,49.984,60.87,46.457,62.273z"/></svg>';
  if (BOT_DATA.status === 'scheduled' && BOT_DATA.scheduledPublishAt) {
    visPill.textContent = '⏳ Scheduled';
    visPill.classList.add('pill-private');
  } else if (BOT_DATA.status === 'draft' || BOT_DATA.status === 'private' || !s.isPublic) {
    visPill.innerHTML = '<svg width="13" height="13" viewBox="0 0 56 56" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:inline-block;vertical-align:-2px;flex-shrink:0;"><path d="M 28 3.2969 C 20.5 3.2969 14.5 9.2969 14.5 16.7969 L 14.5 24.9063 L 7.246 24.9063 C 4.1288 24.9063 2.6757 26.3828 2.6757 29.7344 L 2.6757 47.875 C 2.6757 51.2266 4.1288 52.7031 7.246 52.7031 L 48.754 52.7031 C 51.8712 52.7031 53.3243 51.2266 53.3243 47.875 L 53.3243 29.7344 C 53.3243 26.3828 51.8712 24.9063 48.754 24.9063 L 41.5 24.9063 L 41.5 16.7969 C 41.5 9.2969 35.5 3.2969 28 3.2969 Z M 18.5 16.7969 C 18.5 11.5078 22.7109 7.2969 28 7.2969 C 33.2891 7.2969 37.5 11.5078 37.5 16.7969 L 37.5 24.9063 L 18.5 24.9063 Z M 28 33 C 30.2091 33 32 34.7909 32 37 C 32 38.4805 31.1968 39.7734 30 40.4648 L 30 45 C 30 46.1046 29.1046 47 28 47 C 26.8954 47 26 46.1046 26 45 L 26 40.4648 C 24.8032 39.7734 24 38.4805 24 37 C 24 34.7909 25.7909 33 28 33 Z"/></svg><span>Private</span>';
    visPill.classList.add('pill-private');
  } else {
    visPill.innerHTML = `${PUBLIC_GLOBE_SVG}<span>Public</span>`;
    visPill.classList.remove('pill-private');
  }
  visPill.hidden = typeof s.isPublic !== 'boolean' && !['draft','scheduled'].includes(BOT_DATA.status);
  syncPublishStudioUI();

  // Definition visibility
  const defList = document.getElementById('defAccordionList');
  const defLocked = document.getElementById('defLockedNotice');
  const defBadge = document.getElementById('defVisibilityBadge');
  const canSeeDef = s.showDefinition || authorAccess;
  defList.style.display = 'flex';
  defList.querySelectorAll('[data-acc]').forEach(item=>{const btn=item.querySelector('.acc-trigger');btn.disabled=!canSeeDef;btn.style.cursor=canSeeDef?'':'default';item.querySelector('.acc-chevron').hidden=!canSeeDef;if(!canSeeDef){item.classList.remove('open');btn.setAttribute('aria-expanded','false');}});
  defLocked.classList.toggle('visible', !canSeeDef);
  defBadge.textContent = s.showDefinition ? 'Visible' : (authorAccess ? 'Hidden (Author Preview)' : 'Hidden');

  for (const [id, key] of Object.entries({
    togglePublic: 'isPublic', toggleShowDef: 'showDefinition', toggleAllowDownload: 'allowDownload'
  })) {
    const el = document.getElementById(id);
    if (el) el.checked = BOT_DATA.settings[key] === true;
  }

  const dlBtn = document.getElementById('downloadCharCardBtn');
  if (dlBtn) dlBtn.hidden = !Boolean(s.allowDownload);
  if(!s.allowDownload)formats.hidden=true;



  // Comment policy
  const disabledNotice = document.getElementById('commentsDisabledNotice');
  const commentForm = document.getElementById('commentForm');
  const accessHint = document.getElementById('commentAccessHint');
  if (s.commentPolicy === 'disabled') {
    disabledNotice.classList.add('visible');
    commentForm.style.display = 'none';
    accessHint.textContent = 'Comments disabled by creator';
  } else {
    disabledNotice.classList.remove('visible');
    commentForm.style.display = 'flex';
    accessHint.textContent = !CURRENT_USER ? 'Log in to comment' : s.commentPolicy === 'followed' ? 'Followed creators only' : 'Open to everyone';
  }

  // Status summary readout
  document.getElementById('sumVis').textContent = s.isPublic ? 'public' : 'private';
  document.getElementById('sumDef').textContent = s.showDefinition ? 'visible' : 'hidden';
  document.getElementById('sumCom').textContent = s.commentPolicy;
  const sumDl = document.getElementById('sumDl');
  if (sumDl) sumDl.textContent = s.allowDownload ? 'allowed' : 'off';

  // Author-only panels (Author Studio & Banner upload controls strictly visible only to the author)
  document.getElementById('creatorPanel').classList.toggle('hidden', !authorAccess);
  const visitorModPanel = document.getElementById('visitorModPanel');
  if (visitorModPanel) visitorModPanel.classList.toggle('hidden', authorAccess);
  document.getElementById('bannerCreatorTools').style.display = authorAccess ? 'flex' : 'none';


}

// =========================================================================
// COMMENTS & THREADED REPLIES (AUTHOR-ONLY DELETE WITH CONFIRMATION)
// =========================================================================
const COMMENT_REACTION_EMOJIS = ['👍', '❤️', '🔥', '😂', '🌹', '✨'];
const MAX_REACTIONS_PER_COMMENT = 4;
const SVG_REPLY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 17 4 12 9 7"></polyline><path d="M20 18v-2a4 4 0 0 0-4-4H4"></path></svg>';
const SVG_PIN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"></path><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"></path></svg>';
const SVG_TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>';
const SVG_REACT_ADD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="M8 14s1.5 2 4 2 4-2 4-2"></path><line x1="9" y1="9" x2="9.01" y2="9"></line><line x1="15" y1="9" x2="15.01" y2="9"></line></svg>';

function getCurrentCommentAuthor() {
  if (CURRENT_USER && CURRENT_USER.username) return String(CURRENT_USER.username).replace(/^@/, '');
  if (isCurrentUserAuthor() && BOT_DATA.author) return String(BOT_DATA.author).replace(/^@/, '');
  return 'guest';
}

function hasUserAlreadyCommented() {
  return comments.some(c=>c.authorId===RT.owner());
}

function syncCommentComposerLimit() {
  const form = document.getElementById('commentForm');
  const notice = document.getElementById('commentsDisabledNotice');
  const input = document.getElementById('commentInput');
  const submitBtn = form ? form.querySelector('button[type="submit"]') : null;
  if (!form || BOT_DATA.settings.commentPolicy === 'disabled') return;
  const already = hasUserAlreadyCommented();
  if (input) {
    input.disabled = already;
    input.placeholder = already
      ? 'You already left a comment. Use Reply on your comment to add more!'
      : 'Write a comment or review about this character...';
  }
  if (submitBtn) submitBtn.disabled = already;
  form.querySelector('.rt-gif-picker')?.toggleAttribute('hidden',already);
}

function ensureCommentReactions(c) {
  if (!c.reactions || typeof c.reactions !== 'object') {
    c.reactions = {};
    if ((c.likes || 0) > 0 || c.liked) {
      c.reactions['👍'] = { count: Math.max(c.likes || 0, c.liked ? 1 : 0), active: Boolean(c.liked) };
    }
  }
  return c.reactions;
}

function totalCommentReactions(c) {
  const r = ensureCommentReactions(c);
  return Object.values(r).reduce((sum, item) => sum + (item.count || 0), 0);
}

let threadBusy=false;
async function saveAction(action,id,value){
  if(threadBusy)return false;
  threadBusy=true;
  try{
    await RT.thread(BOT_DATA.id,action,id,value);
    const res=await fetch(API.endpoints.characterComments(BOT_DATA.id));
    if(!res.ok)throw Error();
    comments=await res.json();
    renderComments();
    if (action === 'pin' && value) document.querySelector('[data-pin-id="'+CSS.escape(id)+'"]')?.closest('.comment-card')?.scrollIntoView({block:'nearest'});
    return true;
  }catch{showToast('Unable to update comments. Check your connection and sign-in.');return false}
  finally{threadBusy=false}
}
function toggleCommentReaction(c,emoji){
  const r=ensureCommentReactions(c);
  if(!r[emoji]&&Object.keys(r).length>=MAX_REACTIONS_PER_COMMENT&&!Object.values(r).some(x=>x.active&&x.count===1)){
    showToast('Maximum 4 reactions per comment');return;
  }
  saveAction('reaction',c.id,r[emoji]?.active?'':emoji);
}

document.addEventListener('click', e => {
  if (!e.target.closest('.comment-react-wrap')) {
    document.querySelectorAll('.tg-react-popup.open').forEach(p => p.classList.remove('open'));
  }
});

const expandedCharacterReplyThreads=new Set();
function renderComments() {
  const authorAccess = isCurrentUserAuthor();
  const sortMode = document.getElementById('commentSortSelect').value;
  const sorted = [...comments].sort((a, b) => {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
    if (sortMode === 'likes') return totalCommentReactions(b) - totalCommentReactions(a);
    return 0;
  });

  document.getElementById('commentsCountPill').textContent = String(comments.length);
  const listEl = document.getElementById('commentsList');
  listEl.innerHTML = '';

  sorted.forEach(c => {
    const reactions = ensureCommentReactions(c);
    const li = document.createElement('li');
    li.className = `comment-card ${c.pinned ? 'pinned' : ''}`;

    const repliesHtml = (c.replies || []).map(r => {
      const rReacts = ensureCommentReactions(r);
      const rPills = Object.entries(rReacts)
        .filter(([, v]) => v && v.count > 0)
        .map(([emoji, v]) => `
          <button type="button" class="c-react-pill ${v.active ? 'active' : ''}" data-reply-react-pill="${escapeHtml(r.id)}" data-emoji="${escapeHtml(emoji)}" title="Toggle ${escapeHtml(emoji)}">
            <span>${emoji}</span><span>${v.count}</span>
          </button>
        `).join('');
      const rPopup = COMMENT_REACTION_EMOJIS.map(emoji => {
        const isActive = Boolean(rReacts[emoji]?.active);
        return `<button type="button" class="tg-react-emoji ${isActive ? 'active' : ''}" data-reply-pick-react="${escapeHtml(r.id)}" data-emoji="${emoji}" aria-label="React ${emoji}">${emoji}</button>`;
      }).join('');
      const replyToHtml = r.replyTo ? `<span class="reply-mention">@${escapeHtml(r.replyTo)}</span> ` : '';
      return `
      <div class="reply-box" data-reply-id="${escapeHtml(r.id)}">
        <div class="comment-author-row">
          <a class="rt-round" data-rt-avatar-owner="${escapeHtml(r.authorId||r.author)}" data-rt-avatar-shape="round" href="${escapeHtml(Routes.url('profile',r.authorId,r.author))}">${r.avatar?'<img class="reply-portrait" loading="lazy" src="'+escapeHtml(r.avatar)+'" alt="">':escapeHtml(r.author[0])}</a>
          <a class="comment-author ${r.isCreator ? 'is-creator' : ''}" data-rt-name-owner="${escapeHtml(r.authorId||r.author)}" href="${escapeHtml(Routes.url('profile',r.authorId,r.author))}">@${escapeHtml(r.author)}</a>
          ${r.isCreator ? '<span class="pin-tag">Creator</span>' : ''}
          <span class="comment-time">${escapeHtml(r.time)}</span>
        </div>
        <p class="comment-text" style="margin:0;">${replyToHtml}${escapeHtml(r.text)}</p>${r.gifUrl?`<img loading="lazy" alt="GIF / sticker" src="${escapeHtml(r.gifUrl)}" style="max-width:100%;height:auto">`:''}
        <div class="reply-actions">
          <div class="comment-react-wrap">
            ${rPills}
            <button type="button" class="c-act-btn" data-reply-react-trigger="${escapeHtml(r.id)}" aria-label="Add reaction" title="Add reaction">
              ${SVG_REACT_ADD} <span>React</span>
            </button>
            <div class="tg-react-popup" data-reply-react-popup="${escapeHtml(r.id)}" role="menu" aria-label="Choose reaction">
              ${rPopup}
            </div>
          </div>
          <button type="button" class="c-act-btn" data-rt-warn="character_reply" data-target="${escapeHtml(r.id)}">Warn</button>
          <button type="button" class="c-act-btn" data-reply-to-reply="${escapeHtml(r.id)}" data-reply-author="${escapeHtml(r.author)}">${SVG_REPLY} <span>Reply</span></button>
        </div>
      </div>`;
    }).join('');

    const activeReactionPills = Object.entries(reactions)
      .filter(([, v]) => v && v.count > 0)
      .map(([emoji, v]) => `
        <button type="button" class="c-react-pill ${v.active ? 'active' : ''}" data-react-pill="${escapeHtml(emoji)}" title="Toggle ${escapeHtml(emoji)}">
          <span>${emoji}</span><span>${v.count}</span>
        </button>
      `).join('');

    const popupEmojisHtml = COMMENT_REACTION_EMOJIS.map(emoji => {
      const isActive = Boolean(reactions[emoji]?.active);
      return `<button type="button" class="tg-react-emoji ${isActive ? 'active' : ''}" data-pick-react="${emoji}" aria-label="React ${emoji}">${emoji}</button>`;
    }).join('');

    li.innerHTML = `
      <div class="comment-top">
        <a class="comment-avatar rt-round" data-rt-avatar-owner="${escapeHtml(c.authorId||c.author)}" data-rt-avatar-shape="round" href="${escapeHtml(Routes.url('profile',c.authorId,c.author))}">${c.avatar?'<img loading="lazy" src="'+escapeHtml(c.avatar)+'" alt="">':escapeHtml(c.author[0].toUpperCase())}</a>
        <div class="comment-main">
          <div class="comment-author-row">
            <a class="comment-author ${c.isCreator ? 'is-creator' : ''}" data-rt-name-owner="${escapeHtml(c.authorId||c.author)}" href="${escapeHtml(Routes.url('profile',c.authorId,c.author))}">@${escapeHtml(c.author)}</a>
            ${String(c.authorStatus || '').toLowerCase() === 'moderation'
              ? '<span class="role-badge is-moderation"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path  d="M4 19H20M11.2929 5.70711L8.70711 8.2929C8.31658 8.68342 7.68342 8.68342 7.29289 8.2929L5.70711 6.70711C5.07714 6.07714 4 6.52331 4 7.41422V15C4 15.5523 4.44772 16 5 16H19C19.5523 16 20 15.5523 20 15V7.41421C20 6.52331 18.9229 6.07714 18.2929 6.70711L16.7071 8.2929C16.3166 8.68342 15.6834 8.68342 15.2929 8.2929L12.7071 5.70711C12.3166 5.31658 11.6834 5.31658 11.2929 5.70711Z"/></svg> Moderation</span>'
              : (c.authorStatus || (c.isCreator ? 'creator' : 'user')).toLowerCase() === 'creator'
              ? '<span class="role-badge is-creator"><svg class="rt-rose-bud" viewBox="0 0 100 100" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M93.6 70.3Q93.8 64.1 92.4 63.7Q91.0 63.3 87.9 64.8Q84.8 66.4 80.7 66.6Q76.6 66.8 70.7 65.2Q64.8 63.7 63.1 67.4Q61.3 71.1 63.7 73.4Q66.0 75.8 66.6 80.1Q67.2 84.4 64.8 89.1Q62.5 93.8 67.6 94.3Q72.7 94.9 80.9 92.0Q89.1 89.1 91.2 82.8Q93.4 76.6 93.6 70.3ZM16.6 50.4Q12.1 52.7 10.0 56.8Q7.8 60.9 7.6 64.8Q7.4 68.8 10.2 80.1Q12.9 91.4 29.5 93.4Q46.1 95.3 52.1 92.4Q58.2 89.5 60.0 85.7Q61.7 82.0 61.5 78.1Q61.3 74.2 53.5 74.6Q45.7 75.0 42.0 74.0Q38.3 73.0 32.6 68.8Q27.0 64.5 24.0 56.2Q21.1 48.0 16.6 50.4ZM45.7 35.4Q45.3 34.8 43.8 35.7Q42.2 36.7 41.6 38.3Q41.0 39.8 41.2 41.2Q41.4 42.6 42.6 44.3Q43.8 46.1 45.1 46.7Q46.5 47.3 47.7 47.3Q48.8 47.3 51.0 45.9Q53.1 44.5 53.7 43.4Q54.3 42.2 54.3 40.4Q54.3 38.7 53.3 37.3Q52.3 35.9 51.6 35.9Q50.8 35.9 51.2 37.7Q51.6 39.5 51.4 40.2Q51.2 41.0 50.6 41.4Q50.0 41.8 48.4 41.8Q46.9 41.8 45.9 40.8Q44.9 39.8 45.5 37.9Q46.1 35.9 45.7 35.4ZM44.9 28.5Q41.0 27.3 37.3 28.9Q33.6 30.5 30.9 33.4Q28.1 36.3 27.1 39.1Q26.2 41.8 26.4 46.7Q26.6 51.6 30.7 58.4Q34.8 65.2 38.5 67.2Q42.2 69.1 46.3 69.3Q50.4 69.5 53.3 67.8Q56.2 66.0 56.2 63.3Q56.2 60.5 50.6 58.4Q44.9 56.2 42.2 53.5Q39.5 50.8 37.5 46.7Q35.5 42.6 35.7 39.6Q35.9 36.7 37.5 34.8Q39.1 32.8 43.9 31.2Q48.8 29.7 44.9 28.5ZM17.8 29.3Q17.6 26.6 15.4 26.6Q13.3 26.6 11.1 27.3Q9.0 28.1 4.5 31.2Q0.0 34.4 1.0 39.3Q2.0 44.1 3.1 46.3Q4.3 48.4 5.7 49.4Q7.0 50.4 10.0 48.6Q12.9 46.9 15.4 46.3Q18.0 45.7 18.9 41.4Q19.9 37.1 18.9 34.6Q18.0 32.0 17.8 29.3ZM61.3 27.0Q57.8 26.2 56.2 27.0Q54.7 27.7 54.5 28.9Q54.3 30.1 56.8 33.2Q59.4 36.3 59.8 39.1Q60.2 41.8 57.4 45.7Q54.7 49.6 52.3 50.6Q50.0 51.6 52.3 53.3Q54.7 55.1 57.6 55.3Q60.5 55.5 62.9 54.3Q65.2 53.1 66.8 51.4Q68.4 49.6 69.3 47.1Q70.3 44.5 70.3 41.2Q70.3 37.9 69.1 34.6Q68.0 31.2 66.4 29.5Q64.8 27.7 61.3 27.0ZM77.9 21.3Q75.0 21.1 74.2 21.3Q73.4 21.5 73.0 24.8Q72.7 28.1 74.6 32.0Q76.6 35.9 76.6 40.6Q76.6 45.3 75.0 49.6Q73.4 53.9 70.7 56.4Q68.0 59.0 72.3 60.4Q76.6 61.7 80.3 61.7Q84.0 61.7 86.3 60.9Q88.7 60.2 91.8 57.4Q94.9 54.7 97.3 48.4Q99.6 42.2 96.5 36.3Q93.4 30.5 90.8 27.7Q88.3 25.0 84.6 23.2Q80.9 21.5 77.9 21.3ZM68.8 22.9Q68.8 19.5 66.8 16.2Q64.8 12.9 61.7 10.4Q58.6 7.8 54.3 6.2Q50.0 4.7 46.1 4.7Q42.2 4.7 38.3 6.4Q34.4 8.2 30.9 11.7Q27.3 15.2 25.6 18.8Q23.8 22.3 23.6 26.2Q23.4 30.1 24.2 31.4Q25.0 32.8 30.5 28.5Q35.9 24.2 46.1 22.7Q56.2 21.1 60.0 21.7Q63.7 22.3 66.2 24.2Q68.8 26.2 68.8 22.9Z"/></svg> Creator</span>'
              : '<span class="role-badge is-user"><svg class="rt-rose-bud" viewBox="0 0 100 100" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M93.6 70.3Q93.8 64.1 92.4 63.7Q91.0 63.3 87.9 64.8Q84.8 66.4 80.7 66.6Q76.6 66.8 70.7 65.2Q64.8 63.7 63.1 67.4Q61.3 71.1 63.7 73.4Q66.0 75.8 66.6 80.1Q67.2 84.4 64.8 89.1Q62.5 93.8 67.6 94.3Q72.7 94.9 80.9 92.0Q89.1 89.1 91.2 82.8Q93.4 76.6 93.6 70.3ZM16.6 50.4Q12.1 52.7 10.0 56.8Q7.8 60.9 7.6 64.8Q7.4 68.8 10.2 80.1Q12.9 91.4 29.5 93.4Q46.1 95.3 52.1 92.4Q58.2 89.5 60.0 85.7Q61.7 82.0 61.5 78.1Q61.3 74.2 53.5 74.6Q45.7 75.0 42.0 74.0Q38.3 73.0 32.6 68.8Q27.0 64.5 24.0 56.2Q21.1 48.0 16.6 50.4ZM45.7 35.4Q45.3 34.8 43.8 35.7Q42.2 36.7 41.6 38.3Q41.0 39.8 41.2 41.2Q41.4 42.6 42.6 44.3Q43.8 46.1 45.1 46.7Q46.5 47.3 47.7 47.3Q48.8 47.3 51.0 45.9Q53.1 44.5 53.7 43.4Q54.3 42.2 54.3 40.4Q54.3 38.7 53.3 37.3Q52.3 35.9 51.6 35.9Q50.8 35.9 51.2 37.7Q51.6 39.5 51.4 40.2Q51.2 41.0 50.6 41.4Q50.0 41.8 48.4 41.8Q46.9 41.8 45.9 40.8Q44.9 39.8 45.5 37.9Q46.1 35.9 45.7 35.4ZM44.9 28.5Q41.0 27.3 37.3 28.9Q33.6 30.5 30.9 33.4Q28.1 36.3 27.1 39.1Q26.2 41.8 26.4 46.7Q26.6 51.6 30.7 58.4Q34.8 65.2 38.5 67.2Q42.2 69.1 46.3 69.3Q50.4 69.5 53.3 67.8Q56.2 66.0 56.2 63.3Q56.2 60.5 50.6 58.4Q44.9 56.2 42.2 53.5Q39.5 50.8 37.5 46.7Q35.5 42.6 35.7 39.6Q35.9 36.7 37.5 34.8Q39.1 32.8 43.9 31.2Q48.8 29.7 44.9 28.5ZM17.8 29.3Q17.6 26.6 15.4 26.6Q13.3 26.6 11.1 27.3Q9.0 28.1 4.5 31.2Q0.0 34.4 1.0 39.3Q2.0 44.1 3.1 46.3Q4.3 48.4 5.7 49.4Q7.0 50.4 10.0 48.6Q12.9 46.9 15.4 46.3Q18.0 45.7 18.9 41.4Q19.9 37.1 18.9 34.6Q18.0 32.0 17.8 29.3ZM61.3 27.0Q57.8 26.2 56.2 27.0Q54.7 27.7 54.5 28.9Q54.3 30.1 56.8 33.2Q59.4 36.3 59.8 39.1Q60.2 41.8 57.4 45.7Q54.7 49.6 52.3 50.6Q50.0 51.6 52.3 53.3Q54.7 55.1 57.6 55.3Q60.5 55.5 62.9 54.3Q65.2 53.1 66.8 51.4Q68.4 49.6 69.3 47.1Q70.3 44.5 70.3 41.2Q70.3 37.9 69.1 34.6Q68.0 31.2 66.4 29.5Q64.8 27.7 61.3 27.0ZM77.9 21.3Q75.0 21.1 74.2 21.3Q73.4 21.5 73.0 24.8Q72.7 28.1 74.6 32.0Q76.6 35.9 76.6 40.6Q76.6 45.3 75.0 49.6Q73.4 53.9 70.7 56.4Q68.0 59.0 72.3 60.4Q76.6 61.7 80.3 61.7Q84.0 61.7 86.3 60.9Q88.7 60.2 91.8 57.4Q94.9 54.7 97.3 48.4Q99.6 42.2 96.5 36.3Q93.4 30.5 90.8 27.7Q88.3 25.0 84.6 23.2Q80.9 21.5 77.9 21.3ZM68.8 22.9Q68.8 19.5 66.8 16.2Q64.8 12.9 61.7 10.4Q58.6 7.8 54.3 6.2Q50.0 4.7 46.1 4.7Q42.2 4.7 38.3 6.4Q34.4 8.2 30.9 11.7Q27.3 15.2 25.6 18.8Q23.8 22.3 23.6 26.2Q23.4 30.1 24.2 31.4Q25.0 32.8 30.5 28.5Q35.9 24.2 46.1 22.7Q56.2 21.1 60.0 21.7Q63.7 22.3 66.2 24.2Q68.8 26.2 68.8 22.9Z"/></svg> User</span>'}
            ${c.pinned ? `<span class="pin-tag">${SVG_PIN} Pinned</span>` : ''}
            <span class="comment-time">${escapeHtml(c.time)}</span>
          </div>
          <p class="comment-text">${escapeHtml(c.text)}</p>${c.gifUrl?`<img loading="lazy" alt="GIF / sticker" src="${escapeHtml(c.gifUrl)}" style="max-width:100%">`:""}
          <div class="comment-actions">
            ${authorAccess ? `<button type="button" class="c-act-btn" data-pin-id="${c.id}">${SVG_PIN} <span>${c.pinned ? 'Unpin' : 'Pin'}</span></button>` : ''}
            <button type="button" class="c-act-btn" data-rt-warn="character_comment" data-target="${c.id}">Warn</button>
            <div class="comment-react-wrap">
              ${activeReactionPills}
              <button type="button" class="c-act-btn" data-react-trigger="${c.id}" aria-label="Add reaction" title="Add reaction">
                ${SVG_REACT_ADD} <span>React</span>
              </button>
              <div class="tg-react-popup" data-react-popup="${c.id}" role="menu" aria-label="Choose reaction">
                ${popupEmojisHtml}
              </div>
            </div>
            <button type="button" class="c-act-btn" data-reply-toggle="${c.id}">${SVG_REPLY} <span>Reply</span></button>
            ${authorAccess || c.authorId===RT.owner() ? `<button type="button" class="c-act-btn" data-del-id="${c.id}" style="color:var(--rose);">${SVG_TRASH} <span>Delete</span></button>` : ''}
          </div>
        </div>
      </div>
      ${repliesHtml ? `<button type="button" class="c-act-btn rt-thread-toggle" data-thread-toggle aria-expanded="${expandedCharacterReplyThreads.has(String(c.id))}" aria-controls="char-replies-${escapeHtml(c.id)}">${expandedCharacterReplyThreads.has(String(c.id))?'Hide':'Show'} ${c.replies.length} ${c.replies.length===1?'reply':'replies'}</button><div class="comment-replies" id="char-replies-${escapeHtml(c.id)}" ${expandedCharacterReplyThreads.has(String(c.id))?'':'hidden'}>${repliesHtml}</div>` : ''}
      <form class="reply-form" data-reply-form="${c.id}">
        <input type="text" placeholder="Write a reply..." maxlength="300" />
        <button type="submit" class="btn btn-primary" style="min-height:36px; padding:0 14px; font-size:12px;">Reply</button>
      </form>
    `;

    const threadToggle=li.querySelector('[data-thread-toggle]');
    if(threadToggle)threadToggle.addEventListener('click',()=>{
      const thread=li.querySelector('.comment-replies'),open=thread.hidden,id=String(c.id);
      thread.hidden=!open;if(open)expandedCharacterReplyThreads.add(id);else expandedCharacterReplyThreads.delete(id);
      threadToggle.setAttribute('aria-expanded',String(open));
      threadToggle.textContent=(open?'Hide ':'Show ')+c.replies.length+(c.replies.length===1?' reply':' replies');
    });
    const reactTrigger = li.querySelector(`[data-react-trigger="${c.id}"]`);
    const reactPopup = li.querySelector(`[data-react-popup="${c.id}"]`);
    reactTrigger.addEventListener('click', e => {
      e.stopPropagation();
      const willOpen = !reactPopup.classList.contains('open');
      document.querySelectorAll('.tg-react-popup.open').forEach(p => p.classList.remove('open'));
      if (willOpen) reactPopup.classList.add('open');
    });

    li.querySelectorAll('[data-pick-react]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        reactPopup.classList.remove('open');
        toggleCommentReaction(c, btn.dataset.pickReact);
      });
    });

    li.querySelectorAll('[data-react-pill]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        toggleCommentReaction(c, btn.dataset.reactPill);
      });
    });

    li.querySelector(`[data-reply-toggle="${c.id}"]`).addEventListener('click', () => {
      const rf = li.querySelector(`[data-reply-form="${c.id}"]`);
      rf.classList.toggle('open');
      if (rf.classList.contains('open')) rf.querySelector('input').focus();
    });

    li.querySelectorAll('[data-reply-react-trigger]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const rid = btn.dataset.replyReactTrigger;
        const popup = li.querySelector(`[data-reply-react-popup="${rid}"]`);
        if (!popup) return;
        const willOpen = !popup.classList.contains('open');
        document.querySelectorAll('.tg-react-popup.open').forEach(p => p.classList.remove('open'));
        if (willOpen) popup.classList.add('open');
      });
    });

    li.querySelectorAll('[data-reply-pick-react]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const rid = btn.dataset.replyPickReact;
        const targetReply = (c.replies || []).find(item => String(item.id) === String(rid));
        document.querySelectorAll('.tg-react-popup.open').forEach(p => p.classList.remove('open'));
        if (targetReply) toggleCommentReaction(targetReply, btn.dataset.emoji);
      });
    });

    li.querySelectorAll('[data-reply-react-pill]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const rid = btn.dataset.replyReactPill;
        const targetReply = (c.replies || []).find(item => String(item.id) === String(rid));
        if (targetReply) toggleCommentReaction(targetReply, btn.dataset.emoji);
      });
    });

    li.querySelectorAll('[data-reply-to-reply]').forEach(btn => {
      btn.addEventListener('click', () => {
        const rf = li.querySelector(`[data-reply-form="${c.id}"]`);
        if (!rf) return;
        const targetAuthor = btn.dataset.replyAuthor || '';
        rf.dataset.replyId = btn.dataset.replyToReply;
        rf.classList.add('open');
        const inp = rf.querySelector('input');
        inp.placeholder = targetAuthor ? `Reply to @${targetAuthor}...` : 'Write a reply...';
        inp.focus();
      });
    });

    const replyForm=li.querySelector(`[data-reply-form="${c.id}"]`);
    const replyGif=commentGif(replyForm,replyForm.querySelector('[type=submit]'),showToast);
    replyForm.addEventListener('submit', e => {
      e.preventDefault();
      const rf = e.currentTarget;
      const inp = rf.querySelector('input');
      const txt = inp.value.trim();
      if(replyGif.busy||(!txt&&!replyGif.value))return;
      expandedCharacterReplyThreads.add(String(c.id));
      saveAction(replyGif.value?'reply_media':'reply',rf.dataset.replyId||c.id,replyGif.value?JSON.stringify({text:txt,gifUrl:replyGif.value}):txt).then(ok=>{if(ok)showToast('Reply posted')});
    });

    const pinBtn = li.querySelector(`[data-pin-id="${c.id}"]`);
    if (pinBtn) {
      pinBtn.addEventListener('click', () => {
        if (!isCurrentUserAuthor()) return;
        saveAction('pin',c.id,c.pinned?'':'1').then(ok=>{if(ok)showToast(c.pinned?'Comment unpinned':'Comment pinned')});
      });
    }

    const delBtn = li.querySelector(`[data-del-id="${c.id}"]`);
    if (delBtn) {
      delBtn.addEventListener('click', () => {
        if (!isCurrentUserAuthor() && c.authorId!==RT.owner()) return;
        pendingDeleteCommentId = c.id;
        document.getElementById('deleteCommentPreview').textContent = `@${c.author}: "${c.text}"`;
        openModal('deleteCommentModal');
      });
    }

    listEl.appendChild(li);
  });
  syncCommentComposerLimit();
}

// =========================================================================
// PERSONA MODAL
// =========================================================================
function showPersonaAvatar(box, person) {
  const initial = person.name[0].toUpperCase();
  box.textContent = initial;
  if (!person.avatar) return;
  const img = document.createElement('img');
  img.alt = '';
  img.style.cssText = 'width:38px;height:38px;object-fit:cover;border-radius:inherit';
  img.onerror = () => { if (img.parentNode === box) box.textContent = initial; };
  box.replaceChildren(img);
  img.src = person.avatar;
}

const quickPersona=document.getElementById('quickPersona');
quickPersona.addEventListener('submit',async event=>{
  event.preventDefault();
  const fields=quickPersona.elements,submit=quickPersona.querySelector('button'),status=quickPersona.querySelector('[role=status]');
  if(submit.disabled||PERSONAS.length)return;
  const name=fields.personaName.value.trim();
  if(!name){status.textContent='Enter a name.';fields.personaName.focus();return;}
  submit.disabled=true;status.textContent='Saving…';
  try{
    const file=fields.avatar.files[0];
    const payload={name,pronouns:fields.pronouns.value.trim(),appearance:fields.description.value.trim(),isDefault:true,groupId:null,order:0};
    payload.avatar=file?await RT.prepareImage(file):'';
    const id=await RT.saveItem('persona',null,payload);
    if(!id){status.textContent='Could not save your persona. Check your connection and sign-in.';return;}
    PERSONAS.push({...payload,id,desc:payload.appearance});
    activePersonaId=id;
    status.textContent='';quickPersona.reset();renderPersonas();
    if(quickPersona.closest('.modal-backdrop').classList.contains('open'))closeModals();
    showToast('Playing as '+name);
  }catch(err){status.textContent=err.status===413?'Avatar is too large.':err.message||'Could not create persona.'}
  finally{submit.disabled=false;}
});

function renderPersonas() {
  const list = document.getElementById('personaList');
  list.innerHTML = '';
  const manage=document.querySelector('#personaModal a[href="my_personas.html"]');
  if(manage)manage.parentElement.style.display=PERSONAS.length?'':'none';
  quickPersona.hidden=!!PERSONAS.length;
  if (!PERSONAS.length) {
    activePersonaId='';
    document.getElementById('activePersonaAvatar').innerHTML = '<svg class="rt-rose-bud" viewBox="0 0 100 100" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M93.6 70.3Q93.8 64.1 92.4 63.7Q91.0 63.3 87.9 64.8Q84.8 66.4 80.7 66.6Q76.6 66.8 70.7 65.2Q64.8 63.7 63.1 67.4Q61.3 71.1 63.7 73.4Q66.0 75.8 66.6 80.1Q67.2 84.4 64.8 89.1Q62.5 93.8 67.6 94.3Q72.7 94.9 80.9 92.0Q89.1 89.1 91.2 82.8Q93.4 76.6 93.6 70.3ZM16.6 50.4Q12.1 52.7 10.0 56.8Q7.8 60.9 7.6 64.8Q7.4 68.8 10.2 80.1Q12.9 91.4 29.5 93.4Q46.1 95.3 52.1 92.4Q58.2 89.5 60.0 85.7Q61.7 82.0 61.5 78.1Q61.3 74.2 53.5 74.6Q45.7 75.0 42.0 74.0Q38.3 73.0 32.6 68.8Q27.0 64.5 24.0 56.2Q21.1 48.0 16.6 50.4ZM45.7 35.4Q45.3 34.8 43.8 35.7Q42.2 36.7 41.6 38.3Q41.0 39.8 41.2 41.2Q41.4 42.6 42.6 44.3Q43.8 46.1 45.1 46.7Q46.5 47.3 47.7 47.3Q48.8 47.3 51.0 45.9Q53.1 44.5 53.7 43.4Q54.3 42.2 54.3 40.4Q54.3 38.7 53.3 37.3Q52.3 35.9 51.6 35.9Q50.8 35.9 51.2 37.7Q51.6 39.5 51.4 40.2Q51.2 41.0 50.6 41.4Q50.0 41.8 48.4 41.8Q46.9 41.8 45.9 40.8Q44.9 39.8 45.5 37.9Q46.1 35.9 45.7 35.4ZM44.9 28.5Q41.0 27.3 37.3 28.9Q33.6 30.5 30.9 33.4Q28.1 36.3 27.1 39.1Q26.2 41.8 26.4 46.7Q26.6 51.6 30.7 58.4Q34.8 65.2 38.5 67.2Q42.2 69.1 46.3 69.3Q50.4 69.5 53.3 67.8Q56.2 66.0 56.2 63.3Q56.2 60.5 50.6 58.4Q44.9 56.2 42.2 53.5Q39.5 50.8 37.5 46.7Q35.5 42.6 35.7 39.6Q35.9 36.7 37.5 34.8Q39.1 32.8 43.9 31.2Q48.8 29.7 44.9 28.5ZM17.8 29.3Q17.6 26.6 15.4 26.6Q13.3 26.6 11.1 27.3Q9.0 28.1 4.5 31.2Q0.0 34.4 1.0 39.3Q2.0 44.1 3.1 46.3Q4.3 48.4 5.7 49.4Q7.0 50.4 10.0 48.6Q12.9 46.9 15.4 46.3Q18.0 45.7 18.9 41.4Q19.9 37.1 18.9 34.6Q18.0 32.0 17.8 29.3ZM61.3 27.0Q57.8 26.2 56.2 27.0Q54.7 27.7 54.5 28.9Q54.3 30.1 56.8 33.2Q59.4 36.3 59.8 39.1Q60.2 41.8 57.4 45.7Q54.7 49.6 52.3 50.6Q50.0 51.6 52.3 53.3Q54.7 55.1 57.6 55.3Q60.5 55.5 62.9 54.3Q65.2 53.1 66.8 51.4Q68.4 49.6 69.3 47.1Q70.3 44.5 70.3 41.2Q70.3 37.9 69.1 34.6Q68.0 31.2 66.4 29.5Q64.8 27.7 61.3 27.0ZM77.9 21.3Q75.0 21.1 74.2 21.3Q73.4 21.5 73.0 24.8Q72.7 28.1 74.6 32.0Q76.6 35.9 76.6 40.6Q76.6 45.3 75.0 49.6Q73.4 53.9 70.7 56.4Q68.0 59.0 72.3 60.4Q76.6 61.7 80.3 61.7Q84.0 61.7 86.3 60.9Q88.7 60.2 91.8 57.4Q94.9 54.7 97.3 48.4Q99.6 42.2 96.5 36.3Q93.4 30.5 90.8 27.7Q88.3 25.0 84.6 23.2Q80.9 21.5 77.9 21.3ZM68.8 22.9Q68.8 19.5 66.8 16.2Q64.8 12.9 61.7 10.4Q58.6 7.8 54.3 6.2Q50.0 4.7 46.1 4.7Q42.2 4.7 38.3 6.4Q34.4 8.2 30.9 11.7Q27.3 15.2 25.6 18.8Q23.8 22.3 23.6 26.2Q23.4 30.1 24.2 31.4Q25.0 32.8 30.5 28.5Q35.9 24.2 46.1 22.7Q56.2 21.1 60.0 21.7Q63.7 22.3 66.2 24.2Q68.8 26.2 68.8 22.9Z"/></svg>';
    document.getElementById('activePersonaName').textContent = 'Create Persona';
    return;
  }
  const active = PERSONAS.find(p => p.id === activePersonaId) || PERSONAS[0];
  activePersonaId = active.id;
  showPersonaAvatar(document.getElementById('activePersonaAvatar'), active);
  document.getElementById('activePersonaName').textContent = active.pronouns ? `${active.name} (${active.pronouns})` : active.name;

  PERSONAS.forEach((p, index) => {
    const card = document.createElement('div');
    card.className = `persona-option ${p.id === activePersonaId ? 'active' : ''}`;
    const row = document.createElement('div');
    row.className = 'persona-option-row';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'persona-option-select';
    btn.innerHTML = `
      <div class="persona-avatar"></div>
      <div class="persona-option-name">${escapeHtml(p.name)} ${p.pronouns ? `<span>(${escapeHtml(p.pronouns)})</span>` : ''}</div>
    `;
    showPersonaAvatar(btn.querySelector('.persona-avatar'), p);
    btn.addEventListener('click', () => {
      activePersonaId = p.id;
      renderPersonas();
      closeModals();
      showToast(`Playing as ${p.name}`);
    });
    row.appendChild(btn);
    card.appendChild(row);
    if (String(p.desc || '').trim()) {
      const description = document.createElement('div');
      description.className = 'persona-option-description';
      description.id = `personaDescription-${index}`;
      description.textContent = p.desc;
      description.hidden = true;
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'persona-desc-toggle';
      toggle.textContent = '▾';
      toggle.setAttribute('aria-controls', description.id);
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', 'Show description');
      toggle.title = 'Show description';
      toggle.addEventListener('click', () => {
        description.hidden = !description.hidden;
        toggle.setAttribute('aria-expanded', String(!description.hidden));
        toggle.textContent = description.hidden ? '▾' : '▴';
        toggle.title = description.hidden ? 'Show description' : 'Hide description';
        toggle.setAttribute('aria-label', toggle.title);
      });
      row.appendChild(toggle);
      card.appendChild(description);
    }
    list.appendChild(card);
  });
}

// =========================================================================
// SOUNDTRACK PLAYER CONTROLS (SOUNDCLOUD WIDGET API)
// =========================================================================
function initSoundCloudWidget() {
  const iframe = document.getElementById('soundtrackIframe');
  if (!iframe || !iframe.src.startsWith('https://w.soundcloud.com/') || !window.SC?.Widget || scFrame===iframe) return;
  try {
    scWidget = window.SC.Widget(iframe);
    scFrame=iframe;
    const widget=scWidget;
    const ready=()=>{
      if(scFrame!==iframe)return;
      clearTimeout(soundtrackTimer);
      document.getElementById('soundtrackStatus').textContent='';
      widget.setVolume(isMusicMuted?0:musicVolume);
    };
    widget.bind(window.SC.Widget.Events.READY,ready);
    widget.bind(window.SC.Widget.Events.ERROR,()=>{
      if(scFrame!==iframe)return;
      document.getElementById('soundtrackStatus').textContent='Track unavailable here. Open SoundCloud.';
    });
    scWidget.bind(window.SC.Widget.Events.PLAY, () => {
      isMusicPlaying = true;
      document.getElementById('musicPlayBtn').textContent = '❚❚';
    });
    scWidget.bind(window.SC.Widget.Events.PAUSE, () => {
      isMusicPlaying = false;
      document.getElementById('musicPlayBtn').textContent = '▶';
    });
    scWidget.bind(window.SC.Widget.Events.FINISH, () => {
      if (isMusicLoop && scWidget) {
        scWidget.seekTo(0);
        scWidget.play();
      } else {
        isMusicPlaying = false;
        document.getElementById('musicPlayBtn').textContent = '▶';
      }
    });
  } catch (_) {}
}

function sendScCmd(method, value) {
  const iframe = document.getElementById('soundtrackIframe');
  if (!iframe || !iframe.contentWindow || !iframe.src.startsWith('https://w.soundcloud.com/')) return;
  try {
    const msg = value !== undefined ? { method, value } : { method };
    iframe.contentWindow.postMessage(JSON.stringify(msg), 'https://w.soundcloud.com');
  } catch (_) {}
}

function updateVolume(val) {
  musicVolume = Math.max(0, Math.min(100, Math.round(val)));
  if (musicVolume > 0) {
    lastNonZeroVol = musicVolume;
    isMusicMuted = false;
  } else {
    isMusicMuted = true;
  }
  document.getElementById('musicVolSlider').value = musicVolume;
  document.getElementById('musicVolLabel').textContent = `${musicVolume}%`;
  document.getElementById('musicMuteBtn').textContent = musicVolume === 0 ? '🔇' : musicVolume < 45 ? '🔉' : '🔊';
  if (scWidget) {
    try { scWidget.setVolume(musicVolume); } catch (_) {}
  } else {
    sendScCmd('setVolume', musicVolume);
  }
}

document.getElementById('musicPlayBtn').addEventListener('click', () => {
  if (!scWidget && window.SC && window.SC.Widget) initSoundCloudWidget();
  isMusicPlaying = !isMusicPlaying;
  document.getElementById('musicPlayBtn').textContent = isMusicPlaying ? '❚❚' : '▶';
  if (scWidget) {
    try {
      scWidget.setVolume(isMusicMuted ? 0 : musicVolume);
      if (isMusicPlaying) scWidget.play(); else scWidget.pause();
    } catch (_) {}
  } else {
    sendScCmd('setVolume', isMusicMuted ? 0 : musicVolume);
    sendScCmd(isMusicPlaying ? 'play' : 'pause');
  }
});

document.getElementById('musicVolSlider').addEventListener('input', e => updateVolume(Number(e.target.value)));
document.getElementById('musicMuteBtn').addEventListener('click', () => {
  updateVolume(isMusicMuted || musicVolume === 0 ? (lastNonZeroVol || 65) : 0);
});
document.getElementById('musicLoopBtn').addEventListener('click', e => {
  isMusicLoop = !isMusicLoop;
  e.currentTarget.classList.toggle('active', isMusicLoop);
  e.currentTarget.setAttribute('aria-pressed', String(isMusicLoop));
  showToast(isMusicLoop ? 'Loop enabled' : 'Loop disabled');
});

// =========================================================================
// MODALS & INTERACTIONS
// =========================================================================
const staffDialog = document.getElementById('staffPersonality');
const staffText = document.getElementById('staffPersonalityText');
let staffRequest = 0;
staffDialog.addEventListener('close', () => { staffRequest++; staffText.textContent = ''; });
window.addEventListener('pagehide', () => { staffRequest++; staffText.textContent = ''; staffDialog.close(); });
document.getElementById('staffPersonalityBtn').addEventListener('click', async () => {
  if (!document.documentElement.classList.contains('rt-staff') || BOT_DATA.isLocalDraft) return;
  const request = ++staffRequest;
  const id = BOT_DATA.id;
  staffText.textContent = 'Loading…';
  staffDialog.showModal();
  try {
    const snapshot = await RT.mod('preview','characters',id);
    if (staffDialog.open && request === staffRequest && BOT_DATA.id === id)
      staffText.textContent = snapshot.definition?.personality || 'No personality provided.';
  } catch {
    if (request === staffRequest) staffText.textContent = 'Could not load Personality. Check your moderation access.';
  }
});

function openModal(id) {
  const m = document.getElementById(id);
  if (!m) return;
  m.classList.add('open');
  document.body.classList.add('no-scroll');
}

function closeModals() {
  document.querySelectorAll('.modal-backdrop').forEach(m => m.classList.remove('open'));
  document.body.classList.remove('no-scroll');
}

document.querySelectorAll('[data-close-modal]').forEach(btn => btn.addEventListener('click', closeModals));
document.querySelectorAll('.modal-backdrop').forEach(bd => {
  bd.addEventListener('click', e => { if (e.target === bd) closeModals(); });
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModals();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    document.getElementById('headerSearch').focus();
  }
});

// Banner upload (file, drag-and-drop, or URL)
const bannerDropzone = document.getElementById('bannerDropzone');
const bannerFileInput = document.getElementById('bannerFileInput');

async function handleBannerFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('Please select a valid image file');
    return;
  }
  try {
    BOT_DATA.bannerUrl=await RT.prepareImage(file,1600);
    bannerFocusOpen = true;
    renderBanner();
    markBannerDirty(true);
    closeModals();
    showToast('Banner updated — adjust focus and click Save!');
  } catch { showToast('Choose a valid image up to 5 MB.'); }
}

document.getElementById('openBannerModalBtn').addEventListener('click', () => openModal('bannerModal'));
bannerDropzone.addEventListener('click', () => bannerFileInput.click());
bannerFileInput.addEventListener('change', e => { if (e.target.files[0]) handleBannerFile(e.target.files[0]); });
bannerDropzone.addEventListener('dragover', e => { e.preventDefault(); bannerDropzone.classList.add('dragover'); });
bannerDropzone.addEventListener('dragleave', () => bannerDropzone.classList.remove('dragover'));
bannerDropzone.addEventListener('drop', e => {
  e.preventDefault();
  bannerDropzone.classList.remove('dragover');
  if (e.dataTransfer.files[0]) handleBannerFile(e.dataTransfer.files[0]);
});

document.getElementById('applyBannerUrlBtn').addEventListener('click', async () => {
  const url = document.getElementById('bannerUrlInput').value.trim();
  if (!url) { showToast('Please paste a valid image URL'); return; }
  try{BOT_DATA.bannerUrl = await RT.resolveImage(url)}
  catch{return showToast('Cannot load banner. Use a public image URL.')}
  bannerFocusOpen = true;
  renderBanner();
  markBannerDirty(true);
  closeModals();
  showToast('Banner URL applied — click Save to keep changes');
});

const BANNER_STORAGE_KEY = 'rosethorn_character_banner_v1';
const saveBannerBtn = document.getElementById('saveBannerBtn');
const bannerPosPct = document.getElementById('bannerPosPct');

function syncBannerSliderVisual() {
  const val = Number(BOT_DATA.bannerPositionY ?? 35);
  bannerPosSlider.value = val;
  bannerPosSlider.style.setProperty('--pos-pct', `${val}%`);
  if (bannerPosPct) bannerPosPct.textContent = `${val}%`;
}

function markBannerDirty(dirty = true) {
  if (saveBannerBtn) saveBannerBtn.style.display = dirty ? 'inline-flex' : 'none';
}

function persistBannerLocally(id, bannerUrl, bannerPositionY) {
  if (!id) return;
  try {
    const map = JSON.parse(localStorage.getItem(BANNER_STORAGE_KEY) || '{}');
    map[id] = { bannerUrl, bannerPositionY };
    localStorage.setItem(BANNER_STORAGE_KEY, JSON.stringify(map));
  } catch (_) {}
  try {
    const drafts = JSON.parse(localStorage.getItem(('rosethorn_character_drafts_v1:' + window.RT.owner())) || '[]');
    const idx = drafts.findIndex(d => String(d.id) === String(id));
    if (idx >= 0) {
      drafts[idx] = { ...drafts[idx], bannerUrl, bannerPositionY };
      localStorage.setItem(('rosethorn_character_drafts_v1:' + window.RT.owner()), JSON.stringify(drafts));
    }
  } catch (_) {}
}

async function saveBannerChanges() {
  const payload = {
    bannerUrl: BOT_DATA.bannerUrl || '',
    bannerPositionY: Number(BOT_DATA.bannerPositionY ?? 35)
  };
  if(BOT_DATA.isLocalDraft)persistBannerLocally(BOT_DATA.id,payload.bannerUrl,payload.bannerPositionY);
  else {
    saveBannerBtn.disabled=true;
    try{
      const res=await fetch(API.endpoints.characterById(BOT_DATA.id),{method:'PATCH',headers:DB_CONFIG.headers,body:JSON.stringify(payload)});
      if(!res.ok)throw Error();
    }catch{return showToast('Banner was not saved. Please try again.')}
    finally{saveBannerBtn.disabled=false}
    if(payload.bannerUrl!==BOT_DATA.bannerUrl||payload.bannerPositionY!==BOT_DATA.bannerPositionY)return;
  }
  bannerFocusOpen = false;
  markBannerDirty(false);
  renderBanner();
  showToast('Banner changes saved!');
}

if (saveBannerBtn) saveBannerBtn.addEventListener('click', saveBannerChanges);
document.getElementById('toggleBannerFocusBtn')?.addEventListener('click', () => {
  bannerFocusOpen = true;
  renderBanner();
});

bannerPosSlider.addEventListener('input', () => {
  BOT_DATA.bannerPositionY = Number(bannerPosSlider.value);
  bannerCustomImg.style.objectPosition = `center ${BOT_DATA.bannerPositionY}%`;
  bannerCustomImg.style.setProperty('--banner-focus',`${BOT_DATA.bannerPositionY}%`);
  syncBannerSliderVisual();
  markBannerDirty(true);
});

resetBannerBtn.addEventListener('click', () => {
  BOT_DATA.bannerUrl = '';
  BOT_DATA.bannerPositionY = 35;
  renderBanner();
  syncBannerSliderVisual();
  markBannerDirty(true);
  showToast('Restored default banner — click Save to keep changes');
});

// Like toggle
async function toggleFavorite() {
  const res=await fetch('/api/characters/'+encodeURIComponent(BOT_DATA.id)+'/like',{method:'POST'});
  if(!res.ok)return showToast('Could not update like.');
  const result=await res.json();
  isFavorited=result.liked;
  BOT_DATA.stats.likes=result.likesCount;
  paintLike();
  showToast(isFavorited?'Character liked':'Removed like');
}
function paintLike(){
  document.getElementById('statFavorites').textContent = formatNum(BOT_DATA.stats.likes);
  document.getElementById('statFavIcon').textContent = isFavorited ? '♥' : '♡';
  document.getElementById('statFavBtn').classList.toggle('is-liked', isFavorited);
  document.getElementById('statFavBtn').setAttribute('aria-pressed', String(isFavorited));

}

document.getElementById('statFavBtn').addEventListener('click', toggleFavorite);

const creatorFollowButton = document.getElementById('followCreatorBtn');
function renderCreatorFollow() {
  creatorFollowButton.style.display=isCurrentUserAuthor()?'none':'';
  creatorFollowButton.classList.toggle('following', isFollowingCreator);
  creatorFollowButton.textContent = isFollowingCreator ? 'Unfollow' : '+ Follow';
  creatorFollowButton.setAttribute('aria-pressed', String(isFollowingCreator));
}

creatorFollowButton.disabled = true;
creatorFollowButton.addEventListener('click', async () => {
  creatorFollowButton.disabled = true;
  try {
    await window.RosethornFollowing.set(BOT_DATA.author, !isFollowingCreator);
    isFollowingCreator = !isFollowingCreator;
    renderCreatorFollow();
  } catch (error) {
    if (error.status === 401) location.href = 'index.html?auth=login';
    else showToast('Could not update your subscription.');
  } finally {
    creatorFollowButton.disabled = false;
  }
});

// Accordions
document.querySelectorAll('[data-acc]').forEach(item => {
  const btn = item.querySelector('.acc-trigger');
  btn.addEventListener('click', () => {
    const open = item.classList.toggle('open');
    btn.setAttribute('aria-expanded', String(open));
  });
});



// Settings switches (guarded for author only)
const togglePublicEl = document.getElementById('togglePublic');
if (togglePublicEl) togglePublicEl.addEventListener('change', e => {
  if (!isCurrentUserAuthor()) return;
  BOT_DATA.settings.isPublic = e.target.checked;
  syncSettingsUI();
  showToast(e.target.checked ? 'Character set to Public' : 'Character set to Private');
});
for(const [id,key] of [['toggleShowDef','showDefinition'],['toggleAllowDownload','allowDownload']]){
  document.getElementById(id)?.addEventListener('change',async e=>{
    if(!isCurrentUserAuthor())return;
    const input=e.target, value=input.checked;
    input.disabled=true;
    try{
      if(!BOT_DATA.isLocalDraft){
        const res=await fetch(API.endpoints.characterById(BOT_DATA.id),{
          method:'PATCH',headers:DB_CONFIG.headers,body:JSON.stringify({[key]:value})
        });
        if(!res.ok)throw Error();
      }
      BOT_DATA.settings[key]=value;
      showToast('Card settings updated.');
    }catch{showToast('Could not save this setting.');}
    finally{input.disabled=false;syncSettingsUI();}
  });
}

const downloadBtn=document.getElementById('downloadCharCardBtn');
const formats=document.createElement('select');
formats.hidden=true;
formats.setAttribute('aria-label','Card format');
formats.style.cssText='width:100%;padding:10px;border:1px solid #ff8fbe66;border-radius:12px;background:#102a21;color:#ffe8f2';
formats.innerHTML='<option value="">Choose card format…</option><option value="json">JSON · Character data</option><option value="png">PNG · Image + character data</option>';
downloadBtn.after(formats);
downloadBtn.addEventListener('click',()=>{
  if(!BOT_DATA.settings.allowDownload||RT.owner()==='guest')return;
  formats.hidden=!formats.hidden;
  if(!formats.hidden){formats.focus();try{formats.showPicker()}catch{}}
});
function embedCardMetadata(png,payload){
  const encoder=new TextEncoder();
  const word=n=>{const v=new DataView(new ArrayBuffer(4));v.setUint32(0,n);return v.buffer};
  const textChunk=(key,card)=>{
    const raw=encoder.encode(JSON.stringify(card));
    let binary='';
    for(let i=0;i<raw.length;i+=8192)binary+=String.fromCharCode(...raw.subarray(i,i+8192));
    const chunk=encoder.encode('tEXt'+key+'\0'+btoa(binary));
    let crc=-1;
    for(const byte of chunk){
      crc^=byte;
      for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    return [word(chunk.length-4),chunk,word(~crc)];
  };
  // Explicitly declare the PNG itself as the main icon in CCv3.
  const data={...payload.data,assets:[{type:'icon',uri:'ccdefault:',name:'main',ext:'png'}],group_only_greetings:[]};
  if(data.character_book)data.character_book={...data.character_book,entries:data.character_book.entries.map(entry=>({...entry,use_regex:!!entry.use_regex}))};
  const v3={...payload,spec:'chara_card_v3',spec_version:'3.0',data};
  return new Blob([png.slice(0,-12),...textChunk('chara',payload),...textChunk('ccv3',v3),png.slice(-12)],{type:'image/png'});
}
async function cardPNG(payload){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  const toPNG=()=>new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?.size?resolve(blob):reject(Error('PNG encoding failed.')),'image/png'));
  let original='',originalFailed=false,png;
  // Fetch the original even when the display thumbnail is missing; use the
  // thumbnail as a fallback if the original cannot be decoded or drawn.
  if(!BOT_DATA.isLocalDraft&&BOT_DATA.id)try{original=await RT.originalAvatar(BOT_DATA.id);}catch{originalFailed=true;}
  const candidates=[...new Set([original,BOT_DATA.avatarUrl].filter(Boolean))];
  for(const src of candidates){
    try{
      const img=new Image();
      if(/^https?:\/\//i.test(src))img.crossOrigin='anonymous';
      img.referrerPolicy='no-referrer';img.src=src;await img.decode();
      if(!img.naturalWidth||!img.naturalHeight)throw Error('Empty avatar.');
      const scale=Math.min(1,2048/Math.max(img.naturalWidth,img.naturalHeight));
      canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      png=await toPNG();break;
    }catch{/* Try another real avatar source before failing the export. */}
  }
  if(!png){
    if(candidates.length||originalFailed)throw Error('Could not export the character avatar.');
    canvas.width=600;canvas.height=800;ctx.fillStyle='#102a21';ctx.fillRect(0,0,600,800);
    ctx.font='bold 44px Georgia';ctx.fillStyle='#ff9bc6';ctx.textAlign='center';ctx.fillText(payload.name,300,400,540);
    png=await toPNG();
  }
  return embedCardMetadata(png,payload);
}
formats.addEventListener('change',async()=>{
  const format=formats.value;formats.selectedIndex=0;formats.hidden=true;
  if(!format||RT.owner()==='guest')return;
  if (!BOT_DATA.settings.allowDownload) return;
  const cardPayload=exportCardFields(BOT_DATA);
  const data={...cardPayload,tags:BOT_DATA.tags||[],creator:BOT_DATA.author,creator_notes:exportBioText(BOT_DATA.bioHtml||''),system_prompt:'',post_history_instructions:'',character_version:'1',extensions:{rosethorn:{title:BOT_DATA.name,bio:BOT_DATA.bioHtml,color:BOT_DATA.cardColor,rating:BOT_DATA.ratingType,soundtrack:BOT_DATA.soundtrack}}};
  if(BOT_DATA.lorebooks===null)return showToast('Could not load linked lorebooks. Reload before downloading.');
  const books=(BOT_DATA.lorebooks||[]).filter(book=>book.type!=='advanced'&&(book.isOwner||book.allowCopyDownload)&&Array.isArray(book.entries));
  if(books.length){
    const words=value=>Array.isArray(value)?value.map(String).map(s=>s.trim()).filter(Boolean):String(value||'').split(',').map(s=>s.trim()).filter(Boolean);
    const entries=books.flatMap(book=>book.entries.map((e,i)=>({
      id:i,name:e.title||e.comment||e.name||'',keys:words(e.keywords??e.keysRaw??e.keys??e.key),
      secondary_keys:words(e.secondaryKeys??e.secondary_keys??e.keysecondary),
      content:String(e.content||''),enabled:e.active??e.enabled??!e.disable,
      constant:!!e.constant,case_sensitive:!!(e.caseSensitive??e.case_sensitive),
      selective:words(e.secondaryKeys??e.secondary_keys??e.keysecondary).length>0,
      insertion_order:Number(e.order??e.insertion_order??i),position:e.position||'before_char',
      extensions:{rosethorn:{wholeWords:!!(e.wholeWords??e.match_whole_words),tag:e.tag||''}}
    }))).map((e,i)=>({...e,id:i}));
    data.character_book={name:books.map(b=>b.title).join(' / '),description:books.map(b=>b.description||'').filter(Boolean).join('\n'),scan_depth:Math.max(...books.map(b=>Number(b.depth)||3)),entries,extensions:{}};
    data.extensions.rosethorn.lorebooks=books.map(({title,description,themeColor,depth,entries})=>({title,description,themeColor,depth,entries}));
  }
  Object.assign(cardPayload,{spec:'chara_card_v2',spec_version:'2.0',data});
  let blob;
  try{blob=format==='png'?await cardPNG(cardPayload):new Blob([JSON.stringify(cardPayload, null, 2)], { type: 'application/json' });
  }catch{return showToast('Could not export this image. Try JSON or upload the avatar directly.');}
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const safeName = cardPayload.name.replace(/[^\p{L}\p{N}_ -]+/gu,'_');
  a.download = `${safeName}_card.${format}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  showToast('Character card downloaded!');
});

document.getElementById('commentModSelect').addEventListener('change', e => {
  if (!isCurrentUserAuthor()) return;
  BOT_DATA.settings.commentPolicy = e.target.value;
  syncSettingsUI();
});

// Review owner or character creator.
document.getElementById('confirmDeleteCommentBtn').addEventListener('click', async () => {
  if (!pendingDeleteCommentId || !(isCurrentUserAuthor() || comments.some(c=>c.id===pendingDeleteCommentId && c.authorId===RT.owner()))) return;
  const res=await fetch(API.endpoints.characterCommentById(BOT_DATA.id,pendingDeleteCommentId),{method:'DELETE'});
  if(!res.ok)return showToast('Could not remove comment.');
  comments = comments.filter(item => item.id !== pendingDeleteCommentId);
  pendingDeleteCommentId = null;
  closeModals();
  renderComments();
  showToast('Comment deleted');
});

// Comments submit (1 top-level comment per user; extra thoughts can be added as replies)
const reviewGif=commentGif(document.getElementById('commentForm'),document.querySelector('#commentForm .composer-footer'),showToast);
document.querySelector('#commentForm .composer-footer').prepend(reviewGif.box);
document.getElementById('commentForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (hasUserAlreadyCommented()) {
    showToast('You can only post one comment. Use Reply on your comment to add more!');
    return;
  }
  const inp = document.getElementById('commentInput');
  const txt = inp.value.trim();
  if(reviewGif.busy||(!txt&&!reviewGif.value))return;
  const form=e.currentTarget;
  if(form.dataset.sending)return;
  form.dataset.sending='1';
  form.querySelector('[type=submit]').disabled=true;
  try{
  const res=await fetch(API.endpoints.characterComments(BOT_DATA.id),{method:'POST',body:JSON.stringify({text:txt,gifUrl:reviewGif.value})});
  if(!res.ok)return showToast('Could not save comment.');
  comments=await res.json();
  reviewGif.clear();inp.value = '';
  renderComments();
  showToast('Comment published!');
  }catch{showToast('Could not save comment.')}
  finally{delete form.dataset.sending;syncCommentComposerLimit()}
});

document.getElementById('commentSortSelect').addEventListener('change', renderComments);

// Other modals & buttons
document.getElementById('openPersonaModalBtn').addEventListener('click', () => openModal('personaModal'));
document.getElementById('openLorebookBtn').addEventListener('click', () => openModal('lorebookModal'));
document.getElementById('openDeleteModalBtn').addEventListener('click', () => openModal('deleteModal'));
document.getElementById('confirmDeleteBtn').addEventListener('click', async e => {
  if (!isCurrentUserAuthor() || !BOT_DATA.id) return;
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    if (BOT_DATA.isLocalDraft) {
      const key = 'rosethorn_character_drafts_v1:' + window.RT.owner();
      const drafts = JSON.parse(localStorage.getItem(key) || '[]');
      localStorage.setItem(key, JSON.stringify(drafts.filter(d => String(d.id) !== String(BOT_DATA.id))));
    } else {
      const res = await fetch(API.endpoints.characterById(BOT_DATA.id), {
        method: 'DELETE',
        credentials: 'include',
        headers: DB_CONFIG.headers
      });
      if (!res.ok) throw new Error('Delete failed');
    }
    closeModals();
    showToast('Character deleted');
    setTimeout(() => location.replace('my_characters.html'), 400);
  } catch {
    showToast('Could not delete character. Please try again.');
    btn.disabled = false;
  }
});
const avatarLightbox=document.getElementById('avatarLightboxModal');
avatarLightbox.addEventListener('click',closeModals);
document.getElementById('heroAvatarBtn').addEventListener('click',async()=>{
  if(!BOT_DATA.avatarUrl)return;
  const id=BOT_DATA.id,img=document.getElementById('lightboxImg');
  img.src=BOT_DATA.avatarUrl;openModal('avatarLightboxModal');avatarLightbox.focus();
  if(!BOT_DATA.isLocalDraft&&id){
    try{const original=await RT.originalAvatar(id);if(original&&original!==img.src){const full=new Image();full.src=original;await full.decode();if(id===BOT_DATA.id&&avatarLightbox.classList.contains('open'))img.src=original;}}catch{}
  }
});
const continueChat=document.getElementById('continueChat');
let continueRequest=0;
async function refreshContinueChat(){
  const version=++continueRequest,id=BOT_DATA.id;
  continueChat.hidden=true;
  continueChat.removeAttribute('href');
  if(!id||window.rtAuthorPreview)return;
  try{
    const chatId=BOT_DATA.isLocalDraft
      ? window.RosethornChats.localChats().filter(c=>String(c.character_id)===String(id))
          .sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at))[0]?.id
      : await RT.latestCharacterChat(id);
    if(!chatId||version!==continueRequest||BOT_DATA.id!==id)return;
    continueChat.href=window.RosethornChats.href(chatId,{characterId:BOT_DATA.id,draft:!!BOT_DATA.isLocalDraft});
    continueChat.hidden=false;
  }catch{ /* Starting a new chat remains available if history is offline. */ }
}
window.addEventListener('pageshow',e=>{if(e.persisted)refreshContinueChat()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshContinueChat()});
document.getElementById('startChatBtn').addEventListener('click', async event => {
  if (!BOT_DATA.id) {
    showToast('Load a character before starting a chat.');
    return;
  }
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await RT.ready;
    if(RT.owner()==='guest'){window.location.assign('index.html?auth=login');return;}
    const p = PERSONAS.find(x => x.id === activePersonaId)||PERSONAS.find(x=>x.isDefault)||PERSONAS[0];
    if(!p){renderPersonas();openModal('personaModal');return;}
    const id = await window.RosethornChats.start(BOT_DATA, p, activeGreetingIdx);
    window.location.assign(window.RosethornChats.href(id,{characterId:BOT_DATA.id,draft:!!BOT_DATA.isLocalDraft}));
  } catch (error) {
    if (error.status === 401) window.location.assign('index.html?auth=login');
    else if(error.status===422||error.code==='PERSONA_REQUIRED'){PERSONAS=await window.RosethornChats.personas();renderPersonas();openModal('personaModal');}
    else showToast('Could not start the chat. Please try again.');
  } finally {
    button.disabled = false;
  }
});
document.getElementById('shareBotBtn').addEventListener('click', () => {
  const shared=new URL('character.html',location.href);
  shared.searchParams.set(BOT_DATA.isLocalDraft?'draft':'id',BOT_DATA.id);
  copyTextFallback(BOT_DATA.isLocalDraft?shared.href:Routes.url('character',BOT_DATA.id,BOT_DATA.name));
  showToast('Character link copied to clipboard!');
});

// Visitor Report & Block Character handlers
let pendingCharModAction = null;
const charReportOtherInput = document.getElementById('charReportOtherInput');

document.querySelectorAll('input[name="charReportReason"]').forEach(radio => {
  radio.addEventListener('change', () => {
    const isOther = radio.value === 'Other' && radio.checked;
    if (charReportOtherInput) {
      charReportOtherInput.style.display = isOther ? 'block' : 'none';
      if (isOther) charReportOtherInput.focus();
    }
  });
});

const banRequest=document.createElement('button');
banRequest.type='button';banRequest.className='btn btn-ghost rt-ban-request';banRequest.textContent='Request ban';
banRequest.onclick=()=>{if(BOT_DATA.id&&!BOT_DATA.isLocalDraft)RT.notice('character',BOT_DATA.id)};
document.getElementById('openReportCharBtn')?.after(banRequest);
document.getElementById('openReportCharBtn')?.addEventListener('click', () => {
  document.querySelectorAll('input[name="charReportReason"]').forEach(r => { r.checked = false; });
  if (charReportOtherInput) { charReportOtherInput.value = ''; charReportOtherInput.style.display = 'none'; }
  openModal('reportCharModal');
});

document.getElementById('continueReportCharBtn')?.addEventListener('click', () => {
  const selected = document.querySelector('input[name="charReportReason"]:checked');
  if (!selected) { showToast('Please choose a reason for reporting.'); return; }
  const details = selected.value === 'Other' ? (charReportOtherInput?.value.trim() || '') : '';
  if (selected.value === 'Other' && !details) {
    showToast('Please describe the reason for your report.');
    charReportOtherInput?.focus();
    return;
  }
  pendingCharModAction = { type: 'report', reason: selected.value, details };
  document.getElementById('confirmCharModTitle').textContent = 'Confirm Report?';
  document.getElementById('confirmCharModText').textContent =
    `Send report against "${BOT_DATA.name}" for "${selected.value}"? This report will be forwarded to moderation.`;
  document.getElementById('submitCharModBtn').textContent = 'Send Report';
  closeModals();
  openModal('confirmCharModModal');
});

document.getElementById('openBlockCharBtn')?.addEventListener('click', () => {
  pendingCharModAction = { type: 'block' };
  document.getElementById('confirmCharModTitle').textContent = 'Block Character?';
  document.getElementById('confirmCharModText').textContent =
    `Are you sure you want to block "${BOT_DATA.name}"? It will be hidden from your Rosethorn feeds.`;
  document.getElementById('submitCharModBtn').textContent = 'Yes, Block Character';
  openModal('confirmCharModModal');
});

document.getElementById('submitCharModBtn')?.addEventListener('click', async () => {
  if (!pendingCharModAction) return;
  const action = pendingCharModAction;
  pendingCharModAction = null;
  closeModals();

  if (action.type === 'report') {
    const payload = {
      characterId: BOT_DATA.id,
      characterName: BOT_DATA.name,
      targetUrl: location.href,
      reason: action.reason,
      details: action.details,
      createdAt: new Date().toISOString()
    };
    try {
      const ep = API.endpoints.reports ? API.endpoints.reports() : '/api/reports';
      const res = await fetch(ep, {
        method: 'POST', credentials: 'include', headers: DB_CONFIG.headers, body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('Report failed');
      showToast('Report submitted to moderation.');
    } catch (_) {
      showToast('Report not sent. Sign in, check the target and try again later.');
    }
  } else if (action.type === 'block') {
    try {
      const ep = API.endpoints.blockCharacter ? API.endpoints.blockCharacter(BOT_DATA.id) : `/api/characters/${encodeURIComponent(BOT_DATA.id)}/block`;
      await fetch(ep, { method: 'POST', credentials: 'include', headers: DB_CONFIG.headers });
    } catch (_) {}
    try {
      const list = JSON.parse(localStorage.getItem('rosethorn_blocked_characters') || '[]');
      if (!list.some(c => String(c.id || c.characterId) === String(BOT_DATA.id))) {
        list.push({
          id: BOT_DATA.id,
          name: BOT_DATA.name,
          creatorUsername: BOT_DATA.author,
          avatarUrl: BOT_DATA.avatarUrl
        });
        localStorage.setItem('rosethorn_blocked_characters', JSON.stringify(list));
      }
    } catch (_) {}
    showToast(`"${BOT_DATA.name}" has been blocked.`);
  }
});
document.querySelectorAll('[data-toast]').forEach(el => {
  el.addEventListener('click', () => showToast(el.dataset.toast));
});



// =========================================================================
// INITIALIZE PAGE
// =========================================================================
// DATABASE LOADER BY URL ?id= PARAMETER
// =========================================================================
// =========================================================================
// PUBLISH FLOW (IMMEDIATE OR SCHEDULED COUNTDOWN + DOUBLE CONFIRMATION)
// =========================================================================
const PUBLISH_STATE_KEY = 'rosethorn_publish_state_v1';
let publishCountdownInterval = null;
let pendingPublishIntent = null;

function formatCountdown(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = n => String(n).padStart(2, '0');
  return [pad(d*24+h),pad(m),pad(s)].join(':');
}

function persistPublishStateLocally(id, patch) {
  if (!id) return;
  try {
    const map = JSON.parse(localStorage.getItem(PUBLISH_STATE_KEY) || '{}');
    map[id] = { ...(map[id] || {}), ...patch, updatedAt: new Date().toISOString() };
    localStorage.setItem(PUBLISH_STATE_KEY, JSON.stringify(map));
  } catch (_) {}

  try {
    const drafts = JSON.parse(localStorage.getItem(('rosethorn_character_drafts_v1:' + window.RT.owner())) || '[]');
    const idx = drafts.findIndex(d => String(d.id) === String(id));
    if (idx >= 0) {
      drafts[idx] = { ...drafts[idx], ...patch, updatedAt: new Date().toISOString() };
      localStorage.setItem(('rosethorn_character_drafts_v1:' + window.RT.owner()), JSON.stringify(drafts));
    }
  } catch (_) {}
}

function loadPersistedPublishState(id) {
  if (!id) return null;
  try {
    const map = JSON.parse(localStorage.getItem(PUBLISH_STATE_KEY) || '{}');
    return map[id] || null;
  } catch (_) {
    return null;
  }
}

async function persistPublishStateToDB(patch) {
  if(!BOT_DATA.id||BOT_DATA.isLocalDraft){
    showToast('Save the character online before publishing.');return false;
  }
  try{
    const res=await fetch(API.endpoints.characterById(BOT_DATA.id),{
      method:'PATCH',headers:DB_CONFIG.headers,credentials:'include',body:JSON.stringify(patch)
    });
    if(!res.ok)throw Error();
    return true;
  }catch{
    showToast('Publication failed. Reloading the saved status…');
    await loadCharacterFromDB();syncSettingsUI();return false;
  }
}

function stopPublishCountdown() {
  if (publishCountdownInterval) {
    clearInterval(publishCountdownInterval);
    publishCountdownInterval = null;
  }
}

async function triggerAutoPublishFromSchedule() {
  stopPublishCountdown();
  const nowIso = new Date().toISOString();
  BOT_DATA.status = 'published';
  BOT_DATA.scheduledPublishAt = null;
  BOT_DATA.settings.isPublic = true;
  BOT_DATA.publishedAt = new Date(nowIso).toLocaleString();
  const pubMeta = document.getElementById('metaPublished');
  if (pubMeta) pubMeta.textContent = BOT_DATA.publishedAt;
  const pubToggle = document.getElementById('togglePublic');
  if (pubToggle) pubToggle.checked = true;
  // The server publishes by timestamp. Keep that date for Rising and never re-publish a cancelled schedule.
  syncSettingsUI();
  showToast(`"${BOT_DATA.name}" is now published!`);
}

function syncPublishStudioUI() {
  const pill = document.getElementById('publishStatusPill');
  const bannerHero = document.getElementById('charBannerHero');
  const bannerCdOverlay = document.getElementById('bannerCountdownOverlay');
  const bannerCdTimer = document.getElementById('bannerCountdownTimer');
  const bannerCdDate = document.getElementById('bannerCountdownDate');
  const pubBtn = document.getElementById('openPublishModalBtn');
  const unpubBtn = document.getElementById('unpublishCharBtn');
  const cancelSchedBtn = document.getElementById('cancelScheduleBtn');
  const PUBLISH_LOCK_SVG = '<svg width="15" height="15" viewBox="0 0 56 56" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M 40.3163 3.2969 C 33.7070 3.2969 27.3320 7.8438 27.3320 17.5234 L 27.3320 24.9063 L 7.2460 24.9063 C 4.1288 24.9063 2.6757 26.3828 2.6757 29.7344 L 2.6757 47.8750 C 2.6757 51.2266 4.1288 52.7031 7.2460 52.7031 L 30.8242 52.7031 C 33.9413 52.7031 35.3944 51.2266 35.3944 47.8750 L 35.3944 29.7344 C 35.3944 26.5000 34.0351 25.0234 31.1054 24.9297 L 31.1054 17.0313 C 31.1054 10.3750 35.4179 6.8828 40.3163 6.8828 C 45.2382 6.8828 49.5505 10.3750 49.5505 17.0313 L 49.5505 22.4219 C 49.5505 24.0860 50.3708 24.7891 51.4489 24.7891 C 52.4804 24.7891 53.3243 24.1563 53.3243 22.4922 L 53.3243 17.5234 C 53.3243 7.8438 46.9259 3.2969 40.3163 3.2969 Z"/></svg>';
  if (!pubBtn) return;

  stopPublishCountdown();

  if (BOT_DATA.status === 'scheduled' && BOT_DATA.scheduledPublishAt) {
    const targetMs = Date.parse(BOT_DATA.scheduledPublishAt);
    if (!Number.isFinite(targetMs) || targetMs <= Date.now()) {
      triggerAutoPublishFromSchedule();
      return;
    }
    if (pill) { pill.className = 'publish-status-pill is-scheduled'; pill.textContent = '⏳ Scheduled'; }
    if (bannerHero) bannerHero.classList.add('is-scheduled-blur');
    if (bannerCdOverlay) bannerCdOverlay.classList.add('visible');
    if (bannerCdDate) {
      bannerCdDate.textContent = new Date(targetMs).toLocaleString(undefined, {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
      });
    }
    if (bannerCdTimer) bannerCdTimer.textContent = formatCountdown(targetMs - Date.now());
    pubBtn.innerHTML = `${PUBLISH_LOCK_SVG}<span>Change Publish Schedule</span>`;
    if (unpubBtn) unpubBtn.style.display = 'none';
    if (cancelSchedBtn) cancelSchedBtn.style.display = 'inline-flex';

    publishCountdownInterval = setInterval(() => {
      const left = targetMs - Date.now();
      if (left <= 0) {
        triggerAutoPublishFromSchedule();
      } else if (bannerCdTimer) {
        bannerCdTimer.textContent = formatCountdown(left);
      }
    }, 1000);
  } else if (BOT_DATA.status === 'draft' || BOT_DATA.status === 'private' || !BOT_DATA.settings.isPublic) {
    if (pill) { pill.className = 'publish-status-pill is-draft'; pill.textContent = 'Private'; }
    if (bannerHero) bannerHero.classList.remove('is-scheduled-blur');
    if (bannerCdOverlay) bannerCdOverlay.classList.remove('visible');
    pubBtn.innerHTML = `${PUBLISH_LOCK_SVG}<span>Publish</span>`;
    if (unpubBtn) unpubBtn.style.display = 'none';
    if (cancelSchedBtn) cancelSchedBtn.style.display = 'none';
  } else {
    if (pill) { pill.className = 'publish-status-pill is-published'; pill.textContent = 'Public'; }
    if (bannerHero) bannerHero.classList.remove('is-scheduled-blur');
    if (bannerCdOverlay) bannerCdOverlay.classList.remove('visible');
    pubBtn.innerHTML = `${PUBLISH_LOCK_SVG}<span>Republish / Schedule</span>`;
    if (unpubBtn) unpubBtn.style.display = 'inline-flex';
    if (cancelSchedBtn) cancelSchedBtn.style.display = 'none';
  }
}

// Custom Dark Rosethorn Calendar & Time Picker
let calState = {
  viewYear: new Date().getFullYear(),
  viewMonth: new Date().getMonth(),
  selectedDate: new Date(Date.now() + 60 * 60 * 1000)
};

function syncCustomCalendar() {
  const pad = n => String(n).padStart(2, '0');
  const sel = calState.selectedDate;
  const monthLabel = document.getElementById('rtCalMonthLabel');
  const daysGrid = document.getElementById('rtCalDaysGrid');
  const hourVal = document.getElementById('rtCalHourVal');
  const minVal = document.getElementById('rtCalMinVal');
  const summary = document.getElementById('rtCalSummary');
  const hiddenInput = document.getElementById('publishScheduleInput');
  if (!daysGrid || !hiddenInput) return;

  const monthDate = new Date(calState.viewYear, calState.viewMonth, 1);
  if (monthLabel) {
    monthLabel.textContent = monthDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }
  if (hourVal) hourVal.value = pad(sel.getHours());
  if (minVal) minVal.value = pad(sel.getMinutes());

  hiddenInput.value = `${sel.getFullYear()}-${pad(sel.getMonth() + 1)}-${pad(sel.getDate())}T${pad(sel.getHours())}:${pad(sel.getMinutes())}`;
  if (summary) {
    summary.textContent = `${pad(sel.getDate())}.${pad(sel.getMonth() + 1)}.${sel.getFullYear()} · ${pad(sel.getHours())}:${pad(sel.getMinutes())}`;
  }

  daysGrid.innerHTML = '';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const firstDayOffset = (monthDate.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(calState.viewYear, calState.viewMonth + 1, 0).getDate();
  const prevMonthDays = new Date(calState.viewYear, calState.viewMonth, 0).getDate();

  for (let i = firstDayOffset - 1; i >= 0; i--) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rt-cal-day is-other';
    btn.textContent = String(prevMonthDays - i);
    btn.disabled = true;
    daysGrid.appendChild(btn);
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const cellDate = new Date(calState.viewYear, calState.viewMonth, d);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rt-cal-day';
    btn.textContent = String(d);
    if (cellDate.getTime() === today.getTime()) btn.classList.add('is-today');
    if (
      sel.getFullYear() === calState.viewYear &&
      sel.getMonth() === calState.viewMonth &&
      sel.getDate() === d
    ) {
      btn.classList.add('is-selected');
    }
    if (cellDate < today) {
      btn.disabled = true;
    } else {
      btn.addEventListener('click', () => {
        calState.selectedDate = new Date(
          calState.viewYear,
          calState.viewMonth,
          d,
          calState.selectedDate.getHours(),
          calState.selectedDate.getMinutes()
        );
        syncCustomCalendar();
      });
    }
    daysGrid.appendChild(btn);
  }
}

document.getElementById('rtCalPrev')?.addEventListener('click', () => {
  calState.viewMonth -= 1;
  if (calState.viewMonth < 0) { calState.viewMonth = 11; calState.viewYear -= 1; }
  syncCustomCalendar();
});
document.getElementById('rtCalNext')?.addEventListener('click', () => {
  calState.viewMonth += 1;
  if (calState.viewMonth > 11) { calState.viewMonth = 0; calState.viewYear += 1; }
  syncCustomCalendar();
});
for(const [unit,max] of [['Hour',23],['Min',59]]){
  const field=document.getElementById('rtCal'+unit+'Val');
  field.addEventListener('focus',()=>field.select());
  field.addEventListener('input',()=>{
    field.value=field.value.replace(/\D/g,'').slice(0,2);
    if(calState.selectedDate&&field.value&&Number(field.value)<=max){
      if(unit==='Hour')calState.selectedDate.setHours(Number(field.value));
      else calState.selectedDate.setMinutes(Number(field.value));
    }
  });
  field.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();field.blur()}});
  field.addEventListener('blur',()=>{
    if(!calState.selectedDate)return;
    if(field.value&&Number(field.value)<=max){
      if(unit==='Hour')calState.selectedDate.setHours(Number(field.value));
      else calState.selectedDate.setMinutes(Number(field.value));
    }else showToast(unit==='Hour'?'Enter an hour from 00 to 23.':'Enter minutes from 00 to 59.');
    syncCustomCalendar();
  });
}
document.getElementById('rtCalHourInc')?.addEventListener('click', () => {
  calState.selectedDate.setHours((calState.selectedDate.getHours() + 1) % 24);
  syncCustomCalendar();
});
document.getElementById('rtCalHourDec')?.addEventListener('click', () => {
  calState.selectedDate.setHours((calState.selectedDate.getHours() + 23) % 24);
  syncCustomCalendar();
});
document.getElementById('rtCalMinInc')?.addEventListener('click', () => {
  calState.selectedDate.setMinutes((calState.selectedDate.getMinutes() + 5) % 60);
  syncCustomCalendar();
});
document.getElementById('rtCalMinDec')?.addEventListener('click', () => {
  calState.selectedDate.setMinutes((calState.selectedDate.getMinutes() + 55) % 60);
  syncCustomCalendar();
});

function setDefaultScheduleInputValue() {
  const target = (BOT_DATA.scheduledPublishAt && Date.parse(BOT_DATA.scheduledPublishAt) > Date.now())
    ? new Date(BOT_DATA.scheduledPublishAt)
    : new Date(Date.now() + 60 * 60 * 1000);
  calState.selectedDate = target;
  calState.viewYear = target.getFullYear();
  calState.viewMonth = target.getMonth();
  syncCustomCalendar();
}

document.querySelectorAll('input[name="publishMode"]').forEach(radio => {
  radio.addEventListener('change', () => {
    const mode = radio.value;
    document.querySelectorAll('.publish-mode-card').forEach(card => {
      card.classList.toggle('active', card.dataset.publishMode === mode);
    });
    document.getElementById('publishScheduleGroup').style.display = mode === 'schedule' ? 'block' : 'none';
    if (mode === 'schedule') setDefaultScheduleInputValue();
  });
});

document.getElementById('openPublishModalBtn').addEventListener('click', () => {
  if (!isCurrentUserAuthor()) return;
  document.getElementById('publishChoiceCharName').textContent = BOT_DATA.name;
  const isSched = BOT_DATA.status === 'scheduled';
  const targetMode = isSched ? 'schedule' : 'now';
  const radio = document.querySelector(`input[name="publishMode"][value="${targetMode}"]`);
  if (radio) {
    radio.checked = true;
    radio.dispatchEvent(new Event('change'));
  }
  openModal('publishChoiceModal');
});

document.getElementById('continuePublishBtn').addEventListener('click', () => {
  const selected = document.querySelector('input[name="publishMode"]:checked');
  const mode = selected ? selected.value : 'now';

  if (mode === 'schedule') {
    syncCustomCalendar();
    const rawVal = document.getElementById('publishScheduleInput').value;
    if (!rawVal) {
      showToast('Please select a publication date and time');
      return;
    }
    const dt = new Date(rawVal);
    if (Number.isNaN(dt.getTime()) || dt.getTime() <= Date.now() + 15000) {
      showToast('Please choose a date and time in the future');
      return;
    }
    pendingPublishIntent = { mode: 'schedule', scheduledPublishAt: dt.toISOString(), displayTime: dt.toLocaleString() };
    document.getElementById('publishConfirmTitle').textContent = 'Confirm Scheduled Publish?';
    document.getElementById('publishConfirmText').innerHTML =
      `Are you sure you want to schedule <strong style="color:var(--text);">${escapeHtml(BOT_DATA.name)}</strong> to publish automatically on <strong style="color:var(--mint);">${escapeHtml(pendingPublishIntent.displayTime)}</strong>? This countdown will be saved to the database.`;
    document.getElementById('finalConfirmPublishBtn').innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 1024 1024" fill="none" aria-hidden="true" style="display:inline-block;vertical-align:-2px;margin-right:6px;flex-shrink:0;"><path d="M511.0272 952.9344A440.9344 440.9344 0 1 1 951.9616 512a441.4464 441.4464 0 0 1-440.9344 440.9344z m0-820.4288A379.4944 379.4944 0 1 0 890.5216 512a379.904 379.904 0 0 0-379.4944-379.4944z" fill="currentColor"/><path d="M717.4656 579.5328H500.7872a30.72 30.72 0 0 1-30.72-30.72V330.752a30.72 30.72 0 0 1 61.44 0v187.3408h185.9584a30.72 30.72 0 0 1 0 61.44z" fill="currentColor"/></svg><span>Confirm Schedule</span>';
  } else {
    pendingPublishIntent = { mode: 'now' };
    document.getElementById('publishConfirmTitle').textContent = 'Confirm Immediate Publish?';
    document.getElementById('publishConfirmText').innerHTML =
      `Are you sure you want to publish <strong style="color:var(--text);">${escapeHtml(BOT_DATA.name)}</strong> right now? It will immediately become visible to users.`;
    document.getElementById('finalConfirmPublishBtn').innerHTML = '<svg width="15" height="15" viewBox="0 0 56 56" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:inline-block;vertical-align:-2px;margin-right:6px;flex-shrink:0;"><path d="M 40.3163 3.2969 C 33.7070 3.2969 27.3320 7.8438 27.3320 17.5234 L 27.3320 24.9063 L 7.2460 24.9063 C 4.1288 24.9063 2.6757 26.3828 2.6757 29.7344 L 2.6757 47.8750 C 2.6757 51.2266 4.1288 52.7031 7.2460 52.7031 L 30.8242 52.7031 C 33.9413 52.7031 35.3944 51.2266 35.3944 47.8750 L 35.3944 29.7344 C 35.3944 26.5000 34.0351 25.0234 31.1054 24.9297 L 31.1054 17.0313 C 31.1054 10.3750 35.4179 6.8828 40.3163 6.8828 C 45.2382 6.8828 49.5505 10.3750 49.5505 17.0313 L 49.5505 22.4219 C 49.5505 24.0860 50.3708 24.7891 51.4489 24.7891 C 52.4804 24.7891 53.3243 24.1563 53.3243 22.4922 L 53.3243 17.5234 C 53.3243 7.8438 46.9259 3.2969 40.3163 3.2969 Z"/></svg><span>Confirm Publish Now</span>';
  }

  closeModals();
  openModal('publishConfirmModal');
});

document.getElementById('backToPublishChoiceBtn').addEventListener('click', () => {
  closeModals();
  openModal('publishChoiceModal');
});

document.getElementById('finalConfirmPublishBtn').addEventListener('click', async () => {
  if (!isCurrentUserAuthor() || !pendingPublishIntent) return;
  const intent = pendingPublishIntent;
  pendingPublishIntent = null;
  closeModals();

  if (intent.mode === 'now') {
    const nowIso = new Date().toISOString();
    BOT_DATA.status = 'published';
    BOT_DATA.scheduledPublishAt = null;
    BOT_DATA.settings.isPublic = true;
    BOT_DATA.publishedAt = new Date(nowIso).toLocaleString();
    document.getElementById('metaPublished').textContent = BOT_DATA.publishedAt;
    const _tp1 = document.getElementById('togglePublic'); if (_tp1) _tp1.checked = true;
    if(!await persistPublishStateToDB({
      status: 'published',
      isPublic: true,
      scheduledPublishAt: null,
      publishedAt: nowIso
    }))return;
    syncSettingsUI();
    showToast(`"${BOT_DATA.name}" has been published!`);
  } else if (intent.mode === 'schedule') {
    BOT_DATA.status = 'scheduled';
    BOT_DATA.scheduledPublishAt = intent.scheduledPublishAt;
    BOT_DATA.settings.isPublic = false;
    const _tp2 = document.getElementById('togglePublic'); if (_tp2) _tp2.checked = false;
    if(!await persistPublishStateToDB({
      status: 'scheduled',
      isPublic: false,
      scheduledPublishAt: intent.scheduledPublishAt
    }))return;
    syncSettingsUI();
    showToast(`Scheduled "${BOT_DATA.name}" for ${intent.displayTime}`);
  } else if (intent.mode === 'cancel-schedule') {
    BOT_DATA.status = 'private';
    BOT_DATA.scheduledPublishAt = null;
    BOT_DATA.settings.isPublic = false;
    const _tp2 = document.getElementById('togglePublic'); if (_tp2) _tp2.checked = false;
    if(!await persistPublishStateToDB({
      status: 'private',
      isPublic: false,
      scheduledPublishAt: null
    }))return;
    syncSettingsUI();
    showToast('Scheduled publication cancelled. Character is now Private.');
  } else if (intent.mode === 'unpublish') {
    BOT_DATA.status = 'private';
    BOT_DATA.scheduledPublishAt = null;
    BOT_DATA.settings.isPublic = false;
    const _tp2 = document.getElementById('togglePublic'); if (_tp2) _tp2.checked = false;
    if(!await persistPublishStateToDB({
      status: 'private',
      isPublic: false,
      scheduledPublishAt: null
    }))return;
    syncSettingsUI();
    showToast(`"${BOT_DATA.name}" is now hidden (Private).`);
  }
});

document.getElementById('unpublishCharBtn')?.addEventListener('click', () => {
  if (!isCurrentUserAuthor()) return;
  pendingPublishIntent = { mode: 'unpublish' };
  document.getElementById('publishConfirmTitle').textContent = 'Hide Character (Make Private)?';
  document.getElementById('publishConfirmText').innerHTML =
    `Are you sure you want to hide <strong style="color:var(--text);">${escapeHtml(BOT_DATA.name)}</strong>? It will no longer be visible to other users until you publish it again.`;
  document.getElementById('finalConfirmPublishBtn').innerHTML = '<svg width="13" height="13" viewBox="0 0 56 56" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:inline-block;vertical-align:-2px;flex-shrink:0;"><path d="M 28 3.2969 C 20.5 3.2969 14.5 9.2969 14.5 16.7969 L 14.5 24.9063 L 7.246 24.9063 C 4.1288 24.9063 2.6757 26.3828 2.6757 29.7344 L 2.6757 47.875 C 2.6757 51.2266 4.1288 52.7031 7.246 52.7031 L 48.754 52.7031 C 51.8712 52.7031 53.3243 51.2266 53.3243 47.875 L 53.3243 29.7344 C 53.3243 26.3828 51.8712 24.9063 48.754 24.9063 L 41.5 24.9063 L 41.5 16.7969 C 41.5 9.2969 35.5 3.2969 28 3.2969 Z M 18.5 16.7969 C 18.5 11.5078 22.7109 7.2969 28 7.2969 C 33.2891 7.2969 37.5 11.5078 37.5 16.7969 L 37.5 24.9063 L 18.5 24.9063 Z M 28 33 C 30.2091 33 32 34.7909 32 37 C 32 38.4805 31.1968 39.7734 30 40.4648 L 30 45 C 30 46.1046 29.1046 47 28 47 C 26.8954 47 26 46.1046 26 45 L 26 40.4648 C 24.8032 39.7734 24 38.4805 24 37 C 24 34.7909 25.7909 33 28 33 Z"/></svg><span>Yes, Make Private</span>';
  openModal('publishConfirmModal');
});

document.getElementById('cancelScheduleBtn').addEventListener('click', () => {
  if (!isCurrentUserAuthor()) return;
  pendingPublishIntent = { mode: 'cancel-schedule' };
  document.getElementById('publishConfirmTitle').textContent = 'Cancel Scheduled Publish?';
  document.getElementById('publishConfirmText').innerHTML =
    `Stop the countdown and keep <strong style="color:var(--text);">${escapeHtml(BOT_DATA.name)}</strong> as a Draft?`;
  document.getElementById('finalConfirmPublishBtn').textContent = 'Yes, Cancel Countdown';
  openModal('publishConfirmModal');
});

function hydrateBotDataFromRecord(record, isLocalDraft = false) {
  if (!record) return;
  BOT_DATA.id = record.id || BOT_DATA.id;
  BOT_DATA.isLocalDraft = Boolean(isLocalDraft);
  document.getElementById('staffPersonalityBtn').hidden = isLocalDraft || !/^[a-f0-9-]{36}$/i.test(record.id);
  BOT_DATA.authorId = record.authorId || record.author_id || `user-${record.author || 'creator'}`;
  BOT_DATA.chatName=record.chatName?.trim()||record.chat_name?.trim();
  BOT_DATA.name = record.name || BOT_DATA.name;
  BOT_DATA.author = record.author || BOT_DATA.author;
  BOT_DATA.ratingType = record.ratingType || record.rating || BOT_DATA.ratingType;
  BOT_DATA.cardColor = record.cardColor || record.card_color || BOT_DATA.cardColor;
  BOT_DATA.tagBioOverride=record.editorLayout?.tagBioOverride;
  BOT_DATA.bannerUrl = record.bannerUrl || record.banner_url || '';
  if (typeof record.bannerPositionY === 'number') BOT_DATA.bannerPositionY = record.bannerPositionY;
  try {
    const bMap = JSON.parse(localStorage.getItem('rosethorn_character_banner_v1') || '{}');
    const savedB = BOT_DATA.id ? bMap[BOT_DATA.id] : null;
    if (savedB && (isLocalDraft || !('bannerUrl' in record))) {
      if (typeof savedB.bannerUrl === 'string') BOT_DATA.bannerUrl = savedB.bannerUrl;
      if (typeof savedB.bannerPositionY === 'number') BOT_DATA.bannerPositionY = savedB.bannerPositionY;
    }
  } catch (_) {}
  BOT_DATA.avatarUrl = record.avatarUrl || record.avatar_url || '';
  BOT_DATA.authorAvatar=record.authorAvatar;
  BOT_DATA.emojis=record.emojis;
  isFavorited=!!record.liked;
  if(record.updatedAt)BOT_DATA.updatedText='Updated '+new Date(record.updatedAt).toLocaleDateString();
  if (record.tags) BOT_DATA.tags = record.tags;
  if (record.customBio || record.bioHtml || record.description) {
    BOT_DATA.bioHtml = record.bioHtml || record.customBio || `<p>${escapeHtml(record.description)}</p>`;
  }
  if (record.stats) {
    BOT_DATA.stats = { ...BOT_DATA.stats, ...record.stats };
  } else {
    if (typeof record.messagesCount === 'number') BOT_DATA.stats.messages = record.messagesCount;
    if (typeof record.chatsCount === 'number') BOT_DATA.stats.chats = record.chatsCount;
    if (typeof record.likesCount === 'number') BOT_DATA.stats.likes = record.likesCount;
  }
  if (record.soundtrack !== undefined) BOT_DATA.soundtrack = record.soundtrack;
  if (record.lorebook !== undefined) BOT_DATA.lorebook = record.lorebook;
  BOT_DATA.lorebooks=record.lorebooks;
  if (record.definition) BOT_DATA.definition = { ...BOT_DATA.definition, ...record.definition };
  BOT_DATA.tokenCounts=record.definitionTokenCounts||null;
  if (record.settings) BOT_DATA.settings = { ...BOT_DATA.settings, ...record.settings };
  for (const key of ['isPublic', 'allowProxy', 'allowPublishedChats']) {
    if (typeof record[key] === 'boolean') BOT_DATA.settings[key] = record[key];
  }
  if (record.status) BOT_DATA.status = String(record.status).toLowerCase();
  else if (isLocalDraft) BOT_DATA.status = 'draft';
  if (record.scheduledPublishAt || record.scheduled_publish_at) {
    BOT_DATA.scheduledPublishAt = record.scheduledPublishAt || record.scheduled_publish_at;
  }
  if (record.publishedAt) BOT_DATA.publishedAt = new Date(record.publishedAt).toLocaleString();
  if (record.createdAt) BOT_DATA.createdAt = new Date(record.createdAt).toLocaleDateString();

  const savedPub = loadPersistedPublishState(BOT_DATA.id);
  if (savedPub && isLocalDraft) {
    if (savedPub.status) BOT_DATA.status = savedPub.status;
    if ('scheduledPublishAt' in savedPub) BOT_DATA.scheduledPublishAt = savedPub.scheduledPublishAt;
    if (typeof savedPub.isPublic === 'boolean') BOT_DATA.settings.isPublic = savedPub.isPublic;
    if (savedPub.publishedAt) BOT_DATA.publishedAt = new Date(savedPub.publishedAt).toLocaleString();
  }

  if (BOT_DATA.status === 'draft' || BOT_DATA.status === 'scheduled') {
    BOT_DATA.settings.isPublic = false;
  }
  const _tp3 = document.getElementById('togglePublic'); if (_tp3) _tp3.checked = Boolean(BOT_DATA.settings.isPublic);

  if (Array.isArray(record.comments)) comments = record.comments;
}

async function loadSessionAndPersonasFromDB() {
  const personas=window.RosethornChats.personas().catch(()=>[]);
  try {
    const res = await fetch(DB_CONFIG.meUrl, { headers: DB_CONFIG.headers, credentials: 'include' });
    if (res.ok) {
      const data = await res.json();
      const u = data.user || data;
      if (u && u.id) {
        CURRENT_USER = u;
        const avBtn = document.getElementById('headerAvatarBtn');
        if (avBtn && u.username) avBtn.textContent = u.username.charAt(0).toUpperCase();
      }
    }
  } catch (err) {
    console.info('Auth DB endpoint not connected yet:', err);
  }

  PERSONAS = await personas;
  activePersonaId = PERSONAS.find(p => p.isDefault)?.id || '';
}

async function loadCharacterFromDB() {
  const params = new URLSearchParams(window.location.search);
  const requestedId = params.get('id');
  const requestedDraftId = params.get('draft');
  // Run independent reads together; keep the existing complete-page reveal.
  const sessionTask=loadSessionAndPersonasFromDB();
  const commentsTask=requestedId&&!requestedDraftId?fetch(API.endpoints.characterComments(requestedId),{
    headers:DB_CONFIG.headers,credentials:'include'
  }).then(async res=>{if(!res.ok)return null;const data=await res.json();return Array.isArray(data)?data:(data.comments||data.data||[]);}).catch(()=>null):Promise.resolve(null);
  const followingTask=window.RosethornFollowing.list().catch(()=>[]);
  let loaded = false;

  if (requestedDraftId) {
    try {
      const drafts = JSON.parse(localStorage.getItem(('rosethorn_character_drafts_v1:' + window.RT.owner())) || '[]');
      const foundDraft = drafts.find(d => String(d.id) === String(requestedDraftId));
      if (foundDraft) {
        hydrateBotDataFromRecord(foundDraft, true);
        loaded = true;
      }
    } catch (_) {}
  }

  if (!loaded && requestedId && DB_CONFIG.apiUrl) {
    try {
      const res = await fetch(API.endpoints.characterById(requestedId), {
        headers: DB_CONFIG.headers,
        credentials: 'include'
      });
      if (res.ok) {
        const payload = await res.json();
        hydrateBotDataFromRecord(payload.character || payload.data || payload);
        loaded = true;
      }
    } catch (err) {
      console.info('Character DB endpoint not connected yet:', err);
    }
  }

  if (!loaded && requestedId) {
    try {
      const cached = JSON.parse(sessionStorage.getItem(('rosethorn_active_bot:' + window.RT.owner())) || 'null');
      if (cached && cached.id === requestedId) {
        hydrateBotDataFromRecord(cached);
        loaded = true;
      }
    } catch (_) {}
  }

  const [,loadedComments,authors]=await Promise.all([sessionTask,commentsTask,followingTask,loaded?refreshContinueChat():Promise.resolve()]);
  if(requestedId&&loaded&&Array.isArray(loadedComments))comments=loadedComments;
  if(loaded&&BOT_DATA.author)isFollowingCreator=authors.includes(window.RosethornFollowing.normalize(BOT_DATA.author));

  if (!loaded) {
    BOT_DATA = createEmptyBotData();
    BOT_DATA.name = requestedId ? 'Character not found' : 'No character selected';
    BOT_DATA.bioHtml = '<p class="bio-empty-state">Character data will load automatically from your database once connected (GET /api/characters/:id).</p>';
  }

  renderBanner();
  renderHeroTags();
  renderHeroStats();
  paintLike();
  async function refreshCounts(){
    if(document.hidden||!BOT_DATA.id||BOT_DATA.isLocalDraft)return;
    try{
      const [row]=await RT.activity([{id:BOT_DATA.id}],'character');
      if(row.stats){BOT_DATA.stats=row.stats;isFavorited=row.liked;renderHeroStats();paintLike();}
    }catch{}
  }
  window.addEventListener('pageshow',refreshCounts);
  document.addEventListener('visibilitychange',refreshCounts);
  setInterval(refreshCounts,30000);
  renderBioAndDefinition();
  renderSoundtrack();
  renderLorebook();
  renderPersonas();
  renderComments();
  syncSettingsUI();
  if (loaded && BOT_DATA.author) {
    renderCreatorFollow();
    creatorFollowButton.disabled = false;
  }
  if (BOT_DATA.soundtrack && BOT_DATA.soundtrack.url && window.SC && window.SC.Widget) {
    initSoundCloudWidget();
  }
}

// =========================================================================
// INITIALIZE PAGE
// =========================================================================
const linkedChatParams = new URLSearchParams(location.search);
const linkedChatId = linkedChatParams.get('chat');
if (linkedChatId) {
  const characterId=linkedChatParams.get('draft')||linkedChatParams.get('id');
  location.replace(window.RosethornChats.href(linkedChatId,characterId?{characterId,draft:linkedChatParams.has('draft')}:null));
}
else loadCharacterFromDB();
window.addEventListener('load', () => {
  if (BOT_DATA.soundtrack && BOT_DATA.soundtrack.url && window.SC && window.SC.Widget) {
    initSoundCloudWidget();
  }
});


// Keep actions sticky only when the entire sidebar fits below the header.
// On short viewports or when author/lorebook controls expand, let the page scroll it.
(function initAdaptiveSidebar(){
  const sidebar=document.querySelector('.side-column');
  const header=document.querySelector('.site-header');
  if(!sidebar)return;
  const sync=()=>{
    const top=Math.max(90,Math.ceil(header?.getBoundingClientRect().height||0)+16);
    const viewport=Math.min(window.innerHeight,window.visualViewport?.height||window.innerHeight);
    const height=sidebar.getBoundingClientRect().height;
    sidebar.style.setProperty('--sidebar-sticky-top',top+'px');
    sidebar.classList.toggle('is-sticky-fit',height>0&&height<=viewport-top-16);
  };
  sync();
  if(window.ResizeObserver){
    const observer=new ResizeObserver(sync);
    observer.observe(sidebar);
    if(header)observer.observe(header);
  }
  window.addEventListener('resize',sync,{passive:true});
  window.visualViewport?.addEventListener('resize',sync,{passive:true});
})();
