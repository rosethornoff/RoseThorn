// Shared character and post comments: approved gallery only.
window.commentGif=function(form,mount,notify){
  const box=document.createElement('div');box.className='rt-gif-picker';
  box.innerHTML='<button type="button" aria-expanded="false">GIF</button><button hidden type="button" title="Remove GIF"><img alt="Selected GIF"> ×</button>';
  mount.before(box);
  const [toggle,remove]=box.querySelectorAll('button'),preview=remove.firstChild;
  let src='';
  function select(url){src=url;remove.hidden=!src;if(src)preview.src=src;else preview.removeAttribute('src');}
  toggle.onclick=()=>RTGifGallery.open(toggle,select);
  remove.onclick=()=>select('');
  form.addEventListener('paste',e=>{
    const f=window.RTEditorMedia?.clipboardImage(e)||e.clipboardData?.files[0];
    if(f&&(f.type==='image/gif'||/\.gif$/i.test(f.name||''))){e.preventDefault();notify('Choose GIFs from the approved gallery.');RTGifGallery.open(toggle,select);}
  });
  return {get value(){return src},get busy(){return false},clear:()=>select(''),box};
};
