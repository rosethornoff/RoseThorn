const API = window.ROSETHORN_API || {
  baseUrl: '/api',
  headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
  endpoints: {
    polls: () => '/api/polls',
    pollVote: id => `/api/polls/${encodeURIComponent(id)}/vote`,
    pollStandings: () => '/api/polls/standings',
    pollWinners: () => '/api/polls/winners'
  }
};

const VOTES_STORAGE_KEY = 'rosethorn_user_poll_votes_v1';

const POLL_ICONS = {
  crown: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 44L6 20l15 11 11-17 11 17 15-11-4 24H10z" fill="rgba(255,47,135,.18)"/><path d="M10 44h44v6a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3v-6z"/><circle cx="32" cy="11" r="2.5" fill="currentColor"/><circle cx="6" cy="17" r="2" fill="currentColor"/><circle cx="58" cy="17" r="2" fill="currentColor"/></svg>`,
  hourglass: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 8h32M16 56h32"/><path d="M20 8v10c0 7 12 10 12 14s-12 7-12 14v10h24V46c0-7-12-10-12-14s12-7 12-14V8H20z" fill="rgba(255,47,135,.16)"/><path d="M25 50h14l-7-9-7 9z" fill="currentColor" opacity=".75"/></svg>`,
  star: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><path d="M32 6l7.8 16.2L58 24.8 44.8 37.4 48 55.4 32 46.8 16 55.4l3.2-18L6 24.8l18.2-2.6L32 6z" fill="rgba(255,47,135,.2)"/><path d="M32 16l4.6 9.6 10.6 1.5-7.7 7.4 1.8 10.5L32 40l-9.3 5 1.8-10.5-7.7-7.4 10.6-1.5L32 16z" opacity=".55"/></svg>`,
  trophy: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12h24v14a12 12 0 0 1-24 0V12z" fill="rgba(255,47,135,.18)"/><path d="M20 16h-8a6 6 0 0 0 0 12h8M44 16h8a6 6 0 0 1 0 12h-8"/><path d="M32 38v10M22 54h20l-2-6H24l-2 6z"/></svg>`
};

const POLL_IMAGES = {
  'best-creator-month': 'https://i.postimg.cc/zvCFc1wf/c37fe72e-9c0f-45cc-ab85-e07763775222.webp',
  'best-creator-week': 'https://i.postimg.cc/SKRVN34B/4815f3b6-3e78-4831-8b30-66698e3aa9a5.webp',
  'best-character-week': 'https://i.postimg.cc/1z8cZFcP/2a6d92ef-5cce-4aa2-9b74-3df4fe450ff2.webp',
  'best-character-month': 'https://i.postimg.cc/GmhxqVH7/aa2b323b-bc07-47b3-9abe-3316c400232e.webp',
  'slay-smut': 'https://i.postimg.cc/76735yWN/7ac6c5ef-b74d-4b4f-aa0a-d6c8f4c9c19b.webp',
  'slay-angst': 'https://i.postimg.cc/qqT8nZPZ/db0920ba-d367-42c9-96a6-38be0565d5c8.webp',
  'slay-fluff': 'https://i.postimg.cc/dQ2RvwdM/4dfbfc04-9d84-4648-b1cb-673d647258d6.webp',
  'slay-dead-dove': 'https://i.postimg.cc/fTMcRpjx/3ef039b9-ff22-41d9-846b-9a92233b0796.webp',
  'slay-fantasy': 'https://i.postimg.cc/906YxQwL/cf6105f9-56d5-43fc-8100-53e2f75471d6.webp',
  'slay-non-human': 'https://i.postimg.cc/3JQLCtjK/a347d589-a2f2-4a07-8090-82f57034b202.webp',
  'slay-royalty': 'https://i.postimg.cc/2S22Yms1/9cdaa329-2e0f-4cf1-bbc6-d6fc31fb61cd.webp'
};

const POLL_IMAGES_BY_TITLE = {
  'best creator of the month': POLL_IMAGES['best-creator-month'],
  'best creator of the week': POLL_IMAGES['best-creator-week'],
  'best character of the week': POLL_IMAGES['best-character-week'],
  'best character of the month': POLL_IMAGES['best-character-month'],
  'slay: smut': POLL_IMAGES['slay-smut'],
  'slay: angst': POLL_IMAGES['slay-angst'],
  'slay: fluff': POLL_IMAGES['slay-fluff'],
  'slay: dead dove': POLL_IMAGES['slay-dead-dove'],
  'slay: fantasy': POLL_IMAGES['slay-fantasy'],
  'slay: non-human': POLL_IMAGES['slay-non-human'],
  'slay: royalty': POLL_IMAGES['slay-royalty']
};

function getPollImageUrl(poll) {
  if (!poll) return '';
  if (poll.imageUrl || poll.image_url || poll.coverUrl) {
    return poll.imageUrl || poll.image_url || poll.coverUrl;
  }
  if (poll.id && POLL_IMAGES[poll.id]) return POLL_IMAGES[poll.id];
  const t = String(poll.title || '').trim().toLowerCase();
  return POLL_IMAGES_BY_TITLE[t] || '';
}

const MAX_NOMINEES = 15;

// Empty poll shells — all nominees, vote counts, timers, standings, and winners load from DB
const DEFAULT_POLLS = [
  {
    id: 'best-creator-week',
    category: 'main',
    title: 'Best Creator of the Week',
    description: 'Vote for the creator whose latest drops inspired you most this week.',
    tagLabel: '✦ Weekly Award',
    tagInfo: 'Top 15 creators from Trending · Last 7 Days.',
    icon: 'trophy',
    sourceFeed: { tab: 'trending', period: '7d', kind: 'creators', limit: MAX_NOMINEES },
    endsIn: '',
    totalVotes: 0,
    nominees: []
  },
  {
    id: 'best-creator-month',
    category: 'main',
    title: 'Best Creator of the Month',
    description: 'Vote for the creator whose stories, characters, and worlds defined this month.',
    tagLabel: '👑 Monthly Award',
    tagInfo: 'Top 15 creators from Popular · This Month.',
    icon: 'crown',
    sourceFeed: { tab: 'popular', period: '30d', kind: 'creators', limit: MAX_NOMINEES },
    endsIn: '',
    totalVotes: 0,
    nominees: []
  },
  {
    id: 'best-character-week',
    category: 'main',
    title: 'Best Character of the Week',
    description: 'Pick the character that hooked you with the best writing and roleplay this week.',
    tagLabel: '🎭 Weekly Character',
    tagInfo: 'Top 15 characters from Trending · Last 7 Days.',
    icon: 'star',
    sourceFeed: { tab: 'trending', period: '7d', kind: 'characters', limit: MAX_NOMINEES },
    endsIn: '',
    totalVotes: 0,
    nominees: []
  },
  {
    id: 'best-character-month',
    category: 'main',
    title: 'Best Character of the Month',
    description: 'Crown the most unforgettable character on Rosethorn this month.',
    tagLabel: '🏆 Monthly Character',
    tagInfo: 'Top 15 characters from Popular · This Month.',
    icon: 'hourglass',
    sourceFeed: { tab: 'popular', period: '30d', kind: 'characters', limit: MAX_NOMINEES },
    endsIn: '',
    totalVotes: 0,
    nominees: []
  },
  {
    id: 'slay-smut',
    category: 'slay',
    title: 'Slay: Smut',
    description: 'Monthly nomination for the best creator crafting Smut characters.',
    tagLabel: '🔥 Smut',
    tagInfo: 'Passionate, steamy, and explicit 18+ characters focused on romantic tension and intimate scenarios.',
    icon: 'star',
    endsIn: '',
    totalVotes: 0,
    nominees: []
  },
  {
    id: 'slay-angst',
    category: 'slay',
    title: 'Slay: Angst',
    description: 'Monthly nomination for the best creator in the Angst genre.',
    tagLabel: '💔 Angst',
    tagInfo: 'Emotional, dramatic characters and high-stakes stories full of heartbreak, longing, and inner conflict.',
    icon: 'hourglass',
    endsIn: '',
    totalVotes: 0,
    nominees: []
  },
  {
    id: 'slay-fluff',
    category: 'slay',
    title: 'Slay: Fluff',
    description: 'Monthly nomination for the best creator writing Fluff characters.',
    tagLabel: '🌸 Fluff',
    tagInfo: 'Warm, comforting, wholesome characters for cozy slice-of-life, gentle romance, and feel-good moments.',
    icon: 'star',
    endsIn: '',
    totalVotes: 0,
    nominees: []
  },
  {
    id: 'slay-dead-dove',
    category: 'slay',
    title: 'Slay: Dead Dove',
    description: 'Monthly nomination for the best creator in Dead Dove storytelling.',
    tagLabel: '🕊️ Dead Dove',
    tagInfo: 'Dark, intense, morally gray, or taboo characters and unfiltered psychological drama — mind the tags.',
    icon: 'trophy',
    endsIn: '',
    totalVotes: 0,
    nominees: []
  },
  {
    id: 'slay-fantasy',
    category: 'slay',
    title: 'Slay: Fantasy',
    description: 'Monthly nomination for the best creator building Fantasy characters.',
    tagLabel: '🧚 Fantasy',
    tagInfo: 'Witches, fairies, elves, mages, enchanted realms, arcane academies, and mythical adventures.',
    icon: 'crown',
    endsIn: '',
    totalVotes: 0,
    nominees: []
  },
  {
    id: 'slay-non-human',
    category: 'slay',
    title: 'Slay: Non-human',
    description: 'Monthly nomination for the best creator of Non-human characters.',
    tagLabel: '👽 Non-human',
    tagInfo: 'Demi-humans, monsters, dragons, demons, spirits, aliens, and otherworldly beings.',
    icon: 'star',
    endsIn: '',
    totalVotes: 0,
    nominees: []
  },
  {
    id: 'slay-royalty',
    category: 'slay',
    title: 'Slay: Royalty',
    description: 'Monthly nomination for the best creator of Royalty characters.',
    tagLabel: '👑 Royalty',
    tagInfo: 'Kings, queens, princes, dukes, nobles, palace intrigue, arranged marriages, and imperial drama.',
    icon: 'crown',
    endsIn: '',
    totalVotes: 0,
    nominees: []
  }
];

let polls = [];
let winners = [];
let dbStandings = null;
let activeFilter = 'all';
let searchQuery = '';
let userVotes = {};
let activeVotePollId = null;
let selectedNomineeId = null;

try {
  userVotes = JSON.parse(localStorage.getItem(VOTES_STORAGE_KEY) || '{}') || {};
} catch { userVotes = {}; }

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

function openModal(id) {
  document.getElementById(id).classList.add('open');
  document.body.classList.add('no-scroll');
}
function closeModal(id) {
  document.getElementById(id).classList.remove('open');
  if (!document.querySelector('.modal-backdrop.open')) {
    document.body.classList.remove('no-scroll');
  }
}

document.querySelectorAll('[data-close-modal]').forEach(btn => {
  btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
});
document.querySelectorAll('.modal-backdrop').forEach(bg => {
  bg.addEventListener('click', e => { if (e.target === bg) closeModal(bg.id); });
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') ['confirmVoteModal', 'voteModal', 'standingsModal'].forEach(closeModal);
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    document.getElementById('headerSearch')?.focus();
  }
});

// Current Standings tracks ONLY the active "Best Creator of the Month" poll
function computeCreatorMonthStandings() {
  if (Array.isArray(dbStandings) && dbStandings.length) {
    const total = dbStandings.reduce((s, item) => s + Number(item.votes || 0), 0);
    return dbStandings
      .slice(0, MAX_NOMINEES)
      .sort((a, b) => Number(b.votes || 0) - Number(a.votes || 0))
      .map(item => ({
        name: item.name || item.username || 'Creator',
        username: item.username || item.id || '',
        avatarUrl: item.avatarUrl || item.avatar_url || '',
        votes: Number(item.votes || 0),
        pct: typeof item.pct === 'number'
          ? item.pct
          : (total > 0 ? Math.round((Number(item.votes || 0) / total) * 100) : 0)
      }));
  }

  const monthPoll = polls.find(p => p.id === 'best-creator-month');
  const nominees = (monthPoll && Array.isArray(monthPoll.nominees)) ? monthPoll.nominees.slice(0, MAX_NOMINEES) : [];
  if (!nominees.length) return [];

  const total = nominees.reduce((s, n) => s + Number(n.votes || 0), 0);
  return [...nominees]
    .sort((a, b) => Number(b.votes || 0) - Number(a.votes || 0))
    .map(n => ({
      name: n.name || n.username || 'Creator',
      username: n.username || n.id || '',
      avatarUrl: n.avatarUrl || n.avatar_url || '',
      votes: Number(n.votes || 0),
      pct: total > 0 ? Math.round((Number(n.votes || 0) / total) * 100) : 0
    }));
}

function renderStandingsRows(container, list) {
  if (!list.length) {
    container.innerHTML = '<p style="margin:0; font-size:13px; color:var(--sage);">No standings yet. Live rankings for Best Creator of the Month will appear here once voting opens.</p>';
    return;
  }
  container.innerHTML = list.map((item, idx) => {
    const rank = idx + 1;
    const badge = rank === 1 ? '👑 1' : String(rank);
    const avInner = item.avatarUrl
      ? `<img src="${escapeHtml(item.avatarUrl)}" alt="${escapeHtml(item.name)}" loading="lazy" />`
      : escapeHtml((item.name || '?').charAt(0).toUpperCase());
    const profileHref = item.username ? `profile.html?user=${encodeURIComponent(item.username)}` : '#';
    return `
      <div class="standing-row">
        <span class="rank-num ${rank === 1 ? 'top1' : ''}">${badge}</span>
        <a class="standing-av" href="${profileHref}">${avInner}</a>
        <div class="standing-info">
          <a class="standing-name" href="${profileHref}">${escapeHtml(item.name)}</a>
          <div class="standing-bar-track"><div class="standing-bar-fill" style="width:${Math.max(4, item.pct)}%;"></div></div>
        </div>
        <span class="standing-pct">${item.pct}%</span>
      </div>
    `;
  }).join('');
}

function renderSidebar() {
  const standings = computeCreatorMonthStandings();
  renderStandingsRows(document.getElementById('standingsList'), standings.slice(0, 3));

  const winnersGrid = document.getElementById('recentWinnersGrid');
  if (!winners.length) {
    winnersGrid.innerHTML = '<p style="grid-column:1 / -1; margin:0; font-size:13px; color:var(--sage); text-align:left;">No winners yet. Poll winners will appear here automatically after each vote ends.</p>';
    return;
  }

  winnersGrid.innerHTML = winners.slice(0, 4).map(w => {
    const avInner = w.avatarUrl
      ? `<img src="${escapeHtml(w.avatarUrl)}" alt="${escapeHtml(w.name)}" loading="lazy" />`
      : escapeHtml((w.name || '?').charAt(0).toUpperCase());
    const href = w.characterId
      ? `character.html?id=${encodeURIComponent(w.characterId)}`
      : `profile.html?user=${encodeURIComponent(w.username || w.name || '')}`;
    return `
      <a class="winner-item" href="${href}">
        <div class="winner-av-wrap">
          <div class="winner-av">${avInner}</div>
          <span class="winner-badge" aria-hidden="true">${escapeHtml(w.icon || '🏆')}</span>
        </div>
        <span class="winner-name">${escapeHtml(w.name || 'Winner')}</span>
        <span class="winner-tag">${escapeHtml(w.period || w.pollTitle || 'Winner')}</span>
      </a>
    `;
  }).join('');
}

function renderPolls() {
  const grid = document.getElementById('pollsGrid');
  const q = searchQuery.trim().toLowerCase();

  const visible = polls.filter(p => {
    if (activeFilter === 'main' && p.category !== 'main') return false;
    if (activeFilter === 'slay' && p.category !== 'slay') return false;
    if (q) {
      const hay = [
        p.title,
        p.description,
        p.tagLabel || '',
        p.tagInfo || '',
        ...(p.nominees || []).map(n => `${n.name || ''} ${n.username || ''}`)
      ].join(' ').toLowerCase();
      if (!Routes.matches([hay],q)) return false;
    }
    return true;
  });

  if (!visible.length) {
    grid.innerHTML = `
      <div class="empty-state">
        <strong>No matching polls</strong>
        <span>Try switching the filter tab or clearing your search.</span>
      </div>
    `;
    return;
  }

  grid.innerHTML = visible.map(p => {
    const votedId = userVotes[p.id];
    const statusPill = votedId
      ? '<span class="poll-status-pill voted">Voted ✓</span>'
      : '';
    const iconSvg = POLL_ICONS[p.icon] || POLL_ICONS.star;
    const imgUrl = getPollImageUrl(p);
    const artHtml = imgUrl
      ? `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(p.title)}" loading="lazy" />`
      : iconSvg;
    const hasNominees = Array.isArray(p.nominees) && p.nominees.length > 0;
    const btnLabel = votedId ? 'Change / View Vote →' : 'Vote →';
    const endsLabel = p.endsIn ? `Ends in: ${escapeHtml(p.endsIn)}` : 'Synced via DB';

    return `
      <article class="poll-card" data-poll-id="${escapeHtml(p.id)}">
        <div class="poll-art">
          ${statusPill}
          ${artHtml}
        </div>
        ${p.tagLabel ? `<span class="poll-tag-badge">${escapeHtml(p.tagLabel)}</span>` : ''}
        <h3 class="poll-title">${escapeHtml(p.title)}</h3>
        <p class="poll-desc">${escapeHtml(p.description)}</p>
        ${p.tagInfo ? `<div class="poll-tag-explain">${escapeHtml(p.tagInfo)}</div>` : ''}
        <div class="poll-meta">
          <span class="poll-meta-item">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 15"></polyline></svg>
            <span>${endsLabel}</span>
          </span>
          <span class="poll-meta-item">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M22 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
            <span>${Number(p.totalVotes || 0).toLocaleString()}</span>
          </span>
        </div>
        <button type="button" class="poll-cta-btn${hasNominees ? '' : ' secondary'}" data-open-poll="${escapeHtml(p.id)}">${btnLabel}</button>
      </article>
    `;
  }).join('');
}

function openVoteModal(pollId) {
  const poll = polls.find(p => String(p.id) === String(pollId));
  if (!poll) return;
  activeVotePollId = poll.id;
  selectedNomineeId = userVotes[poll.id] || null;

  document.getElementById('voteModalTitle').textContent = poll.title;
  document.getElementById('voteModalDesc').textContent = poll.tagInfo
    ? `${poll.description} ${poll.tagInfo}`
    : poll.description;

  const nominees = Array.isArray(poll.nominees) ? poll.nominees.slice(0, MAX_NOMINEES) : [];
  const listEl = document.getElementById('voteNomineesList');
  const submitBtn = document.getElementById('submitVoteBtn');

  if (!nominees.length) {
    listEl.innerHTML = `
      <div class="empty-state" style="padding:28px 16px;">
        <strong>No nominees yet</strong>
        <span>Nominees (up to ${MAX_NOMINEES}) will be populated automatically from the database.</span>
      </div>
    `;
    submitBtn.disabled = true;
    submitBtn.style.opacity = '.5';
    submitBtn.style.pointerEvents = 'none';
    openModal('voteModal');
    return;
  }

  submitBtn.disabled = false;
  submitBtn.style.opacity = '';
  submitBtn.style.pointerEvents = '';

  const sumVotes = nominees.reduce((s, n) => s + Number(n.votes || 0), 0);
  listEl.innerHTML = nominees.map(n => {
    const pct = sumVotes > 0 ? Math.round((Number(n.votes || 0) / sumVotes) * 100) : 0;
    const isSel = selectedNomineeId === n.id;
    const avInner = n.avatarUrl
      ? `<img src="${escapeHtml(n.avatarUrl)}" alt="${escapeHtml(n.name)}" />`
      : escapeHtml((n.name || '?').charAt(0).toUpperCase());
    const handleText = n.username ? ` @${escapeHtml(n.username)}` : '';
    return `
      <label class="nominee-option ${isSel ? 'selected' : ''}" data-nominee-id="${escapeHtml(n.id)}">
        <input type="radio" name="pollNominee" value="${escapeHtml(n.id)}" ${isSel ? 'checked' : ''} />
        <span class="standing-av">${avInner}</span>
        <div class="nominee-main">
          <div class="nominee-top">
            <div>
              <span class="nominee-name">${escapeHtml(n.name)}</span>
              <span class="nominee-handle">${handleText}</span>
            </div>
            <span class="nominee-votes">${pct}% · ${Number(n.votes || 0).toLocaleString()}</span>
          </div>
          <div class="standing-bar-track"><div class="standing-bar-fill" style="width:${Math.max(3, pct)}%;"></div></div>
        </div>
      </label>
    `;
  }).join('');

  openModal('voteModal');
}

document.getElementById('voteNomineesList').addEventListener('change', e => {
  if (e.target.name !== 'pollNominee') return;
  selectedNomineeId = e.target.value;
  document.querySelectorAll('#voteNomineesList .nominee-option').forEach(lbl => {
    lbl.classList.toggle('selected', lbl.dataset.nomineeId === selectedNomineeId);
  });
});

// Step 1: Open confirmation modal before submitting vote
document.getElementById('submitVoteBtn').addEventListener('click', () => {
  if (!activeVotePollId || !selectedNomineeId) {
    window.showToast('Please select a nominee to vote for.');
    return;
  }
  const poll = polls.find(p => String(p.id) === String(activeVotePollId));
  const nominee = poll && (poll.nominees || []).find(n => String(n.id) === String(selectedNomineeId));
  if (!poll || !nominee) return;

  const handlePart = nominee.username ? ` (@${escapeHtml(nominee.username)})` : '';
  document.getElementById('confirmVoteText').innerHTML =
    `Are you sure you want to vote for <strong style="color:#fff;">${escapeHtml(nominee.name)}</strong>${handlePart} in <strong style="color:var(--rose);">${escapeHtml(poll.title)}</strong>?`;
  closeModal('voteModal');
  openModal('confirmVoteModal');
});

document.getElementById('backToVoteModalBtn').addEventListener('click', () => {
  closeModal('confirmVoteModal');
  openModal('voteModal');
});

// Step 2: Finalize vote after user confirms
document.getElementById('finalConfirmVoteBtn').addEventListener('click', async () => {
  if (!activeVotePollId || !selectedNomineeId) return;
  const poll = polls.find(p => String(p.id) === String(activeVotePollId));
  if (!poll) return;

  const prevVote = userVotes[poll.id];
  if (prevVote !== selectedNomineeId) {
    if (prevVote) {
      const oldNom = (poll.nominees || []).find(n => n.id === prevVote);
      if (oldNom) oldNom.votes = Math.max(0, Number(oldNom.votes || 0) - 1);
    } else {
      poll.totalVotes = Number(poll.totalVotes || 0) + 1;
    }
    const newNom = (poll.nominees || []).find(n => n.id === selectedNomineeId);
    if (newNom) newNom.votes = Number(newNom.votes || 0) + 1;
    userVotes[poll.id] = selectedNomineeId;
    try { localStorage.setItem(VOTES_STORAGE_KEY, JSON.stringify(userVotes)); } catch {}
  }

  try {
    const ep = API.endpoints.pollVote ? API.endpoints.pollVote(poll.id) : `/api/polls/${encodeURIComponent(poll.id)}/vote`;
    await fetch(ep, {
      method: 'POST',
      credentials: 'include',
      headers: API.headers,
      body: JSON.stringify({ nomineeId: selectedNomineeId })
    });
  } catch {}

  closeModal('confirmVoteModal');
  renderPolls();
  renderSidebar();
  window.showToast('Your vote has been confirmed!');
});

document.getElementById('pollsGrid').addEventListener('click', e => {
  const btn = e.target.closest('[data-open-poll]');
  if (btn) openVoteModal(btn.dataset.openPoll);
});

document.querySelectorAll('[data-poll-filter]').forEach(btn => {
  btn.addEventListener('click', () => {
    activeFilter = btn.dataset.pollFilter;
    document.querySelectorAll('[data-poll-filter]').forEach(b => {
      const act = b === btn;
      b.classList.toggle('active', act);
      b.setAttribute('aria-selected', String(act));
    });
    renderPolls();
  });
});

document.getElementById('headerSearch').addEventListener('input', e => {
  searchQuery = e.target.value;
  renderPolls();
});

document.getElementById('openFullStandingsBtn').addEventListener('click', () => {
  renderStandingsRows(document.getElementById('fullStandingsList'), computeCreatorMonthStandings());
  openModal('standingsModal');
});

// Derive up to 15 unique authors or top 15 characters from Trending 7d / Popular 30d DB feeds
// when the backend /api/polls endpoint hasn't pre-populated nominees yet
async function hydrateNomineesFromTrendFeeds() {
  const charEndpoint = API.endpoints.characters ? API.endpoints.characters() : '/api/characters';
  const needsTrending = polls.some(p =>
    (p.id === 'best-creator-week' || p.id === 'best-character-week') && (!p.nominees || !p.nominees.length)
  );
  const needsPopular = polls.some(p =>
    (p.id === 'best-creator-month' || p.id === 'best-character-month') && (!p.nominees || !p.nominees.length)
  );

  const fetchFeed = async (tab, period) => {
    try {
      const res = await fetch(`${charEndpoint}?tab=${encodeURIComponent(tab)}&period=${encodeURIComponent(period)}&sort=messages_desc&limit=${MAX_NOMINEES}`, {
        credentials: 'include',
        headers: API.headers
      });
      if (!res.ok) return [];
      const data = await res.json();
      const list = Array.isArray(data) ? data : (data.characters || data.data || []);
      return list.slice(0, MAX_NOMINEES);
    } catch {
      return [];
    }
  };

  const toCreatorNominees = (chars) => {
    const seen = new Set();
    const out = [];
    for (const ch of chars) {
      const username = String(ch.author || ch.creatorUsername || ch.username || '').trim().replace(/^@/, '');
      if (!username) continue;
      const key = username.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: key,
        name: ch.authorDisplayName || ch.authorName || username,
        username,
        avatarUrl: ch.authorAvatarUrl || ch.author_avatar || '',
        votes: 0
      });
      if (out.length >= MAX_NOMINEES) break;
    }
    return out;
  };

  const toCharacterNominees = (chars) => {
    return chars.slice(0, MAX_NOMINEES).map(ch => ({
      id: String(ch.id || ch.characterId || ''),
      name: ch.name || 'Character',
      username: String(ch.author || ch.creatorUsername || '').replace(/^@/, ''),
      avatarUrl: ch.avatarUrl || ch.avatar_url || '',
      votes: 0
    })).filter(n => n.id);
  };

  const [trendChars, popChars] = await Promise.all([
    needsTrending ? fetchFeed('trending', '7d') : Promise.resolve([]),
    needsPopular ? fetchFeed('popular', '30d') : Promise.resolve([])
  ]);

  if (trendChars.length) {
    const cw = polls.find(p => p.id === 'best-creator-week');
    const chw = polls.find(p => p.id === 'best-character-week');
    if (cw && !cw.nominees.length) cw.nominees = toCreatorNominees(trendChars);
    if (chw && !chw.nominees.length) chw.nominees = toCharacterNominees(trendChars);
  }

  if (popChars.length) {
    const cm = polls.find(p => p.id === 'best-creator-month');
    const chm = polls.find(p => p.id === 'best-character-month');
    if (cm && !cm.nominees.length) cm.nominees = toCreatorNominees(popChars);
    if (chm && !chm.nominees.length) chm.nominees = toCharacterNominees(popChars);
  }
}

async function loadPollsData() {
  polls = JSON.parse(JSON.stringify(DEFAULT_POLLS));
  winners = [];
  dbStandings = null;

  try {
    const pollsUrl = API.endpoints.polls ? API.endpoints.polls() : '/api/polls';
    const standingsBase = API.endpoints.pollStandings ? API.endpoints.pollStandings() : '/api/polls/standings';
    const standingsUrl = `${standingsBase}?pollId=best-creator-month`;
    const winnersUrl = API.endpoints.pollWinners ? API.endpoints.pollWinners() : '/api/polls/winners';

    const [pRes, sRes, wRes] = await Promise.allSettled([
      fetch(pollsUrl, { credentials: 'include', headers: API.headers }),
      fetch(standingsUrl, { credentials: 'include', headers: API.headers }),
      fetch(winnersUrl, { credentials: 'include', headers: API.headers })
    ]);

    if (pRes.status === 'fulfilled' && pRes.value.ok) {
      const data = await pRes.value.json();
      const list = Array.isArray(data) ? data : (data.polls || data.data || []);
      if (list.length) {
        // Merge DB poll data into default shells (preserving images & enforcing 15-nominee cap)
        const byId = new Map(list.filter(p => p && p.status !== 'ended').map(p => [String(p.id), p]));
        polls = polls.map(shell => {
          const remote = byId.get(shell.id);
          if (!remote) return shell;
          const nominees = Array.isArray(remote.nominees) ? remote.nominees.slice(0, MAX_NOMINEES) : [];
          return {
            ...shell,
            ...remote,
            nominees,
            totalVotes: Number(remote.totalVotes ?? remote.total_votes ?? nominees.reduce((s, n) => s + Number(n.votes || 0), 0))
          };
        });
      }
    }

    if (sRes.status === 'fulfilled' && sRes.value.ok) {
      const data = await sRes.value.json();
      const list = Array.isArray(data) ? data : (data.standings || data.data || []);
      if (list.length) dbStandings = list.slice(0, MAX_NOMINEES);
    }

    if (wRes.status === 'fulfilled' && wRes.value.ok) {
      const data = await wRes.value.json();
      const list = Array.isArray(data) ? data : (data.winners || data.data || []);
      if (list.length) winners = list;
    }
  } catch {}

  await hydrateNomineesFromTrendFeeds();
  renderPolls();
  renderSidebar();
}

loadPollsData();
