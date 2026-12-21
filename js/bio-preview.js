// Shared live Bio preview and HTML source picker (character, script, lorebook).
(() => {
  const marker='data-rt-bio-source-index';
  const voidTags=new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
  const rawTags=new Set('script style textarea title xmp iframe noembed noframes noscript plaintext'.split(' '));
  const optionalClose={li:['li'],dt:['dt','dd'],dd:['dt','dd'],p:['p'],option:['option'],tr:['tr'],td:['td','th'],th:['td','th'],thead:['tbody','tfoot'],tbody:['tbody','tfoot']};
  const blockTags=new Set('address article aside blockquote div dl fieldset footer form h1 h2 h3 h4 h5 h6 header hr main nav ol p pre section table ul'.split(' '));

  // Mark original opening tags before HTML parsing. A real tokenizer is needed:
  // quoted > characters, comments, raw-text CSS and repeated sibling tags must
  // not throw off offsets. Markers are only retained in the live preview.
  function markSource(raw){
    const ranges=[],stack=[],edits=[],tagToken=/<(\/?)([a-z][\w:-]*)\b/iy;
    let i=0;
    while(i<raw.length){
      const start=raw.indexOf('<',i);
      if(start<0)break;
      if(raw.startsWith('<!--',start)){
        const end=raw.indexOf('-->',start+4);i=end<0?raw.length:end+3;continue;
      }
      tagToken.lastIndex=start;const m=tagToken.exec(raw);
      if(!m){i=start+1;continue;}
      const tag=m[2].toLowerCase(),closing=m[1]==='/';
      let end=start+m[0].length,quote='';
      for(;end<raw.length;end++){
        const c=raw[end];
        if(quote){if(c===quote)quote='';}
        else if(c==='"'||c==="'")quote=c;
        else if(c==='>')break;
      }
      if(end===raw.length)break;
      i=end+1;
      if(closing){
        for(let j=stack.length-1;j>=0;j--){
          if(stack[j].tag!==tag)continue;
          ranges[stack[j].index].end=i;
          // For implicitly closed descendants, select their actual remaining text.
          for(let k=j+1;k<stack.length;k++)ranges[stack[k].index].end=start;
          stack.length=j;break;
        }
        continue;
      }
      const top=stack[stack.length-1];
      if(top&&(optionalClose[tag]?.includes(top.tag)||(top.tag==='p'&&blockTags.has(tag)))){
        ranges[top.index].end=start;stack.pop();
      }
      const index=ranges.length;
      ranges.push({start,end:i});
      edits.push({at:start+m[0].length,text:' '+marker+'="'+index+'"'});
      if(rawTags.has(tag)){
        if(tag==='plaintext'){ranges[index].end=raw.length;break;}
        const re=new RegExp('</'+tag+'\\s*>','ig');re.lastIndex=i;
        const close=re.exec(raw);i=close?re.lastIndex:raw.length;ranges[index].end=i;continue;
      }
      if(!voidTags.has(tag)&&(!/\/\s*>$/.test(raw.slice(start,i))||tag!=='svg'&&tag!=='math'))stack.push({tag,index});
    }
    const chunks=[];let last=0;
    for(const edit of edits){chunks.push(raw.slice(last,edit.at),edit.text);last=edit.at;}
    chunks.push(raw.slice(last));
    return {html:chunks.join(''),ranges};
  }

  function scrollToSource(editor,start){
    // setSelectionRange selects the real source; a hidden mirror measures the
    // wrapped line in the textarea so distant selections also scroll into view.
    const style=getComputedStyle(editor),mirror=document.createElement('div');
    mirror.style.cssText='position:fixed;left:-10000px;top:0;visibility:hidden;pointer-events:none;overflow:hidden;height:auto;min-height:0;max-height:none;box-sizing:border-box;white-space:pre-wrap;overflow-wrap:break-word;';
    for(const property of ['fontFamily','fontSize','fontWeight','fontStyle','fontVariant','lineHeight','letterSpacing','wordSpacing','tabSize','padding','wordBreak','overflowWrap','whiteSpace','textIndent','direction','textAlign']){
      mirror.style[property]=style[property];
    }
    mirror.style.width=editor.clientWidth+'px';
    const mark=document.createElement('span');mark.textContent='\u200b';
    mirror.append(document.createTextNode(editor.value.slice(0,start)),mark);
    document.body.append(mirror);
    const y=mark.getBoundingClientRect().top-mirror.getBoundingClientRect().top;
    mirror.remove();
    editor.scrollTop=Math.max(0,y-editor.clientHeight*.25);
  }

  let controller;
  function setup(){
    const preview=document.getElementById('bioLivePreview'),editor=document.getElementById('bioHtmlEditor');
    if(!preview||!editor)return null;
    const head=preview.parentElement.querySelector('.bio-pane-head');
    if(!head)return null;
    const button=document.createElement('button');
    button.type='button';button.className='rt-bio-inspect-toggle';button.title='Select element to find its HTML';
    button.setAttribute('aria-pressed','false');
    button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><path d="m9 9 5 10 1.5-3.5L19 14 9 9Z"/></svg><span>Select element</span>';
    head.append(button);
    let active=false,hovered=null,selected=null,ranges=[],raw='';
    const clearHover=()=>{hovered?.removeAttribute('data-rt-inspect-hover');hovered=null;};
    const clearSelection=()=>{selected?.removeAttribute('data-rt-inspect-selected');selected=null;};
    function setActive(value){
      active=value;
      preview.toggleAttribute('data-rt-inspect',value);
      if(value)preview.setAttribute('data-rt-inspect','true');
      button.setAttribute('aria-pressed',String(value));
      button.title=value?'Exit element selection (Esc)':'Select element to find its HTML';
      if(!value){clearHover();clearSelection();}
    }
    button.addEventListener('click',()=>setActive(!active));
    const find=target=>{
      const element=target?.closest?.('['+marker+']');
      return element&&preview.contains(element)&&ranges[Number(element.getAttribute(marker))]?element:null;
    };
    preview.addEventListener('pointerover',event=>{
      if(!active)return;
      const element=find(event.target);
      if(element===hovered)return;
      clearHover();hovered=element;hovered?.setAttribute('data-rt-inspect-hover','');
    });
    preview.addEventListener('pointerleave',clearHover);
    preview.addEventListener('click',event=>{
      if(!active)return;
      // Inspection must never open a link, switch a radio or expand a detail.
      event.preventDefault();event.stopImmediatePropagation();
      let element=find(event.target);
      if(!element)return;
      const range=ranges[Number(element.getAttribute(marker))];
      if(!range)return;
      if(!editor.classList.contains('active'))document.getElementById('bioModeToggle')?.click();
      if(editor.value!==raw)return; // A stale preview must never select wrong code.
      clearSelection();selected=element;selected.setAttribute('data-rt-inspect-selected','');
      editor.focus({preventScroll:true});
      editor.setSelectionRange(range.start,range.end,'forward');
      scrollToSource(editor,range.start);
      if(matchMedia('(max-width:700px)').matches)editor.scrollIntoView({block:'nearest'});
    },true);
    preview.addEventListener('auxclick',event=>{
      if(active){event.preventDefault();event.stopImmediatePropagation();}
    },true);
    document.addEventListener('keydown',event=>{
      if(active&&event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();setActive(false);button.focus({preventScroll:true});}
    },true);
    return {
      preview,
      render(source,empty){
        clearHover();clearSelection();
        raw=String(source||'').replace(/\r\n?/g,'\n');const marked=markSource(raw);ranges=marked.ranges;
        const html=RT.cleanBio(marked.html,{inspect:true});
        preview.innerHTML=(raw.trim()&&html)||empty||'';
      }
    };
  }
  window.RTBioPreview={
    render(source,empty=''){
      if(!controller)controller=setup();
      if(controller)controller.render(source,empty);
    }
  };
})();
