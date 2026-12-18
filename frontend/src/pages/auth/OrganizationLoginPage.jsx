import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Building2, ArrowRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { extractApiError } from '../../services/api';
import { isAdminRole } from '../../utils/roles';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';

export default function OrganizationLoginPage() {
  const { login, logout } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm();

  const onSubmit = async (values) => {
    setSubmitting(true);
    try {
      const user = await login(values);
      if (!isAdminRole(user.role)) {
        await logout();
        addToast({
          type: 'error',
          title: 'Member account detected',
          message: 'This portal is for Organization Admins. Please use the Member Login page.',
        });
        return;
      }
      addToast({
        type: 'success',
        title: 'Organization Portal',
        message: `Signed in as ${user.name}`,
      });
      navigate('/admin/dashboard', { replace: true });
    } catch (error) {
      addToast({
        type: 'error',
        title: 'Sign in failed',
        message: extractApiError(error, 'Invalid organization credentials'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
        <Building2 className="h-3.5 w-3.5" />
        Organization Admin Portal
      </div>

      <h1 className="text-xl font-bold text-slate-900 dark:text-white">
        Organization Sign In
      </h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        Sign in to manage your organization&apos;s meetings, members, QR attendance, and reports.
      </p>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
        <Input
          label="Admin Email or Mobile Number"
          placeholder="admin@yourorganization.org"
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
            className="text-xs font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
          >
            Forgot password?
          </Link>
        </div>

        <Button type="submit" loading={submitting} className="w-full">
          Sign In to Organization
        </Button>
      </form>

      <div className="mt-6 space-y-2 border-t border-slate-100 pt-4 text-center text-sm dark:border-slate-800">
        <p className="text-slate-600 dark:text-slate-400">
          New organization?{' '}
          <Link
            to="/organization/register"
            className="font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
          >
            Register Organization
          </Link>
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Are you a member?{' '}
          <Link
            to="/login"
            className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-brand-600 dark:text-slate-300"
          >
            Go to Member Login <ArrowRight className="h-3 w-3" />
          </Link>
        </p>
      </div>
    </div>
  );
}
