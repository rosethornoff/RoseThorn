const MIME = {jpg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp'};
const MAX = 5 * 1024 * 1024;
const ASSET = /^[a-f0-9]{64}\.(jpg|png|gif|webp)$/;
const ORIGIN = 'https://rosethornoff.github.io';
const SUPABASE = 'https://wuebrdrxozateabercxv.supabase.co';
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const unhex = s => /^[a-f0-9]{64}$/.test(s)?Uint8Array.from(s.match(/../g),x=>parseInt(x,16)):null;
const cors = {'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type','Vary':'Origin','X-Content-Type-Options':'nosniff'};
const json = (v,status=200) => Response.json(v,{status,headers:{...cors,'Cache-Control':'no-store'}});
async function hmac(env){return crypto.subtle.importKey('raw',enc.encode(env.MEDIA_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
const signature = async (k,s) => hex(await crypto.subtle.sign('HMAC',k,enc.encode(s)));
const verify = async (k,s,p) => {const b=unhex(p||'');return !!b&&crypto.subtle.verify('HMAC',k,b,enc.encode(s));};
function parseRef(ref,origin){if(typeof ref!=='string'||ref.length>300)return null;try{const u=new URL(ref);const name=u.pathname.slice(5);return u.origin===origin&&u.pathname.startsWith('/ref/')&&ASSET.test(name)&&u.searchParams.size===1&&unhex(u.searchParams.get('proof')||'')?{name,proof:u.searchParams.get('proof')}:null;}catch{return null;}}
function authHeaders(req,env){const h={'apikey':env.SUPABASE_ANON,'Content-Type':'application/json'};const a=req.headers.get('Authorization');if(a&&/^Bearer [A-Za-z0-9._-]+$/.test(a))h.Authorization=a;return h;}
async function bounded(req,max){const len=Number(req.headers.get('Content-Length')||0);if(len>max)throw new Error('size');const reader=req.body?.getReader();if(!reader)return new Uint8Array();let count=0,parts=[];try{while(true){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>max){await reader.cancel();throw new Error('size');}parts.push(value)}}finally{reader.releaseLock()}const data=new Uint8Array(count);let i=0;for(const p of parts){data.set(p,i);i+=p.byteLength}return data;}
const ascii=(b,a,z)=>String.fromCharCode(...b.subarray(a,z));
function magic(b,m){return m==='image/jpeg'?b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255:m==='image/png'?b.length>=8&&hex(b.subarray(0,8))==='89504e470d0a1a0a':m==='image/gif'?/^GIF8[79]a$/.test(ascii(b,0,6)):m==='image/webp'?ascii(b,0,4)==='RIFF'&&ascii(b,8,12)==='WEBP':false;}
export default {async fetch(req,env){
  const u=new URL(req.url),origin=env.MEDIA_ORIGIN;
  if(req.headers.get('Origin')&&req.headers.get('Origin')!==ORIGIN&&req.headers.get('Origin')!==origin)return json({error:'Origin not allowed'},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  if(u.pathname==='/health'&&req.method==='GET')return json({ok:true,storage:'kv',version:1});
  try{
    const key=await hmac(env);
    if(u.pathname==='/resolve'&&req.method==='POST'){
      let payload;try{payload=JSON.parse(new TextDecoder().decode(await bounded(req,100000)))}catch{return json({error:'Invalid request'},400)}
      if(!Array.isArray(payload.refs)||payload.refs.length>100)return json({error:'Invalid references'},400);
      const requested=[...new Set(payload.refs)],valid=[];for(const ref of requested){const p=parseRef(ref,origin);if(p&&await verify(key,'ref:'+p.name,p.proof))valid.push(ref)}
      if(!valid.length)return json({urls:{}});
      const rights=await fetch(SUPABASE+'/rest/v1/rpc/rt_media_allowed',{method:'POST',headers:authHeaders(req,env),body:JSON.stringify({refs:valid}),redirect:'error'});
      if(!rights.ok)return json({error:'Authorization unavailable'},rights.status===401?401:503);
      const allowed=new Set(await rights.json());
      const expires=Math.floor(Date.now()/1000)+300,urls={};
      for(const ref of valid){if(!allowed.has(ref))continue;const p=parseRef(ref,origin);const sig=await signature(key,'read:'+p.name+':'+expires);urls[ref]=origin+'/media/'+p.name+'?expires='+expires+'&sig='+sig;}
      return json({urls});
    }
    if(u.pathname.startsWith('/media/')&&req.method==='GET'){
      const name=u.pathname.slice(7),expires=Number(u.searchParams.get('expires')),now=Math.floor(Date.now()/1000);
      if(!ASSET.test(name)||!Number.isSafeInteger(expires)||expires<now||expires>now+310||!await verify(key,'read:'+name+':'+expires,u.searchParams.get('sig')))return json({error:'Forbidden'},403);
      const {value,metadata}=await env.MEDIA.getWithMetadata('sha256/'+name,{type:'arrayBuffer'});
      const mime=MIME[name.split('.').pop()];if(value===null||metadata?.mime!==mime||!Number.isInteger(metadata.bytes)||metadata.bytes>MAX||metadata.bytes<1||metadata.sha256!==name.split('.')[0])return json({error:'Media unavailable'},404);
      let body=value;
      if(Array.isArray(metadata.parts)){
        const parts=metadata.parts;if(parts.length>8||parts.some((p,i)=>p.key!=='sha256/'+name+'.part-'+i||!Number.isInteger(p.bytes)||p.bytes<1)||parts.reduce((s,p)=>s+p.bytes,0)!==metadata.bytes)return json({error:'Invalid media'},500);
        const pieces=await Promise.all(parts.map(p=>env.MEDIA.get(p.key,{type:'arrayBuffer'})));if(pieces.some((p,i)=>!p||p.byteLength!==parts[i].bytes))return json({error:'Media unavailable'},503);
        const joined=new Uint8Array(metadata.bytes);let offset=0;for(const p of pieces){joined.set(new Uint8Array(p),offset);offset+=p.byteLength}body=joined;
      }
      if(body.byteLength!==metadata.bytes)return json({error:'Media unavailable'},503);
      return new Response(body,{headers:{...cors,'Content-Type':mime,'Content-Length':String(metadata.bytes),'Cache-Control':'private, max-age=300','Referrer-Policy':'no-referrer'}});
    }
    if(u.pathname==='/upload'&&req.method==='POST'){
      const h=authHeaders(req,env);if(!h.Authorization)return json({error:'Sign in'},401);
      const user=await fetch(SUPABASE+'/auth/v1/user',{headers:h,redirect:'error'});if(!user.ok)return json({error:'Sign in'},401);
      const mime=req.headers.get('Content-Type'),ext=Object.keys(MIME).find(k=>MIME[k]===mime);if(!ext)return json({error:'Unsupported image'},415);
      let body;try{body=await bounded(req,MAX)}catch{return json({error:'Image too large'},413)}
      if(!magic(body,mime))return json({error:'Invalid image'},415);
      const sha=hex(await crypto.subtle.digest('SHA-256',body)),name=sha+'.'+ext;
      const previous=await env.MEDIA.getWithMetadata('sha256/'+name,{type:'arrayBuffer'});
      if(previous.value===null){
        const reserve=await fetch(SUPABASE+'/rest/v1/rpc/rt_media_upload_reserve',{method:'POST',headers:h,body:'{}',redirect:'error'});
        if(!reserve.ok||await reserve.json()!==true)return json({error:'Upload limit reached'},429);
        await env.MEDIA.put('sha256/'+name,body,{metadata:{mime,bytes:body.byteLength,sha256:sha}});
      }else if(previous.metadata?.sha256!==sha||previous.metadata?.bytes!==body.byteLength||previous.metadata?.mime!==mime)return json({error:'Storage mismatch'},409);
      const proof=await signature(key,'ref:'+name);return json({ref:origin+'/ref/'+name+'?proof='+proof});
    }
    return json({error:'Not found'},404);
  }catch{return json({error:'Media service unavailable'},503);}
}};
