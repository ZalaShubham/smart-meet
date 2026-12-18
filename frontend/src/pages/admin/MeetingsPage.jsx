import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  CalendarDays,
  Plus,
  Copy,
  Send,
  Users,
  Trash2,
  Pencil,
  Search,
  MessageCircle,
  CheckCircle2,
  Eye,
} from 'lucide-react';
import { meetingService } from '../../services/meetingService';
import { organizationService } from '../../services/organizationService';
import { extractApiError } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { useDebounce } from '../../hooks/useDebounce';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import Skeleton from '../../components/ui/Skeleton';
import EmptyState from '../../components/ui/EmptyState';

export default function MeetingsPage() {
  const { addToast } = useToast();

  const [organizations, setOrganizations] = useState([]);
  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState(null);
  const [inviteModalMeeting, setInviteModalMeeting] = useState(null);
  const [inviteMembersList, setInviteMembersList] = useState([]);
  const [inviteChannels, setInviteChannels] = useState(['email']);
  const [inviteTemplate, setInviteTemplate] = useState('');
  const [completedDetail, setCompletedDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const buildWhatsAppGroupShareUrl = (meeting, template) => {
    const dateStr = new Date(meeting.meetingDate).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    const text = String(template || '')
      .replace(/\{\{name\}\}/g, 'Members')
      .replace(/\{\{title\}\}/g, meeting.title || '')
      .replace(/\{\{date\}\}/g, dateStr)
      .replace(/\{\{time\}\}/g, `${meeting.startTime} - ${meeting.endTime}`)
      .replace(/\{\{venue\}\}/g, meeting.venue || '');
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  };

  const buildWhatsAppInviteUrl = (member, meeting, template) => {
    const dateStr = new Date(meeting.meetingDate).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    const text = String(template || '')
      .replace(/\{\{name\}\}/g, member.fullName || 'Member')
      .replace(/\{\{title\}\}/g, meeting.title || '')
      .replace(/\{\{date\}\}/g, dateStr)
      .replace(/\{\{time\}\}/g, `${meeting.startTime} - ${meeting.endTime}`)
      .replace(/\{\{venue\}\}/g, meeting.venue || '');
    let digits = String(member.mobile || '').replace(/[^0-9]/g, '');
    if (digits.length === 10) digits = `91${digits}`;
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  };

  const openSendInvitesModal = async (m) => {
    setInviteModalMeeting(m);
    setInviteTemplate(m.invitationTemplate || '');
    setInviteMembersList([]);
    try {
      const detail = await meetingService.getById(m.id);
      setInviteMembersList(detail.invitations || []);
    } catch {
      setInviteMembersList([]);
    }
  };

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm();

  useEffect(() => {
    organizationService
      .list({ page: 1, limit: 100, status: 'active' })
      .then((res) => setOrganizations(res.items))
      .catch(() => {});
  }, []);

  const fetchMeetings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await meetingService.list({
        status: statusFilter,
        search: debouncedSearch.trim(),
        limit: 50,
      });
      setMeetings(res.items);
    } catch (err) {
      addToast({ type: 'error', title: 'Load failed', message: extractApiError(err) });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, debouncedSearch, addToast]);

  useEffect(() => {
    fetchMeetings();
  }, [fetchMeetings]);

  const openCreate = () => {
    setEditingMeeting(null);
    reset({
      organizationId: organizations[0]?.id || '',
      title: '',
      description: '',
      meetingDate: new Date().toISOString().split('T')[0],
      startTime: '10:00',
      endTime: '11:30',
      venue: '',
      meetingType: 'general',
      gracePeriodMinutes: 15,
      qrValiditySeconds: 120,
      status: 'scheduled',
      requireFaceVerification: false,
      requireLiveness: false,
    });
    setModalOpen(true);
  };

  const openEdit = (m) => {
    setEditingMeeting(m);
    reset({
      organizationId: m.organizationId?._id || m.organizationId,
      title: m.title,
      description: m.description || '',
      meetingDate: new Date(m.meetingDate).toISOString().split('T')[0],
      startTime: m.startTime,
      endTime: m.endTime,
      venue: m.venue,
      meetingType: m.meetingType,
      gracePeriodMinutes: m.gracePeriodMinutes,
      qrValiditySeconds: m.qrValiditySeconds,
      status: m.status,
      requireFaceVerification: Boolean(m.requireFaceVerification),
      requireLiveness: Boolean(m.requireLiveness),
    });
    setModalOpen(true);
  };

  const onSaveMeeting = async (values) => {
    setSubmitting(true);
    try {
      if (editingMeeting) {
        await meetingService.update(editingMeeting.id, values);
        addToast({ type: 'success', title: 'Meeting updated', message: values.title });
      } else {
        await meetingService.create(values);
        addToast({ type: 'success', title: 'Meeting created', message: values.title });
      }
      setModalOpen(false);
      fetchMeetings();
    } catch (err) {
      addToast({ type: 'error', title: 'Save failed', message: extractApiError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDuplicate = async (m) => {
    try {
      await meetingService.duplicate(m.id);
      addToast({ type: 'success', title: 'Meeting duplicated', message: `${m.title} (Copy)` });
      fetchMeetings();
    } catch (err) {
      addToast({ type: 'error', title: 'Duplicate failed', message: extractApiError(err) });
    }
  };

  const handleDelete = async (m) => {
    try {
      await meetingService.remove(m.id);
      addToast({ type: 'info', title: 'Meeting deleted', message: m.title });
      fetchMeetings();
    } catch (err) {
      addToast({ type: 'error', title: 'Delete failed', message: extractApiError(err) });
    }
  };

  const handleCompleteMeeting = async (m) => {
    try {
      const res = await meetingService.complete(m.id);
      addToast({
        type: 'success',
        title: 'Meeting Completed',
        message: `${m.title} closed. QR codes invalidated (${res.totalAbsentCount || 0} absent recorded).`,
      });
      fetchMeetings();
    } catch (err) {
      addToast({ type: 'error', title: 'Could not complete meeting', message: extractApiError(err) });
    }
  };

  const openCompletedDetails = async (m) => {
    setDetailLoading(true);
    setCompletedDetail({ meeting: m });
    try {
      const data = await meetingService.getHistoryDetails(m.id);
      setCompletedDetail(data);
    } catch (err) {
      addToast({ type: 'error', title: 'Load failed', message: extractApiError(err) });
      setCompletedDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleInviteAllOrg = async (m) => {
    try {
      const res = await meetingService.addInvitations(m.id, { inviteAllOrgMembers: true });
      addToast({
        type: 'success',
        title: 'Members invited',
        message: `${res.addedCount} member(s) added to ${m.title}`,
      });
      fetchMeetings();
    } catch (err) {
      addToast({ type: 'error', title: 'Invite failed', message: extractApiError(err) });
    }
  };

  const handleSendInvitations = async () => {
    if (!inviteModalMeeting) return;
    setSubmitting(true);
    try {
      const res = await meetingService.sendInvitations(inviteModalMeeting.id, {
        channels: inviteChannels,
        customTemplate: inviteTemplate,
      });
      addToast({
        type: 'info',
        title: 'Invitations processed',
        message: `${res.sentCount} sent, ${res.failedCount} failed/unconfigured`,
      });
      setInviteModalMeeting(null);
    } catch (err) {
      addToast({ type: 'error', title: 'Send failed', message: extractApiError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const statusTone = {
    draft: 'slate',
    scheduled: 'brand',
    active: 'emerald',
    completed: 'amber',
    cancelled: 'rose',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Meetings & Invitations
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Schedule meetings, invite organization members, and send WhatsApp/Email invitations.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          New Meeting
        </Button>
      </div>

      <div className="card-surface flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search meetings by title or venue..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <option value="all">All Meetings</option>
          <option value="upcoming">Upcoming (Scheduled / Active)</option>
          <option value="draft">Draft</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : meetings.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No meetings found"
          description="Create your first meeting to invite members and enable QR check-in."
        />
      ) : (
        <div className="grid gap-4">
          {meetings.map((m) => (
            <div key={m.id} className="card-surface p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {m.title}
                    </h3>
                    <Badge tone={statusTone[m.status] || 'slate'}>{m.status}</Badge>
                    {m.isAttendanceActive && <Badge tone="emerald">QR Live</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {m.organizationId?.name} · {new Date(m.meetingDate).toLocaleDateString('en-IN')} ·{' '}
                    {m.startTime}–{m.endTime} · Venue: {m.venue} · Invited: {m.invitedCount || 0}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {m.status === 'completed' ? (
                    <Button size="sm" variant="secondary" onClick={() => openCompletedDetails(m)}>
                      <Eye className="h-3.5 w-3.5" />
                      View Details
                    </Button>
                  ) : (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => handleInviteAllOrg(m)}>
                        <Users className="h-3.5 w-3.5" />
                        Invite Org Members
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => openSendInvitesModal(m)}
                      >
                        <Send className="h-3.5 w-3.5" />
                        Send Invites
                      </Button>
                      {m.status !== 'cancelled' && (
                        <Button size="sm" onClick={() => handleCompleteMeeting(m)}>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Complete Meeting
                        </Button>
                      )}
                      <Button size="sm" variant="secondary" onClick={() => openEdit(m)}>
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => handleDuplicate(m)}>
                        <Copy className="h-3.5 w-3.5" />
                        Duplicate
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => handleDelete(m)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Meeting Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingMeeting ? 'Edit Meeting' : 'Schedule Meeting'}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSubmit(onSaveMeeting)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Organization
            </label>
            <select
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              {...register('organizationId', { required: true })}
            >
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name} ({org.code})
                </option>
              ))}
            </select>
          </div>
          <Input
            label="Meeting Title"
            placeholder="Monthly Organization Meeting"
            error={errors.title?.message}
            {...register('title', { required: 'Title is required' })}
          />
          <div className="grid gap-4 sm:grid-cols-3">
            <Input label="Date" type="date" {...register('meetingDate', { required: true })} />
            <Input label="Start Time" type="time" {...register('startTime', { required: true })} />
            <Input label="End Time" type="time" {...register('endTime', { required: true })} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Venue" placeholder="Main Hall" {...register('venue', { required: true })} />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Status
              </label>
              <select
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                {...register('status')}
              >
                <option value="draft">Draft</option>
                <option value="scheduled">Scheduled</option>
                <option value="active">Active</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Grace Period (minutes)"
              type="number"
              {...register('gracePeriodMinutes', { valueAsNumber: true })}
            />
            <Input
              label="QR Validity (seconds)"
              type="number"
              {...register('qrValiditySeconds', { valueAsNumber: true })}
            />
          </div>
          <div className="flex flex-wrap gap-4 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" {...register('requireFaceVerification')} />
              Require 1:1 Face Verification
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" {...register('requireLiveness')} />
              Require Liveness Challenge
            </label>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Save Meeting
            </Button>
          </div>
        </form>
      </Modal>

      {/* Send Invitations Modal */}
      <Modal
        open={Boolean(inviteModalMeeting)}
        onClose={() => setInviteModalMeeting(null)}
        title={`Send Invitations — ${inviteModalMeeting?.title || ''}`}
        description="Customize the message template, send via Email/API, or send directly in WhatsApp."
        maxWidth="max-w-xl"
      >
        <div className="space-y-4">
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={inviteChannels.includes('email')}
                onChange={(e) =>
                  setInviteChannels((prev) =>
                    e.target.checked ? [...prev, 'email'] : prev.filter((c) => c !== 'email')
                  )
                }
              />
              Email (Nodemailer)
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={inviteChannels.includes('whatsapp')}
                onChange={(e) =>
                  setInviteChannels((prev) =>
                    e.target.checked ? [...prev, 'whatsapp'] : prev.filter((c) => c !== 'whatsapp')
                  )
                }
              />
              WhatsApp Business API
            </label>
          </div>
          <textarea
            rows={5}
            value={inviteTemplate}
            onChange={(e) => setInviteTemplate(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          />

          {inviteMembersList.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Direct WhatsApp Send ({inviteMembersList.length} invited members)
              </p>
              <div className="max-h-44 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {inviteMembersList.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-medium text-slate-900 dark:text-white">
                        {inv.memberId?.fullName}
                      </p>
                      <p className="text-slate-500">{inv.memberId?.mobile}</p>
                    </div>
                    {inv.memberId?.mobile && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          const url = buildWhatsAppInviteUrl(
                            inv.memberId,
                            inviteModalMeeting,
                            inviteTemplate
                          );
                          window.open(url, '_blank', 'noopener,noreferrer');
                        }}
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                        Open & Send WhatsApp
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap justify-between gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                const url = buildWhatsAppGroupShareUrl(inviteModalMeeting, inviteTemplate);
                window.open(url, '_blank', 'noopener,noreferrer');
              }}
            >
              <MessageCircle className="h-4 w-4 text-emerald-600" />
              Share to WhatsApp Group
            </Button>

            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setInviteModalMeeting(null)}>
                Close
              </Button>
              <Button onClick={handleSendInvitations} loading={submitting}>
                Send All via Server (API / Email)
              </Button>
            </div>
          </div>
        </div>
      </Modal>
      {/* Completed Meeting Read-Only Details Modal */}
      <Modal
        open={Boolean(completedDetail)}
        onClose={() => setCompletedDetail(null)}
        title={completedDetail?.meeting?.title || 'Meeting Details'}
        description="This meeting is completed and locked for editing."
        maxWidth="max-w-2xl"
      >
        {detailLoading ? (
          <div className="space-y-3 py-4">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : completedDetail ? (
          <div className="space-y-4">
            <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/60">
              <p>
                <strong>Organization:</strong> {completedDetail.meeting.organizationId?.name}
              </p>
              <p>
                <strong>Organizer:</strong>{' '}
                {completedDetail.meeting.organizerId?.name ||
                  completedDetail.meeting.organizerName ||
                  'Admin'}
              </p>
              <p>
                <strong>Date:</strong>{' '}
                {new Date(completedDetail.meeting.meetingDate).toLocaleDateString('en-IN')}
              </p>
              <p>
                <strong>Time:</strong> {completedDetail.meeting.startTime} –{' '}
                {completedDetail.meeting.endTime}
              </p>
              <p className="sm:col-span-2">
                <strong>Venue:</strong> {completedDetail.meeting.venue}
              </p>
              {completedDetail.meeting.description && (
                <p className="sm:col-span-2">
                  <strong>Description:</strong> {completedDetail.meeting.description}
                </p>
              )}
            </div>

            {completedDetail.counts && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 p-3 text-center dark:border-slate-800">
                  <p className="text-[11px] text-slate-500">Invited</p>
                  <p className="mt-1 text-lg font-bold">{completedDetail.counts.totalInvited}</p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3 text-center dark:border-slate-800">
                  <p className="text-[11px] text-slate-500">Attended</p>
                  <p className="mt-1 text-lg font-bold text-emerald-600">
                    {completedDetail.counts.attendedCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3 text-center dark:border-slate-800">
                  <p className="text-[11px] text-slate-500">Late</p>
                  <p className="mt-1 text-lg font-bold text-amber-600">
                    {completedDetail.counts.lateCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3 text-center dark:border-slate-800">
                  <p className="text-[11px] text-slate-500">Absent</p>
                  <p className="mt-1 text-lg font-bold text-rose-600">
                    {completedDetail.counts.absentCount}
                  </p>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
