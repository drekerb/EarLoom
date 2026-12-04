import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
const createHost=createRequire(import.meta.url)('../desktop/taskbar-host.cjs');
function fixture(){const processes=[],statuses=[];const host=createHost({root:'test-taskbar-fixture',onSettings(){},onStatus:x=>statuses.push(x),spawnProcess(){const p=new EventEmitter();p.pid=100+processes.length;p.stdin=new PassThrough();p.stdout=new PassThrough();p.stderr=new PassThrough();p.kill=()=>{p.killed=true;return true;};processes.push(p);return p;}});return{host,processes,statuses};}
test('disable waits for real process close and ignores late host status',async()=>{const{host,processes}=fixture();await host.apply({enabled:true});const p=processes[0];let complete=false;const closing=host.apply({enabled:false}).then(()=>complete=true);p.stdout.write('{"status":"embedded","pid":100}\n');await new Promise(r=>setImmediate(r));assert.equal(complete,false);assert.equal(host.status().status,'stopping');assert.equal(host.status().pid,100);p.emit('close',0);await closing;assert.equal(host.status().status,'off');assert.equal(host.status().pid,0);});
test('rapid re-enable waits for old process exit; superseded requests do not spawn',async()=>{const{host,processes}=fixture();await host.apply({enabled:true});const closing=host.apply({enabled:false});const enabling=host.apply({enabled:true});assert.equal(processes.length,1);processes[0].emit('close',0);await Promise.all([closing,enabling]);assert.equal(processes.length,2);processes[0].stdout.write('{"status":"embedded","pid":100}\n');assert.equal(host.status().pid,101);const last=host.close();processes[1].emit('close',0);await last;});

test('taskbar sends shared lyric timing once and keeps later playback snapshots small',async()=>{
 const {host,processes}=fixture();
 const lines=[{time:88.14,text:'这句歌词后有间奏'},{time:112.85,text:'下一句'}];
 await host.apply({enabled:true});
 const p=processes[0],packets=[];
 p.stdin.on('data',chunk=>packets.push(JSON.parse(chunk.toString())));
 host.update({trackId:'song',lines,position:90,duration:150});
 host.update({trackId:'song',lines,position:107,duration:150});
 await new Promise(resolve=>setImmediate(resolve));
 const initial=packets.find(packet=>packet.lines);
 assert.ok(initial.lines[0].glyphTiming.at(-1)<95);
 assert.equal(packets.at(-1).position,107);
 assert.equal('lines' in packets.at(-1),false);
 const closing=host.close();p.emit('close',0);await closing;
});
