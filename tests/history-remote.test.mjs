import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistoryRemote,parseHistoryRows } from '../public/history-remote.js';

const id='aaaaaaaaaaa',time='2026-11-30T10:00:00.000Z';
const row={video_id:id,opened_at:time,watched:true,watched_at:time,playback:{positionSeconds:25,reason:'paused',recordedAt:time},video:null};
const session=user=>async()=>({data:{session:{user:{id:user},access_token:`token-${user}`}},error:null});

test('cloud serialization sends no user_id and preserves per-field timestamps through the RPC boundary',async()=>{
  let request;
  const remote=createHistoryRemote({url:'https://project.test',publishableKey:'public',getSession:session('alice'),fetcher:async(url,options)=>{request={url,options};return Response.json([row]);}});
  const records=parseHistoryRows([row]);
  assert.deepEqual(await remote.merge('alice',records),records);
  assert.equal(request.url,'https://project.test/rest/v1/rpc/sync_watch_history');
  assert.equal(request.options.headers.Authorization,'Bearer token-alice');
  const body=JSON.parse(request.options.body);
  assert.equal('user_id' in body.records[0],false);
  assert.equal(body.records[0].watched_at,time);
  assert.equal(body.records[0].playback.positionSeconds,25);
});
test('an outbox cannot be sent under a different signed-in account',async()=>{
  const remote=createHistoryRemote({url:'https://project.test',publishableKey:'public',getSession:session('bob'),fetcher:()=>assert.fail('cross-account request')});
  await assert.rejects(remote.merge('alice',parseHistoryRows([row])),/SESSION_CHANGED/);
});
test('HTTP failures and invalid cloud records remain failures',async()=>{
  const remote=createHistoryRemote({url:'https://project.test',publishableKey:'public',getSession:session('alice'),fetcher:async()=>new Response('denied',{status:403})});
  await assert.rejects(remote.read('alice'),/HTTP 403/);
  assert.throws(()=>parseHistoryRows([{...row,watched_at:'invalid'}]),/Invalid cloud/);
  assert.throws(()=>parseHistoryRows([{...row,video:{id:'bbbbbbbbbbb'}}]),/Invalid cloud video/);
});
test('history reads paginate instead of silently dropping entries after the first thousand',async()=>{
  const makeRow=index=>({...row,video_id:String(index).padStart(11,'0')});
  const requests=[];
  const remote=createHistoryRemote({url:'https://project.test',publishableKey:'public',getSession:session('alice'),fetcher:async url=>{
    requests.push(url);
    return Response.json(new URL(url).searchParams.get('offset')==='0'?Array.from({length:1000},(_,index)=>makeRow(index)):[makeRow(1000)]);
  }});
  assert.equal(Object.keys(await remote.read('alice')).length,1001);
  assert.equal(requests.length,2);
});
