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
      ranges.push({start,end:i,openEnd:i,tag});
      edits.push({at:start+m[0].length,text:' '+marker+'="'+index+'"'});
      if(rawTags.has(tag)){
        if(tag==='plaintext'){ranges[index].end=raw.length;break;}
        const re=new RegExp('</'+tag+'\\s*>','ig');re.lastIndex=i;
        const close=re.exec(raw);i=close?re.lastIndex:raw.length;ranges[index].end=i;continue;
      }
      if(!voidTags.has(tag)&&(!/\/\s*>$/.test(raw.slice(start,i))||!(tag==='svg'||tag==='math'||stack.some(x=>x.tag==='svg'||x.tag==='math'))))stack.push({tag,index});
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


  // Find exact attribute value offsets in the original opening tag, rather than
  // serializing DOM nodes (which would rewrite unrelated HTML and CSS).
  function attributes(open){
    const attrs=new Map(),start=/^<[\w:-]+/.exec(open)?.[0].length||0;
    const re=/\s+([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    re.lastIndex=start;
    for(let m;(m=re.exec(open));){
      const name=m[1].toLowerCase(),quoted=m[2]!==undefined||m[3]!==undefined;
      const value=m[2]??m[3]??m[4];
      if(value===undefined||attrs.has(name))continue;
      let end=m.index+m[0].length-(quoted?1:0);
      // The unquoted value of a self-closing SVG tag may run into its slash.
      if(!quoted&&value.endsWith('/')&&open.slice(end)==='>')end--;
      const from=end-(value.length-(!quoted&&value.endsWith('/')&&open.slice(end)==='/>'?1:0));
      attrs.set(name,{value:open.slice(from,end),start:from,end,quoted});
    }
    return attrs;
  }
  function declarations(style){
    const out=[];let start=0,quote='',depth=0,colon=-1;
    for(let i=0;i<=style.length;i++){
      const c=style[i];
      if(quote){if(c==='\\')i++;else if(c===quote)quote='';continue;}
      if(c==='"'||c==="'"){quote=c;continue;}
      if(c==='(')depth++;
      if(c===')')depth=Math.max(0,depth-1);
      if(!depth&&c===':'&&colon<0)colon=i;
      if(i===style.length||(!depth&&c===';')){
        if(colon>=start)out.push({key:style.slice(start,colon).trim().toLowerCase(),start:colon+1,end:i,value:style.slice(colon+1,i)});
        start=i+1;colon=-1;
      }
    }
    return out;
  }
  // Colors may be written as names, CSS functions, hex, or come from class
  // rules/variables. Resolve the visible paint instead of assuming inline CSS.
  const colorCanvas=document.createElement('canvas');
  colorCanvas.width=colorCanvas.height=1;
  const colorContext=colorCanvas.getContext('2d',{willReadFrequently:true});
  function colorInfo(value){
    const c=colorContext;
    c.fillStyle='#ff8fbe';
    try{c.fillStyle=value;}catch{}
    const normalized=c.fillStyle;
    if(/^#[\da-f]{6}$/i.test(normalized))return {hex:normalized,alpha:255};
    c.clearRect(0,0,1,1);c.fillRect(0,0,1,1);
    const [r,g,b,a]=c.getImageData(0,0,1,1).data;
    return {hex:'#'+[r,g,b].map(n=>n.toString(16).padStart(2,'0')).join(''),alpha:a};
  }
  const hexColor=value=>colorInfo(value).hex;
  function replace(open,start,end,value){return open.slice(0,start)+value+open.slice(end)}
  function tintToken(token,hex){
    const {alpha}=colorInfo(token);
    return alpha===255?hex:hex+alpha.toString(16).padStart(2,'0');
  }
  // Scan nested CSS functions, skipping URL fragments, quoted strings, and
  // var() fallbacks (their actual value is available in computed paint).
  function colorTokens(value){
    const out=[],re=/#(?:[a-f\d]{8}|[a-f\d]{6}|[a-f\d]{4}|[a-f\d]{3})\b|[a-z][\w-]*\(?|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/gi;
    const excluded=/^(?:inherit|initial|unset|revert|revert-layer|currentcolor)$/i;
    for(let m;(m=re.exec(value));){
      let token=m[0],end=re.lastIndex;
      if(token[0]==='"'||token[0]==="'")continue;
      if(token.endsWith('(')){
        let depth=1,quote='';
        for(let i=end;i<value.length;i++){
          const ch=value[i];
          if(quote){if(ch==='\\')i++;else if(ch===quote)quote='';continue;}
          if(ch==='"'||ch==="'"){quote=ch;continue;}
          if(ch==='(')depth++;
          if(ch===')'&&!--depth){end=i+1;break;}
        }
        const full=value.slice(m.index,end);
        if(/^(?:url|var|attr)\(/i.test(token)){re.lastIndex=end;continue;}
        if(!CSS.supports('color',full))continue; // e.g. linear-gradient: inspect its stops
        token=full;re.lastIndex=end;
      }
      if(excluded.test(token)||!CSS.supports('color',token))continue;
      out.push({raw:token,start:m.index,end,hex:hexColor(token)});
    }
    return out;
  }
  function recolor(value,tokens,colors){
    for(let i=tokens.length-1;i>=0;i--)value=replace(value,tokens[i].start,tokens[i].end,tintToken(tokens[i].raw,colors[i]));
    return value;
  }
  function escapeAttr(value,quote='"'){
    return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(quote==='"'?/"/g:/'/g,quote==='"'?'&quot;':'&#39;');
  }
  // Write an inline override of the *effective* CSS property. Important is
  // necessary for author-provided rules with important, and the sanitizer
  // preserves it only for already permitted properties.
  function writeStyle(open,prop,value){
    const style=attributes(open).get('style');
    if(!style){
      const at=open.search(/\/?\s*>$/);
      return replace(open,at,at,' style="'+prop+':'+escapeAttr(value)+'!important"');
    }
    const decls=declarations(style.value),exact=decls.filter(d=>d.key===prop).at(-1);
    const quote=style.quoted?open[style.start-1]:'"';
    const val=escapeAttr(value,quote)+'!important';
    // Update an existing final declaration rather than accumulating overrides.
    // Append after any shorthand or later declaration so it wins the cascade.
    let next;
    if(exact&&exact===decls.at(-1))next=replace(style.value,exact.start,exact.end,val);
    else next=style.value+(style.value.trim().endsWith(';')?'':';')+prop+':'+val;
    if(!style.quoted)next='"'+next.replace(/"/g,'&quot;')+'"';
    return replace(open,style.start,style.end,next);
  }
  function writeProperty(open,prop,hex){
    const attrName=prop==='background-color'?'bgcolor':prop;
    const attr=attributes(open).get(attrName);
    // Keep traditional <font color>, bgcolor and SVG presentation attributes
    // synchronized as well; the inline declaration handles overriding CSS.
    if(attr)open=replace(open,attr.start,attr.end,hex);
    return writeStyle(open,prop,hex);
  }
  const isSvg=el=>el.namespaceURI==='http://www.w3.org/2000/svg';
  function painted(el){
    const css=getComputedStyle(el);
    return css.backgroundImage!=='none'||colorInfo(css.backgroundColor).alpha>0;
  }
  function palette(open,element){
    const attrs=attributes(open),style=attrs.get('style'),decls=declarations(style?.value||'');
    const computed=getComputedStyle(element),slots=[];
    const label=name=>name.replace(/^--/,'').replace(/-/g,' ').replace(/^./,c=>c.toUpperCase());
    const prop=(name,title,write=hex=>writeProperty(open,name,hex),value=computed.getPropertyValue(name))=>{
      slots.push({key:'property:'+name,title,hex:hexColor(value),write});
    };
    function visibleColors(name,title,tint=false){
      const value=computed.getPropertyValue(name);
      const tokens=colorTokens(value);
      if(!tokens.length)return;
      // Rewrite visible colors in a gradient/shadow even if it is declared in
      // a <style> block or via a CSS custom property. Preserve stops and alpha.
      if(tint){
        const base=fromHex(tokens[0].hex);
        slots.push({key:'tint:'+name,title:title+' · tint all',hex:tokens[0].hex,write:hex=>{
          const [h,s,l]=fromHex(hex);
          const colors=tokens.map(t=>{
            const old=fromHex(t.hex);
            return hslToHex(h,s,Math.max(0,Math.min(1,l+(old[2]-base[2])*.85)));
          });
          return writeStyle(open,name,recolor(value,tokens,colors));
        }});
      }
      tokens.forEach((t,i)=>slots.push({
        key:'visible:'+name+':'+i,title:title+' · '+(i+1),hex:t.hex,
        write:hex=>writeStyle(open,name,replace(value,t.start,t.end,tintToken(t.raw,hex)))
      }));
    }
    if(isSvg(element)){
      if(element.localName==='stop')prop('stop-color','Gradient stop');
      else{
        const fill=computed.fill,stroke=computed.stroke;
        if(stroke&&stroke!=='none'&&fill==='none')prop('stroke','SVG stroke');
        prop('fill','SVG fill');
        if(!slots.some(x=>x.key==='property:stroke'))prop('stroke','SVG stroke');
      }
    }else{
      const gradient=/gradient\(/i.test(computed.backgroundImage);
      if(gradient)visibleColors('background-image','Background gradient',true);
      const background=()=>prop('background-color','Background (solid)',hex=>writeStyle(writeProperty(open,'background-color',hex),'background-image','none'));
      const text=()=>prop('color','Text',hex=>{
        let next=writeProperty(open,'color',hex);
        if(computed.webkitTextFillColor&&computed.webkitTextFillColor!==computed.color)next=writeStyle(next,'-webkit-text-fill-color',hex);
        return next;
      });
      // Prioritize the layer's visible paint. Text tags still prioritize text.
      if(!gradient&&painted(element)&&computed.display!=='inline'){background();text();}
      else{text();background();}
      prop('border-color','Border',undefined,computed.borderTopColor);
      if(computed.outlineStyle!=='none')prop('outline-color','Outline');
      if(computed.textDecorationLine!=='none')prop('text-decoration-color','Text decoration');
      if(computed.boxShadow!=='none')visibleColors('box-shadow','Box shadow',true);
      if(computed.textShadow!=='none')visibleColors('text-shadow','Text shadow',true);
    }
    // Keep direct HTML/CSS token edits for less common color-bearing values,
    // such as custom variables. Rendered properties above are more reliable.
    const colorProps=/^(?:--[\w-]+|color|background(?:-color|-image)?|(?:border|outline)(?:-[a-z]+)*|(?:box|text)-shadow|text-decoration(?:-color)?|fill|stroke|stop-color|-webkit-text-fill-color|filter)$/;
    for(const [number,d] of decls.entries()){
      if(!colorProps.test(d.key))continue;
      const tokens=colorTokens(d.value);
      tokens.forEach((t,i)=>{
        const from=style.start+d.start+t.start,until=style.start+d.start+t.end;
        slots.push({key:'token:'+number+':'+(i+1),title:'Source: '+label(d.key)+' · '+(i+1),hex:t.hex,write:hex=>replace(open,from,until,tintToken(t.raw,hex))});
      });
    }
    return slots;
  }
  function hslToHex(h,s,l){
    const a=s*Math.min(l,1-l),part=n=>{
      const k=(n+h/30)%12;
      return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');
    };
    return '#'+part(0)+part(8)+part(4);
  }
  function fromHex(hex){
    const [r,g,b]=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255);
    const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo,l=(hi+lo)/2;
    return [d?((hi===r?(g-b)/d:hi===g?2+(b-r)/d:4+(r-g)/d)*60+360)%360:0,d?d/(1-Math.abs(2*l-1)):0,l];
  }

  let controller;
  function setup(){
    const preview=document.getElementById('bioLivePreview'),editor=document.getElementById('bioHtmlEditor');
    if(!preview||!editor)return null;
    const head=(preview.closest('.bio-pane')||preview.parentElement).querySelector('.bio-pane-head');
    if(!head)return null;
    const button=document.createElement('button');
    button.type='button';button.className='rt-bio-inspect-toggle';button.title='Select element to find its HTML';
    button.setAttribute('aria-pressed','false');
    button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><path d="m9 9 5 10 1.5-3.5L19 14 9 9Z"/></svg><span>Select element</span>';
    const tools=document.createElement('div');tools.className='rt-bio-inspect-actions';
    const colorButton=document.createElement('button');colorButton.type='button';colorButton.className='rt-bio-inspect-toggle rt-bio-element-color';
    colorButton.title='Change selected element color';colorButton.setAttribute('aria-label','Change selected element color');
    colorButton.setAttribute('aria-expanded','false');colorButton.disabled=true;
    colorButton.innerHTML='<svg viewBox="0 0 512 512" fill="currentColor" aria-hidden="true"><path d="M256,0C114.842,0,0,114.84,0,256s114.842,256,256,256s256-114.84,256-256S397.158,0,256,0z M458.897,174.829h-182.65 L376.978,74.098C413.516,98.478,442.326,133.558,458.897,174.829z M212.293,41.858c14.128-2.88,28.744-4.394,43.707-4.394 c30.782,0,60.094,6.411,86.685,17.947L212.293,185.802V41.858z M174.829,53.103v182.65L74.098,135.022 C98.478,98.484,133.558,69.674,174.829,53.103z M43.707,307.901c-4.07-16.644-6.244-34.022-6.244-51.901 c0-30.784,6.411-60.094,17.946-86.684l130.393,130.391H43.707V307.901z M53.103,337.171h182.65L135.022,437.902 C98.484,413.522,69.674,378.442,53.103,337.171z M299.707,470.143c-14.128,2.878-28.744,4.394-43.707,4.394 c-30.782-0.001-60.094-6.412-86.685-17.949l130.393-130.391V470.143z M299.707,273.217l-26.49,26.49h-34.434l-26.49-26.49v-34.433 l26.49-26.49h34.434l26.49,26.489V273.217z M337.171,458.897v-182.65l100.732,100.732 C413.522,413.516,378.442,442.326,337.171,458.897z M326.329,212.293h143.813c2.88,14.128,4.394,28.743,4.394,43.707 c0,30.784-6.411,60.094-17.946,86.684L326.329,212.293z"/></svg>';
    tools.append(colorButton,button);head.append(tools);
    let active=false,hovered=null,selected=null,selectedIndex=null,ranges=[],raw='',expectedRaw=null,picker=null;
    const split=document.getElementById('bioSplit')||preview.parentElement.parentElement;
    function layoutColorPicker(){
      if(!picker||!split.isConnected)return;
      const r=split.getBoundingClientRect();
      const outside=innerWidth-r.right>=280&&innerWidth>700;
      const dock=!outside&&innerWidth>700&&r.width>=680&&!!split.querySelector('#bioDivider');
      split.classList.toggle('rt-bio-color-open',dock);
      picker.classList.toggle('rt-bio-color-dock',dock);
      picker.classList.toggle('rt-bio-color-below',!outside&&!dock);
      if(outside){
        const parent=colorButton.closest('dialog')||document.body;
        if(picker.parentElement!==parent)parent.append(picker);
        picker.style.left=r.right+10+'px';
        picker.style.top=Math.max(6,Math.min(r.top,innerHeight-picker.offsetHeight-6))+'px';
      }else{
        picker.style.removeProperty('left');picker.style.removeProperty('top');
        if(dock){if(picker.parentElement!==split)split.append(picker);}
        else if(split.nextElementSibling!==picker)split.after(picker);
      }
    }
    window.addEventListener('resize',layoutColorPicker);
    window.addEventListener('scroll',()=>{if(picker&&!picker.classList.contains('rt-bio-color-dock')&&!picker.classList.contains('rt-bio-color-below'))layoutColorPicker();},{passive:true});
    const clearHover=()=>{hovered?.removeAttribute('data-rt-inspect-hover');hovered=null;};
    function closePicker(focus=false){
      if(!picker)return;
      picker.remove();picker=null;split.classList.remove('rt-bio-color-open');colorButton.setAttribute('aria-expanded','false');
      if(focus&&selected){editor.focus({preventScroll:true});const range=ranges[selectedIndex];if(range)editor.setSelectionRange(range.start,range.end,'forward');}
    }
    const clearSelection=()=>{
      selected?.removeAttribute('data-rt-inspect-selected');selected=null;selectedIndex=null;colorButton.disabled=true;closePicker();
    };
    function restoreSelection(index){
      const element=preview.querySelector('['+marker+'="'+index+'"]');
      if(!element||!ranges[index]){clearSelection();return false;}
      selected?.removeAttribute('data-rt-inspect-selected');selected=element;selectedIndex=index;selected.setAttribute('data-rt-inspect-selected','');colorButton.disabled=false;
      editor.setSelectionRange(ranges[index].start,ranges[index].end,'forward');
      return true;
    }
    function changeOpening(open){
      const range=ranges[selectedIndex];
      if(!range||editor.value!==raw)return false;
      const next=raw.slice(0,range.start)+open+raw.slice(range.openEnd);
      if(next===raw)return true;
      expectedRaw=next;
      const top=editor.scrollTop,left=editor.scrollLeft;
      editor.setRangeText(open,range.start,range.openEnd,'preserve');
      editor.dispatchEvent(new Event('input',{bubbles:true}));
      editor.scrollTop=top;editor.scrollLeft=left;
      return raw===next;
    }
    function layers(element){
      const entries=[],seen=new Set();
      const add=(el,suffix='')=>{
        const attr=el.getAttribute(marker),idx=Number(attr);
        if(attr===null||!ranges[idx]||seen.has(idx))return;
        seen.add(idx);
        const css=getComputedStyle(el),tag=el.localName;
        const desc=suffix||(isSvg(el)?'SVG '+tag: /gradient\(/i.test(css.backgroundImage)?'gradient background':painted(el)?'background':tag==='td'?'cell':'text / content');
        entries.push({idx,title:'<'+tag+'> · '+desc});
      };
      let auto=Number(element.getAttribute(marker));
      const structural=/^(?:td|th|tr|tbody|thead|tfoot|table|div|section|article|main|header|footer|aside|li)$/;
      let foundPaint=painted(element)||!structural.test(element.localName)||isSvg(element);
      for(let el=element;el&&el!==preview;el=el.parentElement){
        if(!el.hasAttribute(marker))continue;
        add(el);
        if(!foundPaint&&painted(el)){auto=Number(el.getAttribute(marker));foundPaint=true;}
      }
      // A click on a frame can select its painted inner panel without re-entering inspection.
      for(const el of element.querySelectorAll('['+marker+']')){
        if(entries.length>=22)break;
        if(!isSvg(el)&&painted(el))add(el,'inner background');
      }
      if(isSvg(element)){
        const css=getComputedStyle(element);
        for(const value of [css.fill,css.stroke]){
          const id=/#([^)"'\s]+)/.exec(value)?.[1];
          if(!id)continue;
          const gradient=[...preview.querySelectorAll('[id]')].find(el=>el.id===id);
          if(gradient)for(const stop of gradient.querySelectorAll('stop'))add(stop,'gradient stop '+(stop.getAttribute('offset')||'')+' (shared)');
        }
      }
      return {entries,auto};
    }
    function openColor(){
      if(picker){closePicker(true);return;}
      if(!selected||!active||editor.value!==raw)return;
      const range=ranges[selectedIndex];
      if(!range)return;
      const original=raw,initialIndex=selectedIndex,{entries,auto}=layers(selected),p=document.createElement('div');
      p.className='rt-picker rt-bio-color-picker';p.setAttribute('role','dialog');p.setAttribute('aria-label','Element color');
      p.innerHTML='<h3>Element color</h3><label class="rt-bio-color-property">Layer<select aria-label="Element layer"></select></label><label class="rt-bio-color-property">Color<select aria-label="Color property"></select></label><div class="rt-bio-color-wheel" role="slider" tabindex="0" aria-label="Hue and saturation" aria-valuemin="0" aria-valuemax="359"><i></i></div><label class="rt-bio-lightness">Lightness<input type="range" min="0" max="100" step="1" value="50" aria-label="Lightness"></label><label>HEX <input type="text" maxlength="7" spellcheck="false" aria-label="Hex color"></label><div class="rt-decide"><button type="button" class="cancel">Cancel</button><button type="button" class="ok">Done</button></div>';
      (colorButton.closest('dialog')||document.body).append(p);picker=p;colorButton.setAttribute('aria-expanded','true');
      const layer=p.querySelector('[aria-label="Element layer"]'),menu=p.querySelector('[aria-label="Color property"]'),wheel=p.querySelector('.rt-bio-color-wheel'),thumb=wheel.querySelector('i'),light=p.querySelector('[type=range]'),hex=p.querySelector('[type=text]');
      for(const item of entries){const opt=document.createElement('option');opt.value=item.idx;opt.textContent=item.title;layer.append(opt);}
      layer.value=String(auto);restoreSelection(auto);scrollToSource(editor,ranges[auto].start);
      let slots=palette(raw.slice(ranges[auto].start,ranges[auto].openEnd),selected),slot,h=0,s=1,l=.5;
      function fillMenu(key){
        menu.replaceChildren();
        for(const item of slots){
          const opt=document.createElement('option');opt.value=item.key;opt.textContent=item.title;menu.append(opt);
        }
        if(slots.some(item=>item.key===key))menu.value=key;
      }
      fillMenu();
      function paint(update=false){
        const color=hslToHex(h,s,l);
        const angle=(h-90)*Math.PI/180;
        thumb.style.left=50+Math.cos(angle)*s*48+'%';thumb.style.top=50+Math.sin(angle)*s*48+'%';
        thumb.style.background=color;wheel.style.setProperty('--wheel-light',l<.5?'rgba(0,0,0,'+(1-2*l)+')':'rgba(255,255,255,'+(2*l-1)+')');
        wheel.setAttribute('aria-valuenow',String(Math.round(h)%360));wheel.setAttribute('aria-valuetext','Hue '+Math.round(h)+'°, saturation '+Math.round(s*100)+'%');
        light.value=Math.round(l*100);hex.value=color.toUpperCase();
        if(update&&slot)changeOpening(slot.write(color));
      }
      function choose(reset=false){
        // Rebase when switching properties; keep prior live edits intact.
        const key=menu.value;
        if(reset){const r=ranges[selectedIndex];if(!r||!selected)return;slots=palette(raw.slice(r.start,r.openEnd),selected);fillMenu(key);}
        slot=slots.find(item=>item.key===menu.value)||slots[0];if(!slot)return;
        [h,s,l]=fromHex(slot.hex);paint();
      }
      choose();
      menu.onchange=()=>choose(true);
      layer.onchange=()=>{
        if(!restoreSelection(Number(layer.value)))return;
        scrollToSource(editor,ranges[selectedIndex].start);
        const r=ranges[selectedIndex];
        slots=palette(raw.slice(r.start,r.openEnd),selected);fillMenu();choose();
      };
      const pointer=e=>{
        const r=wheel.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
        h=(Math.atan2(y,x)*180/Math.PI+450)%360;s=Math.min(1,Math.hypot(x,y)/(r.width/2));paint(true);
      };
      wheel.onpointerdown=e=>{e.preventDefault();wheel.setPointerCapture(e.pointerId);pointer(e)};
      wheel.onpointermove=e=>{if(wheel.hasPointerCapture(e.pointerId))pointer(e)};
      wheel.onkeydown=e=>{
        if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();
        if(e.key==='ArrowLeft'||e.key==='ArrowRight')h=(h+(e.key==='ArrowRight'?5:355))%360;
        else s=Math.max(0,Math.min(1,s+(e.key==='ArrowUp'?.05:-.05)));paint(true);
      };
      light.oninput=()=>{l=Number(light.value)/100;paint(true)};
      hex.oninput=()=>{if(/^#[a-f\d]{6}$/i.test(hex.value)){[h,s,l]=fromHex(hex.value);paint(true)}};
      hex.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();closePicker(true)}};
      p.querySelector('.ok').onclick=()=>closePicker(true);
      p.querySelector('.cancel').onclick=()=>{
        if(editor.value===raw&&raw!==original){
          expectedRaw=original;editor.setRangeText(original,0,raw.length,'preserve');
          editor.dispatchEvent(new Event('input',{bubbles:true}));
        }
        restoreSelection(initialIndex);closePicker(true);
      };
      layoutColorPicker();
    }
    colorButton.addEventListener('click',openColor);
    document.addEventListener('pointerdown',event=>{
      if(picker&&!picker.contains(event.target)&&!colorButton.contains(event.target))closePicker();
    },true);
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
      clearSelection();
      editor.focus({preventScroll:true});
      restoreSelection(Number(element.getAttribute(marker)));
      scrollToSource(editor,range.start);
      if(matchMedia('(max-width:700px)').matches)editor.scrollIntoView({block:'nearest'});
    },true);
    preview.addEventListener('auxclick',event=>{
      if(active){event.preventDefault();event.stopImmediatePropagation();}
    },true);
    document.addEventListener('keydown',event=>{
      if(active&&event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();if(picker){closePicker(true);return;}setActive(false);button.focus({preventScroll:true});}
    },true);
    return {
      preview,
      render(source,empty){
        clearHover();
        const next=String(source||'').replace(/\r\n?/g,'\n');
        const keep=active&&selectedIndex!==null&&(next===expectedRaw||next===raw),index=selectedIndex;
        // Don't collapse an already-open tab or detail when recoloring its contents.
        const interactive=keep?[...preview.querySelectorAll('details,input[type=radio],input[type=checkbox]')].filter(el=>el.hasAttribute(marker)).map(el=>[el.getAttribute(marker),el.localName==='details'?el.open:el.checked]):[];
        const top=preview.scrollTop,left=preview.scrollLeft;
        if(!keep)clearSelection();
        raw=next;expectedRaw=null;const marked=markSource(raw);ranges=marked.ranges;
        const html=RT.cleanBio(marked.html,{inspect:true});
        preview.innerHTML=(raw.trim()&&html)||empty||'';
        if(keep){
          for(const [id,value] of interactive){
            const el=preview.querySelector('['+marker+'="'+id+'"]');
            if(el?.localName==='details')el.open=value;
            else if(el?.localName==='input')el.checked=value;
          }
          preview.scrollTop=top;preview.scrollLeft=left;restoreSelection(index);
        }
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
