import { Link } from 'react-router-dom';
import { ShieldCheck, Mail, Phone, Clock, ArrowRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ROLE_LABELS, formatDateTime } from '../../utils/roles';
import Badge from '../../components/ui/Badge';

export default function MemberDashboardPage() {
  const { user } = useAuth();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Welcome, {user?.name}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Your SmartMeet member portal is active and secured.
          </p>
        </div>

        <Link
          to="/member/profile"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          Profile & Security
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="card-surface p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Account Status
            </span>
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Badge tone={user?.isActive ? 'emerald' : 'rose'}>
              {user?.isActive ? 'Active' : 'Inactive'}
            </Badge>
            <Badge tone="brand">{ROLE_LABELS[user?.role]}</Badge>
          </div>
        </div>

        <div className="card-surface p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Registered Contact
            </span>
            <Mail className="h-4 w-4 text-brand-600" />
          </div>
          <p className="mt-3 truncate text-sm font-semibold text-slate-900 dark:text-white">
            {user?.email}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Phone className="h-3.5 w-3.5" />
            {user?.mobile}
          </p>
        </div>

        <div className="card-surface p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Last Login
            </span>
            <Clock className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
            {formatDateTime(user?.lastLoginAt)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Member since {formatDateTime(user?.createdAt)}
          </p>
        </div>
      </div>

      <div className="card-surface p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Granted Permissions
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Permissions enforced by the backend RBAC middleware for your role
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {(user?.permissions || []).map((perm) => (
            <Badge key={perm} tone="slate">
              {perm}
            </Badge>
          ))}
        </div>
      </div>
    </div>
  );
}
