import test from 'node:test';import assert from 'node:assert/strict';import {focusAppearanceModel} from '../public/focus-appearance.mjs';import {cleanFocusOptions,readFocusOptions} from '../public/focus-options.mjs';import {LYRIC_CONTROLS,LYRIC_DEFAULTS,settingValue} from '../public/focus-catalog.mjs';import {BACKGROUND_CONTROLS,BACKGROUND_DEFAULTS} from '../public/focus-background-catalog.mjs';
test('all 247 focus fields accept edits through the settings model, persist, and reset independently',()=>{
 let options=cleanFocusOptions(),saved='',changes=0;
 const commit=update=>{
  const updated=structuredClone(options);
  update(updated);options=cleanFocusOptions(updated);saved=JSON.stringify(options);changes++;
 };
 const model=scope=>focusAppearanceModel(scope,options,{commit});
 let checked=0;
 for(const [scope,catalog,defaults]of [['lyrics',LYRIC_CONTROLS,LYRIC_DEFAULTS],['background',BACKGROUND_CONTROLS,BACKGROUND_DEFAULTS]]){for(const [id,fields]of Object.entries(catalog)){model(scope).onPick(id);const other=structuredClone(scope==='lyrics'?options.backgroundTuning:options.tuning);for(const field of fields){const section=scope==='lyrics'?options.tuning[id]:options.backgroundTuning[id],before=settingValue(section,field.key),choices=field.values||field.options||[];let value;if(['boolean','toggle'].includes(field.type))value=!before;else if(field.type==='range')value=before===field.max?field.min:field.max;else if(field.type==='color')value=before==='#ff00aa'?'#22aaff':'#ff00aa';else value=choices.find(x=>x.value!==before)?.value;if(value===undefined)continue;model(scope).onField(field.key,field.type==='select'?String(value):value);const actual=settingValue(scope==='lyrics'?options.tuning[id]:options.backgroundTuning[id],field.key);assert.deepEqual(actual,value,id+'.'+field.key);assert.deepEqual(readFocusOptions({getItem:()=>saved}),options,id+' save/reload');checked++;}
 model(scope).onReset();assert.deepEqual(scope==='lyrics'?options.tuning[id]:options.backgroundTuning[id],cleanFocusOptions({[scope==='lyrics'?'tuning':'backgroundTuning']:{[id]:defaults[id]}})[scope==='lyrics'?'tuning':'backgroundTuning'][id],id+' reset');assert.deepEqual(scope==='lyrics'?options.backgroundTuning:options.tuning,other,id+' reset altered other scope');}}
 assert.equal(checked,247);assert.ok(changes>247);
});

