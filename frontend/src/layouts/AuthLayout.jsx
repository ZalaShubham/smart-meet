import { Outlet, useLocation } from 'react-router-dom';
import { Building2, QrCode, ShieldCheck, Sun, Moon } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

export default function AuthLayout() {
  const { theme, toggleTheme } = useTheme();
  const { pathname } = useLocation();
  const isOrgPortal = pathname.startsWith('/organization');

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
      <header className="flex items-center justify-end px-6 py-4">
        <button
          type="button"
          onClick={toggleTheme}
          className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          aria-label="Toggle color mode"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-10 pt-2">
        <div className="w-full max-w-md">
          <div className="mb-6 text-center">
            <div className="inline-flex items-center gap-2.5">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-sm ${
                  isOrgPortal ? 'bg-slate-900 dark:bg-brand-600' : 'bg-emerald-600'
                }`}
              >
                {isOrgPortal ? <Building2 className="h-5 w-5" /> : <QrCode className="h-5 w-5" />}
              </div>
              <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                SmartMeet
              </span>
            </div>
            <p className="mt-1.5 text-sm font-medium text-slate-500 dark:text-slate-400">
              {isOrgPortal ? 'Organization Portal' : 'Member Portal'}
            </p>
          </div>

          <div className="card-surface p-6 sm:p-8">
            <Outlet />
          </div>
          <div className="mt-4 flex items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>Protected by JWT, HttpOnly Refresh Rotation & RBAC</span>
          </div>
        </div>
      </main>
    </div>
  );
}
