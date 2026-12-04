import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {shortcutAction,installShortcuts} from '../public/shortcuts.mjs';
const {registerShortcuts}=createRequire(import.meta.url)('../desktop/shortcuts.cjs');
const key=(key,extra={})=>({key,target:{closest:()=>null},...extra});
test('keyboard controls distinguish seeking from skipping and leave playback mode to the player',()=>{
 assert.equal(shortcutAction(key('ArrowRight')),'seek-forward');
 assert.equal(shortcutAction(key('ArrowRight',{ctrlKey:true})),'next');
 assert.equal(shortcutAction(key('ArrowLeft',{ctrlKey:true})),'previous');
 assert.equal(shortcutAction(key('p',{ctrlKey:true})),'toggle');
 assert.equal(shortcutAction(key('ArrowUp')),'volume-up');
});
test('typing, composition, buttons and global combinations do not also trigger local playback',()=>{
 assert.equal(shortcutAction(key(' ',{target:{closest:()=>({})}})),null);
 assert.equal(shortcutAction(key('p',{ctrlKey:true,target:{isContentEditable:true}})),null);
 assert.equal(shortcutAction(key('p',{ctrlKey:true,altKey:true})),null);
 assert.equal(shortcutAction(key(' ',{isComposing:true})),null);
});
test('global keys stay silent before entry, work after entry and report occupied shortcuts',()=>{
 let entered=false;const callbacks=new Map(),seen=[];
 const status=registerShortcuts({register:(key,fn)=>{callbacks.set(key,fn);return key!=='Control+Alt+D';}},action=>seen.push(action),()=>entered);
 callbacks.get('Control+Alt+P')();assert.deepEqual(seen,[]);
 entered=true;callbacks.get('Control+Alt+P')();callbacks.get('Control+Alt+Right')();
 assert.deepEqual(seen,['toggle','next']);assert.equal(status.find(s=>s.action==='desktop-lyrics').registered,false);
});


test('Space pauses after clicking an ordinary button and cancels button activation',()=>{
 const button={closest:selector=>selector==='button'?{}:null};
 assert.equal(shortcutAction(key(' ',{target:button})),'toggle');
 assert.equal(shortcutAction(key(' ',{target:button}),{enabled:true,bindings:{toggle:'Space'}}),'toggle');
 const oldDocument=globalThis.document,oldWindow=globalThis.window;
 let handler,options,calls=0,prevented=false;
 try{
  globalThis.document={body:{classList:{contains:()=>false}},querySelector:()=>null,addEventListener:(name,fn,opt)=>{handler=fn;options=opt;}};
  globalThis.window={};installShortcuts({toggle:()=>calls++});
  handler(key(' ',{target:button,preventDefault:()=>{prevented=true;}}));
  assert.equal(calls,1);assert.equal(prevented,true);assert.equal(options.capture,true);
  handler(key(' ',{target:{closest:selector=>selector.includes('input')?{}:null},preventDefault:()=>{throw Error('typing intercepted');}}));
  assert.equal(calls,1);
 }finally{globalThis.document=oldDocument;globalThis.window=oldWindow;}
});
