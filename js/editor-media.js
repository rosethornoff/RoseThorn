/* Shared image and link tools for rich text editors. */
(()=>{
  const fields='#bioVisualEditor,#bioHtmlEditor,#postEditor,.inline-rich-editor',bioFields='#bioVisualEditor,#bioHtmlEditor';
  const ranges=new WeakMap(),images=new WeakMap();
  const validLink=value=>{const s=value.trim();if(!/^https?:\/\/[^\s"'<>]+$/i.test(s))return '';try{return new URL(s).href}catch{return ''}};
  const validImage=value=>/^(https:\/\/[^\s"'<>]+|data:image\/(?:jpeg|png|gif|webp);base64,[a-z0-9+/=]+)$/i.test(value);
  const html=f=>f.tagName==='TEXTAREA';
  const inside=(f,n)=>!!n&&(n===f||f.contains(n));
  function capture(f){
    if(html(f))return {start:f.selectionStart,end:f.selectionEnd};
    const s=getSelection();
    if(s?.rangeCount&&inside(f,s.anchorNode)&&inside(f,s.focusNode)){const r=s.getRangeAt(0).cloneRange();ranges.set(f,r);return r}
    const saved=ranges.get(f);if(saved&&inside(f,saved.startContainer)&&inside(f,saved.endContainer))return saved.cloneRange();
    const r=document.createRange();r.selectNodeContents(f);r.collapse(false);return r;
  }
  function restore(f,r){f.focus({preventScroll:true});const s=getSelection();s.removeAllRanges();s.addRange(r)}
  function changed(f){f.dispatchEvent(new Event('input',{bubbles:true}))}
  function insert(f,r,node){
    if(html(f)){f.setRangeText(node.outerHTML,r.start,r.end,'end');changed(f);return}
    restore(f,r);r.deleteContents();r.insertNode(node);r.setStartAfter(node);r.collapse(true);restore(f,r);changed(f);
  }
  function selectImage(f,img){
    const old=images.get(f);if(old&&old!==img)old.classList.remove('rt-editor-image-selected');
    if(img){images.set(f,img);img.classList.add('rt-editor-image-selected')}else images.delete(f);
  }
  function selectedImage(f){const post=window.RosethornPostImages?.getImage(f),bio=images.get(f);return post||(bio&&f.contains(bio)?bio:null)}
  function clipboardImage(e){return [...(e.clipboardData?.files||[])].find(f=>f.type.startsWith('image/'))||[...(e.clipboardData?.items||[])].find(f=>f.kind==='file'&&f.type.startsWith('image/'))?.getAsFile()}
  async function prepare(file){if(!file||!file.type.startsWith('image/'))throw Error('Choose an image.');if(file.size>5*1024*1024)throw Error('Image must be 5 MB or smaller.');const src=await RT.prepareImage(file,1600);if(!validImage(src))throw Error('Unsupported image.');return src}
  async function fromURL(value){if(!validImage(value.trim()))throw Error('Enter a valid HTTPS image URL.');try{return await RT.resolveImage(value.trim())}catch{throw Error('Could not load the image. Check the URL.')}}
  function picture(src){const img=document.createElement('img');img.src=src;img.alt='';img.style.maxWidth='100%';img.style.height='auto';return img}
  function dialog(title,markup,apply){
    const d=document.createElement('dialog');d.className='rt-editor-media-dialog';
    d.innerHTML='<form method="dialog"><header><strong></strong><button type="button" class="rt-editor-media-close" aria-label="Close">×</button></header><div class="rt-editor-media-body">'+markup+'<p class="rt-editor-media-status" role="status" hidden></p></div><footer><button type="button" data-media-cancel>Cancel</button><button type="submit" class="rt-editor-media-apply">Apply</button></footer></form>';
    d.querySelector('strong').textContent=title;document.body.append(d);
    const status=d.querySelector('.rt-editor-media-status'),submit=d.querySelector('[type=submit]');
    const message=(value,error=false)=>{status.textContent=value;status.hidden=!value;status.classList.toggle('is-error',error)};
    d.querySelector('.rt-editor-media-close').onclick=d.querySelector('[data-media-cancel]').onclick=()=>d.close();
    d.addEventListener('close',()=>d.remove(),{once:true});
    d.addEventListener('submit',async e=>{e.preventDefault();if(submit.disabled)return;submit.disabled=true;message('');try{await apply(d);d.close()}catch(err){message(err?.message||'Something went wrong.',true)}finally{submit.disabled=false}});
    d.showModal();return {d,message};
  }
  function openImage(f){
    if(!f)return;const range=capture(f);let pending=null;
    const {d,message}=dialog('Insert image','<label>Image URL<input type="url" data-media-url placeholder="https://…" autocomplete="off"></label><label>Or upload from your device<input type="file" accept="image/*" data-rt-editor-file></label><button type="button" data-media-paste>Paste image</button><p class="rt-editor-media-hint">You can also paste an image directly into the editor.</p>',async d=>{
      const src=pending?await prepare(pending):await fromURL(d.querySelector('[data-media-url]').value);insert(f,range,picture(src));
    });
    const input=d.querySelector('[data-rt-editor-file]'),url=d.querySelector('[data-media-url]');
    function choose(file){if(!file)return;pending=file;url.value='';message(file.name||'Image from clipboard')}
    input.onchange=()=>choose(input.files[0]);url.oninput=()=>{pending=null;input.value='';message('')};
    d.addEventListener('paste',e=>{const file=clipboardImage(e);if(file){e.preventDefault();e.stopPropagation();choose(file)}});
    d.querySelector('[data-media-paste]').onclick=async()=>{
      try{const items=await navigator.clipboard.read();for(const item of items){const type=item.types.find(t=>t.startsWith('image/'));if(type){const blob=await item.getType(type);choose(new File([blob],'Clipboard image',{type}));return}}message('Clipboard contains no image.',true)}
      catch{message('Use Ctrl+V or your device’s Paste action in this window or editor.')}
    };
  }
  function anchorAt(f,r){
    if(html(f))return null;
    const node=r.startContainer,element=node.nodeType===1?node:node.parentElement;
    const anchor=element?.closest('a[href]');return anchor&&f.contains(anchor)?anchor:null;
  }
  function openLink(f,img){
    if(!f)return;img=img||selectedImage(f);const range=capture(f),existing=img?img.closest('a[href]'):anchorAt(f,range);
    const {d}=dialog(img?'Image link':'Insert link','<label>Link URL<input type="url" data-media-link placeholder="https://…" autocomplete="off"></label>'+(existing?'<button type="button" data-media-unlink>Remove link</button>':''),async d=>{
      const href=validLink(d.querySelector('[data-media-link]').value);if(!href)throw Error('Enter a valid HTTP or HTTPS link.');
      const a=existing||document.createElement('a');a.href=href;a.target='_blank';a.rel='noopener noreferrer';
      if(img&&f.contains(img)){if(!existing){img.before(a);a.append(img)}changed(f);return}
      if(html(f)){const value=f.value.slice(range.start,range.end);a.textContent=value||href;f.setRangeText(value?'<a href="'+a.getAttribute('href').replaceAll('&','&amp;')+'" target="_blank" rel="noopener noreferrer">'+value+'</a>':a.outerHTML,range.start,range.end,'end');changed(f);return}
      if(existing&&range.collapsed){changed(f);return}
      restore(f,range);
      if(range.collapsed){a.textContent=href;insert(f,range,a);return}
      // A modal makes its underlying editor inert. Restore editable selection
      // after closing before performing the formatting command.
      d.close();restore(f,range);document.execCommand('createLink',false,href);
      f.querySelectorAll('a[href]').forEach(node=>{if(node.href===href){node.target='_blank';node.rel='noopener noreferrer'}});
      changed(f);
    });
    d.querySelector('[data-media-link]').value=existing?.getAttribute('href')||'';
    const unlink=d.querySelector('[data-media-unlink]');
    if(unlink)unlink.onclick=()=>{if(existing?.isConnected){existing.replaceWith(...existing.childNodes);changed(f)}d.close()};
  }
  document.addEventListener('selectionchange',()=>{const n=getSelection()?.anchorNode,f=(n?.nodeType===1?n:n?.parentElement)?.closest(fields);if(f&&!html(f))capture(f)});
  document.addEventListener('pointerdown',e=>{
    const button=e.target.closest?.('[data-post-link],#openLinkBarBtn,#openImgBarBtn');if(!button)return;
    const f=button.matches('[data-post-link]')?(button.closest('[data-inline-editor]')?.querySelector('.inline-rich-editor')||document.getElementById('postEditor')):document.getElementById('bioVisualEditor');
    if(f&&!html(f))capture(f);e.preventDefault();
  },true);
  document.addEventListener('click',e=>{
    const button=e.target.closest?.('[data-post-link]');
    if(button){e.preventDefault();const f=button.closest('[data-inline-editor]')?.querySelector('.inline-rich-editor')||document.getElementById('postEditor');if(f)openLink(f);return}
    const f=e.target.closest?.('#bioVisualEditor');
    if(f){const img=e.target.closest('img');if(img){e.preventDefault();selectImage(f,img)}else selectImage(f,null)}
  },true);
  window.addEventListener('paste',e=>{
    const f=e.target.closest?.(bioFields),file=clipboardImage(e);if(!f||!file)return;
    e.preventDefault();e.stopImmediatePropagation();const range=capture(f);
    prepare(file).then(src=>insert(f,range,picture(src))).catch(err=>RT.ask?.('Unable to paste image',err?.message||'Choose an image under 5 MB.','OK'));
  },true);
  window.RTEditorMedia={openImage,openLink};
})();