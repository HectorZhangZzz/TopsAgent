import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { activateModule, createInstaller, LIMIT } from '../lib/index.js';

const artifact = Buffer.from('export function apply(ctx) { ctx.reflect.provide("topsTestValue", "loaded"); }');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function release(bytes = artifact) {
  return { id:'test-only', label:'Isolated test fixture', version:'1', bytes:bytes.length, sha256:hash(bytes) };
}
const pluginHeaders = { 'content-type':'application/octet-stream', 'x-tops-plugin-filename':encodeURIComponent('示例插件.topsagent') };
function upload(bytes = artifact, headers = pluginHeaders) {
  return new Request('http://localhost/api/tops.plugins.install', { method:'POST', headers, body:bytes, duplex:'half' });
}
const list = () => new Request('http://localhost/api/tops.plugins');
async function options(t, catalog = [release()]) {
  const directory = await mkdtemp(join(tmpdir(), 'tops-plugins-test-'));
  t.after(() => rm(directory, { recursive:true, force:true }));
  const activated = [];
  return {
    activated, directory, catalogData:{platform:'ea6530', releases:catalog}, report:() => {},
    activate: async bytes => { activated.push(hash(bytes)); return () => activated.pop(); }
  };
}
test('an empty release catalog rejects every file before activation or disk writes', async t => {
  const setup = await options(t, []);
  const handle = await createInstaller(setup);
  assert.deepEqual(await (await handle(list())).json(), { installed:[], unavailable:[] });
  assert.equal((await handle(upload())).status, 403);
  assert.deepEqual(await readdir(setup.directory), []);
  assert.deepEqual(setup.activated, []);
});
test('a rejected streaming upload is consumed before replying to the browser', async t => {
  const setup = await options(t, []);
  const handle = await createInstaller(setup);
  let ended = false;
  const body = new ReadableStream({
    async pull(controller) {
      await new Promise(resolve => setImmediate(resolve));
      controller.enqueue(artifact);
      controller.close();
      ended = true;
    },
  }, {highWaterMark:0});
  const request = upload(body);
  assert.equal((await handle(request)).status, 403);
  assert.ok(request.bodyUsed && ended);
  assert.deepEqual(setup.activated, []);
  assert.deepEqual(await readdir(setup.directory), []);
});
test('only named .topsagent uploads reach the catalog check', async t => {
  const setup = await options(t);
  const handle = await createInstaller(setup);
  for (const name of ['', 'plugin.mjs', 'plugin.topsagent.zip', '.topsagent', '%', 'folder%2Fplugin.topsagent']) {
    assert.equal((await handle(upload(artifact, {...pluginHeaders, 'x-tops-plugin-filename':name}))).status, 415);
  }
  assert.equal((await handle(upload(artifact, {'content-type':'application/octet-stream'}))).status, 415);
  assert.deepEqual(setup.activated, []);
  assert.deepEqual(await readdir(setup.directory), []);
  assert.equal((await handle(upload(artifact, {...pluginHeaders, 'x-tops-plugin-filename':'Plugin.TOPSAGENT'}))).status, 201);
  assert.deepEqual(await readdir(setup.directory), [hash(artifact) + '.topsagent']);
});
test('a verified legacy installation migrates on startup; damaged bytes are never activated', async t => {
  const setup = await options(t);
  const legacy = join(setup.directory, hash(artifact) + '.mjs');
  const current = join(setup.directory, hash(artifact) + '.topsagent');
  await writeFile(legacy, Buffer.alloc(artifact.length));
  const broken = await createInstaller(setup);
  assert.equal((await (await broken(list())).json()).unavailable.length, 1);
  assert.deepEqual(setup.activated, []);
  assert.deepEqual(await readdir(setup.directory), [hash(artifact) + '.mjs']);
  await writeFile(legacy, artifact);
  await createInstaller(setup);
  assert.deepEqual(await readdir(setup.directory), [hash(artifact) + '.topsagent']);
  assert.deepEqual(await readFile(current), artifact);
  await createInstaller(setup);
  assert.deepEqual(setup.activated, [hash(artifact),hash(artifact)]);
});
test('a forged name or a modified release cannot run or replace a plugin', async t => {
  const setup = await options(t);
  const handle = await createInstaller(setup);
  const untrusted = Buffer.from('throw Error("must never be imported")');
  assert.equal((await handle(upload(untrusted, {...pluginHeaders,'x-tops-plugin-filename':release().id+'.topsagent'}))).status, 403);
  assert.equal((await handle(upload(Buffer.concat([artifact, Buffer.from('\n')])))).status, 403);
  assert.equal((await handle(upload(artifact, { ...pluginHeaders, 'content-type':'text/plain' }))).status, 415);
  assert.deepEqual(setup.activated, []);
  assert.deepEqual(await readdir(setup.directory), []);
});
test('exact release is activated, deduplicated, restored across restart and revocable', async t => {
  const setup = await options(t);
  const handle = await createInstaller(setup);
  assert.equal((await handle(upload())).status, 201);
  assert.equal((await handle(upload())).status, 200);
  assert.deepEqual(setup.activated, [hash(artifact)]);
  const restart = await createInstaller(setup);
  assert.deepEqual(setup.activated, [hash(artifact),hash(artifact)]);
  assert.deepEqual(await (await restart(list())).json(), { installed:[{id:'test-only',label:'Isolated test fixture',version:'1'}], unavailable:[] });
  const revoked = await createInstaller({...setup, catalogData:{platform:'ea6530', releases:[]}});
  assert.deepEqual(await (await revoked(list())).json(), { installed:[], unavailable:[] });
  assert.equal(setup.activated.length, 2);
});
test('invalid installed bytes stay inactive; an exact re-upload repairs them', async t => {
  const setup = await options(t);
  const corrupted = Buffer.from(artifact);
  corrupted[1] ^= 1;
  const path = join(setup.directory, hash(artifact) + '.topsagent');
  await writeFile(path, corrupted);
  const handle = await createInstaller(setup);
  const state = await (await handle(list())).json();
  assert.equal(state.installed.length, 0);
  assert.equal(state.unavailable.length, 1);
  assert.deepEqual(setup.activated, []);
  assert.equal((await handle(upload())).status, 201);
  assert.deepEqual(await readFile(path), artifact);
});
test('bounded reads, duplicate catalog entries and broken activation fail cleanly', async t => {
  const setup = await options(t);
  await assert.rejects(createInstaller({...setup, catalogData:{platform:'ea6530',releases:[release(),release()]}}));
  const handle = await createInstaller({...setup, activate:async() => { throw Error('fixture failure'); }});
  assert.equal((await handle(upload(Buffer.alloc(0)))).status, 400);
  assert.equal((await handle(upload(Buffer.alloc(LIMIT + 1)))).status, 413);
  assert.equal((await handle(upload())).status, 500);
  assert.deepEqual(await readdir(setup.directory), []);
});
test('overlapping uploads activate once and allow a subsequent retry', async t => {
  const setup = await options(t);
  let proceed, announce;
  const blocked = new Promise(resolve => { proceed = resolve; });
  const started = new Promise(resolve => { announce = resolve; });
  const handle = await createInstaller({...setup, activate:async bytes => { announce(); await blocked; return setup.activate(bytes); }});
  const one = handle(upload());
  await started;
  assert.equal((await handle(upload())).status, 409);
  proceed();
  assert.equal((await one).status, 201);
  assert.equal((await handle(upload())).status, 200);
  assert.deepEqual(setup.activated, [hash(artifact)]);
});
test('the pinned runtime activates a real module and restores it into a fresh context', async t => {
  const { Context } = await import(pathToFileURL(resolve(process.env.DSH_NODE_MODULES, '@deepseek-ai/cordis/lib/index.js')));
  const setup = await options(t);
  const first = new Context();
  const handle = await createInstaller({...setup, activate:bytes => activateModule(first, bytes)});
  assert.equal((await handle(upload())).status, 201);
  assert.equal(first.get('topsTestValue'), 'loaded');
  await first.fiber.dispose();
  const next = new Context();
  const again = await createInstaller({...setup, activate:bytes => activateModule(next, bytes)});
  assert.equal(next.get('topsTestValue'), 'loaded');
  assert.equal((await (await again(list())).json()).installed.length, 1);
  await next.fiber.dispose();
});
