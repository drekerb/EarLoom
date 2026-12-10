// 自建平台解析（不依赖 musicdl worker、不依赖第三方音源脚本）
// 仅收录已在真实网络实测通过的路径；未通过的平台返回明确错误，不静默降级。
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const QUALITY_ALIASES={standard:'128k','128k':'128k',high:'320k','320k':'320k',lossless:'flac',flac:'flac',flac24bit:'flac24bit'};

async function get(url,headers={},timeout=8000){
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),timeout);
 try{const r=await fetch(url,{headers:{'User-Agent':UA,...headers},signal:controller.signal,redirect:'manual'});return r;}finally{clearTimeout(timer);}
}
const text=async r=>(await r.text()).replace(/^\uFEFF/,'');

// 酷我：mobi.s convert_url2（实测返回真实 url 与 bitrate；匿名只给 128k mp3/aac）
async function resolveKuwo(track){
 const rid=String(track.rid||'').replace(/^MUSIC_/,'');
 if(!/^\d+$/.test(rid))throw Object.assign(new Error('酷我歌曲标识无效，请重新搜索'),{status:422});
 const r=await get('https://mobi.kuwo.cn/mobi.s?'+new URLSearchParams({f:'web',type:'convert_url2',br:'128k',sig:'0',format:'mp3',rid}),{Referer:'https://www.kuwo.cn/'});
 const body=await text(r);
 const format=/format=(\w+)/.exec(body)?.[1]||'';
 const bitrate=Number(/bitrate=(\d+)/.exec(body)?.[1]||0);
 const url=/url=(\S+)/.exec(body)?.[1]||'';
 if(!url)throw Object.assign(new Error('酷我没有返回这首歌的音频地址（平台可能只给试听）'),{status:422,kind:'empty'});
 if(bitrate&&bitrate<128)throw Object.assign(new Error('酷我仅返回 '+bitrate+'k 试听片段，未按整曲保存'),{status:422,kind:'preview'});
 return {url,headers:{Referer:'https://www.kuwo.cn/'},format:format||'mp3',bitrate:bitrate||null,quality:'128k',platform:'kw',native:true};
}

// 网易云：官方 enhance 接口（实测 200 且返回 cdn 直链；未登录时为 mp3 档）
async function resolveNetease(track,{level}={}){
 const id=String(track.rid||'');
 if(!/^\d+$/.test(id))throw Object.assign(new Error('网易云歌曲标识无效，请重新搜索'),{status:422});
 const br=level==='320k'?'320000':'128000';
 const r=await get('https://interface3.music.163.com/api/song/enhance/player/url?'+new URLSearchParams({ids:'['+id+']',br}),{Referer:'https://music.163.com/'});
 const j=JSON.parse(await text(r));
 const row=j.data?.[0];
 if(!row?.url)throw Object.assign(new Error('网易云没有返回这首歌的音频地址（可能需要登录或仅会员可播）'),{status:422,kind:'empty'});
 const format=/\.(flac|m4a|mp3)(\?|$)/i.exec(row.url)?.[1]?.toLowerCase()||'mp3';
 return {url:row.url,headers:{Referer:'https://music.163.com/'},format,bitrate:row.br?Math.round(row.br/1000):null,quality:format==='flac'?'flac':(row.br>=320000?'320k':'128k'),platform:'wy',native:true};
}

// QQ 音乐：musicu.fcg vkey（匿名实测：免费曲 128k 可取真实直链；320k/无损需登录会员）
async function resolveQQ(track,{level}={}){
 const mid=String(track.rid||'');
 if(!/^[0-9A-Za-z]{8,20}$/.test(mid))throw Object.assign(new Error('QQ 歌曲标识无效，请重新搜索'),{status:422});
 const file=level==='flac'?`F000${mid}.flac`:level==='320k'?`M800${mid}.mp3`:`M500${mid}.mp3`;
 const param={guid:'10000',songmid:[mid],songtype:[0],uin:'0',loginflag:1,platform:'20',filename:[file]};
 const data=JSON.stringify({req:{module:'music.vkey.GetVkey',method:'UrlGetVkey',param}});
 const r=await get('https://u.y.qq.com/cgi-bin/musicu.fcg?format=json&data='+encodeURIComponent(data),{Referer:'https://y.qq.com/'});
 const j=JSON.parse(await text(r));
 const row=j?.req?.data?.midurlinfo?.[0];
 const purl=String(row?.purl||'').replace(/^\/+/,'');
 if(!purl){
   const code=String(row?.result);
   if(code==='104003')throw Object.assign(new Error('QQ 音乐这首歌受版权限制，匿名无法取得地址（需登录 QQ 音乐账号）'),{status:422,kind:'login'});
   if(code==='101404')throw Object.assign(new Error('QQ 音乐该音质需要登录或会员，匿名仅能给 128k'),{status:422,kind:'quality'});
   throw Object.assign(new Error('QQ 音乐没有返回这首歌的音频地址（可能需要登录）'),{status:422,kind:'empty'});
 }
 return {url:'https://dl.stream.qqmusic.qq.com/'+purl,headers:{Referer:'https://y.qq.com/'},format:file.endsWith('.flac')?'flac':'mp3',bitrate:file.startsWith('M800')?320:128,quality:file.endsWith('.flac')?'flac':(file.startsWith('M800')?'320k':'128k'),platform:'tx',native:true};
}

const handlers={kw:resolveKuwo,wy:resolveNetease,tx:resolveQQ};
export const nativePlatforms=Object.keys(handlers);
export function nativeSupports(track){return Boolean(track&&handlers[track.source]);}
export function nativeLevels(source){return source==='wy'?['128k','320k']:source==='tx'?['128k']:[];}
export async function nativeResolve(track,level='standard'){
 const handler=handlers[track?.source];
 if(!handler)throw Object.assign(new Error('该平台暂无自建解析（酷狗/QQ/咪咕需平台签名，暂不可用）；可改用 musicdl 兜底'),{status:422,kind:'unsupported',platform:track?.source});
 const wanted=QUALITY_ALIASES[level]||level;
 const result=await handler(track,{level:wanted});
 if(wanted==='flac'&&result.format!=='flac')throw Object.assign(new Error('所选无损档位实际返回 '+String(result.format).toUpperCase()+'，不会降级保存'),{status:422,kind:'quality'});
 if(wanted==='320k'&&result.format==='mp3'&&Number(result.bitrate||0)<320)throw Object.assign(new Error('所选 320k 实际返回 '+result.bitrate+'k，不会降级保存'),{status:422,kind:'quality'});
 return result;
}
