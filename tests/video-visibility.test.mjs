import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const application=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const filterSource=application.match(/^function filteredVideos\(\)\{[\s\S]*?^\}/m)?.[0];
assert.ok(filterSource,'Keep the application feed filter available for visibility tests');
const watched={id:'watched',title:'Bayes theorem',creator:'3Blue1Brown',why:'Probability',topics:['fundamentals']};
const unwatched={...watched,id:'unwatched',title:'Linear algebra'};
const videos=[watched,unwatched];

function visibleIds(view,query='',history={watched:{watched:true,openedAt:'2026-12-01T08:00:00Z'}}){
  return Array.from(runInNewContext(`${filterSource}; filteredVideos().map(video=>video.id)`,{
    view,query,topic:'all',sort:'recommended',pathId:'foundations',uploads:videos,
    allVideos:()=>videos,findVideo:id=>videos.find(video=>video.id===id),
    paths:[{id:'foundations',ids:videos.map(video=>video.id)}],
    state:{saved:videos.map(video=>video.id),hidden:[],interests:['fundamentals'],history},
    matchingTopics:video=>video.topics,topicName:()=> 'AI fundamentals',
    historyActivityMilliseconds:entry=>Date.parse(entry.openedAt),
  }));
}

test('watched videos leave browsing feeds but remain in History and matching searches',()=>{
  for(const view of ['home','discover','saved','paths']){
    assert.deepEqual(visibleIds(view),['unwatched'],view);
    assert.deepEqual(visibleIds(view,'   '),['unwatched'],`${view}: whitespace is not a search`);
    assert.deepEqual(visibleIds(view,'Bayes'),['watched'],`${view}: explicit matching search`);
    assert.deepEqual(visibleIds(view,'Linear'),['unwatched'],`${view}: search still filters titles`);
    assert.deepEqual(visibleIds(view,'',{}),['watched','unwatched'],`${view}: no history`);
    assert.deepEqual(visibleIds(view,'',{watched:{watched:false}}),['watched','unwatched'],`${view}: marked unwatched`);
  }
  assert.deepEqual(visibleIds('history'),['watched']);
});

test('related recommendations exclude watched videos',()=>{
  const relatedSource=application.match(/^  \$\('#related-videos'\)\.innerHTML=.*;$/m)?.[0];
  assert.ok(relatedSource,'Keep the related recommendations available for visibility tests');
  const output={innerHTML:''};
  runInNewContext(relatedSource,{
    $:()=>output,videos,id:'current',video:unwatched,
    matchingTopics:video=>video.topics,
    state:{hidden:[],interests:['fundamentals'],history:{watched:{watched:true}}},
    durationBadge:()=>'',esc:value=>value,
  });
  assert.ok(output.innerHTML.includes('data-watch="unwatched"'));
  assert.ok(!output.innerHTML.includes('data-watch="watched"'));
});
