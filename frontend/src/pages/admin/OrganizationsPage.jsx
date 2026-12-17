import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Building2, Plus, Search, Pencil, Power, Users } from 'lucide-react';
import { organizationService } from '../../services/organizationService';
import { extractApiError } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useDebounce } from '../../hooks/useDebounce';
import { ROLES } from '../../utils/roles';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import Skeleton from '../../components/ui/Skeleton';
import EmptyState from '../../components/ui/EmptyState';

export default function OrganizationsPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;

  const [orgs, setOrgs] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingOrg, setEditingOrg] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm();

  const fetchOrganizations = useCallback(async () => {
    setLoading(true);
    try {
      const res = await organizationService.list({
        page,
        limit: 20,
        search: debouncedSearch.trim(),
        status: statusFilter,
      });
      setOrgs(res.items);
      setMeta(res.meta);
    } catch (err) {
      addToast({ type: 'error', title: 'Load failed', message: extractApiError(err) });
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, statusFilter, addToast]);

  useEffect(() => {
    fetchOrganizations();
  }, [fetchOrganizations]);

  const openCreateModal = () => {
    setEditingOrg(null);
    reset({ name: '', code: '', type: 'organization', email: '', phone: '', address: '' });
    setModalOpen(true);
  };

  const openEditModal = (org) => {
    setEditingOrg(org);
    reset({
      name: org.name,
      code: org.code,
      type: org.type,
      email: org.email || '',
      phone: org.phone || '',
      address: org.address || '',
    });
    setModalOpen(true);
  };

  const onSubmit = async (values) => {
    setSubmitting(true);
    try {
      if (editingOrg) {
        await organizationService.update(editingOrg.id, values);
        addToast({ type: 'success', title: 'Organization updated', message: values.name });
      } else {
        await organizationService.create(values);
        addToast({ type: 'success', title: 'Organization created', message: values.name });
      }
      setModalOpen(false);
      fetchOrganizations();
    } catch (err) {
      addToast({ type: 'error', title: 'Save failed', message: extractApiError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const toggleOrgStatus = async (org) => {
    try {
      await organizationService.update(org.id, { isActive: !org.isActive });
      addToast({
        type: 'success',
        title: org.isActive ? 'Organization deactivated' : 'Organization activated',
        message: org.name,
      });
      fetchOrganizations();
    } catch (err) {
      addToast({ type: 'error', title: 'Update failed', message: extractApiError(err) });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Organizations</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Manage societies, clubs, institutions, and member groups.
          </p>
        </div>

        {isSuperAdmin && (
          <Button onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            New Organization
          </Button>
        )}
      </div>

      <div className="card-surface flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search by name, code, or email..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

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
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="card-surface p-5">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="mt-3 h-4 w-24" />
              <Skeleton className="mt-4 h-8 w-full" />
            </div>
          ))}
        </div>
      ) : orgs.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No organizations found"
          description="Create an organization first so you can register or import members."
          action={
            isSuperAdmin ? (
              <Button onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                Create Organization
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {orgs.map((org) => (
            <div key={org.id} className="card-surface flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-slate-900 dark:text-white">{org.name}</h3>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {org.code} · {org.type}
                    </p>
                  </div>
                  <Badge tone={org.isActive ? 'emerald' : 'rose'}>
                    {org.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950/60">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Total Members</span>
                    <p className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
                      {org.totalMembers || 0}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Active</span>
                    <p className="mt-0.5 text-base font-bold text-emerald-600 dark:text-emerald-400">
                      {org.activeMembers || 0}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <Link
                  to={`/admin/members?organizationId=${org.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Users className="h-3.5 w-3.5" />
                  View Members
                </Link>
                {isSuperAdmin && (
                  <div className="flex gap-2">
                    <Button variant="secondary" size="sm" onClick={() => openEditModal(org)}>
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button
                      variant={org.isActive ? 'danger' : 'secondary'}
                      size="sm"
                      onClick={() => toggleOrgStatus(org)}
                    >
                      <Power className="h-3.5 w-3.5" />
                      {org.isActive ? 'Deactivate' : 'Activate'}
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {meta.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            Page {meta.page} of {meta.totalPages} ({meta.total} organizations)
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingOrg ? 'Edit Organization' : 'Create Organization'}
        description="Configure organization identity and contact details."
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Input
            label="Organization Name"
            placeholder="Greenwood Residents Society"
            error={errors.name?.message}
            {...register('name', { required: 'Organization name is required', minLength: 2 })}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Unique Code"
              placeholder="GRS-01"
              error={errors.code?.message}
              {...register('code', { required: 'Code is required', minLength: 2 })}
            />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Type
              </label>
              <select
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                {...register('type')}
              >
                <option value="organization">Organization</option>
                <option value="society">Society</option>
                <option value="community">Community</option>
                <option value="club">Club</option>
                <option value="educational">Educational</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Contact Email" type="email" {...register('email')} />
            <Input label="Contact Phone" {...register('phone')} />
          </div>
          <Input label="Address" {...register('address')} />

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              {editingOrg ? 'Save Changes' : 'Create Organization'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
