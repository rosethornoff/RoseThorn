(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  let awards=[],categories=[],active='',staff=false,editingAward=null,editingCategory=null,detail=null,imageDraft='',imageRead=0,ownershipRequest=0;
  const tabs=$('awardTabs'),groups=$('awardGroups'),status=$('awardsStatus'),search=$('awardSearch');
  const awardEditor=$('awardEditor'),categoryEditor=$('categoryEditor'),detailDialog=$('awardDetail');
  function node(tag,cls,content){
    const el=document.createElement(tag);if(cls)el.className=cls;if(content!==undefined)el.textContent=content;return el;
  }
  function safeImage(src){return /^(https:\/\/[^\s"'<>]+|data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=]+)$/i.test(src||'')?src:'';}
  function showImage(img,src){const url=safeImage(src);img.hidden=!url;if(url)img.src=url;else img.removeAttribute('src');}
  function button(label,cls,fn){const b=node('button',cls,label);b.type='button';b.addEventListener('click',fn);return b;}
  function categoryName(id){return categories.find(c=>c.id===id)?.title||'Uncategorized';}
  function choose(id){active=id;render();}
  function render(){
    tabs.replaceChildren();
    const available=[{id:'',title:'All'},...categories];
    if(awards.some(a=>!a.category_id)||!categories.length)available.push({id:'uncategorized',title:'Uncategorized'});
    if(!available.some(c=>c.id===active))active='';
    for(const c of available){
      const tab=button(c.title,'filter-pill'+(c.id===active?' active':''),()=>choose(c.id));
      tab.setAttribute('aria-pressed',String(c.id===active));tabs.append(tab);
    }
    $('editAwardTab').hidden=!staff||!active||active==='uncategorized';
    const term=search.value.trim().toLowerCase();
    const rows=awards.filter(a=>[a.title,a.code,a.description,categoryName(a.category_id)].join(' ').toLowerCase().includes(term));
    groups.replaceChildren();
    let count=0;
    for(const c of available.slice(1)){
      if(active&&active!==c.id)continue;
      const matches=rows.filter(a=>(a.category_id||'uncategorized')===c.id);
      if(!matches.length)continue;
      count+=matches.length;
      const section=node('section','award-group'),grid=node('div','award-grid');
      section.append(node('h2','',c.title),grid);
      for(const award of matches){
        const card=node('article','award-card'),open=button('','award-card-open',()=>openDetail(award));
        const art=node('div','award-art'),img=node('img');img.alt='';img.loading='lazy';img.decoding='async';showImage(img,award.image_url);art.append(img);
        open.append(art,node('span','award-card-title',award.title));card.append(open);
        if(staff)card.append(button('Edit','award-button award-card-edit',()=>openAward(award)));
        grid.append(card);
      }
      groups.append(section);
    }
    status.textContent=count?'':(term?'No matching awards.':'No awards in this category.');
    status.hidden=!!count;
  }
  async function load(){
    [awards,categories]=await Promise.all([RT.awardCatalogPage(),RT.awardCategories()]);
    render();
  }
  function openDetail(a){
    detail=a;$('detailTitle').textContent=a.title;$('detailDescription').textContent=a.description||'';
    $('detailDescription').hidden=!a.description;showImage($('detailImage'),a.image_url);$('detailEdit').hidden=!staff;
    const request=++ownershipRequest,ownership=$('detailOwnership');
    ownership.textContent='Loading statistics…';
    detailDialog.showModal();
    RT.awardOwnershipPercent(a.code).then(value=>{
      if(request!==ownershipRequest||!detailDialog.open)return;
      const percent=value===null?NaN:Number(value);
      if(!Number.isFinite(percent)||percent<0||percent>100){ownership.textContent='Statistics unavailable';return;}
      const formatted=percent>0&&percent<.01?'<0.01':percent.toLocaleString('en-US',{maximumFractionDigits:2});
      ownership.textContent='Owned by '+formatted+'% of users';
    }).catch(()=>{if(request===ownershipRequest&&detailDialog.open)ownership.textContent='Statistics unavailable';});
  }
  function openAward(a=null){
    if(!staff)return;
    editingAward=a;imageRead++;
    $('awardEditorTitle').textContent=a?'Edit award':'Add award';
    $('awardTitle').value=a?.title||'';$('awardCode').value=a?.code||'';$('awardCode').readOnly=!!a;
    const select=$('awardCategory');select.replaceChildren(new Option('Uncategorized',''),...categories.map(c=>new Option(c.title,c.id)));
    select.value=a?.category_id||(a?'':(categories.find(c=>c.id===active)?.id||''));
    $('awardDescription').value=a?.description||'';$('awardOrder').value=a?.sort_order??0;
    imageDraft=a?.image_url||'';$('awardImageUrl').value=/^https:\/\//i.test(imageDraft)?imageDraft:'';$('awardImageFile').value='';
    showImage($('awardImagePreview'),imageDraft);$('awardError').textContent='';awardEditor.showModal();
  }
  function openCategory(c=null){
    if(!staff)return;
    editingCategory=c;$('categoryEditorTitle').textContent=c?'Edit tab':'Add tab';
    $('categoryTitle').value=c?.title||'';$('categoryOrder').value=c?.sort_order??(categories.length?Math.max(...categories.map(x=>x.sort_order))+10:10);
    $('categoryError').textContent='';categoryEditor.showModal();
  }
  $('awardTitle').addEventListener('input',()=>{
    if(!editingAward&&!$('awardCode').dataset.manual)$('awardCode').value=$('awardTitle').value.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,100);
  });
  $('awardCode').addEventListener('input',()=>{$('awardCode').dataset.manual='1';});
  $('addAward').addEventListener('click',()=>{delete $('awardCode').dataset.manual;openAward();});
  $('addAwardTab').addEventListener('click',()=>openCategory());
  $('editAwardTab').addEventListener('click',()=>{const c=categories.find(c=>c.id===active);if(c)openCategory(c);});
  $('detailEdit').addEventListener('click',()=>{detailDialog.close();openAward(detail);});
  search.addEventListener('input',render);
  $('awardImageUrl').addEventListener('input',()=>{imageRead++;const url=$('awardImageUrl').value.trim();if(url){imageDraft=url;$('awardImageFile').value='';}else imageDraft='';showImage($('awardImagePreview'),imageDraft);});
  $('awardImageFile').addEventListener('change',()=>{
    const file=$('awardImageFile').files[0];if(!file)return;const version=++imageRead;
    if(file.size>512*1024||!/^image\/(png|jpeg|webp|gif)$/i.test(file.type)){$('awardError').textContent='Use a PNG, JPEG, WebP or GIF under 512 KB, or an HTTPS image URL.';$('awardImageFile').value='';return;}
    const reader=new FileReader();reader.onload=()=>{if(version!==imageRead)return;imageDraft=String(reader.result);$('awardImageUrl').value='';$('awardError').textContent='';showImage($('awardImagePreview'),imageDraft);};
    reader.onerror=()=>{$('awardError').textContent='Could not read the image.';};reader.readAsDataURL(file);
  });
  function message(e){if(e?.status===409)return 'This code or tab name already exists.';if(e?.status===403||e?.status===401)return 'You do not have permission.';return e?.message||'Could not save. Try again.';}
  $('awardForm').addEventListener('submit',async e=>{
    e.preventDefault();if(!staff)return;const submit=e.submitter||e.currentTarget.querySelector('[type=submit]');
    const url=$('awardImageUrl').value.trim()||imageDraft;
    if(!safeImage(url)){$('awardError').textContent='Choose a valid HTTPS image URL or upload an image.';return;}
    submit.disabled=true;$('awardError').textContent='';
    try{
      await RT.saveAwardCatalog(editingAward?.code||null,{code:$('awardCode').value,title:$('awardTitle').value,description:$('awardDescription').value,image_url:url,category_id:$('awardCategory').value,sort_order:$('awardOrder').value});
      active=$('awardCategory').value||'uncategorized';search.value='';awardEditor.close();await load();
    }catch(error){if(awardEditor.open)$('awardError').textContent=message(error);else{status.hidden=false;status.textContent='Saved; could not refresh awards.';}}finally{submit.disabled=false;}
  });
  $('categoryForm').addEventListener('submit',async e=>{
    e.preventDefault();if(!staff)return;const submit=e.submitter||e.currentTarget.querySelector('[type=submit]');submit.disabled=true;$('categoryError').textContent='';
    try{
      const saved=await RT.saveAwardCategory(editingCategory?.id||null,{title:$('categoryTitle').value,sort_order:$('categoryOrder').value});
      active=saved?.[0]?.id||editingCategory?.id||'';search.value='';categoryEditor.close();await load();
    }catch(error){if(categoryEditor.open)$('categoryError').textContent=message(error);else{status.hidden=false;status.textContent='Saved; could not refresh tabs.';}}finally{submit.disabled=false;}
  });
  document.querySelectorAll('.award-dialog').forEach(dialog=>{
    dialog.querySelector('[data-close]').addEventListener('click',()=>dialog.close());
    dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}});
  });
  (async()=>{
    try{await RT.ready;staff=await RT.canAward().catch(()=>false);$('addAward').hidden=!staff;$('addAwardTab').hidden=!staff;await load();const code=new URLSearchParams(location.search).get('award');const award=awards.find(a=>a.code===code);if(award)openDetail(award);}
    catch{status.textContent='Could not load awards. Please refresh the page.';}
  })();
})();