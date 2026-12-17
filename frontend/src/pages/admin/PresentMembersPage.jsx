import { useEffect, useState } from 'react';
import { UserCheck } from 'lucide-react';
import { analyticsService } from '../../services/analyticsService';
import { formatDateTime } from '../../utils/roles';
import Badge from '../../components/ui/Badge';

export default function PresentMembersPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    analyticsService
      .listPresent()
      .then((items) => setRows(items))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <UserCheck className="h-6 w-6 text-emerald-600" />
          Present Members
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Verified present and late attendees across scheduled and completed meetings.
        </p>
      </div>

      <div className="card-surface overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
            <tr>
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">Meeting</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Check-In Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {loading ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                  Loading present members...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                  No verified present records yet.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-white">
                      {r.memberId?.fullName || r.guestName}
                    </p>
                    <p className="text-xs text-slate-500">{r.memberId?.memberId || 'GUEST'}</p>
                  </td>
                  <td className="px-4 py-3">{r.meetingId?.title}</td>
                  <td className="px-4 py-3">
                    <Badge tone={r.status === 'late' ? 'amber' : 'emerald'}>{r.status}</Badge>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{formatDateTime(r.checkInTime)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
