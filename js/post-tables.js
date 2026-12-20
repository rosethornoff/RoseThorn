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
  function changed(field) { field.dispatchEvent(new Event('input',{bubbles:true})); }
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
  function openPanel(field,table,cell) {
    const dialog=document.createElement('dialog');
    dialog.className='rt-table-dialog';
    dialog.setAttribute('aria-label','Post table editor');
    dialog.innerHTML='<header><strong>Table</strong><button type="button" data-action="done" aria-label="Close">×</button></header>'+
      '<div class="rt-table-panel"><div class="rt-table-grid-head"><strong>Choose a cell</strong><span data-dimensions></span></div><div class="rt-table-grid-scroll"><div class="rt-table-grid" aria-label="Table cells"></div></div>'+
      '<section><h3>Rows & columns</h3><div class="rt-table-actions"><button type="button" data-action="row-before">+ Row above</button><button type="button" data-action="row-after">+ Row below</button><button type="button" data-action="col-before">+ Column left</button><button type="button" data-action="col-after">+ Column right</button><button type="button" data-action="row-remove">− Row</button><button type="button" data-action="col-remove">− Column</button></div></section>'+
      '<section><h3>Table borders</h3><div class="rt-table-settings"><label>Thickness <output data-border-value></output><input type="range" name="border" min="0" max="12" value="1"></label><label>Color<input type="color" name="borderColor" value="#687d74"></label></div><button type="button" data-action="borderless">No borders</button></section>'+
      '<section><h3>Selected cell</h3><div class="rt-table-settings"><label>Fill color<input type="color" name="fill" value="#d83c86"></label><label>Fill opacity <output data-opacity-value></output><input type="range" name="opacity" min="0" max="100" value="0"></label></div><button type="button" data-action="clear-fill">No fill</button><div class="rt-table-align"><label>Horizontal<select name="horizontal"><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option><option value="justify">Justify</option></select></label><label>Vertical<select name="vertical"><option value="top">Top</option><option value="middle">Middle</option><option value="bottom">Bottom</option></select></label></div></section>'+
      '<section><h3>Image / GIF in cell</h3><label>Image URL<input name="imageUrl" type="url" placeholder="https://…"></label><div class="rt-table-media"><button type="button" data-action="image-url">Add image</button><label class="rt-table-upload">Upload<input name="upload" type="file" accept="image/png,image/jpeg,image/gif,image/webp"></label></div><div data-media-list class="rt-table-media-list"></div></section><p role="status" class="rt-table-status"></p></div>'+
      '<footer><button type="button" data-action="remove-table" class="rt-table-danger">Remove table</button><button type="button" data-action="done" class="rt-table-done">Done</button></footer>';
    const get=n=>dialog.querySelector('[name="'+n+'"]'), status=dialog.querySelector('[role=status]'), grid=dialog.querySelector('.rt-table-grid');
    const allCells=()=>[...table.rows].flatMap(row=>[...row.cells]);
    let busy=false;
    const rows=()=>[...table.rows];
    const isRegular=()=>allCells().every(c=>c.rowSpan===1&&c.colSpan===1)&&rows().every(r=>r.cells.length===table.rows[0].cells.length);
    function refresh() {
      if(!cell?.isConnected||!table.contains(cell))cell=table.rows[0]?.cells[0];
      if(!cell){dialog.close();return;}
      const r=rows(), width=Math.max(...r.map(row=>row.cells.length));
      grid.style.gridTemplateColumns='repeat('+width+', minmax(38px, 1fr))';
      grid.replaceChildren();
      for(const row of r)for(const item of row.cells){
        const b=document.createElement('button');
        b.type='button'; b.className='rt-table-grid-cell'; b.setAttribute('aria-pressed',String(item===cell));
        b.setAttribute('aria-label','Row '+(row.rowIndex+1)+', column '+(item.cellIndex+1));
        b.textContent=(row.rowIndex+1)+':'+(item.cellIndex+1);
        b.style.backgroundColor=item.style.backgroundColor||'';
        b.onclick=()=>{cell=item;refresh();};grid.append(b);
      }
      dialog.querySelector('[data-dimensions]').textContent=r.length+' × '+width;
      const [fill,opacity]=colorInfo(cell.style.backgroundColor,'#d83c86');
      get('fill').value=fill; get('opacity').value=opacity;
      dialog.querySelector('[data-opacity-value]').value=opacity+'%';
      const sample=allCells()[0], computed=getComputedStyle(sample);
      const border=sample.style.borderTopStyle==='none'?0:parseFloat(computed.borderTopWidth)||0;
      get('border').value=border;dialog.querySelector('[data-border-value]').value=border+' px';
      get('borderColor').value=colorInfo(sample.style.borderTopColor||computed.borderTopColor,'#687d74')[0];
      get('horizontal').value=['left','center','right','justify'].includes(cell.style.textAlign)?cell.style.textAlign:'left';
      get('vertical').value=['top','middle','bottom'].includes(cell.style.verticalAlign)?cell.style.verticalAlign:'top';
      const regular=isRegular();
      for(const btn of dialog.querySelectorAll('[data-action^="row-"],[data-action^="col-"]')){
        const action=btn.dataset.action;
        btn.disabled=!regular||(action==='row-remove'?r.length<=1:action==='col-remove'?width<=1:action.startsWith('row-')?r.length>=maxRows:width>=maxCols);
      }
      const media=dialog.querySelector('[data-media-list]');media.replaceChildren();
      [...cell.querySelectorAll('img')].forEach((img,i)=>{
        const b=document.createElement('button');b.type='button';b.textContent='Remove image '+(i+1);
        b.onclick=()=>{img.remove();if(!cell.childNodes.length)cell.append(document.createElement('br'));changed(field);refresh()};media.append(b);
      });
    }
    function border() {
      const px=Number(get('border').value);
      for(const item of allCells()) {
        item.style.border=px===0?'0 none':px+'px solid '+get('borderColor').value;
      }
      dialog.querySelector('[data-border-value]').value=px+' px';changed(field);
    }
    function fill() {
      const raw=get('fill').value.slice(1), opacity=Number(get('opacity').value);
      const rgb=[0,2,4].map(i=>parseInt(raw.slice(i,i+2),16));
      cell.style.backgroundColor=opacity===0?'transparent':'rgba('+rgb.join(',')+','+opacity/100+')';
      dialog.querySelector('[data-opacity-value]').value=opacity+'%';
      const selected=grid.querySelector('[aria-pressed="true"]');
      if(selected)selected.style.backgroundColor=cell.style.backgroundColor;
      changed(field);
    }
    get('border').oninput=border;get('borderColor').oninput=()=>{if(Number(get('border').value)===0)get('border').value=1;border()};
    get('fill').oninput=()=>{if(Number(get('opacity').value)===0)get('opacity').value=100;fill()};
    get('opacity').oninput=fill;
    get('horizontal').onchange=()=>{
      const align=get('horizontal').value; cell.style.textAlign=align;
      for(const img of cell.querySelectorAll('img')){img.style.marginLeft=align==='left'||align==='justify'?'0':'auto';img.style.marginRight=align==='right'?'0':'auto';}
      changed(field)
    };
    get('vertical').onchange=()=>{cell.style.verticalAlign=get('vertical').value;changed(field)};
    async function addImage(file) {
      if(busy)return;
      const destination=cell;
      busy=true;status.textContent='Loading image…';
      try{
        if(file&&(!/^image\/(?:png|jpeg|gif|webp)$/.test(file.type)||file.size>5242880))throw Error('Choose a PNG, JPEG, GIF or WebP up to 5 MB.');
        const src=postImageUrl(file?await RT.prepareImage(file,1600):get('imageUrl').value);
        if(!src)throw Error('Enter a secure HTTPS image URL.');
        const img=document.createElement('img');img.src=src;img.alt='';img.referrerPolicy='no-referrer';
        await img.decode();
        if(!dialog.open||!table.contains(destination))return;
        if(destination.childNodes.length===1&&destination.firstChild.nodeName==='BR')destination.replaceChildren();
        img.style.cssText='max-width:100%;height:auto;width:100%;display:block;margin-left:auto;margin-right:auto';
        const align=destination.style.textAlign||'left';img.style.marginLeft=align==='left'||align==='justify'?'0':'auto';img.style.marginRight=align==='right'?'0':'auto';
        destination.append(img);get('imageUrl').value='';status.textContent='Image added.';changed(field);refresh();
      }catch(error){status.textContent=error.message||'Could not load image.';}
      finally{busy=false;get('upload').value='';}
    }
    get('upload').onchange=()=>{const file=get('upload').files[0];if(file)addImage(file)};
    dialog.addEventListener('click',e=>{
      const action=e.target.closest('[data-action]')?.dataset.action;
      if(!action)return;
      if(action==='done'){dialog.close();return;}
      if(action==='image-url'){addImage();return;}
      if(action==='borderless'){get('border').value=0;border();return;}
      if(action==='clear-fill'){get('opacity').value=0;fill();return;}
      if(action==='remove-table'){
        if(!confirm('Remove this table and its contents from the draft?'))return;
        const wrap=table.parentElement.closest('.rt-post-table-wrap');
        if(wrap&&wrap.childNodes.length===1)wrap.remove();else table.remove();
        cell=null;changed(field);dialog.close();return;
      }
      if(!isRegular())return;
      const row=cell.parentElement, ri=row.rowIndex, ci=cell.cellIndex, width=row.cells.length;
      if(action.startsWith('row-')){
        if(action==='row-remove'&&table.rows.length>1){table.deleteRow(ri);cell=table.rows[Math.min(ri,table.rows.length-1)].cells[ci];}
        else if(action!=='row-remove'&&table.rows.length<maxRows){
          const newRow=table.insertRow(ri+(action==='row-after'?1:0));
          for(let i=0;i<width;i++)makeCell(newRow,-1,row.cells[i]);
          cell=newRow.cells[ci];
        }
      } else if(action.startsWith('col-')){
        if(action==='col-remove'&&width>1){for(const r of rows())r.deleteCell(ci);cell=table.rows[ri].cells[Math.min(ci,width-2)];}
        else if(action!=='col-remove'&&width<maxCols){const index=ci+(action==='col-after'?1:0);for(const r of rows())makeCell(r,index,r.cells[ci]);cell=table.rows[ri].cells[index];}
      }
      changed(field);refresh();
    });
    document.body.append(dialog);
    dialog.onclose=()=>{dialog.remove();if(cell)focusCell(field,cell);else field.focus({preventScroll:true});};
    dialog.showModal();refresh();
  }
  document.addEventListener('click',e=>{
    const button=e.target.closest('[data-post-table]');
    if(!button)return;
    const field=editorFor(button);if(!field||!field.isContentEditable)return;
    let cell=lastCells.get(field),table=cell?.closest('table.rt-post-table');
    if(!table||!field.contains(table)){table=makeTable(field);cell=table.rows[0].cells[0];}
    openPanel(field,table,cell);
  });
})();
