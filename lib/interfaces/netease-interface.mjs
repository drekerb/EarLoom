// 网易云下载接口（独立平台型音源，不复用 lib/online-music.mjs 里 wy 分支、不复用 wy-engine）。
//
// 上游鉴权事实（已逐行核实）：
//  - 详情：GET http://music.163.com/api/song/detail/?ids=[<id>]（明文 api，返回 song 的 name/ar/al/dt）
//  - 取地址：POST http://music.163.com/weapi/song/enhance/player/url?csrf_token=（weapi 加密）
//  - 加密：双层 AES-128-CBC，首层密钥 nonce，第二层随机 16 位 sec_key，IV='0102030405060708'，
//    PKCS#7 手工填充，base64；再用 RSA（明文逆序，pub_key='010001'，固定 modulus，hex zfill 256）生成 encSecKey；
//    表单只有 params / encSecKey。
//  - 匿名即可，csrf_token 为空串；返回 data[0].url 为 null 即不可下载（版权/付费/无版权）。
//
// 加密实现改写自 codezjx/netease-cloud-music-dl（MIT License, Copyright (c) 2017 codezjx），
// 原文见 work/upstream-verify/netease/；此处仅将 Python 移植为 ESM，未复制其下载/落盘链路。
import {createCipheriv,randomBytes} from 'node:crypto';

const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const ORIGIN='http://music.163.com';
const NONCE='0CoJUm6Qyw8W8jud';
const IV='0102030405060708';
const PUB_KEY='010001';
// 固定 RSA modulus（上游常量，逐字保留）。
const MODULUS='00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7';

const RANDOM_ALPHABET='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
function randomToken(length){
  const bytes=randomBytes(length);
  let out='';
  for(let i=0;i<length;i++)out+=RANDOM_ALPHABET[bytes[i]%RANDOM_ALPHABET.length];
  return out;
}

function aesEncrypt(text,key){
  const data=Buffer.from(text,'utf8');
  const pad=16-(data.length%16);
  const padded=Buffer.concat([data,Buffer.alloc(pad,pad)]);
  const cipher=createCipheriv('aes-128-cbc',Buffer.from(key,'utf8'),Buffer.from(IV,'utf8'));
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(padded),cipher.final()]).toString('base64');
}

// RSA：明文逆序后按 hex 大数做 m^e mod n，输出 zfill 256 的十六进制（与上游 Python 一致）。
function rsaEncrypt(secKey){
  const reversed=Buffer.from(secKey,'utf8').reverse();
  const m=BigInt('0x'+reversed.toString('hex'));
  const e=BigInt('0x'+PUB_KEY);
  const n=BigInt('0x'+MODULUS);
  const enc=m**e%n;
  return enc.toString(16).padStart(256,'0');
}

// 供测试断言：返回 weapi 表单字段 {params, encSecKey}。
export function buildWeapiForm(params){
  const secKey=randomBytes(8).toString('hex'); // 16 位随机十六进制字符
  const layerOne=aesEncrypt(JSON.stringify(params),NONCE);
  const encParams=aesEncrypt(layerOne,secKey);
  return {params:encParams,encSecKey:rsaEncrypt(secKey)};
}

function anonymousCookie(){
  return 'appver=2.0.2; _ntes_nuid='+randomToken(32)+'; NMTID='+randomToken(32);
}

function authHeaders(cookie){
  return {Referer:ORIGIN+'/', 'User-Agent':UA, Cookie:cookie||anonymousCookie()};
}

// 公开 web 搜索（上游没有关键词接口，用平台公开搜索补齐）；rid 为网易云歌曲 id。
export async function searchSongs(query,{page=1,cookie='',json}={}){
  const offset=(Math.max(1,Number(page)||1)-1)*20;
  const j=await json(ORIGIN+'/api/search/get/web?'+new URLSearchParams({s:String(query||'').trim().slice(0,80),type:'1',limit:'20',offset:String(offset)}),{headers:authHeaders(cookie)});
  return (j?.result?.songs||[]).map(t=>({
    rid:String(t.id),
    title:String(t.name||''),
    artist:(t.artists||[]).map(a=>a.name).filter(Boolean).join(' / '),
    album:String(t.album?.name||''),
    image:String(t.album?.picUrl||''),
    duration:Number(t.duration||0)/1000,
  })).filter(t=>t.rid);
}

// 详情：明文 api，补齐 name/ar/al/dt。
export async function songDetail(rid,{cookie='',json}={}){
  const j=await json(ORIGIN+'/api/song/detail/?ids='+encodeURIComponent('['+rid+']'),{headers:authHeaders(cookie)});
  const song=j?.songs?.[0];
  if(!song||String(song.id)!==String(rid))return null;
  return {
    rid:String(song.id),
    title:String(song.name||''),
    artist:(song.ar||song.artists||[]).map(a=>a.name).filter(Boolean).join(' / '),
    album:String(song.al?.name||song.album?.name||''),
    image:String(song.al?.picUrl||song.album?.picUrl||''),
    duration:Number(song.dt||song.duration||0)/1000,
  };
}

// 取真实直链；返回 null 表示上游未下发可用地址（版权/付费/无版权，匿名不可得）。
export async function resolveSongUrl(rid,{cookie='',level='standard',json}={}){
  const br=level==='320k'||level==='exhigh'?320000:128000;
  const form=buildWeapiForm({ids:[String(rid)],br,csrf_token:''});
  const body=new URLSearchParams({params:form.params,encSecKey:form.encSecKey}).toString();
  const j=await json(ORIGIN+'/weapi/song/enhance/player/url?csrf_token=',{
    method:'POST',
    headers:{'Content-Type':'application/x-www-form-urlencoded',...authHeaders(cookie)},
    body,
  });
  const row=j?.data?.[0];
  if(!row?.url){
    const reason=String(j?.message||j?.msg||'');
    return {unavailable:true,reason:reason||'网易云返回 url=null：该曲版权/付费/无版权，匿名未下发可用地址'};
  }
  const format=/flac/i.test(String(row.type||''))?'flac':/m4a|mp4|aac/i.test(String(row.type||''))?'m4a':'mp3';
  const actualBr=Number(row.br||0);
  return {
    url:String(row.url),
    format,
    bitrate:Math.round(actualBr/1000),
    size:Number(row.size)||0,
    quality:format==='flac'?'flac':actualBr>=320000?'320k':'128k',
    catalogDuration:Number(row.time)||0,
    raw:row,
  };
}

// 歌词：/api/song/lyric，优先 yrc 逐字，其次 lrc；拿不到返回空串。
export async function songLyrics(rid,{cookie='',json}={}){
  const j=await json(ORIGIN+'/api/song/lyric?'+new URLSearchParams({id:String(rid),lv:'-1',kv:'-1',tv:'-1',yv:'-1'}),{headers:authHeaders(cookie)});
  const yrc=String(j?.yrc?.lyric||''),lrc=String(j?.lrc?.lyric||'');
  const valid=text=>typeof text==='string'&&/\[\d{1,3}:\d{2}/.test(text);
  return valid(yrc)?yrc:valid(lrc)?lrc:'';
}
