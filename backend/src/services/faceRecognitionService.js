const fs = require('fs');
const { fileURLToPath } = require('url');
const jpeg = require('jpeg-js');
const { PNG } = require('pngjs');
const { getModelInventory } = require('../config/faceConfig');
const AppError = require('../utils/AppError');

let humanInstance = null;
let humanLoadPromise = null;
let fetchShimInstalled = false;

function installLocalFileFetchShim() {
  if (fetchShimInstalled) return;
  const origFetch = global.fetch;
  global.fetch = async (url, opts) => {
    if (typeof url === 'string' && url.startsWith('file://')) {
      const filePath = fileURLToPath(url);
      const buf = fs.readFileSync(filePath);
      return new Response(buf, { status: 200 });
    }
    return origFetch(url, opts);
  };
  fetchShimInstalled = true;
}

async function getHumanEngine() {
  if (humanInstance) return humanInstance;
  if (!humanLoadPromise) {
    humanLoadPromise = (async () => {
      installLocalFileFetchShim();
      const inventory = getModelInventory();
      if (!inventory.available) {
        throw new AppError(
          `Face recognition models missing: ${inventory.missing.join(', ')}`,
          500,
          'FACE_MODELS_MISSING'
        );
      }

      const { Human } = require(inventory.humanWasmBundlePath);
      const human = new Human({
        backend: 'wasm',
        wasmPath: inventory.wasmPath,
        modelBasePath: inventory.modelBasePath,
        async: true,
        warmup: 'none',
        debug: false,
        face: {
          enabled: true,
          detector: { enabled: true, maxDetected: 4, minConfidence: 0.45, rotation: true },
          mesh: { enabled: true },
          description: { enabled: true },
          antispoof: { enabled: true },
          liveness: { enabled: true },
          emotion: { enabled: false },
          iris: { enabled: false },
        },
        body: { enabled: false },
        hand: { enabled: false },
        object: { enabled: false },
        gesture: { enabled: false },
      });

      await human.load();
      humanInstance = human;
      return human;
    })();
  }
  return humanLoadPromise;
}

function decodeImageBufferToRgb(buffer, mimeType = '') {
  const isPng =
    mimeType === 'image/png' ||
    (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47);

  let width;
  let height;
  let rgba;

  if (isPng) {
    const parsed = PNG.sync.read(buffer);
    width = parsed.width;
    height = parsed.height;
    rgba = parsed.data;
  } else {
    const decoded = jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true });
    width = decoded.width;
    height = decoded.height;
    rgba = decoded.data;
  }

  if (!width || !height || width < 80 || height < 80) {
    throw new AppError(
      'Image resolution is too low for face analysis (minimum 80x80).',
      400,
      'LOW_IMAGE_QUALITY'
    );
  }

  const rgb = new Int32Array(width * height * 3);
  let brightnessSum = 0;

  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    rgb[j] = r;
    rgb[j + 1] = g;
    rgb[j + 2] = b;
    brightnessSum += 0.299 * r + 0.587 * g + 0.114 * b;
  }

  const avgBrightness = brightnessSum / (width * height);
  return { width, height, rgb, avgBrightness };
}

async function extractSingleFaceFeatures(buffer, mimeType = 'image/jpeg') {
  const { width, height, rgb, avgBrightness } = decodeImageBufferToRgb(buffer, mimeType);

  if (avgBrightness < 25 || avgBrightness > 245) {
    return {
      status: 'LOW_IMAGE_QUALITY',
      reason: 'Image lighting is too dark or overexposed.',
      embedding: null,
    };
  }

  const human = await getHumanEngine();
  const tensor = human.tf.tensor3d(rgb, [height, width, 3], 'int32');

  let result;
  try {
    result = await human.detect(tensor);
  } finally {
    human.tf.dispose(tensor);
  }

  const faces = result?.face || [];
  if (faces.length === 0) {
    return {
      status: 'NO_FACE_DETECTED',
      reason: 'No face detected in the submitted image.',
      embedding: null,
    };
  }

  if (faces.length > 1) {
    return {
      status: 'MULTIPLE_FACES',
      reason: 'Multiple faces detected. Only one person may appear in the frame.',
      embedding: null,
    };
  }

  const face = faces[0];
  const confidence = face.boxScore ?? face.faceScore ?? face.score ?? 0;
  const embedding = Array.isArray(face.embedding) ? face.embedding : null;

  if (confidence < 0.45 || !embedding || embedding.length === 0) {
    return {
      status: 'LOW_IMAGE_QUALITY',
      reason: 'Face could not be clearly encoded. Please retake in clear lighting.',
      embedding: null,
    };
  }

  return {
    status: 'OK',
    embedding,
    boxScore: confidence,
    antispoofScore: typeof face.antispoof === 'number' ? face.antispoof : null,
    livenessScore: typeof face.liveness === 'number' ? face.liveness : null,
    rotation: face.rotation?.angle || null,
  };
}

function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length !== vecB.length || vecA.length === 0) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i += 1) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

const service = {
  getHumanEngine,
  extractSingleFaceFeatures,
  cosineSimilarity,
};

async function verifyOneToOne({ imageBuffer, mimeType, storedEmbeddings = [], threshold = null }) {
  const startedAt = Date.now();
  const analysis = await service.extractSingleFaceFeatures(imageBuffer, mimeType);

  if (analysis.status !== 'OK') {
    return {
      faceResult: analysis.status,
      reason: analysis.reason,
      similarityScore: null,
      thresholdUsed: threshold,
      antispoofScore: null,
      livenessScore: null,
      processingTimeMs: Date.now() - startedAt,
    };
  }

  let maxSimilarity = -1;
  for (const template of storedEmbeddings) {
    const sim = cosineSimilarity(analysis.embedding, template);
    if (sim > maxSimilarity) {
      maxSimilarity = sim;
    }
  }

  const roundedSimilarity = Math.round(maxSimilarity * 10000) / 10000;
  const processingTimeMs = Date.now() - startedAt;

  // If no calibrated threshold is configured yet, escalate to MANUAL_REVIEW rather than inventing an untested threshold
  if (threshold === null || threshold === undefined || !Number.isFinite(threshold)) {
    return {
      faceResult: 'MANUAL_REVIEW',
      reason: 'Similarity threshold is not calibrated; routed to manual review.',
      similarityScore: roundedSimilarity,
      thresholdUsed: null,
      antispoofScore: analysis.antispoofScore,
      livenessScore: analysis.livenessScore,
      processingTimeMs,
    };
  }

  const matched = maxSimilarity >= threshold;
  return {
    faceResult: matched ? 'VERIFIED' : 'NO_MATCH',
    reason: matched
      ? 'Face matched registered member template'
      : 'Captured face did not match registered member template',
    similarityScore: roundedSimilarity,
    thresholdUsed: threshold,
    antispoofScore: analysis.antispoofScore,
    livenessScore: analysis.livenessScore,
    processingTimeMs,
  };
}

service.verifyOneToOne = verifyOneToOne;

module.exports = service;
