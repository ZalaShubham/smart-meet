import { useCallback, useEffect, useState } from 'react';
import {
  ScanFace,
  Check,
  X,
  Eye,
  ShieldCheck,
  AlertTriangle,
  Users,
} from 'lucide-react';
import { faceService } from '../../services/faceService';
import { extractApiError } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { formatDateTime } from '../../utils/roles';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import Input from '../../components/ui/Input';
import Skeleton from '../../components/ui/Skeleton';

export default function FaceVerificationDashboardPage() {
  const { addToast } = useToast();

  const [stats, setStats] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reviewFilter, setReviewFilter] = useState('all');
  const [faceResultFilter, setFaceResultFilter] = useState('all');

  const [selectedLog, setSelectedLog] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await faceService.getHistory({
        reviewStatus: reviewFilter,
        faceResult: faceResultFilter,
      });
      setStats(res.stats);
      setItems(res.items || []);
    } catch (err) {
      addToast({ type: 'error', title: 'Load failed', message: extractApiError(err) });
    } finally {
      setLoading(false);
    }
  }, [reviewFilter, faceResultFilter, addToast]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const handleReview = async (decision) => {
    if (!selectedLog) return;
    setSubmitting(true);
    try {
      await faceService.reviewLog(selectedLog.id, { decision, remarks });
      addToast({
        type: 'success',
        title: decision === 'approve' ? 'Verification approved' : 'Verification rejected',
      });
      setSelectedLog(null);
      setRemarks('');
      fetchHistory();
    } catch (err) {
      addToast({ type: 'error', title: 'Review failed', message: extractApiError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const faceTone = {
    VERIFIED: 'emerald',
    NO_MATCH: 'rose',
    NO_FACE_DETECTED: 'amber',
    MULTIPLE_FACES: 'rose',
    LOW_IMAGE_QUALITY: 'amber',
    ENROLLMENT_REQUIRED: 'slate',
    MANUAL_REVIEW: 'brand',
  };

  const reviewTone = {
    auto_approved: 'emerald',
    approved: 'emerald',
    pending_manual_review: 'amber',
    rejected: 'rose',
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <ScanFace className="h-6 w-6 text-brand-600" />
          Admin Face Verification & Manual Review
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Monitor member enrollment coverage, liveness checks, and review uncertain or flagged verifications.
        </p>
      </div>

      {loading && !stats ? (
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : stats ? (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Enrolled Members', value: stats.totalEnrolledMembers, icon: ShieldCheck },
            { label: 'Without Enrollment', value: stats.membersWithoutEnrollment, icon: Users },
            { label: 'Verified', value: stats.successfulVerifications, icon: Check },
            { label: 'Failed Verifications', value: stats.failedVerifications, icon: X },
            { label: 'Pending Review', value: stats.pendingManualReviews, icon: AlertTriangle },
            { label: 'Liveness Failures', value: stats.livenessFailures, icon: AlertTriangle },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.label} className="card-surface p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>{card.label}</span>
                  <Icon className="h-4 w-4 text-slate-400" />
                </div>
                <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                  {card.value}
                </p>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Filters */}
      <div className="card-surface flex flex-wrap gap-3 p-4">
        <select
          value={reviewFilter}
          onChange={(e) => setReviewFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="all">All Review Statuses</option>
          <option value="pending_manual_review">Pending Manual Review</option>
          <option value="auto_approved">Auto Approved</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>

        <select
          value={faceResultFilter}
          onChange={(e) => setFaceResultFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="all">All Face Results</option>
          <option value="VERIFIED">VERIFIED</option>
          <option value="NO_MATCH">NO_MATCH</option>
          <option value="MANUAL_REVIEW">MANUAL_REVIEW</option>
          <option value="ENROLLMENT_REQUIRED">ENROLLMENT_REQUIRED</option>
          <option value="NO_FACE_DETECTED">NO_FACE_DETECTED</option>
          <option value="MULTIPLE_FACES">MULTIPLE_FACES</option>
        </select>
      </div>

      {/* History Table */}
      <div className="card-surface overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
            <tr>
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">Meeting</th>
              <th className="px-4 py-3">Face Result</th>
              <th className="px-4 py-3">Liveness</th>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Review Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  No face verification attempts recorded yet.
                </td>
              </tr>
            ) : (
              items.map((row) => (
                <tr key={row.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-white">
                      {row.memberId?.fullName || 'Member'}
                    </p>
                    <p className="text-xs text-slate-500">{row.memberId?.memberId || '—'}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                    {row.meetingId?.title || 'Standalone Check'}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={faceTone[row.faceResult] || 'slate'}>{row.faceResult}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      tone={
                        row.livenessResult === 'PASSED'
                          ? 'emerald'
                          : row.livenessResult === 'FAILED'
                          ? 'rose'
                          : 'slate'
                      }
                    >
                      {row.livenessResult}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {formatDateTime(row.createdAt)}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={reviewTone[row.reviewStatus] || 'slate'}>{row.reviewStatus}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setSelectedLog(row);
                        setRemarks(row.remarks || '');
                      }}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Review
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Review Modal */}
      <Modal
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={`Review Verification — ${selectedLog?.memberId?.fullName || ''}`}
        description="Inspect verification telemetry and approve or reject attendance."
      >
        {selectedLog && (
          <div className="space-y-4">
            {selectedLog.selfieUrl && (
              <img
                src={selectedLog.selfieUrl}
                alt="Check-in selfie"
                className="max-h-64 w-full rounded-xl bg-slate-950 object-contain"
              />
            )}
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-950">
              <div>
                <span className="text-slate-500">Face</span>
                <p className="font-semibold">{selectedLog.faceResult}</p>
              </div>
              <div>
                <span className="text-slate-500">Liveness</span>
                <p className="font-semibold">{selectedLog.livenessResult}</p>
              </div>
              <div>
                <span className="text-slate-500">Similarity</span>
                <p className="font-mono font-semibold">{selectedLog.similarityScore ?? '—'}</p>
              </div>
            </div>
            <Input
              label="Admin Remarks"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Optional approval note or rejection reason"
            />
            <div className="flex justify-end gap-2">
              <Button variant="danger" loading={submitting} onClick={() => handleReview('reject')}>
                <X className="h-4 w-4" />
                Reject
              </Button>
              <Button loading={submitting} onClick={() => handleReview('approve')}>
                <Check className="h-4 w-4" />
                Approve
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
