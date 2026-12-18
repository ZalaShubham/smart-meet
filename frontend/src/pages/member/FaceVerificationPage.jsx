import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  ScanFace,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { faceService } from '../../services/faceService';
import { extractApiError } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { useFaceCamera } from '../../hooks/useFaceCamera';
import { isLivenessActionCompleted } from '../../utils/faceDetectionUtils';
import FaceCameraPreview from '../../components/face/FaceCameraPreview';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';

const CHALLENGE_LABELS = {
  blink: 'Blink your eyes naturally',
  turn_left: 'Turn your head slightly to the left',
  turn_right: 'Turn your head slightly to the right',
  look_up: 'Look slightly upward',
  center: 'Return your face to the center',
};

export default function FaceVerificationPage() {
  const { addToast } = useToast();

  const [step, setStep] = useState('idle'); // idle | challenge | capturing_verify | result
  const [challenge, setChallenge] = useState(null);
  const [activeChallengeIdx, setActiveChallengeIdx] = useState(0);
  const [livenessStatus, setLivenessStatus] = useState(null);
  const [verifyResult, setVerifyResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const framesRef = useRef([]);
  const recordingRef = useRef(false);
  const baselinePoseRef = useRef(null);
  const advancingRef = useRef(false);

  const {
    videoRef,
    cameraState,
    cameraError,
    modelReady,
    detection,
    startCamera,
    stopCamera,
    captureFrameBlob,
  } = useFaceCamera({ autoStart: false });

  // Record frame telemetry and auto-advance when each liveness action completes
  useEffect(() => {
    if (!recordingRef.current || cameraState !== 'active' || !detection?.headPose) return;
    const pose = detection.headPose;
    const now = Date.now();
    const lastTs = framesRef.current[framesRef.current.length - 1]?.timestamp || 0;
    if (now > lastTs) {
      framesRef.current.push({
        timestamp: now,
        yawDeg: pose.yawDeg,
        pitchDeg: pose.pitchDeg,
        eyeAspectRatio: pose.eyeAspectRatio,
        isBlinking: pose.isBlinking,
      });
    }

    if (!baselinePoseRef.current && detection.canCapture) {
      baselinePoseRef.current = pose;
    }

    if (
      challenge &&
      step === 'challenge' &&
      !advancingRef.current &&
      framesRef.current.length >= 2 &&
      detection.faceCount === 1
    ) {
      const currentAction = challenge.challenges[activeChallengeIdx];
      if (isLivenessActionCompleted(currentAction, pose, baselinePoseRef.current)) {
        if (activeChallengeIdx < challenge.challenges.length - 1) {
          advancingRef.current = true;
          setTimeout(() => {
            baselinePoseRef.current = pose;
            setActiveChallengeIdx((i) => i + 1);
            advancingRef.current = false;
          }, 350);
        } else if (framesRef.current.length >= 4) {
          advancingRef.current = true;
          handleAdvanceOrSubmitLiveness();
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detection, cameraState, challenge, activeChallengeIdx, step]);

  const handleStartVerification = async () => {
    setBusy(true);
    setVerifyResult(null);
    setLivenessStatus(null);
    framesRef.current = [];
    try {
      const ch = await faceService.createChallenge();
      setChallenge(ch);
      setActiveChallengeIdx(0);
      setStep('challenge');
      recordingRef.current = true;
      await startCamera();
    } catch (err) {
      addToast({ type: 'error', title: 'Could not start challenge', message: extractApiError(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleAdvanceOrSubmitLiveness = async () => {
    if (!challenge) return;
    if (activeChallengeIdx < challenge.challenges.length - 1) {
      setActiveChallengeIdx((i) => i + 1);
      return;
    }

    setBusy(true);
    recordingRef.current = false;
    try {
      const keyframe = await captureFrameBlob();
      const liveRes = await faceService.submitLiveness({
        sessionId: challenge.sessionId,
        nonce: challenge.nonce,
        frames: framesRef.current,
        keyframeBlob: keyframe.blob,
      });
      setLivenessStatus(liveRes);

      if (liveRes.livenessResult === 'FAILED') {
        addToast({
          type: 'error',
          title: 'Liveness check failed',
          message: liveRes.reason || 'Please retry the movement challenge.',
        });
        framesRef.current = [];
        setActiveChallengeIdx(0);
        recordingRef.current = true;
        return;
      }

      // Now run authoritative 1:1 face verification on backend
      const verifyRes = await faceService.verifyFace({
        imageBlob: keyframe.blob,
        livenessSessionId: challenge.sessionId,
      });
      setVerifyResult(verifyRes);
      setStep('result');
      stopCamera();
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Verification error',
        message: extractApiError(err),
      });
    } finally {
      setBusy(false);
    }
  };

  const currentChallengeKey = challenge?.challenges?.[activeChallengeIdx];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <ShieldCheck className="h-6 w-6 text-brand-600" />
          1:1 Face & Liveness Verification
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Complete the randomized movement challenge and verify your face against your encrypted template.
        </p>
      </div>

      {step === 'idle' && (
        <div className="card-surface p-6 space-y-4">
          <div className="flex items-start gap-3">
            <ScanFace className="mt-0.5 h-6 w-6 shrink-0 text-brand-600" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-slate-900 dark:text-white">
                How Verification Works
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                1. A randomized, short-lived liveness challenge is issued by the server.
                <br />
                2. Your front camera captures your movements and a fresh face frame.
                <br />
                3. The server verifies liveness and compares your face 1:1 against your encrypted enrollment templates.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Button onClick={handleStartVerification} loading={busy}>
              <ScanFace className="h-4 w-4" />
              Start Liveness & Face Verification
            </Button>
            <Link
              to="/member/face-enrollment"
              className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Manage Face Enrollment
            </Link>
          </div>
        </div>
      )}

      {step === 'challenge' && challenge && (
        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center justify-between">
            <Badge tone="brand">
              Challenge {activeChallengeIdx + 1} of {challenge.challenges.length}
            </Badge>
            <span className="text-xs text-slate-500">
              Frames captured: {framesRef.current.length}
            </span>
          </div>

          <FaceCameraPreview
            videoRef={videoRef}
            cameraState={cameraState}
            cameraError={cameraError}
            modelReady={modelReady}
            detection={detection}
            onStartCamera={startCamera}
            showCaptureButton={false}
            instruction={`Action: ${CHALLENGE_LABELS[currentChallengeKey] || currentChallengeKey}`}
          />

          <div className="flex justify-between gap-3">
            <Button
              variant="secondary"
              onClick={() => {
                recordingRef.current = false;
                stopCamera();
                setStep('idle');
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={handleAdvanceOrSubmitLiveness}
              loading={busy}
              disabled={!detection?.canCapture || !modelReady}
            >
              {activeChallengeIdx < challenge.challenges.length - 1
                ? 'Next Challenge Step'
                : 'Complete Liveness & Verify Face'}
            </Button>
          </div>
        </div>
      )}

      {step === 'result' && verifyResult && (
        <div className="card-surface p-6 space-y-4 text-center">
          {verifyResult.faceResult === 'VERIFIED' ? (
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
          ) : verifyResult.faceResult === 'MANUAL_REVIEW' ? (
            <AlertTriangle className="mx-auto h-12 w-12 text-amber-500" />
          ) : (
            <XCircle className="mx-auto h-12 w-12 text-rose-600" />
          )}

          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            {verifyResult.faceResult}
          </h2>

          <div className="flex flex-wrap justify-center gap-2">
            <Badge
              tone={
                verifyResult.faceResult === 'VERIFIED'
                  ? 'emerald'
                  : verifyResult.faceResult === 'MANUAL_REVIEW'
                  ? 'amber'
                  : 'rose'
              }
            >
              Face: {verifyResult.faceResult}
            </Badge>
            <Badge
              tone={
                verifyResult.livenessResult === 'PASSED'
                  ? 'emerald'
                  : verifyResult.livenessResult === 'MANUAL_REVIEW'
                  ? 'amber'
                  : 'slate'
              }
            >
              Liveness: {verifyResult.livenessResult}
            </Badge>
          </div>

          <div className="grid gap-2 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-3 dark:bg-slate-950/60">
            <div>
              <span className="text-slate-500">Cosine Similarity</span>
              <p className="mt-0.5 font-mono font-semibold">
                {verifyResult.similarityScore ?? '—'}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Threshold Used</span>
              <p className="mt-0.5 font-mono font-semibold">
                {verifyResult.thresholdUsed ?? 'Uncalibrated (Manual Review)'}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Processing Time</span>
              <p className="mt-0.5 font-mono font-semibold">
                {verifyResult.processingTimeMs ?? 0} ms
              </p>
            </div>
          </div>

          {livenessStatus?.reason && (
            <p className="text-xs text-slate-500">{livenessStatus.reason}</p>
          )}

          <Button
            variant="secondary"
            onClick={() => {
              setStep('idle');
              setVerifyResult(null);
            }}
          >
            <RefreshCw className="h-4 w-4" />
            Run Another Verification
          </Button>
        </div>
      )}
    </div>
  );
}
