import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import {
  Users,
  Plus,
  Search,
  Upload,
  Download,
  Pencil,
  UserPlus,
  FileSpreadsheet,
} from 'lucide-react';
import { memberService } from '../../services/memberService';
import { organizationService } from '../../services/organizationService';
import { extractApiError } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { useDebounce } from '../../hooks/useDebounce';
import { formatDateTime } from '../../utils/roles';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import Skeleton from '../../components/ui/Skeleton';
import EmptyState from '../../components/ui/EmptyState';

export default function MembersPage() {
  const { addToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialOrgId = searchParams.get('organizationId') || '';

  const [tab, setTab] = useState('members'); // 'members' | 'guests'
  const [organizations, setOrganizations] = useState([]);
  const [members, setMembers] = useState([]);
  const [guests, setGuests] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [orgFilter, setOrgFilter] = useState(initialOrgId);
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [selectedIds, setSelectedIds] = useState([]);

  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [guestModalOpen, setGuestModalOpen] = useState(false);
  const [importFile, setImportFile] = useState(null);
  const [importOrgId, setImportOrgId] = useState('');
  const [importReport, setImportReport] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const memberForm = useForm();
  const guestForm = useForm();

  useEffect(() => {
    organizationService
      .list({ page: 1, limit: 100, status: 'active' })
      .then((res) => {
        setOrganizations(res.items);
        if (res.items.length > 0) {
          setOrgFilter((prev) => prev || res.items[0].id);
          setImportOrgId((prev) => prev || res.items[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const fetchMembers = useCallback(async () => {
    if (!orgFilter) {
      setMembers([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await memberService.list({
        page,
        limit: 20,
        search: debouncedSearch.trim(),
        organizationId: orgFilter,
        status: statusFilter,
      });
      setMembers(res.items);
      setMeta(res.meta);
      setSelectedIds([]);
    } catch (err) {
      addToast({ type: 'error', title: 'Failed to load members', message: extractApiError(err) });
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, orgFilter, statusFilter, addToast]);

  const fetchGuests = useCallback(async () => {
    setLoading(true);
    try {
      const items = await memberService.listGuests(orgFilter);
      setGuests(items);
    } catch (err) {
      addToast({ type: 'error', title: 'Failed to load guests', message: extractApiError(err) });
    } finally {
      setLoading(false);
    }
  }, [orgFilter, addToast]);

  useEffect(() => {
    if (tab === 'members') fetchMembers();
    else fetchGuests();
  }, [tab, fetchMembers, fetchGuests]);

  const openAddMember = () => {
    setEditingMember(null);
    memberForm.reset({
      memberId: '',
      fullName: '',
      email: '',
      mobile: '',
      organizationId: organizations[0]?.id || '',
      status: 'active',
      notes: '',
    });
    setMemberModalOpen(true);
  };

  const openEditMember = (m) => {
    setEditingMember(m);
    memberForm.reset({
      memberId: m.memberId,
      fullName: m.fullName,
      email: m.email || '',
      mobile: m.mobile,
      organizationId: m.organizationId?._id || m.organizationId,
      status: m.status,
      notes: m.notes || '',
    });
    setMemberModalOpen(true);
  };

  const onSaveMember = async (values) => {
    setSubmitting(true);
    try {
      if (editingMember) {
        await memberService.update(editingMember.id, values);
        addToast({ type: 'success', title: 'Member updated', message: values.fullName });
      } else {
        await memberService.create(values);
        addToast({ type: 'success', title: 'Member added', message: values.fullName });
      }
      setMemberModalOpen(false);
      fetchMembers();
    } catch (err) {
      addToast({ type: 'error', title: 'Save failed', message: extractApiError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const onImportSubmit = async (e) => {
    e.preventDefault();
    if (!importOrgId || !importFile) {
      addToast({
        type: 'error',
        title: 'Missing fields',
        message: 'Select an organization and an .xlsx or .csv file.',
      });
      return;
    }
    setSubmitting(true);
    try {
      const report = await memberService.importFile(importOrgId, importFile);
      setImportReport(report);
      addToast({
        type: 'success',
        title: 'Import complete',
        message: `${report.insertedCount} added, ${report.skippedDuplicateCount} duplicates skipped.`,
      });
      fetchMembers();
    } catch (err) {
      addToast({ type: 'error', title: 'Import failed', message: extractApiError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkStatus = async (status) => {
    if (selectedIds.length === 0) return;
    try {
      const res = await memberService.bulkUpdateStatus({ memberIds: selectedIds, status });
      addToast({
        type: 'success',
        title: 'Bulk update complete',
        message: `${res.modifiedCount} member(s) marked ${status}`,
      });
      fetchMembers();
    } catch (err) {
      addToast({ type: 'error', title: 'Bulk update failed', message: extractApiError(err) });
    }
  };

  const onCreateGuest = async (values) => {
    setSubmitting(true);
    try {
      await memberService.createGuest(values);
      addToast({ type: 'success', title: 'Guest added', message: values.fullName });
      setGuestModalOpen(false);
      guestForm.reset();
      fetchGuests();
    } catch (err) {
      addToast({ type: 'error', title: 'Failed to add guest', message: extractApiError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const toggleSelectAll = (checked) => {
    setSelectedIds(checked ? members.map((m) => m.id) : []);
  };

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Member & Guest Directory
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Paginated directory supporting thousands of members, duplicate detection, and Excel/CSV import-export.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {tab === 'members' ? (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  setImportReport(null);
                  setImportFile(null);
                  setImportModalOpen(true);
                }}
              >
                <Upload className="h-4 w-4" />
                Import Excel/CSV
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  memberService.downloadExport(
                    { search: debouncedSearch, organizationId: orgFilter, status: statusFilter },
                    'xlsx'
                  )
                }
              >
                <Download className="h-4 w-4" />
                Export Excel
              </Button>
              <Button onClick={openAddMember}>
                <Plus className="h-4 w-4" />
                Add Member
              </Button>
            </>
          ) : (
            <Button
              onClick={() => {
                guestForm.reset({ organizationId: organizations[0]?.id || '' });
                setGuestModalOpen(true);
              }}
            >
              <UserPlus className="h-4 w-4" />
              Add Temporary Guest
            </Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setTab('members')}
          className={`border-b-2 px-4 py-2 text-sm font-medium transition ${
            tab === 'members'
              ? 'border-brand-600 text-brand-600 dark:text-brand-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
          }`}
        >
          Registered Members ({meta.total})
        </button>
        <button
          type="button"
          onClick={() => setTab('guests')}
          className={`border-b-2 px-4 py-2 text-sm font-medium transition ${
            tab === 'guests'
              ? 'border-brand-600 text-brand-600 dark:text-brand-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
          }`}
        >
          Temporary Guests
        </button>
      </div>

      {/* Filters */}
      <div className="card-surface flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        {tab === 'members' && (
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search by Member ID, name, email, or mobile..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        )}

        <select
          value={orgFilter}
          onChange={(e) => {
            const nextOrg = e.target.value;
            setPage(1);
            setOrgFilter(nextOrg);
            setSearchParams(nextOrg ? { organizationId: nextOrg } : {});
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          {organizations.length === 0 && <option value="">No Organizations</option>}
          {organizations.map((org) => (
            <option key={org.id} value={org.id}>
              {org.name} ({org.code})
            </option>
          ))}
        </select>

        {tab === 'members' && (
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
            <option value="suspended">Suspended</option>
          </select>
        )}
      </div>

      {/* Bulk action bar */}
      {tab === 'members' && selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm dark:border-brand-900 dark:bg-brand-950/50">
          <span className="font-medium text-brand-900 dark:text-brand-200">
            {selectedIds.length} member(s) selected
          </span>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => handleBulkStatus('active')}>
              Mark Active
            </Button>
            <Button size="sm" variant="danger" onClick={() => handleBulkStatus('inactive')}>
              Deactivate Selected
            </Button>
          </div>
        </div>
      )}

      {/* Table */}
      {tab === 'members' ? (
        <div className="card-surface overflow-hidden">
          {loading ? (
            <div className="space-y-3 p-6">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : members.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Users}
                title="No members found"
                description="Add members manually or import an Excel/CSV spreadsheet."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <tr>
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.length === members.length && members.length > 0}
                        onChange={(e) => toggleSelectAll(e.target.checked)}
                        aria-label="Select all members"
                      />
                    </th>
                    <th className="px-4 py-3 font-semibold">Member ID</th>
                    <th className="px-4 py-3 font-semibold">Full Name</th>
                    <th className="px-4 py-3 font-semibold">Mobile</th>
                    <th className="px-4 py-3 font-semibold">Organization</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {members.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(m.id)}
                          onChange={() => toggleSelectOne(m.id)}
                          aria-label={`Select ${m.fullName}`}
                        />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {m.memberId}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-white">{m.fullName}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {m.email || 'No email'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{m.mobile}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {m.organizationId?.name || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          tone={
                            m.status === 'active'
                              ? 'emerald'
                              : m.status === 'suspended'
                              ? 'amber'
                              : 'rose'
                          }
                        >
                          {m.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="secondary" size="sm" onClick={() => openEditMember(m)}>
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {meta.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total} members)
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
      ) : (
        <div className="card-surface overflow-hidden">
          {loading ? (
            <div className="p-6">
              <Skeleton className="h-24 w-full" />
            </div>
          ) : guests.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={UserPlus}
                title="No temporary guests"
                description="Temporary guest attendees are tracked separately from invited organization members."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Guest Name</th>
                    <th className="px-4 py-3 font-semibold">Mobile</th>
                    <th className="px-4 py-3 font-semibold">Organization</th>
                    <th className="px-4 py-3 font-semibold">Purpose</th>
                    <th className="px-4 py-3 font-semibold">Added</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {guests.map((g) => (
                    <tr key={g.id}>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                        {g.fullName}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{g.mobile}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {g.organizationId?.name || '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                        {g.purpose || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                        {formatDateTime(g.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Member Modal */}
      <Modal
        open={memberModalOpen}
        onClose={() => setMemberModalOpen(false)}
        title={editingMember ? 'Edit Member' : 'Add Member'}
        description="Duplicate Member IDs and mobile numbers are prevented per organization."
      >
        <form onSubmit={memberForm.handleSubmit(onSaveMember)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Organization
            </label>
            <select
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              {...memberForm.register('organizationId', { required: 'Organization is required' })}
            >
              <option value="">Select organization</option>
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name} ({org.code})
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Unique Member ID"
              placeholder="MEM001"
              error={memberForm.formState.errors.memberId?.message}
              {...memberForm.register('memberId', { required: 'Member ID is required' })}
            />
            <Input
              label="Full Name"
              placeholder="Rahul Sharma"
              error={memberForm.formState.errors.fullName?.message}
              {...memberForm.register('fullName', { required: 'Full name is required' })}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Mobile Number"
              placeholder="+919876543210"
              error={memberForm.formState.errors.mobile?.message}
              {...memberForm.register('mobile', { required: 'Mobile is required' })}
            />
            <Input label="Email (optional)" type="email" {...memberForm.register('email')} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Membership Status
              </label>
              <select
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                {...memberForm.register('status')}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
            <Input label="Notes" placeholder="Optional notes" {...memberForm.register('notes')} />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setMemberModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              {editingMember ? 'Save Member' : 'Add Member'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Excel/CSV Import Modal */}
      <Modal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        title="Import Members (Excel / CSV)"
        description="Upload .xlsx or .csv with Member ID, Full Name, and Mobile columns. Duplicates are automatically skipped."
      >
        <form onSubmit={onImportSubmit} className="space-y-4">
          <div className="flex justify-end">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => memberService.downloadTemplate()}
            >
              <FileSpreadsheet className="h-4 w-4" />
              Download Sample Template
            </Button>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Target Organization
            </label>
            <select
              value={importOrgId}
              onChange={(e) => setImportOrgId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name} ({org.code})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Spreadsheet File (.xlsx or .csv)
            </label>
            <input
              type="file"
              accept=".xlsx,.csv"
              onChange={(e) => setImportFile(e.target.files?.[0] || null)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          {importReport && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950">
              <p className="font-semibold text-slate-900 dark:text-white">Import Summary</p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <div>
                  <span className="text-slate-500">Imported:</span>{' '}
                  <strong className="text-emerald-600">{importReport.insertedCount}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Duplicates:</span>{' '}
                  <strong className="text-amber-600">{importReport.skippedDuplicateCount}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Errors:</span>{' '}
                  <strong className="text-rose-600">{importReport.validationErrorCount}</strong>
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setImportModalOpen(false)}>
              Close
            </Button>
            <Button type="submit" loading={submitting}>
              Run Import
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Temporary Guest Modal */}
      <Modal
        open={guestModalOpen}
        onClose={() => setGuestModalOpen(false)}
        title="Add Temporary Guest Attendee"
        description="Guests are stored separately from official organization members."
      >
        <form onSubmit={guestForm.handleSubmit(onCreateGuest)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Organization
            </label>
            <select
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              {...guestForm.register('organizationId', { required: 'Organization is required' })}
            >
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name} ({org.code})
                </option>
              ))}
            </select>
          </div>
          <Input
            label="Guest Full Name"
            {...guestForm.register('fullName', { required: 'Guest name is required' })}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Mobile Number"
              {...guestForm.register('mobile', { required: 'Mobile is required' })}
            />
            <Input label="Email (optional)" type="email" {...guestForm.register('email')} />
          </div>
          <Input label="Purpose / Host" {...guestForm.register('purpose')} />

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setGuestModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Add Guest
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
