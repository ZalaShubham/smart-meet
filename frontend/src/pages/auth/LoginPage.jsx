import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { authService } from '../../services/authService';
import { extractApiError } from '../../services/api';
import { isAdminRole } from '../../utils/roles';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';

export default function LoginPage() {
  const { login, bootstrapSuperAdmin } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm();

  useEffect(() => {
    let active = true;
    authService
      .getBootstrapStatus()
      .then((res) => {
        if (active) setNeedsBootstrap(Boolean(res?.needsBootstrap));
      })
      .catch(() => {
        // Fallback silently to standard login view
      })
      .finally(() => {
        if (active) setCheckingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const onLoginSubmit = async (values) => {
    setSubmitting(true);
    try {
      const user = await login(values);
      addToast({
        type: 'success',
        title: 'Welcome back',
        message: `Signed in as ${user.name}`,
      });
      navigate(isAdminRole(user.role) ? '/admin/dashboard' : '/member/dashboard', {
        replace: true,
      });
    } catch (error) {
      addToast({
        type: 'error',
        title: 'Sign in failed',
        message: extractApiError(error, 'Invalid credentials'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const onBootstrapSubmit = async (values) => {
    setSubmitting(true);
    try {
      const user = await bootstrapSuperAdmin(values);
      addToast({
        type: 'success',
        title: 'System initialized',
        message: `Super Admin ${user.name} created.`,
      });
      navigate('/admin/dashboard', { replace: true });
    } catch (error) {
      addToast({
        type: 'error',
        title: 'Bootstrap failed',
        message: extractApiError(error, 'Unable to initialize Super Admin'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (checkingStatus) {
    return (
      <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
        Checking workspace setup...
      </div>
    );
  }

  if (needsBootstrap) {
    return (
      <div>
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Initial Workspace Setup</p>
              <p className="mt-0.5">
                No users exist yet. Create the primary Super Admin account to initialize SmartMeet.
              </p>
            </div>
          </div>
        </div>

        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Create Super Admin
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          This one-time setup locks automatically once created.
        </p>

        <form onSubmit={handleSubmit(onBootstrapSubmit)} className="mt-5 space-y-4">
          <Input
            label="Full Name"
            placeholder="System Administrator"
            error={errors.name?.message}
            {...register('name', { required: 'Full name is required', minLength: 2 })}
          />
          <Input
            label="Email Address"
            type="email"
            placeholder="admin@organization.org"
            error={errors.email?.message}
            {...register('email', { required: 'Email is required' })}
          />
          <Input
            label="Mobile Number"
            placeholder="+919876543210"
            error={errors.mobile?.message}
            {...register('mobile', {
              required: 'Mobile number is required',
              pattern: {
                value: /^\+?[0-9]{10,15}$/,
                message: 'Enter 10–15 digits (optional + prefix)',
              },
            })}
          />
          <Input
            label="Strong Password"
            type="password"
            placeholder="Min 8 chars, upper, lower & number"
            error={errors.password?.message}
            {...register('password', {
              required: 'Password is required',
              minLength: { value: 8, message: 'Minimum 8 characters' },
            })}
          />
          <Button type="submit" loading={submitting} className="w-full">
            Initialize Super Admin
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-xl font-bold text-slate-900 dark:text-white">Sign in to your account</h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        Organization admins and coordinators, please use the{' '}
        <Link
          to="/organization/login"
          className="font-medium text-emerald-600 underline underline-offset-2 hover:text-emerald-700 dark:text-emerald-400"
        >
          organization portal
        </Link>
        .
      </p>

      <div className="mt-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/70">
        <Link
          to="/login"
          className="rounded-lg bg-white py-2 text-center text-sm font-semibold text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white"
        >
          Sign in
        </Link>
        <Link
          to="/register"
          className="rounded-lg py-2 text-center text-sm font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          Create account
        </Link>
      </div>

      <form onSubmit={handleSubmit(onLoginSubmit)} className="mt-5 space-y-4">
        <Input
          label="Email or Mobile Number"
          placeholder="you@organization.org or +919876543210"
          autoComplete="username"
          error={errors.identifier?.message}
          {...register('identifier', { required: 'Email or mobile number is required' })}
        />

        <Input
          label="Password"
          type="password"
          placeholder="Enter your password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register('password', { required: 'Password is required' })}
        />

        <div className="flex items-center justify-end">
          <Link
            to="/forgot-password"
            className="text-xs font-medium text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
          >
            Forgot password?
          </Link>
        </div>

        <Button
          type="submit"
          loading={submitting}
          className="w-full bg-emerald-600 hover:bg-emerald-700 focus:ring-emerald-500"
        >
          Sign in
        </Button>
      </form>
    </div>
  );
}
