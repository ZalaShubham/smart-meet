import { useCallback, useEffect, useState } from 'react';
import { UserX, Play, Send } from 'lucide-react';
import { meetingService } from '../../services/meetingService';
import { analyticsService } from '../../services/analyticsService';
import { notificationService } from '../../services/notificationService';
import { extractApiError } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';

export default function AbsentMembersPage() {
  const { addToast } = useToast();
  const [meetings, setMeetings] = useState([]);
  const [selectedMeetingId, setSelectedMeetingId] = useState('all');
  const [absentRows, setAbsentRows] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    meetingService
      .list({ limit: 50 })
      .then((res) => setMeetings(res.items))
      .catch(() => {});
  }, []);

  const fetchAbsent = useCallback(async () => {
    setLoading(true);
    try {
      const items = await analyticsService.listAbsent({ meetingId: selectedMeetingId });
      setAbsentRows(items);
    } catch (err) {
      addToast({ type: 'error', title: 'Load failed', message: extractApiError(err) });
    } finally {
      setLoading(false);
    }
  }, [selectedMeetingId, addToast]);

  useEffect(() => {
    fetchAbsent();
  }, [fetchAbsent]);

  const handleRunDetection = async () => {
    if (selectedMeetingId === 'all') {
      addToast({ type: 'error', title: 'Select a meeting', message: 'Choose a specific meeting first.' });
      return;
    }
    try {
      const res = await analyticsService.detectAbsent(selectedMeetingId);
      addToast({
        type: 'success',
        title: 'Absent detection complete',
        message: `${res.newlyMarkedCount} newly marked absent (${res.totalAbsentCount} total).`,
      });
      fetchAbsent();
    } catch (err) {
      addToast({ type: 'error', title: 'Detection failed', message: extractApiError(err) });
    }
  };

  const handleNotifyAbsent = async () => {
    if (selectedMeetingId === 'all') return;
    try {
      const res = await notificationService.sendAbsentNotifications(selectedMeetingId, {
        channels: ['email', 'whatsapp'],
      });
      addToast({
        type: 'info',
        title: 'Absent notifications processed',
        message: `${res.processed} notification(s) queued/dispatched.`,
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Notification failed', message: extractApiError(err) });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <UserX className="h-6 w-6 text-rose-500" />
            Absent Members & Auto-Detection
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Idempotent absent detection excludes cancelled meetings and approved excused absences.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={selectedMeetingId}
            onChange={(e) => setSelectedMeetingId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="all">All Meetings</option>
            {meetings.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title} ({m.status})
              </option>
            ))}
          </select>
          <Button onClick={handleRunDetection} disabled={selectedMeetingId === 'all'}>
            <Play className="h-4 w-4" />
            Detect Absent
          </Button>
          <Button
            variant="secondary"
            onClick={handleNotifyAbsent}
            disabled={selectedMeetingId === 'all'}
          >
            <Send className="h-4 w-4" />
            Notify Absent
          </Button>
        </div>
      </div>

      <div className="card-surface overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
            <tr>
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">Meeting</th>
              <th className="px-4 py-3">Organization</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {loading ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                  Loading absent records...
                </td>
              </tr>
            ) : absentRows.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                  No absent records found.
                </td>
              </tr>
            ) : (
              absentRows.map((row) => (
                <tr key={row.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-white">
                      {row.memberId?.fullName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {row.memberId?.memberId} · {row.memberId?.mobile}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    {row.meetingId?.title}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    {row.organizationId?.name}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone="rose">{row.status}</Badge>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
