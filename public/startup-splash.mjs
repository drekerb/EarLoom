import {startAnimation,startAnimationSound} from '/startup-animation.mjs';

const nativeWindowBridge=typeof window!=='undefined'?(window.minelinkBridge||window.chrome?.webview):null;
let appReady=false,pendingPreferences;
function openPreferences(){
  if(!appReady||!pendingPreferences)return;
  const detail=pendingPreferences;pendingPreferences=null;
  document.dispatchEvent(new CustomEvent('minelink-open-preferences',{detail}));
}
document.addEventListener('minelink-ready',()=>{appReady=true;openPreferences();},{once:true});
if(nativeWindowBridge){
  document.body.classList.add('desktop-shell');
  document.querySelector('.topbar').prepend(document.querySelector('.sidebar > .brand'));
  window.addEventListener('minelink-window-state',()=>{
    const shell=document.documentElement;
    const label=shell.classList.contains('window-fullscreen')?'退出全屏':shell.classList.contains('window-maximized')?'还原窗口':'最大化窗口';
    document.querySelectorAll('[data-window-action=maximize]').forEach(button=>button.setAttribute('aria-label',label));
  });
  document.addEventListener('click',event=>{const button=event.target.closest('[data-window-action]');if(button)nativeWindowBridge.postMessage('window-'+button.dataset.windowAction);});
  document.addEventListener('dblclick',event=>{if(event.target.classList.contains('window-drag-zone'))nativeWindowBridge.postMessage('window-maximize');});
  nativeWindowBridge.addEventListener('message',event=>{
    if(!['open-preferences','open-taskbar-preferences'].includes(event.data?.type))return;
    pendingPreferences=event.data.type;
    document.querySelector('#splash-enter')?.click();
    openPreferences();
  });
  nativeWindowBridge.addEventListener('message',event=>{
    if(event.data?.type!=='close-request')return;
    if(document.querySelector('#close-choice[open]'))return;
    const dialog=document.createElement('dialog');
    dialog.id='close-choice';dialog.className='dialog close-choice';
    dialog.innerHTML='<h2>音乐，要继续吗？</h2><p class="muted">收起后音乐继续播放。完全退出将停止播放并关闭程序。</p>'+
      '<label><input type="checkbox" id="remember-close"> 不再提示，记住本次选择</label>'+
      '<div class="close-actions"><button class="secondary" data-choice="cancel">取消</button><button class="secondary" data-choice="quit">完全退出</button><button class="primary" data-choice="background">后台播放</button></div>';
    document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.addEventListener('click',event=>{
      const action=event.target.closest('[data-choice]')?.dataset.choice;
      if(!action)return;
      const remember=dialog.querySelector('#remember-close').checked;
      dialog.close();
      if(action!=='cancel')void nativeWindowBridge.preference({action:'close',value:action,remember});
    });
    dialog.showModal();
  });
}
function loadPlayer(){
  const view=document.querySelector('#view-content');
  const loading=document.createElement('p');loading.setAttribute('role','status');loading.textContent='正在读取本地曲库…';
  view.replaceChildren(loading);
  void import('/app.js').catch(error=>{
    const notice=document.createElement('p');notice.setAttribute('role','alert');notice.textContent='播放界面暂时未加载，正在重试…';
    const retry=document.createElement('button');retry.className='secondary';retry.textContent='重新加载界面';retry.onclick=()=>location.reload();
    view.replaceChildren(notice,retry);
    nativeWindowBridge?.postMessage({type:'startup-failure',step:'interface-module',reason:String(error.message).slice(0,240)});
    nativeWindowBridge?.postMessage('view-painted');
    const reloadKey='minelink-interface-retry',now=Date.now();
    if(now-Number(sessionStorage.getItem(reloadKey)||0)>30000){sessionStorage.setItem(reloadKey,String(now));setTimeout(()=>location.reload(),1200);}
    else notice.textContent='播放界面暂时未加载，可以在这里重试。';
    console.error(error);
  });
}
const splash=document.querySelector('#startup-splash');
const introResumed=typeof location!=='undefined'&&new URLSearchParams(location.search).get('introResume')==='1';
const resumed=typeof location!=='undefined'&&new URLSearchParams(location.search).get('resume')==='1';
if(!resumed&&typeof window!=='undefined'&&nativeWindowBridge)requestAnimationFrame(()=>requestAnimationFrame(()=>nativeWindowBridge.postMessage('view-painted')));
if(splash&&resumed){
  splash.remove();loadPlayer();
}else if(splash){
  document.body.classList.add('intro-active');if(introResumed)splash.classList.add('splash-restored','splash-reveal');
  const light=matchMedia('(prefers-reduced-motion: reduce)').matches||localStorage.getItem('minelink-effects')==='off'||['low','lowest'].includes(localStorage.getItem('minelink-visual-quality'))||/Android|iPhone|iPad/i.test(navigator.userAgent);
  let windowVisible=!nativeWindowBridge;
  const nativeVisible=()=>{windowVisible=true;begin();};
  window.addEventListener('minelink-window-visible',nativeVisible);
  const manual=localStorage.getItem('minelink-intro-mode')!=='auto';
  if(light)splash.classList.add('splash-still');
  const timers=new Set();let ended=false,started=false,ready=false,minimumDone=false,leaving=false;
  const enter=splash.querySelector('#splash-enter'),sound=new AbortController();
  const later=(fn,ms)=>{const timer=setTimeout(()=>{timers.delete(timer);if(!ended)fn();},ms);timers.add(timer);};
  let stopMotion=()=>{};
  const isChrome=target=>Boolean(target?.closest?.('.window-chrome,[data-window-action],.window-drag-zone'));
  const click=event=>{if((event.button===undefined||event.button===0)&&!isChrome(event.target))leave();};
  const finish=()=>{
    if(ended)return;ended=true;for(const timer of timers)clearTimeout(timer);timers.clear();stopMotion();sound.abort();
    document.removeEventListener('visibilitychange',visibility);window.removeEventListener('minelink-window-visible',nativeVisible);window.removeEventListener('focus',resume);window.removeEventListener('blur',pause);document.removeEventListener('keydown',key);
    splash.remove();document.body.classList.remove('intro-active');document.body.classList.add('main-arriving');setTimeout(()=>document.body.classList.remove('main-arriving'),1100);loadPlayer();
  };
  const leave=()=>{
    if(!ready||ended||leaving)return;leaving=true;
    document.body.classList.add('main-arriving');
    if(nativeWindowBridge)nativeWindowBridge.postMessage('intro-entered');
    if(nativeWindowBridge)fetch('/api/desktop',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'intro-entered'}),keepalive:true}).catch(()=>{});
    splash.classList.add('splash-leaving');later(finish,light?0:620);
  };
  const update=()=>{
    if(ended||!ready)return;
    if(enter){enter.disabled=false;enter.classList.add('intro-enter-ready');}
    if(!manual&&minimumDone)leave();
  };
  const pause=()=>{stopMotion();sound.abort();splash.classList.add('splash-paused');};
  const resume=()=>{splash.classList.remove('splash-paused');begin();};
  const visibility=()=>{if(document.hidden)pause();else resume();};
  const key=event=>{if((event.key==='Enter'||event.code==='Space')&&ready&&!document.querySelector('dialog[open]')){event.preventDefault();leave();}};
  function begin(){
    if(started||ended||!windowVisible)return;started=true;
    if(!light){
      const palette=window.minelinkThemes?.palette(document.documentElement.dataset.theme);
      stopMotion=startAnimation(splash.querySelector('.splash-animation'),palette);
      startAnimationSound(sound.signal);
    }
    later(()=>{splash.classList.add('splash-reveal');},light?0:350);
    later(()=>{ready=true;update();if(pendingPreferences)leave();},light?0:1500);
    later(()=>{minimumDone=true;update();},light?200:5500);
  }
  document.addEventListener('visibilitychange',visibility);window.addEventListener('focus',resume);window.addEventListener('blur',pause);document.addEventListener('keydown',key);splash.addEventListener('click',click);
  enter?.addEventListener('click',leave);
  if(nativeWindowBridge||document.hasFocus())begin();
}

