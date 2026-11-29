/** @typedef {{state:'ready',duration_seconds:number}|{state:'live'}|{state:'unavailable'}} DurationInfo */

/** Parse duration responses before formatting or rendering them. @returns {DurationInfo} */
export function parseDurationInfo(value){
  if(value?.state==='ready'&&Number.isSafeInteger(value.duration_seconds)&&value.duration_seconds>0)return {state:'ready',duration_seconds:value.duration_seconds};
  if(value?.state==='live')return {state:'live'};
  return {state:'unavailable'};
}

export function formatDuration(duration_seconds){
  const hours=Math.floor(duration_seconds/3600);
  const minutes=Math.floor(duration_seconds%3600/60);
  const seconds=String(duration_seconds%60).padStart(2,'0');
  return hours?`${hours}:${String(minutes).padStart(2,'0')}:${seconds}`:`${minutes}:${seconds}`;
}
