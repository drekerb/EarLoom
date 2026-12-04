// Draw uniformly from the songs not yet visited in this round.
export function drawUnplayed(queue,seen,current,random=Math.random){
  const ids=[...new Set(queue)];if(!ids.length)return null;
  if(current)seen.add(current);
  let remaining=ids.filter(id=>!seen.has(id));
  if(!remaining.length){
    seen.clear();remaining=ids.filter(id=>ids.length===1||id!==current);
  }
  const next=remaining[Math.min(remaining.length-1,Math.floor(random()*remaining.length))];
  seen.add(next);return next;
}

export function checkRoundSelection(queue,seen,id){
  if(!seen.has(id))return;
  if(queue.some(key=>!seen.has(key)))throw Object.assign(new Error('这首歌本轮已播放或跳过，请先播放本轮剩余歌曲'),{status:409});
  seen.clear();
}

export function nextQueueTrack(queue,seen,current,{shuffle,repeat,direction=1,auto=false,noRepeat=false},random=Math.random){
  if(!queue.length)return null;
  if(repeat===2&&!shuffle)return queue.includes(current)?current:queue[0];
  if(shuffle){
    if(noRepeat)return drawUnplayed(queue,seen,current,random);
    const choices=queue.length>1?queue.filter(id=>id!==current):queue;
    return choices[Math.min(choices.length-1,Math.floor(random()*choices.length))];
  }
  const currentIndex=queue.indexOf(current);
  const index=currentIndex<0?(direction>0?0:queue.length-1):currentIndex+direction;
  if(noRepeat){
    const remaining=new Set(queue.filter(id=>!seen.has(id)));
    if(remaining.size){
      for(let step=0;step<queue.length;step++){
        const id=queue[(index+step*direction+queue.length)%queue.length];
        if(remaining.has(id))return id;
      }
    }
    if(auto&&repeat===0)return null;
    seen.clear();
  }
  if(auto&&index>=queue.length&&repeat===0)return null;
  return queue[(index+queue.length)%queue.length];
}
