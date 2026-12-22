export type UserRole = 'admin' | 'kurikulum' | 'guru' | 'wali_kelas' | 'koordinator_ekskul';
export type SemesterType = 'Ganjil' | 'Genap';
export type ReportType = 'STS' | 'ASAS';
export type GradeFormat = 'angka' | 'huruf' | 'level';
export type SubjectGroup = 'A' | 'B' | 'C' | 'Mulok' | '';

export interface AuthUser {
  id: string;
  username: string;
  role: UserRole;
  nama_lengkap: string;
  nip?: string;
  nuptk?: string;
  gelar?: string;
  ttd_path?: string;
  homeroomClassIds: string[];
  hasMulokAssignment?: boolean;
}

export interface UserRecord {
  _id: string;
  username: string;
  role: UserRole;
  nama_lengkap: string;
  nip?: string;
  nuptk?: string;
  gelar?: string;
  ttd_path?: string;
  is_dapodik: boolean;
  is_active: boolean;
}

export interface PeriodRecord {
  _id: string;
  tahun_ajaran: string;
  semester: SemesterType;
  type: ReportType;
  titimangsa?: string;
  is_active: boolean;
}

export interface ClassRecord {
  _id: string;
  nama_kelas: string;
  tingkat: number;
  wali_kelas_id?: {
    _id: string;
    nama_lengkap: string;
    gelar?: string;
    nip?: string;
    ttd_path?: string;
  } | null;
  studentCount?: number;
}

export interface StudentRecord {
  _id: string;
  nisn: string;
  nis: string;
  nama: string;
  jk: 'L' | 'P';
  kelas_id: string | { _id: string; nama_kelas: string; tingkat: number } | null;
  is_active: boolean;
}

export interface SubSubjectRecord {
  _id?: string;
  nama_sub: string;
  kkm: number;
  format_nilai: GradeFormat;
  is_active?: boolean;
  tingkat?: number[];
}

export interface SubjectRecord {
  _id: string;
  nama_mapel: string;
  kode_mapel?: string;
  kelompok: SubjectGroup;
  is_mulok: boolean;
  kkm: number;
  format_nilai: GradeFormat;
  sub_mapel: SubSubjectRecord[];
  urutan: number;
  is_dapodik: boolean;
}

export interface TeacherSubjectRecord {
  _id: string;
  guru_id: { _id: string; nama_lengkap: string; gelar?: string; username: string };
  mapel_id: SubjectRecord;
  kelas_id: { _id: string; nama_kelas: string; tingkat: number };
  is_dapodik?: boolean;
}

export interface GradeRecord {
  _id?: string;
  student_id: string;
  period_id: string;
  subject_id: string;
  sub_subject_id?: string | null;
  nilai_angka?: number | null;
  nilai_huruf?: string;
  predikat?: string;
  capaian_kompetensi?: string;
  terbilang?: string;
}

export interface AttendanceRecord {
  _id?: string;
  student_id: string;
  period_id: string;
  sakit: number;
  izin: number;
  tanpa_keterangan: number;
}

export interface ExtracurricularRecord {
  _id: string;
  student_id: string;
  period_id: string;
  nama_ekskul: string;
  nilai?: string;
  keterangan: string;
}

export interface EkskulGradeDescRecord {
  _id?: string;
  ekskul_id: string;
  nilai: 'A' | 'B' | 'C' | 'D';
  deskripsi: string;
}

export interface HomeroomNoteRecord {
  _id?: string;
  student_id: string;
  period_id: string;
  catatan: string;
}

export interface CapaianRange {
  label: string;
  min: number;
  max: number;
}

export interface SchoolSetting {
  nama_sekolah: string;
  alamat: string;
  npsn: string;
  status_akreditasi?: string;
  kontak: string;
  email_sekolah: string;
  logo_path: string;
  kop_path: string;
  ttd_kepsek_path: string;
  nama_kepsek: string;
  nip_kepsek: string;
  nuptk_kepsek?: string;
  gelar_kepsek: string;
  default_password: string;
  dapodik_ip: string;
  dapodik_port: string;
  dapodik_token: string;
  dapodik_use_simulator: boolean;
  tempat_cetak: string;
  titimangsa: string;
  temp_cleanup_minutes: number;
  ekskul_input_by: 'walikelas' | 'pembina';
  pdf_margin_top?: number;
  pdf_margin_right?: number;
  pdf_margin_bottom?: number;
  pdf_margin_left?: number;
  pdf_col_terbilang_pct?: number;
  pdf_col_capaian_pct?: number;
  capaian_ranges?: CapaianRange[];
  huruf_options?: string[];
  level_options?: string[];
  allow_wali_kelas_input_sts?: boolean;
  allow_wali_kelas_input_mulok?: boolean;
}

export interface EkskulMaster {
  _id: string;
  nama_ekskul: string;
  pembina?: string;
  pembina_id?: { _id: string; nama_lengkap: string; gelar?: string; username: string } | string | null;
  deskripsi_umum?: string;
}

export interface SubSubjectWeightItem {
  sub_subject_id: string;
  bobot: number;
}

export interface SubSubjectWeightDoc {
  _id?: string;
  period_id: string;
  subject_id: string;
  kelas_id: string;
  weights: SubSubjectWeightItem[];
}

export type DapodikModuleId = 'getSekolah' | 'getGtk' | 'getPesertaDidik' | 'getRombonganBelajar';

export interface DapodikSyncStep {
  id: 'clear' | DapodikModuleId | 'save';
  label: string;
  status: 'pending' | 'running' | 'done' | 'error';
  progress?: number;
  detail?: string;
}

export interface DapodikSyncResult {
  mode: string;
  syncType: 'fresh' | 'sync';
  modules?: DapodikModuleId[];
  tahunAjaran?: string;
  semesterAktif?: SemesterType;
  guruDitambah: number;
  guruDiperbarui: number;
  kelasDitambah: number;
  kelasDiperbarui: number;
  muridDitambah: number;
  muridDiperbarui: number;
  mapelDitambah: number;
  pembelajaranDitambah?: number;
  pesan: string;
}

export interface DapodikSyncStatusResponse {
  jobId: string;
  status: 'running' | 'done' | 'error';
  syncType: 'fresh' | 'sync';
  steps: DapodikSyncStep[];
  result?: DapodikSyncResult;
  error?: string;
}

export interface LoginLogEntry {
  id: string;
  username: string;
  nama: string;
  role: UserRole;
  tanggal: string;
  waktu: string;
  pesan: string;
}


