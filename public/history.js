/** @typedef {'checkpoint'|'paused'|'stopped'|'ended'} PlaybackReason */
/** @typedef {{positionSeconds:number,durationSeconds?:number}} PlaybackSample */
/** @typedef {PlaybackSample & {recordedAt:string,reason:PlaybackReason}} PlaybackSnapshot */
/** @typedef {{openedAt:string,watched:boolean,watchedAt?:string,playback?:PlaybackSnapshot}} HistoryEntry */

function timestamp(value){
  return typeof value==='string'&&Number.isFinite(Date.parse(value))?new Date(value).toISOString():null;
}

/** Parse player measurements at the API boundary. @returns {PlaybackSample|null} */
export function readPlaybackSample(positionSeconds,durationSeconds){
  if(!Number.isFinite(positionSeconds)||positionSeconds<0)return null;
  return Number.isFinite(durationSeconds)&&durationSeconds>0?{positionSeconds,durationSeconds}:{positionSeconds};
}

/** Preserve existing opened/watched history when adding playback snapshots. */
export function parseWatchHistory(value){
  const history={};
  if(!value||typeof value!=='object'||Array.isArray(value))return history;
  for(const [id,entry]of Object.entries(value)){
    const openedAt=timestamp(entry?.openedAt);
    if(!/^[A-Za-z0-9_-]{11}$/.test(id)||!openedAt)continue;
    const parsed={openedAt,watched:entry.watched===true};
    if(timestamp(entry.watchedAt))parsed.watchedAt=timestamp(entry.watchedAt);
    const playback=entry.playback;
    if(playback&&['checkpoint','paused','stopped','ended'].includes(playback.reason)){
      const sample=readPlaybackSample(playback.positionSeconds,playback.durationSeconds);
      const recordedAt=timestamp(playback.recordedAt);
      if(sample&&recordedAt)parsed.playback={...sample,recordedAt,reason:playback.reason};
    }
    history[id]=parsed;
  }
  return history;
}

export function openHistoryEntry(previous,openedAt){
  return {...previous,openedAt,watched:previous?.watched??false};
}

/** Watched records historical completion; a later rewatch can have a new resume position. */
export function recordPlayback(entry,sample,reason,recordedAt){
  return {...entry,watched:reason==='ended'||entry.watched,...(reason==='ended'?{watchedAt:recordedAt}:{}),playback:{...sample,reason,recordedAt}};
}

export function setWatched(entry,watched,watchedAt){return {...entry,watched,watchedAt};}

/** Merge independent activity fields so reopening a video cannot erase a newer bookmark. */
export function mergeHistoryEntries(left,right){
  if(!left)return right;if(!right)return left;
  const watchedTime=entry=>Date.parse(entry.watchedAt??(entry.playback?.reason==='ended'?entry.playback.recordedAt:entry.openedAt));
  const watched=watchedTime(right)>watchedTime(left)||(watchedTime(right)===watchedTime(left)&&right.watched)?right:left;
  const playbackRank=entry=>entry.playback?[Date.parse(entry.playback.recordedAt),entry.playback.positionSeconds,entry.playback.reason]:[0,0,''];
  const a=playbackRank(left),b=playbackRank(right);
  const newest=b[0]>a[0]||(b[0]===a[0]&&(b[1]>a[1]||(b[1]===a[1]&&b[2]>a[2])))?right:left;
  return {openedAt:Date.parse(right.openedAt)>Date.parse(left.openedAt)?right.openedAt:left.openedAt,watched:watched.watched,watchedAt:new Date(watchedTime(watched)).toISOString(),...(newest.playback?{playback:newest.playback}:{})};
}

export function resumePositionSeconds(entry){
  return entry?.playback&&entry.playback.reason!=='ended'?entry.playback.positionSeconds:0;
}

export function historyActivityMilliseconds(entry){
  return Math.max(Date.parse(entry.openedAt),Date.parse(entry.playback?.recordedAt??entry.openedAt));
}
