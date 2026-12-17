import { useCallback, useEffect, useState } from 'react';
import {
  CalendarCheck2,
  Search,
  Building2,
  User,
  Calendar,
  Clock,
  MapPin,
  ChevronRight,
} from 'lucide-react';
import { meetingService } from '../../services/meetingService';
import { organizationService } from '../../services/organizationService';
import { extractApiError } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { useDebounce } from '../../hooks/useDebounce';
import { formatDateTime } from '../../utils/roles';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import Skeleton from '../../components/ui/Skeleton';
import EmptyState from '../../components/ui/EmptyState';

export default function MeetingHistoryPage() {
  const { addToast } = useToast();

  const [organizations, setOrganizations] = useState([]);
  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [orgFilter, setOrgFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('completed');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState(null);
  const [attendeeStatusFilter, setAttendeeStatusFilter] = useState('all');

  useEffect(() => {
    organizationService
      .list({ page: 1, limit: 100 })
      .then((res) => setOrganizations(res.items || []))
      .catch(() => {});
  }, []);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    try {
      const items = await meetingService.getHistoryList({
        organizationId: orgFilter,
        status: statusFilter,
        search: debouncedSearch.trim(),
      });
      setMeetings(items || []);
    } catch (err) {
      addToast({ type: 'error', title: 'Load failed', message: extractApiError(err) });
    } finally {
      setLoading(false);
    }
  }, [orgFilter, statusFilter, debouncedSearch, addToast]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const openMeetingDetails = async (meetingId) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailData(null);
    setAttendeeStatusFilter('all');
    try {
      const data = await meetingService.getHistoryDetails(meetingId);
      setDetailData(data);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Could not load meeting history details',
        message: extractApiError(err),
      });
      setDetailOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const statusTone = {
    present: 'emerald',
    late: 'amber',
    absent: 'rose',
    excused: 'slate',
    pending_verification: 'brand',
    rejected: 'rose',
  };

  const filteredAttendees = (detailData?.attendees || []).filter((a) =>
    attendeeStatusFilter === 'all' ? true : a.status === attendeeStatusFilter
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <CalendarCheck2 className="h-6 w-6 text-brand-600" />
          Completed Meeting History
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Click any meeting name to inspect full details and see how many members attended.
        </p>
      </div>

      <div className="card-surface flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search meeting history by title or venue..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        <select
          value={orgFilter}
          onChange={(e) => setOrgFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="all">All Organizations</option>
          {organizations.map((org) => (
            <option key={org.id} value={org.id}>
              {org.name} ({org.code})
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="completed">Completed Meetings</option>
          <option value="all_past">Completed & Cancelled</option>
        </select>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : meetings.length === 0 ? (
        <EmptyState
          icon={CalendarCheck2}
          title="No completed meetings yet"
          description="Once a meeting is marked completed (or absent detection runs), it will appear here."
        />
      ) : (
        <div className="space-y-3">
          {meetings.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => openMeetingDetails(m.id)}
              className="card-surface w-full p-5 text-left transition hover:border-brand-400 hover:shadow-md dark:hover:border-brand-600"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold text-slate-900 dark:text-white">
                      {m.title}
                    </span>
                    <Badge tone={m.status === 'completed' ? 'emerald' : 'rose'}>
                      {m.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {m.organizationId?.name || 'Organization'} ·{' '}
                    {new Date(m.meetingDate).toLocaleDateString('en-IN')} ·{' '}
                    {m.startTime}–{m.endTime} · Venue: {m.venue}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="brand">{m.invitedCount || 0} Invited</Badge>
                  <Badge tone="emerald">{m.presentCount || 0} Attended</Badge>
                  {m.lateCount > 0 && <Badge tone="amber">{m.lateCount} Late</Badge>}
                  <Badge tone="rose">{m.absentCount || 0} Absent</Badge>
                  <ChevronRight className="h-5 w-5 text-slate-400" />
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Full Meeting History & Attendance Details Modal */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detailData?.meeting?.title || 'Meeting History Details'}
        description="Complete meeting summary and member attendance list."
        maxWidth="max-w-3xl"
      >
        {detailLoading ? (
          <div className="space-y-3 py-4">
            <Skeleton className="h-8 w-1/2" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : detailData ? (
          <div className="space-y-5">
            {/* Meeting Metadata */}
            <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 shrink-0 text-brand-600" />
                <span>
                  <strong>Organization:</strong> {detailData.meeting.organizationId?.name} (
                  {detailData.meeting.organizationId?.code})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 shrink-0 text-brand-600" />
                <span>
                  <strong>Organizer:</strong>{' '}
                  {detailData.meeting.organizerId?.name ||
                    detailData.meeting.organizerName ||
                    'Admin'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 shrink-0 text-brand-600" />
                <span>
                  <strong>Date:</strong>{' '}
                  {new Date(detailData.meeting.meetingDate).toLocaleDateString('en-IN', {
                    dateStyle: 'long',
                  })}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 shrink-0 text-brand-600" />
                <span>
                  <strong>Time:</strong> {detailData.meeting.startTime} –{' '}
                  {detailData.meeting.endTime}
                </span>
              </div>
              <div className="flex items-center gap-2 sm:col-span-2">
                <MapPin className="h-4 w-4 shrink-0 text-brand-600" />
                <span>
                  <strong>Venue:</strong> {detailData.meeting.venue}
                </span>
              </div>
              {detailData.meeting.description && (
                <div className="sm:col-span-2 text-slate-600 dark:text-slate-300">
                  <strong>Description:</strong> {detailData.meeting.description}
                </div>
              )}
            </div>

            {/* Attendance Counters */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                { label: 'Invited', value: detailData.counts.totalInvited },
                { label: 'Attended', value: detailData.counts.attendedCount },
                { label: 'Late', value: detailData.counts.lateCount },
                { label: 'Absent', value: detailData.counts.absentCount },
                { label: 'Excused / Guests', value: `${detailData.counts.excusedCount} / ${detailData.counts.guestCount}` },
              ].map((c) => (
                <div
                  key={c.label}
                  className="rounded-xl border border-slate-200 p-3 text-center dark:border-slate-800"
                >
                  <p className="text-[11px] text-slate-500">{c.label}</p>
                  <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">{c.value}</p>
                </div>
              ))}
            </div>

            {/* Attendees Table */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Attendance Records ({filteredAttendees.length})
                </h3>
                <select
                  value={attendeeStatusFilter}
                  onChange={(e) => setAttendeeStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="all">All Statuses</option>
                  <option value="present">Present</option>
                  <option value="late">Late</option>
                  <option value="absent">Absent</option>
                  <option value="excused">Excused</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>

              <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                    <tr>
                      <th className="px-3 py-2">Member / Guest</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Check-In Time</th>
                      <th className="px-3 py-2">Method</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredAttendees.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-3 py-6 text-center text-slate-500">
                          No attendance records for this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredAttendees.map((a) => (
                        <tr key={a.id}>
                          <td className="px-3 py-2">
                            <p className="font-medium text-slate-900 dark:text-white">
                              {a.memberId?.fullName || a.guestName || 'Attendee'}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {a.memberId?.memberId || 'GUEST'} · {a.memberId?.mobile || a.guestMobile}
                            </p>
                          </td>
                          <td className="px-3 py-2">
                            <Badge tone={statusTone[a.status] || 'slate'}>{a.status}</Badge>
                          </td>
                          <td className="px-3 py-2 text-[11px] text-slate-500">
                            {a.checkInTime ? formatDateTime(a.checkInTime) : '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                            {a.verificationMethod}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
