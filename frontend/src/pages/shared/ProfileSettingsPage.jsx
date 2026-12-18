import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, KeyRound, Sun, Moon } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { authService } from '../../services/authService';
import { extractApiError, setAccessToken } from '../../services/api';
import { ROLE_LABELS } from '../../utils/roles';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';

export default function ProfileSettingsPage({ mode = 'all' }) {
  const { user, updateUserState, logoutAll } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const showProfile = mode === 'all' || mode === 'profile';
  const showSettings = mode === 'all' || mode === 'settings';

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [revokingAll, setRevokingAll] = useState(false);

  const profileForm = useForm({
    defaultValues: {
      name: user?.name || '',
      mobile: user?.mobile || '',
    },
  });

  const passwordForm = useForm();
  const newPwdValue = passwordForm.watch('newPassword', '');

  const onProfileSave = async (values) => {
    setSavingProfile(true);
    try {
      const updated = await authService.updateMe(values);
      updateUserState(updated);
      addToast({
        type: 'success',
        title: 'Profile updated',
        message: 'Your account details have been saved.',
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Update failed',
        message: extractApiError(err),
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const onPasswordSave = async (values) => {
    setSavingPassword(true);
    try {
      const data = await authService.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      setAccessToken(data.accessToken);
      updateUserState(data.user);
      passwordForm.reset();
      addToast({
        type: 'success',
        title: 'Password changed',
        message: 'All other active sessions have been signed out.',
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Password change failed',
        message: extractApiError(err),
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleLogoutAll = async () => {
    setRevokingAll(true);
    try {
      await logoutAll();
      addToast({
        type: 'info',
        title: 'Sessions revoked',
        message: 'Signed out from all devices.',
      });
      navigate('/login', { replace: true });
    } finally {
      setRevokingAll(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          {mode === 'profile'
            ? 'My Profile'
            : mode === 'settings'
            ? 'Account & Security Settings'
            : 'Profile & Security Settings'}
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {mode === 'profile'
            ? 'View your account identity and update your contact details.'
            : mode === 'settings'
            ? 'Manage appearance preferences, password security, and active sessions.'
            : 'Manage your profile details, password, and active authentication sessions.'}
        </p>
      </div>

      {showProfile && (
      <div className="card-surface p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Account Identity
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{user?.email}</p>
          </div>
          <Badge tone="brand">{ROLE_LABELS[user?.role]}</Badge>
        </div>

        <form onSubmit={profileForm.handleSubmit(onProfileSave)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Full Name"
              error={profileForm.formState.errors.name?.message}
              {...profileForm.register('name', { required: 'Name is required', minLength: 2 })}
            />
            <Input
              label="Mobile Number"
              error={profileForm.formState.errors.mobile?.message}
              {...profileForm.register('mobile', {
                required: 'Mobile number is required',
                pattern: {
                  value: /^\+?[0-9]{10,15}$/,
                  message: '10–15 digits required',
                },
              })}
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={savingProfile}>
              Save Profile
            </Button>
          </div>
        </form>
      </div>
      )}

      {showSettings && (
      <>
      <div className="card-surface p-6 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Appearance Theme
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Switch between Light and Dark mode for your SmartMeet workspace.
          </p>
        </div>
        <Button type="button" variant="secondary" onClick={toggleTheme}>
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          {theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}
        </Button>
      </div>

      <div className="card-surface p-6">
        <div className="mb-4 flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-brand-600" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Change Password
          </h2>
        </div>

        <form onSubmit={passwordForm.handleSubmit(onPasswordSave)} className="space-y-4">
          <Input
            label="Current Password"
            type="password"
            error={passwordForm.formState.errors.currentPassword?.message}
            {...passwordForm.register('currentPassword', {
              required: 'Current password is required',
            })}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="New Password"
              type="password"
              error={passwordForm.formState.errors.newPassword?.message}
              {...passwordForm.register('newPassword', {
                required: 'New password is required',
                minLength: { value: 8, message: 'Minimum 8 characters' },
              })}
            />
            <Input
              label="Confirm New Password"
              type="password"
              error={passwordForm.formState.errors.confirmPassword?.message}
              {...passwordForm.register('confirmPassword', {
                required: 'Confirmation is required',
                validate: (v) => v === newPwdValue || 'Passwords do not match',
              })}
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={savingPassword}>
              Update Password
            </Button>
          </div>
        </form>
      </div>

      <div className="card-surface border-rose-200 p-6 dark:border-rose-900/60">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Revoke All Active Sessions
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Invalidate every refresh token across all browsers and devices immediately.
              </p>
            </div>
          </div>
          <Button variant="danger" loading={revokingAll} onClick={handleLogoutAll}>
            Sign Out Everywhere
          </Button>
        </div>
      </div>
      </>
      )}
    </div>
  );
}
