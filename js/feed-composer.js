// Feed composer uses the same post-content, editor-tools, editor-media, post-tables and post-images modules as profile.
(()=>{
'use strict';
const composer=document.getElementById('postComposer');
if(!composer)return;
const editor=document.getElementById('postEditor'),fileInput=document.getElementById('postFiles'),attachmentTray=document.getElementById('attachmentTray');
const button=document.getElementById('publishPost'),notice=document.getElementById('feedComposerNotice'),status=document.getElementById('feedComposerStatus');
let currentProfile=null,pendingFiles=[],pendingPostTags=[],savedSelection=null,publishing=false;
RTPostPresentation.control(composer.querySelector('.composer-footer-actions')||composer);
function showToast(message){status.textContent=message;}
function escapeHTML(value){return String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);}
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
  document.getElementById('publishPost').disabled = publishing || !currentProfile?.isOwner || (!hasText && pendingFiles.length === 0);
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
  RTPostPresentation.reset(composer);
  editor.innerHTML = '';
  savedSelection = null;
  pendingPostTags = [];
  renderComposerFlairs();
  clearPendingAttachments();
  updatePublishState();
}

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

async function publishPost(){
  if(publishing||!currentProfile?.isOwner)return;
  const contentHtml=sanitizeRichHtml(editor.innerHTML).trim();
  if(!editor.innerText.trim()&&!editor.querySelector('img,table')&&!pendingFiles.length)return;
  publishing=true;button.disabled=true;button.textContent='Publishing…';
  composer.setAttribute('aria-busy','true');composer.inert=true;showToast('');
  try{
    const formData=new FormData();
    formData.append('contentHtml',contentHtml);
    formData.append('postTags',JSON.stringify(pendingPostTags));
    formData.append('imageCarousel',String(RTPostPresentation.enabled(composer)));
    pendingFiles.forEach(item=>formData.append('attachments',item.file,item.file.name));
    const response=await fetch(window.ROSETHORN_API.endpoints.myPosts(),{method:'POST',credentials:'include',headers:{Accept:'application/json'},body:formData});
    if(!response.ok)throw Error('Post request failed: '+response.status);
    const saved=await response.json();
    resetPostComposer();closePostTagsDropdown();window.RosethornPostImages?.clear();
    showToast('Your post has been published.');
    window.dispatchEvent(new CustomEvent('rt-feed-published',{detail:{author:currentProfile.username,authorAvatar:currentProfile.avatarUrl,post:saved}}));
  }catch(error){
    console.error(error);showToast('Could not publish this post. Your draft is still here.');
  }finally{
    publishing=false;composer.inert=false;composer.removeAttribute('aria-busy');button.textContent='＋ Publish post';updatePublishState();
  }
}
document.querySelectorAll('[data-format]').forEach(button => button.addEventListener('mousedown', event => event.preventDefault()));
document.querySelectorAll('[data-format]').forEach(button => button.addEventListener('click', () => execFormat(button.dataset.format)));
editor.addEventListener('click',event=>{const img=event.target.closest('img');if(img){event.preventDefault();window.RosethornPostImages?.select(editor,img);}});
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
  saveEditorSelection();
});
document.addEventListener('change',e=>{
  if(!e.target.matches('.post-font')||!postFonts.includes(e.target.value))return;
  restoreEditorSelection();
  if(!editor.contains(getSelection()?.anchorNode))return;
  document.execCommand('styleWithCSS',false,true);
  document.execCommand('fontName',false,'"'+e.target.value+'"');
  editor.dispatchEvent(new Event('input',{bubbles:true}));
  saveEditorSelection();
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
  const h=postTagsDropdown.offsetHeight||280;
  postTagsDropdown.style.top = Math.max(8,Math.min(rect.bottom+8,innerHeight-h-8))+'px';
}

if (postTagsToggleBtn && postTagsDropdown) {
  if (postTagsDropdown.parentNode !== document.body) {
    document.body.appendChild(postTagsDropdown);
  }
  postTagsToggleBtn.addEventListener('click', e => {
    e.stopPropagation();
    const willOpen = !postTagsDropdown.classList.contains('open');
    if (willOpen) {
      postTagsDropdown.classList.add('open');
      positionPostTagsDropdown();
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

renderComposerFlairs();
async function loadComposer(){
  try{
    const res=await fetch(window.ROSETHORN_API.endpoints.me(),{credentials:'include',headers:{Accept:'application/json'}});
    if(!res.ok)throw Error('Profile unavailable');
    const {user}=await res.json();
    if(!user?.id)throw Error('Profile unavailable');
    currentProfile={...user,isOwner:true};
    const avatar=document.getElementById('composerAvatar');
    avatar.dataset.rtAvatarOwner=String(user.id||user.username||'');avatar.dataset.rtAvatarShape='round';
    avatar.textContent=String(user.displayName||user.username||'?').charAt(0).toUpperCase();
    const src=postImageUrl(user.avatarUrl);
    if(src){const img=new Image();img.src=src;img.alt='';img.onerror=()=>img.remove();avatar.append(img);}
    composer.hidden=false;updatePublishState();
  }catch(error){notice.hidden=false;notice.textContent='Could not load the post editor. Reload to try again.';}
}
loadComposer();
})();

