/* Shared image and link tools for rich text editors. */
(()=>{
  const fields='#bioVisualEditor,#bioHtmlEditor,#postEditor,.inline-rich-editor',postFields='#postEditor,.inline-rich-editor';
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
    if(!f?.isConnected)return;
    if(html(f)){f.setRangeText(node.outerHTML,Math.min(r.start,f.value.length),Math.min(r.end,f.value.length),'end');f.focus({preventScroll:true});changed(f);return}
    if(!r||!inside(f,r.startContainer)||!inside(f,r.endContainer)){r=document.createRange();r.selectNodeContents(f);r.collapse(false)}
    // Mutate the saved range before focusing; focusing a modal's underlying editor can reset the caret.
    r.deleteContents();r.insertNode(node);r.setStartAfter(node);r.collapse(true);restore(f,r);changed(f);
  }
  function selectImage(f,img){
    const old=images.get(f);if(old&&old!==img)old.classList.remove('rt-editor-image-selected');
    if(img){images.set(f,img);img.classList.add('rt-editor-image-selected')}else images.delete(f);
  }
  function selectedImage(f){const post=window.RosethornPostImages?.getImage(f),bio=images.get(f);return post||(bio&&f.contains(bio)?bio:null)}
  const imageFile=f=>f&&(f.type.startsWith('image/')||/\.(?:png|jpe?g|gif|webp|bmp|avif)$/i.test(f.name||''));
  function clipboardImage(e){
    const data=e.clipboardData;
    return [...(data?.files||[])].find(imageFile)||[...(data?.items||[])].filter(f=>f.kind==='file').map(f=>f.getAsFile()).find(imageFile);
  }
  function clipboardURL(e){
    // Browsers sometimes provide a copied picture as HTML instead of a file.
    const raw=e.clipboardData?.getData('text/html');if(!raw)return '';
    const doc=new DOMParser().parseFromString(raw,'text/html'),imgs=doc.body.querySelectorAll('img');
    if(imgs.length!==1||doc.body.textContent.trim())return '';
    const src=imgs[0].getAttribute('src')||'';return validImage(src)?src:'';
  }
  const gifURL=src=>/^data:image\/gif[;,]|\.gif(?:[?#]|$)|[?&](?:format|fm)=gif(?:[&#]|$)/i.test(src);
  async function prepare(file,gif=false,approvedOnly=false){
    if(!imageFile(file))throw Error('Choose an image.');
    if(approvedOnly&&(file.type==='image/gif'||/\.gif$/i.test(file.name||'')||/^GIF8[79]a$/.test(new TextDecoder().decode(await file.slice(0,6).arrayBuffer()))))throw Error('Choose GIFs from the approved gallery.');
    if(gif&&file.type!=='image/gif'&&!/\.gif$/i.test(file.name||''))throw Error('Choose a GIF file.');
    if(file.size>5*1024*1024){
      // A screenshot often arrives as an oversized uncompressed PNG. Resize still screenshots locally.
      if(gif||file.type==='image/gif'||file.size>30*1024*1024||!/^image\/(?:png|jpeg|bmp|webp)$/.test(file.type))throw Error('Image must be 5 MB or smaller.');
      if(['image/png','image/webp'].includes(file.type)){
        const marks=new TextDecoder('latin1').decode(await file.slice(0,65536).arrayBuffer());
        if(marks.includes(file.type==='image/png'?'acTL':'ANIM'))throw Error('Animated images must be 5 MB or smaller.');
      }
      const url=URL.createObjectURL(file);
      try{
        const img=new Image();img.src=url;await img.decode();
        const scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));
        const c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale));
        c.getContext('2d').drawImage(img,0,0,c.width,c.height);
        file=await new Promise(resolve=>c.toBlob(resolve,'image/webp',.84));if(!file)throw Error('Could not resize the image.');
      }finally{URL.revokeObjectURL(url)}
    }
    const src=await RT.prepareImage(file,1600);if(!validImage(src))throw Error('Unsupported image.');return src;
  }
  async function fromURL(value,gif=false,approvedOnly=false){
    const raw=String(value||'').trim();
    const embedded=raw.match(/\[img\](https:\/\/[^\s\[]+)\[\/img\]/i)||raw.match(/<img\b[^>]*?\bsrc=["'](https:\/\/[^"'<>\s]+)["']/i);
    const src=embedded?embedded[1].replaceAll('&amp;','&'):raw;
    if(!validImage(src))throw Error('Enter a valid HTTPS image URL.');
    if(approvedOnly&&(gif||gifURL(src))){if(await RT.isApprovedGif(src))return src;throw Error('Choose GIFs from the approved gallery.');}
    let resolved;try{resolved=await RT.resolveImage(src)}catch{throw Error('Could not load the image. Use a direct image link.')}
    if(approvedOnly&&gifURL(resolved)){if(await RT.isApprovedGif(resolved))return resolved;throw Error('Choose GIFs from the approved gallery.');}
    if(approvedOnly&&/^https:\/\//i.test(resolved)){const response=await fetch(resolved,{method:'HEAD',credentials:'omit',signal:AbortSignal.timeout?.(2500)}).catch(()=>null);if(response&&/^image\/gif\b/i.test(response.headers.get('content-type')||'')&&!await RT.isApprovedGif(resolved))throw Error('Choose GIFs from the approved gallery.');}
    if(/^data:image\/gif;base64,/i.test(resolved)&&resolved.length>6990530)throw Error('GIF must be 5 MB or smaller.');
    // For newly entered GIF URLs verify bytes before attaching; no CORS bypass.
    if((gif||/\.gif(?:[?#]|$)|[?&]format=gif\b/i.test(resolved))&&/^https:\/\//i.test(resolved)){
      let response;try{response=await fetch(resolved,{credentials:'omit',signal:AbortSignal.timeout?.(15000)})}catch{throw Error('Cannot verify GIF size from this link. Upload the GIF file (up to 5 MB) instead.')}
      if(!response.ok)throw Error('Could not verify GIF size. Upload the file instead.');
      const len=Number(response.headers.get('content-length'));if(len>5242880){response.body?.cancel();throw Error('GIF must be 5 MB or smaller.')}
      const reader=response.body?.getReader();let size=0;if(!reader)throw Error('Cannot verify GIF size.');
      try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>5242880)throw Error('GIF must be 5 MB or smaller.')}}finally{reader.cancel().catch(()=>{})}
    }
    return resolved;
  }
  function picture(src,f,gif=false){
    const img=document.createElement('img');img.src=src;img.alt=gif||/^data:image\/gif;|\.gif(?:[?#]|$)|[?&]format=gif\b/i.test(src)?'GIF':'';
    img.referrerPolicy='no-referrer';img.style.maxWidth='100%';img.style.height='auto';
    if(f.matches(postFields)){img.style.display='block';img.style.width='100%';img.style.marginLeft='0';img.style.marginRight='auto'}
    return img;
  }
  const scriptImageCrop=f=>document.body.classList.contains('rt-create-script')&&f.matches('#bioVisualEditor,#bioHtmlEditor');
  async function insertMedia(f,r,source,gif=false){
    if(typeof source!=='string'&&!gif&&scriptImageCrop(f)&&window.RTImageCrop){
      if(source.size>30*1024*1024)throw Error('Choose an image under 30 MB.');
      source=await window.RTImageCrop(source);if(!source)return null;
    }
    const approvedOnly=f.matches(postFields);
    const src=typeof source==='string'?await fromURL(source,gif,approvedOnly):await prepare(source,gif,approvedOnly);
    if(!f.isConnected)return;const node=picture(src,f,gif);insert(f,r,node);
    return node;
  }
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
  function pickImage({gif=false,saved=false,cropImage=false,approvedOnly=false,anchor,apply}={}){
    if(gif&&approvedOnly)return RTGifGallery.open(anchor||document.activeElement,apply);
    let pending=null;
    const label=gif?'GIF':'image';
    const {d,message}=dialog('Insert '+label,'<label>'+label.charAt(0).toUpperCase()+label.slice(1)+' URL<input type="text" inputmode="url" data-media-url placeholder="https://…" autocomplete="off"></label><label>Or upload from your device<input type="file" accept="'+(gif?'image/gif,.gif':'image/*')+'" data-rt-editor-file></label><button type="button" data-media-paste>Paste '+label+'</button><div class="rt-editor-media-preview" hidden><img alt="Selected image"></div>'+(saved?'<section class="rt-editor-saved-media"><strong>Saved GIFs</strong><div data-media-saved>Loading…</div></section>':'')+'<p class="rt-editor-media-hint">Ctrl+V also works directly in the editor.</p>',async d=>{
      let chosen=pending;
      if(chosen&&cropImage&&!gif&&window.RTImageCrop){
        if(chosen.size>30*1024*1024)throw Error('Choose an image under 30 MB.');
        chosen=await window.RTImageCrop(chosen);
        if(!chosen)throw Error('Crop cancelled. Choose an image or close this window.');
      }
      const src=chosen?await prepare(chosen,gif,approvedOnly):await fromURL(d.querySelector('[data-media-url]').value,gif,approvedOnly);
      if(!d.open)return;d.close();await apply?.(src);
    });
    const input=d.querySelector('[data-rt-editor-file]'),url=d.querySelector('[data-media-url]'),preview=d.querySelector('.rt-editor-media-preview'),pic=preview.firstElementChild;
    let objectURL='';
    function release(){if(objectURL){URL.revokeObjectURL(objectURL);objectURL=''}}
    function show(src){release();preview.hidden=!src;if(src)pic.src=src;else pic.removeAttribute('src')}
    function choose(file){if(!file)return;pending=file;url.value='';show('');objectURL=URL.createObjectURL(file);pic.src=objectURL;preview.hidden=false;message(file.name||'Image from clipboard')}
    function chooseURL(src){pending=null;input.value='';url.value=src;show(src);message('')}
    input.onchange=()=>choose(input.files[0]);url.oninput=()=>{pending=null;input.value='';show(validImage(url.value.trim())?url.value.trim():'');message('')};
    d.addEventListener('close',release,{once:true});
    d.addEventListener('paste',e=>{const file=clipboardImage(e),src=clipboardURL(e);if(file||src){e.preventDefault();e.stopPropagation();file?choose(file):chooseURL(src)}});
    d.querySelector('[data-media-paste]').onclick=async()=>{
      if(window.RTImageSource?.open(input,{clipboard:true}))return;
      try{const items=await navigator.clipboard.read();for(const item of items){const type=item.types.find(t=>t.startsWith('image/'));if(type){const blob=await item.getType(type);choose(new File([blob],'Clipboard image',{type}));return}}message('Clipboard contains no image.',true)}
      catch{message('Use Ctrl+V or your device’s Paste action in this window or editor.')}
    };
    if(saved){
      const grid=d.querySelector('[data-media-saved]');
      RT.gifs().then(rows=>{if(!d.isConnected)return;grid.textContent=rows.length?'':'No saved GIFs yet.';for(const row of rows){if(!validImage(row.src))continue;const btn=document.createElement('button'),img=new Image();btn.type='button';img.src=row.src;img.alt='Choose GIF';img.loading='lazy';btn.append(img);btn.onclick=()=>chooseURL(row.src);grid.append(btn)}}).catch(()=>{grid.textContent='Could not load saved GIFs.'});
    }
    return d;
  }
  function openImage(f,{gif=false,anchor}={}){
    if(!f)return;const range=capture(f);window.RosethornPostImages?.clear();
    return pickImage({gif,saved:gif,cropImage:scriptImageCrop(f),approvedOnly:f.matches(postFields),anchor,apply:src=>{if(!f.isConnected)return;const node=picture(src,f,gif);insert(f,range,node);if(f.matches(postFields))window.RosethornPostImages?.select(f,node)}});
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
    const button=e.target.closest?.('[data-post-link],[data-post-image],[data-post-gif-insert],#openLinkBarBtn,#openImgBarBtn');if(!button)return;
    const f=button.matches('[data-post-link],[data-post-image],[data-post-gif-insert]')?(button.closest('[data-inline-editor]')?.querySelector('.inline-rich-editor')||document.getElementById('postEditor')):document.getElementById('bioVisualEditor');
    if(f&&!html(f))capture(f);e.preventDefault();
  },true);
  document.addEventListener('click',e=>{
    const button=e.target.closest?.('[data-post-link],[data-post-image],[data-post-gif-insert]');
    if(button){e.preventDefault();const f=button.closest('[data-inline-editor]')?.querySelector('.inline-rich-editor')||document.getElementById('postEditor');if(f){if(button.matches('[data-post-link]'))openLink(f);else openImage(f,{gif:button.hasAttribute('data-post-gif-insert'),anchor:button})}return}
    const f=e.target.closest?.('#bioVisualEditor');
    if(f){const img=e.target.closest('img');if(img){e.preventDefault();selectImage(f,img)}else selectImage(f,null)}
  },true);
  function fieldFrom(e){
    const direct=e.target.closest?.(fields)||document.activeElement?.closest?.(fields);
    if(direct)return direct;
    if(e.target!==document.body&&e.target!==document.documentElement)return null;
    const n=getSelection()?.anchorNode;return (n?.nodeType===1?n:n?.parentElement)?.closest(fields);
  }
  function failed(err){RT.ask?.('Unable to insert image',err?.message||'Choose an image under 5 MB.','OK')}
  window.addEventListener('paste',e=>{
    if(e.target.closest?.('.rt-editor-media-dialog'))return;
    const f=fieldFrom(e),file=clipboardImage(e),src=clipboardURL(e);
    if(!f||(!file&&!src))return;
    e.preventDefault();e.stopImmediatePropagation();const range=capture(f);
    insertMedia(f,range,file||src).catch(failed);
  },true);
  window.addEventListener('drop',e=>{
    const f=e.target.closest?.(fields),files=[...(e.dataTransfer?.files||[])].filter(imageFile);
    if(!f||!files.length)return;
    e.preventDefault();e.stopImmediatePropagation();f.classList.remove('drag-over');
    const range=document.caretRangeFromPoint?.(e.clientX,e.clientY)||capture(f);
    (async()=>{let r=range;for(const file of files){const node=await insertMedia(f,r,file);if(node&&!html(f)){r=document.createRange();r.setStartAfter(node);r.collapse(true)}else r=capture(f)}})().catch(failed);
  },true);
  const markupLength=raw=>String(raw||'').replace(/data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=]+/gi,'[embedded image]').length;
  const bioWithinLimits=raw=>String(raw||'').length<=10000000&&markupLength(raw)<=120000;
  window.RTEditorMedia={openImage,openLink,pickImage,insertMedia:(f,source,gif=false)=>insertMedia(f,capture(f),source,gif),clipboardImage,markupLength,bioWithinLimits};
})();
