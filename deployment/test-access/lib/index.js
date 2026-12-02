/** Temporary test access, explicitly requested by the developer-board owner. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

export const inject = ['connection', 'webServer'];
// The board exposes its hotspot directly and its Ethernet address through DNAT.
const HOSTS = new Set(['192.168.111.105', '192.168.11.1']);
const PORT = 3080;
const AUTHORITIES = new Set([...HOSTS].map(host => `${host}:${PORT}`));
const CONNECTION_ROOT = '/opt/tops-agent/releases/20261124-core/app/node_modules/@deepseek-ai/dsh-client-connection/';
const CONNECTION_SHA256 = '0ebcca7583e082716f79b0b55bc1749d48269cc8db2989b043b321b57abd3684';

function methodDescriptor(value, key) {
  for (let current = value; current; current = Object.getPrototypeOf(current)) {
    const descriptor = Object.getOwnPropertyDescriptor(current, key);
    if (descriptor) return descriptor;
  }
}

function authority(request) {
  return request.headers instanceof Headers
    ? request.headers.get('host')
    : request.headers.host;
}

/** Decorate only the active test listener; retain the original Host/Origin fence. */
export function installTestAccess(connection, getServer) {
  const keys = ['admit', 'authorizeIndex'];
  const saved = Object.fromEntries(keys.map(key => [key, Object.getOwnPropertyDescriptor(connection, key)]));
  if (keys.some(key => saved[key])) throw new Error('test-access: connection already has method overrides');
  const originalAdmit = methodDescriptor(connection, 'admit')?.value;
  const originalIndex = methodDescriptor(connection, 'authorizeIndex')?.value;
  if (typeof originalAdmit !== 'function' || typeof originalIndex !== 'function'
      || !connection.browserPeer?.signal) throw new Error('test-access: unsupported connection interface');
  let active = true;
  function scoped(request) {
    if (!active) return false;
    const server = getServer();
    return HOSTS.has(server.host) && server.port === PORT
      && server.protocol === 'http:' && AUTHORITIES.has(authority(request));
  }
  function admit(request) {
    const result = originalAdmit.call(this, request);
    if (result.rejection === 401 && scoped(request) && !this.browserPeer.signal.aborted) {
      return { peer: this.browserPeer };
    }
    return result;
  }
  function authorizeIndex(request, response) {
    if (!scoped(request)) return originalIndex.call(this, request, response);
    const result = this.admit(request);
    if (!('rejection' in result)) return true;
    response.writeHead(result.rejection);
    response.end(result.rejection === 403 ? 'forbidden' : 'unauthorized');
    return false;
  }
  const overrides = { admit, authorizeIndex };
  for (const key of keys) Object.defineProperty(connection, key, {
    value: overrides[key], configurable: true, writable: true,
  });
  return () => {
    active = false;
    for (const key of keys) {
      if (Object.getOwnPropertyDescriptor(connection, key)?.value !== overrides[key]) continue;
      if (saved[key]) Object.defineProperty(connection, key, saved[key]);
      else delete connection[key];
    }
  };
}

/** Reject unreviewed runtime upgrades instead of silently broadening test access. */
export function apply(ctx) {
  const metadata = JSON.parse(readFileSync(CONNECTION_ROOT + 'package.json', 'utf8'));
  const hash = createHash('sha256').update(readFileSync(CONNECTION_ROOT + 'lib/index.js')).digest('hex');
  if (metadata.version !== '0.2.2-rc.1' || hash !== CONNECTION_SHA256) {
    throw new Error('test-access: connection runtime changed; reevaluate before enabling');
  }
  if (!HOSTS.has(ctx.webServer.host)) throw new Error('test-access: unexpected listener address');
  ctx.effect(() => installTestAccess(ctx.connection, () => ctx.webServer), 'tops-agent: temporary test access');
}
