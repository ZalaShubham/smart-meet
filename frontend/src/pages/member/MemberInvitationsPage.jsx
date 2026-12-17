import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Check, X } from 'lucide-react';
import { meetingService } from '../../services/meetingService';
import { extractApiError } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { formatDateTime } from '../../utils/roles';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';

export default function MemberInvitationsPage({ mode = 'invitations' }) {
  const { addToast } = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    meetingService
      .getMyInvitations()
      .then((res) => setItems(res))
      .catch((err) => addToast({ type: 'error', title: 'Load failed', message: extractApiError(err) }))
      .finally(() => setLoading(false));
  }, [addToast]);

  useEffect(() => {
    load();
  }, [load]);

  const respond = async (invitationId, response) => {
    try {
      await meetingService.respondToInvitation(invitationId, response);
      addToast({ type: 'success', title: `Invitation ${response}` });
      load();
    } catch (err) {
      addToast({ type: 'error', title: 'Action failed', message: extractApiError(err) });
    }
  };

  const filtered =
    mode === 'upcoming'
      ? items.filter(
          (i) =>
            i.meetingId &&
            ['scheduled', 'active'].includes(i.meetingId.status) &&
            new Date(i.meetingId.endTime) >= new Date()
        )
      : items;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          {mode === 'upcoming' ? 'Upcoming Meetings' : 'My Meeting Invitations'}
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          View meeting details, RSVP status, and attendance schedules.
        </p>
      </div>

      {loading ? (
        <div className="card-surface p-8 text-center text-sm text-slate-500">Loading...</div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title={mode === 'upcoming' ? 'No upcoming meetings' : 'No invitations found'}
          description="Meetings you are invited to will appear here automatically."
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((inv) => (
            <div key={inv.id} className="card-surface p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-slate-900 dark:text-white">
                      {inv.meetingId?.title || 'Meeting'}
                    </h3>
                    <Badge tone={inv.status === 'accepted' ? 'emerald' : inv.status === 'declined' ? 'rose' : 'brand'}>
                      {inv.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {inv.meetingId?.organizationId?.name} · Venue: {inv.meetingId?.venue} ·{' '}
                    {formatDateTime(inv.meetingId?.startTime)}
                  </p>
                </div>

                {inv.meetingId?.status !== 'completed' && inv.meetingId?.status !== 'cancelled' && (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant={inv.status === 'accepted' ? 'primary' : 'secondary'}
                      onClick={() => respond(inv.id, 'accepted')}
                    >
                      <Check className="h-3.5 w-3.5" />
                      Accept
                    </Button>
                    <Button
                      size="sm"
                      variant={inv.status === 'declined' ? 'danger' : 'secondary'}
                      onClick={() => respond(inv.id, 'declined')}
                    >
                      <X className="h-3.5 w-3.5" />
                      Decline
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
