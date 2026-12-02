// The native connection carrier enforces Host, Origin and owner access for this route.
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';

export const inject = ['connection'];
export const LIMIT = 4 * 1024 * 1024;
const ACTIVE = 2; // Cordis FiberState.ACTIVE in the pinned runtime.
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function hasPluginFilename(request) {
  try {
    const name = decodeURIComponent(request.headers.get('x-tops-plugin-filename') ?? '');
    return /^[^/\\\u0000-\u001f\u007f]+\.topsagent$/i.test(name);
  } catch {
    return false;
  }
}

// Prefer the current format. Only artifacts in the device catalog are ever looked up.
async function installedArtifact(path, legacyPath) {
  for (const candidate of [path, legacyPath]) {
    try {
      return { path: candidate, file: await open(candidate, 'r') };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}

function readCatalog(data) {
  if (data.platform !== 'ea6530' || !Array.isArray(data.releases)) throw Error('Invalid EA6530 release catalog');
  const catalog = new Map();
  const ids = new Set();
  for (const row of data.releases) {
    const validText = text => typeof text === 'string' && text.trim().length > 0 && text.length <= 100;
    if (!row || typeof row.id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(row.id) ||
        !validText(row.label) || !validText(row.version) || typeof row.sha256 !== 'string' ||
        !/^[a-f0-9]{64}$/.test(row.sha256) || !Number.isSafeInteger(row.bytes) ||
        row.bytes < 1 || row.bytes > LIMIT || catalog.has(row.sha256) || ids.has(row.id)) {
      throw Error('Invalid or duplicate official release entry');
    }
    catalog.set(row.sha256, row);
    ids.add(row.id);
  }
  return catalog;
}

function response(status, body) {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
}

class UploadError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function readUpload(request, limit, retain) {
  const length = request.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) {
    throw new UploadError(413, '文件超出大小限制');
  }
  if (!request.body) {
    if (retain) throw new UploadError(400, '请选择插件文件');
    return null;
  }
  const chunks = [];
  let received = 0;
  const reader = request.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > limit) throw new UploadError(413, '文件超出大小限制');
      if (retain) chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (!retain) return null;
  if (!received) throw new UploadError(400, '插件文件为空');
  return Buffer.concat(chunks, received);
}

// A release is one bundled ES module. Import the bytes just verified, never a mutable file path.
// Inputs and filenames supplied by a browser cannot become module specifiers or filesystem paths.
export async function activateModule(ctx, bytes) {
  const module = await import('data:text/javascript;base64,' + bytes.toString('base64'));
  const fiber = ctx.plugin(module.default ?? module);
  try {
    await fiber.await();
    if (fiber.state !== ACTIVE) throw Error('Required plugin services are unavailable');
  } catch (error) {
    await fiber.dispose();
    throw error;
  }
  return () => fiber.dispose();
}

export async function createInstaller({ catalogData, directory, activate, report }) {
  const catalog = readCatalog(catalogData);
  const active = new Map();
  const failed = new Set();
  let busy = false;
  const fileFor = row => join(directory, row.sha256 + '.topsagent');
  const project = row => ({ id: row.id, label: row.label, version: row.version });
  // Unlisted or superseded files are implicitly revoked; enumerate only the current release catalog.
  for (const row of catalog.values()) {
    try {
      const path = fileFor(row);
      const artifact = await installedArtifact(path, join(directory, row.sha256 + '.mjs'));
      if (!artifact) continue;
      let bytes;
      try {
        if ((await artifact.file.stat()).size !== row.bytes) throw Error('Installed file size mismatch');
        bytes = await artifact.file.readFile();
      } finally {
        await artifact.file.close();
      }
      if (hash(bytes) !== row.sha256) throw Error('Installed file digest mismatch');
      await activate(bytes);
      active.set(row.id, project(row));
      if (artifact.path !== path) {
        // A read-only install can still run the verified legacy file and migrate on a later boot.
        await rename(artifact.path, path).catch(error => report(row.id, error));
      }
    } catch (error) {
      failed.add(row.id);
      report(row.id, error);
    }
  }

  return async function handle(request) {
    if (request.method === 'GET') {
      return response(200, { installed: [...active.values()], unavailable: [...failed].map(id => project([...catalog.values()].find(row => row.id === id))) });
    }
    if (request.method !== 'POST') return response(405, { error: '请求方式无效' });
    let rejection;
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/octet-stream' || !hasPluginFilename(request)) {
      rejection = response(415, { error: '请选择 .topsagent 插件文件' });
    } else if (!catalog.size) {
      rejection = response(403, { error: '此版本尚未登记可安装的官方插件' });
    } else if (busy) {
      rejection = response(409, { error: '另一项安装进行中，请稍后重试' });
    }
    if (!rejection) busy = true;
    let temporary;
    let deactivate;
    try {
      // The HTTP bridge closes unread uploads. Drain rejected files within the same
      // limit so browsers get the response, without retaining any rejected chunks.
      const bytes = await readUpload(request, LIMIT, !rejection);
      if (rejection) return rejection;
      const row = catalog.get(hash(bytes));
      if (!row || row.bytes !== bytes.byteLength) throw new UploadError(403, '文件与已登记的官方版本不匹配');
      if (active.has(row.id)) return response(200, { installed: project(row), existing: true });
      await mkdir(directory, { recursive: true, mode: 0o700 });
      temporary = join(directory, randomUUID() + '.tmp');
      const handle = await open(temporary, 'wx', 0o600);
      try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
      deactivate = await activate(bytes);
      await rename(temporary, fileFor(row));
      temporary = undefined;
      active.set(row.id, project(row));
      failed.delete(row.id);
      return response(201, { installed: project(row), existing: false });
    } catch (error) {
      if (deactivate) await deactivate();
      if (error instanceof UploadError) return response(error.status, { error: error.message });
      report('upload', error);
      return response(500, { error: '插件未能安装，请检查设备日志' });
    } finally {
      if (temporary) await unlink(temporary).catch(error => report('staging', error));
      if (!rejection) busy = false;
    }
  };
}

export async function apply(ctx) {
  const catalogData = JSON.parse(await readFile(new URL('../official-releases.json', import.meta.url), 'utf8'));
  const fetch = await createInstaller({
    catalogData,
    directory: '/var/lib/tops-agent/official-plugins',
    activate: bytes => activateModule(ctx, bytes),
    report: (id, error) => ctx.logger.warn('TopsFuture plugin %s: %s', id, error.message),
  });
  ctx.connection.fetch.register({ path: '/api/tops.plugins', methods: ['GET'], requestBody: 'buffered', fetch });
  ctx.connection.fetch.register({ path: '/api/tops.plugins.install', methods: ['POST'], requestBody: 'streaming', fetch });
}
