// Resolve public gallery links without forwarding credentials or following redirects.
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'};
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response(null,{headers:cors});
  try {
    const {url}=await req.json();
    const match=/^https:\/\/(ibb\.co|postimg\.cc)\/([a-z0-9_-]{1,80})\/?$/i.exec(url);
    if(!match)throw Error();
    const host=match[1].toLowerCase();
    const res=await fetch('https://'+host+'/'+match[2],{redirect:'error',signal:AbortSignal.timeout(7000)});
    if(!res.ok||!res.body)throw Error();
    const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
    let html='';
    try{
      while(html.length<256000&&!/<\/head>/i.test(html)){
        const {done,value}=await reader.read();
        if(done)break;
        html+=value;
      }
    }finally{await reader.cancel()}
    for(const [tag] of html.matchAll(/<meta\s+[^>]*>/gi)){
      if(!/(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["']/i.test(tag))continue;
      const src=tag.match(/content=["'](https:\/\/[^"'<> ]+)["']/i)?.[1]?.replaceAll('&amp;','&');
      if(src&&new URL(src).origin==='https://i.'+host)return Response.json({src},{headers:cors});
    }
  }catch{}
  return Response.json({error:'Use a direct image URL'},{status:422,headers:cors});
});