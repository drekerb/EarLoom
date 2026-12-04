import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {createWindowControls}=createRequire(import.meta.url)('../desktop/window-controls.cjs');

function fixture(){
 const window={_mineFullscreen:false,minimized:false,maximized:false,isDestroyed:()=>false,
  isMaximized(){return this.maximized;},getSize:()=>[750,570],setShape(){},
  minimize(){this.minimized=true;},webContents:{send(){}}};
 const calls=[];
 const bounds=[12,48,1150,800,1];
 const controller=createWindowControls(window,async (target,operation,options)=>{
  assert.equal(target,window);
  calls.push([operation,options]);
  if(operation==='maximize')window.maximized=!window.maximized;
  if(operation==='enter')return bounds;
 });
 return {window,controller,calls,bounds};
}

test('minimize retains the existing window instead of closing it',async()=>{
 const {window,controller,calls}=fixture();
 await controller.handle('window-minimize');
 assert.equal(window.minimized,true);
 assert.deepEqual(calls,[]);
});

test('maximize toggles the Windows work area without entering fullscreen',async()=>{
 const {window,controller,calls}=fixture();
 await controller.handle('window-maximize');
 assert.equal(window.maximized,true);
 assert.equal(window._mineFullscreen,false);
 await controller.handle('window-maximize');
 assert.equal(window.maximized,false);
 assert.deepEqual(calls,[['maximize',undefined],['maximize',undefined]]);
});

test('fullscreen preview restores the original native rectangle and show state',async()=>{
 const {window,controller,calls,bounds}=fixture();
 await controller.handle('window-preview-enter');
 assert.equal(window._minePreview,true);
 await controller.handle('window-fullscreen-exit');
 assert.equal(window._mineFullscreen,false);
 assert.deepEqual(calls,[['enter',undefined],['restore',bounds]]);
});

test('the middle button can exit fullscreen without starting a new maximize',async()=>{
 const {window,controller,calls,bounds}=fixture();
 await controller.handle('window-fullscreen');
 assert.equal(window._minePreview,false);
 await controller.handle('window-maximize');
 assert.equal(window._mineFullscreen,false);
 assert.deepEqual(calls,[['enter',undefined],['restore',bounds]]);
});
test('a restore click received before native maximize finishes is applied after it',async()=>{
 const {window}=fixture();
 const operations=[];
 let finishFirst;
 const firstOperation=new Promise(resolve=>{finishFirst=resolve;});
 const controller=createWindowControls(window,async(target,operation)=>{
  operations.push(operation);
  target.maximized=!target.maximized;
  if(operations.length===1)await firstOperation;
 });
 const maximizing=controller.handle('window-maximize');
 assert.equal(controller.pending,true);
 assert.equal(window.maximized,true);
 await controller.handle('window-maximize');
 assert.deepEqual(operations,['maximize']);
 finishFirst();
 await maximizing;
 assert.deepEqual(operations,['maximize','maximize']);
 assert.equal(window.maximized,false);
 assert.equal(controller.pending,false);
});
