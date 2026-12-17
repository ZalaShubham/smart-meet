import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { authService } from '../../services/authService';
import { extractApiError } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { addToast } = useToast();
  const [submitting, setSubmitting] = useState(false);

  const initialToken = searchParams.get('token') || '';

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm({
    defaultValues: { token: initialToken },
  });

  const newPasswordValue = watch('newPassword', '');

  const onSubmit = async (values) => {
    setSubmitting(true);
    try {
      await authService.resetPassword({
        token: values.token,
        newPassword: values.newPassword,
      });
      addToast({
        type: 'success',
        title: 'Password updated',
        message: 'You can now sign in with your new password.',
      });
      navigate('/login', { replace: true });
    } catch (error) {
      addToast({
        type: 'error',
        title: 'Reset failed',
        message: extractApiError(error, 'Invalid or expired reset token'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <h1 className="text-xl font-bold text-slate-900 dark:text-white">Set New Password</h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        Enter your reset token and choose a strong new password.
      </p>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
        <Input
          label="Reset Token"
          placeholder="Paste reset token"
          error={errors.token?.message}
          {...register('token', { required: 'Reset token is required' })}
        />
        <Input
          label="New Password"
          type="password"
          placeholder="Min 8 chars with upper, lower & number"
          error={errors.newPassword?.message}
          {...register('newPassword', {
            required: 'New password is required',
            minLength: { value: 8, message: 'Minimum 8 characters' },
          })}
        />
        <Input
          label="Confirm New Password"
          type="password"
          placeholder="Re-enter new password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword', {
            required: 'Confirm password is required',
            validate: (v) => v === newPasswordValue || 'Passwords do not match',
          })}
        />
        <Button type="submit" loading={submitting} className="w-full">
          Reset Password
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
        <Link to="/login" className="font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
