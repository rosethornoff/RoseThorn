/* Tables in the post composer and inline post editor. */
(() => {
  const selector = '#postEditor,.inline-rich-editor';
  const ranges = new WeakMap();
  const lastCells = new WeakMap();
  const maxRows = 30, maxCols = 12;
  const closest = (node, query) => (node?.nodeType === 1 ? node : node?.parentElement)?.closest(query);
  function remember() {
    const selection = getSelection();
    if (!selection?.rangeCount) return;
    const r = selection.getRangeAt(0), field = closest(r.commonAncestorContainer, selector);
    if (!field) return;
    ranges.set(field, r.cloneRange());
    const cell = closest(selection.anchorNode,'td,th');
    if (cell && field.contains(cell)) lastCells.set(field,cell);
    else lastCells.delete(field);
  }
  document.addEventListener('selectionchange', remember);
  function editorFor(button) {
    return button.closest('[data-inline-editor]')?.querySelector('.inline-rich-editor') || document.getElementById('postEditor');
  }
  document.addEventListener('pointerdown', e => { if (e.target.closest('[data-post-table]')) remember(); }, true);
  function changed(field) { field.querySelectorAll('table.rt-post-table').forEach(t=>window.syncPostTableFrame?.(t));field.dispatchEvent(new Event('input',{bubbles:true})); }
  function focusCell(field,cell) {
    if (!cell?.isConnected || !field.contains(cell)) return;
    field.focus({preventScroll:true});
    const range = document.createRange();
    range.selectNodeContents(cell); range.collapse(false);
    const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range);
    cell.scrollIntoView({block:'nearest',inline:'nearest'});
    lastCells.set(field,cell); ranges.set(field,range.cloneRange());
  }
  function makeCell(row,index=-1,template) {
    const cell = row.insertCell(index);
    // New cells keep the table's border treatment, not another cell's fill or text.
    if(template) cell.style.border = template.style.border;
    cell.append(document.createElement('br'));
    return cell;
  }
  function makeTable(field) {
    const wrap = document.createElement('div'), table = document.createElement('table');
    wrap.className='rt-post-table-wrap'; table.className='rt-post-table';
    const body=table.createTBody();
    for(let i=0;i<2;i++){ const row=body.insertRow(); for(let j=0;j<2;j++)makeCell(row); }
    wrap.append(table);
    const after=document.createElement('p'); after.append(document.createElement('br'));
    const range=ranges.get(field);
    let anchor = range && field.contains(range.endContainer) ? range.endContainer : null;
    if(anchor===field){
      const next=field.childNodes[range.endOffset]||null;
      field.insertBefore(wrap,next);field.insertBefore(after,next);
    }else{
      while(anchor && anchor.parentNode!==field)anchor=anchor.parentNode;
      if(anchor?.parentNode===field){anchor.after(wrap,after);}
      else field.append(wrap,after);
    }
    changed(field);
    return table;
  }
  function colorInfo(string,fallback) {
    if(!string||string==='transparent')return [fallback,0];
    const hex=string.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i);
    if(hex)return ['#'+hex[1],hex[2]?Math.round(parseInt(hex[2],16)/255*100):100];
    const numbers=string.match(/[\d.]+/g);
    if(!numbers||numbers.length<3)return [fallback,100];
    return ['#'+numbers.slice(0,3).map(n=>Math.max(0,Math.min(255,Math.round(Number(n)))).toString(16).padStart(2,'0')).join(''),numbers.length>3?Math.round(Number(numbers[3])*100):100];
  }
  // Logical table slots, taking merged cells into account.
  function geometry(table){
    const rows=[...table.rows],slots=[],positions=new Map();
    for(let r=0;r<rows.length;r++){
      slots[r]||=[];let c=0;
      for(const cell of rows[r].cells){
        while(slots[r][c])c++;
        const h=Math.min(Math.max(1,cell.rowSpan||1),rows.length-r),w=Math.max(1,cell.colSpan||1);
        positions.set(cell,{r,c,h,w});
        for(let y=r;y<r+h;y++){slots[y]||=[];for(let x=c;x<c+w;x++)slots[y][x]=cell}
        c+=w;
      }
    }
    const width=Math.max(0,...slots.map(row=>row.length));
    return {rows,slots,positions,width,height:rows.length,valid:width>0&&slots.every(row=>Array.from({length:width},(_,i)=>row[i]).every(Boolean))};
  }
  function rectangle(g,cell,direction){
    const p=g.positions.get(cell);if(!p||!g.valid)return null;
    const adjacent=direction==='right'?g.slots[p.r]?.[p.c+p.w]:g.slots[p.r+p.h]?.[p.c];
    if(!adjacent)return null;
    const a=g.positions.get(adjacent);
    const endR=direction==='down'?a.r+a.h:p.r+p.h,endC=direction==='right'?a.c+a.w:p.c+p.w;
    const cells=new Set();
    for(let r=p.r;r<endR;r++)for(let c=p.c;c<endC;c++){
      const target=g.slots[r]?.[c],q=g.positions.get(target);
      if(!q||q.r<p.r||q.c<p.c||q.r+q.h>endR||q.c+q.w>endC)return null;
      cells.add(target);
    }
    return {cells,h:endR-p.r,w:endC-p.c};
  }
  function mergeCell(g,cell,direction){
    const rect=rectangle(g,cell,direction);if(!rect)return cell;
    for(const other of rect.cells){
      if(other===cell)continue;
      if(other.textContent.trim()||other.querySelector('img,table')){
        if(cell.childNodes.length===1&&cell.firstChild.nodeName==='BR')cell.replaceChildren();
        else if(cell.childNodes.length)cell.append(document.createElement('br'));
        cell.append(...other.childNodes);
      }
      other.remove();
    }
    cell.rowSpan=rect.h;cell.colSpan=rect.w;
    if(cell.rowSpan===1)cell.removeAttribute('rowspan');if(cell.colSpan===1)cell.removeAttribute('colspan');
    return cell;
  }
  function cellAt(row,g,col,template){
    const ref=[...row.cells].find(c=>(g.positions.get(c)?.c??Infinity)>=col);
    return makeCell(row,ref?ref.cellIndex:-1,template);
  }
  function splitCell(g,cell){
    const p=g.positions.get(cell);if(!p||p.h===1&&p.w===1)return cell;
    cell.removeAttribute('rowspan');cell.removeAttribute('colspan');
    for(let r=p.r;r<p.r+p.h;r++)for(let c=p.c;c<p.c+p.w;c++){
      if(r===p.r&&c===p.c)continue;
      const newCell=cellAt(g.rows[r],g,c,cell);newCell.style.cssText=cell.style.cssText;
      g.positions.set(newCell,{r,c,h:1,w:1});
    }
    return cell;
  }
  function resizeGrid(table,g,cell,action){
    const p=g.positions.get(cell);if(!p||!g.valid)return cell;
    let r=p.r,c=p.c;
    if(action==='row-before'||action==='row-after'){
      const index=action==='row-before'?p.r:p.r+p.h;
      if(g.height>=maxRows)return cell;
      const row=table.insertRow(index),extended=new Set();
      for(let x=0;x<g.width;x++){
        const above=index>0?g.slots[index-1][x]:null,below=g.slots[index]?.[x];
        if(above&&above===below){if(!extended.has(above)){above.rowSpan++;extended.add(above)}}
        else makeCell(row,-1,cell);
      }
      r=index;
    }else if(action==='row-remove'&&g.height>1){
      const index=p.r,row=g.rows[index],next=g.rows[index+1],covering=new Set(g.slots[index]);
      for(const item of covering){
        const q=g.positions.get(item);
        if(q.r<index){item.rowSpan=Math.max(1,q.h-1);if(item.rowSpan===1)item.removeAttribute('rowspan')}
        else if(q.h>1&&next){
          item.rowSpan=q.h-1;if(item.rowSpan===1)item.removeAttribute('rowspan');
          const ref=[...next.cells].find(other=>(g.positions.get(other)?.c??Infinity)>q.c);
          next.insertBefore(item,ref||null);
        }
      }
      row.remove();r=Math.min(index,g.height-2);
    }else if(action==='col-before'||action==='col-after'){
      const index=action==='col-before'?p.c:p.c+p.w;
      if(g.width>=maxCols)return cell;
      const extended=new Set();
      for(let y=0;y<g.height;y++){
        const left=index>0?g.slots[y][index-1]:null,right=g.slots[y][index];
        if(left&&left===right){if(!extended.has(left)){left.colSpan++;extended.add(left)}}
        else cellAt(g.rows[y],g,index,cell);
      }
      c=index;
    }else if(action==='col-remove'&&g.width>1){
      const index=p.c;
      for(const item of new Set(g.slots.map(row=>row[index]))){
        if(!item)continue;const q=g.positions.get(item);
        if(q.w>1){item.colSpan=q.w-1;if(item.colSpan===1)item.removeAttribute('colspan')}else item.remove();
      }
      c=Math.min(index,g.width-2);
    }
    const next=geometry(table);
    return next.slots[Math.min(r,next.height-1)]?.[Math.min(c,next.width-1)]||table.querySelector('td,th');
  }
  let active=null, hold=null, suppressClick=null, layoutFrame=0, revealNext=false;
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  function hsv(hex){
    const [r,g,b]=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255);
    const v=Math.max(r,g,b),d=v-Math.min(r,g,b);
    return [d?((v===r?(g-b)/d:v===g?2+(b-r)/d:4+(r-g)/d)*60+360)%360:0,v?d/v:0,v];
  }
  function hexColor(h,s,v){
    const part=n=>{const k=(n+h/60)%6;return Math.round(255*v*(1-s*Math.max(0,Math.min(k,4-k,1)))).toString(16).padStart(2,'0')};
    return '#'+part(5)+part(3)+part(1);
  }
  function rangePaint(input){
    const pct=(Number(input.value)-Number(input.min))/(Number(input.max)-Number(input.min))*100;
    input.style.setProperty('--rt-range-progress',clamp(pct,0,100)+'%');
  }
  function closePanel(){
    if(!active)return;
    const state=active;active=null;
    state.cell?.classList.remove('rt-table-cell-selected');
    state.observer?.disconnect();window.RosethornCustomSelect?.close();state.panel.remove();state.spacer.remove();
    if(layoutFrame)cancelAnimationFrame(layoutFrame);
    layoutFrame=0;revealNext=false;
  }
  function revealCell(state){
    if(active!==state||!state.cell?.isConnected)return;
    const {field,table,cell,panel}=state;
    // Scroll a wide table inside its own wrapper, not horizontally across the page.
    const wrap=table.closest('.rt-post-table-wrap');
    if(wrap){const a=cell.getBoundingClientRect(),b=wrap.getBoundingClientRect();if(a.right>b.right)wrap.scrollLeft+=a.right-b.right+6;else if(a.left<b.left)wrap.scrollLeft-=b.left-a.left+6}
    let a=cell.getBoundingClientRect(),b=field.getBoundingClientRect();
    if(a.bottom>b.bottom)field.scrollTop+=a.bottom-b.bottom+8;
    else if(a.top<b.top)field.scrollTop-=b.top-a.top+8;
    const top=Math.max(16,document.querySelector('.site-header')?.getBoundingClientRect().bottom||0)+8;
    const bottom=panel.classList.contains('is-docked')?panel.getBoundingClientRect().top-10:innerHeight-12;
    // If the whole table fits above the dock, keep the whole table visible.
    const rect=table.getBoundingClientRect(),fr=field.getBoundingClientRect();
    const target=rect.height<=bottom-top&&rect.top>=fr.top&&rect.bottom<=fr.bottom?rect:cell.getBoundingClientRect();
    if(target.height>bottom-top||target.top<top)window.scrollBy({top:target.top-top,behavior:'instant'});
    else if(target.bottom>bottom)window.scrollBy({top:target.bottom-bottom,behavior:'instant'});
  }
  function positionPanel(reveal=false){
    layoutFrame=0;
    const state=active;
    if(!state)return;
    const {field,table,cell,panel,spacer}=state;
    if(!table.isConnected||!field.contains(table)||!field.getClientRects().length){closePanel();return}
    const width=innerWidth,height=innerHeight,rect=(table.closest('.rt-post-table-wrap')||table).getBoundingClientRect();
    // Prefer a free side of the actual editor/table on desktop. Otherwise a
    // bottom dock leaves the real table visible above it, without a backdrop.
    const panelWidth=Math.min(326,width-20),spaceRight=width-Math.max(0,rect.right),spaceLeft=Math.max(0,rect.left);
    const side=width>680&&(spaceRight>=panelWidth+18?'right':spaceLeft>=panelWidth+18?'left':'');
    panel.classList.toggle('is-docked',!side);
    if(side){
      spacer.style.height='0px';
      panel.style.width=panelWidth+'px';panel.style.bottom='auto';
      panel.style.left=(side==='right'?rect.right+9:rect.left-panelWidth-9)+'px';
      const anchor=cell?.getBoundingClientRect()||rect;
      panel.style.top=clamp(anchor.top,10,Math.max(10,height-panel.offsetHeight-10))+'px';
    }else{
      panel.style.width='';panel.style.left='';panel.style.top='';panel.style.bottom='';
      spacer.style.height=panel.offsetHeight+'px';
    }
    if(reveal)revealCell(state);
  }
  function schedule(reveal=false){
    if(!active)return;
    revealNext ||= reveal;
    if(!layoutFrame)layoutFrame=requestAnimationFrame(()=>{const bring=revealNext;revealNext=false;positionPanel(bring)});
  }
  function swatch(name,label,initial){
    return '<div class="rt-table-color"><span>'+label+'</span><input type="hidden" name="'+name+'" value="'+initial+'"><button type="button" class="rt-table-swatch" data-color-toggle="'+name+'" aria-expanded="false" aria-label="'+label+'"><i></i><span>'+initial.toUpperCase()+'</span><b aria-hidden="true">⌄</b></button></div>';
  }
  function openPanel(field,table,cell){
    if(active?.table===table){active.select(cell,true);return}
    closePanel();window.RosethornPostImages?.clear();
    const panel=document.createElement('aside'),spacer=document.createElement('div');
    spacer.className='rt-table-dock-spacer';spacer.setAttribute('aria-hidden','true');
    panel.className='rt-table-dialog rt-table-context';
    panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','false');panel.setAttribute('aria-label','Post table editor');
    panel.innerHTML='<header><div><strong>Table</strong> <span data-dimensions></span></div><button type="button" data-action="done" aria-label="Close">×</button></header>'+
      '<div class="rt-table-tabs" role="tablist" aria-label="Table options"><button type="button" role="tab" data-tab="layout" aria-selected="true">Layout</button><button type="button" role="tab" data-tab="cell" aria-selected="false">Cell</button><button type="button" role="tab" data-tab="media" aria-selected="false">Image</button></div>'+
      '<div class="rt-table-panel"><details class="rt-table-cells"><summary><span data-cell-label>Selected cell</span><span>Choose cell</span></summary><div class="rt-table-grid-scroll"><div class="rt-table-grid" aria-label="Table cells"></div></div></details>'+
      '<div data-pane="layout" role="tabpanel"><section><div class="rt-table-actions"><button type="button" data-action="row-before">+ Row above</button><button type="button" data-action="row-after">+ Row below</button><button type="button" data-action="col-before">+ Column left</button><button type="button" data-action="col-after">+ Column right</button><button type="button" data-action="row-remove">− Row</button><button type="button" data-action="col-remove">− Column</button></div></section>'+
      '<section><h3>Merge cells</h3><div class="rt-table-actions"><button type="button" data-action="merge-right">Merge right →</button><button type="button" data-action="merge-down">Merge down ↓</button><button type="button" data-action="split-cell">Split cell</button></div></section><section><h3>Table borders</h3><div class="rt-table-slider-label"><label for="rt-table-border">Thickness</label><output data-border-value></output></div><input id="rt-table-border" type="range" name="border" min="0" max="12" value="1">'+swatch('borderColor','Color','#687d74')+'<button type="button" data-action="borderless">No borders</button><div data-picker-slot="borderColor"></div></section></div>'+
      '<div data-pane="cell" role="tabpanel" hidden><section>'+swatch('fill','Fill color','#d83c86')+'<div data-picker-slot="fill"></div><div class="rt-table-slider-label"><label for="rt-table-opacity">Fill opacity</label><output data-opacity-value></output></div><input id="rt-table-opacity" type="range" name="opacity" min="0" max="100" value="0"><button type="button" data-action="clear-fill">No fill</button><div class="rt-table-align"><label>Horizontal<select name="horizontal"><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option><option value="justify">Justify</option></select></label><label>Vertical<select name="vertical"><option value="top">Top</option><option value="middle">Middle</option><option value="bottom">Bottom</option></select></label></div></section></div>'+
      '<div data-pane="media" role="tabpanel" hidden><section><div class="rt-table-media"><button type="button" data-action="image-picker">Add image / GIF</button><button type="button" data-action="gif-picker">Saved GIFs</button></div><p class="rt-editor-media-hint">URL, device or clipboard</p><div data-media-list class="rt-table-media-list"></div><p role="status" class="rt-table-status"></p></section></div></div>'+
      '<footer><button type="button" data-action="remove-table" class="rt-table-danger">Remove table</button><button type="button" data-action="done" class="rt-table-done">Done</button></footer>';
    const get=n=>panel.querySelector('[name="'+n+'"]'),status=panel.querySelector('[role=status]'),grid=panel.querySelector('.rt-table-grid');
    const allCells=()=>[...table.rows].flatMap(row=>[...row.cells]),rows=()=>[...table.rows];
    let busy=false,confirming=false,picker=null,pickerName='';
    const state=active={field,table,cell:null,panel,spacer,observer:null,select:null,get confirming(){return confirming}};
    const regular=()=>allCells().every(c=>c.rowSpan===1&&c.colSpan===1)&&rows().every(r=>r.cells.length===table.rows[0].cells.length);
    function paintSwatch(name){
      const value=get(name).value,button=panel.querySelector('[data-color-toggle="'+name+'"]');
      button.querySelector('i').style.backgroundColor=value;button.querySelector('span').textContent=value.toUpperCase();
      if(name==='fill')get('opacity').style.setProperty('--rt-fill-color',value);
    }
    function closePicker(){
      if(!picker)return;
      panel.querySelector('[data-color-toggle="'+pickerName+'"]').setAttribute('aria-expanded','false');
      picker.remove();picker=null;pickerName='';schedule(true);
    }
    function select(next,reveal=true){
      if(!next?.isConnected||!table.contains(next))next=table.rows[0]?.cells[0];
      if(!next){closePanel();return}
      if(state.cell!==next){state.cell?.classList.remove('rt-table-cell-selected');closePicker()}
      cell=state.cell=next;cell.classList.add('rt-table-cell-selected');lastCells.set(field,cell);
      refresh();schedule(reveal);
    }
    state.select=select;
    function refresh(){
      if(!cell?.isConnected||!table.contains(cell)){select(table.rows[0]?.cells[0]);return}
      const g=geometry(table),r=g.rows,width=g.width,p=g.positions.get(cell);
      grid.style.gridTemplateColumns='repeat('+width+', minmax(32px, 1fr))';grid.replaceChildren();
      for(const [item,pos] of g.positions){
        const b=document.createElement('button');b.type='button';b.className='rt-table-grid-cell';b.setAttribute('aria-pressed',String(item===cell));
        b.setAttribute('aria-label','Row '+(pos.r+1)+', column '+(pos.c+1));
        b.textContent=(pos.r+1)+':'+(pos.c+1);b.style.backgroundColor=item.style.backgroundColor||'';
        b.style.gridColumn=(pos.c+1)+' / span '+pos.w;b.style.gridRow=(pos.r+1)+' / span '+pos.h;
        b.onclick=()=>{select(item);panel.querySelector('.rt-table-cells').open=false;schedule(true)};grid.append(b);
      }
      panel.querySelector('[data-cell-label]').textContent='Cell '+(p.r+1)+':'+(p.c+1)+(p.h>1||p.w>1?' ('+p.h+' × '+p.w+')':'');
      panel.querySelector('[data-dimensions]').textContent=r.length+' × '+width;
      const [fill,opacity]=colorInfo(cell.style.backgroundColor,'#d83c86');get('fill').value=fill;get('opacity').value=opacity;
      panel.querySelector('[data-opacity-value]').value=opacity+'%';rangePaint(get('opacity'));paintSwatch('fill');
      const sample=allCells()[0],computed=getComputedStyle(sample);
      const border=sample.style.borderTopStyle==='none'?0:parseFloat(sample.style.borderTopWidth||getComputedStyle(table).borderTopWidth)||0;
      get('border').value=border;panel.querySelector('[data-border-value]').value=border+' px';rangePaint(get('border'));
      get('borderColor').value=colorInfo(sample.style.borderTopColor||computed.borderTopColor,'#687d74')[0];paintSwatch('borderColor');
      get('horizontal').value=['left','center','right','justify'].includes(cell.style.textAlign)?cell.style.textAlign:'left';
      get('vertical').value=['top','middle','bottom'].includes(cell.style.verticalAlign)?cell.style.verticalAlign:'top';
      const isRegular=g.valid;
      panel.querySelector('[data-action="merge-right"]').disabled=!rectangle(g,cell,"right");
      panel.querySelector('[data-action="merge-down"]').disabled=!rectangle(g,cell,"down");
      panel.querySelector('[data-action="split-cell"]').disabled=p.h===1&&p.w===1;
      for(const btn of panel.querySelectorAll('[data-action^="row-"],[data-action^="col-"]')){
        const action=btn.dataset.action;
        btn.disabled=!isRegular||(action==='row-remove'?r.length<=1:action==='col-remove'?width<=1:action.startsWith('row-')?r.length>=maxRows:width>=maxCols);
      }
      const media=panel.querySelector('[data-media-list]');media.replaceChildren();
      [...cell.querySelectorAll('img')].forEach((img,i)=>{
        const b=document.createElement('button');b.type='button';b.textContent='Remove image '+(i+1);
        b.onclick=()=>{img.remove();if(!cell.childNodes.length)cell.append(document.createElement('br'));changed(field);refresh();schedule(true)};media.append(b);
      });
    }
    function border(){
      const px=Number(get('border').value);
      for(const item of allCells())item.style.border=px===0?'0 none':px+'px solid '+get('borderColor').value;
      panel.querySelector('[data-border-value]').value=px+' px';rangePaint(get('border'));paintSwatch('borderColor');changed(field);schedule();
    }
    function fill(){
      const raw=get('fill').value.slice(1),opacity=Number(get('opacity').value);
      const rgb=[0,2,4].map(i=>parseInt(raw.slice(i,i+2),16));
      cell.style.backgroundColor=opacity===0?'transparent':'rgba('+rgb.join(',')+','+opacity/100+')';
      panel.querySelector('[data-opacity-value]').value=opacity+'%';rangePaint(get('opacity'));paintSwatch('fill');
      const selected=grid.querySelector('[aria-pressed="true"]');if(selected)selected.style.backgroundColor=cell.style.backgroundColor;
      changed(field);schedule();
    }
    get('border').oninput=border;get('borderColor').oninput=()=>{if(Number(get('border').value)===0)get('border').value=1;border()};
    get('fill').oninput=()=>{if(Number(get('opacity').value)===0)get('opacity').value=100;fill()};
    get('opacity').oninput=fill;
    get('horizontal').onchange=()=>{
      const align=get('horizontal').value;cell.style.textAlign=align;
      for(const img of cell.querySelectorAll('img')){img.style.marginLeft=align==='left'||align==='justify'?'0':'auto';img.style.marginRight=align==='right'?'0':'auto'}
      changed(field);
    };
    get('vertical').onchange=()=>{cell.style.verticalAlign=get('vertical').value;changed(field)};
    function openPicker(name){
      if(pickerName===name){closePicker();return}
      closePicker();pickerName=name;
      picker=document.createElement('div');picker.className='rt-table-picker';
      picker.innerHTML='<div class="rt-sv" aria-label="Saturation and brightness"><i></i></div><input class="rt-table-hue" type="range" min="0" max="359" aria-label="Hue"><div class="rt-table-hex-row"><label>HEX<input type="text" maxlength="7" spellcheck="false" aria-label="Hex color"></label><button type="button" data-close-picker>Done</button></div><div class="rt-table-quick-colors"></div>';
      const sv=picker.querySelector('.rt-sv'),hue=picker.querySelector('[type=range]'),hex=picker.querySelector('[type=text]');
      let [h,s,v]=hsv(get(name).value);
      const paint=(apply=true,updateHex=true)=>{
        hue.value=h;sv.style.backgroundColor=hexColor(h,1,1);
        const point=sv.querySelector('i');point.style.left=s*100+'%';point.style.top=(1-v)*100+'%';
        const value=hexColor(h,s,v);if(updateHex)hex.value=value.toUpperCase();
        if(apply){get(name).value=value;get(name).dispatchEvent(new Event('input',{bubbles:true}))}
      };
      hue.oninput=()=>{h=Number(hue.value);paint()};
      const update=e=>{const r=sv.getBoundingClientRect();s=clamp((e.clientX-r.left)/r.width,0,1);v=1-clamp((e.clientY-r.top)/r.height,0,1);paint()};
      sv.onpointerdown=e=>{e.preventDefault();sv.setPointerCapture(e.pointerId);update(e)};
      sv.onpointermove=e=>{if(sv.hasPointerCapture(e.pointerId))update(e)};
      hex.oninput=()=>{if(/^#[a-f0-9]{6}$/i.test(hex.value)){[h,s,v]=hsv(hex.value);paint(true,false)}};
      hex.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(/^#[a-f0-9]{6}$/i.test(hex.value))closePicker()}};
      for(const color of ['#ff4a94','#d83c86','#ffb5d5','#c084fc','#687d74','#39ff9e','#38bdf8','#ffffff','#0c1e19']){
        const b=document.createElement('button');b.type='button';b.style.setProperty('--quick',color);b.setAttribute('aria-label',color);
        b.onclick=()=>{[h,s,v]=hsv(color);paint()};picker.querySelector('.rt-table-quick-colors').append(b);
      }
      picker.querySelector('[data-close-picker]').onclick=closePicker;
      panel.querySelector('[data-picker-slot="'+name+'"]').append(picker);
      panel.querySelector('[data-color-toggle="'+name+'"]').setAttribute('aria-expanded','true');paint(false);schedule(true);
    }
    panel.querySelectorAll('[data-color-toggle]').forEach(b=>b.onclick=()=>openPicker(b.dataset.colorToggle));
    panel.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{
      closePicker();
      panel.querySelectorAll('[data-tab]').forEach(t=>t.setAttribute('aria-selected',String(t===b)));
      panel.querySelectorAll('[data-pane]').forEach(p=>p.hidden=p.dataset.pane!==b.dataset.tab);
      panel.querySelector('.rt-table-panel').scrollTop=0;schedule(true);
    });
    panel.querySelector('.rt-table-cells').addEventListener('toggle',()=>schedule(true));
    async function addImage(src,destination,gif=false){
      if(busy||!table.contains(destination))return;busy=true;status.textContent='Loading image…';
      try{
        const safe=postImageUrl(src);if(!safe)throw Error('Invalid image URL.');
        const img=document.createElement('img');img.src=safe;img.alt=gif||/^data:image\/gif;|\.gif(?:[?#]|$)|[?&]format=gif\b/i.test(safe)?'GIF':'';img.referrerPolicy='no-referrer';
        if(active!==state||!table.contains(destination))return;
        if(destination.childNodes.length===1&&destination.firstChild.nodeName==='BR')destination.replaceChildren();
        img.style.cssText='max-width:100%;height:auto;width:100%;display:block';
        const align=destination.style.textAlign||'left';img.style.marginLeft=align==='left'||align==='justify'?'0':'auto';img.style.marginRight=align==='right'?'0':'auto';
        destination.append(img);status.textContent='Image added.';changed(field);refresh();schedule(true);
      }catch(error){status.textContent=error.message||'Could not load image.'}
      finally{busy=false}
    }
    function openMedia(gif){
      const destination=cell;if(!window.RTEditorMedia||confirming)return;confirming=true;
      const d=RTEditorMedia.pickImage({gif,saved:gif,apply:src=>addImage(src,destination,gif)});
      d.addEventListener('close',()=>{confirming=false;schedule(true)},{once:true});
    }
    panel.addEventListener('click',async e=>{
      const action=e.target.closest('[data-action]')?.dataset.action;if(!action)return;
      if(action==='done'){closePanel();return}
      if(action==='image-picker'||action==='gif-picker'){openMedia(action==='gif-picker');return}
      if(action==='borderless'){get('border').value=0;border();return}
      if(action==='clear-fill'){get('opacity').value=0;fill();return}
      if(action==='remove-table'){
        confirming=true;
        const yes=await RT.ask('Remove table?','This will remove the table and all its contents from the draft.','Remove table');
        confirming=false;
        if(!yes||!table.isConnected)return;
        const wrap=table.parentElement.closest('.rt-post-table-wrap');
        if(active===state)closePanel();
        if(wrap&&wrap.childNodes.length===1)wrap.remove();else table.remove();
        lastCells.delete(field);changed(field);return;
      }
      const g=geometry(table);if(!g.valid)return;
      let next=cell;
      if(action==='merge-right'||action==='merge-down')next=mergeCell(g,cell,action==='merge-right'?'right':'down');
      else if(action==='split-cell')next=splitCell(g,cell);
      else if(action.startsWith('row-')||action.startsWith('col-'))next=resizeGrid(table,g,cell,action);
      changed(field);select(next,true);
    });
    document.body.append(spacer,panel);
    if(typeof ResizeObserver!=='undefined'){state.observer=new ResizeObserver(()=>schedule());state.observer.observe(panel);state.observer.observe(table)}
    select(cell,false);positionPanel(true);
  }
  function tableAt(target){
    const field=closest(target,selector),table=closest(target,'table.rt-post-table')||closest(target,'.rt-post-table-wrap')?.querySelector('table.rt-post-table');
    if(!field?.isContentEditable||!table||!field.contains(table))return null;
    return {field,table,cell:closest(target,'td,th')||table.rows[0]?.cells[0]};
  }
  function contextAt(hit){
    if(!hit?.cell)return;
    window.RosethornPostImages?.clear();
    openPanel(hit.field,hit.table,hit.cell);
  }
  document.addEventListener('contextmenu',e=>{
    const hit=tableAt(e.target);if(!hit)return;
    e.preventDefault();e.stopPropagation();
    if(e.pointerType==='touch'||hold){cancelHold();suppressClick={table:hit.table,until:Date.now()+900};getSelection()?.removeAllRanges();if(document.activeElement===hit.field)hit.field.blur()}
    contextAt(hit);
  },true);
  function cancelHold(){if(hold){clearTimeout(hold.timer);hold=null}}
  document.addEventListener('pointerdown',e=>{
    cancelHold();
    const hit=tableAt(e.target);
    if(active&&!active.confirming&&!active.panel.contains(e.target)&&!closest(e.target,'.rt-csel-menu.open')){
      if(hit?.table===active.table){if(e.button===0&&hit.cell!==active.cell)active.select(hit.cell,false)}
      else if(!closest(e.target,'[data-post-table]'))closePanel();
    }
    if(e.pointerType!=='touch'||!hit)return;
    const touch={id:e.pointerId,x:e.clientX,y:e.clientY,hit,timer:null};
    touch.timer=setTimeout(()=>{
      if(hold!==touch||!hit.table.isConnected)return;
      hold=null;suppressClick={table:hit.table,until:Date.now()+900};
      getSelection()?.removeAllRanges();if(document.activeElement===hit.field)hit.field.blur();
      contextAt(hit);
    },520);
    hold=touch;
  },true);
  document.addEventListener('pointermove',e=>{if(hold?.id===e.pointerId&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>9)cancelHold()},true);
  for(const name of ['pointerup','pointercancel'])document.addEventListener(name,e=>{if(hold?.id===e.pointerId)cancelHold()},true);
  document.addEventListener('click',e=>{
    if(suppressClick&&Date.now()<suppressClick.until&&suppressClick.table.contains(e.target)){e.preventDefault();e.stopImmediatePropagation();suppressClick=null;return}
    suppressClick=null;
  },true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&active&&!active.confirming){e.preventDefault();closePanel()}});
  document.addEventListener('scroll',()=>schedule(),true);window.addEventListener('resize',()=>schedule(true));window.visualViewport?.addEventListener('resize',()=>schedule(true));
  document.addEventListener('click',e=>{
    const button=e.target.closest('[data-post-table]');if(!button)return;
    const field=editorFor(button);if(!field||!field.isContentEditable)return;
    const cell=lastCells.get(field),table=cell?.closest('table.rt-post-table');
    if(table&&field.contains(table)){openPanel(field,table,cell);return}
    closePanel();const created=makeTable(field);focusCell(field,created.rows[0].cells[0]);
  });
})();
