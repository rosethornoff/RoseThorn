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
      if(attachment.mimeType==='image/gif')media.insertAdjacentHTML('afterend',RT.gifButtons(post.id));
      media.alt = attachment.fileName || 'Post image';
      media.loading = 'lazy';
    } else {
      media.controls = true;
      media.preload = 'metadata';
      media.setAttribute('aria-label', attachment.fileName || 'Post video');
    }
  }
  const actions=document.createElement('div');
  actions.className='feed-actions';
  actions.innerHTML='<button type="button"></button><button type="button"></button><button type="button">↗ Share</button><span role="status"></span>';
  card.append(actions);
  const [like,comments,share]=actions.querySelectorAll('button'),status=actions.lastChild;
  const endpoint='/api/posts/'+encodeURIComponent(post.id);
  function update(){
    like.setAttribute('aria-pressed',String(!!post.likedByViewer));
    like.textContent=(post.likedByViewer?'♥ ':'♡ ')+(post.likesCount||0)+' Likes';
    comments.textContent=(post.commentsCount||0)+' Comments';
  }
  update();
  like.onclick=async()=>{
    like.disabled=true;status.textContent='';
    try{
      const data=await postRequest(endpoint+'/like',{});
      post.likesCount=data.likesCount;post.likedByViewer=data.liked;update();
    }catch{status.textContent='Could not update like.'}finally{like.disabled=false}
  };
  share.onclick=async()=>{
    const url=profileLink.href.split('#')[0]+'#post-'+encodeURIComponent(post.id);
    try{
      if(navigator.share)await navigator.share({url});
      else{await navigator.clipboard.writeText(url);status.textContent='Link copied'}
    }catch(e){if(e.name!=='AbortError')window.prompt('Copy link',url)}
  };
  comments.onclick=()=>openDiscussion(endpoint+'/comments',count=>{post.commentsCount=count;update()});
  return card;
}

async function postRequest(url,body){
  const res=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  if(!res.ok)throw Error();
  return res.json();
}

async function openDiscussion(url,update){
  const d=document.createElement('dialog');
  d.className='feed-dialog';d.setAttribute('aria-label','Comments');
  d.innerHTML='<header><strong>Comments</strong><button type="button" aria-label="Close">×</button></header>'+
    '<form><textarea maxlength="1000" placeholder="Leave a comment…" aria-label="Your comment"></textarea><div class="feed-submit"><button type="submit" disabled>Post comment</button></div></form>'+
    '<div role="status">Loading…</div><section></section><button hidden type="button"></button>';
  const form=d.querySelector('form'),input=form.querySelector('textarea'),submit=form.querySelector('[type=submit]');
  const list=d.querySelector('section'),toggle=d.lastChild,status=list.previousElementSibling;
  const gif=commentGif(form,form.querySelector('.feed-submit'),msg=>status.textContent=msg);
  let rows=[],expanded=false;
  function paint(){
    list.replaceChildren();
    for(const {item,reply} of expanded?rows:rows.slice(0,7)){
      const el=document.createElement('article');
      const link=document.createElement('a');
      link.href='profile.html?user='+encodeURIComponent(item.authorHandle||item.authorId);
      if(item.authorAvatar){
        const avatar=new Image();avatar.alt='';avatar.src=item.authorAvatar;link.append(avatar);
      }
      link.append((reply?'↳ ':'')+'@'+(item.authorHandle||item.authorName||'Member'));
      const p=document.createElement('p');p.textContent=item.text;
      el.append(link,p);
      if(item.gifUrl){
        const pic=new Image();pic.loading='lazy';pic.alt='GIF';pic.src=item.gifUrl;el.append(pic);
      }
      list.append(el);
    }
    toggle.hidden=rows.length<=7;
    toggle.textContent=expanded?'Show fewer':'Show '+(rows.length-7)+' more';
    status.textContent=rows.length?'':'No comments yet.';
    update(rows.length);
  }
  toggle.onclick=()=>{expanded=!expanded;paint()};
  d.querySelector('header button').onclick=()=>d.close();
  d.onclick=e=>{
    const r=d.getBoundingClientRect();
    if(e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))d.close();
  };
  d.onclose=()=>d.remove();
  document.body.append(d);d.showModal();
  form.onsubmit=async e=>{
    e.preventDefault();
    const text=input.value.trim();
    if(submit.disabled||gif.busy||(!text&&!gif.value))return;
    submit.disabled=true;
    try{
      const data=await postRequest(url,{text,gifUrl:gif.value});
      rows.unshift({item:data.comment});input.value='';gif.clear();paint();update(data.commentsCount);d.scrollTop=0;
    }catch{status.textContent='Could not post. Try again.'}finally{submit.disabled=false}
  };
  try{
    const roots=await postRequest(url);
    function add(item,reply=false){
      rows.push({item,reply});
      for(const child of item.replies||[])add(child,true);
    }
    for(const root of roots.reverse())add(root);
    paint();submit.disabled=false;
  }catch{status.textContent='Could not load comments. Close and try again.'}
}

async function loadFollowingPosts() {
  try {
    const response=await fetch('/api/me/feed',{credentials:'include'});
    if(!response.ok)throw Error('Feed unavailable');
    const posts=await response.json();
    const search = document.getElementById('postSearch');
    const sort = document.getElementById('postSort');
    const tagSelect = document.getElementById('feedPostTagSelect');
    const PT = window.RosethornPostTags;


    const entries = posts.map(({ author, post }) => {
      const card = renderFeedPost(author, post);
      return { post, card, text: card.textContent.toLowerCase(), date: Date.parse(post.createdAt) || 0 };
    });
    function updateFeed() {
      const query = search.value.trim().toLowerCase();
      const activeTag = tagSelect ? tagSelect.value : 'all';
      const visible = entries.filter(entry =>
        Routes.matches([entry.text],query) && (!PT || PT.matchesCoreFilter(entry.post, activeTag))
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
      feedStatus.textContent =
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
