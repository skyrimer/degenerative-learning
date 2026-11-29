import { channels } from '../public/catalog.js';
function decodeXml(value) {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&#(x[0-9a-f]+|\d+);/gi,(_,code)=>{
    const number=code[0].toLowerCase()==='x'?parseInt(code.slice(1),16):Number(code);
    return number<=0x10ffff?String.fromCodePoint(number):'';
  }).replace(/&(amp|lt|gt|quot|apos);/g,(_,key)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[key]);
}
export function parseFeed(xml, channel) {
  if (!/<feed[\s>]/.test(xml)) throw new Error('Invalid channel feed');
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].flatMap(([,entry])=>{
    const id=entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1];
    const title=decodeXml(entry.match(/<title>([\s\S]*?)<\/title>/)?.[1]??'').trim();
    const published=entry.match(/<published>([^<]+)<\/published>/)?.[1];
    if (!id || !title || !/^[A-Za-z0-9_-]{11}$/.test(id) || !published || !Number.isFinite(Date.parse(published))) return [];
    return [{id,title,creator:channel.name,channelId:channel.id,topics:[],published,kind:'discovery',level:'Channel upload',goals:[],why:'An upload from a trusted channel. This video is not individually reviewed.',url:`https://www.youtube.com/watch?v=${id}`}];
  });
}
export async function loadFeeds(fetcher=fetch, now=Date.now()) {
  const results=await Promise.allSettled(channels.map(async channel=>{
    const response=await fetcher(`https://www.youtube.com/feeds/videos.xml?channel_id=${channel.id}`,{signal:AbortSignal.timeout(8000),headers:{Accept:'application/atom+xml'}});
    if(!response.ok) throw new Error(`Channel feed returned HTTP ${response.status}`);
    return parseFeed(await response.text(),channel);
  }));
  const videos=[]; const failures=[];
  results.forEach((result,index)=>{
    if(result.status==='fulfilled') videos.push(...result.value);
    else failures.push({channel:channels[index].name,error:result.reason instanceof Error?result.reason.message:'Feed request failed'});
  });
  const cutoff=new Date(now);
  const month=cutoff.getUTCMonth();
  cutoff.setUTCFullYear(cutoff.getUTCFullYear()-2);
  // February 29 has no equivalent two years earlier; use the last day of February.
  if(cutoff.getUTCMonth()!==month)cutoff.setUTCDate(0);
  const recentVideos=videos.filter(video=>Date.parse(video.published)>=cutoff.getTime()&&Date.parse(video.published)<=now);
  return {videos:recentVideos.sort((a,b)=>Date.parse(b.published)-Date.parse(a.published)),failures,fetchedAt:new Date(now).toISOString(),channelsChecked:channels.length-failures.length};
}
