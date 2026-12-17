import { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { analyticsService } from '../../services/analyticsService';
import Badge from '../../components/ui/Badge';

export default function AttendanceHistoryPage() {
  const [summaries, setSummaries] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    analyticsService
      .listSummaries({ repeatOnly: 'false' })
      .then((items) => setSummaries(items))
      .finally(() => setLoading(false));
  }, []);

  const categoryTone = {
    Excellent: 'emerald',
    Good: 'brand',
    Average: 'amber',
    'Needs Improvement': 'rose',
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <History className="h-6 w-6 text-brand-600" />
          Member Attendance History & Scores
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Percentage = (Meetings Attended / Eligible Meetings Invited) × 100, excluding cancelled meetings and excused absences.
        </p>
      </div>

      <div className="card-surface overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
            <tr>
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">Eligible</th>
              <th className="px-4 py-3">Attended</th>
              <th className="px-4 py-3">Absent</th>
              <th className="px-4 py-3">Late</th>
              <th className="px-4 py-3">Score</th>
              <th className="px-4 py-3">Indicator</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  Loading attendance summaries...
                </td>
              </tr>
            ) : summaries.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  No attendance summary data yet. Complete a meeting and run absent detection.
                </td>
              </tr>
            ) : (
              summaries.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-white">
                      {s.memberId?.fullName}
                    </p>
                    <p className="text-xs text-slate-500">{s.memberId?.memberId}</p>
                  </td>
                  <td className="px-4 py-3">{s.eligibleMeetingsInvited}</td>
                  <td className="px-4 py-3 text-emerald-600 font-medium">{s.totalAttended}</td>
                  <td className="px-4 py-3 text-rose-600 font-medium">{s.totalAbsences}</td>
                  <td className="px-4 py-3 text-amber-600">{s.totalLateArrivals}</td>
                  <td className="px-4 py-3 font-bold">{s.attendancePercentage}%</td>
                  <td className="px-4 py-3">
                    <Badge tone={categoryTone[s.category] || 'slate'}>{s.category}</Badge>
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
