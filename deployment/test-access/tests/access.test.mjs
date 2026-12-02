import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { inject, installTestAccess } from '../lib/index.js';

const BOARD_AUTHORITY = '192.168.111.105:3080';
const goodServer = () => ({ host: '192.168.111.105', port: 3080, protocol: 'http:' });
const request = (headers = {}) => ({ headers: { host: BOARD_AUTHORITY, ...headers } });

function response() {
  return {
    status: undefined,
    body: undefined,
    writeHead(status) { this.status = status; return this; },
    end(body) { this.body = body; },
  };
}

function fixture() {
  const lifetime = new AbortController();
  const counts = { admit: 0, index: 0 };
  const peer = { id: 'browser-owner', principal: { kind: 'owner' }, signal: lifetime.signal };
  class Connection {
    constructor() { this.browserPeer = peer; }
    admit(input) {
      counts.admit++;
      const header = name => input.headers instanceof Headers ? input.headers.get(name) : input.headers[name];
      if (header('origin') === 'https://foreign.example') return { rejection: 403 };
      return header('cookie') === 'valid' ? { peer: this.browserPeer } : { rejection: 401 };
    }
    requestRejection(input) {
      const admission = this.admit(input);
      return 'rejection' in admission ? admission.rejection : undefined;
    }
    admitConnection(input) {
      const admission = this.admit(input);
      return 'rejection' in admission ? admission : { ...admission, release: async () => {} };
    }
    authorizeIndex(input, output) {
      counts.index++;
      const result = this.admit(input);
      if (!('rejection' in result)) return true;
      output.writeHead(result.rejection);
      output.end(result.rejection === 403 ? 'forbidden' : 'unauthorized');
      return false;
    }
  }
  return { connection: new Connection(), lifetime, peer, counts, prototype: Connection.prototype };
}

test('anonymous root, API and inherited WebSocket admission share the existing browser owner', async () => {
  assert.deepEqual(inject, ['connection', 'webServer']);
  const { connection, peer, counts } = fixture();
  const restore = installTestAccess(connection, goodServer);
  try {
    assert.deepEqual(connection.admit(request()), { peer });
    assert.equal(connection.requestRejection(request()), undefined);
    const socket = connection.admitConnection(request());
    assert.equal(socket.peer, peer);
    await socket.release();
    const output = response();
    assert.equal(connection.authorizeIndex(request(), output), true);
    assert.equal(output.status, undefined, 'index is admitted without minting a credential');
    assert.equal(counts.index, 0, 'token redirect owner is untouched on the scoped bypass');
    assert.deepEqual(connection.admit(request({ cookie: 'valid' })), { peer });
    assert.equal(connection.authorizeIndex({ headers: new Headers({ host: BOARD_AUTHORITY }) }, response()), true);
  } finally { restore(); }
});

test('an original Host/Origin refusal stays 403 for root, API and WebSocket', () => {
  const { connection } = fixture();
  const restore = installTestAccess(connection, goodServer);
  try {
    const input = request({ origin: 'https://foreign.example' });
    assert.deepEqual(connection.admit(input), { rejection: 403 });
    assert.equal(connection.requestRejection(input), 403);
    assert.deepEqual(connection.admitConnection(input), { rejection: 403 });
    const output = response();
    assert.equal(connection.authorizeIndex(input, output), false);
    assert.equal(output.status, 403);
    assert.equal(output.body, 'forbidden');
  } finally { restore(); }
});

test('foreign authorities and a changed listener cannot widen anonymous access', () => {
  const { connection, peer } = fixture();
  let server = goodServer();
  const restore = installTestAccess(connection, () => server);
  try {
    for (const host of ['foreign.example:3080', '127.0.0.1:3080', '192.168.111.105', '192.168.111.105:3081', '192.168.111.105:03080']) {
      const input = request({ host });
      assert.deepEqual(connection.admit(input), { rejection: 401 }, host);
      const output = response();
      assert.equal(connection.authorizeIndex(input, output), false, host);
      assert.equal(output.status, 401);
    }
    for (const changed of [
      { host: '0.0.0.0' }, { host: '127.0.0.1' }, { port: 3081 },
      { port: '3080' }, { protocol: 'https:' },
    ]) {
      server = { ...goodServer(), ...changed };
      assert.deepEqual(connection.admit(request()), { rejection: 401 }, JSON.stringify(changed));
      assert.equal(connection.authorizeIndex(request(), response()), false);
      assert.deepEqual(connection.admitConnection(request()), { rejection: 401 });
    }
    // Existing authenticated traffic keeps its original admission outside test scope.
    assert.deepEqual(connection.admit(request({ host: '127.0.0.1:3080', cookie: 'valid' })), { peer });
    server = goodServer();
    assert.equal(connection.admit(request()).peer, peer, 'scope follows the active listener');
  } finally { restore(); }
});

test('an aborted browser peer cannot be revived by temporary admission', () => {
  const { connection, lifetime } = fixture();
  const restore = installTestAccess(connection, goodServer);
  try {
    lifetime.abort();
    assert.deepEqual(connection.admit(request()), { rejection: 401 });
    assert.deepEqual(connection.admitConnection(request()), { rejection: 401 });
    const output = response();
    assert.equal(connection.authorizeIndex(request(), output), false);
    assert.equal(output.status, 401);
  } finally { restore(); }
});

test('disposal restores prototype dispatch and disables already-captured wrapper functions', () => {
  const { connection, prototype } = fixture();
  const originalAdmit = connection.admit;
  const originalIndex = connection.authorizeIndex;
  const restore = installTestAccess(connection, goodServer);
  const oldAdmit = Object.getOwnPropertyDescriptor(connection, 'admit').value;
  const oldIndex = Object.getOwnPropertyDescriptor(connection, 'authorizeIndex').value;
  restore();
  restore();
  assert.equal(Object.hasOwn(connection, 'admit'), false);
  assert.equal(Object.hasOwn(connection, 'authorizeIndex'), false);
  assert.equal(connection.admit, originalAdmit);
  assert.equal(connection.authorizeIndex, originalIndex);
  assert.equal(Object.getPrototypeOf(connection), prototype);
  assert.deepEqual(connection.admit(request()), { rejection: 401 });
  assert.deepEqual(oldAdmit.call(connection, request()), { rejection: 401 });
  const output = response();
  assert.equal(oldIndex.call(connection, request(), output), false);
  assert.equal(output.status, 401);
});

test('duplicate or unsupported method overrides fail before changing the connection', () => {
  const { connection } = fixture();
  const restore = installTestAccess(connection, goodServer);
  const descriptor = Object.getOwnPropertyDescriptor(connection, 'admit');
  assert.throws(() => installTestAccess(connection, goodServer), /already has method overrides/);
  assert.deepEqual(Object.getOwnPropertyDescriptor(connection, 'admit'), descriptor);
  restore();
  for (const candidate of [
    {},
    Object.create({ admit() {}, authorizeIndex: 1, browserPeer: { signal: new AbortController().signal } }),
    Object.create({ admit() {}, authorizeIndex() {} }),
    Object.create({ get admit() { return () => {}; }, authorizeIndex() {}, browserPeer: { signal: new AbortController().signal } }),
  ]) {
    assert.throws(() => installTestAccess(candidate, goodServer), /unsupported connection interface/);
    assert.equal(Object.hasOwn(candidate, 'admit'), false);
    assert.equal(Object.hasOwn(candidate, 'authorizeIndex'), false);
  }
});

test('disposal does not overwrite a later independent method replacement', () => {
  const { connection } = fixture();
  const restore = installTestAccess(connection, goodServer);
  const replacement = () => ({ rejection: 403 });
  Object.defineProperty(connection, 'admit', { value: replacement, configurable: true });
  restore();
  assert.equal(Object.getOwnPropertyDescriptor(connection, 'admit').value, replacement);
  assert.equal(Object.hasOwn(connection, 'authorizeIndex'), false);
});

test('captured wrappers do not read an inactive injected server after disposal', () => {
  const { connection } = fixture();
  let available = true;
  let reads = 0;
  const restore = installTestAccess(connection, () => {
    reads++;
    if (!available) throw new Error('webServer context is inactive');
    return goodServer();
  });
  const oldAdmit = Object.getOwnPropertyDescriptor(connection, 'admit').value;
  const oldIndex = Object.getOwnPropertyDescriptor(connection, 'authorizeIndex').value;
  restore();
  available = false;
  assert.deepEqual(oldAdmit.call(connection, request()), { rejection: 401 });
  const output = response();
  assert.equal(oldIndex.call(connection, request(), output), false);
  assert.equal(output.status, 401);
  assert.equal(reads, 0);
});

test('real installed Cordis proxies affect raw this.admit dispatch and restore it on effect disposal', async () => {
  const stage = '/Users/hectorzhang/Desktop/workplace/agentbox/tmp/dsh-stage/package.json';
  const require = createRequire(stage);
  const { Context, Service } = await import(pathToFileURL(require.resolve('@deepseek-ai/cordis')).href);
  const root = new Context();
  const lifetime = new AbortController();
  class Connection extends Service {
    constructor(ctx) {
      super(ctx, 'connection');
      this.browserPeer = { id: 'actual-proxy-owner', signal: lifetime.signal, principal: { kind: 'owner' } };
    }
    admit() { return { rejection: 401 }; }
    requestRejection(input) { return this.admit(input).rejection; }
    admitConnection(input) { return this.admit(input); }
    authorizeIndex(_input, output) { output.writeHead(401); output.end('unauthorized'); return false; }
  }
  const raw = new Connection(root);
  const proxy = root.extend().get('connection', false);
  const beforeAdmit = Connection.prototype.admit;
  const beforeIndex = Connection.prototype.authorizeIndex;
  const restore = root.effect(() => installTestAccess(proxy, goodServer), 'test temporary admission');
  try {
    assert.equal(raw.admit(request()).peer, raw.browserPeer);
    assert.equal(raw.admitConnection(request()).peer, raw.browserPeer);
    assert.equal(raw.requestRejection(request()), undefined);
    assert.equal(proxy.admitConnection(request()).peer, raw.browserPeer);
    assert.equal(raw.authorizeIndex(request(), response()), true);
    assert.equal(proxy.authorizeIndex(request(), response()), true);
    restore();
    assert.equal(Object.hasOwn(raw, 'admit'), false);
    assert.equal(Object.hasOwn(raw, 'authorizeIndex'), false);
    assert.equal(raw.admit, beforeAdmit);
    assert.equal(raw.authorizeIndex, beforeIndex);
    assert.deepEqual(raw.admitConnection(request()), { rejection: 401 });
    assert.equal(proxy.requestRejection(request()), 401);
  } finally {
    restore();
    await root.fiber.dispose();
  }
});

test('hotspot binding admits anonymous root, API and WebSocket for both verified board authorities', async () => {
  const { connection, peer } = fixture();
  const restore = installTestAccess(connection, () => ({ host: '192.168.11.1', port: 3080, protocol: 'http:' }));
  try {
    for (const host of [BOARD_AUTHORITY, '192.168.11.1:3080']) {
      for (const headers of [{ host }, new Headers({ host })]) {
        const input = { headers };
        assert.deepEqual(connection.admit(input), { peer }, host);
        assert.equal(connection.requestRejection(input), undefined, host);
        const socket = connection.admitConnection(input);
        assert.equal(socket.peer, peer, host);
        await socket.release();
        const output = response();
        assert.equal(connection.authorizeIndex(input, output), true, host);
        assert.equal(output.status, undefined);
      }
    }
  } finally { restore(); }
});

test('hotspot scope rejects third addresses, other ports, cross-site requests and aborted peers', () => {
  const { connection, lifetime } = fixture();
  let server = { host: '192.168.11.1', port: 3080, protocol: 'http:' };
  const restore = installTestAccess(connection, () => server);
  const denied = (input, expected = 401) => {
    assert.deepEqual(connection.admit(input), { rejection: expected });
    assert.equal(connection.requestRejection(input), expected);
    assert.deepEqual(connection.admitConnection(input), { rejection: expected });
    const output = response();
    assert.equal(connection.authorizeIndex(input, output), false);
    assert.equal(output.status, expected);
  };
  try {
    for (const host of ['192.168.11.2:3080', '192.168.111.106:3080', '192.168.11.1:3081', '192.168.11.1', '192.168.111.105:3081']) {
      denied(request({ host }));
    }
    for (const host of [BOARD_AUTHORITY, '192.168.11.1:3080']) {
      denied(request({ host, origin: 'https://foreign.example' }), 403);
    }
    for (const changed of [{ host: '192.168.11.2' }, { host: '0.0.0.0' }, { port: 3081 }, { protocol: 'https:' }]) {
      server = { host: '192.168.11.1', port: 3080, protocol: 'http:', ...changed };
      denied(request({ host: '192.168.11.1:3080' }));
    }
    server = { host: '192.168.11.1', port: 3080, protocol: 'http:' };
    lifetime.abort();
    for (const host of [BOARD_AUTHORITY, '192.168.11.1:3080']) denied(request({ host }));
  } finally { restore(); }
});

test('installed HostConnectionService preserves its real Host/Origin fence across hotspot and DNAT authorities', async () => {
  const require = createRequire('/Users/hectorzhang/Desktop/workplace/agentbox/tmp/dsh-stage/package.json');
  const { Context } = await import(pathToFileURL(require.resolve('@deepseek-ai/cordis')).href);
  const { HostConnectionService } = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-client-connection')).href);
  const root = new Context();
  const server = { host: '192.168.11.1', port: 3080, protocol: 'http:' };
  root.provide('webServer', server);
  const originalAuth = {
    isAuthenticated: () => false,
    authenticateApi: () => undefined,
    authorizeIndex(_input, output) { output.writeHead(401); output.end('unauthorized'); return false; },
  };
  const raw = new HostConnectionService(root, [BOARD_AUTHORITY], originalAuth);
  const restore = root.effect(() => installTestAccess(root.get('connection', false), () => server), 'test dual-authority admission');
  try {
    for (const host of [BOARD_AUTHORITY, '192.168.11.1:3080']) {
      const input = request({ host, origin: `http://${host}`, 'sec-fetch-site': 'same-origin' });
      assert.equal(raw.admit(input).peer, raw.browserPeer);
      assert.equal(raw.admitConnection(input).peer, raw.browserPeer);
      assert.equal(raw.authorizeIndex(input, response()), true);
      for (const extra of [
        { origin: 'https://foreign.example' },
        { 'sec-fetch-site': 'cross-site' },
        { origin: host === BOARD_AUTHORITY ? 'http://192.168.11.1:3080' : `http://${BOARD_AUTHORITY}` },
      ]) {
        const crossSite = request({ ...input.headers, ...extra });
        assert.deepEqual(raw.admit(crossSite), { rejection: 403 });
        assert.deepEqual(raw.admitConnection(crossSite), { rejection: 403 });
        const output = response();
        assert.equal(raw.authorizeIndex(crossSite, output), false);
        assert.equal(output.status, 403);
      }
    }
    for (const host of ['192.168.11.2:3080', '192.168.111.105:3081']) {
      assert.deepEqual(raw.admit(request({ host })), { rejection: 403 });
    }
    assert.deepEqual(raw.admit(request({ host: '192.168.11.1:3081' })), { rejection: 401 });
    restore();
    for (const host of [BOARD_AUTHORITY, '192.168.11.1:3080']) {
      assert.deepEqual(raw.admit(request({ host })), { rejection: 401 });
      assert.equal(raw.authorizeIndex(request({ host }), response()), false);
    }
  } finally {
    restore();
    await root.fiber.dispose();
  }
});
