(() => {
  const bases={
    'Custom connection':'',OpenAI:'https://api.openai.com/v1',
    Claude:'https://api.anthropic.com/v1','Google AI Studio':'https://generativelanguage.googleapis.com/v1beta/openai',
    'Google Vertex AI':'',OpenRouter:'https://openrouter.ai/api/v1',Groq:'https://api.groq.com/openai/v1',
    DeepSeek:'https://api.deepseek.com/v1',Mistral:'https://api.mistral.ai/v1',Together:'https://api.together.xyz/v1'
  };
  function endpoint(provider,project,region){
    if(provider==='Google Vertex AI'){
      if(!/^[a-z0-9-]+$/.test(project)||!/^[a-z0-9-]+$/.test(region))return '';
      const host=region==='global'?'aiplatform.googleapis.com':region+'-aiplatform.googleapis.com';
      return 'https://'+host+'/v1beta1/projects/'+project+'/locations/'+region+'/endpoints/openapi/chat/completions';
    }
    return bases[provider]?bases[provider]+'/chat/completions':'';
  }
  async function list(p,signal){
    const address=new URL(p.endpoint);
    if(address.protocol!=='https:'||address.search||address.hash||address.username||address.password)throw Error('Enter a valid endpoint.');
    const vertex=p.provider==='Google Vertex AI',claude=p.provider==='Claude';
    address.pathname=vertex?'/v1beta1/publishers/google/models':address.pathname.replace(/(?:\/chat\/completions)?\/?$/,'/models');
    const headers={Accept:'application/json'};
    if(claude)Object.assign(headers,{'x-api-key':p.apiKey,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'});
    else if(p.apiKey)headers.Authorization='Bearer '+p.apiKey;
    const ids=new Set(),pages=new Set();
    while(!pages.has(address.href)){
      pages.add(address.href);
      const response=await fetch(address,{headers,signal,credentials:'omit',redirect:'error'});
      if(!response.ok)throw Error('Model list returned HTTP '+response.status+'. Check credentials and access.');
      const data=await response.json();
      for(const item of (Array.isArray(data)?data:data.data||data.publisherModels||data.models||data.results||[])){
        let id=typeof item==='string'?item:item.id||item.model_id||item.model||item.name;
        if(!id)continue;
        if(vertex){id=id.split('/').pop().split('@')[0];if(!id.startsWith('gemini-'))continue;id='google/'+id;}
        if(p.provider==='Google AI Studio')id=id.replace(/^models\//,'');
        ids.add(id);
      }
      if(data.nextPageToken)address.searchParams.set('pageToken',data.nextPageToken);
      else if(claude&&data.has_more&&data.last_id)address.searchParams.set('after_id',data.last_id);
      else if(data.has_more&&(data.last_id||data.data?.at(-1)?.id))address.searchParams.set('after',data.last_id||data.data.at(-1).id);
      else break;
    }
    if(!ids.size)throw Error('The provider returned no models.');
    return [...ids].sort();
  }
  // Accept a provider base URL or the full generation endpoint.
  function pluginEndpoint(raw,api='chat',model=''){
    const u=new URL(String(raw).trim());
    if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('Use an HTTPS endpoint without credentials or query parameters.');
    let path=u.pathname.replace(/\/+$/,'');
    if(api==='gemini'){
      // A saved OpenAI endpoint may remain in the field after switching API type.
      path=path.replace(/\/v\d+(?:beta\d*)?\/(?:images\/(?:generations|edits)|chat\/completions)$/i,'/v1beta');
      path=path.replace(/\/models$/i,'');
      if(!path||/\/v\d+(?:beta\d*)?$/i.test(path))path=(path||'/v1beta')+'/models/{model}:generateContent';
      else path=path.replace(/\/models\/[^/]+:generateContent$/i,'/models/{model}:generateContent');
      u.pathname=path.replace(/\{model\}/g,encodeURIComponent(String(model||'{model}').replace(/^models\//,'')));
      return u.href.replace(/%7Bmodel%7D/gi,'{model}');
    }
    if(api==='chat'||api==='openai'){
      if(api==='openai')path=path.replace(/\/v\d+(?:beta\d*)?\/models\/[^/]+:generateContent$/i,'/v1');
      if(!path)path='/v1';
      path=path.replace(/\/models$/i,'');
      if(/\/v\d+(?:beta\d*)?$/i.test(path))path+=api==='chat'?'/chat/completions':'/images/generations';
    }
    u.pathname=path||'/';return u.href;
  }
  // Resolve each image request independently. Never change origins or persist
  // a model-specific route in place of the user's base URL.
  function imageRoute(raw,mode='openai',model=''){
    const u=new URL(pluginEndpoint(raw,'custom'));
    let path=u.pathname.replace(/\/+$/,'');
    const native=/\/models\/[^/]+:generateContent$/i.test(path);
    const images=/\/images\/(?:generations|edits)$/i.test(path);
    const chat=/\/chat\/completions$/i.test(path);
    const router=u.hostname==='openrouter.ai';
    const auto=mode==='openai';
    const base=!path||/\/v\d+(?:beta\d*)?(?:\/models)?$/i.test(path);
    if(auto){
      if(native||u.hostname==='generativelanguage.googleapis.com')mode='gemini';
      else if(router&&(base||chat||images))mode='router';
      else if(chat)mode='imageChat';
      else if((base||images&&/(^|\.)linkapi\.ai$/i.test(u.hostname))&&/(?:gemini|nano[-_ ]?banana)/i.test(model)&&!/^imagen/i.test(model))mode='gemini';
      else mode='images';
    }
    if(mode==='custom'||mode==='novelai')return {api:mode,url:u.href};
    if(mode==='gemini'){
      if(!native){
        path=path.replace(/\/(?:images\/(?:generations|edits)|chat\/completions|models)$/i,'');
        if(auto||images||chat)path=path.replace(/\/v1$/i,'/v1beta');
        if(!/\/v\d+(?:beta\d*)?$/i.test(path))path+='/v1beta';
        u.pathname=path;
      }
      return {api:'gemini',url:pluginEndpoint(u.href,'gemini',model)};
    }
    const useChat=mode==='imageChat'||mode==='router';
    if(native)path=path.replace(/\/models\/[^/]+:generateContent$/i,'').replace(/\/v1beta$/i,'/v1');
    if(useChat&&images||!useChat&&chat)path=path.replace(/\/(?:images\/(?:generations|edits)|chat\/completions)$/i,'');
    path=path.replace(/\/models$/i,'');
    if(!path)path=router?'/api/v1':'/v1';
    if(/\/v\d+(?:beta\d*)?$/i.test(path))path+=useChat?'/chat/completions':'/images/generations';
    u.pathname=path;
    return {api:'openai',url:u.href,chat:useChat,modalities:mode==='router',auto};
  }
  async function pluginModels(raw,key,api,signal){
    if(['openai','images','imageChat','router','gemini'].includes(api)){
      const route=imageRoute(raw,api);raw=route.url;api=route.api;
    }
    const u=new URL(pluginEndpoint(raw,api));
    let path=u.pathname.replace(/\/+$/,'');
    if(api==='gemini')path=path.replace(/\/models(?:\/.*)?$/i,'/models');
    else if(/\/(?:chat\/completions|images\/(?:generations|edits)|completions|generate-image|generate)$/i.test(path))path=path.replace(/\/(?:chat\/completions|images\/(?:generations|edits)|completions|generate-image|generate)$/i,'/models');
    else if(!path)path='/v1/models';
    else if(!/\/models$/i.test(path))path+='/models';
    u.pathname=path;
    const headers={Accept:'application/json'};
    if(key)headers[api==='gemini'?'x-goog-api-key':'Authorization']=api==='gemini'?key:'Bearer '+key;
    const ids=new Set(),pages=new Set();
    while(!pages.has(u.href)&&pages.size<20){
      pages.add(u.href);
      const r=await fetch(u,{headers,signal,credentials:'omit',redirect:'error',cache:'no-store'});
      if(!r.ok)throw Error('Model list: HTTP '+r.status+'. Check endpoint and credentials.');
      const j=await r.json();const rows=Array.isArray(j)?j:j.data||j.models||j.results||j.items||[];
      for(const row of rows){let id=typeof row==='string'?row:row?.id||row?.model_id||row?.name||row?.model;if(typeof id==='string'&&id.trim())ids.add(api==='gemini'?id.replace(/^models\//,''):id);}
      if(j.nextPageToken)u.searchParams.set('pageToken',j.nextPageToken);
      else if(j.has_more&&(j.last_id||rows.at(-1)?.id))u.searchParams.set('after',j.last_id||rows.at(-1).id);
      else break;
    }
    if(!ids.size)throw Error('No models returned; you may enter a model ID manually.');
    return [...ids].sort();
  }
  window.ChatProviders={names:Object.keys(bases),endpoint,list,pluginEndpoint,pluginModels,imageRoute};
})();

