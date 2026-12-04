export function installPointerParticles({enabled}){
  const canvas=document.createElement('canvas');canvas.className='pointer-particles';canvas.setAttribute('aria-hidden','true');
  const side=320,ratio=Math.min(devicePixelRatio||1,1.5);canvas.width=canvas.height=side*ratio;
  const ctx=canvas.getContext('2d',{alpha:true});if(!ctx)return;
  let particles=[],frame=0,last=0,spawned=0,x=0,y=0,px=0,py=0;
  const stop=()=>{cancelAnimationFrame(frame);frame=0;particles=[];canvas.remove();last=0;};
  const draw=now=>{
    frame=0;if(!enabled()||document.hidden||!document.hasFocus()){stop();return;}
    if(now-last<32){frame=requestAnimationFrame(draw);return;}last=now;
    canvas.style.left=(x-side/2)+'px';canvas.style.top=(y-side/2)+'px';
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,side,side);
    particles=particles.filter(p=>now-p.born<p.life);
    for(const p of particles){
      const age=(now-p.born)/p.life,angle=p.angle+age*p.spin,z=Math.sin(angle)*p.radius;
      const scale=260/(260-z),radius=p.radius*(1+age*.25);
      const sx=side/2+(p.x-x+Math.cos(angle)*radius)*scale,sy=side/2+(p.y-y+Math.sin(angle)*radius*.42-age*12)*scale;
      ctx.globalAlpha=(1-age)*.8;ctx.fillStyle=p.gold?'#e7ca8a':'#b8f1d6';
      ctx.beginPath();ctx.arc(sx,sy,p.size*scale,0,Math.PI*2);ctx.fill();
    }
    ctx.globalAlpha=1;
    if(particles.length)frame=requestAnimationFrame(draw);else stop();
  };
  const spawn=(event,burst=false)=>{
    if(!enabled()||document.hidden||event.pointerType==='touch')return;
    const now=performance.now();if(!burst&&now-spawned<32)return;spawned=now;
    px=x;py=y;x=event.clientX;y=event.clientY;
    const surface=event.target.closest('dialog[open]')||document.body;
    if(canvas.parentNode!==surface)surface.append(canvas);
    const count=burst?22:Math.min(5,2+Math.floor(Math.hypot(x-px,y-py)/25));
    for(let i=0;i<count;i++)particles.push({x,y,born:now,life:burst?1050:650,angle:Math.random()*Math.PI*2,spin:(burst?7:4)*(Math.random()>.5?1:-1),radius:10+Math.random()*(burst?85:43),size:.8+Math.random()*1.6,gold:Math.random()<.24});
    if(particles.length>72)particles.splice(0,particles.length-72);
    if(!frame)frame=requestAnimationFrame(draw);
  };
  document.addEventListener('pointermove',e=>spawn(e));document.addEventListener('pointerdown',e=>spawn(e,true));
  window.addEventListener('blur',stop);document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  return stop;
}
