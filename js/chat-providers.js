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
  window.ChatProviders={names:Object.keys(bases),endpoint,list};
})();

