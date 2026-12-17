import { useCallback, useEffect, useState } from 'react';
import { MailCheck } from 'lucide-react';
import { meetingService } from '../../services/meetingService';
import { extractApiError } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';

export default function InvitationsPage() {
  const { addToast } = useToast();
  const [meetings, setMeetings] = useState([]);
  const [selectedMeetingId, setSelectedMeetingId] = useState('');
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    meetingService
      .list({ limit: 50 })
      .then((res) => {
        setMeetings(res.items);
        if (res.items.length > 0) setSelectedMeetingId(res.items[0].id);
      })
      .catch(() => {});
  }, []);

  const loadInvitations = useCallback(async () => {
    if (!selectedMeetingId) return;
    setLoading(true);
    try {
      const data = await meetingService.getById(selectedMeetingId);
      setInvitations(data.invitations || []);
    } catch (err) {
      addToast({ type: 'error', title: 'Load failed', message: extractApiError(err) });
    } finally {
      setLoading(false);
    }
  }, [selectedMeetingId, addToast]);

  useEffect(() => {
    loadInvitations();
  }, [loadInvitations]);

  const toggleExcuse = async (inv) => {
    try {
      await meetingService.excuseInvitation(selectedMeetingId, inv.id, {
        isExcused: !inv.isExcused,
        excuseReason: !inv.isExcused ? 'Approved by admin' : '',
      });
      addToast({
        type: 'success',
        title: !inv.isExcused ? 'Marked excused' : 'Excuse removed',
      });
      loadInvitations();
    } catch (err) {
      addToast({ type: 'error', title: 'Update failed', message: extractApiError(err) });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Meeting Invitations
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Track invitation statuses, post-creation additions, and approved excused absences.
          </p>
        </div>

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
      </div>

      <div className="card-surface overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading invitations...</div>
        ) : invitations.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={MailCheck}
              title="No invitations for this meeting"
              description="Use the Invite action on the Meetings page to invite members."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                <tr>
                  <th className="px-4 py-3 font-semibold">Member</th>
                  <th className="px-4 py-3 font-semibold">Mobile</th>
                  <th className="px-4 py-3 font-semibold">RSVP Status</th>
                  <th className="px-4 py-3 font-semibold">Excused</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {invitations.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-white">
                        {inv.memberId?.fullName || 'Member'}
                      </p>
                      <p className="text-xs text-slate-500">{inv.memberId?.memberId}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {inv.memberId?.mobile}
                    </td>
                    <td className="px-4 py-3">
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
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={inv.isExcused ? 'amber' : 'slate'}>
                        {inv.isExcused ? 'Excused' : 'No'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="secondary" size="sm" onClick={() => toggleExcuse(inv)}>
                        {inv.isExcused ? 'Remove Excuse' : 'Approve Excuse'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
