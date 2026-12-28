(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
  const get=(id)=>$(id).value;
  const set=(id,value)=>{$(id).value=value??'';};
  const editor=$('policyEditor'),form=$('policyForm'),ruleEditor=$('policyEditRules');
  const search=$('policySearch'),rules=$('policyRules'),banner=$('policyBanner');
  let pages=[],activeId=null,staff=false,editing=null,saving=false,loading=false,lastLoad=0,reloadOnClose=false;
  const sorted=list=>list.slice().sort((a,b)=>a.sort_order-b.sort_order||String(a.id).localeCompare(String(b.id)));
  const active=()=>pages.find(page=>page.id===activeId);
  let bannerPaint,rulesPaint;
  const individualPaints=new WeakMap();
  const validPaint=value=>RT.tagBioColor(value);
  function applyPaint(node,value){
    const paint=validPaint(value);
    if(paint)node.style.setProperty('--policy-background',paint.value);
    else node.style.removeProperty('--policy-background');
    node.classList.toggle('policy-light-paint',!!paint?.light);
  }
  function paintEditor(host,label,value,{kind='rule',fallback=()=>null,change=()=>{},inherit=false}={}){
    host.replaceChildren();host.classList.add('policy-paint-editor');
    const heading=el('label','policy-paint-label',label);
    const mode=el('select','policy-paint-mode');mode.dataset.nativeSelect='true';
    for(const [key,name] of [['default',inherit?'Inherit banner rules':'Site default'],['solid','Solid color'],['gradient','Linear gradient'],['custom','Custom CSS gradient']]){
      const option=el('option','',name);option.value=key;mode.append(option);
    }
    heading.append(mode);host.append(heading);
    const builder=el('div','policy-paint-builder');
    const firstLabel=el('label','','Color 1'),first=el('input','');first.type='color';first.value=kind==='banner'?'#10281f':'#122d23';firstLabel.append(first);
    const secondLabel=el('label','','Color 2'),second=el('input','');second.type='color';second.value=kind==='banner'?'#22151e':'#0e1f19';secondLabel.append(second);
    const angleLabel=el('label','','Angle (°)'),angle=el('input','');angle.type='number';angle.min='0';angle.max='360';angle.step='1';angle.value='120';angleLabel.append(angle);
    builder.append(firstLabel,secondLabel,angleLabel);host.append(builder);
    const customLabel=el('label','','Gradient CSS'),custom=el('input','');custom.type='text';custom.maxLength=1000;custom.placeholder='linear-gradient(120deg, #10281f, #22151e)';customLabel.append(custom);host.append(customLabel);
    const preview=el('div','policy-paint-preview','Aa');preview.dataset.kind=kind;preview.setAttribute('aria-label','Background preview');host.append(preview);
    const initial=validPaint(value);
    mode.value='default';
    if(initial){
      if(!initial.gradient){mode.value='solid';first.value=initial.hex;}
      else{
        const match=initial.value.match(/^linear-gradient\(\s*(\d{1,3})deg,\s*(#[\da-f]{6}),\s*(#[\da-f]{6})\s*\)$/i);
        if(match&&Number(match[1])<=360){mode.value='gradient';angle.value=match[1];first.value=match[2];second.value=match[3];}
        else{mode.value='custom';custom.value=initial.value;first.value=initial.hex;}
      }
    }
    function read(){
      if(mode.value==='solid')return first.value;
      if(mode.value==='gradient')return 'linear-gradient('+Math.min(360,Math.max(0,Number(angle.value)||0))+'deg, '+first.value+', '+second.value+')';
      if(mode.value==='custom')return custom.value.trim();
      return null;
    }
    function refresh(){
      const built=mode.value==='solid'||mode.value==='gradient',gradient=mode.value==='gradient',advanced=mode.value==='custom';
      builder.hidden=!built;first.disabled=!built;secondLabel.hidden=angleLabel.hidden=!gradient;second.disabled=angle.disabled=!gradient;
      customLabel.hidden=!advanced;custom.disabled=!advanced;
      const chosen=validPaint(read());
      custom.setCustomValidity(advanced&&!chosen?'Enter a valid CSS gradient using HEX colors.':'');
      const paint=chosen||validPaint(fallback());
      if(paint)preview.style.setProperty('--policy-background',paint.value);
      else preview.style.removeProperty('--policy-background');
      preview.classList.toggle('policy-light-paint',!!paint?.light);
    }
    custom.addEventListener('invalid',()=>{host.closest('details')?.setAttribute('open','');});
    mode.addEventListener('change',()=>{if(mode.value==='custom'&&!custom.value)custom.value='linear-gradient('+angle.value+'deg, '+first.value+', '+second.value+')';refresh();change();});
    for(const input of [first,second,angle,custom])input.addEventListener('input',()=>{refresh();change();});
    refresh();
    return {read,refresh};
  }
  const dateLabel=value=>{
    const d=new Date(value+'T00:00:00Z');
    return Number.isNaN(d.getTime())?value:d.toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'});
  };
  function localDate(){
    const d=new Date(),two=n=>String(n).padStart(2,'0');
    return d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate());
  }
  function appendBody(target,body){
    let paragraph=[],list=null;
    function flush(){if(paragraph.length){target.append(el('p','',paragraph.join('\n')));paragraph=[];}}
    for(const line of String(body||'').replace(/\r/g,'').split('\n')){
      if(/^\s*[-•]\s+/.test(line)){
        flush();if(!list){list=el('ul','');target.append(list);}
        list.append(el('li','',line.replace(/^\s*[-•]\s+/,'')));
      }else{
        list=null;if(!line.trim())flush();else paragraph.push(line);
      }
    }
    flush();
  }
  function renderRules(){
    const page=active(),q=search.value.trim().toLocaleLowerCase();
    const open=new Set([...rules.querySelectorAll('details[open]')].map(node=>node.dataset.index));
    rules.replaceChildren();
    const sections=Array.isArray(page?.sections)?page.sections:[];
    sections.forEach((section,index)=>{
      const title=String(section?.title||''),body=String(section?.body||'');
      if(q&&!(title+' '+body).toLocaleLowerCase().includes(q))return;
      const detail=el('details','policy-rule');detail.dataset.index=String(index);detail.open=open.has(String(index));
      applyPaint(detail,validPaint(section?.color)?.value||page?.rules_color);
      const summary=el('summary','policy-rule-summary');
      summary.append(el('span','policy-rule-num',String(index+1).padStart(2,'0')),el('span','policy-rule-title',title));
      const arrow=el('span','policy-rule-chevron');arrow.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';summary.append(arrow);
      const content=el('div','policy-rule-body');appendBody(content,body);
      detail.append(summary,content);rules.append(detail);
    });
    $('policyEmpty').hidden=rules.children.length>0;
    $('policyEmpty').textContent=q?'No sections match your search.':'No rules have been added to this policy yet.';
  }
  function render(direction=0){
    const page=active(),index=pages.findIndex(item=>item.id===activeId);
    $('policyContent').hidden=false;
    banner.hidden=!page;search.hidden=!page;rules.hidden=!page;
    $('policyStaff').hidden=!staff;$('policyEdit').hidden=!page;
    if(!page){rules.replaceChildren();$('policyEmpty').hidden=false;$('policyEmpty').textContent='No policies have been published yet.';return;}
    applyPaint(banner,page.banner_color);
    $('policyKicker').textContent=page.kicker;
    $('policyTitle').textContent=page.title;
    $('policyDescription').textContent=page.description;
    $('policyDate').dateTime=page.published_on;$('policyDate').textContent=dateLabel(page.published_on);
    $('policyPosition').textContent=(index+1)+' / '+pages.length;
    $('policyPrev').disabled=$('policyNext').disabled=pages.length<2;
    document.title=page.title+' — Rosethorn';
    renderRules();
    if(direction&&banner.querySelector('.policy-banner-copy').animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      banner.querySelector('.policy-banner-copy').animate([{opacity:0,transform:'translateX('+(direction*20)+'px)'},{opacity:1,transform:'translateX(0)'}],{duration:220,easing:'ease-out'});
    }
  }
  function switchPage(direction){
    if(pages.length<2)return;
    const i=pages.findIndex(item=>item.id===activeId);
    activeId=pages[(i+direction+pages.length)%pages.length].id;
    search.value='';rules.replaceChildren();render(direction);
  }
  async function load(force=false){
    if(loading||editor.open||(!force&&Date.now()-lastLoad<30000))return;
    loading=true;$('policyRetry').hidden=true;
    try{
      const data=await RT.policyPages();
      const next=sorted(Array.isArray(data)?data:[]);
      const changed=JSON.stringify(next.map(page=>[page.id,page.revision]))!==JSON.stringify(pages.map(page=>[page.id,page.revision]));
      const initial=$('policyContent').hidden;
      pages=next;
      if(!active()){activeId=pages[0]?.id??null;search.value='';rules.replaceChildren();}
      if(initial||changed)render();
      $('policyStatus').textContent='';lastLoad=Date.now();
    }catch(error){
      $('policyStatus').textContent='Could not load the latest policies. Please try again.';
      $('policyRetry').hidden=false;
    }finally{loading=false;}
  }
  function ruleButton(label,action){
    const button=el('button','policy-button',label);button.type='button';button.onclick=action;return button;
  }
  function numberRules(){
    const items=[...ruleEditor.children];
    items.forEach((item,index)=>{
      item.querySelector('.policy-rule-index').textContent='Rule '+(index+1);
      const [up,down]=item.querySelectorAll('.policy-move');
      up.disabled=index===0;down.disabled=index===items.length-1;
    });
    $('policyAddRule').disabled=items.length>=100;
  }
  function addRule(value={}){
    if(ruleEditor.children.length>=100)return;
    const field=el('fieldset','policy-rule-edit'),head=el('div','policy-rule-edit-head');
    const index=el('strong','policy-rule-index'),controls=el('div','policy-rule-controls');
    const up=ruleButton('↑',()=>{if(field.previousElementSibling)ruleEditor.insertBefore(field,field.previousElementSibling);numberRules();});
    const down=ruleButton('↓',()=>{if(field.nextElementSibling)ruleEditor.insertBefore(field.nextElementSibling,field);numberRules();});
    up.classList.add('policy-move');down.classList.add('policy-move');up.setAttribute('aria-label','Move rule up');down.setAttribute('aria-label','Move rule down');
    const remove=ruleButton('Remove',()=>{field.remove();numberRules();});
    controls.append(up,down,remove);head.append(index,controls);
    const titleLabel=el('label','','Rule title'),title=el('input','policy-edit-rule-title');title.required=true;title.maxLength=160;title.value=value.title||'';titleLabel.append(title);
    const bodyLabel=el('label','','Rule text'),body=el('textarea','policy-edit-rule-body');body.rows=5;body.maxLength=20000;body.value=value.body||'';bodyLabel.append(body);
    const style=el('details','policy-individual-paint'),styleSummary=el('summary','','Rule background (optional)'),styleHost=el('div','');
    style.append(styleSummary,styleHost);
    const controller=paintEditor(styleHost,'Rule background',value.color,{inherit:true,fallback:()=>rulesPaint?.read()});
    individualPaints.set(field,controller);
    field.append(head,titleLabel,bodyLabel,style);ruleEditor.append(field);numberRules();return title;
  }
  function openEditor(isNew){
    if(!staff||saving)return;
    editing=isNew?null:active();
    if(!isNew&&!editing)return;
    $('policyEditorTitle').textContent=isNew?'Add policy banner':'Edit banner & rules';
    set('policyEditKicker',editing?.kicker||'Legal & Security');set('policyEditTitle',editing?.title||'');
    set('policyEditDescription',editing?.description||'');set('policyEditDate',editing?.published_on||localDate());
    set('policyEditOrder',editing?.sort_order??Math.min(100000,Math.max(-1,...pages.map(p=>p.sort_order))+1));
    ruleEditor.replaceChildren();
    bannerPaint=paintEditor($('policyBannerPaint'),'Banner background',editing?.banner_color,{kind:'banner'});
    rulesPaint=paintEditor($('policyRulesPaint'),'Default rule background',editing?.rules_color,{change:()=>{for(const field of ruleEditor.children)individualPaints.get(field)?.refresh();}});
    if(editing)for(const rule of editing.sections||[])addRule(rule);
    else addRule();
    numberRules();$('policyEditorError').textContent='';reloadOnClose=false;editor.showModal();
  }
  const close=()=>{if(!saving)editor.close();};
  $('policyClose').onclick=close;$('policyCancel').onclick=close;
  editor.addEventListener('cancel',e=>{if(saving)e.preventDefault();});
  editor.addEventListener('close',()=>{if(reloadOnClose)load(true);});
  $('policyAddRule').onclick=()=>addRule()?.focus();
  $('policyEdit').onclick=()=>openEditor(false);$('policyAdd').onclick=()=>openEditor(true);
  form.onsubmit=async e=>{
    e.preventDefault();if(!staff||saving)return;
    const sections=[...ruleEditor.children].map(node=>({title:node.querySelector('.policy-edit-rule-title').value,body:node.querySelector('.policy-edit-rule-body').value,color:individualPaints.get(node)?.read()||null}));
    const data={kicker:get('policyEditKicker'),title:get('policyEditTitle'),description:get('policyEditDescription'),published_on:get('policyEditDate'),sort_order:Number(get('policyEditOrder')),sections,banner_color:bannerPaint.read(),rules_color:rulesPaint.read()};
    saving=true;$('policySave').disabled=true;$('policyEditorError').textContent='';$('policySave').textContent='Saving…';
    try{
      const saved=await RT.savePolicyPage(editing?.id||null,data,editing?.revision);
      pages=sorted([...pages.filter(p=>p.id!==saved.id),saved]);activeId=saved.id;
      search.value='';rules.replaceChildren();render();editor.close();$('policyStatus').textContent='Changes saved.';
      lastLoad=Date.now();
    }catch(error){
      if(error.status===409){reloadOnClose=true;$('policyEditorError').textContent='This policy was changed by another moderator. Copy your edits, close this editor and reopen the latest version.';}
      else if(error.status===403)$('policyEditorError').textContent='You do not have permission to publish policy changes.';
      else if(error.status===400)$('policyEditorError').textContent='Check the fields and text limits, then try again.';
      else $('policyEditorError').textContent='Changes could not be saved. Your edits are still here; try again.';
    }finally{saving=false;$('policySave').disabled=false;$('policySave').textContent='Save changes';}
  };
  $('policyPrev').onclick=()=>switchPage(-1);$('policyNext').onclick=()=>switchPage(1);
  search.addEventListener('input',renderRules);
  banner.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();switchPage(e.key==='ArrowLeft'?-1:1);}});
  let swipe=null;
  banner.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse'&&!e.target.closest('button'))swipe={x:e.clientX,y:e.clientY,id:e.pointerId};});
  banner.addEventListener('pointerup',e=>{if(!swipe||swipe.id!==e.pointerId)return;const x=e.clientX-swipe.x,y=e.clientY-swipe.y;swipe=null;if(Math.abs(x)>55&&Math.abs(x)>Math.abs(y)*1.3)switchPage(x<0?1:-1);});
  banner.addEventListener('pointercancel',()=>{swipe=null;});
  $('policyRetry').onclick=()=>load(true);
  window.addEventListener('focus',()=>load());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});
  (async()=>{
    await RT.ready;
    load(true);
    staff=!new URLSearchParams(location.search).has('authorPreview')&&await RT.isAdmin().catch(()=>false);
    $('policyStaff').hidden=!staff;
  })().catch(()=>{$('policyStatus').textContent='Could not connect. Please try again.';$('policyRetry').hidden=false;});
})();