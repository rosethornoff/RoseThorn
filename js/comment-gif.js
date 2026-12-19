// Shared by character reviews and feed discussions.
window.commentGif = function(form, mount, notify){
  const box=document.createElement('div');
  box.className='rt-gif-picker';
  box.innerHTML='<button type="button" aria-expanded="false">GIF</button><div hidden><button type="button">Upload GIF</button><input hidden type="file" accept="image/gif"><div class="rt-gif-grid"></div></div><button hidden type="button" title="Remove GIF"><img alt="Selected GIF"> ×</button>';
  mount.before(box);
  const [toggle,upload,remove]=box.querySelectorAll('button'), panel=box.children[1],file=box.querySelector('input'),grid=box.querySelector('.rt-gif-grid'),preview=remove.firstChild;
  let src='',busy=false;
  function select(url){
    src=url;
    if(src)preview.src=src;else preview.removeAttribute('src');
    remove.hidden=!src;
    panel.hidden=true;
    toggle.setAttribute('aria-expanded','false');
  }
  remove.onclick=()=>select('');
  toggle.onclick=async()=>{
    panel.hidden=!panel.hidden;
    toggle.setAttribute('aria-expanded',String(!panel.hidden));
    if(panel.hidden)return;
    grid.textContent='Loading…';
    try{
      const rows=await RT.gifs();
      grid.textContent=rows.length?'':'No saved GIFs';
      for(const row of rows){
        if(!/^(https:\/\/|data:image\/gif;base64,)/i.test(row.src))continue;
        const b=document.createElement('button'),pic=new Image();
        b.type='button';pic.alt='Choose GIF';pic.loading='lazy';pic.src=row.src;
        b.append(pic);b.onclick=()=>select(row.src);grid.append(b);
      }
    }catch{grid.textContent='Cannot load saved GIFs'}
  };
  async function attach(f){
    if(!f||busy)return;
    if(f.type!=='image/gif'||f.size>5242880)return notify('Choose a GIF up to 5 MB.');
    busy=true;
    try{select(await RT.prepareImage(f,900))}catch{notify('Cannot read GIF')}finally{busy=false;file.value=''}
  }
  upload.onclick=()=>file.click();
  file.onchange=()=>attach(file.files[0]);
  form.addEventListener('paste',e=>{
    const f=e.clipboardData?.files[0];
    if(f?.type==='image/gif'){e.preventDefault();attach(f)}
  });
  return {get value(){return src},get busy(){return busy},clear:()=>select(''),box};
};