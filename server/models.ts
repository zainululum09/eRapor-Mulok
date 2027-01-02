import mongoose, { Schema, Document, Types } from 'mongoose';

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

export const ALL_USER_ROLES: UserRole[] = [
  'admin',
  'kurikulum',
  'guru',
  'wali_kelas',
  'koordinator_ekskul',
  'pembina_ekskul',
];

export const ASSIGNABLE_ADDITIONAL_ROLES: UserRole[] = [
  'wali_kelas',
  'pembina_ekskul',
  'koordinator_ekskul',
  'kurikulum',
];

export interface IUser extends Document {
  username: string;
  password: string;
  role: UserRole;
  additional_roles?: UserRole[];
  nama_lengkap: string;
  nip?: string;
  nuptk?: string;
  gelar?: string;
  ttd_path?: string;
  is_dapodik: boolean;
  is_active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true },
    role: {
      type: String,
      enum: ['admin', 'kurikulum', 'guru', 'wali_kelas', 'koordinator_ekskul', 'pembina_ekskul'],
      required: true,
      default: 'guru',
    },
    additional_roles: {
      type: [String],
      enum: ['kurikulum', 'wali_kelas', 'koordinator_ekskul', 'pembina_ekskul'],
      default: [],
    },
    nama_lengkap: { type: String, required: true, trim: true },
    nip: { type: String, default: '', trim: true },
    nuptk: { type: String, default: '', trim: true },
    gelar: { type: String, default: '', trim: true },
    ttd_path: { type: String, default: '' },
    is_dapodik: { type: Boolean, default: false },
    is_active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export interface IPeriod extends Document {
  tahun_ajaran: string;
  semester: SemesterType;
  type: ReportType;
  start_date?: Date;
  end_date?: Date;
  titimangsa?: string;
  is_active: boolean;
}

const PeriodSchema = new Schema<IPeriod>(
  {
    tahun_ajaran: { type: String, required: true, trim: true },
    semester: { type: String, enum: ['Ganjil', 'Genap'], required: true },
    type: { type: String, enum: ['STS', 'ASAS'], required: true },
    start_date: { type: Date },
    end_date: { type: Date },
    titimangsa: { type: String, default: '' },
    is_active: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export interface IClass extends Document {
  nama_kelas: string;
  tingkat: number;
  wali_kelas_id?: Types.ObjectId | null;
  dapodik_id?: string;
  is_active: boolean;
}

const ClassSchema = new Schema<IClass>(
  {
    nama_kelas: { type: String, required: true, trim: true },
    tingkat: { type: Number, required: true, default: 1 },
    wali_kelas_id: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    dapodik_id: { type: String, default: '' },
    is_active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export interface IStudent extends Document {
  nisn: string;
  nis: string;
  nama: string;
  jk: 'L' | 'P';
  tempat_lahir?: string;
  tanggal_lahir?: string;
  nomor_ijazah?: string;
  kelas_id: Types.ObjectId | null;
  dapodik_id?: string;
  is_active: boolean;
}

const StudentSchema = new Schema<IStudent>(
  {
    nisn: { type: String, default: '', trim: true },
    nis: { type: String, default: '', trim: true },
    nama: { type: String, required: true, trim: true },
    jk: { type: String, enum: ['L', 'P'], default: 'L' },
    tempat_lahir: { type: String, default: '', trim: true },
    tanggal_lahir: { type: String, default: '', trim: true },
    nomor_ijazah: { type: String, default: '', trim: true },
    kelas_id: { type: Schema.Types.ObjectId, ref: 'Class', default: null },
    dapodik_id: { type: String, default: '' },
    is_active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export interface ISubSubject {
  _id: Types.ObjectId;
  nama_sub: string;
  kkm: number;
  format_nilai: GradeFormat;
  is_active?: boolean;
  tingkat?: number[];
}

export interface ISubject extends Document {
  nama_mapel: string;
  kode_mapel?: string;
  kelompok: SubjectGroup;
  is_mulok: boolean;
  kkm: number;
  format_nilai: GradeFormat;
  sub_mapel: ISubSubject[];
  parent_subject_id?: Types.ObjectId | null;
  urutan: number;
  is_dapodik: boolean;
  is_active: boolean;
}

const SubSubjectSchema = new Schema<ISubSubject>({
  nama_sub: { type: String, required: true, trim: true },
  kkm: { type: Number, default: 75 },
  format_nilai: { type: String, enum: ['angka', 'huruf', 'level'], default: 'angka' },
  is_active: { type: Boolean, default: true },
  tingkat: { type: [Number], default: [] },
});

const SubjectSchema = new Schema<ISubject>(
  {
    nama_mapel: { type: String, required: true, trim: true },
    kode_mapel: { type: String, default: '', trim: true },
    kelompok: { type: String, enum: ['A', 'B', 'C', 'Mulok', ''], default: '' },
    is_mulok: { type: Boolean, default: false },
    kkm: { type: Number, default: 75 },
    format_nilai: { type: String, enum: ['angka', 'huruf', 'level'], default: 'angka' },
    sub_mapel: { type: [SubSubjectSchema], default: [] },
    parent_subject_id: { type: Schema.Types.ObjectId, ref: 'Subject', default: null },
    urutan: { type: Number, default: 1 },
    is_dapodik: { type: Boolean, default: false },
    is_active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export interface ITeacherSubject extends Document {
  guru_id: Types.ObjectId;
  mapel_id: Types.ObjectId;
  kelas_id: Types.ObjectId;
  is_dapodik?: boolean;
}

const TeacherSubjectSchema = new Schema<ITeacherSubject>(
  {
    guru_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    mapel_id: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    kelas_id: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    is_dapodik: { type: Boolean, default: false },
  },
  { timestamps: true }
);
TeacherSubjectSchema.index({ guru_id: 1, mapel_id: 1, kelas_id: 1 }, { unique: true });

export interface IGrade extends Document {
  student_id: Types.ObjectId;
  period_id: Types.ObjectId;
  subject_id: Types.ObjectId;
  sub_subject_id?: Types.ObjectId | null;
  nilai_angka?: number | null;
  nilai_huruf?: string;
  predikat?: string;
  capaian_kompetensi?: string;
  terbilang?: string;
}

const GradeSchema = new Schema<IGrade>(
  {
    student_id: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    period_id: { type: Schema.Types.ObjectId, ref: 'Period', required: true },
    subject_id: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    sub_subject_id: { type: Schema.Types.ObjectId, default: null },
    nilai_angka: { type: Number, default: null },
    nilai_huruf: { type: String, default: '' },
    predikat: { type: String, default: '' },
    capaian_kompetensi: { type: String, default: '' },
    terbilang: { type: String, default: '' },
  },
  { timestamps: true }
);
GradeSchema.index({ student_id: 1, period_id: 1, subject_id: 1, sub_subject_id: 1 }, { unique: true });

export interface IAttendance extends Document {
  student_id: Types.ObjectId;
  period_id: Types.ObjectId;
  sakit: number;
  izin: number;
  tanpa_keterangan: number;
}

const AttendanceSchema = new Schema<IAttendance>(
  {
    student_id: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    period_id: { type: Schema.Types.ObjectId, ref: 'Period', required: true },
    sakit: { type: Number, default: 0, min: 0 },
    izin: { type: Number, default: 0, min: 0 },
    tanpa_keterangan: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);
AttendanceSchema.index({ student_id: 1, period_id: 1 }, { unique: true });

export interface IExtracurricular extends Document {
  student_id: Types.ObjectId;
  period_id: Types.ObjectId;
  nama_ekskul: string;
  nilai?: string;
  keterangan: string;
}

const ExtracurricularSchema = new Schema<IExtracurricular>(
  {
    student_id: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    period_id: { type: Schema.Types.ObjectId, ref: 'Period', required: true },
    nama_ekskul: { type: String, required: true, trim: true },
    nilai: { type: String, default: 'B', trim: true },
    keterangan: { type: String, default: '', trim: true },
  },
  { timestamps: true }
);

export interface IEkskulGradeDesc extends Document {
  ekskul_id: Types.ObjectId;
  nilai: 'A' | 'B' | 'C' | 'D';
  deskripsi: string;
}

const EkskulGradeDescSchema = new Schema<IEkskulGradeDesc>(
  {
    ekskul_id: { type: Schema.Types.ObjectId, ref: 'EkskulList', required: true },
    nilai: { type: String, enum: ['A', 'B', 'C', 'D'], required: true },
    deskripsi: { type: String, default: '', trim: true },
  },
  { timestamps: true }
);
EkskulGradeDescSchema.index({ ekskul_id: 1, nilai: 1 }, { unique: true });

export interface IHomeroomNote extends Document {
  student_id: Types.ObjectId;
  period_id: Types.ObjectId;
  catatan: string;
}

const HomeroomNoteSchema = new Schema<IHomeroomNote>(
  {
    student_id: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    period_id: { type: Schema.Types.ObjectId, ref: 'Period', required: true },
    catatan: { type: String, default: '' },
  },
  { timestamps: true }
);
HomeroomNoteSchema.index({ student_id: 1, period_id: 1 }, { unique: true });

export interface ICapaianRange {
  label: string;
  min: number;
  max: number;
}

export const DEFAULT_CAPAIAN_RANGES: ICapaianRange[] = [
  { label: 'Sangat Berkembang', min: 86, max: 100 },
  { label: 'Berkembang Sesuai Harapan', min: 76, max: 85 },
  { label: 'Sedang Berkembang', min: 66, max: 75 },
  { label: 'Mulai Berkembang', min: 56, max: 65 },
  { label: 'Perlu Bimbingan', min: 0, max: 55 },
];

export const DEFAULT_HURUF_OPTIONS: string[] = ['A', 'B', 'C', 'D', 'E'];

export const DEFAULT_LEVEL_OPTIONS: string[] = [
  'IQRO 1',
  'IQRO 2',
  'IQRO 3',
  'IQRO 4',
  'IQRO 5',
  'IQRO 6',
  "Al-Qur'an",
];

export interface ISetting extends Document {
  nama_sekolah: string;
  alamat: string;
  npsn: string;
  status_akreditasi: string;
  kontak: string;
  email_sekolah: string;
  logo_path: string;
  kop_path: string;
  ttd_kepsek_path: string;
  nama_kepsek: string;
  nip_kepsek: string;
  nuptk_kepsek: string;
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
  pdf_margin_top: number;
  pdf_margin_right: number;
  pdf_margin_bottom: number;
  pdf_margin_left: number;
  pdf_col_terbilang_pct: number;
  pdf_col_capaian_pct: number;
  pdf_show_submapel: boolean;
  pdf_show_submapel_sts: boolean;
  pdf_show_submapel_mulok: boolean;
  pdf_paper_size: 'A4' | 'F4' | 'Letter' | 'Legal';
  pdf_kepsek_ttd_position: 'dibawah' | 'sejajar';
  capaian_ranges: ICapaianRange[];
  huruf_options: string[];
  level_options: string[];
  allow_wali_kelas_input_sts: boolean;
  allow_wali_kelas_input_mulok: boolean;
  transkrip_nomor_surat: string;
  transkrip_tanggal_kelulusan: string;
  transkrip_tempat_cetak: string;
  transkrip_tanggal_cetak: string;
  transkrip_margin_top: number;
  transkrip_margin_right: number;
  transkrip_margin_bottom: number;
  transkrip_margin_left: number;
}

const SettingSchema = new Schema<ISetting>(
  {
    nama_sekolah: { type: String, default: 'Sekolah' },
    alamat: { type: String, default: 'Jl. Lingkar Laladon No. 256, Laladon, Kec. Ciomas, Kab. Bogor, Jawa Barat 16610' },
    npsn: { type: String, default: '' },
    status_akreditasi: { type: String, default: 'Terakreditasi A' },
    kontak: { type: String, default: '(0251) 8632104' },
    email_sekolah: { type: String, default: 'info@smpibnuaqil.sch.id' },
    logo_path: { type: String, default: '' },
    kop_path: { type: String, default: '' },
    ttd_kepsek_path: { type: String, default: '' },
    nama_kepsek: { type: String, default: 'ADE IRAWAN' },
    nip_kepsek: { type: String, default: '197504122000031004' },
    nuptk_kepsek: { type: String, default: '' },
    gelar_kepsek: { type: String, default: 'S.Pd.I' },
    default_password: { type: String, default: 'erapor123' },
    dapodik_ip: { type: String, default: '127.0.0.1' },
    dapodik_port: { type: String, default: '5774' },
    dapodik_token: { type: String, default: 'dapodik-token-contoh-2025' },
    dapodik_use_simulator: { type: Boolean, default: true },
    tempat_cetak: { type: String, default: 'Ciomas' },
    titimangsa: { type: String, default: '20 Oktober 2025' },
    temp_cleanup_minutes: { type: Number, default: 30 },
    ekskul_input_by: { type: String, enum: ['walikelas', 'pembina'], default: 'walikelas' },
    pdf_margin_top: { type: Number, default: 8 },
    pdf_margin_right: { type: Number, default: 8 },
    pdf_margin_bottom: { type: Number, default: 8 },
    pdf_margin_left: { type: Number, default: 8 },
    pdf_col_terbilang_pct: { type: Number, default: 31 },
    pdf_col_capaian_pct: { type: Number, default: 26 },
    pdf_show_submapel: { type: Boolean, default: true },
    pdf_show_submapel_sts: { type: Boolean, default: true },
    pdf_show_submapel_mulok: { type: Boolean, default: true },
    pdf_paper_size: { type: String, enum: ['A4', 'F4', 'Letter', 'Legal'], default: 'A4' },
    pdf_kepsek_ttd_position: { type: String, enum: ['dibawah', 'sejajar'], default: 'dibawah' },
    capaian_ranges: {
      type: [
        new Schema<ICapaianRange>(
          {
            label: { type: String, required: true, trim: true },
            min: { type: Number, required: true },
            max: { type: Number, required: true },
          },
          { _id: false }
        ),
      ],
      default: () => DEFAULT_CAPAIAN_RANGES.map((r) => ({ ...r })),
    },
    huruf_options: {
      type: [String],
      default: () => [...DEFAULT_HURUF_OPTIONS],
    },
    level_options: {
      type: [String],
      default: () => [...DEFAULT_LEVEL_OPTIONS],
    },
    allow_wali_kelas_input_sts: { type: Boolean, default: true },
    allow_wali_kelas_input_mulok: { type: Boolean, default: true },
    transkrip_nomor_surat: { type: String, default: '', trim: true },
    transkrip_tanggal_kelulusan: { type: String, default: '', trim: true },
    transkrip_tempat_cetak: { type: String, default: '', trim: true },
    transkrip_tanggal_cetak: { type: String, default: '', trim: true },
    transkrip_margin_top: { type: Number, default: 10 },
    transkrip_margin_right: { type: Number, default: 16 },
    transkrip_margin_bottom: { type: Number, default: 14 },
    transkrip_margin_left: { type: Number, default: 16 },
  },
  { timestamps: true }
);

export interface IEkskulList extends Document {
  nama_ekskul: string;
  pembina?: string;
  pembina_id?: Types.ObjectId | null;
  deskripsi_umum?: string;
  is_active: boolean;
}

const EkskulListSchema = new Schema<IEkskulList>(
  {
    nama_ekskul: { type: String, required: true, unique: true, trim: true },
    pembina: { type: String, default: '', trim: true },
    pembina_id: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    deskripsi_umum: { type: String, default: '', trim: true },
    is_active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export interface ISubSubjectWeightItem {
  sub_subject_id: Types.ObjectId;
  bobot: number;
}

export interface ISubSubjectWeight extends Document {
  period_id: Types.ObjectId;
  subject_id: Types.ObjectId;
  kelas_id: Types.ObjectId;
  weights: ISubSubjectWeightItem[];
}

const SubSubjectWeightSchema = new Schema<ISubSubjectWeight>(
  {
    period_id: { type: Schema.Types.ObjectId, ref: 'Period', required: true },
    subject_id: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    kelas_id: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
    weights: {
      type: [
        new Schema<ISubSubjectWeightItem>(
          {
            sub_subject_id: { type: Schema.Types.ObjectId, required: true },
            bobot: { type: Number, required: true, min: 0, max: 100 },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
  },
  { timestamps: true }
);
SubSubjectWeightSchema.index({ period_id: 1, subject_id: 1, kelas_id: 1 }, { unique: true });

export interface ILoginLog extends Document {
  user_id?: Types.ObjectId | null;
  username: string;
  nama_lengkap: string;
  gelar?: string;
  role: UserRole;
  logged_in_at: Date;
}

const LoginLogSchema = new Schema<ILoginLog>(
  {
    user_id: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    username: { type: String, required: true, trim: true },
    nama_lengkap: { type: String, required: true, trim: true },
    gelar: { type: String, default: '', trim: true },
    role: {
      type: String,
      enum: ['admin', 'kurikulum', 'guru', 'wali_kelas', 'koordinator_ekskul', 'pembina_ekskul'],
      required: true,
    },
    logged_in_at: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

export interface ITranskripSubject extends Document {
  nama_mapel: string;
  kategori: 'nasional' | 'mulok';
  source_subject_ids: Types.ObjectId[];
  aliases: string[];
  tingkat?: number[];
  urutan: number;
  is_active: boolean;
}

const TranskripSubjectSchema = new Schema<ITranskripSubject>(
  {
    nama_mapel: { type: String, required: true, trim: true },
    kategori: { type: String, enum: ['nasional', 'mulok'], default: 'nasional' },
    source_subject_ids: { type: [{ type: Schema.Types.ObjectId, ref: 'Subject' }], default: [] },
    aliases: { type: [String], default: [] },
    tingkat: { type: [Number], default: [] },
    urutan: { type: Number, default: 1 },
    is_active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const DEFAULT_TRANSKRIP_SUBJECTS: Array<{
  nama_mapel: string;
  kategori: 'nasional' | 'mulok';
  aliases: string[];
  urutan: number;
}> = [
  {
    nama_mapel: 'Pendidikan Agama Islam dan Budi Pekerti',
    kategori: 'nasional',
    aliases: ['PAI', 'PAID BP', 'PAIDBP', 'Pendidikan Agama Islam', 'Pend. Agama Islam', 'Agama'],
    urutan: 1,
  },
  {
    nama_mapel: 'Pendidikan Pancasila dan Kewarganegaraan',
    kategori: 'nasional',
    aliases: ['PPKn', 'PKn', 'PP', 'Pendidikan Pancasila', 'Pend. Pancasila'],
    urutan: 2,
  },
  {
    nama_mapel: 'Bahasa Indonesia',
    kategori: 'nasional',
    aliases: ['B. Indonesia', 'B.Indo', 'BINDO', 'BIND', 'Bhs Indonesia', 'Bhs. Indonesia'],
    urutan: 3,
  },
  {
    nama_mapel: 'Matematika',
    kategori: 'nasional',
    aliases: ['MTK', 'MAT', 'Matematika (Umum)'],
    urutan: 4,
  },
  {
    nama_mapel: 'Ilmu Pengetahuan Alam',
    kategori: 'nasional',
    aliases: ['IPA', 'Ilmu Pengetahuan Alam (IPA)'],
    urutan: 5,
  },
  {
    nama_mapel: 'Ilmu Pengetahuan Sosial',
    kategori: 'nasional',
    aliases: ['IPS', 'Ilmu Pengetahuan Sosial (IPS)'],
    urutan: 6,
  },
  {
    nama_mapel: 'Bahasa Inggris',
    kategori: 'nasional',
    aliases: ['B. Inggris', 'B.Ing', 'BING', 'Bhs Inggris', 'Bhs. Inggris'],
    urutan: 7,
  },
  {
    nama_mapel: 'Pendidikan Jasmani, Olahraga dan Kesehatan',
    kategori: 'nasional',
    aliases: ['PJOK', 'Penjas', 'Penjasorkes', 'Pendidikan Jasmani', 'Pendidikan Jasmani, Olahraga, dan Kesehatan'],
    urutan: 8,
  },
  {
    nama_mapel: 'Seni dan Budaya',
    kategori: 'nasional',
    aliases: ['SBK', 'SBdP', 'Seni Budaya', 'Seni', 'Seni Rupa', 'Seni Musik'],
    urutan: 9,
  },
  {
    nama_mapel: 'Informatika',
    kategori: 'nasional',
    aliases: ['TIK', 'INF', 'Komputer', 'Prakarya'],
    urutan: 10,
  },
  {
    nama_mapel: 'Muatan Lokal Bahasa Sunda',
    kategori: 'mulok',
    aliases: ['Bahasa Sunda', 'B. Sunda', 'Bhs Sunda', 'Bhs. Sunda', 'Sunda'],
    urutan: 11,
  },
  {
    nama_mapel: "Muatan Lokal Baca Tulis Al-Qur'an",
    kategori: 'mulok',
    aliases: ["Baca Tulis Al-Qur'an", 'Baca Tulis Al Quran', 'BTQ', 'BTA', 'Al-Quran', "Al-Qur'an"],
    urutan: 12,
  },
  {
    nama_mapel: 'Muatan Lokal Pendidikan Keterampilan Keberagamaan (PKKa)',
    kategori: 'mulok',
    aliases: ['PKKa', 'PKKA', 'Pendidikan Keterampilan Keberagamaan', 'Keagamaan', 'Mulok PKKa'],
    urutan: 13,
  },
];

export interface ITranskripSemesterGrade extends Document {
  student_id: Types.ObjectId;
  nisn: string;
  nama: string;
  tahun_ajaran: string;
  semester: SemesterType;
  tingkat: number;
  kelas_label: string;
  transkrip_subject_id: Types.ObjectId;
  nilai: number;
  source: 'excel' | 'internal_mulok' | 'manual';
  updated_by?: Types.ObjectId | null;
}

const TranskripSemesterGradeSchema = new Schema<ITranskripSemesterGrade>(
  {
    student_id: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    nisn: { type: String, default: '', trim: true },
    nama: { type: String, default: '', trim: true },
    tahun_ajaran: { type: String, required: true, trim: true },
    semester: { type: String, enum: ['Ganjil', 'Genap'], required: true },
    tingkat: { type: Number, required: true, default: 7 },
    kelas_label: { type: String, default: '', trim: true },
    transkrip_subject_id: { type: Schema.Types.ObjectId, ref: 'TranskripSubject', required: true },
    nilai: { type: Number, required: true, min: 0, max: 100 },
    source: { type: String, enum: ['excel', 'internal_mulok', 'manual'], default: 'excel' },
    updated_by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);
TranskripSemesterGradeSchema.index(
  { student_id: 1, tahun_ajaran: 1, semester: 1, transkrip_subject_id: 1 },
  { unique: true }
);
TranskripSemesterGradeSchema.index({ tahun_ajaran: 1, semester: 1, tingkat: 1 });

export interface IReportMappingItem {
  subject_id: Types.ObjectId;
  urutan: number;
  kelompok: SubjectGroup;
}

export interface IReportMapping extends Document {
  tingkat: number;
  items: IReportMappingItem[];
}

const ReportMappingSchema = new Schema<IReportMapping>(
  {
    tingkat: { type: Number, required: true, unique: true, min: 1, max: 12 },
    items: {
      type: [
        new Schema<IReportMappingItem>(
          {
            subject_id: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
            urutan: { type: Number, required: true, default: 99 },
            kelompok: { type: String, enum: ['A', 'B', 'C', 'Mulok', ''], default: '' },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
  },
  { timestamps: true }
);

export const User = mongoose.models.User || mongoose.model<IUser>('User', UserSchema);
export const Period = mongoose.models.Period || mongoose.model<IPeriod>('Period', PeriodSchema);
export const ClassModel = mongoose.models.Class || mongoose.model<IClass>('Class', ClassSchema);
export const Student = mongoose.models.Student || mongoose.model<IStudent>('Student', StudentSchema);
export const Subject = mongoose.models.Subject || mongoose.model<ISubject>('Subject', SubjectSchema);
export const TeacherSubject = mongoose.models.TeacherSubject || mongoose.model<ITeacherSubject>('TeacherSubject', TeacherSubjectSchema);
export const Grade = mongoose.models.Grade || mongoose.model<IGrade>('Grade', GradeSchema);
export const Attendance = mongoose.models.Attendance || mongoose.model<IAttendance>('Attendance', AttendanceSchema);
export const Extracurricular = mongoose.models.Extracurricular || mongoose.model<IExtracurricular>('Extracurricular', ExtracurricularSchema);
export const EkskulGradeDesc = mongoose.models.EkskulGradeDesc || mongoose.model<IEkskulGradeDesc>('EkskulGradeDesc', EkskulGradeDescSchema);
export const HomeroomNote = mongoose.models.HomeroomNote || mongoose.model<IHomeroomNote>('HomeroomNote', HomeroomNoteSchema);
export const Setting = mongoose.models.Setting || mongoose.model<ISetting>('Setting', SettingSchema);
export const EkskulList = mongoose.models.EkskulList || mongoose.model<IEkskulList>('EkskulList', EkskulListSchema);
export const SubSubjectWeight =
  mongoose.models.SubSubjectWeight || mongoose.model<ISubSubjectWeight>('SubSubjectWeight', SubSubjectWeightSchema);
export const LoginLog = mongoose.models.LoginLog || mongoose.model<ILoginLog>('LoginLog', LoginLogSchema);
export const TranskripSubject =
  mongoose.models.TranskripSubject || mongoose.model<ITranskripSubject>('TranskripSubject', TranskripSubjectSchema);
export const TranskripSemesterGrade =
  mongoose.models.TranskripSemesterGrade ||
  mongoose.model<ITranskripSemesterGrade>('TranskripSemesterGrade', TranskripSemesterGradeSchema);
export const ReportMapping =
  mongoose.models.ReportMapping || mongoose.model<IReportMapping>('ReportMapping', ReportMappingSchema);



