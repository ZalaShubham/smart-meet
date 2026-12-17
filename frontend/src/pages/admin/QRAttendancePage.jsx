import { useEffect, useState } from 'react';
import { QrCode, Play, Square, RefreshCw, Clock, Copy } from 'lucide-react';
import { meetingService } from '../../services/meetingService';
import { attendanceService } from '../../services/attendanceService';
import { extractApiError } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';

export default function QRAttendancePage() {
  const { addToast } = useToast();

  const [meetings, setMeetings] = useState([]);
  const [selectedMeetingId, setSelectedMeetingId] = useState('');
  const [validitySeconds, setValiditySeconds] = useState(120);
  const [autoRotate, setAutoRotate] = useState(true);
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
          setSelectedMeetingId(activeOrScheduled[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const generateQR = async () => {
    if (!selectedMeetingId) return;
    setLoading(true);
    try {
      const data = await attendanceService.startOrRotateQR(selectedMeetingId, {
        validitySeconds,
      });
      setQrData(data);
      setSecondsLeft(data.validitySeconds);
      addToast({ type: 'success', title: 'Dynamic QR generated', message: `Valid for ${data.validitySeconds}s` });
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
          Cryptographically random, short-lived, auto-rotating QR tokens. Old tokens are immediately invalidated.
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
                setSelectedMeetingId(e.target.value);
                setQrData(null);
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
              <div className="mb-3 flex items-center gap-2">
                <Badge tone="emerald">Live QR Active</Badge>
                <Badge tone={secondsLeft <= 20 ? 'rose' : 'brand'}>
                  <Clock className="mr-1 h-3 w-3" />
                  {secondsLeft}s remaining
                </Badge>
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
