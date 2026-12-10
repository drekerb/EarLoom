import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {OnlineMusic} from '../lib/online-music.mjs';
import {readInterfaceAuth,writeInterfaceAuth,resolveInterfaceCookie,interfaceAuthPath} from '../lib/download-interface-auth.mjs';
import * as neteaseInterface from '../lib/interfaces/netease-interface.mjs';
import {kugouKey} from '../lib/interfaces/kugou-interface.mjs';

async function fixture(handler){
  const folder=await mkdtemp(path.join(os.tmpdir(),'minelink-dl-iface-'));
  const db=new DatabaseSync(':memory:');
  db.exec("CREATE TABLE tracks(id TEXT,user_id TEXT,hash TEXT,ext TEXT,title TEXT,artist TEXT,album TEXT,original TEXT,bytes INTEGER,created INTEGER,local_path TEXT,artist_key TEXT)");
  const requests=[];
  const service=new OnlineMusic({
    db,root:process.cwd(),dataRoot:folder,origin:'http://127.0.0.1:4491',chooseFolder:async()=>folder,
    fetcher:async(url,options)=>{requests.push({url:String(url),options});return handler(String(url),options);},
  });
  return {service,db,folder,requests,close:async()=>{service.close();db.close();await rm(folder,{recursive:true,force:true});}};
}

test('下拉里两项独立存在，名字逐字一致，且不复用 kg/wy 入口',async()=>{
  const f=await fixture(()=>Response.json({}));
  try{
    const list=await f.service.sources('u1');
    const byId=Object.fromEntries(list.map(s=>[s.id,s]));
    assert.equal(byId.wydl.name,'网易云下载接口');
    assert.equal(byId.kgdl.name,'酷狗下载接口');
    // 独立 id，不是旧平台、也不是引擎
    assert.notEqual(byId.wydl.id,'wy');
    assert.notEqual(byId.kgdl.id,'kg');
    assert.notEqual(byId.wydl.id,'wy-engine');
    assert.notEqual(byId.kgdl.id,'kg-engine');
    // 旧项仍在
    for(const id of ['kg','wy','kw','tx','mg','qishui'])assert.ok(byId[id],'旧音源 '+id+' 仍应存在');
    // 顺序：旧首项 kg 不变；两个新项插在旧平台之后、聚合项之前
    assert.equal(list[0].id,'kg');
    const wydlIndex=list.findIndex(s=>s.id==='wydl'),kgdlIndex=list.findIndex(s=>s.id==='kgdl');
    assert.ok(wydlIndex>0&&kgdlIndex>0);
    assert.ok(list.slice(0,wydlIndex).every(s=>!['wydl','kgdl'].includes(s.id)));
    // 新项模式为可搜索可下载，且不带歌单
    assert.equal(byId.wydl.mode,'full');
    assert.equal(byId.kgdl.mode,'full');
    assert.equal(byId.wydl.playlists,false);
    assert.equal(byId.kgdl.playlists,false);
  }finally{await f.close();}
});

test('搜索按 source 分流：wydl 走网易云公开搜索，kgdl 走 mobilecdn 搜索',async()=>{
  const f=await fixture((url)=>{
    if(url.includes('music.163.com/api/search/get/web'))return Response.json({result:{songs:[{id:9001,name:'免费歌',artists:[{name:'歌手甲'}],album:{name:'专辑甲',picUrl:'https://img.test/a.jpg'},duration:180000}]}});
    if(url.includes('mobilecdn.kugou.com'))return Response.json({data:{info:[{sqhash:'ABCD1234HASH',filename:'酷狗免费歌',author_name:'歌手乙',album_name:'专辑乙',time_length:200000}]}});
    return Response.json({});
  });
  try{
    const wy=await f.service.search('u1','wydl','免费歌',1);
    assert.equal(wy.tracks.length,1);
    assert.equal(wy.tracks[0].source,'wydl');
    assert.equal(wy.tracks[0].rid,'9001');
    assert.equal(wy.tracks[0].title,'免费歌');
    assert.ok(f.requests.some(r=>r.url.includes('music.163.com/api/search/get/web')));
    assert.ok(!f.requests.some(r=>r.url.includes('songsearch.kugou.com')));

    const kg=await f.service.search('u1','kgdl','酷狗免费歌',1);
    assert.equal(kg.tracks.length,1);
    assert.equal(kg.tracks[0].source,'kgdl');
    assert.equal(kg.tracks[0].rid,'ABCD1234HASH');
    assert.equal(kg.tracks[0].title,'酷狗免费歌');
    assert.ok(f.requests.some(r=>r.url.includes('mobilecdn.kugou.com/api/v3/search/song')));
    // 搜索阶段不应触发 trackercdn 取地址
    assert.ok(!f.requests.some(r=>r.url.includes('trackercdn.kugou.com')));
  }finally{await f.close();}
});

test('取地址按 source 分流，手填 Cookie 进入请求头，且不串到另一平台',async()=>{
  const f=await fixture((url)=>{
    if(url.includes('weapi/song/enhance/player/url'))return Response.json({data:[{url:'https://audio.example/n.mp3',type:'mp3',br:128000,size:123456}]});
    if(url.includes('trackercdn.kugou.com'))return Response.json({status:'1',url:'https://audio.example/k.mp3',bitRate:128,timeLength:200,fileSize:234567,extName:'mp3'});
    if(url.includes('/api/song/detail')||url.includes('/api/song/lyric'))return Response.json({songs:[],lrc:{lyric:''}});
    return Response.json({});
  });
  try{
    await writeInterfaceAuth(f.folder,{neteaseCookie:'MUSIC_U=from-user; ntes=1',kugouCookie:''});
    const wydl=await f.service.remember('u1',[{id:'online-w1',rid:'9001',source:'wydl',title:'免费歌',artist:'歌手甲',album:'专辑甲',image:'',duration:180,playbackMode:'full',online:true}]);
    const resolvedW=await f.service.resolve('u1',wydl[0].id);
    assert.match(resolvedW.url,/audio\.example\/n\.mp3/);
    const weapiReq=f.requests.find(r=>r.url.includes('weapi/song/enhance/player/url'));
    assert.ok(weapiReq,'应发出 weapi 取地址请求');
    assert.match(weapiReq.options.headers.Cookie,/MUSIC_U=from-user/);

    const kgdl=await f.service.remember('u1',[{id:'online-k1',rid:'ABCD1234HASH',source:'kgdl',title:'酷狗免费歌',artist:'歌手乙',album:'专辑乙',image:'',duration:200,playbackMode:'full',online:true}]);
    const resolvedK=await f.service.resolve('u1',kgdl[0].id);
    assert.match(resolvedK.url,/audio\.example\/k\.mp3/);
    const trackerReq=f.requests.find(r=>r.url.includes('trackercdn.kugou.com'));
    assert.ok(trackerReq,'应发出 trackercdn 取地址请求');
    // 网易云 Cookie 不能串到酷狗请求
    assert.doesNotMatch(trackerReq.options.headers.Cookie||'',/MUSIC_U/);
  }finally{await f.close();}
});

test('登录态配置：匿名默认空，写入后落盘，手填优先于 Electron 登录态',async()=>{
  const folder=await mkdtemp(path.join(os.tmpdir(),'minelink-dl-auth-'));
  try{
    let empty=await readInterfaceAuth(folder);
    assert.equal(empty.neteaseCookie,'');
    assert.equal(empty.kugouCookie,'');
    assert.equal(empty.updatedAt,null);

    const saved=await writeInterfaceAuth(folder,{neteaseCookie:'MUSIC_U=manual',kugouCookie:'kg-token=manual'});
    assert.equal(saved.neteaseCookie,'MUSIC_U=manual');
    assert.equal(saved.kugouCookie,'kg-token=manual');
    const onDisk=JSON.parse(await readFile(interfaceAuthPath(folder),'utf8'));
    assert.equal(onDisk.neteaseCookie,'MUSIC_U=manual');

    const original=globalThis.minelinkProviderCookie;
    globalThis.minelinkProviderCookie=async platform=>platform==='wy'?'ELECTRON_WY=1':'ELECTRON_KG=1';
    try{
      // 手填优先
      assert.equal(await resolveInterfaceCookie('wy',saved),'MUSIC_U=manual');
      assert.equal(await resolveInterfaceCookie('kg',saved),'kg-token=manual');
      // 手填为空时回退 Electron 登录态
      assert.equal(await resolveInterfaceCookie('wy',{neteaseCookie:'',kugouCookie:''}),'ELECTRON_WY=1');
      assert.equal(await resolveInterfaceCookie('kg',{neteaseCookie:'',kugouCookie:''}),'ELECTRON_KG=1');
    }finally{globalThis.minelinkProviderCookie=original;}
  }finally{await rm(folder,{recursive:true,force:true});}
});

test('会员/版权曲匿名未下发地址时如实返回原因，不伪造直链',async()=>{
  const neteaseNull=await neteaseInterface.resolveSongUrl('9001',{json:async()=>({data:[{url:null,type:'',br:0,size:0}]})});
  assert.equal(neteaseNull.unavailable,true);
  assert.match(neteaseNull.reason,/url=null|版权|付费|无版权/);

  const kugouPaid=await import('../lib/interfaces/kugou-interface.mjs').then(m=>m.resolveSongUrl('HASH',{json:async()=>({status:'2',error:'需要付费'})}));
  assert.equal(kugouPaid.unavailable,true);
  assert.match(kugouPaid.reason,/需要付费/);
});

test('weapi 表单形状：双层加密 params + 256 位 hex encSecKey；酷狗 key 为 MD5(hash+"kgcloud")',()=>{
  const form=neteaseInterface.buildWeapiForm({ids:['1'],br:128000,csrf_token:''});
  assert.match(form.params,/^[A-Za-z0-9+/=]+$/);
  assert.equal(form.encSecKey.length,256);
  assert.match(form.encSecKey,/^[0-9a-f]+$/);
  const key=kugouKey('ABCD1234HASH');
  assert.equal(key.length,32);
  assert.match(key,/^[0-9a-f]+$/);
});
