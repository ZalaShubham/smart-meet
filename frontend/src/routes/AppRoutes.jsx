import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROLES, isAdminRole } from '../utils/roles';

import AuthLayout from '../layouts/AuthLayout';
import DashboardLayout from '../layouts/DashboardLayout';
import ProtectedRoute from './ProtectedRoute';

import LoginPage from '../pages/auth/LoginPage';
import RegisterPage from '../pages/auth/RegisterPage';
import OrganizationLoginPage from '../pages/auth/OrganizationLoginPage';
import OrganizationRegisterPage from '../pages/auth/OrganizationRegisterPage';
import ForgotPasswordPage from '../pages/auth/ForgotPasswordPage';
import ResetPasswordPage from '../pages/auth/ResetPasswordPage';
import UnauthorizedPage from '../pages/auth/UnauthorizedPage';

import MobileCheckInPage from '../pages/checkin/MobileCheckInPage';

import AdminDashboardPage from '../pages/dashboard/AdminDashboardPage';
import MemberDashboardPage from '../pages/dashboard/MemberDashboardPage';
import UsersManagementPage from '../pages/admin/UsersManagementPage';
import OrganizationsPage from '../pages/admin/OrganizationsPage';
import MembersPage from '../pages/admin/MembersPage';
import MeetingsPage from '../pages/admin/MeetingsPage';
import MeetingHistoryPage from '../pages/admin/MeetingHistoryPage';
import InvitationsPage from '../pages/admin/InvitationsPage';
import QRAttendancePage from '../pages/admin/QRAttendancePage';
import LiveAttendancePage from '../pages/admin/LiveAttendancePage';
import FaceVerificationDashboardPage from '../pages/admin/FaceVerificationDashboardPage';
import PresentMembersPage from '../pages/admin/PresentMembersPage';
import AbsentMembersPage from '../pages/admin/AbsentMembersPage';
import AttendanceHistoryPage from '../pages/admin/AttendanceHistoryPage';
import RepeatAbsenteesPage from '../pages/admin/RepeatAbsenteesPage';
import NotificationsPage from '../pages/admin/NotificationsPage';
import AnalyticsPage from '../pages/admin/AnalyticsPage';
import ReportsPage from '../pages/admin/ReportsPage';
import AuditLogsPage from '../pages/admin/AuditLogsPage';

import MemberMeetingsPage from '../pages/member/MemberMeetingsPage';
import MemberHistoryPage from '../pages/member/MemberHistoryPage';
import MemberScorePage from '../pages/member/MemberScorePage';
import FaceEnrollmentPage from '../pages/member/FaceEnrollmentPage';
import FaceVerificationPage from '../pages/member/FaceVerificationPage';
import ProfileSettingsPage from '../pages/shared/ProfileSettingsPage';

function HomeRedirect() {
  const { user, initializing } = useAuth();
  if (initializing) return null;
  if (!user) return <Navigate to="/login" replace />;
  return (
    <Navigate
      to={isAdminRole(user.role) ? '/admin/dashboard' : '/member/dashboard'}
      replace
    />
  );
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />

      {/* Public Mobile QR + Selfie Check-In */}
      <Route path="/check-in" element={<MobileCheckInPage />} />

      {/* Public Auth Routes */}
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/organization/login" element={<OrganizationLoginPage />} />
        <Route path="/organization/register" element={<OrganizationRegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
      </Route>

      <Route path="/unauthorized" element={<UnauthorizedPage />} />

      {/* Admin Routes (Super Admin + Meeting Admin) */}
      <Route element={<ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.MEETING_ADMIN]} />}>
        <Route path="/admin" element={<DashboardLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<AdminDashboardPage />} />
          <Route path="members" element={<MembersPage />} />
          <Route path="meetings" element={<MeetingsPage />} />
          <Route path="meeting-history" element={<MeetingHistoryPage />} />
          <Route path="invitations" element={<InvitationsPage />} />
          <Route path="qr-attendance" element={<QRAttendancePage />} />
          <Route path="live-attendance" element={<LiveAttendancePage />} />
          <Route path="face-verification" element={<FaceVerificationDashboardPage />} />
          <Route path="present-members" element={<PresentMembersPage />} />
          <Route path="absent-members" element={<AbsentMembersPage />} />
          <Route path="repeat-absentees" element={<RepeatAbsenteesPage />} />
          <Route path="attendance-history" element={<AttendanceHistoryPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="analytics" element={<AnalyticsPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="settings" element={<ProfileSettingsPage />} />

          {/* Super Admin Only */}
          <Route element={<ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]} />}>
            <Route path="organizations" element={<OrganizationsPage />} />
            <Route path="audit-logs" element={<AuditLogsPage />} />
            <Route path="users" element={<UsersManagementPage />} />
          </Route>
        </Route>
      </Route>

      {/* Member Routes */}
      <Route element={<ProtectedRoute allowedRoles={[ROLES.MEMBER]} />}>
        <Route path="/member" element={<DashboardLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<MemberDashboardPage />} />
          <Route path="face-enrollment" element={<FaceEnrollmentPage />} />
          <Route path="face-verify" element={<FaceVerificationPage />} />
          <Route path="invitations" element={<MemberMeetingsPage mode="invitations" />} />
          <Route path="meetings" element={<MemberMeetingsPage mode="upcoming" />} />
          <Route path="history" element={<MemberHistoryPage />} />
          <Route path="score" element={<MemberScorePage />} />
          <Route path="profile" element={<ProfileSettingsPage mode="profile" />} />
          <Route path="settings" element={<ProfileSettingsPage mode="settings" />} />
        </Route>
      </Route>

      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
