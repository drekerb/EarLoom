import test from 'node:test';
import assert from 'node:assert/strict';
import {createViewLease} from '../public/preferences-model.mjs';
test('late settings responses cannot insert controls into a replaced or newer screen',async()=>{
 const lease=createViewLease(),host={isConnected:true,firstElementChild:{}};
 const old=lease(host),next=lease(host);
 assert.equal(old(),false);assert.equal(next(),true);
 host.firstElementChild={};assert.equal(next(),false);
 const detached=lease(host);host.isConnected=false;assert.equal(detached(),false);
 const other={isConnected:true,firstElementChild:{}};assert.equal(lease(other)(),true);
});
