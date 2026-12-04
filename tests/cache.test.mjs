import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {clearApplicationCache}=createRequire(import.meta.url)('../desktop/cache.cjs');
test('cache cleanup explicitly excludes cookies, local storage and library data',async()=>{
 const calls=[];let bytes=1000;
 const session={getCacheSize:async()=>bytes,clearCache:async()=>{calls.push('http');bytes=0;},clearCodeCaches:async options=>calls.push({code:options}),clearStorageData:async options=>calls.push({storage:options})};
 assert.deepEqual(await clearApplicationCache(session),{ok:true,clearedHTTPBytes:1000});
 assert.deepEqual(calls,['http',{code:{urls:[]}},{storage:{storages:['cachestorage','shadercache']}}]);
});
