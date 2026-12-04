/* Folia original lyric styles (AGPL-3.0), chthollyphile/folia-major. Source and attribution: vendor/folia. Isolated MineLink host adapter. */
import{a as l,c as m,e as z}from"./chunk-CTDRDQVX.mjs";import{a as c}from"./chunk-QVDA2KC7.mjs";var r={i32:{align:4,size:4},u32:{align:4,size:4},f32:{align:4,size:4},f16:{align:2,size:2},"vec2<i32>":{align:8,size:8},"vec2<u32>":{align:8,size:8},"vec2<f32>":{align:8,size:8},"vec2<f16>":{align:4,size:4},"vec3<i32>":{align:16,size:12},"vec3<u32>":{align:16,size:12},"vec3<f32>":{align:16,size:12},"vec3<f16>":{align:8,size:6},"vec4<i32>":{align:16,size:16},"vec4<u32>":{align:16,size:16},"vec4<f32>":{align:16,size:16},"vec4<f16>":{align:8,size:8},"mat2x2<f32>":{align:8,size:16},"mat2x2<f16>":{align:4,size:8},"mat3x2<f32>":{align:8,size:24},"mat3x2<f16>":{align:4,size:12},"mat4x2<f32>":{align:8,size:32},"mat4x2<f16>":{align:4,size:16},"mat2x3<f32>":{align:16,size:32},"mat2x3<f16>":{align:8,size:16},"mat3x3<f32>":{align:16,size:48},"mat3x3<f16>":{align:8,size:24},"mat4x3<f32>":{align:16,size:64},"mat4x3<f16>":{align:8,size:32},"mat2x4<f32>":{align:16,size:32},"mat2x4<f16>":{align:8,size:16},"mat3x4<f32>":{align:16,size:48},"mat3x4<f16>":{align:8,size:24},"mat4x4<f32>":{align:16,size:64},"mat4x4<f16>":{align:8,size:32}};function g(t){let n=t.map(a=>({data:a,offset:0,size:0})),e=0;for(let a=0;a<n.length;a++){let i=n[a],s=r[i.data.type].size,f=r[i.data.type].align;if(!r[i.data.type])throw new Error(`[Pixi.js] WebGPU UniformBuffer: Unknown type ${i.data.type}`);i.data.size>1&&(s=Math.max(s,f)*i.data.size),e=Math.ceil(e/f)*f,i.size=s,i.offset=e,e+=s}return e=Math.ceil(e/16)*16,{uboElements:n,size:e}}function x(t,n){let{size:e,align:a}=r[t.data.type],i=(a-e)/4,s=t.data.type.indexOf("i32")>=0?"dataInt32":"data";return`
         v = uv.${t.data.name};
         ${n!==0?`offset += ${n};`:""}

         arrayOffset = offset;

         t = 0;

         for(var i=0; i < ${t.data.size*(e/4)}; i++)
         {
             for(var j = 0; j < ${e/4}; j++)
             {
                 ${s}[arrayOffset++] = v[t++];
             }
             ${i!==0?`arrayOffset += ${i};`:""}
         }
     `}function p(t){return m(t,z,x)}var o=class extends l{constructor(){super({createUboElements:g,generateUboSync:p})}};o.extension={type:[c.WebGPUSystem],name:"ubo"};export{r as a,g as b,x as c,p as d,o as e};
