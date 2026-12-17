import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, ShieldCheck, UserCheck, UserX, ArrowRight, Activity } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { userService } from '../../services/userService';
import { extractApiError } from '../../services/api';
import { ROLE_LABELS, ROLES, formatDateTime } from '../../utils/roles';
import Badge from '../../components/ui/Badge';
import Skeleton from '../../components/ui/Skeleton';

export default function AdminDashboardPage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    userService
      .getSummary()
      .then((data) => {
        if (active) setSummary(data);
      })
      .catch((err) => {
        if (active) setError(extractApiError(err, 'Failed to load summary'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const statCards = summary
    ? [
        {
          label: 'Total Accounts',
          value: summary.totalUsers,
          icon: Users,
          tone: 'text-brand-600 bg-brand-50 dark:bg-brand-950/60 dark:text-brand-300',
        },
        {
          label: 'Active Accounts',
          value: summary.activeUsers,
          icon: UserCheck,
          tone: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-300',
        },
        {
          label: 'Deactivated Accounts',
          value: summary.inactiveUsers,
          icon: UserX,
          tone: 'text-rose-600 bg-rose-50 dark:bg-rose-950/60 dark:text-rose-300',
        },
        {
          label: 'Administrators',
          value:
            (summary.byRole?.super_admin?.total || 0) +
            (summary.byRole?.meeting_admin?.total || 0),
          icon: ShieldCheck,
          tone: 'text-amber-600 bg-amber-50 dark:bg-amber-950/60 dark:text-amber-300',
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Admin Overview
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Signed in as <span className="font-medium text-slate-700 dark:text-slate-200">{user?.name}</span> ({ROLE_LABELS[user?.role]})
          </p>
        </div>

        {user?.role === ROLES.SUPER_ADMIN && (
          <Link
            to="/admin/users"
            className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            Manage Users & Roles
            <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="card-surface p-5">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="mt-3 h-8 w-16" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.label} className="card-surface p-5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                    {card.label}
                  </span>
                  <div className={`rounded-lg p-2 ${card.tone}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
                <p className="mt-3 text-3xl font-bold text-slate-900 dark:text-white">
                  {card.value}
                </p>
              </div>
            );
          })}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card-surface p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Role Breakdown
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Live account distribution across SmartMeet access tiers
          </p>
          <div className="mt-4 space-y-3">
            {summary &&
              Object.entries(summary.byRole).map(([roleKey, counts]) => (
                <div
                  key={roleKey}
                  className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/50"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {ROLE_LABELS[roleKey] || roleKey}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {counts.active} active of {counts.total} total
                    </p>
                  </div>
                  <Badge tone={counts.total > 0 ? 'brand' : 'slate'}>{counts.total}</Badge>
                </div>
              ))}
          </div>
        </div>

        <div className="card-surface p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Recent Security & Account Events
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Real-time entries from the immutable AuditLog collection
              </p>
            </div>
            <Activity className="h-4 w-4 text-slate-400" />
          </div>

          <div className="mt-4 space-y-2.5">
            {summary?.recentAuditEvents?.length ? (
              summary.recentAuditEvents.map((event) => (
                <div
                  key={event._id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 px-3.5 py-2.5 text-xs dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      {event.action}
                    </p>
                    <p className="truncate text-slate-500 dark:text-slate-400">
                      {event.actorId ? `${event.actorId.name} (${event.actorId.email})` : 'System / Anonymous'}
                    </p>
                  </div>
                  <span className="shrink-0 text-slate-400">
                    {formatDateTime(event.createdAt)}
                  </span>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                No audit events recorded yet.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
