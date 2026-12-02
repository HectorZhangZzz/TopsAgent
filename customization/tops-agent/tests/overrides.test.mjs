import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { access, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import vm from 'node:vm';
import { buildOverrides } from '../scripts/build-overrides.mjs';

const upstreamDir = process.env.TOPS_UPSTREAM_DIR;
const digest = value => createHash('sha256').update(value).digest('hex');
const absent = async name => access(name).then(() => false, () => true);
const settle = () => new Promise(resolve => setImmediate(resolve));

async function temporary(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'tops-overrides-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

test('generated real release modules preserve source bytes and built-in theme preference behavior', { skip: !upstreamDir }, async t => {
  const temporaryDir = await temporary(t);
  const outDir = path.join(temporaryDir, 'release');
  const manifest = await buildOverrides({ upstreamDir, outDir });
  assert.equal(manifest.overrides.length, 9);
  assert.ok(manifest.iconReplacement.symbolCount > 20);
  for (const file of manifest.overrides) {
    assert.equal(digest(await readFile(path.join(upstreamDir, file.path))), file.beforeSha256);
    const compiled = await readFile(path.join(outDir, file.path), 'utf8');
    assert.equal(digest(compiled), file.afterSha256);
    if (file.path === manifest.inputs.iconRegistry.path) {
      const check = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: compiled, encoding: 'utf8' });
      assert.equal(check.status, 0, check.stderr);
    } else {
      new vm.Script(compiled, { filename: file.path });
    }
  }
  const text = await readFile(path.join(outDir, '@deepseek-ai/dsh-client-ui-theme/lib/client.js'), 'utf8');
  const registry = await readFile(path.join(upstreamDir, manifest.inputs.iconRegistry.path), 'utf8');
  const symbols = Object.fromEntries([...registry.matchAll(/"([a-z][a-z0-9-]+)":\{size:\d+/gu)]
    .flatMap(match => ['regular', 'medium'].map(weight => [`dsw-icon-${match[1]}-${weight}`, '<svg/>'])));
  let definition;
  let mediaListener;
  const media = { matches: false, addEventListener: (_, listener) => { mediaListener = listener; }, removeEventListener() {} };
  const context = vm.createContext({
    window: { __ModuleLoader__: { load: value => { definition = value; } } },
    matchMedia: () => media,
  });
  new vm.Script(text).runInContext(context);
  const loaded = definition.factory(name => name === '@deepseek-ai/dsh-client-ui-primitives' ? { ICON_SYMBOLS: symbols } : {});
  const writes = [];
  let durable = { preference: 'dark', fontSize: 14, codeFontSize: 11, terminalFontSize: 13, textFontFamily: '', codeFontFamily: '', terminalFontFamily: '' };
  const host = {
    getSnapshot: () => ({ value: durable }),
    subscribe: () => () => {},
    set: (key, value) => { writes.push([key, value]); durable = { ...durable, [key]: value }; return Promise.resolve(true); },
  };
  const ctx = { effect: callback => callback(), inject() {}, emit() {} };
  const runtime = new loaded.ThemeRuntime(ctx, host);
  assert.equal(runtime.getTheme().preference, 'dark');
  assert.equal(runtime.getTheme().active.colorScheme, 'dark');
  assert.deepEqual(Array.from(runtime.getTheme().themes, theme => theme.id), ['light', 'dark']);
  const initialIcons = JSON.stringify(runtime.getTheme().active.icons);
  assert.equal(Object.keys(runtime.getTheme().active.icons).length, manifest.iconReplacement.symbolCount);
  runtime.setTheme('light');
  await settle();
  assert.deepEqual(writes.at(-1), ['preference', 'light']);
  assert.equal(runtime.getTheme().active.colorScheme, 'light');
  assert.equal(JSON.stringify(runtime.getTheme().active.icons), initialIcons);
  runtime.setTheme('system');
  await settle();
  assert.deepEqual(writes.at(-1), ['preference', 'system']);
  media.matches = true;
  mediaListener();
  assert.equal(runtime.getTheme().preference, 'system');
  assert.equal(runtime.getTheme().active.colorScheme, 'dark');
  assert.equal(JSON.stringify(runtime.getTheme().active.icons), initialIcons);
  assert.throws(() => runtime.setTheme('tops-dark'), /not registered/u);
});

test('unsupported upstream version is rejected before output creation', async t => {
  const temporaryDir = await temporary(t);
  const upstream = path.join(temporaryDir, 'node_modules');
  const packageDir = path.join(upstream, '@deepseek-ai/dsh');
  await mkdir(packageDir, { recursive: true });
  await writeFile(path.join(packageDir, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.2.3' }));
  const outDir = path.join(temporaryDir, 'release');
  await assert.rejects(buildOverrides({ upstreamDir: upstream, outDir }), /Unsupported upstream version/u);
  assert.equal(await absent(outDir), true);
});

test('changed release anchor is rejected without producing a partial overlay', { skip: !upstreamDir }, async t => {
  const temporaryDir = await temporary(t);
  const goodDir = path.join(temporaryDir, 'good');
  const manifest = await buildOverrides({ upstreamDir, outDir: goodDir });
  const fixture = path.join(temporaryDir, 'node_modules');
  const files = new Set(['@deepseek-ai/dsh/package.json', '@deepseek-ai/dsh-web-frontend/package.json', '@deepseek-ai/dsh-web-frontend/dist/index.html', manifest.inputs.iconRegistry.path]);
  for (const entry of manifest.overrides) {
    files.add(entry.path);
    files.add(`${entry.path.split('/').slice(0, 2).join('/')}/package.json`);
  }
  for (const relative of files) {
    const destination = path.join(fixture, relative);
    await mkdir(path.dirname(destination), { recursive: true });
    await copyFile(path.join(upstreamDir, relative), destination);
  }
  const changed = path.join(fixture, '@deepseek-ai/dsh-client-ui-layout/lib/client.js');
  await writeFile(changed, (await readFile(changed, 'utf8')).replace('const productTitle = "DeepSeek Harness";', 'const productTitle = "Different upstream title";'));
  const outDir = path.join(temporaryDir, 'rejected');
  await assert.rejects(buildOverrides({ upstreamDir: fixture, outDir }), /Product browser title: expected 1 anchor occurrence\(s\), found 0/u);
  assert.equal(await absent(outDir), true);
});
