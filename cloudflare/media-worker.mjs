const MIME = {jpg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp'};
const MAX = 5 * 1024 * 1024;
const ASSET = /^[a-f0-9]{64}\.(jpg|png|gif|webp)$/;
const SITE_ORIGINS = new Set(['https://rosethornoff.github.io','https://rosethornoff.com']);
const SUPABASE = 'https://wuebrdrxozateabercxv.supabase.co';
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const unhex = s => /^[a-f0-9]{64}$/.test(s)?Uint8Array.from(s.match(/../g),x=>parseInt(x,16)):null;
const cors = {'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type','Vary':'Origin','X-Content-Type-Options':'nosniff'};
const json = (v,status=200) => Response.json(v,{status,headers:{...cors,'Cache-Control':'no-store'}});
async function hmac(env){return crypto.subtle.importKey('raw',enc.encode(env.MEDIA_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
const signature = async (k,s) => hex(await crypto.subtle.sign('HMAC',k,enc.encode(s)));
const verify = async (k,s,p) => {const b=unhex(p||'');return !!b&&crypto.subtle.verify('HMAC',k,b,enc.encode(s));};
function parseRef(ref,origin){if(typeof ref!=='string'||ref.length>300)return null;try{const u=new URL(ref);const name=u.pathname.slice(5);return u.origin===origin&&u.pathname.startsWith('/ref/')&&ASSET.test(name)&&u.searchParams.size===1&&unhex(u.searchParams.get('proof')||'')?{name,proof:u.searchParams.get('proof')}:null;}catch{return null;}}
function authHeaders(req,env){const h={'apikey':env.SUPABASE_ANON,'Content-Type':'application/json'};const a=req.headers.get('Authorization');if(a&&/^Bearer [A-Za-z0-9._-]+$/.test(a))h.Authorization=a;return h;}
async function bounded(req,max){const len=Number(req.headers.get('Content-Length')||0);if(len>max)throw new Error('size');const reader=req.body?.getReader();if(!reader)return new Uint8Array();let count=0,parts=[];try{while(true){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>max){await reader.cancel();throw new Error('size');}parts.push(value)}}finally{reader.releaseLock()}const data=new Uint8Array(count);let i=0;for(const p of parts){data.set(p,i);i+=p.byteLength}return data;}
const ascii=(b,a,z)=>String.fromCharCode(...b.subarray(a,z));
function magic(b,m){return m==='image/jpeg'?b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255:m==='image/png'?b.length>=8&&hex(b.subarray(0,8))==='89504e470d0a1a0a':m==='image/gif'?/^GIF8[79]a$/.test(ascii(b,0,6)):m==='image/webp'?ascii(b,0,4)==='RIFF'&&ascii(b,8,12)==='WEBP':false;}

const CLOUD_NAME='jf95dzth';
const CLOUD_API='https://api.cloudinary.com/v1_1/'+CLOUD_NAME+'/';
const CLOUD_CDN='https://res.cloudinary.com/'+CLOUD_NAME+'/';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const PUBLIC_KINDS=new Set(['approved-gifs','shop-cosmetics']);
const cloudReady=env=>Boolean(env.CLOUDINARY_API_KEY&&env.CLOUDINARY_API_SECRET);
const digest=async (algorithm,value)=>new Uint8Array(await crypto.subtle.digest(algorithm,enc.encode(value)));
const b64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
async function cloudSignedRawUrl(env,id){
  const sig=b64url(await digest('SHA-256',id+env.CLOUDINARY_API_SECRET)).slice(0,8);
  return CLOUD_CDN+'raw/authenticated/s--'+sig+'--/'+id;
}
async function cloudRaw(env,id,authenticated){
  const url=authenticated?await cloudSignedRawUrl(env,id):CLOUD_CDN+'raw/upload/'+id;
  const r=await fetch(url,{redirect:'error'});
  if(r.status===404)return null;
  if(!r.ok)throw Object.assign(Error('Cloudinary read failed'),{status:r.status});
  const body=await bounded(r,MAX);
  if(!body.byteLength)throw Error('Empty media');
  return body;
}
async function cloudUpload(env,resource,type,id,folder,body,mime,filename){
  if(!cloudReady(env))throw Error('Cloudinary not configured');
  const params={asset_folder:folder,overwrite:'false',public_id:id,timestamp:String(Math.floor(Date.now()/1000)),type};
  const query=Object.keys(params).sort().map(k=>k+'='+params[k]).join('&');
  const sig=hex(await digest('SHA-256',query+env.CLOUDINARY_API_SECRET));
  const form=new FormData();
  for(const [k,v] of Object.entries(params))form.append(k,v);
  form.append('api_key',env.CLOUDINARY_API_KEY);form.append('signature',sig);
  form.append('file',new Blob([body],{type:mime}),filename);
  const r=await fetch(CLOUD_API+resource+'/upload',{method:'POST',body:form,redirect:'error'});
  const data=await r.json().catch(()=>null);
  if(!r.ok)throw Object.assign(Error('Cloudinary upload failed'),{status:r.status});
  if(data?.public_id!==id||data.type!==type||data.resource_type!==resource||!Number.isInteger(data.bytes)||data.bytes<1||data.bytes>MAX)throw Error('Invalid Cloudinary result');
  return data;
}
// Check existence through the Admin API, not the CDN: a pre-upload CDN 404 can be cached.
async function cloudHasRaw(env,id,bytes){
  try{
    const r=await fetch(CLOUD_API+'resources/raw/authenticated/'+encodeURIComponent(id),{headers:{Authorization:'Basic '+btoa(env.CLOUDINARY_API_KEY+':'+env.CLOUDINARY_API_SECRET)},redirect:'error'});
    if(r.status===404)return false;
    if(!r.ok)return null;
    const data=await r.json();
    if(data?.public_id!==id||data.resource_type!=='raw'||data.type!=='authenticated'||data.bytes!==bytes)throw Error('Storage mismatch');
    return true;
  }catch(e){if(e?.message==='Storage mismatch')throw e;return null;}
}
async function secureRead(name,env){
  const bytes=await cloudRaw(env,'rosethorn/secure/'+name,true);
  if(bytes===null)return null;
  const mime=MIME[name.split('.').pop()];
  if(!magic(bytes,mime)||hex(await crypto.subtle.digest('SHA-256',bytes))!==name.split('.')[0])throw Error('Cloudinary integrity mismatch');
  return bytes;
}
function mediaResponse(body,mime,storage,privacy='private, max-age=300'){
  const headers={...cors,'Content-Type':mime,'Content-Length':String(body.byteLength),'Cache-Control':privacy,'Referrer-Policy':'no-referrer','X-RT-Media-Storage':storage};
  return new Response(body,{headers});
}
async function requireStaff(req,env){
  const h=authHeaders(req,env);if(!h.Authorization)return null;
  const r=await fetch(SUPABASE+'/auth/v1/user',{headers:h,redirect:'error'});if(!r.ok)return null;
  const user=await r.json();if(!UUID.test(user?.id||''))return null;
  const [admin,frozen]=await Promise.all([
    fetch(SUPABASE+'/rest/v1/rpc/rt_admin',{method:'POST',headers:h,body:'{}',redirect:'error'}),
    fetch(SUPABASE+'/rest/v1/rpc/rt_frozen',{method:'POST',headers:h,body:JSON.stringify({target:user.id}),redirect:'error'})
  ]);
  if(!admin.ok||!frozen.ok||await admin.json()!==true||await frozen.json()!==false)return null;
  return h;
}
async function publicUpload(req,env,u,origin){
  if(!cloudReady(env))return json({error:'Cloudinary unavailable'},503);
  if(!await requireStaff(req,env))return json({error:'Forbidden'},403);
  const kind=u.searchParams.get('kind'),id=u.searchParams.get('id');
  if(!PUBLIC_KINDS.has(kind)||!UUID.test(id||''))return json({error:'Invalid upload'},400);
  const mime=req.headers.get('Content-Type'),ext=Object.keys(MIME).find(k=>MIME[k]===mime);
  if(!ext||(kind==='approved-gifs'&&ext!=='gif'))return json({error:'Unsupported image'},415);
  let body;try{body=await bounded(req,MAX)}catch{return json({error:'Image too large'},413)}
  if(!magic(body,mime))return json({error:'Invalid image'},415);
  const name=id.toLowerCase()+'.'+ext,prefix='rosethorn/'+kind+'/',folder='RoseThorn/'+kind;
  try{
    const img=await cloudUpload(env,'image','upload',prefix+id.toLowerCase(),folder,body,mime,name);
    if(img.bytes===body.byteLength&&typeof img.secure_url==='string'&&img.secure_url.startsWith(CLOUD_CDN+'image/upload/')&&img.secure_url.endsWith('.'+ext))return json({url:img.secure_url});
  }catch(e){if(e.status!==400&&e.status!==413&&e.status!==422)throw e;}
  // Store the exact original for supported images that exceed transformation/animation limits.
  const raw=await cloudUpload(env,'raw','upload',prefix+name,folder,body,mime,name);
  if(raw.bytes!==body.byteLength)throw Error('Cloudinary original size mismatch');
  return json({url:origin+'/public/'+kind+'/'+name});
}

const PLUGIN_MAX=5000000;
function pluginRemoteUrl(raw){
  if(typeof raw!=='string'||raw.length>8192)return null;
  let u;try{u=new URL(raw)}catch{return null;}
  const host=u.hostname.toLowerCase();
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||
     !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(host)||
     /^(?:\d+\.)+\d+$/.test(host)||/\.(localhost|local|internal|lan|home|test|invalid|example|onion|arpa)$/.test(host)||
     [new URL(SUPABASE).hostname,'media.rosethornoff.workers.dev','provider-relay.rosethornoff.workers.dev','api.cloudinary.com'].includes(host))return null;
  return u.href;
}
async function grantPluginMedia(env,h,uid,ref){
  const secret=unhex(env.PLUGIN_MEDIA_GRANT_SECRET||'');
  if(!secret||!UUID.test(uid||''))return false;
  const key=await crypto.subtle.importKey('raw',secret,{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const receipt=await signature(key,uid+'\n'+ref);
  const grant=await fetch(SUPABASE+'/rest/v1/rpc/rt_plugin_media_grant',{method:'POST',headers:h,body:JSON.stringify({media_ref:ref,receipt}),redirect:'error'});
  return grant.ok&&await grant.json()===true;
}
async function handleFetch(req,env){
  const u=new URL(req.url),origin=env.MEDIA_ORIGIN;
  if(req.headers.get('Origin')&&!SITE_ORIGINS.has(req.headers.get('Origin'))&&req.headers.get('Origin')!==origin)return json({error:'Origin not allowed'},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  if(u.pathname==='/health'&&req.method==='GET')return json({ok:true,storage:'cloudinary',configured:cloudReady(env),version:3,pluginMedia:!!unhex(env.PLUGIN_MEDIA_GRANT_SECRET||'')});
  if(u.pathname==='/public-upload'&&req.method==='POST')try{return await publicUpload(req,env,u,origin)}catch{return json({error:'Media service unavailable'},503);}
  try{
    if(u.pathname.startsWith('/public/')&&req.method==='GET'){
      const m=u.pathname.match(/^\/public\/(approved-gifs|shop-cosmetics)\/([a-f0-9-]{36})\.(jpg|png|gif|webp)$/);
      if(!m||!UUID.test(m[2])||(m[1]==='approved-gifs'&&m[3]!=='gif'))return json({error:'Not found'},404);
      const body=await cloudRaw(env,'rosethorn/'+m[1]+'/'+m[2]+'.'+m[3],false),mime=MIME[m[3]];
      if(!body||!magic(body,mime))return json({error:'Media unavailable'},404);
      return mediaResponse(body,mime,'cloudinary','public, max-age=86400');
    }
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
      if(!cloudReady(env))return json({error:'Cloudinary unavailable'},503);
      const cloud=await secureRead(name,env);if(!cloud)return json({error:'Media unavailable'},404);
      return mediaResponse(cloud,MIME[name.split('.').pop()],'cloudinary');
    }
    if(['/upload','/plugin-upload','/plugin-import'].includes(u.pathname)&&req.method==='POST'){
      const plugin=u.pathname!=='/upload',imported=u.pathname==='/plugin-import',limit=plugin?PLUGIN_MAX:MAX;
      const h=authHeaders(req,env);if(!h.Authorization)return json({error:'Sign in'},401);
      const user=await fetch(SUPABASE+'/auth/v1/user',{headers:h,redirect:'error'});if(!user.ok)return json({error:'Sign in'},401);
      const uid=plugin?(await user.json())?.id:null;
      if(plugin&&(!UUID.test(uid||'')||!unhex(env.PLUGIN_MEDIA_GRANT_SECRET||'')))return json({error:'Plugin media unavailable'},503);
      if(!cloudReady(env))return json({error:'Cloudinary unavailable'},503);
      let body,mime,ext,reserved=false;
      if(imported){
        let doc;try{doc=JSON.parse(new TextDecoder().decode(await bounded(req,12000)))}catch{return json({error:'Invalid image URL'},400)}
        const remote=pluginRemoteUrl(doc?.url);if(!remote)return json({error:'Invalid public HTTPS image URL'},400);
        const reserve=await fetch(SUPABASE+'/rest/v1/rpc/rt_media_upload_reserve',{method:'POST',headers:h,body:'{}',redirect:'error'});
        if(!reserve.ok||await reserve.json()!==true)return json({error:'Upload limit reached'},429);reserved=true;
        let response;try{response=await fetch(remote,{headers:{Accept:'image/png,image/jpeg,image/webp,image/gif,application/octet-stream;q=0.5'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)})}catch{return json({error:'Image URL unavailable'},502)}
        if(!response.ok){try{await response.body?.cancel()}catch{}return json({error:'Image URL unavailable'},502)}
        try{body=await bounded(response,limit)}catch{try{await response.body?.cancel()}catch{}return json({error:'Image too large'},413)}
        ext=Object.keys(MIME).find(k=>magic(body,MIME[k]));mime=MIME[ext];
      }else{
        mime=req.headers.get('Content-Type');ext=Object.keys(MIME).find(k=>MIME[k]===mime);if(!ext)return json({error:'Unsupported image'},415);
        try{body=await bounded(req,limit)}catch{return json({error:'Image too large'},413)}
      }
      if(!ext||!magic(body,mime))return json({error:'Invalid image'},415);
      const sha=hex(await crypto.subtle.digest('SHA-256',body)),name=sha+'.'+ext;
      const cloudId='rosethorn/secure/'+name;
      const exists=await cloudHasRaw(env,cloudId,body.byteLength);
      if(exists!==true){
        if(!reserved){
          const reserve=await fetch(SUPABASE+'/rest/v1/rpc/rt_media_upload_reserve',{method:'POST',headers:h,body:'{}',redirect:'error'});
          if(!reserve.ok||await reserve.json()!==true)return json({error:'Upload limit reached'},429);
        }
        const created=await cloudUpload(env,'raw','authenticated',cloudId,'RoseThorn/secure',body,mime,name);
        if(created.bytes!==body.byteLength)return json({error:'Storage mismatch'},409);
      }
      // Never issue a persistent reference until the authenticated original is readable and its hash matches.
      const confirmed=await secureRead(name,env);
      if(!confirmed||confirmed.byteLength!==body.byteLength)return json({error:'Media verification failed'},503);
      const proof=await signature(key,'ref:'+name),ref=origin+'/ref/'+name+'?proof='+proof;
      if(plugin&&!await grantPluginMedia(env,h,uid,ref))return json({error:'Media ownership verification failed'},503);
      return json({ref});
    }
    return json({error:'Not found'},404);
  }catch{return json({error:'Media service unavailable'},503);}
}

export default {async fetch(req,env){
  const response=await handleFetch(req,env),requestOrigin=req.headers.get('Origin');
  if(!requestOrigin||(!SITE_ORIGINS.has(requestOrigin)&&requestOrigin!==env.MEDIA_ORIGIN))return response;
  const headers=new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin',requestOrigin);
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}};
