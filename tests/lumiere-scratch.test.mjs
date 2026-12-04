import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const base='../vendor/folia/upstream-src/components/visualizer/lumiere/text/';
async function source(name){const result=await build({entryPoints:[new URL(base+name,import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],bundle:true,format:'esm',platform:'node',write:false});return import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));}
test('reused flight points preserve cubic trajectories including aliased endpoints',async()=>{
 const {flightPoint}=await source('windowTiming.ts');
 const flight={c1:{x:-42,y:73},c2:{x:81,y:-16}};
 const from={x:10,y:-24},to={x:306,y:118},scratch={x:0,y:0};
 for(let i=0;i<=1000;i++){
  const s=i/1000,u=1-s,a=u*u*u,b=3*u*u*s,c=3*u*s*s,d=s*s*s;
  const expected={x:a*from.x+b*(from.x+flight.c1.x)+c*(to.x+flight.c2.x)+d*to.x,y:a*from.y+b*(from.y+flight.c1.y)+c*(to.y+flight.c2.y)+d*to.y};
  assert.equal(flightPoint(flight,from,to,s,scratch),scratch);assert.deepEqual(scratch,expected);
  const alias={...from};assert.equal(flightPoint(flight,alias,to,s,alias),alias);assert.deepEqual(alias,expected);
 }
 assert.deepEqual(from,{x:10,y:-24});assert.deepEqual(to,{x:306,y:118});
});
test('reused world coordinates retain rotation and scale without corrupting source positions',async()=>{
 const {toWorld}=await source('windowGeometry.ts');const out={x:0,y:0};
 for(const rotation of [0,.3,Math.PI/2,-2.1])for(const scale of [.2,1,3]){
  const transform={x:120,y:90,rotation,scale},point={x:32,y:-17};const expected=toWorld(transform,point);
  assert.equal(toWorld(transform,point,out),out);assert.deepEqual(out,expected);assert.deepEqual(point,{x:32,y:-17});
  const alias={...point};toWorld(transform,alias,alias);assert.deepEqual(alias,expected);
 }
});
