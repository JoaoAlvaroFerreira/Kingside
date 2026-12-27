const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// SQLite in the browser is a WebAssembly file
config.resolver.assetExts.push('wasm');

module.exports = config;
