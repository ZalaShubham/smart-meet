import { useEffect, useState } from 'react';
import { ScrollText } from 'lucide-react';
import { auditService } from '../../services/reportService';
import { formatDateTime } from '../../utils/roles';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';

export default function AuditLogsPage() {
  const [logs, setLogs] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    auditService
      .list({ page, limit: 25 })
      .then((res) => {
        setLogs(res.items);
        setMeta(res.meta);
      })
      .finally(() => setLoading(false));
  }, [page]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <ScrollText className="h-6 w-6 text-brand-600" />
          System Audit Logs
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Immutable administrative, security, QR generation, and manual attendance override logs.
        </p>
      </div>

      <div className="card-surface overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
            <tr>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Entity</th>
              <th className="px-4 py-3">Reason / Details</th>
              <th className="px-4 py-3">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  Loading audit logs...
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-3">
                    <Badge tone="brand">{log.action}</Badge>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {log.actorId ? `${log.actorId.name} (${log.actorId.email})` : 'System / Public'}
                  </td>
                  <td className="px-4 py-3 text-xs font-mono">{log.entityType}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{log.reason || '—'}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {formatDateTime(log.createdAt)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {meta.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs dark:border-slate-800">
            <span>
              Page {meta.page} of {meta.totalPages} ({meta.total} entries)
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={page >= meta.totalPages}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
