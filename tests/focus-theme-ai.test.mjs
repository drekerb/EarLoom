import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localThemeModels,generateFocusTheme} from '../lib/focus-theme-ai.mjs';

test('theme generation restricts requests to registered local models and validates the returned palette',async t=>{
  const fetcher=t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.ok(url.startsWith('http://127.0.0.1:11434/'));
    if(url.endsWith('/tags'))return Response.json({models:[{name:'small:latest'},{name:'other:cloud'},{name:'remote',remote_host:'example.com'}]});
    const input=JSON.parse(options.body);
    assert.equal(input.model,'small:latest');
    assert.equal(input.keep_alive,0);
    assert.equal(input.stream,false);
    return Response.json({message:{content:'{"shadow":"#18202e","light":"#3e6681","accent":"#f2c486"}'}});
  });
  assert.deepEqual(await localThemeModels(),['small:latest']);
  const signal=new AbortController().signal;
  await assert.rejects(generateFocusTheme({model:'other:cloud'},signal),/已下载/);
  assert.deepEqual(await generateFocusTheme({model:'small:latest',title:'Test',mood:'Warm'},signal),{palette:['#3e6681','#18202e','#f2c486']});
  assert.equal(fetcher.mock.calls.filter(call=>call.arguments[0].endsWith('/chat')).length,1);
});
