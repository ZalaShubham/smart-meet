import { Camera, AlertCircle, CheckCircle2, RefreshCw, ShieldAlert } from 'lucide-react';
import Button from '../ui/Button';
import Badge from '../ui/Badge';

export default function FaceCameraPreview({
  videoRef,
  cameraState,
  cameraError,
  modelReady,
  detection,
  onStartCamera,
  onCapture,
  captureLabel = 'Capture Sample',
  instruction = '',
  showCaptureButton = true,
  capturing = false,
}) {
  const statusTone =
    detection?.status === 'OK'
      ? 'emerald'
      : detection?.status === 'MULTIPLE_FACES'
      ? 'rose'
      : 'amber';

  return (
    <div className="space-y-3">
      {instruction && (
        <div className="rounded-xl border border-brand-200 bg-brand-50/70 px-4 py-3 text-sm font-medium text-brand-900 dark:border-brand-900 dark:bg-brand-950/40 dark:text-brand-200">
          {instruction}
        </div>
      )}

      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 dark:border-slate-800">
        {cameraState === 'active' ? (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="aspect-[4/3] w-full -scale-x-100 object-cover"
            />
            {/* Face alignment oval overlay */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div
                className={`h-56 w-44 rounded-full border-2 border-dashed transition-colors ${
                  detection?.canCapture
                    ? 'border-emerald-400 shadow-[0_0_0_9999px_rgba(2,6,23,0.35)]'
                    : 'border-amber-300/80 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]'
                }`}
              />
            </div>

            {/* Live Status Pill */}
            <div className="absolute left-3 right-3 top-3 flex flex-wrap items-center justify-between gap-2">
              <Badge tone={statusTone}>
                {detection?.canCapture ? (
                  <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                ) : (
                  <AlertCircle className="mr-1 h-3.5 w-3.5" />
                )}
                {detection?.message || 'Detecting face...'}
              </Badge>

              {!modelReady && (
                <Badge tone="slate">Loading face model...</Badge>
              )}
            </div>
          </>
        ) : (
          <div className="flex aspect-[4/3] flex-col items-center justify-center p-6 text-center text-slate-300">
            {cameraState === 'denied' || cameraState === 'error' ? (
              <>
                <ShieldAlert className="mb-3 h-10 w-10 text-rose-400" />
                <p className="text-sm font-semibold text-white">Camera Unavailable</p>
                <p className="mt-1 max-w-xs text-xs text-slate-400">{cameraError}</p>
                <Button size="sm" variant="secondary" className="mt-4" onClick={onStartCamera}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry Camera
                </Button>
              </>
            ) : (
              <>
                <Camera className="mb-3 h-10 w-10 text-slate-400" />
                <p className="text-sm font-medium text-white">
                  {cameraState === 'requesting'
                    ? 'Requesting front camera permission...'
                    : 'Front camera is off'}
                </p>
                {cameraState !== 'requesting' && (
                  <Button size="sm" className="mt-4" onClick={onStartCamera}>
                    <Camera className="h-4 w-4" />
                    Enable Front Camera
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {cameraState === 'active' && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>
            Faces: <strong>{detection?.faceCount ?? 0}</strong> · Brightness:{' '}
            <strong>{detection?.quality?.brightness ?? 0}</strong> · Sharpness:{' '}
            <strong>{detection?.quality?.sharpness ?? 0}</strong>
          </span>
          {showCaptureButton && (
            <Button
              type="button"
              onClick={onCapture}
              loading={capturing}
              disabled={!detection?.canCapture || !modelReady}
            >
              <Camera className="h-4 w-4" />
              {captureLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
