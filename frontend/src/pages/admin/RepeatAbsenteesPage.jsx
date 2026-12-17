import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, MessageSquarePlus } from 'lucide-react';
import { analyticsService } from '../../services/analyticsService';
import { extractApiError } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import Input from '../../components/ui/Input';

export default function RepeatAbsenteesPage() {
  const { addToast } = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [followUpTarget, setFollowUpTarget] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [actionNote, setActionNote] = useState('');

  const fetchRepeat = useCallback(async () => {
    setLoading(true);
    try {
      const data = await analyticsService.listSummaries({ repeatOnly: 'true' });
      setItems(data);
    } catch (err) {
      addToast({ type: 'error', title: 'Load failed', message: extractApiError(err) });
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    fetchRepeat();
  }, [fetchRepeat]);

  const handleSaveFollowUp = async (e) => {
    e.preventDefault();
    if (!followUpTarget) return;
    try {
      await analyticsService.recordFollowUp(followUpTarget.memberId._id, {
        remarks,
        actionNote,
      });
      addToast({ type: 'success', title: 'Follow-up recorded' });
      setFollowUpTarget(null);
      setRemarks('');
      setActionNote('');
      fetchRepeat();
    } catch (err) {
      addToast({ type: 'error', title: 'Failed', message: extractApiError(err) });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <AlertTriangle className="h-6 w-6 text-amber-500" />
          Repeat Absentee Detection
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Informational tracking for members missing 3+ consecutive meetings, below 50%, or frequent late arrivals. Members are never auto-penalized.
        </p>
      </div>

      <div className="card-surface overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
            <tr>
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">Attendance %</th>
              <th className="px-4 py-3">Consecutive Absences</th>
              <th className="px-4 py-3">Flags</th>
              <th className="px-4 py-3 text-right">Follow-Up</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  Loading repeat absentees...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  No repeat absentees flagged.
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-white">
                      {item.memberId?.fullName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {item.memberId?.memberId} · {item.memberId?.mobile}
                    </p>
                  </td>
                  <td className="px-4 py-3 font-bold text-rose-600">
                    {item.attendancePercentage}%
                  </td>
                  <td className="px-4 py-3">{item.consecutiveAbsences}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {(item.repeatAbsenteeReasons || []).map((r) => (
                        <Badge key={r} tone="amber">
                          {r}
                        </Badge>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setFollowUpTarget(item);
                        setRemarks(item.followUpRemarks || '');
                      }}
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                      Follow-Up
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(followUpTarget)}
        onClose={() => setFollowUpTarget(null)}
        title={`Follow-Up — ${followUpTarget?.memberId?.fullName || ''}`}
      >
        <form onSubmit={handleSaveFollowUp} className="space-y-4">
          <Input
            label="Admin Remarks"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="e.g., Member requested evening schedule"
          />
          <Input
            label="Action Taken"
            value={actionNote}
            onChange={(e) => setActionNote(e.target.value)}
            placeholder="e.g., Called member on mobile"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setFollowUpTarget(null)}>
              Cancel
            </Button>
            <Button type="submit">Save Follow-Up</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
