export type UserRole =
  | 'admin'
  | 'kurikulum'
  | 'guru'
  | 'wali_kelas'
  | 'koordinator_ekskul'
  | 'pembina_ekskul';
export type SemesterType = 'Ganjil' | 'Genap';
export type ReportType = 'STS' | 'ASAS';
export type GradeFormat = 'angka' | 'huruf' | 'level';
export type SubjectGroup = 'A' | 'B' | 'C' | 'Mulok' | '';

export interface AuthUser {
  id: string;
  username: string;
  role: UserRole;
  additionalRoles?: UserRole[];
  nama_lengkap: string;
  nip?: string;
  nuptk?: string;
  gelar?: string;
  ttd_path?: string;
  homeroomClassIds: string[];
  supervisedEkskulIds?: string[];
  supervisedEkskulNames?: string[];
  hasMulokAssignment?: boolean;
}

export interface UserRecord {
  _id: string;
  username: string;
  role: UserRole;
  additional_roles?: UserRole[];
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
  tempat_lahir?: string;
  tanggal_lahir?: string;
  nomor_ijazah?: string;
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
  pdf_show_submapel?: boolean;
  pdf_show_submapel_sts?: boolean;
  pdf_show_submapel_mulok?: boolean;
  pdf_paper_size?: 'A4' | 'F4' | 'Letter' | 'Legal';
  pdf_kepsek_ttd_position?: 'dibawah' | 'sejajar';
  capaian_ranges?: CapaianRange[];
  huruf_options?: string[];
  level_options?: string[];
  allow_wali_kelas_input_sts?: boolean;
  allow_wali_kelas_input_mulok?: boolean;
  transkrip_nomor_surat?: string;
  transkrip_tanggal_kelulusan?: string;
  transkrip_tempat_cetak?: string;
  transkrip_tanggal_cetak?: string;
  transkrip_margin_top?: number;
  transkrip_margin_right?: number;
  transkrip_margin_bottom?: number;
  transkrip_margin_left?: number;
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

export interface TranskripSubjectRecord {
  _id: string;
  nama_mapel: string;
  kategori: 'nasional' | 'mulok';
  source_subject_ids: Array<string | { _id: string; nama_mapel: string; is_mulok: boolean }>;
  aliases: string[];
  tingkat?: number[];
  urutan: number;
  is_active: boolean;
}

export interface TranskripSemesterMeta {
  key: string;
  tahun_ajaran: string;
  semester: SemesterType;
  tingkat: number;
  label: string;
}

export interface TranskripRecapStudent {
  _id: string;
  nisn: string;
  nis: string;
  nama: string;
  jk: 'L' | 'P';
  kelas_id: string;
  kelasNama: string;
  tempat_lahir: string;
  tanggal_lahir: string;
  nomor_ijazah: string;
  semesterValues: Record<string, Record<string, number>>;
  slotValues?: Record<string, Array<number | null>>;
  subjectAverages: Record<string, number | null>;
  overallAverage: number | null;
  filledSemesterCount: number;
  filledSubjectCount: number;
  totalSubjects: number;
}

export interface TranskripRecapResponse {
  kelas9List: ClassRecord[];
  subjects: TranskripSubjectRecord[];
  semesters: TranskripSemesterMeta[];
  students: TranskripRecapStudent[];
}

export interface TranskripSemesterBatch {
  tahun_ajaran: string;
  semester: SemesterType;
  tingkat: number;
  source: 'excel' | 'internal_mulok' | 'manual';
  entryCount: number;
  studentCount: number;
  kelasLabels: string[];
  lastUpdated: string;
}

export interface TranskripMetaResponse {
  activePeriod: PeriodRecord | null;
  isAsasActive: boolean;
  kelas9List: ClassRecord[];
  allClasses: ClassRecord[];
  allPeriods: PeriodRecord[];
  mulokSubjects: Array<{ _id: string; nama_mapel: string }>;
  counts: {
    subjectCount: number;
    totalKelas9Students: number;
    totalGradeEntries: number;
  };
  settings: {
    nama_sekolah: string;
    npsn: string;
    nama_kepsek: string;
    gelar_kepsek: string;
    nip_kepsek: string;
    transkrip_nomor_surat: string;
    transkrip_tanggal_kelulusan: string;
    transkrip_tempat_cetak: string;
    transkrip_tanggal_cetak: string;
    transkrip_margin_top?: number;
    transkrip_margin_right?: number;
    transkrip_margin_bottom?: number;
    transkrip_margin_left?: number;
  };
}

export type TranskripUploadMode = 'per_semester' | 'all_semesters';

export interface TranskripColumnMatchInfo {
  rawLabel: string;
  matchedSubjectId: string | null;
  matchedNamaMapel: string | null;
  matchType: 'exact' | 'alias' | 'partial' | 'manual' | 'unmatched' | 'skipped';
  semestersFound?: number[];
}

export interface TranskripInspectResponse {
  detectedMode: TranskripUploadMode;
  detectedTahunAjaran: string;
  detectedSemester: SemesterType | '';
  detectedKelasLabel: string;
  detectedTingkat: 7 | 8 | 9 | null;
  detectedSemestersPresent: number[];
  sheetNamesProcessed: string[];
  matchedStudents: number;
  totalRows: number;
  columns: TranskripColumnMatchInfo[];
  hasUnmatched: boolean;
  unmatchedStudentSamples: string[];
  subjects: Array<{ _id: string; nama_mapel: string; kategori: 'nasional' | 'mulok' }>;
}



