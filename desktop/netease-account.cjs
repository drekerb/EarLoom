const origin = 'https://music.163.com';

async function request(profile, pathname, params, timeout=6500) {
  const url=new URL(pathname,origin);
  if(params)url.search=new URLSearchParams(params);
  const response=await profile.fetch(url.href,{credentials:'include',redirect:'error',cache:'no-store',
    headers:{Accept:'application/json',Referer:origin+'/'},signal:AbortSignal.timeout(timeout)});
  if(!response.ok)throw Error('网易云暂时无法访问（HTTP '+response.status+'）');
  return response.json();
}

async function identity(profile,timeout) {
  const account=await request(profile,'/api/nuser/account/get',null,timeout);
  const user=account.profile;
  if([301,401].includes(account.code)||(account.code===200&&!user?.userId))return null;
  if(account.code!==200||!Number.isSafeInteger(user?.userId)||user.userId<=0)throw Error('网易云账号状态暂时无法确认');
  const vip=account.account?.vipType??user.vipType;
  return {id:user.userId,nickname:user.nickname,member:Number.isInteger(vip)?vip>0:undefined};
}

async function read(profile,{summary=false}={}) {
  const user=await identity(profile);
  if(!user)return {signedIn:false};
  if(summary)return {signedIn:true,nickname:user.nickname,member:user.member};
  const [songs,playlists,library,likes]=await Promise.allSettled([
    request(profile,'/api/v3/discovery/recommend/songs'),
    request(profile,'/api/discovery/recommend/resource'),
    request(profile,'/api/user/playlist',{uid:user.id,limit:100,offset:0,includeVideo:false}),
    request(profile,'/api/song/like/get',{uid:user.id}),
  ]);
  return {signedIn:true,nickname:user.nickname,member:user.member,
    songs:songs.value?.code===200?songs.value.data?.dailySongs:undefined,
    playlists:playlists.value?.code===200?playlists.value.recommend:undefined,
    library:library.value?.code===200?library.value.playlist:undefined,
    moreLibrary:library.value?.more===true,
    likes:likes.value?.code===200?likes.value.ids:undefined};
}

async function listSongs(profile,id,page) {
  const user=await identity(profile);
  if(!user)throw Error('请先在账号中心登录网易云音乐');
  let metadata,ids;
  if(id==='likes'){
    const result=await request(profile,'/api/song/like/get',{uid:user.id});
    if(result.code!==200||!Array.isArray(result.ids))throw Error('网易云暂时无法读取喜欢的歌曲');
    ids=result.ids;
    metadata={id,title:'我喜欢的歌曲',creator:user.nickname,count:ids.length};
  }else{
    const result=await request(profile,'/api/v3/playlist/detail',{id,n:0,s:0});
    const list=result.playlist;
    if(result.code!==200||String(list?.id)!==id||!Array.isArray(list.trackIds))throw Error('网易云暂时无法读取此歌单');
    ids=list.trackIds.map(track=>track.id);
    metadata={id,title:list.name,creator:list.creator?.nickname,count:list.trackCount??ids.length,description:list.description,image:list.coverImgUrl};
  }
  const size=30, selected=ids.slice((page-1)*size,page*size).filter(id=>Number.isSafeInteger(id)&&id>0);
  if(!selected.length)return {playlist:metadata,tracks:[],more:false};
  const result=await request(profile,'/api/v3/song/detail',{c:JSON.stringify(selected.map(id=>({id})))});
  if(result.code!==200||!Array.isArray(result.songs))throw Error('网易云暂时无法读取歌单歌曲');
  const tracks=new Map(result.songs.map(track=>[track.id,track]));
  return {playlist:metadata,tracks:selected.map(id=>tracks.get(id)).filter(Boolean),more:ids.length>page*size};
}

async function playback(profile,track,level,{memberOnly=false}={}) {
  if(!/^\d{1,20}$/.test(String(track.rid)))return {};
  const user=await identity(profile,3000);
  if(!user)return {};
  if(memberOnly&&user.member===false)return {signedIn:true,member:false};
  const quality=['standard','exhigh','lossless','hires','jyeffect','sky','jymaster','dolby'].includes(level)?level:null;
  if(!quality)return {signedIn:true,member:user.member};
  const result=await request(profile,'/api/song/enhance/player/url/v1',{ids:JSON.stringify([track.rid]),level:quality,encodeType:'flac'},4000);
  const row=result.data?.find(item=>String(item.id)===String(track.rid));
  const limited=row&&(row.freeTrialInfo||row.freeTimeTrialPrivilege?.resConsumable===true);
  const denied=row&&[403,404,-110].includes(Number(row.code));
  const info={signedIn:true,member:user.member,restricted:Boolean(limited||denied)};
  if(!row?.url||Number(row.code)!==200||limited)return info;
  if(level!=='standard'&&row.level!==quality&&!(level==='exhigh'&&['lossless','hires'].includes(row.level)))return info;
  if(track.duration>15&&row.time>0&&row.time/1000<track.duration*.8)return {...info,restricted:true};
  let url;try{url=new URL(row.url);}catch{return info;}
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password||!/(^|\.)(music\.126\.net|music\.163\.com)$/.test(url.hostname))return info;
  return {...info,details:{url:url.href,headers:{Referer:origin+'/'},format:String(row.type||'mp3').toLowerCase(),quality:row.level,notice:'使用网易云账号播放'}};
}

module.exports={read,listSongs,playback};
