import type { AuthUser, TranskripSubjectRecord } from '../../types';

export type TranskripTabId = 'cetak' | 'cetak-detail' | 'rekap' | 'input' | 'upload' | 'ijazah' | 'mapping';

export interface TranskripPageProps {
  user: AuthUser;
  activeTab: TranskripTabId;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function fmtId(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return '-';
  return Number(val).toFixed(2).replace('.', ',');
}

export function getSourceIdList(subj: TranskripSubjectRecord): string[] {
  return (subj.source_subject_ids || []).map((item) => (typeof item === 'string' ? item : item._id));
}

