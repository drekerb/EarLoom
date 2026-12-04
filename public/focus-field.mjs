// Created only while the dedicated listening stage is open.
export function createFocusField(host){
 const canvas=document.createElement('canvas');canvas.className='focus-colour-field';canvas.setAttribute('aria-hidden','true');host.prepend(canvas);
 const gl=canvas.getContext('webgl',{alpha:false,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:false,powerPreference:'high-performance'});
 let palette=[[.2,.3,.27],[.09,.13,.2],[.43,.38,.3],[.25,.29,.34]],disposed=false,width=0,height=0;
 if(!gl){canvas.remove();return createFallback(host);}
 const vertex='attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
 const fragment=`precision highp float;
 uniform vec2 resolution,pointer;uniform float time,bass,energy,mid,treble,hit;uniform vec3 c0,c1,c2,c3;
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
 float fbm(vec2 p){float v=0.,a=.55;for(int i=0;i<4;i++){v+=noise(p)*a;p=mat2(1.6,1.2,-1.2,1.6)*p+vec2(3.2,7.1);a*=.5;}return v;}
 void main(){
  vec2 uv=gl_FragCoord.xy/resolution,aspect=vec2(resolution.x/resolution.y,1.);
  vec2 centered=uv;
  vec2 q=(centered-.5)*aspect+pointer*.018;
  float t=time*.13;
  vec2 warp=vec2(fbm(q*1.9+vec2(t*.37,-t*.22)),fbm(q*1.7+vec2(5.1-t*.26,t*.31)));
  vec2 flow=q+warp*.95+vec2(sin(q.y*2.8+t*.72),cos(q.x*2.1-t*.5))*.23;
  flow+=sin(vec2(q.y,q.x)*5.8-time*.65)*(bass*.0025);
  float a=fbm(flow*1.6+vec2(t*.17,-t*.23));
  float b=fbm(flow*2.2+vec2(6.3-t*.29,4.1+t*.19));
  float ribbon=sin(flow.x*2.8+flow.y*2.1+t*.8+b*4.);
  vec3 colour=mix(c0,c1,smoothstep(.23,.77,a));colour=mix(colour,c2,smoothstep(.37,.76,b)*.73);colour=mix(colour,c3,smoothstep(-.2,.9,ribbon)*.46);
  float light=.56+smoothstep(-.8,.7,ribbon)*.52+energy*.018;
  colour*=light;
  // The dot field belongs to the same moving surface as the coloured ribbons.
  vec2 grid=(uv*resolution.y+warp*10.+pointer*3.)/5.;vec2 cell=floor(grid);float radius=.13+noise(cell*.022+flow+t*.12)*.055;
  float dot=1.-smoothstep(radius-.035,radius+.035,length(fract(grid)-.5));
  float visibility=smoothstep(.32,.72,b+sin(flow.x*3.+t)*.12);
  colour=mix(colour,colour*.37,dot*(.10+visibility*.25));
  colour+=dot*visibility*vec3(.065,.06,.055)*(1.+treble*.4);
  float vignette=1.-.28*pow(length((uv-.5)*vec2(.9,1.)),1.4);
  colour*=vignette;colour+=(hash(gl_FragCoord.xy)-.5)/255.;
  gl_FragColor=vec4(clamp(colour,0.,1.),1.);
 }`;
 function compile(type,source){const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){const message=gl.getShaderInfoLog(shader);gl.deleteShader(shader);throw Error(message);}return shader;}
 let program,buffer,vs,fs;
 try{vs=compile(gl.VERTEX_SHADER,vertex);fs=compile(gl.FRAGMENT_SHADER,fragment);program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Focus field link failed');}
 catch{if(vs)gl.deleteShader(vs);if(fs)gl.deleteShader(fs);canvas.remove();gl.getExtension('WEBGL_lose_context')?.loseContext();return createFallback(host);}
 gl.useProgram(program);buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);const location=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,2,gl.FLOAT,false,0,0);
 const uniforms=Object.fromEntries(['resolution','pointer','time','bass','energy','mid','treble','hit','c0','c1','c2','c3'].map(name=>[name,gl.getUniformLocation(program,name)]));
 function resize(){const r=host.getBoundingClientRect(),ratio=Math.min(devicePixelRatio||1,1.5),w=Math.max(2,Math.round(r.width*ratio)),h=Math.max(2,Math.round(r.height*ratio));if(w!==width||h!==height){width=w;height=h;canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h);}}
 return{canvas,setPalette(colours){palette=colours.map(c=>c.map(v=>v/255));},draw(state){if(disposed||gl.isContextLost())return;resize();gl.useProgram(program);gl.uniform2f(uniforms.resolution,width,height);gl.uniform2f(uniforms.pointer,state.x||0,state.y||0);for(const name of ['time','bass','energy','mid','treble','hit'])gl.uniform1f(uniforms[name],state[name]||0);palette.forEach((c,i)=>gl.uniform3fv(uniforms['c'+i],c));gl.drawArrays(gl.TRIANGLES,0,6);},destroy(){if(disposed)return;disposed=true;gl.deleteBuffer(buffer);gl.deleteProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);gl.getExtension('WEBGL_lose_context')?.loseContext();canvas.width=canvas.height=1;canvas.remove();}};
}
function createFallback(host){
 const canvas=document.createElement('canvas');canvas.className='focus-colour-field';canvas.width=960;canvas.height=600;canvas.setAttribute('aria-hidden','true');host.prepend(canvas);const context=canvas.getContext('2d',{alpha:false});let palette=[[55,83,69],[25,43,38],[97,104,76],[67,78,88]];
 return{canvas,setPalette(value){palette=value;},draw(s){if(!context)return;context.fillStyle='#10131b';context.fillRect(0,0,960,600);palette.forEach((c,i)=>{const phase=s.time*.08+i*1.7,x=480+Math.sin(phase)*440,y=300+Math.cos(phase*.73)*280,g=context.createRadialGradient(x,y,0,x,y,650);g.addColorStop(0,'rgba('+c.join(',')+',.95)');g.addColorStop(1,'rgba('+c.join(',')+',0)');context.fillStyle=g;context.fillRect(0,0,960,600);});},destroy(){canvas.width=canvas.height=1;canvas.remove();}};
}
