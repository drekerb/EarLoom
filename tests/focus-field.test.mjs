import test from 'node:test';import assert from 'node:assert/strict';import {createFocusField} from '../public/focus-field.mjs';
test('dedicated focus graphics release their canvas and GPU resources on every return to normal',()=>{
 const originalDocument=globalThis.document,originalRatio=globalThis.devicePixelRatio;const nodes=[],live=new Set();let draws=0,lost=0;
 const gl={VERTEX_SHADER:1,FRAGMENT_SHADER:2,COMPILE_STATUS:3,LINK_STATUS:4,ARRAY_BUFFER:5,STATIC_DRAW:6,FLOAT:7,TRIANGLES:8,
 createShader(){const v={};live.add(v);return v;},createProgram(){const v={};live.add(v);return v;},createBuffer(){const v={};live.add(v);return v;},
 deleteShader(v){live.delete(v);},deleteProgram(v){live.delete(v);},deleteBuffer(v){live.delete(v);},getShaderParameter:()=>true,getProgramParameter:()=>true,getAttribLocation:()=>0,getUniformLocation:(_,name)=>name,isContextLost:()=>false,getExtension:()=>({loseContext(){lost++;}}),drawArrays(){draws++;}};
 for(const name of ['shaderSource','compileShader','attachShader','linkProgram','useProgram','bindBuffer','bufferData','enableVertexAttribArray','vertexAttribPointer','viewport','uniform2f','uniform1f','uniform3fv'])gl[name]=()=>{};
 globalThis.document={createElement:()=>({width:0,height:0,setAttribute(){},getContext:()=>gl,remove(){const i=nodes.indexOf(this);if(i>=0)nodes.splice(i,1);}})};globalThis.devicePixelRatio=1.25;
 const host={prepend(node){nodes.push(node);},getBoundingClientRect:()=>({width:1280,height:720})};
 try{assert.equal(live.size,0);for(let i=0;i<3;i++){const field=createFocusField(host);assert.equal(nodes.length,1);field.draw({time:i,bass:.6,energy:.4});assert.equal(field.canvas.width,1600);assert.equal(field.canvas.height,900);assert.equal(live.size,4);field.destroy();field.destroy();assert.equal(nodes.length,0);assert.equal(live.size,0);assert.equal(field.canvas.width,1);}assert.equal(draws,3);assert.equal(lost,3);}finally{globalThis.document=originalDocument;globalThis.devicePixelRatio=originalRatio;}
});
