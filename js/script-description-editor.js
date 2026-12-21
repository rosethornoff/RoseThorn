// The same visual/HTML Bio workspace used on the script detail page.
window.RTCreateDescriptionEditor=(field)=>{
  let bioMode='visual',inlineBarAction;
  const state={bioHtml:''};
  let changed=false,htmlOnly=false,original={aboutHtml:'',description:''};
  const [bioVisualEditor,bioHtmlEditor,bioSplit,bioModeToggle,bioEditorModeLabel,bioInlineInput,bioInlineBar,bioLivePreview]=
    ['bioVisualEditor','bioHtmlEditor','bioSplit','bioModeToggle','bioEditorModeLabel','bioInlineInput','bioInlineBar','bioLivePreview'].map(id=>document.getElementById(id));
  function syncBioPreview(){
    RTBioPreview.render(state.bioHtml,'<p class="bio-empty-preview">Your description will appear here.</p>');
    field.value=state.bioHtml;
    field.dispatchEvent(new Event('input',{bubbles:true}));
  }
const divider=document.getElementById('bioDivider');
function setSplit(width){
  const value=Math.round(Math.max(25,Math.min(75,width||50)));
  divider.setAttribute('aria-valuenow',value);
  bioSplit.style.setProperty('--left',value+'%');
}
setSplit(50);
divider.onpointerdown=e=>{e.preventDefault();divider.setPointerCapture(e.pointerId)};
divider.onpointermove=e=>{
  if(!divider.hasPointerCapture(e.pointerId))return;
  const rect=bioSplit.getBoundingClientRect();
  setSplit(matchMedia('(max-width:700px)').matches?(e.clientY-rect.top-11)*100/rect.height:(e.clientX-rect.left-6)*100/rect.width);
};
divider.ondblclick=()=>setSplit(50);
divider.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();setSplit(+divider.getAttribute('aria-valuenow')+(['ArrowRight','ArrowDown'].includes(e.key)?3:-3));
};
bioVisualEditor.addEventListener('input', () => {
  changed=true;htmlOnly=false;
  state.bioHtml = RT.bioSource(bioVisualEditor.innerHTML);
  bioHtmlEditor.value = state.bioHtml;
  syncBioPreview();

});

bioHtmlEditor.addEventListener('input', () => {
  changed=true;htmlOnly=true;
  state.bioHtml = bioHtmlEditor.value;
  bioVisualEditor.innerHTML = RT.cleanBio(state.bioHtml);
  syncBioPreview();

});

bioModeToggle.addEventListener('click', () => {
  bioMode = bioMode === 'visual' ? 'html' : 'visual';
  const isHtml = bioMode === 'html';
  document.getElementById('bioToolbar').classList.toggle('raw-mode',isHtml);
  bioModeToggle.classList.toggle('active', isHtml);
  bioModeToggle.textContent = isHtml ? 'Visual' : 'HTML';
  bioEditorModeLabel.textContent = isHtml ? 'Raw HTML / CSS' : 'Visual Editor';
  bioVisualEditor.classList.toggle('hidden', isHtml);
  bioHtmlEditor.classList.toggle('active', isHtml);
  if (isHtml) {
    bioHtmlEditor.value = state.bioHtml;
    bioHtmlEditor.focus();
  } else {
    bioVisualEditor.innerHTML = RT.cleanBio(state.bioHtml);
    bioVisualEditor.focus();
  }
});

const toolbar=document.getElementById('bioToolbar');
const fontList=document.getElementById('bioFont');
for(const font of RT.fonts){
  const opt=new Option(font,font);
  opt.style.fontFamily='"'+font+'"';
  fontList.add(opt);
}
let bioRange;
function rememberBio(){
  const selection=getSelection();
  if(selection.rangeCount&&bioVisualEditor.contains(selection.getRangeAt(0).commonAncestorContainer))
    bioRange=selection.getRangeAt(0).cloneRange();
}
function restoreBio(){
  bioVisualEditor.focus({preventScroll:true});
  if(bioRange&&bioVisualEditor.contains(bioRange.commonAncestorContainer)){
    const selection=getSelection();
    selection.removeAllRanges();
    selection.addRange(bioRange);
  }
}
function formatBio(command,value=null){
  if(bioMode==='html')return;
  restoreBio();
  document.execCommand('styleWithCSS',false,true);
  if(command==='removeFormat')RT.resetFormatting(bioVisualEditor);
  else document.execCommand(command,false,command==='fontName'&&value?'"'+value+'"':value);
  rememberBio();
  bioVisualEditor.dispatchEvent(new Event('input'));
}
toolbar.addEventListener('pointerdown',rememberBio);
toolbar.addEventListener('mousedown',e=>{if(e.target.closest('button'))e.preventDefault()});
bioVisualEditor.addEventListener('keyup',rememberBio);
bioVisualEditor.addEventListener('mouseup',rememberBio);
toolbar.querySelectorAll('[data-cmd]').forEach(btn=>btn.onclick=()=>formatBio(btn.dataset.cmd));
fontList.onchange=()=>{
  if(RT.fonts.includes(fontList.value))formatBio('fontName',fontList.value);
  window.RosethornCustomSelect?.sync(fontList);
};
toolbar.querySelectorAll('[data-color-command]').forEach(input=>{
  const paint=()=>input.parentElement.style.setProperty('--ink',input.value);
  paint();input.oninput=paint;
  input.onchange=()=>formatBio(input.dataset.colorCommand,input.value);
});
document.getElementById('bioHeadingSelect').onchange=e=>formatBio('formatBlock',e.target.value);

function openInlineBar(type) {
  inlineBarAction = type;
  bioInlineInput.value = '';
  bioInlineInput.placeholder = type === 'image' ? 'Paste image URL (https://...)' : 'Paste link URL (https://...)';
  bioInlineBar.classList.add('open');
  bioInlineInput.focus();
}

document.getElementById('openImgBarBtn').addEventListener('click', () => window.RTEditorMedia.openImage(bioMode==='html'?bioHtmlEditor:bioVisualEditor));
document.getElementById('openLinkBarBtn').addEventListener('click', () => window.RTEditorMedia.openLink(bioMode==='html'?bioHtmlEditor:bioVisualEditor));
document.getElementById('bioInlineCancel').addEventListener('click', () => bioInlineBar.classList.remove('open'));

document.getElementById('bioInlineApply').addEventListener('click', () => {
  let url = bioInlineInput.value.trim();
  if(!(inlineBarAction==='image'&&/^data:image\/webp;base64,[a-zA-Z0-9+/=]+$/.test(url))&&!/^https:\/\/[^\s"<>]+$/i.test(url)){window.showToast('Use an HTTPS URL.');return;}
  if (!url) { window.showToast('Please enter a URL'); return; }
  if (bioMode === 'html') {
    const snippet = inlineBarAction === 'image'
      ? `<img src="${url}" alt="Bio image" />`
      : `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`;
    bioHtmlEditor.value += snippet;
    state.bioHtml = bioHtmlEditor.value;
    bioVisualEditor.innerHTML = RT.cleanBio(state.bioHtml);
  } else {
    restoreBio();
    if (inlineBarAction === 'image') {
      document.execCommand('insertImage', false, url);
    } else {
      if(getSelection().isCollapsed){
        const link=document.createElement('a');link.href=url;link.textContent=url;
        document.execCommand('insertHTML',false,link.outerHTML);
      }else document.execCommand('createLink',false,url);
    }
    state.bioHtml = RT.bioSource(bioVisualEditor.innerHTML);
    bioHtmlEditor.value = state.bioHtml;
  }
  changed=true;htmlOnly=bioMode==='html';
  bioInlineBar.classList.remove('open');
  syncBioPreview();

});
const bioFullButton=document.getElementById('expandBioEditor');
function expandEditor(active){
  document.body.classList.toggle('editing-bio',active);
  bioFullButton.textContent=active?'Exit fullscreen':'⛶ Fullscreen';
  bioFullButton.setAttribute('aria-pressed',String(active));
  if(active)(bioMode==='html'?bioHtmlEditor:bioVisualEditor).focus({preventScroll:true});
}
bioFullButton.onclick=()=>expandEditor(!document.body.classList.contains('editing-bio'));
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&document.body.classList.contains('editing-bio')&&!document.querySelector('dialog[open],.rt-picker,.rt-csel-menu.open'))expandEditor(false);
});
const mobileSplit=matchMedia('(max-width:700px)');
function splitOrientation(){
  divider.setAttribute('aria-orientation',mobileSplit.matches?'horizontal':'vertical');
  divider.setAttribute('aria-label',mobileSplit.matches?'Editor height':'Editor width');
}
mobileSplit.onchange=splitOrientation;splitOrientation();
const heightGrip=document.createElement('button');
heightGrip.type='button';heightGrip.id='bioHeightGrip';
heightGrip.setAttribute('aria-label','Resize bio workspace');bioSplit.after(heightGrip);
let gripStart;
heightGrip.onpointerdown=e=>{
  heightGrip.setPointerCapture(e.pointerId);gripStart=bioSplit.offsetHeight-e.clientY;
};
heightGrip.onpointermove=e=>{
  if(heightGrip.hasPointerCapture(e.pointerId))bioSplit.style.height=Math.max(260,gripStart+e.clientY)+'px';
};
heightGrip.onkeydown=e=>{
  if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();bioSplit.style.height=Math.max(260,bioSplit.offsetHeight+(e.key==='ArrowDown'?35:-35))+'px'}
};
  bioVisualEditor.addEventListener('paste',event=>{
    const html=event.clipboardData?.getData('text/html');
    if(!html)return;
    event.preventDefault();
    document.execCommand('insertHTML',false,RT.cleanBio(html));
    bioVisualEditor.dispatchEvent(new Event('input'));
  });
  return {
    set(value,description=''){
      if(bioMode==='html')bioModeToggle.click();
      bioRange=null;bioInlineBar.classList.remove('open');
      const raw=String(value||'');
      if(/<[a-z][^>]*>/i.test(raw))state.bioHtml=RT.bioSource(raw);
      else {
        const box=document.createElement('div');box.textContent=raw;
        state.bioHtml=box.innerHTML.replace(/\r?\n/g,'<br>');
      }
      original={aboutHtml:/<[a-z][^>]*>/i.test(raw)?raw:state.bioHtml,description:String(description||'')};
      changed=false;htmlOnly=!description&&/<[a-z][^>]*>/i.test(raw);
      bioHtmlEditor.value=state.bioHtml;
      bioVisualEditor.innerHTML=RT.cleanBio(state.bioHtml);
      syncBioPreview();
    },
    draft(){
      return {description:htmlOnly?'':(bioVisualEditor.innerText||'').trim().slice(0,500),htmlOnly};
    },
    restore(draft){
      this.set(draft.aboutHtml||'',draft.description||'');
      changed=true;
      htmlOnly=!!draft.htmlOnly;
    },
    payload(){
      if(!changed)return original;
      const aboutHtml=RT.cleanBio(state.bioHtml),box=document.createElement('div');
      box.innerHTML=aboutHtml;box.querySelectorAll('style').forEach(node=>node.remove());
      return {aboutHtml,description:htmlOnly?'':(bioVisualEditor.innerText||box.textContent||'').trim().slice(0,500)};
    }
  };
};
