import {lyricFallbackPhase} from './lyric-progress.mjs';

// Keep each visualizer's lyric renderer and playback clock in charge of sung lines.
export function createImmersiveLyricFallback(host){
 const panel=document.createElement('div');
 panel.className='immersive-lyric-fallback';
 panel.hidden=true;
 const title=document.createElement('strong'),details=document.createElement('p');
 panel.append(title,details);
 host.append(panel);

 let previousPhase,previousTrack,previousDetails;
 return {
  update(state,index,showTitle=true){
   const phase=lyricFallbackPhase(state.lyrics,index);
   const track=state.track;
   panel.hidden=!showTitle||!track||(phase!=='intro'&&phase!=='no-lyrics');
   if(panel.hidden)return;
   const songDetails=phase==='intro'?state.lyricDetails():track.artist;
   if(phase!==previousPhase||track!==previousTrack||songDetails!==previousDetails){
    previousPhase=phase;previousTrack=track;previousDetails=songDetails;
    panel.dataset.phase=phase;
    title.textContent=track.title;
    details.textContent=(Array.isArray(songDetails)?songDetails.join(' · '):songDetails)||'';
   }
  },
  hide(){panel.hidden=true;},
  destroy(){panel.remove();}
 };
}
