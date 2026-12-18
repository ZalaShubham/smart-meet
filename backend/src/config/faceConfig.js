const fs = require('fs');
const path = require('path');
const env = require('./env');

const HUMAN_PKG_DIR = path.resolve(
  path.dirname(require.resolve('@vladmandic/human')),
  '..'
);
const HUMAN_MODELS_DIR = path.join(HUMAN_PKG_DIR, 'models');
const HUMAN_WASM_BUNDLE_PATH = path.join(HUMAN_PKG_DIR, 'dist', 'human.node-wasm.js');

const TFJS_WASM_DIR = path.resolve(
  path.dirname(require.resolve('@tensorflow/tfjs-backend-wasm')),
  '..'
);
const WASM_DIST_DIR = path.join(TFJS_WASM_DIR, 'dist');

function toFileUrl(dirPath) {
  const normalized = path.resolve(dirPath).replace(/\\/g, '/');
  return normalized.startsWith('/') ? `file://${normalized}/` : `file:///${normalized}/`;
}

function getModelInventory() {
  const requiredFiles = [
    'blazeface.json',
    'blazeface.bin',
    'facemesh.json',
    'facemesh.bin',
    'faceres.json',
    'faceres.bin',
    'antispoof.json',
    'antispoof.bin',
    'liveness.json',
    'liveness.bin',
  ];

  const missing = requiredFiles.filter(
    (file) => !fs.existsSync(path.join(HUMAN_MODELS_DIR, file))
  );

  return {
    modelsDir: HUMAN_MODELS_DIR,
    humanWasmBundlePath: HUMAN_WASM_BUNDLE_PATH,
    modelBasePath: toFileUrl(HUMAN_MODELS_DIR),
    wasmPath: toFileUrl(WASM_DIST_DIR),
    available: missing.length === 0 && fs.existsSync(HUMAN_WASM_BUNDLE_PATH),
    missing,
  };
}

module.exports = {
  faceSettings: env.face,
  getModelInventory,
};
