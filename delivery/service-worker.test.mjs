import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash, webcrypto} from 'node:crypto';
import vm from 'node:vm';

const source = await readFile(new URL('./service-worker.js', import.meta.url), 'utf8');
const digest = value => createHash('sha256').update(value).digest('hex');
const fixtures = version => new Map([
  ['index.html', {body:`<!doctype html><title>${version}</title>`, mime:'text/html'}],
  ['prototype/main.mjs', {body:`export const version = '${version}';`, mime:'text/javascript'}],
  ['icons/roof.png', {body:`test-icon-${version}`, mime:'image/png'}],
  ['manifest.webmanifest', {body:JSON.stringify({name:version}), mime:'application/manifest+json'}]
]);

// This intentionally models only the public CacheStorage contract used by the worker.
// Real browser lifecycle, installation and network behaviour are separate E2E gates.
class MemoryCache {
  entries = new Map();
  key(request) { return typeof request === 'string' ? request : request.url; }
  async put(request, response) { this.entries.set(this.key(request), response.clone()); }
  async match(request) { return this.entries.get(this.key(request))?.clone(); }
  async delete(request) { return this.entries.delete(this.key(request)); }
}
class MemoryStorage {
  entries = new Map();
  async open(name) {
    if (!this.entries.has(name)) this.entries.set(name, new MemoryCache());
    return this.entries.get(name);
  }
  async keys() { return [...this.entries.keys()]; }
  async delete(name) { return this.entries.delete(name); }
}

function worker(basePath, version, storage = new MemoryStorage()) {
  const base = new URL(basePath, 'https://roof.example');
  const files = fixtures(version);
  const resources = [...files].map(([path, file]) => ({path,sha256:digest(file.body),types:[file.mime]}));
  const listeners = new Map(), requests = [], forced = [];
  let serve = async request => {
    const file = files.get(new URL(request.url).pathname.slice(base.pathname.length));
    return file ? new Response(file.body, {headers:{'Content-Type':file.mime+'; charset=utf-8'}}) : new Response('', {status:404});
  };
  vm.runInNewContext(source.replace('__ROOF_BUILD__', JSON.stringify({version,resources})), {
    URL, Request, Response, Uint8Array, crypto:webcrypto, caches:storage,
    fetch: async request => { requests.push(request); return serve(request); },
    self:{location:{href:new URL('sw.js',base).href},
      addEventListener:(type, callback) => listeners.set(type,callback),
      skipWaiting:() => forced.push('skipWaiting'),
      clients:{claim:() => forced.push('claim'),matchAll:() => {forced.push('matchAll');return [];}}
    }
  }, {filename:'service-worker.js'});
  async function lifecycle(type) {
    const waits=[];
    listeners.get(type)({waitUntil:promise => waits.push(promise)});
    await Promise.all(waits);
  }
  return {
    base, files, storage, requests, forced,
    setServe:callback => { serve=callback; },
    cacheName:'roof-static-'+encodeURIComponent(base.pathname)+'-'+version,
    marker:new URL('.offline-complete',base).href,
    install:() => lifecycle('install'), activate:() => lifecycle('activate'),
    async request(path, {mode, ...options} = {}) {
      const request = new Request(new URL(path,base),options);
      // Browsers create navigate requests; the Request constructor rejects that mode.
      if (mode === 'navigate') Object.defineProperty(request,'mode',{value:mode});
      let response;
      listeners.get('fetch')({request, respondWith:promise => {response=promise;}});
      return response === undefined ? undefined : await response;
    },
    async status(restore=false) {
      let reply; const waits=[];
      listeners.get('message')({data:{type:'ROOF_OFFLINE_STATUS',restore},ports:[{postMessage:value => {reply=value;}}],waitUntil:promise => waits.push(promise)});
      await Promise.all(waits);
      return JSON.parse(JSON.stringify(reply));
    }
  };
}

test('/app/: query navigation keeps HTML and modules on the active build across an update', async () => {
  const old = worker('/app/','old'); await old.install(); await old.activate();
  const current = worker('/app/','new',old.storage); await current.install();
  const navigation = {mode:'navigate'};
  const entries = ['./?reload=1','index.html?rev=1','./','./?'];
  const paths = ['index.html','prototype/main.mjs'];
  const published = path => new Response(current.files.get(path).body);
  async function checkPair(active, entry) {
    const html = await active.request(entry,navigation);
    const module = await active.request(paths[1]);
    assert.deepEqual([await (html ?? published(paths[0])).text(),await (module ?? published(paths[1])).text()],
      paths.map(path => active.files.get(path).body), entry);
    assert.ok(html && module, 'active worker must intercept both resources: '+entry);
  }
  // The server already publishes NEW; the browser still routes to OLD until activation.
  for (const entry of entries) await checkPair(old,entry);
  await current.activate();
  for (const entry of entries) await checkPair(current,entry);

  for (const path of ['account?next=1','prototype/main.mjs?rev=1','../?reload=1','/app?reload=1','https://other.example/app/?reload=1']) {
    assert.equal(await current.request(path,navigation),undefined,path);
  }
  assert.equal(await current.request('./?reload=1'),undefined,'non-navigation fetch');
  assert.equal(await current.request('./?reload=1',{method:'POST',body:'form',...navigation}),undefined,'POST navigation');
});

for (const scope of ['/', '/app/']) {
  test(`${scope}: complete preparation precedes readiness; update preserves an open old version`, async () => {
    const old = worker(scope,'old'); await old.install(); await old.activate();
    const current = worker(scope,'new',old.storage);
    let releaseLast, reachedLast;
    const last = new Promise(resolve => {reachedLast=resolve;});
    const gate = new Promise(resolve => {releaseLast=resolve;});
    current.setServe(async request => {
      const file=current.files.get(new URL(request.url).pathname.slice(current.base.pathname.length));
      if (request.url.endsWith('manifest.webmanifest')) {reachedLast(); await gate;}
      return new Response(file.body,{headers:{'Content-Type':file.mime}});
    });
    const pending=current.install(); await last;
    const cache=await old.storage.open(current.cacheName);
    assert.equal(await cache.match(current.marker),undefined,'partial set has no ready marker');
    assert.match(await (await old.request('./')).text(),/old/,'open client still receives its old HTML');
    releaseLast(); await pending;
    assert.equal(await (await cache.match(current.marker)).text(),'new');
    assert.deepEqual(await current.status(),{version:'new',ready:true,missing:0});
    assert.match(await (await old.request('prototype/main.mjs')).text(),/old/,'prepared update cannot replace old client modules');
    assert.deepEqual(current.forced,[],'worker never forces activation or client takeover');
    for (const request of current.requests) {
      assert.equal(request.cache,'no-store'); assert.equal(request.credentials,'omit'); assert.equal(request.redirect,'error');
    }
  });

  for (const failure of ['http','hash','mime','network']) {
    test(`${scope}: ${failure} failure rejects partial update and preserves working cache`, async () => {
      const old=worker(scope,'old'); await old.install();
      const current=worker(scope,'new',old.storage);
      current.setServe(async request => {
        const file=current.files.get(new URL(request.url).pathname.slice(current.base.pathname.length));
        if (request.url.endsWith('prototype/main.mjs')) {
          if (failure==='network') throw new Error('offline');
          if (failure==='http') return new Response('unavailable',{status:503});
          if (failure==='hash') return new Response('another release',{headers:{'Content-Type':file.mime}});
          return new Response(file.body,{headers:{'Content-Type':'text/html'}});
        }
        return new Response(file.body,{headers:{'Content-Type':file.mime}});
      });
      await assert.rejects(current.install());
      assert.deepEqual(await old.storage.keys(),[old.cacheName]);
      assert.deepEqual(await old.status(),{version:'old',ready:true,missing:0});
      assert.match(await (await old.request('prototype/main.mjs')).text(),/old/);
    });
  }

  test(`${scope}: missing resource refuses a different release, then repairs only verified bytes`, async () => {
    const current=worker(scope,'current'); await current.install();
    const cache=await current.storage.open(current.cacheName);
    const url=new URL('prototype/main.mjs',current.base).href;
    await cache.delete(url);
    current.setServe(async () => new Response('export const version="later";',{headers:{'Content-Type':'text/javascript'}}));
    const failed=await current.request('prototype/main.mjs');
    assert.equal(failed.status,503); assert.equal(await cache.match(url),undefined);
    assert.deepEqual(await current.status(true),{version:'current',ready:false,missing:1});
    assert.equal(await cache.match(current.marker),undefined);
    current.setServe(async request => {
      const file=current.files.get(new URL(request.url).pathname.slice(current.base.pathname.length));
      return new Response(file.body,{headers:{'Content-Type':file.mime}});
    });
    assert.deepEqual(await current.status(true),{version:'current',ready:true,missing:0});
    assert.equal(await (await current.request('prototype/main.mjs')).text(),current.files.get('prototype/main.mjs').body);
    assert.equal(await (await cache.match(current.marker)).text(),'current');
  });

  test(`${scope}: evicted complete cache is honestly reported and can be restored`, async () => {
    const current=worker(scope,'current'); await current.install();
    await current.storage.delete(current.cacheName);
    assert.deepEqual(await current.status(),{version:'current',ready:false,missing:4});
    assert.deepEqual(await current.status(true),{version:'current',ready:true,missing:0});
    const requests=current.requests.length;
    await current.request('./'); await current.request('index.html'); await current.request('prototype/main.mjs');
    assert.equal(current.requests.length,requests,'prepared resources are served without network');
  });

  test(`${scope}: unrelated routes, query URLs, origins and methods are never intercepted`, async () => {
    const current=worker(scope,'current'); await current.install();
    const requests=current.requests.length;
    for (const path of ['account','billing','api/private','prototype/unknown.mjs','sw.js','index.html?user=1','prototype/main.mjs?v=2','https://other.example/index.html','../outside']) {
      assert.equal(await current.request(path),undefined,path);
    }
    assert.equal(await current.request('index.html',{method:'POST',body:'private'}),undefined);
    assert.equal(await current.request('index.html',{method:'HEAD'}),undefined);
    assert.equal(current.requests.length,requests,'excluded requests do not reach worker fetch');
  });

  test(`${scope}: activation keeps current plus preceding cache and leaves other scopes untouched`, async () => {
    const oldest=worker(scope,'oldest'); await oldest.install();
    const previous=worker(scope,'previous',oldest.storage); await previous.install();
    const current=worker(scope,'current',oldest.storage); await current.install();
    const other=worker(scope==='/'?'/app/':'/','other',oldest.storage); await other.install();
    const unrelated='unrelated-future-account-cache'; await current.storage.open(unrelated);
    await current.activate();
    assert.deepEqual(await current.storage.keys(),[previous.cacheName,current.cacheName,other.cacheName,unrelated]);
    assert.deepEqual(current.forced,[]);
  });
}
