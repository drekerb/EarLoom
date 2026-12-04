/* Folia original lyric styles (AGPL-3.0), chthollyphile/folia-major. Source and attribution: vendor/folia. Isolated MineLink host adapter. */
import{i as d}from"./chunk-OV7P4QXR.mjs";var p=t=>Math.min(1,Math.max(0,t)),M=(t,e,o)=>{let r=1-o;return 3*r*r*o*t+3*r*o*o*e+o*o*o},E=(t,e,o,r,n)=>{let s=p(n);if(s===0||s===1)return s;let i=0,c=1,a=s;for(let l=0;l<12;l+=1)M(t,o,a)<s?i=a:c=a,a=(i+c)/2;return M(e,r,a)},T=t=>E(.65,0,.35,1,t);var C=t=>t.animationIntensity==="calm"?.65:t.animationIntensity==="chaotic"?1.35:1,S=t=>t===1?1:1-Math.pow(2,-10*t),L=t=>Math.pow(2,-10*t)*Math.sin((t-.075)*(2*Math.PI)/.3)+1,W=(t,e)=>p((e-t.startTime)/Math.max(t.endTime-t.startTime,.001)),k=(t,e,o)=>S(p((o-t)/Math.max(e-t,.08))),j=(t,e=Math.random)=>t!=="decoration"?0:e()>.5?.5+e()*.8:-.5-e()*.8,G=(t,e,o,r,n)=>{if(t!=="support")return{x:0,y:0};let s=(Math.min(1,Math.max(0,n))*2-1)*r*.3,i=o+(e==="vertical"?0:Math.PI/2);return{x:Math.cos(i)*s,y:Math.sin(i)*s}},w=[{offset:-1,weight:1},{offset:-.5,weight:4},{offset:0,weight:6},{offset:.5,weight:4},{offset:1,weight:1}],X=(t,e,o,r,n=.12,s=96)=>{let i=Math.min(e,o),c=Math.max(e,o),a=Math.max(0,n);if(a===0||i===c)return r(Math.min(c,Math.max(i,t)));let l=w.map(({offset:m,weight:f})=>{let P=Math.min(c,Math.max(i,t+m*a));return{point:r(P),weight:f}}),u=l[2].point,h=Math.max(0,s)**2,g=0,b=0,v=0;return l.forEach(({point:m,weight:f})=>{(m.x-u.x)**2+(m.y-u.y)**2>h||(g+=m.x*f,b+=m.y*f,v+=f)}),{x:g/v,y:b/v}},B=(t,e,o=.35)=>{if(t.length===0)return[];let r=Math.max(.001,o),n=t.map(a=>{let l=Math.min(a.startTime,a.endTime),u=Math.max(a.startTime,a.endTime),h=e<l?l-e:e>u?e-u:0;return-(h*h)/(2*r*r)}),s=Math.max(...n),i=n.map(a=>Math.exp(a-s)),c=i.reduce((a,l)=>a+l,0);return i.map(a=>a/c)},z=(t,e)=>{let o=p(e);if(t==="tracking-ribbon"||t==="fragment-collage"||t==="quiet-tableau"||t==="poster-blocks")return o*.55+T(o)*.45;if(o<.18)return S(o/.18)*.22;if(o<.78)return .22+(o-.18)/.6*.56;let r=(o-.78)/.22;return .78+(1-(1-r)*(1-r))*.22},H=(t,e)=>{let o=p(e),r=z(t,o);return{"editorial-column":{x:-.055+r*.095,y:.025-r*.04,scale:.98+r*.07,rotation:-.006+r*.01},"type-impact":{x:-.035+r*.07,y:.018-r*.028,scale:1+(1-S(Math.min(o/.18,1)))*.22+r*.08,rotation:-.01+r*.016},"fragment-collage":{x:-.045+r*.085,y:.028-Math.sin(r*Math.PI)*.055,scale:.97+r*.09,rotation:-.014+r*.028},"tracking-ribbon":{x:-.16+r*.28,y:.05-r*.085,scale:.98+r*.07,rotation:.008-r*.014},"mask-reveal":{x:.035-r*.065,y:.1-r*.135,scale:.96+r*.12,rotation:-.006+r*.009},"poster-blocks":{x:-.012+r*.024,y:.008-r*.016,scale:.99+r*.025,rotation:-.0015+r*.003},"quiet-tableau":{x:-.022+r*.04,y:.014-r*.025,scale:1+r*.028,rotation:-.002+r*.003}}[t]},y=.006,D=.002,_=.0015,K=(t,e=0)=>{let o=t*Math.PI*2;return{x:(Math.sin(o*.13+e)*.65+Math.sin(o*.31+e*1.7)*.35)*y,y:(Math.cos(o*.11+e*2.3)*.65+Math.sin(o*.29+e*.9)*.35)*y,scale:Math.sin(o*.09+e*1.3)*D,rotation:Math.sin(o*.07+e*2.9)*_}},V=(t,e,o=1.2)=>o<=0?t>=e?1:0:T(p((t-e)/o)),Y=(t,e)=>{if(e<=0)return{x:0,y:0,rotation:0};let o=Math.sin(t*123.456)*Math.cos(t*789.123),r=Math.cos(t*345.678)*Math.sin(t*901.234),n=Math.sin(t*567.89);return{x:o*.02*e,y:r*.02*e,rotation:n*.005*e}};var O=`
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform vec4 uInputClamp;
uniform highp vec4 uOutputFrame;
uniform float uDistortion;
uniform float uDispersion;

vec2 screenToTextureUv(vec2 screenUv) {
    return screenUv * uOutputFrame.zw * uInputSize.zw;
}

vec4 sampleInside(vec2 uv) {
    if (uv.x < uInputClamp.x || uv.y < uInputClamp.y
        || uv.x > uInputClamp.z || uv.y > uInputClamp.w) {
        return vec4(0.0);
    }
    return texture(uTexture, uv);
}

void main(void) {
    vec2 screenUv = vTextureCoord * uInputSize.xy / max(uOutputFrame.zw, vec2(1.0));
    vec2 centered = screenUv - 0.5;
    float aspect = uOutputFrame.z / max(uOutputFrame.w, 1.0);
    centered.x *= aspect;

    float radiusSquared = dot(centered, centered);
    // Keep the low end subtle but leave enough headroom for the broad barrel warp in the
    // reference look; the UI/store expose this as a 0..2 amount.
    float curvature = uDistortion * 0.32;
    float radialScale = 1.0 - curvature * radiusSquared
        + curvature * 0.16 * radiusSquared * radiusSquared;
    vec2 lensCentered = centered * radialScale;
    lensCentered.x /= aspect;
    vec2 lensUv = lensCentered + 0.5;

    float radius = sqrt(radiusSquared);
    vec2 radialDirection = radius > 0.0001 ? centered / radius : vec2(0.0);
    float edgeWeight = smoothstep(0.12, 0.9, radius);
    vec2 dispersion = radialDirection * uDispersion * 0.012 * edgeWeight;
    dispersion.x /= aspect;

    vec4 center = sampleInside(screenToTextureUv(lensUv));
    vec4 redSample = sampleInside(screenToTextureUv(lensUv + dispersion));
    vec4 blueSample = sampleInside(screenToTextureUv(lensUv - dispersion));
    float alpha = max(center.a, max(redSample.a, blueSample.a));
    float coreWeight = 0.84 - clamp(uDispersion, 0.0, 1.0) * 0.18;
    vec3 core = center.rgb * coreWeight;
    vec3 separated = vec3(redSample.r, center.g, blueSample.b);
    // Keep a neutral core for thin MG strokes, then add the displaced channels as colored
    // fringes. Without this fallback, a one-pixel line can sample transparent red/blue texels
    // and become an unintended green-only stroke.
    vec3 color = max(core, separated);

    // Pixi render textures are premultiplied; the max channel values remain premultiplied.
    finalColor = vec4(color, alpha);
}
`,F=(t,e)=>{let o=new t.UniformGroup({uDistortion:{value:e.distortion,type:"f32"},uDispersion:{value:e.dispersion,type:"f32"}});return new t.Filter({glProgram:t.GlProgram.from({vertex:d,fragment:O,name:"sonnet-lens-distortion"}),resources:{lensUniforms:o},antialias:"on"})};var R=`
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform vec4 uInputClamp;
uniform float uAmount;

vec4 sampleInside(vec2 uv) {
    if (uv.x < uInputClamp.x || uv.y < uInputClamp.y
        || uv.x > uInputClamp.z || uv.y > uInputClamp.w) {
        return vec4(0.0);
    }
    return texture(uTexture, uv);
}

void main(void) {
    vec2 offset = vec2(0.9063, 0.4226) * uAmount * 3.0 * uInputSize.zw;
    vec4 redSample = sampleInside(vTextureCoord + offset);
    vec4 center = sampleInside(vTextureCoord);
    vec4 blueSample = sampleInside(vTextureCoord - offset);
    float alpha = max(center.a, max(redSample.a, blueSample.a));
    float coreWeight = 0.84 - clamp(uAmount, 0.0, 1.0) * 0.18;
    vec3 core = center.rgb * coreWeight;
    vec3 separated = vec3(redSample.r, center.g, blueSample.b);
    // Preserve a neutral core for thin strokes so transparent red/blue offset samples cannot
    // collapse a white MG line into an unintended green-only result.
    finalColor = vec4(max(core, separated), alpha);
}
`,U=`
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform float uAmount;

float dotScreen(vec2 fragCoord, float angle, float value, float cellSize) {
    float c = cos(angle);
    float s = sin(angle);
    vec2 rotated = mat2(c, s, -s, c) * fragCoord;
    float dist = length(fract(rotated / cellSize) - 0.5) * cellSize;
    float radius = sqrt(clamp(value, 0.0, 1.0)) * cellSize * 0.62;
    return 1.0 - smoothstep(radius - 1.2, radius + 1.2, dist);
}

void main(void) {
    vec4 color = texture(uTexture, vTextureCoord);
    if (color.a > 0.0) {
        color.rgb /= color.a;
    }
    float cellSize = 5.0;
    vec3 screened = vec3(
        dotScreen(gl_FragCoord.xy, radians(15.0), color.r, cellSize),
        dotScreen(gl_FragCoord.xy, radians(75.0), color.g, cellSize),
        dotScreen(gl_FragCoord.xy, radians(0.0), color.b, cellSize)
    );
    color.rgb = mix(color.rgb, screened, uAmount);
    color.rgb *= color.a;
    finalColor = color;
}
`,N=`
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uOutputFrame;
uniform float uAmount;
uniform float uPreserveAlpha;

void main(void) {
    vec4 color = texture(uTexture, vTextureCoord);
    // The filtered container uses a viewport-sized filterArea, so this recovers stable
    // 0..1 viewport coordinates instead of coordinates derived from lyric bounds.
    vec2 screenUv = vTextureCoord * uInputSize.xy / uOutputFrame.zw;
    vec2 centered = screenUv - 0.5;
    centered.x *= uOutputFrame.z / uOutputFrame.w;
    float vignette = clamp(smoothstep(0.52, 1.08, length(centered)) * uAmount * 0.6, 0.0, 1.0);
    finalColor = mix(color, vec4(0.0, 0.0, 0.0, mix(1.0, color.a, uPreserveAlpha)), vignette);
}
`,x=(t,e,o,r,n=!1)=>new t.Filter({glProgram:t.GlProgram.from({vertex:d,fragment:o,name:e}),resources:{printUniforms:new t.UniformGroup({uAmount:{value:r,type:"f32"},uPreserveAlpha:{value:n?1:0,type:"f32"}})},antialias:"on"}),A=(t,e)=>{let o=[];return e.rgbShift>0&&o.push(x(t,"sonnet-print-rgb-shift",R,e.rgbShift)),e.halftone>0&&o.push(x(t,"sonnet-print-halftone",U,e.halftone)),e.vignette>0&&o.push(x(t,"sonnet-print-vignette",N,e.vignette,e.preserveAlpha)),o};var I={rgbShift:0,halftone:0,vignette:0},ne=(t,e,o,r=!1)=>{if(o)return{glowStrength:0,glowAlpha:0,noise:0,contrast:0,glitchIntensity:0,lensDistortion:0,lensDispersion:0,printEffects:I};let n=e.typographyMotion*C(t),s=e.postProcessEnabled;return{glowStrength:2.8+n*1.8,glowAlpha:Math.min(.62,.28+n*.12),noise:s?e.postProcessGrain*.35:0,contrast:s?e.postProcessContrast*.5:0,glitchIntensity:1,lensDistortion:s?e.postProcessLensDistortion:0,lensDispersion:s?e.postProcessLensDispersion:0,printEffects:s?{rgbShift:e.postProcessRgbShift,halftone:e.postProcessHalftone,vignette:e.postProcessVignette,preserveAlpha:r}:I}},se=(t,e)=>{let o=new t.Container,r=[];if(e.glowStrength>0){let n=new t.BlurFilter({strength:e.glowStrength,quality:2,kernelSize:5,resolution:.75});o.filters=[n],o.alpha=e.glowAlpha,o.blendMode="screen",r.push(n)}return{layer:o,filters:r}},q=(t,e,o)=>{let r=[];if((e.lensDistortion>0||e.lensDispersion>0)&&r.push(F(t,{distortion:e.lensDistortion,dispersion:e.lensDispersion})),e.noise>0){let s=new t.NoiseFilter({noise:e.noise,seed:o%1e4/1e4,antialias:"on"});r.push(s)}if(e.contrast>0){let s=new t.ColorMatrixFilter;s.contrast(e.contrast,!1),s.antialias="on",r.push(s)}let n=A(t,e.printEffects);return n.length>0&&r.push(...n),r},ae=(t,e,o,r)=>{let n=q(t,o,r);return n.length>0&&(e.filters=n),n};export{p as a,T as b,C as c,S as d,L as e,W as f,k as g,j as h,G as i,X as j,B as k,H as l,K as m,V as n,Y as o,ne as p,se as q,q as r,ae as s};
