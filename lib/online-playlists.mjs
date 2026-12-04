import {createHash} from 'node:crypto';
const clean=s=>String(s||'').replace(/<[^>]*>/g,'').slice(0,1000);
export function coverUrl(value){let url=String(value||'').replaceAll('{size}','240');if(url.startsWith('//'))url='https:'+url;if(url.startsWith('http://'))url='https://'+url.slice(7);return /^https?:\/\//.test(url)?url:'';}
export function sourceIdentity(source,t){
 if(source==='tx')return {platformSongId:t.id||t.songid,albumId:t.album?.mid||t.albummid};
 if(source==='wy')return {albumId:t.album?.id||t.al?.id};
 if(source==='kg')return {
  albumId:t.AlbumID||t.album_id,
  qualityHashes:{'320k':t.HQFileHash||t.hash_320||t['320hash'],flac:t.SQFileHash||t.hash_flac||t.sqhash,flac24bit:t.ResFileHash||t.hash_high},
 };
 return {};
}
export function catalogTrack(source,t){
 const filename=t.filename||t.FileName||'',split=filename.indexOf(' - ');
 const rid=String(source==='kg'?(t.hash||t.FileHash||t.hash_128||''):source==='tx'?(t.mid||t.songmid||''):(t.id||''));
 const title=source==='kg'?(t.SongName||t.songname||t.audio_name||(split>=0?filename.slice(split+3):filename)):t.name||t.title;
 const artist=source==='kg'?(t.SingerName||t.author_name||(t.authors||[]).map(a=>a.author_name).join(' / ')||(split>=0?filename.slice(0,split):'')):(t.artists||t.ar||t.singer||[]).map(a=>a.name).join(' / ');
 if(source==='tx')return {id:'online-'+createHash('sha256').update('tx:'+rid).digest('hex').slice(0,24),rid,source,...sourceIdentity(source,t),online:true,title:clean(title),artist:clean(artist),album:clean(t.album?.name),image:t.album?.mid?'https://y.gtimg.cn/music/photo_new/T002R300x300M000'+t.album.mid+'.jpg':'',duration:Number(t.interval)||0,ext:'.mp3',bytes:0,cover:'',hasLyrics:false};
 return {id:'online-'+createHash('sha256').update(source+':'+rid).digest('hex').slice(0,24),rid,source,...sourceIdentity(source,t),online:true,title:clean(title),artist:clean(artist),album:clean(t.AlbumName||t.album_name||t.album?.name||t.al?.name),image:coverUrl(t.trans_param?.union_cover||t.sizable_cover||t.Image||t.imgurl||t.album?.picUrl||t.al?.picUrl),duration:source==='wy'?Number(t.duration||t.dt||0)/1000:Number(t.duration||t.Duration||t.time_length||(t.timelength_128||0)/1000),ext:'.mp3',bytes:0,cover:'',hasLyrics:false};
}
export function playlistUpdated(source,row){
 const value=source==='kg'?(row.modifytime||row.updatetime||row.update_time):
  source==='tx'?row.mtime||row.modify_time||row.update_time:row.updateTime;
 if(!value)return undefined;
 if(/^\d{4}-\d\d-\d\d(?:[T ]|$)/.test(String(value))){
  const day=String(value).slice(0,10);
  return Number.isFinite(Date.parse(day))?day:undefined;
 }
 const number=Number(value);
 const time=number<1e11?number*1000:number;
 return Number.isFinite(time)&&time>=946684800000&&time<=Date.now()?time:undefined;
}
const shanghaiDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
export function featuredPage(source,page,daily,now=Date.now()){
 const requested=Math.max(1,Number(page)||1);
 if(!daily||requested!==1||!['kg','tx','wy'].includes(source))return requested;
 const ordinal=Math.floor(Date.parse(shanghaiDay.format(now))/86400000);
 return ordinal%7+1;
}
export class OnlinePlaylists{
 constructor(music){this.music=music;this.cache=new Map();this.pending=new Map();this.art=new Map();}
 rememberArt(playlists){
  for(const playlist of playlists)if(playlist.image)this.art.set(playlist.source+':'+playlist.id,playlist.image);
  while(this.art.size>120)this.art.delete(this.art.keys().next().value);
 }

 async cached(key,fetcher,force=false){
  if(this.pending.has(key))return this.pending.get(key);
  const old=this.cache.get(key);
  if(!force&&old?.until>Date.now()){
   this.rememberArt(old.value.playlists||[old.value.playlist].filter(Boolean));
   return old.value;
  }
  const task=(async()=>{
   const result=await fetcher();
   const value={...result,checkedAt:result.checkedAt||Date.now()};
   this.rememberArt(value.playlists||[value.playlist].filter(Boolean));
   this.cache.set(key,{value,until:Date.now()+120000});
   while(this.cache.size>12)this.cache.delete(this.cache.keys().next().value);
   return value;
  })();
  this.pending.set(key,task);
  try{return await task;}finally{this.pending.delete(key);}
 }
 async list(source='kg',page=1,force=false){
  if(this.music.publicCatalogs?.supports(source)){
   const value=await this.music.publicCatalogs.list(source,page,force);this.rememberArt(value.playlists);return value;
  }
  if(source==='apple'&&this.music.apple){
   const value=await this.music.apple.home(page,force);this.rememberArt(value.values);
   return {...value,playlists:value.values,values:undefined};
  }
  page=Math.max(1,Math.min(100,Number(page)||1));
  if(!['kg','wy','tx'].includes(source))return {playlists:[],page,more:false,notice:'此音源暂未提供歌单，仍可搜索歌曲。'};
 return this.cached(source+':list:'+page,async()=>{
  if(source==='tx'){const j=await this.music.json('https://c.y.qq.com/splcloud/fcgi-bin/fcg_get_diss_by_tag.fcg?'+new URLSearchParams({platform:'yqq',hostUin:'0',sin:String((page-1)*12),ein:String(page*12-1),sortId:'5',needNewCode:'0',categoryId:'10000000',format:'json',inCharset:'utf8',outCharset:'utf-8'}),{cache:'no-store',headers:{Referer:'https://y.qq.com/'}});if(j.code!==0||!Array.isArray(j.data?.list))throw Error('QQ 音乐歌单暂不可用');return {page,more:page*12<Number(j.data.sum),playlists:j.data.list.map(t=>({id:String(t.dissid),source,title:clean(t.dissname),description:clean(t.introduction),creator:clean(t.creator?.name),image:coverUrl(t.imgurl),count:Number(t.songnum)||0,plays:Number(t.listennum)||0,updated:playlistUpdated(source,t)}))};}
  if(source==='kg'){const offset=(page-1)*12,remotePage=Math.floor(offset/30)+1;const j=await this.cached('kg:raw:'+remotePage,()=>this.music.json('https://m.kugou.com/plist/index?json=true&page='+remotePage,{cache:'no-store'}),force);let values=j.plist?.list?.info;if(!Array.isArray(values))throw Error('酷狗歌单暂不可用');const localOffset=offset%30;if(localOffset+12>values.length&&(remotePage-1)*30+values.length<Number(j.plist.list.total)){const next=await this.cached('kg:raw:'+(remotePage+1),()=>this.music.json('https://m.kugou.com/plist/index?json=true&page='+(remotePage+1),{cache:'no-store'}),force);values=[...values,...(next.plist?.list?.info||[])];}values=values.slice(localOffset,localOffset+12);return {page,more:values.length>0&&page*12<Number(j.plist.list.total),playlists:values.map(t=>({id:String(t.specialid),source,title:clean(t.specialname),description:clean(t.intro),creator:clean(t.username),image:coverUrl(t.imgurl),count:Number(t.songcount),plays:Number(t.playcount),updated:playlistUpdated(source,t)})),checkedAt:j.checkedAt,recommendations:values.flatMap(t=>(t.songs||[]).map(song=>catalogTrack(source,song))).filter(t=>t.rid)};}
  const j=await this.music.json('https://music.163.com/api/playlist/list?'+new URLSearchParams({cat:'全部',order:'hot',limit:'12',offset:String((page-1)*12)}),{cache:'no-store'});if(!Array.isArray(j.playlists))throw Error('网易云歌单暂不可用');return {page,more:Boolean(j.more),playlists:j.playlists.map(t=>({id:String(t.id),source,title:clean(t.name),description:clean(t.description),creator:clean(t.creator?.nickname),image:coverUrl(t.coverImgUrl),count:Number(t.trackCount),plays:Number(t.playCount),updated:playlistUpdated(source,t)}))};
 },force);}
 async search(source,query,page=1){if(this.music.publicCatalogs?.supports(source)){const r=await this.music.publicCatalogs.search(source,'playlists',query,page);for(const t of r.playlists)if(t?.image)this.art.set(source+':'+t.id,t.image);while(this.art.size>120)this.art.delete(this.art.keys().next().value);return r;}if(source==='apple'&&this.music.apple){const r=await this.music.apple.search('playlist',query,page);for(const t of r.values)this.art.set('apple:'+t.id,t.image);while(this.art.size>120)this.art.delete(this.art.keys().next().value);return {...r,playlists:r.values,values:undefined};}query=String(query||'').trim().slice(0,80);page=Math.max(1,Math.min(100,Number(page)||1));if(!query)return {playlists:[],page,more:false};if(!['kg','wy','tx'].includes(source))return {playlists:[],page,more:false,notice:'此音源暂不支持歌单搜索，请切换酷狗或网易云。'};
 return this.cached(source+':search:'+query+':'+page,async()=>{
  const size=12;let values,total;
  if(source==='tx'){const request={req_0:{module:'music.search.SearchCgiService',method:'DoSearchForQQMusicDesktop',param:{query,num_per_page:12,page_num:page,search_type:3}}};const j=await this.music.json('https://u.y.qq.com/cgi-bin/musicu.fcg?data='+encodeURIComponent(JSON.stringify(request)),{headers:{Referer:'https://y.qq.com/'}});if(j.req_0?.code!==0)throw Error('QQ 音乐歌单搜索暂不可用');const rows=j.req_0.data?.body?.songlist?.list||[];return {page,more:rows.length===12,playlists:rows.map(t=>({id:String(t.dissid),source,title:clean(t.dissname),description:clean(t.introduction),creator:clean(t.creator?.name),image:coverUrl(t.imgurl),count:Number(t.song_count)||0,plays:Number(t.listennum)||0,updated:playlistUpdated(source,t)}))};}

  if(source==='wy'){const j=await this.music.json('https://music.163.com/api/search/get/web?'+new URLSearchParams({s:query,type:'1000',limit:String(size),offset:String((page-1)*size)}),{headers:{Referer:'https://music.163.com/'}});if(j.code!==200||!j.result)throw Error('网易云歌单搜索暂不可用');values=j.result.playlists||[];total=Number(j.result.playlistCount)||0;}
  else{const j=await this.music.json('https://msearch.kugou.com/api/v3/search/special?'+new URLSearchParams({keyword:query,page:String(page),pagesize:String(size)}));if(!Array.isArray(j.data?.info))throw Error('酷狗歌单搜索暂不可用');values=j.data.info;total=Number(j.data.total)||0;}
  return {page,more:values.length>0&&page*size<total,playlists:values.map(t=>({id:String(source==='kg'?t.specialid:t.id),source,title:clean(source==='kg'?t.specialname:t.name),description:clean(source==='kg'?t.intro:t.description),creator:clean(source==='kg'?(t.nickname||t.username):t.creator?.nickname),image:coverUrl(source==='kg'?t.imgurl:t.coverImgUrl),count:Number(source==='kg'?t.songcount:t.trackCount)||0,plays:Number(source==='kg'?t.playcount:t.playCount)||0})).filter(t=>/^\d{1,20}$/.test(t.id))};
 });}
 async detail(source,id,page=1,force=false){if(this.music.publicCatalogs?.supports(source)){const r=await this.music.publicCatalogs.detail(source,id,page,force);for(const t of [r.playlist])if(t?.image)this.art.set(source+':'+t.id,t.image);while(this.art.size>120)this.art.delete(this.art.keys().next().value);return r;}if(source==='apple'&&this.music.apple){const r=await this.music.apple.detail('playlist',id,page);this.art.set('apple:'+id,r.playlist.image);while(this.art.size>120)this.art.delete(this.art.keys().next().value);return r;}if(!['kg','wy','tx'].includes(source)||!/^\d{1,20}$/.test(id))throw Error('歌单参数无效');page=Math.max(1,Math.min(100,Number(page)||1));
 return this.cached(source+':detail:'+id+':'+page,async()=>{
  if(source==='tx'){const request={req_0:{module:'music.srfDissInfo.aiDissInfo',method:'uniform_get_Dissinfo',param:{disstid:Number(id),enc_host_uin:'',tag:1,userinfo:1,song_begin:(page-1)*30,song_num:30}}};const j=await this.music.json('https://u.y.qq.com/cgi-bin/musicu.fcg?data='+encodeURIComponent(JSON.stringify(request)),{headers:{Referer:'https://y.qq.com/'}});const d=j.req_0?.data,t=d?.dirinfo;if(j.req_0?.code!==0||!t||!Array.isArray(d.songlist))throw Error('QQ 音乐歌单详情暂不可用');return {playlist:{id,source,title:clean(t.title),description:clean(t.desc),creator:clean(t.host_nick),image:coverUrl(t.picurl),count:Number(t.songnum),updated:playlistUpdated(source,t)},tracks:d.songlist.map(t=>({id:'online-'+createHash('sha256').update('tx:'+t.mid).digest('hex').slice(0,24),rid:t.mid,source,...sourceIdentity(source,t),online:true,title:clean(t.name),artist:clean((t.singer||[]).map(a=>a.name).join(' / ')),album:clean(t.album?.name),image:t.album?.mid?'https://y.gtimg.cn/music/photo_new/T002R300x300M000'+t.album.mid+'.jpg':'',duration:Number(t.interval)||0,ext:'.mp3',bytes:0,cover:'',hasLyrics:false})).filter(t=>t.rid),page,more:page*30<Number(t.songnum)};}
  if(source==='kg'){
   const [info,j]=await Promise.all([this.music.json('https://m.kugou.com/plist/list/'+id+'?json=true',{headers:{'User-Agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'}}),this.music.json('http://mobilecdn.kugou.com/api/v3/special/song?'+new URLSearchParams({specialid:id,page:String(page),pagesize:'30'}))]);
   const t=info.info?.list;if(!t||!Array.isArray(j.data?.info))throw Error('酷狗歌单详情暂不可用');const tracks=j.data.info.map(t=>catalogTrack(source,t)).filter(t=>t.rid);return {playlist:{id,source,title:clean(t.specialname),description:clean(t.intro),creator:clean(t.nickname),image:coverUrl(t.imgurl),count:Number(j.data.total),updated:playlistUpdated(source,t)},tracks,page,more:page*30<Number(j.data.total)};
  }
  return this.neteaseDetail(id,page);
 },force);}
 async neteaseDetail(id,page,options){
  const base='https://music.163.com';
  const {playlist:t}=await this.music.json(base+'/api/v6/playlist/detail?id='+id,options);
  if(!Array.isArray(t?.trackIds))throw Error('网易云歌单详情暂不可用');
  const offset=(page-1)*30;
  const ids=t.trackIds.slice(offset,offset+30).map(track=>Number(track.id));
  const missing=ids.filter(Number.isFinite);
  const tracks=[],positions=[];
  if(missing.length){
   const detail=await this.music.json(base+'/api/song/detail/?ids='+encodeURIComponent(JSON.stringify(missing)),options);
   const byId=new Map((detail.songs||[]).map(song=>[Number(song.id),song]));
   ids.forEach((id,index)=>{
    if(!byId.has(id))return;
    tracks.push(catalogTrack('wy',byId.get(id)));
    positions.push(offset+index+1);
   });
  }
  return {playlist:{id,source:'wy',title:clean(t.name),description:clean(t.description),creator:clean(t.creator?.nickname),image:coverUrl(t.coverImgUrl),count:Number(t.trackCount??t.trackIds.length),updateTime:t.trackUpdateTime||t.updateTime,updated:playlistUpdated('wy',t)},tracks,positions,page,more:page*30<t.trackIds.length};
 }

 async recommendations(source,page,force=false){
  if(this.music.publicCatalogs?.supports(source))return this.music.publicCatalogs.recommendations(source,page,force);
  if(source==='apple'&&this.music.apple)return this.music.apple.recommendations(page,force);
  return this.cached(source+':recommendations:'+page,async()=>{
   if(source==='wy'){
    const reply=await this.music.json('https://music.163.com/api/v3/discovery/recommend/songs',{cache:'no-store'});
    if(reply.code!==200||!Array.isArray(reply.data?.dailySongs))throw Error('网易云公开推荐暂不可用');
    return {tracks:reply.data.dailySongs.map(row=>catalogTrack(source,row)).filter(track=>track.rid),page:1,more:false};
   }
   const data=await this.list(source,page,force);
   const embedded=data.recommendations?.length?data.recommendations:null;
   const lists=embedded?[]:data.playlists.slice(0,3);
   const responses=await Promise.allSettled(lists.map(list=>this.detail(source,list.id,1,force)));
   const groups=responses.flatMap(entry=>entry.status==='fulfilled'?[entry.value.tracks]:[]);
   if(responses.length&&!groups.length)throw responses[0].reason;
   const tracks=embedded||Array.from({length:12},(_,index)=>groups.map(tracks=>tracks[index]).filter(Boolean)).flat();
   return {tracks:[...new Map(tracks.map(t=>[t.id,t])).values()].slice(0,12),page,more:data.more,
    checkedAt:embedded?data.checkedAt:undefined};
  },force);
 }
}