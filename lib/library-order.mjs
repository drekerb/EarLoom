import {randomInt} from 'node:crypto';
export function shuffledTracks(tracks,draw=n=>randomInt(n)){
 const mixed=[...tracks];for(let i=mixed.length-1;i>0;i--){const j=draw(i+1);[mixed[i],mixed[j]]=[mixed[j],mixed[i]];}
 const artist=t=>String(t.artist||'').normalize('NFKC').trim().toLowerCase(),groups=new Map(),result=[];
 for(const track of mixed){const key=artist(track);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(track);}
 const recent=[];while(groups.size){const cooldown=Math.min(5,groups.size-1),excluded=new Set(cooldown?recent.slice(-cooldown):[]),candidates=[...groups].filter(([key])=>!excluded.has(key)),total=candidates.reduce((n,[,items])=>n+items.length,0);let pick=draw(total),chosen=candidates[0];for(const candidate of candidates){pick-=candidate[1].length;if(pick<0){chosen=candidate;break;}}const [key,items]=chosen;result.push(items.pop());recent.push(key);if(recent.length>5)recent.shift();if(!items.length)groups.delete(key);}
 if(result.length>1&&result.every((t,i)=>t.id===tracks[i].id)){const other=result.findIndex((t,i)=>i>0&&artist(t)===artist(result[0]));if(other>0)[result[0],result[other]]=[result[other],result[0]];else result.reverse();}return result;
}
export class LibraryOrder{
 constructor(db){this.db=db;db.exec('CREATE TABLE IF NOT EXISTS library_order(user_id TEXT,track_id TEXT,position INTEGER,PRIMARY KEY(user_id,track_id))');}
 base(uid){return this.db.prepare('SELECT id FROM tracks WHERE user_id=? ORDER BY created DESC,id').all(uid).map(r=>r.id);}
 list(uid){return this.db.prepare('SELECT track_id FROM library_order WHERE user_id=? ORDER BY position').all(uid).map(r=>r.track_id);}
 ordered(uid){
  const all=this.base(uid),saved=this.list(uid),present=new Set(all),seen=new Set();
  return [...saved,...all].filter(id=>present.has(id)&&!seen.has(id)&&seen.add(id));
 }
 save(uid,ids){
  this.db.exec('BEGIN');
  try{this.db.prepare('DELETE FROM library_order WHERE user_id=?').run(uid);const put=this.db.prepare('INSERT INTO library_order VALUES(?,?,?)');ids.forEach((id,n)=>put.run(uid,id,n));this.db.exec('COMMIT');}catch(e){this.db.exec('ROLLBACK');throw e;}
 }
 move(uid,trackId,targetId,after){
  const ids=this.ordered(uid);
  if(trackId===targetId||!ids.includes(trackId)||!ids.includes(targetId)||typeof after!=='boolean')throw new Error('歌库已更新，请重新排序');
  ids.splice(ids.indexOf(trackId),1);
  ids.splice(ids.indexOf(targetId)+(after?1:0),0,trackId);
  this.save(uid,ids);
  return ids;
 }
 shuffle(uid){const tracks=this.db.prepare('SELECT id,artist FROM tracks WHERE user_id=? ORDER BY created DESC,id').all(uid),ids=shuffledTracks(tracks).map(t=>t.id);this.save(uid,ids);return ids;}
}
