import {test} from 'node:test';import assert from 'node:assert/strict';
import {OnlineAlbums} from '../lib/online-albums.mjs';import {OnlinePlaylists} from '../lib/online-playlists.mjs';
test('album search keeps IDs, artists and cover cache across repeated searches',async()=>{let calls=0;const music={json:async()=>{calls++;return {status:1,data:{total:25,info:[{albumid:123,albumname:'Album',singername:'Artist',imgurl:'https://img.example/{size}/a.jpg',songcount:3}]}};}};const lists=new OnlinePlaylists(music),a=new OnlineAlbums(music,lists);const first=await a.search('kg','Artist');lists.art.clear();await a.search('kg','Artist');assert.equal(calls,1);assert.equal(first.albums[0].creator,'Artist');assert.equal(lists.art.get('album:kg:123'),'https://img.example/240/a.jpg');assert.equal(first.more,true);});
test('NetEase album detail falls back after an upstream rejection and keeps song artwork',async()=>{const music={json:async url=>url.includes('/v1/')?{code:200,album:{name:'Album',picUrl:'https://img.example/a.jpg',artist:{name:'Artist'}},songs:[{id:8,name:'Song',artists:[{name:'Artist'}],duration:180000}]}:{code:-462}};const a=new OnlineAlbums(music,new OnlinePlaylists(music));const d=await a.detail('wy','123');assert.equal(d.tracks.length,1);assert.equal(d.tracks[0].duration,180);assert.equal(d.tracks[0].image,d.album.image);await assert.rejects(()=>a.detail('wy','../data'));});
test('Apple album tracks retain preview restrictions rather than full-song duration',async()=>{const music={json:async()=>({results:[{wrapperType:'collection',collectionName:'Album',artistName:'Artist'},{wrapperType:'track',trackId:4,trackName:'Song',previewUrl:'https://audio.example/a.m4a',trackTimeMillis:200000}]})};const a=new OnlineAlbums(music,new OnlinePlaylists(music));const d=await a.detail('apple','123');assert.equal(d.tracks[0].playbackMode,'preview');assert.equal(d.tracks[0].duration,0);assert.equal(d.tracks[0].ext,'.m4a');});
test('unsupported providers do not present unrelated music as album results',async()=>{const a=new OnlineAlbums({},new OnlinePlaylists({}));assert.equal((await a.search('spotify','query')).albums.length,0);});

test('QQ album keeps the song mid, numeric ID and album mid for downstream resolvers',async()=>{
 const music={json:async()=>({code:0,data:{name:'Album',mid:'AlbumMID',list:[
  {songmid:'SongMID',songid:12345,songname:'Song',singer:[{name:'Artist'}],interval:180},
 ]}})};
 const albums=new OnlineAlbums(music,new OnlinePlaylists(music));
 const {tracks:[track]}=await albums.detail('tx','123');
 assert.equal(track.rid,'SongMID');
 assert.equal(track.platformSongId,12345);
 assert.equal(track.albumId,'AlbumMID');
 assert.equal(track.album,'Album');
});
