import { parseWatchHistory } from './history.js';

export function parseHistoryRows(rows){
  if(!Array.isArray(rows))throw new Error('Invalid cloud history response.');
  const records={};
  for(const row of rows){
    const entry=parseWatchHistory({[row.video_id]:{openedAt:row.opened_at,watched:row.watched,watchedAt:row.watched_at,playback:row.playback}})[row.video_id];
    if(!entry||typeof row.watched!=='boolean'||!entry.watchedAt||(row.playback&&!entry.playback))throw new Error('Invalid cloud history record.');
    if(row.video&&(typeof row.video!=='object'||row.video.id!==row.video_id))throw new Error('Invalid cloud video record.');
    records[row.video_id]={entry,video:row.video??null};
  }
  return records;
}


export function createHistoryRemote({url,publishableKey,getSession,fetcher=fetch}){
  async function headersFor(userId){
    const {data,error}=await getSession();
    if(error)throw error;
    if(data.session?.user.id!==userId)throw new Error('SESSION_CHANGED');
    // Freeze this user's token for the request; switching accounts cannot send their outbox as another user.
    return {apikey:publishableKey,Authorization:`Bearer ${data.session.access_token}`,'Content-Type':'application/json'};
  }
  async function request(path,options){
    const response=await fetcher(`${url}/rest/v1/${path}`,{...options,signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw new Error(response.status===401?'SESSION_CHANGED':`History service returned HTTP ${response.status}.`);
    return response.json();
  }
  return {
    async read(userId){
      const headers=await headersFor(userId),records={};
      for(let offset=0;;offset+=1000){
        const rows=await request(`watch_history?select=video_id,opened_at,watched,watched_at,playback,video&order=video_id.asc&limit=1000&offset=${offset}`,{headers});
        Object.assign(records,parseHistoryRows(rows));
        if(rows.length<1000)return records;
      }
    },
    async merge(userId,records){
      const headers=await headersFor(userId),merged={};
      const rows=Object.entries(records).map(([video_id,{entry,video}])=>({video_id,opened_at:entry.openedAt,watched:entry.watched,watched_at:entry.watchedAt??(entry.playback?.reason==='ended'?entry.playback.recordedAt:entry.openedAt),playback:entry.playback??null,video}));
      for(let index=0;index<rows.length;index+=100)Object.assign(merged,parseHistoryRows(await request('rpc/sync_watch_history',{method:'POST',headers,body:JSON.stringify({records:rows.slice(index,index+100)})})));
      return merged;
    },
  };
}
