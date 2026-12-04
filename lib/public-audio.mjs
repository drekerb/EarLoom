// Share-page JSON extraction adapted from guowenye/qishui-api (MIT; see vendor license).
export function extractQishuiRouterData(html){
 const marker=html.indexOf('_ROUTER_DATA'),start=html.indexOf('{',marker);if(marker<0||start<0)throw Error('汽水暂未提供播放器内音频');let depth=0,quoted=false,escaped=false,end=-1;
 for(let i=start;i<html.length;i++){const c=html[i];if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;}else if(c==='"')quoted=true;else if(c==='{')depth++;else if(c==='}'&&--depth===0){end=i+1;break;}}
 if(end<0)throw Error('汽水分享页数据不完整');return JSON.parse(html.slice(start,end));
}
export function parseQishuiAudio(html,expectedId){
 const d=extractQishuiRouterData(html);const a=Object.values(d.loaderData||{}).find(v=>v?.audioWithLyricsOption)?.audioWithLyricsOption;
 if(!a||String(a.track_id||a.trackInfo?.id)!==String(expectedId))throw Error('汽水歌曲身份校验失败');if(a.encrypt)throw Error('汽水返回了受保护音频，当前无法在播放器内播放');if(a.hasCopyright===false||!a.url)throw Error('汽水未提供此歌曲可播放的公开音频');
 const u=new URL(a.url);if(u.protocol!=='https:'||u.username||u.password||!(u.hostname==='douyinvod.com'||u.hostname.endsWith('.douyinvod.com')))throw Error('汽水音频地址不受支持');
 const full=Number(a.duration)||Number(a.trackInfo?.duration||0)/1000,available=Number(a.offsetDuration)||Math.max(0,Number(a.previewEnd)-Number(a.previewStart))||full;
 return {url:u.href,headers:{Referer:'https://music.douyin.com/'},format:'m4a',duration:0,availableDuration:available,isPreview:available>0&&full>available+1,notice:available>0&&full>available+1?'平台公开试听片段，约 '+Math.round(available)+' 秒':'平台公开音频，实际时长以播放结果为准'};
}

export function parseQishuiLyrics(html,expectedId){
 const d=extractQishuiRouterData(html),a=Object.values(d.loaderData||{}).find(v=>v?.audioWithLyricsOption)?.audioWithLyricsOption;
 if(!a||String(a.track_id||a.trackInfo?.id)!==String(expectedId))throw Error('汽水歌词身份校验失败');
 const stamp=ms=>{const n=Math.max(0,Math.round(ms));return String(Math.floor(n/60000)).padStart(2,'0')+':'+String(Math.floor(n%60000/1000)).padStart(2,'0')+'.'+String(n%1000).padStart(3,'0');};
 const clean=s=>String(s||'').replace(/[\r\n\[\]<>]/g,'').slice(0,3000),lines=[];
 for(const sentence of (a.lyrics?.sentences||[]).slice(0,3000)){const start=Number(sentence.startMs);if(!Number.isFinite(start)||start<0)continue;const words=(sentence.words||[]).filter(w=>w&&typeof w==='object'),text=clean(sentence.text||words.map(w=>w.text||'').join(''));if(!text)continue;const timed=words.length>1&&words.every(w=>Number.isFinite(Number(w.startMs))&&Number(w.startMs)>=start);lines.push('['+stamp(start)+']'+(timed?words.map(w=>'<'+stamp(Number(w.startMs))+'>'+clean(w.text)).join(''):text));}
 return {lyrics:lines.join('\n').slice(0,150000),lyricOffset:Math.max(0,Number(a.previewStart)||0)};
}
