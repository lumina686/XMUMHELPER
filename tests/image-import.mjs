import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

let terminated = 0;
let failDecode = false;
let failWorker = false;
let pendingRecognition;
let holdRecognition = false;
const scope = {
  window: { Tesseract: { createWorker: async () => ({
    recognize: async () => {
      if (failWorker) throw Error('OCR failure');
      if (holdRecognition) return new Promise(resolve => { pendingRecognition = resolve; });
      return { data: { text: '  CSC2001 Tuesday 14:00-16:00\n' } };
    },
    terminate: async () => { terminated++; }
  }) } },
  URL: { createObjectURL: () => 'blob:test', revokeObjectURL: () => {} },
  Image: class {
    naturalWidth = 1000; naturalHeight = 600;
    async decode() { if (failDecode) throw Error('corrupt'); }
  },
  document: { createElement: () => ({getContext: () => ({fillRect(){}, drawImage(){}})}) },
  DOMException, setTimeout, clearTimeout
};
vm.runInNewContext(fs.readFileSync(new URL('../image-import.js', import.meta.url), 'utf8'), scope);
const api = scope.window.TimetableImage;
const file = {name:'timetable.PNG', type:'image/png', size:1024};
for (const extension of ['jpg','JPEG','jfif','png','pgn','webp','BMP','gif','avif'])
  assert.equal(api.accepts({...file,name:'image.'+extension,type:''}), true);
for (const extension of ['exe','pdf','heic','tiff'])
  assert.equal(api.accepts({...file,name:'image.'+extension,type:''}), false);
assert.equal(api.accepts({...file,name:'image',type:'image/jpeg'}), true);
await assert.rejects(api.recognize({...file,size:0}), /20MB/);
await assert.rejects(api.recognize({...file,size:20*1024*1024+1}), /20MB/);
failDecode = true;
await assert.rejects(api.recognize(file), /解码/);
failDecode = false;
assert.equal(await api.recognize(file), 'CSC2001 Tuesday 14:00-16:00');
assert.equal(terminated, 1);
failWorker = true;
await assert.rejects(api.recognize(file), /OCR failure/);
assert.equal(terminated, 2);
failWorker = false;
const signal = new AbortController();
holdRecognition = true;
const running = api.recognize(file, {signal:signal.signal});
await new Promise(resolve => setTimeout(resolve, 0));
signal.abort();
await assert.rejects(running, {name:'AbortError'});
assert.equal(terminated, 3);
pendingRecognition({data:{text:'stale result'}});
console.log('PASS: image format validation, size checks, decode failures, OCR text, worker cleanup and in-flight cancellation.');
