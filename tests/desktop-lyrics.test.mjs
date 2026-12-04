import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
test('native desktop lyrics toggles without starting a browser process',{skip:process.env.MINELINK_NATIVE_TESTS!=='1'},async()=>{
 const exe=fileURLToPath(new URL('../native/MineLink.Host.exe',import.meta.url));
 const child=spawn(exe,[fileURLToPath(new URL('../',import.meta.url)),'http://127.0.0.1:4498'],{stdio:['pipe','pipe','pipe'],windowsHide:true});
 const events=[];createInterface({input:child.stdout}).on('line',line=>{events.push(JSON.parse(line));});
 async function wait(predicate){for(let i=0;i<100;i++){const event=events.find(predicate);if(event)return event;await new Promise(r=>setTimeout(r,50));}throw Error('native event timed out: '+JSON.stringify(events));}
 const send=type=>child.stdin.write(JSON.stringify({type})+'\n');
 try{
 await wait(e=>e.type==='ready');events.length=0;send('desktop-lyrics');
 const shown=await wait(e=>e.type==='state'&&e.desktopLyrics);assert.equal(shown.uiProcesses,0);assert.equal(shown.uiVisible,false);
 events.length=0;send('desktop-lyrics');await wait(e=>e.type==='state'&&e.desktopLyrics===false);
 }finally{const exited=new Promise(r=>child.once('exit',r));send('quit');await exited;}
});
