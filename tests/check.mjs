import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
for (const [, script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(script);
const source = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
new vm.Script(fs.readFileSync(new URL('../image-import.js', import.meta.url), 'utf8'));
const version = source.match(/const VERSION = PREFIX \+ '([^']+)'/)[1];
const scope = 'https://example.com/XMUMHELPER/';
const prefix = 'xmum-helper:' + scope + ':';
const listeners = {};
const removed = [];
const cached = new Map([[scope + 'index.html', new Response('offline shell')]]);
let online = false;
const context = {
  URL, Response, Set,
  self: {registration:{scope}, addEventListener:(type, fn)=>listeners[type]=fn,
    skipWaiting:async()=>{}, clients:{claim:async()=>{}}},
  caches: {
    keys: async()=>['unrelated-cache', 'xmum-helper:https://example.com/other/:v1', prefix+'old', prefix+version],
    delete: async key=>removed.push(key),
    open: async()=>({
      addAll: async paths=>paths.forEach(path=>assert.ok(fs.existsSync(new URL('../'+(path==='./'?'index.html':path),import.meta.url)))),
      match: async key=>cached.get(key)?.clone(),
      put: async(key,response)=>cached.set(key,response)
    })
  },
  fetch:async()=>{if(!online) throw Error('offline'); return new Response('fresh shell');}
};
vm.runInNewContext(source,context);
let work;
listeners.install({waitUntil:p=>work=p}); await work;
listeners.activate({waitUntil:p=>work=p}); await work;
assert.deepEqual(removed,[prefix+'old']);
async function request(path, mode='navigate') {
  let result, background;
  listeners.fetch({request:{url:new URL(path,scope).href,method:'GET',mode},
    waitUntil:p=>background=p, respondWith:p=>result=p});
  const response=await result; await background; return response;
}
assert.equal(await (await request('index.html')).text(),'offline shell');
assert.equal(await (await request('./')).text(),'offline shell');
assert.equal(await request('api/private'), undefined);
assert.equal((await request('enhancements.css','cors')).type,'error');
online=true;
await request('index.html');
assert.equal(await cached.get(scope+'index.html').text(),'fresh shell');
console.log('PASS: scripts parse; shell assets exist; cache isolation; offline fallback; API bypass; failed assets; background refresh.');
