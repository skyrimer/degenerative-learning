import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractDuration, loadVideoDuration } from '../src/durations.js';
import { formatDuration, parseDurationInfo } from '../public/duration.js';

const videoId='jrJKRYAdh7I';
const watchPage=(duration,player={videoDetails:{videoId}})=>`<html><head><link rel="canonical" href="https://www.youtube.com/watch?v=${videoId}"><meta itemprop="duration" content="${duration}"></head><body><script>var ytInitialPlayerResponse = ${JSON.stringify(player)};</script><script>var recommendations={"lengthSeconds":"9999"};</script></body></html>`;

test('duration comes from the identified main video rather than recommended-video lengths',()=>{
  assert.deepEqual(extractDuration(watchPage('PT16M4S'),videoId),{state:'ready',duration_seconds:964});
  assert.deepEqual(extractDuration(watchPage('PT1H2M3S',{videoDetails:{videoId,title:'A title with }; braces and "quotes"'}}),videoId),{state:'ready',duration_seconds:3723});
  assert.deepEqual(extractDuration(watchPage('PT16M4S'),'eMlx5fFNoYc'),{state:'unavailable'});
  assert.deepEqual(extractDuration(watchPage('PT16M4S',{videoDetails:{videoId:'eMlx5fFNoYc'}}),videoId),{state:'unavailable'});
});

test('HTML attribute order and quoting do not change duration parsing',()=>{
  const html=`<meta content='https://www.youtube.com/watch?v=${videoId}' property='og:url'><meta content='PT26M10S' itemprop='duration'>`;
  assert.deepEqual(extractDuration(html,videoId),{state:'ready',duration_seconds:1570});
});

test('missing, ambiguous, or invalid metadata never becomes a zero duration',()=>{
  for(const duration of ['PT0S','PT','-PT16M4S','not-a-duration'])assert.deepEqual(extractDuration(watchPage(duration),videoId),{state:'unavailable'});
  assert.deepEqual(extractDuration('<html>Consent required</html>',videoId),{state:'unavailable'});
  assert.deepEqual(extractDuration(watchPage('PT16M4S')+'<meta itemprop="duration" content="PT1S">',videoId),{state:'unavailable'});
});

test('a live player reports live instead of treating elapsed stream time as total duration',()=>{
  const player={videoDetails:{videoId},microformat:{playerMicroformatRenderer:{liveBroadcastDetails:{isLiveNow:true}}}};
  assert.deepEqual(extractDuration(watchPage('PT16M4S',player),videoId),{state:'live'});
});

test('duration formatting supports videos shorter and longer than one hour',()=>{
  assert.equal(formatDuration(9),'0:09');
  assert.equal(formatDuration(964),'16:04');
  assert.equal(formatDuration(3600),'1:00:00');
  assert.equal(formatDuration(3723),'1:02:03');
  assert.deepEqual(parseDurationInfo({state:'ready',duration_seconds:-1}),{state:'unavailable'});
  assert.deepEqual(parseDurationInfo({state:'ready',duration_seconds:1.5}),{state:'unavailable'});
});

test('verified metadata is cached by video ID and expires after one day',async()=>{
  const cache=new Map();let requests=0;
  const options={now:1000,cache,fetcher:async url=>{requests++;assert.equal(url,`https://www.youtube.com/watch?v=${videoId}`);return new Response(watchPage('PT16M4S'));}};
  assert.deepEqual(await loadVideoDuration(videoId,options),{state:'ready',duration_seconds:964});
  assert.deepEqual(await loadVideoDuration(videoId,options),{state:'ready',duration_seconds:964});
  assert.equal(requests,1);
  assert.equal(cache.get(videoId).expiresAtMilliseconds,86401000);
  await loadVideoDuration(videoId,{...options,now:86401000});
  assert.equal(requests,2);
});

test('upstream failures remain unavailable and are not cached as a duration',async()=>{
  const cache=new Map();
  assert.deepEqual(await loadVideoDuration(videoId,{cache,fetcher:async()=>new Response('blocked',{status:403})}),{state:'unavailable'});
  assert.deepEqual(await loadVideoDuration(videoId,{cache,fetcher:async()=>{throw new Error('Network unavailable');}}),{state:'unavailable'});
  assert.equal(cache.size,0);
});
