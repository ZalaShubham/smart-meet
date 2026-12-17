import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { extractApiError } from '../../services/api';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';

export default function RegisterPage() {
  const { register: registerMember } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);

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
      <h1 className="text-xl font-bold text-slate-900 dark:text-white">Create Member Account</h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        Register to view invitations, verify attendance, and track your attendance history.
      </p>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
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

        <Button type="submit" loading={submitting} className="w-full">
          Create Account
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
        Already registered?{' '}
        <Link to="/login" className="font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400">
          Sign in
        </Link>
      </p>
    </div>
  );
}
