/**
 * Client-side frame quality, single-face validation, and head-pose/eye-blink helpers.
 * Note: Authoritative face matching and anti-spoofing always run on the backend.
 */

export function analyzeFrameQuality(videoEl, sampleCanvas) {
  if (!videoEl || !sampleCanvas || videoEl.videoWidth === 0 || videoEl.videoHeight === 0) {
    return { brightness: 0, sharpness: 0, ok: false, reason: 'Camera frame not ready' };
  }

  const targetW = 160;
  const targetH = 120;
  sampleCanvas.width = targetW;
  sampleCanvas.height = targetH;

  const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(videoEl, 0, 0, targetW, targetH);
  const { data } = ctx.getImageData(0, 0, targetW, targetH);

  const gray = new Float32Array(targetW * targetH);
  let sumLuma = 0;

  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    gray[p] = luma;
    sumLuma += luma;
  }

  const brightness = Math.round(sumLuma / gray.length);

  // Laplacian variance for blur estimation
  let lapSum = 0;
  let lapSqSum = 0;
  let count = 0;
  for (let y = 1; y < targetH - 1; y += 1) {
    for (let x = 1; x < targetW - 1; x += 1) {
      const idx = y * targetW + x;
      const lap =
        gray[idx - targetW] +
        gray[idx + targetW] +
        gray[idx - 1] +
        gray[idx + 1] -
        4 * gray[idx];
      lapSum += lap;
      lapSqSum += lap * lap;
      count += 1;
    }
  }

  const meanLap = lapSum / Math.max(1, count);
  const sharpness = Math.round(lapSqSum / Math.max(1, count) - meanLap * meanLap);

  if (brightness < 45) {
    return {
      brightness,
      sharpness,
      ok: false,
      reason: 'Lighting is too dark. Move to a brighter area.',
    };
  }
  if (brightness > 230) {
    return {
      brightness,
      sharpness,
      ok: false,
      reason: 'Image is overexposed. Avoid direct bright light behind you.',
    };
  }
  if (sharpness < 35) {
    return {
      brightness,
      sharpness,
      ok: false,
      reason: 'Camera image looks blurry. Hold steady and clean your lens.',
    };
  }

  return { brightness, sharpness, ok: true, reason: '' };
}

export function extractHeadPoseAndBlink(face) {
  if (!face) {
    return { yawDeg: 0, pitchDeg: 0, rollDeg: 0, eyeAspectRatio: 0, isBlinking: false };
  }

  const angle = face.rotation?.angle || {};
  const radToDeg = (rad) => Math.round(((rad || 0) * 180) / Math.PI);

  const yawDeg = radToDeg(angle.yaw);
  const pitchDeg = radToDeg(angle.pitch);
  const rollDeg = radToDeg(angle.roll);

  // Compute Eye Aspect Ratio (EAR) from MediaPipe/Human 468-point mesh if available
  let eyeAspectRatio = 0.3;
  const mesh = face.mesh;
  if (Array.isArray(mesh) && mesh.length >= 387) {
    const dist = (a, b) => {
      if (!a || !b) return 0;
      const dx = a[0] - b[0];
      const dy = a[1] - b[1];
      return Math.hypot(dx, dy);
    };
    // Left eye landmarks (159 top, 145 bottom, 33 outer, 133 inner)
    const leftVert = dist(mesh[159], mesh[145]);
    const leftHoriz = dist(mesh[33], mesh[133]) || 1;
    // Right eye landmarks (386 top, 374 bottom, 362 inner, 263 outer)
    const rightVert = dist(mesh[386], mesh[374]);
    const rightHoriz = dist(mesh[362], mesh[263]) || 1;

    eyeAspectRatio = Number(((leftVert / leftHoriz + rightVert / rightHoriz) / 2).toFixed(3));
  }

  return {
    yawDeg,
    pitchDeg,
    rollDeg,
    eyeAspectRatio,
    isBlinking: eyeAspectRatio > 0 && eyeAspectRatio < 0.19,
  };
}

export function evaluateFaceFrame(faces = [], videoWidth = 640, videoHeight = 480, quality = { ok: true }) {
  if (!faces || faces.length === 0) {
    return {
      status: 'NO_FACE_DETECTED',
      canCapture: false,
      message: 'No face detected. Position your face inside the frame.',
      face: null,
    };
  }

  if (faces.length > 1) {
    return {
      status: 'MULTIPLE_FACES',
      canCapture: false,
      message: 'Multiple faces detected. Ensure only you are in front of the camera.',
      face: null,
    };
  }

  const face = faces[0];
  const confidence = face.boxScore ?? face.faceScore ?? face.score ?? 0;
  if (confidence < 0.5) {
    return {
      status: 'NO_FACE_DETECTED',
      canCapture: false,
      message: 'Face not clearly visible. Look directly toward the camera.',
      face: null,
    };
  }

  const [, , boxW, boxH] = face.box || [0, 0, 0, 0];
  const minWidthRatio = videoWidth > 0 ? boxW / videoWidth : 0;
  const minHeightRatio = videoHeight > 0 ? boxH / videoHeight : 0;
  if (minWidthRatio < 0.18 || minHeightRatio < 0.2) {
    return {
      status: 'LOW_IMAGE_QUALITY',
      canCapture: false,
      message: 'Move closer to the camera so your face fills the guide.',
      face,
    };
  }

  if (!quality.ok) {
    return {
      status: 'LOW_IMAGE_QUALITY',
      canCapture: false,
      message: quality.reason,
      face,
    };
  }

  return {
    status: 'OK',
    canCapture: true,
    message: 'Face aligned and ready',
    face,
  };
}

export function isLivenessActionCompleted(actionKey, headPose, baselinePose) {
  if (!headPose) return false;
  const baseYaw = baselinePose?.yawDeg || 0;
  const basePitch = baselinePose?.pitchDeg || 0;
  const baseEar = baselinePose?.eyeAspectRatio || 0.3;

  switch (actionKey) {
    case 'blink':
      return Boolean(headPose.isBlinking) || baseEar - headPose.eyeAspectRatio >= 0.045;
    case 'turn_left':
    case 'turn_right':
      return Math.abs(headPose.yawDeg - baseYaw) >= 10 || Math.abs(headPose.yawDeg) >= 10;
    case 'look_up':
      return Math.abs(headPose.pitchDeg - basePitch) >= 7 || Math.abs(headPose.pitchDeg) >= 7;
    case 'center':
      return Math.abs(headPose.yawDeg) <= 10 && Math.abs(headPose.pitchDeg) <= 14;
    default:
      return false;
  }
}
