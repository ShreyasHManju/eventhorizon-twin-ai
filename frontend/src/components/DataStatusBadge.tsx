import React from 'react';
import type { DataStatus } from '../types';

export const DataStatusBadge: React.FC<{ status: DataStatus | string; source?: string }> = ({ status, source }) => {
  const styles =
    status === 'LIVE DATA' || status === 'LIVE METADATA'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
      : status === 'HISTORICAL DATA'
      ? 'bg-amber-500/15 text-amber-300 border-amber-400/40'
      : status === 'STALE DATA'
      ? 'bg-orange-500/15 text-orange-300 border-orange-400/40'
      : 'bg-rose-500/15 text-rose-300 border-rose-400/40';

  const dot =
    status === 'LIVE DATA' || status === 'LIVE METADATA'
      ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
      : status === 'HISTORICAL DATA'
      ? 'bg-amber-400'
      : status === 'STALE DATA'
      ? 'bg-orange-400'
      : 'bg-rose-400';

  return (
    <span
      title={source || status}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${styles}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {status}
    </span>
  );
};
