/* Folia original lyric styles (AGPL-3.0), chthollyphile/folia-major. Source and attribution: vendor/folia. Isolated MineLink host adapter. */
import{c as L,j as O,q as tt,u as et}from"./chunk-HU6TXIWT.mjs";import{b as R}from"./chunk-7EAOHE4J.mjs";import{a as A,b as C,d as J,n as Z}from"./chunk-MWIDAGGC.mjs";import{a as Q,e as K,k as X,s as Y,v as q}from"./chunk-QVDA2KC7.mjs";function E(r,t,e){if(r)for(let o in r){let i=o.toLocaleLowerCase(),a=t[i];if(a){let u=r[o];o==="header"&&(u=u.replace(/@in\s+[^;]+;\s*/g,"").replace(/@out\s+[^;]+;\s*/g,"")),e&&a.push(`//----${e}----//`),a.push(u)}else q(`${o} placement hook does not exist in shader`)}}var kt=/\{\{(.*?)\}\}/g;function w(r){let t={};return(r.match(kt)?.map(o=>o.replace(/[{()}]/g,""))??[]).forEach(o=>{t[o]=[]}),t}function rt(r,t){let e,o=/@in\s+([^;]+);/g;for(;(e=o.exec(r))!==null;)t.push(e[1])}function k(r,t,e=!1){let o=[];rt(t,o),r.forEach(s=>{s.header&&rt(s.header,o)});let i=o;e&&i.sort();let a=i.map((s,c)=>`       @location(${c}) ${s},`).join(`
`),u=t.replace(/@in\s+[^;]+;\s*/g,"");return u=u.replace("{{in}}",`
${a}
`),u}function ot(r,t){let e,o=/@out\s+([^;]+);/g;for(;(e=o.exec(r))!==null;)t.push(e[1])}function $t(r){let e=/\b(\w+)\s*:/g.exec(r);return e?e[1]:""}function Dt(r){let t=/@.*?\s+/g;return r.replace(t,"")}function it(r,t){let e=[];ot(t,e),r.forEach(c=>{c.header&&ot(c.header,e)});let o=0,i=e.sort().map(c=>c.indexOf("builtin")>-1?c:`@location(${o++}) ${c}`).join(`,
`),a=e.sort().map(c=>`       var ${Dt(c)};`).join(`
`),u=`return VSOutput(
            ${e.sort().map(c=>` ${$t(c)}`).join(`,
`)});`,s=t.replace(/@out\s+[^;]+;\s*/g,"");return s=s.replace("{{struct}}",`
${i}
`),s=s.replace("{{start}}",`
${a}
`),s=s.replace("{{return}}",`
${u}
`),s}function $(r,t){let e=r;for(let o in t){let i=t[o];i.join(`
`).length?e=e.replace(`{{${o}}}`,`//-----${o} START-----//
${i.join(`
`)}
//----${o} FINISH----//`):e=e.replace(`{{${o}}}`,"")}return e}var _=Object.create(null),D=new Map,jt=0;function nt({template:r,bits:t}){let e=at(r,t);if(_[e])return _[e];let{vertex:o,fragment:i}=Ht(r,t);return _[e]=ut(o,i,t),_[e]}function st({template:r,bits:t}){let e=at(r,t);return _[e]||(_[e]=ut(r.vertex,r.fragment,t)),_[e]}function Ht(r,t){let e=t.map(u=>u.vertex).filter(u=>!!u),o=t.map(u=>u.fragment).filter(u=>!!u),i=k(e,r.vertex,!0);i=it(e,i);let a=k(o,r.fragment,!0);return{vertex:i,fragment:a}}function at(r,t){return t.map(e=>(D.has(e)||D.set(e,jt++),D.get(e))).sort((e,o)=>e-o).join("-")+r.vertex+r.fragment}function ut(r,t,e){let o=w(r),i=w(t);return e.forEach(a=>{E(a.vertex,o,a.name),E(a.fragment,i,a.name)}),{vertex:$(r,o),fragment:$(t,i)}}var ct=`
    @in aPosition: vec2<f32>;
    @in aUV: vec2<f32>;

    @out @builtin(position) vPosition: vec4<f32>;
    @out vUV : vec2<f32>;
    @out vColor : vec4<f32>;

    {{header}}

    struct VSOutput {
        {{struct}}
    };

    @vertex
    fn main( {{in}} ) -> VSOutput {

        var worldTransformMatrix = globalUniforms.uWorldTransformMatrix;
        var modelMatrix = mat3x3<f32>(
            1.0, 0.0, 0.0,
            0.0, 1.0, 0.0,
            0.0, 0.0, 1.0
          );
        var position = aPosition;
        var uv = aUV;

        {{start}}

        vColor = vec4<f32>(1., 1., 1., 1.);

        {{main}}

        vUV = uv;

        var modelViewProjectionMatrix = globalUniforms.uProjectionMatrix * worldTransformMatrix * modelMatrix;

        vPosition =  vec4<f32>((modelViewProjectionMatrix *  vec3<f32>(position, 1.0)).xy, 0.0, 1.0);

        vColor *= globalUniforms.uWorldColorAlpha;

        {{end}}

        {{return}}
    };
`,lt=`
    @in vUV : vec2<f32>;
    @in vColor : vec4<f32>;

    {{header}}

    @fragment
    fn main(
        {{in}}
      ) -> @location(0) vec4<f32> {

        {{start}}

        var outColor:vec4<f32>;

        {{main}}

        var finalColor:vec4<f32> = outColor * vColor;

        {{end}}

        return finalColor;
      };
`,ft=`
    in vec2 aPosition;
    in vec2 aUV;

    out vec4 vColor;
    out vec2 vUV;

    {{header}}

    void main(void){

        mat3 worldTransformMatrix = uWorldTransformMatrix;
        mat3 modelMatrix = mat3(
            1.0, 0.0, 0.0,
            0.0, 1.0, 0.0,
            0.0, 0.0, 1.0
          );
        vec2 position = aPosition;
        vec2 uv = aUV;

        {{start}}

        vColor = vec4(1.);

        {{main}}

        vUV = uv;

        mat3 modelViewProjectionMatrix = uProjectionMatrix * worldTransformMatrix * modelMatrix;

        gl_Position = vec4((modelViewProjectionMatrix * vec3(position, 1.0)).xy, 0.0, 1.0);

        vColor *= uWorldColorAlpha;

        {{end}}
    }
`,ht=`

    in vec4 vColor;
    in vec2 vUV;

    out vec4 finalColor;

    {{header}}

    void main(void) {

        {{start}}

        vec4 outColor;

        {{main}}

        finalColor = outColor * vColor;

        {{end}}
    }
`;var dt={name:"global-uniforms-bit",vertex:{header:`
        struct GlobalUniforms {
            uProjectionMatrix:mat3x3<f32>,
            uWorldTransformMatrix:mat3x3<f32>,
            uWorldColorAlpha: vec4<f32>,
            uResolution: vec2<f32>,
        }

        @group(0) @binding(0) var<uniform> globalUniforms : GlobalUniforms;
        `}},ue={name:"global-uniforms-ubo-bit",vertex:{header:`
          uniform globalUniforms {
            mat3 uProjectionMatrix;
            mat3 uWorldTransformMatrix;
            vec4 uWorldColorAlpha;
            vec2 uResolution;
          };
        `}},mt={name:"global-uniforms-bit",vertex:{header:`
          uniform mat3 uProjectionMatrix;
          uniform mat3 uWorldTransformMatrix;
          uniform vec4 uWorldColorAlpha;
          uniform vec2 uResolution;
        `}};function pt({bits:r,name:t}){let e=nt({template:{fragment:lt,vertex:ct},bits:[dt,...r]});return tt.from({name:t,vertex:{source:e.vertex,entryPoint:"main"},fragment:{source:e.fragment,entryPoint:"main"}})}function xt({bits:r,name:t}){return new O({name:t,...st({template:{vertex:ft,fragment:ht},bits:[mt,...r]})})}var vt={name:"color-bit",vertex:{header:`
            @in aColor: vec4<f32>;
        `,main:`
            vColor *= vec4<f32>(aColor.rgb * aColor.a, aColor.a);
        `}},gt={name:"color-bit",vertex:{header:`
            in vec4 aColor;
        `,main:`
            vColor *= vec4(aColor.rgb * aColor.a, aColor.a);
        `}};var j={};function Vt(r){let t=[];if(r===1)t.push("@group(1) @binding(0) var textureSource1: texture_2d<f32>;"),t.push("@group(1) @binding(1) var textureSampler1: sampler;");else{let e=0;for(let o=0;o<r;o++)t.push(`@group(1) @binding(${e++}) var textureSource${o+1}: texture_2d<f32>;`),t.push(`@group(1) @binding(${e++}) var textureSampler${o+1}: sampler;`)}return t.join(`
`)}function Nt(r){let t=[];if(r===1)t.push("outColor = textureSampleGrad(textureSource1, textureSampler1, vUV, uvDx, uvDy);");else{t.push("switch vTextureId {");for(let e=0;e<r;e++)e===r-1?t.push("  default:{"):t.push(`  case ${e}:{`),t.push(`      outColor = textureSampleGrad(textureSource${e+1}, textureSampler${e+1}, vUV, uvDx, uvDy);`),t.push("      break;}");t.push("}")}return t.join(`
`)}function St(r){return j[r]||(j[r]={name:"texture-batch-bit",vertex:{header:`
                @in aTextureIdAndRound: vec2<u32>;
                @out @interpolate(flat) vTextureId : u32;
            `,main:`
                vTextureId = aTextureIdAndRound.y;
            `,end:`
                if(aTextureIdAndRound.x == 1)
                {
                    vPosition = vec4<f32>(roundPixels(vPosition.xy, globalUniforms.uResolution), vPosition.zw);
                }
            `},fragment:{header:`
                @in @interpolate(flat) vTextureId: u32;

                ${Vt(r)}
            `,main:`
                var uvDx = dpdx(vUV);
                var uvDy = dpdy(vUV);

                ${Nt(r)}
            `}}),j[r]}var H={};function Ft(r){let t=[];for(let e=0;e<r;e++)e>0&&t.push("else"),e<r-1&&t.push(`if(vTextureId < ${e}.5)`),t.push("{"),t.push(`	outColor = texture(uTextures[${e}], vUV);`),t.push("}");return t.join(`
`)}function bt(r){return H[r]||(H[r]={name:"texture-batch-bit",vertex:{header:`
                in vec2 aTextureIdAndRound;
                out float vTextureId;

            `,main:`
                vTextureId = aTextureIdAndRound.y;
            `,end:`
                if(aTextureIdAndRound.x == 1.)
                {
                    gl_Position.xy = roundPixels(gl_Position.xy, uResolution);
                }
            `},fragment:{header:`
                in float vTextureId;

                uniform sampler2D uTextures[${r}];

            `,main:`

                ${Ft(r)}
            `}}),H[r]}var _t={name:"round-pixels-bit",vertex:{header:`
            fn roundPixels(position: vec2<f32>, targetSize: vec2<f32>) -> vec2<f32>
            {
                return (floor(((position * 0.5 + 0.5) * targetSize) + 0.5) / targetSize) * 2.0 - 1.0;
            }
        `}},Bt={name:"round-pixels-bit",vertex:{header:`
            vec2 roundPixels(vec2 position, vec2 targetSize)
            {
                return (floor(((position * 0.5 + 0.5) * targetSize) + 0.5) / targetSize) * 2.0 - 1.0;
            }
        `}};function V(r,t,e,o){if(e??(e=0),o??(o=Math.min(r.byteLength-e,t.byteLength)),!(e&7)&&!(o&7)){let i=o/8;new Float64Array(t,0,i).set(new Float64Array(r,e,i))}else if(!(e&3)&&!(o&3)){let i=o/4;new Float32Array(t,0,i).set(new Float32Array(r,e,i))}else new Uint8Array(t).set(new Uint8Array(r,e,o))}var It={normal:"normal-npm",add:"add-npm",screen:"screen-npm"},Wt=(r=>(r[r.DISABLED=0]="DISABLED",r[r.RENDERING_MASK_ADD=1]="RENDERING_MASK_ADD",r[r.MASK_ACTIVE=2]="MASK_ACTIVE",r[r.INVERSE_MASK_ACTIVE=3]="INVERSE_MASK_ACTIVE",r[r.RENDERING_MASK_REMOVE=4]="RENDERING_MASK_REMOVE",r[r.NONE=5]="NONE",r))(Wt||{});function N(r,t){return t.alphaMode==="no-premultiply-alpha"&&It[r]||r}var Qt=["precision mediump float;","void main(void){","float test = 0.1;","%forloop%","gl_FragColor = vec4(0.0);","}"].join(`
`);function Kt(r){let t="";for(let e=0;e<r;++e)e>0&&(t+=`
else `),e<r-1&&(t+=`if(test == ${e}.0){}`);return t}function At(r,t){if(r===0)throw new Error("Invalid value of `0` passed to `checkMaxIfStatementsInShader`");let e=t.createShader(t.FRAGMENT_SHADER);try{for(;;){let o=Qt.replace(/%forloop%/gi,Kt(r));if(t.shaderSource(e,o),t.compileShader(e),!t.getShaderParameter(e,t.COMPILE_STATUS))r=r/2|0;else break}}finally{t.deleteShader(e)}return r}var I=null;function yt(){if(I)return I;let r=L();return I=r.getParameter(r.MAX_TEXTURE_IMAGE_UNITS),I=At(I,r),r.getExtension("WEBGL_lose_context")?.loseContext(),I}var U=class{constructor(){this.ids=Object.create(null),this.textures=[],this.count=0}clear(){for(let t=0;t<this.count;t++){let e=this.textures[t];this.textures[t]=null,this.ids[e.uid]=null}this.count=0}};var F=class{constructor(){this.renderPipeId="batch",this.action="startBatch",this.start=0,this.size=0,this.textures=new U,this.blendMode="normal",this.topology="triangle-strip",this.canBundle=!0}destroy(){this.textures=null,this.gpuBindGroup=null,this.bindGroup=null,this.batcher=null,this.elements=null}},P=[],G=0;J.register({clear:()=>{if(P.length>0)for(let r of P)r&&r.destroy();P.length=0,G=0}});function Pt(){return G>0?P[--G]:new F}function zt(r){r.elements=null,P[G++]=r}var y=0,Tt=class Ut{constructor(t){this.uid=K("batcher"),this.dirty=!0,this.batchIndex=0,this.batches=[],this._elements=[],t={...Ut.defaultOptions,...t},t.maxTextures||(Y("v8.8.0","maxTextures is a required option for Batcher now, please pass it in the options"),t.maxTextures=yt());let{maxTextures:e,attributesInitialSize:o,indicesInitialSize:i}=t;this.attributeBuffer=new R(o*4),this.indexBuffer=new Uint16Array(i),this.maxTextures=e}begin(){this.elementSize=0,this.elementStart=0,this.indexSize=0,this.attributeSize=0;for(let t=0;t<this.batchIndex;t++)zt(this.batches[t]);this.batchIndex=0,this._batchIndexStart=0,this._batchIndexSize=0,this.dirty=!0}add(t){this._elements[this.elementSize++]=t,t._indexStart=this.indexSize,t._attributeStart=this.attributeSize,t._batcher=this,this.indexSize+=t.indexSize,this.attributeSize+=t.attributeSize*this.vertexSize}checkAndUpdateTexture(t,e){let o=t._batch.textures.ids[e._source.uid];return!o&&o!==0?!1:(t._textureId=o,t.texture=e,!0)}updateElement(t){this.dirty=!0;let e=this.attributeBuffer;t.packAsQuad?this.packQuadAttributes(t,e.float32View,e.uint32View,t._attributeStart,t._textureId):this.packAttributes(t,e.float32View,e.uint32View,t._attributeStart,t._textureId)}break(t){let e=this._elements;if(!e[this.elementStart])return;let o=Pt(),i=o.textures;i.clear();let a=e[this.elementStart],u=N(a.blendMode,a.texture._source),s=a.topology;this.attributeSize*4>this.attributeBuffer.size&&this._resizeAttributeBuffer(this.attributeSize*4),this.indexSize>this.indexBuffer.length&&this._resizeIndexBuffer(this.indexSize);let c=this.attributeBuffer.float32View,f=this.attributeBuffer.uint32View,x=this.indexBuffer,h=this._batchIndexSize,d=this._batchIndexStart,g="startBatch",m=[],b=this.maxTextures;for(let v=this.elementStart;v<this.elementSize;++v){let n=e[v];e[v]=null;let l=n.texture._source,p=N(n.blendMode,l),S=u!==p||s!==n.topology;if(l._batchTick===y&&!S){n._textureId=l._textureBindLocation,h+=n.indexSize,n.packAsQuad?(this.packQuadAttributes(n,c,f,n._attributeStart,n._textureId),this.packQuadIndex(x,n._indexStart,n._attributeStart/this.vertexSize)):(this.packAttributes(n,c,f,n._attributeStart,n._textureId),this.packIndex(n,x,n._indexStart,n._attributeStart/this.vertexSize)),n._batch=o,m.push(n);continue}l._batchTick=y,(i.count>=b||S)&&(this._finishBatch(o,d,h-d,i,u,s,t,g,m),g="renderBatch",d=h,u=p,s=n.topology,o=Pt(),i=o.textures,i.clear(),m=[],++y),n._textureId=l._textureBindLocation=i.count,i.ids[l.uid]=i.count,i.textures[i.count++]=l,n._batch=o,m.push(n),h+=n.indexSize,n.packAsQuad?(this.packQuadAttributes(n,c,f,n._attributeStart,n._textureId),this.packQuadIndex(x,n._indexStart,n._attributeStart/this.vertexSize)):(this.packAttributes(n,c,f,n._attributeStart,n._textureId),this.packIndex(n,x,n._indexStart,n._attributeStart/this.vertexSize))}i.count>0&&(this._finishBatch(o,d,h-d,i,u,s,t,g,m),d=h,++y),this.elementStart=this.elementSize,this._batchIndexStart=d,this._batchIndexSize=h}_finishBatch(t,e,o,i,a,u,s,c,f){t.gpuBindGroup=null,t.bindGroup=null,t.action=c,t.batcher=this,t.textures=i,t.blendMode=a,t.topology=u,t.start=e,t.size=o,t.elements=f,++y,this.batches[this.batchIndex++]=t,s.add(t)}finish(t){this.break(t)}ensureAttributeBuffer(t){t*4<=this.attributeBuffer.size||this._resizeAttributeBuffer(t*4)}ensureIndexBuffer(t){t<=this.indexBuffer.length||this._resizeIndexBuffer(t)}_resizeAttributeBuffer(t){let e=Math.max(t,this.attributeBuffer.size*2),o=new R(e);V(this.attributeBuffer.rawBinaryData,o.rawBinaryData),this.attributeBuffer=o}_resizeIndexBuffer(t){let e=this.indexBuffer,o=Math.max(t,e.length*1.5);o+=o%2;let i=o>65535?new Uint32Array(o):new Uint16Array(o);if(i.BYTES_PER_ELEMENT!==e.BYTES_PER_ELEMENT)for(let a=0;a<e.length;a++)i[a]=e[a];else V(e.buffer,i.buffer);this.indexBuffer=i}packQuadIndex(t,e,o){t[e]=o+0,t[e+1]=o+1,t[e+2]=o+2,t[e+3]=o+0,t[e+4]=o+2,t[e+5]=o+3}packIndex(t,e,o,i){let a=t.indices,u=t.indexSize,s=t.indexOffset,c=t.attributeOffset;for(let f=0;f<u;f++)e[o++]=i+a[f+s]-c}destroy(t={}){if(this.batches!==null){for(let e=0;e<this.batchIndex;e++)zt(this.batches[e]);this.batches=null,this.geometry.destroy(!0),this.geometry=null,t.shader&&(this.shader?.destroy(),this.shader=null);for(let e=0;e<this._elements.length;e++)this._elements[e]&&(this._elements[e]._batch=null);this._elements=null,this.indexBuffer=null,this.attributeBuffer.destroy(),this.attributeBuffer=null}}};Tt.defaultOptions={maxTextures:null,attributesInitialSize:4,indicesInitialSize:6};var Gt=Tt;var Xt=new Float32Array(1),Yt=new Uint32Array(1),M=class extends Z{constructor(){let e=new C({data:Xt,label:"attribute-batch-buffer",usage:A.VERTEX|A.COPY_DST,shrinkToFit:!1}),o=new C({data:Yt,label:"index-batch-buffer",usage:A.INDEX|A.COPY_DST,shrinkToFit:!1}),i=24;super({attributes:{aPosition:{buffer:e,format:"float32x2",stride:i,offset:0},aUV:{buffer:e,format:"float32x2",stride:i,offset:8},aColor:{buffer:e,format:"unorm8x4",stride:i,offset:16},aTextureIdAndRound:{buffer:e,format:"uint16x2",stride:i,offset:20}},indexBuffer:o})}};var Mt={};function Ct(r){let t=Mt[r];if(t)return t;let e=new Int32Array(r);for(let o=0;o<r;o++)e[o]=o;return t=Mt[r]=new X({uTextures:{value:e,type:"i32",size:r}},{isStatic:!0}),t}var z=class extends et{constructor(t){let e=xt({name:"batch",bits:[gt,bt(t),Bt]}),o=pt({name:"batch",bits:[vt,St(t),_t]});super({glProgram:e,gpuProgram:o,resources:{batchSamplers:Ct(t)}}),this.maxTextures=t}};var T=null,Rt=class Et extends Gt{constructor(t){super(t),this.geometry=new M,this.name=Et.extension.name,this.vertexSize=6,T??(T=new z(t.maxTextures)),this.shader=T}packAttributes(t,e,o,i,a){let u=a<<16|t.roundPixels&65535,s=t.transform,c=s.a,f=s.b,x=s.c,h=s.d,d=s.tx,g=s.ty,{positions:m,uvs:b}=t,v=t.color,n=t.attributeOffset,B=n+t.attributeSize;for(let l=n;l<B;l++){let p=l*2,S=m[p],W=m[p+1];e[i++]=c*S+x*W+d,e[i++]=h*W+f*S+g,e[i++]=b[p],e[i++]=b[p+1],o[i++]=v,o[i++]=u}}packQuadAttributes(t,e,o,i,a){let u=t.texture,s=t.transform,c=s.a,f=s.b,x=s.c,h=s.d,d=s.tx,g=s.ty,m=t.bounds,b=m.maxX,v=m.minX,n=m.maxY,B=m.minY,l=u.uvs,p=t.color,S=a<<16|t.roundPixels&65535;e[i+0]=c*v+x*B+d,e[i+1]=h*B+f*v+g,e[i+2]=l.x0,e[i+3]=l.y0,o[i+4]=p,o[i+5]=S,e[i+6]=c*b+x*B+d,e[i+7]=h*B+f*b+g,e[i+8]=l.x1,e[i+9]=l.y1,o[i+10]=p,o[i+11]=S,e[i+12]=c*b+x*n+d,e[i+13]=h*n+f*b+g,e[i+14]=l.x2,e[i+15]=l.y2,o[i+16]=p,o[i+17]=S,e[i+18]=c*v+x*n+d,e[i+19]=h*n+f*v+g,e[i+20]=l.x3,e[i+21]=l.y3,o[i+22]=p,o[i+23]=S}_updateMaxTextures(t){this.shader.maxTextures!==t&&(T=new z(t),this.shader=T)}destroy(){this.shader=null,super.destroy()}};Rt.extension={type:[Q.Batcher],name:"default"};var tr=Rt;var wt=class{constructor(t){this.items=Object.create(null);let{renderer:e,type:o,onUnload:i,priority:a,name:u}=t;this._renderer=e,e.gc.addResourceHash(this,"items",o,a??0),this._onUnload=i,this.name=u}add(t){return this.items[t.uid]?!1:(this.items[t.uid]=t,t.once("unload",this.remove,this),t._gcLastUsed=this._renderer.gc.now,!0)}remove(t,...e){if(!this.items[t.uid])return;let o=t._gpuData[this._renderer.uid];o&&(this._onUnload?.(t,...e),t.off("unload",this.remove,this),o.destroy(),t._gpuData[this._renderer.uid]=null,this.items[t.uid]=null)}removeAll(...t){Object.values(this.items).forEach(e=>e&&this.remove(e,...t))}destroy(...t){this.removeAll(...t),this.items=Object.create(null),this._renderer=null,this._onUnload=null}};export{E as a,w as b,k as c,it as d,$ as e,nt as f,st as g,ct as h,lt as i,ft as j,ht as k,dt as l,ue as m,mt as n,pt as o,xt as p,vt as q,gt as r,St as s,bt as t,_t as u,Bt as v,V as w,It as x,Wt as y,N as z,At as A,yt as B,U as C,F as D,Gt as E,M as F,Ct as G,z as H,tr as I,wt as J};
