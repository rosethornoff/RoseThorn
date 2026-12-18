// Run user patterns off the UI thread. The caller terminates slow jobs.
self.onmessage=({data:{rules,items}})=>{
 try{
   const compiled=rules.map(r=>{
     const literal=r.pattern.match(/^\/([\s\S]*)\/([gimsuy]*)$/);
     return {...r,re:new RegExp(literal?literal[1]:r.pattern,literal?literal[2]:'g')};
   });
   self.postMessage({values:items.map(({role,content})=>{
     for(const r of compiled){
       if(r.role!=='both'&&r.role!==role)continue;
       r.re.lastIndex=0;
       content=content.replace(r.re,r.replace);
       if(content.length>1000000)throw Error('Regex output too large');
     }
     return content;
   })});
 }catch(e){self.postMessage({error:e.message})}
};
