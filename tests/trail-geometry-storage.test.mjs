import test from 'node:test';import assert from 'node:assert/strict';
import {buildLine} from '../node_modules/pixi.js/lib/scene/graphics/shared/buildCommands/buildLine.mjs';
import {RetainedNumberList,reuseTrailGeometry} from '../vendor/folia/trail-geometry-storage.mjs';
const values=list=>Array.from({length:list.length},(_,i)=>list[i]);
test('retained trail storage preserves every round-cap vertex and triangle across repeated path rebuilds',()=>{
 const vertices=new RetainedNumberList(),indices=new RetainedNumberList();
 for(let frame=0;frame<160;frame++){
  vertices.length=0;indices.length=0;const expectedVertices=[],expectedIndices=[];
  for(let glyph=0;glyph<12;glyph++){
   const points=[];for(let i=0;i<=20;i++)points.push(glyph*6+Math.sin(frame*.05+i*.3)*75+i*3,Math.cos(i*.2+frame*.07)*63+glyph*4);
   const style={width:1.2,alignment:.5,miterLimit:10,cap:'round',join:'round'};
   buildLine(points,style,false,false,expectedVertices,expectedIndices);
   buildLine(points,style,false,false,vertices,indices);
  }
  assert.deepEqual(values(vertices),expectedVertices);assert.deepEqual(values(indices),expectedIndices);
 }
});
test('only trail vertices and indices are adapted, leaving indexed UV writes untouched',()=>{
 const data={vertices:[1,2],indices:[0,1],uvs:[]},context={_gpuData:{renderer:{geometryData:data}}};
 reuseTrailGeometry(context);const first=data.vertices;reuseTrailGeometry(context);assert.equal(data.vertices,first);assert.ok(Array.isArray(data.uvs));assert.deepEqual(values(first),[1,2]);
 first.length=0;first.push(3,4);assert.deepEqual(values(first),[3,4]);
});
