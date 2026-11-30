import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistorySync } from '../public/history-sync.js';
import { mergeHistoryEntries,openHistoryEntry,recordPlayback,setWatched } from '../public/history.js';

const id='aaaaaaaaaaa',other='bbbbbbbbbbb';
const time=seconds=>new Date(Date.UTC(2026,10,30,10,0,seconds)).toISOString();
const entry=(position,seconds)=>recordPlayback({openedAt:time(0),watched:false},{positionSeconds:position},'paused',time(seconds));
const memory=()=>{const values=new Map();return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};};
function server(){
  const users=new Map();let online=true;
  return {users,setOnline:value=>{online=value;},
    async read(user){if(!online)throw new Error('offline');return structuredClone(users.get(user)??{});},
    async merge(user,records){
      if(!online)throw new Error('offline');
      const saved=users.get(user)??{};
      for(const [key,value]of Object.entries(records))saved[key]={entry:mergeHistoryEntries(saved[key]?.entry,value.entry),video:value.video};
      users.set(user,saved);return structuredClone(saved);
    },
  };
}
function device(remote,history={},storage=memory(),videos=[]){
  let value={history,videos},status;
  const sync=createHistorySync({storage,initialHistory:history,initialVideos:videos,remote,onChange:next=>{value=next;},onStatus:next=>{status=next;},schedule:()=>0,cancel:()=>{}});
  return {sync,storage,value:()=>value,status:()=>status};
}

test('two independent device stores share history and preserve a deliberate rewind',async()=>{
  const cloud=server(),phone=device(cloud,{[id]:entry(120,10)}),laptop=device(cloud);
  await phone.sync.activate('alice');await laptop.sync.activate('alice');
  assert.equal(laptop.value().history[id].playback.positionSeconds,120);
  laptop.sync.record({[id]:entry(40,20)},[]);await laptop.sync.flush();await phone.sync.flush();
  assert.equal(phone.value().history[id].playback.positionSeconds,40);
  assert.equal(phone.status().kind,'synced');
});
test('a new open or manual watched change does not erase another device bookmark',()=>{
  const saved=entry(90,30),opened=openHistoryEntry(entry(5,10),time(50));
  const merged=mergeHistoryEntries(saved,opened);
  assert.equal(merged.openedAt,time(50));assert.equal(merged.playback.positionSeconds,90);
  const marked=setWatched(opened,true,time(60));
  const watched=mergeHistoryEntries(saved,marked);
  assert.equal(watched.watched,true);assert.equal(watched.playback.positionSeconds,90);
});
test('offline outbox survives a new controller and flushes when connectivity returns',async()=>{
  const cloud=server(),phone=device(cloud);
  await phone.sync.activate('alice');cloud.setOnline(false);
  phone.sync.record({[id]:entry(75,20)},[]);
  assert.equal(await phone.sync.flush(),false);assert.equal(phone.status().kind,'error');
  const restarted=device(cloud,{},phone.storage);cloud.setOnline(true);await restarted.sync.activate('alice');
  assert.equal(cloud.users.get('alice')[id].entry.playback.positionSeconds,75);
  assert.equal(restarted.status().pending,0);
});
test('sign-out restores guest history and cannot import the previous account into another account',async()=>{
  const cloud=server(),phone=device(cloud,{[id]:entry(5,1)});
  await phone.sync.activate('alice');phone.sync.record({[id]:entry(100,20)},[]);await phone.sync.flush();
  await phone.sync.activate(null);assert.equal(phone.value().history[id].playback.positionSeconds,5);
  await phone.sync.activate('bob');assert.equal(cloud.users.get('bob')[id].entry.playback.positionSeconds,5);
  await phone.sync.activate('alice');assert.equal(phone.value().history[id].playback.positionSeconds,100);
  assert.equal(phone.sync.guestHistory()[id].playback.positionSeconds,5);
});
test('late responses from a previous account cannot replace the new account view',async()=>{
  const cloud=server(),phone=device(cloud);
  await phone.sync.activate('alice');
  let release;
  const merge=cloud.merge.bind(cloud);
  cloud.merge=async(user,records)=>{if(user==='alice')await new Promise(resolve=>{release=resolve;});return merge(user,records);};
  phone.sync.record({[id]:entry(25,10)},[]);const pending=phone.sync.flush();
  await phone.sync.activate('bob');release();await pending;
  assert.deepEqual(phone.value().history,{});assert.equal(phone.sync.activeUserId(),'bob');
});
test('a checkpoint written during a request remains in the outbox after its older acknowledgement',async()=>{
  const cloud=server(),phone=device(cloud);await phone.sync.activate('alice');
  let release;const merge=cloud.merge.bind(cloud);
  cloud.merge=async(user,records)=>{await new Promise(resolve=>{release=resolve;});return merge(user,records);};
  phone.sync.record({[id]:entry(10,10)},[]);const pending=phone.sync.flush();
  phone.sync.record({[id]:entry(20,20)},[]);release();await pending;
  assert.equal(phone.status().pending,1);
  cloud.merge=merge;await phone.sync.flush();
  assert.equal(cloud.users.get('alice')[id].entry.playback.positionSeconds,20);
});
test('discovery metadata follows history to a device without that video in its local catalog',async()=>{
  const cloud=server();const video={id:other,title:'A discovered lecture',kind:'discovery'};
  const phone=device(cloud,{[other]:entry(50,10)},memory(),[video]),laptop=device(cloud);
  await phone.sync.activate('alice');await laptop.sync.activate('alice');
  assert.deepEqual(laptop.value().videos,[video]);
});
test('equal timestamp conflicts converge in either merge order',()=>{
  const left=setWatched(entry(30,10),true,time(20)),right=setWatched(entry(60,10),false,time(20));
  assert.deepEqual(mergeHistoryEntries(left,right),mergeHistoryEntries(right,left));
});
test('a damaged new account cache cannot leave the previous account visible',async()=>{
  const cloud=server(),phone=device(cloud);
  await phone.sync.activate('alice');phone.sync.record({[id]:entry(50,10)},[]);await phone.sync.flush();
  phone.storage.setItem('degenerative-learning-history:bob','broken');
  await assert.rejects(phone.sync.activate('bob'));
  assert.deepEqual(phone.value().history,{});assert.equal(phone.sync.activeUserId(),null);
});
test('guest progress recorded after sign-out merges on a later sign-in without resetting newer account history',async()=>{
  const cloud=server(),phone=device(cloud,{[id]:entry(5,1)});
  await phone.sync.activate('alice');phone.sync.record({[id]:entry(100,20)},[]);await phone.sync.flush();
  await phone.sync.activate(null);phone.sync.record({[id]:entry(30,30)},[]);await phone.sync.activate('alice');
  assert.equal(cloud.users.get('alice')[id].entry.playback.positionSeconds,30);
  await phone.sync.activate(null);await phone.sync.activate('alice');
  assert.equal(cloud.users.get('alice')[id].entry.playback.positionSeconds,30);
});
