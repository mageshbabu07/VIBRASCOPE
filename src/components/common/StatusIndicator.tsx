import type { AnomalyClassification, ValidationStatus } from '../../../shared/types.ts';

export function AnomalyStatusText({ classification }: { classification: AnomalyClassification }) {
  if (classification === 'Normal relative to baseline') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
        <span aria-hidden="true">●</span>
        <span>Normal relative to baseline</span>
      </span>
    );
  }
  if (classification === 'Unusual deviation') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400 whitespace-nowrap">
        <span aria-hidden="true">▲</span>
        <span>Unusual deviation</span>
      </span>
    );
  }
  if (classification === 'Poor-quality measurement') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400 whitespace-nowrap">
        <span aria-hidden="true">✖</span>
        <span>Poor-quality measurement</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
      <span aria-hidden="true">◐</span>
      <span>Insufficient baseline data</span>
    </span>
  );
}

export function ValidationStatusText({ status }: { status: ValidationStatus['status'] }) {
  if (status === 'valid') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
        <span aria-hidden="true">●</span>
        <span>Signal Quality: Good</span>
      </span>
    );
  }
  if (status === 'warning') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400 whitespace-nowrap">
        <span aria-hidden="true">▲</span>
        <span>Signal Quality: Warning</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400 whitespace-nowrap">
      <span aria-hidden="true">✖</span>
      <span>Signal Quality: Rejected</span>
    </span>
  );
}
