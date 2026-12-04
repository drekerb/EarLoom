import {stat} from 'node:fs/promises';
import path from 'node:path';

const quality = ['standard', 'exhigh', 'lossless', 'hires'];
const formatRank = ext => ['.flac','.wav','.ape','.alac','.aiff','.wv'].includes(ext) ? 1 : 0;

export function playlistActions(db, online, dataRoot) {
  const playlist = db.prepare('SELECT id FROM playlists WHERE user_id=? AND id=?');
  const track = db.prepare('SELECT * FROM tracks WHERE user_id=? AND id=?');
  const members = db.prepare('SELECT track_id FROM playlist_tracks WHERE playlist_id=?');
  const insert = db.prepare('INSERT OR IGNORE INTO playlist_tracks VALUES(?,?)');
  const remove = db.prepare('DELETE FROM playlist_tracks WHERE playlist_id=? AND track_id=?');
  const downloaded = db.prepare('SELECT id AS onlineId,downloaded_id AS trackId FROM online_tracks WHERE user_id=? AND downloaded_id IS NOT NULL');

  function versions(uid) {
    const byTrack = new Map(), byOnline = new Map();
    function remember(onlineId, id, level, codec) {
      if (!onlineId || !id) return;
      const rank = quality.indexOf(level);
      const local = byTrack.get(id) || {keys: new Set(), rank: -1, lossless: false};
      local.keys.add(onlineId);
      local.rank = Math.max(local.rank, rank);
      local.lossless ||= ['flac','alac','wav','ape'].includes(codec);
      byTrack.set(id, local);
      if(!byOnline.has(onlineId)) byOnline.set(onlineId,new Map());
      const variants=byOnline.get(onlineId);
      variants.set(id, Math.max(variants.get(id)??-1,rank));
    }
    for (const row of downloaded.all(uid)) remember(row.onlineId, row.trackId);
    for (const job of online.jobs.values()) {
      if (job.uid === uid && ['done','partial'].includes(job.state)) {
        remember(job.onlineId, job.trackId, job.level, job.audioCodec);
        if(job.provider==='apple'&&job.trackId&&job.localIds?.length===1) remember(job.trackId,job.localIds[0],'standard');
      }
    }
    return {byTrack,byOnline};
  }

  function place(uid, target, ids, source) {
    if (!playlist.get(uid,target) || (source && !playlist.get(uid,source))) throw Error('找不到所选自建歌单');
    if (source===target || !ids.length) throw Error('请选择歌曲和另一张目标歌单');
    const incoming=ids.map(id=>track.get(uid,id));
    if(incoming.some(row=>!row)) throw Error('所选歌曲已从音乐库移除，请刷新后重试');
    const sourceIds=source?new Set(members.all(source).map(row=>row.track_id)):null;
    const existing=members.all(target).map(row=>track.get(uid,row.track_id)).filter(Boolean);
    const {byTrack}=versions(uid);
    const keys=row=>[row.hash,...(byTrack.get(row.id)?.keys||[])];
    const index=new Map();
    for(const row of existing){
      for(const key of keys(row)){
        if(!index.has(key))index.set(key,new Set());
        index.get(key).add(row);
      }
    }
    const score=row=>10*(formatRank(row.ext)||Number(byTrack.get(row.id)?.lossless||false))+(byTrack.get(row.id)?.rank??-1);
    let added=0,replaced=0,skipped=0,moved=0;
    db.exec('BEGIN');
    try{
      for(const row of incoming){
        if(sourceIds&&!sourceIds.has(row.id)){skipped++;continue;}
        const matches=new Set(keys(row).flatMap(key=>[...(index.get(key)||[])]));
        const best=[...matches,row].reduce((a,b)=>score(b)>score(a)?b:a);
        for(const match of matches){
          if(match.id===best.id)continue;
          remove.run(target,match.id);
          for(const key of keys(match))index.get(key)?.delete(match);
        }
        if(!matches.has(best)){
          insert.run(target,best.id);
          if(matches.size)replaced++;else added++;
          for(const key of keys(best)){
            if(!index.has(key))index.set(key,new Set());
            index.get(key).add(best);
          }
        }else skipped++;
        if(source){remove.run(source,row.id);moved++;}
      }
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
    return {added,replaced,skipped,moved};
  }

  async function reusable(uid, id, level, format) {
    const variants=versions(uid).byOnline.get(id);
    for(const [localId,rank] of [...(variants||[])].sort((a,b)=>b[1]-a[1])){
      const row=track.get(uid,localId);
      if(!row || (format!=='auto'&&row.ext!=='.'+format))continue;
      const proven=rank>=0?rank:(formatRank(row.ext)?quality.indexOf('lossless'):quality.indexOf('standard'));
      if(proven<quality.indexOf(level))continue;
      const file=row.local_path||path.join(dataRoot,'music',row.hash+row.ext);
      if((await stat(file).catch(()=>null))?.isFile())return localId;
    }
  }
  return {place,reusable};
}
export const highestLevels = choices => [...choices].sort((a,b)=>quality.indexOf(b.level)-quality.indexOf(a.level))
  .filter(choice=>quality.includes(choice.level));
