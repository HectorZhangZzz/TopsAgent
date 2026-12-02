import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, inject } from '../lib/index.js';

function setup() {
  const routes = new Map();
  const transforms = [];
  const disposers = [];
  const ctx = {
    effect(register) { disposers.push(register()); },
    webServer: {
      register(route) {
        assert.equal(route.kind, 'exact');
        assert.ok(!routes.has(route.path));
        routes.set(route.path, route);
        return () => routes.delete(route.path);
      },
      tapIndex(transform) {
        transforms.push(transform);
        return () => transforms.splice(transforms.indexOf(transform), 1);
      },
    },
  };
  apply(ctx);
  return { routes, transforms, dispose: () => disposers.reverse().forEach(dispose => dispose()) };
}

test('brands index metadata while preserving boot state and the existing index admission owner', () => {
  const s = setup();
  assert.deepEqual(inject, ['webServer']);
  const original = '<!doctype html><html><head><meta charset="UTF-8"><base href="./"><title>DeepSeek Harness</title><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/favicon.svg"><meta name="apple-mobile-web-app-title" content="DSH"><script>window.__DSH_BOOT__={"entries":["model-provider"]}</script></head><body><div id="root"></div></body></html>';
  const branded = s.transforms[0](original);
  assert.match(branded, /<title>Tops Agent<\/title>/);
  assert.match(branded, /href="tops-agent\/favicon-dark.svg"/);
  assert.match(branded, /name="apple-mobile-web-app-title" content="Tops Agent"/);
  assert.match(branded, /name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/);
  assert.doesNotMatch(branded, /name="theme-color"/);
  assert.equal((s.transforms[0](branded).match(/name="viewport"/g) ?? []).length, 1);
  assert.ok(branded.includes('<base href="./">'));
  assert.ok(branded.includes('<script>window.__DSH_BOOT__={"entries":["model-provider"]}</script>'));
  assert.ok(branded.endsWith('<body><div id="root"></div></body></html>'));
  assert.equal((s.transforms[0](branded).match(/<title>/g) ?? []).length, 1);
  assert.match(s.transforms[0]('<html><head></head><body></body></html>'), /<head>\s*<title>Tops Agent<\/title>/);
  assert.ok(!s.routes.has('/'));
  assert.ok(!s.routes.has('/api'));
  assert.throws(() => s.transforms[0]('<html><body>missing</body></html>'), /head element/);
  s.dispose();
  assert.equal(s.routes.size, 0);
  assert.equal(s.transforms.length, 0);
});

test('serves only known branding resources, with revalidation and safe SVG headers', async () => {
  const s = setup();
  assert.equal(s.routes.size, 10);
  assert.ok(!s.routes.has('/tops-agent/../home/credentials.json'));
  assert.ok(!s.routes.has('/tops-agent/unknown.svg'));
  const route = s.routes.get('/tops-agent/favicon.svg');
  const response = await route.resource(new Request('http://localhost/tops-agent/favicon.svg'));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/svg+xml');
  assert.equal(response.headers.get('cache-control'), 'no-cache');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('content-security-policy'), "script-src 'none'");
  assert.match(await response.text(), /#3461B5/i);
  const etag = response.headers.get('etag');
  const unchanged = await route.resource(new Request('http://localhost/tops-agent/favicon.svg', { headers: { 'if-none-match': etag } }));
  assert.equal(unchanged.status, 304);
  const head = await route.resource(new Request('http://localhost/tops-agent/favicon.svg', { method: 'HEAD' }));
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  const post = await route.resource(new Request('http://localhost/tops-agent/favicon.svg', { method: 'POST' }));
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET, HEAD');
  s.dispose();
});

test('manifest has a relative app-root start URL without credentials and valid app icons', async () => {
  const s = setup();
  const response = await s.routes.get('/tops-agent/manifest.webmanifest').resource(new Request('http://localhost/tops-agent/manifest.webmanifest'));
  const manifest = await response.json();
  assert.equal(manifest.name, 'Tops Agent');
  assert.equal(manifest.start_url, '../');
  const resolved = new URL(manifest.start_url, 'https://example.com/prefix/tops-agent/manifest.webmanifest');
  assert.equal(resolved.href, 'https://example.com/prefix/');
  assert.ok(!resolved.searchParams.has('token'));
  for (const icon of manifest.icons) assert.ok(s.routes.has(`/tops-agent/${icon.src}`));
  const png = await s.routes.get('/tops-agent/icon-192.png').resource(new Request('http://localhost/tops-agent/icon-192.png'));
  assert.deepEqual(new Uint8Array(await png.arrayBuffer()).slice(0,8), new Uint8Array([137,80,78,71,13,10,26,10]));
  s.dispose();
});
