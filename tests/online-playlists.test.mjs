import test from 'node:test';import assert from 'node:assert/strict';
import {OnlinePlaylists,catalogTrack,coverUrl,playlistUpdated} from '../lib/online-playlists.mjs';
test('Kugou song metadata uses actual album image, artist and duration',()=>{const t=catalogTrack('kg',{hash:'abc',filename:'歌手 - 歌曲',duration:250,trans_param:{union_cover:'http://imge.kugou.com/stdmusic/{size}/cover.jpg'}});assert.equal(t.artist,'歌手');assert.equal(t.title,'歌曲');assert.equal(t.duration,250);assert.equal(t.image,'https://imge.kugou.com/stdmusic/240/cover.jpg');assert.equal(coverUrl('javascript:alert(1)'),'');assert.equal(catalogTrack('wy',{id:1,name:'song',duration:250000,artists:[{name:'artist'}]}).duration,250);});
test('Kugou catalog and song pages are fetched independently and bounded',async()=>{let calls=0;const service=new OnlinePlaylists({json:async raw=>{calls++;const url=new URL(raw),page=Number(url.searchParams.get('page'))||1;if(raw.includes('/plist/index'))return {plist:{list:{total:60,info:Array.from({length:30},(_,i)=>({specialid:(page-1)*30+i+1,specialname:'歌单'+i,songcount:60,imgurl:'https://image.example/{size}/a.jpg',songs:[{hash:'r'+i,filename:'a - b'}]}))}}};if(raw.includes('/plist/list/'))return {info:{list:{specialname:'歌单',imgurl:'https://image.example/{size}/b.jpg',nickname:'作者'}}};return {data:{total:60,info:[{hash:'song'+page,filename:'artist - title',duration:200}]}};}});const a=await service.list('kg',1),b=await service.list('kg',2);assert.notEqual(a.playlists[0].id,b.playlists[0].id);assert.equal(service.art.get('kg:1'),'https://image.example/240/a.jpg');const x=await service.detail('kg','1',1),y=await service.detail('kg','1',2);assert.notEqual(x.tracks[0].id,y.tracks[0].id);assert.equal(y.more,false);const before=calls;await service.detail('kg','1',2);assert.equal(calls,before);await assert.rejects(()=>service.detail('kg','../../other'));});
test('NetEase detail follows all public track IDs instead of repeating the ten-song preview',async()=>{const ids=Array.from({length:65},(_,i)=>({id:i+1}));const service=new OnlinePlaylists({json:async raw=>{if(raw.includes('/api/v6/playlist/detail'))return {playlist:{name:'歌单',trackIds:ids,tracks:[],trackCount:65}};const selected=JSON.parse(new URL(raw).searchParams.get('ids'));return {songs:selected.map(id=>({id,name:'歌'+id,duration:180000,artists:[{name:'歌手'}]}))};}});const first=await service.detail('wy','123',1),second=await service.detail('wy','123',2),last=await service.detail('wy','123',3);assert.equal(first.tracks.length,30);assert.equal(second.tracks.length,30);assert.equal(last.tracks.length,5);assert.notEqual(first.tracks[0].id,second.tracks[0].id);assert.equal(last.more,false);assert.equal(first.playlist.count,65);});

test('an empty embedded recommendation list falls back to real playlist songs',async()=>{const service=new OnlinePlaylists({});let calls=0;service.list=async()=>({playlists:[{id:'123'}],recommendations:[],more:true});service.detail=async(source,id)=>{calls++;assert.equal(source,'kg');assert.equal(id,'123');return {tracks:[{id:'online-one',title:'a'}]};};const result=await service.recommendations('kg',1);assert.equal(calls,1);assert.equal(result.tracks.length,1);});
import {readFile} from 'node:fs/promises';

test('QQ playlist routes include detail, cover and favorite at the HTTP boundary',async()=>{
 const source=await readFile(new URL('../server.mjs',import.meta.url),'utf8');
 for(const [variable,url] of [['savePlaylist','/api/online/playlists/tx/7707261125/favorite'],['playlistImage','/api/online/playlist-image/tx/7707261125'],['onlinePlaylistRoute','/api/online/playlists/tx/7707261125']]){
  const expression=source.match(new RegExp('const '+variable+'=pathname\\.match\\((/.+/)\\);'))?.[1];assert.ok(expression,variable+' route exists');const regex=Function('return '+expression)();assert.ok(regex.test(url),variable+' accepts QQ');assert.equal(regex.test(url.replace('7707261125','../data')),false);
 }
});

test('discovery refresh bypasses cached Kugou pages, shares overlapping requests and preserves server order',async()=>{
 let requests=0;
 const service=new OnlinePlaylists({json:async(url,options)=>{
  assert.match(url,/\/plist\/index/);
  assert.equal(options.cache,'no-store');
  const version=++requests;
  const info=[2,1].map(n=>({specialid:n,specialname:'歌单'+n,publishtime:'2025-02-07',songs:[{hash:'track-'+version+'-'+n,filename:'作者 - 歌曲'+n}]}));
  return {plist:{list:{total:2,info}}};
 }});
 const [list,songs]=await Promise.all([service.list('kg',1,true),service.recommendations('kg',1,true)]);
 assert.equal(requests,1);
 assert.deepEqual(list.playlists.map(item=>item.id),['2','1']);
 assert.equal(list.playlists[0].updated,undefined);
 assert.equal(list.checkedAt,songs.checkedAt);
 assert.strictEqual(await service.list('kg',1),list);
 const [next,refreshed]=await Promise.all([service.list('kg',1,true),service.recommendations('kg',1,true)]);
 assert.equal(requests,2);
 assert.ok(next.checkedAt>=list.checkedAt);
 assert.notEqual(songs.tracks[0].rid,refreshed.tracks[0].rid);
});

test('playlist update fields are distinct from creation and publish times',()=>{
 const time=Date.UTC(2025,3,10,19,15);
 assert.equal(playlistUpdated('wy',{updateTime:time,createTime:time-1}),time);
 assert.equal(playlistUpdated('tx',{mtime:time/1000}),time);
 assert.equal(playlistUpdated('kg',{modifytime:'2025-04-11 09:30:00',publishtime:'2025-01-01'}),'2025-04-11');
 assert.equal(playlistUpdated('wy',{createTime:time,trackUpdateTime:time}),undefined);
 assert.equal(playlistUpdated('tx',{mtime:'wrong'}),undefined);
});

test('public featured pages rotate at China midnight and stay stable during the day',async()=>{
 const {featuredPage}=await import('../lib/online-playlists.mjs');
 const before=Date.parse('2026-11-22T23:59:59+08:00'),after=before+1000;
 assert.notEqual(featuredPage('kg',1,true,before),featuredPage('kg',1,true,after));
 assert.equal(featuredPage('kg',1,true,after),featuredPage('kg',1,true,after+3600000));
 assert.equal(featuredPage('kg',2,true,after),2);
 assert.equal(featuredPage('apple',1,true,after),1);
});
