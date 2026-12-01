import { topics, channels, videos, paths } from './catalog.js';
import { createCustomInterest, parseCustomInterests, videoInterestIds } from './interests.js';
import { formatDuration, parseDurationInfo } from './duration.js';
import { parseWatchHistory, openHistoryEntry, recordPlayback, resumePositionSeconds, historyActivityMilliseconds, setWatched } from './history.js';
import { createPlayerSession } from './youtube-player.js';
import { createHistorySync } from './history-sync.js';
import { createAccountClient } from './sync-client.js';

/** @typedef {{id:string,title:string,creator:string,topics:string[],level:string,goals:string[],why:string,kind:'selected'|'discovery',url:string,published?:string,channelId?:string,discussionId?:string}} Video */
/** @typedef {import('./interests.js').CustomInterest} CustomInterest */
/** @typedef {{interests:string[],customInterests:CustomInterest[]}} PreferencesDraft */
/** @typedef {{knownTopics:string[],customInterests:CustomInterest[],interests:string[],saved:string[],hidden:string[],history:Record<string,import('./history.js').HistoryEntry>,discovered:Video[]}} LibraryState */
const topicIds=topics.map(topic=>topic.id);
const $=selector=>document.querySelector(selector);
const esc=value=>String(value).replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[character]);
const iconPaths={account:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M4 22v-2a8 8 0 0 1 16 0v2',home:'M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',search:'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',compass:'M16 8l-3 5-5 3 3-5z M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',layers:'M12 3L2 8l10 5 10-5z M2 12l10 5 10-5 M2 17l10 5 10-5',bookmark:'M5 3h14v19l-7-5-7 5z',clock:'M12 7v5l4 2 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',sliders:'M4 4v5 M4 15v5 M12 4v10 M12 19v1 M20 4v1 M20 11v9 M1 10h6 M9 15h6 M17 6h6',chevron:'M6 9l6 6 6-6',close:'M6 6l12 12 M6 18L18 6',refresh:'M20 8a9 9 0 1 0 0 8 M20 3v6h-6',check:'M4 12l5 5L20 6',hide:'M3 3l18 18 M10 5c6-1 11 7 11 7a24 24 0 0 1-4 4 M6 6a24 24 0 0 0-5 6s5 7 11 7c1 0 3 0 4-1 M10 10a3 3 0 0 0 4 4'};
const icon=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${iconPaths[name]}"/></svg>`;
function icons(root=document){root.querySelectorAll('[data-icon]').forEach(element=>element.innerHTML=icon(element.dataset.icon));}
/** @typedef {import('./duration.js').DurationInfo|{state:'loading'}} DurationState */
/** @type {Map<string,DurationState>} */
const durationInfo=new Map();
let durationRequests=Promise.resolve();
function durationPresentation(info){
  if(info.state==='ready'){const text=formatDuration(info.duration_seconds);return {text,label:`Duration ${text}`};}
  if(info.state==='live')return {text:'LIVE',label:'Live video'};
  if(info.state==='unavailable')return {text:'—',label:'Duration unavailable'};
  return {text:'…',label:'Loading duration'};
}
function durationBadge(id){
  const {text,label}=durationPresentation(durationInfo.get(id)??{state:'loading'});
  return `<span class="duration-badge" data-duration-id="${id}" title="${label}">${text}</span>`;
}
function updateDurationBadges(id,info){
  const {text,label}=durationPresentation(info);
  document.querySelectorAll(`[data-duration-id="${id}"]`).forEach(badge=>{badge.textContent=text;badge.title=label;});
}
const durationObserver=new IntersectionObserver(entries=>{
  const ids=[];
  for(const entry of entries){
    if(!entry.isIntersecting)continue;
    durationObserver.unobserve(entry.target);
    const id=entry.target.dataset.durationId;
    if(!durationInfo.has(id)){durationInfo.set(id,{state:'loading'});ids.push(id);}
  }
  for(let index=0;index<ids.length;index+=6){
    const batch=ids.slice(index,index+6);
    durationRequests=durationRequests.then(async()=>{
      let durations={};
      try{
        const response=await fetch(new URL('./data/durations.json',import.meta.url));
        if(!response.ok)throw new Error('Duration request failed');
        const result=await response.json();durations=result.durations??{};
      }catch{durations={};}
      for(const id of batch){const info=parseDurationInfo(durations[id]);durationInfo.set(id,info);updateDurationBadges(id,info);}
    });
  }
},{rootMargin:'120px 0px'});
function observeDurations(){
  durationObserver.disconnect();
  document.querySelectorAll('[data-duration-id]').forEach(badge=>{
    const info=durationInfo.get(badge.dataset.durationId);
    if(info)updateDurationBadges(badge.dataset.durationId,info);
    else durationObserver.observe(badge);
  });
}
const initialState=()=>({knownTopics:[...topicIds],customInterests:[],interests:[...topicIds],saved:[],hidden:[],history:{},discovered:[]});
let storageAvailable=true;
function readState(){
  try{
    const parsed=JSON.parse(localStorage.getItem('focus-tube-v1')??'null');
    if(!parsed||typeof parsed!=='object')return initialState();
    const validIds=value=>Array.isArray(value)?value.filter(id=>typeof id==='string'&&/^[A-Za-z0-9_-]{11}$/.test(id)):[];
    const customInterests=parseCustomInterests(parsed.customInterests);
    const availableIds=[...topicIds,...customInterests.map(interest=>interest.id)];
    const previousInterests=Array.isArray(parsed.interests)?parsed.interests.filter(id=>availableIds.includes(id)):topicIds;
    // Older profiles predate the requested interests; preserve every existing topic choice.
    const knownTopics=Array.isArray(parsed.knownTopics)?parsed.knownTopics:['llms','evals','inference','agents','engineering','mathematics'];
    const interests=[...new Set([...previousInterests,...topicIds.filter(id=>!knownTopics.includes(id))])];
    const history=parseWatchHistory(parsed.history);
    const discovered=Array.isArray(parsed.discovered)?parsed.discovered.filter(validVideo):[];
    return {knownTopics:[...topicIds],customInterests,interests:interests.length?interests:[...topicIds],saved:validIds(parsed.saved),hidden:validIds(parsed.hidden),history,discovered};
  }catch{storageAvailable=false;return initialState();}
}
function validVideo(video){return video&&typeof video.id==='string'&&/^[A-Za-z0-9_-]{11}$/.test(video.id)&&typeof video.title==='string'&&video.title.trim().length>0&&typeof video.creator==='string'&&Array.isArray(video.topics)&&video.topics.every(topic=>topicIds.includes(topic))&&video.kind==='discovery'&&channels.some(channel=>channel.id===video.channelId);}
/** @type {LibraryState} */
let state=readState();
/** @type {PreferencesDraft|null} */
let preferencesDraft=null;
const availableInterests=()=>[...state.customInterests.map(interest=>({...interest,short:interest.name})),...topics];
const matchingTopics=video=>videoInterestIds(video,state.customInterests);
const expandedClassifications=new Set();
let view='home',topic='all',pathId=null,query='',sort='recommended',uploads=[],uploadResult=null,uploadLoading=false,currentVideo=null;
let activeSession=null,watchRequest=0;
let historySync=null,accountClient=null,accountUser=null;
const selectedById=new Map(videos.map(video=>[video.id,video]));
const allVideos=()=>[...videos,...state.discovered.filter(video=>!selectedById.has(video.id))];
const findVideo=id=>allVideos().find(video=>video.id===id)||uploads.find(video=>video.id===id);
let toastTimer;
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),3200);}
function persistLocal(){
  try{
    const localState=historySync?{...state,history:historySync.guestHistory(),discovered:historySync.guestVideos().filter(validVideo)}:state;
    localStorage.setItem('focus-tube-v1',JSON.stringify(localState));return true;
  }catch{storageAvailable=false;toast('Browser storage is unavailable. Changes last for this session.');return false;}
}
function persist(){
  try{historySync?.record(state.history,allVideos());return persistLocal();}
  catch{storageAvailable=false;toast('Progress could not be saved on this device. Keep the app open and try again.');return false;}
}
function remember(video){if(video.kind==='discovery'&&!state.discovered.some(item=>item.id===video.id))state.discovered.push(video);}
function toggleSave(id){const video=findVideo(id);if(!video)return;remember(video);const saved=state.saved.includes(id);state.saved=saved?state.saved.filter(item=>item!==id):[...state.saved,id];persist();render();updateWatchSave();toast(saved?'Removed from watch later':storageAvailable?'Added to watch later':'Added for this session');}
function hideVideo(id){state.hidden.push(id);persist();render();toast('Video hidden. Restore hidden videos in your interests.');}
function topicName(id){return availableInterests().find(item=>item.id===id)?.name??id;}
function classifications(video,compact=true){
  const ids=matchingTopics(video);
  const expanded=expandedClassifications.has(video.id);
  const visible=compact&&!expanded?ids.slice(0,2):ids;
  const interests=new Map(availableInterests().map(interest=>[interest.id,interest]));
  const labels=visible.map(id=>{const interest=interests.get(id);return `<span class="video-topic" title="${esc(interest.name)}">${esc(interest.short)}</span>`;}).join('');
  const toggle=compact&&ids.length>2?`<button class="classification-toggle" data-classifications-toggle="${video.id}" aria-expanded="${expanded}" aria-label="${expanded?'Show fewer':'Show all'} classifications for ${esc(video.title)}">${expanded?'Less':`+${ids.length-2}`}</button>`:'';
  return `<div class="video-classifications${expanded||!compact?' expanded':''}" role="group" aria-label="${video.kind==='discovery'?'Suggested topics':'Topics'}">${labels}${toggle}</div>`;
}
function card(video){
  const saved=state.saved.includes(video.id);const entry=state.history[video.id];const watched=entry?.watched;const position=resumePositionSeconds(entry);
  return `<article class="video-card"><button class="thumbnail-button" data-watch="${video.id}" aria-label="Watch ${esc(video.title)}"><img src="https://i.ytimg.com/vi/${video.id}/hqdefault.jpg" loading="lazy" alt="${esc(video.title)}">${durationBadge(video.id)}${position>=1?`<span class="resume-badge">Resume ${formatDuration(Math.floor(position))}</span>`:watched?'<span class="watched-label">Watched</span>':''}</button><button class="card-title" data-watch="${video.id}">${esc(video.title)}</button><div class="card-details"><p class="creator-row">${esc(video.creator)}${video.published?` · ${new Date(video.published).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}`:''}</p><div class="card-actions"><button class="icon-button ${saved?'saved':''}" data-save="${video.id}" aria-label="${saved?'Remove from':'Add to'} watch later: ${esc(video.title)}" aria-pressed="${saved}" title="${saved?'Remove from watch later':'Watch later'}">${icon(saved?'check':'bookmark')}</button><button class="icon-button" data-hide="${video.id}" aria-label="Hide ${esc(video.title)}" title="Hide video">${icon('hide')}</button></div></div>${view==='history'?`<p class="history-date">${entry.playback?`${entry.playback.reason==='ended'?'Finished':'Last watched'} ${new Date(entry.playback.recordedAt).toLocaleString()}`:`Opened ${new Date(entry.openedAt).toLocaleString()}`}</p>`:''}${classifications(video)}</article>`;
}
function filteredVideos(){
  let source=view==='discover'?uploads:allVideos();
  if(view==='saved')source=source.filter(video=>state.saved.includes(video.id));
  if(view==='history')source=source.filter(video=>state.history[video.id]);
  if(view==='paths'){
    const path=paths.find(item=>item.id===pathId);source=path?path.ids.map(findVideo).filter(Boolean):[];
  }
  if(view!=='history'&&!query.trim())source=source.filter(video=>!state.history[video.id]?.watched);
  source=source.filter(video=>{const ids=matchingTopics(video);return (view==='history'||(!state.hidden.includes(video.id)&&ids.some(id=>state.interests.includes(id))))&&(topic==='all'||ids.includes(topic));});
  if(query){const terms=query.toLowerCase().split(/\s+/).filter(Boolean);source=source.filter(video=>terms.every(term=>`${video.title} ${video.creator} ${video.why} ${matchingTopics(video).map(topicName).join(' ')}`.toLowerCase().includes(term)));}
  if(sort==='title')source.sort((a,b)=>a.title.localeCompare(b.title));
  else if(sort==='creator')source.sort((a,b)=>a.creator.localeCompare(b.creator));
  else if(sort==='newest'||view==='discover')source.sort((a,b)=>Date.parse(b.published)-Date.parse(a.published));
  else if(view==='history')source.sort((a,b)=>historyActivityMilliseconds(state.history[b.id])-historyActivityMilliseconds(state.history[a.id]));
  return source;
}
const viewTitles={home:'Videos',discover:'New uploads',saved:'Watch later',history:'History',paths:'Learning paths'};
function render(){
  $('#results-title').textContent=query?`Results for “${query}”`:topic!=='all'?topicName(topic):viewTitles[view];
  document.querySelectorAll('[data-view]').forEach(button=>{button.classList.toggle('active',button.dataset.view===view);button.setAttribute('aria-current',button.dataset.view===view?'page':'false');});
  $('#topic-chips').innerHTML=[{id:'all',short:'All topics'},...availableInterests().filter(item=>state.interests.includes(item.id))].map(item=>`<button class="chip ${topic===item.id?'active':''}" aria-pressed="${topic===item.id}" data-topic="${esc(item.id)}">${esc(item.short)}</button>`).join('');
  $('#saved-count').textContent=state.saved.length;
  $('#saved-count').hidden=state.saved.length===0;
  $('#path-section').hidden=view!=='paths';
  if(view==='paths'){
    $('#path-select').innerHTML=paths.map(path=>`<option value="${path.id}">${esc(path.title)}</option>`).join('');
    $('#path-select').value=pathId;
    const selected=paths.find(path=>path.id===pathId);
    $('#path-description').textContent=`${selected.description} ${selected.ids.filter(id=>state.history[id]?.watched).length} of ${selected.ids.length} watched.`;
  }
  $('#discovery-controls').hidden=view!=='discover';
  $('#refresh').disabled=uploadLoading;
  $('#status').textContent='';
  if(view==='discover'){
    if(uploadLoading)$('#status').textContent='Loading uploads…';
    else if(uploadResult){
      $('#status').textContent=uploadResult.channelsChecked?`Channel data checked ${new Date(uploadResult.fetchedAt).toLocaleString()}. Scheduled updates run every six hours.`:'Channel feeds are unavailable. Try again later.';
      if(uploadResult.failures?.length)$('#status').textContent+=` Unavailable channels: ${uploadResult.failures.map(item=>item.channel).join(', ')}.`;
    }
  }
  const source=filteredVideos();$('#video-grid').innerHTML=source.map(card).join('');observeDurations();
  $('#result-count').textContent=`${source.length} ${source.length===1?'video':'videos'}`;
  $('#empty-state').hidden=source.length>0||uploadLoading;
  $('#empty-message').textContent=view==='saved'?'Save a video with its bookmark button.':view==='history'?'Videos appear here after you open them.':view==='discover'?'No recent uploads match your filters.':'Try another topic, clear your search, or change your interests.';
  const newest=$('#sort option[value="newest"]');
  if(view==='discover'&&!newest)$('#sort').insertAdjacentHTML('beforeend','<option value="newest">Newest uploads</option>');
  if(view!=='discover'&&newest)newest.remove();
  $('#sort option[value="recommended"]').textContent=view==='paths'?'Path order':view==='history'?'Last watched':'Recommended';
  $('#sort').value=sort;
}
function navigate(nextView){view=nextView;topic='all';query='';$('#search').value='';sort=view==='discover'?'newest':'recommended';if(view==='paths'&&!pathId)pathId=paths[0].id;render();if(view==='discover'&&!uploadResult&&!uploadLoading)loadUploads();}
async function loadUploads(){
  if(uploadLoading)return;uploadLoading=true;render();
  try{
    const response=await fetch(new URL('./data/uploads.json',import.meta.url),{cache:'no-cache'});
    const result=await response.json();
    if(!Array.isArray(result.videos)||!Array.isArray(result.failures)||!Number.isFinite(Date.parse(result.fetchedAt)))throw new Error('Invalid feed response');
    uploadResult=result;uploads=result.videos.filter(validVideo);
    if(!response.ok&&result.channelsChecked)throw new Error('Feed request failed');
  }catch{
    uploadResult={channelsChecked:0,failures:[],fetchedAt:new Date().toISOString()};uploads=[];
    toast('Could not load new uploads. The selected library is available.');
  }finally{uploadLoading=false;render();}
}
function updateWatchSave(){if(!currentVideo)return;const saved=state.saved.includes(currentVideo.id);$('#watch-save').innerHTML=icon(saved?'check':'bookmark')+(saved?'Saved':'Watch later');$('#watch-save').setAttribute('aria-pressed',saved);$('#mark-watched').textContent=state.history[currentVideo.id]?.watched?'Mark as unwatched':'Mark as watched';}
async function watch(id){
  const video=findVideo(id);if(!video)return;
  const request=++watchRequest;activeSession?.dispose();activeSession=null;
  await historySync?.flush();if(request!==watchRequest)return;
  currentVideo=video;remember(video);
  state.history[id]=openHistoryEntry(state.history[id],new Date().toISOString());persist();
  const startSeconds=resumePositionSeconds(state.history[id]);
  const iframe=document.createElement('iframe');iframe.title=video.title;iframe.src=`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}&start=${Math.floor(startSeconds)}`;iframe.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';iframe.allowFullscreen=true;iframe.referrerPolicy='strict-origin-when-cross-origin';$('#player').replaceChildren(iframe);
  $('#watch-title').textContent=video.title;$('#watch-creator').textContent=video.creator;$('#watch-classifications').innerHTML=classifications(video,false);$('#watch-why').textContent=video.why;$('#youtube-link').href=`https://www.youtube.com/watch?v=${id}&t=${Math.floor(startSeconds)}s`;
  $('#watch-progress').textContent=startSeconds>=1?`Resuming at ${formatDuration(Math.floor(startSeconds))}…`:'Loading playback tracking…';
  activeSession=createPlayerSession(iframe,{startSeconds,onSample:(sample,reason)=>{
    state.history[id]=recordPlayback(state.history[id],sample,reason,new Date().toISOString());
    const saved=persist();
    $('#watch-progress').textContent=saved?reason==='ended'?'Finished. Saved in History.':`Saved at ${formatDuration(Math.floor(sample.positionSeconds))} in this browser.`:'Progress is available for this session only.';
    $('#youtube-link').href=`https://www.youtube.com/watch?v=${id}&t=${Math.floor(sample.positionSeconds)}s`;
    if(reason==='paused'||reason==='ended'){updateWatchSave();render();}
  },onStatus:status=>{
    $('#watch-progress').textContent=status==='unavailable'?'Automatic progress tracking is unavailable.':startSeconds>=1?`Resume from ${formatDuration(Math.floor(startSeconds))}. Progress saves automatically.`:'Progress saves automatically while you watch.';
  }});
  $('#discussion-link').hidden=!video.discussionId;
  if(video.discussionId)$('#discussion-link').href=`https://news.ycombinator.com/item?id=${encodeURIComponent(video.discussionId)}`;
  $('#related-videos').innerHTML=videos.filter(item=>item.id!==id&&matchingTopics(item).some(topic=>matchingTopics(video).includes(topic)&&state.interests.includes(topic))&&!state.hidden.includes(item.id)&&!state.history[item.id]?.watched).slice(0,3).map(item=>`<button class="related-button" data-watch="${item.id}"><span class="related-thumbnail"><img src="https://i.ytimg.com/vi/${item.id}/hqdefault.jpg" alt="">${durationBadge(item.id)}</span><span class="related-title">${esc(item.title)}</span></button>`).join('');
  updateWatchSave();render();if(!$('#watch-dialog').open)$('#watch-dialog').showModal();
}
function renderInterestOptions(){
  const query=$('#interest-search').value.trim().toLowerCase();
  const interests=[...preferencesDraft.customInterests.map(interest=>({...interest,custom:true})),...topics];
  const visible=interests.filter(interest=>`${interest.name} ${interest.terms?.join(' ')??''}`.toLowerCase().includes(query));
  $('#interest-options').innerHTML=visible.map(interest=>`<div class="interest-row"><label class="interest-option"><input type="checkbox" value="${esc(interest.id)}" ${preferencesDraft.interests.includes(interest.id)?'checked':''}>${esc(interest.name)}</label>${interest.custom?`<button class="icon-button" data-remove-interest="${esc(interest.id)}" aria-label="Remove interest ${esc(interest.name)}" title="Remove interest">${icon('close')}</button>`:''}</div>`).join('')||'<p class="small-note">No interests found. Add one below.</p>';
  $('#interest-selected').textContent=`${preferencesDraft.interests.length} selected`;
  $('#restore-hidden').hidden=!state.hidden.length;
  $('#restore-hidden').textContent=`Restore ${state.hidden.length} hidden videos`;
}
function openPreferences(){
  preferencesDraft={interests:[...state.interests],customInterests:state.customInterests.map(interest=>({...interest,terms:[...interest.terms]}))};
  $('#interest-search').value='';$('#custom-interest-form').reset();$('#custom-interest-error').textContent='';$('#custom-interest-section').open=false;
  renderInterestOptions();$('#preferences-dialog').showModal();
}
$('#interest-search').addEventListener('input',renderInterestOptions);
$('#interest-options').addEventListener('change',event=>{
  if(!event.target.matches('input[type="checkbox"]'))return;
  const id=event.target.value;
  preferencesDraft.interests=event.target.checked?[...new Set([...preferencesDraft.interests,id])]:preferencesDraft.interests.filter(item=>item!==id);
  $('#interest-selected').textContent=`${preferencesDraft.interests.length} selected`;
});
$('#custom-interest-form').addEventListener('submit',event=>{
  event.preventDefault();
  const result=createCustomInterest($('#custom-interest-name').value,$('#custom-interest-keywords').value,[...topics,...preferencesDraft.customInterests]);
  if(!result.ok){$('#custom-interest-error').textContent=result.error;return;}
  preferencesDraft.customInterests.push(result.interest);preferencesDraft.interests.push(result.interest.id);
  $('#custom-interest-form').reset();$('#custom-interest-error').textContent='';$('#interest-search').value='';renderInterestOptions();toast('Added to your selection. Save interests to apply.');
});
$('#preferences-dialog').addEventListener('close',()=>{preferencesDraft=null;});
document.addEventListener('click',event=>{
  const classificationToggle=event.target.closest('[data-classifications-toggle]');
  if(classificationToggle){const id=classificationToggle.dataset.classificationsToggle;const card=classificationToggle.closest('.video-card');if(expandedClassifications.has(id))expandedClassifications.delete(id);else expandedClassifications.add(id);classificationToggle.closest('.video-classifications').outerHTML=classifications(findVideo(id));card.querySelector('[data-classifications-toggle]').focus();return;}
  const watchButton=event.target.closest('[data-watch]');if(watchButton){watch(watchButton.dataset.watch);return;}
  const saveButton=event.target.closest('[data-save]');if(saveButton){toggleSave(saveButton.dataset.save);return;}
  const hideButton=event.target.closest('[data-hide]');if(hideButton){hideVideo(hideButton.dataset.hide);return;}
  const viewButton=event.target.closest('[data-view]');if(viewButton){navigate(viewButton.dataset.view);return;}
  const topicButton=event.target.closest('[data-topic]');if(topicButton){topic=topicButton.dataset.topic;if(view==='paths'){view='home';sort='recommended';}render();return;}
  if(event.target.closest('.close-dialog'))event.target.closest('dialog').close();
  const removeInterest=event.target.closest('[data-remove-interest]');
  if(removeInterest){preferencesDraft.customInterests=preferencesDraft.customInterests.filter(interest=>interest.id!==removeInterest.dataset.removeInterest);preferencesDraft.interests=preferencesDraft.interests.filter(id=>id!==removeInterest.dataset.removeInterest);renderInterestOptions();}
  if(event.target.closest('#restore-hidden')){state.hidden=[];persist();renderInterestOptions();render();toast('Hidden videos restored');}
});
$('#watch-dialog').addEventListener('close',()=>{watchRequest++;activeSession?.dispose();activeSession=null;$('#player').replaceChildren();currentVideo=null;render();});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')activeSession?.checkpoint();historySync?.flush();});
window.addEventListener('online',()=>historySync?.flush());
window.addEventListener('focus',()=>historySync?.flush());
window.addEventListener('pagehide',()=>{activeSession?.checkpoint('stopped');historySync?.flush();});
document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();}}));
$('#search-form').addEventListener('submit',event=>event.preventDefault());
$('#search').addEventListener('input',event=>{query=event.target.value;render();});
$('#search').addEventListener('keydown',event=>{if(event.key==='Escape'){$('#search').value='';query='';$('#search').blur();render();}});
document.addEventListener('keydown',event=>{if(event.key==='/'&&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName)&&!document.querySelector('dialog[open]')){event.preventDefault();$('#search').focus();}});
$('#sort').addEventListener('change',event=>{sort=event.target.value;render();});
$('#path-select').addEventListener('change',event=>{pathId=event.target.value;render();});
$('#refresh').addEventListener('click',loadUploads);
$('#watch-save').addEventListener('click',()=>toggleSave(currentVideo.id));
$('#mark-watched').addEventListener('click',()=>{state.history[currentVideo.id]=setWatched(state.history[currentVideo.id],!state.history[currentVideo.id].watched,new Date().toISOString());persist();updateWatchSave();render();});
$('#preferences-button').addEventListener('click',openPreferences);
$('#save-preferences').addEventListener('click',()=>{
  const selected=preferencesDraft.interests;
  if(!selected.length){toast('Select at least one topic.');return;}
  state.customInterests=preferencesDraft.customInterests;state.knownTopics=[...topicIds];state.interests=selected;if(!selected.includes(topic))topic='all';persist();$('#preferences-dialog').close();render();toast('Interests updated');
});
function openSelection(){ $('#source-list').innerHTML=channels.map(channel=>`<a class="source-link" href="https://www.youtube.com/channel/${channel.id}" target="_blank" rel="noopener">${esc(channel.name)}</a>`).join('');$('#selection-dialog').showModal();}
$('#selection-button').addEventListener('click',openSelection);
$('#reset-filters').addEventListener('click',()=>{query='';topic='all';$('#search').value='';render();});
function syncError(error){$('#sync-message').textContent='Sync is unavailable. Your local history is preserved.';console.error('History sync:',error.message);}
function updateAccountControls(){
  $('#account-identity').textContent=accountUser?`Signed in as ${accountUser.user_metadata?.user_name??accountUser.email??'your GitHub account'}`:'';
  $('#sign-in').hidden=!!accountUser;$('#sign-in').disabled=!accountClient;
  $('#sign-out').hidden=!accountUser;
}
accountClient=createAccountClient(async user=>{
  if(user?.id!==accountUser?.id){
    watchRequest++;activeSession?.dispose();activeSession=null;
    if($('#watch-dialog').open)$('#watch-dialog').close();
    accountUser=user;updateAccountControls();
  }
  await historySync?.activate(user?.id??null);
},syncError);
if(accountClient){
  historySync=createHistorySync({storage:{getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)},initialHistory:state.history,initialVideos:allVideos(),remote:accountClient.remote,
    onChange:snapshot=>{state.history=snapshot.history;state.discovered=[...new Map(snapshot.videos.filter(validVideo).map(video=>[video.id,video])).values()];persistLocal();render();updateWatchSave();},
    onStatus:status=>{$('#sync-message').textContent=status.message;$('#account-button').title=status.message;}
  });
  setInterval(()=>historySync.flush(),30000);
}else $('#sync-message').textContent='Sign-in is not available yet. Your history stays on this device.';
updateAccountControls();
$('#account-button').addEventListener('click',()=>{$('#account-dialog').showModal();historySync?.flush();});
$('#sign-in').addEventListener('click',async()=>{
  $('#sign-in').disabled=true;
  try{await accountClient.signIn();}catch(error){$('#sign-in').disabled=false;$('#sync-message').textContent='GitHub sign-in failed. Please try again.';console.error('GitHub sign-in:',error.message);}
});
$('#sign-out').addEventListener('click',async()=>{
  activeSession?.checkpoint('stopped');await historySync?.flush();
  try{await accountClient.signOut();}catch(error){syncError(error);}
});
icons();render();if(!storageAvailable)toast('Browser storage is unavailable. Changes last for this session.');
