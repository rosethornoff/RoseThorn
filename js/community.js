(()=>{
  'use strict';
  const $=id=>document.getElementById(id);
  const size=20;
  let offset=0,staff=false,loading=false;
  const number=new Intl.NumberFormat('en-US');
  const date=new Intl.DateTimeFormat('en-US',{dateStyle:'long'});
  function element(tag,text,cls){
    const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;
  }
  async function stats(){
    try{
      const data=await RT.communityStats();
      document.querySelectorAll('[data-stat]').forEach(node=>{
        const value=data?.[node.dataset.stat];
        node.textContent=Number.isFinite(Number(value))&&value!=null?number.format(Number(value)):'—';
      });
      $('communityStats').hidden=false;$('statisticsStatus').hidden=true;
    }catch{$('statisticsStatus').hidden=false;$('statisticsStatus').textContent='Statistics are temporarily unavailable.';}
  }
  function card(row){
    const article=element('article',undefined,'community-post');
    const d=new Date(row.created_at),time=element('time',date.format(d));time.dateTime=row.created_at;
    article.append(time,element('h3',row.title),element('p',row.body));return article;
  }
  async function news(reset=false){
    if(loading)return;loading=true;$('moreNews').disabled=true;
    if(reset){offset=0;$('newsList').replaceChildren();$('moreNews').hidden=true;}
    try{
      const rows=await RT.communityNews(offset,size);
      $('newsList').append(...rows.map(card));offset+=rows.length;
      $('newsStatus').hidden=offset>0;
      if(!offset)$('newsStatus').textContent='No news has been published yet.';
      $('moreNews').hidden=rows.length<size;
    }catch{$('newsStatus').hidden=false;$('newsStatus').textContent='Could not load news. Please refresh the page.';}
    finally{loading=false;$('moreNews').disabled=false;}
  }
  $('moreNews').addEventListener('click',()=>news());
  $('newNews').addEventListener('click',()=>{
    if(!staff)return;$('newsError').textContent='';$('newsEditor').showModal();$('newsTitle').focus();
  });
  $('closeNews').addEventListener('click',()=>$('newsEditor').close());
  $('newsForm').addEventListener('submit',async e=>{
    e.preventDefault();if(!staff)return;
    const title=$('newsTitle').value.trim(),body=$('newsBody').value.trim();
    if(!title||!body){$('newsError').textContent='Enter a title and message.';return;}
    const form=e.currentTarget,button=form.querySelector('[type=submit]');button.disabled=true;$('newsError').textContent='';
    try{await RT.publishCommunityNews(title,body);form.reset();$('newsEditor').close();await Promise.all([news(true),stats()]);}
    catch{$('newsError').textContent='Could not publish news. Check your moderator access and try again.';}
    finally{button.disabled=false;}
  });
  (async()=>{
    await RT.ready;
    await Promise.all([stats(),news(),RT.isAdmin().then(ok=>{staff=!!ok;$('newNews').hidden=!staff;}).catch(()=>{})]);
  })();
})();
