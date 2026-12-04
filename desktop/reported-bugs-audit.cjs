// Opt-in diagnostic: exercises real pointer hit-testing, not just API calls.
module.exports=async function audit(win){
 const c=win.webContents,delay=ms=>new Promise(r=>setTimeout(r,ms));
 const js=source=>c.executeJavaScript(source,true);
 const wait=async source=>{for(let n=0;n<100;n++){if(await js(source))return;await delay(100);}throw Error('UI timeout: '+source);};
 const request=(route,value)=>js(`fetch('/api${route}',${value?JSON.stringify({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)}):'{}'}).then(async r=>({status:r.status,data:await r.json()}))`);
 await request('/auth/guest',{});await new Promise(resolve=>{c.once('did-finish-load',resolve);c.reload();});
 await wait(`Boolean(document.querySelector('[data-view="settings"]'))`);
 const wav=Buffer.alloc(44+320000);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
 const track=await js(`fetch('/api/upload',{method:'POST',headers:{'X-File-Name':'pointer-audit.wav'},body:Uint8Array.from(atob('${wav.toString('base64')}'),x=>x.charCodeAt(0))}).then(r=>r.json())`);
 await request('/player',{action:'load',trackId:track.id,queue:[track.id],volume:0});if((await request('/player')).data.desktopLyrics)await request('/desktop',{action:'desktop-lyrics'});

 await js(`document.querySelector('[data-view="settings"]').click()`);
 await wait(`Boolean(document.querySelector('[data-reset-prefs="windowLyrics"]'))`);
 await js(`window.auditRequests=[];const originalFetch=window.fetch;window.fetch=async(...args)=>{const r=await originalFetch(...args);if(String(args[0]).includes('/api/preferences')||String(args[0]).includes('/api/desktop'))window.auditRequests.push({url:String(args[0]),status:r.status,body:await r.clone().json()});return r;};true`);
 async function click(selector){
  await js(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'center'})`);await delay(350);
  const point=await js(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect(),x=r.x+r.width/2,y=Math.floor(r.bottom-1);return{x:Math.round(x),y:Math.round(y),hit:document.elementFromPoint(x,y)?.outerHTML.slice(0,220)}})()`);
  c.sendInputEvent({type:'mouseMove',x:point.x,y:point.y});await delay(300);point.hoverHit=await js(`document.elementFromPoint(${point.x},${point.y})?.closest(${JSON.stringify(selector)})!==null`);for(const type of ['mouseDown','mouseUp'])c.sendInputEvent({type,x:point.x,y:point.y,button:'left',clickCount:1});await delay(700);return point;
 }
 const result={};
 for(const [section,tab] of [['windowLyrics','window'],['desktopLyrics','desktop']]){
  await js(`document.querySelector('[data-pref-tab="${tab}"]').click()`);
  for(const [key,value] of [['unsung','#00ff00'],['size','39']]){
   await js(`(()=>{const e=document.querySelector('[data-pref="${section}.${key}"]');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await delay(300);
  }
  result[section]={before:await request('/preferences'),click:await click(`[data-reset-prefs="${section}"]`)};
  result[section].after=await request('/preferences');
  result[section].fields=await js(`Object.fromEntries([...document.querySelectorAll('[data-pref^="${section}."]')].map(e=>[e.dataset.pref,e.type==='checkbox'?e.checked:e.value]))`);
 }
 result.desktopClick=await click('[data-toggle-desktop]');result.player=await request('/player');
 const lyric=require('electron').BrowserWindow.getAllWindows().find(w=>w.getTitle()==='Earloom 桌面歌词');result.actualDesktop=lyric?{visible:lyric.isVisible(),topmost:lyric.isAlwaysOnTop(),text:await lyric.webContents.executeJavaScript(`document.querySelector('#current').textContent`)}:null;
 result.requests=await js('window.auditRequests');
 await new Promise(resolve=>{c.once('did-finish-load',resolve);c.reload();});await wait(`Boolean(document.querySelector('[data-view="library"]'))`);
 await js(`document.querySelector('[data-view="library"]').click()`);await wait(`Boolean(document.querySelector('[data-action="play-all"]'))`);
 result.playAll=await click('[data-action="play-all"]');result.playAll.first=await request('/player');
 await click('[data-action="play-all"]');result.playAll.second=await request('/player');

 return result;
};
