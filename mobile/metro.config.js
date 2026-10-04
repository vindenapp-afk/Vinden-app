// Monorepo-aware Metro config: mobile/ consumes @hatch/ui from ../design-system
// via the root npm workspace (hoisted to root node_modules, not vendored here —
// see mobile/README or docs/development for the ADR this avoids repeating).
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '..');

const config = getDefaultConfig(projectRoot);
// Web uses compressed fonts; native continues to bundle the original TTFs.
config.resolver.assetExts = [...new Set([...config.resolver.assetExts, 'woff'])];

config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];
config.resolver.unstable_enableSymlinks = true;
// @hatch/ui's package.json uses "exports" (not "main") to point consumers at
// its TS source — "main" is reserved for its own `expo start` gallery entry.
config.resolver.unstable_enablePackageExports = true;

module.exports = config;
