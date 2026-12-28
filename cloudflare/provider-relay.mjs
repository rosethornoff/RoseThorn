const MAX_BODY=16*1024*1024;
const MAX_RESPONSE=4*1024*1024;
function publicProxyURL(raw){
 if(typeof raw!=="string"||raw.length>512)return null;
 let u;try{u=new URL(raw)}catch{return null;}
 const host=u.hostname.toLowerCase();
 if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash||u.port||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(host)||
    /^(?:\d+\.)+\d+$/.test(host)||/\.(?:localhost|local|internal|lan|home|test|invalid|example|onion|arpa)$/.test(host)||
    ["wuebrdrxozateabercxv.supabase.co","provider-relay.rosethornoff.workers.dev","media.rosethornoff.workers.dev"].includes(host))return null;
 return u.href;
}
const deny=(status)=>new Response(null,{status,headers:{"Cache-Control":"no-store"}});
async function validToken(req,env){
 const auth=req.headers.get("Authorization");
 if(!env.RELAY_TOKEN||!auth||!/^Bearer [a-f0-9]{64}$/.test(auth))return false;
 const encoder=new TextEncoder();
 const [given,expected]=await Promise.all([crypto.subtle.digest("SHA-256",encoder.encode(auth.slice(7))),crypto.subtle.digest("SHA-256",encoder.encode(env.RELAY_TOKEN))]);
 return crypto.subtle.timingSafeEqual(given,expected);
}
async function boundedJSON(req,max){
 const hint=Number(req.headers.get("content-length")||0);
 if(!Number.isFinite(hint)||hint>max)throw Error("size");
 const reader=req.body?.getReader();if(!reader)throw Error("body");
 const decoder=new TextDecoder();let total=0,text="";
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>max)throw Error("size");text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}
 finally{try{await reader.cancel()}catch{}}
 return JSON.parse(text);
}
export default {async fetch(req,env){
 if(req.method!=="POST"||new URL(req.url).pathname!=="/chat")return deny(404);
 if(!await validToken(req,env))return deny(401);
 let doc;try{doc=await boundedJSON(req,MAX_BODY)}catch{return deny(413)}
 const endpoint=publicProxyURL(doc?.endpoint),key=doc?.providerKey,body=doc?.body;
 if(!endpoint||typeof key!=="string"||!key||key.length>16384||/[\r\n\x00]/.test(key)||!body||typeof body.model!=="string"||!Array.isArray(body.messages)||body.stream!==false)return deny(400);
 let upstream;
 try{
  // Workers global fetch enforces public-IP egress at connection time; no redirects.
  upstream=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+key},body:JSON.stringify(body),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(130000)});
 }catch{return deny(502)}
 if(!upstream.ok){try{await upstream.body?.cancel()}catch{}return deny(upstream.status>=400&&upstream.status<=599?upstream.status:502)}
 const length=Number(upstream.headers.get("content-length")||0);
 if(length>MAX_RESPONSE){try{await upstream.body?.cancel()}catch{}return deny(413)}
 if(!upstream.body)return deny(502);
 let count=0;
 const stream=upstream.body.pipeThrough(new TransformStream({transform(chunk,controller){count+=chunk.byteLength;if(count>MAX_RESPONSE){controller.error(Error("Response limit"));return}controller.enqueue(chunk)}}));
 return new Response(stream,{status:upstream.status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
}};
