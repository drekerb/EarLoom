import test from 'node:test';import assert from 'node:assert/strict';
import {createSharedRasterCache} from '../vendor/folia/shared-raster-cache.mjs';
import {resolveLiveRasterScale} from '../vendor/folia/raster-scale.mjs';
test('identical chorus rasters share storage while each visible owner keeps its texture alive',()=>{
 let builds=0,destroys=0;const cache=createSharedRasterCache(),build=()=>({pixels:{width:8192,height:300},destroy(){destroys++;},index:++builds});
 const first=cache.acquire('text/font/size',build),second=cache.acquire('text/font/size',build),other=cache.acquire('text/other-font/size',build);
 assert.equal(builds,2);assert.equal(first.pixels,second.pixels);assert.notEqual(first.pixels,other.pixels);
 first.destroy();first.destroy();assert.equal(destroys,0);assert.equal(second.pixels.width,8192);
 second.destroy();assert.equal(destroys,1);const rebuilt=cache.acquire('text/font/size',build);assert.equal(builds,3);
 rebuilt.destroy();other.destroy();assert.equal(destroys,3);
});
test('stable raster scales retain at least screen detail and avoid continuous font cache growth',()=>{
 const sizes=new Set();for(let i=0;i<=1000;i++){const scale=.5+i/1000,actual=resolveLiveRasterScale(scale);assert.ok(actual>=scale-1e-9);assert.ok(actual/scale<=2**(1/16)+1e-9);sizes.add(actual);}
 assert.ok(sizes.size<=27);assert.equal(resolveLiveRasterScale(1),1);
 for(const invalid of [NaN,Infinity,-1,0])assert.ok(Number.isFinite(resolveLiveRasterScale(invalid)));
});
