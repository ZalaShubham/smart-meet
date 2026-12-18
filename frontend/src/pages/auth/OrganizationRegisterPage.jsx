import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Building2, ArrowRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { extractApiError } from '../../services/api';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';

export default function OrganizationRegisterPage() {
  const { registerOrganization } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm({
    defaultValues: {
      organizationType: 'organization',
    },
  });

  const passwordValue = watch('password', '');

  const onSubmit = async (values) => {
    setSubmitting(true);
    try {
      const { confirmPassword, ...payload } = values;
      const data = await registerOrganization(payload);
      addToast({
        type: 'success',
        title: 'Organization registered',
        message: `${data.organization?.name || 'Your organization'} is ready.`,
      });
      navigate('/admin/dashboard', { replace: true });
    } catch (error) {
      addToast({
        type: 'error',
        title: 'Registration failed',
        message: extractApiError(error, 'Unable to register organization'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <h1 className="text-xl font-bold text-slate-900 dark:text-white">
        Create your workspace
      </h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        Organizations, admins and coordinators only. Members use the{' '}
        <Link
          to="/register"
          className="font-medium text-slate-700 underline underline-offset-2 hover:text-slate-900 dark:text-slate-200"
        >
          member portal
        </Link>
        .
      </p>

      <div className="mt-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/70">
        <Link
          to="/organization/login"
          className="rounded-lg py-2 text-center text-sm font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          Sign in
        </Link>
        <Link
          to="/organization/register"
          className="rounded-lg bg-white py-2 text-center text-sm font-semibold text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white"
        >
          Create account
        </Link>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-3.5">
        <Input
          label="Organization Name"
          placeholder="Sunrise Housing Society"
          error={errors.organizationName?.message}
          {...register('organizationName', {
            required: 'Organization name is required',
            minLength: { value: 2, message: 'Minimum 2 characters' },
          })}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Organization Type
            </label>
            <select
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              {...register('organizationType')}
            >
              <option value="organization">Organization</option>
              <option value="society">Society</option>
              <option value="club">Club</option>
              <option value="educational_institution">Educational Institution</option>
              <option value="community">Community</option>
              <option value="other">Other</option>
            </select>
          </div>
          <Input
            label="Org Code (optional)"
            placeholder="e.g. SHS-01"
            {...register('organizationCode')}
          />
        </div>

        <Input
          label="Admin Full Name"
          placeholder="Aarav Mehta"
          error={errors.name?.message}
          {...register('name', {
            required: 'Admin name is required',
            minLength: { value: 2, message: 'Minimum 2 characters' },
          })}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Admin Email"
            type="email"
            placeholder="admin@org.com"
            error={errors.email?.message}
            {...register('email', { required: 'Valid email is required' })}
          />
          <Input
            label="Admin Mobile"
            placeholder="9876543210"
            error={errors.mobile?.message}
            {...register('mobile', {
              required: 'Mobile number is required',
              pattern: {
                value: /^\+?[0-9]{10,15}$/,
                message: '10–15 digits required',
              },
            })}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Password"
            type="password"
            placeholder="Min 8 chars, mixed case + number"
            error={errors.password?.message}
            {...register('password', {
              required: 'Password is required',
              minLength: { value: 8, message: 'Minimum 8 characters' },
              validate: (v) =>
                (/[A-Z]/.test(v) && /[a-z]/.test(v) && /[0-9]/.test(v)) ||
                'Upper, lower & number required',
            })}
          />
          <Input
            label="Confirm Password"
            type="password"
            placeholder="Re-enter password"
            error={errors.confirmPassword?.message}
            {...register('confirmPassword', {
              required: 'Please confirm password',
              validate: (v) => v === passwordValue || 'Passwords do not match',
            })}
          />
        </div>

        <Button
          type="submit"
          loading={submitting}
          className="w-full bg-slate-900 hover:bg-slate-800 dark:bg-brand-600 dark:hover:bg-brand-700"
        >
          Create workspace
        </Button>
      </form>
    </div>
  );
}
