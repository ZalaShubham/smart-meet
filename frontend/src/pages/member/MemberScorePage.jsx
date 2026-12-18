import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Clock, AlertCircle, Calendar } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
} from 'recharts';
import { analyticsService } from '../../services/analyticsService';
import Badge from '../../components/ui/Badge';

const CATEGORY_GUIDE = [
  { label: 'Excellent', range: '90–100%', tone: 'emerald', desc: 'Consistent participation across eligible meetings' },
  { label: 'Good', range: '75–89%', tone: 'brand', desc: 'Strong regular attendance' },
  { label: 'Average', range: '50–74%', tone: 'amber', desc: 'Moderate attendance; room to improve' },
  { label: 'Needs Improvement', range: 'Below 50%', tone: 'rose', desc: 'Informational indicator for missed meetings' },
];

export default function MemberScorePage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    analyticsService
      .getMyHistory()
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="card-surface p-6 text-sm text-slate-500">Loading attendance score...</div>;
  }

  const summary = data?.summary || {
    attendancePercentage: 100,
    category: 'Excellent',
    eligibleMeetingsInvited: 0,
    totalAttended: 0,
    totalAbsences: 0,
    totalLateArrivals: 0,
    excusedAbsences: 0,
    consecutiveAbsences: 0,
    lastMeetingAttendedAt: null,
  };

  const chartData = [
    { name: 'Present', count: Math.max(0, summary.totalAttended - summary.totalLateArrivals), color: '#10b981' },
    { name: 'Late', count: summary.totalLateArrivals, color: '#f59e0b' },
    { name: 'Absent', count: summary.totalAbsences, color: '#ef4444' },
    { name: 'Excused', count: summary.excusedAbsences, color: '#64748b' },
  ];

  const categoryTone =
    summary.attendancePercentage >= 90
      ? 'emerald'
      : summary.attendancePercentage >= 75
      ? 'brand'
      : summary.attendancePercentage >= 50
      ? 'amber'
      : 'rose';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Award className="h-6 w-6 text-brand-600" />
          My Attendance Score
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Informational breakdown of your attendance percentage across eligible meetings.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card-surface p-6 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Overall Score
            </p>
            <div className="mt-3 flex items-baseline gap-3">
              <span className="text-5xl font-bold text-slate-900 dark:text-white">
                {summary.attendancePercentage}%
              </span>
              <Badge tone={categoryTone}>{summary.category}</Badge>
            </div>
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              Formula: (Meetings Attended / Eligible Meetings Invited) × 100. Cancelled meetings and excused absences are excluded.
            </p>
          </div>
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 flex items-center gap-2">
            <Calendar className="h-4 w-4 text-brand-600" />
            Last Attended:{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              {summary.lastMeetingAttendedAt
                ? new Date(summary.lastMeetingAttendedAt).toLocaleDateString('en-IN')
                : 'No meetings attended yet'}
            </strong>
          </div>
        </div>

        <div className="card-surface p-6 lg:col-span-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Attendance Breakdown
          </h2>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {chartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="card-surface p-4">
          <p className="text-xs text-slate-500">Eligible Invited</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            {summary.eligibleMeetingsInvited}
          </p>
        </div>
        <div className="card-surface p-4">
          <p className="text-xs text-slate-500 flex items-center gap-1">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Attended
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">{summary.totalAttended}</p>
        </div>
        <div className="card-surface p-4">
          <p className="text-xs text-slate-500 flex items-center gap-1">
            <Clock className="h-3.5 w-3.5 text-amber-600" /> Late Arrivals
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{summary.totalLateArrivals}</p>
        </div>
        <div className="card-surface p-4">
          <p className="text-xs text-slate-500 flex items-center gap-1">
            <AlertCircle className="h-3.5 w-3.5 text-rose-600" /> Absences
          </p>
          <p className="mt-1 text-2xl font-bold text-rose-600">{summary.totalAbsences}</p>
        </div>
        <div className="card-surface p-4">
          <p className="text-xs text-slate-500">Consecutive Absences</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            {summary.consecutiveAbsences}
          </p>
        </div>
      </div>

      <div className="card-surface p-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
          Attendance Category Scale (Informational)
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {CATEGORY_GUIDE.map((item) => (
            <div
              key={item.label}
              className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"
            >
              <div className="flex items-center justify-between">
                <Badge tone={item.tone}>{item.label}</Badge>
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {item.range}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
