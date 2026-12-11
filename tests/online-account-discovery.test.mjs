import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {qqCredentials, qqDiscovery} from '../desktop/qq-discovery.cjs';
const kugouAdapter = new URL('../desktop/kugou-discovery.cjs', import.meta.url);

test('QQ returns the current daily list, never a past daily or generic feed card', async () => {
  const now = Math.floor(Date.now() / 1000);
  const calls = [];
  const profile = {
    cookies: {get: async () => [{name: 'uin', value: 'o00012345'}, {name: 'qm_keyst', value: 'test-key'}]},
    async fetch(url, options) {
      assert.equal(new URL(url).host, 'u.y.qq.com');
      const request = JSON.parse(options.body);
      assert.equal(request.comm.uin, '12345');
      assert.equal(options.credentials, 'include');
      calls.push(request);
      if (request.daily) return Response.json({daily: {code: 0, data: {v_shelf: [{v_niche: [{v_card: [
        {subtype: 510, time: now - 86400, id: '50'}, {subtype: 511, time: now, id: '60'}, {subtype: 510, time: now, id: '70'},
      ]}]}]}}});
      return Response.json({list: {code: 0, data: {code: 0, songlist: [{id: 1, mid: 'first'}, {id: 2, mid: 'second'}]}}});
    },
  };
  const result = await qqDiscovery(profile, await qqCredentials(profile));
  assert.equal(calls[1].list.param.disstid, 70);
  assert.deepEqual(result.songs.map(song => song.mid), ['first', 'second']);
});

test('KuGou reads the dedicated website session and rejects a guaranteed recommendation fallback', {skip: !existsSync(kugouAdapter)}, async () => {
  const {kugouCredentials, kugouDiscovery} = await import('../desktop/kugou-discovery.cjs');
  const date = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Shanghai'}).format(Date.now()).replaceAll('-', '');
  const profile = {
    cookies: {get: async () => [{name: 'KuGoo', value: 'KugooID=12345&t=test%2Bkey'}, {name: 'kg_mid', value: '45678'}]},
    async fetch(raw, options) {
      const url = new URL(raw);
      assert.equal(url.host, 'gateway.kugou.com');
      assert.equal(url.searchParams.get('userid'), '12345');
      assert.equal(url.searchParams.get('token'), 'test+key');
      assert.equal(options.redirect, 'error');
      return Response.json({status: 1, data: {creation_date: date, is_guarantee_rec: 1, song_list: [{hash: 'public'}]}});
    },
  };
  const result = await kugouDiscovery(profile, await kugouCredentials(profile));
  assert.deepEqual(result, {signedIn: true, verified: false});
});

test('NetEase uses only its own authenticated session to list private songs in order', async () => {
  const {read,listSongs,playback}=await import('../desktop/netease-account.cjs').then(m=>m.default);
  const replies={
    '/api/nuser/account/get':{code:200,profile:{userId:123,nickname:'Listener',vipType:11}},
    '/api/v3/discovery/recommend/songs':{code:200,data:{dailySongs:[]}},
    '/api/discovery/recommend/resource':{code:200,recommend:[]},
    '/api/user/playlist':{code:200,playlist:[{id:34,name:'Private'}]},
    '/api/song/like/get':{code:200,ids:[456,789]},
    '/api/v3/song/detail':{code:200,songs:[{id:789},{id:456}]},
    '/api/song/enhance/player/url/v1':{code:200,data:[{id:456,code:200,time:30000,url:'https://m1.music.126.net/audio.mp3',freeTrialInfo:{start:0,end:30}}]},
  };
  const profile={fetch:async(raw,init)=>{
    const url=new URL(raw);assert.equal(url.origin,'https://music.163.com');
    assert.equal(init.credentials,'include');assert.equal(init.redirect,'error');
    assert.ok(replies[url.pathname]);
    return Response.json(replies[url.pathname]);
  }};
  const status=await read(profile);
  assert.equal(status.member,true);
  assert.equal(status.library[0].name,'Private');
  assert.deepEqual(status.likes,[456,789]);
  const page=await listSongs(profile,'likes',1);
  assert.deepEqual(page.tracks.map(t=>t.id),[456,789]);
  const sample=await playback(profile,{rid:'456',duration:200},'standard',{memberOnly:true});
  assert.equal(sample.restricted,true);assert.equal(sample.details,undefined);
  delete replies['/api/song/enhance/player/url/v1'].data[0].freeTrialInfo;
  replies['/api/song/enhance/player/url/v1'].data[0].time=200000;
  assert.equal((await playback(profile,{rid:'456',duration:200},'standard',{memberOnly:true})).details.url,'https://m1.music.126.net/audio.mp3');
  replies['/api/nuser/account/get'].profile.vipType=0;
  assert.deepEqual(await playback(profile,{rid:'456',duration:200},'standard',{memberOnly:true}),{signedIn:true,member:false});
});
