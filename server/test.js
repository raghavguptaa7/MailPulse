'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');

test('draft, sent, later image fetch, authorization, persistence and deletion', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mailpulse-'));
  let child;
  const key = 'test-secret-at-least-24-characters';
  async function start() {
    child = spawn(process.execPath, ['index.js'], { cwd: __dirname, env: {...process.env, PORT:'0', HOST:'127.0.0.1', DATA_FILE:path.join(dir,'events.json'), MAILPULSE_KEY:key}, stdio:['ignore','pipe','inherit'] });
    const [data] = await once(child.stdout, 'data');
    return 'http://127.0.0.1:' + String(data).match(/:(\d+)\s*$/)[1];
  }
  async function stop() { if (child && child.exitCode === null) { const done=once(child,'exit'); child.kill(); await done; } }
  try {
    let base = await start();
    const req = (route, options) => fetch(base+route, options);
    assert.equal((await req('/health')).status, 200);
    assert.equal((await req('/events',{method:'POST'})).status,401);
    const create = await req('/events',{method:'POST',headers:{Authorization:`Bearer ${key}`}});
    assert.equal(create.status,201);
    const r = await create.json();
    const route = `/events/${r.id}`, image = `/image/${r.id}`;
    const headers = {Authorization:`Bearer ${r.secret}`};
    const status = async () => (await req(route,{headers})).json();
    assert.equal((await req(route)).status,404);
    assert.equal((await req(route+'/sent',{method:'POST'})).status,404);
    const pic=await req(image); assert.equal(pic.headers.get('content-type'),'image/png'); await pic.arrayBuffer();
    let s=await status(); assert.equal(s.draftLoads,1); assert.equal(s.first,null); assert.equal(s.count,0); assert.equal(s.sentAt,null);
    await req(route+'/sent',{method:'POST',headers}); s=await status(); assert.ok(s.sentAt); assert.equal(s.first,null);
    await req(image,{method:'HEAD'}); assert.equal((await status()).count,0);
    await (await req(image)).arrayBuffer(); s=await status(); assert.ok(s.first); assert.equal(s.count,1);
    await req(route+'/sent',{method:'POST',headers}); assert.deepEqual(await status(),s);
    await stop(); base=await start(); assert.deepEqual(await status(),s);
    assert.equal((await req(route,{method:'DELETE',headers})).status,204); assert.equal((await req(route,{headers})).status,404);
  } finally { await stop(); fs.rmSync(dir,{recursive:true,force:true}); }
});
