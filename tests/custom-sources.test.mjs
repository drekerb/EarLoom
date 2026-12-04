
import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {CustomSources,lxMusicInfo,parseConfig,sourceFailure} from '../lib/custom-sources.mjs';import {request} from '../lib/custom-source-http.cjs';
const code='/* @name fixture */ lx.on("request",()=>"https://audio.example/track.mp3");';
function fixture(mode){const db=new DatabaseSync(':memory:');const seen=[];const browser={close(){},async run(code,action,args){seen.push({action,args});if(action==='init')return{kind:'LX',name:'测试音源',sources:{kg:{actions:['musicUrl'],qualitys:['128k','320k']}}};if(mode==='invalid')return{};if(mode==='offline')throw Error('HTTP 503');return'https://audio.example/track.mp3';}};const sources=new CustomSources({db,root:'.',dataRoot:'.',browser});sources.probe=async()=>({actualDuration:239.8,actualFormat:'mp3',bytes:1000});return{db,sources,seen};}
async function settled(sources,id){for(let i=0;i<100;i++){const meta=sources.row('one',id).meta;if(meta.status!=='checking'&&!sources.checking.has(id))return meta;await new Promise(resolve=>setTimeout(resolve,10));}throw Error('source verification did not settle');}
async function idle(sources,uid='one'){for(let i=0;i<500;i++){const pending=sources.list(uid).some(item=>item.status==='checking');const activity=sources.activity();if(!pending&&!Object.values(activity).some(Boolean))return;await new Promise(resolve=>setTimeout(resolve,10));}throw Error('source imports and checks did not settle: '+JSON.stringify({activity:sources.activity(),items:sources.db.prepare('select source_url,code,payload from custom_sources where user_id=?').all(uid).map(x=>({source_url:x.source_url,code:x.code.slice(0,80),...((({name,status,registered,usable,filename})=>({name,status,registered,usable,filename}))(JSON.parse(x.payload)))}))}));}
test('import persists source identity, verified state and usable download choices without crossing users',async()=>{const {db,sources,seen}=fixture();try{const {items:[pending]}=await sources.import('one',{filename:'fixture.js',content:code});const s=await settled(sources,pending.id);assert.equal(s.status,'ready');assert.equal(s.kind,'LX');assert.ok(sources.supports('one',s.id,{source:'kg'}));assert.ok(!sources.supports('one',s.id,{source:'wy'}));assert.ok(!sources.supports('two',s.id,{source:'kg'}));assert.throws(()=>sources.row('two',s.id));assert.equal(sources.choices('one',s.id,{source:'kg'}).choices.length,2);const duplicate=await sources.import('one',{filename:'other.js',content:code});assert.equal(duplicate.items[0].id,s.id);assert.equal(duplicate.items[0].duplicate,true);const resolved=await sources.resolve('one',s.id,{source:'kg',rid:'original-id',title:'歌曲',artist:'歌手'},'128k');assert.equal(resolved.provider,'custom');assert.equal(seen.at(-1).args.musicInfo.hash,'original-id');sources.remove('one',s.id);assert.equal(sources.list('one').length,0);}finally{db.close();}});
test('a registered script stays selectable when one audio probe fails',async()=>{const {db,sources}=fixture('invalid');try{const {items:[pending]}=await sources.import('one',{filename:'dead.js',content:code});const s=await settled(sources,pending.id);assert.equal(s.status,'media-unavailable');assert.equal(s.usable,true);assert.match(s.message,/音频检查未通过/);assert.equal(sources.list('one').length,1);assert.equal(sources.choices('one',s.id,{source:'kg'}).choices.length,2);await assert.rejects(()=>sources.resolve('one',s.id,{source:'kg'},'128k'),/音频|歌曲地址/);}finally{db.close();}});
test('network outage is distinguished from invalid protocol and missing authorization',async()=>{const {db,sources}=fixture('offline');try{const {items:[pending]}=await sources.import('one',{filename:'offline.js',content:code});assert.equal((await settled(sources,pending.id)).status,'unreachable');assert.equal(sourceFailure(Error('HTTP_429_NO_RETRY')).status,'limited');assert.equal(sourceFailure(Error('卡密已过期')).status,'authorization');assert.equal(sourceFailure(new DOMException('The operation was aborted','AbortError'),'fetch').status,'timeout');}finally{db.close();}});
test('file types are identified accurately and Python/XML entities are never executed',async()=>{assert.equal(parseConfig('{"plugins":[{"url":"https://example.com/source.js"}]}','s.json').kind,'subscription');assert.equal(parseConfig('https://example.com/source.js\n','s.txt').kind,'subscription');assert.throws(()=>parseConfig('print("hello")','s.py'),/Python/);assert.throws(()=>parseConfig('<!DOCTYPE x><minelink-source/>','s.xml'),/外部实体/);assert.equal(parseConfig('<minelink-source><name>测试</name><platforms>kg</platforms><url>https://example.com/{id}</url></minelink-source>','s.xml').kind,'JSON');const {db,sources}=fixture();try{const r=await sources.import('one',{filename:'s.py',content:'print("hello")'});assert.equal(r.items[0].status,'unsupported');assert.match(r.items[0].message,/Python/);}finally{db.close();}});
test('guarded script networking rejects local and private destinations',async()=>{for(const url of ['http://127.0.0.1:4318/api/health','http://10.1.1.1/a','http://localhost/a','file:///C:/Windows/win.ini'])await assert.rejects(()=>request(url),/PRIVATE|UNSUPPORTED/);});

test('MusicFree validation maps its standard quality correctly instead of misclassifying a working plugin',async()=>{const db=new DatabaseSync(':memory:');let quality;const browser={close(){},async run(code,action,args){if(action==='init')return{kind:'MusicFree',name:'fixtureMF',hasMedia:true,hasSearch:true,variables:[]};if(action==='search')return{data:[{id:'123',title:'测试曲',artist:'测试',duration:20}]};quality=args.quality;return args.quality==='standard'?{url:'https://audio.example/test.mp3'}:undefined;}};const sources=new CustomSources({db,root:'.',dataRoot:'.',browser});sources.probe=async()=>({actualDuration:20,actualFormat:'mp3',bytes:1000});try{const pending=(await sources.import('one',{filename:'mf.js',content:'module.exports={platform:"fixtureMF"}'})).items[0];const s=await settled(sources,pending.id);assert.equal(s.status,'ready');assert.equal(quality,'standard');assert.deepEqual(sources.choices('one',s.id,{source:s.id}).choices.map(c=>c.level),['standard']);}finally{db.close();}});

test('LX keeps QQ numeric ID separate from song mid and uses real KuGou quality hashes',()=>{
 const qq=lxMusicInfo({source:'tx',rid:'songMid',platformSongId:123,albumId:'albumMid'});
 assert.equal(qq.songmid,'songMid');
 assert.equal(qq.songId,'123');
 assert.equal(qq.albumId,'albumMid');
 const kugou=lxMusicInfo({source:'kg',rid:'standardHash',qualityHashes:{'320k':'highHash',flac:'000'}});
 assert.equal(kugou.hash,'standardHash');
 assert.equal(kugou._types['320k'].hash,'highHash');
 assert.equal(kugou._types.flac,undefined);
});
test('configuration and source recognition follows content, including address lists and redirected links',async()=>{
 assert.equal(parseConfig('  \uFEFF'+code,'fixture.txt').kind,'script');
 assert.equal(parseConfig('const {on,send}=globalThis.lx','no-extension').kind,'script');
 assert.deepEqual(parseConfig('音源地址：https://sources.example/loader\n1. [测试脚本](https://sources.example/raw)\n# 备注','sources.txt').urls,
  ['https://sources.example/loader','https://sources.example/raw']);
 assert.throws(()=>parseConfig('<!doctype html><html>Repository</html>','wrong.js'),/网页/);

 const {db,sources}=fixture();
 const hits=[];
 sources.request=async url=>{
  hits.push(url);
  if(url.endsWith('/feed')){
   return {statusCode:200,url,text:JSON.stringify({plugins:[{url:'https://sources.example/sub'},'https://sources.example/B'],update:true})};
  }
  if(url.endsWith('/sub'))return {statusCode:200,url,text:JSON.stringify([{url:'https://sources.example/feed'},'https://sources.example/A'])};
  return {statusCode:200,url:'https://sources.example/no-extension',text:code+'\n// '+url};
 };
 try{
  const result=await sources.import('one',{filename:'links.txt',content:'https://sources.example/feed'});
  assert.equal(result.items.length,1);
  assert.equal(result.items[0].kind,'subscription');
  await idle(sources);
  assert.equal(hits[0],'https://sources.example/feed');
  assert.deepEqual(hits.slice(1).sort(),['https://sources.example/sub','https://sources.example/A','https://sources.example/B'].sort());
  assert.equal(sources.list('one').find(item=>item.name==='feed').status,'ready');
  assert.equal(sources.list('one').length,4);
  assert.equal(sources.list('one').filter(item=>item.kind==='subscription').length,2);
  assert.equal(sources.engines('one').length,2);
 }finally{db.close();}
});

test('online subscription root remains recheckable while child plugins stay independent',async()=>{
 const {db,sources}=fixture();
 const manifest='https://sources.example/plugins.json',plugin='https://sources.example/a.js';
 let manifests=0,plugins=0;
 sources.request=async url=>{
  if(url===manifest){manifests++;return{url,statusCode:200,text:JSON.stringify({plugins:[{name:'A',url:plugin}]})};}
  if(url===plugin){plugins++;return{url,statusCode:200,text:code};}
  throw Error('unexpected URL');
 };
 try{
  const first=await sources.import('one',{filename:'subscription.txt',content:manifest});
  const root=sources.list('one').find(item=>item.name==='plugins.json');
  assert.ok(root);
  assert.equal(root.source_url,undefined);
  assert.equal(sources.row('one',root.id).source_url,manifest);
  assert.equal(root.status,'ready');
  assert.equal(root.usable,false);
  assert.equal(sources.engines('one').some(item=>item.id===root.id),false);
  assert.equal((await settled(sources,first.items[0].id)).status,'ready');
  const duplicate=await sources.import('one',{filename:'subscription.txt',content:manifest});
  assert.equal(duplicate.items[0].duplicate,true);
  assert.equal(manifests,1);
  const retried=await sources.check('one',root.id);
  await idle(sources);
  assert.ok(retried);
  assert.equal(sources.row('one',root.id).meta.status,'ready');
  assert.equal(sources.row('one',root.id).source_url,manifest);
  assert.equal(manifests,2);
  assert.equal(plugins,2);
  assert.equal(sources.list('one').length,2);
 }finally{db.close();}
});

test('subscription import exposes named children before slow network and audio checks finish',async()=>{
 const {db,sources}=fixture();
 const entries=[1,2,3].map(i=>({name:'Plugin '+i,url:'https://sources.example/plugin-'+i+'.js'}));
 sources.request=async url=>{await new Promise(resolve=>setTimeout(resolve,80));return{url,statusCode:200,text:code+'\n// '+new URL(url).pathname};};
 try{
  const started=Date.now();
  const result=await sources.import('one',{filename:'plugins.json',content:JSON.stringify({plugins:entries})});
  assert.ok(Date.now()-started<70,'manifest import should return without waiting for each plugin');
  assert.equal(result.items.length,3);
  assert.ok(result.items.every(item=>item.status==='checking'));
  await idle(sources);
  assert.deepEqual(sources.list('one').map(item=>item.name).sort(),['Plugin 1','Plugin 2','Plugin 3']);
  assert.deepEqual(sources.activity(),{backgroundImports:0,fetches:0,sourceUrls:0,checks:0,refreshes:0});
 }finally{db.close();}
});

test('a failed source address can be rechecked and replaced after its script becomes reachable',async()=>{
 const {db,sources}=fixture();
 let statusCode=503;
 let address;
 sources.request=async url=>{address=url;return {statusCode,url,text:code};};
 try{
  const first=(await sources.import('one',{filename:'source.txt',content:'https://github.com/test/repo/blob/main/source.js'})).items[0];
  assert.equal(address,'https://raw.githubusercontent.com/test/repo/main/source.js');
  assert.equal(first.status,'unreachable');
  statusCode=200;
  const checked=await sources.check('one',first.id);
  assert.equal(checked.status,'ready');
  assert.deepEqual(sources.list('one').map(item=>item.id),[checked.id]);
 }finally{db.close();}
});

test('reimporting a previously unusable file rechecks it without creating another source',async()=>{
 const {db,sources}=fixture();
 try {
  const input={filename:'source.txt',content:code};
  let fail=true;
  const baseRun=sources.browser.run.bind(sources.browser);
  sources.browser.run=async(...args)=>{if(fail&&args[1]==='init')throw Error('plugin init failed');return baseRun(...args);};
  const first=(await sources.import('one',input)).items[0];
  assert.equal(first.status,'initialization');
  fail=false;
  const pending=(await sources.import('one',input)).items[0];
  const next=await settled(sources,pending.id);
  assert.equal(next.status,'ready');
  assert.equal(next.id,first.id);
  assert.equal(sources.list('one').length,1);
 }finally{db.close();}
});

test('removing and immediately reimporting the same local plugin restores its stable ID',async()=>{
 const {db,sources}=fixture();
 let probes=0;
 sources.probe=async()=>{probes++;return{actualDuration:239.8,actualFormat:'mp3',bytes:1000};};
 try{
  const input={filename:'source.js',content:code};
  const pending=(await sources.import('one',input)).items[0];
  const first=await settled(sources,pending.id);
  assert.equal(first.status,'ready');
  sources.remove('one',first.id);
  assert.equal(sources.list('one').length,0);
  const againPending=(await sources.import('one',input)).items[0];
  const again=await settled(sources,againPending.id);
  assert.equal(again.status,'ready');
  assert.equal(again.id,first.id);
  assert.equal(sources.list('one').length,1);
  assert.equal(probes,2);
 }finally{db.close();}
});

test('registered local plugin is selectable before the audio probe finishes',async()=>{
 const {db,sources}=fixture();
 try{
  sources.probe=async()=>{await new Promise(resolve=>setTimeout(resolve,120));return{actualDuration:239.8,actualFormat:'mp3',bytes:1000};};
  const start=Date.now();
  const first=(await sources.import('one',{filename:'source.js',content:code})).items[0];
  assert.ok(Date.now()-start<100);
  assert.equal(first.status,'checking');
  assert.equal(first.registered,true);
  assert.equal(first.usable,true);
  assert.ok(sources.supports('one',first.id,{source:'kg'}));
  for(let i=0;i<20&&sources.row('one',first.id).meta.status==='checking';i++)await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(sources.row('one',first.id).meta.status,'ready');
 }finally{db.close();}
});

test('restart restores registered in-progress sources and leaves pending downloads retryable',async()=>{
 const {db,sources}=fixture();
 try{
  const {items:[ready]}=await sources.import('one',{filename:'source.js',content:code});
  sources.update('one',ready.id,{status:'checking',registered:true,usable:true});
  const pending=sources.ensureRemotePending('one','https://sources.example/pending.js','https://sources.example/pending.js',{input:'https://sources.example/pending.js',requests:[]});
  const restored=new CustomSources({db,root:'.',dataRoot:'.',browser:sources.browser});
  assert.equal(restored.row('one',ready.id).meta.status,'ready');
  assert.equal(restored.row('one',ready.id).meta.usable,true);
  assert.equal(restored.row('one',pending.id).meta.status,'unreachable');
  assert.equal(restored.row('one',pending.id).meta.usable,false);
 }finally{db.close();}
});

test('reimporting a failed remote URL retries its request and reuses the saved record',async()=>{
 const {db,sources}=fixture();
 const url='https://sources.example/plugin';
 let statusCode=503,requests=0;
 sources.request=async target=>{assert.equal(target,url);requests++;return{statusCode,url:target,text:code};};
 try{
  const first=(await sources.import('one',{filename:'source.txt',content:url})).items[0];
  assert.equal(first.status,'unreachable');
  statusCode=200;
  const again=(await sources.import('one',{filename:'source.txt',content:url})).items[0];
  assert.equal(again.status,'ready');
  assert.equal(again.id,first.id);
  assert.equal(sources.row('one',again.id).source_url,url);
  assert.equal(requests,2);
  assert.equal(sources.list('one').length,1);
 }finally{db.close();}
});

test('remote retries keep the pasted URL including query and use redacted request diagnostics',async()=>{
 const {db,sources}=fixture();
 const input='https://github.com/test/repo/blob/main/source.js?token=secret-value&empty=';
 const target='https://raw.githubusercontent.com/test/repo/main/source.js?token=secret-value&empty=';
 let fail=true,requests=0;
 sources.request=async(url,{onRoute})=>{
  assert.equal(url,target);
  onRoute(new URL(url),fail?'direct':'proxy');
  requests++;
  if(fail)throw new DOMException('The operation was aborted','AbortError');
  return {url,statusCode:404};
 };
 try{
  const [first]=(await sources.import('one',{filename:'source.txt',content:input})).items;
  assert.equal(first.status,'timeout');
  assert.equal(first.requestTrace.requests[0].error,'HTTP_TIMEOUT');
  assert.equal(sources.row('one',first.id).code,input);
  fail=false;
  const next=await sources.check('one',first.id);
  assert.equal(next.status,'not-found');
  assert.equal(next.id,first.id);
  assert.equal(sources.row('one',first.id).code,input);
  assert.equal(requests,2);
  assert.equal(next.requestTrace.requests[0].hops[0].via,'proxy');
  assert.doesNotMatch(JSON.stringify(next),/secret-value/);
  assert.match(sourceFailure(Error('HTTP 404'),'resolve').message,/获取歌曲地址.*音源服务未通过/);
 }finally{db.close();}
});
