import { Link } from 'react-router-dom';
import { ShieldOff } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isAdminRole } from '../../utils/roles';

export default function UnauthorizedPage() {
  const { user } = useAuth();
  const homePath = user ? (isAdminRole(user.role) ? '/admin/dashboard' : '/member/dashboard') : '/login';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center dark:bg-slate-950">
      <div className="card-surface max-w-md p-8">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-400">
          <ShieldOff className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Access Restricted</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Your current role does not have permission to view this page.
        </p>
        <Link
          to={homePath}
          className="mt-6 inline-flex items-center justify-center rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
        >
          Return to Dashboard
        </Link>
      </div>
    </div>
  );
}
