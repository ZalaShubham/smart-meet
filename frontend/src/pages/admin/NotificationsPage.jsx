import { useCallback, useEffect, useState } from 'react';
import { Bell, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { notificationService } from '../../services/notificationService';
import { extractApiError } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { formatDateTime } from '../../utils/roles';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';

export default function NotificationsPage() {
  const { addToast } = useToast();
  const [configStatus, setConfigStatus] = useState({
    whatsappConfigured: false,
    emailConfigured: false,
  });
  const [items, setItems] = useState([]);
  const [channelFilter, setChannelFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cfg, listRes] = await Promise.all([
        notificationService.getConfigStatus(),
        notificationService.list({ channel: channelFilter }),
      ]);
      setConfigStatus(cfg);
      setItems(listRes.items);
    } catch (err) {
      addToast({ type: 'error', title: 'Load failed', message: extractApiError(err) });
    } finally {
      setLoading(false);
    }
  }, [channelFilter, addToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRetry = async (id) => {
    try {
      const updated = await notificationService.retry(id);
      addToast({ type: 'info', title: `Retry status: ${updated.status}` });
      loadData();
    } catch (err) {
      addToast({ type: 'error', title: 'Retry failed', message: extractApiError(err) });
    }
  };

  const statusTone = {
    sent: 'emerald',
    delivered: 'emerald',
    pending: 'amber',
    failed: 'rose',
    skipped_opt_out: 'slate',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Bell className="h-6 w-6 text-brand-600" />
            WhatsApp & Email Notifications
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Delivery logs, retry controls, and Meta WhatsApp Cloud API / SMTP configuration status.
          </p>
        </div>

        <select
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="all">All Channels</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="email">Email</option>
        </select>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="card-surface flex items-center justify-between p-4">
          <div>
            <p className="text-sm font-semibold">Meta WhatsApp Business Cloud API</p>
            <p className="text-xs text-slate-500">
              {configStatus.whatsappConfigured
                ? 'Configured via environment variables'
                : 'Set WHATSAPP_PHONE_NUMBER_ID & WHATSAPP_ACCESS_TOKEN in backend/.env'}
            </p>
          </div>
          {configStatus.whatsappConfigured ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          ) : (
            <AlertCircle className="h-5 w-5 text-amber-500" />
          )}
        </div>

        <div className="card-surface flex items-center justify-between p-4">
          <div>
            <p className="text-sm font-semibold">Nodemailer SMTP Email</p>
            <p className="text-xs text-slate-500">
              {configStatus.emailConfigured
                ? 'Configured via environment variables'
                : 'Set SMTP_HOST, SMTP_USER & SMTP_PASS in backend/.env'}
            </p>
          </div>
          {configStatus.emailConfigured ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          ) : (
            <AlertCircle className="h-5 w-5 text-amber-500" />
          )}
        </div>
      </div>

      <div className="card-surface overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
            <tr>
              <th className="px-4 py-3">Recipient</th>
              <th className="px-4 py-3">Channel / Category</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  Loading notification logs...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  No notifications dispatched yet.
                </td>
              </tr>
            ) : (
              items.map((n) => (
                <tr key={n.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-white">
                      {n.recipientName || n.recipient}
                    </p>
                    <p className="text-xs text-slate-500">{n.recipient}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span className="font-semibold uppercase">{n.channel}</span> · {n.category}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={statusTone[n.status] || 'slate'}>{n.status}</Badge>
                    {n.errorMessage && (
                      <p className="mt-1 max-w-xs truncate text-[11px] text-rose-500">
                        {n.errorMessage}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {formatDateTime(n.createdAt)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {n.status === 'failed' && (
                      <Button size="sm" variant="secondary" onClick={() => handleRetry(n.id)}>
                        <RefreshCw className="h-3.5 w-3.5" />
                        Retry
                      </Button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
