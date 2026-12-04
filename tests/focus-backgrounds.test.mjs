import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {BACKGROUND_STYLES,BACKGROUND_CONTROLS,BACKGROUND_DEFAULTS,normalizeBackgroundTuning} from '../public/focus-background-catalog.mjs';

test('focus background defaults retain the original Folia mode defaults',async()=>{
 const source=await readFile(new URL('../vendor/folia/upstream-src/types.ts',import.meta.url),'utf8');
 assert.deepEqual(BACKGROUND_STYLES.map(style=>style.id),['common','monet','nomand','latent','url','sora']);
 for(const mode of ['monet','nomand','latent','sora']){
  const declaration=source.match(new RegExp('export const DEFAULT_'+mode.toUpperCase()+'_BACKGROUND_TUNING:[^=]+=\\s*(\\{[\\s\\S]*?\\n\\});'));
  assert.ok(declaration,mode+' has original defaults');
  const original=JSON.parse(JSON.stringify(vm.runInNewContext('('+declaration[1]+')')));
  assert.deepEqual(BACKGROUND_DEFAULTS[mode],original,mode+' defaults match source');
 }
});

test('each displayed background setting has a stable valid reset value',()=>{
 for(const {id} of BACKGROUND_STYLES){
  const defaults=BACKGROUND_DEFAULTS[id],normalized=normalizeBackgroundTuning(id,defaults);
  for(const field of BACKGROUND_CONTROLS[id]){
   assert.ok(Object.hasOwn(defaults,field.key),id+':'+field.key);
   assert.deepEqual(normalized[field.key],defaults[field.key],id+':'+field.key);
   if(field.when)for(const key of Object.keys(field.when))assert.ok(Object.hasOwn(defaults,key));
  }
 }
});

test('background inputs clamp sliders and reject unsupported colors and embedded URL schemes',()=>{
 const latent=normalizeBackgroundTuning('latent',{ditheringSize:800,meshSpeed:-1,enhancedBeatResponse:'false',displayMode:'fake'});
 assert.equal(latent.ditheringSize,8);assert.equal(latent.meshSpeed,0);assert.equal(latent.enhancedBeatResponse,true);assert.equal(latent.displayMode,'both');
 const monet=normalizeBackgroundTuning('monet',{backgroundWashCustomColor:'url(secret)'});
 assert.equal(monet.backgroundWashCustomColor,BACKGROUND_DEFAULTS.monet.backgroundWashCustomColor);
 const urls=normalizeBackgroundTuning('url',{items:[{id:'bad',url:'file:///private'},{id:'a',url:'https://example.com',note:'Safe'},{id:'a',url:'https://other.example'}],selectedId:'bad'});
 assert.equal(urls.items.length,1);assert.equal(urls.items[0].url,'https://example.com/');assert.equal(urls.selectedId,null);
});
