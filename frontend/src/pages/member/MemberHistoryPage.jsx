import { useEffect, useState } from 'react';
import { History, Search } from 'lucide-react';
import { analyticsService } from '../../services/analyticsService';
import { formatDateTime } from '../../utils/roles';
import Badge from '../../components/ui/Badge';

export default function MemberHistoryPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    analyticsService
      .getMyHistory()
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="card-surface p-6 text-sm text-slate-500">Loading attendance history...</div>;
  }

  const records = (data?.records || []).filter((r) => {
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (search.trim()) {
      const title = (r.meetingId?.title || '').toLowerCase();
      if (!title.includes(search.trim().toLowerCase())) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <History className="h-6 w-6 text-brand-600" />
          Attendance History
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Detailed log of your check-ins, verification methods, and meeting attendance statuses.
        </p>
      </div>

      <div className="card-surface flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by meeting title..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="all">All Statuses</option>
          <option value="present">Present</option>
          <option value="late">Late</option>
          <option value="absent">Absent</option>
          <option value="excused">Excused</option>
          <option value="pending_verification">Pending Verification</option>
        </select>
      </div>

      <div className="card-surface overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
            <tr>
              <th className="px-4 py-3">Meeting</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Check-In Time</th>
              <th className="px-4 py-3">Method</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {records.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  No attendance records match your filter.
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
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {r.checkInTime ? formatDateTime(r.checkInTime) : '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500">
                    {r.verificationMethod || '—'}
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
