import {needsLocalDecode} from './local-audio.mjs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { existsSync } from 'node:fs';
import path from 'node:path';
import {parseLyrics,playbackLyricTimeline} from './lyrics.mjs';
import {checkRoundSelection,nextQueueTrack} from '../public/shuffle-cycle.mjs';

export class NativePlayer {
  constructor({root, dataRoot, port, lookupTrack, onQuit,prepareLocal,probeLocal=false,readLyrics,readPlayback=()=>null,writePlayback=()=>{},noRepeat=false}) {
    Object.assign(this,{root,dataRoot,port,lookupTrack,onQuit,prepareLocal,probeLocal,readLyrics,readPlayback,writePlayback});
    this.noRepeat=noRepeat;this.seen=new Set();this.lastSaved=0;this.insertions=[];this.upNext=[];
    this.enabled = process.platform === 'win32' && process.env.MINELINK_NATIVE === '1';
    this.ready = false; this.ownerId = null; this.queue = []; this.repeat = 0; this.shuffle = false;
    this.state = {trackId:null,paused:true,opened:false,position:0,duration:0,volume:.8,uiVisible:false,uiProcesses:0,uiBytes:0,hostBytes:0};
  }
  start() {
    if (!this.enabled) return;
    if(globalThis.minelinkNativeBridge){this.bridge=globalThis.minelinkNativeBridge;this.bridge.connect(event=>this.receive(event));return;}
    const executable = path.join(this.root,'native','MineLink.Host.exe');
    if (!existsSync(executable)) { this.enabled = false; console.error('Native player binary missing. Run native/Build.ps1.'); return; }
    const args = [this.root,`http://127.0.0.1:${this.port}`,this.dataRoot];
    if (process.env.MINELINK_HEADLESS === '1') args.push('--headless');
    this.child = spawn(executable,args,{windowsHide:true,stdio:['pipe','pipe','pipe']});
    createInterface({input:this.child.stdout}).on('line',line=>{
      let event; try { event = JSON.parse(line); } catch { return; }
      this.receive(event);
    });
    this.child.stderr.on('data',chunk=>console.error('Native player:',chunk.toString().slice(0,500)));
    this.child.on('error',e=>{this.ready=false;this.enabled=false;console.error('Native player failed:',e.code);});
    this.child.on('exit',()=>{ this.ready=false;this.enabled=false;this.state={...this.state,paused:true,uiVisible:false,uiProcesses:0,uiBytes:0};if(!this.closing)this.onQuit(); });
    this.child.stdin.on('error',()=>{});
  }
  receive(event) {
      if (event.type === 'ready') {
        this.ready = true;
        if (process.env.MINELINK_START_UI === '1') this.send({type:'show'});
      } else if (event.type === 'state') { if(this.preparing)return; if((event.generation||0)<(this.generation||0))return;const changed=this.state.paused!==event.paused;this.state = {...event,updated:Number.isFinite(event.sampledAt)?Math.min(Date.now(),event.sampledAt):Date.now()};if(this.state.opened)this.save(changed); }
      else if (event.type === 'ended') { if (event.trackId === this.state.trackId&&(event.generation===undefined||event.generation===this.generation)) this.advance(1,true); }
      else if (event.type === 'action') {
        if(event.action?.startsWith('mode-')){this.shuffle=event.action==='mode-shuffle';this.repeat=event.action==='mode-single'?2:0;this.save(true);}
        else if (event.action === 'quit') this.onQuit();
        else if (event.action === 'next') this.advance(1);
        else if (event.action === 'previous') this.advance(-1);
        else if(event.action==='seek'&&Number.isFinite(event.position)&&this.state.trackId){const position=Math.max(0,Math.min(this.state.duration||0,event.position));this.send({type:'seek',position});this.state={...this.state,position,updated:Date.now()};this.save(true);}
        else if(['seek-forward','seek-back'].includes(event.action)){const position=Math.max(0,Math.min(this.state.duration||Infinity,this.view(this.ownerId).position+(event.action==='seek-forward'?5:-5)));this.send({type:'seek',position});this.state={...this.state,position,updated:Date.now()};this.save(true);}
        else if (event.action === 'toggle' && this.state.trackId) {
          if(!this.state.paused)this.send({type:'pause'});
          else try{this.resume();}catch(error){if(error.status!==409)throw error;}
        }
        else if (event.action === 'set-volume' && Number.isFinite(event.volume)) {const volume=Math.max(0,Math.min(1,event.volume));this.state.volume=volume;this.send({type:'volume',volume});this.save(true);}
        else if (['volume-up','volume-down'].includes(event.action)) {const volume=Math.max(0,Math.min(1,this.state.volume+(event.action === 'volume-up' ? 0.05 : -0.05)));this.state.volume=volume;this.send({type:'volume',volume});this.save(true);}
      } else if (event.type === 'hostError') this.shellError = event.message;
  }
  send(command) {
    if(this.preparing&&['play','pause','seek','volume'].includes(command.type)){
      if(command.type==='play'||command.type==='pause')this.state.paused=command.type==='pause';
      if(command.type==='seek')this.state.position=command.position;
      if(command.type==='volume')this.state.volume=command.volume;
      return true;
    }
    if(this.bridge)return this.bridge.send(command);
    if (!this.ready || this.child?.stdin.destroyed) return false;
    this.child.stdin.write(JSON.stringify(command)+'\n'); return true;
  }
  view(uid) {
    const own = !this.ownerId || this.ownerId === uid;
    const s = {...this.state};
    if(s.opened&&!s.paused&&s.advancing!==false&&s.updated)s.position=Math.min(s.duration||Infinity,s.position+Math.max(0,Date.now()-s.updated)/1000);
    return {available:this.enabled,ready:this.ready,occupied:!own,trackId:own?s.trackId:null,generation:s.generation,paused:own?s.paused:true,position:own?s.position:0,duration:own?s.duration:0,volume:own?s.volume:.8,opened:own?s.opened:false,error:own?s.error:null,queue:own?this.queue:[],seen:own?[...this.seen]:[],repeat:own?this.repeat:0,shuffle:own?this.shuffle:false,desktopLyrics:Boolean(s.desktopLyrics),uiVisible:s.uiVisible,advancing:s.advancing,sampledAt:Date.now(),updated:s.updated};
  }
  save(force=false){
    if(this.closing||!this.ownerId||!this.state.trackId||(!force&&Date.now()-this.lastSaved<3000))return;
    this.writePlayback(this.ownerId,{trackId:this.state.trackId,position:this.view(this.ownerId).position,paused:this.state.paused,volume:this.state.volume,queue:this.queue,repeat:this.repeat,shuffle:this.shuffle,noRepeat:this.noRepeat,seen:[...this.seen],insertions:this.insertions,upNext:this.upNext});
    this.lastSaved=Date.now();
  }
  restore(uid){
    if(!this.ready||this.ownerId)return;
    const saved=this.readPlayback(uid);if(!saved)return;
    this.repeat=[0,1,2].includes(saved.repeat)?saved.repeat:0;this.shuffle=Boolean(saved.shuffle);
    this.seen=new Set(this.noRepeat&&saved.noRepeat===true&&Array.isArray(saved.seen)?saved.seen:[]);
    const queue=(saved.queue||[]).filter(id=>Boolean(this.lookupTrack(uid,id)));
    const id=this.lookupTrack(uid,saved.trackId)?saved.trackId:queue[0];
    // A fresh launch restores context, never starts sound without an explicit play.
    this.upNext=Array.isArray(saved.upNext)?saved.upNext.slice(0,100):[];
    this.insertions=Array.isArray(saved.insertions)?saved.insertions.slice(-50):[];
    if(id)this.load(uid,id,queue,{preserveInsertions:true,position:Math.max(0,Number(saved.position)||0),paused:true,volume:saved.volume??.8});
  }
  load(uid,id,queue,options={}) {
    const track = this.lookupTrack(uid,id);
    if (!track) throw Object.assign(new Error('找不到这首歌'),{status:404});
    let seen=this.seen;
    if(this.ownerId!==uid){this.save(true);const saved=this.readPlayback(uid);seen=new Set(this.noRepeat&&saved?.noRepeat===true?saved.seen||[]:[]);}
    const single=(options.repeat??this.repeat)===2&&!(options.shuffle??this.shuffle);
    if(!options.preserveInsertions&&this.noRepeat&&!single&&seen.has(id))
      checkRoundSelection([...new Set([...(this.ownerId===uid?this.queue:[]),...(queue||[])])].filter(key=>this.lookupTrack(uid,key)),seen,id);
    if(!options.preserveInsertions){this.insertions=[];this.upNext=[];}
    this.ownerId = uid;
    this.seen=seen;
    if (queue) this.queue = [...new Set(queue)].filter(key=>Boolean(this.lookupTrack(uid,key)));
    if (!this.queue.includes(id)) this.queue.unshift(id);
    this.repeat = options.repeat ?? this.repeat; this.shuffle = options.shuffle ?? this.shuffle;
    if(this.shuffle)this.repeat=0;
    if(this.noRepeat)this.seen.add(id);
    const volume = options.volume ?? this.state.volume;
    this.decodeController?.abort();this.preparing=false;
    const generation=this.generation=(this.generation||0)+1;
    this.state = {...this.state,trackId:id,paused:Boolean(options.paused),opened:false,position:options.position||0,duration:0,error:null,volume,updated:Date.now()};
    this.state.generation=generation;
    const file=track.local_path||path.join(this.dataRoot,'music',track.hash+track.ext);
    const command={type:'load',trackId:id,title:track.title,generation,path:file,volume,lyrics:playbackLyricTimeline(parseLyrics(track.lyrics||''),{lineOnly:!track.online,track}),position:options.position||0,paused:Boolean(options.paused)};
    let loadSent=false;
    const sendLoad=payload=>{loadSent=true;this.send(payload);};
    if(!track.online&&this.readLyrics&&track.lyrics)this.readLyrics(track).then(lines=>{
      if(!lines||this.closing||generation!==this.generation||this.lookupTrack(uid,id)?.lyrics!==track.lyrics)return;
      command.lyrics=lines;
      if(loadSent)this.send({type:'lyrics',lyrics:lines});
    }).catch(()=>{});
    if(this.prepareLocal&&!track.online&&(this.probeLocal||needsLocalDecode(track))){
      this.send({type:'stop'});this.preparing=true;
      const controller=this.decodeController=new AbortController();
      this.prepareLocal(track,file,controller.signal).then(prepared=>{
        if(controller.signal.aborted||generation!==this.generation||this.closing)return;
        this.preparing=false;sendLoad({...command,path:prepared,position:this.state.position,paused:this.state.paused,volume:this.state.volume});
      }).catch(error=>{
        if(controller.signal.aborted||generation!==this.generation||this.closing)return;
        this.preparing=false;this.state={...this.state,paused:true,opened:false,error:error.message};
      });
    }else sendLoad(command);
    this.save(true);
  }
  enqueue(uid,id){
    if(this.ownerId&&this.ownerId!==uid)throw Object.assign(new Error('不能控制其他账号的播放'),{status:403});
    if(!this.lookupTrack(uid,id))throw Object.assign(new Error('找不到这首歌'),{status:404});
    if(!this.state.trackId)return this.load(uid,id,[id],{paused:true});
    this.upNext=[id,...this.upNext.filter(key=>key!==id)].slice(0,100);this.save(true);
  }
  append(uid,id){
    if(this.ownerId&&this.ownerId!==uid)throw Object.assign(new Error('不能控制其他账号的播放'),{status:403});
    if(!this.lookupTrack(uid,id))throw Object.assign(new Error('找不到这首歌'),{status:404});
    if(!this.state.trackId)return this.load(uid,id,[id],{paused:true});
    this.queue=[...this.queue.filter(key=>key!==id),id].slice(-2000);this.save(true);
  }
  remove(uid,id){
    if(this.ownerId&&this.ownerId!==uid)throw Object.assign(new Error('不能控制其他账号的播放'),{status:403});
    this.upNext=this.upNext.filter(key=>key!==id);
    this.insertions=this.insertions.filter(item=>item.id!==id);
    const wasCurrent=this.state.trackId===id;
    const previousQueue=[...this.queue];
    this.queue=this.queue.filter(key=>key!==id);
    if(wasCurrent){
      if(!this.queue.length)return this.stop();
      const next=nextQueueTrack(previousQueue.filter(key=>this.lookupTrack(this.ownerId,key)),this.seen,id,{shuffle:this.shuffle,repeat:this.repeat,direction:1,auto:false,noRepeat:this.noRepeat});
      const target=(next&&next!==id&&this.lookupTrack(this.ownerId,next))?next:this.queue[0];
      return this.load(this.ownerId,target,this.queue,{preserveInsertions:true});
    }
    this.save(true);
  }
  insert(uid,id) {
    if(!this.lookupTrack(uid,id))throw Object.assign(new Error('找不到这首歌'),{status:404});
    if(this.ownerId&&this.ownerId!==uid){const saved=this.readPlayback(uid)||{};return this.load(uid,id,[id,...(saved.queue||[])],{volume:saved.volume??.8,repeat:[0,1,2].includes(saved.repeat)?saved.repeat:0,shuffle:Boolean(saved.shuffle)});}
    if(!this.state.trackId)return this.load(uid,id,[id]);
    if(this.state.trackId===id)return this.resume(true);
    if(this.noRepeat&&this.repeat!==2&&this.seen.has(id))checkRoundSelection(this.queue.filter(key=>this.lookupTrack(uid,key)),this.seen,id);
    const baseQueue=[...this.queue],anchor=this.state.trackId;
    this.insertions.push({id,anchor,baseQueue});this.insertions=this.insertions.slice(-50);
    const queue=baseQueue.filter(key=>key!==id),index=queue.indexOf(anchor);
    queue.splice(index+1,0,id);this.load(uid,id,queue,{preserveInsertions:true});
  }
  advance(direction=1,auto=false) {
    if (!this.ownerId || !this.state.trackId) return;
    if(direction>0&&this.repeat!==2){while(this.upNext.length){const id=this.upNext.shift();if(this.lookupTrack(this.ownerId,id)&&(!this.noRepeat||!this.seen.has(id))){this.insert(this.ownerId,id);return;}}}
    let current=this.state.trackId;
    const insertion=this.insertions.at(-1);
    if(insertion?.id===this.state.trackId){
      if(direction<0&&!auto&&!this.shuffle&&(!this.noRepeat||this.repeat===2)){
        this.insertions.pop();
        if(this.lookupTrack(this.ownerId,insertion.anchor))return this.load(this.ownerId,insertion.anchor,insertion.baseQueue,{preserveInsertions:true});
      }else if(this.repeat===2&&!this.shuffle){
        return this.load(this.ownerId,this.state.trackId,this.queue,{preserveInsertions:true});
      }else{
        this.insertions.pop();this.queue=insertion.baseQueue;
        if(!this.shuffle)current=insertion.anchor;
      }
    }
    const queue = this.queue.filter(id=>this.lookupTrack(this.ownerId,id));
    if (!queue.length) return this.stop();
    const id=nextQueueTrack(queue,this.seen,current,{shuffle:this.shuffle,repeat:this.repeat,direction,auto,noRepeat:this.noRepeat});
    if(id===null){this.send({type:'pause'});return;}
    this.load(this.ownerId,id,queue,{preserveInsertions:true});
  }
  setNoRepeat(value){
    if(this.noRepeat===value)return;
    this.noRepeat=value;this.seen=new Set(value&&this.state.trackId?[this.state.trackId]:[]);
    this.save(true);
  }
  resume(restartFinished=false){
    const {trackId,duration,position}=this.state;
    const finished=trackId&&duration>0&&position>=duration-.15;
    if(finished&&(restartFinished||this.noRepeat&&this.repeat!==2)){
      if(this.noRepeat&&this.repeat!==2)
        checkRoundSelection(this.queue.filter(key=>this.lookupTrack(this.ownerId,key)),this.seen,trackId);
      return this.load(this.ownerId,trackId,this.queue,{preserveInsertions:true});
    }
    if(restartFinished&&(this.state.error||!this.state.opened))
      return this.load(this.ownerId,trackId,this.queue,{preserveInsertions:true});
    return this.send({type:'play'});
  }
  stop() { this.decodeController?.abort();this.preparing=false;this.save(true);this.send({type:'stop'}); this.ownerId=null;this.queue=[];this.insertions=[];this.upNext=[];this.seen.clear();this.state={...this.state,trackId:null,paused:true,position:0,duration:0}; }
  close() { this.decodeController?.abort();this.preparing=false;this.save(true);this.closing=true;this.send({type:'quit'}); this.child?.stdin.end(); }
  stats() {
    this.send({type:'stats'});
    if(this.bridge)return this.bridge.stats();
    const m = process.memoryUsage(), s = this.state;
    const mb = bytes=>Math.round((bytes||0)/1048576*10)/10;
    const cpu=process.cpuUsage();
    return { serviceMB:mb(m.rss),audioMB:mb(s.hostBytes),interfaceMB:mb(s.uiBytes),totalMB:mb(s.appBytes||m.rss+(s.hostBytes||0)+(s.uiBytes||0)),totalProcesses:s.appProcesses||(1+(this.child?.pid?1:0)+(s.uiProcesses||0)),totalSampledAt:s.appSample||s.updated||null,cpuMS:(cpu.user+cpu.system)/1000+(s.hostCpuMS||0)+(s.uiCpuMS||0),uiProcesses:s.uiProcesses||0,uiPid:s.uiPid||0,hostPid:this.child?.pid||0,servicePid:process.pid,uiVisible:Boolean(s.uiVisible),native:this.enabled,nativeReady:this.ready,sampledAt:s.updated||null,note:'本应用进程树工作集合计，包含服务、音频核心、界面及导入临时进程；共享页可能重复计数，不包含系统共享音频服务'};
  }
}
