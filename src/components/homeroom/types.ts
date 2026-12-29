import type { AuthUser, GradeFormat } from '../../types';

export interface HomeroomPageProps {
  mode: 'kehadiran' | 'ekskul' | 'catatan' | 'recap';
  user: AuthUser;
  onNotify: (msg: string, isError?: boolean) => void;
}

export type EkskulSlot = { nama_ekskul: string; nilai: 'A' | 'B' | 'C' | 'D' };

export interface ParsedEraporState {
  fileName: string;
  sheetName: string;
  detectedClass?: string;
  matchedCount: number;
  totalRows: number;
  nationalSubjects: string[];
  scoresByStudent: Record<string, Record<string, number | null>>;
}

export interface LegerSubjectColumn {
  key: string;
  subjectId: string;
  subSubjectId?: string;
  label: string;
  shortTitle: string;
  parentLabel?: string;
  kkm: number;
  formatNilai: GradeFormat;
  isSubMapel: boolean;
}

export interface ComputedLegerRow {
  no: number;
  studentId: string;
  nis: string;
  nisn: string;
  nama: string;
  mulokValues: Record<string, string | number>;
  nasionalValues: Record<string, string | number>;
  rataMulok: number | null;
  rataNasional: number | null;
  jumlah: number;
  rataRata: number | null;
  rank: number;
}

export function makeEmptySlots(): EkskulSlot[] {
  return [
    { nama_ekskul: '', nilai: 'B' },
    { nama_ekskul: '', nilai: 'B' },
    { nama_ekskul: '', nilai: 'B' },
  ];
}
