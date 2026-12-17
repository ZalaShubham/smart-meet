import { useEffect, useState } from 'react';
import { Award } from 'lucide-react';
import { analyticsService } from '../../services/analyticsService';
import Badge from '../../components/ui/Badge';

export default function MemberHistoryPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    analyticsService
      .getMyHistory()
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="card-surface p-6 text-sm text-slate-500">Loading attendance history...</div>;
  }

  const summary = data?.summary;
  const records = data?.records || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Award className="h-6 w-6 text-brand-600" />
          My Attendance History & Score
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Your personal attendance record across eligible meetings.
        </p>
      </div>

      {summary && (
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="card-surface p-4">
            <p className="text-xs text-slate-500">Attendance Score</p>
            <p className="mt-1 text-2xl font-bold text-brand-600">{summary.attendancePercentage}%</p>
            <Badge tone="brand" className="mt-2">{summary.category}</Badge>
          </div>
          <div className="card-surface p-4">
            <p className="text-xs text-slate-500">Meetings Attended</p>
            <p className="mt-1 text-2xl font-bold text-emerald-600">{summary.totalAttended}</p>
          </div>
          <div className="card-surface p-4">
            <p className="text-xs text-slate-500">Absences</p>
            <p className="mt-1 text-2xl font-bold text-rose-600">{summary.totalAbsences}</p>
          </div>
          <div className="card-surface p-4">
            <p className="text-xs text-slate-500">Late Arrivals</p>
            <p className="mt-1 text-2xl font-bold text-amber-600">{summary.totalLateArrivals}</p>
          </div>
        </div>
      )}

      <div className="card-surface overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
            <tr>
              <th className="px-4 py-3">Meeting</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {records.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-4 py-8 text-center text-slate-500">
                  No attendance records yet.
                </td>
              </tr>
            ) : (
              records.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-medium">{r.meetingId?.title}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {r.meetingId?.meetingDate
                      ? new Date(r.meetingId.meetingDate).toLocaleDateString('en-IN')
                      : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={r.status === 'present' ? 'emerald' : r.status === 'late' ? 'amber' : 'rose'}>
                      {r.status}
                    </Badge>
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
