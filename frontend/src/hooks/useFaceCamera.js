import { useCallback, useEffect, useRef, useState } from 'react';
import Human from '@vladmandic/human';
import {
  analyzeFrameQuality,
  evaluateFaceFrame,
  extractHeadPoseAndBlink,
} from '../utils/faceDetectionUtils';

let sharedHumanInstance = null;
let sharedHumanPromise = null;

async function getBrowserHuman() {
  if (sharedHumanInstance) return sharedHumanInstance;
  if (!sharedHumanPromise) {
    sharedHumanPromise = (async () => {
      const human = new Human({
        modelBasePath: '/models/',
        backend: 'webgl',
        async: true,
        warmup: 'none',
        debug: false,
        face: {
          enabled: true,
          detector: { enabled: true, maxDetected: 3, minConfidence: 0.45, rotation: true },
          mesh: { enabled: true },
          iris: { enabled: true },
          description: { enabled: false },
          emotion: { enabled: false },
          antispoof: { enabled: false },
          liveness: { enabled: false },
        },
        body: { enabled: false },
        hand: { enabled: false },
        object: { enabled: false },
        gesture: { enabled: false },
      });
      await human.load();
      sharedHumanInstance = human;
      return human;
    })();
  }
  return sharedHumanPromise;
}

export function useFaceCamera({ autoStart = false } = {}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const sampleCanvasRef = useRef(null);
  const captureCanvasRef = useRef(null);
  const loopTimerRef = useRef(null);
  const runningDetectRef = useRef(false);

  const [cameraState, setCameraState] = useState('idle'); // idle | requesting | active | denied | error
  const [cameraError, setCameraError] = useState('');
  const [modelReady, setModelReady] = useState(Boolean(sharedHumanInstance));
  const [detection, setDetection] = useState({
    status: 'NO_FACE_DETECTED',
    canCapture: false,
    faceCount: 0,
    message: 'Initializing camera & face detector...',
    quality: { brightness: 0, sharpness: 0, ok: false },
    headPose: { yawDeg: 0, pitchDeg: 0, rollDeg: 0, eyeAspectRatio: 0, isBlinking: false },
  });

  const stopCamera = useCallback(() => {
    if (loopTimerRef.current) {
      clearInterval(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraState('idle');
  }, []);

  const runDetectionTick = useCallback(async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || runningDetectRef.current) return;

    runningDetectRef.current = true;
    try {
      const human = await getBrowserHuman();
      if (!modelReady) setModelReady(true);

      if (!sampleCanvasRef.current) {
        sampleCanvasRef.current = document.createElement('canvas');
      }
      const quality = analyzeFrameQuality(video, sampleCanvasRef.current);
      const result = await human.detect(video);
      const faces = result?.face || [];
      const evalResult = evaluateFaceFrame(faces, video.videoWidth, video.videoHeight, quality);
      const headPose = extractHeadPoseAndBlink(evalResult.face);

      setDetection({
        status: evalResult.status,
        canCapture: evalResult.canCapture,
        faceCount: faces.length,
        message: evalResult.message,
        quality,
        headPose,
      });
    } catch {
      // Skip transient frame errors
    } finally {
      runningDetectRef.current = false;
    }
  }, [modelReady]);

  const startCamera = useCallback(async () => {
    setCameraError('');
    setCameraState('requesting');

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState('error');
      setCameraError('Camera API is not supported in this browser or requires HTTPS.');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      streamRef.current = stream;
      setCameraState('active');

      // Attach stream once video element mounts
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 40);

      getBrowserHuman()
        .then(() => setModelReady(true))
        .catch(() => {});

      if (loopTimerRef.current) clearInterval(loopTimerRef.current);
      loopTimerRef.current = setInterval(runDetectionTick, 160);
      return true;
    } catch (err) {
      const isDenied =
        err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      setCameraState(isDenied ? 'denied' : 'error');
      setCameraError(
        isDenied
          ? 'Camera permission was denied. Please allow front camera access in your browser settings.'
          : err?.message || 'Unable to start front camera.'
      );
      return false;
    }
  }, [runDetectionTick]);

  const captureFrameBlob = useCallback(async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) {
      throw new Error('Camera is not ready yet');
    }

    if (!captureCanvasRef.current) {
      captureCanvasRef.current = document.createElement('canvas');
    }
    const canvas = captureCanvasRef.current;
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;

    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
    );
    if (!blob) {
      throw new Error('Failed to capture camera frame');
    }

    return {
      blob,
      previewUrl: URL.createObjectURL(blob),
      quality: detection.quality,
      headPose: detection.headPose,
      faceCount: detection.faceCount,
    };
  }, [detection]);

  useEffect(() => {
    if (autoStart) {
      startCamera();
    }
    return () => {
      stopCamera();
    };
  }, [autoStart, startCamera, stopCamera]);

  return {
    videoRef,
    cameraState,
    cameraError,
    modelReady,
    detection,
    startCamera,
    stopCamera,
    captureFrameBlob,
  };
}
