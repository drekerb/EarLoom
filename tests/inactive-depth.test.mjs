import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import createDepth from '../desktop/inactive-depth.cjs';

test('inactive depth sends one layer and clears it when focus returns',async()=>{
 const messages=[];let focused=false;
 const window={isDestroyed:()=>false,isMinimized:()=>false,isVisible:()=>true,isFocused:()=>focused,
  webContents:{isDestroyed:()=>false,send:(_,value)=>messages.push(value)}};
 const lifecycle=createDepth({focusedWindow:()=>focused?window:null});
 lifecycle.apply(window,{enabled:true,staticOnly:false});
 lifecycle.apply(window,{enabled:true,staticOnly:false});
 await delay(165);
 assert.deepEqual(messages,[{style:'blur'}]);
 focused=true;lifecycle.apply(window,{enabled:true,staticOnly:false});
 assert.equal(messages.at(-1),null);
 focused=false;lifecycle.apply(window,{enabled:true,staticOnly:true});
 await delay(165);
 assert.deepEqual(messages.at(-1),{style:'dim'});
 lifecycle.clear();
});

test('returning to the app before the blur settles cancels the pending layer',async()=>{
 const messages=[];let focused=false;
 const window={isDestroyed:()=>false,isMinimized:()=>false,isVisible:()=>true,isFocused:()=>focused,
  webContents:{isDestroyed:()=>false,send:(_,value)=>messages.push(value)}};
 const lifecycle=createDepth({focusedWindow:()=>focused?window:null});
 lifecycle.apply(window,{enabled:true,staticOnly:false});
 focused=true;lifecycle.apply(window,{enabled:true,staticOnly:false});
 await delay(165);
 assert.deepEqual(messages,[null]);
});
