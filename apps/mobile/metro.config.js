// Monorepo-aware Metro config: apps/mobile/ consumes @hatch/api from ../../packages/api-client
// via the root npm workspace (hoisted to root node_modules, not vendored here).
// The UI kit lives in apps/mobile/src/ui. Keep watchFolders, the root node_modules
// path and package exports below: @hatch/api needs all three.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '..', '..');

const config = getDefaultConfig(projectRoot);
// Web uses compressed fonts; native continues to bundle the original TTFs.
config.resolver.assetExts = [...new Set([...config.resolver.assetExts, 'woff'])];

config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];
// @hatch/api's package.json uses "exports" to point consumers at its TS source
// (`@hatch/api/feed`, `@hatch/api/works.hooks`, ...).
config.resolver.unstable_enablePackageExports = true;

module.exports = config;
