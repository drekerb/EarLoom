/* Folia original lyric styles (AGPL-3.0), chthollyphile/folia-major. Source and attribution: vendor/folia. Isolated MineLink host adapter. */
import{a as L,b as _,c as R,d as O,f as h}from"./chunk-CTDRDQVX.mjs";import{a as l,d as I,e as B,k as d,u as N,v as k,w as C}from"./chunk-QVDA2KC7.mjs";var D={f32:4,i32:4,"vec2<f32>":8,"vec3<f32>":12,"vec4<f32>":16,"vec2<i32>":8,"vec3<i32>":12,"vec4<i32>":16,u32:4,"vec2<u32>":8,"vec3<u32>":12,"vec4<u32>":16,"mat2x2<f32>":32,"mat3x3<f32>":48,"mat4x4<f32>":64};function G(e){let t=e.map(a=>({data:a,offset:0,size:0})),r=16,o=0,n=0;for(let a=0;a<t.length;a++){let i=t[a];if(o=D[i.data.type],!o)throw new Error(`Unknown type ${i.data.type}`);i.data.size>1&&(o=Math.max(o,r)*i.data.size);let s=o===12?16:o;i.size=o;let c=n%r;c>0&&r-c<s?n+=(r-c)%16:n+=(o-c%o)%o,i.offset=n,n+=o}return n=Math.ceil(n/16)*16,{uboElements:t,size:n}}function M(e,t){let r=Math.max(D[e.data.type]/16,1),o=e.data.value.length/e.data.size,n=(4-o%4)%4,a=e.data.type.indexOf("i32")>=0?"dataInt32":"data";return`
        v = uv.${e.data.name};
        offset += ${t};

        arrayOffset = offset;

        t = 0;

        for(var i=0; i < ${e.data.size*r}; i++)
        {
            for(var j = 0; j < ${o}; j++)
            {
                ${a}[arrayOffset++] = v[t++];
            }
            ${n!==0?`arrayOffset += ${n};`:""}
        }
    `}function $(e){return R(e,O,M)}var A=class extends L{constructor(){super({createUboElements:G,generateUboSync:$})}};A.extension={type:[l.WebGLSystem],name:"ubo"};var p=class extends I{constructor(t,r){super(),this._resourceType="textureView",this._resourceId=B("resource"),this.source=t,this.viewDescriptor=r,this._onChange=this._onChange.bind(this),this._onDestroy=this._onDestroy.bind(this),this.source.on("change",this._onChange),this.source.on("destroy",this._onDestroy)}_onChange(){this.emit("change",this)}_onDestroy(){this.destroy()}get destroyed(){return this.source.destroyed}destroy(){this.source&&(this.source.off("change",this._onChange),this.source.off("destroy",this._onDestroy)),this.emit("destroy",this),this.removeAllListeners()}};function V(e,t){let r=[],o=[`
        var g = s.groups;
        var sS = r.shader;
        var p = s.glProgram;
        var ugS = r.uniformGroup;
        var resources;
    `],n=!1,a=0,i=t._getProgramData(e.glProgram);for(let c in e.groups){let f=e.groups[c];r.push(`
            resources = g[${c}].resources;
        `);for(let u in f.resources){let v=f.resources[u];if(v instanceof d)if(v.ubo){let m=e._uniformBindMap[c][Number(u)];r.push(`
                        sS.bindUniformBlock(
                            resources[${u}],
                            '${m}',
                            ${e.glProgram._uniformBlockData[m].index}
                        );
                    `)}else r.push(`
                        ugS.updateUniformGroup(resources[${u}], p, sD);
                    `);else if(v instanceof h){let m=e._uniformBindMap[c][Number(u)];r.push(`
                    sS.bindUniformBlock(
                        resources[${u}],
                        '${m}',
                        ${e.glProgram._uniformBlockData[m].index}
                    );
                `)}else if(v instanceof N||v instanceof p){let m=e._uniformBindMap[c][u],U=i.uniformData[m];U&&(n||(n=!0,o.push(`
                        var tS = r.texture;
                        `)),t._gl.uniform1i(U.location,a),r.push(`
                        tS.bind(resources[${u}], ${a});
                    `),a++)}}}let s=[...o,...r].join(`
`);return new Function("r","s","sD",s)}var w=class{},g=class{constructor(t,r){this.program=t,this.uniformData=r,this.uniformGroups={},this.uniformDirtyGroups={},this.uniformBlockBindings={}}destroy(){this.uniformData=null,this.uniformGroups=null,this.uniformDirtyGroups=null,this.uniformBlockBindings=null,this.program=null}};function T(e,t,r){let o=e.createShader(t);return e.shaderSource(o,r),e.compileShader(o),o}function x(e){let t=new Array(e);for(let r=0;r<t.length;r++)t[r]=!1;return t}function S(e,t){switch(e){case"float":return 0;case"vec2":return new Float32Array(2*t);case"vec3":return new Float32Array(3*t);case"vec4":return new Float32Array(4*t);case"int":case"uint":case"sampler2D":case"sampler2DArray":return 0;case"ivec2":return new Int32Array(2*t);case"ivec3":return new Int32Array(3*t);case"ivec4":return new Int32Array(4*t);case"uvec2":return new Uint32Array(2*t);case"uvec3":return new Uint32Array(3*t);case"uvec4":return new Uint32Array(4*t);case"bool":return!1;case"bvec2":return x(2*t);case"bvec3":return x(3*t);case"bvec4":return x(4*t);case"mat2":return new Float32Array([1,0,0,1]);case"mat3":return new Float32Array([1,0,0,0,1,0,0,0,1]);case"mat4":return new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])}return null}var y=null,H={FLOAT:"float",FLOAT_VEC2:"vec2",FLOAT_VEC3:"vec3",FLOAT_VEC4:"vec4",INT:"int",INT_VEC2:"ivec2",INT_VEC3:"ivec3",INT_VEC4:"ivec4",UNSIGNED_INT:"uint",UNSIGNED_INT_VEC2:"uvec2",UNSIGNED_INT_VEC3:"uvec3",UNSIGNED_INT_VEC4:"uvec4",BOOL:"bool",BOOL_VEC2:"bvec2",BOOL_VEC3:"bvec3",BOOL_VEC4:"bvec4",FLOAT_MAT2:"mat2",FLOAT_MAT3:"mat3",FLOAT_MAT4:"mat4",SAMPLER_2D:"sampler2D",INT_SAMPLER_2D:"sampler2D",UNSIGNED_INT_SAMPLER_2D:"sampler2D",SAMPLER_2D_SHADOW:"sampler2DShadow",SAMPLER_CUBE:"samplerCube",INT_SAMPLER_CUBE:"samplerCube",UNSIGNED_INT_SAMPLER_CUBE:"samplerCube",SAMPLER_CUBE_SHADOW:"samplerCubeShadow",SAMPLER_2D_ARRAY:"sampler2DArray",INT_SAMPLER_2D_ARRAY:"sampler2DArray",UNSIGNED_INT_SAMPLER_2D_ARRAY:"sampler2DArray",SAMPLER_2D_ARRAY_SHADOW:"sampler2DArrayShadow"},tt={float:"float32",vec2:"float32x2",vec3:"float32x3",vec4:"float32x4",int:"sint32",ivec2:"sint32x2",ivec3:"sint32x3",ivec4:"sint32x4",uint:"uint32",uvec2:"uint32x2",uvec3:"uint32x3",uvec4:"uint32x4",bool:"uint32",bvec2:"uint32x2",bvec3:"uint32x3",bvec4:"uint32x4"};function E(e,t){if(!y){let r=Object.keys(H);y={};for(let o=0;o<r.length;++o){let n=r[o];y[e[n]]=H[n]}}return y[t]}function j(e,t){let r=E(e,t);return tt[r]||"float32"}function W(e,t,r=!1){let o={},n=t.getProgramParameter(e,t.ACTIVE_ATTRIBUTES);for(let i=0;i<n;i++){let s=t.getActiveAttrib(e,i);if(s.name.startsWith("gl_"))continue;let c=j(t,s.type);o[s.name]={location:0,format:c,stride:C(c).stride,offset:0,instance:!1,start:0}}let a=Object.keys(o);if(r){a.sort((i,s)=>i>s?1:-1);for(let i=0;i<a.length;i++)o[a[i]].location=i,t.bindAttribLocation(e,i,a[i]);t.linkProgram(e)}else for(let i=0;i<a.length;i++)o[a[i]].location=t.getAttribLocation(e,a[i]);return o}function z(e,t){if(!t.ACTIVE_UNIFORM_BLOCKS)return{};let r={},o=t.getProgramParameter(e,t.ACTIVE_UNIFORM_BLOCKS);for(let n=0;n<o;n++){let a=t.getActiveUniformBlockName(e,n),i=t.getUniformBlockIndex(e,a),s=t.getActiveUniformBlockParameter(e,n,t.UNIFORM_BLOCK_DATA_SIZE);r[a]={name:a,index:i,size:s}}return r}function Y(e,t){let r={},o=t.getProgramParameter(e,t.ACTIVE_UNIFORMS);for(let n=0;n<o;n++){let a=t.getActiveUniform(e,n),i=a.name.replace(/\[.*?\]$/,""),s=!!a.name.match(/\[.*?\]$/),c=E(t,a.type);r[i]={name:i,index:n,type:c,size:a.size,isArray:s,value:S(c,a.size)}}return r}function K(e,t){let r=e.getShaderSource(t);if(r===null){console.error("PixiJS Error: Could not retrieve shader source (WebGL context may be lost).");return}let o=r.split(`
`).map((u,v)=>`${v}: ${u}`),n=e.getShaderInfoLog(t)??"",a=n.split(`
`),i={},s=a.map(u=>parseFloat(u.replace(/^ERROR\: 0\:([\d]+)\:.*$/,"$1"))).filter(u=>u&&!i[u]?(i[u]=!0,!0):!1),c=[""];s.forEach(u=>{o[u-1]=`%c${o[u-1]}%c`,c.push("background: #FF0000; color:#FFFFFF; font-size: 10px","font-size: 10px")});let f=o.join(`
`);c[0]=f,console.error(n),console.groupCollapsed("click to view full shader code"),console.warn(...c),console.groupEnd()}function J(e,t,r,o){e.getProgramParameter(t,e.LINK_STATUS)||(e.getShaderParameter(r,e.COMPILE_STATUS)||K(e,r),e.getShaderParameter(o,e.COMPILE_STATUS)||K(e,o),console.error("PixiJS Error: Could not initialize shader."),e.getProgramInfoLog(t)!==""&&console.warn("PixiJS Warning: gl.getProgramInfoLog()",e.getProgramInfoLog(t)))}function Z(e,t){let r=T(e,e.VERTEX_SHADER,t.vertex),o=T(e,e.FRAGMENT_SHADER,t.fragment),n=e.createProgram();e.attachShader(n,r),e.attachShader(n,o);let a=t.transformFeedbackVaryings;a&&(typeof e.transformFeedbackVaryings!="function"?k("TransformFeedback is not supported but TransformFeedbackVaryings are given."):e.transformFeedbackVaryings(n,a.names,a.bufferMode==="separate"?e.SEPARATE_ATTRIBS:e.INTERLEAVED_ATTRIBS)),e.linkProgram(n),e.getProgramParameter(n,e.LINK_STATUS)||J(e,n,r,o),t._attributeData=W(n,e,!/^[ \t]*#[ \t]*version[ \t]+300[ \t]+es[ \t]*$/m.test(t.vertex)),t._uniformData=Y(n,e),t._uniformBlockData=z(n,e),e.deleteShader(r),e.deleteShader(o);let i={};for(let c in t._uniformData){let f=t._uniformData[c];i[c]={location:e.getUniformLocation(n,c),value:S(f.type,f.size)}}return new g(n,i)}var b={textureCount:0,blockIndex:0},P=class{constructor(t){this._activeProgram=null,this._programDataHash=Object.create(null),this._shaderSyncFunctions=Object.create(null),this._renderer=t}contextChange(t){this._gl=t,this._programDataHash=Object.create(null),this._shaderSyncFunctions=Object.create(null),this._activeProgram=null}bind(t,r){if(this._setProgram(t.glProgram),r)return;b.textureCount=0,b.blockIndex=0;let o=this._shaderSyncFunctions[t.glProgram._key];o||(o=this._shaderSyncFunctions[t.glProgram._key]=this._generateShaderSync(t,this)),this._renderer.buffer.nextBindBase(!!t.glProgram.transformFeedbackVaryings),o(this._renderer,t,b)}updateUniformGroup(t){this._renderer.uniformGroup.updateUniformGroup(t,this._activeProgram,b)}bindUniformBlock(t,r,o=0){let n=this._renderer.buffer,a=this._getProgramData(this._activeProgram),i=t._bufferResource;i||this._renderer.ubo.updateUniformGroup(t);let s=t.buffer,c=n.updateBuffer(s),f=n.freeLocationForBufferBase(c);if(i){let{offset:v,size:m}=t;v===0&&m===s.data.byteLength?n.bindBufferBase(c,f):n.bindBufferRange(c,f,v)}else n.getLastBindBaseLocation(c)!==f&&n.bindBufferBase(c,f);let u=this._activeProgram._uniformBlockData[r].index;a.uniformBlockBindings[o]!==f&&(a.uniformBlockBindings[o]=f,this._renderer.gl.uniformBlockBinding(a.program,u,f))}_setProgram(t){if(this._activeProgram===t)return;this._activeProgram=t;let r=this._getProgramData(t);this._gl.useProgram(r.program)}_getProgramData(t){return this._programDataHash[t._key]||this._createProgramData(t)}_createProgramData(t){let r=t._key;return this._programDataHash[r]=Z(this._gl,t),this._programDataHash[r]}destroy(){for(let t of Object.keys(this._programDataHash))this._programDataHash[t].destroy();this._programDataHash=null,this._shaderSyncFunctions=null,this._activeProgram=null,this._renderer=null,this._gl=null}_generateShaderSync(t,r){return V(t,r)}resetState(){this._activeProgram=null}};P.extension={type:[l.WebGLSystem],name:"shader"};var X={f32:`if (cv !== v) {
            cu.value = v;
            gl.uniform1f(location, v);
        }`,"vec2<f32>":`if (cv[0] !== v[0] || cv[1] !== v[1]) {
            cv[0] = v[0];
            cv[1] = v[1];
            gl.uniform2f(location, v[0], v[1]);
        }`,"vec3<f32>":`if (cv[0] !== v[0] || cv[1] !== v[1] || cv[2] !== v[2]) {
            cv[0] = v[0];
            cv[1] = v[1];
            cv[2] = v[2];
            gl.uniform3f(location, v[0], v[1], v[2]);
        }`,"vec4<f32>":`if (cv[0] !== v[0] || cv[1] !== v[1] || cv[2] !== v[2] || cv[3] !== v[3]) {
            cv[0] = v[0];
            cv[1] = v[1];
            cv[2] = v[2];
            cv[3] = v[3];
            gl.uniform4f(location, v[0], v[1], v[2], v[3]);
        }`,i32:`if (cv !== v) {
            cu.value = v;
            gl.uniform1i(location, v);
        }`,"vec2<i32>":`if (cv[0] !== v[0] || cv[1] !== v[1]) {
            cv[0] = v[0];
            cv[1] = v[1];
            gl.uniform2i(location, v[0], v[1]);
        }`,"vec3<i32>":`if (cv[0] !== v[0] || cv[1] !== v[1] || cv[2] !== v[2]) {
            cv[0] = v[0];
            cv[1] = v[1];
            cv[2] = v[2];
            gl.uniform3i(location, v[0], v[1], v[2]);
        }`,"vec4<i32>":`if (cv[0] !== v[0] || cv[1] !== v[1] || cv[2] !== v[2] || cv[3] !== v[3]) {
            cv[0] = v[0];
            cv[1] = v[1];
            cv[2] = v[2];
            cv[3] = v[3];
            gl.uniform4i(location, v[0], v[1], v[2], v[3]);
        }`,u32:`if (cv !== v) {
            cu.value = v;
            gl.uniform1ui(location, v);
        }`,"vec2<u32>":`if (cv[0] !== v[0] || cv[1] !== v[1]) {
            cv[0] = v[0];
            cv[1] = v[1];
            gl.uniform2ui(location, v[0], v[1]);
        }`,"vec3<u32>":`if (cv[0] !== v[0] || cv[1] !== v[1] || cv[2] !== v[2]) {
            cv[0] = v[0];
            cv[1] = v[1];
            cv[2] = v[2];
            gl.uniform3ui(location, v[0], v[1], v[2]);
        }`,"vec4<u32>":`if (cv[0] !== v[0] || cv[1] !== v[1] || cv[2] !== v[2] || cv[3] !== v[3]) {
            cv[0] = v[0];
            cv[1] = v[1];
            cv[2] = v[2];
            cv[3] = v[3];
            gl.uniform4ui(location, v[0], v[1], v[2], v[3]);
        }`,bool:`if (cv !== v) {
            cu.value = v;
            gl.uniform1i(location, v);
        }`,"vec2<bool>":`if (cv[0] !== v[0] || cv[1] !== v[1]) {
            cv[0] = v[0];
            cv[1] = v[1];
            gl.uniform2i(location, v[0], v[1]);
        }`,"vec3<bool>":`if (cv[0] !== v[0] || cv[1] !== v[1] || cv[2] !== v[2]) {
            cv[0] = v[0];
            cv[1] = v[1];
            cv[2] = v[2];
            gl.uniform3i(location, v[0], v[1], v[2]);
        }`,"vec4<bool>":`if (cv[0] !== v[0] || cv[1] !== v[1] || cv[2] !== v[2] || cv[3] !== v[3]) {
            cv[0] = v[0];
            cv[1] = v[1];
            cv[2] = v[2];
            cv[3] = v[3];
            gl.uniform4i(location, v[0], v[1], v[2], v[3]);
        }`,"mat2x2<f32>":"gl.uniformMatrix2fv(location, false, v);","mat3x3<f32>":"gl.uniformMatrix3fv(location, false, v);","mat4x4<f32>":"gl.uniformMatrix4fv(location, false, v);"},q={f32:"gl.uniform1fv(location, v);","vec2<f32>":"gl.uniform2fv(location, v);","vec3<f32>":"gl.uniform3fv(location, v);","vec4<f32>":"gl.uniform4fv(location, v);","mat2x2<f32>":"gl.uniformMatrix2fv(location, false, v);","mat3x3<f32>":"gl.uniformMatrix3fv(location, false, v);","mat4x4<f32>":"gl.uniformMatrix4fv(location, false, v);",i32:"gl.uniform1iv(location, v);","vec2<i32>":"gl.uniform2iv(location, v);","vec3<i32>":"gl.uniform3iv(location, v);","vec4<i32>":"gl.uniform4iv(location, v);",u32:"gl.uniform1iv(location, v);","vec2<u32>":"gl.uniform2iv(location, v);","vec3<u32>":"gl.uniform3iv(location, v);","vec4<u32>":"gl.uniform4iv(location, v);",bool:"gl.uniform1iv(location, v);","vec2<bool>":"gl.uniform2iv(location, v);","vec3<bool>":"gl.uniform3iv(location, v);","vec4<bool>":"gl.uniform4iv(location, v);"};function Q(e,t){let r=[`
        var v = null;
        var cv = null;
        var cu = null;
        var t = 0;
        var gl = renderer.gl;
        var name = null;
    `];for(let o in e.uniforms){if(!t[o]){e.uniforms[o]instanceof d?e.uniforms[o].ubo?r.push(`
                        renderer.shader.bindUniformBlock(uv.${o}, "${o}");
                    `):r.push(`
                        renderer.shader.updateUniformGroup(uv.${o});
                    `):e.uniforms[o]instanceof h&&r.push(`
                        renderer.shader.bindBufferResource(uv.${o}, "${o}");
                    `);continue}let n=e.uniformStructures[o],a=!1;for(let i=0;i<_.length;i++){let s=_[i];if(n.type===s.type&&s.test(n)){r.push(`name = "${o}";`,_[i].uniform),a=!0;break}}if(!a){let s=(n.size===1?X:q)[n.type].replace("location",`ud["${o}"].location`);r.push(`
            cu = ud["${o}"];
            cv = cu.value;
            v = uv["${o}"];
            ${s};`)}}return new Function("ud","uv","renderer","syncData",r.join(`
`))}var F=class{constructor(t){this._cache={},this._uniformGroupSyncHash={},this._renderer=t,this.gl=null,this._cache={}}contextChange(t){this.gl=t}updateUniformGroup(t,r,o){let n=this._renderer.shader._getProgramData(r);(!t.isStatic||t._dirtyId!==n.uniformDirtyGroups[t.uid])&&(n.uniformDirtyGroups[t.uid]=t._dirtyId,this._getUniformSyncFunction(t,r)(n.uniformData,t.uniforms,this._renderer,o))}_getUniformSyncFunction(t,r){return this._uniformGroupSyncHash[t._signature]?.[r._key]||this._createUniformSyncFunction(t,r)}_createUniformSyncFunction(t,r){let o=this._uniformGroupSyncHash[t._signature]||(this._uniformGroupSyncHash[t._signature]={}),n=this._getSignature(t,r._uniformData,"u");return this._cache[n]||(this._cache[n]=this._generateUniformsSync(t,r._uniformData)),o[r._key]=this._cache[n],o[r._key]}_generateUniformsSync(t,r){return Q(t,r)}_getSignature(t,r,o){let n=t.uniforms,a=[`${o}-`];for(let i in n)a.push(i),r[i]&&a.push(r[i].type);return a.join("-")}destroy(){this._renderer=null,this._cache=null}};F.extension={type:[l.WebGLSystem],name:"uniformGroup"};export{D as a,G as b,M as c,$ as d,A as e,p as f,V as g,w as h,g as i,T as j,S as k,E as l,j as m,W as n,z as o,Y as p,J as q,Z as r,P as s,X as t,q as u,Q as v,F as w};
