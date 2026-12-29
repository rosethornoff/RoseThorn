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

function renderFeedPost(author, post, authorAvatar) {
  const card = document.createElement('article');
  card.className = 'rt-post-card';
  const header = card.appendChild(document.createElement('header'));
  const profileLink = header.appendChild(document.createElement('a'));
  profileLink.href = 'profile.html?user=' + encodeURIComponent(author) + '#postsPanel';
  profileLink.className='rt-feed-author';
  const face=document.createElement('span');face.className='rt-feed-avatar';face.dataset.rtAvatarOwner=String(author||'');face.dataset.rtAvatarShape='round';face.textContent=String(author||'?').charAt(0).toUpperCase();
  const url=mediaUrl(authorAvatar);
  if(url){
    const img=document.createElement('img');img.src=url;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
    img.addEventListener('error',()=>img.remove(),{once:true});face.append(img);
  }
  const authorName=document.createElement('span');authorName.dataset.rtNameOwner=String(author||'');authorName.textContent='@'+author;profileLink.append(face,authorName);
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
  decoratePostGifs(content,post.id);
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
  RTPostPresentation.decorate(content,card,!!post.imageCarousel);
  const actions=document.createElement('div');
  actions.className='feed-actions';
  actions.innerHTML='<button type="button"></button><button type="button"></button><button type="button"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="vertical-align:-2px"><path fill-rule="evenodd" d="M21 11V20C21 21.10457 20.10457 22 19 22H5C3.89543 22 3 21.10457 3 20V11H5V20H19V11Z M13 5.414214V16H11V5.414214L7.707107 8.707107 6.292893 7.292893 12 1.585786 17.707107 7.292893 16.292893 8.707107Z"/></svg> Share</button><span role="status"></span>';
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
  comments.onclick=()=>openDiscussion(endpoint+'/comments',count=>{post.commentsCount=count;update()},post.isOwner);
  return card;
}

async function postRequest(url,body){
  const res=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  if(!res.ok)throw Error();
  return res.json();
}

async function openDiscussion(url,update,isOwner){
  const d=document.createElement('dialog');
  d.className='feed-dialog';d.setAttribute('aria-label','Comments');
  d.innerHTML='<header><strong>Comments</strong><button type="button" aria-label="Close">×</button></header>'+
    '<form><textarea maxlength="1000" placeholder="Leave a comment…" aria-label="Your comment"></textarea><div class="feed-submit"><button type="submit" disabled>Post comment</button></div></form>'+
    '<div role="status">Loading…</div><section></section><button hidden type="button"></button>';
  const form=d.querySelector('form'),input=form.querySelector('textarea'),submit=form.querySelector('[type=submit]');
  const list=d.querySelector('section'),toggle=d.lastChild,status=list.previousElementSibling;
  const template=form.cloneNode(true), drafts=new Map();
  let rows=[],expanded=false,busy=false,activePicker;
  const expandedReplies=new Set();
  function closePicker(){
    if(!activePicker)return;
    const {trigger,picker}=activePicker;
    trigger.setAttribute('aria-expanded','false');
    picker.hidden=true;
    activePicker=null;
  }
  d.addEventListener('click',e=>{
    if(activePicker && !activePicker.picker.contains(e.target) && activePicker.trigger!==e.target)closePicker();
  },true);
  d.addEventListener('cancel',e=>{if(activePicker){e.preventDefault();closePicker()}});
  d.addEventListener('scroll',closePicker);
  function showPicker(trigger,picker){
    const same=activePicker?.picker===picker;
    closePicker();
    if(same)return;
    activePicker={trigger,picker};
    trigger.setAttribute('aria-expanded','true');
    picker.hidden=false;
    const rect=trigger.getBoundingClientRect(),bounds=d.getBoundingClientRect();
    const left=Math.max(bounds.left+8,Math.min(rect.left-12,bounds.right-picker.offsetWidth-12));
    const above=rect.top-picker.offsetHeight-6;
    picker.style.left=left+'px';
    picker.style.top=(above>bounds.top+4?above:rect.bottom+6)+'px';
  }
  function toggleReply(el,item,root){
    let box=drafts.get(item.id);
    if(!box){
      box=template.cloneNode(true);
      box.className='feed-inline';
      const field=box.querySelector('textarea'),send=box.querySelector('[type=submit]');
      const handle=item.authorHandle||item.authorName||'Member';
      const prefix=item===root?'':'@'+handle+' ';
      field.placeholder='Reply to @'+handle+'…';
      field.setAttribute('aria-label',field.placeholder);
      field.maxLength=1000-prefix.length;
      send.disabled=false;send.textContent='Send reply';
      const note=document.createElement('div');note.setAttribute('role','status');box.append(note);
      const gif=commentGif(box,send,msg=>note.textContent=msg);
      box.onsubmit=async e=>{
        e.preventDefault();
        const text=field.value.trim();
        if(busy||gif.busy||(!text&&!gif.value))return;
        send.disabled=true;
        try{
          await change(async()=>{
            await postRequest(url,{text:prefix+text,gifUrl:gif.value,parentCommentId:root.id});
            drafts.delete(item.id);box.remove();expanded=true;expandedReplies.add(String(root.id));
          });
        }finally{send.disabled=false}
      };
      drafts.set(item.id,box);
      el.append(box);
    }else box.hidden=!box.hidden;
    if(!box.hidden){
      box.querySelector('textarea').focus({preventScroll:true});
      box.scrollIntoView({block:'nearest'});
    }
  }
  const gif=commentGif(form,submit,msg=>status.textContent=msg);
  async function refresh(){
    const roots=await postRequest(url);
    rows=[];
    for(const root of roots.reverse().sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned))){
      rows.push({item:root,root});
      for(const item of root.replies||[])rows.push({item,root,reply:true});
    }
    paint();
  }
  async function change(action,message){
    if(busy)return;
    busy=true;submit.disabled=true;
    try{await action();await refresh();if(message)status.textContent=message;}
    catch{status.textContent='Could not update comments. Please retry.'}
    finally{busy=false;submit.disabled=false}
  }
  function controls(el,item,root){
    const bar=document.createElement('div');bar.className='feed-tools';
    function button(label,fn,group=bar){
      const b=document.createElement('button');b.type='button';b.textContent=label;
      b.onclick=()=>{if(!busy)fn()};group.append(b);return b;
    }
    const picker=document.createElement('div');picker.hidden=true;picker.className='feed-emojis';
    const liked=!!item.likedByViewer;
    const like=button((liked?'♥ ':'♡ ')+(item.likesCount||0)+' Likes',()=>change(()=>RT.likePostComment(item.id,!liked)));
    like.setAttribute('aria-pressed',String(liked));
    like.setAttribute('aria-label',(liked?'Unlike':'Like')+' comment · '+(item.likesCount||0));
    for(const emoji of ['👍','❤️','🔥','😂','🌹','✨']){
      const r=item.reactions?.[emoji];
      const react=()=>{closePicker();return change(()=>RT.react(item.id,r?.active?null:emoji))};
      button(emoji,react,picker).setAttribute('aria-pressed',String(!!r?.active));
      if(r?.count)button(emoji+' '+r.count,react).setAttribute('aria-pressed',String(!!r.active));
    }
    const trigger=button('React',()=>showPicker(trigger,picker));
    trigger.setAttribute('aria-expanded','false');
    button('Reply',()=>toggleReply(el,item,root));
    if(isOwner&&item===root)button(item.pinned?'Unpin':'Pin',()=>change(()=>RT.pinPostComment(item.id,!item.pinned)));
    if(item.gifUrl){
      button('♡ Save GIF',()=>change(()=>RT.saveGif(item.gifUrl),'GIF saved.'));
      if(!item.isOwn)button('Report GIF',()=>{if(confirm('Report this GIF?'))change(()=>RT.reportGif(item.id),'GIF reported.')});
    }
    if(isOwner||item.isOwn)button('Delete',()=>{
      if(confirm('Delete this comment and its replies?'))change(async()=>{
        const res=await fetch(url+'/'+encodeURIComponent(item.id),{method:'DELETE'});
        if(!res.ok)throw Error();
        drafts.delete(item.id);
      });
    });
    el.append(bar,picker);
    if(drafts.has(item.id))el.append(drafts.get(item.id));
  }
  function paint(){
    closePicker();
    list.replaceChildren();
    const roots=rows.filter(row=>!row.reply),visibleRoots=new Set((expanded?roots:roots.slice(0,7)).map(row=>String(row.item.id)));
    for(const {item,reply,root} of rows.filter(row=>visibleRoots.has(String(row.root.id))&&(!row.reply||expandedReplies.has(String(row.root.id))))){
      const el=document.createElement('article');
      const link=document.createElement('a');
      link.href='profile.html?user='+encodeURIComponent(item.authorHandle||item.authorId);
      const face=document.createElement('span');face.className='rt-frame-comment-avatar';face.dataset.rtAvatarOwner=String(item.authorId||item.authorHandle||'');face.dataset.rtAvatarShape='round';
      face.textContent=String(item.authorHandle||item.authorName||'?').charAt(0).toUpperCase();
      if(item.authorAvatar){
        const avatar=new Image();avatar.alt='';avatar.addEventListener('load',()=>face.replaceChildren(avatar),{once:true});avatar.src=item.authorAvatar;
      }
      link.append(face);
      const name=document.createElement('span');name.dataset.rtNameOwner=String(item.authorId||item.authorHandle||'');name.textContent=(reply?'↳ ':'')+'@'+(item.authorHandle||item.authorName||'Member');link.append(name);
      const p=document.createElement('p');p.textContent=item.text;
      el.append(link,p);
      if(item.gifUrl){
        const pic=new Image();pic.loading='lazy';pic.alt='GIF';pic.src=item.gifUrl;el.append(pic);
      }
      if(item.pinned)link.append(' · 📌 Pinned');
      if(reply)el.className='feed-reply';
      controls(el,item,root);
      if(!reply&&root.replies?.length){
        const toggleThread=document.createElement('button');toggleThread.type='button';toggleThread.className='rt-thread-toggle';
        const key=String(root.id),open=expandedReplies.has(key),count=root.replies.length;
        toggleThread.textContent=(open?'Hide ':'Show ')+count+(count===1?' reply':' replies');toggleThread.setAttribute('aria-expanded',String(open));
        toggleThread.onclick=()=>{if(open)expandedReplies.delete(key);else expandedReplies.add(key);paint();};el.append(toggleThread);
      }
      list.append(el);
    }
    toggle.hidden=roots.length<=7;
    toggle.textContent=expanded?'Show fewer':'Show '+(roots.length-7)+' more';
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
    await change(async()=>{
      await postRequest(url,{text,gifUrl:gif.value});
      input.value='';gif.clear();
    });
  };
  try{await refresh();submit.disabled=false;}
  catch{status.textContent='Could not load comments. Close and try again.'}
}

const search = document.getElementById('postSearch');
const sort = document.getElementById('postSort');
const tagSelect = document.getElementById('feedPostTagSelect');
const PT = window.RosethornPostTags;
let entries=[],loadRevision=0;
function makeFeedEntry({author,post,authorAvatar}){
  const card=renderFeedPost(author,post,authorAvatar);
  return {post,card,text:card.textContent.toLowerCase(),date:Date.parse(post.createdAt)||0};
}
function updateFeed() {
  const query=search.value.trim().toLowerCase(),activeTag=tagSelect?.value||'all';
  const visible=entries.filter(entry=>Routes.matches([entry.text],query)&&(!PT||PT.matchesCoreFilter(entry.post,activeTag)));
  visible.sort((a,b)=>{
    if(sort.value==='old')return a.date-b.date;
    if(sort.value==='popular'){
      const popA=Number(a.post.likesCount||0)+Number(a.post.commentsCount||0);
      const popB=Number(b.post.likesCount||0)+Number(b.post.commentsCount||0);
      return (popB-popA)||(b.date-a.date);
    }
    const key={likes:'likesCount',comments:'commentsCount'}[sort.value];
    return (key&&(Number(b.post[key]||0)-Number(a.post[key]||0)))||b.date-a.date;
  });
  feed.replaceChildren(...visible.map(entry=>entry.card));
  feedStatus.textContent=visible.length?'':(query||activeTag!=='all')?'No matching posts.':'No posts yet.';
}
search.addEventListener('input',updateFeed);
sort.addEventListener('change',updateFeed);
tagSelect?.addEventListener('change',updateFeed);
async function loadFollowingPosts(){
  const rev=++loadRevision;
  try{
    const response=await fetch('/api/me/feed',{credentials:'include'});
    if(!response.ok)throw Object.assign(Error('Feed unavailable'),{status:response.status});
    const rows=await response.json();
    if(rev!==loadRevision)return;
    const fresh=rows.map(makeFeedEntry);
    // Keep an acknowledged just-published post if the subsequent read is momentarily stale.
    for(const entry of entries)if(entry.justPublished&&!fresh.some(x=>x.post.id===entry.post.id))fresh.push(entry);
    entries=fresh;updateFeed();
  }catch(error){
    if(rev!==loadRevision)return;
    if(error.status===401){
      const signIn=document.createElement('a');signIn.href='index.html?auth=login';signIn.textContent='Sign in to see your feed.';feedStatus.replaceChildren(signIn);
    }else if(!entries.length)feedStatus.textContent='Could not load your feed. Refresh to try again.';
  }
}
window.addEventListener('rt-feed-published',event=>{
  const data=event.detail;
  if(!data?.post?.id)return;
  entries=entries.filter(x=>x.post.id!==data.post.id);
  const entry=makeFeedEntry(data);entry.justPublished=true;entries.unshift(entry);
  // Reveal the new post immediately, even when a previous filter would hide it.
  search.value='';sort.value='new';if(tagSelect)tagSelect.value='all';
  window.RosethornCustomSelect?.sync(sort);if(tagSelect)window.RosethornCustomSelect?.sync(tagSelect);
  updateFeed();loadFollowingPosts();
});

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
