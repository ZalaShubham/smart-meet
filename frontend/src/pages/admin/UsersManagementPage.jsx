import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Plus, Search, UserCog, Power, Shield } from 'lucide-react';
import { userService } from '../../services/userService';
import { extractApiError } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useDebounce } from '../../hooks/useDebounce';
import { ROLE_LABELS, ROLES, formatDateTime } from '../../utils/roles';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import ConfirmModal from '../../components/ui/ConfirmModal';
import Skeleton from '../../components/ui/Skeleton';
import EmptyState from '../../components/ui/EmptyState';

export default function UsersManagementPage() {
  const { user: currentUser } = useAuth();
  const { addToast } = useToast();

  const [users, setUsers] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [roleTarget, setRoleTarget] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [newRoleValue, setNewRoleValue] = useState(ROLES.MEETING_ADMIN);
  const [actionReason, setActionReason] = useState('');

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    defaultValues: { role: ROLES.MEETING_ADMIN },
  });

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await userService.listUsers({
        page,
        limit: 15,
        search: debouncedSearch.trim(),
        role: roleFilter,
        status: statusFilter,
      });
      setUsers(res.items);
      setMeta(res.meta);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Failed to load users',
        message: extractApiError(err),
      });
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, roleFilter, statusFilter, addToast]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleCreateUser = async (values) => {
    setSubmitting(true);
    try {
      await userService.createUser(values);
      addToast({
        type: 'success',
        title: 'Account created',
        message: `${values.name} added as ${ROLE_LABELS[values.role]}`,
      });
      reset({ role: ROLES.MEETING_ADMIN });
      setCreateOpen(false);
      fetchUsers();
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Could not create user',
        message: extractApiError(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleUpdate = async () => {
    if (!roleTarget) return;
    setSubmitting(true);
    try {
      await userService.updateUserRole(roleTarget.id, {
        role: newRoleValue,
        reason: actionReason.trim(),
      });
      addToast({
        type: 'success',
        title: 'Role updated',
        message: `${roleTarget.name} is now ${ROLE_LABELS[newRoleValue]}`,
      });
      setRoleTarget(null);
      setActionReason('');
      fetchUsers();
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Role update failed',
        message: extractApiError(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusToggle = async () => {
    if (!statusTarget) return;
    setSubmitting(true);
    const nextActive = !statusTarget.isActive;
    try {
      await userService.updateUserStatus(statusTarget.id, {
        isActive: nextActive,
        reason: actionReason.trim(),
      });
      addToast({
        type: 'success',
        title: nextActive ? 'Account activated' : 'Account deactivated',
        message: `${statusTarget.name} has been ${nextActive ? 'activated' : 'deactivated'}.`,
      });
      setStatusTarget(null);
      setActionReason('');
      fetchUsers();
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Status update failed',
        message: extractApiError(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            User & Role Access Management
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Manage Super Admins, Meeting Admins, and Member accounts with audit tracking.
          </p>
        </div>

        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Add User / Admin
        </Button>
      </div>

      {/* Filters */}
      <div className="card-surface flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search by name, email, or mobile..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        <select
          value={roleFilter}
          onChange={(e) => {
            setPage(1);
            setRoleFilter(e.target.value);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <option value="all">All Roles</option>
          <option value={ROLES.SUPER_ADMIN}>Super Admin</option>
          <option value={ROLES.MEETING_ADMIN}>Meeting Admin</option>
          <option value={ROLES.MEMBER}>Member</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Deactivated</option>
        </select>
      </div>

      {/* Table */}
      <div className="card-surface overflow-hidden">
        {loading ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : users.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Shield}
              title="No matching accounts"
              description="Adjust your search or filter criteria, or create a new user account."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">User</th>
                  <th className="px-4 py-3 font-semibold">Mobile</th>
                  <th className="px-4 py-3 font-semibold">Role</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Last Login</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {users.map((item) => {
                  const isSelf = item.id === currentUser?.id;
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-white">
                          {item.name}{' '}
                          {isSelf && (
                            <span className="text-xs text-brand-600 dark:text-brand-400">(You)</span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{item.email}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {item.mobile}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          tone={
                            item.role === ROLES.SUPER_ADMIN
                              ? 'brand'
                              : item.role === ROLES.MEETING_ADMIN
                              ? 'amber'
                              : 'slate'
                          }
                        >
                          {ROLE_LABELS[item.role]}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={item.isActive ? 'emerald' : 'rose'}>
                          {item.isActive ? 'Active' : 'Deactivated'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                        {formatDateTime(item.lastLoginAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setRoleTarget(item);
                              setNewRoleValue(item.role);
                              setActionReason('');
                            }}
                          >
                            <UserCog className="h-3.5 w-3.5" />
                            Role
                          </Button>
                          <Button
                            variant={item.isActive ? 'danger' : 'secondary'}
                            size="sm"
                            disabled={isSelf && item.isActive}
                            onClick={() => {
                              setStatusTarget(item);
                              setActionReason('');
                            }}
                          >
                            <Power className="h-3.5 w-3.5" />
                            {item.isActive ? 'Deactivate' : 'Activate'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {meta.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
            <span>
              Page {meta.page} of {meta.totalPages} ({meta.total} accounts)
            </span>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={meta.page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={meta.page >= meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Create User Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Account"
        description="Provision a Super Admin, Meeting Admin, or Member account."
      >
        <form onSubmit={handleSubmit(handleCreateUser)} className="space-y-4">
          <Input
            label="Full Name"
            placeholder="Priya Nair"
            error={errors.name?.message}
            {...register('name', { required: 'Name is required', minLength: 2 })}
          />
          <Input
            label="Email Address"
            type="email"
            placeholder="priya@organization.org"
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
                message: '10–15 digits required',
              },
            })}
          />
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Role
            </label>
            <select
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              {...register('role')}
            >
              <option value={ROLES.MEETING_ADMIN}>Meeting Admin</option>
              <option value={ROLES.MEMBER}>Member</option>
              <option value={ROLES.SUPER_ADMIN}>Super Admin</option>
            </select>
          </div>
          <Input
            label="Initial Password"
            type="password"
            placeholder="Min 8 chars, upper, lower & number"
            error={errors.password?.message}
            {...register('password', {
              required: 'Password is required',
              minLength: { value: 8, message: 'Minimum 8 characters' },
            })}
          />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Create User
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Role Modal */}
      <ConfirmModal
        open={Boolean(roleTarget)}
        onClose={() => setRoleTarget(null)}
        onConfirm={handleRoleUpdate}
        title={`Change Role for ${roleTarget?.name || ''}`}
        description="Role changes take effect immediately and are recorded in the audit log."
        confirmLabel="Update Role"
        variant="primary"
        loading={submitting}
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Assigned Role
            </label>
            <select
              value={newRoleValue}
              onChange={(e) => setNewRoleValue(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value={ROLES.SUPER_ADMIN}>Super Admin</option>
              <option value={ROLES.MEETING_ADMIN}>Meeting Admin</option>
              <option value={ROLES.MEMBER}>Member</option>
            </select>
          </div>
          <Input
            label="Audit Reason (optional)"
            value={actionReason}
            onChange={(e) => setActionReason(e.target.value)}
            placeholder="e.g., Appointed committee coordinator"
          />
        </div>
      </ConfirmModal>

      {/* Activate / Deactivate Confirm Modal */}
      <ConfirmModal
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        onConfirm={handleStatusToggle}
        title={`${statusTarget?.isActive ? 'Deactivate' : 'Activate'} ${statusTarget?.name || ''}?`}
        description={
          statusTarget?.isActive
            ? 'Deactivating revokes all active refresh sessions immediately and prevents sign-in. Historical attendance remains preserved.'
            : 'Activating restores sign-in access for this account.'
        }
        confirmLabel={statusTarget?.isActive ? 'Deactivate Account' : 'Activate Account'}
        variant={statusTarget?.isActive ? 'danger' : 'primary'}
        loading={submitting}
      >
        <Input
          label="Audit Reason (optional)"
          value={actionReason}
          onChange={(e) => setActionReason(e.target.value)}
          placeholder="Provide reason for status change"
        />
      </ConfirmModal>
    </div>
  );
}
