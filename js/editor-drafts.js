// Per-account, per-editor draft storage. IndexedDB handles images and long HTML
// that cannot fit in localStorage. The synchronous copy also survives quick reloads.
(() => {
  let dbPromise;
  const open=()=>dbPromise ||= new Promise((resolve,reject)=>{
    const req=indexedDB.open('rosethorn-editor-drafts',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('drafts');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(Error('Draft database blocked'));
  });
  async function access(key,record){
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('drafts',record===undefined?'readonly':'readwrite');
      const store=tx.objectStore('drafts');
      const req=record===undefined?store.get(key):store.put(record,key);
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=tx.onerror=()=>reject(tx.error||req.error||Error('Unable to write draft'));
    });
  }
  window.RTDrafts={
    for(key,onError=()=>{}){
      let revision=0,stamp=0;
      const readLocal=()=>{
        try{
          const data=JSON.parse(localStorage.getItem(key)||'null');
          return data?.rtDraft===1?data:data?{rtDraft:1,time:0,value:data}:null;
        }catch{return null}
      };
      return {
        async read(){
          const local=readLocal();
          const remote=await access(key).catch(()=>null);
          const latest=remote&&(!local||remote.time>local.time)?remote:local;
          stamp=Math.max(stamp,latest?.time||0);
          return latest?.value??null;
        },
        save(value){
          const version=++revision;
          stamp=Math.max(Date.now(),stamp+1);
          // Snapshot immediately: later mutations cannot affect a pending write.
          let record;
          try{record={rtDraft:1,time:stamp,value:JSON.parse(JSON.stringify(value))}}catch{onError();return}
          let localSaved=false;
          try{localStorage.setItem(key,JSON.stringify(record));localSaved=true}catch{}
          return access(key,record).catch(()=>{if(!localSaved&&version===revision)onError()});
        },
        clear(){
          // A tombstone prevents an old IndexedDB copy from resurfacing after save.
          return this.save(null);
        }
      };
    }
  };
})();
