/* Folia original lyric styles (AGPL-3.0), chthollyphile/folia-major. Source and attribution: vendor/folia. Isolated MineLink host adapter. */
import{y as i}from"./chunk-45JNDW7Y.mjs";import{v as l,w as m}from"./chunk-QVDA2KC7.mjs";var c={name:"local-uniform-bit",vertex:{header:`

            struct LocalUniforms {
                uTransformMatrix:mat3x3<f32>,
                uColor:vec4<f32>,
                uRound:f32,
            }

            @group(1) @binding(0) var<uniform> localUniforms : LocalUniforms;
        `,main:`
            vColor *= localUniforms.uColor;
            modelMatrix *= localUniforms.uTransformMatrix;
        `,end:`
            if(localUniforms.uRound == 1)
            {
                vPosition = vec4(roundPixels(vPosition.xy, globalUniforms.uResolution), vPosition.zw);
            }
        `}},p={...c,vertex:{...c.vertex,header:c.vertex.header.replace("group(1)","group(2)")}},x={name:"local-uniform-bit",vertex:{header:`

            uniform mat3 uTransformMatrix;
            uniform vec4 uColor;
            uniform float uRound;
        `,main:`
            vColor *= uColor;
            modelMatrix = uTransformMatrix;
        `,end:`
            if(uRound == 1.)
            {
                gl_Position.xy = roundPixels(gl_Position.xy, uResolution);
            }
        `}};var b={name:"texture-bit",vertex:{header:`

        struct TextureUniforms {
            uTextureMatrix:mat3x3<f32>,
        }

        @group(2) @binding(2) var<uniform> textureUniforms : TextureUniforms;
        `,main:`
            uv = (textureUniforms.uTextureMatrix * vec3(uv, 1.0)).xy;
        `},fragment:{header:`
            @group(2) @binding(0) var uTexture: texture_2d<f32>;
            @group(2) @binding(1) var uSampler: sampler;


        `,main:`
            outColor = textureSample(uTexture, uSampler, vUV);
        `}},v={name:"texture-bit",vertex:{header:`
            uniform mat3 uTextureMatrix;
        `,main:`
            uv = (uTextureMatrix * vec3(uv, 1.0)).xy;
        `},fragment:{header:`
        uniform sampler2D uTexture;


        `,main:`
            outColor = texture(uTexture, vUV);
        `}};function S(a,s){for(let r in a.attributes){let e=a.attributes[r],o=s[r];o?(e.format??(e.format=o.format),e.offset??(e.offset=o.offset),e.instance??(e.instance=o.instance)):l(`Attribute ${r} is not present in the shader, but is present in the geometry. Unable to infer attribute details.`)}f(a)}function f(a){let{buffers:s,attributes:r}=a,e={},o={};for(let u in s){let t=s[u];e[t.uid]=0,o[t.uid]=0}for(let u in r){let t=r[u];e[t.buffer.uid]+=m(t.format).stride}for(let u in r){let t=r[u];t.stride??(t.stride=e[t.buffer.uid]),t.start??(t.start=o[t.buffer.uid]),o[t.buffer.uid]+=m(t.format).stride}}var n=[];n[i.NONE]=void 0;n[i.DISABLED]={stencilWriteMask:0,stencilReadMask:0};n[i.RENDERING_MASK_ADD]={stencilFront:{compare:"equal",passOp:"increment-clamp"},stencilBack:{compare:"equal",passOp:"increment-clamp"}};n[i.RENDERING_MASK_REMOVE]={stencilFront:{compare:"equal",passOp:"decrement-clamp"},stencilBack:{compare:"equal",passOp:"decrement-clamp"}};n[i.MASK_ACTIVE]={stencilWriteMask:0,stencilFront:{compare:"equal",passOp:"keep"},stencilBack:{compare:"equal",passOp:"keep"}};n[i.INVERSE_MASK_ACTIVE]={stencilWriteMask:0,stencilFront:{compare:"not-equal",passOp:"keep"},stencilBack:{compare:"not-equal",passOp:"keep"}};export{c as a,p as b,x as c,b as d,v as e,S as f,n as g};
