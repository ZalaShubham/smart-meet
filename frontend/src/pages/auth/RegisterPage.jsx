import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { organizationService } from '../../services/organizationService';
import { extractApiError } from '../../services/api';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';

export default function RegisterPage() {
  const { register: registerMember } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [organizations, setOrganizations] = useState([]);

  useEffect(() => {
    organizationService
      .listPublic()
      .then((items) => setOrganizations(items || []))
      .catch(() => {});
  }, []);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm();

  const passwordValue = watch('password', '');

  const onSubmit = async (values) => {
    setSubmitting(true);
    try {
      const user = await registerMember({
        name: values.name,
        email: values.email,
        mobile: values.mobile,
        password: values.password,
        organizationId: values.organizationId || undefined,
      });
      addToast({
        type: 'success',
        title: 'Account created',
        message: `Welcome to SmartMeet, ${user.name}`,
      });
      navigate('/member/dashboard', { replace: true });
    } catch (error) {
      addToast({
        type: 'error',
        title: 'Registration failed',
        message: extractApiError(error, 'Unable to register account'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <h1 className="text-xl font-bold text-slate-900 dark:text-white">Create your account</h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        Organization admins and coordinators, please use the{' '}
        <Link
          to="/organization/register"
          className="font-medium text-emerald-600 underline underline-offset-2 hover:text-emerald-700 dark:text-emerald-400"
        >
          organization portal
        </Link>
        .
      </p>

      <div className="mt-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/70">
        <Link
          to="/login"
          className="rounded-lg py-2 text-center text-sm font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          Sign in
        </Link>
        <Link
          to="/register"
          className="rounded-lg bg-white py-2 text-center text-sm font-semibold text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white"
        >
          Create account
        </Link>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4">
        <Input
          label="Full Name"
          placeholder="Rahul Sharma"
          error={errors.name?.message}
          {...register('name', {
            required: 'Full name is required',
            minLength: { value: 2, message: 'Minimum 2 characters' },
          })}
        />
        <Input
          label="Email Address"
          type="email"
          placeholder="rahul@organization.org"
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
        <div className="space-y-1.5">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
            Organization
          </label>
          <select
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            {...register('organizationId')}
          >
            <option value="">Select your organization (optional)</option>
            {organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name} ({org.code})
              </option>
            ))}
          </select>
        </div>
        <Input
          label="Password"
          type="password"
          placeholder="Min 8 chars with upper, lower & number"
          error={errors.password?.message}
          {...register('password', {
            required: 'Password is required',
            minLength: { value: 8, message: 'Minimum 8 characters' },
            validate: (v) =>
              (/[A-Z]/.test(v) && /[a-z]/.test(v) && /[0-9]/.test(v)) ||
              'Must include uppercase, lowercase, and a number',
          })}
        />
        <Input
          label="Confirm Password"
          type="password"
          placeholder="Re-enter password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword', {
            required: 'Please confirm your password',
            validate: (v) => v === passwordValue || 'Passwords do not match',
          })}
        />

        <Button
          type="submit"
          loading={submitting}
          className="w-full bg-emerald-600 hover:bg-emerald-700 focus:ring-emerald-500"
        >
          Create account
        </Button>
      </form>
    </div>
  );
}
