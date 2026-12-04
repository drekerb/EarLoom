// Presents the small subset of HTMLAudioElement used by the UI, while audio stays
// in the native process when the entire browser is released.
export class NativeAudio extends EventTarget {
  constructor({request,getMode,onError}) {
    super(); Object.assign(this,{request,getMode,onError});
    this.native=true;this.snapshot={paused:true,position:0,duration:0,trackId:null};this.received=Date.now();
    this._volume=.8;this._muted=false;this._src='';this.needLoad=false;this.running=false;this.mutation=0;
    this.visibility=()=>this.schedule();
    document.addEventListener('visibilitychange',this.visibility);window.addEventListener('focus',this.visibility);window.addEventListener('blur',this.visibility);
  }
  get paused(){return this.snapshot.paused;}
  get duration(){return this.snapshot.duration||0;}
  get currentTime(){ const elapsed=!this.paused && this.snapshot.opened && this.snapshot.advancing!==false ? (Date.now()-this.received)/1000 : 0;return Math.min(this.duration||Infinity,(this.snapshot.position||0)+elapsed); }
  set currentTime(value){this.pendingSeek={value,until:Date.now()+2500};this.snapshot.position=value;this.received=Date.now();this.command({action:'seek',position:value}).catch(this.onError);}
  get volume(){return this._volume;}
  set volume(value){this._volume=value;if(this.running)this.command({action:'volume',volume:this._muted?0:value}).catch(this.onError);}
  get muted(){return this._muted;}
  set muted(value){this._muted=Boolean(value);if(this.running)this.command({action:'volume',volume:this._muted?0:this._volume}).catch(this.onError);}
  get src(){return this._src;}
  set src(value){this._src=value;this.requestedId=value.match(/\/tracks\/([^/]+)\/audio/)?.[1]||null;this.needLoad=true;}
  get currentSrc(){return this._src;}
  removeAttribute(name){if(name==='src'){this._src='';this.requestedId=null;}}
  load(){if(!this._src)this.command({action:'stop'}).catch(this.onError);}
  async play(){
    if(this.needLoad&&this.requestedId){const mode=this.getMode();await this.command({action:'load',trackId:this.requestedId,queue:mode.queue.slice(0,2000),shuffle:mode.shuffle,repeat:mode.repeat,volume:this._muted?0:this._volume});this.needLoad=false;}
    else this.consume(await this.command({action:'play'}));
    await this.refresh();
  }
  pause(){return this.command({action:'pause'}).then(fresh=>this.consume(fresh)).catch(this.onError);}
  async command(input){this.mutation++;return this.request('/player',{method:'POST',body:JSON.stringify(input)});}
  consume(fresh){
    const previous=this.snapshot,now=Date.now(),current=this.currentTime;
    fresh={...fresh};
    const samePlayback=previous.trackId===fresh.trackId&&previous.generation===fresh.generation;
    if(samePlayback){
      if(this.pendingSeek&&now<this.pendingSeek.until&&Math.abs(fresh.position-this.pendingSeek.value)>2)return;
      if(this.pendingSeek)this.pendingSeek=null;
      else if(!previous.paused&&!fresh.paused&&fresh.opened&&!Number.isFinite(fresh.sampledAt))fresh.position=Math.max(current,fresh.position);
    }else this.pendingSeek=null;
    // The reply position is sampled on the server. Account for transit once,
    // and let authoritative samples correct drift instead of retaining it forever.
    if(Number.isFinite(fresh.sampledAt)&&!fresh.paused&&fresh.opened&&fresh.advancing!==false)fresh.position=Math.min(fresh.duration||Infinity,(fresh.position||0)+Math.max(0,Math.min(2000,now-fresh.sampledAt))/1000);
    this.snapshot=fresh;this.received=now;
    if(fresh.trackId){this._src='/api/tracks/'+fresh.trackId+'/audio';this.requestedId=fresh.trackId;}
    if(!this._muted&&fresh.volume!==undefined)this._volume=fresh.volume;
    if(!samePlayback)this.dispatchEvent(new Event('trackchange'));
    else if(previous.repeat!==fresh.repeat||previous.shuffle!==fresh.shuffle)this.dispatchEvent(new Event('modechange'));
    else if(previous.seen?.length!==fresh.seen?.length)this.dispatchEvent(new Event('roundchange'));
    if(previous.paused!==fresh.paused)this.dispatchEvent(new Event(fresh.paused?'pause':'play'));
    if(previous.duration!==fresh.duration)this.dispatchEvent(new Event('loadedmetadata'));
    if(fresh.error&&fresh.error!==previous.error)this.onError(new Error(fresh.error));
    this.dispatchEvent(new Event('timeupdate'));
  }
  async refresh(){if(this.polling)return;this.polling=true;const mutation=this.mutation;try{const fresh=await this.request('/player');if(mutation===this.mutation)this.consume(fresh);}finally{this.polling=false;}}
  schedule(){
    clearTimeout(this.pollTimer);clearInterval(this.tickTimer);
    if(!this.running)return;
    const poll=async()=>{try{await this.refresh();}catch(e){this.onError(e);}if(this.running)this.pollTimer=setTimeout(poll,document.documentElement?.dataset.activity==='covered'?1000:500);};
    poll();this.tickTimer=setInterval(()=>this.dispatchEvent(new Event('timeupdate')),50);
  }
  start(snapshot){this.running=true;this.consume(snapshot);this.schedule();}
}
