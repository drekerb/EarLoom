import test from 'node:test';
import assert from 'node:assert/strict';
import {EventDispatcher} from 'three';
import {ownCanvasTexture} from '../vendor/folia/canvas-texture-lifetime.mjs';

test('live lyric rasters retain full resolution; disposal promptly releases only their own backing stores',()=>{
  const oldCanvas={width:2048,height:360},liveCanvas={width:1024,height:360};
  const old=ownCanvasTexture(new EventDispatcher(),oldCanvas);
  const live=ownCanvasTexture(new EventDispatcher(),liveCanvas);
  assert.deepEqual(oldCanvas,{width:2048,height:360});
  old.dispatchEvent({type:'dispose'});
  assert.deepEqual(oldCanvas,{width:1,height:1});
  assert.deepEqual(liveCanvas,{width:1024,height:360});
  // A duplicate dispose must not retain a listener capable of touching reused storage.
  oldCanvas.width=64;
  old.dispatchEvent({type:'dispose'});
  assert.equal(oldCanvas.width,64);
  live.dispatchEvent({type:'dispose'});
  assert.deepEqual(liveCanvas,{width:1,height:1});
});
