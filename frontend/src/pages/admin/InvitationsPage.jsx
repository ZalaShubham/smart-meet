import { useCallback, useEffect, useState } from 'react';
import {
  MailCheck,
  Search,
  Calendar,
  Clock,
  MapPin,
  User,
  Building2,
  ChevronRight,
} from 'lucide-react';
import { meetingService } from '../../services/meetingService';
import { extractApiError } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { useDebounce } from '../../hooks/useDebounce';
import { formatDateTime } from '../../utils/roles';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import Skeleton from '../../components/ui/Skeleton';
import EmptyState from '../../components/ui/EmptyState';

export default function InvitationsPage() {
  const { addToast } = useToast();

  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState(null);

  const fetchMeetings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await meetingService.list({
        search: debouncedSearch.trim(),
        limit: 50,
      });
      setMeetings(res.items || []);
    } catch (err) {
      addToast({ type: 'error', title: 'Load failed', message: extractApiError(err) });
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, addToast]);

  useEffect(() => {
    fetchMeetings();
  }, [fetchMeetings]);

  const openInvitationDetails = async (meetingId) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setSelectedDetail(null);
    try {
      const data = await meetingService.getById(meetingId);
      setSelectedDetail(data);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Could not load invitation details',
        message: extractApiError(err),
      });
      setDetailOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const invStatusTone = {
    pending: 'slate',
    sent: 'brand',
    delivered: 'emerald',
    accepted: 'emerald',
    declined: 'rose',
    failed: 'rose',
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <MailCheck className="h-6 w-6 text-brand-600" />
          Invitation Notifications & Details
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Click any meeting notification below to view full schedule, organizer, venue, and member delivery status.
        </p>
      </div>

      <div className="card-surface p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invitations by meeting title or venue..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : meetings.length === 0 ? (
        <EmptyState
          icon={MailCheck}
          title="No invitations yet"
          description="Meeting invitation notifications will appear here once meetings are created."
        />
      ) : (
        <div className="space-y-3">
          {meetings.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => openInvitationDetails(m.id)}
              className="card-surface w-full p-4 text-left transition hover:border-brand-400 hover:shadow-md dark:hover:border-brand-600"
            >
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {m.title}
                    </span>
                    <Badge tone={m.status === 'active' ? 'emerald' : 'brand'}>
                      {m.status}
                    </Badge>
                    <Badge tone="slate">{m.invitedCount || 0} Invited</Badge>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {m.organizationId?.name || 'Organization'} ·{' '}
                    {new Date(m.meetingDate).toLocaleDateString('en-IN')} ·{' '}
                    {m.startTime}–{m.endTime} · Venue: {m.venue} · Created by:{' '}
                    {m.organizerId?.name || m.organizerName || 'Admin'}
                  </p>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" />
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Full Invitation & Meeting Details Modal */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={selectedDetail?.meeting?.title || 'Invitation Details'}
        description="Complete meeting and member invitation status."
        maxWidth="max-w-2xl"
      >
        {detailLoading ? (
          <div className="space-y-3 py-4">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : selectedDetail ? (
          <div className="space-y-5">
            <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-brand-600 shrink-0" />
                <span>
                  <strong>Organization:</strong> {selectedDetail.meeting.organizationId?.name} (
                  {selectedDetail.meeting.organizationId?.code})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-brand-600 shrink-0" />
                <span>
                  <strong>Generated By:</strong>{' '}
                  {selectedDetail.meeting.organizerId?.name ||
                    selectedDetail.meeting.organizerName ||
                    'Admin'}{' '}
                  {selectedDetail.meeting.organizerId?.email
                    ? `(${selectedDetail.meeting.organizerId.email})`
                    : ''}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-brand-600 shrink-0" />
                <span>
                  <strong>Date:</strong>{' '}
                  {new Date(selectedDetail.meeting.meetingDate).toLocaleDateString('en-IN', {
                    dateStyle: 'long',
                  })}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-brand-600 shrink-0" />
                <span>
                  <strong>Time:</strong> {selectedDetail.meeting.startTime} –{' '}
                  {selectedDetail.meeting.endTime} (Grace:{' '}
                  {selectedDetail.meeting.gracePeriodMinutes}m)
                </span>
              </div>
              <div className="flex items-center gap-2 sm:col-span-2">
                <MapPin className="h-4 w-4 text-brand-600 shrink-0" />
                <span>
                  <strong>Venue:</strong> {selectedDetail.meeting.venue}
                </span>
              </div>
              {selectedDetail.meeting.description && (
                <div className="sm:col-span-2 text-slate-600 dark:text-slate-300">
                  <strong>Description:</strong> {selectedDetail.meeting.description}
                </div>
              )}
            </div>

            <div>
              <h3 className="mb-2 text-sm font-semibold text-slate-900 dark:text-white">
                Invited Members ({selectedDetail.invitations?.length || 0})
              </h3>
              <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                    <tr>
                      <th className="px-3 py-2">Member</th>
                      <th className="px-3 py-2">RSVP Status</th>
                      <th className="px-3 py-2">Email / WhatsApp</th>
                      <th className="px-3 py-2">Responded</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {selectedDetail.invitations?.length ? (
                      selectedDetail.invitations.map((inv) => (
                        <tr key={inv.id}>
                          <td className="px-3 py-2">
                            <p className="font-medium text-slate-900 dark:text-white">
                              {inv.memberId?.fullName || 'Member'}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {inv.memberId?.memberId} · {inv.memberId?.mobile}
                            </p>
                          </td>
                          <td className="px-3 py-2">
                            <Badge tone={invStatusTone[inv.status] || 'slate'}>{inv.status}</Badge>
                          </td>
                          <td className="px-3 py-2 text-[11px] text-slate-500">
                            E: {inv.emailStatus} · WA: {inv.whatsappStatus}
                          </td>
                          <td className="px-3 py-2 text-[11px] text-slate-500">
                            {inv.respondedAt ? formatDateTime(inv.respondedAt) : '—'}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={4} className="px-3 py-6 text-center text-slate-500">
                          No members invited to this meeting yet.
                        </td>
                      </tr>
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
