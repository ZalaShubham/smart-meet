import { useEffect, useState } from 'react';
import { FileSpreadsheet, Download } from 'lucide-react';
import { reportService } from '../../services/reportService';
import { meetingService } from '../../services/meetingService';
import { organizationService } from '../../services/organizationService';
import { useToast } from '../../context/ToastContext';
import { extractApiError } from '../../services/api';
import Button from '../../components/ui/Button';

export default function ReportsPage() {
  const { addToast } = useToast();
  const [meetings, setMeetings] = useState([]);
  const [organizations, setOrganizations] = useState([]);
  const [type, setType] = useState('meeting_attendance');
  const [format, setFormat] = useState('xlsx');
  const [meetingId, setMeetingId] = useState('all');
  const [organizationId, setOrganizationId] = useState('all');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    meetingService.list({ limit: 50 }).then((r) => setMeetings(r.items)).catch(() => {});
    organizationService.list({ limit: 50 }).then((r) => setOrganizations(r.items)).catch(() => {});
  }, []);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await reportService.downloadReport({ type, format, meetingId, organizationId });
      addToast({ type: 'success', title: 'Report downloaded' });
    } catch (err) {
      addToast({ type: 'error', title: 'Export failed', message: extractApiError(err) });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <FileSpreadsheet className="h-6 w-6 text-brand-600" />
          Attendance Reports & Exports
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Generate official Excel (.xlsx), PDF (.pdf), and CSV (.csv) reports.
        </p>
      </div>

      <div className="card-surface p-6 space-y-4">
        <div className="space-y-1.5">
          <label className="block text-sm font-medium">Report Type</label>
          <select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="meeting_attendance">Meeting Attendance Report</option>
            <option value="absent">Absent Members Report</option>
            <option value="repeat_absentees">Repeat Absentee Report</option>
            <option value="organization_summary">Overall Organization Summary</option>
          </select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium">Organization Filter</label>
            <select
              value={organizationId}
              onChange={(e) => setOrganizationId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="all">All Organizations</option>
              {organizations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium">Meeting Filter</label>
            <select
              value={meetingId}
              onChange={(e) => setMeetingId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="all">All Meetings</option>
              {meetings.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-sm font-medium">Export Format</label>
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="xlsx">Excel (.xlsx)</option>
            <option value="pdf">PDF Document (.pdf)</option>
            <option value="csv">CSV (.csv)</option>
          </select>
        </div>

        <Button onClick={handleDownload} loading={downloading} className="w-full">
          <Download className="h-4 w-4" />
          Download Report
        </Button>
      </div>
    </div>
  );
}
