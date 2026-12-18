import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Activity,
  Check,
  X,
  Eye,
  Search,
  UserCheck,
  AlertTriangle,
} from 'lucide-react';
import { meetingService } from '../../services/meetingService';
import { attendanceService } from '../../services/attendanceService';
import { memberService } from '../../services/memberService';
import { extractApiError, getAccessToken } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { formatDateTime } from '../../utils/roles';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import Input from '../../components/ui/Input';

export default function LiveAttendancePage() {
  const { addToast } = useToast();

  const [meetings, setMeetings] = useState([]);
  const [selectedMeetingId, setSelectedMeetingId] = useState('');
  const [counts, setCounts] = useState(null);
  const [records, setRecords] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  const [selfieModal, setSelfieModal] = useState(null);
  const [rejectRemarks, setRejectRemarks] = useState('');
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [orgMembers, setOrgMembers] = useState([]);
  const [manualForm, setManualForm] = useState({ memberId: '', status: 'present', reason: '' });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    meetingService
      .list({ limit: 50 })
      .then((res) => {
        setMeetings(res.items);
        if (res.items.length > 0) setSelectedMeetingId(res.items[0].id);
      })
      .catch(() => {});
  }, []);

  const fetchLive = useCallback(async () => {
    if (!selectedMeetingId) return;
    try {
      const res = await attendanceService.getLiveAttendance(selectedMeetingId, {
        status: statusFilter,
        search: search.trim(),
      });
      setCounts(res.counts);
      setRecords(res.items);
    } catch (err) {
      addToast({ type: 'error', title: 'Load failed', message: extractApiError(err) });
    }
  }, [selectedMeetingId, statusFilter, search, addToast]);

  useEffect(() => {
    fetchLive();
  }, [fetchLive]);

  // Real-time Socket.IO subscription
  useEffect(() => {
    if (!selectedMeetingId) return undefined;
    const token = getAccessToken();
    if (!token) return undefined;

    const apiUrl = import.meta.env.VITE_API_BASE_URL || '';
    const socketOrigin = apiUrl.startsWith('http')
      ? apiUrl.replace(/\/api\/v1\/?$/, '')
      : window.location.origin;

    const socket = io(socketOrigin, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => {
      socket.emit('meeting:join', selectedMeetingId);
    });
    socket.on('attendance:updated', () => {
      fetchLive();
    });

    return () => {
      socket.emit('meeting:leave', selectedMeetingId);
      socket.disconnect();
    };
  }, [selectedMeetingId, fetchLive]);

  const handleReview = async (id, decision, remarks = '') => {
    setSubmitting(true);
    try {
      await attendanceService.reviewAttendance(id, { decision, remarks });
      addToast({
        type: 'success',
        title: decision === 'approve' ? 'Attendance approved' : 'Attendance rejected',
      });
      setSelfieModal(null);
      setRejectRemarks('');
      fetchLive();
    } catch (err) {
      addToast({ type: 'error', title: 'Review failed', message: extractApiError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const selectedMeeting = meetings.find((m) => m.id === selectedMeetingId);
  const isMeetingClosed =
    selectedMeeting?.status === 'completed' || selectedMeeting?.status === 'cancelled';

  const openManualModal = async () => {
    if (isMeetingClosed) {
      addToast({
        type: 'warning',
        title: 'Meeting closed',
        message: `Manual attendance cannot be added after a meeting is ${selectedMeeting.status}.`,
      });
      return;
    }
    const meeting = selectedMeeting;
    if (meeting?.organizationId?._id || meeting?.organizationId) {
      const orgId = meeting.organizationId._id || meeting.organizationId;
      const res = await memberService.list({ organizationId: orgId, limit: 100 });
      setOrgMembers(res.items);
      setManualForm({
        memberId: res.items[0]?.id || '',
        status: 'present',
        reason: '',
      });
    }
    setManualModalOpen(true);
  };

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await attendanceService.manualMark({
        meetingId: selectedMeetingId,
        ...manualForm,
      });
      addToast({ type: 'success', title: 'Manual attendance recorded' });
      setManualModalOpen(false);
      fetchLive();
    } catch (err) {
      addToast({ type: 'error', title: 'Manual update failed', message: extractApiError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const statusTone = {
    present: 'emerald',
    late: 'amber',
    pending_verification: 'brand',
    rejected: 'rose',
    absent: 'rose',
    excused: 'slate',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Activity className="h-6 w-6 text-emerald-500" />
            Live Attendance Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Real-time check-ins, selfie verification, and audited manual attendance overrides.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedMeetingId}
            onChange={(e) => setSelectedMeetingId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            {meetings.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title} ({m.status})
              </option>
            ))}
          </select>
          {isMeetingClosed ? (
            <Badge tone="amber">
              Meeting {selectedMeeting.status} — Manual Add Locked
            </Badge>
          ) : (
            <Button onClick={openManualModal} disabled={!selectedMeetingId}>
              <UserCheck className="h-4 w-4" />
              Manual Attendance
            </Button>
          )}
        </div>
      </div>

      {counts && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {[
            { label: 'Invited', value: counts.totalInvited },
            { label: 'Present', value: counts.totalPresent },
            { label: 'Late', value: counts.totalLate },
            { label: 'Absent', value: counts.totalAbsent },
            { label: 'Pending', value: counts.pendingVerification },
            { label: 'Rejected', value: counts.rejected },
            { label: 'Guests', value: counts.guestAttendees },
          ].map((c) => (
            <div key={c.label} className="card-surface p-3.5 text-center">
              <p className="text-xs text-slate-500 dark:text-slate-400">{c.label}</p>
              <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{c.value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="card-surface flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by member name, ID, or mobile..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="all">All Statuses</option>
          <option value="pending_verification">Pending Verification</option>
          <option value="present">Present</option>
          <option value="late">Late</option>
          <option value="rejected">Rejected</option>
          <option value="absent">Absent</option>
          <option value="excused">Excused</option>
        </select>
      </div>

      <div className="card-surface overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
            <tr>
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">Check-In</th>
              <th className="px-4 py-3">Method / Signals</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Verification</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {records.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  No attendance records match your filter yet.
                </td>
              </tr>
            ) : (
              records.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-white">
                      {r.memberId?.fullName || r.guestName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {r.memberId?.memberId || 'GUEST'} · {r.memberId?.mobile || r.guestMobile}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                    {formatDateTime(r.checkInTime)}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span className="font-mono">{r.verificationMethod}</span>
                    {r.suspiciousFlag && (
                      <div className="mt-1 flex items-center gap-1 text-rose-600">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {r.suspiciousReason}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={statusTone[r.status] || 'slate'}>{r.status}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      {r.selfieUrl && (
                        <Button size="sm" variant="secondary" onClick={() => setSelfieModal(r)}>
                          <Eye className="h-3.5 w-3.5" />
                          Selfie
                        </Button>
                      )}
                      {r.status === 'pending_verification' && (
                        <Button
                          size="sm"
                          onClick={() => handleReview(r.id, 'approve')}
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Selfie Inspection Modal */}
      <Modal
        open={Boolean(selfieModal)}
        onClose={() => setSelfieModal(null)}
        title={`Verify Selfie — ${selfieModal?.memberId?.fullName || ''}`}
        description="Inspect the submitted live selfie before approving or rejecting attendance."
      >
        {selfieModal && (
          <div className="space-y-4">
            <img
              src={selfieModal.selfieUrl}
              alt="Submitted selfie"
              className="w-full max-h-80 rounded-xl object-contain bg-slate-950"
            />
            <Input
              label="Rejection Remarks (required if rejecting)"
              value={rejectRemarks}
              onChange={(e) => setRejectRemarks(e.target.value)}
              placeholder="e.g., Unclear face or proxy photo"
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="danger"
                loading={submitting}
                onClick={() => handleReview(selfieModal.id, 'reject', rejectRemarks)}
              >
                <X className="h-4 w-4" />
                Reject
              </Button>
              <Button
                loading={submitting}
                onClick={() => handleReview(selfieModal.id, 'approve')}
              >
                <Check className="h-4 w-4" />
                Approve Attendance
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Manual Attendance Modal */}
      <Modal
        open={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        title="Manual Attendance Override"
        description="Manual changes require an audit reason and are logged."
      >
        <form onSubmit={handleManualSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium">Member</label>
            <select
              value={manualForm.memberId}
              onChange={(e) => setManualForm({ ...manualForm, memberId: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {orgMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName} ({m.memberId})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-medium">Status</label>
            <select
              value={manualForm.status}
              onChange={(e) => setManualForm({ ...manualForm, status: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="present">Present</option>
              <option value="late">Late</option>
              <option value="absent">Absent</option>
              <option value="excused">Excused</option>
            </select>
          </div>
          <Input
            label="Required Audit Reason"
            value={manualForm.reason}
            onChange={(e) => setManualForm({ ...manualForm, reason: e.target.value })}
            placeholder="e.g., Member camera malfunction verified in person"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setManualModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Save Attendance
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
