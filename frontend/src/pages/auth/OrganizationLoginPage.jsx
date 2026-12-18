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
      <h1 className="text-xl font-bold text-slate-900 dark:text-white">
        Sign in to your workspace
      </h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        Organizations, admins and coordinators only. Members use the{' '}
        <Link
          to="/login"
          className="font-medium text-slate-700 underline underline-offset-2 hover:text-slate-900 dark:text-slate-200"
        >
          member portal
        </Link>
        .
      </p>

      <div className="mt-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/70">
        <Link
          to="/organization/login"
          className="rounded-lg bg-white py-2 text-center text-sm font-semibold text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white"
        >
          Sign in
        </Link>
        <Link
          to="/organization/register"
          className="rounded-lg py-2 text-center text-sm font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          Create account
        </Link>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4">
        <Input
          label="Work email or mobile"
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
            className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400"
          >
            Forgot password?
          </Link>
        </div>

        <Button
          type="submit"
          loading={submitting}
          className="w-full bg-slate-900 hover:bg-slate-800 dark:bg-brand-600 dark:hover:bg-brand-700"
        >
          Sign in
        </Button>
      </form>
    </div>
  );
}
