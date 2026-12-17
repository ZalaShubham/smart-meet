import { useEffect, useState } from 'react';
import { QrCode, Play, Square, RefreshCw, Clock, Copy, MapPin } from 'lucide-react';
import { meetingService } from '../../services/meetingService';
import { attendanceService } from '../../services/attendanceService';
import { extractApiError } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Input from '../../components/ui/Input';

export default function QRAttendancePage() {
  const { addToast } = useToast();

  const [meetings, setMeetings] = useState([]);
  const [selectedMeetingId, setSelectedMeetingId] = useState('');
  const [validitySeconds, setValiditySeconds] = useState(120);
  const [autoRotate, setAutoRotate] = useState(true);

  // GPS Geofence / Border Radius settings
  const [enforceLocation, setEnforceLocation] = useState(false);
  const [venueLat, setVenueLat] = useState('');
  const [venueLng, setVenueLng] = useState('');
  const [radiusMeters, setRadiusMeters] = useState(250);
  const [locating, setLocating] = useState(false);

  const [qrData, setQrData] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    meetingService
      .list({ limit: 50 })
      .then((res) => {
        const activeOrScheduled = res.items.filter((m) =>
          ['scheduled', 'active', 'draft'].includes(m.status)
        );
        setMeetings(activeOrScheduled);
        if (activeOrScheduled.length > 0) {
          const first = activeOrScheduled[0];
          setSelectedMeetingId(first.id);
          if (first.requireLocationSignal && first.venueCoordinates?.lat != null) {
            setEnforceLocation(true);
            setVenueLat(String(first.venueCoordinates.lat));
            setVenueLng(String(first.venueCoordinates.lng));
            setRadiusMeters(first.venueCoordinates.radiusMeters || 250);
          }
        }
      })
      .catch(() => {});
  }, []);

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      addToast({ type: 'error', title: 'Geolocation not supported in this browser' });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setVenueLat(pos.coords.latitude.toFixed(6));
        setVenueLng(pos.coords.longitude.toFixed(6));
        setLocating(false);
        addToast({ type: 'success', title: 'Venue GPS location captured' });
      },
      (err) => {
        setLocating(false);
        addToast({
          type: 'error',
          title: 'Location permission denied',
          message: err.message || 'Allow location access or enter coordinates manually.',
        });
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const generateQR = async () => {
    if (!selectedMeetingId) return;
    if (enforceLocation && (!venueLat || !venueLng)) {
      addToast({
        type: 'error',
        title: 'Venue GPS required',
        message: 'Click "Use My Current Location" or enter Latitude & Longitude.',
      });
      return;
    }

    setLoading(true);
    try {
      const payload = {
        validitySeconds,
        enforceLocation,
      };
      if (enforceLocation) {
        payload.lat = Number(venueLat);
        payload.lng = Number(venueLng);
        payload.radiusMeters = Number(radiusMeters) || 250;
      }

      const data = await attendanceService.startOrRotateQR(selectedMeetingId, payload);
      setQrData(data);
      setSecondsLeft(data.validitySeconds);
      addToast({
        type: 'success',
        title: 'Dynamic QR generated',
        message: enforceLocation
          ? `Valid for ${data.validitySeconds}s · GPS Border: ${radiusMeters}m`
          : `Valid for ${data.validitySeconds}s`,
      });
    } catch (err) {
      addToast({ type: 'error', title: 'QR generation failed', message: extractApiError(err) });
    } finally {
      setLoading(false);
    }
  };

  const stopQR = async () => {
    if (!selectedMeetingId) return;
    try {
      await attendanceService.stopAttendance(selectedMeetingId);
      setQrData(null);
      setSecondsLeft(0);
      addToast({ type: 'info', title: 'Attendance stopped', message: 'Active QR tokens revoked.' });
    } catch (err) {
      addToast({ type: 'error', title: 'Stop failed', message: extractApiError(err) });
    }
  };

  useEffect(() => {
    if (!qrData || secondsLeft <= 0) return undefined;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (autoRotate) {
            generateQR();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrData, secondsLeft, autoRotate]);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Dynamic QR Code Attendance
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Cryptographically random, short-lived, auto-rotating QR tokens with optional GPS border radius geofencing.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card-surface p-6 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Select Meeting
            </label>
            <select
              value={selectedMeetingId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedMeetingId(nextId);
                setQrData(null);
                const found = meetings.find((m) => m.id === nextId);
                if (found?.requireLocationSignal && found?.venueCoordinates?.lat != null) {
                  setEnforceLocation(true);
                  setVenueLat(String(found.venueCoordinates.lat));
                  setVenueLng(String(found.venueCoordinates.lng));
                  setRadiusMeters(found.venueCoordinates.radiusMeters || 250);
                }
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {meetings.length === 0 && <option value="">No active/scheduled meetings</option>}
              {meetings.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} ({new Date(m.meetingDate).toLocaleDateString('en-IN')})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              QR Token Validity
            </label>
            <select
              value={validitySeconds}
              onChange={(e) => setValiditySeconds(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value={60}>1 Minute (60s)</option>
              <option value={120}>2 Minutes (120s)</option>
              <option value={300}>5 Minutes (300s)</option>
            </select>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={autoRotate}
              onChange={(e) => setAutoRotate(e.target.checked)}
            />
            Automatically rotate QR when timer expires
          </label>

          {/* GPS Border Radius Geofence */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-950/50">
            <label className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={enforceLocation}
                onChange={(e) => setEnforceLocation(e.target.checked)}
              />
              <MapPin className="h-4 w-4 text-brand-600" />
              Restrict to nearby members (GPS Border Radius)
            </label>

            {enforceLocation && (
              <div className="space-y-3 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  loading={locating}
                  onClick={handleUseCurrentLocation}
                >
                  <MapPin className="h-3.5 w-3.5" />
                  Use My Current Location
                </Button>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Venue Latitude"
                    placeholder="23.022505"
                    value={venueLat}
                    onChange={(e) => setVenueLat(e.target.value)}
                  />
                  <Input
                    label="Venue Longitude"
                    placeholder="72.571362"
                    value={venueLng}
                    onChange={(e) => setVenueLng(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Allowed Border Radius (meters)
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={[50, 100, 250, 500, 1000].includes(Number(radiusMeters)) ? radiusMeters : 'custom'}
                      onChange={(e) => {
                        if (e.target.value !== 'custom') setRadiusMeters(Number(e.target.value));
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value={50}>50m (Same Room)</option>
                      <option value={100}>100m (Building)</option>
                      <option value={250}>250m (Campus)</option>
                      <option value={500}>500m (Area)</option>
                      <option value={1000}>1000m (1 km)</option>
                    </select>
                    <input
                      type="number"
                      min={20}
                      max={10000}
                      value={radiusMeters}
                      onChange={(e) => setRadiusMeters(Number(e.target.value))}
                      className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                      placeholder="Meters"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Members outside {radiusMeters}m will be blocked from submitting attendance.
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <Button onClick={generateQR} loading={loading} disabled={!selectedMeetingId}>
              {qrData ? <RefreshCw className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {qrData ? 'Regenerate QR' : 'Start Attendance'}
            </Button>
            {qrData && (
              <Button variant="danger" onClick={stopQR}>
                <Square className="h-4 w-4" />
                Stop Attendance
              </Button>
            )}
          </div>
        </div>

        <div className="card-surface flex flex-col items-center justify-center p-6 text-center">
          {qrData ? (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-center gap-2">
                <Badge tone="emerald">Live QR Active</Badge>
                <Badge tone={secondsLeft <= 20 ? 'rose' : 'brand'}>
                  <Clock className="mr-1 h-3 w-3" />
                  {secondsLeft}s remaining
                </Badge>
                {enforceLocation && (
                  <Badge tone="amber">
                    <MapPin className="mr-1 h-3 w-3" />
                    GPS Border: {radiusMeters}m
                  </Badge>
                )}
              </div>
              <img
                src={qrData.qrDataUrl}
                alt="Meeting Attendance QR Code"
                className="h-64 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(qrData.checkInUrl);
                  addToast({ type: 'info', title: 'Check-in URL copied' });
                }}
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Mobile Check-In Link
              </button>
            </>
          ) : (
            <div className="py-12 text-slate-400">
              <QrCode className="mx-auto mb-3 h-12 w-12 opacity-40" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                No active QR code
              </p>
              <p className="mt-1 text-xs">Click Start Attendance to generate a rotating QR token.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
