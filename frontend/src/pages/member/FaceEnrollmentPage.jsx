import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ScanFace,
  ShieldCheck,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Upload,
} from 'lucide-react';
import { faceService } from '../../services/faceService';
import { extractApiError } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { useFaceCamera } from '../../hooks/useFaceCamera';
import { formatDateTime } from '../../utils/roles';
import FaceCameraPreview from '../../components/face/FaceCameraPreview';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import ConfirmModal from '../../components/ui/ConfirmModal';
import Skeleton from '../../components/ui/Skeleton';

const SAMPLE_PROMPTS = [
  { id: 1, label: 'Sample 1 (Required)', instruction: 'Look straight ahead at the camera with neutral expression.' },
  { id: 2, label: 'Sample 2 (Required)', instruction: 'Turn your head slightly to the left (about 15°).' },
  { id: 3, label: 'Sample 3 (Required)', instruction: 'Turn your head slightly to the right (about 15°).' },
  { id: 4, label: 'Sample 4 (Optional)', instruction: 'Tilt your chin slightly up while keeping your face visible.' },
  { id: 5, label: 'Sample 5 (Optional)', instruction: 'Look straight ahead in natural lighting for final sample.' },
];

export default function FaceEnrollmentPage() {
  const { addToast } = useToast();

  const [statusLoading, setStatusLoading] = useState(true);
  const [profileStatus, setProfileStatus] = useState(null);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [consentDeclined, setConsentDeclined] = useState(false);
  const [enrollingMode, setEnrollingMode] = useState(false);

  const [samples, setSamples] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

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

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await faceService.getStatus();
      setProfileStatus(res);
      if (res.consentGiven) {
        setConsentAccepted(true);
      }
    } catch (err) {
      addToast({ type: 'error', title: 'Load failed', message: extractApiError(err) });
    } finally {
      setStatusLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    return () => {
      samples.forEach((s) => {
        if (s.previewUrl) URL.revokeObjectURL(s.previewUrl);
      });
    };
  }, [samples]);

  const handleStartEnrollment = async () => {
    setSamples([]);
    setEnrollingMode(true);
    await startCamera();
  };

  const handleCaptureSample = async () => {
    if (samples.length >= 5) return;
    try {
      const frame = await captureFrameBlob();
      const promptMeta = SAMPLE_PROMPTS[samples.length];
      setSamples((prev) => [
        ...prev,
        {
          id: `${Date.now()}-${prev.length}`,
          label: promptMeta?.label || `Sample ${prev.length + 1}`,
          blob: frame.blob,
          previewUrl: frame.previewUrl,
          headPose: frame.headPose,
        },
      ]);
    } catch (err) {
      addToast({ type: 'error', title: 'Capture failed', message: err.message });
    }
  };

  const handleRetakeSample = (index) => {
    setSamples((prev) => {
      const target = prev[index];
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, idx) => idx !== index);
    });
  };

  const handleSubmitEnrollment = async () => {
    if (!consentAccepted) {
      addToast({ type: 'error', title: 'Consent required' });
      return;
    }
    if (samples.length < 3) {
      addToast({
        type: 'error',
        title: 'More samples needed',
        message: 'Please capture at least 3 clear face samples.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await faceService.enroll(samples, true);
      addToast({
        type: 'success',
        title: 'Enrollment complete',
        message: res.message,
      });
      stopCamera();
      setEnrollingMode(false);
      setSamples([]);
      await loadStatus();
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Enrollment failed',
        message: extractApiError(err, 'Unable to enroll face templates'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteProfile = async () => {
    setDeleting(true);
    try {
      await faceService.deleteProfile('Member withdrew consent from Face Enrollment page');
      addToast({
        type: 'info',
        title: 'Biometric profile deleted',
        message: 'Your encrypted face templates have been permanently removed.',
      });
      setDeleteModalOpen(false);
      setConsentAccepted(false);
      setEnrollingMode(false);
      stopCamera();
      await loadStatus();
    } catch (err) {
      addToast({ type: 'error', title: 'Delete failed', message: extractApiError(err) });
    } finally {
      setDeleting(false);
    }
  };

  const currentPrompt = SAMPLE_PROMPTS[samples.length] || SAMPLE_PROMPTS[4];

  if (statusLoading) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ScanFace className="h-6 w-6 text-brand-600" />
            Face Enrollment & Biometric Status
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Enroll 3–5 encrypted face templates for fast 1:1 attendance verification.
          </p>
        </div>

        <Badge
          tone={
            profileStatus?.enrollmentStatus === 'enrolled'
              ? 'emerald'
              : profileStatus?.enrollmentStatus === 'deleted'
              ? 'rose'
              : 'amber'
          }
        >
          {profileStatus?.enrollmentStatus === 'enrolled'
            ? 'Enrolled'
            : profileStatus?.enrollmentStatus === 'deleted'
            ? 'Deleted'
            : 'Not Enrolled'}
        </Badge>
      </div>

      {!profileStatus?.hasMemberProfile ? (
        <div className="card-surface p-6 text-center space-y-3">
          <AlertTriangle className="mx-auto h-8 w-8 text-amber-500" />
          <h2 className="text-base font-semibold">Join an Organization First</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Please select your organization on the Member Dashboard before enrolling your face profile.
          </p>
          <Link
            to="/member/dashboard"
            className="inline-flex items-center justify-center rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            Go to Dashboard
          </Link>
        </div>
      ) : (
        <>
          {/* Current Status Card */}
          <div className="card-surface p-5">
            <div className="grid gap-4 sm:grid-cols-3 text-sm">
              <div>
                <p className="text-xs text-slate-500">Member</p>
                <p className="font-semibold text-slate-900 dark:text-white">
                  {profileStatus.memberName} ({profileStatus.memberId})
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Stored Templates</p>
                <p className="font-semibold text-slate-900 dark:text-white">
                  {profileStatus.sampleCount} encrypted sample(s)
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Model & Consent</p>
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {profileStatus.modelVersion} ·{' '}
                  {profileStatus.consentAt ? formatDateTime(profileStatus.consentAt) : 'Not consented'}
                </p>
              </div>
            </div>

            {profileStatus.enrollmentStatus === 'enrolled' && !enrollingMode && (
              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <Button size="sm" onClick={handleStartEnrollment}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Update Face Enrollment
                </Button>
                <Button size="sm" variant="danger" onClick={() => setDeleteModalOpen(true)}>
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Biometric Data
                </Button>
              </div>
            )}
          </div>

          {/* Consent Card */}
          {!enrollingMode && profileStatus.enrollmentStatus !== 'enrolled' && (
            <div className="card-surface p-6 space-y-4">
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
                <div className="space-y-1.5 text-sm">
                  <h2 className="font-semibold text-slate-900 dark:text-white">
                    Biometric Privacy & Informed Consent
                  </h2>
                  <ul className="list-disc pl-4 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                    <li>Your face images are converted into mathematical embeddings and immediately discarded — raw enrollment photos are not stored in public storage.</li>
                    <li>Embeddings are encrypted at rest with <strong>AES-256-GCM</strong> and used strictly for 1:1 verification against your own Member ID.</li>
                    <li>You may withdraw consent and permanently delete your biometric templates at any time.</li>
                    <li>If you decline biometric enrollment, you can still attend meetings using admin-assisted check-in.</li>
                  </ul>
                </div>
              </div>

              {consentDeclined && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                  You have declined biometric enrollment. No face data has been collected. Ask a meeting administrator for manual attendance check-in at your venue.
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <Button
                  onClick={() => {
                    setConsentAccepted(true);
                    setConsentDeclined(false);
                    handleStartEnrollment();
                  }}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  I Consent — Start Enrollment
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setConsentAccepted(false);
                    setConsentDeclined(true);
                  }}
                >
                  Decline Biometric Enrollment
                </Button>
              </div>
            </div>
          )}

          {/* Enrollment Capture Workflow */}
          {enrollingMode && (
            <div className="card-surface p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Capture Face Samples ({samples.length} / 5)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Capture at least 3 samples under different natural angles.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    stopCamera();
                    setEnrollingMode(false);
                  }}
                >
                  Cancel
                </Button>
              </div>

              {/* Progress bar */}
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full bg-brand-600 transition-all"
                  style={{ width: `${Math.min(100, (samples.length / 5) * 100)}%` }}
                />
              </div>

              {samples.length < 5 && (
                <FaceCameraPreview
                  videoRef={videoRef}
                  cameraState={cameraState}
                  cameraError={cameraError}
                  modelReady={modelReady}
                  detection={detection}
                  onStartCamera={startCamera}
                  onCapture={handleCaptureSample}
                  captureLabel={`Capture ${samples.length + 1} of 5`}
                  instruction={`${currentPrompt.label}: ${currentPrompt.instruction}`}
                />
              )}

              {/* Captured Thumbnails */}
              {samples.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Captured Samples
                  </p>
                  <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
                    {samples.map((s, idx) => (
                      <div
                        key={s.id}
                        className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800"
                      >
                        <img
                          src={s.previewUrl}
                          alt={s.label}
                          className="aspect-square w-full -scale-x-100 object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => handleRetakeSample(idx)}
                          className="w-full bg-slate-900/80 py-1 text-[11px] font-medium text-white hover:bg-rose-600"
                        >
                          Retake
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <Button
                  onClick={handleSubmitEnrollment}
                  loading={submitting}
                  disabled={samples.length < 3}
                >
                  <Upload className="h-4 w-4" />
                  Encrypt & Save Enrollment ({samples.length}/5)
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <ConfirmModal
        open={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={handleDeleteProfile}
        title="Delete Biometric Face Profile?"
        description="This withdraws your biometric consent and permanently deletes your encrypted face embeddings. You can re-enroll later if desired."
        confirmLabel="Delete Permanently"
        loading={deleting}
      />
    </div>
  );
}
