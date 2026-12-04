import {DatabaseSync} from 'node:sqlite';
import {OnlineMusic} from './lib/online-music.mjs';
const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE tracks(id TEXT,user_id TEXT,title TEXT,artist TEXT)');const s=new OnlineMusic({db,root:process.cwd(),dataRoot:process.cwd(),origin:'http://127.0.0.1:4318'});s.retries=0;s.requestTimeout=12000;
for(const id of ['tx','mg','apple']){try{const r=await s.search('qa',id,'Taylor Swift');console.log(JSON.stringify({source:id,count:r.tracks.length,title:r.tracks[0]?.title,mode:r.tracks[0]?.playbackMode||'full'}));}catch(e){console.log(JSON.stringify({source:id,error:e.message}));}}
s.close();db.close();
