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
  const textHex=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value.toLowerCase():null;
  const rgb=hex=>{
    let h=hex.slice(1);if(h.length===3)h=[...h].map(c=>c+c).join('');
    return h.match(/../g).map(v=>parseInt(v,16));
  };
  const hex=channels=>'#'+channels.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
  const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
  const lum=channels=>channels.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
  const contrast=(a,b)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  function paintTheme(value,text={},kind='rule'){
    const paint=validPaint(value);
    const stops=(paint?.value.match(/#(?:[\da-f]{6}|[\da-f]{3})(?![\da-f])/gi)||[]).map(rgb);
    if(!stops.length)stops.push(...(kind==='banner'?['#10281f','#182e26','#22151e']:['#122d23','#0e1f19']).map(rgb));
    const samples=[...stops];
    for(let i=1;i<stops.length;i++)for(let n=1;n<5;n++)samples.push(mix(stops[i-1],stops[i],n/5));
    const lights=samples.map(lum),worst=c=>Math.min(...lights.map(l=>contrast(l,lum(c))));
    const light=rgb('#ffffff'),dark=rgb('#000000'),base=worst(light)>=worst(dark)?light:dark;
    const hue=stops.reduce((a,b)=>a.map((v,i)=>v+b[i]/stops.length),[0,0,0]);
    const tinted=amount=>{for(let t=amount;t>0;t-=.025){const c=mix(base,hue,t);if(worst(c)>=4.5)return hex(c);}return hex(base);};
    const manualHeading=textHex(text?.heading),manualBody=textHex(text?.body);
    const heading=manualHeading||(paint?tinted(.34):kind==='banner'?'#ff2f87':'#f7e6ee');
    const body=manualBody||(paint?tinted(.10):kind==='banner'?'#f7e6ee':'#c9b1bd');
    const shadow=color=>{
      if(worst(rgb(color))>=4.5)return '';
      const halo=lum(rgb(color))>.18?'#000000c9':'#ffffffc9';
      return '0 0 2px '+halo+', 1px 0 1px '+halo+', -1px 0 1px '+halo+', 0 1px 1px '+halo+', 0 -1px 1px '+halo;
    };
    return {paint,heading,body,manualHeading,manualBody,headingShadow:shadow(heading),bodyShadow:shadow(body)};
  }
  function applyPaint(node,value,text={},kind='rule'){
    const theme=paintTheme(value,text,kind);
    const set=(key,v)=>v?node.style.setProperty(key,v):node.style.removeProperty(key);
    set('--policy-background',theme.paint?.value);
    set('--policy-heading-color',theme.paint||theme.manualHeading?theme.heading:null);
    set('--policy-body-color',theme.paint||theme.manualBody?theme.body:null);
    set('--policy-heading-shadow',theme.paint||theme.manualHeading?theme.headingShadow:null);
    set('--policy-body-shadow',theme.paint||theme.manualBody?theme.bodyShadow:null);
    node.classList.toggle('policy-custom-paint',!!(theme.paint||theme.manualHeading||theme.manualBody));
    return theme;
  }
  function paintEditor(host,label,value,{kind='rule',fallback=()=>null,change=()=>{},inherit=false,text={},textFallback=()=>({})}={}){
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
    const textControls=el('div','policy-text-controls');
    const textInputs={};
    for(const [key,name] of [['heading','Heading color'],['body','Text color']]){
      const group=el('div','policy-text-control'),label=el('label','',name),select=el('select','policy-paint-mode');select.dataset.nativeSelect='true';
      for(const [id,title] of [...(inherit?[['inherit','Inherit default']]:[]),['auto','Automatic'],['manual','Custom color']]){
        const option=el('option','',title);option.value=id;select.append(option);
      }
      const picker=el('input','policy-text-picker');picker.type='color';picker.setAttribute('aria-label',name+' picker');picker.value=textHex(text?.[key])||'#f7e6ee';
      select.value=textHex(text?.[key])?'manual':inherit&&!Object.hasOwn(text||{},key)?'inherit':'auto';
      label.append(select);group.append(label,picker);textControls.append(group);textInputs[key]={select,picker};
    }
    host.append(textControls);
    const preview=el('div','policy-paint-preview');preview.dataset.kind=kind;preview.setAttribute('aria-label','Background and text preview');
    preview.append(el('strong','policy-preview-heading','Heading'),el('span','policy-preview-body','Text'));
    host.append(preview);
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
    function readText(){
      const result={};
      for(const [key,{select,picker}] of Object.entries(textInputs)){
        if(select.value==='manual')result[key]=picker.value;
        else if(inherit&&select.value==='auto')result[key]=null;
      }
      return result;
    }
    function refresh(){
      const built=mode.value==='solid'||mode.value==='gradient',gradient=mode.value==='gradient',advanced=mode.value==='custom';
      builder.hidden=!built;first.disabled=!built;secondLabel.hidden=angleLabel.hidden=!gradient;second.disabled=angle.disabled=!gradient;
      customLabel.hidden=!advanced;custom.disabled=!advanced;
      const chosen=validPaint(read());
      custom.setCustomValidity(advanced&&!chosen?'Enter a valid CSS gradient using HEX colors.':'');
      const paint=chosen||validPaint(fallback());
      const theme=applyPaint(preview,paint?.value,{...(inherit?textFallback():{}),...readText()},kind);
      for(const [key,{select,picker}] of Object.entries(textInputs)){
        const manual=select.value==='manual';
        picker.disabled=!manual;picker.hidden=!manual;
        if(!manual)picker.value=theme[key];
      }
    }
    custom.addEventListener('invalid',()=>{host.closest('details')?.setAttribute('open','');});
    mode.addEventListener('change',()=>{if(mode.value==='custom'&&!custom.value)custom.value='linear-gradient('+angle.value+'deg, '+first.value+', '+second.value+')';refresh();change();});
    for(const input of [first,second,angle,custom])input.addEventListener('input',()=>{refresh();change();});
    for(const {select,picker} of Object.values(textInputs)){
      select.addEventListener('change',()=>{refresh();change();});
      picker.addEventListener('input',()=>{refresh();change();});
    }
    refresh();
    return {read,readText,refresh};
  }
  const dateLabel=value=>{
    const d=new Date(value+'T00:00:00Z');
    return Number.isNaN(d.getTime())?value:d.toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'});
  };
  function localDate(){
    const d=new Date(),two=n=>String(n).padStart(2,'0');
    return d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate());
  }
  const searchWordPattern=()=>/[\p{L}\p{N}\p{M}]+(?:['’_-][\p{L}\p{N}\p{M}]+)*/gu;
  function searchPattern(value){
    const words=[...new Set((value.match(searchWordPattern())||[]).filter(word=>(word.match(/[\p{L}\p{N}]/gu)||[]).length>=3).map(word=>word.toLocaleLowerCase()))];
    return words.length?words:null;
  }
  const wordMatches=(word,pattern)=>pattern.some(part=>word.toLocaleLowerCase().includes(part));
  function matches(value,pattern){
    for(const word of String(value??'').matchAll(searchWordPattern()))if(wordMatches(word[0],pattern))return true;
    return false;
  }
  function highlight(target,value,pattern){
    const text=String(value??'');
    if(!pattern){target.textContent=text;return target;}
    let offset=0;
    for(const match of text.matchAll(searchWordPattern())){
      const word=match[0],start=match.index;
      if(!wordMatches(word,pattern))continue;
      if(start>offset)target.append(document.createTextNode(text.slice(offset,start)));
      target.append(el('mark','policy-search-match',word));
      offset=start+word.length;
    }
    if(offset<text.length)target.append(document.createTextNode(text.slice(offset)));
    return target;
  }
  function appendBody(target,body,pattern=null){
    let paragraph=[],list=null;
    function flush(){if(paragraph.length){target.append(highlight(el('p',''),paragraph.join('\n'),pattern));paragraph=[];}}
    for(const line of String(body||'').replace(/\r/g,'').split('\n')){
      if(/^\s*[-•]\s+/.test(line)){
        flush();if(!list){list=el('ul','');target.append(list);}
        list.append(highlight(el('li',''),line.replace(/^\s*[-•]\s+/,''),pattern));
      }else{
        list=null;if(!line.trim())flush();else paragraph.push(line);
      }
    }
    flush();
  }
  let searching=false,normalOpen=new Set();
  function renderRule(page,section,index,pattern){
    const title=String(section?.title||''),body=String(section?.body||'');
    const detail=el('details','policy-rule'),key=String(page.id)+':'+index;
    detail.dataset.key=key;detail.open=!!pattern||normalOpen.has(key);
    applyPaint(detail,validPaint(section?.color)?.value||page?.rules_color,{...page?.rules_text_colors,...section?.text_colors});
    const summary=el('summary','policy-rule-summary');
    summary.append(el('span','policy-rule-num',String(index+1).padStart(2,'0')),highlight(el('span','policy-rule-title'),title,pattern));
    const arrow=el('span','policy-rule-chevron');arrow.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';summary.append(arrow);
    const content=el('div','policy-rule-body');appendBody(content,body,pattern);
    detail.append(summary,content);return detail;
  }
  function renderRules(){
    const pattern=searchPattern(search.value);
    if(!searching)normalOpen=new Set([...rules.querySelectorAll('details[open]')].map(node=>node.dataset.key));
    searching=!!pattern;
    rules.replaceChildren();
    for(const page of pattern?pages:[active()].filter(Boolean)){
      const sections=Array.isArray(page.sections)?page.sections:[];
      if(!pattern){sections.forEach((section,index)=>rules.append(renderRule(page,section,index,null)));continue;}
      const hits=sections.map((section,index)=>({section,index})).filter(({section})=>matches(section?.title,pattern)||matches(section?.body,pattern));
      if(!hits.length)continue;
      const group=el('section','policy-search-group');
      group.append(el('h2','policy-search-heading',page.title));
      hits.forEach(({section,index})=>group.append(renderRule(page,section,index,pattern)));
      rules.append(group);
    }
    $('policyEmpty').hidden=rules.children.length>0;
    $('policyEmpty').textContent=pattern?'No matching rules found across the policies.':'No rules have been added to this policy yet.';
  }
  function render(direction=0){
    const page=active(),index=pages.findIndex(item=>item.id===activeId);
    $('policyContent').hidden=false;
    banner.hidden=!page;search.hidden=!page;rules.hidden=!page;
    $('policyStaff').hidden=!staff;$('policyEdit').hidden=!page;
    if(!page){rules.replaceChildren();$('policyEmpty').hidden=false;$('policyEmpty').textContent='No policies have been published yet.';return;}
    applyPaint(banner,page.banner_color,page.banner_text_colors,'banner');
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
    if(!search.value.trim())rules.replaceChildren();render(direction);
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
      if(!active()){activeId=pages[0]?.id??null;if(!search.value.trim())rules.replaceChildren();}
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
    const style=el('details','policy-individual-paint'),styleSummary=el('summary','','Rule appearance (optional)'),styleHost=el('div','');
    style.append(styleSummary,styleHost);
    const controller=paintEditor(styleHost,'Rule background',value.color,{inherit:true,fallback:()=>rulesPaint?.read(),text:value.text_colors,textFallback:()=>rulesPaint?.readText()||{}});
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
    bannerPaint=paintEditor($('policyBannerPaint'),'Banner background',editing?.banner_color,{kind:'banner',text:editing?.banner_text_colors});
    rulesPaint=paintEditor($('policyRulesPaint'),'Default rule background',editing?.rules_color,{text:editing?.rules_text_colors,change:()=>{for(const field of ruleEditor.children)individualPaints.get(field)?.refresh();}});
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
    const sections=[...ruleEditor.children].map(node=>({title:node.querySelector('.policy-edit-rule-title').value,body:node.querySelector('.policy-edit-rule-body').value,color:individualPaints.get(node)?.read()||null,text_colors:individualPaints.get(node)?.readText()||{}}));
    const data={kicker:get('policyEditKicker'),title:get('policyEditTitle'),description:get('policyEditDescription'),published_on:get('policyEditDate'),sort_order:Number(get('policyEditOrder')),sections,banner_color:bannerPaint.read(),rules_color:rulesPaint.read(),banner_text_colors:bannerPaint.readText(),rules_text_colors:rulesPaint.readText()};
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