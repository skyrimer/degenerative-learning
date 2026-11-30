import { parseWatchHistory,mergeHistoryEntries } from './history.js';

/** @typedef {{entry:import('./history.js').HistoryEntry,video:object|null}} SyncRecord */
/** @typedef {{userId:string,records:Record<string,SyncRecord>,pending:Record<string,SyncRecord>}} AccountHistory */

function mergeRecords(left,right){
  const result={...left};
  for(const [id,record]of Object.entries(right))result[id]={entry:mergeHistoryEntries(left[id]?.entry,record.entry),video:record.video??left[id]?.video??null};
  return result;
}
function recordsFromHistory(history,videos){
  const byId=new Map(videos.map(video=>[video.id,video]));
  return Object.fromEntries(Object.entries(parseWatchHistory(history)).map(([id,entry])=>[id,{entry,video:byId.get(id)??null}]));
}
function snapshot(records){return {history:Object.fromEntries(Object.entries(records).map(([id,value])=>[id,value.entry])),videos:Object.values(records).flatMap(record=>record.video?[record.video]:[])};}
function fingerprint(value){
  return JSON.stringify(value,(_key,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
}
function readRecords(value){
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Stored history cannot be read.');
  const result={};
  for(const [id,record]of Object.entries(value)){
    const entry=parseWatchHistory({[id]:record?.entry})[id];
    if(!entry||(record.video&&(typeof record.video!=='object'||record.video.id!==id)))throw new Error('Stored history cannot be read.');
    result[id]={entry,video:record.video??null};
  }
  return result;
}

/** Owns account caches and an offline outbox. The remote adapter enforces identity on every request. */
export function createHistorySync({storage,initialHistory,initialVideos,remote,onChange,onStatus,schedule=setTimeout,cancel=clearTimeout}){
  let guest=recordsFromHistory(initialHistory,initialVideos);
  let guestVideos=initialVideos;
  /** @type {AccountHistory|null} */
  let account=null;
  let generation=0,running=null,timer;
  const cacheKey=userId=>`degenerative-learning-history:${userId}`;
  function save(){if(account)storage.setItem(cacheKey(account.userId),JSON.stringify(account));}
  function publish(){const value=snapshot(account?account.records:guest);onChange({...value,videos:[...guestVideos,...value.videos]});}
  function status(kind,message){onStatus({kind,message,pending:account?Object.keys(account.pending).length:0});}
  function record(history,videos){
    const records=recordsFromHistory(history,videos);
    if(!account){guest=records;guestVideos=videos;return;}
    for(const [id,value]of Object.entries(records)){
      if(fingerprint(value)!==fingerprint(account.records[id])){account.records[id]=value;account.pending[id]=value;}
    }
    save();
    if(Object.keys(account.pending).length){status('pending','Progress saved on this device. Waiting to sync.');cancel(timer);timer=schedule(()=>flush(),1000);}
  }
  async function activate(userId){
    if(userId===account?.userId)return flush();
    generation++;cancel(timer);running=null;
    account=null;publish();
    if(!userId){status('signed-out','Sign in on both devices to sync watch history.');return;}
    const saved=storage.getItem(cacheKey(userId));
    const cached=saved?JSON.parse(saved):null;
    if(cached&&cached.userId!==userId)throw new Error('Stored history belongs to another account.');
    const records=cached?readRecords(cached.records):{};
    account={userId,records,pending:cached?readRecords(cached.pending):{}};
    for(const [id,record]of Object.entries(guest)){
      const existing=account.records[id];
      const merged={entry:mergeHistoryEntries(existing?.entry,record.entry),video:existing?.video??record.video};
      if(fingerprint(merged)!==fingerprint(existing)){account.records[id]=merged;account.pending[id]=merged;}
    }
    save();publish();return flush();
  }
  async function flush(){
    if(!account)return false;
    if(running)return running;
    const current=account,epoch=generation;
    const pending={...current.pending};
    status('syncing','Syncing watch history…');
    const task=(async()=>{
      try{
        const pushed=Object.keys(pending).length?await remote.merge(current.userId,pending):{};
        if(epoch!==generation)return false;
        current.records=mergeRecords(current.records,pushed);
        for(const [id,value]of Object.entries(pending))if(fingerprint(current.pending[id])===fingerprint(value))delete current.pending[id];
        const cloud=await remote.read(current.userId);
        if(epoch!==generation)return false;
        current.records=mergeRecords(current.records,cloud);
        save();publish();
        status(Object.keys(current.pending).length?'pending':'synced',Object.keys(current.pending).length?'New progress is waiting to sync.':'Watch history is synced.');
        return true;
      }catch(error){
        if(epoch===generation)status('error',error.message==='SESSION_CHANGED'?'Sign in again to sync watch history.':'Sync is unavailable. Progress remains saved on this device.');
        return false;
      }finally{if(epoch===generation)running=null;}
    })();
    running=task;return task;
  }
  return {record,activate,flush,guestHistory:()=>snapshot(guest).history,guestVideos:()=>guestVideos,activeUserId:()=>account?.userId??null};
}
