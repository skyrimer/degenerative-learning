import { readPlaybackSample } from './history.js';

/** @typedef {{getCurrentTime:()=>number,getDuration:()=>number,getPlayerState:()=>number,seekTo:(seconds:number,allowSeekAhead:boolean)=>void,destroy:()=>void}} YouTubePlayer */
/** @typedef {{phase:'loading-api'|'closed'}|{phase:'loading-player'|'ready'|'awaiting-resume'|'tracking'|'ended'|'failed',player:YouTubePlayer}} SessionState */
let youtubeApiPromise;

export function loadYouTubeAPI(){
  if(window.YT?.Player)return Promise.resolve(window.YT);
  if(!youtubeApiPromise)youtubeApiPromise=new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(new Error('YouTube player API did not load.')),15000);
    window.onYouTubeIframeAPIReady=()=>{clearTimeout(timeout);resolve(window.YT);};
    const script=document.createElement('script');script.src='https://www.youtube.com/iframe_api';
    script.onerror=()=>{clearTimeout(timeout);reject(new Error('YouTube player API is unavailable.'));};
    document.head.append(script);
  });
  return youtubeApiPromise;
}

export function createPlayerSession(iframe,{startSeconds=0,onSample,onStatus,loadApi=loadYouTubeAPI,startTimer=setInterval,stopTimer=clearInterval}){
  /** @type {SessionState} */
  let state={phase:'loading-api'};
  let timer;
  function stopSampling(){if(timer!==undefined){stopTimer(timer);timer=undefined;}}
  function checkpoint(reason='checkpoint'){
    if(state.phase!=='tracking'&&state.phase!=='awaiting-resume')return false;
    const player=state.player;
    if(reason==='checkpoint'&&player.getPlayerState()!==1)return false;
    const sample=readPlaybackSample(player.getCurrentTime(),player.getDuration());
    if(!sample)return false;
    // The initial seek is asynchronous. Do not replace an existing bookmark with its startup zero.
    if(state.phase==='awaiting-resume'&&sample.positionSeconds===0&&reason!=='ended')return false;
    state={phase:'tracking',player};onSample(sample,reason);return true;
  }
  const ready=loadApi().then(YouTube=>{
    if(state.phase==='closed')return;
    const player=new YouTube.Player(iframe,{host:'https://www.youtube-nocookie.com',events:{
      onReady:event=>{
        if(state.phase==='closed')return;
        state={phase:'ready',player:event.target};
        if(startSeconds>0)event.target.seekTo(startSeconds,true);
        onStatus('ready');
      },
      onStateChange:event=>{
        if(state.phase==='closed')return;
        if(event.data===1){
          if(state.phase!=='tracking'&&state.phase!=='awaiting-resume')state={phase:state.phase==='ended'||startSeconds===0?'tracking':'awaiting-resume',player:event.target};
          stopSampling();checkpoint();timer=startTimer(()=>checkpoint(),5000);
        }else if(event.data===2){checkpoint('paused');stopSampling();}
        else if(event.data===3){checkpoint();stopSampling();}
        else if(event.data===0){checkpoint('ended');stopSampling();state={phase:'ended',player:event.target};}
      },
      onError:()=>{
        if(state.phase==='closed')return;
        checkpoint('stopped');stopSampling();state={phase:'failed',player};onStatus('unavailable');
      },
    }});
    state={phase:'loading-player',player};
  }).catch(()=>{
    if(state.phase==='closed')return;
    stopSampling();if('player'in state)state.player.destroy();state={phase:'closed'};onStatus('unavailable');
  });
  return {
    ready,
    checkpoint,
    dispose(){
      if(state.phase==='closed')return;
      checkpoint('stopped');stopSampling();const player='player'in state?state.player:null;state={phase:'closed'};player?.destroy();
    },
  };
}
