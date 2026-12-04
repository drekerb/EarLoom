import {createHash,randomBytes,randomUUID} from 'node:crypto';

const hash=token=>createHash('sha256').update(token).digest('hex');
const cookieToken=/^[a-f0-9]{64}$/;

export function desktopLibrary(db){
 db.exec(
  'CREATE TABLE IF NOT EXISTS desktop_library(slot INTEGER PRIMARY KEY CHECK(slot=1),user_id TEXT NOT NULL REFERENCES users(id),session_id TEXT NOT NULL)'
 );
 const saved=db.prepare('SELECT d.user_id,d.session_id FROM desktop_library d JOIN users u ON u.id=d.user_id WHERE d.slot=1');
 const user=db.prepare('SELECT id,guest FROM users WHERE id=?');
 const session=db.prepare('SELECT s.id,s.user_id,s.expires,u.guest FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=?');
 const findGuest=db.prepare('SELECT u.id FROM users u WHERE u.guest=1 ORDER BY (SELECT count(*) FROM tracks WHERE user_id=u.id) DESC,u.created DESC LIMIT 1');
 const set=db.prepare('INSERT INTO desktop_library VALUES(1,?,?) ON CONFLICT(slot) DO UPDATE SET user_id=excluded.user_id,session_id=excluded.session_id');
 const create=db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?)');
 const expire=db.prepare('UPDATE sessions SET expires=min(expires,?) WHERE id=?');

 function remember(token){
  if(!cookieToken.test(token||''))return false;
  const current=session.get(hash(token));
  if(!current||current.expires<=Date.now())return false;
  const prior=saved.get();
  if(prior?.session_id===current.id&&prior.user_id===current.user_id)return true;
  if(prior?.session_id&&prior.session_id!==current.id)expire.run(Date.now()+7*86400000,prior.session_id);
  db.prepare('UPDATE sessions SET expires=? WHERE id=?').run(Number.MAX_SAFE_INTEGER,current.id);
  set.run(current.user_id,current.id);
  return true;
 }

 function restore(token,preferred){
  const selected=cookieToken.test(token||'')?session.get(hash(token)):null;
  const prior=saved.get();
  const preferredGuest=preferred&&user.get(preferred);
  const current=selected&&selected.expires>Date.now()?selected:null;
  if(current&&(!current.guest||!preferredGuest?.guest||current.user_id===preferredGuest.id||prior?.session_id===current.id)){
   remember(token);
   return {token,guest:Boolean(current.guest)};
  }
  let uid=prior?.user_id||(preferredGuest?.guest?preferredGuest.id:null)||selected?.user_id||findGuest.get()?.id;
  if(!uid){
   uid=randomUUID();
   db.prepare('INSERT INTO users VALUES(?,NULL,NULL,?,1,?)').run(uid,'本机听众',Date.now());
  }
  const value=randomBytes(32).toString('hex'),id=hash(value),now=Date.now();
  if(prior)db.prepare('DELETE FROM sessions WHERE id=?').run(prior.session_id);
  create.run(id,uid,'Windows 电脑',now,now,Number.MAX_SAFE_INTEGER);
  set.run(uid,id);
  return {token:value,guest:Boolean(user.get(uid).guest)};
 }

 return {
  remember,restore,
  owns:id=>saved.get()?.session_id===id,
  forget:id=>db.prepare('DELETE FROM desktop_library WHERE session_id=?').run(id)
 };
}
