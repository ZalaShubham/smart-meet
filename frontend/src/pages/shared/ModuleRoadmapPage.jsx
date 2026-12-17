import { Layers } from 'lucide-react';
import Badge from '../../components/ui/Badge';

export default function ModuleRoadmapPage({ title, phase, description }) {
  return (
    <div className="mx-auto max-w-2xl py-8">
      <div className="card-surface p-8 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-950 dark:text-brand-300">
          <Layers className="h-6 w-6" />
        </div>
        <Badge tone="brand">Planned for Phase {phase}</Badge>
        <h1 className="mt-3 text-xl font-bold text-slate-900 dark:text-white">{title}</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{description}</p>
        <p className="mt-4 text-xs text-slate-400 dark:text-slate-500">
          Phase 1 (Project setup, MongoDB connection, authentication, and RBAC) is active. Confirm Phase 1 to proceed to Phase 2.
        </p>
      </div>
    </div>
  );
}
