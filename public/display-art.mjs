export function createCoverSession(random=Math.random){
  const current=new Map(),previous=new Map();
  return {
    begin(){current.clear();},
    reset(){current.clear();previous.clear();},
    pick(key,tracks,exclude){
      const candidates=[...new Map(tracks.filter(t=>t.cover&&t.id!==exclude?.id&&t.cover!==exclude?.cover).map(t=>[t.cover,t])).values()];
      const cached=current.get(key);if(cached&&candidates.some(t=>t.id===cached.id))return cached;
      let choices=candidates.filter(t=>t.cover!==previous.get(key));if(!choices.length)choices=candidates;
      const used=new Set([...current.values()].map(t=>t.cover));const fresh=choices.filter(t=>!used.has(t.cover));if(fresh.length)choices=fresh;
      if(!choices.length)return null;
      const chosen=choices[Math.min(choices.length-1,Math.floor(random()*choices.length))];
      current.set(key,chosen);previous.set(key,chosen.cover);return chosen;
    }
  };
}
