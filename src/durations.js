/** @typedef {import('../public/duration.js').DurationInfo} DurationInfo */

function attributes(tag){
  return Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([,name,doubleQuoted,singleQuoted])=>[name.toLowerCase(),(doubleQuoted??singleQuoted).replace(/&amp;/g,'&')]));
}

function initialPlayerResponse(html){
  const assignment=/\bytInitialPlayerResponse\s*=\s*\{/.exec(html);
  if(!assignment)return null;
  const start=assignment.index+assignment[0].length-1;
  let depth=0,inString=false,escaped=false;
  for(let index=start;index<html.length;index++){
    const character=html[index];
    if(inString){
      if(escaped)escaped=false;
      else if(character==='\\')escaped=true;
      else if(character==='"')inString=false;
    }else if(character==='"')inString=true;
    else if(character==='{')depth++;
    else if(character==='}'&&--depth===0){
      try{return JSON.parse(html.slice(start,index+1));}catch{return null;}
    }
  }
  return null;
}

/** @returns {DurationInfo} */
export function extractDuration(html,videoId){
  const tags=[...html.matchAll(/<(?:meta|link)\b[^>]*>/gi)].map(([tag])=>attributes(tag));
  const identities=tags.filter(tag=>tag.rel==='canonical'||tag.property==='og:url').map(tag=>tag.href??tag.content);
  if(!identities.length||identities.some(identity=>{
    try{const url=new URL(identity);return url.protocol!=='https:'||!['youtube.com','www.youtube.com','m.youtube.com'].includes(url.hostname)||url.searchParams.get('v')!==videoId;}catch{return true;}
  }))return {state:'unavailable'};
  const player=initialPlayerResponse(html);
  if(player?.videoDetails?.videoId&&player.videoDetails.videoId!==videoId)return {state:'unavailable'};
  if(player?.microformat?.playerMicroformatRenderer?.liveBroadcastDetails?.isLiveNow===true)return {state:'live'};
  // Other videos on the page also contain lengthSeconds; use the main video's duration tag.
  const durations=tags.filter(tag=>tag.itemprop==='duration').map(tag=>tag.content);
  if(durations.length!==1)return {state:'unavailable'};
  const match=/^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(durations[0]);
  if(!match)return {state:'unavailable'};
  const duration_seconds=Number(match[1]??0)*86400+Number(match[2]??0)*3600+Number(match[3]??0)*60+Number(match[4]??0);
  return Number.isSafeInteger(duration_seconds)&&duration_seconds>0?{state:'ready',duration_seconds}:{state:'unavailable'};
}

// Reuse measurements within one metadata refresh.
/** @type {Map<string,{duration:DurationInfo,expiresAtMilliseconds:number}>} */
const durationCache=new Map();
/** @returns {Promise<DurationInfo>} */
export async function loadVideoDuration(videoId,{fetcher=fetch,cache=durationCache,now=Date.now()}={}){
  const cached=cache.get(videoId);
  if(cached&&now<cached.expiresAtMilliseconds)return cached.duration;
  let duration;
  try{
    const response=await fetcher(`https://www.youtube.com/watch?v=${videoId}`,{signal:AbortSignal.timeout(8000),headers:{Accept:'text/html'}});
    duration=response.ok?extractDuration(await response.text(),videoId):{state:'unavailable'};
  }catch{duration={state:'unavailable'};}
  if(duration.state!=='unavailable'){
    const ttlMilliseconds=duration.state==='live'?30000:86400000;
    if(cache.size>=256)cache.delete(cache.keys().next().value);
    cache.set(videoId,{duration,expiresAtMilliseconds:now+ttlMilliseconds});
  }
  return duration;
}
