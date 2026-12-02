'use strict';
// EM20 headless compatibility. Requires Node --expose-internals.
// This is NOT the native package's full unrestricted internal-module API.
const { isBuiltin } = require('node:module');
function requireBuiltin(id) {
  if (!isBuiltin(id)) {
    const error = new Error(`EM20 shim: builtin is unavailable: ${id}`);
    error.code = 'ERR_EM20_BUILTIN_UNAVAILABLE';
    throw error;
  }
  return require(id);
}
function isAllowedInternalId() { return true; }
function getBindingInfo() {
  return { backend: 'js-expose-internals', native: false,
    platform: process.platform, arch: process.arch,
    nodeVersion: process.version, scope: 'EM20 headless five-module resolver' };
}
module.exports = { requireBuiltin, isAllowedInternalId, getBindingInfo };
module.exports.default = module.exports;
