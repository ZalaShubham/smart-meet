import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Camera, RotateCcw, CheckCircle2, MapPin, ShieldCheck, AlertCircle } from 'lucide-react';
import { attendanceService } from '../../services/attendanceService';
import { extractApiError } from '../../services/api';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';

export default function QRCheckInPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [meeting, setMeeting] = useState(null);
  const [verifyError, setVerifyError] = useState('');
  const [loading, setLoading] = useState(true);

  const [identifier, setIdentifier] = useState('');
  const [consentGranted, setConsentGranted] = useState(false);
  const [gpsCoords, setGpsCoords] = useState(null);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [selfieBlob, setSelfieBlob] = useState(null);
  const [selfiePreviewUrl, setSelfiePreviewUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submissionResult, setSubmissionResult] = useState(null);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    if (!token) {
      setVerifyError('Missing QR attendance token. Please scan a valid meeting QR code.');
      setLoading(false);
      return;
    }
    attendanceService
      .verifyQRPublic(token)
      .then((data) => setMeeting(data.meeting))
      .catch((err) => setVerifyError(extractApiError(err, 'QR code expired or invalid')))
      .finally(() => setLoading(false));

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [token]);

  const startCamera = async () => {
    setSubmitError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCameraActive(true);
    } catch {
      setSubmitError('Camera permission denied or unavailable. Please allow front camera access.');
    }
  };

  const captureSelfie = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (blob) {
          setSelfieBlob(blob);
          setSelfiePreviewUrl(URL.createObjectURL(blob));
          if (streamRef.current) {
            streamRef.current.getTracks().forEach((t) => t.stop());
          }
          setCameraActive(false);
        }
      },
      'image/jpeg',
      0.85
    );
  };

  const retakeSelfie = () => {
    setSelfieBlob(null);
    setSelfiePreviewUrl('');
    startCamera();
  };

  const captureOptionalGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => setSubmitError('Could not retrieve location; continuing without GPS risk signal.')
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    if (!identifier.trim()) {
      setSubmitError('Enter your registered Member ID or Mobile number.');
      return;
    }
    if (!selfieBlob) {
      setSubmitError('Please capture a live selfie before submitting.');
      return;
    }
    if (!consentGranted) {
      setSubmitError('Please confirm consent for selfie attendance verification.');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('token', token);
      formData.append('identifier', identifier.trim());
      formData.append('consentGranted', 'true');
      formData.append('selfie', selfieBlob, 'selfie.jpg');
      if (gpsCoords) {
        formData.append('lat', String(gpsCoords.lat));
        formData.append('lng', String(gpsCoords.lng));
      }

      const result = await attendanceService.submitQRCheckIn(formData);
      setSubmissionResult(result);
    } catch (err) {
      setSubmitError(extractApiError(err, 'Check-in submission failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8 dark:bg-slate-950">
      <div className="mx-auto max-w-md">
        <div className="card-surface p-6">
          {loading ? (
            <p className="py-8 text-center text-sm text-slate-500">Verifying QR code...</p>
          ) : verifyError ? (
            <div className="py-6 text-center">
              <AlertCircle className="mx-auto mb-3 h-10 w-10 text-rose-500" />
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                QR Verification Failed
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{verifyError}</p>
            </div>
          ) : submissionResult ? (
            <div className="py-6 text-center">
              <CheckCircle2 className="mx-auto mb-3 h-12 w-12 text-emerald-500" />
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                Attendance Submitted
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Thank you, <strong>{submissionResult.memberName}</strong>. Your check-in for{' '}
                <strong>{submissionResult.meetingTitle}</strong> is{' '}
                <span className="font-semibold text-amber-600">awaiting admin selfie review</span>.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wide text-brand-600">
                  {meeting?.organizationName}
                </span>
                <h1 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                  {meeting?.title}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Venue: {meeting?.venue}
                </p>
              </div>

              <Input
                label="Member ID or Registered Mobile"
                placeholder="MEM001 or +919876543210"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
              />

              {/* Live Selfie Capture */}
              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                  Live Selfie Verification
                </label>

                <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900 dark:border-slate-800">
                  {selfiePreviewUrl ? (
                    <img src={selfiePreviewUrl} alt="Captured selfie" className="w-full" />
                  ) : (
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`w-full ${cameraActive ? 'block' : 'hidden'}`}
                    />
                  )}
                  <canvas ref={canvasRef} className="hidden" />
                  {!cameraActive && !selfiePreviewUrl && (
                    <div className="flex flex-col items-center justify-center py-10 text-slate-400">
                      <Camera className="mb-2 h-8 w-8" />
                      <span className="text-xs">Front camera required for check-in</span>
                    </div>
                  )}
                </div>

                <div className="flex gap-2">
                  {!cameraActive && !selfiePreviewUrl && (
                    <Button type="button" variant="secondary" onClick={startCamera} className="w-full">
                      <Camera className="h-4 w-4" />
                      Open Front Camera
                    </Button>
                  )}
                  {cameraActive && (
                    <Button type="button" onClick={captureSelfie} className="w-full">
                      Capture Selfie
                    </Button>
                  )}
                  {selfiePreviewUrl && (
                    <Button type="button" variant="secondary" onClick={retakeSelfie} className="w-full">
                      <RotateCcw className="h-4 w-4" />
                      Retake Selfie
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <MapPin className="h-3.5 w-3.5" />
                  {gpsCoords ? 'Location signal attached' : 'Optional location risk signal'}
                </span>
                {!gpsCoords && (
                  <button
                    type="button"
                    onClick={captureOptionalGps}
                    className="font-medium text-brand-600 hover:underline"
                  >
                    Share GPS
                  </button>
                )}
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={consentGranted}
                  onChange={(e) => setConsentGranted(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I consent to submitting my live selfie for meeting attendance verification.
                </span>
              </label>

              {submitError && (
                <div className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                  {submitError}
                </div>
              )}

              <Button type="submit" loading={submitting} className="w-full">
                <ShieldCheck className="h-4 w-4" />
                Submit Attendance
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
