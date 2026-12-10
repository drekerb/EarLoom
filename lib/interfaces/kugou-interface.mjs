// 酷狗下载接口（独立平台型音源，不复用 lib/online-music.mjs 里 kg 分支、不复用 kg-engine）。
//
// 上游鉴权事实（已逐行核实，上游 C# 副本见 work/upstream-verify/kugou/）：
//  - 搜索：GET http://mobilecdn.kugou.com/api/v3/search/song?format=json&keyword=<kw>&page=<n>&pagesize=100
//  - 取地址：GET http://trackercdn.kugou.com/i/?cmd=4&hash=<sqhash>&key=<MD5(sqhash+"kgcloud") 小写>&pid=1&forceDown=0&vip=1
//  - 只用 sqhash；album_id/mid 不参与；无 Cookie/UA/Referer 硬性要求；status=="1" 才入列。
//  - 返回里 url 可能是数组/对象，要递归取第一个 http/https 音频地址；付费曲返回 error / “需要付费”。
import {createHash} from 'node:crypto';

const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

// key = MD5(sqhash + "kgcloud")，小写十六进制。
export function kugouKey(sqhash){
  return createHash('md5').update(String(sqhash)+'kgcloud').digest('hex');
}

function pickText(item,keys){
  for(const k of keys){const v=item?.[k];if(typeof v==='string'&&v.trim())return v.trim();}
  return '';
}

// 递归取第一个音频地址（url 可能是字符串 / 数组 / 对象；上游实际下发 http/https 都有）。
function firstAudioUrl(value){
  if(value==null)return '';
  if(typeof value==='string')return /^https?:\/\//i.test(value)?value:'';
  if(Array.isArray(value)){
    for(const item of value){const u=firstAudioUrl(item);if(u)return u;}
    return '';
  }
  if(typeof value==='object'){
    for(const k of ['url','backup_url','backupUrl','src','link']){const u=firstAudioUrl(value[k]);if(u)return u;}
  }
  return '';
}

// mobilecdn 公开搜索；rid 统一存 sqhash。
export async function searchSongs(query,{page=1,json}={}){
  const j=await json('http://mobilecdn.kugou.com/api/v3/search/song?'+new URLSearchParams({
    format:'json',keyword:String(query||'').trim().slice(0,80),page:String(Math.max(1,Number(page)||1)),pagesize:'100',
  }),{headers:{'User-Agent':UA}});
  const list=j?.data?.info||j?.data?.lists||[];
  return list.map(t=>({
    rid:String(t.sqhash||t.hash||''),
    title:pickText(t,['songname','song_name','filename','audio_name','name']),
    artist:pickText(t,['singername','author_name','author','singer_name','singer']),
    album:pickText(t,['album_name','album']),
    // 酷狗图片模板里的 {size} 必须替换成具体尺寸，否则下载会 404。
    image:String(t.img||t.image||t.trans_param?.union_cover||t.topic_url||t.cover||t.picture||'').replace(/\{size\}/g,'400'),
    duration:Number(t.duration||t.time_length||0),
  })).filter(t=>t.rid&&t.title);
}

// trackercdn 取直链；不可下载时返回 unavailable + 平台原始原因，不伪造地址。
export async function resolveSongUrl(sqhash,{json}={}){
  const hash=String(sqhash||'');
  if(!hash)return {unavailable:true,reason:'酷狗歌曲标识（sqhash）缺失，无法取地址'};
  const url='http://trackercdn.kugou.com/i/?'+new URLSearchParams({cmd:'4',hash,key:kugouKey(hash),pid:'1',forceDown:'0',vip:'1'});
  const j=await json(url,{headers:{'User-Agent':UA}});
  if(String(j?.status) !== '1'){
    const reason=String(j?.error||j?.error_msg||'酷狗没有下发可用地址（可能需要付费/会员或已下架）');
    return {unavailable:true,reason};
  }
  const audio=firstAudioUrl(j.url)||firstAudioUrl(j.backup_url);
  if(!audio)return {unavailable:true,reason:'酷狗返回里没有可用的音频地址'};
  const extName=String(j.extName||'').toLowerCase();
  const format=/flac|ape/i.test(extName)||/\.flac($|\?)/i.test(audio)?'flac':/m4a|mp4|aac/i.test(extName)?'m4a':'mp3';
  return {
    url:audio,
    format,
    bitrate:Math.round((Number(j.bitRate)||0)/1000),
    size:Number(j.fileSize)||0,
    quality:format==='flac'?'flac':Number(j.bitRate)>=320000?'320k':'128k',
    catalogDuration:Number(j.timeLength)||0,
    raw:j,
  };
}
