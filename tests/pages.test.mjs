import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { transformSync } from 'esbuild';
import { refreshData } from '../scripts/refresh-data.mjs';

const first='aaaaaaaaaaa',second='bbbbbbbbbbb';
const uploaded={videos:[{id:first},{id:second}],failures:[],channelsChecked:1,fetchedAt:'2026-11-29T18:00:00Z'};
test('Pages refresh includes selected and discovered durations without duplicate requests',async()=>{
  const requests=[];
  const result=await refreshData({fetchUploads:async()=>uploaded,selectedVideos:[{id:first}],fetchDuration:async id=>{requests.push(id);return {state:'ready',duration_seconds:123};}});
  assert.deepEqual(requests.sort(),[first,second]);
  assert.deepEqual(result.uploads,uploaded);
  assert.equal(result.durationSnapshot.durations[second].duration_seconds,123);
});
test('upstream duration failures retain verified measurements and identify unavailable IDs',async()=>{
  const result=await refreshData({fetchUploads:async()=>uploaded,selectedVideos:[],fetchDuration:async()=>({state:'unavailable'}),previous:{durations:{[first]:{state:'ready',duration_seconds:40}},verifiedAt:{[first]:'2026-11-28T10:00:00Z'}}});
  assert.deepEqual(result.durationSnapshot.durations[first],{state:'ready',duration_seconds:40});
  assert.equal(result.durationSnapshot.verifiedAt[first],'2026-11-28T10:00:00Z');
  assert.deepEqual(result.durationSnapshot.durations[second],{state:'unavailable'});
  assert.deepEqual(result.durationSnapshot.unavailable.sort(),[first,second]);
});
test('total feed failure aborts publication instead of replacing the previous catalog',async()=>{
  await assert.rejects(refreshData({fetchUploads:async()=>({...uploaded,channelsChecked:0}),fetchDuration:()=>assert.fail('must not refresh durations')}),/All channel feeds failed/);
});
test('built site resolves its assets, data, and Android manifest below the GitHub project path',async()=>{
  const build=spawnSync(process.execPath,['scripts/build.mjs'],{encoding:'utf8'});
  assert.equal(build.status,0,build.stderr);
  const base=new URL('https://example.github.io/degenerative-learning/');
  const document=await readFile('dist/index.html','utf8');
  for(const [,path] of document.matchAll(/(?:src|href)="(\.\/[^\"]+)"/g)){
    assert.ok(new URL(path,base).pathname.startsWith(base.pathname));
    await readFile(`dist/${path.slice(2)}`);
  }
  const manifest=JSON.parse(await readFile('dist/manifest.webmanifest','utf8'));
  assert.equal(manifest.display,'standalone');
  for(const path of [manifest.id,manifest.scope,manifest.start_url])assert.equal(new URL(path,base).href,base.href);
  for(const icon of manifest.icons){
    assert.ok(new URL(icon.src,base).pathname.startsWith(base.pathname));
    const bytes=await readFile(`dist/${icon.src.slice(2)}`);
    assert.equal(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`,icon.sizes);
  }
  const uploads=JSON.parse(await readFile('dist/data/uploads.json','utf8'));
  const durations=JSON.parse(await readFile('dist/data/durations.json','utf8'));
  assert.ok(uploads.channelsChecked>0);
  assert.ok(Object.keys(durations.durations).length>0);
});

test('the build rejects incomplete configuration and privileged keys before publishing',()=>{
  const base={...process.env,SUPABASE_URL:'https://project.supabase.co',SUPABASE_PUBLISHABLE_KEY:''};
  const incomplete=spawnSync(process.execPath,['scripts/build.mjs'],{env:base,encoding:'utf8'});
  assert.notEqual(incomplete.status,0);assert.match(incomplete.stderr,/Set both SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY/);
  const privileged=spawnSync(process.execPath,['scripts/build.mjs'],{env:{...base,SUPABASE_PUBLISHABLE_KEY:'sb_secret_test_value'},encoding:'utf8'});
  assert.notEqual(privileged.status,0);assert.match(privileged.stderr,/Never use a secret or service-role key/);
});
test('production bundling includes the configured public client without browser package imports',async()=>{
  const result=spawnSync(process.execPath,['scripts/build.mjs'],{env:{...process.env,SUPABASE_URL:'https://project.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test_value'},encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  const script=transformSync(await readFile('dist/app.js','utf8'),{minifyWhitespace:true,legalComments:'none'}).code;
  assert.ok(script.includes('https://project.supabase.co'));
  assert.ok(script.includes('sb_publishable_test_value'));
  assert.doesNotMatch(script,/^\s*import\s+[^\n]*from\s+['"]@supabase\/supabase-js['"]/m);
  assert.ok(!script.includes('__HISTORY_SYNC_CONFIG__'));
});
