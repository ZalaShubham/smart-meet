import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Check, X, QrCode } from 'lucide-react';
import { meetingService } from '../../services/meetingService';
import { useToast } from '../../context/ToastContext';
import { extractApiError } from '../../services/api';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';

export default function MemberMeetingsPage({ mode = 'invitations' }) {
  const { addToast } = useToast();
  const [invitations, setInvitations] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);

  const loadData = () => {
    setLoading(true);
    meetingService
      .getMyInvitations()
      .then((res) => setInvitations(res.invitations || []))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRsvp = async (inv, status) => {
    if (inv.status === status || updatingId === inv.id) return;
    setUpdatingId(inv.id);
    try {
      await meetingService.updateInvitation(inv.id, { status });
      setInvitations((prev) =>
        prev.map((item) => (item.id === inv.id ? { ...item, status } : item))
      );
      addToast({ type: 'success', title: `Invitation ${status}` });
    } catch (err) {
      addToast({ type: 'error', title: 'Update failed', message: extractApiError(err) });
    } finally {
      setUpdatingId(null);
    }
  };

  const isUpcomingMode = mode === 'upcoming';
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const visibleInvitations = invitations.filter((inv) => {
    if (!inv.meetingId) return false;
    if (isUpcomingMode) {
      const mDate = new Date(inv.meetingId.meetingDate);
      return (
        ['scheduled', 'active'].includes(inv.meetingId.status) &&
        mDate >= todayStart
      );
    }
    if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <CalendarDays className="h-6 w-6 text-brand-600" />
            {isUpcomingMode ? 'Upcoming Meetings' : 'My Meeting Invitations'}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isUpcomingMode
              ? 'Scheduled and active meetings coming up — check in quickly when QR opens.'
              : 'Respond to your meeting invitations and track RSVP status.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isUpcomingMode && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="all">All Invitations</option>
              <option value="pending">Pending</option>
              <option value="sent">Sent</option>
              <option value="accepted">Accepted</option>
              <option value="declined">Declined</option>
            </select>
          )}
          <Link
            to="/check-in"
            className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            <QrCode className="h-4 w-4" />
            Scan Attendance QR
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="card-surface p-6 text-sm text-slate-500">
          {isUpcomingMode ? 'Loading upcoming meetings...' : 'Loading invitations...'}
        </div>
      ) : visibleInvitations.length === 0 ? (
        <div className="card-surface p-8 text-center text-sm text-slate-500">
          {isUpcomingMode
            ? 'No upcoming scheduled or active meetings right now.'
            : 'No meeting invitations found for your member profile yet.'}
        </div>
      ) : (
        <div className="grid gap-4">
          {visibleInvitations.map((inv) => {
            const isResponded = inv.status === 'accepted' || inv.status === 'declined';
            return (
              <div
                key={inv.id}
                className="card-surface p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-slate-900 dark:text-white">
                      {inv.meetingId?.title}
                    </h3>
                    <Badge
                      tone={
                        inv.status === 'accepted'
                          ? 'emerald'
                          : inv.status === 'declined'
                          ? 'rose'
                          : 'brand'
                      }
                    >
                      {inv.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {new Date(inv.meetingId?.meetingDate).toLocaleDateString('en-IN')} ·{' '}
                    {inv.meetingId?.startTime}–{inv.meetingId?.endTime} · Venue:{' '}
                    {inv.meetingId?.venue}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {isResponded ? (
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Response recorded ({inv.status})
                    </span>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        loading={updatingId === inv.id}
                        onClick={() => handleRsvp(inv, 'accepted')}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Accept
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={updatingId === inv.id}
                        onClick={() => handleRsvp(inv, 'declined')}
                      >
                        <X className="h-3.5 w-3.5" />
                        Decline
                      </Button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
