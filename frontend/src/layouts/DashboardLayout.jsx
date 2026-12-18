import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  Users,
  CalendarDays,
  CalendarCheck2,
  MailCheck,
  QrCode,
  Activity,
  UserCheck,
  UserX,
  AlertTriangle,
  History,
  Bell,
  BarChart3,
  FileSpreadsheet,
  ScrollText,
  Settings,
  Award,
  UserCircle,
  ScanFace,
  Shield,
  LogOut,
  Menu,
  X,
  Sun,
  Moon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { isAdminRole, ROLE_LABELS, ROLES } from '../utils/roles';
import Badge from '../components/ui/Badge';

const ADMIN_NAV = [
  { label: 'Dashboard', to: '/admin/dashboard', icon: LayoutDashboard },
  { label: 'Organizations', to: '/admin/organizations', icon: Building2, superOnly: true },
  { label: 'Members', to: '/admin/members', icon: Users },
  { label: 'Meetings', to: '/admin/meetings', icon: CalendarDays },
  { label: 'Meeting History', to: '/admin/meeting-history', icon: CalendarCheck2 },
  { label: 'Invitations', to: '/admin/invitations', icon: MailCheck },
  { label: 'QR Attendance', to: '/admin/qr-attendance', icon: QrCode },
  { label: 'Live Attendance', to: '/admin/live-attendance', icon: Activity },
  { label: 'Face Verification', to: '/admin/face-verification', icon: ScanFace },
  { label: 'Present Members', to: '/admin/present-members', icon: UserCheck },
  { label: 'Absent Members', to: '/admin/absent-members', icon: UserX },
  { label: 'Repeat Absentees', to: '/admin/repeat-absentees', icon: AlertTriangle },
  { label: 'Attendance History', to: '/admin/attendance-history', icon: History },
  { label: 'Notifications', to: '/admin/notifications', icon: Bell },
  { label: 'Analytics', to: '/admin/analytics', icon: BarChart3 },
  { label: 'Reports', to: '/admin/reports', icon: FileSpreadsheet },
  { label: 'Audit Logs', to: '/admin/audit-logs', icon: ScrollText, superOnly: true },
  { label: 'User & Role Access', to: '/admin/users', icon: Shield, superOnly: true },
  { label: 'Settings', to: '/admin/settings', icon: Settings },
];

const MEMBER_NAV = [
  { label: 'Dashboard', to: '/member/dashboard', icon: LayoutDashboard },
  { label: 'Face Enrollment', to: '/member/face-enrollment', icon: ScanFace },
  { label: 'Face Verification', to: '/member/face-verify', icon: Shield },
  { label: 'My Invitations', to: '/member/invitations', icon: MailCheck },
  { label: 'Upcoming Meetings', to: '/member/meetings', icon: CalendarDays },
  { label: 'Attendance History', to: '/member/history', icon: History },
  { label: 'My Attendance Score', to: '/member/score', icon: Award },
  { label: 'Profile', to: '/member/profile', icon: UserCircle },
  { label: 'Settings', to: '/member/settings', icon: Settings },
];

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const adminMode = isAdminRole(user?.role);
  const navItems = (adminMode ? ADMIN_NAV : MEMBER_NAV).filter(
    (item) => !item.superOnly || user?.role === ROLES.SUPER_ADMIN
  );

  const handleLogout = async () => {
    const wasOrgAdmin = user?.role === ROLES.MEETING_ADMIN;
    await logout();
    navigate(wasOrgAdmin ? '/organization/login' : '/login');
  };

  const SidebarContent = () => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white">
            <QrCode className="h-5 w-5" />
          </div>
          <div>
            <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              SmartMeet
            </span>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {ROLE_LABELS[user?.role] || 'Workspace'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded-lg p-1 text-slate-500 lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`
              }
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-4 dark:border-slate-800">
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700 dark:bg-brand-950 dark:text-brand-300">
            {user?.name?.charAt(0)?.toUpperCase() || 'U'}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
              {user?.name}
            </p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user?.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:block">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-50 w-64 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white/80 px-4 py-3 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/80 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Badge tone="emerald">SmartMeet Live</Badge>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              aria-label="Toggle color mode"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
