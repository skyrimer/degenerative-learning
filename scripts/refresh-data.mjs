import { readFile,writeFile,rename,mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { videos } from '../public/catalog.js';
import { loadFeeds } from '../src/feed.js';
import { loadVideoDuration } from '../src/durations.js';

/** Fetch public metadata only. Retain the last verified duration when YouTube cannot return a new measurement. */
export async function refreshData({fetchUploads=loadFeeds,fetchDuration=loadVideoDuration,previous={durations:{},verifiedAt:{}},selectedVideos=videos,now=new Date().toISOString()}={}){
  const uploads=await fetchUploads();
  if(!uploads.channelsChecked)throw new Error('All channel feeds failed. Keep the previous published data and inspect the refresh logs.');
  const ids=[...new Set([...selectedVideos,...uploads.videos].map(video=>video.id))];
  const durations={},verifiedAt={},unavailable=[];
  let cursor=0;
  await Promise.all(Array.from({length:6},async()=>{
    while(cursor<ids.length){
      const id=ids[cursor++];
      const duration=await fetchDuration(id);
      if(duration.state==='ready'){
        durations[id]=duration;verifiedAt[id]=now;
      }else if(duration.state==='unavailable'&&previous.durations[id]?.state==='ready'){
        durations[id]=previous.durations[id];verifiedAt[id]=previous.verifiedAt[id];unavailable.push(id);
      }else{
        durations[id]=duration;
        if(duration.state==='unavailable')unavailable.push(id);
      }
    }
  }));
  return {uploads,durationSnapshot:{durations,verifiedAt,checkedAt:now,unavailable}};
}

async function writeJson(path,value){
  const temporary=`${path}.${process.pid}.tmp`;
  await writeFile(temporary,JSON.stringify(value,null,2)+'\n');await rename(temporary,path);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  let previous;
  try{previous=JSON.parse(await readFile('public/data/durations.json','utf8'));}
  catch(error){if(error.code!=='ENOENT')throw error;}
  const {uploads,durationSnapshot}=await refreshData({previous});
  await mkdir('public/data',{recursive:true});
  await writeJson('public/data/uploads.json',uploads);
  await writeJson('public/data/durations.json',durationSnapshot);
  console.log(`Checked ${uploads.channelsChecked} channels; ${uploads.videos.length} uploads; ${Object.keys(durationSnapshot.durations).length} video durations.`);
  if(uploads.failures.length)console.warn('Unavailable channels:',uploads.failures.map(item=>item.channel).join(', '));
  if(durationSnapshot.unavailable.length)console.warn(`YouTube did not return ${durationSnapshot.unavailable.length} durations. Previously verified values are retained; unknown values display as unavailable.`);
}
