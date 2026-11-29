import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWatchHistory, openHistoryEntry, recordPlayback, resumePositionSeconds, readPlaybackSample, historyActivityMilliseconds } from '../public/history.js';
import { createPlayerSession } from '../public/youtube-player.js';

const videoId='eMlx5fFNoYc';
const openedAt='2026-11-29T10:00:00.000Z';
const recordedAt='2026-11-29T10:05:00.000Z';

test('old history survives migration and playback survives storage round trips',()=>{
  const previous=parseWatchHistory({[videoId]:{openedAt,watched:true}})[videoId];
  assert.deepEqual(previous,{openedAt,watched:true});
  const updated=recordPlayback(previous,{positionSeconds:143.75,durationSeconds:1570},'paused',recordedAt);
  const restored=parseWatchHistory(JSON.parse(JSON.stringify({[videoId]:updated})))[videoId];
  assert.deepEqual(restored,updated);
  assert.equal(resumePositionSeconds(openHistoryEntry(restored,recordedAt)),143.75);
  assert.equal(historyActivityMilliseconds(restored),Date.parse(recordedAt));
});

test('completion starts the next playback at zero and rewatches keep new bookmarks',()=>{
  const ended=recordPlayback({openedAt,watched:false},{positionSeconds:1570,durationSeconds:1570},'ended',recordedAt);
  assert.equal(ended.watched,true);
  assert.equal(resumePositionSeconds(ended),0);
  const rewatch=recordPlayback(ended,{positionSeconds:23},'paused',recordedAt);
  assert.equal(rewatch.watched,true);
  assert.equal(resumePositionSeconds(rewatch),23);
});

test('invalid external playback data cannot replace a valid opened entry',()=>{
  const parsed=parseWatchHistory({[videoId]:{openedAt,watched:false,playback:{positionSeconds:-1,reason:'paused',recordedAt}},bad:{openedAt},other:null});
  assert.deepEqual(parsed,{[videoId]:{openedAt,watched:false}});
  assert.equal(readPlaybackSample(NaN,100),null);
  assert.deepEqual(readPlaybackSample(0,0),{positionSeconds:0});
});

async function playerHarness(startSeconds=0){
  const samples=[],statuses=[];
  let events,clock=0,playerState=-1,tick,destroyed=0,seeks=[];
  const player={getCurrentTime:()=>clock,getDuration:()=>1000,getPlayerState:()=>playerState,seekTo:seconds=>seeks.push(seconds),destroy:()=>destroyed++};
  const session=createPlayerSession({}, {startSeconds,onSample:(sample,reason)=>samples.push({...sample,reason}),onStatus:status=>statuses.push(status),loadApi:async()=>({Player:class{constructor(iframe,options){events=options.events;return player;}}}),startTimer:callback=>{tick=callback;return 1;},stopTimer:()=>{tick=undefined;}});
  await session.ready;
  return {session,samples,statuses,seeks,ready:()=>events.onReady({target:player}),setClock:seconds=>{clock=seconds;},emit:state=>{playerState=state;events.onStateChange({data:state,target:player});},tick:()=>tick?.(),hasTimer:()=>!!tick,destroyed:()=>destroyed,error:()=>events.onError()};
}

test('playback saves on its timer, pause, and close with measured positions',async()=>{
  const h=await playerHarness();h.ready();
  h.setClock(5);h.emit(1);h.setClock(10);h.tick();
  assert.equal(h.samples.at(-1).positionSeconds,10);
  h.setClock(12.5);h.emit(2);
  assert.equal(h.samples.at(-1).reason,'paused');
  assert.equal(h.samples.at(-1).positionSeconds,12.5);
  assert.equal(h.hasTimer(),false);
  h.setClock(13);h.session.dispose();
  assert.equal(h.samples.at(-1).reason,'stopped');
  assert.equal(h.samples.at(-1).positionSeconds,13);
  const count=h.samples.length;h.emit(1);h.tick();h.session.dispose();
  assert.equal(h.samples.length,count);
  assert.equal(h.destroyed(),1);
});

test('resume does not overwrite its bookmark with startup zero, but accepts a later seek to zero',async()=>{
  const h=await playerHarness(120);h.ready();
  assert.deepEqual(h.seeks,[120]);h.emit(1);h.emit(2);
  assert.equal(h.samples.length,0);
  h.setClock(121);h.emit(1);h.tick();
  h.setClock(0);h.emit(2);
  assert.equal(h.samples.at(-1).positionSeconds,0);
  h.session.dispose();
});

test('completion is not replaced by a close checkpoint',async()=>{
  const h=await playerHarness();h.ready();h.emit(1);h.setClock(1000);h.emit(0);h.session.dispose();
  assert.equal(h.samples.at(-1).reason,'ended');
  assert.equal(h.hasTimer(),false);
});

test('closing before the API loads creates no late player',async()=>{
  let resolveApi,created=0;
  const session=createPlayerSession({}, {onSample:()=>assert.fail('late snapshot'),onStatus:()=>assert.fail('late status'),loadApi:()=>new Promise(resolve=>{resolveApi=resolve;})});
  session.dispose();resolveApi({Player:class{constructor(){created++;}}});await session.ready;
  assert.equal(created,0);
});

test('API failure reports unavailable without inventing progress',async()=>{
  const statuses=[];
  const session=createPlayerSession({}, {onSample:()=>assert.fail('invented progress'),onStatus:status=>statuses.push(status),loadApi:async()=>{throw new Error('blocked');}});
  await session.ready;session.dispose();assert.deepEqual(statuses,['unavailable']);
  const h=await playerHarness();h.ready();h.error();assert.deepEqual(h.statuses,['ready','unavailable']);h.session.dispose();
});
