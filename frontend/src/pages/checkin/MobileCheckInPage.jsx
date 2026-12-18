import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CheckCircle2,
  MapPin,
  QrCode,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
  XCircle,
  ArrowRight,
  LogOut,
} from 'lucide-react';
import { attendanceService } from '../../services/attendanceService';
import { faceService } from '../../services/faceService';
import { extractApiError } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useFaceCamera } from '../../hooks/useFaceCamera';
import { isLivenessActionCompleted } from '../../utils/faceDetectionUtils';
import { isAdminRole } from '../../utils/roles';
import FaceCameraPreview from '../../components/face/FaceCameraPreview';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';

export default function MobileCheckInPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const dashboardPath = user
    ? isAdminRole(user.role)
      ? '/admin/dashboard'
      : '/member/dashboard'
    : '/login';

  const initialToken = searchParams.get('token') || '';

  const [token, setToken] = useState(initialToken);
  const [scanningQr, setScanningQr] = useState(false);
  const [verifyingToken, setVerifyingToken] = useState(false);
  const [meetingInfo, setMeetingInfo] = useState(null);
  const [tokenError, setTokenError] = useState('');

  const [identifier, setIdentifier] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);
  const [gpsConsent, setGpsConsent] = useState(false);
  const [coords, setCoords] = useState(null);
  const [gpsError, setGpsError] = useState('');
  const [biometricDeclined, setBiometricDeclined] = useState(false);
  const [livenessChallenge, setLivenessChallenge] = useState(null);
  const [livenessStepIdx, setLivenessStepIdx] = useState(0);
  const [livenessSessionId, setLivenessSessionId] = useState('');
  const [livenessPassed, setLivenessPassed] = useState(false);
  const [livenessBusy, setLivenessBusy] = useState(false);
  const livenessFramesRef = useRef([]);
  const livenessRecordingRef = useRef(false);
  const livenessBaselineRef = useRef(null);
  const livenessAdvancingRef = useRef(false);

  const faceCam = useFaceCamera({ autoStart: false });

  const finalizeLivenessChallenge = async (challengeObj) => {
    if (!challengeObj || livenessAdvancingRef.current) return;
    livenessAdvancingRef.current = true;
    setLivenessBusy(true);
    livenessRecordingRef.current = false;
    try {
      const frame = await faceCam.captureFrameBlob();
      const res = await faceService.submitLiveness({
        sessionId: challengeObj.sessionId,
        nonce: challengeObj.nonce,
        frames: livenessFramesRef.current,
        keyframeBlob: frame.blob,
      });
      if (res.livenessResult === 'PASSED') {
        setLivenessSessionId(challengeObj.sessionId);
        setLivenessPassed(true);
        setSelfieBlob(frame.blob);
        setSelfiePreview(frame.previewUrl);
        faceCam.stopCamera();
      } else {
        setSubmitError(res.reason || 'Liveness check failed. Please retry.');
        livenessFramesRef.current = [];
        livenessBaselineRef.current = null;
        setLivenessStepIdx(0);
        livenessRecordingRef.current = true;
      }
    } catch (err) {
      setSubmitError(extractApiError(err, 'Liveness validation failed'));
    } finally {
      setLivenessBusy(false);
      livenessAdvancingRef.current = false;
    }
  };

  useEffect(() => {
    if (!livenessRecordingRef.current || faceCam.cameraState !== 'active' || !faceCam.detection?.headPose) return;
    const pose = faceCam.detection.headPose;
    const now = Date.now();
    const lastTs = livenessFramesRef.current[livenessFramesRef.current.length - 1]?.timestamp || 0;
    if (now > lastTs) {
      livenessFramesRef.current.push({
        timestamp: now,
        yawDeg: pose.yawDeg,
        pitchDeg: pose.pitchDeg,
        eyeAspectRatio: pose.eyeAspectRatio,
        isBlinking: pose.isBlinking,
      });
    }

    if (!livenessBaselineRef.current && faceCam.detection.canCapture) {
      livenessBaselineRef.current = pose;
    }

    if (
      livenessChallenge &&
      !livenessPassed &&
      !livenessAdvancingRef.current &&
      livenessFramesRef.current.length >= 2 &&
      faceCam.detection.faceCount === 1
    ) {
      const currentAction = livenessChallenge.challenges[livenessStepIdx];
      if (isLivenessActionCompleted(currentAction, pose, livenessBaselineRef.current)) {
        if (livenessStepIdx < livenessChallenge.challenges.length - 1) {
          livenessAdvancingRef.current = true;
          setTimeout(() => {
            livenessBaselineRef.current = pose;
            setLivenessStepIdx((i) => i + 1);
            livenessAdvancingRef.current = false;
          }, 350);
        } else if (livenessFramesRef.current.length >= 4) {
          finalizeLivenessChallenge(livenessChallenge);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [faceCam.detection, faceCam.cameraState, livenessChallenge, livenessStepIdx, livenessPassed]);

  const requestGpsPosition = () => {
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported by this browser.');
      return;
    }
    setGpsError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsConsent(true);
      },
      (err) => {
        setCoords(null);
        setGpsError(err?.message || 'Unable to retrieve GPS location. Please allow location access.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const qrScannerRef = useRef(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [selfieBlob, setSelfieBlob] = useState(null);
  const [selfiePreview, setSelfiePreview] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] = useState(null);
  const [retryPrompt, setRetryPrompt] = useState(null);
  const [redirectSeconds, setRedirectSeconds] = useState(3);
  const [submitError, setSubmitError] = useState('');

  const stopSelfieCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopSelfieCamera();
      if (qrScannerRef.current) {
        qrScannerRef.current.stop().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (!token) {
      setMeetingInfo(null);
      return;
    }
    let active = true;
    setVerifyingToken(true);
    setTokenError('');
    attendanceService
      .verifyQR(token)
      .then((res) => {
        if (active) {
          setMeetingInfo(res.meeting);
          if (res.meeting?.requireLocationSignal) {
            requestGpsPosition();
          }
        }
      })
      .catch((err) => {
        if (active) {
          setMeetingInfo(null);
          setTokenError(extractApiError(err, 'Invalid or expired QR code'));
        }
      })
      .finally(() => {
        if (active) setVerifyingToken(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const extractTokenValue = (rawInput) => {
    const trimmed = String(rawInput || '').trim();
    if (!trimmed) return '';
    try {
      const url = new URL(trimmed);
      return url.searchParams.get('token') || trimmed;
    } catch {
      return trimmed;
    }
  };

  const startQrScanner = async () => {
    setScanningQr(true);
    setTokenError('');
    try {
      const scanner = new Html5Qrcode('qr-reader-region');
      qrScannerRef.current = scanner;
      const onDecode = (decodedText) => {
        setToken(extractTokenValue(decodedText));
        scanner.stop().catch(() => {});
        setScanningQr(false);
      };

      try {
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          onDecode
        );
      } catch {
        // Fallback for laptops/devices without a rear camera
        const cameras = await Html5Qrcode.getCameras();
        if (!cameras || cameras.length === 0) {
          throw new Error('No camera found on this device');
        }
        await scanner.start(
          cameras[0].id,
          { fps: 10, qrbox: { width: 220, height: 220 } },
          onDecode
        );
      }
    } catch (err) {
      setScanningQr(false);
      setTokenError(err?.message || 'Unable to access camera for QR scanning');
    }
  };

  const startSelfieCamera = async () => {
    setSubmitError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 50);
    } catch (err) {
      setSubmitError(err?.message || 'Camera permission denied. Please allow front camera access.');
    }
  };

  const captureSelfie = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (blob) {
          setSelfieBlob(blob);
          setSelfiePreview(URL.createObjectURL(blob));
          stopSelfieCamera();
        }
      },
      'image/jpeg',
      0.85
    );
  };

  const retakeSelfie = () => {
    if (selfiePreview) URL.revokeObjectURL(selfiePreview);
    setSelfieBlob(null);
    setSelfiePreview('');
    startSelfieCamera();
  };

  const handleGpsToggle = (checked) => {
    setGpsConsent(checked);
    if (checked && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        },
        () => {
          setCoords(null);
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    } else {
      setCoords(null);
    }
  };

  useEffect(() => {
    if (!submittedResult) return undefined;
    setRedirectSeconds(3);
    const interval = setInterval(() => {
      setRedirectSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          navigate(dashboardPath, { replace: true });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [submittedResult, navigate, dashboardPath]);

  const submitCheckInRequest = async ({ allowManualFallback = false } = {}) => {
    setSubmitError('');
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('token', token);
      fd.append('identifier', identifier.trim());
      fd.append('consentGiven', 'true');
      fd.append('selfie', selfieBlob, 'selfie.jpg');
      if (biometricDeclined) {
        fd.append('biometricDeclined', 'true');
      }
      if (livenessSessionId) {
        fd.append('livenessSessionId', livenessSessionId);
      }
      if (allowManualFallback) {
        fd.append('allowManualFallback', 'true');
      }
      if (gpsConsent && coords) {
        fd.append('lat', String(coords.lat));
        fd.append('lng', String(coords.lng));
      }

      const res = await attendanceService.submitCheckIn(fd);
      if (res.canRetry) {
        setRetryPrompt({
          faceResult: res.faceResult,
          message:
            res.faceResult === 'NO_MATCH'
              ? 'Your face did not match your enrolled profile. Please try again in clear lighting or exit.'
              : `Face check returned ${res.faceResult}. Please try again.`,
        });
        return;
      }
      setRetryPrompt(null);
      setSubmittedResult(res.attendance);
    } catch (err) {
      setSubmitError(extractApiError(err, 'Attendance submission failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    if (!identifier.trim()) {
      setSubmitError('Please enter your Member ID or registered mobile number.');
      return;
    }
    if (!selfieBlob) {
      setSubmitError('Please capture a live selfie before submitting.');
      return;
    }
    if (!consentGiven) {
      setSubmitError('Please confirm consent to submit your attendance selfie.');
      return;
    }
    if (meetingInfo?.requireLocationSignal && !coords) {
      setSubmitError('GPS location is required for this meeting. Click "Refresh GPS Location" and allow access.');
      return;
    }

    await submitCheckInRequest({ allowManualFallback: false });
  };

  if (retryPrompt) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-10 dark:bg-slate-950">
        <div className="mx-auto max-w-md card-surface p-8 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-400">
            <XCircle className="h-8 w-8" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Face Verification Not Matched
          </h1>
          <Badge tone="rose">{retryPrompt.faceResult}</Badge>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {retryPrompt.message}
          </p>
          <div className="flex flex-col gap-2.5 pt-2">
            <Button
              onClick={() => {
                setRetryPrompt(null);
                retakeSelfie();
              }}
              className="w-full"
            >
              <RefreshCw className="h-4 w-4" />
              Try Again (Retake Selfie)
            </Button>
            <Button
              variant="secondary"
              loading={submitting}
              onClick={() => submitCheckInRequest({ allowManualFallback: true })}
              className="w-full"
            >
              Submit for Admin Review Instead
            </Button>
            <Button
              variant="ghost"
              onClick={() => navigate(dashboardPath, { replace: true })}
              className="w-full"
            >
              <LogOut className="h-4 w-4" />
              Exit to Dashboard
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (submittedResult) {
    const autoVerified =
      submittedResult.status === 'present' || submittedResult.status === 'late';
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-10 dark:bg-slate-950">
        <div className="mx-auto max-w-md card-surface p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {autoVerified
              ? submittedResult.status === 'late'
                ? 'You are Marked Late (Present)!'
                : 'You are Present!'
              : 'Attendance Submitted'}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Thank you, <strong>{submittedResult.memberName}</strong> ({submittedResult.memberId}).{' '}
            {autoVerified
              ? 'Your face matched your enrolled profile and your attendance is recorded as present.'
              : 'Your check-in is now pending admin verification.'}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Badge tone={autoVerified ? 'emerald' : 'amber'}>
              {submittedResult.status}
            </Badge>
            {submittedResult.isLate && <Badge tone="rose">Late Arrival</Badge>}
            {submittedResult.faceResult && <Badge tone="brand">Face: {submittedResult.faceResult}</Badge>}
            {submittedResult.livenessResult && <Badge tone="slate">Liveness: {submittedResult.livenessResult}</Badge>}
          </div>
          <p className="mt-5 text-xs text-slate-500 dark:text-slate-400">
            Redirecting to your dashboard in <strong>{redirectSeconds}s</strong>...
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={() => navigate(dashboardPath, { replace: true })}
          >
            Go to Dashboard Now
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 dark:bg-slate-950">
      <div className="mx-auto max-w-md space-y-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white">
            <QrCode className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              SmartMeet Check-In
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              QR + Live Selfie Verification
            </p>
          </div>
        </div>

        {!token && (
          <div className="card-surface p-5 space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Scan the meeting QR code displayed by your organizer or paste the QR token.
            </p>
            <div id="qr-reader-region" className="overflow-hidden rounded-xl" />
            {!scanningQr && (
              <Button onClick={startQrScanner} className="w-full">
                <QrCode className="h-4 w-4" />
                Open QR Scanner
              </Button>
            )}
            <Input
              label="Or paste check-in link / QR token manually"
              placeholder="Paste check-in link or QR token..."
              onChange={(e) => setToken(extractTokenValue(e.target.value))}
            />
          </div>
        )}

        {verifyingToken && (
          <div className="card-surface p-6 text-center text-sm text-slate-500">
            Validating QR token...
          </div>
        )}

        {tokenError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">QR Validation Error</p>
                <p className="mt-0.5">{tokenError}</p>
                <button
                  type="button"
                  onClick={() => {
                    setToken('');
                    setTokenError('');
                  }}
                  className="mt-2 text-xs font-semibold underline"
                >
                  Scan another QR code
                </button>
              </div>
            </div>
          </div>
        )}

        {meetingInfo && (
          <form onSubmit={handleSubmit} className="card-surface p-5 space-y-5">
            <div className="rounded-xl bg-brand-50 p-4 dark:bg-brand-950/50">
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-600 dark:text-brand-300">
                {meetingInfo.organizationName}
              </p>
              <h2 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                {meetingInfo.title}
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {meetingInfo.venue} · {meetingInfo.startTime} - {meetingInfo.endTime}
              </p>
            </div>

            <Input
              label="Member ID or Registered Mobile Number"
              placeholder="MEM001 or +919876543210"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
            />

            {/* Liveness Challenge (when enabled on meeting) */}
            {meetingInfo.requireLiveness && !biometricDeclined && (
              <div className="space-y-3 rounded-xl border border-brand-200 bg-brand-50/40 p-4 dark:border-brand-900 dark:bg-brand-950/30">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-brand-700 dark:text-brand-300">
                    Liveness Challenge Required
                  </span>
                  {livenessPassed && <Badge tone="emerald">Liveness Passed</Badge>}
                </div>

                {!user ? (
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    Log in to your member account to complete the automated liveness challenge, or check &ldquo;Decline automated face recognition&rdquo; below for admin-assisted review.
                  </p>
                ) : !livenessPassed && !livenessChallenge ? (
                  <Button
                    type="button"
                    size="sm"
                    loading={livenessBusy}
                    onClick={async () => {
                      setLivenessBusy(true);
                      setSubmitError('');
                      livenessFramesRef.current = [];
                      livenessBaselineRef.current = null;
                      livenessAdvancingRef.current = false;
                      try {
                        const ch = await faceService.createChallenge();
                        setLivenessChallenge(ch);
                        setLivenessStepIdx(0);
                        livenessRecordingRef.current = true;
                        await faceCam.startCamera();
                      } catch (err) {
                        setSubmitError(extractApiError(err, 'Could not start liveness challenge'));
                      } finally {
                        setLivenessBusy(false);
                      }
                    }}
                    className="w-full"
                  >
                    Start Liveness Challenge
                  </Button>
                ) : livenessChallenge && !livenessPassed ? (
                  <div className="space-y-3">
                    <FaceCameraPreview
                      videoRef={faceCam.videoRef}
                      cameraState={faceCam.cameraState}
                      cameraError={faceCam.cameraError}
                      modelReady={faceCam.modelReady}
                      detection={faceCam.detection}
                      onStartCamera={faceCam.startCamera}
                      showCaptureButton={false}
                      instruction={`Step ${livenessStepIdx + 1}/${livenessChallenge.challenges.length}: ${livenessChallenge.challenges[livenessStepIdx].replace('_', ' ')}`}
                    />
                    <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                      {livenessBusy
                        ? 'Verifying liveness & capturing selfie...'
                        : 'Perform the action above — the next step advances automatically.'}
                    </p>
                  </div>
                ) : null}
              </div>
            )}

            {/* Live Selfie Capture */}
            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Live Selfie Capture
              </label>

              {!cameraActive && !selfiePreview && (
                <Button type="button" variant="secondary" onClick={startSelfieCamera} className="w-full">
                  <Camera className="h-4 w-4" />
                  Open Front Camera
                </Button>
              )}

              {cameraActive && (
                <div className="space-y-3">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full rounded-xl border border-slate-200 bg-black dark:border-slate-800"
                  />
                  <Button type="button" onClick={captureSelfie} className="w-full">
                    <Camera className="h-4 w-4" />
                    Capture Selfie
                  </Button>
                </div>
              )}

              {selfiePreview && (
                <div className="space-y-3">
                  <img
                    src={selfiePreview}
                    alt="Captured selfie preview"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800"
                  />
                  <Button type="button" variant="secondary" onClick={retakeSelfie} className="w-full">
                    <RefreshCw className="h-4 w-4" />
                    Retake Selfie
                  </Button>
                </div>
              )}
              <canvas ref={canvasRef} className="hidden" />
            </div>

            {/* Consent Checkboxes */}
            <div className="space-y-2.5 rounded-xl border border-slate-200 p-3.5 text-xs dark:border-slate-800">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentGiven}
                  onChange={(e) => setConsentGiven(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-slate-700 dark:text-slate-300">
                  I consent to submitting this live selfie to the meeting administrator for attendance verification.
                </span>
              </label>

              {meetingInfo.requireFaceVerification && (
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={biometricDeclined}
                    onChange={(e) => setBiometricDeclined(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span className="text-slate-600 dark:text-slate-400">
                    Decline automated face recognition (route my check-in to admin-assisted manual review)
                  </span>
                </label>
              )}

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={gpsConsent || Boolean(meetingInfo.requireLocationSignal)}
                  disabled={Boolean(meetingInfo.requireLocationSignal)}
                  onChange={(e) => handleGpsToggle(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="flex-1 text-slate-500 dark:text-slate-400">
                  <span className="flex items-center gap-1 font-medium text-slate-700 dark:text-slate-200">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                    {meetingInfo.requireLocationSignal
                      ? `Required: Venue GPS Border (${meetingInfo.radiusMeters || 250}m radius)`
                      : 'Optional: Share approximate venue location signal'}
                  </span>
                  {coords && (
                    <span className="mt-0.5 block text-[11px] text-emerald-600 dark:text-emerald-400">
                      GPS ready ({coords.lat.toFixed(5)}, {coords.lng.toFixed(5)})
                    </span>
                  )}
                  {gpsError && (
                    <span className="mt-0.5 block text-[11px] text-rose-600">{gpsError}</span>
                  )}
                </span>
              </label>

              {meetingInfo.requireLocationSignal && !coords && (
                <Button type="button" size="sm" variant="secondary" onClick={requestGpsPosition}>
                  <MapPin className="h-3.5 w-3.5" />
                  Refresh GPS Location
                </Button>
              )}
            </div>

            {submitError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{submitError}</p>
            )}

            <Button type="submit" loading={submitting} className="w-full">
              <ShieldCheck className="h-4 w-4" />
              Submit Verified Attendance
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
