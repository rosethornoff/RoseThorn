/*
  ROSETHORN PROFILE API CONTRACT
  ------------------------------
  GET /api/profile/me                  -> current creator profile
  PATCH /api/profile/me                -> owner-only profile fields + optional avatar upload (multipart FormData)
  GET /api/profiles/:username          -> public creator profile (when ?user=username is present)
  POST /api/profiles/:username/posts   -> owner-only; multipart FormData: contentHtml + attachments[]
  POST /api/posts/:postId/like         -> follower-only; returns { liked, likesCount }
  GET  /api/posts/:postId/comments     -> follower-only comment list
  POST /api/posts/:postId/comments     -> follower-only; JSON { text, gifUrl }, returns { comment, commentsCount }

  Profile response fields:
  {
    id, displayName, username, avatarUrl, pronouns, joinedAt, bio,
    creatorClass, verified, isOwner,
    eventMedals: [                       // Only shown when array has >= 1 earned medal/badge
      { id, title, icon, imageUrl, eventName, description }
    ],
    viewer: { isAuthenticated, isFollowing, canInteract },
    popularTags: [{ name, usageCount }],
    stats: { followers, characters, chats, messages, avgMessagesPerChat, kudos },
    characters: [{ id, name, description, tags: [], chats, likes, updatedAt, imageUrl }],
    lorebooks: [{ id, title, description, entriesCount, updatedAt }],
    posts: [{ id, contentHtml, createdAt, likesCount, commentsCount, likedByViewer,
              attachments: [{ id, url, mimeType, fileName }]}]
  }
*/
const ROSE_BUD_SVG = '<svg class="rt-rose-bud" viewBox="0 0 100 100" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M93.6 70.3Q93.8 64.1 92.4 63.7Q91.0 63.3 87.9 64.8Q84.8 66.4 80.7 66.6Q76.6 66.8 70.7 65.2Q64.8 63.7 63.1 67.4Q61.3 71.1 63.7 73.4Q66.0 75.8 66.6 80.1Q67.2 84.4 64.8 89.1Q62.5 93.8 67.6 94.3Q72.7 94.9 80.9 92.0Q89.1 89.1 91.2 82.8Q93.4 76.6 93.6 70.3ZM16.6 50.4Q12.1 52.7 10.0 56.8Q7.8 60.9 7.6 64.8Q7.4 68.8 10.2 80.1Q12.9 91.4 29.5 93.4Q46.1 95.3 52.1 92.4Q58.2 89.5 60.0 85.7Q61.7 82.0 61.5 78.1Q61.3 74.2 53.5 74.6Q45.7 75.0 42.0 74.0Q38.3 73.0 32.6 68.8Q27.0 64.5 24.0 56.2Q21.1 48.0 16.6 50.4ZM45.7 35.4Q45.3 34.8 43.8 35.7Q42.2 36.7 41.6 38.3Q41.0 39.8 41.2 41.2Q41.4 42.6 42.6 44.3Q43.8 46.1 45.1 46.7Q46.5 47.3 47.7 47.3Q48.8 47.3 51.0 45.9Q53.1 44.5 53.7 43.4Q54.3 42.2 54.3 40.4Q54.3 38.7 53.3 37.3Q52.3 35.9 51.6 35.9Q50.8 35.9 51.2 37.7Q51.6 39.5 51.4 40.2Q51.2 41.0 50.6 41.4Q50.0 41.8 48.4 41.8Q46.9 41.8 45.9 40.8Q44.9 39.8 45.5 37.9Q46.1 35.9 45.7 35.4ZM44.9 28.5Q41.0 27.3 37.3 28.9Q33.6 30.5 30.9 33.4Q28.1 36.3 27.1 39.1Q26.2 41.8 26.4 46.7Q26.6 51.6 30.7 58.4Q34.8 65.2 38.5 67.2Q42.2 69.1 46.3 69.3Q50.4 69.5 53.3 67.8Q56.2 66.0 56.2 63.3Q56.2 60.5 50.6 58.4Q44.9 56.2 42.2 53.5Q39.5 50.8 37.5 46.7Q35.5 42.6 35.7 39.6Q35.9 36.7 37.5 34.8Q39.1 32.8 43.9 31.2Q48.8 29.7 44.9 28.5ZM17.8 29.3Q17.6 26.6 15.4 26.6Q13.3 26.6 11.1 27.3Q9.0 28.1 4.5 31.2Q0.0 34.4 1.0 39.3Q2.0 44.1 3.1 46.3Q4.3 48.4 5.7 49.4Q7.0 50.4 10.0 48.6Q12.9 46.9 15.4 46.3Q18.0 45.7 18.9 41.4Q19.9 37.1 18.9 34.6Q18.0 32.0 17.8 29.3ZM61.3 27.0Q57.8 26.2 56.2 27.0Q54.7 27.7 54.5 28.9Q54.3 30.1 56.8 33.2Q59.4 36.3 59.8 39.1Q60.2 41.8 57.4 45.7Q54.7 49.6 52.3 50.6Q50.0 51.6 52.3 53.3Q54.7 55.1 57.6 55.3Q60.5 55.5 62.9 54.3Q65.2 53.1 66.8 51.4Q68.4 49.6 69.3 47.1Q70.3 44.5 70.3 41.2Q70.3 37.9 69.1 34.6Q68.0 31.2 66.4 29.5Q64.8 27.7 61.3 27.0ZM77.9 21.3Q75.0 21.1 74.2 21.3Q73.4 21.5 73.0 24.8Q72.7 28.1 74.6 32.0Q76.6 35.9 76.6 40.6Q76.6 45.3 75.0 49.6Q73.4 53.9 70.7 56.4Q68.0 59.0 72.3 60.4Q76.6 61.7 80.3 61.7Q84.0 61.7 86.3 60.9Q88.7 60.2 91.8 57.4Q94.9 54.7 97.3 48.4Q99.6 42.2 96.5 36.3Q93.4 30.5 90.8 27.7Q88.3 25.0 84.6 23.2Q80.9 21.5 77.9 21.3ZM68.8 22.9Q68.8 19.5 66.8 16.2Q64.8 12.9 61.7 10.4Q58.6 7.8 54.3 6.2Q50.0 4.7 46.1 4.7Q42.2 4.7 38.3 6.4Q34.4 8.2 30.9 11.7Q27.3 15.2 25.6 18.8Q23.8 22.3 23.6 26.2Q23.4 30.1 24.2 31.4Q25.0 32.8 30.5 28.5Q35.9 24.2 46.1 22.7Q56.2 21.1 60.0 21.7Q63.7 22.3 66.2 24.2Q68.8 26.2 68.8 22.9Z"/></svg>';

const API = window.ROSETHORN_API || {
  baseUrl: '/api',
  headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
  endpoints: {
    me: () => '/api/auth/me',
    myProfile: () => '/api/profile/me',
    myPosts: () => '/api/profile/me/posts',
    profileByUsername: u => `/api/profiles/${encodeURIComponent(u)}`,
    profilePosts: u => `/api/profiles/${encodeURIComponent(u)}/posts`
  }
};
const profileParams = new URLSearchParams(location.search);
const requestedUser = profileParams.get('user') || profileParams.get('author');
let pendingAwardsLink=profileParams.get('awards')==='1'&&!requestedUser&&!profileParams.has('authorPreview');
let pendingWardrobeLink=profileParams.get('customize')==='cosmetics'&&!requestedUser&&!profileParams.has('authorPreview');
const PROFILE_ENDPOINT = requestedUser
  ? API.endpoints.profileByUsername(requestedUser)
  : API.endpoints.myProfile();
const POST_ENDPOINT = requestedUser
  ? API.endpoints.profilePosts(requestedUser)
  : API.endpoints.myPosts();
const toastEl = document.getElementById('toast');
const editor = document.getElementById('postEditor');
const fileInput = document.getElementById('postFiles');
const attachmentTray = document.getElementById('attachmentTray');
const editBackdrop = document.getElementById('editProfileBackdrop');
const editForm = document.getElementById('editProfileForm');
const deletePostBackdrop = document.getElementById('deletePostBackdrop');
const DEMO_PROFILE_KEY = 'rosethorn-owner-profile-preview-v3';
let selectedAvatarDataUrl = null;
let avatarRevision = 0;
let pendingDeletePostId = null;
let toastTimer;
let currentProfile = null;
let pendingFiles = [];
let pendingPostTags = [];
let activeProfilePostTag = 'all';
let activeProfilePostSort = 'new';
let savedSelection = null;

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2800);
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}

function safeUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^data:image\/(?:png|jpeg|jpg|gif|webp);base64,/i.test(raw)) return raw;
  try {
    const url = new URL(raw, location.href);
    return ['http:', 'https:', 'blob:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

function compactNumber(value) {
  if (value === null || value === undefined || value === '') return '—';
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return new Intl.NumberFormat('en', { notation: number >= 1000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(number);
}

function renderPopularTags(tags = []) {
  const target = document.getElementById('creatorTags');
  const normalized = Array.isArray(tags) ? [...tags]
    .filter(tag => tag && (tag.name || tag.tag) && !['fempov','anypov','malepov','male','female'].includes(String(tag.name || tag.tag).trim().toLowerCase()))
    .sort((a, b) => Number(!!b.slay) - Number(!!a.slay) || Number(b.usageCount ?? b.count ?? 0) - Number(a.usageCount ?? a.count ?? 0))
     : [];
  if (!normalized.length) {
    target.innerHTML = '<span class="tag-empty">Tags will appear automatically as you publish characters.</span>';
    return;
  }
  function draw(expanded){
  const shown=expanded?normalized:normalized.slice(0,4);
  target.innerHTML = shown.map(tag => {
    const name = RosethornTagVisual.label(tag.name || tag.tag,tag.emoji);
    const count = Number(tag.usageCount ?? tag.count ?? 0);
    return `<span class="tag-chip" title="Used by ${compactNumber(count)} of this creator’s characters">${name}<small>${compactNumber(count)}</small></span>`;
  }).join('');
  if(normalized.length>4){
    const btn=document.createElement('button');
    btn.type='button';btn.className='tag-chip tag-more-toggle';
    btn.setAttribute('aria-expanded',String(expanded));
    btn.setAttribute('aria-label',expanded?'Show top four tags':'Show all core tags');
    btn.innerHTML=expanded?'<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M4 12H20" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>':'<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M4 12H20M12 4V20" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    btn.onclick=()=>{draw(!expanded);target.querySelector('button').focus({preventScroll:true})};
    target.append(btn);
  }
  }
  draw(false);
}

/**
 * Renders event badges and medals ONLY when the creator actually has earned at least one.
 * Hides the medals box completely and lets Class fill the row cleanly when empty.
 */
let currentEventMedals = [];
let canManageMedals=false,revokingMedal=false;

function renderEventMedals(medals = []) {
  const medalsList = document.getElementById('eventMedalsList');
  const valid = Array.isArray(medals) ? medals.filter(m => m && (m.title || m.name || m.icon || m.imageUrl)) : [];
  currentEventMedals = valid;
  const revoke=document.getElementById('revokeAward');
  if(revoke)revoke.hidden=!canManageMedals||!valid.some(m=>m.id);

  if (!valid.length) {
    medalsList.innerHTML = '<span class="rt-award"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path  d="M11.146 7.023Q12 5.49 12.854 7.023L12.952 7.199Q13.11 7.58 13.597 7.688L13.788 7.732C14.526 7.899 14.895 7.982 14.983 8.264C15.071 8.547 14.819 8.841 14.316 9.429L14.186 9.581Q13.88 9.93 13.94 10.373L13.959 10.576C14.035 11.361 14.073 11.754 13.844 11.928C13.614 12.103 13.268 11.944 12.577 11.625L12.399 11.543Q12 11.33 11.601 11.543L11.423 11.625C10.732 11.944 10.386 12.103 10.156 11.928C9.927 11.754 9.965 11.361 10.041 10.576L10.061 10.373Q10.12 9.93 9.814 9.581L9.684 9.429C9.181 8.841 8.929 8.547 9.017 8.264C9.105 7.982 9.474 7.899 10.212 7.732L10.403 7.688Q10.89 7.58 11.048 7.199Z M7.351 15L6.714 17.323C6.086 19.615 5.772 20.761 6.191 21.388C7 22.6 8 22 10.439 20.658Q12 19.6 13.561 20.658C16 22 17 22.6 17.809 21.388C18.228 20.761 17.914 19.615 17.286 17.323L16.649 15 M5.5 6.397A7 7 0 1 0 9.397 2.5"/></svg> AWARDS</span>';
    return;
  }

  const previewSlice = valid.slice(0, 4);
  const previewHtml = previewSlice.map(medal => {
    const title = escapeHTML(medal.title || medal.name || 'Event Medal');
    const tooltip = escapeHTML(medal.description || medal.eventName || title);
    const imgUrl = safeUrl(medal.imageUrl || medal.iconUrl || '');
    const visual = imgUrl
      ? `<img src="${escapeHTML(imgUrl)}" alt="${title}" loading="lazy" />`
      : `<span class="medal-icon" aria-hidden="true">${escapeHTML(medal.icon || '🏅')}</span>`;
    return `<span class="medal-badge" title="${tooltip}" aria-label="${title}">${visual}</span>`;
  }).join('');

  medalsList.innerHTML = previewHtml;
}

const badgesBackdrop = document.getElementById('badgesShowcaseBackdrop');

function openBadgesShowcase() {
  const body = document.getElementById('badgesShowcaseBody');
  const countPill = document.getElementById('badgesModalCount');
  countPill.textContent = `${currentEventMedals.length} earned`;

  if (!currentEventMedals.length) {
    body.innerHTML = `
      <div class="badges-empty-state">
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path  d="M11.146 7.023Q12 5.49 12.854 7.023L12.952 7.199Q13.11 7.58 13.597 7.688L13.788 7.732C14.526 7.899 14.895 7.982 14.983 8.264C15.071 8.547 14.819 8.841 14.316 9.429L14.186 9.581Q13.88 9.93 13.94 10.373L13.959 10.576C14.035 11.361 14.073 11.754 13.844 11.928C13.614 12.103 13.268 11.944 12.577 11.625L12.399 11.543Q12 11.33 11.601 11.543L11.423 11.625C10.732 11.944 10.386 12.103 10.156 11.928C9.927 11.754 9.965 11.361 10.041 10.576L10.061 10.373Q10.12 9.93 9.814 9.581L9.684 9.429C9.181 8.841 8.929 8.547 9.017 8.264C9.105 7.982 9.474 7.899 10.212 7.732L10.403 7.688Q10.89 7.58 11.048 7.199Z M7.351 15L6.714 17.323C6.086 19.615 5.772 20.761 6.191 21.388C7 22.6 8 22 10.439 20.658Q12 19.6 13.561 20.658C16 22 17 22.6 17.809 21.388C18.228 20.761 17.914 19.615 17.286 17.323L16.649 15 M5.5 6.397A7 7 0 1 0 9.397 2.5"/></svg>
        <strong>No badges earned yet</strong>
        <p>Event medals, seasonal awards, and special Rosethorn badges will appear in this showcase as you earn them.</p>
      </div>
    `;
  } else {
    body.innerHTML = `<div class="badges-showcase-grid">${currentEventMedals.map(medal => {
      const title = escapeHTML(medal.title || medal.name || 'Event Medal');
      const eventName = escapeHTML(medal.eventName || medal.category || 'Rosethorn Event');
      const desc = escapeHTML(medal.description || 'Awarded for participating in a Rosethorn community event.');
      const rarity = medal.rarity ? `<span class="badge-rarity">${escapeHTML(medal.rarity)}</span>` : '';
      const dateVal = medal.earnedAt || medal.awardedAt || medal.createdAt;
      const dateStr = dateVal ? `Unlocked ${escapeHTML(new Date(dateVal).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' }))}` : '';
      const imgUrl = safeUrl(medal.imageUrl || medal.iconUrl || '');
      const visual = imgUrl
        ? `<img src="${escapeHTML(imgUrl)}" alt="${title}" loading="lazy" />`
        : `<span aria-hidden="true">${escapeHTML(medal.icon || '🏅')}</span>`;
      return `
        <article class="badge-showcase-card" ${currentProfile?.isOwner&&medal.code?`data-award-link="${escapeHTML(medal.code)}" tabindex="0" role="link" style="cursor:pointer"`:''}>
          <div class="badge-emblem">${visual}</div>
          <div class="badge-card-meta">
            <div class="badge-card-top">
              <h4 class="badge-card-title" title="${title}">${title}</h4>
              ${rarity}
            </div>
            <div class="badge-card-event">${eventName}</div>
            <p class="badge-card-desc">${desc}</p>
            ${dateStr ? `<div class="badge-card-date">${dateStr}</div>` : ''}
            ${canManageMedals&&medal.id?`<button type="button" class="btn btn-outline rt-revoke-award" data-revoke-award="${escapeHTML(medal.id)}">Revoke award</button>`:''}
          </div>
        </article>
      `;
    }).join('')}</div>`;
  }

  badgesBackdrop.classList.add('open');
  badgesBackdrop.setAttribute('aria-hidden', 'false');
  document.body.classList.add('no-scroll');
}

function closeBadgesShowcase() {
  badgesBackdrop.classList.remove('open');
  badgesBackdrop.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('no-scroll');
}

async function revokeProfileMedal(id){
  const target=currentProfile,medal=currentEventMedals.find(m=>m.id===id);
  if(!canManageMedals||revokingMedal||!target?.id||!medal)return;
  revokingMedal=true;
  const title=medal.title||medal.name||'Award';
  try{
    if(!await RT.ask('Revoke award?', 'Remove “'+title+'” from @'+target.username+'? The award will no longer appear on their profile. Voting results will remain unchanged.', 'Revoke award'))return;
    if(currentProfile?.id!==target.id)return;
    const medals=await RT.revokeMedal(target.id,id);
    if(currentProfile?.id!==target.id)return;
    currentProfile.eventMedals=medals;
    renderEventMedals(medals);
    if(badgesBackdrop.classList.contains('open'))openBadgesShowcase();
    showToast('Award revoked');
  }catch{showToast('Unable to revoke award. Refresh and try again.')}
  finally{revokingMedal=false;}
}
document.getElementById('badgesShowcaseBody').addEventListener('click',event=>{
  const button=event.target.closest('[data-revoke-award]');
  if(button){revokeProfileMedal(button.dataset.revokeAward);return;}
  const card=event.target.closest('[data-award-link]');if(card)location.href='awards.html?award='+encodeURIComponent(card.dataset.awardLink);
});
document.getElementById('badgesShowcaseBody').addEventListener('keydown',event=>{const card=event.target.closest('[data-award-link]');if(card&&event.target===card&&['Enter',' '].includes(event.key)){event.preventDefault();location.href='awards.html?award='+encodeURIComponent(card.dataset.awardLink)}});
const eventMedalsBoxEl = document.getElementById('eventMedalsBox');
eventMedalsBoxEl.addEventListener('click', openBadgesShowcase);
eventMedalsBoxEl.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openBadgesShowcase(); }
});
document.getElementById('closeBadgesShowcase').addEventListener('click', closeBadgesShowcase);
badgesBackdrop.addEventListener('click', e => { if (e.target === badgesBackdrop) closeBadgesShowcase(); });

function renderStats(stats = {}) {
  document.getElementById('followerCount').textContent = compactNumber(stats.followers);
  document.getElementById('characterCount').textContent = compactNumber(currentProfile?.characters?.length ?? stats.characters);
  document.getElementById('chatCount').textContent = compactNumber(stats.chats);
  document.getElementById('messageCount').textContent = compactNumber(stats.messages);
}

function renderProfile(profile) {
  if(profile.username&&!profileParams.has('authorPreview')){
    Routes.show('profile',profile.id,profile.username);
  }
  currentProfile = profile;
  document.dispatchEvent(new Event('rt-profile-render'));
  const name = profile.displayName || profile.username || 'Your creator name';
  document.getElementById('profileName').textContent = name;
  const bc = document.getElementById('breadcrumbName'); if (bc) bc.textContent = name;
  document.getElementById('profileHandle').textContent = profile.username ? `@${profile.username}` : '@username';
  document.getElementById('joinedAt').textContent = profile.joinedAt ? new Date(profile.joinedAt).toLocaleDateString('en', { day:'numeric', month: 'short', year: 'numeric' }) : '—';
  const pronouns=document.getElementById('profilePronouns');
  pronouns.textContent=profile.pronouns||'';
  pronouns.hidden=!profile.pronouns;
  const statusVal = (profile.accountStatus || profile.role || '').toLowerCase();
  const statusLabel = document.getElementById('accountStatusLabel');
  const icePanel=document.getElementById('profilePanel');
  icePanel.classList.toggle('rt-frost',!!profile.frozen);
  if(!icePanel.querySelector('.rt-ice')){
    const ice=document.createElement('span');ice.className='rt-ice';ice.setAttribute('aria-hidden','true');icePanel.append(ice);
  }
  if(profile.frozen){
    if(statusLabel)statusLabel.textContent='❄ Frozen';
  } else if (statusVal === 'moderation') {
    if (statusLabel) statusLabel.innerHTML = '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path  d="M4 19H20M11.2929 5.70711L8.70711 8.2929C8.31658 8.68342 7.68342 8.68342 7.29289 8.2929L5.70711 6.70711C5.07714 6.07714 4 6.52331 4 7.41422V15C4 15.5523 4.44772 16 5 16H19C19.5523 16 20 15.5523 20 15V7.41421C20 6.52331 18.9229 6.07714 18.2929 6.70711L16.7071 8.2929C16.3166 8.68342 15.6834 8.68342 15.2929 8.2929L12.7071 5.70711C12.3166 5.31658 11.6834 5.31658 11.2929 5.70711Z"/></svg> Moderation';
  } else if (statusVal === 'creator') {
    if (statusLabel) statusLabel.innerHTML = `${ROSE_BUD_SVG} CREATOR`;
  } else if (statusVal === 'user') {
    if (statusLabel) statusLabel.innerHTML = `${ROSE_BUD_SVG} USER`;
  } else {
    if (statusLabel) statusLabel.innerHTML = `${ROSE_BUD_SVG} STATUS: NOT SET`;
  }

  document.getElementById('profileBio').textContent = profile.bio || 'Your bio will appear here after you complete your profile. Add a few words about your worlds, characters, and writing style.';

  // Only show Verified Creator pill when verified; never display the "CREATOR PROFILE" badge
  const creatorStatus = document.getElementById('creatorStatus');
  creatorStatus.hidden = !Boolean(profile.verified);

  renderEventMedals(profile.eventMedals || profile.medals || profile.badges || []);
  renderPopularTags(profile.popularTags || []);
  renderStats(profile.stats || {});

  const avatar = document.getElementById('profileAvatar');
  const fallback = document.getElementById('avatarPlaceholder');
  const avatarUrl = safeUrl(profile.avatarUrl);
  const wrap=avatar.parentElement;
  wrap.dataset.rtAvatarOwner=String(profile.id||profile.username||'');wrap.dataset.rtAvatarShape='square';
  wrap.classList.toggle('avatar-empty', !avatarUrl);
  wrap.classList.toggle('cutout',/^(data:image\/png;)|\.png(?:[?#]|$)/i.test(avatarUrl||''));
  avatar.onload=()=>{
    if(wrap.classList.contains('cutout'))return;
    // PNG uploads can be stored as transparent WebP thumbnails.
    try{
      const c=document.createElement('canvas');c.width=c.height=64;
      const ctx=c.getContext('2d');ctx.drawImage(avatar,0,0,64,64);
      const rgba=ctx.getImageData(0,0,64,64).data;
      for(let i=3;i<rgba.length;i+=4)if(rgba[i]<245){wrap.classList.add('cutout');break}
    }catch{/* External images without CORS use the URL test. */}
  };
  if (avatarUrl) { avatar.src = avatarUrl; avatar.hidden = false; fallback.hidden = true; }
  else { avatar.removeAttribute('src'); avatar.hidden = true; fallback.hidden = false; }

  const isOwner = Boolean(profile.isOwner);
  const canInteract = Boolean(profile.viewer?.canInteract || profile.isDemo);
  document.getElementById('editProfileButton').hidden = !isOwner || !!profile.frozen;
  const moreMenuEl = document.getElementById('moreMenuWrap');
  if (moreMenuEl) moreMenuEl.hidden = isOwner && document.getElementById('manageProfileCosmetics').hidden;
  document.getElementById('openReportProfileBtn').hidden=isOwner;
  document.getElementById('openBlockProfileBtn').hidden=isOwner;
  document.getElementById('customizeStyleButton').hidden = !isOwner || !!profile.frozen;
  const profilePanel = document.getElementById('profilePanel');
  profilePanel.classList.remove('theme-emerald', 'theme-rosewood', 'theme-moonlit');
  profilePanel.classList.add(['emerald', 'rosewood', 'moonlit'].includes(profile.theme) ? `theme-${profile.theme}` : 'theme-emerald');
  const follow = document.getElementById('followButton');
  follow.hidden = isOwner;
  follow.disabled = isOwner;
  follow.title = isOwner ? 'This is your profile' : '';
  follow.textContent = profile.viewer?.isFollowing ? 'Unfollow' : '+ Follow';
  follow.setAttribute('aria-pressed', String(Boolean(profile.viewer?.isFollowing)));

  // Only the owner sees the composer. API authorization must enforce this too.
  document.getElementById('postComposer').hidden = !isOwner || !!profile.frozen;
  document.getElementById('postViewerHint').hidden = isOwner;
  document.getElementById('postViewerHint').textContent = !profile.viewer?.isAuthenticated
    ? 'Sign in and follow this creator to like posts and join the discussion.'
    : (profile.viewer?.isFollowing
      ? 'You follow this creator. You can like posts and leave comments.'
      : 'Follow this creator to like posts and leave comments.');
  if (name) document.getElementById('composerAvatar').textContent = name.slice(0,1).toUpperCase(); else document.getElementById('composerAvatar').innerHTML = ROSE_BUD_SVG;
  if (avatarUrl) document.getElementById('composerAvatar').innerHTML = `<img src="${escapeHTML(avatarUrl)}" alt="" />`;
  const composerFace=document.getElementById('composerAvatar');composerFace.dataset.rtAvatarOwner=String(profile.id||profile.username||'');composerFace.dataset.rtAvatarShape='round';

  renderCharacters(profile.characters || []);
  renderLorebooks(profile.lorebooks || []);
  renderPosts(profile.posts || [], canInteract, false);
  applyProfileCustomization(profile.customization || {});
  loadActiveSection();
  for(const [key,id] of Object.entries({characters:'charactersGrid',lorebooks:'lorebookGrid',posts:'postsFeed'})){
    if(profile.unavailable?.includes(key))document.getElementById(id).textContent='Could not load '+key+'. Reload to retry.';
  }
  if(profile.unavailable?.includes('characters')){
    document.getElementById('charactersTabCount').textContent=profile.stats?.characters??'—';
    document.getElementById('creatorTags').textContent='Tags unavailable';
    document.getElementById('charactersResult').textContent='';
  }
  if(profile.unavailable?.includes('statistics')){
    follow.disabled=true;
    showToast('Statistics unavailable. Reload to retry.');
  }

}

function getSiteCoreFilterTags() {
  const source = Array.isArray(window.ROSETHORN_CORE_TAGS) && window.ROSETHORN_CORE_TAGS.length
    ? window.ROSETHORN_CORE_TAGS
    : [
        { name: 'Platonic', emoji: '🤝' },
        { name: 'OC', emoji: '🎨' },
        { name: 'Canon', emoji: '📖' },
        { name: 'Male', emoji: '👨' },
        { name: 'Female', emoji: '👩' },
        { name: 'MalePov', emoji: '🚹' },
        { name: 'FemPov', emoji: '🚺' },
        { name: 'AnyPov', emoji: '👤' },
        { name: 'WLW', emoji: '👩‍❤️‍👩' },
        { name: 'MLM', emoji: '👨‍❤️‍👨' },
        { name: 'Smut', emoji: '🔥' },
        { name: 'Angst', emoji: '💔' },
        { name: 'Dead Dove', emoji: '🕊️' },
        { name: 'Fluff', emoji: '🌸' },
        { name: 'Dominant', emoji: '⛓️' },
        { name: 'Switch', emoji: '🔄' },
        { name: 'Submissive', emoji: '🎀' },
        { name: 'Multiple', emoji: '👥', aliases: ['miltiple'] },
        { name: 'Non-human', emoji: '👽', aliases: ['nonhuman'] },
        { name: 'Demi-human', emoji: '🐾', aliases: ['demihuman'] },
        { name: 'Fantasy', emoji: '🧚' },
        { name: 'Sci-Fi', emoji: '🛸', aliases: ['scifi', 'sci fi'] },
        { name: 'Magical', emoji: '🪄' },
        { name: 'Villain', emoji: '😈' },
        { name: 'Hero', emoji: '🦸' },
        { name: 'Monster', emoji: '👹' },
        { name: 'Royalty', emoji: '👑' },
        { name: 'Historical', emoji: '🏛️' },
        { name: 'RPG', emoji: '🎲' },
        { name: 'Scenario', emoji: '🎭' }
      ];
  return source.map(t => ({
    id: String(t.name).toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    label: t.emoji ? `${t.emoji} ${t.name}` : String(t.name),
    name:t.name,emoji:t.emoji,
    match: [String(t.name).toLowerCase(), ...(Array.isArray(t.aliases) ? t.aliases.map(a => String(a).toLowerCase()) : [])]
  }));
}

let allProfileCharactersCache = [];
let profileCharacterPage=1,profileCharacterSize=0,profileCharacterMatches=[];
let selectedProfileTagIds = new Set();
let profileCharSearchQuery = '';
let profileTagsExpanded = false;

function updateProfileFilterBadge() {
  const badge = document.getElementById('profileFilterBadge');
  const countLabel = document.getElementById('pfSelectedCount');
  const totalActive = selectedProfileTagIds.size + (profileCharSearchQuery.trim() ? 1 : 0);
  if (badge) {
    badge.textContent = String(totalActive);
    badge.hidden = totalActive === 0;
  }
  if (countLabel) {
    countLabel.textContent = selectedProfileTagIds.size ? `Selected: ${selectedProfileTagIds.size}` : '';
  }
}

function renderProfileFilterTags() {
  const grid = document.getElementById('profileFilterTagsGrid');
  if (!grid) return;
  const allTags = getSiteCoreFilterTags();
  const visibleTags = profileTagsExpanded ? allTags : allTags.slice(0, 4);
  grid.innerHTML = visibleTags.map(t =>
    `<button type="button" class="pf-tag-btn" data-pf-tag="${escapeHTML(t.id)}" data-selected="${selectedProfileTagIds.has(t.id)}">${RosethornTagVisual.label(t.name,t.emoji)}</button>`
  ).join('');
  updateProfileFilterBadge();
}

function getFilteredSortedCharacters() {
  const q = profileCharSearchQuery.trim().toLowerCase();
  const sortMode = document.getElementById('characterSort')?.value || 'featured';
  const activeTagDefs = getSiteCoreFilterTags().filter(t => selectedProfileTagIds.has(t.id));

  const filtered = allProfileCharactersCache.filter(ch => {
    if (q) {
      const name = String(ch.name || '').toLowerCase();
      if (!Routes.matches([name,...(ch.tags||[])],q)) return false;
    }
    if (activeTagDefs.length) {
      const chTags = (ch.tags || []).map(x => String(x || '').replace(/^#/, '').trim().toLowerCase());
      const matchesAll = activeTagDefs.every(def => def.match.some(m => chTags.includes(m)));
      if (!matchesAll) return false;
    }
    return true;
  });

  if (sortMode === 'popular') {
    filtered.sort((a, b) => Number(b.likes || b.chats || 0) - Number(a.likes || a.chats || 0));
  } else if (sortMode === 'updated') {
    filtered.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
  } else if (sortMode === 'created') {
    filtered.sort((a, b) => new Date(b.createdAt || b.updatedAt || 0) - new Date(a.createdAt || a.updatedAt || 0));
  }
  return filtered;
}

function applyProfileCharacterFilters() {
  updateProfileFilterBadge();
  renderCharacters(getFilteredSortedCharacters(), true);
}

function openProfileFilterModal() {
  renderProfileFilterTags();
  const searchEl = document.getElementById('profileCharSearch');
  if (searchEl) searchEl.value = profileCharSearchQuery;
  const bd = document.getElementById('profileFilterBackdrop');
  bd.classList.add('open');
  bd.setAttribute('aria-hidden', 'false');
  document.body.classList.add('no-scroll');
}

function closeProfileFilterModal() {
  const bd = document.getElementById('profileFilterBackdrop');
  bd.classList.remove('open');
  bd.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('no-scroll');
}

document.getElementById('openProfileFilterBtn')?.addEventListener('click', openProfileFilterModal);
document.getElementById('closeProfileFilter')?.addEventListener('click', closeProfileFilterModal);
document.getElementById('profileFilterBackdrop')?.addEventListener('click', e => {
  if (e.target === e.currentTarget) closeProfileFilterModal();
});
document.getElementById('profileFilterExpandBtn')?.addEventListener('click', e => {
  profileTagsExpanded = !profileTagsExpanded;
  e.currentTarget.setAttribute('aria-expanded', String(profileTagsExpanded));
  e.currentTarget.setAttribute('aria-label', profileTagsExpanded ? 'Show fewer tags' : 'Show all tags');
  const lbl = document.getElementById('profileFilterExpandLabel');
  if (lbl) lbl.textContent = profileTagsExpanded ? 'Show fewer tags' : 'Show all tags';
  renderProfileFilterTags();
});
document.getElementById('profileFilterTagsGrid')?.addEventListener('click', e => {
  const btn = e.target.closest('[data-pf-tag]');
  if (!btn) return;
  const id = btn.dataset.pfTag;
  if (selectedProfileTagIds.has(id)) selectedProfileTagIds.delete(id);
  else selectedProfileTagIds.add(id);
  btn.dataset.selected = String(selectedProfileTagIds.has(id));
  updateProfileFilterBadge();
});
document.getElementById('profileCharSearch')?.addEventListener('input', e => {
  profileCharSearchQuery = e.target.value;
  updateProfileFilterBadge();
});
document.getElementById('profileCharSearch')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    applyProfileCharacterFilters();
    closeProfileFilterModal();
  }
});
document.getElementById('resetProfileFilterBtn')?.addEventListener('click', () => {
  selectedProfileTagIds.clear();
  profileCharSearchQuery = '';
  const searchEl = document.getElementById('profileCharSearch');
  if (searchEl) searchEl.value = '';
  renderProfileFilterTags();
  applyProfileCharacterFilters();
});
document.getElementById('applyProfileFilterBtn')?.addEventListener('click', () => {
  applyProfileCharacterFilters();
  closeProfileFilterModal();
});
document.getElementById('characterSort')?.addEventListener('change', () => {
  applyProfileCharacterFilters();
});

function renderCharacters(characters, isFiltered = false,page=1) {
  if (!isFiltered) {
    allProfileCharactersCache = Array.isArray(characters) ? [...new Map(characters.filter(c=>c?.id).map(c=>[c.id,c])).values()] : [];
    characters=allProfileCharactersCache;
    if (selectedProfileTagIds.size || profileCharSearchQuery.trim()) {
      characters = getFilteredSortedCharacters();
      isFiltered = true;
    }
  }
  const grid = document.getElementById('charactersGrid');
  const totalCount = allProfileCharactersCache.length;
  document.getElementById('charactersTabCount').textContent = String(totalCount);
  if (isFiltered && (selectedProfileTagIds.size || profileCharSearchQuery.trim())) {
    document.getElementById('charactersResult').textContent = `Showing ${characters.length} of ${totalCount} character${totalCount === 1 ? '' : 's'}`;
  } else {
    document.getElementById('charactersResult').textContent = '';
  }
  let nav=document.getElementById('profilePages');
  if(!nav){nav=document.createElement('nav');nav.id='profilePages';grid.after(nav);}
  if(currentProfile?.unavailable?.includes('characters')){
    nav.hidden=true;profileCharacterSize=0;
    document.getElementById('charactersTabCount').textContent=currentProfile.stats?.characters??'—';
    grid.textContent='Could not load characters. Reload to retry.';return;
  }
  const matches=characters;
  profileCharacterMatches=matches;
  const size=RT.characterPageSize(grid);
  profileCharacterSize=size;
  page=RT.characterPages(nav,matches.length,page,size,n=>{renderCharacters(profileCharacterMatches,true,n);grid.scrollIntoView({block:'start'});});
  profileCharacterPage=page;
  characters=matches.slice((page-1)*size,page*size);
  if (!characters.length) {
    const emptyTitle = (isFiltered && totalCount > 0) ? 'No matching characters' : 'No characters yet';
    const emptyCopy = (isFiltered && totalCount > 0) ? 'Try clearing some tags or changing your search query.' : 'Your published bots will appear here after you create your first character.';
    grid.innerHTML = `<div class="empty-state"><span class="empty-icon">${ROSE_BUD_SVG}</span><strong>${emptyTitle}</strong><span>${emptyCopy}</span></div>`;
    return;
  }
  grid.innerHTML = characters.map((character, index) => {
    const image = safeUrl(character.imageUrl);
    const art = image ? `<img src="${escapeHTML(image)}" alt="${escapeHTML(character.name || 'Character')}" style="width:100%;height:100%;object-fit:cover" />` : '<span class="bot-label">ROSETHORN CHARACTER</span>';
    return `<article class="bot-card" data-character-id="${escapeHTML(character.id || '')}" tabindex="0" role="link" aria-label="Open ${escapeHTML(character.name || 'character')}"><div class="bot-art ${['art-one','art-two','art-three'][index % 3]}">${art}<span class="msg-badge">${RT.messageIcon} ${compactNumber(character.messagesCount)}</span></div><div class="bot-info"><div class="bot-title-row"><h3 class="bot-title">${escapeHTML(character.name || 'Untitled character')}</h3></div><div class="rt-tag-author-label">by @${escapeHTML(character.author || 'creator')}</div>${RT.cardBio(character,'bot-description')}<div class="bot-tags">${(character.tags || []).map(tag => `<span>${RosethornTagVisual.label(tag,character.emojis?.[tag])}</span>`).join('')}</div><div class="rt-card-token-count" title="Estimated permanent tokens · Personality + Scenario">${RT.characterTokenLabel(character.permanentTokens)}</div></div></article>`;
  }).join('');
  Array.from(grid.children).forEach((el,i)=>{
    const c=characters[i];
    RT.cover(c,el.querySelector('.bot-label'));
    if(c.status==='scheduled'&&c.authorId!==RT.owner()){
      el.removeAttribute('data-character-id');el.removeAttribute('role');el.removeAttribute('tabindex');
      el.style.cursor='default';el.setAttribute('aria-label',c.name+' · Scheduled');
    }
    if(/^#[a-f0-9]{6}$/i.test(c.cardColor)){
      el.style.setProperty('--bot-fill',c.cardColor);
      el.style.setProperty('--bot-ink',isLightHex(c.cardColor)?'#111':'#fff');
      el.classList.add('colored-bot');
    }
    RT.markCharacterTag?.(el,c);
  });
}

// Open a creator's character card using the same character detail route as the homepage.
const charactersGridEl = document.getElementById('charactersGrid');
window.addEventListener('resize',()=>{
  if(!profileCharacterSize)return;
  const size=RT.characterPageSize(charactersGridEl);
  if(size!==profileCharacterSize)renderCharacters(profileCharacterMatches,true,Math.floor((profileCharacterPage-1)*profileCharacterSize/size)+1);
});
charactersGridEl.addEventListener('click', event => {
  const card = event.target.closest('[data-character-id]');
  if (!card || !card.dataset.characterId) return;
  location.href = `character.html?id=${encodeURIComponent(card.dataset.characterId)}`;
});
charactersGridEl.addEventListener('keydown', event => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const card = event.target.closest('[data-character-id]');
  if (!card || !card.dataset.characterId) return;
  event.preventDefault();
  location.href = `character.html?id=${encodeURIComponent(card.dataset.characterId)}`;
});

function lorebookThemeColor(value) {
  const themes = {
    purple: '#C084FC', orange: '#FB923C', sunset: '#F472B6', midnight: '#818CF8',
    red: '#FB7185', candy: '#FF2F87', forest: '#39FF9E', sky: '#38BDF8'
  };
  const raw = String(value || '').trim().toLowerCase();
  const color = Object.hasOwn(themes, raw) ? themes[raw] : raw;
  return /^#[0-9a-f]{6}$/i.test(color) ? color : '#C084FC';
}

function renderLorebooks(lorebooks) {
  lorebooks=(lorebooks||[]).filter(book=>book.isPublic===true);
  const grid = document.getElementById('lorebookGrid');
  if (!lorebooks.length) {
    grid.innerHTML = `<div class="empty-state"><span class="empty-icon">${ROSE_BUD_SVG}</span><strong>No lorebooks yet</strong><span>When you create lorebooks, they will be collected here.</span></div>`;
    return;
  }
  grid.innerHTML = lorebooks.map(book => {
    const description = String(book.description || '').trim();
    const plainDescription = description && !/<\/?[a-z][^>]*>|&lt;\/?[a-z][^&]*&gt;|<!--/i.test(description);
    return `<a class="lorebook-card" href="${escapeHTML(Routes.url('lorebook',book.id,book.title))}" style="--book-accent:${lorebookThemeColor(book.themeColor || book.theme)}">
      <span class="lorebook-card-type"><svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 7.2C10.1 5.75 7.55 5.1 4.25 5.25V17.9C7.55 17.75 10.1 18.4 12 19.85C13.9 18.4 16.45 17.75 19.75 17.9V5.25C16.45 5.1 13.9 5.75 12 7.2Z"></path><path d="M12 7.2V19.85"></path><path d="M2.75 8V19.4C6.6 19.25 9.7 19.8 12 21.25C14.3 19.8 17.4 19.25 21.25 19.4V8" opacity="0.55"></path><path d="M14.75 6.05V11.75L16.1 10.55L17.45 11.75V5.5"></path></svg>Lorebook</span>
      <h3>${escapeHTML(book.title || 'Untitled lorebook')}</h3>
      ${plainDescription ? `<p>${escapeHTML(description.replace(/\s+/g,' '))}</p>` : ''}
    </a>`;
  }).join('');

}

function renderAttachment(attachment,postId) {
  const url = safeUrl(attachment.url);
  if (!url) return '';
  const mime = String(attachment.mimeType || '').toLowerCase();
  const fileName = escapeHTML(attachment.fileName || 'Attachment');
  if(mime==='image/gif')return '<div class="post-attachment"><img src="'+escapeHTML(url)+'" alt="GIF" loading="lazy">'+RT.gifButtons(postId)+'</div>';
  if (mime.startsWith('video/')) return `<div class="post-attachment"><video src="${escapeHTML(url)}" controls preload="metadata" aria-label="${fileName}"></video></div>`;
  if (mime.startsWith('image/')) return `<div class="post-attachment"><img src="${escapeHTML(url)}" alt="${fileName}" loading="lazy" /></div>`;
  return '';
}

function renderInlinePostEditor(content) {
  return `<div class="inline-post-editor" data-inline-editor hidden>
    <div class="inline-editor-toolbar" role="toolbar" aria-label="Edit post formatting">
      <button type="button" data-inline-format="bold" title="Bold"><b>B</b></button>
      <button type="button" data-inline-format="italic" title="Italic"><i>I</i></button>
      <button type="button" data-inline-format="underline" title="Underline"><u>U</u></button>
      <button type="button" data-inline-format="strikeThrough" title="Strikethrough"><s>S</s></button>
      <span class="toolbar-divider"></span>
      <button type="button" class="tool-button" data-inline-format="justifyLeft" title="Align Left" aria-label="Align Left"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 1024 1024" fill="currentColor" fill-rule="evenodd"><path  d="M170.667 181.333h426.666a32 32 0 0 1 0 64H170.667a32 32 0 0 1 0-64ZM170.667 480h682.666a32 32 0 0 1 0 64H170.667a32 32 0 0 1 0-64ZM170.667 778.667h682.666a32 32 0 0 1 0 64H170.667a32 32 0 0 1 0-64Z"/></svg></button>
<button type="button" class="tool-button" data-inline-format="justifyCenter" title="Align Center" aria-label="Align Center"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 1024 1024" fill="currentColor" fill-rule="evenodd"><path  d="M298.667 181.333h426.666a32 32 0 0 1 0 64H298.667a32 32 0 0 1 0-64ZM170.667 480h682.666a32 32 0 0 1 0 64H170.667a32 32 0 0 1 0-64ZM298.667 778.667h426.666a32 32 0 0 1 0 64H298.667a32 32 0 0 1 0-64Z"/></svg></button>
<button type="button" class="tool-button" data-inline-format="justifyRight" title="Align Right" aria-label="Align Right"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 1024 1024" fill="currentColor" fill-rule="evenodd"><path transform="translate(1024 0) scale(-1 1)" d="M170.667 181.333h426.666a32 32 0 0 1 0 64H170.667a32 32 0 0 1 0-64ZM170.667 480h682.666a32 32 0 0 1 0 64H170.667a32 32 0 0 1 0-64ZM170.667 778.667h682.666a32 32 0 0 1 0 64H170.667a32 32 0 0 1 0-64Z"/></svg></button>
<button type="button" class="tool-button" data-inline-format="justifyFull" title="Justify" aria-label="Justify"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 1024 1024" fill="currentColor" fill-rule="evenodd"><path  d="M170.667 181.333h682.666a32 32 0 0 1 0 64H170.667a32 32 0 0 1 0-64ZM170.667 480h682.666a32 32 0 0 1 0 64H170.667a32 32 0 0 1 0-64ZM170.667 778.667h682.666a32 32 0 0 1 0 64H170.667a32 32 0 0 1 0-64Z"/></svg></button>
      ${fontPicker()}
      <label class="inline-editor-color" title="Text color">A<input type="color" data-inline-color value="#F7E6EE" aria-label="Choose text color"></label>
      <button type="button" data-inline-format="insertUnorderedList" title="Bulleted list">☷</button>
      <button type="button" data-inline-format="insertOrderedList" title="Numbered list">1.</button>
      <div class="rt-toolbar-right">
<button type="button" class="tool-button" data-post-table title="Insert or edit a table" aria-label="Insert or edit a table"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none"><path d="M12 10V20M3 15L21 15M3 10H21M6.2 20H17.8C18.9201 20 19.4802 20 19.908 19.782C20.2843 19.5903 20.5903 19.2843 20.782 18.908C21 18.4802 21 17.9201 21 16.8V7.2C21 6.0799 21 5.51984 20.782 5.09202C20.5903 4.71569 20.2843 4.40973 19.908 4.21799C19.4802 4 18.9201 4 17.8 4H6.2C5.0799 4 4.51984 4 4.09202 4.21799C3.71569 4.40973 3.40973 4.71569 3.21799 5.09202C3 5.51984 3 6.07989 3 7.2V16.8C3 17.9201 3 18.4802 3.21799 18.908C3.40973 19.2843 3.71569 19.5903 4.09202 19.782C4.51984 20 5.07989 20 6.2 20Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg> Table</button>
<button type="button" class="tool-button" data-post-link title="Insert or edit a link" aria-label="Insert or edit a link"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2m3 5a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2"/></svg> Link</button>
<button type="button" class="tool-button" data-post-gif-insert title="Insert GIF">GIF</button>
<button type="button" class="tool-button tags-tool" data-inline-tags-toggle aria-expanded="false" title="Edit post tags">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>
          <span>Tags</span>
          <span class="tags-tool-count" data-inline-tags-count hidden>0</span>
        </button>
<button type="button" class="tool-button attach-tool" data-post-image title="Insert an image into the post"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 9V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v9m16-4v7a2 2 0 0 1-2 2h-2m4-9c-6.442 0-9.105 1.985-11.055 4.243M2 13v4a1 1 0 0 0 1 1v0h11M2 13c1.403-.234 2.637-.293 4.945.243M14 18c-1.704-2.768-4.427-4.148-7.055-4.757M6.5 5C6 5 5 5.3 5 6.5S6 8 6.5 8 8 7.7 8 6.5 7 5 6.5 5z M22 6v12a4 4 0 0 1-4 4H6"></path></svg> <span>Image</span></button>
</div>
    </div>
    <div class="inline-rich-editor" contenteditable="true" role="textbox" aria-label="Edit post text" aria-multiline="true" data-placeholder="Edit your post…">${content}</div>
    <div class="rt-edit-attachments" data-edit-attachments></div>
    <div class="rt-selected-post-tags-tray" data-inline-tags-tray aria-label="Selected post tags"></div>
    <div class="rt-composer-flairs" data-inline-tags-panel hidden>
      <div class="rt-composer-flairs-head">
        <span>Edit post tags</span>
        <span data-inline-tags-limit>0 / 8</span>
      </div>
      <div class="rt-composer-flairs-core" data-inline-core-tags></div>
      <div class="rt-composer-custom-tag-row">
        <input type="text" data-inline-custom-input maxlength="28" placeholder="Add custom post tag…" aria-label="Add custom post tag" autocomplete="off" />
        <button type="button" data-inline-add-custom>＋ Add</button>
      </div>
    </div>
    <div class="inline-editor-footer"><button class="btn btn-outline" type="button" data-post-action="cancel-edit">Cancel</button><button class="btn btn-primary" type="button" data-post-action="save-edit">Save changes</button></div>
  </div>`;
}

function renderPostFlairsHtml(post) {
  const PT = window.RosethornPostTags;
  const tags = PT ? PT.extract(post) : [];
  if (!tags.length) return '';
  return `<div class="rt-post-flairs" aria-label="Post tags">${tags.map(t =>
    `<span class="rt-post-flair" data-flair-tone="${escapeHTML(PT.toneOf(t))}">${escapeHTML(t)}</span>`
  ).join('')}</div>`;
}

const likesOf = p => Number(p.likesCount ?? p.likes ?? 0);
const commentsOf = p => Number(p.commentsCount ?? (Array.isArray(p.comments) ? p.comments.length : (Array.isArray(p.commentsList) ? p.commentsList.length : Number(p.comments || 0))));

function sortedProfilePosts(allPosts) {
  const PT = window.RosethornPostTags;
  let visible = allPosts.filter(p => !PT || PT.matchesCoreFilter(p, activeProfilePostTag));

  const dateOf = p => Date.parse(p.createdAt) || 0;

  visible = [...visible].sort((a, b) => {
    if (!!a.isPinned !== !!b.isPinned) return a.isPinned ? -1 : 1;
    if (activeProfilePostSort === 'old') return dateOf(a) - dateOf(b);
    if (activeProfilePostSort === 'popular') {
      const diff = (likesOf(b) + commentsOf(b)) - (likesOf(a) + commentsOf(a));
      return diff || (dateOf(b) - dateOf(a));
    }
    if (activeProfilePostSort === 'likes') {
      const diff = likesOf(b) - likesOf(a);
      return diff || (dateOf(b) - dateOf(a));
    }
    if (activeProfilePostSort === 'comments') {
      const diff = commentsOf(b) - commentsOf(a);
      return diff || (dateOf(b) - dateOf(a));
    }
    return dateOf(b) - dateOf(a);
  });
  return visible;
}

function renderPosts(posts, canInteract = false, restyle=true) {
  const feed = document.getElementById('postsFeed');
  const allPosts = Array.isArray(posts) ? posts : [];
  if (!allPosts.length) {
    feed.innerHTML = '<div class="empty-state"><span class="empty-icon">✎</span><strong>No posts yet</strong><span>Creator updates, announcements and discussions will appear here.</span></div>';
    return;
  }

  const visible = sortedProfilePosts(allPosts);

  if (!visible.length) {
    feed.innerHTML = '<div class="empty-state"><span class="empty-icon">✎</span><strong>No matching posts</strong><span>Try selecting another post tag filter.</span></div>';
    return;
  }

  const isOwner = Boolean(currentProfile?.isOwner);
  const author = escapeHTML(currentProfile?.displayName || currentProfile?.username || 'Creator');
  const avatarUrl = safeUrl(currentProfile?.avatarUrl);
  const avatar = avatarUrl ? '<img loading="lazy" decoding="async" alt="">' : ROSE_BUD_SVG;
  feed.innerHTML = visible.map(post => {
    const postId = escapeHTML(post.id || '');
    const content = (post.title?'<strong>'+escapeHTML(post.title)+'</strong><br>':'')+(post.contentHtml ? sanitizeRichHtml(post.contentHtml) : escapeHTML(post.content || '').replace(/\n/g, '<br>'));
    const flairsHtml = renderPostFlairsHtml(post);
    const attachments = (post.attachments || []).map(a=>renderAttachment(a,post.id)).join('');
    const liked = Boolean(post.likedByViewer);
    const likesCount = likesOf(post);
    const commentsCount = commentsOf(post);
    const likeDisabled = canInteract ? '' : 'disabled';
    const commentsDisabled = canInteract ? '' : 'disabled';
    const ownerActions = isOwner
      ? `<div class="post-owner-actions" style="flex-wrap:wrap"><button class="post-owner-action" type="button" data-post-action="pin">${post.isPinned ? 'Unpin' : 'Pin'}</button><button class="post-owner-action" type="button" data-post-action="edit">✎ Edit</button><button class="post-owner-action danger" type="button" data-post-action="delete">Delete</button></div>`
      : '';
    const commentForm = canInteract
      ? `<form class="comment-form" data-comment-form><input class="comment-input" name="comment" maxlength="1000" placeholder="Write a comment…" aria-label="Write a comment" /><input type="hidden" name="gifUrl" /><button class="comment-gif-button" type="button" data-open-comment-emoji aria-label="Open GIF and emoji picker" title="Open GIF and emoji picker" aria-expanded="false">GIFs</button><button class="btn btn-primary" type="submit">Send</button></form><div class="comment-gif-preview" data-comment-gif-preview hidden></div>`
      : '<div class="comment-login-note">Follow this creator to join the discussion.</div>';
    return `<article class="post-card" id="post-${postId}" data-post-id="${postId}"><div class="post-head"><div class="post-avatar" data-rt-avatar-owner="${escapeHTML(currentProfile?.id||currentProfile?.username||'')}" data-rt-avatar-shape="round">${avatar}</div><div class="post-head-copy"><div class="post-author"><span data-rt-name-owner="${escapeHTML(currentProfile?.id||currentProfile?.username||'')}">${author}</span><span data-pinned-label>${post.isPinned?' · 📌 Pinned':''}</span></div><div class="post-time">${post.createdAt ? escapeHTML(new Date(post.createdAt).toLocaleString()) : 'Recently'}${post.editedAt ? '<span class="post-edited-label">· edited</span>' : ''}</div></div>${ownerActions}</div>${flairsHtml}<div class="post-content-display"><div class="post-body">${content}</div>${attachments ? `<div class="post-attachments">${attachments}</div>` : ''}</div><div class="post-actions"><button class="post-action ${liked ? 'is-liked' : ''}" type="button" data-post-action="like" aria-pressed="${liked}" ${likeDisabled}>${liked ? '♥' : '♡'} <span data-like-count>${compactNumber(likesCount)}</span> Likes</button><button class="post-action" type="button" data-post-action="comments" data-count="${commentsCount}" ${commentsDisabled}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:inline-block;vertical-align:-2px;flex-shrink:0;"><path d="M7 12H6.60555C6.2107 12 5.82469 12.1169 5.49615 12.3359L3 14V5C3 3.89543 3.89543 3 5 3H12C13.1046 3 14 3.89543 14 5V7" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"/><path d="M12 10H19C20.1046 10 21 10.8954 21 12V21L18.5038 19.3359C18.1753 19.1169 17.7893 19 17.3944 19H12C10.8954 19 10 18.1046 10 17V12C10 10.8954 10.8954 10 12 10Z" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"/></svg> <span data-comment-count>${compactNumber(commentsCount)}</span> Comments</button><button class="post-action" type="button" data-post-action="share"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="vertical-align:-2px"><path fill-rule="evenodd" d="M21 11V20C21 21.10457 20.10457 22 19 22H5C3.89543 22 3 21.10457 3 20V11H5V20H19V11Z M13 5.414214V16H11V5.414214L7.707107 8.707107 6.292893 7.292893 12 1.585786 17.707107 7.292893 16.292893 8.707107Z"/></svg> Share</button></div><div class="comment-thread" data-comment-thread hidden><div class="comment-list" data-comment-list><span class="tag-empty">Open to load comments…</span></div>${commentForm}</div></article>`;
  }).join('');
  if(avatarUrl)feed.querySelectorAll('.post-avatar img').forEach(img=>img.src=avatarUrl);
  feed.querySelectorAll('.post-card').forEach(card=>{const body=card.querySelector('.post-body');decoratePostGifs(body,card.dataset.postId);const post=visible.find(p=>String(p.id)===card.dataset.postId);RTPostPresentation.decorate(body,card.querySelector('.post-attachments'),!!post?.imageCarousel);});
  feed.querySelectorAll('[data-open-comment-emoji]').forEach(button => {
    button.dataset.emojiClickBound = 'true';
    button.onclick = event => { event.preventDefault(); openCommentEmoji(button); };
  });
  if (restyle && currentProfile?.customization) applyProfileCustomization(currentProfile.customization);
}

function persistDemoProfile() {
  if (!currentProfile?.isDemo) return;
  try {
    const storablePosts = (currentProfile.posts || []).map(post => ({
      ...post,
      attachments: (post.attachments || []).filter(item => item.url && !item.url.startsWith('blob:'))
    }));
    const previous = JSON.parse(localStorage.getItem(DEMO_PROFILE_KEY) || '{}');
    localStorage.setItem(DEMO_PROFILE_KEY, JSON.stringify({
      ...previous,
      displayName: currentProfile.displayName || '', username: currentProfile.username || '',
      accountStatus: currentProfile.accountStatus || '', statusLocked: Boolean(currentProfile.statusLocked),
      customization: currentProfile.customization || {},
      bio: currentProfile.bio || '', theme: currentProfile.theme || 'emerald',
      avatarUrl: currentProfile.avatarUrl || '', eventMedals: currentProfile.eventMedals || [],
      posts: storablePosts
    }));
  } catch (error) { console.info('Local demo data could not be saved.', error); }
}

function renderStatusBadgeHtml(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'moderation') return '<span class="status-badge is-moderation"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path  d="M4 19H20M11.2929 5.70711L8.70711 8.2929C8.31658 8.68342 7.68342 8.68342 7.29289 8.2929L5.70711 6.70711C5.07714 6.07714 4 6.52331 4 7.41422V15C4 15.5523 4.44772 16 5 16H19C19.5523 16 20 15.5523 20 15V7.41421C20 6.52331 18.9229 6.07714 18.2929 6.70711L16.7071 8.2929C16.3166 8.68342 15.6834 8.68342 15.2929 8.2929L12.7071 5.70711C12.3166 5.31658 11.6834 5.31658 11.2929 5.70711Z"/></svg> Moderation</span>';
  if (s === 'creator') return `<span class="status-badge is-creator">${ROSE_BUD_SVG} Creator</span>`;
  if (s === 'user') return `<span class="status-badge is-user">${ROSE_BUD_SVG} User</span>`;
  return '';
}

const POST_COMMENT_EMOJIS = ['👍', '❤️', '🔥', '😂', '🌹', '✨'];
const POST_MAX_REACTIONS = 4;
const PC_SVG_REACT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="M8 14s1.5 2 4 2 4-2 4-2"></path><line x1="9" y1="9" x2="9.01" y2="9"></line><line x1="15" y1="9" x2="15.01" y2="9"></line></svg>';
const PC_SVG_REPLY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 17 4 12 9 7"></polyline><path d="M20 18v-2a4 4 0 0 0-4-4H4"></path></svg>';
const PC_SVG_TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>';

function ensurePostCommentReactions(obj) {
  if (!obj.reactions || typeof obj.reactions !== 'object') obj.reactions = {};
  return obj.reactions;
}

function togglePostCommentReaction(targetObj, emoji) {
  const r = ensurePostCommentReactions(targetObj);
  const prevEntry = Object.entries(r).find(([, v]) => v && v.active);
  const prevEmoji = prevEntry ? prevEntry[0] : null;
  if (prevEmoji === emoji) {
    r[emoji].active = false;
    r[emoji].count = Math.max(0, r[emoji].count - 1);
    if (r[emoji].count === 0) delete r[emoji];
    return true;
  }
  const activeKeys = Object.keys(r).filter(k => r[k] && r[k].count > 0);
  const willDropPrev = prevEmoji && r[prevEmoji] && r[prevEmoji].count <= 1;
  const effectiveDistinct = activeKeys.length - (willDropPrev ? 1 : 0);
  const isNewEmoji = !r[emoji] || r[emoji].count === 0;
  if (isNewEmoji && effectiveDistinct >= POST_MAX_REACTIONS) {
    showToast(`Maximum ${POST_MAX_REACTIONS} reactions per comment`);
    return false;
  }
  if (prevEmoji && r[prevEmoji]) {
    r[prevEmoji].active = false;
    r[prevEmoji].count = Math.max(0, r[prevEmoji].count - 1);
    if (r[prevEmoji].count === 0) delete r[prevEmoji];
  }
  if (!r[emoji]) r[emoji] = { count: 0, active: false };
  r[emoji].active = true;
  r[emoji].count += 1;
  return true;
}

function buildPostReactionControls(obj, kind, commentId, replyId = '') {
  const reactions = ensurePostCommentReactions(obj);
  const pills = Object.entries(reactions)
    .filter(([, v]) => v && v.count > 0)
    .map(([emoji, v]) => `<button type="button" class="pc-react-pill ${v.active ? 'active' : ''}" data-pc-react-pill="${escapeHTML(emoji)}" data-pc-kind="${kind}" data-pc-cid="${escapeHTML(commentId)}" data-pc-rid="${escapeHTML(replyId)}"><span>${emoji}</span><span>${v.count}</span></button>`)
    .join('');
  const popupEmojis = POST_COMMENT_EMOJIS.map(emoji => {
    const isAct = Boolean(reactions[emoji]?.active);
    return `<button type="button" class="pc-react-emoji ${isAct ? 'active' : ''}" data-pc-pick-react="${emoji}" data-pc-kind="${kind}" data-pc-cid="${escapeHTML(commentId)}" data-pc-rid="${escapeHTML(replyId)}" aria-label="React ${emoji}">${emoji}</button>`;
  }).join('');
  return `<div class="pc-react-wrap">${pills}<button type="button" class="pc-act-btn" data-pc-react-trigger aria-label="Add reaction">${PC_SVG_REACT}<span>React</span></button><div class="pc-react-popup" role="menu">${popupEmojis}</div></div>`;
}

function commentLink(item,html,cls){
  const href=item.authorHandle&&Routes.url('profile',item.authorId,item.authorHandle);
  const frameAttrs=cls.includes('comment-avatar')?' data-rt-avatar-owner="'+escapeHTML(item.authorId||item.authorHandle||'')+'" data-rt-avatar-shape="round"':cls.includes('rt-author')?' data-rt-name-owner="'+escapeHTML(item.authorId||item.authorHandle||'')+'"':'';
  return href?'<a class="'+cls+'" href="'+escapeHTML(href)+'"'+frameAttrs+'>'+html+'</a>':'<span class="'+cls+'"'+frameAttrs+'>'+html+'</span>';
}
function postCommentAvatar(item, name) {
  const src = safeUrl(item.authorAvatar);
  const initial = escapeHTML(Array.from(name)[0].toUpperCase());
  const picture = src ? `<img src="${escapeHTML(src)}" alt="" loading="lazy" decoding="async" data-avatar-fallback="${initial}">` : initial;
  return commentLink(item,picture,'comment-avatar rt-round');
}

const expandedProfileReplyThreads=new Set();
function renderCommentItem(comment) {
  if (!comment.id) comment.id = `comment-${Date.now()}-${Math.random().toString(36).slice(2,6)}`;
  if (!Array.isArray(comment.replies)) comment.replies = [];
  const cid = String(comment.id);
  const name = comment.authorName || 'Member';
  const roleBadge = renderStatusBadgeHtml(comment.authorStatus || comment.authorRole || comment.role);
  const text = comment.text || '';
  const gifUrl = safeUrl(comment.gifUrl || '');
  const gifMarkup = gifUrl ? `<img class="comment-gif-display" src="${escapeHTML(gifUrl)}" alt="GIF attachment" loading="lazy" /><div class="gif-actions"><button type="button" class="pc-act-btn" data-gif-action="save">♡ Save GIF</button>${comment.isOwn?'':'<button type="button" class="pc-act-btn" data-gif-action="report" data-id="'+escapeHTML(cid)+'">Report GIF</button>'}</div>` : '';
  const canInteract = Boolean(currentProfile?.viewer?.canInteract || currentProfile?.isDemo || currentProfile?.isOwner);
  const canDelete = Boolean(currentProfile?.isOwner || currentProfile?.isDemo || comment.isOwn);

  const repliesHtml = comment.replies.map(reply => {
    if (!reply.id) reply.id = `reply-${Date.now()}-${Math.random().toString(36).slice(2,6)}`;
    const rid = String(reply.id);
    const rName = reply.authorName || 'Member';
    const rBadge = renderStatusBadgeHtml(reply.authorStatus || reply.authorRole || reply.role);
    const mention = reply.replyTo ? `<span class="pc-reply-mention">@${escapeHTML(reply.replyTo)}</span> ` : '';
    const canDelReply = Boolean(currentProfile?.isOwner || currentProfile?.isDemo || reply.isOwn);
    return `<div class="pc-reply-item" data-pc-reply-id="${escapeHTML(rid)}">
      <div class="comment-author">${postCommentAvatar(reply, rName)}${commentLink(reply,escapeHTML(rName),'rt-author')}${rBadge}</div>
      <div class="comment-text">${mention}${escapeHTML(reply.text || '')}</div>
      ${safeUrl(reply.gifUrl||'')?'<img loading="lazy" class="comment-gif-display" alt="GIF / sticker" src="'+escapeHTML(safeUrl(reply.gifUrl))+'">':''}
      <div class="pc-actions">
        <button type="button" class="pc-act-btn" data-rt-warn="post_comment" data-target="${escapeHTML(rid)}">Warn</button>
        ${canInteract ? buildPostReactionControls(reply, 'reply', cid, rid) : ''}
        ${canInteract ? `<button type="button" class="pc-act-btn" data-pc-reply-open="${escapeHTML(cid)}" data-pc-reply-to="${escapeHTML(rName)}">${PC_SVG_REPLY}<span>Reply</span></button>` : ''}
        ${canDelReply ? `<button type="button" class="pc-act-btn danger" data-pc-delete-reply="${escapeHTML(rid)}" data-pc-cid="${escapeHTML(cid)}">${PC_SVG_TRASH}<span>Delete</span></button>` : ''}
      </div>
    </div>`;
  }).join('');

  return `<div class="comment-item" data-pc-id="${escapeHTML(cid)}">
    ${postCommentAvatar(comment, name)}
    <div class="comment-bubble">
      <div class="comment-author">${commentLink(comment,escapeHTML(name),'rt-author')}${roleBadge}${comment.pinned?' · 📌 Pinned':''}</div>
      ${text ? `<div class="comment-text">${escapeHTML(text)}</div>` : ''}
      ${gifMarkup}
      <div class="pc-actions">
        <button type="button" class="pc-act-btn" data-rt-warn="post_comment" data-target="${escapeHTML(cid)}">Warn</button>
        ${canInteract ? buildPostReactionControls(comment, 'comment', cid) : ''}
        ${canInteract ? `<button type="button" class="pc-act-btn" data-pc-reply-open="${escapeHTML(cid)}" data-pc-reply-to="${escapeHTML(name)}">${PC_SVG_REPLY}<span>Reply</span></button>` : ''}
        ${currentProfile?.isOwner ? `<button type="button" class="pc-act-btn" data-pc-pin="${escapeHTML(cid)}">${comment.pinned?'Unpin':'Pin'}</button>` : ''}
        ${canDelete ? `<button type="button" class="pc-act-btn danger" data-pc-delete-comment="${escapeHTML(cid)}">${PC_SVG_TRASH}<span>Delete</span></button>` : ''}
      </div>
      ${repliesHtml ? `<button type="button" class="pc-act-btn rt-thread-toggle" data-pc-thread-toggle="${escapeHTML(cid)}" aria-expanded="${expandedProfileReplyThreads.has(cid)}" aria-controls="pc-thread-${escapeHTML(cid)}">${expandedProfileReplyThreads.has(cid)?'Hide':'Show'} ${comment.replies.length} ${comment.replies.length===1?'reply':'replies'}</button><div class="pc-replies" id="pc-thread-${escapeHTML(cid)}" ${expandedProfileReplyThreads.has(cid)?'':'hidden'}>${repliesHtml}</div>` : ''}
      ${canInteract ? `<form class="pc-reply-form" data-pc-reply-form="${escapeHTML(cid)}"><input type="text" name="reply" maxlength="600" placeholder="Write a reply…" /><button class="btn btn-primary" type="submit">Reply</button></form>` : ''}
    </div>
  </div>`;
}

function rerenderPostCommentsList(postCard, post) {
  const list = postCard.querySelector('[data-comment-list]');
  if (!list || !post) return;
  const comments = Array.isArray(post.comments) ? post.comments : [];
  list.innerHTML = comments.length
    ? comments.map(renderCommentItem).join('')
    : '<span class="tag-empty">No comments yet. Start the conversation.</span>';
  const total = comments.reduce((sum,c)=>sum+1+(c.replies?.length||0),0);
  post.commentsCount = total;
  const commentsButton = postCard.querySelector('[data-post-action="comments"]');
  if (commentsButton) {
    commentsButton.dataset.count = String(total);
    commentsButton.innerHTML = `${'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:inline-block;vertical-align:-2px;flex-shrink:0;"><path d="M7 12H6.60555C6.2107 12 5.82469 12.1169 5.49615 12.3359L3 14V5C3 3.89543 3.89543 3 5 3H12C13.1046 3 14 3.89543 14 5V7" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"/><path d="M12 10H19C20.1046 10 21 10.8954 21 12V21L18.5038 19.3359C18.1753 19.1169 17.7893 19 17.3944 19H12C10.8954 19 10 18.1046 10 17V12C10 10.8954 10.8954 10 12 10Z" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"/></svg>'} <span data-comment-count>${compactNumber(total)}</span> Comments`;
  }
  persistDemoProfile();
}

const sectionRequests=new Map();
async function loadActiveSection(){
  const profile=currentProfile;
  const posts=document.getElementById('postsPanel').classList.contains('active');
  if(!posts&&!document.getElementById('lorebookPanel').classList.contains('active'))return;
  const flag=posts?'lazyPosts':'lazyBooks';
  if(!profile?.[flag])return;
  const section=posts?'posts':'books';
  const panel=document.getElementById(posts?'postsFeed':'lorebookGrid');
  const url=PROFILE_ENDPOINT+'/'+section+'?author='+encodeURIComponent(profile.id);
  if(sectionRequests.has(url))return sectionRequests.get(url);
  panel.textContent='Loading…';
  const request=fetch(url,{credentials:'include'}).then(async response=>{
    if(!response.ok)throw Error();
    const rows=await response.json();
    if(currentProfile?.id!==profile.id)return;
    if(posts){
      const ids=new Set(rows.map(row=>row.id));
      currentProfile.posts=[...(currentProfile.posts||[]).filter(row=>!ids.has(row.id)),...rows];
      renderPosts(currentProfile.posts,Boolean(currentProfile.viewer?.canInteract),false);
      if(location.hash.startsWith('#post-'))document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }else{
      currentProfile.lorebooks=rows;renderLorebooks(rows);
    }
    currentProfile[flag]=false;
  }).catch(()=>{
    panel.textContent='Could not load this section. ';
    const retry=document.createElement('button');retry.type='button';retry.textContent='Retry';
    retry.onclick=loadActiveSection;panel.append(retry);
  }).finally(()=>sectionRequests.delete(url));
  sectionRequests.set(url,request);
  return request;
}
async function loadProfile() {
  try {
    const response=await fetch(currentProfile?.isOwner ? "/api/profile/me" : PROFILE_ENDPOINT,{credentials:'include',headers:{Accept:'application/json'}});
    if(!response.ok){
      if(!requestedUser&&[401,403,404].includes(response.status)){
        location.replace('index.html?auth=login');
        return;
      }
      throw Error();
    }
    renderProfile(await response.json());
    if(pendingAwardsLink&&currentProfile?.isOwner){pendingAwardsLink=false;openBadgesShowcase();}
    if(pendingWardrobeLink&&currentProfile?.isOwner){
      pendingWardrobeLink=false;
      if(!currentProfile.frozen){openCustomizeStyle();showProfileWardrobe(true);}
    }
    if(location.hash.startsWith('#post-'))document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }catch{
    if(!currentProfile){
      document.getElementById('profileName').textContent='Profile unavailable';
      document.getElementById('profileHandle').textContent='';
      document.getElementById('profileBio').textContent='Check the profile link or reload this page.';
    }
    showToast('Profile unavailable. Please try again later.');
  }
}

function saveEditorSelection() {
  const selection = window.getSelection();
  if (selection && selection.rangeCount && editor.contains(selection.anchorNode) && editor.contains(selection.focusNode)) {
    savedSelection = selection.getRangeAt(0).cloneRange();
  }
}
function restoreEditorSelection() {
  const selection = window.getSelection();
  editor.focus({ preventScroll: true });
  if (savedSelection && editor.contains(savedSelection.commonAncestorContainer)) {
    selection.removeAllRanges();
    selection.addRange(savedSelection);
  } else {
    editor.focus();
  }
  editor.focus({ preventScroll: true });
}
function updatePublishState() {
  const hasText = editor.innerText.trim().length > 0 || !!editor.querySelector('img,table');
  document.getElementById('publishPost').disabled = !currentProfile?.isOwner || (!hasText && pendingFiles.length === 0);
}
function execFormat(command, value = null) {
  if(window.RosethornPostImages?.applyFormat(editor,command))return;
  restoreEditorSelection();
  document.execCommand('styleWithCSS', false, true);
  if(command==='removeFormat')RT.resetFormatting(editor);
  else postCommand(editor,command,value);
  saveEditorSelection();
  updatePublishState();
}
function applyPostTextColor(color) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return;
  restoreEditorSelection();
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount || !editor.contains(selection.anchorNode)) {
    showToast('Select some text in your post first, then choose its color.');
    return;
  }
  document.execCommand('styleWithCSS', false, true);
  const applied = document.execCommand('foreColor', false, color);
  if (!applied) {
    const range = selection.getRangeAt(0);
    if (!range.collapsed && editor.contains(range.commonAncestorContainer)) {
      const span = document.createElement('span');
      span.style.color = color;
      try { span.appendChild(range.extractContents()); range.insertNode(span); range.setStartAfter(span); range.collapse(true); selection.removeAllRanges(); selection.addRange(range); }
      catch (error) { console.info('Could not apply text color to this selection.', error); }
    }
  }
  saveEditorSelection();
  updatePublishState();
}

function resetPostComposer() {
  RTPostPresentation.reset(document.getElementById('postComposer'));
  editor.innerHTML = '';
  savedSelection = null;
  pendingPostTags = [];
  renderComposerFlairs();
  clearPendingAttachments();
  document.getElementById('composer-heading-title').textContent = 'Create a post';
  updatePublishState();
}

const inlineSavedRanges = new WeakMap();
const postComposerArea=document.getElementById('postComposer');if(postComposerArea){const area=postComposerArea.querySelector('.composer-footer-actions,.composer-footer')||postComposerArea;RTPostPresentation.control(area);}
const inlineEditTagsMap = new Map();

function renderInlinePostTags(postCard) {
  const PT = window.RosethornPostTags;
  if (!PT || !postCard) return;
  const postId = String(postCard.dataset.postId || '');
  const tags = inlineEditTagsMap.get(postId) || [];
  const selectedLower = new Set(tags.map(t => t.toLowerCase()));

  const coreRow = postCard.querySelector('[data-inline-core-tags]');
  const tray = postCard.querySelector('[data-inline-tags-tray]');
  const countBadge = postCard.querySelector('[data-inline-tags-count]');
  const limitLabel = postCard.querySelector('[data-inline-tags-limit]');

  if (coreRow) {
    coreRow.innerHTML = PT.CORE.map(tag => {
      const isSel = selectedLower.has(tag.label.toLowerCase());
      return `<button type="button" class="rt-flair-pick-btn ${isSel ? 'selected' : ''}" data-inline-toggle-core="${escapeHTML(tag.label)}" data-flair-tone="${escapeHTML(tag.tone)}" aria-pressed="${isSel}">${escapeHTML(tag.label)}</button>`;
    }).join('');
  }
  if (tray) {
    tray.innerHTML = tags.map(tag =>
      `<span class="rt-post-flair" data-flair-tone="${escapeHTML(PT.toneOf(tag))}"><span>${escapeHTML(tag)}</span><button type="button" class="rt-post-flair-remove" data-inline-remove-tag="${escapeHTML(tag)}" aria-label="Remove ${escapeHTML(tag)}">×</button></span>`
    ).join('');
  }
  if (countBadge) {
    countBadge.textContent = String(tags.length);
    countBadge.hidden = tags.length === 0;
  }
  if (limitLabel) {
    limitLabel.textContent = `${tags.length} / ${PT.MAX_PER_POST}`;
  }
}

function addInlineCustomPostTag(postCard, raw) {
  const PT = window.RosethornPostTags;
  if (!PT || !postCard) return;
  const postId = String(postCard.dataset.postId || '');
  const clean = PT.normalize(raw);
  if (!clean) return;
  const tags = inlineEditTagsMap.get(postId) || [];
  if (tags.some(t => t.toLowerCase() === clean.toLowerCase())) {
    showToast(`Tag "${clean}" is already selected.`);
    return;
  }
  if (tags.length >= PT.MAX_PER_POST) {
    showToast(`Maximum ${PT.MAX_PER_POST} tags per post.`);
    return;
  }
  tags.push(clean);
  inlineEditTagsMap.set(postId, tags);
  renderInlinePostTags(postCard);
}

function saveInlineSelection(inlineEditor) {
  const selection = window.getSelection();
  if (selection && selection.rangeCount && inlineEditor.contains(selection.anchorNode) && inlineEditor.contains(selection.focusNode)) {
    inlineSavedRanges.set(inlineEditor, selection.getRangeAt(0).cloneRange());
  }
}
function restoreInlineSelection(inlineEditor) {
  const selection = window.getSelection();
  const range = inlineSavedRanges.get(inlineEditor);
  inlineEditor.focus({ preventScroll: true });
  if (range && inlineEditor.contains(range.commonAncestorContainer)) {
    selection.removeAllRanges(); selection.addRange(range);
  }
}
function renderEditAttachments(card,attachments){
  const area=card.querySelector('[data-edit-attachments]');
  area.replaceChildren();
  area.hidden=!attachments.length;
  for(const [index,a] of attachments.entries()){
    const item=document.createElement('div');item.dataset.keepAttachment=index;
    item.className='rt-edit-attachment';
    const src=safeUrl(a.url);
    if(src){
      const img=document.createElement('img');img.src=src;img.alt=a.fileName||'Attachment';img.title='Open image';img.loading='lazy';img.tabIndex=0;
      img.onclick=()=>openPostImage(src,img.alt);
      img.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();img.click()}};
      item.append(img);
    }
    const remove=document.createElement('button');remove.type='button';remove.textContent='× Remove';remove.onclick=()=>{item.remove();area.hidden=!area.children.length};
    item.append(remove);area.append(item);
  }
}
function openPostImage(src,alt){
  if(!safeUrl(src))return;
  const dialog=document.createElement('dialog');dialog.className='rt-post-image-view';
  const img=document.createElement('img');img.src=src;img.alt=alt||'Post image';
  const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','Close image');close.onclick=()=>dialog.close();
  dialog.append(img,close);document.body.append(dialog);
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
  dialog.onclose=()=>dialog.remove();dialog.showModal();
}
document.addEventListener('click',event=>{
  const img=event.target.closest('img');
  if(!img)return;
  const field=img.closest('#postEditor,.inline-rich-editor');
  if(field){event.preventDefault();if(currentProfile?.isOwner)window.RosethornPostImages?.select(field,img);return}
  if(img.closest('.post-body,.post-attachment,.rt-post-carousel-slide')&&!img.closest('a[href]')){event.preventDefault();openPostImage(img.src,img.alt)}
});
function startInlineEditPost(postCard) {
  if (!currentProfile?.isOwner) return;
  document.querySelectorAll('.post-card.is-editing').forEach(card => {
    if (card !== postCard) cancelInlineEdit(card);
  });
  const display = postCard.querySelector('.post-content-display');
  if(!display)return;
  postCard.querySelector('[data-inline-editor]')?.remove();
  const postId = String(postCard.dataset.postId || '');
  const postObj = (currentProfile.posts || []).find(p => String(p.id) === postId);
  const editableBody=document.createElement('div');editableBody.innerHTML=postObj?.contentHtml?sanitizeRichHtml(postObj.contentHtml):display.querySelector('.post-body').innerHTML;editableBody.querySelectorAll('[data-inline-gif]').forEach(node=>node.remove());
  editableBody.querySelectorAll('[data-rt-emoji]').forEach(node=>node.replaceWith(document.createTextNode(node.textContent)));
  display.insertAdjacentHTML('afterend',renderInlinePostEditor(editableBody.innerHTML));
  const inlineEditor=postCard.querySelector('[data-inline-editor]');
  RTPostPresentation.control(inlineEditor.querySelector('.inline-editor-footer')||inlineEditor,!!postObj?.imageCarousel);
  renderEditAttachments(postCard,postObj?.attachments||[]);
  const PT = window.RosethornPostTags;
  inlineEditTagsMap.set(postId, PT && postObj ? [...PT.extract(postObj)] : []);
  renderInlinePostTags(postCard);
  const tagsPanel = inlineEditor.querySelector('[data-inline-tags-panel]');
  const tagsToggle = inlineEditor.querySelector('[data-inline-tags-toggle]');
  if (tagsPanel) tagsPanel.hidden = true;
  if (tagsToggle) tagsToggle.setAttribute('aria-expanded', 'false');
  const displayFlairs = postCard.querySelector(':scope > .rt-post-flairs');
  if (displayFlairs) displayFlairs.hidden = true;
  display.hidden = true;
  inlineEditor.hidden = false;
  postCard.classList.add('is-editing');
  const field = inlineEditor.querySelector('.inline-rich-editor');
  field.focus({ preventScroll: true });
  field.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function cancelInlineEdit(postCard) {
  const display = postCard.querySelector('.post-content-display');
  const inlineEditor = postCard.querySelector('[data-inline-editor]');
  const displayFlairs = postCard.querySelector(':scope > .rt-post-flairs');
  if (display) display.hidden = false;
  if (displayFlairs) displayFlairs.hidden = false;
  if (inlineEditor) inlineEditor.hidden = true;
  inlineEditTagsMap.delete(String(postCard.dataset.postId || ''));
  postCard.classList.remove('is-editing');
}
// Chromium can drop the parent span when it turns blocks into list items.
function postCommand(root,command,value){
  if(window.RosethornPostImages?.applyFormat(root,command))return;
  if(window.RTEditorAlignment?.apply(root,command))return;
  if(!/^insert(Ordered|Unordered)List$/.test(command))return document.execCommand(command,false,value);
  const runs=[];
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  while(walker.nextNode()){
    const n=walker.currentNode;
    const font=normalizeFontName(getComputedStyle(n.parentElement).fontFamily);
    if(font)runs.push([n,font]);
  }
  const current=normalizeFontName(document.queryCommandValue('fontName'));
  document.execCommand(command,false,value);
  for(const [n,font] of runs){
    if(!root.contains(n)||normalizeFontName(getComputedStyle(n.parentElement).fontFamily)===font)continue;
    const span=document.createElement('span');span.style.fontFamily='"'+font+'"';n.before(span);span.append(n);
  }
  const sel=getSelection(),el=sel.anchorNode;
  const li=(el?.nodeType===1?el:el?.parentElement)?.closest('li');
  if(current&&li&&root.contains(li))li.style.fontFamily='"'+current+'"';
  if(current&&sel.isCollapsed)document.execCommand('fontName',false,'"'+current+'"');
}
function applyInlineFormat(inlineEditor, command) {
  if(window.RosethornPostImages?.applyFormat(inlineEditor,command))return;
  restoreInlineSelection(inlineEditor);
  document.execCommand('styleWithCSS', false, true);
  if(command==='removeFormat')RT.resetFormatting(inlineEditor);
  else postCommand(inlineEditor,command,null);
  saveInlineSelection(inlineEditor);
}
function applyInlineTextColor(inlineEditor, color) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return;
  restoreInlineSelection(inlineEditor);
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount || !inlineEditor.contains(selection.anchorNode)) {
    showToast('Select some text in the post first, then choose its color.'); return;
  }
  document.execCommand('styleWithCSS', false, true);
  const range = selection.getRangeAt(0);
  const applied = document.execCommand('foreColor', false, color);
  if (!applied && !range.collapsed && inlineEditor.contains(range.commonAncestorContainer)) {
    const span = document.createElement('span'); span.style.color = color;
    try { span.appendChild(range.extractContents()); range.insertNode(span); } catch (error) { console.info(error); }
  }
  saveInlineSelection(inlineEditor);
}
async function saveInlinePost(postCard) {
  if (!currentProfile?.isOwner) return;
  const postId = postCard.dataset.postId;
  const field = postCard.querySelector('.inline-rich-editor');
  const contentHtml = sanitizeRichHtml(field?.innerHTML || '').trim();
  const keep=[...postCard.querySelectorAll('[data-keep-attachment]')].map(el=>Number(el.dataset.keepAttachment));
  if (!field?.innerText.trim() && !field?.querySelector('img,table') && !keep.length) {
    showToast('A post needs text or an attachment.'); return;
  }
  const button = postCard.querySelector('[data-post-action="save-edit"]');
  button.disabled = true; button.textContent = 'Saving…';
  const postTags = [...(inlineEditTagsMap.get(String(postId)) || [])];
  try {
    const imageCarousel=RTPostPresentation.enabled(postCard.querySelector('[data-inline-editor]'));
    if (currentProfile.isDemo) {
      currentProfile.posts = (currentProfile.posts || []).map(post => String(post.id) === String(postId)
        ? { ...post, contentHtml, postTags,imageCarousel, attachments:(post.attachments||[]).filter((_,i)=>keep.includes(i)), editedAt: new Date().toISOString() } : post);
      persistDemoProfile();
    } else {
      const formData = new FormData();
      formData.append('contentHtml', contentHtml);
      formData.append('postTags', JSON.stringify(postTags));
      formData.append('imageCarousel',String(imageCarousel));
      formData.append('keepAttachmentIndices',JSON.stringify(keep));
      const response = await fetch(`/api/posts/${encodeURIComponent(postId)}`, {
        method: 'PATCH', credentials: 'include', headers: { 'Accept': 'application/json' }, body: formData
      });
      if (!response.ok) throw new Error(`Post update failed: ${response.status}`);
      const savedPost = await response.json();
      currentProfile.posts = (currentProfile.posts || []).map(post => String(post.id) === String(postId)
        ? { ...post, postTags, ...savedPost } : post);
    }
    inlineEditTagsMap.delete(String(postId));
    renderPosts(currentProfile.posts, Boolean(currentProfile.viewer?.canInteract || currentProfile.isDemo));
    showToast(currentProfile.isDemo ? 'Post updated in this preview.' : 'Your post has been updated.');
  } catch (error) {
    console.error(error);
    showToast(error.message.includes('Failed to fetch') ? 'Post editing needs the Rosethorn backend connection.' : 'Could not save this post.');
  } finally {
    const freshButton = document.querySelector(`#post-${CSS.escape(String(postId))} [data-post-action="save-edit"]`);
    if (freshButton) { freshButton.disabled = false; freshButton.textContent = 'Save changes'; }
  }
}

function addFiles(files) {
  const supported = [...files].filter(file => file && (file.type.startsWith('image/') || file.type.startsWith('video/')));
  const skipped = [...files].length - supported.length;
  supported.forEach(file => {
    if (pendingFiles.some(item => item.file.name === file.name && item.file.size === file.size && item.file.lastModified === file.lastModified)) return;
    pendingFiles.push({ id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`, file, url: URL.createObjectURL(file) });
  });
  if (skipped) showToast('Only image, GIF and video files can be attached.');
  renderPendingAttachments();
  updatePublishState();
}

function renderPendingAttachments() {
  attachmentTray.innerHTML = pendingFiles.map(item => {
    const preview = item.file.type.startsWith('video/')
      ? `<video src="${escapeHTML(item.url)}" muted></video>`
      : `<img src="${escapeHTML(item.url)}" alt="${escapeHTML(item.file.name)}" />`;
    return `<div class="attachment-preview" data-file-id="${escapeHTML(item.id)}">${preview}<button class="remove-attachment" type="button" data-remove-file="${escapeHTML(item.id)}" aria-label="Remove attachment">×</button></div>`;
  }).join('');
  attachmentTray.hidden = pendingFiles.length === 0;
}

function clearPendingAttachments() {
  pendingFiles.forEach(item => URL.revokeObjectURL(item.url));
  pendingFiles = [];
  renderPendingAttachments();
  fileInput.value = '';
}

async function publishPost() {
  if (!currentProfile?.isOwner) { showToast('Only the profile owner can publish posts.'); return; }
  const contentHtml = sanitizeRichHtml(editor.innerHTML).trim();
  if (!editor.innerText.trim() && !editor.querySelector('img,table') && !pendingFiles.length) { showToast('Write something or attach a file first.'); return; }
  const button = document.getElementById('publishPost');
  button.disabled = true; button.textContent = 'Publishing…';
  try {
    const postTags = [...pendingPostTags];
    const imageCarousel=RTPostPresentation.enabled(document.getElementById('postComposer'));
    if (currentProfile.isDemo) {
      const previewPost = {
        id: `preview-${Date.now()}`, contentHtml, postTags,imageCarousel, createdAt: new Date().toISOString(),
        likesCount: 0, commentsCount: 0, likedByViewer: false, comments: [],
        attachments: pendingFiles.map(item => ({ url: item.url, mimeType: item.file.type, fileName: item.file.name }))
      };
      currentProfile.posts = [previewPost, ...(currentProfile.posts || [])];
      persistDemoProfile();
      renderPosts(currentProfile.posts, true);
      resetPostComposer();
      showToast('Post published in this preview.');
      document.querySelector('[data-tab="postsPanel"]').click();
      return;
    }
    const formData = new FormData();
    formData.append('contentHtml', contentHtml);
    formData.append('postTags', JSON.stringify(postTags));
    formData.append('imageCarousel',String(imageCarousel));
    pendingFiles.forEach(item => formData.append('attachments', item.file, item.file.name));
    const response = await fetch(POST_ENDPOINT, { method: 'POST', credentials: 'include', headers: { 'Accept': 'application/json' }, body: formData });
    if (!response.ok) throw new Error(`Post request failed: ${response.status}`);
    const savedPost = await response.json();
    currentProfile.posts = [savedPost, ...(currentProfile.posts || [])];
    renderPosts(currentProfile.posts, Boolean(currentProfile.viewer?.canInteract));
    resetPostComposer();
    showToast('Your post has been published.');
  } catch (error) {
    console.error(error);
    showToast(error.message.includes('Failed to fetch') ? 'Post publishing needs the Rosethorn backend connection.' : 'Could not publish this post.');
  } finally {
    button.textContent = '＋ Publish post';
    updatePublishState();
  }
}

function openDeletePostModal(postId) {
  if (!currentProfile?.isOwner) { showToast('Only the profile owner can delete posts.'); return; }
  pendingDeletePostId = postId;
  deletePostBackdrop.classList.add('open');
  deletePostBackdrop.setAttribute('aria-hidden', 'false');
  document.body.classList.add('no-scroll');
}

function closeDeletePostModal() {
  pendingDeletePostId = null;
  deletePostBackdrop.classList.remove('open');
  deletePostBackdrop.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('no-scroll');
}

async function confirmDeletePost() {
  const postId = pendingDeletePostId;
  if (!postId || !currentProfile?.isOwner) return;
  closeDeletePostModal();
  try {
    if (!currentProfile.isDemo) {
      const response = await fetch(`/api/posts/${encodeURIComponent(postId)}`, { method: 'DELETE', credentials: 'include', headers: { 'Accept': 'application/json' } });
      if (!response.ok) throw new Error(`Delete failed: ${response.status}`);
    }
    currentProfile.posts = (currentProfile.posts || []).filter(item => String(item.id) !== String(postId));
    persistDemoProfile();
    renderPosts(currentProfile.posts, Boolean(currentProfile.viewer?.canInteract || currentProfile.isDemo));
    showToast(currentProfile.isDemo ? 'Post deleted from this preview.' : 'Post deleted.');
  } catch (error) { console.error(error); showToast('Could not delete this post.'); }
}

async function toggleLike(postCard, button) {
  if (!currentProfile?.isDemo && !currentProfile?.viewer?.canInteract) { showToast('Follow this creator to like posts.'); return; }
  const postId = postCard.dataset.postId;
  try {
    if (currentProfile.isDemo) {
      const post = (currentProfile.posts || []).find(item => String(item.id) === String(postId));
      if (!post) return;
      post.likedByViewer = !Boolean(post.likedByViewer);
      post.likesCount = Math.max(0, Number(post.likesCount ?? post.likes ?? 0) + (post.likedByViewer ? 1 : -1));
      persistDemoProfile();
      button.classList.toggle('is-liked', post.likedByViewer);
      button.setAttribute('aria-pressed', String(post.likedByViewer));
      button.innerHTML = `${post.likedByViewer ? '♥' : '♡'} <span data-like-count>${compactNumber(post.likesCount)}</span> Likes`;
      return;
    }
    const response = await fetch(`/api/posts/${encodeURIComponent(postId)}/like`, { method: 'POST', credentials: 'include', headers: { 'Accept': 'application/json' } });
    if (!response.ok) throw new Error(`Like failed: ${response.status}`);
    const result = await response.json();
    button.classList.toggle('is-liked', Boolean(result.liked));
    button.setAttribute('aria-pressed', String(Boolean(result.liked)));
    button.innerHTML = `${result.liked ? '♥' : '♡'} <span data-like-count>${compactNumber(result.likesCount)}</span> Likes`;
    const post = (currentProfile.posts || []).find(item => String(item.id) === String(postId));
    if (post) { post.likedByViewer = Boolean(result.liked); post.likesCount = Number(result.likesCount || 0); }
  } catch (error) { showToast('Could not update this like.'); console.info(error); }
}

async function loadComments(postCard) {
  const postId = postCard.dataset.postId;
  const list = postCard.querySelector('[data-comment-list]');
  list.innerHTML = '<span class="tag-empty">Loading comments…</span>';
  try {
    let comments;
    if (currentProfile.isDemo) {
      const post = (currentProfile.posts || []).find(item => String(item.id) === String(postId));
      comments = post?.comments || [];
    } else {
      const response = await fetch(`/api/posts/${encodeURIComponent(postId)}/comments`, { credentials: 'include', headers: { 'Accept': 'application/json' } });
      if (!response.ok) throw new Error(`Comments failed: ${response.status}`);
      comments = await response.json();
      const post = (currentProfile.posts || []).find(item => String(item.id) === String(postId));
      if (post) post.comments = Array.isArray(comments) ? comments : [];
    }
    list.innerHTML = comments.length ? comments.map(renderCommentItem).join('') : '<span class="tag-empty">No comments yet. Start the conversation.</span>';
  } catch (error) { list.innerHTML = '<span class="tag-empty">Comments could not be loaded.</span>'; console.info(error); }
}

async function submitComment(postCard, form) {
  if (!currentProfile?.isDemo && !currentProfile?.viewer?.canInteract) { showToast('Follow this creator to comment.'); return; }
  if(form.querySelector('button[type=submit]')?.disabled)return;
  const input = form.elements.comment;
  const text = input.value.trim();
  const gifUrl = safeUrl(form.elements.gifUrl?.value || '');
  if (!text && !gifUrl) return;
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    let comment, count;
    if (currentProfile.isDemo) {
      const post = (currentProfile.posts || []).find(item => String(item.id) === String(postCard.dataset.postId));
      if (!post) throw new Error('Post not found');
      post.comments = Array.isArray(post.comments) ? post.comments : [];
      comment = { id: `comment-${Date.now()}`, authorName: currentProfile.displayName || 'Member', authorStatus: currentProfile.accountStatus || 'user', text, gifUrl, createdAt: new Date().toISOString() };
      post.comments.push(comment);
      post.commentsCount = post.comments.length;
      count = post.commentsCount;
      persistDemoProfile();
    } else {
      const response = await fetch(`/api/posts/${encodeURIComponent(postCard.dataset.postId)}/comments`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify({ text, gifUrl })
      });
      if (!response.ok) throw new Error(`Comment failed: ${response.status}`);
      const payload = await response.json();
      comment = payload.comment || payload;
      count = Number(payload.commentsCount ?? (Number(postCard.querySelector('[data-post-action="comments"]').dataset.count || 0) + 1));
      const post = (currentProfile.posts || []).find(item => String(item.id) === String(postCard.dataset.postId));
      if (post) { post.commentsCount = count; post.comments = [...(post.comments || []), comment]; }
    }
    const list = postCard.querySelector('[data-comment-list]');
    const empty = list.querySelector('.tag-empty'); if (empty) empty.remove();
    list.insertAdjacentHTML('beforeend', renderCommentItem(comment));
    input.value = '';
    form.elements.gifUrl.value = '';
    form.dataset.gifUrl = '';
    const gifPreview = form.nextElementSibling;
    if (gifPreview?.matches('[data-comment-gif-preview]')) { gifPreview.hidden = true; gifPreview.innerHTML = ''; }
    const commentsButton = postCard.querySelector('[data-post-action="comments"]');
    commentsButton.dataset.count = String(count);
    commentsButton.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:inline-block;vertical-align:-2px;flex-shrink:0;"><path d="M7 12H6.60555C6.2107 12 5.82469 12.1169 5.49615 12.3359L3 14V5C3 3.89543 3.89543 3 5 3H12C13.1046 3 14 3.89543 14 5V7" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"/><path d="M12 10H19C20.1046 10 21 10.8954 21 12V21L18.5038 19.3359C18.1753 19.1169 17.7893 19 17.3944 19H12C10.8954 19 10 18.1046 10 17V12C10 10.8954 10.8954 10 12 10Z" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"/></svg> <span data-comment-count>${compactNumber(count)}</span> Comments`;
  } catch (error) { showToast(currentProfile.isDemo ? 'Could not add this comment.' : 'Comments need the Rosethorn account API.'); console.info(error); }
  finally { submit.disabled = false; }
}

function setEditAvatarPreview(src) {
  const preview = document.getElementById('editAvatarPreview');
  const safe = safeUrl(src);
  document.getElementById('removeProfileAvatar').hidden=!safe;
  preview.innerHTML = safe ? `<img src="${escapeHTML(safe)}" alt="Avatar preview" />` : ROSE_BUD_SVG;
}

let pendingRoleSelection = '';
const confirmStatusBackdrop = document.getElementById('confirmStatusBackdrop');
const customizeStyleBackdrop = document.getElementById('customizeStyleBackdrop');
const customizeStyleForm = document.getElementById('customizeStyleForm');
let draftCustomStyle = {};

function syncRolePickerUI(selectedRole) {
  const hiddenInput = document.getElementById('editAccountStatus');
  const managed = selectedRole === 'moderation' || Boolean(currentProfile?.statusLocked);
  hiddenInput.closest('.edit-field').hidden = managed;
  hiddenInput.value = managed ? '' : selectedRole || '';
  document.querySelectorAll('#roleChoiceGrid .role-choice-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.role === selectedRole);
    btn.disabled = managed;
  });
}

function openEditProfile() {
  if (!currentProfile?.isOwner) return;
  editForm.elements.username.value = currentProfile.username || '';
  RT.handleField(editForm.elements.username,document.getElementById('handleHelp'));
  editForm.elements.displayName.value = currentProfile.displayName || '';
  editForm.elements.bio.value = currentProfile.bio || '';
  syncRolePickerUI(currentProfile.accountStatus || '');
  document.getElementById('editAvatarFile').value = '';
  selectedAvatarDataUrl = null;
  avatarRevision++;
  document.getElementById('saveProfileButton').disabled=false;
  setEditAvatarPreview(currentProfile.avatarUrl || '');
  editBackdrop.classList.add('open');
  editBackdrop.setAttribute('aria-hidden', 'false');
  document.body.classList.add('no-scroll');
  if(matchMedia('(pointer:fine) and (min-width:800px)').matches)document.getElementById('editDisplayName').focus({preventScroll:true});
}

// Status can be changed anytime, always guarded by a confirmation modal
document.querySelectorAll('#roleChoiceGrid .role-choice-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const currentVal = document.getElementById('editAccountStatus').value;
    if (btn.dataset.role === currentVal) return;
    pendingRoleSelection = btn.dataset.role;
    const label = pendingRoleSelection === 'creator' ? `${ROSE_BUD_SVG} Creator` : `${ROSE_BUD_SVG} User`;
    document.getElementById('confirmStatusCopy').innerHTML =
      `Are you sure you want to switch your account status to <strong>${label}</strong>? This status will be displayed next to your name on comments across posts and characters.`;
    confirmStatusBackdrop.classList.add('open');
    confirmStatusBackdrop.setAttribute('aria-hidden', 'false');
  });
});

function closeConfirmStatus() {
  pendingRoleSelection = '';
  confirmStatusBackdrop.classList.remove('open');
  confirmStatusBackdrop.setAttribute('aria-hidden', 'true');
}

document.getElementById('closeConfirmStatus').addEventListener('click', closeConfirmStatus);
document.getElementById('cancelConfirmStatus').addEventListener('click', closeConfirmStatus);
confirmStatusBackdrop.addEventListener('click', e => { if (e.target === confirmStatusBackdrop) closeConfirmStatus(); });
document.getElementById('applyConfirmStatus').addEventListener('click', () => {
  if (!pendingRoleSelection) return;
  syncRolePickerUI(pendingRoleSelection);
  closeConfirmStatus();
  showToast('Status updated — click Save changes to apply.');
});

// =========================================================================
// COLOR WHEEL & PROFILE APPEARANCE CUSTOMIZATION (OWNER-ONLY)
// =========================================================================
const profileWheelCanvas = document.getElementById('profileColorWheel');
const profileWheelWrap = document.getElementById('profileWheelWrap');
const profileWheelHandle = document.getElementById('profileWheelHandle');
const wheelLightSlider = document.getElementById('wheelLightSlider');
const wheelLightVal = document.getElementById('wheelLightVal');
const wheelHexInput = document.getElementById('wheelHexInput');

let activeStopIdx = 0;
let wheelH = 158, wheelS = 43, wheelL = 16;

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
  const c = String(hex || '').replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(c)) return null;
  return [parseInt(c.slice(0,2),16), parseInt(c.slice(2,4),16), parseInt(c.slice(4,6),16)];
}
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r,g,b), min = Math.min(r,g,b);
  let h = 0, s = 0, l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}
function isLightHex(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  const [r,g,b]=rgb.map(n=>n/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return .2126*r+.7152*g+.0722*b>.42;
}

function buildGlassFluidSvg(strength = 0.72) {
  const op1 = (0.12 + strength * 0.24).toFixed(2);
  const op2 = (0.06 + strength * 0.16).toFixed(2);
  const op3 = (0.08 + strength * 0.18).toFixed(2);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 420" preserveAspectRatio="none"><defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fff" stop-opacity="${op1}"/><stop offset="45%" stop-color="#fff" stop-opacity="0"/><stop offset="100%" stop-color="#fff" stop-opacity="${op2}"/></linearGradient><linearGradient id="g2" x1="1" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fff" stop-opacity="${op3}"/><stop offset="55%" stop-color="#fff" stop-opacity="0"/></linearGradient><filter id="b" filterUnits="userSpaceOnUse" x="-80" y="-80" width="1360" height="580"><feGaussianBlur stdDeviation="14"/></filter></defs><path d="M-40,30 C220,-10 380,140 640,70 C860,10 980,110 1240,40 L1240,-30 L-40,-30 Z" fill="url(#g1)" filter="url(#b)"/><path d="M560,440 C680,290 860,260 1020,160 C1100,110 1160,120 1240,90 L1240,440 Z" fill="url(#g2)" filter="url(#b)"/><path d="M720,10 C820,95 760,200 910,270 C1020,320 1120,250 1220,310" fill="none" stroke="#fff" stroke-opacity="${op2}" stroke-width="18" filter="url(#b)"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function drawProfileWheel() {
  const ctx = profileWheelCanvas.getContext('2d');
  const size = profileWheelCanvas.width;
  const r = size / 2;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - r, dy = y - r;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= r) {
        let ang = Math.atan2(dy, dx) * (180 / Math.PI);
        if (ang < 0) ang += 360;
        const sat = Math.min(100, (dist / r) * 100);
        const [R, G, B] = hslToRgb(ang, sat, wheelL);
        const idx = (y * size + x) * 4;
        d[idx] = R; d[idx+1] = G; d[idx+2] = B; d[idx+3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

function updateRangeFill(slider) {
  if (!slider) return;
  const min = Number(slider.min || 0);
  const max = Number(slider.max || 100);
  const val = Number(slider.value || 0);
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  slider.style.setProperty('--range-pct', `${Math.max(0, Math.min(100, pct))}%`);
}
function syncAllRangeFills() {
  document.querySelectorAll('input[type="range"].rt-range').forEach(updateRangeFill);
}

function positionWheelHandle(hex) {
  const r = profileWheelCanvas.width / 2;
  const rad = (wheelH * Math.PI) / 180;
  const dist = (wheelS / 100) * (r - 5);
  profileWheelHandle.style.left = `${r + Math.cos(rad) * dist}px`;
  profileWheelHandle.style.top = `${r + Math.sin(rad) * dist}px`;
  profileWheelHandle.style.background = hex;
  wheelLightSlider.value = wheelL;
  wheelLightSlider.style.setProperty('background','linear-gradient(to right,#000,'+rgbToHex(...hslToRgb(wheelH,wheelS,50)) + ',#fff)','important');
  wheelHexInput.style.setProperty('border-left','28px solid '+hex,'important');
  wheelHexInput.style.setProperty('box-shadow','0 0 0 1px #ffffff38');
  updateRangeFill(wheelLightSlider);
  wheelLightVal.textContent = `${wheelL}%`;
  wheelHexInput.value = hex;
}

function loadColorIntoWheel(hex) {
  const rgb = hexToRgb(hex) || [16, 40, 31];
  const [h, s, l] = rgbToHsl(...rgb);
  wheelH = h; wheelS = s; wheelL = l;
  drawProfileWheel();
  positionWheelHandle(rgbToHex(...rgb));
}

const COLOR_TAB_META = {
  card: {
    title: 'Profile card color',
    colorsKey: 'cardColors',
    dirKey: 'gradientDir',
    fallback: ['#10281F'],
    addDefaults: ['#2B1426', '#163D2F']
  },
  buttons: {
    title: 'Profile buttons color (Follow, Edit, Publish)',
    colorsKey: 'buttonColors',
    dirKey: 'buttonDir',
    fallback: ['#FF2F87'],
    addDefaults: ['#E91E78', '#A78BFA']
  },
  background: {
    title: 'Page background color',
    colorsKey: 'bgColors',
    dirKey: 'bgDir',
    fallback: ['#080F0D'],
    addDefaults: ['#163D2F', '#24101C']
  }
};

let activeColorTab = 'card';

function getActiveTabMeta() {
  return COLOR_TAB_META[activeColorTab] || COLOR_TAB_META.card;
}

function ensureTabDefaults(tabKey = activeColorTab) {
  const meta = COLOR_TAB_META[tabKey] || COLOR_TAB_META.card;
  // Backward compatibility for single buttonColor
  if (tabKey === 'buttons' && (!Array.isArray(draftCustomStyle.buttonColors) || !draftCustomStyle.buttonColors.length)) {
    if (/^#[0-9a-f]{6}$/i.test(draftCustomStyle.buttonColor || '')) {
      draftCustomStyle.buttonColors = [draftCustomStyle.buttonColor.toUpperCase()];
    }
  }
  if (!Array.isArray(draftCustomStyle[meta.colorsKey]) || !draftCustomStyle[meta.colorsKey].length) {
    draftCustomStyle[meta.colorsKey] = [...meta.fallback];
  }
  if (draftCustomStyle[meta.colorsKey].length > 3) {
    draftCustomStyle[meta.colorsKey] = draftCustomStyle[meta.colorsKey].slice(0, 3);
  }
  if (!draftCustomStyle[meta.dirKey]) draftCustomStyle[meta.dirKey] = '135deg';
  return draftCustomStyle[meta.colorsKey];
}

function buildColorFill(colors, dir) {
  const valid = Array.isArray(colors) ? colors.filter(c => /^#[0-9a-f]{6}$/i.test(c)) : [];
  if (!valid.length) return '';
  if (valid.length === 1) return valid[0];
  const d = /^(radial|-?\d{1,3}deg)$/.test(dir) ? dir : '135deg';
  return d === 'radial'
    ? `radial-gradient(circle at 50% 45%, ${valid.join(', ')})`
    : `linear-gradient(${d}, ${valid.join(', ')})`;
}

// Same user-selected HEX colors, rendered with alpha only while Liquid Glass is active.
function buildGlassColorFill(colors, dir, alpha = .72) {
  const valid = Array.isArray(colors) ? colors.filter(c => /^#[0-9a-f]{6}$/i.test(c)) : [];
  if (!valid.length) return '';
  const a = Math.max(.10, Math.min(.94, Number(alpha) || .72));
  const rgba = valid.map(hex => {
    const value = hex.slice(1);
    const r = parseInt(value.slice(0, 2), 16);
    const g = parseInt(value.slice(2, 4), 16);
    const b = parseInt(value.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
  });
  if (rgba.length === 1) return `linear-gradient(${rgba[0]}, ${rgba[0]})`;
  const d = /^(radial|-?\d{1,3}deg)$/.test(dir) ? dir : '135deg';
  return d === 'radial'
    ? `radial-gradient(circle at 50% 45%, ${rgba.join(', ')})`
    : `linear-gradient(${d}, ${rgba.join(', ')})`;
}

function buildGlassThemeFill(panel, alpha = .68) {
  const a = Math.max(.18, Math.min(.94, Number(alpha) || .68));
  if (panel?.classList.contains('theme-rosewood')) {
    return `linear-gradient(135deg, rgba(57,20,42,${a}) , rgba(17,22,19,${a}) 64%, rgba(53,16,39,${Math.max(.22,a*.66)}))`;
  }
  if (panel?.classList.contains('theme-moonlit')) {
    return `linear-gradient(135deg, rgba(26,35,48,${a}), rgba(12,21,19,${a}) 64%, rgba(42,23,48,${Math.max(.22,a*.66)}))`;
  }
  return `linear-gradient(135deg, rgba(16,40,31,${a}), rgba(11,22,18,${a}) 65%, rgba(35,14,26,${Math.max(.22,a*.66)}))`;
}

function syncBgImageControlsUI() {
  const isBgTab = activeColorTab === 'background'||activeColorTab === 'card';
  const bgGroup = document.getElementById('customBgImageGroup');
  if (bgGroup) bgGroup.hidden = !isBgTab;
  const hasImg = Boolean(safeUrl(draftCustomStyle.bgImageUrl));
  const clearBtn = document.getElementById('clearBgImageBtn');
  const slidersBox = document.getElementById('customBgSlidersBox');
  if (clearBtn) clearBtn.style.display = hasImg ? 'inline-flex' : 'none';
  if (slidersBox) slidersBox.style.display = hasImg ? 'grid' : 'none';
}

function syncStopsUI() {
  const meta = getActiveTabMeta();
  const colors = ensureTabDefaults(activeColorTab);
  const count = colors.length;
  const isGrad = count >= 2;

  const tabTitleEl = document.getElementById('activeColorTabTitle');
  if (tabTitleEl) tabTitleEl.textContent = meta.title;

  const hint = document.getElementById('cardFillModeHint');
  if (hint) {
    hint.textContent = isGrad ? `(Gradient · ${count} colors)` : '(Solid · 1 color)';
  }

  document.querySelectorAll('#styleColorTabs .style-color-tab').forEach(btn => {
    const isAct = btn.dataset.colorTab === activeColorTab;
    btn.classList.toggle('active', isAct);
    btn.setAttribute('aria-selected', String(isAct));
  });

  document.getElementById('stopBtn1').hidden = count < 2;
  document.getElementById('stopBtn2').hidden = count < 3;
  const addBtn = document.getElementById('addColorStopBtn');
  addBtn.hidden = count >= 3;
  addBtn.textContent = count === 1 ? '＋ Add 2nd Color' : '＋ Add 3rd Color';

  const dirGroup = document.getElementById('gradientDirectionGroup');
  const dirSelect = document.getElementById('gradientDirSelect');
  dirGroup.hidden = !isGrad;
  dirSelect.value = draftCustomStyle[meta.dirKey] || '135deg';
  if (window.RosethornCustomSelect) window.RosethornCustomSelect.sync(dirSelect);

  if (activeStopIdx >= count) activeStopIdx = count - 1;

  [0, 1, 2].forEach(i => {
    const dot = document.getElementById(`stopDot${i}`);
    if (dot && colors[i]) dot.style.background = colors[i];
  });
  document.querySelectorAll('#gradientStopsRow .stop-pill').forEach(pill => {
    pill.classList.toggle('active', Number(pill.dataset.stopIdx) === activeStopIdx);
  });
  loadColorIntoWheel(colors[activeStopIdx] || meta.fallback[0]);
  syncBgImageControlsUI();
}

function setActiveStopColor(hex) {
  const meta = getActiveTabMeta();
  const colors = ensureTabDefaults(activeColorTab);
  colors[activeStopIdx] = hex.toUpperCase();
  if (activeColorTab === 'buttons') draftCustomStyle.buttonColor = colors[0];
  const dot = document.getElementById(`stopDot${activeStopIdx}`);
  if (dot) dot.style.background = hex.toUpperCase();
  positionWheelHandle(hex.toUpperCase());
  applyProfileCustomization(draftCustomStyle);
}

function pickProfileWheel(clientX, clientY) {
  const rect = profileWheelWrap.getBoundingClientRect();
  const r = rect.width / 2;
  const dx = clientX - (rect.left + r);
  const dy = clientY - (rect.top + r);
  const dist = Math.min(r, Math.sqrt(dx * dx + dy * dy));
  let ang = Math.atan2(dy, dx) * (180 / Math.PI);
  if (ang < 0) ang += 360;
  wheelH = Math.round(ang);
  wheelS = Math.round((dist / r) * 100);
  const hex = rgbToHex(...hslToRgb(wheelH, wheelS, wheelL));
  setActiveStopColor(hex);
}

let draggingProfWheel = false;
profileWheelWrap.addEventListener('pointerdown', e => {
  draggingProfWheel = true;
  profileWheelWrap.setPointerCapture(e.pointerId);
  pickProfileWheel(e.clientX, e.clientY);
});
profileWheelWrap.addEventListener('pointermove', e => { if (draggingProfWheel) pickProfileWheel(e.clientX, e.clientY); });
profileWheelWrap.addEventListener('pointerup', () => { draggingProfWheel = false; });

wheelLightSlider.addEventListener('input', () => {
  wheelL = Number(wheelLightSlider.value);
  drawProfileWheel();
  setActiveStopColor(rgbToHex(...hslToRgb(wheelH, wheelS, wheelL)));
});
wheelHexInput.addEventListener('input', () => {
  let v = wheelHexInput.value.trim();
  if (!v.startsWith('#')) v = '#' + v;
  if (hexToRgb(v)) {
    loadColorIntoWheel(v);
    setActiveStopColor(v);
  }
});

document.querySelectorAll('#styleColorTabs .style-color-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    if(btn.id==='wardrobeTab'){showProfileWardrobe(true);return;}
    showProfileWardrobe(false);
    activeColorTab = btn.dataset.colorTab;
    activeStopIdx = 0;
    syncStopsUI();
  });
});

document.querySelectorAll('#gradientStopsRow .stop-pill').forEach(pill => {
  pill.addEventListener('click', e => {
    if (e.target.closest('[data-remove-stop]')) return;
    activeStopIdx = Number(pill.dataset.stopIdx);
    syncStopsUI();
  });
});

document.querySelectorAll('[data-remove-stop]').forEach(rm => {
  rm.addEventListener('click', e => {
    e.stopPropagation();
    const colors = ensureTabDefaults(activeColorTab);
    const idx = Number(rm.dataset.removeStop);
    if (colors.length > 1 && idx >= 1 && idx < colors.length) {
      colors.splice(idx, 1);
      if (activeStopIdx >= colors.length) activeStopIdx = colors.length - 1;
      syncStopsUI();
      applyProfileCustomization(draftCustomStyle);
    }
  });
});

document.getElementById('addColorStopBtn').addEventListener('click', () => {
  const meta = getActiveTabMeta();
  const colors = ensureTabDefaults(activeColorTab);
  if (colors.length >= 3) return;
  const nextDefault = meta.addDefaults[colors.length - 1] || '#FF2F87';
  colors.push(nextDefault);
  activeStopIdx = colors.length - 1;
  syncStopsUI();
  applyProfileCustomization(draftCustomStyle);
});

document.getElementById('gradientDirSelect').addEventListener('change', e => {
  const meta = getActiveTabMeta();
  draftCustomStyle[meta.dirKey] = e.target.value;
  applyProfileCustomization(draftCustomStyle);
});

document.getElementById('resetCardFillBtn').addEventListener('click', () => {
  const meta = getActiveTabMeta();
  draftCustomStyle[meta.colorsKey] = [];
  draftCustomStyle[meta.dirKey] = '135deg';
  if (activeColorTab === 'buttons') draftCustomStyle.buttonColor = '';
  if (activeColorTab === 'card') draftCustomStyle.cardColor = '';
  activeStopIdx = 0;
  syncStopsUI();
  applyProfileCustomization(draftCustomStyle);
});

const cardSymbols={
 Rose:null,
 Star:['59 205 881 588','M677 205 622 384H940L632 547 503 760 416 613 59 793 335 538 217 384H458Z M601 310 474 423H302L391 537 269 652 432 572 499 685 595 524 788 423H562Z'],
 Wings:['116.276 155 727.4 667','M470 289A195 215 0 0 0 292 405A188 205 0 0 1 470 300Z M490 289A195 215 0 0 1 668 405A188 205 0 0 0 490 300Z M470 681A195 195 0 0 1 325 612A190 185 0 0 0 470 670Z M490 681A195 195 0 0 0 635 612A190 185 0 0 1 490 670Z M480 155Q483 210 510 218Q483 226 481 260L484 395Q487 425 552 432Q488 438 485 480L483 732Q485 752 510 760Q485 768 480 822Q475 768 450 760Q475 752 477 732L475 480Q472 438 408 432Q473 425 476 395L479 260Q477 226 450 218Q477 210 480 155Z M450 582C425 510 210 440 118 218C105 310 165 405 315 472C385 505 428 538 450 582Z M328 480C225 445 152 395 120 342C138 425 215 478 328 480Z M358 502C275 492 198 475 158 455C192 508 265 535 358 502Z M385 524C320 528 262 532 222 528C258 562 318 568 385 524Z M412 545C365 558 325 572 295 576C332 595 378 588 412 545Z M434 564C405 582 382 602 362 612C395 616 425 598 434 564Z M510 582C535 510 750 440 842 218C855 310 795 405 645 472C575 505 532 538 510 582Z M632 480C735 445 808 395 840 342C822 425 745 478 632 480Z M602 502C685 492 762 475 802 455C768 508 695 535 602 502Z M575 524C640 528 698 532 738 528C702 562 642 568 575 524Z M548 545C595 558 635 572 665 576C628 595 582 588 548 545Z M526 564C555 582 578 602 598 612C565 616 535 598 526 564Z'],
 Heart:['0 0 12 12','M3.5 2.5h2v1h1v-1h2v1h1v1h1v2h-1v1h-1v1h-1v1h-1v1h-1v-1h-1v-1h-1v-1h-1v-1h-1v-2h1v-1h1Z M3.5 3.5v1h-1v2h1v1h1v1h1v1h1v-1h1v-1h1v-1h1v-2h-1v-1h-2v1h-1v-1Z'],
 Flame:['0 0 16 16','M9.32 15.653a.812.812 0 0 1-.086-.855c.176-.342.245-.733.2-1.118a2.106 2.106 0 0 0-.267-.779 2.027 2.027 0 0 0-.541-.606 3.96 3.96 0 0 1-1.481-2.282c-1.708 2.239-1.053 3.51-.235 4.63a.748.748 0 0 1-.014.901.87.87 0 0 1-.394.283.838.838 0 0 1-.478.023c-1.105-.27-2.145-.784-2.85-1.603a4.686 4.686 0 0 1-.906-1.555 4.811 4.811 0 0 1-.263-1.797s-.133-2.463 2.837-4.876c0 0 3.51-2.978 2.292-5.18a.621.621 0 0 1 .112-.653.558.558 0 0 1 .623-.147l.146.058a7.63 7.63 0 0 1 2.96 3.5c.58 1.413.576 3.06.184 4.527.325-.292.596-.641.801-1.033l.029-.064c.198-.477.821-.325 1.055-.013.086.137 2.292 3.343 1.107 6.048a5.516 5.516 0 0 1-1.84 2.027 6.127 6.127 0 0 1-2.138.893.834.834 0 0 1-.472-.038.867.867 0 0 1-.381-.29zM7.554 7.892a.422.422 0 0 1 .55.146c.04.059.066.126.075.198l.045.349c.02.511.014 1.045.213 1.536.206.504.526.95.932 1.298a3.06 3.06 0 0 1 1.16 1.422c.22.564.25 1.19.084 1.773a4.123 4.123 0 0 0 1.39-.757l.103-.084c.336-.277.613-.623.813-1.017.201-.393.322-.825.354-1.269.065-1.025-.284-2.054-.827-2.972-.248.36-.59.639-.985.804-.247.105-.509.17-.776.19a.792.792 0 0 1-.439-.1.832.832 0 0 1-.321-.328.825.825 0 0 1-.035-.729c.412-.972.54-2.05.365-3.097a5.874 5.874 0 0 0-1.642-3.16c-.156 2.205-2.417 4.258-2.881 4.7a3.537 3.537 0 0 1-.224.194c-2.426 1.965-2.26 3.755-2.26 3.834a3.678 3.678 0 0 0 .459 2.043c.365.645.89 1.177 1.52 1.54C4.5 12.808 4.5 10.89 7.183 8.14l.372-.25z'],
 Cat:['0 0 236.62 236.62','M197.023 225.545c-1.145-9.533-11.68-10.614-17.805-9.958c-6.521-24.554 16.225-61.151 17.563-69.82c1.438-9.312-6.658-63.5-7.513-90.938C188.389 26.662 147.48-4.433 140.65.524c-6.768 7.484 9.748 17.585 1.054 26.245c-8.398 8.367-10.588 13.99-16.824 23.46c-15.976 24.255 27.318 24.558 27.318 24.558s-33.882 25.112-41.421 37.768c-6.943 11.656-9.854 24.696-18.232 35.688c-19.094 25.051-14.791 68.729-14.791 68.729s-36.17-11.839-16.264-53.133C76.643 132.406 84.107 86.02 50.016 97.95c-13.189 4.616 2.949 14.325 5.734 17.435c9.318 10.4 1.441 27.896-4.174 38.012c-15.037 27.091-20.496 55.475 11.154 72.978c14.063 7.776 33.055 9.7 52.17 9.982l48.64.14C179.564 237.294 197.689 234.298 197.023 225.545Z'],
 Flower:['200 200 624 624','M512 471.893c-65.77-40.107-98.667-120.32-65.77-180.48C479.104 251.307 512 231.253 512 211.2c0 20.053 32.896 40.107 65.77 80.213 32.897 60.16 0 140.373-65.77 180.48Z'],
 None:null
};
const panelMark=document.getElementById('profilePanel');
const symbols=document.getElementById('symbolOptions');
for(const [name,item] of Object.entries(cardSymbols)){
 const btn=document.createElement('button');btn.type='button';btn.title=name;btn.dataset.mark=name;btn.setAttribute('aria-label',name);
 if(item){
   const path='<path fill-rule="evenodd" d="'+item[1]+'"/>';
   const body=name==='Flower'?Array.from({length:6},(_,i)=>'<g transform="rotate('+i*60+' 512 512)">'+path+'</g>').join('')+'<circle cx="512" cy="512" r="47"/>':path;
   const mask='url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+item[0]+'">'+body+'</svg>')+'")';
   btn.style.setProperty('--symbol',mask)
 }else if(name==='Rose')btn.style.setProperty('--symbol',getComputedStyle(panelMark,'::before').maskImage);
 else btn.textContent='None';
 btn.onclick=()=>{draftCustomStyle.symbol=name;applyProfileCustomization(draftCustomStyle)};
 symbols.append(btn)
}
function applyProfileCustomization(custom = {}) {
 const symbol=Object.hasOwn(cardSymbols,custom.symbol)?custom.symbol:'Rose';
 panelMark.dataset.symbol=symbol;
 for(const btn of symbols.querySelectorAll('button[data-mark]')){
   btn.setAttribute('aria-pressed',String(btn.dataset.mark===symbol));
   if(btn.dataset.mark===symbol)panelMark.style.setProperty('--symbol',btn.style.getPropertyValue('--symbol'))
 }

  // 1. Whole Profile Style (Default, Liquid Glass, Chrome, No Containers)
  const pStyle = ['liquid-glass', 'chrome', 'no-containers'].includes(custom.profileStyle)
    ? custom.profileStyle
    : 'default';
  document.body.classList.remove('profile-style-liquid-glass', 'profile-style-chrome', 'profile-style-no-containers');
  if (pStyle !== 'default') {
    document.body.classList.add(`profile-style-${pStyle}`);
  }

  // The slider changes material strength only. User palette values remain untouched.
  const effectIntensity = Math.max(0, Math.min(100,
    Number.isFinite(Number(custom.effectIntensity)) ? Number(custom.effectIntensity) : 72));
  const effectStrength = effectIntensity / 100;
  document.documentElement.style.setProperty('--profile-effect-strength', effectStrength.toFixed(2));
  // Liquid Glass: crystal-clear poured glass (NO frosted blur), fluid light waves & curved rim.
  document.documentElement.style.setProperty('--profile-glass-blur', `${(0.5 + effectStrength * 1.3).toFixed(2)}px`);
  document.documentElement.style.setProperty('--profile-glass-lens-blur', `${(0.4 + effectStrength * 0.9).toFixed(2)}px`);
  document.documentElement.style.setProperty('--profile-glass-saturation', `${128 + effectIntensity * .45}%`);
  document.documentElement.style.setProperty('--profile-glass-reflection', (0.30 + effectStrength * 0.70).toFixed(2));
  document.documentElement.style.setProperty('--profile-glass-rim', (0.42 + effectStrength * 0.58).toFixed(2));
  document.documentElement.style.setProperty('--glass-fluid-img', buildGlassFluidSvg(effectStrength));
  document.documentElement.style.setProperty('--profile-chrome-opacity', (0.36 + effectStrength * 0.64).toFixed(2));

  // 2. Profile Buttons Color / Gradient (Follow, Edit, Publish)
  const btnColors = Array.isArray(custom.buttonColors) && custom.buttonColors.length
    ? custom.buttonColors.filter(c => /^#[0-9a-f]{6}$/i.test(c))
    : (/^#[0-9a-f]{6}$/i.test(custom.buttonColor || '') ? [custom.buttonColor] : []);
  const btnFill = buildColorFill(btnColors, custom.buttonDir || '135deg');
  document.body.classList.toggle('has-button-theme', !!btnFill);
  if (btnFill) {
    const { ink, mixed, veil } = profilePalette(btnColors);
    document.documentElement.style.setProperty('--filter-ink', ink);
    document.documentElement.style.setProperty('--filter-fill', mixed
      ? `linear-gradient(${veil},${veil}), var(--profile-btn-bg)` : 'var(--profile-btn-bg)');
    document.documentElement.style.setProperty('--profile-btn-bg', btnFill);
    document.documentElement.style.setProperty('--profile-btn-shadow', `${btnColors[0]}44`);
  } else {
    document.documentElement.style.removeProperty('--filter-ink');
    document.documentElement.style.removeProperty('--filter-fill');
    document.documentElement.style.removeProperty('--profile-btn-bg');
    document.documentElement.style.removeProperty('--profile-btn-shadow');
  }

  // 3. Profile Card Fill (Solid OR 2-3 Color Gradient + Direction)
  const panel = document.getElementById('profilePanel');
  const cardTargets = [
    panel,
    ...document.querySelectorAll('.post-composer'),
    ...document.querySelectorAll('.tabs'),
    ...document.querySelectorAll('.panel-intro')
  ].filter(Boolean);
  const cardColors = Array.isArray(custom.cardColors) ? custom.cardColors.filter(c => /^#[0-9a-f]{6}$/i.test(c)) : [];
  const cardFill = buildColorFill(cardColors, custom.gradientDir || '135deg');
  const lightCount = cardColors.filter(isLightHex).length;
  const isLightCard = Boolean(cardColors.length) && lightCount > (cardColors.length / 2);
  const hasCustomFill = Boolean(cardFill) && pStyle !== 'no-containers';
  const surfaceTint = cardColors[0] || (panel?.classList.contains('theme-rosewood') ? '#7a1c46' : panel?.classList.contains('theme-moonlit') ? '#3b5272' : '#1f5a44');
  window.profileChrome(pStyle==='chrome',cardColors.length?cardColors:[surfaceTint],btnColors);

  cardTargets.forEach(el => {
    setPalette(el, hasCustomFill ? cardColors : [], custom.gradientDir);
    if (pStyle === 'liquid-glass') {
      const glassAlpha = Math.max(.14, .34 - effectStrength * .18);
      const glassFill = cardFill
        ? buildGlassColorFill(cardColors, custom.gradientDir || '135deg', glassAlpha)
        : buildGlassThemeFill(panel, glassAlpha);
      el.style.setProperty('--glass-base', surfaceTint);
      el.style.setProperty('--glass-fill', glassFill);
      el.style.background = '';
      el.classList.toggle('is-light-card', isLightCard);
      el.classList.toggle('has-custom-card-bg', Boolean(cardFill));
    } else if (hasCustomFill) {
      el.style.removeProperty('--glass-base');
      el.style.removeProperty('--glass-fill');
      el.style.background = cardFill;
      el.classList.toggle('is-light-card', isLightCard);
      el.classList.add('has-custom-card-bg');
    } else {
      el.style.removeProperty('--glass-base');
      el.style.removeProperty('--glass-fill');
      el.style.background = '';
      el.classList.remove('is-light-card');
      el.classList.remove('has-custom-card-bg');
    }
  });

  // 4. Page Background Color / Gradient + Optional Custom Image (responsive cover, never repeats)
  const bgLayer = document.getElementById('profileBgLayer');
  const dimLayer = document.getElementById('profileBgDimLayer');
  const bgColors = Array.isArray(custom.bgColors) ? custom.bgColors.filter(c => /^#[0-9a-f]{6}$/i.test(c)) : [];
  document.querySelectorAll('.section-head,.section-heading,.universe-head').forEach(el=>setPalette(el,bgColors,custom.bgDir));
  const bgFill = buildColorFill(bgColors, custom.bgDir || '135deg');
  const customImg = safeUrl(custom.bgImageUrl);

  document.body.style.isolation='isolate';
  document.body.style.background=bgFill||'';
  bgLayer.style.filter = '';
  bgLayer.style.opacity = '1';
  dimLayer.style.opacity = '0';

  if (customImg) {
    const bright = Number(custom.bgBrightness ?? 100);
    const dim = Number(custom.bgDim ?? 55);
    const op = Number(custom.bgOpacity ?? 100);
    bgLayer.style.background = bgFill || '';
    bgLayer.style.backgroundImage = 'url('+JSON.stringify(customImg)+')';
    bgLayer.style.backgroundSize = 'cover';
    bgLayer.style.backgroundPosition = 'center center';
    bgLayer.style.backgroundRepeat = 'no-repeat';
    bgLayer.style.filter = `brightness(${bright}%)`;
    bgLayer.style.opacity = String(op / 100);
    dimLayer.style.opacity = String(dim / 100);
  } else if (bgFill) {
    bgLayer.style.backgroundImage = 'none';
    bgLayer.style.background = bgFill;
  } else {
    bgLayer.style.background = '';
    bgLayer.style.backgroundImage = 'none';
  }
}

function syncProfileEffectIntensityUI() {
  const style = draftCustomStyle.profileStyle || 'default';
  const group = document.getElementById('profileEffectIntensityGroup');
  const slider = document.getElementById('profileEffectIntensitySlider');
  const label = document.getElementById('profileEffectIntensityLabel');
  const value = document.getElementById('profileEffectIntensityValue');
  const help = document.getElementById('profileEffectIntensityHelp');
  const enabled = style === 'liquid-glass' || style === 'chrome';
  if (group) group.hidden = !enabled;
  if (!slider) return;
  const intensity = Math.max(0, Math.min(100,
    Number.isFinite(Number(draftCustomStyle.effectIntensity)) ? Number(draftCustomStyle.effectIntensity) : 72));
  slider.value = String(intensity);
  if (value) value.textContent = `${intensity}%`;
  if (label) label.textContent = style === 'chrome' ? 'Chrome reflection strength' : 'Liquid Glass strength';
  if (help) help.textContent = style === 'chrome'
    ? 'Controls the depth and brightness of reflections across the curved surfaces.'
    : 'Adjusts glass transparency, soft refraction, curved highlights and the raised glass rim.';
  updateRangeFill(slider);
}

const profilePreviewBar=document.createElement('div');
profilePreviewBar.className='rt-preview-bar';profilePreviewBar.hidden=true;
profilePreviewBar.innerHTML='<span>Profile preview</span><button type="button" data-expand>↑ Continue editing</button><button type="button" data-save>Save</button><button type="button" data-cancel aria-label="Discard preview">×</button>';
document.body.append(profilePreviewBar);
function expandProfileStyle(){
  profilePreviewBar.hidden=true;
  customizeStyleBackdrop.classList.add('open');
  customizeStyleBackdrop.setAttribute('aria-hidden','false');
  document.body.classList.add('no-scroll');
  document.getElementById('previewProfileStyle').focus();
}
document.getElementById('previewProfileStyle').onclick=()=>{
  applyProfileCustomization(draftCustomStyle);
  customizeStyleBackdrop.classList.remove('open');
  customizeStyleBackdrop.setAttribute('aria-hidden','true');
  document.body.classList.remove('no-scroll');
  profilePreviewBar.hidden=false;
  profilePreviewBar.querySelector('[data-expand]').focus();
};
profilePreviewBar.querySelector('[data-expand]').onclick=expandProfileStyle;
profilePreviewBar.querySelector('[data-save]').onclick=()=>customizeStyleForm.requestSubmit();
profilePreviewBar.querySelector('[data-cancel]').onclick=()=>closeCustomizeStyle(true);

let profileWardrobeToken=0,profileWardrobeBusy=false;
const expandedWardrobeBundles=new Set();
const wardrobeLabels={avatars:'Avatar Decorations',cards:'Profile Card Frames',effects:'Profile Effects',notifications:'Notification Cards',nameplates:'Nameplates',bundles:'Bundles'};
function showProfileWardrobe(open){
 const form=document.getElementById('customizeStyleForm'),panel=document.getElementById('profileWardrobe');
 if(!panel)return;
 form.classList.toggle('rt-wardrobe-open',open);panel.hidden=!open;
 if(open){
  document.querySelectorAll('#styleColorTabs .style-color-tab').forEach(btn=>{const selected=btn.id==='wardrobeTab';btn.classList.toggle('active',selected);btn.setAttribute('aria-selected',String(selected));});
  loadProfileWardrobe();
 }else ++profileWardrobeToken;
}
async function loadProfileWardrobe(){
 const token=++profileWardrobeToken,status=document.getElementById('profileWardrobeStatus'),list=document.getElementById('profileWardrobeItems');
 status.textContent='Loading cosmetics…';list.replaceChildren();
 try{
  const response=await RT.shopWardrobe();if(token!==profileWardrobeToken)return;
  const items=response.items||[];
  status.textContent='';
  if(!items.length){status.textContent='You do not own any cosmetics yet.';return;}
  function row(item,bundle=false,partsList=null){
   const el=document.createElement('div');el.className='rt-wardrobe-item';
   const copy=document.createElement('span');copy.className='rt-wardrobe-copy';const name=document.createElement('strong');name.textContent=item.name;
   const type=document.createElement('small');type.textContent=bundle?'Full bundle':(wardrobeLabels[item.category]||item.category)+(item.equipped?' · Equipped':'');
   copy.append(name,type);
   if(partsList){
    el.classList.add('rt-wardrobe-bundle-head');
    const toggle=document.createElement('button');toggle.type='button';toggle.className='rt-wardrobe-toggle';
    const chevron=document.createElement('span');chevron.className='rt-wardrobe-chevron';chevron.setAttribute('aria-hidden','true');
    toggle.append(copy,chevron);toggle.setAttribute('aria-controls',partsList.id);
    function syncExpanded(){const open=expandedWardrobeBundles.has(item.id);toggle.setAttribute('aria-expanded',String(open));partsList.hidden=!open;}
    function toggleParts(){if(expandedWardrobeBundles.has(item.id))expandedWardrobeBundles.delete(item.id);else expandedWardrobeBundles.add(item.id);syncExpanded();}
    toggle.addEventListener('click',toggleParts);
    el.addEventListener('click',e=>{if(!e.target.closest('button'))toggleParts();});
    syncExpanded();el.append(toggle);
   }else el.append(copy);
   const button=document.createElement('button');button.type='button';button.className='btn '+(item.equipped?'btn-outline':'btn-primary');
   button.textContent=bundle?'Apply full set':item.equipped?'Unequip':'Apply';
   button.addEventListener('click',async()=>{
    if(profileWardrobeBusy)return;
    profileWardrobeBusy=true;list.querySelectorAll('button').forEach(b=>b.disabled=true);status.textContent='Applying cosmetic…';
    try{
     await RT.shopApply(!bundle&&item.equipped?null:item.id,item.category);
     window.dispatchEvent(new Event('rt-avatar-frame-changed'));window.dispatchEvent(new Event('rt-shop-equipped-changed'));
     await loadProfileWardrobe();status.textContent=bundle?'Bundle applied.':item.equipped?'Cosmetic unequipped.':'Cosmetic applied.';
    }catch{status.textContent='Could not apply the cosmetic. Try again.';list.querySelectorAll('button').forEach(b=>b.disabled=false);}
    finally{profileWardrobeBusy=false;}
   });
   el.append(button);return el;
  }
  const grouped=new Set();
  for(const bundle of items.filter(i=>i.category==='bundles')){
   const group=document.createElement('section');group.className='rt-wardrobe-group rt-wardrobe-bundle';
   const parts=items.filter(i=>i.bundle_id===bundle.id&&i.category!=='bundles');
   const partsList=document.createElement('div');partsList.className='rt-wardrobe-parts';partsList.id='rt-wardrobe-parts-'+bundle.id;
   for(const p of parts){partsList.append(row(p));grouped.add(p.id);}
   group.append(row(bundle,true,parts.length?partsList:null));if(parts.length)group.append(partsList);
   list.append(group);
  }
  const single=items.filter(i=>i.category!=='bundles'&&!grouped.has(i.id));
  if(single.length){const group=document.createElement('section');group.className='rt-wardrobe-group';const title=document.createElement('h5');title.textContent='Individual cosmetics';group.append(title);for(const item of single)group.append(row(item));list.append(group);}
 }catch{if(token===profileWardrobeToken)status.textContent='Could not load cosmetics. Try again.';}
}

function openCustomizeStyle() {
  if (!currentProfile?.isOwner) return;
  if(!profilePreviewBar.hidden){expandProfileStyle();return}
  draftCustomStyle = JSON.parse(JSON.stringify(currentProfile.customization || {}));
  expandedWardrobeBundles.clear();
  showProfileWardrobe(false);
  activeColorTab = 'card';
  activeStopIdx = 0;

  const styleSel = document.getElementById('profileStylePreset');
  if (styleSel) {
    styleSel.value = draftCustomStyle.profileStyle || 'default';
    if (window.RosethornCustomSelect) window.RosethornCustomSelect.sync(styleSel);
  }

  bgInputSequence++;bgPending=null;bgValidationError='';bgStatus('');
  document.getElementById('customBgUrlInput').value = /^https:\/\//i.test(draftCustomStyle.bgImageUrl||'')?draftCustomStyle.bgImageUrl:'';
  const br = draftCustomStyle.bgBrightness ?? 100;
  const dm = draftCustomStyle.bgDim ?? 55;
  const op = draftCustomStyle.bgOpacity ?? 100;
  document.getElementById('bgBrightSlider').value = br;
  document.getElementById('bgBrightVal').textContent = `${br}%`;
  document.getElementById('bgDimSlider').value = dm;
  document.getElementById('bgDimVal').textContent = `${dm}%`;
  document.getElementById('bgOpacitySlider').value = op;
  document.getElementById('bgOpacityVal').textContent = `${op}%`;

  syncStopsUI();
  syncProfileEffectIntensityUI();
  syncAllRangeFills();
  customizeStyleBackdrop.classList.add('open');
  customizeStyleBackdrop.setAttribute('aria-hidden', 'false');
  document.body.classList.add('no-scroll');
}

function closeCustomizeStyle(revert = false) {
  if(revert){bgInputSequence++;bgPending=null;bgValidationError='';}
  profilePreviewBar.hidden=true;
  if (revert) applyProfileCustomization(currentProfile?.customization || {});
  customizeStyleBackdrop.classList.remove('open');
  customizeStyleBackdrop.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('no-scroll');
}

document.getElementById('customizeStyleButton').addEventListener('click', openCustomizeStyle);
document.getElementById('closeCustomizeStyle').addEventListener('click', () => closeCustomizeStyle(true));
document.getElementById('cancelCustomizeStyle').addEventListener('click', () => closeCustomizeStyle(true));
customizeStyleBackdrop.addEventListener('click', e => { if (e.target === customizeStyleBackdrop) closeCustomizeStyle(true); });

document.getElementById('profileStylePreset').addEventListener('change', e => {
  draftCustomStyle.profileStyle = e.target.value;
  syncProfileEffectIntensityUI();
  applyProfileCustomization(draftCustomStyle);
});
document.getElementById('profileEffectIntensitySlider').addEventListener('input', e => {
  draftCustomStyle.effectIntensity = Number(e.target.value);
  document.getElementById('profileEffectIntensityValue').textContent = `${e.target.value}%`;
  updateRangeFill(e.target);
  applyProfileCustomization(draftCustomStyle);
});
let bgInputSequence=0,bgPending=null,bgValidationError='';
function bgStatus(text){const status=document.getElementById('customBgStatus');if(status)status.textContent=text;}
function validateBackground(src){
 return new Promise((resolve,reject)=>{
  const img=new Image();img.referrerPolicy='no-referrer';
  const timer=setTimeout(()=>{img.onload=img.onerror=null;reject(Error('Image did not load. Use a direct image link or upload the file.'));},15000);
  img.onload=()=>{clearTimeout(timer);img.naturalWidth?resolve():reject(Error('Invalid image.'));};
  img.onerror=()=>{clearTimeout(timer);reject(Error('Image did not load. Use a direct HTTPS image link or upload the file.'));};
  img.src=src;
 });
}
document.getElementById('customBgUrlInput').addEventListener('input', e => {
  const raw=e.target.value.trim(),seq=++bgInputSequence;
  bgValidationError='';bgPending=null;
  if(!raw){draftCustomStyle.bgImageUrl='';bgStatus('');syncBgImageControlsUI();applyProfileCustomization(draftCustomStyle);return;}
  let url;
  try{url=new URL(raw);if(url.protocol!=='https:'||url.username||url.password)throw Error();}
  catch{bgValidationError='Enter a direct HTTPS image URL.';bgStatus(bgValidationError);return;}
  bgStatus('Loading image…');
  const current=draftCustomStyle;
  bgPending=new Promise(resolve=>setTimeout(resolve,300)).then(()=>seq===bgInputSequence?validateBackground(url.href):null).then(()=>{
   if(seq!==bgInputSequence||draftCustomStyle!==current)return;
   current.bgImageUrl=url.href;bgStatus('Image loaded. Save style to apply.');syncBgImageControlsUI();applyProfileCustomization(current);
  }).catch(error=>{if(seq===bgInputSequence){bgValidationError=error.message;bgStatus(bgValidationError);}}).finally(()=>{if(seq===bgInputSequence)bgPending=null;});
});
document.getElementById('customBgFileInput').addEventListener('change', async e => {
  const file = e.target.files?.[0];
  if(!file)return;
  if ((!file.type.startsWith('image/')&&!/\.(png|jpe?g|webp|gif|avif|heic)$/i.test(file.name)) || file.size > 5 * 1024 * 1024) {
    showToast('Choose an image under 5 MB.'); return;
  }
  const seq=++bgInputSequence,current=draftCustomStyle;bgValidationError='';bgStatus('Preparing image…');
  bgPending=(async()=>{try{const src=await RT.prepareImage(file,1600);await validateBackground(src);if(seq!==bgInputSequence||draftCustomStyle!==current)return;current.bgImageUrl=src;document.getElementById('customBgUrlInput').value='';bgStatus('Image loaded. Save style to upload.');syncBgImageControlsUI();applyProfileCustomization(current);}catch(error){if(seq===bgInputSequence){bgValidationError='Choose a valid image up to 5 MB.';bgStatus(bgValidationError);}}finally{if(seq===bgInputSequence)bgPending=null;}})();
  e.target.value='';
  await bgPending;
  syncBgImageControlsUI();
  applyProfileCustomization(draftCustomStyle);
});
document.getElementById('clearBgImageBtn').addEventListener('click', () => {
  bgInputSequence++;bgPending=null;bgValidationError='';bgStatus('');
  draftCustomStyle.bgImageUrl = '';
  document.getElementById('customBgUrlInput').value = '';
  document.getElementById('customBgFileInput').value = '';
  syncBgImageControlsUI();
  applyProfileCustomization(draftCustomStyle);
});
document.getElementById('bgBrightSlider').addEventListener('input', e => {
  draftCustomStyle.bgBrightness = Number(e.target.value);
  document.getElementById('bgBrightVal').textContent = `${e.target.value}%`;
  updateRangeFill(e.target);
  applyProfileCustomization(draftCustomStyle);
});
document.getElementById('bgDimSlider').addEventListener('input', e => {
  draftCustomStyle.bgDim = Number(e.target.value);
  document.getElementById('bgDimVal').textContent = `${e.target.value}%`;
  updateRangeFill(e.target);
  applyProfileCustomization(draftCustomStyle);
});
document.getElementById('bgOpacitySlider').addEventListener('input', e => {
  draftCustomStyle.bgOpacity = Number(e.target.value);
  document.getElementById('bgOpacityVal').textContent = `${e.target.value}%`;
  updateRangeFill(e.target);
  applyProfileCustomization(draftCustomStyle);
});
document.getElementById('resetStyleButton').addEventListener('click', () => {
  bgInputSequence++;bgPending=null;bgValidationError='';bgStatus('');
  draftCustomStyle = {
    profileStyle: 'default',
    cardColors: [], gradientDir: '135deg',
    buttonColors: [], buttonDir: '135deg', buttonColor: '',
    bgColors: [], bgDir: '135deg', bgImageUrl: '',
    bgBrightness: 100, bgDim: 55, bgOpacity: 100,
    effectIntensity: 72
  };
  const styleSel = document.getElementById('profileStylePreset');
  if (styleSel) {
    styleSel.value = 'default';
    if (window.RosethornCustomSelect) window.RosethornCustomSelect.sync(styleSel);
  }
  document.getElementById('customBgUrlInput').value = '';
  activeStopIdx = 0;
  syncStopsUI();
  syncProfileEffectIntensityUI();
  syncAllRangeFills();
  applyProfileCustomization(draftCustomStyle);
  showToast('Defaults restored — click Save style to apply.');
});

customizeStyleForm.addEventListener('submit', async e => {
  e.preventDefault();
  if (!currentProfile?.isOwner) return;
  const btn = document.getElementById('saveStyleButton');
  const previewSave=profilePreviewBar.querySelector('[data-save]');
  previewSave.disabled=true;previewSave.textContent='Saving…';
  btn.disabled = true; btn.textContent = 'Saving…';
  try {
    if(bgPending)await bgPending;
    if(bgValidationError)throw Error(bgValidationError);
    const cleanCustom = JSON.parse(JSON.stringify(draftCustomStyle));
    delete cleanCustom.effect;
    const res = await fetch('/api/profile/me', {
      method:'PATCH',credentials:'include',headers:{'Content-Type':'application/json'},
      body: JSON.stringify({customization:cleanCustom})
    });
    if(!res.ok)throw Error('Style save failed');
    const saved=await res.json();
    currentProfile.customization=saved.customization;
    applyProfileCustomization(saved.customization);
    showToast('Profile style saved.');
    closeCustomizeStyle(false);
  } catch (err) {
    console.error(err);
    showToast(bgValidationError||'Could not save profile style. Check the image or try again.');
  } finally {
    btn.disabled = false; btn.textContent = 'Save style';
    previewSave.disabled=false;previewSave.textContent='Save';
  }
});

function closeEditProfile() {
  editBackdrop.classList.remove('open');
  editBackdrop.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('no-scroll');
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });
}

async function saveProfileChanges(event) {
  event.preventDefault();
  if (!currentProfile?.isOwner) return;
  const button = document.getElementById('saveProfileButton');
  if(button.disabled)return;
  const chosenStatus = editForm.elements.accountStatus.value.trim().toLowerCase();
  const patch = {
    ...(editForm.elements.username.value.trim()!==currentProfile.username?{username:editForm.elements.username.value.trim()}:{}),
    displayName: editForm.elements.displayName.value.trim(),
    ...(!currentProfile.statusLocked && currentProfile.accountStatus !== 'moderation' && ['user','creator'].includes(chosenStatus) ? {accountStatus:chosenStatus} : {}),
    bio: editForm.elements.bio.value.trim()
  };
  button.disabled = true; button.textContent = 'Saving…';
  try {
    if(selectedAvatarDataUrl!==null)patch.avatarUrl=selectedAvatarDataUrl;
    const previewUpdate = { ...currentProfile, ...patch };
    if (currentProfile.isDemo) {
      currentProfile = previewUpdate;
      persistDemoProfile();
      renderProfile(previewUpdate);
      showToast('Profile preview updated. Connect the API to save it to your account.');
    } else {
      const formData = new FormData();
      Object.entries(patch).forEach(([key, value]) => formData.append(key, value));

      const response = await fetch('/api/profile/me', { method: 'PATCH', credentials: 'include', headers: { 'Accept': 'application/json' }, body: formData });
      if(response.status===429){RT.handleField(editForm.elements.username,document.getElementById('handleHelp'));showToast('Username changes are limited to once every 7 days.');return;}
      if(response.status===409){showToast('That username is taken. Please choose another.');return;}
      if (!response.ok) throw new Error(`Profile update failed: ${response.status}`);
      const updated = await response.json();
      if(requestedUser && updated.username!==currentProfile.username){
        history.replaceState(null,'','profile.html?user='+encodeURIComponent(updated.username));
      }
      renderProfile({...currentProfile,...updated});
      window.dispatchEvent(new CustomEvent('rt-avatar-changed',{detail:updated}));
      showToast('Your profile has been updated.');
    }
    closeEditProfile();
  } catch (error) {
    console.error(error);
    showToast('Could not save your profile. Check the Rosethorn API connection.');
  } finally {
    button.disabled = false; button.textContent = 'Save changes';
  }
}

let activeCommentInput = null;
let activeCommentForm = null;
let gifSearchTimer = null;
const commentEmojiPicker = document.getElementById('commentEmojiPicker');
const commentEmojiElement = document.getElementById('commentEmojiWebComponent');
const emojiExpressionPanel = document.getElementById('emojiExpressionPanel');
const gifExpressionPanel = document.getElementById('gifExpressionPanel');
let emojiPickerLoadPromise = null;
let commentEmojiClickBound = false;
function refreshGifs(){if(!commentEmojiPicker.hidden&&!gifExpressionPanel.hidden)renderUserGifLibrary();}
async function rememberGif(src){
  try{
    await RT.saveGif(src);
    showToast('GIF saved');
  }catch(err){
    showToast(err.status===409?'Already saved':'Could not save this GIF');
  }
  await refreshGifs();
}
document.addEventListener('click',async e=>{
  const btn=e.target.closest('[data-gif-action]');
  if(!btn)return;
  btn.disabled=true;
  try{
    if(btn.dataset.gifAction==='save')await rememberGif(btn.closest('.gif-actions').previousElementSibling.src);
    else if(await RT.ask('Report GIF?','Moderators will review this GIF and its comment.','Report')){
      await RT.reportGif(btn.dataset.id);
      showToast('Report sent');
    }
  }catch{showToast('Report not sent. Check whether you already reported this GIF.')}
  finally{btn.disabled=false}
});
function bindCommentEmojiClick() {
  if (commentEmojiClickBound) return;
  commentEmojiElement.addEventListener('emoji-click', event => {
    const emoji = event.detail?.unicode || event.detail?.emoji?.unicode;
    if (emoji) insertCommentEmoji(emoji);
  });
  commentEmojiClickBound = true;
}

async function ensureCommentEmojiPickerLoaded() {
  if (customElements.get('emoji-picker')) {
    bindCommentEmojiClick();
    return true;
  }
  if (!emojiPickerLoadPromise) {
    emojiPickerLoadPromise = import('https://cdn.jsdelivr.net/npm/emoji-picker-element@1.30.0/index.js')
      .then(() => { bindCommentEmojiClick(); return true; })
      .catch(error => {
        console.error('Could not load the Unicode emoji picker:', error);
        emojiPickerLoadPromise = null;
        return false;
      });
  }
  return emojiPickerLoadPromise;
}

function setExpressionTab(tab) {
  const isEmoji = tab === 'emoji';
  document.querySelectorAll('[data-expression-tab]').forEach(button => {
    const selected = button.dataset.expressionTab === tab;
    button.setAttribute('aria-selected', String(selected));
  });
  emojiExpressionPanel.hidden = !isEmoji;
  gifExpressionPanel.hidden = isEmoji;
  if (!isEmoji) {
    refreshGifs();
  }
}

async function openCommentEmoji(button) {
  const form = button.closest('form');
  const input = form?.elements.comment;
  if (!form || !input) return;
  if (!commentEmojiPicker.hidden && activeCommentForm === form) {
    closeCommentEmoji();
    return;
  }
  document.querySelectorAll('[data-open-comment-emoji]').forEach(item => item.setAttribute('aria-expanded', 'false'));
  activeCommentInput = input;
  activeCommentForm = form;
  const rect = button.getBoundingClientRect();
  const pickerWidth = Math.min(310, window.innerWidth - 16);
  const pickerHeight = Math.min(350, window.innerHeight * .78);
  commentEmojiPicker.style.width=pickerWidth+'px';commentEmojiPicker.style.height=pickerHeight+'px';
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - pickerWidth - 8));
  const top = rect.bottom + pickerHeight + 12 > window.innerHeight
    ? Math.max(8, rect.top - pickerHeight - 8)
    : Math.min(window.innerHeight - pickerHeight - 8, rect.bottom + 8);
  commentEmojiPicker.style.left = `${left}px`;
  commentEmojiPicker.style.top = `${top}px`;
  commentEmojiPicker.hidden = false;
  button.setAttribute('aria-expanded', 'true');
  setExpressionTab('gif');
}

function closeCommentEmoji() {
  commentEmojiPicker.hidden = true;
  document.querySelectorAll('[data-open-comment-emoji]').forEach(item => item.setAttribute('aria-expanded', 'false'));
  activeCommentInput = null;
  activeCommentForm = null;
}

function insertCommentEmoji(emoji) {
  if (!activeCommentInput) return;
  const input = activeCommentInput;
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  input.setRangeText(emoji, start, end, 'end');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.focus();
}

function renderUserGifLibrary(){const results=document.getElementById('gifResults');results.style.display='block';const form=activeCommentForm,input=activeCommentInput;RTGifGallery.mount(results,src=>selectCommentGif(src,false,form,input));}

function selectCommentGif(url, shouldSave = true, form=activeCommentForm, refocus=activeCommentInput) {
  if (!form?.isConnected) return;
  const cleanUrl = safeUrl(url);
  if (!cleanUrl) { showToast('This GIF link is not valid.'); return; }
  if(shouldSave)rememberGif(cleanUrl);
  const hiddenInput = form.elements.gifUrl;
  hiddenInput.value = cleanUrl;
  const preview = form.nextElementSibling;
  if (preview?.matches('[data-comment-gif-preview]')) {
    preview.innerHTML = `<img src="${escapeHTML(cleanUrl)}" alt="Selected GIF" /><button class="comment-gif-remove" type="button" data-remove-comment-gif aria-label="Remove GIF">×</button>`;
    preview.hidden = false;
    preview.querySelector('[data-remove-comment-gif]').addEventListener('click', () => {
      hiddenInput.value = '';
      preview.hidden = true;
      preview.innerHTML = '';
    });
  }
  closeCommentEmoji();
  refocus?.focus();
}

document.querySelectorAll('[data-expression-tab]').forEach(button => button.addEventListener('click', async () => {
  const tab = button.dataset.expressionTab;
  setExpressionTab(tab);
  if (tab === 'emoji') {
    const loaded = await ensureCommentEmojiPickerLoaded();
    if (!loaded) showToast('Emoji catalogue could not load. Check your internet connection.');
  }
}));
document.getElementById('closeCommentEmoji').addEventListener('click', closeCommentEmoji);


document.addEventListener('paste',event=>{
  const form=event.target.closest?.('form');
  if(!form?.elements?.gifUrl)return;
  const f=window.RTEditorMedia?.clipboardImage(event)||event.clipboardData?.files[0];
  if(f&&(f.type==='image/gif'||/\.gif$/i.test(f.name||''))){event.preventDefault();showToast('Choose GIFs from the approved gallery.');const button=form.querySelector('[data-open-comment-emoji]');if(button&&commentEmojiPicker.hidden)openCommentEmoji(button);}
});
document.addEventListener('pointerdown', event => {
  if (!commentEmojiPicker.hidden && !event.target.closest('#commentEmojiPicker,.rt-editor-media-dialog') && !event.target.closest('[data-open-comment-emoji]')) closeCommentEmoji();
});
window.addEventListener('resize', () => { if (!commentEmojiPicker.hidden && activeCommentInput) closeCommentEmoji(); });

document.getElementById('editProfileButton').addEventListener('click', openEditProfile);
document.getElementById('closeEditProfile').addEventListener('click', closeEditProfile);
document.getElementById('cancelEditProfile').addEventListener('click', closeEditProfile);
editBackdrop.addEventListener('click', event => { if (event.target === editBackdrop) closeEditProfile(); });

document.getElementById('closeDeletePost').addEventListener('click', closeDeletePostModal);
document.getElementById('cancelDeletePost').addEventListener('click', closeDeletePostModal);
document.getElementById('confirmDeletePost').addEventListener('click', confirmDeletePost);
deletePostBackdrop.addEventListener('click', event => { if (event.target === deletePostBackdrop) closeDeletePostModal(); });

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (editBackdrop.classList.contains('open')) closeEditProfile();
    if (deletePostBackdrop.classList.contains('open')) closeDeletePostModal();
    if (badgesBackdrop.classList.contains('open')) closeBadgesShowcase();
    if (reportProfileBackdrop.classList.contains('open')) closeReportModal();
    if (confirmModActionBackdrop.classList.contains('open')) closeConfirmModAction();
    if (document.getElementById('profileFilterBackdrop')?.classList.contains('open')) closeProfileFilterModal();
    closeMoreDropdown();
    if (!commentEmojiPicker.hidden) closeCommentEmoji();
  }
});

editForm.addEventListener('submit', saveProfileChanges);
const removeProfileAvatar=document.getElementById('removeProfileAvatar');
removeProfileAvatar.addEventListener('click',()=>{
  avatarRevision++;
  document.getElementById('editAvatarFile').value='';
  selectedAvatarDataUrl='';
  setEditAvatarPreview('');
  document.getElementById('saveProfileButton').disabled=false;
});
document.getElementById('editAvatarFile').addEventListener('change',async event=>{
  const file=event.target.files[0];
  if(!file)return;
  const revision=++avatarRevision;
  const save=document.getElementById('saveProfileButton');
  save.disabled=true;
  try{
    const src=await RT.prepareImage(file);
    if(revision!==avatarRevision)return;
    selectedAvatarDataUrl=src;setEditAvatarPreview(src);
  }catch{
    if(revision===avatarRevision)showToast('Choose a browser-supported image up to 5 MB.');
  }finally{
    if(revision===avatarRevision){save.disabled=false;event.target.value='';}
  }
});

document.getElementById('shareButton').addEventListener('click', async () => {
  const temp = document.createElement('textarea');
  temp.value = currentProfile?.username ? Routes.url('profile',currentProfile.id,currentProfile.username) : location.href;
  temp.style.position = 'fixed'; temp.style.opacity = '0';
  document.body.appendChild(temp); temp.select();
  try { document.execCommand('copy'); showToast('Profile link copied.'); }
  catch { showToast('Copy this page URL to share the profile.'); }
  document.body.removeChild(temp);
});
const moreMenuWrap = document.getElementById('moreMenuWrap');
const moreButtonEl = document.getElementById('moreButton');
const moreDropdownEl = document.getElementById('moreDropdown');
const reportProfileBackdrop = document.getElementById('reportProfileBackdrop');
const reportOtherInput = document.getElementById('reportOtherInput');
const confirmModActionBackdrop = document.getElementById('confirmModActionBackdrop');
let pendingModAction = null;

function closeMoreDropdown() {
  moreDropdownEl.classList.remove('open');
  moreButtonEl.setAttribute('aria-expanded', 'false');
}

function openReportModal() {
  closeMoreDropdown();
  document.querySelectorAll('input[name="profileReportReason"]').forEach(r => { r.checked = false; });
  reportOtherInput.value = '';
  reportOtherInput.style.display = 'none';
  reportProfileBackdrop.classList.add('open');
  reportProfileBackdrop.setAttribute('aria-hidden', 'false');
  document.body.classList.add('no-scroll');
}

function closeReportModal() {
  reportProfileBackdrop.classList.remove('open');
  reportProfileBackdrop.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('no-scroll');
}

function openConfirmModAction(action) {
  pendingModAction = action;
  const titleEl = document.getElementById('confirmModActionTitle');
  const textEl = document.getElementById('confirmModActionText');
  const submitEl = document.getElementById('submitConfirmModAction');
  if (action.type === 'report') {
    titleEl.textContent = 'Confirm report?';
    textEl.textContent = `Send report against ${action.targetHandle} for "${action.reason}"?${action.details ? ' Your custom note will be included and sent to moderation.' : ' This report will be forwarded to moderation.'}`;
    submitEl.textContent = 'Send Report';
  } else {
    titleEl.textContent = 'Block user?';
    textEl.textContent = `Are you sure you want to block ${action.targetHandle}? You will no longer see their profile, characters, or posts.`;
    submitEl.textContent = 'Yes, Block User';
  }
  confirmModActionBackdrop.classList.add('open');
  confirmModActionBackdrop.setAttribute('aria-hidden', 'false');
  document.body.classList.add('no-scroll');
}

function closeConfirmModAction() {
  pendingModAction = null;
  confirmModActionBackdrop.classList.remove('open');
  confirmModActionBackdrop.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('no-scroll');
}

moreButtonEl.addEventListener('click', event => {
  event.stopPropagation();
  const willOpen = !moreDropdownEl.classList.contains('open');
  moreDropdownEl.classList.toggle('open', willOpen);
  moreButtonEl.setAttribute('aria-expanded', String(willOpen));
});

document.addEventListener('click', event => {
  if (!moreMenuWrap.contains(event.target)) closeMoreDropdown();
});

document.querySelectorAll('input[name="profileReportReason"]').forEach(radio => {
  radio.addEventListener('change', () => {
    const isOther = radio.value === 'Other' && radio.checked;
    reportOtherInput.style.display = isOther ? 'block' : 'none';
    if (isOther) reportOtherInput.focus();
  });
});

document.getElementById('openReportProfileBtn').addEventListener('click', openReportModal);
document.getElementById('closeReportProfile').addEventListener('click', closeReportModal);
document.getElementById('cancelReportProfile').addEventListener('click', closeReportModal);
reportProfileBackdrop.addEventListener('click', event => { if (event.target === reportProfileBackdrop) closeReportModal(); });

document.getElementById('continueReportProfile').addEventListener('click', () => {
  const selected = document.querySelector('input[name="profileReportReason"]:checked');
  if (!selected) { showToast('Please choose a reason for reporting.'); return; }
  const details = selected.value === 'Other' ? reportOtherInput.value.trim() : '';
  if (selected.value === 'Other' && !details) {
    showToast('Please write the reason for your report.');
    reportOtherInput.focus();
    return;
  }
  const targetHandle = document.getElementById('profileHandle')?.textContent?.trim() || '@username';
  closeReportModal();
  openConfirmModAction({
    type: 'report',
    targetHandle,
    reason: selected.value,
    details
  });
});

document.getElementById('openBlockProfileBtn').addEventListener('click', () => {
  closeMoreDropdown();
  const targetHandle = document.getElementById('profileHandle')?.textContent?.trim() || '@username';
  openConfirmModAction({ type: 'block', targetHandle });
});

document.getElementById('closeConfirmModAction').addEventListener('click', closeConfirmModAction);
document.getElementById('cancelConfirmModAction').addEventListener('click', closeConfirmModAction);
confirmModActionBackdrop.addEventListener('click', event => { if (event.target === confirmModActionBackdrop) closeConfirmModAction(); });

document.getElementById('submitConfirmModAction').addEventListener('click', async () => {
  if (!pendingModAction) return;
  const action = pendingModAction;
  closeConfirmModAction();

  if (action.type === 'report') {
    const reportPayload = {
      targetHandle: action.targetHandle,
      targetUsername: action.targetHandle.replace(/^@/, ''),
      targetUrl: location.href,
      reason: action.reason,
      details: action.details,
      createdAt: new Date().toISOString()
    };
    try {
      const endpoint = API.endpoints.reports ? API.endpoints.reports() : '/api/reports';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: API.headers || { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(reportPayload)
      });
      if (!res.ok) throw new Error(`Report HTTP ${res.status}`);
      showToast('Report submitted and queued for moderation email.');
    } catch (_) {
      showToast('Report not sent. Sign in, check the target and try again later.');
    }
  } else if (action.type === 'block') {
    const username = action.targetHandle.replace(/^@/, '');
    try {
      const endpoint = API.endpoints.blockUser ? API.endpoints.blockUser(username) : `/api/users/${encodeURIComponent(username)}/block`;
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: API.headers || { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ username })
      });
      if (!res.ok) throw new Error(`Block HTTP ${res.status}`);
    } catch (_) {showToast('Could not block creator. Try again.');return;}
    showToast(`${action.targetHandle} has been blocked.`);
  }
});
document.getElementById('followButton').addEventListener('click', async event => {
  if (!currentProfile?.username || currentProfile.isOwner) return;
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await window.RosethornFollowing.set(currentProfile.username, !currentProfile.viewer?.isFollowing);
    const wasFollowing=currentProfile.viewer.isFollowing;
    currentProfile.viewer.isFollowing=!wasFollowing;
    currentProfile.viewer.canInteract=!wasFollowing;
    currentProfile.stats.followers=Math.max(0,Number(currentProfile.stats.followers||0)+(wasFollowing?-1:1));
    renderProfile(currentProfile);
  } catch (error) {
    if (error.status === 401) location.href = 'index.html?auth=login';
    else showToast('Could not update your subscription.');
  } finally {
    button.disabled = false;
  }
});

document.querySelectorAll('[data-toast]').forEach(el => el.addEventListener('click', event => { event.preventDefault(); showToast(el.dataset.toast); }));
document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(item => { item.classList.remove('active'); item.setAttribute('aria-selected', 'false'); });
  document.querySelectorAll('.panel-view').forEach(panel => panel.classList.remove('active'));
  tab.classList.add('active'); tab.setAttribute('aria-selected', 'true');
  document.getElementById(tab.dataset.tab).classList.add('active');
  if(!(tab.dataset.tab==='postsPanel'&&location.hash.startsWith('#post-'))){
    const u=new URL(location.href);
    u.hash=tab.dataset.tab==='charactersPanel'?'':tab.dataset.tab;
    history.replaceState(history.state,'',u);
  }
  loadActiveSection();
}));

document.querySelectorAll('[data-format]').forEach(button => button.addEventListener('mousedown', event => event.preventDefault()));
document.querySelectorAll('[data-format]').forEach(button => button.addEventListener('click', () => execFormat(button.dataset.format)));
editor.addEventListener('keyup', saveEditorSelection);
editor.addEventListener('mouseup', saveEditorSelection);
editor.addEventListener('input', () => { saveEditorSelection(); updatePublishState(); });
document.addEventListener('selectionchange', saveEditorSelection);
function fontPicker(){
  return '<select translate="no" class="post-font" aria-label="Text font"><option value="">Font</option>'+postFonts.map(name=>'<option value="'+name+'">'+name+'</option>').join('')+'</select>';
}
const postTextColor = document.getElementById('postTextColor');
postTextColor.closest('label').insertAdjacentHTML('beforebegin',fontPicker());
document.addEventListener('pointerdown',e=>{
  if(!e.target.matches('.post-font')&&!e.target.closest('.rt-csel:has(.post-font)'))return;
  const field=e.target.closest('[data-inline-editor]')?.querySelector('.inline-rich-editor');
  if(field)saveInlineSelection(field);else saveEditorSelection();
});
document.addEventListener('change',e=>{
  if(!e.target.matches('.post-font')||!postFonts.includes(e.target.value))return;
  const field=e.target.closest('[data-inline-editor]')?.querySelector('.inline-rich-editor');
  if(field)restoreInlineSelection(field);else restoreEditorSelection();
  if(!(field||editor).contains(getSelection()?.anchorNode))return;
  document.execCommand('styleWithCSS',false,true);
  document.execCommand('fontName',false,'"'+e.target.value+'"');
  (field||editor).dispatchEvent(new Event('input',{bubbles:true}));
  if(field)saveInlineSelection(field);else saveEditorSelection();
  window.RosethornCustomSelect?.sync(e.target);
});
postTextColor.addEventListener('pointerdown', saveEditorSelection);
postTextColor.addEventListener('mousedown', saveEditorSelection);
postTextColor.addEventListener('change', event => applyPostTextColor(event.target.value));
fileInput.addEventListener('change', () => addFiles(fileInput.files));
attachmentTray.addEventListener('click', event => {
  const button = event.target.closest('[data-remove-file]');
  if (!button) return;
  const id = button.dataset.removeFile;
  const item = pendingFiles.find(file => file.id === id);
  if (item) URL.revokeObjectURL(item.url);
  pendingFiles = pendingFiles.filter(file => file.id !== id);
  renderPendingAttachments(); updatePublishState();
});
editor.addEventListener('dragover', event => { event.preventDefault(); editor.classList.add('drag-over'); });
editor.addEventListener('dragleave', () => editor.classList.remove('drag-over'));
editor.addEventListener('drop', event => {
  event.preventDefault(); editor.classList.remove('drag-over');
  if (event.dataTransfer?.files?.length) addFiles([...event.dataTransfer.files].filter(f=>f.type.startsWith('video/')));
});
document.getElementById('publishPost').addEventListener('click', publishPost);

const postsFeed = document.getElementById('postsFeed');
postsFeed.addEventListener('mousedown', event => {
  if (event.target.closest('[data-inline-format]')) event.preventDefault();
  const colorInput = event.target.closest('[data-inline-color]');
  if (colorInput) saveInlineSelection(colorInput.closest('[data-inline-editor]').querySelector('.inline-rich-editor'));
});
postsFeed.addEventListener('keydown', event => {
  if (event.key === 'Enter' && event.target.matches('[data-inline-custom-input]')) {
    event.preventDefault();
    const postCard = event.target.closest('[data-post-id]');
    addInlineCustomPostTag(postCard, event.target.value);
    event.target.value = '';
  }
});
postsFeed.addEventListener('keyup', event => { const field = event.target.closest('.inline-rich-editor'); if (field) saveInlineSelection(field); });
postsFeed.addEventListener('mouseup', event => { const field = event.target.closest('.inline-rich-editor'); if (field) saveInlineSelection(field); });
postsFeed.addEventListener('input', event => { const field = event.target.closest('.inline-rich-editor'); if (field) saveInlineSelection(field); });
postsFeed.addEventListener('change', event => {
  const colorInput = event.target.closest('[data-inline-color]');
  if (colorInput) applyInlineTextColor(colorInput.closest('[data-inline-editor]').querySelector('.inline-rich-editor'), colorInput.value);
});
document.addEventListener('click', e => {
  if (!e.target.closest('.pc-react-wrap')) {
    document.querySelectorAll('.pc-react-popup.open').forEach(p => p.classList.remove('open'));
  }
});

postsFeed.addEventListener('click', async event => {
  const pin = event.target.closest('[data-pc-pin],[data-post-action="pin"]');
  if (pin && currentProfile?.isOwner) {
    const card = pin.closest('[data-post-id]');
    const post = currentProfile.posts.find(p => String(p.id) === card.dataset.postId);
    pin.disabled = true;
    try {
      if (pin.dataset.pcPin) {
        const comment = post.comments.find(c => String(c.id) === pin.dataset.pcPin);
        await RT.pinPostComment(comment.id, !comment.pinned);
        comment.pinned = !comment.pinned;
        post.comments.sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned));
        rerenderPostCommentsList(card, post);
      } else {
        const saved = await RT.pinPost(post.id, !post.isPinned);
        post.isPinned = saved.is_pinned;
        // A pin only changes the label and order. Keep the existing card styles and drafts.
        const node = document.getElementById('post-' + post.id);
        if (!node) return;
        node.querySelector('[data-pinned-label]').textContent = post.isPinned ? ' · 📌 Pinned' : '';
        node.querySelector('[data-post-action="pin"]').textContent = post.isPinned ? 'Unpin' : 'Pin';
        const ordered = sortedProfilePosts(currentProfile.posts);
        const next = ordered[ordered.indexOf(post) + 1];
        const anchor = next ? document.getElementById('post-' + next.id) : null;
        if (node.nextElementSibling !== anchor) postsFeed.insertBefore(node, anchor);
      }
    } catch { showToast('Could not update pin. Please retry.'); }
    finally { pin.disabled = false; }
    return;
  }
  const threadToggle=event.target.closest('[data-pc-thread-toggle]');
  if(threadToggle){
    const id=threadToggle.dataset.pcThreadToggle,thread=document.getElementById('pc-thread-'+id);
    if(!thread)return;
    const open=thread.hidden;thread.hidden=!open;
    if(open)expandedProfileReplyThreads.add(id);else expandedProfileReplyThreads.delete(id);
    threadToggle.setAttribute('aria-expanded',String(open));
    const count=thread.querySelectorAll('.pc-reply-item').length;threadToggle.textContent=(open?'Hide ':'Show ')+count+(count===1?' reply':' replies');
    return;
  }
  // 1. Reaction popup trigger
  const reactTrigger = event.target.closest('[data-pc-react-trigger]');
  if (reactTrigger) {
    event.stopPropagation();
    const popup = reactTrigger.nextElementSibling;
    if (popup?.classList.contains('pc-react-popup')) {
      const willOpen = !popup.classList.contains('open');
      document.querySelectorAll('.pc-react-popup.open').forEach(p => p.classList.remove('open'));
      if (willOpen) popup.classList.add('open');
    }
    return;
  }

  // 2. Pick reaction or toggle reaction pill
  const reactAction = event.target.closest('[data-pc-pick-react], [data-pc-react-pill]');
  if (reactAction) {
    event.stopPropagation();
    const postCard = reactAction.closest('[data-post-id]');
    const post = (currentProfile?.posts || []).find(p => String(p.id) === String(postCard?.dataset.postId));
    if (!post) return;
    const cid = reactAction.dataset.pcCid;
    const rid = reactAction.dataset.pcRid;
    const kind = reactAction.dataset.pcKind;
    const emoji = reactAction.dataset.pcPickReact || reactAction.dataset.pcReactPill;
    const comment = (post.comments || []).find(c => String(c.id) === String(cid));
    if (!comment) return;
    const targetObj = kind === 'reply'
      ? (comment.replies || []).find(r => String(r.id) === String(rid))
      : comment;
    if (!targetObj) return;
    document.querySelectorAll('.pc-react-popup.open').forEach(p => p.classList.remove('open'));
    const previous=structuredClone(targetObj.reactions||{});
    if (togglePostCommentReaction(targetObj, emoji)) {
      if(!currentProfile.isDemo){
        try{await RT.react(targetObj.id,targetObj.reactions[emoji]?.active?emoji:null)}
        catch{targetObj.reactions=previous;showToast('Could not save reaction')}
      }
      rerenderPostCommentsList(postCard, post);
    }
    return;
  }

  // 3. Open reply form on a comment or reply
  const replyOpenBtn = event.target.closest('[data-pc-reply-open]');
  if (replyOpenBtn) {
    const cid = replyOpenBtn.dataset.pcReplyOpen;
    const replyTo = replyOpenBtn.dataset.pcReplyTo || '';
    const postCard = replyOpenBtn.closest('[data-post-id]');
    const rf = postCard?.querySelector(`[data-pc-reply-form="${CSS.escape(cid)}"]`);
    if (rf) {
      rf.classList.add('open');
      if(!rf._replyGif)rf._replyGif=commentGif(rf,rf.querySelector('[type=submit]'),showToast);
      rf.dataset.replyTo = replyTo;
      const inp = rf.querySelector('input[name="reply"]');
      if (inp) {
        inp.placeholder = replyTo ? `Reply to @${replyTo}…` : 'Write a reply…';
        inp.focus();
      }
    }
    return;
  }

  // 4. Delete top-level post comment
  const delCommentBtn = event.target.closest('[data-pc-delete-comment]');
  if (delCommentBtn) {
    const cid = delCommentBtn.dataset.pcDeleteComment;
    const postCard = delCommentBtn.closest('[data-post-id]');
    const postId = postCard?.dataset.postId;
    const post = (currentProfile?.posts || []).find(p => String(p.id) === String(postId));
    if (!post) return;
    if (!currentProfile.isDemo) {
      try {
        await fetch(`/api/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(cid)}`, {
          method: 'DELETE', credentials: 'include', headers: { 'Accept': 'application/json' }
        });
      } catch (_) {}
    }
    post.comments = (post.comments || []).filter(c => String(c.id) !== String(cid));
    rerenderPostCommentsList(postCard, post);
    showToast('Comment deleted.');
    return;
  }

  // 5. Delete nested reply
  const delReplyBtn = event.target.closest('[data-pc-delete-reply]');
  if (delReplyBtn) {
    const rid = delReplyBtn.dataset.pcDeleteReply;
    const cid = delReplyBtn.dataset.pcCid;
    const postCard = delReplyBtn.closest('[data-post-id]');
    const postId = postCard?.dataset.postId;
    const post = (currentProfile?.posts || []).find(p => String(p.id) === String(postId));
    if (!post) return;
    const comment = (post.comments || []).find(c => String(c.id) === String(cid));
    if (!comment) return;
    if (!currentProfile.isDemo) {
      try {
        await fetch(`/api/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(rid)}`, {
          method: 'DELETE', credentials: 'include', headers: { 'Accept': 'application/json' }
        });
      } catch (_) {}
    }
    comment.replies = (comment.replies || []).filter(r => String(r.id) !== String(rid));
    rerenderPostCommentsList(postCard, post);
    showToast('Reply deleted.');
    return;
  }

  const inlineTagsToggle = event.target.closest('[data-inline-tags-toggle]');
  if (inlineTagsToggle) {
    const inlineEd = inlineTagsToggle.closest('[data-inline-editor]');
    const panel = inlineEd?.querySelector('[data-inline-tags-panel]');
    if (panel) {
      panel.hidden = !panel.hidden;
      inlineTagsToggle.setAttribute('aria-expanded', String(!panel.hidden));
    }
    return;
  }
  const inlineCoreBtn = event.target.closest('[data-inline-toggle-core]');
  if (inlineCoreBtn) {
    const postCard = inlineCoreBtn.closest('[data-post-id]');
    const postId = String(postCard?.dataset.postId || '');
    const PT = window.RosethornPostTags;
    const label = inlineCoreBtn.dataset.inlineToggleCore;
    const tags = inlineEditTagsMap.get(postId) || [];
    const idx = tags.findIndex(t => t.toLowerCase() === label.toLowerCase());
    if (idx !== -1) {
      tags.splice(idx, 1);
    } else {
      if (PT && tags.length >= PT.MAX_PER_POST) {
        showToast(`Maximum ${PT.MAX_PER_POST} tags per post.`);
        return;
      }
      tags.push(label);
    }
    inlineEditTagsMap.set(postId, tags);
    renderInlinePostTags(postCard);
    return;
  }
  const inlineRmBtn = event.target.closest('[data-inline-remove-tag]');
  if (inlineRmBtn) {
    const postCard = inlineRmBtn.closest('[data-post-id]');
    const postId = String(postCard?.dataset.postId || '');
    const target = inlineRmBtn.dataset.inlineRemoveTag.toLowerCase();
    const tags = (inlineEditTagsMap.get(postId) || []).filter(t => t.toLowerCase() !== target);
    inlineEditTagsMap.set(postId, tags);
    renderInlinePostTags(postCard);
    return;
  }
  const inlineAddCustomBtn = event.target.closest('[data-inline-add-custom]');
  if (inlineAddCustomBtn) {
    const postCard = inlineAddCustomBtn.closest('[data-post-id]');
    const inp = postCard?.querySelector('[data-inline-custom-input]');
    if (inp) {
      addInlineCustomPostTag(postCard, inp.value);
      inp.value = '';
      inp.focus();
    }
    return;
  }

  const inlineFormat = event.target.closest('[data-inline-format]');
  if (inlineFormat) { applyInlineFormat(inlineFormat.closest('[data-inline-editor]').querySelector('.inline-rich-editor'), inlineFormat.dataset.inlineFormat); return; }
  const button = event.target.closest('[data-post-action]');
  if (!button) return;
  const postCard = button.closest('[data-post-id]');
  if (button.dataset.postAction === 'like') await toggleLike(postCard, button);
  if (button.dataset.postAction === 'comments') {
    const thread = postCard.querySelector('[data-comment-thread]');
    thread.hidden = !thread.hidden;
    if (!thread.hidden && !thread.dataset.loaded) { await loadComments(postCard); thread.dataset.loaded = 'true'; }
  }
  if (button.dataset.postAction === 'edit') startInlineEditPost(postCard);
  if (button.dataset.postAction === 'save-edit') await saveInlinePost(postCard);
  if (button.dataset.postAction === 'cancel-edit') cancelInlineEdit(postCard);
  if (button.dataset.postAction === 'delete') openDeletePostModal(postCard.dataset.postId);
  if (button.dataset.postAction === 'share') {
    const shareUrl = `${Routes.url('profile',currentProfile.id,currentProfile.username)}#post-${encodeURIComponent(postCard.dataset.postId)}`;
    const temp = document.createElement('textarea');
    temp.value = shareUrl;
    temp.style.position = 'fixed'; temp.style.opacity = '0';
    document.body.appendChild(temp); temp.select();
    try { document.execCommand('copy'); showToast('Post link copied.'); }
    catch { showToast('Copy this post link from your browser.'); }
    document.body.removeChild(temp);
  }
});
document.getElementById('postsFeed').addEventListener('submit', async event => {
  const replyForm = event.target.closest('[data-pc-reply-form]');
  if (replyForm) {
    event.preventDefault();
    const postCard = replyForm.closest('[data-post-id]');
    const postId = postCard?.dataset.postId;
    const cid = replyForm.dataset.pcReplyForm;
    const inp = replyForm.querySelector('input[name="reply"]');
    const text = inp?.value.trim() || '';
    const gif=replyForm._replyGif;const gifUrl=gif?.value||'';
    if(gif?.busy||(!text&&!gifUrl)||replyForm.dataset.sending)return;
    const post = (currentProfile?.posts || []).find(p => String(p.id) === String(postId));
    const comment = post && (post.comments || []).find(c => String(c.id) === String(cid));
    if (!comment) return;
    if (!Array.isArray(comment.replies)) comment.replies = [];
    const replyObj = {
      id: `reply-${Date.now()}`,
      authorName: currentProfile?.displayName || currentProfile?.username || 'Member',
      authorStatus: currentProfile?.accountStatus || 'user',
      replyTo: replyForm.dataset.replyTo || '',
      text,gifUrl,
      isOwn: true,
      reactions: {},
      createdAt: new Date().toISOString()
    };
    if (!currentProfile?.isDemo) {
      replyForm.dataset.sending='1';replyForm.querySelector('[type=submit]').disabled=true;
      try {
        const res = await fetch(`/api/posts/${encodeURIComponent(postId)}/comments`, {
          method: 'POST', credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ text, gifUrl, parentCommentId: cid, replyTo: replyObj.replyTo })
        });
        if(!res.ok)throw Error('Reply could not be saved');
        const saved=await res.json();Object.assign(replyObj,saved.comment||saved);
      } catch(error){showToast(error.message||'Could not post reply');return;}finally{delete replyForm.dataset.sending;replyForm.querySelector('[type=submit]').disabled=false;}
    }
    comment.replies.push(replyObj);
    expandedProfileReplyThreads.add(String(cid));
    rerenderPostCommentsList(postCard, post);
    showToast('Reply posted.');
    return;
  }
  const form = event.target.closest('[data-comment-form]');
  if (!form) return;
  event.preventDefault(); submitComment(form.closest('[data-post-id]'), form);
});

/* ================= POST FLAIR PICKER & PROFILE POST FILTERING ================= */
const postTagsToggleBtn = document.getElementById('postTagsToggleBtn');
const postTagsDropdown = document.getElementById('postTagsDropdown');

function closePostTagsDropdown() {
  if (!postTagsDropdown || !postTagsToggleBtn) return;
  postTagsDropdown.classList.remove('open');
  postTagsToggleBtn.setAttribute('aria-expanded', 'false');
}

function positionPostTagsDropdown() {
  if (!postTagsDropdown || !postTagsToggleBtn) return;
  const rect = postTagsToggleBtn.getBoundingClientRect();
  const ddW = Math.min(320, window.innerWidth - 24);
  const left = Math.max(12, Math.min(rect.right - ddW, window.innerWidth - ddW - 12));
  postTagsDropdown.style.left = `${left}px`;
  postTagsDropdown.style.top = `${rect.bottom + 8}px`;
}

if (postTagsToggleBtn && postTagsDropdown) {
  if (postTagsDropdown.parentNode !== document.body) {
    document.body.appendChild(postTagsDropdown);
  }
  postTagsToggleBtn.addEventListener('click', e => {
    e.stopPropagation();
    const willOpen = !postTagsDropdown.classList.contains('open');
    if (willOpen) {
      positionPostTagsDropdown();
      postTagsDropdown.classList.add('open');
      postTagsToggleBtn.setAttribute('aria-expanded', 'true');
    } else {
      closePostTagsDropdown();
    }
  });
  document.addEventListener('click', e => {
    if (postTagsDropdown.classList.contains('open') && !postTagsDropdown.contains(e.target) && !postTagsToggleBtn.contains(e.target)) {
      closePostTagsDropdown();
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && postTagsDropdown.classList.contains('open')) closePostTagsDropdown();
  });
  window.addEventListener('resize', () => { if (postTagsDropdown.classList.contains('open')) positionPostTagsDropdown(); });
  window.addEventListener('scroll', () => { if (postTagsDropdown.classList.contains('open')) positionPostTagsDropdown(); }, true);
}

function renderComposerFlairs() {
  const PT = window.RosethornPostTags;
  const coreRow = document.getElementById('postCoreFlairsRow');
  const customRow = document.getElementById('postCustomFlairsRow');
  const tray = document.getElementById('postSelectedTagsTray');
  const countEl = document.getElementById('postFlairCount');
  const btnCount = document.getElementById('postTagsBtnCount');
  if (!PT || !coreRow || !customRow) return;

  const selectedLower = new Set(pendingPostTags.map(t => t.toLowerCase()));
  coreRow.innerHTML = PT.CORE.map(tag => {
    const isSel = selectedLower.has(tag.label.toLowerCase());
    return `<button type="button" class="rt-flair-pick-btn ${isSel ? 'selected' : ''}" data-toggle-post-core="${escapeHTML(tag.label)}" data-flair-tone="${escapeHTML(tag.tone)}" aria-pressed="${isSel}">${escapeHTML(tag.label)}</button>`;
  }).join('');

  const customTags = pendingPostTags.filter(t => !PT.isCore(t));
  customRow.innerHTML = customTags.map(tag =>
    `<span class="rt-post-flair" data-flair-tone="custom"><span>${escapeHTML(tag)}</span><button type="button" class="rt-post-flair-remove" data-remove-post-tag="${escapeHTML(tag)}" aria-label="Remove ${escapeHTML(tag)}">×</button></span>`
  ).join('');

  if (tray) {
    tray.innerHTML = pendingPostTags.map(tag =>
      `<span class="rt-post-flair" data-flair-tone="${escapeHTML(PT.toneOf(tag))}"><span>${escapeHTML(tag)}</span><button type="button" class="rt-post-flair-remove" data-remove-post-tag="${escapeHTML(tag)}" aria-label="Remove ${escapeHTML(tag)}">×</button></span>`
    ).join('');
  }

  if (countEl) countEl.textContent = `${pendingPostTags.length} / ${PT.MAX_PER_POST}`;
  if (btnCount) {
    btnCount.textContent = String(pendingPostTags.length);
    btnCount.hidden = pendingPostTags.length === 0;
  }
}

function addCustomPostTag(raw) {
  const PT = window.RosethornPostTags;
  if (!PT) return;
  const clean = PT.normalize(raw);
  if (!clean) return;
  const exists = pendingPostTags.some(t => t.toLowerCase() === clean.toLowerCase());
  if (exists) {
    showToast(`Tag "${clean}" is already selected.`);
    return;
  }
  if (pendingPostTags.length >= PT.MAX_PER_POST) {
    showToast(`Maximum ${PT.MAX_PER_POST} tags per post.`);
    return;
  }
  pendingPostTags.push(clean);
  renderComposerFlairs();
}

document.getElementById('postCoreFlairsRow')?.addEventListener('click', e => {
  const btn = e.target.closest('[data-toggle-post-core]');
  if (!btn) return;
  const PT = window.RosethornPostTags;
  const label = btn.dataset.togglePostCore;
  const idx = pendingPostTags.findIndex(t => t.toLowerCase() === label.toLowerCase());
  if (idx !== -1) {
    pendingPostTags.splice(idx, 1);
  } else {
    if (pendingPostTags.length >= PT.MAX_PER_POST) {
      showToast(`Maximum ${PT.MAX_PER_POST} tags per post.`);
      return;
    }
    pendingPostTags.push(label);
  }
  renderComposerFlairs();
});

function handleRemovePostTagClick(e) {
  const btn = e.target.closest('[data-remove-post-tag]');
  if (!btn) return;
  const target = btn.dataset.removePostTag.toLowerCase();
  pendingPostTags = pendingPostTags.filter(t => t.toLowerCase() !== target);
  renderComposerFlairs();
}
document.getElementById('postCustomFlairsRow')?.addEventListener('click', handleRemovePostTagClick);
document.getElementById('postSelectedTagsTray')?.addEventListener('click', handleRemovePostTagClick);

const postCustomTagInput = document.getElementById('postCustomTagInput');
document.getElementById('addPostCustomTagBtn')?.addEventListener('click', () => {
  if (!postCustomTagInput) return;
  addCustomPostTag(postCustomTagInput.value);
  postCustomTagInput.value = '';
  postCustomTagInput.focus();
});
postCustomTagInput?.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    addCustomPostTag(postCustomTagInput.value);
    postCustomTagInput.value = '';
  }
});

function renderProfilePostTagFilters() {
  const PT = window.RosethornPostTags;
  const sel = document.getElementById('profilePostTagSelect');
  if (!PT || !sel) return;
  sel.replaceChildren(new Option('All tags', 'all'));
  PT.CORE.forEach(p => sel.add(new Option(p.label, p.id)));
  sel.value = activeProfilePostTag;
  if (window.RosethornCustomSelect) window.RosethornCustomSelect.sync(sel);
}

document.getElementById('profilePostTagSelect')?.addEventListener('change', e => {
  activeProfilePostTag = e.target.value || 'all';
  if (currentProfile) {
    renderPosts(currentProfile.posts || [], Boolean(currentProfile.viewer?.canInteract || currentProfile.isDemo));
  }
});

document.getElementById('profilePostSort')?.addEventListener('change', e => {
  activeProfilePostSort = e.target.value;
  if (currentProfile) {
    renderPosts(currentProfile.posts || [], Boolean(currentProfile.viewer?.canInteract || currentProfile.isDemo));
  }
});

renderComposerFlairs();
renderProfilePostTagFilters();

async function hydrateHeaderUser() {
  try {
    const res = await fetch(API.endpoints.me(), { credentials: 'include', headers: { 'Accept': 'application/json' } });
    if (!res.ok) return;
    const data = await res.json();
    const u = data.user || data;
    if (!u || !u.username) return;
    const av = document.getElementById('headerUserAvatar');
    const nm = document.getElementById('headerUserName');
    if (av) av.textContent = u.username.charAt(0).toUpperCase();
    if (nm) nm.textContent = `@${u.username}`;
  } catch (_) {}
}
hydrateHeaderUser();
loadProfile();
if(location.hash==='#lorebookPanel')document.querySelector('[data-tab="lorebookPanel"]').click();
if(location.hash==='#postsPanel'||location.hash.startsWith('#post-')) {
  const openPosts=()=>document.querySelector('[data-tab="postsPanel"]').click();
  if(document.documentElement.dataset.access)openPosts();
  else window.addEventListener('rt-access-ready',openPosts,{once:true});
}

RT.watchPublications(()=>currentProfile?.id,()=>{
  if(currentProfile&&!document.querySelector('[data-inline-editor]:not([hidden])'))loadProfile();
});

// Choose a tinted foreground using the weakest contrast across the gradient.
function setPalette(el,colors,dir){
  for(const key of ['--ink','--tone','--veil'])el.style.removeProperty(key);
  el.classList.toggle('rt-palette',!!colors.length);
  if(!colors.length)return;
  el.style.setProperty('--original-fill',buildColorFill(colors,dir||'135deg').startsWith('#')?'linear-gradient('+colors[0]+','+colors[0]+')':buildColorFill(colors,dir||'135deg'));
  const {ink,tone,veil,mixed}=profilePalette(colors);
  el.style.setProperty('--ink',ink);
  el.style.setProperty('--tone',tone);
  el.style.setProperty('--veil',veil);
  el.classList.toggle('rt-mixed',mixed);
}

function profilePalette(colors){
  const rgb=colors.map(hexToRgb);
  const lum=c=>c.reduce((s,n,i)=>s+[.2126,.7152,.0722][i]*(n<=10?n/3294.6:((n/255+.055)/1.055)**2.4),0);
  const levels=rgb.map(lum);
  const low=Math.min(...levels),high=Math.max(...levels);
  const dark=(low+.05)/.05>=1.05/(high+.05);
  function tone(amount){
    for(let i=amount;i>0;i-=.02){
      const c=rgb[0].map(v=>Math.round((dark?0:255)*(1-i)+i*v));
      if((dark?(low+.05)/(lum(c)+.05):(lum(c)+.05)/(high+.05))>=4.5)return 'rgb('+c.join(',')+')';
    }
    return dark?'black':'white';
  }
  return {ink:tone(.15),tone:tone(.38),veil:dark?'#ffffffba':'#000000aa',mixed:low<.18&&high>.18};
}

// Map rounded-rect edge bevel + subtle fluid wave to live backdrop refraction.
function setupLens(){
  if(!CSS.supports('backdrop-filter','url("#rt-lens")'))return;
  const panel=document.getElementById('profilePanel');
  if(!panel)return;
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('width',0);svg.setAttribute('height',0);svg.style.cssText='position:absolute;pointer-events:none';
  svg.innerHTML='<filter id="rt-lens" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB"><feImage width="100%" height="100%" preserveAspectRatio="none" result="rim"/><feDisplacementMap in="SourceGraphic" in2="rim" xChannelSelector="R" yChannelSelector="G" scale="22"/></filter>';
  document.body.append(svg);
  let size='';
  function draw(){
    if(!document.body.classList.contains('profile-style-liquid-glass'))return;
    const strength=Number(document.documentElement.style.getPropertyValue('--profile-effect-strength'))||.72;
    svg.querySelector('feDisplacementMap').setAttribute('scale',(12+24*strength).toFixed(1));
    const w=Math.min(480,Math.max(160,Math.round(panel.clientWidth/2)));
    const h=Math.min(320,Math.max(100,Math.round(panel.clientHeight/2)));
    if(!w||!h||size===w+'x'+h)return;
    size=w+'x'+h;
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d'),map=ctx.createImageData(w,h);
    const bevel=Math.max(10,Math.min(20,Math.round(Math.min(w,h)*0.11)));
    const rad=Math.min(20,bevel*1.15);
    const hw=w/2,hh=h/2;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const px=x-hw,py=y-hh;
      const qx=Math.abs(px)-(hw-rad),qy=Math.abs(py)-(hh-rad);
      let d,nx=0,ny=0;
      if(qx>0&&qy>0){
        const len=Math.hypot(qx,qy)||1;
        d=rad-len;
        nx=(px>=0?1:-1)*(qx/len);
        ny=(py>=0?1:-1)*(qy/len);
      }else{
        const dx=hw-Math.abs(px),dy=hh-Math.abs(py);
        d=Math.min(dx,dy);
        if(dx<dy)nx=px>=0?1:-1; else ny=py>=0?1:-1;
      }
      const t=Math.max(0,1-Math.max(0,d)/bevel);
      const edge=Math.pow(t,2.1)*116;
      // Subtle organic fluid sheen inside the glass without distorting readability
      const waveX=Math.sin((x/w)*Math.PI*2.4+y/h*2.1)*7;
      const waveY=Math.cos((y/h)*Math.PI*2.2-x/w*1.9)*7;
      const i=4*(w*y+x);
      map.data[i]=Math.max(0,Math.min(255,Math.round(128-nx*edge+waveX)));
      map.data[i+1]=Math.max(0,Math.min(255,Math.round(128-ny*edge+waveY)));
      map.data[i+2]=128;
      map.data[i+3]=255;
    }
    ctx.putImageData(map,0,0);svg.querySelector('feImage').setAttribute('href',canvas.toDataURL());
  }
  new ResizeObserver(draw).observe(panel);
  new MutationObserver(draw).observe(document.documentElement,{attributes:true,attributeFilter:['style']});
  new MutationObserver(draw).observe(document.body,{attributes:true,attributeFilter:['class']});
  draw();
}
setupLens();


// The database independently checks the moderator session for each grant.
const grantButton=document.getElementById('grantAward');
const awardDialog=document.getElementById('awardDialog');
const awardStatus=document.getElementById('awardStatus');
const confirmAward=document.getElementById('confirmAward');
RT.canAward().then(allowed=>{canManageMedals=allowed;grantButton.hidden=!allowed;if(allowed){
  const revoke=document.getElementById('revokeAward');revoke.hidden=!currentEventMedals.some(m=>m.id);revoke.onclick=openBadgesShowcase;
  if(badgesBackdrop.classList.contains('open'))openBadgesShowcase();const b=document.createElement('button');b.type='button';b.className=grantButton.className;b.textContent='Request ban';b.onclick=()=>RT.notice('profile',currentProfile.id);grantButton.after(b);
  const frost=document.createElement('button');frost.type='button';frost.className=b.className;
  function refreshFreeze(){
    frost.hidden=!currentProfile?.id||currentProfile.accountStatus==='moderation';
    frost.textContent=currentProfile?.frozen?'Unfreeze':'❄ Freeze';
  }
  refreshFreeze();b.after(frost);
  document.addEventListener('rt-profile-render',refreshFreeze);
  frost.onclick=async()=>{
    const p=currentProfile,enabled=!p.frozen;
    if(!await RT.ask((enabled?'Freeze @':'Unfreeze @')+p.username+'?',enabled?'Only favorites, chats and private character creation will remain available.':'Restore normal access.',enabled?'Freeze':'Unfreeze'))return;
    frost.disabled=true;
    try{p.frozen=await RT.freeze(p.id,enabled);renderProfile(p);refreshFreeze()}
    catch{showToast('Unable to change account status.')}
    finally{frost.disabled=false}
  }}}).catch(()=>{});
document.getElementById('closeAward').onclick=()=>awardDialog.close();
grantButton.onclick=async()=>{
  const target=currentProfile;
  if(!target?.id)return;
  const choices=document.getElementById('awardChoices');
  choices.replaceChildren();
  document.getElementById('awardRecipient').textContent='For @'+target.username;
  awardStatus.textContent='Loading awards…';
  confirmAward.disabled=true;
  awardDialog.showModal();
  try{
    const catalog=await RT.medalCatalog();
    if(!awardDialog.open||currentProfile?.id!==target.id)return;
    const earned=new Set(currentEventMedals.map(m=>m.code));
    awardStatus.textContent='Select a medal to give.';
    for(const medal of catalog){
      const label=document.createElement('label');
      const radio=document.createElement('input');
      radio.type='radio';radio.name='award';radio.value=medal.code;
      radio.disabled=earned.has(medal.code);
      const img=new Image();
      img.src=safeUrl(medal.image_url);img.alt='';
      label.append(radio,img,medal.title+(radio.disabled?' · Earned':''));
      choices.append(label);
      radio.onchange=()=>{
        confirmAward.disabled=false;
        awardStatus.textContent='Give '+medal.title+' to @'+target.username+'?';
      };
    }
    confirmAward.onclick=async()=>{
      const selected=choices.querySelector('input:checked');
      if(!selected||currentProfile?.id!==target.id)return;
      confirmAward.disabled=true;
      choices.inert=true;
      awardStatus.textContent='Saving…';
      try{
        const medals=await RT.grantMedal(target.id,selected.value);
        if(currentProfile?.id!==target.id)return;
        currentProfile.eventMedals=medals;
        renderEventMedals(medals);
        awardDialog.close();
        showToast('Award given to @'+target.username);
      }catch(error){
        awardStatus.textContent=error.status===409?'Already awarded.':'Could not confirm the award. Refresh to check.';
      }finally{choices.inert=false}
    };
  }catch{awardStatus.textContent='Unable to load medals.'}
};


// Shop moderation is scoped to the currently opened profile. Every operation is
// separately authorized and performed atomically on the server.
(()=>{
 const el=id=>document.getElementById(id);
 const button=el('manageProfileCosmetics'),dialog=el('profileShopStaffDialog');
 if(!button||!dialog)return;
 const status=el('profileShopStaffStatus'),ownedList=el('profileShopOwnedList'),select=el('profileShopGiftProduct'),balance=el('profileShopStaffBalance');
 const creditForm=el('profileShopCreditForm'),giftForm=el('profileShopGiveForm'),amount=el('profileShopCreditAmount');
 const categories={avatars:'Avatar Decorations',cards:'Profile Card Frames',effects:'Profile Effects',nameplates:'Nameplates',notifications:'Notification Cards',bundles:'Bundles'};
 let allowed=false,target=null,busy=false,loaded=false,request=0,catalog=[],owned=[];
 const validProfile=p=>p&&!p.isDemo&&/^[a-f0-9-]{36}$/i.test(p.id||'');
 function updateButton(){
  button.hidden=!allowed||!validProfile(currentProfile);
  if(currentProfile?.isOwner)el('moreMenuWrap').hidden=button.hidden;
 }
 RT.isAdmin().then(ok=>{allowed=!!ok;updateButton();}).catch(()=>{});
 document.addEventListener('rt-profile-render',()=>{updateButton();if(dialog.open&&target?.id!==currentProfile?.id)dialog.close();});
 function setBusy(value){
  busy=value;
  dialog.querySelectorAll('input,select,button').forEach(node=>{node.disabled=value||(!loaded&&node.id!=='closeProfileShopStaff');});
  el('closeProfileShopStaff').disabled=value;
 }
 function simpleValid(p){
  if(p.category==='avatars')return !!(p.avatar_square_url&&p.avatar_round_url);
  if(p.category==='cards')return !!(p.asset_url||p.style_html?.trim()||p.style_css?.trim());
  return !!(p.style_html?.trim()||p.style_css?.trim());
 }
 function eligible(p){
  if(p.archived_at||p.bundle_active===false)return false;
  if(p.category!=='bundles')return simpleValid(p);
  const parts=catalog.filter(x=>x.bundle_id===p.id&&x.bundle_active!==false&&!x.archived_at);
  return !!parts.length&&parts.every(simpleValid);
 }
 function render(){
  const ids=new Set(owned.map(p=>p.id));
  const previous=select.value;
  select.replaceChildren(new Option('Select a product',''));
  for(const p of catalog.filter(p=>eligible(p)&&!ids.has(p.id)))select.add(new Option(p.name+' · '+(categories[p.category]||p.category),p.id));
  if([...select.options].some(o=>o.value===previous))select.value=previous;
  ownedList.replaceChildren();
  if(!owned.length){const p=document.createElement('p');p.textContent='No cosmetics owned.';ownedList.append(p);return;}
  for(const item of owned){
   const row=document.createElement('div');row.className='profile-shop-owned-item';
   const image=safeUrl(item.image_url||item.avatar_square_url||item.asset_url||'');
   if(image){const pic=new Image();pic.src=image;pic.alt='';pic.referrerPolicy='no-referrer';row.append(pic);}
   const info=document.createElement('div');const title=document.createElement('strong');title.textContent=item.name;
   const details=document.createElement('small');details.textContent=(categories[item.category]||item.category)+(item.equipped?' · Equipped':'')+(item.archived_at?' · Removed from shop':'');
   info.append(title,details);row.append(info);
   const revoke=document.createElement('button');revoke.type='button';revoke.className='btn btn-outline profile-shop-revoke';revoke.textContent='Revoke';
   revoke.onclick=()=>mutate('revoke',item);row.append(revoke);ownedList.append(row);
  }
 }
 async function refresh(){
  const id=target?.id,token=++request;
  const [data,products]=await Promise.all([RT.shopStaffUser(id),RT.shopCatalog(true)]);
  if(token!==request||target?.id!==id||!dialog.open)return;
  owned=data.items||[];catalog=products;balance.textContent=Number(data.balance||0).toLocaleString('en-US')+' Thorns';
  loaded=true;render();
 }
 async function mutate(action,item){
  if(busy||!loaded||!target||currentProfile?.id!==target.id)return;
  const user=target.id,handle='@'+target.username;
  const confirmText=action==='credit'?'Add '+Number(item).toLocaleString('en-US')+' Thorns to '+handle+'?':action==='gift'?'Give '+item.name+' to '+handle+' for free?':('Revoke '+item.name+' from '+handle+'?'+(item.category==='bundles'?' This also removes every component in the bundle.':item.bundle_id?' This also removes the incomplete bundle entitlement; other components are kept.':'')+' No Thorns are refunded.');
  if(!window.confirm(confirmText))return;
  setBusy(true);status.textContent='Saving…';
  let saved=false;
  try{
   if(action==='credit'){await RT.shopStaffCredit(user,item);amount.value='';}
   else if(action==='gift'){await RT.shopAcquire(item.id,user);select.value='';}
   else await RT.shopStaffRevoke(user,item.id);
   saved=true;
   window.dispatchEvent(new Event('rt-avatar-frame-changed'));window.dispatchEvent(new Event('rt-shop-equipped-changed'));
   await refresh();
   status.textContent=action==='credit'?'Thorns credited.':action==='gift'?'Gift granted. No Thorns were spent.':'Cosmetic revoked.';
  }catch{status.textContent=saved?'Saved, but the refreshed list could not be loaded. Reopen this window to check.':'Could not complete the action. Check moderator access and try again.';if(saved)loaded=false;}
  finally{setBusy(false);}
 }
 button.onclick=async()=>{
  if(!allowed||!validProfile(currentProfile)||busy)return;
  closeMoreDropdown();
  target={id:currentProfile.id,username:currentProfile.username};loaded=false;catalog=[];owned=[];
  el('profileShopRecipient').textContent='@'+target.username;balance.textContent='—';amount.value='';ownedList.replaceChildren();select.replaceChildren(new Option('Select a product',''));
  dialog.showModal();setBusy(true);status.textContent='Loading…';
  try{await refresh();status.textContent='';}catch{status.textContent='Unable to load the wallet and cosmetics.';}finally{setBusy(false);}
 };
 creditForm.addEventListener('submit',e=>{e.preventDefault();const n=amount.valueAsNumber;if(Number.isSafeInteger(n)&&n>=1&&n<=1000000000)mutate('credit',n);});
 giftForm.addEventListener('submit',e=>{e.preventDefault();const item=catalog.find(p=>p.id===select.value);if(item&&eligible(item))mutate('gift',item);});
 el('closeProfileShopStaff').onclick=()=>{if(!busy)dialog.close();};
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 dialog.addEventListener('close',()=>{request++;target=null;loaded=false;});
})();
