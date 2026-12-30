/* Inline image selection, responsive sizing and native post toolbar alignment. */
(() => {
  const editors='#postEditor,.inline-rich-editor';
  const alignment={justifyLeft:'left',justifyCenter:'center',justifyRight:'right',justifyFull:'left'};
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  let current=null, panel, handle, pendingFrame=0, drag=null, observer=null;
  function toolbarArea(field){return field.closest('[data-inline-editor]')||field.closest('#postComposer')||document.getElementById('postComposer')}
  function alignmentOf(img){
    const ml=img.style.marginLeft,mr=img.style.marginRight;
    if(ml==='auto')return mr==='auto'?'center':'right';
    if(ml==='0px'||ml==='0'||mr==='auto')return 'left';
    const parent=img.parentElement?.closest('p,div,td,th,li');
    const align=parent&&getComputedStyle(parent).textAlign;
    return ['center','right'].includes(align)?align:'left';
  }
  function sizeOf(img){const width=img.style.width;return !width||width==='auto'?'original':width}
  function isSelected(field){return !!current&&current.field===field&&current.image.isConnected&&field.contains(current.image)}
  function reflect(field){
    if(!isSelected(field))return false;
    const mode=alignmentOf(current.image),size=sizeOf(current.image);
    toolbarArea(field)?.querySelectorAll('[data-format^="justify"],[data-inline-format^="justify"],[data-post-link]').forEach(button=>{
      const cmd=button.dataset.format||button.dataset.inlineFormat;
      button.setAttribute('aria-pressed',String(cmd!=='justifyFull'&&alignment[cmd]===mode));
    });
    panel?.querySelectorAll('[data-image-align]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.imageAlign===mode)));
    panel?.querySelectorAll('[data-image-size]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.imageSize===size)));
    return true;
  }
  function changed(){
    if(!current)return;
    current.field.dispatchEvent(new Event('input',{bubbles:true}));
    reflect(current.field);schedule();
  }
  function setAlign(align){
    if(!current)return;
    const img=current.image;
    img.style.display='block';
    img.style.marginLeft=align==='left'?'0':'auto';
    img.style.marginRight=align==='right'?'0':'auto';
    changed();
  }
  function setWidth(width){
    if(!current)return;
    const img=current.image;
    img.style.display='block';img.style.width=width;img.style.maxWidth='100%';img.style.height='auto';
    changed();
  }
  function applyFormat(field,command){
    if(!isSelected(field)||!alignment[command])return false;
    setAlign(alignment[command]);return true;
  }
  function clear(){
    if(current)current.image.classList.remove('rt-post-image-selected');
    current=null;drag=null;observer?.disconnect();observer=null;
    panel?.remove();handle?.remove();panel=null;handle=null;
    if(pendingFrame){cancelAnimationFrame(pendingFrame);pendingFrame=0}
  }
  function removeImage(){
    if(!current)return;
    const {field,image}=current; const range=document.createRange();
    const group=image.closest('[data-rt-post-gallery]'),tile=image.closest('[data-rt-gallery-item]');
    const link=image.parentElement?.matches('a')&&image.parentElement.textContent.trim()===''?image.parentElement:null;
    const node=tile||link||image;
    if(group)range.setStartAfter(group);else range.setStartBefore(node);range.collapse(true);
    clear();node.remove();const selection=getSelection();
    if(selection&&document.activeElement===field){selection.removeAllRanges();selection.addRange(range);}
    field.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function availableWidth(image,field){
    let el=image.parentElement;
    // The width percentage belongs to the nearest actual containing block,
    // including the content area of a table cell, never the entire viewport.
    while(el&&el!==field&&['inline','contents'].includes(getComputedStyle(el).display))el=el.parentElement;
    el=el||field;
    const css=getComputedStyle(el);
    return Math.max(1,el.clientWidth-(parseFloat(css.paddingLeft)||0)-(parseFloat(css.paddingRight)||0));
  }
  function position(){
    pendingFrame=0;
    if(!current)return;
    const {field,image}=current;
    if(!image.isConnected||!field.contains(image)||!field.getClientRects().length){clear();return}
    const box=image.getBoundingClientRect(),editor=field.getBoundingClientRect(),viewport=window.visualViewport;
    const x=viewport?.offsetLeft||0,y=viewport?.offsetTop||0;
    const screenWidth=x+(viewport?.width||innerWidth),screenHeight=y+(viewport?.height||innerHeight);
    const clip=image.closest('[data-rt-gallery-track]')?.getBoundingClientRect();
    const visibleLeft=Math.max(x,editor.left,box.left,clip?.left??-Infinity),visibleRight=Math.min(screenWidth,editor.right,box.right,clip?.right??Infinity);
    const visibleTop=Math.max(y,editor.top,box.top,clip?.top??-Infinity),visibleBottom=Math.min(screenHeight,editor.bottom,box.bottom,clip?.bottom??Infinity);
    const visible=visibleLeft<visibleRight&&visibleTop<visibleBottom;
    panel.hidden=!visible;
    if(!visible){handle.hidden=true;return}
    const dim=panel.getBoundingClientRect();
    const top=visibleTop-dim.height-7;
    // Stay beside the selected image, but do not clip the controls on a phone
    // or when a tall image scrolls inside the editor.
    panel.style.left=clamp((visibleLeft+visibleRight-dim.width)/2,x+6,Math.max(x+6,screenWidth-dim.width-6))+'px';
    const below=visibleBottom+7;
    panel.style.top=clamp(top>=y+8?top:below+dim.height<=screenHeight?below:visibleTop+36,y+8,Math.max(y+8,screenHeight-dim.height-8))+'px';
    const rightAligned=alignmentOf(image)==='right',edge=rightAligned?box.left:box.right;
    handle.classList.toggle('is-left',rightAligned);
    handle.hidden=!drag&&(edge<visibleLeft-1||edge>visibleRight+1||box.bottom<visibleTop||box.bottom>visibleBottom+1);
    handle.style.left=clamp(edge-16,x,Math.max(x,screenWidth-32))+'px';
    handle.style.top=clamp(box.bottom-16,y,Math.max(y,screenHeight-32))+'px';
  }
  function schedule(){if(current&&!pendingFrame)pendingFrame=requestAnimationFrame(position)}
  function makeButton(label,content,dataset,value){
    const b=document.createElement('button');b.type='button';b.title=label;b.setAttribute('aria-label',label);
    if(dataset){b.dataset[dataset]=value;b.setAttribute('aria-pressed','false')}
    if(typeof content==='string')b.textContent=content;else if(content)b.append(content);
    return b;
  }
  function divider(){const el=document.createElement('span');el.className='rt-image-divider';el.setAttribute('aria-hidden','true');return el}
  function select(field,image){
    if(!field?.isContentEditable||!image||!field.contains(image))return;
    if(current?.image===image){schedule();return}
    clear();current={field,image};image.classList.add('rt-post-image-selected');
    panel=document.createElement('div');panel.className='rt-image-toolbar';panel.setAttribute('role','toolbar');panel.setAttribute('aria-label','Image formatting');
    const area=toolbarArea(field);
    for(const [command,label] of [['justifyLeft','Left'],['justifyCenter','Center'],['justifyRight','Right']]){
      const icon=area?.querySelector('[data-format="'+command+'"] svg,[data-inline-format="'+command+'"] svg')?.cloneNode(true);
      const b=makeButton('Align image '+label.toLowerCase(),icon||label,'imageAlign',alignment[command]);
      b.onclick=()=>setAlign(alignment[command]);panel.append(b);
    }
    panel.append(divider());
    for(const [label,width,title] of [['S','35%','Small image'],['M','65%','Medium image'],['L','100%','Large image'],['1:1','original','Original image size']]){
      const b=makeButton(title,label,'imageSize',width);b.onclick=()=>setWidth(width==='original'?'auto':width);panel.append(b);
    }
    panel.append(divider());
    const trash=makeButton('Remove image','',null);trash.className='rt-image-danger';
    // Use RoseThorn's existing comment/post delete icon, not an external icon.
    if(typeof PC_SVG_TRASH==='string')trash.innerHTML=PC_SVG_TRASH;else trash.textContent='×';
    const link=makeButton('Link image','');link.innerHTML='<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2m3 5a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2"/></svg>';link.onclick=()=>window.RTEditorMedia?.openLink(field,image);panel.append(link);
    trash.onclick=removeImage;panel.append(trash);
    panel.addEventListener('pointerdown',e=>{if(e.target.closest('button'))e.preventDefault()});
    handle=document.createElement('button');handle.type='button';handle.className='rt-image-resize';handle.setAttribute('aria-label','Resize image');handle.title='Drag to resize image; arrow keys adjust width';
    handle.addEventListener('pointerdown',e=>{
      if(!current||e.button!==0)return;
      e.preventDefault();e.stopPropagation();
      const {field,image}=current,mode=alignmentOf(image);
      drag={id:e.pointerId,x:e.clientX,width:image.getBoundingClientRect().width,available:availableWidth(image,field),factor:mode==='right'?-1:mode==='center'?2:1};
      handle.setPointerCapture(e.pointerId);handle.classList.add('is-dragging');
    });
    handle.addEventListener('pointermove',e=>{
      if(!drag||drag.id!==e.pointerId||!current)return;
      const percent=clamp(Math.round((drag.width+(e.clientX-drag.x)*drag.factor)/drag.available*100),10,100);
      setWidth(percent+'%');
    });
    const finish=e=>{if(drag?.id===e.pointerId){drag=null;handle?.classList.remove('is-dragging');schedule()}};
    handle.addEventListener('pointerup',finish);handle.addEventListener('pointercancel',finish);handle.addEventListener('lostpointercapture',finish);
    handle.addEventListener('keydown',e=>{
      if(!current||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-'].includes(e.key))return;
      e.preventDefault();
      const value=current.image.getBoundingClientRect().width/availableWidth(current.image,current.field)*100;
      const direction=['ArrowRight','ArrowUp','+'].includes(e.key)?1:-1;
      setWidth(clamp(Math.round(value)+direction*(e.shiftKey?10:5),10,100)+'%');
    });
    document.body.append(panel,handle);
    if(typeof ResizeObserver!=='undefined'){observer=new ResizeObserver(schedule);observer.observe(image);observer.observe(field)}
    reflect(field);position();
  }
  document.addEventListener('pointerdown',e=>{
    if(!current)return;
    if(panel?.contains(e.target)||handle?.contains(e.target)||e.target===current.image)return;
    const format=e.target.closest('[data-format^="justify"],[data-inline-format^="justify"]');
    if(format&&toolbarArea(current.field)?.contains(format))return;
    clear();
  },true);
  // Prevent a tap on an image from opening the keyboard on mobile. Click
  // remains delegated through the existing post editor event handler.
  document.addEventListener('pointerdown',e=>{if(e.target.matches?.('img')&&e.target.closest(editors))e.preventDefault()},true);
  document.addEventListener('keydown',e=>{
    if(!current)return;
    if(e.key==='Escape'){clear();return}
    if((e.key==='Delete'||e.key==='Backspace')&&(document.activeElement===current.field||document.activeElement===document.body)&&!e.altKey&&!e.ctrlKey&&!e.metaKey){e.preventDefault();removeImage()}
  });
  document.addEventListener('input',e=>{if(current&&current.field===e.target&&!current.image.isConnected)clear()});
  document.addEventListener('scroll',schedule,true);window.addEventListener('resize',schedule);window.visualViewport?.addEventListener('resize',schedule);window.visualViewport?.addEventListener('scroll',schedule);
  window.RosethornPostImages={select,clear,applyFormat,isSelected,reflect,getImage:field=>isSelected(field)?current.image:null};
})();
