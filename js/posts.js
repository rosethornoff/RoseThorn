const feed = document.getElementById('followingPosts');
const feedStatus = document.getElementById('feedStatus');
const api = window.ROSETHORN_API.endpoints;

function mediaUrl(value) {
  if (!value) return null;
  if(/^data:image\/(?:png|webp|jpeg|gif);base64,[a-z0-9+/=]+$/i.test(value))return value;
  try {
    const url = new URL(value, document.baseURI);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function renderFeedPost(author, post) {
  const card = document.createElement('article');
  card.className = 'rt-post-card';
  const header = card.appendChild(document.createElement('header'));
  const profileLink = header.appendChild(document.createElement('a'));
  profileLink.href = 'profile.html?user=' + encodeURIComponent(author) + '#postsPanel';
  profileLink.textContent = '@' + author;
  const date = new Date(post.createdAt);
  if (post.createdAt && Number.isFinite(date.getTime())) {
    const time = header.appendChild(document.createElement('time'));
    time.dateTime = date.toISOString();
    time.textContent = date.toLocaleString();
  }
  const PT = window.RosethornPostTags;
  const postTags = PT ? PT.extract(post) : [];
  if (postTags.length) {
    const flairs = card.appendChild(document.createElement('div'));
    flairs.className = 'rt-post-flairs';
    flairs.setAttribute('aria-label', 'Post tags');
    for (const tag of postTags) {
      const chip = flairs.appendChild(document.createElement('span'));
      chip.className = 'rt-post-flair';
      chip.dataset.flairTone = PT.toneOf(tag);
      chip.textContent = tag;
    }
  }
  if(post.title)card.appendChild(document.createElement('strong')).textContent=post.title;
  const content = card.appendChild(document.createElement('div'));
  content.className = 'rt-post-content';
  if (post.contentHtml) content.innerHTML = sanitizeRichHtml(post.contentHtml);
  else content.textContent = post.content || '';
  for (const attachment of post.attachments || []) {
    const url = mediaUrl(attachment.url);
    const kind = attachment.mimeType?.split('/')[0];
    if (!url || !['image', 'video'].includes(kind)) continue;
    const media = card.appendChild(document.createElement(kind === 'image' ? 'img' : 'video'));
    media.src = url;
    if (kind === 'image') {
      media.alt = attachment.fileName || 'Post image';
      media.loading = 'lazy';
    } else {
      media.controls = true;
      media.preload = 'metadata';
      media.setAttribute('aria-label', attachment.fileName || 'Post video');
    }
  }
  const discussion = card.appendChild(document.createElement('a'));
  discussion.className = 'rt-post-meta';
  discussion.href = profileLink.href.split('#')[0]+'#post-'+encodeURIComponent(post.id);
  discussion.textContent = [Number(post.likesCount) || 0, 'likes ·', Number(post.commentsCount) || 0, 'comments'].join(' ');
  return card;
}

async function loadFollowingPosts() {
  try {
    const authors = await window.RosethornFollowing.list();
    const results = await Promise.allSettled(authors.map(async author => {
      const response = await fetch(api.profilePosts(author), { credentials:'include', headers:{ Accept:'application/json' } });
      if (!response.ok) throw new Error('Could not load posts');
      const data = await response.json();
      const posts = Array.isArray(data) ? data : data.posts;
      if (!Array.isArray(posts)) throw new Error('Invalid posts response');
      return posts.filter(post => post && post.id != null).map(post => ({ author, post }));
    }));
    const posts = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
    const search = document.getElementById('postSearch');
    const sort = document.getElementById('postSort');
    const tagSelect = document.getElementById('feedPostTagSelect');
    const PT = window.RosethornPostTags;

    const partial = results.some(result => result.status === 'rejected');
    const entries = posts.map(({ author, post }) => {
      const card = renderFeedPost(author, post);
      return { post, card, text: card.textContent.toLowerCase(), date: Date.parse(post.createdAt) || 0 };
    });
    function updateFeed() {
      const query = search.value.trim().toLowerCase();
      const activeTag = tagSelect ? tagSelect.value : 'all';
      const visible = entries.filter(entry =>
        entry.text.includes(query) && (!PT || PT.matchesCoreFilter(entry.post, activeTag))
      );
      visible.sort((a, b) => {
        if (sort.value === 'old') return a.date - b.date;
        if (sort.value === 'popular') {
          const popA = Number(a.post.likesCount || 0) + Number(a.post.commentsCount || 0);
          const popB = Number(b.post.likesCount || 0) + Number(b.post.commentsCount || 0);
          return (popB - popA) || (b.date - a.date);
        }
        const key = { likes: 'likesCount', comments: 'commentsCount' }[sort.value];
        return (key && (Number(b.post[key] || 0) - Number(a.post[key] || 0))) || b.date - a.date;
      });
      feed.replaceChildren(...visible.map(entry => entry.card));
      feedStatus.textContent = partial ? 'Some posts could not be loaded.' :
        visible.length ? '' : (query || activeTag !== 'all') ? 'No matching posts.' : 'No posts from creators you follow yet.';
    }
    search.addEventListener('input', updateFeed);
    sort.addEventListener('change', updateFeed);
    if (tagSelect) tagSelect.addEventListener('change', updateFeed);
    updateFeed();
  } catch (error) {
    if (error.status === 401) {
      const signIn = document.createElement('a');
      signIn.href = 'index.html?auth=login';
      signIn.textContent = 'Sign in to see posts from creators you follow.';
      feedStatus.replaceChildren(signIn);
    } else feedStatus.textContent = 'Could not load your feed. Refresh to try again.';
  }
}


(function initFeedPostTagSelect() {
  const sel = document.getElementById('feedPostTagSelect');
  const PT = window.RosethornPostTags;
  if (!sel || !PT) return;
  sel.replaceChildren(new Option('All tags', 'all'));
  for (const item of PT.CORE) {
    sel.add(new Option(item.label, item.id));
  }
  if (window.RosethornCustomSelect) window.RosethornCustomSelect.sync(sel);
})();

loadFollowingPosts();
