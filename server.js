// server.ts
import "dotenv/config";
import express from "express";
import path5 from "path";
import { fileURLToPath } from "url";

// server/db.ts
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
var memoryServer = null;
async function connectDatabase() {
  const configuredUri = process.env.MONGODB_URI?.trim();
  if (configuredUri) {
    try {
      await mongoose.connect(configuredUri, {
        serverSelectionTimeoutMS: 4e3
      });
      console.log("[DB] Terhubung ke MongoDB eksternal.");
      return configuredUri;
    } catch (err) {
      console.warn(
        "[DB] Gagal terhubung ke MONGODB_URI, beralih ke MongoDB lokal otomatis:",
        err instanceof Error ? err.message : String(err)
      );
    }
  }
  memoryServer = await MongoMemoryServer.create();
  const memUri = memoryServer.getUri();
  await mongoose.connect(memUri);
  console.log("[DB] Terhubung ke MongoDB lokal (in-memory) untuk sesi aktif.");
  return memUri;
}
async function disconnectDatabase() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

// server/seed.ts
import bcrypt from "bcryptjs";

// server/models.ts
import mongoose2, { Schema } from "mongoose";
var UserSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true },
    role: {
      type: String,
      enum: ["admin", "kurikulum", "guru", "wali_kelas", "koordinator_ekskul"],
      required: true,
      default: "guru"
    },
    nama_lengkap: { type: String, required: true, trim: true },
    nip: { type: String, default: "", trim: true },
    nuptk: { type: String, default: "", trim: true },
    gelar: { type: String, default: "", trim: true },
    ttd_path: { type: String, default: "" },
    is_dapodik: { type: Boolean, default: false },
    is_active: { type: Boolean, default: true }
  },
  { timestamps: true }
);
var PeriodSchema = new Schema(
  {
    tahun_ajaran: { type: String, required: true, trim: true },
    semester: { type: String, enum: ["Ganjil", "Genap"], required: true },
    type: { type: String, enum: ["STS", "ASAS"], required: true },
    start_date: { type: Date },
    end_date: { type: Date },
    titimangsa: { type: String, default: "" },
    is_active: { type: Boolean, default: false }
  },
  { timestamps: true }
);
var ClassSchema = new Schema(
  {
    nama_kelas: { type: String, required: true, trim: true },
    tingkat: { type: Number, required: true, default: 1 },
    wali_kelas_id: { type: Schema.Types.ObjectId, ref: "User", default: null },
    dapodik_id: { type: String, default: "" },
    is_active: { type: Boolean, default: true }
  },
  { timestamps: true }
);
var StudentSchema = new Schema(
  {
    nisn: { type: String, default: "", trim: true },
    nis: { type: String, default: "", trim: true },
    nama: { type: String, required: true, trim: true },
    jk: { type: String, enum: ["L", "P"], default: "L" },
    kelas_id: { type: Schema.Types.ObjectId, ref: "Class", default: null },
    dapodik_id: { type: String, default: "" },
    is_active: { type: Boolean, default: true }
  },
  { timestamps: true }
);
var SubSubjectSchema = new Schema({
  nama_sub: { type: String, required: true, trim: true },
  kkm: { type: Number, default: 75 },
  format_nilai: { type: String, enum: ["angka", "huruf", "level"], default: "angka" }
});
var SubjectSchema = new Schema(
  {
    nama_mapel: { type: String, required: true, trim: true },
    kode_mapel: { type: String, default: "", trim: true },
    kelompok: { type: String, enum: ["A", "B", "C", "Mulok", ""], default: "" },
    is_mulok: { type: Boolean, default: false },
    kkm: { type: Number, default: 75 },
    format_nilai: { type: String, enum: ["angka", "huruf", "level"], default: "angka" },
    sub_mapel: { type: [SubSubjectSchema], default: [] },
    parent_subject_id: { type: Schema.Types.ObjectId, ref: "Subject", default: null },
    urutan: { type: Number, default: 1 },
    is_dapodik: { type: Boolean, default: false },
    is_active: { type: Boolean, default: true }
  },
  { timestamps: true }
);
var TeacherSubjectSchema = new Schema(
  {
    guru_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    mapel_id: { type: Schema.Types.ObjectId, ref: "Subject", required: true },
    kelas_id: { type: Schema.Types.ObjectId, ref: "Class", required: true },
    is_dapodik: { type: Boolean, default: false }
  },
  { timestamps: true }
);
TeacherSubjectSchema.index({ guru_id: 1, mapel_id: 1, kelas_id: 1 }, { unique: true });
var GradeSchema = new Schema(
  {
    student_id: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    period_id: { type: Schema.Types.ObjectId, ref: "Period", required: true },
    subject_id: { type: Schema.Types.ObjectId, ref: "Subject", required: true },
    sub_subject_id: { type: Schema.Types.ObjectId, default: null },
    nilai_angka: { type: Number, default: null },
    nilai_huruf: { type: String, default: "" },
    predikat: { type: String, default: "" },
    capaian_kompetensi: { type: String, default: "" },
    terbilang: { type: String, default: "" }
  },
  { timestamps: true }
);
GradeSchema.index({ student_id: 1, period_id: 1, subject_id: 1, sub_subject_id: 1 }, { unique: true });
var AttendanceSchema = new Schema(
  {
    student_id: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    period_id: { type: Schema.Types.ObjectId, ref: "Period", required: true },
    sakit: { type: Number, default: 0, min: 0 },
    izin: { type: Number, default: 0, min: 0 },
    tanpa_keterangan: { type: Number, default: 0, min: 0 }
  },
  { timestamps: true }
);
AttendanceSchema.index({ student_id: 1, period_id: 1 }, { unique: true });
var ExtracurricularSchema = new Schema(
  {
    student_id: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    period_id: { type: Schema.Types.ObjectId, ref: "Period", required: true },
    nama_ekskul: { type: String, required: true, trim: true },
    nilai: { type: String, default: "B", trim: true },
    keterangan: { type: String, default: "", trim: true }
  },
  { timestamps: true }
);
var EkskulGradeDescSchema = new Schema(
  {
    ekskul_id: { type: Schema.Types.ObjectId, ref: "EkskulList", required: true },
    nilai: { type: String, enum: ["A", "B", "C", "D"], required: true },
    deskripsi: { type: String, default: "", trim: true }
  },
  { timestamps: true }
);
EkskulGradeDescSchema.index({ ekskul_id: 1, nilai: 1 }, { unique: true });
var HomeroomNoteSchema = new Schema(
  {
    student_id: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    period_id: { type: Schema.Types.ObjectId, ref: "Period", required: true },
    catatan: { type: String, default: "" }
  },
  { timestamps: true }
);
HomeroomNoteSchema.index({ student_id: 1, period_id: 1 }, { unique: true });
var DEFAULT_CAPAIAN_RANGES = [
  { label: "Sangat Berkembang", min: 86, max: 100 },
  { label: "Berkembang Sesuai Harapan", min: 76, max: 85 },
  { label: "Sedang Berkembang", min: 66, max: 75 },
  { label: "Mulai Berkembang", min: 56, max: 65 },
  { label: "Perlu Bimbingan", min: 0, max: 55 }
];
var SettingSchema = new Schema(
  {
    nama_sekolah: { type: String, default: "SMP IBNU AQIL" },
    alamat: { type: String, default: "Jl. Lingkar Laladon No. 256, Laladon, Kec. Ciomas, Kab. Bogor, Jawa Barat 16610" },
    npsn: { type: String, default: "20231072" },
    status_akreditasi: { type: String, default: "Terakreditasi A" },
    kontak: { type: String, default: "(0251) 8632104" },
    email_sekolah: { type: String, default: "info@smpibnuaqil.sch.id" },
    logo_path: { type: String, default: "" },
    kop_path: { type: String, default: "" },
    ttd_kepsek_path: { type: String, default: "" },
    nama_kepsek: { type: String, default: "ADE IRAWAN" },
    nip_kepsek: { type: String, default: "197504122000031004" },
    nuptk_kepsek: { type: String, default: "" },
    gelar_kepsek: { type: String, default: "S.Pd.I" },
    default_password: { type: String, default: "erapor123" },
    dapodik_ip: { type: String, default: "127.0.0.1" },
    dapodik_port: { type: String, default: "5774" },
    dapodik_token: { type: String, default: "dapodik-token-contoh-2025" },
    dapodik_use_simulator: { type: Boolean, default: true },
    tempat_cetak: { type: String, default: "Ciomas" },
    titimangsa: { type: String, default: "20 Oktober 2025" },
    temp_cleanup_minutes: { type: Number, default: 30 },
    ekskul_input_by: { type: String, enum: ["walikelas", "pembina"], default: "walikelas" },
    pdf_margin_top: { type: Number, default: 8 },
    pdf_margin_right: { type: Number, default: 8 },
    pdf_margin_bottom: { type: Number, default: 8 },
    pdf_margin_left: { type: Number, default: 8 },
    pdf_col_terbilang_pct: { type: Number, default: 31 },
    pdf_col_capaian_pct: { type: Number, default: 26 },
    capaian_ranges: {
      type: [
        new Schema(
          {
            label: { type: String, required: true, trim: true },
            min: { type: Number, required: true },
            max: { type: Number, required: true }
          },
          { _id: false }
        )
      ],
      default: () => DEFAULT_CAPAIAN_RANGES.map((r) => ({ ...r }))
    }
  },
  { timestamps: true }
);
var EkskulListSchema = new Schema(
  {
    nama_ekskul: { type: String, required: true, unique: true, trim: true },
    pembina: { type: String, default: "", trim: true },
    pembina_id: { type: Schema.Types.ObjectId, ref: "User", default: null },
    deskripsi_umum: { type: String, default: "", trim: true },
    is_active: { type: Boolean, default: true }
  },
  { timestamps: true }
);
var SubSubjectWeightSchema = new Schema(
  {
    period_id: { type: Schema.Types.ObjectId, ref: "Period", required: true },
    subject_id: { type: Schema.Types.ObjectId, ref: "Subject", required: true },
    kelas_id: { type: Schema.Types.ObjectId, ref: "Class", required: true },
    weights: {
      type: [
        new Schema(
          {
            sub_subject_id: { type: Schema.Types.ObjectId, required: true },
            bobot: { type: Number, required: true, min: 0, max: 100 }
          },
          { _id: false }
        )
      ],
      default: []
    }
  },
  { timestamps: true }
);
SubSubjectWeightSchema.index({ period_id: 1, subject_id: 1, kelas_id: 1 }, { unique: true });
var User = mongoose2.models.User || mongoose2.model("User", UserSchema);
var Period = mongoose2.models.Period || mongoose2.model("Period", PeriodSchema);
var ClassModel = mongoose2.models.Class || mongoose2.model("Class", ClassSchema);
var Student = mongoose2.models.Student || mongoose2.model("Student", StudentSchema);
var Subject = mongoose2.models.Subject || mongoose2.model("Subject", SubjectSchema);
var TeacherSubject = mongoose2.models.TeacherSubject || mongoose2.model("TeacherSubject", TeacherSubjectSchema);
var Grade = mongoose2.models.Grade || mongoose2.model("Grade", GradeSchema);
var Attendance = mongoose2.models.Attendance || mongoose2.model("Attendance", AttendanceSchema);
var Extracurricular = mongoose2.models.Extracurricular || mongoose2.model("Extracurricular", ExtracurricularSchema);
var EkskulGradeDesc = mongoose2.models.EkskulGradeDesc || mongoose2.model("EkskulGradeDesc", EkskulGradeDescSchema);
var HomeroomNote = mongoose2.models.HomeroomNote || mongoose2.model("HomeroomNote", HomeroomNoteSchema);
var Setting = mongoose2.models.Setting || mongoose2.model("Setting", SettingSchema);
var EkskulList = mongoose2.models.EkskulList || mongoose2.model("EkskulList", EkskulListSchema);
var SubSubjectWeight = mongoose2.models.SubSubjectWeight || mongoose2.model("SubSubjectWeight", SubSubjectWeightSchema);

// server/utils.ts
import path from "path";
var SATUAN = [
  "",
  "Satu",
  "Dua",
  "Tiga",
  "Empat",
  "Lima",
  "Enam",
  "Tujuh",
  "Delapan",
  "Sembilan",
  "Sepuluh",
  "Sebelas"
];
function terbilangBulat(n) {
  const num = Math.floor(Math.abs(n));
  if (num === 0) return "Nol";
  if (num < 12) return SATUAN[num];
  if (num < 20) return `${SATUAN[num - 10]} Belas`;
  if (num < 100) {
    const puluh = Math.floor(num / 10);
    const sisa = num % 10;
    return `${SATUAN[puluh]} Puluh${sisa > 0 ? " " + SATUAN[sisa] : ""}`;
  }
  if (num < 200) {
    const sisa = num - 100;
    return `Seratus${sisa > 0 ? " " + terbilangBulat(sisa) : ""}`;
  }
  if (num < 1e3) {
    const ratus = Math.floor(num / 100);
    const sisa = num % 100;
    return `${SATUAN[ratus]} Ratus${sisa > 0 ? " " + terbilangBulat(sisa) : ""}`;
  }
  return String(num);
}
function angkaKeTerbilang(nilai) {
  if (nilai === null || nilai === void 0 || Number.isNaN(Number(nilai))) {
    return "-";
  }
  const num = Number(nilai);
  const parts = String(num).split(".");
  const bulat = terbilangBulat(Number(parts[0]));
  if (parts.length > 1 && Number(parts[1]) > 0) {
    const desimal = parts[1].split("").map((d) => d === "0" ? "Nol" : SATUAN[Number(d)]).join(" ");
    return `${bulat} Koma ${desimal}`;
  }
  return bulat;
}
function hitungPredikat(nilaiAngka, nilaiHuruf, kkm, format) {
  if (format === "huruf") {
    const h = (nilaiHuruf || "").trim().toUpperCase();
    if (h === "A") return "A (Sangat Baik)";
    if (h === "B") return "B (Baik)";
    if (h === "C") return "C (Cukup)";
    if (h === "D" || h === "E") return `${h} (Perlu Bimbingan)`;
    return h || "-";
  }
  if (format === "level") {
    const lvl = (nilaiHuruf || "").trim();
    if (!lvl) return "-";
    if (lvl.toUpperCase().includes("AL-QUR") || lvl.toUpperCase().includes("IQRO 6") || lvl.toUpperCase().includes("IQRO 5")) {
      return "A (Sangat Baik)";
    }
    if (lvl.toUpperCase().includes("IQRO 3") || lvl.toUpperCase().includes("IQRO 4")) {
      return "B (Baik)";
    }
    return "B (Berkembang)";
  }
  if (nilaiAngka === null || nilaiAngka === void 0 || Number.isNaN(Number(nilaiAngka))) {
    return "-";
  }
  const val = Number(nilaiAngka);
  const safeKkm = Math.max(0, Math.min(95, Number(kkm) || 75));
  const interval = (100 - safeKkm) / 3;
  if (val >= 100 - interval) return "A (Sangat Baik)";
  if (val >= 100 - 2 * interval) return "B (Baik)";
  if (val >= safeKkm) return "C (Cukup)";
  return "D (Perlu Bimbingan)";
}
function generateUsername(namaLengkap) {
  return namaLengkap.toLowerCase().replace(/[^a-z0-9]/g, "").trim();
}
function formatNamaDenganGelar(nama, gelar) {
  const cleanNama = (nama || "").trim();
  const cleanGelar = (gelar || "").trim();
  if (!cleanNama) return "-";
  if (!cleanGelar) return cleanNama;
  return `${cleanNama}, ${cleanGelar}`;
}
function escapeHtml(str) {
  if (str === null || str === void 0) return "";
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function safeResolveInside(baseDir, targetName) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, targetName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}
var DEFAULT_CAPAIAN_RANGES_UTILS = [
  { label: "Sangat Berkembang", min: 86, max: 100 },
  { label: "Berkembang Sesuai Harapan", min: 76, max: 85 },
  { label: "Sedang Berkembang", min: 66, max: 75 },
  { label: "Mulai Berkembang", min: 56, max: 65 },
  { label: "Perlu Bimbingan", min: 0, max: 55 }
];
function capaianKurikulumMerdeka(nilaiAngka, nilaiHuruf, format, ranges) {
  const rules = Array.isArray(ranges) && ranges.length > 0 ? [...ranges].sort((a, b) => Number(b.min) - Number(a.min)) : DEFAULT_CAPAIAN_RANGES_UTILS;
  const pickTier = (idx, fallback) => rules[idx]?.label || rules[rules.length - 1]?.label || fallback;
  if (format === "huruf") {
    const h = (nilaiHuruf || "").trim().toUpperCase();
    if (h === "A") return pickTier(0, "Sangat Berkembang");
    if (h === "B") return pickTier(1, "Berkembang Sesuai Harapan");
    if (h === "C") return pickTier(2, "Sedang Berkembang");
    if (h === "D") return pickTier(3, "Mulai Berkembang");
    if (h === "E") return rules[rules.length - 1]?.label || "Perlu Bimbingan";
    return "-";
  }
  if (format === "level") {
    const lvl = (nilaiHuruf || "").trim().toUpperCase();
    if (!lvl) return "-";
    if (lvl.includes("AL-QUR") || lvl.includes("IQRO 6") || lvl.includes("IQRO 5")) {
      return pickTier(0, "Sangat Berkembang");
    }
    if (lvl.includes("IQRO 3") || lvl.includes("IQRO 4")) {
      return pickTier(1, "Berkembang Sesuai Harapan");
    }
    return pickTier(2, "Sedang Berkembang");
  }
  if (nilaiAngka === null || nilaiAngka === void 0 || Number.isNaN(Number(nilaiAngka))) {
    return "-";
  }
  const val = Number(nilaiAngka);
  for (const r of rules) {
    if (val >= Number(r.min)) {
      return r.label;
    }
  }
  return rules[rules.length - 1]?.label || "Perlu Bimbingan";
}
function formatNipOrNuptk(nip, nuptk) {
  const cleanNip = (nip || "").replace(/^NIP\.?\s*/i, "").trim();
  if (cleanNip) return `NIP. ${cleanNip}`;
  const cleanNuptk = (nuptk || "").replace(/^NUPTK\.?\s*/i, "").trim();
  if (cleanNuptk) return `NUPTK. ${cleanNuptk}`;
  return "NIP. -";
}
function trimTextMax(text, maxLen) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen).trim();
  const lastSpace = sliced.lastIndexOf(" ");
  if (lastSpace > Math.floor(maxLen * 0.7)) {
    return sliced.slice(0, lastSpace).replace(/[,;:\-]+$/, "").trim();
  }
  return sliced;
}
function ekskulPredicateLabel(nilai) {
  const clean = (nilai || "").trim().toUpperCase();
  if (clean === "A") return "Sangat Baik";
  if (clean === "B") return "Baik";
  if (clean === "C") return "Cukup Baik";
  if (clean === "D") return "Kurang Baik";
  return clean ? clean : "Baik";
}
function roundUpScore(val) {
  if (!Number.isFinite(val)) return 0;
  return Math.ceil(Number(val.toFixed(6)));
}
function clampAndRoundUpGrade(val) {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, roundUpScore(val)));
}

// server/seed.ts
async function seedInitialData() {
  const userCount = await User.countDocuments();
  if (userCount > 0) {
    await Setting.updateMany(
      { nama_sekolah: { $in: ["SDN 01 CIOMAS", "SDN 01 Ciomas", ""] } },
      {
        $set: {
          nama_sekolah: "SMP IBNU AQIL",
          alamat: "Jl. Lingkar Laladon No. 256, Laladon, Kec. Ciomas, Kab. Bogor, Jawa Barat 16610",
          npsn: "20231072",
          status_akreditasi: "Terakreditasi A",
          kontak: "(0251) 8632104 \xB7 info@smpibnuaqil.sch.id",
          email_sekolah: "info@smpibnuaqil.sch.id"
        }
      }
    );
    await Setting.updateMany(
      {
        pdf_margin_top: 15,
        pdf_margin_right: 15,
        pdf_margin_bottom: 15,
        pdf_margin_left: 15
      },
      {
        $set: {
          pdf_margin_top: 8,
          pdf_margin_right: 8,
          pdf_margin_bottom: 8,
          pdf_margin_left: 8
        }
      }
    );
    if (process.env.NODE_ENV === "production") {
      await Setting.updateMany(
        { dapodik_use_simulator: true },
        { $set: { dapodik_use_simulator: false } }
      );
    }
    return;
  }
  const defaultPass = process.env.DEFAULT_USER_PASSWORD?.trim() || "erapor123";
  const passwordHash = await bcrypt.hash(defaultPass, 10);
  await Setting.create({
    nama_sekolah: "SMP IBNU AQIL",
    alamat: "Jl. Lingkar Laladon No. 256, Laladon, Kec. Ciomas, Kab. Bogor, Jawa Barat 16610",
    npsn: "20231072",
    status_akreditasi: "Terakreditasi A",
    kontak: "(0251) 8632104 \xB7 info@smpibnuaqil.sch.id",
    email_sekolah: "info@smpibnuaqil.sch.id",
    nama_kepsek: "ADE IRAWAN",
    nip_kepsek: "197504122000031004",
    gelar_kepsek: "S.Pd.I",
    default_password: defaultPass,
    dapodik_ip: process.env.NODE_ENV === "production" ? "" : "127.0.0.1",
    dapodik_port: "5774",
    dapodik_token: process.env.NODE_ENV === "production" ? "" : "dapodik-ws-token-2025",
    dapodik_use_simulator: process.env.NODE_ENV !== "production",
    tempat_cetak: "Ciomas",
    titimangsa: "20 Oktober 2025",
    temp_cleanup_minutes: 30,
    ekskul_input_by: "walikelas",
    pdf_margin_top: 8,
    pdf_margin_right: 8,
    pdf_margin_bottom: 8,
    pdf_margin_left: 8
  });
  const adminUser = await User.create({
    username: "administrator",
    password: passwordHash,
    role: "admin",
    nama_lengkap: "ADMINISTRATOR SISTEM",
    nip: "198801012015021001",
    gelar: "S.Kom",
    is_dapodik: false,
    is_active: true
  });
  const kurikulumUser = await User.create({
    username: "sitirahmawati",
    password: passwordHash,
    role: "kurikulum",
    nama_lengkap: "SITI RAHMAWATI",
    nip: "198305142008012005",
    nuptk: "4846761662300012",
    gelar: "M.Pd",
    is_dapodik: true,
    is_active: true
  });
  await User.create({
    username: "koordinatorekskul",
    password: passwordHash,
    role: "koordinator_ekskul",
    nama_lengkap: "RAHMAT FAUZI",
    nip: "198702102015021002",
    gelar: "S.Pd",
    is_dapodik: false,
    is_active: true
  });
  const wali4A = await User.create({
    username: "agamabdilahsaputra",
    password: passwordHash,
    role: "wali_kelas",
    nama_lengkap: "AGAM ABDILAH SAPUTRA",
    nip: "199108172019031008",
    nuptk: "7149769670130043",
    gelar: "S.Pd",
    is_dapodik: true,
    is_active: true
  });
  const wali4B = await User.create({
    username: "dewilestari",
    password: passwordHash,
    role: "wali_kelas",
    nama_lengkap: "DEWI LESTARI",
    nip: "198911222014022003",
    nuptk: "6454767668230022",
    gelar: "S.Pd",
    is_dapodik: true,
    is_active: true
  });
  const guruAgama = await User.create({
    username: "nurulhidayah",
    password: passwordHash,
    role: "guru",
    nama_lengkap: "NURUL HIDAYAH",
    nip: "199003102020122011",
    nuptk: "3642768669230051",
    gelar: "S.Pd.I",
    is_dapodik: true,
    is_active: true
  });
  const guruPjok = await User.create({
    username: "budisantoso",
    password: passwordHash,
    role: "guru",
    nama_lengkap: "BUDI SANTOSO",
    nip: "",
    nuptk: "",
    gelar: "S.Pd",
    is_dapodik: false,
    is_active: true
  });
  const pStsGanjil = await Period.create({
    tahun_ajaran: "2025/2026",
    semester: "Ganjil",
    type: "STS",
    titimangsa: "20 Oktober 2025",
    is_active: true
  });
  const pAsasGanjil = await Period.create({
    tahun_ajaran: "2025/2026",
    semester: "Ganjil",
    type: "ASAS",
    titimangsa: "19 Desember 2025",
    is_active: false
  });
  await Period.create({
    tahun_ajaran: "2025/2026",
    semester: "Genap",
    type: "STS",
    titimangsa: "23 Maret 2026",
    is_active: false
  });
  await Period.create({
    tahun_ajaran: "2025/2026",
    semester: "Genap",
    type: "ASAS",
    titimangsa: "19 Juni 2026",
    is_active: false
  });
  const kelas4A = await ClassModel.create({
    nama_kelas: "Kelas 7A",
    tingkat: 7,
    wali_kelas_id: wali4A._id,
    dapodik_id: "dapodik-rombel-7a"
  });
  const kelas4B = await ClassModel.create({
    nama_kelas: "Kelas 7B",
    tingkat: 7,
    wali_kelas_id: wali4B._id,
    dapodik_id: "dapodik-rombel-7b"
  });
  const murid4A = await Student.insertMany([
    { nisn: "0124829101", nis: "252607001", nama: "ADITYA PRATAMA", jk: "L", kelas_id: kelas4A._id, dapodik_id: "dap-s-01" },
    { nisn: "0124829102", nis: "252607002", nama: "AISYAH PUTRI RAMADHANI", jk: "P", kelas_id: kelas4A._id, dapodik_id: "dap-s-02" },
    { nisn: "0124829103", nis: "252607003", nama: "BAGAS KURNIAWAN", jk: "L", kelas_id: kelas4A._id, dapodik_id: "dap-s-03" },
    { nisn: "0124829104", nis: "252607004", nama: "CHELSEA ANINDYA", jk: "P", kelas_id: kelas4A._id, dapodik_id: "dap-s-04" },
    { nisn: "0124829105", nis: "252607005", nama: "DANISH ARKANANTA", jk: "L", kelas_id: kelas4A._id, dapodik_id: "dap-s-05" },
    { nisn: "0124829106", nis: "252607006", nama: "FATIMAH AZZAHRA", jk: "P", kelas_id: kelas4A._id, dapodik_id: "dap-s-06" }
  ]);
  await Student.insertMany([
    { nisn: "0124829201", nis: "252607007", nama: "GILANG RAMADHAN", jk: "L", kelas_id: kelas4B._id, dapodik_id: "dap-s-07" },
    { nisn: "0124829202", nis: "252607008", nama: "HANIFAH ZAHRA", jk: "P", kelas_id: kelas4B._id, dapodik_id: "dap-s-08" },
    { nisn: "0124829203", nis: "252607009", nama: "IQBAL MAULANA", jk: "L", kelas_id: kelas4B._id, dapodik_id: "dap-s-09" },
    { nisn: "0124829204", nis: "252607010", nama: "KEYSHA SALSABILA", jk: "P", kelas_id: kelas4B._id, dapodik_id: "dap-s-10" }
  ]);
  const pai = await Subject.create({ nama_mapel: "Pendidikan Agama Islam dan Budi Pekerti", kode_mapel: "PAI", kelompok: "", is_mulok: false, kkm: 75, format_nilai: "angka", urutan: 1, is_dapodik: true });
  const ppkn = await Subject.create({ nama_mapel: "Pendidikan Pancasila", kode_mapel: "PPKN", kelompok: "", is_mulok: false, kkm: 75, format_nilai: "angka", urutan: 2, is_dapodik: true });
  const bindo = await Subject.create({ nama_mapel: "Bahasa Indonesia", kode_mapel: "BIND", kelompok: "", is_mulok: false, kkm: 75, format_nilai: "angka", urutan: 3, is_dapodik: true });
  const mtk = await Subject.create({ nama_mapel: "Matematika", kode_mapel: "MTK", kelompok: "", is_mulok: false, kkm: 72, format_nilai: "angka", urutan: 4, is_dapodik: true });
  const ipas = await Subject.create({ nama_mapel: "Ilmu Pengetahuan Alam (IPA)", kode_mapel: "IPA", kelompok: "", is_mulok: false, kkm: 75, format_nilai: "angka", urutan: 5, is_dapodik: true });
  const ips = await Subject.create({ nama_mapel: "Ilmu Pengetahuan Sosial (IPS)", kode_mapel: "IPS", kelompok: "", is_mulok: false, kkm: 75, format_nilai: "angka", urutan: 6, is_dapodik: true });
  const bing = await Subject.create({ nama_mapel: "Bahasa Inggris", kode_mapel: "BING", kelompok: "", is_mulok: false, kkm: 75, format_nilai: "angka", urutan: 7, is_dapodik: true });
  const pjok = await Subject.create({ nama_mapel: "Pendidikan Jasmani, Olahraga, dan Kesehatan", kode_mapel: "PJOK", kelompok: "", is_mulok: false, kkm: 75, format_nilai: "angka", urutan: 8, is_dapodik: true });
  const seni = await Subject.create({ nama_mapel: "Seni Budaya", kode_mapel: "SENI", kelompok: "", is_mulok: false, kkm: 75, format_nilai: "angka", urutan: 9, is_dapodik: true });
  const inf = await Subject.create({ nama_mapel: "Informatika", kode_mapel: "INF", kelompok: "", is_mulok: false, kkm: 75, format_nilai: "angka", urutan: 10, is_dapodik: true });
  const pkka = await Subject.create({
    nama_mapel: "PKKA (Praktik Ibadah & Akhlak)",
    kode_mapel: "PKKA",
    kelompok: "Mulok",
    is_mulok: true,
    kkm: 75,
    format_nilai: "angka",
    urutan: 9,
    is_dapodik: false,
    sub_mapel: [
      { nama_sub: "Adzan dan Iqomah", kkm: 75, format_nilai: "angka" },
      { nama_sub: "Shalat Dhuha", kkm: 75, format_nilai: "angka" },
      { nama_sub: "Shalat Jama' Qashar", kkm: 75, format_nilai: "angka" }
    ]
  });
  const btq = await Subject.create({
    nama_mapel: "Baca Tulis Al-Qur'an (IQRO)",
    kode_mapel: "BTQ",
    kelompok: "Mulok",
    is_mulok: true,
    kkm: 75,
    format_nilai: "level",
    urutan: 10,
    is_dapodik: false
  });
  const bSunda = await Subject.create({
    nama_mapel: "Bahasa Sunda",
    kode_mapel: "BSND",
    kelompok: "Mulok",
    is_mulok: true,
    kkm: 72,
    format_nilai: "angka",
    urutan: 11,
    is_dapodik: false
  });
  await TeacherSubject.insertMany([
    { guru_id: guruAgama._id, mapel_id: pai._id, kelas_id: kelas4A._id },
    { guru_id: guruAgama._id, mapel_id: pai._id, kelas_id: kelas4B._id },
    { guru_id: guruAgama._id, mapel_id: pkka._id, kelas_id: kelas4A._id },
    { guru_id: guruAgama._id, mapel_id: pkka._id, kelas_id: kelas4B._id },
    { guru_id: guruAgama._id, mapel_id: btq._id, kelas_id: kelas4A._id },
    { guru_id: wali4A._id, mapel_id: ppkn._id, kelas_id: kelas4A._id },
    { guru_id: wali4A._id, mapel_id: bindo._id, kelas_id: kelas4A._id },
    { guru_id: wali4A._id, mapel_id: mtk._id, kelas_id: kelas4A._id },
    { guru_id: wali4A._id, mapel_id: ipas._id, kelas_id: kelas4A._id },
    { guru_id: wali4A._id, mapel_id: ips._id, kelas_id: kelas4A._id },
    { guru_id: wali4A._id, mapel_id: seni._id, kelas_id: kelas4A._id },
    { guru_id: wali4A._id, mapel_id: bSunda._id, kelas_id: kelas4A._id },
    { guru_id: guruPjok._id, mapel_id: pjok._id, kelas_id: kelas4A._id },
    { guru_id: guruPjok._id, mapel_id: pjok._id, kelas_id: kelas4B._id },
    { guru_id: kurikulumUser._id, mapel_id: bing._id, kelas_id: kelas4A._id },
    { guru_id: kurikulumUser._id, mapel_id: inf._id, kelas_id: kelas4A._id },
    { guru_id: wali4B._id, mapel_id: bindo._id, kelas_id: kelas4B._id },
    { guru_id: wali4B._id, mapel_id: mtk._id, kelas_id: kelas4B._id }
  ]);
  const seededEkskuls = await EkskulList.insertMany([
    { nama_ekskul: "Pramuka", pembina: "Agam Abdilah Saputra, S.Pd", pembina_id: wali4A._id },
    { nama_ekskul: "Paskibra", pembina: "Budi Santoso, S.Pd", pembina_id: guruPjok._id },
    { nama_ekskul: "Marawis / Hadroh", pembina: "Nurul Hidayah, S.Pd.I", pembina_id: guruAgama._id },
    { nama_ekskul: "Futsal", pembina: "Budi Santoso, S.Pd", pembina_id: guruPjok._id },
    { nama_ekskul: "Seni Tari Tradisional", pembina: "Dewi Lestari, S.Pd", pembina_id: wali4B._id }
  ]);
  const pramukaDoc = seededEkskuls[0];
  const marawisDoc = seededEkskuls[2];
  await EkskulGradeDesc.insertMany([
    {
      ekskul_id: pramukaDoc._id,
      nilai: "A",
      deskripsi: "Sangat aktif, disiplin, dan mampu memimpin regu dalam kegiatan kepramukaan, PBB, serta tali-temali."
    },
    {
      ekskul_id: pramukaDoc._id,
      nilai: "B",
      deskripsi: "Aktif mengikuti latihan rutin Pramuka serta mampu bekerja sama dengan baik dalam kegiatan kelompok."
    },
    {
      ekskul_id: marawisDoc._id,
      nilai: "A",
      deskripsi: "Sangat terampil memainkan instrumen marawis dengan kekompakan irama yang sangat baik."
    },
    {
      ekskul_id: marawisDoc._id,
      nilai: "B",
      deskripsi: "Disiplin berlatih dan mampu mengikuti irama tabuhan dasar marawis bersama tim."
    }
  ]);
  const regularMapels = [pai, ppkn, bindo, mtk, ipas, ips, bing, pjok, seni, inf, bSunda];
  const sampleScores = [88, 84, 86, 82, 85, 84, 81, 90, 87, 86, 84];
  const capaianTemplates = {
    PAI: "Ananda menunjukkan pemahaman sangat baik dalam materi adab dan tata cara ibadah harian.",
    PPKN: "Ananda mampu menerapkan nilai-nilai Pancasila dalam kerja sama kelompok di kelas.",
    BIND: "Ananda terampil membaca pemahaman dan menulis teks narasi secara runtut.",
    MTK: "Ananda menguasai operasi hitung bilangan bulat dan aljabar dasar dengan ketelitian baik.",
    IPA: "Ananda aktif melakukan pengamatan ilmiah dan mampu mempresentasikan hasil percobaan.",
    IPS: "Ananda memahami interaksi sosial dan keragaman kondisi geografis Indonesia dengan baik.",
    BING: "Ananda mampu mengenali kosakata dasar dan melakukan percakapan sederhana.",
    PJOK: "Ananda menunjukkan koordinasi gerak dasar dan sportivitas yang sangat baik saat praktik.",
    SENI: "Ananda kreatif dalam berkarya seni rupa dan percaya diri saat tampil.",
    INF: "Ananda terampil menggunakan perangkat lunak perkantoran dan berpikir komputasional.",
    BSND: "Ananda terampil menggunakan unggah-ungguh basa Sunda dalam percakapan sehari-hari."
  };
  const gradeDocs = [];
  murid4A.forEach((student, sIdx) => {
    regularMapels.forEach((subj, mIdx) => {
      const score = Math.min(98, Math.max(72, sampleScores[mIdx] + (sIdx % 4 - 1) * 3));
      gradeDocs.push({
        student_id: student._id,
        period_id: pStsGanjil._id,
        subject_id: subj._id,
        sub_subject_id: null,
        nilai_angka: score,
        nilai_huruf: "",
        predikat: hitungPredikat(score, "", subj.kkm, "angka"),
        terbilang: angkaKeTerbilang(score),
        capaian_kompetensi: capaianTemplates[subj.kode_mapel || "PAI"] || "Menunjukkan perkembangan belajar yang baik."
      });
    });
    const iqroLevel = sIdx % 2 === 0 ? "IQRO 5" : "IQRO 4";
    gradeDocs.push({
      student_id: student._id,
      period_id: pStsGanjil._id,
      subject_id: btq._id,
      sub_subject_id: null,
      nilai_angka: null,
      nilai_huruf: iqroLevel,
      predikat: hitungPredikat(null, iqroLevel, btq.kkm, "level"),
      terbilang: iqroLevel,
      capaian_kompetensi: `Mampu membaca ${iqroLevel} dengan makhraj dan kelancaran yang baik.`
    });
    gradeDocs.push({
      student_id: student._id,
      period_id: pAsasGanjil._id,
      subject_id: btq._id,
      sub_subject_id: null,
      nilai_angka: null,
      nilai_huruf: sIdx % 2 === 0 ? "IQRO 6" : "IQRO 5",
      predikat: hitungPredikat(null, sIdx % 2 === 0 ? "IQRO 6" : "IQRO 5", btq.kkm, "level"),
      terbilang: sIdx % 2 === 0 ? "IQRO 6" : "IQRO 5",
      capaian_kompetensi: "Lancar membaca dengan tartil."
    });
    pkka.sub_mapel.forEach((sub, subIdx) => {
      const val = 82 + (sIdx + subIdx) % 5 * 3;
      gradeDocs.push({
        student_id: student._id,
        period_id: pAsasGanjil._id,
        subject_id: pkka._id,
        sub_subject_id: sub._id,
        nilai_angka: val,
        nilai_huruf: "",
        predikat: hitungPredikat(val, "", sub.kkm, "angka"),
        terbilang: angkaKeTerbilang(val),
        capaian_kompetensi: "Terampil mempraktikkan tata cara ibadah sesuai tuntunan."
      });
    });
    const sundaVal = 80 + sIdx % 4 * 3;
    gradeDocs.push({
      student_id: student._id,
      period_id: pAsasGanjil._id,
      subject_id: bSunda._id,
      sub_subject_id: null,
      nilai_angka: sundaVal,
      nilai_huruf: "",
      predikat: hitungPredikat(sundaVal, "", bSunda.kkm, "angka"),
      terbilang: angkaKeTerbilang(sundaVal),
      capaian_kompetensi: "Memahami kosakata dan aksara Sunda dasar."
    });
  });
  await Grade.insertMany(gradeDocs);
  for (const [idx, student] of murid4A.entries()) {
    for (const p of [pStsGanjil, pAsasGanjil]) {
      await Attendance.create({
        student_id: student._id,
        period_id: p._id,
        sakit: idx === 1 ? 1 : 0,
        izin: idx === 2 ? 2 : 0,
        tanpa_keterangan: 0
      });
      await Extracurricular.create({
        student_id: student._id,
        period_id: p._id,
        nama_ekskul: "Pramuka",
        keterangan: "Sangat baik, aktif mengikuti latihan baris-berbaris dan tali-temali."
      });
      if (idx % 2 === 0) {
        await Extracurricular.create({
          student_id: student._id,
          period_id: p._id,
          nama_ekskul: "Marawis / Hadroh",
          keterangan: "Baik, disiplin berlatih kekompakan tabuhan."
        });
      }
      await HomeroomNote.create({
        student_id: student._id,
        period_id: p._id,
        catatan: idx % 2 === 0 ? "Pertahankan semangat belajar dan kedisiplinan selama di kelas. Terus asah ketelitian dalam mengerjakan latihan." : "Perkembangan belajar sudah baik. Tingkatkan kepercayaan diri saat berdiskusi bersama teman sekelas."
      });
    }
  }
  console.log(
    `[SEED] Data awal berhasil dibuat (Admin: ${adminUser.username}, Kurikulum: ${kurikulumUser.username}, Wali Kelas: ${wali4A.username}, Guru: ${guruAgama.username}).`
  );
}

// server/routes.ts
import fs3 from "fs";
import path4 from "path";
import bcrypt3 from "bcryptjs";
import mongoose3 from "mongoose";
import multer from "multer";
import { Router } from "express";

// server/ai.ts
import { GoogleGenAI } from "@google/genai";
var GeminiServiceError = class extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = "GeminiServiceError";
    this.statusCode = statusCode;
  }
};
var GEMINI_TEXT_MODEL = "gemini-3.5-flash-lite";
var cachedClient = null;
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiServiceError(
      503,
      "GEMINI_API_KEY belum dikonfigurasi pada Secrets server (Settings > Secrets atau file .env lokal)."
    );
  }
  if (!cachedClient || cachedClient.apiKey !== apiKey) {
    cachedClient = {
      apiKey,
      client: new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } }
      })
    };
  }
  return cachedClient.client;
}
function extractInteractionText(interaction) {
  if (!interaction || typeof interaction !== "object") return "";
  const obj = interaction;
  if (typeof obj.output_text === "string" && obj.output_text.trim()) {
    return obj.output_text.trim();
  }
  if (Array.isArray(obj.steps)) {
    const parts = [];
    for (const step of obj.steps) {
      if (step && step.type === "model_output" && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block && block.type === "text" && typeof block.text === "string") {
            parts.push(block.text);
          }
        }
      }
    }
    return parts.join("").trim();
  }
  return "";
}
function stripCodeFences(raw) {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }
  return trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
}
function parseGeminiJson(rawText, expectedType) {
  const cleaned = stripCodeFences(rawText);
  if (!cleaned) {
    throw new GeminiServiceError(502, "Gemini mengembalikan respons kosong. Silakan coba lagi.");
  }
  const tryParse = (candidate) => {
    try {
      return JSON.parse(candidate);
    } catch {
      return void 0;
    }
  };
  let parsed = tryParse(cleaned);
  if (parsed === void 0) {
    const startChar = expectedType === "array" ? "[" : "{";
    const endChar = expectedType === "array" ? "]" : "}";
    const firstIdx = cleaned.indexOf(startChar);
    const lastIdx = cleaned.lastIndexOf(endChar);
    if (firstIdx !== -1 && lastIdx > firstIdx) {
      parsed = tryParse(cleaned.slice(firstIdx, lastIdx + 1));
    }
  }
  if (parsed === void 0) {
    const altStart = cleaned.indexOf(expectedType === "array" ? "{" : "[");
    const altEnd = cleaned.lastIndexOf(expectedType === "array" ? "}" : "]");
    if (altStart !== -1 && altEnd > altStart) {
      parsed = tryParse(cleaned.slice(altStart, altEnd + 1));
    }
  }
  if (parsed === void 0) {
    throw new GeminiServiceError(502, "Format respons Gemini tidak valid (bukan JSON). Silakan coba lagi.");
  }
  if (expectedType === "array") {
    if (Array.isArray(parsed)) {
      return parsed;
    }
    if (parsed && typeof parsed === "object") {
      for (const val of Object.values(parsed)) {
        if (Array.isArray(val)) {
          return val;
        }
      }
    }
    throw new GeminiServiceError(502, "Format daftar respons Gemini tidak sesuai. Silakan coba lagi.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new GeminiServiceError(502, "Format objek respons Gemini tidak sesuai. Silakan coba lagi.");
  }
  return parsed;
}
function getUpstreamErrorDetails(err) {
  if (err instanceof GeminiServiceError) {
    return {
      status: err.statusCode,
      message: err.message,
      retryable: err.statusCode === 502 || err.statusCode === 503 || err.statusCode === 429
    };
  }
  const rawMsg = err instanceof Error ? err.message : String(err || "Kesalahan tidak diketahui");
  const anyErr = err;
  const numericStatus = Number(anyErr?.status || anyErr?.statusCode || 0);
  const lower = rawMsg.toLowerCase();
  if (numericStatus === 400 && (lower.includes("api_key_invalid") || lower.includes("api key") || lower.includes("invalid argument"))) {
    return {
      status: 400,
      message: "API key Gemini tidak valid atau permintaan ditolak. Periksa GEMINI_API_KEY di Settings > Secrets atau .env.",
      retryable: false
    };
  }
  if (numericStatus === 403 || lower.includes("permission_denied") || lower.includes("api_key_invalid")) {
    return {
      status: 403,
      message: "Akses Gemini ditolak (API key tidak valid/terbatas). Periksa GEMINI_API_KEY di Settings > Secrets atau .env.",
      retryable: false
    };
  }
  if (numericStatus === 404 || lower.includes("not_found")) {
    return {
      status: 502,
      message: `Model atau endpoint Gemini tidak ditemukan (${GEMINI_TEXT_MODEL}).`,
      retryable: false
    };
  }
  if (numericStatus === 429 || lower.includes("resource_exhausted") || lower.includes("rate limit") || lower.includes("quota")) {
    return {
      status: 429,
      message: "Batas kuota/rate limit Gemini API tercapai (429). Tunggu beberapa saat atau gunakan kunci API berbayar di Settings > Secrets.",
      retryable: true
    };
  }
  if (numericStatus >= 500 || lower.includes("fetch failed") || lower.includes("etimedout") || lower.includes("econnreset") || lower.includes("enotfound") || lower.includes("socket") || lower.includes("network") || lower.includes("timeout")) {
    return {
      status: 502,
      message: `Koneksi ke layanan Gemini gagal atau terputus (${rawMsg}). Periksa koneksi internet server.`,
      retryable: true
    };
  }
  return {
    status: numericStatus >= 400 && numericStatus < 600 ? numericStatus : 502,
    message: rawMsg || "Gagal memproses permintaan Gemini.",
    retryable: numericStatus === 0
  };
}
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
async function runGeminiWithRetry(label, operation, maxAttempts = 3) {
  const ai = getGeminiClient();
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation(ai);
    } catch (err) {
      lastError = err;
      const info = getUpstreamErrorDetails(err);
      console.error(`[GEMINI:${label}] Attempt ${attempt}/${maxAttempts} failed (${info.status}):`, info.message);
      if (!info.retryable || attempt >= maxAttempts) {
        throw new GeminiServiceError(info.status, info.message);
      }
      const delayMs = 700 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 250);
      await sleep(delayMs);
    }
  }
  const fallback = getUpstreamErrorDetails(lastError);
  throw new GeminiServiceError(fallback.status, fallback.message);
}
function getGeminiHttpError(err, defaultMessage) {
  const info = getUpstreamErrorDetails(err);
  return {
    status: info.status || 502,
    message: info.message || defaultMessage
  };
}

// server/routes.ts
import * as XLSX2 from "xlsx";

// server/auth.ts
import crypto from "crypto";
import jwt from "jsonwebtoken";
var RUNTIME_JWT_FALLBACK = crypto.randomBytes(32).toString("hex");
function getJwtSecret() {
  return process.env.JWT_SECRET?.trim() || RUNTIME_JWT_FALLBACK;
}
function signAuthToken(payload) {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: "12h" });
}
async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ error: "Sesi login tidak ditemukan. Silakan masuk terlebih dahulu." });
      return;
    }
    const token = authHeader.slice(7).trim();
    const decoded = jwt.verify(token, getJwtSecret());
    const user = await User.findById(decoded.id).select("-password");
    if (!user || !user.is_active) {
      res.status(401).json({ error: "Akun tidak aktif atau tidak ditemukan." });
      return;
    }
    const [homeroomClasses, teacherAssigns] = await Promise.all([
      ClassModel.find({ wali_kelas_id: user._id, is_active: true }).select("_id"),
      TeacherSubject.find({ guru_id: user._id }).populate("mapel_id", "is_mulok kelompok")
    ]);
    const hasMulokAssignment = teacherAssigns.some((a) => {
      const m = a.mapel_id;
      return Boolean(m && (m.is_mulok || m.kelompok === "Mulok"));
    });
    req.user = {
      id: String(user._id),
      username: user.username,
      role: user.role,
      nama_lengkap: user.nama_lengkap,
      gelar: user.gelar || "",
      nip: user.nip || "",
      nuptk: user.nuptk || "",
      ttd_path: user.ttd_path || "",
      homeroomClassIds: homeroomClasses.map((c) => String(c._id)),
      hasMulokAssignment
    };
    next();
  } catch {
    res.status(401).json({ error: "Token sesi tidak valid atau sudah kedaluwarsa." });
  }
}
function requireRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ error: "Autentikasi diperlukan." });
      return;
    }
    const isHomeroomGuru = req.user.role === "guru" && req.user.homeroomClassIds.length > 0;
    if (allowedRoles.includes(req.user.role) || allowedRoles.includes("wali_kelas") && isHomeroomGuru) {
      next();
      return;
    }
    res.status(403).json({ error: "Anda tidak memiliki hak akses untuk fitur ini." });
  };
}

// server/dapodik.ts
import bcrypt2 from "bcryptjs";
var SIMULATED_DAPODIK_DATA = {
  classes: [
    { rombongan_belajar_id: "dapodik-rombel-7a", nama: "Kelas 7A", tingkat_pendidikan_id: 7, ptk_id: "dap-gtk-1" },
    { rombongan_belajar_id: "dapodik-rombel-7b", nama: "Kelas 7B", tingkat_pendidikan_id: 7, ptk_id: "dap-gtk-2" },
    { rombongan_belajar_id: "dapodik-rombel-8a", nama: "Kelas 8A", tingkat_pendidikan_id: 8, ptk_id: "dap-gtk-4" }
  ],
  gtk: [
    { ptk_id: "dap-gtk-1", nama: "AGAM ABDILAH SAPUTRA", nip: "199108172019031008", nuptk: "7149769670130043", jenis_ptk: "Guru Mapel" },
    { ptk_id: "dap-gtk-2", nama: "DEWI LESTARI", nip: "198911222014022003", nuptk: "6454767668230022", jenis_ptk: "Guru Mapel" },
    { ptk_id: "dap-gtk-3", nama: "NURUL HIDAYAH", nip: "199003102020122011", nuptk: "3642768669230051", jenis_ptk: "Guru Mapel" },
    { ptk_id: "dap-gtk-4", nama: "HENDRA WIJAYA", nip: "198706152015031002", nuptk: "5947765666130019", jenis_ptk: "Guru Mapel" }
  ],
  students: [
    { peserta_didik_id: "dap-s-01", nisn: "0124829101", nipd: "252607001", nama: "ADITYA PRATAMA", jenis_kelamin: "L", rombongan_belajar_id: "dapodik-rombel-7a", nama_rombel: "Kelas 7A", tingkat_pendidikan_id: 7 },
    { peserta_didik_id: "dap-s-02", nisn: "0124829102", nipd: "252607002", nama: "AISYAH PUTRI RAMADHANI", jenis_kelamin: "P", rombongan_belajar_id: "dapodik-rombel-7a", nama_rombel: "Kelas 7A", tingkat_pendidikan_id: 7 },
    { peserta_didik_id: "dap-s-03", nisn: "0124829103", nipd: "252607003", nama: "BAGAS KURNIAWAN", jenis_kelamin: "L", rombongan_belajar_id: "dapodik-rombel-7a", nama_rombel: "Kelas 7A", tingkat_pendidikan_id: 7 },
    { peserta_didik_id: "dap-s-04", nisn: "0124829104", nipd: "252607004", nama: "CHELSEA ANINDYA", jenis_kelamin: "P", rombongan_belajar_id: "dapodik-rombel-7a", nama_rombel: "Kelas 7A", tingkat_pendidikan_id: 7 },
    { peserta_didik_id: "dap-s-05", nisn: "0124829105", nipd: "252607005", nama: "DANISH ARKANANTA", jenis_kelamin: "L", rombongan_belajar_id: "dapodik-rombel-7a", nama_rombel: "Kelas 7A", tingkat_pendidikan_id: 7 },
    { peserta_didik_id: "dap-s-06", nisn: "0124829106", nipd: "252607006", nama: "FATIMAH AZZAHRA", jenis_kelamin: "P", rombongan_belajar_id: "dapodik-rombel-7a", nama_rombel: "Kelas 7A", tingkat_pendidikan_id: 7 },
    { peserta_didik_id: "dap-s-07", nisn: "0124829201", nipd: "252607007", nama: "GILANG RAMADHAN", jenis_kelamin: "L", rombongan_belajar_id: "dapodik-rombel-7b", nama_rombel: "Kelas 7B", tingkat_pendidikan_id: 7 },
    { peserta_didik_id: "dap-s-08", nisn: "0124829202", nipd: "252607008", nama: "HANIFAH ZAHRA", jenis_kelamin: "P", rombongan_belajar_id: "dapodik-rombel-7b", nama_rombel: "Kelas 7B", tingkat_pendidikan_id: 7 },
    { peserta_didik_id: "dap-s-09", nisn: "0124829203", nipd: "252607009", nama: "IQBAL MAULANA", jenis_kelamin: "L", rombongan_belajar_id: "dapodik-rombel-7b", nama_rombel: "Kelas 7B", tingkat_pendidikan_id: 7 },
    { peserta_didik_id: "dap-s-10", nisn: "0124829204", nipd: "252607010", nama: "KEYSHA SALSABILA", jenis_kelamin: "P", rombongan_belajar_id: "dapodik-rombel-7b", nama_rombel: "Kelas 7B", tingkat_pendidikan_id: 7 },
    { peserta_didik_id: "dap-s-11", nisn: "0113901001", nipd: "242508001", nama: "MUHAMMAD RIZKY FAUZAN", jenis_kelamin: "L", rombongan_belajar_id: "dapodik-rombel-8a", nama_rombel: "Kelas 8A", tingkat_pendidikan_id: 8 },
    { peserta_didik_id: "dap-s-12", nisn: "0113901002", nipd: "242508002", nama: "NADIRA KHAIRUNNISA", jenis_kelamin: "P", rombongan_belajar_id: "dapodik-rombel-8a", nama_rombel: "Kelas 8A", tingkat_pendidikan_id: 8 },
    { peserta_didik_id: "dap-s-13", nisn: "0113901003", nipd: "242508003", nama: "RAFAEL ADRIANSYAH", jenis_kelamin: "L", rombongan_belajar_id: "dapodik-rombel-8a", nama_rombel: "Kelas 8A", tingkat_pendidikan_id: 8 },
    { peserta_didik_id: "dap-s-14", nisn: "0113901004", nipd: "242508004", nama: "ZAHIRA PUTRI AULIA", jenis_kelamin: "P", rombongan_belajar_id: "dapodik-rombel-8a", nama_rombel: "Kelas 8A", tingkat_pendidikan_id: 8 }
  ],
  subjects: [
    { kode: "PAI", nama: "Pendidikan Agama Islam dan Budi Pekerti", kelompok: "" },
    { kode: "PPKN", nama: "Pendidikan Pancasila", kelompok: "" },
    { kode: "BIND", nama: "Bahasa Indonesia", kelompok: "" },
    { kode: "MTK", nama: "Matematika", kelompok: "" },
    { kode: "IPA", nama: "Ilmu Pengetahuan Alam (IPA)", kelompok: "" },
    { kode: "IPS", nama: "Ilmu Pengetahuan Sosial (IPS)", kelompok: "" },
    { kode: "BING", nama: "Bahasa Inggris", kelompok: "" },
    { kode: "PJOK", nama: "Pendidikan Jasmani, Olahraga, dan Kesehatan", kelompok: "" },
    { kode: "SENI", nama: "Seni Budaya", kelompok: "" },
    { kode: "INF", nama: "Informatika", kelompok: "" }
  ],
  pembelajaran: [
    { ptk_id: "dap-gtk-1", kode: "PPKN", rombongan_belajar_id: "dapodik-rombel-7a" },
    { ptk_id: "dap-gtk-1", kode: "BIND", rombongan_belajar_id: "dapodik-rombel-7a" },
    { ptk_id: "dap-gtk-1", kode: "MTK", rombongan_belajar_id: "dapodik-rombel-7a" },
    { ptk_id: "dap-gtk-1", kode: "IPA", rombongan_belajar_id: "dapodik-rombel-7a" },
    { ptk_id: "dap-gtk-1", kode: "IPS", rombongan_belajar_id: "dapodik-rombel-7a" },
    { ptk_id: "dap-gtk-1", kode: "SENI", rombongan_belajar_id: "dapodik-rombel-7a" },
    { ptk_id: "dap-gtk-2", kode: "PPKN", rombongan_belajar_id: "dapodik-rombel-7b" },
    { ptk_id: "dap-gtk-2", kode: "BIND", rombongan_belajar_id: "dapodik-rombel-7b" },
    { ptk_id: "dap-gtk-2", kode: "MTK", rombongan_belajar_id: "dapodik-rombel-7b" },
    { ptk_id: "dap-gtk-3", kode: "PAI", rombongan_belajar_id: "dapodik-rombel-7a" },
    { ptk_id: "dap-gtk-3", kode: "PAI", rombongan_belajar_id: "dapodik-rombel-7b" },
    { ptk_id: "dap-gtk-3", kode: "PAI", rombongan_belajar_id: "dapodik-rombel-8a" },
    { ptk_id: "dap-gtk-4", kode: "PPKN", rombongan_belajar_id: "dapodik-rombel-8a" },
    { ptk_id: "dap-gtk-4", kode: "BIND", rombongan_belajar_id: "dapodik-rombel-8a" },
    { ptk_id: "dap-gtk-4", kode: "MTK", rombongan_belajar_id: "dapodik-rombel-8a" },
    { ptk_id: "dap-gtk-4", kode: "IPA", rombongan_belajar_id: "dapodik-rombel-8a" }
  ]
};
function cleanStr(val) {
  if (val === null || val === void 0) return "";
  return String(val).trim();
}
function sleep2(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function buildDapodikBaseUrl(ip, port) {
  const raw = cleanStr(ip);
  if (!raw) {
    throw new Error("URL / IP Address Dapodik wajib diisi.");
  }
  const hasExplicitProto = /^https?:\/\//i.test(raw);
  const candidate = hasExplicitProto ? raw : `http://${raw}`;
  try {
    const parsed = new URL(candidate);
    const hostname = parsed.hostname;
    if (!hostname || !/^[a-zA-Z0-9.-]+$/.test(hostname)) {
      throw new Error("Alamat IP/Host Dapodik tidak valid.");
    }
    const effectivePort = parsed.port || cleanStr(port) || "5774";
    const portNum = Number(effectivePort);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      throw new Error("Port Web Service Dapodik tidak valid (1-65535).");
    }
    const proto = parsed.protocol === "https:" ? "https" : "http";
    return `${proto}://${hostname}:${portNum}`;
  } catch (err) {
    if (err instanceof Error && err.message.includes("Dapodik")) throw err;
    throw new Error("Format URL / IP Address Dapodik tidak valid (contoh: http://127.0.0.1:5774).");
  }
}
async function fetchWithLocalhostFallback(url, init) {
  try {
    return await fetch(url.toString(), init);
  } catch (err) {
    if (url.hostname.toLowerCase() === "localhost") {
      const ipv4Url = new URL(url.toString());
      ipv4Url.hostname = "127.0.0.1";
      return await fetch(ipv4Url.toString(), init);
    }
    throw err;
  }
}
function parseDapodikJsonSafe(rawText) {
  const cleaned = rawText.replace(/^\uFEFF/, "").trim();
  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned);
  } catch {
    const firstObj = cleaned.indexOf("{");
    const firstArr = cleaned.indexOf("[");
    const startIdx = firstObj === -1 ? firstArr : firstArr === -1 ? firstObj : Math.min(firstObj, firstArr);
    const lastObj = cleaned.lastIndexOf("}");
    const lastArr = cleaned.lastIndexOf("]");
    const endIdx = Math.max(lastObj, lastArr);
    if (startIdx !== -1 && endIdx > startIdx) {
      try {
        return JSON.parse(cleaned.slice(startIdx, endIdx + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}
async function fetchDapodikRaw(baseUrl, endpoint, token, npsn, params) {
  const url = new URL(`/WebService/${endpoint}`, baseUrl);
  if (npsn) url.searchParams.set("npsn", npsn);
  if (typeof params?.start === "number") url.searchParams.set("start", String(params.start));
  if (typeof params?.limit === "number") url.searchParams.set("limit", String(params.limit));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6e4);
  try {
    const headers = { Accept: "application/json" };
    if (token.trim()) {
      headers.Authorization = `Bearer ${token.trim()}`;
    }
    const response = await fetchWithLocalhostFallback(url, {
      method: "GET",
      headers,
      signal: controller.signal
    });
    const rawText = await response.text();
    const parsed = parseDapodikJsonSafe(rawText);
    if (!response.ok) {
      const remoteMsg = parsed && typeof parsed === "object" && "message" in parsed && typeof parsed.message === "string" ? parsed.message.trim() : "";
      console.error(`[DAPODIK HTTP ${response.status}] ${url.toString()} -> ${rawText.slice(0, 400)}`);
      if (response.status === 500) {
        throw new Error(
          `Server Dapodik (${url.host}) mengembalikan status 500 pada ${endpoint}${remoteMsg ? `: ${remoteMsg}` : ""}. Pastikan NPSN (${npsn || "-"}) & Token benar, aplikasi Dapodik terbuka/tidak sedang sinkronisasi, dan coba restart layanan Dapodik.`
        );
      }
      throw new Error(
        `Dapodik merespons status ${response.status} pada ${endpoint}${remoteMsg ? `: ${remoteMsg}` : ""}.`
      );
    }
    if (parsed === null) {
      console.error(`[DAPODIK INVALID JSON] ${url.toString()} -> ${rawText.slice(0, 400)}`);
      throw new Error(`Respons Dapodik pada ${endpoint} bukan format JSON yang valid.`);
    }
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && "success" in parsed && parsed.success === false) {
      const remoteMsg = "message" in parsed && typeof parsed.message === "string" ? parsed.message.trim() : "Permintaan ditolak oleh Web Service Dapodik.";
      throw new Error(`Dapodik (${endpoint}): ${remoteMsg}`);
    }
    return parsed;
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Koneksi ke Dapodik pada ${endpoint} timeout (melebihi 60 detik).`);
    }
    const cause = err?.cause;
    if (err instanceof Error && cause && (cause.code || cause.message)) {
      const detail = [cause.code, cause.message].filter(Boolean).join(" - ");
      throw new Error(`Gagal menghubungi ${url.origin} (${endpoint}): ${detail}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
async function fetchDapodikSingleObject(baseUrl, endpoint, token, npsn) {
  const data = await fetchDapodikRaw(baseUrl, endpoint, token, npsn);
  if (!data) return null;
  if (Array.isArray(data)) return data[0] ?? null;
  if (typeof data === "object" && "rows" in data && data.rows) {
    return Array.isArray(data.rows) ? data.rows[0] ?? null : data.rows;
  }
  return data;
}
async function fetchDapodikPaginated(baseUrl, endpoint, token, npsn, getKey, onPageProgress) {
  const collected = [];
  const seenKeys = /* @__PURE__ */ new Set();
  let start = 0;
  let pageLimit = void 0;
  const maxPages = 200;
  for (let page = 0; page < maxPages; page++) {
    let rawData;
    const queryParams = page === 0 ? void 0 : pageLimit ? { start, limit: pageLimit } : { start };
    try {
      rawData = await fetchDapodikRaw(baseUrl, endpoint, token, npsn, queryParams);
    } catch (err) {
      if (page > 0 && pageLimit) {
        pageLimit = void 0;
        rawData = await fetchDapodikRaw(baseUrl, endpoint, token, npsn, { start });
      } else {
        throw err;
      }
    }
    const data = rawData;
    if (Array.isArray(data)) {
      onPageProgress?.(data.length, data.length);
      return data;
    }
    const pageRows = Array.isArray(data?.rows) ? data.rows : [];
    const totalResults = typeof data?.results === "number" ? data.results : pageRows.length;
    if (page === 0 && typeof data?.limit === "number" && data.limit > 0) {
      pageLimit = data.limit;
    } else if (page === 0 && pageRows.length > 0) {
      pageLimit = pageRows.length;
    }
    let addedThisPage = 0;
    for (const row of pageRows) {
      const key = getKey(row);
      if (key) {
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
      }
      collected.push(row);
      addedThisPage++;
    }
    onPageProgress?.(collected.length, totalResults);
    if (pageRows.length === 0 || addedThisPage === 0 || collected.length >= totalResults) {
      break;
    }
    start += pageRows.length;
    await sleep2(75);
  }
  return collected;
}
function formatDapodikSchoolAddress(s) {
  const parts = [];
  if (cleanStr(s.alamat_jalan)) parts.push(cleanStr(s.alamat_jalan));
  const rt = cleanStr(s.rt);
  const rw = cleanStr(s.rw);
  if (rt || rw) parts.push(`RT ${rt || "-"}/RW ${rw || "-"}`);
  if (cleanStr(s.desa_kelurahan)) parts.push(cleanStr(s.desa_kelurahan));
  if (cleanStr(s.kecamatan)) parts.push(cleanStr(s.kecamatan));
  if (cleanStr(s.kabupaten_kota)) parts.push(cleanStr(s.kabupaten_kota));
  if (cleanStr(s.provinsi)) parts.push(cleanStr(s.provinsi));
  if (cleanStr(s.kode_pos)) parts.push(cleanStr(s.kode_pos));
  return parts.join(", ");
}
async function pullFromDapodik(options) {
  const isProd = process.env.NODE_ENV === "production";
  const syncType = options?.syncType === "fresh" ? "fresh" : "sync";
  const defaultOrder = [
    "getSekolah",
    "getGtk",
    "getPesertaDidik",
    "getRombonganBelajar"
  ];
  const targetModules = Array.isArray(options?.modules) && options.modules.length > 0 ? options.modules : defaultOrder;
  const emit = options?.onProgress;
  const settings = await Setting.findOne();
  if (!settings) {
    throw new Error("Pengaturan sekolah belum diinisialisasi.");
  }
  const useSim = isProd ? false : typeof options?.forceSimulator === "boolean" ? options.forceSimulator : Boolean(settings.dapodik_use_simulator);
  let baseUrl = "";
  let token = "";
  let npsn = "";
  if (!useSim) {
    const rawIp = cleanStr(settings.dapodik_ip);
    token = cleanStr(settings.dapodik_token);
    npsn = cleanStr(settings.npsn);
    if (!rawIp || !token) {
      const msg = "Gagal: URL Dapodik atau Token Bearer wajib diisi!";
      emit?.({ stepId: targetModules[0], status: "error", progress: 100, detail: msg });
      throw new Error(msg);
    }
    if (!npsn) {
      const msg = "Gagal: NPSN Sekolah wajib diisi sebelum sinkronisasi!";
      emit?.({ stepId: targetModules[0], status: "error", progress: 100, detail: msg });
      throw new Error(msg);
    }
    try {
      baseUrl = buildDapodikBaseUrl(rawIp, settings.dapodik_port);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "URL Dapodik tidak valid.";
      emit?.({ stepId: targetModules[0], status: "error", progress: 100, detail: msg });
      throw new Error(msg);
    }
  }
  console.log("[DAPODIK SYNC START]", {
    mode: useSim ? "simulator" : "live",
    syncType,
    modules: targetModules,
    baseUrl: useSim ? "simulator" : baseUrl,
    npsn: useSim ? "simulator" : npsn
  });
  const defaultPass = settings.default_password || "erapor123";
  const defaultHash = await bcrypt2.hash(defaultPass, 10);
  if (syncType === "fresh") {
    emit?.({
      stepId: "clear",
      status: "running",
      progress: 35,
      detail: "Mengosongkan data awal (Murid, Guru & Akun, Kelas, Mapel, Pembelajaran)..."
    });
    await Promise.all([
      Student.deleteMany({}),
      TeacherSubject.deleteMany({}),
      Subject.deleteMany({}),
      ClassModel.deleteMany({}),
      User.deleteMany({ role: { $ne: "admin" } })
    ]);
    emit?.({ stepId: "clear", status: "done", progress: 100, detail: "Database awal dikosongkan" });
  }
  let guruDitambah = 0;
  let guruDiperbarui = 0;
  let kelasDitambah = 0;
  let kelasDiperbarui = 0;
  let muridDitambah = 0;
  let muridDiperbarui = 0;
  let mapelDitambah = 0;
  let pembelajaranDitambah = 0;
  const ptkToUserId = /* @__PURE__ */ new Map();
  const nameToUserId = /* @__PURE__ */ new Map();
  const dapodikClassMap = /* @__PURE__ */ new Map();
  const namaRombelToClassId = /* @__PURE__ */ new Map();
  const studentToRombelMap = /* @__PURE__ */ new Map();
  const [existingUsers, existingClasses] = await Promise.all([
    User.find({}).select("_id username nama_lengkap"),
    ClassModel.find({}).select("_id nama_kelas dapodik_id")
  ]);
  for (const u of existingUsers) {
    if (u.username) nameToUserId.set(u.username, String(u._id));
    if (u.nama_lengkap) nameToUserId.set(generateUsername(u.nama_lengkap), String(u._id));
  }
  for (const c of existingClasses) {
    if (c.dapodik_id) dapodikClassMap.set(c.dapodik_id, String(c._id));
    if (c.nama_kelas) namaRombelToClassId.set(c.nama_kelas.toLowerCase(), String(c._id));
  }
  const syncGtkRows = async (gtkRows) => {
    for (const g of gtkRows) {
      const namaGtk = cleanStr(g.nama);
      if (!namaGtk) continue;
      const username = generateUsername(namaGtk);
      if (!username) continue;
      const nipStr = cleanStr(g.nip);
      const nuptkStr = cleanStr(g.nuptk);
      const ptkId = cleanStr(g.ptk_id);
      const ptkTerdaftarId = cleanStr(g.ptk_terdaftar_id);
      const existing = await User.findOne({ username });
      if (existing) {
        if (!existing.nip && nipStr) existing.nip = nipStr;
        if (!existing.nuptk && nuptkStr) existing.nuptk = nuptkStr;
        existing.is_dapodik = true;
        await existing.save();
        if (ptkId) ptkToUserId.set(ptkId, String(existing._id));
        if (ptkTerdaftarId) ptkToUserId.set(ptkTerdaftarId, String(existing._id));
        nameToUserId.set(username, String(existing._id));
        guruDiperbarui++;
      } else {
        const jenisStr = (cleanStr(g.jenis_ptk_id_str) || cleanStr(g.jenis_ptk) || cleanStr(g.jabatan_ptk_id_str)).toLowerCase();
        const role = jenisStr.includes("kelas") ? "wali_kelas" : "guru";
        const created = await User.create({
          username,
          password: defaultHash,
          role,
          nama_lengkap: namaGtk.toUpperCase(),
          nip: nipStr,
          nuptk: nuptkStr,
          gelar: "",
          is_dapodik: true,
          is_active: true
        });
        if (ptkId) ptkToUserId.set(ptkId, String(created._id));
        if (ptkTerdaftarId) ptkToUserId.set(ptkTerdaftarId, String(created._id));
        nameToUserId.set(username, String(created._id));
        guruDitambah++;
      }
    }
  };
  const syncStudentRows = async (studentRows) => {
    for (const s of studentRows) {
      const namaStudent = cleanStr(s.nama);
      if (!namaStudent) continue;
      const pdId = cleanStr(s.peserta_didik_id) || cleanStr(s.registrasi_id);
      const rombelId = cleanStr(s.rombongan_belajar_id) || (pdId ? studentToRombelMap.get(pdId) || "" : "");
      const namaRombel = cleanStr(s.nama_rombel);
      let kelasId = (rombelId ? dapodikClassMap.get(rombelId) : void 0) || (namaRombel ? namaRombelToClassId.get(namaRombel.toLowerCase()) : void 0);
      if (!kelasId && (rombelId || namaRombel)) {
        const createdCls = await ClassModel.create({
          nama_kelas: namaRombel || `Rombel ${rombelId.slice(0, 6)}`,
          tingkat: Number(s.tingkat_pendidikan_id) || 7,
          wali_kelas_id: null,
          dapodik_id: rombelId || "",
          is_active: true
        });
        kelasId = String(createdCls._id);
        if (rombelId) dapodikClassMap.set(rombelId, kelasId);
        if (createdCls.nama_kelas) {
          namaRombelToClassId.set(createdCls.nama_kelas.toLowerCase(), kelasId);
        }
        kelasDitambah++;
      }
      if (!kelasId) continue;
      const cleanNisn = cleanStr(s.nisn);
      const cleanNis = cleanStr(s.nipd);
      const studentOrFilter = [];
      if (pdId) studentOrFilter.push({ dapodik_id: pdId });
      if (cleanNisn) studentOrFilter.push({ nisn: cleanNisn });
      if (cleanNis) studentOrFilter.push({ nis: cleanNis });
      const existing = studentOrFilter.length > 0 ? await Student.findOne({ $or: studentOrFilter }) : null;
      if (existing) {
        if (!existing.dapodik_id && pdId) existing.dapodik_id = pdId;
        if (!existing.nis && cleanNis) existing.nis = cleanNis;
        if (!existing.nisn && cleanNisn) existing.nisn = cleanNisn;
        if (String(existing.kelas_id) !== kelasId) {
          existing.kelas_id = kelasId;
        }
        await existing.save();
        muridDiperbarui++;
      } else {
        await Student.create({
          nisn: cleanNisn,
          nis: cleanNis,
          nama: namaStudent.toUpperCase(),
          jk: cleanStr(s.jenis_kelamin).toUpperCase() === "P" ? "P" : "L",
          kelas_id: kelasId,
          dapodik_id: pdId,
          is_active: true
        });
        muridDitambah++;
      }
    }
  };
  const syncRombelRows = async (classRows, subjectRows, pembelajaranRows) => {
    for (const c of classRows) {
      const namaKelas = cleanStr(c.nama);
      if (!namaKelas) continue;
      const rombelId = cleanStr(c.rombongan_belajar_id);
      const classOrFilter = [{ nama_kelas: namaKelas }];
      if (rombelId) classOrFilter.unshift({ dapodik_id: rombelId });
      let cls = await ClassModel.findOne({ $or: classOrFilter });
      const ptkId = cleanStr(c.ptk_id);
      const ptkName = cleanStr(c.ptk_id_str);
      const waliId = (ptkId ? ptkToUserId.get(ptkId) : void 0) || (ptkName ? nameToUserId.get(generateUsername(ptkName)) : void 0) || null;
      const tingkatNum = Number(c.tingkat_pendidikan_id) || 7;
      if (cls) {
        if (!cls.dapodik_id && rombelId) cls.dapodik_id = rombelId;
        if (!cls.wali_kelas_id && waliId) cls.wali_kelas_id = waliId;
        await cls.save();
        if (rombelId) dapodikClassMap.set(rombelId, String(cls._id));
        namaRombelToClassId.set(namaKelas.toLowerCase(), String(cls._id));
        kelasDiperbarui++;
      } else {
        cls = await ClassModel.create({
          nama_kelas: namaKelas,
          tingkat: tingkatNum,
          wali_kelas_id: waliId,
          dapodik_id: rombelId,
          is_active: true
        });
        if (rombelId) dapodikClassMap.set(rombelId, String(cls._id));
        namaRombelToClassId.set(namaKelas.toLowerCase(), String(cls._id));
        kelasDitambah++;
      }
      if (rombelId && Array.isArray(c.anggota_rombel)) {
        for (const ang of c.anggota_rombel) {
          const angPdId = cleanStr(ang?.peserta_didik_id);
          if (angPdId) {
            studentToRombelMap.set(angPdId, rombelId);
          }
        }
      }
    }
    const kodeToSubjectId = /* @__PURE__ */ new Map();
    const existingCount = await Subject.countDocuments();
    for (const [idx, sub] of subjectRows.entries()) {
      const escapedNama = sub.nama.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      let subjDoc = await Subject.findOne({
        $or: [
          { kode_mapel: sub.kode },
          { nama_mapel: new RegExp(`^${escapedNama}$`, "i") }
        ]
      });
      if (!subjDoc) {
        subjDoc = await Subject.create({
          nama_mapel: sub.nama,
          kode_mapel: sub.kode,
          kelompok: sub.kelompok,
          is_mulok: Boolean(sub.is_mulok),
          kkm: 75,
          format_nilai: "angka",
          urutan: existingCount + idx + 1,
          is_dapodik: true,
          is_active: true
        });
        mapelDitambah++;
      }
      kodeToSubjectId.set(sub.kode, String(subjDoc._id));
    }
    for (const pem of pembelajaranRows) {
      const guruId = ptkToUserId.get(pem.ptk_id) || (pem.ptk_terdaftar_id ? ptkToUserId.get(pem.ptk_terdaftar_id) : void 0) || (pem.nama ? nameToUserId.get(generateUsername(pem.nama)) : void 0);
      const mapelId = kodeToSubjectId.get(pem.kode);
      const kelasId = dapodikClassMap.get(pem.rombongan_belajar_id);
      if (!guruId || !mapelId || !kelasId) continue;
      const existing = await TeacherSubject.findOne({
        guru_id: guruId,
        mapel_id: mapelId,
        kelas_id: kelasId
      });
      if (!existing) {
        await TeacherSubject.create({
          guru_id: guruId,
          mapel_id: mapelId,
          kelas_id: kelasId,
          is_dapodik: true
        });
        pembelajaranDitambah++;
      }
    }
  };
  for (const mod of targetModules) {
    if (mod === "getSekolah") {
      emit?.({
        stepId: "getSekolah",
        status: "running",
        progress: 20,
        detail: useSim ? "Menghubungi Simulator Profil Sekolah..." : `Menghubungi ${baseUrl}/WebService/getSekolah...`
      });
      if (useSim) {
        await sleep2(160);
        emit?.({ stepId: "getSekolah", status: "running", progress: 75, detail: "Memverifikasi profil sekolah..." });
        await sleep2(140);
        emit?.({
          stepId: "getSekolah",
          status: "done",
          progress: 100,
          detail: `Berhasil: ${settings.nama_sekolah || "Profil Sekolah"}`
        });
      } else {
        try {
          const sekolahResult = await fetchDapodikSingleObject(
            baseUrl,
            "getSekolah",
            token,
            npsn
          );
          emit?.({ stepId: "getSekolah", status: "running", progress: 80, detail: "Menyimpan profil sekolah..." });
          if (sekolahResult) {
            if (cleanStr(sekolahResult.nama)) settings.nama_sekolah = cleanStr(sekolahResult.nama);
            if (cleanStr(sekolahResult.npsn)) settings.npsn = cleanStr(sekolahResult.npsn);
            const formattedAddr = formatDapodikSchoolAddress(sekolahResult);
            if (formattedAddr) settings.alamat = formattedAddr;
            if (cleanStr(sekolahResult.nomor_telepon)) settings.kontak = cleanStr(sekolahResult.nomor_telepon);
            if (cleanStr(sekolahResult.email)) settings.email_sekolah = cleanStr(sekolahResult.email);
            await settings.save();
          }
          emit?.({
            stepId: "getSekolah",
            status: "done",
            progress: 100,
            detail: sekolahResult?.nama ? `Berhasil: ${cleanStr(sekolahResult.nama)}` : "Profil sekolah disinkronkan"
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Gagal menarik profil sekolah";
          emit?.({ stepId: "getSekolah", status: "error", progress: 100, detail: msg });
          throw err;
        }
      }
    }
    if (mod === "getGtk") {
      emit?.({ stepId: "getGtk", status: "running", progress: 10, detail: "Mengambil data GTK..." });
      if (useSim) {
        await sleep2(140);
        emit?.({ stepId: "getGtk", status: "running", progress: 55, detail: `${SIMULATED_DAPODIK_DATA.gtk.length} data GTK ditemukan...` });
        await syncGtkRows(SIMULATED_DAPODIK_DATA.gtk);
        await sleep2(120);
        emit?.({
          stepId: "getGtk",
          status: "done",
          progress: 100,
          detail: `Berhasil: ${SIMULATED_DAPODIK_DATA.gtk.length} data GTK disinkronkan`
        });
      } else {
        try {
          const gtkRes = await fetchDapodikPaginated(
            baseUrl,
            "getGtk",
            token,
            npsn,
            (g) => cleanStr(g.ptk_id) || cleanStr(g.ptk_terdaftar_id) || cleanStr(g.nama),
            (loaded, total) => {
              const pct = Math.min(90, Math.max(15, Math.round(loaded / Math.max(total, 1) * 85) + 10));
              emit?.({
                stepId: "getGtk",
                status: "running",
                progress: pct,
                detail: `Mengambil data GTK (${loaded} / ${total})...`
              });
            }
          );
          emit?.({ stepId: "getGtk", status: "running", progress: 94, detail: "Menyimpan data GTK & akun..." });
          await syncGtkRows(gtkRes);
          emit?.({
            stepId: "getGtk",
            status: "done",
            progress: 100,
            detail: `Berhasil: ${gtkRes.length} data GTK disinkronkan`
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Gagal menarik data GTK";
          emit?.({ stepId: "getGtk", status: "error", progress: 100, detail: msg });
          throw err;
        }
      }
    }
    if (mod === "getPesertaDidik") {
      emit?.({ stepId: "getPesertaDidik", status: "running", progress: 10, detail: "Mengambil data murid..." });
      if (useSim) {
        await sleep2(160);
        emit?.({
          stepId: "getPesertaDidik",
          status: "running",
          progress: 60,
          detail: `${SIMULATED_DAPODIK_DATA.students.length} data murid ditemukan...`
        });
        await syncStudentRows(SIMULATED_DAPODIK_DATA.students);
        await sleep2(120);
        emit?.({
          stepId: "getPesertaDidik",
          status: "done",
          progress: 100,
          detail: `Berhasil: ${SIMULATED_DAPODIK_DATA.students.length} data murid disinkronkan`
        });
      } else {
        try {
          const pdRes = await fetchDapodikPaginated(
            baseUrl,
            "getPesertaDidik",
            token,
            npsn,
            (s) => cleanStr(s.peserta_didik_id) || cleanStr(s.registrasi_id) || cleanStr(s.nisn),
            (loaded, total) => {
              const pct = Math.min(90, Math.max(15, Math.round(loaded / Math.max(total, 1) * 85) + 10));
              emit?.({
                stepId: "getPesertaDidik",
                status: "running",
                progress: pct,
                detail: `Mengambil data murid (${loaded} / ${total})...`
              });
            }
          );
          emit?.({ stepId: "getPesertaDidik", status: "running", progress: 94, detail: "Menyimpan data murid..." });
          await syncStudentRows(pdRes);
          emit?.({
            stepId: "getPesertaDidik",
            status: "done",
            progress: 100,
            detail: `Berhasil: ${pdRes.length} data murid disinkronkan`
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Gagal menarik data murid";
          emit?.({ stepId: "getPesertaDidik", status: "error", progress: 100, detail: msg });
          throw err;
        }
      }
    }
    if (mod === "getRombonganBelajar") {
      emit?.({
        stepId: "getRombonganBelajar",
        status: "running",
        progress: 10,
        detail: "Mengambil data rombel & pembelajaran..."
      });
      if (useSim) {
        await sleep2(160);
        emit?.({
          stepId: "getRombonganBelajar",
          status: "running",
          progress: 65,
          detail: `${SIMULATED_DAPODIK_DATA.classes.length} rombel & ${SIMULATED_DAPODIK_DATA.pembelajaran.length} pembelajaran...`
        });
        await syncRombelRows(
          SIMULATED_DAPODIK_DATA.classes,
          SIMULATED_DAPODIK_DATA.subjects,
          SIMULATED_DAPODIK_DATA.pembelajaran
        );
        await sleep2(120);
        emit?.({
          stepId: "getRombonganBelajar",
          status: "done",
          progress: 100,
          detail: `Berhasil: ${SIMULATED_DAPODIK_DATA.classes.length} rombel & ${SIMULATED_DAPODIK_DATA.pembelajaran.length} pembelajaran`
        });
      } else {
        try {
          const rombelRes = await fetchDapodikPaginated(
            baseUrl,
            "getRombonganBelajar",
            token,
            npsn,
            (r) => cleanStr(r.rombongan_belajar_id) || cleanStr(r.nama),
            (loaded, total) => {
              const pct = Math.min(88, Math.max(15, Math.round(loaded / Math.max(total, 1) * 80) + 10));
              emit?.({
                stepId: "getRombonganBelajar",
                status: "running",
                progress: pct,
                detail: `Mengambil rombel (${loaded} / ${total})...`
              });
            }
          );
          const classRows = rombelRes.filter(
            (r) => !r.jenis_rombel || cleanStr(r.jenis_rombel) === "1" || cleanStr(r.jenis_rombel_str).toLowerCase() === "kelas"
          );
          const subjectMap = /* @__PURE__ */ new Map();
          const pemSet = /* @__PURE__ */ new Set();
          const pembelajaranRows = [];
          for (const rombel of classRows) {
            const pemList = Array.isArray(rombel.pembelajaran) ? rombel.pembelajaran : [];
            for (const pem of pemList) {
              const namaMapel = cleanStr(pem.nama_mata_pelajaran) || cleanStr(pem.mata_pelajaran_id_str);
              if (!namaMapel) continue;
              const kodeMapel = cleanStr(pem.mata_pelajaran_id) || namaMapel.toUpperCase();
              const statusStr = cleanStr(pem.status_di_kurikulum_str).toLowerCase();
              const isMulok = statusStr.includes("mulok") || statusStr.includes("muatan lokal") || namaMapel.toLowerCase().includes("muatan lokal");
              if (!subjectMap.has(kodeMapel)) {
                subjectMap.set(kodeMapel, {
                  kode: kodeMapel,
                  nama: namaMapel,
                  kelompok: isMulok ? "Mulok" : "",
                  is_mulok: isMulok
                });
              }
              const ptkKey = cleanStr(pem.ptk_id) || cleanStr(pem.ptk_terdaftar_id);
              const rombelKey = cleanStr(rombel.rombongan_belajar_id);
              if (ptkKey && rombelKey) {
                const dedupeKey = `${ptkKey}|${kodeMapel}|${rombelKey}`;
                if (!pemSet.has(dedupeKey)) {
                  pemSet.add(dedupeKey);
                  pembelajaranRows.push({
                    ptk_id: cleanStr(pem.ptk_id) || ptkKey,
                    ptk_terdaftar_id: cleanStr(pem.ptk_terdaftar_id) || void 0,
                    kode: kodeMapel,
                    nama: namaMapel,
                    rombongan_belajar_id: rombelKey
                  });
                }
              }
            }
          }
          emit?.({
            stepId: "getRombonganBelajar",
            status: "running",
            progress: 94,
            detail: "Menyimpan kelas, mapel & pembelajaran..."
          });
          await syncRombelRows(classRows, Array.from(subjectMap.values()), pembelajaranRows);
          emit?.({
            stepId: "getRombonganBelajar",
            status: "done",
            progress: 100,
            detail: `Berhasil: ${classRows.length} rombel & ${pembelajaranRows.length} pembelajaran`
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Gagal menarik data rombongan belajar";
          emit?.({ stepId: "getRombonganBelajar", status: "error", progress: 100, detail: msg });
          throw err;
        }
      }
    }
  }
  return {
    mode: useSim ? "simulator" : "live",
    syncType,
    modules: targetModules,
    guruDitambah,
    guruDiperbarui,
    kelasDitambah,
    kelasDiperbarui,
    muridDitambah,
    muridDiperbarui,
    mapelDitambah,
    pembelajaranDitambah,
    pesan: syncType === "fresh" ? "Tarik Data Dapodik awal selesai setelah mengosongkan data murid, guru & akun, kelas, mapel, dan pembelajaran." : targetModules.length === 1 ? `Sinkronisasi parsial modul berhasil diselesaikan.` : useSim ? "Sinkronisasi semua modul dari Simulator Dapodik selesai." : "Sinkronisasi semua modul dari Web Service Dapodik selesai."
  };
}

// server/pdf.ts
import fs from "fs";
import path2 from "path";
import puppeteer from "puppeteer-core";
var TEMP_PDF_DIR = path2.resolve(process.cwd(), "temp_pdf");
var UPLOADS_DIR = path2.resolve(process.cwd(), "uploads");
function ensureDirectories() {
  fs.mkdirSync(TEMP_PDF_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
function findChromeExecutable() {
  const candidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    "/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return void 0;
}
function imageToDataUri(filePath) {
  if (!filePath) return "";
  const cleanName = path2.basename(filePath);
  const fullPath = path2.resolve(UPLOADS_DIR, cleanName);
  if (!fullPath.startsWith(UPLOADS_DIR + path2.sep) || !fs.existsSync(fullPath)) {
    return "";
  }
  const ext = path2.extname(cleanName).toLowerCase();
  const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : ext === ".svg" ? "image/svg+xml" : "image/jpeg";
  const buf = fs.readFileSync(fullPath);
  return `data:${mime};base64,${buf.toString("base64")}`;
}
function defaultPublicLogoDataUri() {
  const defaultPath = path2.resolve(process.cwd(), "public", "assets", "aistudio", "Logo_SMP_19759808.png");
  if (!fs.existsSync(defaultPath)) return "";
  const buf = fs.readFileSync(defaultPath);
  return `data:image/png;base64,${buf.toString("base64")}`;
}
async function cleanupOldTempPdfs(maxAgeMinutes = 30) {
  ensureDirectories();
  const now = Date.now();
  const maxAgeMs = maxAgeMinutes * 60 * 1e3;
  let deleted = 0;
  const files = fs.readdirSync(TEMP_PDF_DIR);
  for (const file of files) {
    if (!file.endsWith(".pdf")) continue;
    const fullPath = path2.resolve(TEMP_PDF_DIR, file);
    try {
      const stat = fs.statSync(fullPath);
      if (now - stat.mtimeMs >= maxAgeMs) {
        fs.unlinkSync(fullPath);
        deleted++;
      }
    } catch {
    }
  }
  return deleted;
}
function listTempPdfFiles() {
  ensureDirectories();
  const now = Date.now();
  const files = fs.readdirSync(TEMP_PDF_DIR);
  return files.filter((f) => f.endsWith(".pdf")).map((name) => {
    const stat = fs.statSync(path2.resolve(TEMP_PDF_DIR, name));
    return {
      name,
      sizeBytes: stat.size,
      createdAt: stat.mtime.toISOString(),
      ageMinutes: Math.round((now - stat.mtimeMs) / 6e4)
    };
  });
}
function normalizeMarginValue(val, fallback = 8) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(40, Math.round(num)));
}
async function buildReportHtml(options) {
  const [settings, period, kelas] = await Promise.all([
    Setting.findOne(),
    Period.findById(options.periodId),
    ClassModel.findById(options.classId).populate("wali_kelas_id", "nama_lengkap nip nuptk gelar ttd_path")
  ]);
  const resolvedMargins = {
    top: normalizeMarginValue(options.margins?.top ?? settings?.pdf_margin_top, 8),
    right: normalizeMarginValue(options.margins?.right ?? settings?.pdf_margin_right, 8),
    bottom: normalizeMarginValue(options.margins?.bottom ?? settings?.pdf_margin_bottom, 8),
    left: normalizeMarginValue(options.margins?.left ?? settings?.pdf_margin_left, 8)
  };
  if (!period) throw new Error("Periode rapor tidak ditemukan.");
  if (!kelas) throw new Error("Kelas tidak ditemukan.");
  const studentQuery = { kelas_id: kelas._id, is_active: true };
  if (options.studentId) {
    studentQuery._id = options.studentId;
  }
  const students = await Student.find(studentQuery).sort({ nama: 1 });
  if (students.length === 0) {
    throw new Error("Tidak ada murid aktif pada kelas yang dipilih.");
  }
  const subjects = await Subject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 });
  const studentIds = students.map((s) => s._id);
  const [grades, attendances, ekskuls, notes, subWeights, classAssignments] = await Promise.all([
    Grade.find({ period_id: period._id, student_id: { $in: studentIds } }),
    Attendance.find({ period_id: period._id, student_id: { $in: studentIds } }),
    Extracurricular.find({ period_id: period._id, student_id: { $in: studentIds } }),
    HomeroomNote.find({ period_id: period._id, student_id: { $in: studentIds } }),
    SubSubjectWeight.find({ period_id: period._id, kelas_id: kelas._id }),
    TeacherSubject.find({ kelas_id: kelas._id }).select("mapel_id")
  ]);
  const assignedSubjectIds = new Set(classAssignments.map((a) => String(a.mapel_id)));
  const hasStudentGradeForSubject = (studentGrades, subjectId) => studentGrades.some(
    (g) => String(g.subject_id) === String(subjectId) && (g.nilai_angka !== null && g.nilai_angka !== void 0 || Boolean(g.nilai_huruf && g.nilai_huruf.trim()))
  );
  const logoUri = imageToDataUri(settings?.logo_path) || defaultPublicLogoDataUri();
  const kopUri = imageToDataUri(settings?.kop_path);
  const ttdKepsekUri = imageToDataUri(settings?.ttd_kepsek_path);
  const waliObj = kelas.wali_kelas_id;
  const ttdWaliUri = imageToDataUri(waliObj?.ttd_path);
  const waliDisplay = formatNamaDenganGelar(waliObj?.nama_lengkap || "Belum Ditentukan", waliObj?.gelar);
  const kepsekDisplay = formatNamaDenganGelar(settings?.nama_kepsek || "Kepala Sekolah", settings?.gelar_kepsek);
  const waliNipLine = formatNipOrNuptk(waliObj?.nip, waliObj?.nuptk);
  const kepsekNipLine = formatNipOrNuptk(settings?.nip_kepsek, settings?.nuptk_kepsek);
  const tempatCetak = settings?.tempat_cetak || "BOGOR";
  const titimangsa = period.titimangsa || settings?.titimangsa || "20 Oktober 2025";
  const akreditasi = settings?.status_akreditasi?.trim() || "";
  const renderKop = () => {
    if (kopUri) {
      return `<div class="kop-banner"><img src="${kopUri}" alt="Kop Sekolah" /></div>`;
    }
    return `
      <div class="kop-header">
        ${logoUri ? `<img src="${logoUri}" class="kop-logo" alt="Logo" />` : `<div class="kop-logo-box">LOGO</div>`}
        <div class="kop-text">
          <div class="kop-school">${escapeHtml(settings?.nama_sekolah || "SMP IBNU AQIL")}</div>
          <div class="kop-meta">NPSN: ${escapeHtml(settings?.npsn || "-")}${akreditasi ? ` &middot; Status: <strong>${escapeHtml(akreditasi)}</strong>` : ""}</div>
          <div class="kop-addr">${escapeHtml(settings?.alamat || "")}</div>
          ${settings?.kontak ? `<div class="kop-addr">${escapeHtml(settings.kontak)}</div>` : ""}
        </div>
      </div>
    `;
  };
  const renderIdentitas = (student) => `
    <table class="meta-table">
      <tr>
        <td class="lbl">Nama Murid</td><td class="sep">:</td><td class="val"><strong>${escapeHtml(student.nama)}</strong></td>
        <td class="lbl">Kelas</td><td class="sep">:</td><td class="val">${escapeHtml(kelas.nama_kelas)}</td>
      </tr>
      <tr>
        <td class="lbl">NIS / NISN</td><td class="sep">:</td><td class="val">${escapeHtml(student.nis || "-")} / ${escapeHtml(student.nisn || "-")}</td>
        <td class="lbl">Semester</td><td class="sep">:</td><td class="val">${escapeHtml(period.semester)}</td>
      </tr>
      <tr>
        <td class="lbl">Sekolah</td><td class="sep">:</td><td class="val">${escapeHtml(settings?.nama_sekolah || "-")}</td>
        <td class="lbl">Tahun Ajaran</td><td class="sep">:</td><td class="val">${escapeHtml(period.tahun_ajaran)}</td>
      </tr>
    </table>
  `;
  const renderSignatureBlock = () => `
    <div class="ttd-wrapper">
      <table class="ttd-top-table">
        <tr>
          <td class="ttd-left-col">
            <div>Mengetahui</div>
            <div>Orang Tua/Wali,</div>
            <div class="ttd-space"></div>
            <div class="ttd-dots">...........................</div>
          </td>
          <td class="ttd-right-col">
            <div>${escapeHtml(tempatCetak)}, ${escapeHtml(titimangsa)}</div>
            <div>Wali Kelas,</div>
            <div class="ttd-space">
              ${ttdWaliUri ? `<img src="${ttdWaliUri}" class="ttd-img" alt="TTD Wali" />` : ""}
            </div>
            <div class="ttd-name underline">${escapeHtml(waliDisplay)}</div>
            <div class="ttd-nip">${escapeHtml(waliNipLine)}</div>
          </td>
        </tr>
      </table>
      <div class="ttd-center-kepsek">
        <div>Mengetahui</div>
        <div>Kepala Sekolah</div>
        <div class="ttd-space ttd-space-kepsek">
          ${ttdKepsekUri ? `<img src="${ttdKepsekUri}" class="ttd-img" alt="TTD Kepsek" />` : ""}
        </div>
        <div class="ttd-name underline">${escapeHtml(kepsekDisplay)}</div>
        <div class="ttd-nip">${escapeHtml(kepsekNipLine)}</div>
      </div>
    </div>
  `;
  const renderFooter = (pageNum, totalPages) => {
    const labelJenis = options.templateType === "MULOK" ? "Mulok" : "STS";
    return (student) => `
      <div class="page-footer">
        <div class="footer-left">Rapor ${labelJenis} TA.${escapeHtml(period.tahun_ajaran)} - ${escapeHtml(student.nama)} - ${escapeHtml(student.nis || "-")} / ${escapeHtml(student.nisn || "-")}</div>
        <div class="footer-right">Hal. ${pageNum}/${totalPages}</div>
      </div>
    `;
  };
  let bodyPages = "";
  const capaianRanges = settings?.capaian_ranges;
  const colTerbilangPct = Math.max(10, Math.min(50, Math.round(Number(settings?.pdf_col_terbilang_pct ?? 31))));
  const rawCapaianPct = Math.max(10, Math.min(50, Math.round(Number(settings?.pdf_col_capaian_pct ?? 26))));
  const colCapaianPct = Math.min(rawCapaianPct, 69 - colTerbilangPct);
  const colMapelPct = 100 - 5 - 11 - colTerbilangPct - colCapaianPct;
  for (const [sIndex, student] of students.entries()) {
    const sGrades = grades.filter((g) => String(g.student_id) === String(student._id));
    const sAtt = attendances.find((a) => String(a.student_id) === String(student._id));
    const sEkskuls = ekskuls.filter((e) => String(e.student_id) === String(student._id));
    const sNote = notes.find((n) => String(n.student_id) === String(student._id));
    const isLast = sIndex === students.length - 1;
    if (options.templateType === "STS") {
      const groups = [
        { key: "", title: "" },
        { key: "A", title: "Kelompok A (Umum)" },
        { key: "B", title: "Kelompok B (Keterampilan & Jasmani)" },
        { key: "C", title: "Kelompok C (Peminatan / Bahasa)" },
        { key: "Mulok", title: "Muatan Lokal" }
      ];
      let gradeRowsHtml = "";
      let ungroupedNum = 1;
      for (const grp of groups) {
        const grpSubjects = subjects.filter(
          (sub) => (sub.kelompok || "") === grp.key && (assignedSubjectIds.has(String(sub._id)) || hasStudentGradeForSubject(sGrades, sub._id))
        );
        if (grpSubjects.length === 0) continue;
        if (grp.title) {
          gradeRowsHtml += `
          <tr class="group-row">
            <td colspan="5"><strong>${escapeHtml(grp.title)}</strong></td>
          </tr>
        `;
        }
        grpSubjects.forEach((subj, idx) => {
          const g = sGrades.find((item) => String(item.subject_id) === String(subj._id) && !item.sub_subject_id);
          const subGrades = sGrades.filter((item) => String(item.subject_id) === String(subj._id) && item.sub_subject_id);
          let nilaiText = "-";
          let terbilangText = "-";
          let capaianText = "-";
          if (subj.sub_mapel && subj.sub_mapel.length > 0 && subGrades.length > 0) {
            const weightDoc = subWeights.find((w) => String(w.subject_id) === String(subj._id));
            const weightMap = /* @__PURE__ */ new Map();
            if (weightDoc && Array.isArray(weightDoc.weights)) {
              for (const wItem of weightDoc.weights) {
                weightMap.set(String(wItem.sub_subject_id), Number(wItem.bobot) || 0);
              }
            }
            const defaultWeight = 100 / subj.sub_mapel.length;
            let weightedSum = 0;
            let totalUsedWeight = 0;
            for (const sub of subj.sub_mapel) {
              const sg = subGrades.find((item) => String(item.sub_subject_id) === String(sub._id));
              if (sg && sg.nilai_angka !== null && sg.nilai_angka !== void 0) {
                const bobot = weightMap.has(String(sub._id)) ? weightMap.get(String(sub._id)) : defaultWeight;
                weightedSum += Number(sg.nilai_angka) * bobot;
                totalUsedWeight += bobot;
              }
            }
            if (totalUsedWeight > 0) {
              const finalScore = clampAndRoundUpGrade(weightedSum / totalUsedWeight);
              nilaiText = String(finalScore);
              terbilangText = angkaKeTerbilang(finalScore);
              capaianText = capaianKurikulumMerdeka(finalScore, "", "angka", capaianRanges);
            }
          } else if (g) {
            if (subj.format_nilai === "angka" && g.nilai_angka !== null && g.nilai_angka !== void 0) {
              const roundedVal = clampAndRoundUpGrade(Number(g.nilai_angka));
              nilaiText = String(roundedVal);
              terbilangText = angkaKeTerbilang(roundedVal);
              capaianText = capaianKurikulumMerdeka(roundedVal, "", "angka", capaianRanges);
            } else {
              nilaiText = g.nilai_huruf || "-";
              terbilangText = g.terbilang || g.nilai_huruf || "-";
              capaianText = capaianKurikulumMerdeka(null, g.nilai_huruf, subj.format_nilai, capaianRanges);
            }
          }
          gradeRowsHtml += `
            <tr>
              <td class="center">${grp.title ? idx + 1 : ungroupedNum++}</td>
              <td>${escapeHtml(subj.nama_mapel)}</td>
              <td class="center num"><strong>${escapeHtml(nilaiText)}</strong></td>
              <td>${escapeHtml(terbilangText)}</td>
              <td class="desc">${escapeHtml(capaianText)}</td>
            </tr>
          `;
        });
      }
      bodyPages += `
        <div class="page page-break">
          <div class="page-body">
            ${renderKop()}
            <div class="report-title">LAPORAN HASIL BELAJAR TENGAH SEMESTER (STS)</div>
            ${renderIdentitas(student)}
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width: 5%;">No</th>
                  <th style="width: ${colMapelPct}%;">Mata Pelajaran</th>
                  <th style="width: 11%;">Nilai Akhir</th>
                  <th style="width: ${colTerbilangPct}%;">Terbilang</th>
                  <th style="width: ${colCapaianPct}%;">Capaian Kompetensi</th>
                </tr>
              </thead>
              <tbody>
                ${gradeRowsHtml}
              </tbody>
            </table>
          </div>
          ${renderFooter(1, 2)(student)}
        </div>
      `;
      bodyPages += `
        <div class="page ${isLast ? "" : "page-break"}">
          <div class="page-body">
            ${renderKop()}
            <div class="report-title">LAPORAN HASIL BELAJAR TENGAH SEMESTER (STS)</div>
            ${renderIdentitas(student)}

            <div class="section-heading">A. Catatan Wali Kelas</div>
            <div class="note-box">${escapeHtml(sNote?.catatan || "Belum ada catatan dari Wali Kelas.")}</div>

            <div class="section-heading">B. Ketidakhadiran</div>
            <table class="att-table">
              <tr>
                <td style="width: 200px;">Sakit</td>
                <td style="width: 20px;" class="center">:</td>
                <td class="num">${sAtt?.sakit ?? 0} hari</td>
              </tr>
              <tr>
                <td>Izin</td>
                <td class="center">:</td>
                <td class="num">${sAtt?.izin ?? 0} hari</td>
              </tr>
              <tr>
                <td>Tanpa Keterangan</td>
                <td class="center">:</td>
                <td class="num">${sAtt?.tanpa_keterangan ?? 0} hari</td>
              </tr>
            </table>

            ${renderSignatureBlock()}
          </div>
          ${renderFooter(2, 2)(student)}
        </div>
      `;
    } else {
      const mulokSubjects = subjects.filter(
        (s) => (s.is_mulok || s.kelompok === "Mulok") && (assignedSubjectIds.has(String(s._id)) || hasStudentGradeForSubject(sGrades, s._id))
      );
      let mulokRowsHtml = "";
      let rowNum = 1;
      for (const subj of mulokSubjects) {
        if (subj.sub_mapel && subj.sub_mapel.length > 0) {
          mulokRowsHtml += `
            <tr class="group-row">
              <td class="center">${rowNum++}</td>
              <td colspan="4"><strong>${escapeHtml(subj.nama_mapel)}</strong></td>
            </tr>
          `;
          subj.sub_mapel.forEach((sub, sIdx) => {
            const g = sGrades.find(
              (item) => String(item.subject_id) === String(subj._id) && String(item.sub_subject_id) === String(sub._id)
            );
            const roundedNum = sub.format_nilai === "angka" && g?.nilai_angka !== null && g?.nilai_angka !== void 0 ? clampAndRoundUpGrade(Number(g.nilai_angka)) : null;
            const nilaiVal = sub.format_nilai === "angka" ? roundedNum ?? "-" : g?.nilai_huruf || "-";
            const pred = hitungPredikat(roundedNum ?? g?.nilai_angka, g?.nilai_huruf, sub.kkm, sub.format_nilai);
            mulokRowsHtml += `
              <tr>
                <td></td>
                <td style="padding-left: 18px;">${String.fromCharCode(97 + sIdx)}. ${escapeHtml(sub.nama_sub)}</td>
                <td class="center"></td>
                <td class="center num"><strong>${escapeHtml(String(nilaiVal))}</strong></td>
                <td class="center">${escapeHtml(pred)}</td>
              </tr>
            `;
          });
        } else {
          const g = sGrades.find((item) => String(item.subject_id) === String(subj._id) && !item.sub_subject_id);
          const roundedNum = subj.format_nilai === "angka" && g?.nilai_angka !== null && g?.nilai_angka !== void 0 ? clampAndRoundUpGrade(Number(g.nilai_angka)) : null;
          const nilaiVal = subj.format_nilai === "angka" ? roundedNum ?? "-" : g?.nilai_huruf || "-";
          const pred = hitungPredikat(roundedNum ?? g?.nilai_angka, g?.nilai_huruf, subj.kkm, subj.format_nilai);
          mulokRowsHtml += `
            <tr>
              <td class="center">${rowNum++}</td>
              <td>${escapeHtml(subj.nama_mapel)}</td>
              <td class="center num">${subj.kkm}</td>
              <td class="center num"><strong>${escapeHtml(String(nilaiVal))}</strong></td>
              <td class="center">${escapeHtml(subj.format_nilai === "level" ? `${nilaiVal} \xB7 ${pred}` : pred)}</td>
            </tr>
          `;
        }
      }
      const ekskulRows = sEkskuls.length > 0 ? sEkskuls.map(
        (ex, idx) => `
              <tr>
                <td class="center">${idx + 1}</td>
                <td>${escapeHtml(ex.nama_ekskul)}${ex.nilai ? ` (${escapeHtml(ex.nilai)})` : ""}</td>
                <td>${escapeHtml(ex.keterangan?.trim() || ekskulPredicateLabel(ex.nilai))}</td>
              </tr>`
      ).join("") : `<tr><td colspan="3" class="center">Belum ada kegiatan ekstrakurikuler yang tercatat.</td></tr>`;
      bodyPages += `
        <div class="page compact-mulok ${isLast ? "" : "page-break"}">
          <div class="page-body">
            ${renderKop()}
            <div class="report-title">LAPORAN HASIL BELAJAR MUATAN LOKAL (MULOK)</div>
            ${renderIdentitas(student)}

            <table class="data-table">
              <thead>
                <tr>
                  <th style="width: 34px;">No</th>
                  <th>Mata Pelajaran / Materi Muatan Lokal</th>
                  <th style="width: 55px;">KKM</th>
                  <th style="width: 78px;">Nilai / Level</th>
                  <th style="width: 145px;">Predikat</th>
                </tr>
              </thead>
              <tbody>
                ${mulokRowsHtml || '<tr><td colspan="5" class="center">Belum ada mata pelajaran Muatan Lokal.</td></tr>'}
              </tbody>
            </table>

            <div class="section-heading">Ekstrakurikuler</div>
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width: 34px;">No</th>
                  <th style="width: 34%;">Kegiatan Ekstrakurikuler</th>
                  <th>Keterangan</th>
                </tr>
              </thead>
              <tbody>
                ${ekskulRows}
              </tbody>
            </table>

            <div class="two-col-summary">
              <div class="col-note">
                <div class="section-heading">Catatan Wali Kelas</div>
                <div class="note-box small">${escapeHtml(sNote?.catatan || "Belum ada catatan dari Wali Kelas.")}</div>
              </div>
              <div class="col-att">
                <div class="section-heading">Ketidakhadiran</div>
                <table class="att-table">
                  <tr><td>Sakit</td><td class="center">:</td><td class="num">${sAtt?.sakit ?? 0} hari</td></tr>
                  <tr><td>Izin</td><td class="center">:</td><td class="num">${sAtt?.izin ?? 0} hari</td></tr>
                  <tr><td>Tanpa Ket.</td><td class="center">:</td><td class="num">${sAtt?.tanpa_keterangan ?? 0} hari</td></tr>
                </table>
              </div>
            </div>

            ${renderSignatureBlock()}
          </div>
          ${renderFooter(1, 1)(student)}
        </div>
      `;
    }
  }
  const fullHtml = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Rapor ${escapeHtml(options.templateType)} - ${escapeHtml(kelas.nama_kelas)}</title>
  <style>
    @page { size: A4 portrait; margin: ${resolvedMargins.top}mm ${resolvedMargins.right}mm ${resolvedMargins.bottom}mm ${resolvedMargins.left}mm; }
    * { box-sizing: border-box; }
    body {
      font-family: Tahoma, Geneva, Verdana, sans-serif;
      font-size: 10pt;
      line-height: 1.35;
      color: #0f172a;
      margin: 0;
      padding: 0;
      background: #ffffff;
    }
    .page {
      width: 100%;
      min-height: ${Math.max(180, 297 - resolvedMargins.top - resolvedMargins.bottom - 3)}mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .page-body { flex: 1 0 auto; }
    .page-footer {
      margin-top: 10px;
      padding-top: 5px;
      border-top: 1px solid #cbd5e1;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 8.5pt;
      color: #475569;
      gap: 12px;
    }
    .footer-left { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .footer-right { white-space: nowrap; font-weight: 600; flex-shrink: 0; }
    .page-break { page-break-after: always; break-after: page; }
    .kop-banner {
      width: 20cm;
      max-width: 100%;
      height: 3cm;
      margin: 0 0 8px 0;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 4px;
      text-align: left;
    }
    .kop-banner img {
      width: 20cm;
      max-width: 100%;
      height: 2.85cm;
      object-fit: fill;
      display: block;
      margin: 0;
    }
    .kop-header {
      width: 20cm;
      max-width: 100%;
      height: 3cm;
      margin: 0 0 8px 0;
      display: flex;
      align-items: center;
      justify-content: flex-start;
      gap: 12px;
      border-bottom: 2.5px solid #0f172a;
      padding: 4px 4px 6px 0;
    }
    .kop-logo { width: 2.2cm; height: 2.2cm; object-fit: contain; flex-shrink: 0; }
    .kop-logo-box { width: 2.2cm; height: 2.2cm; border: 1.5px solid #065f46; border-radius: 6px; display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: 9pt; color: #065f46; flex-shrink: 0; }
    .kop-text { flex: 1; text-align: left; }
    .kop-school { font-size: 14pt; font-weight: 700; letter-spacing: 0.3px; color: #0f172a; text-transform: uppercase; }
    .kop-meta { font-size: 9.5pt; color: #1e293b; margin-top: 2px; }
    .kop-addr { font-size: 9pt; color: #334155; margin-top: 1px; }
    .report-title { text-align: center; font-size: 12pt; font-weight: 700; letter-spacing: 0.3px; margin: 6px 0 8px; color: #0f172a; }
    .meta-table { width: 100%; border-collapse: collapse; margin-bottom: 8px; font-size: 11pt; }
    .meta-table td { padding: 2px 3px; vertical-align: middle; white-space: nowrap; }
    .meta-table .lbl { width: 88px; color: #1e293b; white-space: nowrap; }
    .meta-table .sep { width: 8px; text-align: center; white-space: nowrap; }
    .meta-table .val { white-space: nowrap; }
    .data-table { width: 100%; border-collapse: collapse; margin-bottom: 8px; font-size: 10pt; }
    .data-table th, .data-table td { border: 1px solid #334155; padding: 4px 6px; vertical-align: top; }
    .data-table th { background: #ecfdf5; color: #0f172a; font-size: 11pt; font-weight: 700; text-align: center; }
    .data-table td { font-size: 10pt; }
    .data-table tr.group-row td { background: #f8fafc; font-weight: 700; font-size: 10pt; }
    .center { text-align: center; }
    .num { font-variant-numeric: tabular-nums; }
    .desc { font-size: 10pt; line-height: 1.3; }
    .section-heading { font-size: 11pt; font-weight: 700; margin: 8px 0 4px; color: #0f172a; }
    .note-box { border: 1px solid #334155; padding: 7px 9px; min-height: 54px; font-size: 10pt; background: #ffffff; }
    .note-box.small { min-height: 44px; }
    .att-table { border-collapse: collapse; font-size: 10pt; border: 1px solid #334155; width: 100%; max-width: 310px; }
    .att-table td { padding: 4px 8px; border-bottom: 1px solid #cbd5e1; font-size: 10pt; }
    .two-col-summary { display: flex; gap: 14px; align-items: flex-start; margin-top: 6px; }
    .col-note { flex: 1.6; }
    .col-att { flex: 1; }
    .ttd-wrapper { margin-top: 12px; font-size: 10pt; }
    .ttd-top-table { width: 100%; border-collapse: collapse; }
    .ttd-left-col { width: 62%; vertical-align: top; text-align: left; }
    .ttd-right-col { width: 38%; vertical-align: top; text-align: left; }
    .ttd-space { height: 2.5cm; min-height: 2.5cm; display: flex; align-items: center; justify-content: flex-start; position: relative; }
    .ttd-space-kepsek { justify-content: center; height: 2.5cm; min-height: 2.5cm; }
    .ttd-img { height: 2.5cm; width: auto; object-fit: contain; display: block; }
    .ttd-space-kepsek .ttd-img { margin: 0 auto; }
    .ttd-dots { letter-spacing: 1px; color: #0f172a; }
    .ttd-name { font-weight: 700; font-size: 10pt; }
    .underline { text-decoration: underline; }
    .ttd-nip { font-size: 9.5pt; color: #0f172a; }
    .ttd-center-kepsek { margin-top: 6px; text-align: center; }
    .compact-mulok .ttd-space { height: 2.5cm; min-height: 2.5cm; }
    .compact-mulok .ttd-space-kepsek { height: 2.5cm; min-height: 2.5cm; }
    .compact-mulok .ttd-wrapper { margin-top: 6px; }
    .compact-mulok .section-heading { margin: 5px 0 3px; }
  </style>
</head>
<body>
  ${bodyPages}
</body>
</html>`;
  const slugKelas = kelas.nama_kelas.replace(/[^a-zA-Z0-9_-]/g, "_");
  const slugTarget = options.studentId ? students[0].nama.replace(/[^a-zA-Z0-9_-]/g, "_") : `Massal_${slugKelas}`;
  const filename = `Rapor_${options.templateType}_${slugTarget}_${period.semester}_${period.tahun_ajaran.replace("/", "-")}.pdf`;
  return { html: fullHtml, filename, resolvedMargins };
}
async function generatePdfFile(options) {
  ensureDirectories();
  const { html, filename, resolvedMargins } = await buildReportHtml(options);
  const executablePath = findChromeExecutable();
  if (!executablePath) {
    throw new Error(
      "Executable Chromium/Chrome tidak ditemukan. Set PUPPETEER_EXECUTABLE_PATH di .env atau instal Chromium."
    );
  }
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"]
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    const fileId = `rapor_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.pdf`;
    const filePath = path2.resolve(TEMP_PDF_DIR, fileId);
    await page.pdf({
      path: filePath,
      format: "A4",
      printBackground: true,
      margin: {
        top: `${resolvedMargins.top}mm`,
        right: `${resolvedMargins.right}mm`,
        bottom: `${resolvedMargins.bottom}mm`,
        left: `${resolvedMargins.left}mm`
      }
    });
    return { fileId, filename, filePath };
  } finally {
    await browser.close();
  }
}
async function generateClassPerStudentPdfFiles(options) {
  ensureDirectories();
  const students = await Student.find({ kelas_id: options.classId, is_active: true }).sort({ nama: 1 });
  if (students.length === 0) {
    throw new Error("Tidak ada murid aktif pada kelas yang dipilih.");
  }
  const executablePath = findChromeExecutable();
  if (!executablePath) {
    throw new Error(
      "Executable Chromium/Chrome tidak ditemukan. Set PUPPETEER_EXECUTABLE_PATH di .env atau instal Chromium."
    );
  }
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"]
  });
  const results = [];
  try {
    const page = await browser.newPage();
    for (const student of students) {
      const { html, filename, resolvedMargins } = await buildReportHtml({
        periodId: options.periodId,
        classId: options.classId,
        studentId: String(student._id),
        templateType: options.templateType,
        margins: options.margins
      });
      await page.setContent(html, { waitUntil: "load" });
      const fileId = `rapor_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.pdf`;
      const filePath = path2.resolve(TEMP_PDF_DIR, fileId);
      await page.pdf({
        path: filePath,
        format: "A4",
        printBackground: true,
        margin: {
          top: `${resolvedMargins.top}mm`,
          right: `${resolvedMargins.right}mm`,
          bottom: `${resolvedMargins.bottom}mm`,
          left: `${resolvedMargins.left}mm`
        }
      });
      results.push({
        studentId: String(student._id),
        fileId,
        filename,
        filePath
      });
    }
    return results;
  } finally {
    await browser.close();
  }
}
async function generateLegerPdfFile(payload) {
  ensureDirectories();
  const isGabungan = payload.mode === "gabungan" && payload.nasionalColumns.length > 0;
  const mulokPct = payload.mulokWeightPct ?? 50;
  const nasPct = payload.nasionalWeightPct ?? 50;
  const totalCols = 4 + payload.mulokColumns.length + (isGabungan ? 1 + payload.nasionalColumns.length + 1 : 0) + 3;
  const groupHeaderHtml = isGabungan ? `
      <tr>
        <th rowspan="2" class="hdr-base" style="width:26px;">No</th>
        <th rowspan="2" class="hdr-base" style="width:68px;">NIS</th>
        <th rowspan="2" class="hdr-base" style="width:74px;">NISN</th>
        <th rowspan="2" class="hdr-base" style="min-width:140px;">Nama Murid</th>
        <th colspan="${payload.mulokColumns.length + 1}" class="hdr-mulok">Muatan Lokal (Bobot ${mulokPct}%)</th>
        <th colspan="${payload.nasionalColumns.length + 1}" class="hdr-nasional">Muatan Nasional eRapor Resmi (Bobot ${nasPct}%)</th>
        <th colspan="3" class="hdr-rekap">Rekapitulasi Gabungan</th>
      </tr>
      <tr>
        ${payload.mulokColumns.map((c) => `<th class="hdr-mulok-sub">${escapeHtml(c.label)}${c.kkm !== void 0 ? `<br/><span class="kkm-sub">KKM ${c.kkm}</span>` : ""}</th>`).join("")}
        <th class="hdr-mulok-sub">Rata Mulok</th>
        ${payload.nasionalColumns.map((c) => `<th class="hdr-nasional-sub">${escapeHtml(c.label)}</th>`).join("")}
        <th class="hdr-nasional-sub">Rata Nas.</th>
        <th class="hdr-rekap-sub">Jumlah</th>
        <th class="hdr-rekap-sub">Rata-rata</th>
        <th class="hdr-rekap-sub">Rank</th>
      </tr>
    ` : `
      <tr>
        <th class="hdr-base" style="width:26px;">No</th>
        <th class="hdr-base" style="width:70px;">NIS</th>
        <th class="hdr-base" style="width:76px;">NISN</th>
        <th class="hdr-base" style="min-width:150px;">Nama Murid</th>
        ${payload.mulokColumns.map((c) => `<th class="hdr-mulok">${escapeHtml(c.label)}${c.kkm !== void 0 ? `<br/><span class="kkm-sub">KKM ${c.kkm}</span>` : ""}</th>`).join("")}
        <th class="hdr-rekap" style="width:56px;">Jumlah</th>
        <th class="hdr-rekap" style="width:60px;">Rata-rata</th>
        <th class="hdr-rekap" style="width:42px;">Rank</th>
      </tr>
    `;
  const bodyRowsHtml = payload.rows.length === 0 ? `<tr><td colspan="${totalCols}" class="center">Belum ada data murid pada kelas ini.</td></tr>` : payload.rows.map((row) => {
    const mulokCells = payload.mulokColumns.map((c) => `<td class="center num">${escapeHtml(String(row.mulokValues[c.key] ?? "-"))}</td>`).join("");
    const gabCells = isGabungan ? `
                <td class="center num bold">${row.rataMulok !== null ? roundUpScore(row.rataMulok) : "-"}</td>
                ${payload.nasionalColumns.map((c) => `<td class="center num">${escapeHtml(String(row.nasionalValues[c.key] ?? "-"))}</td>`).join("")}
                <td class="center num bold">${row.rataNasional !== null ? roundUpScore(row.rataNasional) : "-"}</td>
              ` : "";
    const nisText = row.nis || (row.nisNisn ? row.nisNisn.split("/")[0]?.trim() : "") || "-";
    const nisnText = row.nisn || (row.nisNisn ? row.nisNisn.split("/")[1]?.trim() : "") || "-";
    return `
              <tr>
                <td class="center num">${row.no}</td>
                <td class="center num" style="font-size:8pt;">${escapeHtml(nisText)}</td>
                <td class="center num" style="font-size:8pt;">${escapeHtml(nisnText)}</td>
                <td class="left bold">${escapeHtml(row.nama)}</td>
                ${mulokCells}
                ${gabCells}
                <td class="center num bold">${roundUpScore(row.jumlah)}</td>
                <td class="center num bold">${row.rataRata !== null ? roundUpScore(row.rataRata) : "-"}</td>
                <td class="center num bold rank-cell">${row.rank}</td>
              </tr>
            `;
  }).join("");
  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(payload.title)}</title>
  <style>
    @page { size: A4 landscape; margin: 8mm; }
    * { box-sizing: border-box; }
    body {
      font-family: Tahoma, Geneva, Verdana, sans-serif;
      font-size: 8.5pt;
      color: #0f172a;
      margin: 0;
      padding: 0;
      background: #ffffff;
    }
    .header-box {
      text-align: center;
      margin-bottom: 10px;
      border-bottom: 2px solid #0c4a36;
      padding-bottom: 6px;
    }
    .school-name { font-size: 12pt; font-weight: 700; color: #0c4a36; text-transform: uppercase; }
    .school-addr { font-size: 8pt; color: #475569; margin-top: 1px; }
    .leger-title { font-size: 11pt; font-weight: 700; color: #0f172a; margin-top: 5px; }
    .leger-sub { font-size: 9pt; font-weight: 600; color: #334155; margin-top: 2px; }
    table.leger { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 8pt; }
    table.leger th, table.leger td { border: 1px solid #334155; padding: 4px 5px; }
    table.leger th {
      font-weight: 700;
      text-align: center;
      vertical-align: middle;
      color: #ffffff;
    }
    .hdr-base { background-color: #0c4a36; color: #ffffff; }
    .hdr-mulok { background-color: #065f46; color: #ffffff; }
    .hdr-mulok-sub { background-color: #047857; color: #ffffff; }
    .hdr-nasional { background-color: #1e3a8a; color: #ffffff; }
    .hdr-nasional-sub { background-color: #1d4ed8; color: #ffffff; }
    .hdr-rekap { background-color: #b45309; color: #ffffff; }
    .hdr-rekap-sub { background-color: #d97706; color: #ffffff; }
    .kkm-sub { font-size: 7pt; font-weight: 400; color: #e2e8f0; }
    table.leger tbody tr:nth-child(even) td { background-color: #f8fafc; }
    .center { text-align: center; }
    .left { text-align: left; }
    .num { font-variant-numeric: tabular-nums; }
    .bold { font-weight: 700; }
    .rank-cell { background-color: #fef3c7 !important; color: #92400e; }
    .ttd-grid {
      margin-top: 14px;
      width: 100%;
      display: flex;
      justify-content: space-between;
      font-size: 8.5pt;
    }
    .ttd-col { width: 32%; }
    .ttd-space { height: 48px; }
    .ttd-name { font-weight: 700; text-decoration: underline; }
  </style>
</head>
<body>
  <div class="header-box">
    <div class="school-name">${escapeHtml(payload.schoolName)}</div>
    <div class="school-addr">${escapeHtml(payload.schoolAddr)}</div>
    <div class="leger-title">${escapeHtml(payload.title)}</div>
    <div class="leger-sub">${escapeHtml(payload.subtitle)}</div>
  </div>
  <table class="leger">
    <thead>${groupHeaderHtml}</thead>
    <tbody>${bodyRowsHtml}</tbody>
  </table>
  <div class="ttd-grid">
    <div class="ttd-col">
      <div>Mengetahui,</div>
      <div>Kepala Sekolah</div>
      <div class="ttd-space"></div>
      <div class="ttd-name">${escapeHtml(payload.kepsekName)}</div>
      <div>${escapeHtml(payload.kepsekNipLine)}</div>
    </div>
    <div class="ttd-col" style="text-align:right;">
      <div>${escapeHtml(payload.tempatCetak)}, ${escapeHtml(payload.titimangsa)}</div>
      <div>Wali Kelas ${escapeHtml(payload.kelasName)},</div>
      <div class="ttd-space"></div>
      <div class="ttd-name">${escapeHtml(payload.waliName)}</div>
      <div>${escapeHtml(payload.waliNipLine)}</div>
    </div>
  </div>
</body>
</html>`;
  const executablePath = findChromeExecutable();
  if (!executablePath) {
    throw new Error(
      "Executable Chromium/Chrome tidak ditemukan. Set PUPPETEER_EXECUTABLE_PATH di .env atau instal Chromium."
    );
  }
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"]
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    const fileId = `rapor_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.pdf`;
    const filePath = path2.resolve(TEMP_PDF_DIR, fileId);
    await page.pdf({
      path: filePath,
      format: "A4",
      landscape: true,
      printBackground: true,
      margin: { top: "8mm", right: "8mm", bottom: "8mm", left: "8mm" }
    });
    const safeClass = payload.kelasName.replace(/[^a-zA-Z0-9_-]/g, "_");
    return {
      fileId,
      filename: `Leger_Nilai_${safeClass}.pdf`,
      filePath
    };
  } finally {
    await browser.close();
  }
}

// server/imageUtils.ts
import fs2 from "fs";
import path3 from "path";
import sharp from "sharp";
async function processSignatureTransparentPng(originalFilename) {
  const safeOriginal = path3.basename(originalFilename);
  const inputPath = safeResolveInside(UPLOADS_DIR, safeOriginal);
  if (!inputPath || !fs2.existsSync(inputPath)) {
    throw new Error("File tanda tangan tidak ditemukan.");
  }
  const inputBuffer = await fs2.promises.readFile(inputPath);
  const { data, info } = await sharp(inputBuffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const width = info.width;
  const height = info.height;
  const channels = info.channels;
  const cornerCoords = [
    [0, 0],
    [Math.max(0, width - 1), 0],
    [0, Math.max(0, height - 1)],
    [Math.max(0, width - 1), Math.max(0, height - 1)]
  ];
  let bgR = 255;
  let bgG = 255;
  let bgB = 255;
  let lightCornerCount = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (const [cx, cy] of cornerCoords) {
    const idx = (cy * width + cx) * channels;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const a = data[idx + 3];
    if (a < 30) continue;
    const avg = (r + g + b) / 3;
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    if (avg > 170 && spread < 45) {
      sumR += r;
      sumG += g;
      sumB += b;
      lightCornerCount++;
    }
  }
  if (lightCornerCount > 0) {
    bgR = Math.round(sumR / lightCornerCount);
    bgG = Math.round(sumG / lightCornerCount);
    bgB = Math.round(sumB / lightCornerCount);
  }
  const output = Buffer.from(data);
  for (let i = 0; i < output.length; i += channels) {
    const a = output[i + 3];
    if (a === 0) continue;
    const r = output[i];
    const g = output[i + 1];
    const b = output[i + 2];
    const brightness = (r + g + b) / 3;
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    const distToBg = Math.sqrt((r - bgR) ** 2 + (g - bgG) ** 2 + (b - bgB) ** 2);
    if (brightness >= 232 && spread <= 32 || lightCornerCount > 0 && distToBg <= 36 && brightness >= 165) {
      output[i + 3] = 0;
    } else if (brightness >= 195 && spread <= 38 || lightCornerCount > 0 && distToBg <= 62 && brightness >= 145) {
      const ratio = lightCornerCount > 0 ? Math.min(1, Math.max(0, (62 - distToBg) / 26)) : Math.min(1, Math.max(0, (brightness - 195) / 37));
      output[i + 3] = Math.round(a * (1 - ratio));
    }
  }
  const outFilename = `ttd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.png`;
  const outPath = safeResolveInside(UPLOADS_DIR, outFilename);
  if (!outPath) {
    throw new Error("Lokasi penyimpanan tanda tangan tidak valid.");
  }
  await sharp(output, {
    raw: { width, height, channels: 4 }
  }).png().toFile(outPath);
  if (outPath !== inputPath) {
    fs2.unlink(inputPath, () => {
    });
  }
  return outFilename;
}

// server/excel.ts
import ExcelJS from "exceljs";
import * as XLSX from "xlsx";
var FONT_TAHOMA = { name: "Tahoma", size: 10 };
var FONT_HEADER = { name: "Tahoma", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
var FILL_EMERALD = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0C4A36" } };
var FILL_EMERALD_MID = { type: "pattern", pattern: "solid", fgColor: { argb: "FF065F46" } };
var FILL_EMERALD_SUB = { type: "pattern", pattern: "solid", fgColor: { argb: "FF047857" } };
var FILL_BLUE = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
var FILL_BLUE_SUB = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };
var FILL_AMBER = { type: "pattern", pattern: "solid", fgColor: { argb: "FFB45309" } };
var FILL_AMBER_SUB = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD97706" } };
var FILL_STRIPE = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
var FILL_RANK = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
var THIN_BORDER = {
  top: { style: "thin", color: { argb: "FFCBD5E1" } },
  left: { style: "thin", color: { argb: "FFCBD5E1" } },
  bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
  right: { style: "thin", color: { argb: "FFCBD5E1" } }
};
var DARK_BORDER = {
  top: { style: "thin", color: { argb: "FF334155" } },
  left: { style: "thin", color: { argb: "FF334155" } },
  bottom: { style: "thin", color: { argb: "FF334155" } },
  right: { style: "thin", color: { argb: "FF334155" } }
};
function sanitizeSheetName(raw, usedNames) {
  const cleaned = raw.replace(/[:\\/?*\[\]]/g, " ").replace(/\s+/g, " ").trim() || "Kelas";
  const base = cleaned.slice(0, 31).trim();
  if (!usedNames.has(base.toLowerCase())) {
    usedNames.add(base.toLowerCase());
    return base;
  }
  let idx = 2;
  while (idx < 100) {
    const suffix = ` (${idx})`;
    const candidate = `${base.slice(0, 31 - suffix.length).trim()}${suffix}`;
    if (!usedNames.has(candidate.toLowerCase())) {
      usedNames.add(candidate.toLowerCase());
      return candidate;
    }
    idx++;
  }
  return base;
}
function normalizeSheetCompare(name) {
  return name.replace(/[:\\/?*\[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31).toLowerCase();
}
function addInstructionSheet(wb, title, rows) {
  const ws = wb.addWorksheet("Petunjuk Pengisian");
  ws.getColumn(1).width = 28;
  ws.getColumn(2).width = 78;
  const titleRow = ws.addRow([title, ""]);
  ws.mergeCells("A1:B1");
  titleRow.height = 28;
  titleRow.getCell(1).font = { name: "Tahoma", size: 12, bold: true, color: { argb: "FFFFFFFF" } };
  titleRow.getCell(1).fill = FILL_EMERALD;
  titleRow.getCell(1).alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  const hdr = ws.addRow(["Bagian / Ketentuan", "Penjelasan & Aturan Pengisian"]);
  hdr.height = 22;
  hdr.eachCell((cell) => {
    cell.font = FONT_HEADER;
    cell.fill = FILL_EMERALD_MID;
    cell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    cell.border = THIN_BORDER;
  });
  rows.forEach(([key, val], idx) => {
    const r = ws.addRow([key, val]);
    r.height = Math.max(20, Math.ceil(val.length / 72) * 16 + 6);
    r.eachCell((cell, colIdx) => {
      cell.font = colIdx === 1 ? { ...FONT_TAHOMA, bold: true } : FONT_TAHOMA;
      if (idx % 2 === 1) cell.fill = FILL_STRIPE;
      cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true, indent: 1 };
      cell.border = THIN_BORDER;
    });
  });
  return ws;
}
async function buildGradesExcelWorkbook(params) {
  const { subject, classes, studentsByClass, grades, mode } = params;
  const wb = new ExcelJS.Workbook();
  const usedNames = /* @__PURE__ */ new Set(["petunjuk pengisian"]);
  const hasSubMapel = subject.sub_mapel && subject.sub_mapel.length > 0;
  const formatDesc = (fmt) => {
    if (fmt === "huruf") return "Huruf (Dropdown: A, B, C, D, E)";
    if (fmt === "level") return "Level Bacaan (Dropdown: IQRO 1 s.d. IQRO 6, Al-Qur'an)";
    return "Angka (0 sampai 100)";
  };
  const guideRows = [
    ["Mata Pelajaran", `${subject.nama_mapel} (KKM ${subject.kkm})`],
    ["Jenis Input", mode === "MULOK" ? "Nilai Muatan Lokal (Mulok)" : "Nilai Tengah Semester (STS)"],
    ["Daftar Kelas pada File Ini", classes.map((c) => c.nama_kelas).join(", ")],
    [
      "Format Penilaian",
      hasSubMapel ? subject.sub_mapel.map((s) => `${s.nama_sub}: ${formatDesc(s.format_nilai || subject.format_nilai)}`).join(" | ") : formatDesc(subject.format_nilai)
    ],
    [
      "Aturan Kolom Identitas",
      "JANGAN mengubah isi kolom No, NISN, NIS, Nama Murid, maupun nama tab sheet kelas karena digunakan untuk pencocokan otomatis saat import."
    ],
    [
      "Pengisian Dropdown Huruf/Level",
      "Untuk mapel/sub-mapel berformat Huruf atau Level, klik sel nilai lalu pilih langsung dari tanda panah dropdown yang muncul di sebelah kanan sel."
    ],
    [
      "Pengisian Nilai Angka",
      "Isikan angka bulat antara 0 sampai 100. Kosongkan sel apabila murid belum memiliki nilai."
    ],
    [
      "Cara Import ke Aplikasi",
      'Simpan file Excel ini (.xlsx), lalu klik tombol "Import Excel" pada halaman Input Nilai dan pilih file ini.'
    ]
  ];
  addInstructionSheet(wb, `PETUNJUK PENGISIAN TEMPLATE NILAI \u2014 ${subject.nama_mapel.toUpperCase()}`, guideRows);
  for (const cls of classes) {
    const classStudents = studentsByClass.get(String(cls._id)) || [];
    const sheetName = sanitizeSheetName(cls.nama_kelas, usedNames);
    const ws = wb.addWorksheet(sheetName);
    const headers = ["No", "NISN", "NIS", "Nama Murid"];
    const colFormats = ["meta", "meta", "meta", "meta"];
    if (hasSubMapel) {
      for (const sub of subject.sub_mapel) {
        headers.push(sub.nama_sub);
        colFormats.push(sub.format_nilai || subject.format_nilai);
      }
    } else {
      headers.push("Nilai");
      colFormats.push(subject.format_nilai);
      if (mode === "MULOK") {
        headers.push("Catatan");
        colFormats.push("note");
      }
    }
    const headerRow = ws.addRow(headers);
    headerRow.height = 26;
    headerRow.eachCell((cell) => {
      cell.font = FONT_HEADER;
      cell.fill = FILL_EMERALD;
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      cell.border = DARK_BORDER;
    });
    classStudents.forEach((st, idx) => {
      const rowValues = [idx + 1, st.nisn || "", st.nis || "", st.nama];
      if (hasSubMapel) {
        for (const sub of subject.sub_mapel) {
          const g = grades.find(
            (item) => String(item.student_id) === String(st._id) && String(item.sub_subject_id || "") === String(sub._id)
          );
          const fmt = sub.format_nilai || subject.format_nilai;
          if (fmt === "angka") {
            rowValues.push(
              g?.nilai_angka !== null && g?.nilai_angka !== void 0 ? roundUpScore(Number(g.nilai_angka)) : ""
            );
          } else {
            rowValues.push(g?.nilai_huruf || "");
          }
        }
      } else {
        const g = grades.find((item) => String(item.student_id) === String(st._id) && !item.sub_subject_id);
        if (subject.format_nilai === "angka") {
          rowValues.push(
            g?.nilai_angka !== null && g?.nilai_angka !== void 0 ? roundUpScore(Number(g.nilai_angka)) : ""
          );
        } else {
          rowValues.push(g?.nilai_huruf || "");
        }
        if (mode === "MULOK") {
          rowValues.push(g?.capaian_kompetensi || "");
        }
      }
      const row = ws.addRow(rowValues);
      row.height = 20;
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        const fmt = colFormats[colNumber - 1];
        cell.font = FONT_TAHOMA;
        if (idx % 2 === 1) cell.fill = FILL_STRIPE;
        cell.border = THIN_BORDER;
        cell.alignment = {
          vertical: "middle",
          horizontal: colNumber === 4 || fmt === "note" ? "left" : "center"
        };
        if (fmt === "huruf") {
          cell.dataValidation = {
            type: "list",
            allowBlank: true,
            formulae: ['"A,B,C,D,E"'],
            showErrorMessage: true,
            errorTitle: "Nilai Huruf Tidak Valid",
            error: "Pilih nilai huruf dari dropdown: A, B, C, D, atau E."
          };
        } else if (fmt === "level") {
          cell.dataValidation = {
            type: "list",
            allowBlank: true,
            formulae: [`"IQRO 1,IQRO 2,IQRO 3,IQRO 4,IQRO 5,IQRO 6,Al-Qur'an"`],
            showErrorMessage: true,
            errorTitle: "Level Bacaan Tidak Valid",
            error: "Pilih level bacaan dari daftar dropdown."
          };
        } else if (fmt === "angka") {
          cell.dataValidation = {
            type: "decimal",
            operator: "between",
            allowBlank: true,
            formulae: [0, 100],
            showErrorMessage: true,
            errorTitle: "Nilai Angka Tidak Valid",
            error: "Masukkan angka antara 0 hingga 100."
          };
        }
      });
    });
    ws.columns = headers.map((h, i) => ({
      width: i === 0 ? 6 : i === 1 || i === 2 ? 15 : i === 3 ? 34 : Math.max(18, h.length + 5)
    }));
  }
  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
async function buildAttendanceExcelWorkbook(params) {
  const { students, attendances } = params;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Kehadiran");
  const headers = ["No", "NISN", "NIS", "Nama Murid", "Sakit", "Izin", "Tanpa Keterangan"];
  const headerRow = ws.addRow(headers);
  headerRow.height = 25;
  headerRow.eachCell((cell) => {
    cell.font = FONT_HEADER;
    cell.fill = FILL_EMERALD;
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = DARK_BORDER;
  });
  students.forEach((st, idx) => {
    const att = attendances.find((a) => String(a.student_id) === String(st._id));
    const row = ws.addRow([
      idx + 1,
      st.nisn || "",
      st.nis || "",
      st.nama,
      att?.sakit ?? 0,
      att?.izin ?? 0,
      att?.tanpa_keterangan ?? 0
    ]);
    row.height = 20;
    row.eachCell((cell, colIdx) => {
      cell.font = FONT_TAHOMA;
      if (idx % 2 === 1) cell.fill = FILL_STRIPE;
      cell.border = THIN_BORDER;
      cell.alignment = { vertical: "middle", horizontal: colIdx === 4 ? "left" : "center" };
    });
  });
  ws.columns = [
    { width: 6 },
    { width: 15 },
    { width: 14 },
    { width: 32 },
    { width: 11 },
    { width: 11 },
    { width: 20 }
  ];
  addInstructionSheet(wb, "PETUNJUK PENGISIAN KEHADIRAN MURID", [
    ["Kolom Identitas", "Jangan mengubah kolom No, NISN, NIS, dan Nama Murid."],
    ["Sakit / Izin / Tanpa Keterangan", "Isikan jumlah hari ketidakhadiran (angka bulat >= 0)."]
  ]);
  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
async function buildEkskulExcelWorkbook(params) {
  const { students, entries } = params;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Nilai Ekskul");
  const headers = ["No", "NISN", "NIS", "Nama Murid", "Kelas", "Ikut (Ya/Tidak)", "Predikat (A/B/C/D)", "Keterangan (Opsional)"];
  const headerRow = ws.addRow(headers);
  headerRow.height = 25;
  headerRow.eachCell((cell) => {
    cell.font = FONT_HEADER;
    cell.fill = FILL_EMERALD;
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = DARK_BORDER;
  });
  students.forEach((st, idx) => {
    const existing = entries.find((e) => String(e.student_id) === String(st._id));
    const kelasNama = st.kelas_id && typeof st.kelas_id === "object" && "nama_kelas" in st.kelas_id ? String(st.kelas_id.nama_kelas || "") : "";
    const row = ws.addRow([
      idx + 1,
      st.nisn || "",
      st.nis || "",
      st.nama,
      kelasNama,
      existing ? "Ya" : "Tidak",
      existing?.nilai || (existing ? "B" : ""),
      existing?.keterangan || ""
    ]);
    row.height = 20;
    row.eachCell({ includeEmpty: true }, (cell, colIdx) => {
      cell.font = FONT_TAHOMA;
      if (idx % 2 === 1) cell.fill = FILL_STRIPE;
      cell.border = THIN_BORDER;
      cell.alignment = { vertical: "middle", horizontal: colIdx === 4 || colIdx === 8 ? "left" : "center" };
      if (colIdx === 6) {
        cell.dataValidation = {
          type: "list",
          allowBlank: true,
          formulae: ['"Ya,Tidak"']
        };
      } else if (colIdx === 7) {
        cell.dataValidation = {
          type: "list",
          allowBlank: true,
          formulae: ['"A,B,C,D"']
        };
      }
    });
  });
  ws.columns = [
    { width: 6 },
    { width: 15 },
    { width: 14 },
    { width: 30 },
    { width: 12 },
    { width: 17 },
    { width: 19 },
    { width: 42 }
  ];
  addInstructionSheet(wb, "PETUNJUK PENGISIAN NILAI EKSKUL", [
    ["Kolom Ikut", 'Pilih "Ya" atau "Tidak" dari dropdown.'],
    ["Kolom Predikat", "Pilih A (Sangat baik), B (Baik), C (Cukup baik), atau D (Kurang baik) dari dropdown."]
  ]);
  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
async function buildHomeroomEkskulExcelWorkbook(params) {
  const { kelasName, students, entries, ekskulNames } = params;
  const wb = new ExcelJS.Workbook();
  const cleanEkskulNames = Array.from(new Set(ekskulNames.map((n) => n.trim()).filter(Boolean)));
  const wsData = wb.addWorksheet("Nilai Ekskul");
  const headers = [
    "No",
    "NISN",
    "NIS",
    "Nama Murid",
    "Ekskul 1",
    "Nilai 1",
    "Ekskul 2",
    "Nilai 2",
    "Ekskul 3",
    "Nilai 3"
  ];
  const headerRow = wsData.addRow(headers);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = FONT_HEADER;
    cell.fill = FILL_EMERALD;
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = DARK_BORDER;
  });
  const guideWs = addInstructionSheet(wb, `PETUNJUK PENGISIAN EKSKUL KELAS ${kelasName.toUpperCase()}`, [
    ["Maksimal Ekskul", "Setiap murid dapat mengikuti maksimal 3 kegiatan ekstrakurikuler (Ekskul 1, Ekskul 2, dan Ekskul 3)."],
    ["Dropdown Nama Ekskul", "Klik kolom Ekskul 1 / Ekskul 2 / Ekskul 3 untuk memilih nama ekstrakurikuler dari daftar dropdown resmi sekolah."],
    ["Dropdown Nilai Predikat", "Klik kolom Nilai 1 / Nilai 2 / Nilai 3 untuk memilih predikat: A (Sangat baik), B (Baik), C (Cukup baik), atau D (Kurang baik)."],
    ["Keterangan Otomatis", "Keterangan capaian pada rapor diisi otomatis berdasarkan predikat yang dipilih (tanpa perlu menulis deskripsi manual)."],
    ["Kolom Identitas", "Jangan mengubah kolom No, NISN, NIS, dan Nama Murid."]
  ]);
  guideWs.getColumn(5).width = 28;
  const refHeader = guideWs.getCell("E1");
  refHeader.value = "Daftar Nama Ekskul (Referensi Dropdown)";
  refHeader.font = FONT_HEADER;
  refHeader.fill = FILL_EMERALD;
  refHeader.alignment = { vertical: "middle", horizontal: "center" };
  refHeader.border = DARK_BORDER;
  const listToUse = cleanEkskulNames.length > 0 ? cleanEkskulNames : ["Pramuka"];
  listToUse.forEach((name, idx) => {
    const c = guideWs.getCell(`E${idx + 2}`);
    c.value = name;
    c.font = FONT_TAHOMA;
    c.border = THIN_BORDER;
  });
  const ekskulRangeFormula = `='Petunjuk Pengisian'!$E$2:$E$${listToUse.length + 1}`;
  students.forEach((st, idx) => {
    const studentEntries = entries.filter((e) => String(e.student_id) === String(st._id)).slice(0, 3);
    const e1 = studentEntries[0];
    const e2 = studentEntries[1];
    const e3 = studentEntries[2];
    const row = wsData.addRow([
      idx + 1,
      st.nisn || "",
      st.nis || "",
      st.nama,
      e1?.nama_ekskul || "",
      e1?.nilai || "",
      e2?.nama_ekskul || "",
      e2?.nilai || "",
      e3?.nama_ekskul || "",
      e3?.nilai || ""
    ]);
    row.height = 20;
    row.eachCell({ includeEmpty: true }, (cell, colIdx) => {
      cell.font = FONT_TAHOMA;
      if (idx % 2 === 1) cell.fill = FILL_STRIPE;
      cell.border = THIN_BORDER;
      cell.alignment = {
        vertical: "middle",
        horizontal: colIdx === 4 ? "left" : "center"
      };
      if (colIdx === 5 || colIdx === 7 || colIdx === 9) {
        cell.dataValidation = {
          type: "list",
          allowBlank: true,
          formulae: [ekskulRangeFormula],
          showErrorMessage: true,
          errorTitle: "Nama Ekskul Tidak Valid",
          error: "Pilih nama ekstrakurikuler dari daftar dropdown."
        };
      } else if (colIdx === 6 || colIdx === 8 || colIdx === 10) {
        cell.dataValidation = {
          type: "list",
          allowBlank: true,
          formulae: ['"A,B,C,D"'],
          showErrorMessage: true,
          errorTitle: "Predikat Nilai Tidak Valid",
          error: "Pilih predikat nilai dari dropdown: A, B, C, atau D."
        };
      }
    });
  });
  wsData.columns = [
    { width: 6 },
    { width: 15 },
    { width: 14 },
    { width: 32 },
    { width: 22 },
    { width: 10 },
    { width: 22 },
    { width: 10 },
    { width: 22 },
    { width: 10 }
  ];
  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
async function buildLegerExcelWorkbook(payload) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Leger Nilai");
  const isGabungan = payload.mode === "gabungan" && payload.nasionalColumns.length > 0;
  const mulokPct = payload.mulokWeightPct ?? 50;
  const nasPct = payload.nasionalWeightPct ?? 50;
  const totalCols = 4 + payload.mulokColumns.length + (isGabungan ? 1 + payload.nasionalColumns.length + 1 : 0) + 3;
  const lastColLetter = ws.getColumn(totalCols).letter;
  const r1 = ws.addRow([payload.schoolName.toUpperCase()]);
  ws.mergeCells(`A1:${lastColLetter}1`);
  r1.height = 24;
  r1.getCell(1).font = { name: "Tahoma", size: 13, bold: true, color: { argb: "FF0C4A36" } };
  r1.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
  const r2 = ws.addRow([payload.title]);
  ws.mergeCells(`A2:${lastColLetter}2`);
  r2.height = 20;
  r2.getCell(1).font = { name: "Tahoma", size: 11, bold: true, color: { argb: "FF0F172A" } };
  r2.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
  const r3 = ws.addRow([payload.subtitle]);
  ws.mergeCells(`A3:${lastColLetter}3`);
  r3.height = 18;
  r3.getCell(1).font = { name: "Tahoma", size: 9.5, color: { argb: "FF334155" } };
  r3.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
  ws.addRow([]);
  if (isGabungan) {
    const groupHeaderValues = ["No", "NIS", "NISN", "Nama Murid"];
    const mulokSpan = payload.mulokColumns.length + 1;
    groupHeaderValues.push(`Muatan Lokal (Bobot ${mulokPct}%)`);
    for (let i = 1; i < mulokSpan; i++) groupHeaderValues.push("");
    const nasSpan = payload.nasionalColumns.length + 1;
    groupHeaderValues.push(`Muatan Nasional eRapor Resmi (Bobot ${nasPct}%)`);
    for (let i = 1; i < nasSpan; i++) groupHeaderValues.push("");
    groupHeaderValues.push("Rekapitulasi Gabungan", "", "");
    const grpRow = ws.addRow(groupHeaderValues);
    grpRow.height = 24;
    const subHeaderValues = [
      "",
      "",
      "",
      "",
      ...payload.mulokColumns.map((c) => c.kkm !== void 0 ? `${c.label}
(KKM ${c.kkm})` : c.label),
      "Rata Mulok",
      ...payload.nasionalColumns.map((c) => c.label),
      "Rata Nas.",
      "Jumlah",
      "Rata-rata",
      "Rank"
    ];
    const subRow = ws.addRow(subHeaderValues);
    subRow.height = 30;
    ws.mergeCells("A5:A6");
    ws.mergeCells("B5:B6");
    ws.mergeCells("C5:C6");
    ws.mergeCells("D5:D6");
    const mulokStartCol = 5;
    const mulokEndCol = mulokStartCol + mulokSpan - 1;
    if (mulokEndCol > mulokStartCol) {
      ws.mergeCells(5, mulokStartCol, 5, mulokEndCol);
    }
    const nasStartCol = mulokEndCol + 1;
    const nasEndCol = nasStartCol + nasSpan - 1;
    if (nasEndCol > nasStartCol) {
      ws.mergeCells(5, nasStartCol, 5, nasEndCol);
    }
    const rekapStartCol = nasEndCol + 1;
    const rekapEndCol = rekapStartCol + 2;
    ws.mergeCells(5, rekapStartCol, 5, rekapEndCol);
    for (let col = 1; col <= totalCols; col++) {
      const topCell = grpRow.getCell(col);
      const botCell = subRow.getCell(col);
      topCell.font = FONT_HEADER;
      botCell.font = FONT_HEADER;
      topCell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      botCell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      topCell.border = DARK_BORDER;
      botCell.border = DARK_BORDER;
      if (col <= 4) {
        topCell.fill = FILL_EMERALD;
        botCell.fill = FILL_EMERALD;
      } else if (col <= mulokEndCol) {
        topCell.fill = FILL_EMERALD_MID;
        botCell.fill = FILL_EMERALD_SUB;
      } else if (col <= nasEndCol) {
        topCell.fill = FILL_BLUE;
        botCell.fill = FILL_BLUE_SUB;
      } else {
        topCell.fill = FILL_AMBER;
        botCell.fill = FILL_AMBER_SUB;
      }
    }
  } else {
    const hdrValues = [
      "No",
      "NIS",
      "NISN",
      "Nama Murid",
      ...payload.mulokColumns.map((c) => c.kkm !== void 0 ? `${c.label}
(KKM ${c.kkm})` : c.label),
      "Jumlah",
      "Rata-rata",
      "Rank"
    ];
    const hdrRow = ws.addRow(hdrValues);
    hdrRow.height = 30;
    const mulokEndCol = 4 + payload.mulokColumns.length;
    hdrRow.eachCell((cell, col) => {
      cell.font = FONT_HEADER;
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      cell.border = DARK_BORDER;
      if (col <= 4) {
        cell.fill = FILL_EMERALD;
      } else if (col <= mulokEndCol) {
        cell.fill = FILL_EMERALD_SUB;
      } else {
        cell.fill = FILL_AMBER;
      }
    });
  }
  payload.rows.forEach((r, idx) => {
    const nisText = r.nis || (r.nisNisn ? r.nisNisn.split("/")[0]?.trim() : "") || "-";
    const nisnText = r.nisn || (r.nisNisn ? r.nisNisn.split("/")[1]?.trim() : "") || "-";
    const vals = [r.no, nisText, nisnText, r.nama];
    for (const c of payload.mulokColumns) {
      const v = r.mulokValues[c.key];
      vals.push(v !== void 0 && v !== null && v !== "-" ? v : "-");
    }
    if (isGabungan) {
      vals.push(r.rataMulok !== null ? roundUpScore(r.rataMulok) : "-");
      for (const c of payload.nasionalColumns) {
        const v = r.nasionalValues[c.key];
        vals.push(v !== void 0 && v !== null && v !== "-" ? v : "-");
      }
      vals.push(r.rataNasional !== null ? roundUpScore(r.rataNasional) : "-");
    }
    vals.push(roundUpScore(r.jumlah));
    vals.push(r.rataRata !== null ? roundUpScore(r.rataRata) : "-");
    vals.push(r.rank);
    const row = ws.addRow(vals);
    row.height = 20;
    row.getCell(2).numFmt = "@";
    row.getCell(3).numFmt = "@";
    row.eachCell((cell, col) => {
      const isBold = col === 4 || col >= totalCols - 2 || isGabungan && (col === 5 + payload.mulokColumns.length || col === totalCols - 3);
      cell.font = { ...FONT_TAHOMA, bold: isBold };
      if (col === totalCols) {
        cell.fill = FILL_RANK;
      } else if (idx % 2 === 1) {
        cell.fill = FILL_STRIPE;
      }
      cell.border = DARK_BORDER;
      cell.alignment = { vertical: "middle", horizontal: col === 4 ? "left" : "center" };
    });
  });
  for (let col = 1; col <= totalCols; col++) {
    if (col === 1) ws.getColumn(col).width = 6;
    else if (col === 2) ws.getColumn(col).width = 14;
    else if (col === 3) ws.getColumn(col).width = 16;
    else if (col === 4) ws.getColumn(col).width = 30;
    else if (col >= totalCols - 2) ws.getColumn(col).width = 12;
    else ws.getColumn(col).width = 15;
  }
  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
function readWorkbookSafe(buffer) {
  return XLSX.read(buffer, {
    type: "buffer",
    cellFormula: false,
    cellHTML: false
  });
}
function matchStudentInList(row, students) {
  const getVal = (candidates) => {
    for (const key of Object.keys(row)) {
      const k = key.trim().toLowerCase();
      if (candidates.includes(k)) {
        return String(row[key] ?? "").trim();
      }
    }
    return "";
  };
  const nisn = getVal(["nisn"]);
  if (nisn) {
    const found = students.find((s) => (s.nisn || "").trim() === nisn);
    if (found) return found;
  }
  const nis = getVal(["nis"]);
  if (nis) {
    const found = students.find((s) => (s.nis || "").trim() === nis);
    if (found) return found;
  }
  const nama = getVal(["nama murid", "nama", "nama siswa", "nama peserta didik"]).toLowerCase();
  if (nama) {
    const found = students.find((s) => s.nama.trim().toLowerCase() === nama);
    if (found) return found;
  }
  return void 0;
}
function normalizeClassToken(name) {
  return name.replace(/[:\\/?*\[\]]/g, " ").replace(/\bkelas\b/gi, "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
}
function extractDetectedClassFromSheet(grid, limitRow) {
  for (let r = 0; r < Math.min(limitRow, grid.length); r++) {
    const row = grid[r] || [];
    for (let c = 0; c < row.length; c++) {
      const cellStr = String(row[c] ?? "").replace(/\s+/g, " ").trim();
      if (!cellStr) continue;
      if (/^kelas$/i.test(cellStr)) {
        for (let k = c + 1; k < Math.min(c + 4, row.length); k++) {
          const nextVal = String(row[k] ?? "").replace(/^[:\s-]+/, "").trim();
          if (nextVal) return nextVal;
        }
      }
      const inlineMatch = cellStr.match(/^kelas\s*[:\-]\s*(.+)$/i);
      if (inlineMatch && inlineMatch[1].trim()) {
        return inlineMatch[1].trim();
      }
    }
  }
  return "";
}
function parseOfficialEraporLeger(buffer, students, preferredClassName) {
  const wb = readWorkbookSafe(buffer);
  if (wb.SheetNames.length === 0) {
    throw new Error("File Excel eRapor resmi tidak memiliki sheet.");
  }
  let sheetName = wb.SheetNames[0];
  if (preferredClassName && wb.SheetNames.length > 1) {
    const normPref = normalizeSheetCompare(preferredClassName);
    const tokenPref = normalizeClassToken(preferredClassName);
    const matchedByName = wb.SheetNames.find((s) => {
      const ns = normalizeSheetCompare(s);
      const ts = normalizeClassToken(s);
      return ns.includes(normPref) || normPref.includes(ns) || tokenPref && ts && (ts === tokenPref || ts.includes(tokenPref) || tokenPref.includes(ts));
    });
    if (matchedByName) {
      sheetName = matchedByName;
    } else if (tokenPref) {
      for (const candidateName of wb.SheetNames) {
        const candidateGrid = XLSX.utils.sheet_to_json(wb.Sheets[candidateName], {
          header: 1,
          defval: ""
        });
        const detected = extractDetectedClassFromSheet(candidateGrid, 8);
        if (detected && normalizeClassToken(detected) === tokenPref) {
          sheetName = candidateName;
          break;
        }
      }
    }
  }
  const ws = wb.Sheets[sheetName];
  const grid = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
  let headerRowIdx = -1;
  for (let r = 0; r < Math.min(25, grid.length); r++) {
    const rowCells = (grid[r] || []).map((c) => String(c ?? "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase());
    const hasNameCol = rowCells.some(
      (c) => c === "nama" || c === "nama murid" || c === "nama siswa" || c === "nama peserta didik" || c === "nama lengkap"
    );
    if (hasNameCol && rowCells.filter(Boolean).length >= 3) {
      headerRowIdx = r;
      break;
    }
  }
  if (headerRowIdx === -1) {
    throw new Error(
      'Header tabel Leger eRapor tidak dikenali. Pastikan file memuat kolom "Nama" / "Nama Siswa" / "NISN" dan kolom nilai mata pelajaran.'
    );
  }
  const detectedClass = extractDetectedClassFromSheet(grid, headerRowIdx);
  const topHeaderCells = (grid[headerRowIdx] || []).map(
    (c) => String(c ?? "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase()
  );
  let colIdxNoHint = topHeaderCells.findIndex((c) => ["no", "no.", "nomor"].includes(c));
  const colIdxNamaHint = topHeaderCells.findIndex(
    (c) => ["nama", "nama murid", "nama siswa", "nama peserta didik", "nama lengkap"].includes(c)
  );
  const colIdxNisnHint = topHeaderCells.findIndex((c) => ["nisn", "nis / nisn", "nis/nisn"].includes(c));
  const colIdxNisHint = topHeaderCells.findIndex((c) => c === "nis");
  const headerKeywordSet = /* @__PURE__ */ new Set([
    "no",
    "no.",
    "nomor",
    "nama",
    "nama murid",
    "nama siswa",
    "nama peserta didik",
    "nama lengkap",
    "nisn",
    "nis",
    "sakit",
    "izin",
    "ijin",
    "alpa",
    "alpha",
    "ketidakhadiran",
    "kehadiran",
    "mata pelajaran"
  ]);
  let dataStartRowIdx = headerRowIdx + 1;
  for (let r = headerRowIdx + 1; r < Math.min(grid.length, headerRowIdx + 12); r++) {
    const row = grid[r] || [];
    const namaCell = colIdxNamaHint >= 0 ? String(row[colIdxNamaHint] ?? "").trim() : "";
    const lowNama = namaCell.toLowerCase();
    const nisnCell = colIdxNisnHint >= 0 ? String(row[colIdxNisnHint] ?? "").trim() : "";
    const nisCell = colIdxNisHint >= 0 ? String(row[colIdxNisHint] ?? "").trim() : "";
    const noCell = colIdxNoHint >= 0 ? String(row[colIdxNoHint] ?? "").trim() : String(row[0] ?? "").trim();
    if (!namaCell || headerKeywordSet.has(lowNama)) {
      continue;
    }
    const numericCells = row.filter((v) => {
      const s = String(v ?? "").replace(",", ".").trim();
      return s !== "" && !Number.isNaN(Number(s));
    }).length;
    const hasNumericNo = /^\d+$/.test(noCell);
    const hasStudentId = nisnCell && !headerKeywordSet.has(nisnCell.toLowerCase()) || nisCell && !headerKeywordSet.has(nisCell.toLowerCase());
    if (hasNumericNo || hasStudentId || numericCells >= 2) {
      dataStartRowIdx = r;
      break;
    }
  }
  const headerEndRowIdx = Math.max(headerRowIdx, dataStartRowIdx - 1);
  const merges = Array.isArray(ws["!merges"]) ? ws["!merges"] : [];
  const isHorizontalBannerCell = (r, c) => merges.some((m) => r >= m.s.r && r <= m.e.r && c >= m.s.c && c <= m.e.c && m.e.c > m.s.c);
  const bannerSkipSet = /* @__PURE__ */ new Set([
    "mata pelajaran",
    "muatan pelajaran",
    "mapel",
    "muatan nasional",
    "muatan lokal",
    "mulok",
    "ketidakhadiran",
    "kehadiran",
    "absensi",
    "nilai rapor",
    "nilai",
    "rekapitulasi"
  ]);
  const skipSet = /* @__PURE__ */ new Set([
    "no",
    "no.",
    "nomor",
    "nis",
    "nisn",
    "nis / nisn",
    "nis/nisn",
    "nama",
    "nama murid",
    "nama siswa",
    "nama peserta didik",
    "nama lengkap",
    "jk",
    "l/p",
    "jenis kelamin",
    "kelas",
    "rombel",
    "jumlah",
    "jumlah nilai",
    "total",
    "jml",
    "rata-rata",
    "rata rata",
    "rata2",
    "rerata",
    "rerata nilai",
    "nilai rata-rata",
    "rank",
    "ranking",
    "peringkat",
    "sakit",
    "izin",
    "ijin",
    "alpa",
    "alpha",
    "tanpa keterangan",
    "absen",
    "absensi",
    "kehadiran",
    "ketidakhadiran",
    "ket",
    "keterangan",
    "predikat",
    "sikap",
    "angka",
    "deskripsi"
  ]);
  let maxCols = 0;
  for (let r = headerRowIdx; r <= headerEndRowIdx; r++) {
    maxCols = Math.max(maxCols, (grid[r] || []).length);
  }
  let colIdxNisn = -1;
  let colIdxNis = -1;
  let colIdxNama = -1;
  const subjectColumns = [];
  for (let colIndex = 0; colIndex < maxCols; colIndex++) {
    let rawLabel = "";
    for (let r = headerEndRowIdx; r >= headerRowIdx; r--) {
      if (isHorizontalBannerCell(r, colIndex)) continue;
      const candidate = String((grid[r] || [])[colIndex] ?? "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
      if (!candidate) continue;
      if (bannerSkipSet.has(candidate.toLowerCase())) continue;
      rawLabel = candidate;
      break;
    }
    const low = rawLabel.toLowerCase();
    if (!low) continue;
    if (low === "nisn") {
      colIdxNisn = colIndex;
      continue;
    }
    if (low === "nis") {
      colIdxNis = colIndex;
      continue;
    }
    if (["nama", "nama murid", "nama siswa", "nama peserta didik", "nama lengkap"].includes(low)) {
      colIdxNama = colIndex;
      continue;
    }
    if (low === "nis / nisn" || low === "nis/nisn") {
      colIdxNisn = colIndex;
      continue;
    }
    if (skipSet.has(low) || low.startsWith("rata") || low.startsWith("jumlah") || low.startsWith("ketidakhadiran")) {
      continue;
    }
    subjectColumns.push({ colIndex, label: rawLabel });
  }
  if (subjectColumns.length === 0) {
    throw new Error("Tidak ditemukan kolom mata pelajaran muatan nasional pada file Leger eRapor yang diunggah.");
  }
  const seenLabels = /* @__PURE__ */ new Map();
  const nationalSubjects = subjectColumns.map((sc) => {
    const cnt = seenLabels.get(sc.label) || 0;
    seenLabels.set(sc.label, cnt + 1);
    const uniqueLabel = cnt === 0 ? sc.label : `${sc.label} (${cnt + 1})`;
    sc.label = uniqueLabel;
    return uniqueLabel;
  });
  const stripLeadingZeros = (v) => v.replace(/^0+/, "");
  const scoresByStudent = {};
  let matchedCount = 0;
  let totalRows = 0;
  for (let r = dataStartRowIdx; r < grid.length; r++) {
    const row = grid[r] || [];
    const namaRaw = colIdxNama >= 0 ? String(row[colIdxNama] ?? "").replace(/\s+/g, " ").trim() : "";
    const nisnRaw = colIdxNisn >= 0 ? String(row[colIdxNisn] ?? "").trim() : "";
    const nisRaw = colIdxNis >= 0 ? String(row[colIdxNis] ?? "").trim() : "";
    if (!namaRaw && !nisnRaw && !nisRaw) continue;
    const lowName = namaRaw.toLowerCase();
    if ([
      "jumlah",
      "jumlah nilai",
      "rata-rata",
      "rata rata",
      "nilai rata-rata",
      "nilai tertinggi",
      "nilai terendah",
      "tertinggi",
      "terendah"
    ].includes(lowName)) {
      continue;
    }
    totalRows++;
    const nisnNoZero = stripLeadingZeros(nisnRaw);
    const nisNoZero = stripLeadingZeros(nisRaw);
    const student = (nisnRaw ? students.find((s) => {
      const sNisn = (s.nisn || "").trim();
      if (!sNisn) return false;
      return sNisn === nisnRaw || nisnNoZero.length >= 6 && stripLeadingZeros(sNisn) === nisnNoZero;
    }) : void 0) || (nisRaw ? students.find((s) => {
      const sNis = (s.nis || "").trim();
      if (!sNis) return false;
      return sNis === nisRaw || nisNoZero.length >= 4 && stripLeadingZeros(sNis) === nisNoZero;
    }) : void 0) || (namaRaw ? students.find((s) => s.nama.trim().replace(/\s+/g, " ").toLowerCase() === lowName) : void 0);
    if (!student) continue;
    matchedCount++;
    const scoreMap = {};
    for (const sc of subjectColumns) {
      const rawVal = row[sc.colIndex];
      if (rawVal === "" || rawVal === null || rawVal === void 0 || rawVal === "-") {
        scoreMap[sc.label] = null;
      } else {
        const cleaned = String(rawVal).replace(",", ".").trim();
        const num = Number(cleaned);
        scoreMap[sc.label] = Number.isFinite(num) ? roundUpScore(num) : null;
      }
    }
    scoresByStudent[String(student._id)] = scoreMap;
  }
  return {
    sheetName,
    ...detectedClass ? { detectedClass } : {},
    matchedCount,
    totalRows,
    nationalSubjects,
    scoresByStudent
  };
}

// server/routes.ts
ensureDirectories();
var storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path4.extname(file.originalname).toLowerCase();
    const allowedExt = [".png", ".jpg", ".jpeg", ".webp"];
    const safeExt = allowedExt.includes(ext) ? ext : ".png";
    cb(null, `asset_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${safeExt}`);
  }
});
var upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (["image/png", "image/jpeg", "image/webp"].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Format file harus PNG, JPG, atau WEBP (maksimal 2MB)."));
    }
  }
});
var uploadExcel = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
});
var uploadBackup = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }
});
function sanitizePlainValue(val) {
  if (val === null || val === void 0) return val;
  if (Array.isArray(val)) return val.map(sanitizePlainValue);
  if (typeof val === "object") {
    const clean = {};
    for (const [k, v] of Object.entries(val)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype" || k.startsWith("$")) continue;
      clean[k] = sanitizePlainValue(v);
    }
    return clean;
  }
  return val;
}
function canManageHomeroomClass(user, kelasId) {
  if (!user) return false;
  if (user.role === "admin" || user.role === "kurikulum") return true;
  return user.homeroomClassIds.includes(String(kelasId));
}
function createApiRouter() {
  const router = Router();
  router.get("/public/school", async (_req, res) => {
    const [settings, activePeriod] = await Promise.all([
      Setting.findOne(),
      Period.findOne({ is_active: true })
    ]);
    res.json({
      nama_sekolah: settings?.nama_sekolah || "SMP IBNU AQIL",
      alamat: settings?.alamat || "Jl. Lingkar Laladon No. 256, Laladon, Kec. Ciomas, Kab. Bogor, Jawa Barat 16610",
      npsn: settings?.npsn || "20231072",
      logo_path: settings?.logo_path || "",
      activePeriodType: activePeriod?.type || null,
      isProduction: process.env.NODE_ENV === "production"
    });
  });
  router.post("/auth/login", async (req, res) => {
    try {
      const username = typeof req.body?.username === "string" ? req.body.username.trim().toLowerCase() : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      if (!username || !password) {
        res.status(400).json({ error: "Username dan kata sandi wajib diisi." });
        return;
      }
      const user = await User.findOne({ username });
      if (!user || !user.is_active) {
        res.status(401).json({ error: "Username atau kata sandi salah, atau akun tidak aktif." });
        return;
      }
      const isValid = await bcrypt3.compare(password, user.password);
      if (!isValid) {
        res.status(401).json({ error: "Username atau kata sandi salah." });
        return;
      }
      const [homeroomClasses, teacherAssigns] = await Promise.all([
        ClassModel.find({ wali_kelas_id: user._id, is_active: true }).select("_id nama_kelas"),
        TeacherSubject.find({ guru_id: user._id }).populate("mapel_id", "is_mulok kelompok")
      ]);
      const hasMulokAssignment = teacherAssigns.some((a) => {
        const m = a.mapel_id;
        return Boolean(m && (m.is_mulok || m.kelompok === "Mulok"));
      });
      const token = signAuthToken({
        id: String(user._id),
        username: user.username,
        role: user.role,
        nama_lengkap: user.nama_lengkap
      });
      res.json({
        token,
        user: {
          id: String(user._id),
          username: user.username,
          role: user.role,
          nama_lengkap: user.nama_lengkap,
          nip: user.nip || "",
          nuptk: user.nuptk || "",
          gelar: user.gelar || "",
          ttd_path: user.ttd_path || "",
          homeroomClassIds: homeroomClasses.map((c) => String(c._id)),
          hasMulokAssignment
        }
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal memproses login." });
    }
  });
  router.get("/auth/me", requireAuth, async (req, res) => {
    res.json({ user: req.user });
  });
  router.post("/auth/change-password", requireAuth, async (req, res) => {
    try {
      const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
      const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
      if (newPassword.length < 6) {
        res.status(400).json({ error: "Kata sandi baru minimal 6 karakter." });
        return;
      }
      const user = await User.findById(req.user.id);
      if (!user) {
        res.status(404).json({ error: "Pengguna tidak ditemukan." });
        return;
      }
      const match = await bcrypt3.compare(currentPassword, user.password);
      if (!match) {
        res.status(400).json({ error: "Kata sandi saat ini tidak sesuai." });
        return;
      }
      user.password = await bcrypt3.hash(newPassword, 10);
      await user.save();
      res.json({ message: "Kata sandi berhasil diperbarui." });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal mengubah kata sandi." });
    }
  });
  router.post("/auth/upload-ttd", requireAuth, upload.single("file"), async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: "File tanda tangan belum dipilih." });
        return;
      }
      const user = await User.findById(req.user.id);
      if (!user) {
        res.status(404).json({ error: "Pengguna tidak ditemukan." });
        return;
      }
      const transparentFilename = await processSignatureTransparentPng(req.file.filename);
      user.ttd_path = transparentFilename;
      await user.save();
      res.json({ ttd_path: user.ttd_path });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal mengunggah tanda tangan." });
    }
  });
  router.get("/dashboard", requireAuth, async (req, res) => {
    const [activePeriod, totalMurid, totalKelas, totalMapel, totalGuru, settings] = await Promise.all([
      Period.findOne({ is_active: true }),
      Student.countDocuments({ is_active: true }),
      ClassModel.countDocuments({ is_active: true }),
      Subject.countDocuments({ is_active: true }),
      User.countDocuments({ is_active: true, role: { $in: ["guru", "wali_kelas", "kurikulum"] } }),
      Setting.findOne()
    ]);
    const tempFiles = req.user?.role === "admin" ? listTempPdfFiles() : [];
    const myAssignments = await TeacherSubject.find({ guru_id: req.user.id }).populate("mapel_id", "nama_mapel kelompok is_mulok format_nilai kkm").populate("kelas_id", "nama_kelas tingkat");
    const myHomeroomClasses = await ClassModel.find({
      _id: { $in: req.user.homeroomClassIds },
      is_active: true
    });
    const teacherStats = [];
    const homeroomStats = [];
    if (activePeriod) {
      const isAsasPeriod = activePeriod.type === "ASAS";
      const activeStudents = await Student.find({ is_active: true }).select("_id kelas_id");
      const studentsByClass = /* @__PURE__ */ new Map();
      for (const st of activeStudents) {
        const cid = String(st.kelas_id);
        const list = studentsByClass.get(cid) || [];
        list.push(String(st._id));
        studentsByClass.set(cid, list);
      }
      const periodGrades = await Grade.find({ period_id: activePeriod._id }).select(
        "student_id subject_id nilai_angka nilai_huruf"
      );
      const gradedSet = /* @__PURE__ */ new Set();
      for (const g of periodGrades) {
        const hasVal = g.nilai_angka !== null && g.nilai_angka !== void 0 || Boolean(g.nilai_huruf && g.nilai_huruf.trim());
        if (hasVal) {
          gradedSet.add(`${String(g.subject_id)}:${String(g.student_id)}`);
        }
      }
      for (const assign of myAssignments) {
        const mapelObj = assign.mapel_id;
        const kelasObj = assign.kelas_id;
        if (!mapelObj || !kelasObj) continue;
        if (isAsasPeriod && !(mapelObj.is_mulok || mapelObj.kelompok === "Mulok")) continue;
        const classStudents = studentsByClass.get(String(kelasObj._id)) || [];
        let count = 0;
        for (const sid of classStudents) {
          if (gradedSet.has(`${String(mapelObj._id)}:${sid}`)) count++;
        }
        const total = classStudents.length;
        const status = total > 0 && count >= total ? "Lengkap" : count > 0 ? "Sebagian" : "Belum";
        teacherStats.push({
          assignmentId: String(assign._id),
          mapelId: String(mapelObj._id),
          namaMapel: mapelObj.nama_mapel,
          kelompok: mapelObj.kelompok || "Umum",
          kelasId: String(kelasObj._id),
          namaKelas: kelasObj.nama_kelas,
          totalMurid: total,
          dinilaiCount: count,
          status
        });
      }
      if (myHomeroomClasses.length > 0) {
        const homeroomStudentIds = myHomeroomClasses.flatMap((c) => studentsByClass.get(String(c._id)) || []);
        const [allSubjects, allAssigns, homeroomAtts, homeroomNotes, homeroomEkskuls] = await Promise.all([
          Subject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 }),
          TeacherSubject.find({ kelas_id: { $in: myHomeroomClasses.map((c) => c._id) } }).populate(
            "guru_id",
            "nama_lengkap gelar"
          ),
          Attendance.find({ period_id: activePeriod._id, student_id: { $in: homeroomStudentIds } }).select("student_id"),
          HomeroomNote.find({ period_id: activePeriod._id, student_id: { $in: homeroomStudentIds } }).select(
            "student_id catatan"
          ),
          Extracurricular.find({ period_id: activePeriod._id, student_id: { $in: homeroomStudentIds } }).select(
            "student_id"
          )
        ]);
        const attSet = new Set(homeroomAtts.map((a) => String(a.student_id)));
        const noteSet = new Set(
          homeroomNotes.filter((n) => Boolean(n.catatan && n.catatan.trim())).map((n) => String(n.student_id))
        );
        const ekskulSet = new Set(homeroomEkskuls.map((e) => String(e.student_id)));
        for (const cls of myHomeroomClasses) {
          const classStudents = studentsByClass.get(String(cls._id)) || [];
          const total = classStudents.length;
          const classAssigns = allAssigns.filter((a) => String(a.kelas_id) === String(cls._id));
          const relevantSubjects = allSubjects.filter((subj) => {
            if (isAsasPeriod && !(subj.is_mulok || subj.kelompok === "Mulok")) return false;
            const hasAssign = classAssigns.some((a) => String(a.mapel_id) === String(subj._id));
            if (classAssigns.length > 0 && !hasAssign) {
              return classStudents.some((sid) => gradedSet.has(`${String(subj._id)}:${sid}`));
            }
            return true;
          });
          const subjRows = relevantSubjects.map((subj) => {
            let count = 0;
            for (const sid of classStudents) {
              if (gradedSet.has(`${String(subj._id)}:${sid}`)) count++;
            }
            const assign = classAssigns.find((a) => String(a.mapel_id) === String(subj._id));
            const guruObj = assign?.guru_id;
            const pengampu = guruObj ? guruObj.gelar ? `${guruObj.nama_lengkap}, ${guruObj.gelar}` : guruObj.nama_lengkap || "-" : "Belum diatur";
            const status = total > 0 && count >= total ? "Sudah Mengirim" : count > 0 ? "Sebagian" : "Belum Mengirim";
            return {
              subjectId: String(subj._id),
              namaMapel: subj.nama_mapel,
              kelompok: subj.kelompok || "Tanpa Kelompok",
              pengampu,
              dinilaiCount: count,
              totalMurid: total,
              status
            };
          });
          homeroomStats.push({
            kelasId: String(cls._id),
            namaKelas: cls.nama_kelas,
            totalMurid: total,
            attendanceCount: classStudents.filter((sid) => attSet.has(sid)).length,
            noteCount: classStudents.filter((sid) => noteSet.has(sid)).length,
            ekskulStudentCount: classStudents.filter((sid) => ekskulSet.has(sid)).length,
            subjects: subjRows
          });
        }
      }
    }
    res.json({
      activePeriod,
      stats: {
        totalMurid,
        totalKelas,
        totalMapel,
        totalGuru
      },
      school: {
        nama_sekolah: settings?.nama_sekolah || "",
        npsn: settings?.npsn || "",
        alamat: settings?.alamat || "",
        tempat_cetak: settings?.tempat_cetak || "",
        titimangsa: activePeriod?.titimangsa || settings?.titimangsa || "",
        ekskul_input_by: settings?.ekskul_input_by || "walikelas"
      },
      myAssignments,
      myHomeroomClasses,
      teacherStats,
      homeroomStats,
      tempFilesCount: tempFiles.length,
      isProduction: process.env.NODE_ENV === "production"
    });
  });
  router.get("/settings", requireAuth, async (req, res) => {
    try {
      const settings = await Setting.findOne();
      if (!settings) {
        res.status(404).json({ error: "Pengaturan tidak ditemukan." });
        return;
      }
      const obj = settings.toObject();
      if (!Array.isArray(obj.capaian_ranges) || obj.capaian_ranges.length === 0) {
        obj.capaian_ranges = DEFAULT_CAPAIAN_RANGES.map((r) => ({ ...r }));
      }
      if (typeof obj.pdf_col_terbilang_pct !== "number") {
        obj.pdf_col_terbilang_pct = 31;
      }
      if (typeof obj.pdf_col_capaian_pct !== "number") {
        obj.pdf_col_capaian_pct = 26;
      }
      if (process.env.NODE_ENV === "production") {
        obj.dapodik_use_simulator = false;
      }
      if (req.user.role !== "admin") {
        obj.dapodik_token = "";
        obj.default_password = "";
      }
      res.json(obj);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal memuat pengaturan." });
    }
  });
  router.put(
    "/settings",
    requireAuth,
    requireRoles("admin", "kurikulum", "koordinator_ekskul", "wali_kelas"),
    async (req, res) => {
      try {
        const settings = await Setting.findOne();
        if (!settings) {
          res.status(404).json({ error: "Pengaturan tidak ditemukan." });
          return;
        }
        const body = req.body || {};
        const academicFields = [
          "nama_kepsek",
          "nip_kepsek",
          "nuptk_kepsek",
          "gelar_kepsek",
          "tempat_cetak",
          "titimangsa"
        ];
        const adminFields = [
          "nama_sekolah",
          "alamat",
          "npsn",
          "status_akreditasi",
          "kontak",
          "email_sekolah",
          "default_password",
          "dapodik_ip",
          "dapodik_port",
          "dapodik_token",
          "dapodik_use_simulator",
          "temp_cleanup_minutes"
        ];
        if (req.user.role === "admin" || req.user.role === "kurikulum") {
          for (const f of academicFields) {
            if (typeof body[f] === "string") {
              settings[f] = body[f].trim();
            }
          }
          if (body.capaian_ranges !== void 0) {
            if (!Array.isArray(body.capaian_ranges) || body.capaian_ranges.length < 2 || body.capaian_ranges.length > 8) {
              res.status(400).json({ error: "Range predikat Capaian Kompetensi minimal 2 baris dan maksimal 8 baris." });
              return;
            }
            const sanitizedRanges = [];
            for (const item of body.capaian_ranges) {
              const label = typeof item?.label === "string" ? item.label.trim() : "";
              const min = Number(item?.min);
              const max = Number(item?.max);
              if (!label) {
                res.status(400).json({ error: "Semua label predikat Capaian Kompetensi wajib diisi." });
                return;
              }
              if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max > 100 || min > max) {
                res.status(400).json({ error: `Rentang nilai predikat "${label}" harus berada antara 0\u2013100 dengan Min <= Max.` });
                return;
              }
              sanitizedRanges.push({ label, min: Math.round(min), max: Math.round(max) });
            }
            sanitizedRanges.sort((a, b) => b.min - a.min);
            settings.capaian_ranges = sanitizedRanges;
          }
          if (body.pdf_col_terbilang_pct !== void 0 || body.pdf_col_capaian_pct !== void 0) {
            const nextTerbilang = body.pdf_col_terbilang_pct !== void 0 ? Math.round(Number(body.pdf_col_terbilang_pct)) : Number(settings.pdf_col_terbilang_pct ?? 31);
            const nextCapaian = body.pdf_col_capaian_pct !== void 0 ? Math.round(Number(body.pdf_col_capaian_pct)) : Number(settings.pdf_col_capaian_pct ?? 26);
            if (!Number.isFinite(nextTerbilang) || !Number.isFinite(nextCapaian) || nextTerbilang < 10 || nextTerbilang > 50 || nextCapaian < 10 || nextCapaian > 50) {
              res.status(400).json({ error: "Lebar kolom Terbilang dan Capaian Kompetensi masing-masing harus antara 10% hingga 50%." });
              return;
            }
            if (nextTerbilang + nextCapaian > 69) {
              res.status(400).json({
                error: "Total lebar kolom Terbilang + Capaian Kompetensi maksimal 69% agar kolom Mata Pelajaran minimal 15%."
              });
              return;
            }
            settings.pdf_col_terbilang_pct = nextTerbilang;
            settings.pdf_col_capaian_pct = nextCapaian;
          }
        }
        if (["admin", "kurikulum", "wali_kelas"].includes(req.user.role)) {
          const marginFields = [
            "pdf_margin_top",
            "pdf_margin_right",
            "pdf_margin_bottom",
            "pdf_margin_left"
          ];
          for (const mf of marginFields) {
            if (body[mf] !== void 0) {
              const num = Number(body[mf]);
              if (Number.isFinite(num)) {
                settings[mf] = Math.max(0, Math.min(40, Math.round(num)));
              }
            }
          }
        }
        if ((req.user.role === "admin" || req.user.role === "koordinator_ekskul") && body.ekskul_input_by && ["walikelas", "pembina"].includes(body.ekskul_input_by)) {
          settings.ekskul_input_by = body.ekskul_input_by;
        }
        if (req.user.role === "admin") {
          for (const f of adminFields) {
            if (body[f] !== void 0) {
              if (f === "dapodik_use_simulator") {
                settings.dapodik_use_simulator = process.env.NODE_ENV === "production" ? false : Boolean(body[f]);
              } else if (f === "temp_cleanup_minutes") {
                const mins = Number(body[f]);
                if (Number.isFinite(mins) && mins >= 5 && mins <= 1440) {
                  settings.temp_cleanup_minutes = mins;
                }
              } else if (typeof body[f] === "string") {
                settings[f] = body[f].trim();
              }
            }
          }
        }
        await settings.save();
        res.json(settings);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : "Gagal menyimpan pengaturan." });
      }
    }
  );
  router.post(
    "/settings/upload/:field",
    requireAuth,
    requireRoles("admin", "kurikulum"),
    upload.single("file"),
    async (req, res) => {
      try {
        const field = req.params.field;
        if (!["logo_path", "kop_path", "ttd_kepsek_path"].includes(field)) {
          res.status(400).json({ error: "Kolom unggahan tidak valid." });
          return;
        }
        if (!req.file) {
          res.status(400).json({ error: "File gambar belum dipilih." });
          return;
        }
        const settings = await Setting.findOne();
        if (!settings) {
          res.status(404).json({ error: "Pengaturan tidak ditemukan." });
          return;
        }
        const finalFilename = field === "ttd_kepsek_path" ? await processSignatureTransparentPng(req.file.filename) : req.file.filename;
        settings[field] = finalFilename;
        await settings.save();
        res.json({ [field]: finalFilename, settings });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : "Gagal mengunggah gambar." });
      }
    }
  );
  router.get("/temp-pdf", requireAuth, requireRoles("admin"), async (_req, res) => {
    res.json({ files: listTempPdfFiles() });
  });
  router.post("/temp-pdf/cleanup", requireAuth, requireRoles("admin"), async (req, res) => {
    const cleanAll = Boolean(req.body?.all);
    const settings = await Setting.findOne();
    const deleted = await cleanupOldTempPdfs(cleanAll ? 0 : settings?.temp_cleanup_minutes || 30);
    res.json({ deleted, files: listTempPdfFiles() });
  });
  router.get("/users", requireAuth, requireRoles("admin", "kurikulum", "koordinator_ekskul"), async (_req, res) => {
    const users = await User.find().select("-password").sort({ role: 1, nama_lengkap: 1 });
    res.json(users);
  });
  router.post("/users", requireAuth, requireRoles("admin", "kurikulum"), async (req, res) => {
    try {
      const namaLengkap = typeof req.body?.nama_lengkap === "string" ? req.body.nama_lengkap.trim() : "";
      if (!namaLengkap) {
        res.status(400).json({ error: "Nama lengkap wajib diisi." });
        return;
      }
      const requestedRole = req.body?.role || "guru";
      if (req.user.role === "kurikulum" && !["guru", "wali_kelas"].includes(requestedRole)) {
        res.status(403).json({ error: "Kurikulum hanya dapat menambahkan akun Guru atau Wali Kelas." });
        return;
      }
      let username = typeof req.body?.username === "string" && req.body.username.trim() ? generateUsername(req.body.username) : generateUsername(namaLengkap);
      const exists = await User.findOne({ username });
      if (exists) {
        username = `${username}${Math.floor(10 + Math.random() * 89)}`;
      }
      const settings = await Setting.findOne();
      const rawPass = typeof req.body?.password === "string" && req.body.password.trim().length >= 6 ? req.body.password.trim() : settings?.default_password || "erapor123";
      const hash = await bcrypt3.hash(rawPass, 10);
      const created = await User.create({
        username,
        password: hash,
        role: requestedRole,
        nama_lengkap: namaLengkap.toUpperCase(),
        nip: typeof req.body?.nip === "string" ? req.body.nip.trim() : "",
        nuptk: typeof req.body?.nuptk === "string" ? req.body.nuptk.trim() : "",
        gelar: typeof req.body?.gelar === "string" ? req.body.gelar.trim() : "",
        is_dapodik: false,
        is_active: typeof req.body?.is_active === "boolean" ? req.body.is_active : true
      });
      const obj = created.toObject();
      delete obj.password;
      res.status(201).json(obj);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal membuat akun pengguna." });
    }
  });
  router.put("/users/:id", requireAuth, requireRoles("admin", "kurikulum"), async (req, res) => {
    try {
      const user = await User.findById(req.params.id);
      if (!user) {
        res.status(404).json({ error: "Pengguna tidak ditemukan." });
        return;
      }
      if (typeof req.body?.nama_lengkap === "string" && req.body.nama_lengkap.trim()) {
        user.nama_lengkap = req.body.nama_lengkap.trim().toUpperCase();
      }
      if (typeof req.body?.nip === "string") user.nip = req.body.nip.trim();
      if (typeof req.body?.nuptk === "string") user.nuptk = req.body.nuptk.trim();
      if (typeof req.body?.gelar === "string") user.gelar = req.body.gelar.trim();
      if (req.user.role === "admin") {
        if (typeof req.body?.username === "string" && req.body.username.trim()) {
          const cleanUsername = generateUsername(req.body.username.trim());
          if (!cleanUsername) {
            res.status(400).json({ error: "Username tidak valid (gunakan huruf/angka tanpa spasi)." });
            return;
          }
          if (cleanUsername !== user.username) {
            const duplicate = await User.findOne({ username: cleanUsername, _id: { $ne: user._id } });
            if (duplicate) {
              res.status(400).json({ error: `Username "${cleanUsername}" sudah digunakan oleh akun lain.` });
              return;
            }
            user.username = cleanUsername;
          }
        }
        if (typeof req.body?.password === "string" && req.body.password.trim()) {
          const cleanPass = req.body.password.trim();
          if (cleanPass.length < 6) {
            res.status(400).json({ error: "Kata sandi baru minimal 6 karakter." });
            return;
          }
          user.password = await bcrypt3.hash(cleanPass, 10);
        }
        if (req.body?.role && ["admin", "kurikulum", "guru", "wali_kelas", "koordinator_ekskul"].includes(req.body.role)) {
          if (String(user._id) === String(req.user.id) && req.body.role !== "admin") {
            res.status(400).json({ error: "Tidak dapat mengubah peran akun Admin yang sedang Anda gunakan." });
            return;
          }
          user.role = req.body.role;
        }
        if (typeof req.body?.is_active === "boolean") {
          if (String(user._id) === String(req.user.id) && !req.body.is_active) {
            res.status(400).json({ error: "Tidak dapat menonaktifkan akun yang sedang Anda gunakan." });
            return;
          }
          user.is_active = req.body.is_active;
        }
      }
      await user.save();
      const obj = user.toObject();
      delete obj.password;
      res.json(obj);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal memperbarui pengguna." });
    }
  });
  router.delete("/users/:id", requireAuth, requireRoles("admin"), async (req, res) => {
    try {
      const user = await User.findById(req.params.id);
      if (!user) {
        res.status(404).json({ error: "Pengguna tidak ditemukan." });
        return;
      }
      if (String(user._id) === String(req.user.id)) {
        res.status(400).json({ error: "Tidak dapat menghapus akun yang sedang Anda gunakan." });
        return;
      }
      await Promise.all([
        ClassModel.updateMany({ wali_kelas_id: user._id }, { $set: { wali_kelas_id: null } }),
        TeacherSubject.deleteMany({ guru_id: user._id }),
        EkskulList.updateMany({ pembina_id: user._id }, { $set: { pembina_id: null } })
      ]);
      await User.findByIdAndDelete(user._id);
      res.json({ message: `Akun ${user.username} berhasil dihapus.` });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal menghapus akun pengguna." });
    }
  });
  router.post("/users/:id/reset-password", requireAuth, requireRoles("admin"), async (req, res) => {
    const user = await User.findById(req.params.id);
    if (!user) {
      res.status(404).json({ error: "Pengguna tidak ditemukan." });
      return;
    }
    const settings = await Setting.findOne();
    const defaultPass = settings?.default_password || "erapor123";
    user.password = await bcrypt3.hash(defaultPass, 10);
    await user.save();
    res.json({ message: `Kata sandi ${user.username} berhasil direset ke kata sandi default.` });
  });
  router.post("/users/generate-from-teachers", requireAuth, requireRoles("admin"), async (req, res) => {
    try {
      const settings = await Setting.findOne();
      const rawInput = typeof req.body?.default_password === "string" ? req.body.default_password.trim() : "";
      const defaultPass = rawInput || settings?.default_password || "erapor123";
      if (defaultPass.length < 6) {
        res.status(400).json({ error: "Password default minimal 6 karakter." });
        return;
      }
      if (settings && rawInput) {
        settings.default_password = rawInput;
        await settings.save();
      }
      const hash = await bcrypt3.hash(defaultPass, 10);
      let createdCount = 0;
      for (const g of SIMULATED_DAPODIK_DATA.gtk) {
        const username = generateUsername(g.nama);
        if (!username) continue;
        const exists = await User.findOne({ username });
        if (!exists) {
          await User.create({
            username,
            password: hash,
            role: g.jenis_ptk?.toLowerCase().includes("kelas") ? "wali_kelas" : "guru",
            nama_lengkap: g.nama.toUpperCase(),
            nip: g.nip || "",
            nuptk: g.nuptk || "",
            gelar: "",
            is_dapodik: true,
            is_active: true
          });
          createdCount++;
        }
      }
      const syncResult = await User.updateMany(
        { role: { $in: ["guru", "wali_kelas"] }, is_active: true },
        { $set: { password: hash } }
      );
      res.json({
        createdCount,
        syncedCount: syncResult.modifiedCount || syncResult.matchedCount || 0,
        default_password: defaultPass,
        message: `${createdCount} akun guru baru dibuat & ${syncResult.matchedCount} akun guru/wali kelas disinkronkan dengan password default.`
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal generate akun guru." });
    }
  });
  router.post(
    "/users/:id/upload-ttd",
    requireAuth,
    requireRoles("admin", "kurikulum", "wali_kelas", "guru"),
    upload.single("file"),
    async (req, res) => {
      try {
        if (req.user.role !== "admin" && req.user.role !== "kurikulum" && req.user.id !== req.params.id) {
          res.status(403).json({ error: "Tidak berhak mengubah tanda tangan akun lain." });
          return;
        }
        if (!req.file) {
          res.status(400).json({ error: "File gambar belum dipilih." });
          return;
        }
        const user = await User.findById(req.params.id);
        if (!user) {
          res.status(404).json({ error: "Pengguna tidak ditemukan." });
          return;
        }
        const transparentFilename = await processSignatureTransparentPng(req.file.filename);
        user.ttd_path = transparentFilename;
        await user.save();
        res.json({ ttd_path: user.ttd_path });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : "Gagal mengunggah TTD." });
      }
    }
  );
  router.get("/periods", requireAuth, async (_req, res) => {
    const periods = await Period.find().sort({ tahun_ajaran: -1, semester: 1, type: -1 });
    res.json(periods);
  });
  router.post("/periods", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    try {
      const tahun_ajaran = typeof req.body?.tahun_ajaran === "string" ? req.body.tahun_ajaran.trim() : "";
      const semester = req.body?.semester;
      const type = req.body?.type;
      const titimangsa = typeof req.body?.titimangsa === "string" ? req.body.titimangsa.trim() : "";
      if (!tahun_ajaran || !["Ganjil", "Genap"].includes(semester) || !["STS", "ASAS"].includes(type)) {
        res.status(400).json({ error: "Data Tahun Ajaran, Semester, dan Jenis Rapor wajib valid." });
        return;
      }
      const created = await Period.create({ tahun_ajaran, semester, type, titimangsa, is_active: false });
      res.status(201).json(created);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal menambah periode." });
    }
  });
  router.put("/periods/:id", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    const period = await Period.findById(req.params.id);
    if (!period) {
      res.status(404).json({ error: "Periode tidak ditemukan." });
      return;
    }
    if (typeof req.body?.titimangsa === "string") period.titimangsa = req.body.titimangsa.trim();
    if (typeof req.body?.tahun_ajaran === "string" && req.body.tahun_ajaran.trim()) {
      period.tahun_ajaran = req.body.tahun_ajaran.trim();
    }
    await period.save();
    res.json(period);
  });
  router.post("/periods/:id/activate", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    const target = await Period.findById(req.params.id);
    if (!target) {
      res.status(404).json({ error: "Periode tidak ditemukan." });
      return;
    }
    await Period.updateMany({}, { is_active: false });
    target.is_active = true;
    await target.save();
    res.json(target);
  });
  router.get("/classes", requireAuth, async (_req, res) => {
    const [classes, counts] = await Promise.all([
      ClassModel.find({ is_active: true }).populate("wali_kelas_id", "nama_lengkap gelar nip ttd_path").sort({ tingkat: 1, nama_kelas: 1 }),
      Student.aggregate([
        { $match: { is_active: true, kelas_id: { $ne: null } } },
        { $group: { _id: "$kelas_id", count: { $sum: 1 } } }
      ])
    ]);
    const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
    const result = classes.map((c) => ({
      ...c.toObject(),
      studentCount: countMap.get(String(c._id)) || 0
    }));
    res.json(result);
  });
  router.post("/classes", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    const nama_kelas = typeof req.body?.nama_kelas === "string" ? req.body.nama_kelas.trim() : "";
    const tingkat = Number(req.body?.tingkat || 1);
    const wali_kelas_id = req.body?.wali_kelas_id || null;
    if (!nama_kelas) {
      res.status(400).json({ error: "Nama kelas wajib diisi." });
      return;
    }
    const created = await ClassModel.create({ nama_kelas, tingkat, wali_kelas_id });
    res.status(201).json(created);
  });
  router.put("/classes/:id", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    const cls = await ClassModel.findById(req.params.id);
    if (!cls) {
      res.status(404).json({ error: "Kelas tidak ditemukan." });
      return;
    }
    if (typeof req.body?.nama_kelas === "string" && req.body.nama_kelas.trim()) {
      cls.nama_kelas = req.body.nama_kelas.trim();
    }
    if (req.body?.tingkat !== void 0) cls.tingkat = Number(req.body.tingkat);
    if (req.body?.wali_kelas_id !== void 0) cls.wali_kelas_id = req.body.wali_kelas_id || null;
    await cls.save();
    const populated = await cls.populate("wali_kelas_id", "nama_lengkap gelar nip ttd_path");
    res.json(populated);
  });
  router.delete("/classes/:id", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    await ClassModel.findByIdAndUpdate(req.params.id, { is_active: false });
    res.json({ message: "Kelas dinonaktifkan." });
  });
  router.get("/classes/:id/members", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    const cls = await ClassModel.findById(req.params.id).populate("wali_kelas_id", "nama_lengkap gelar nip ttd_path");
    if (!cls) {
      res.status(404).json({ error: "Kelas tidak ditemukan." });
      return;
    }
    const [members, unassigned] = await Promise.all([
      Student.find({ is_active: true, kelas_id: cls._id }).sort({ nama: 1 }).collation({ locale: "id", strength: 2 }),
      Student.find({ is_active: true, kelas_id: null }).sort({ nama: 1 }).collation({ locale: "id", strength: 2 })
    ]);
    res.json({ classInfo: cls, members, unassigned });
  });
  router.post("/classes/:id/members/add", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    const cls = await ClassModel.findById(req.params.id);
    if (!cls) {
      res.status(404).json({ error: "Kelas tidak ditemukan." });
      return;
    }
    const studentIds = Array.isArray(req.body?.studentIds) ? req.body.studentIds.filter((id) => typeof id === "string" && id.trim().length > 0) : [];
    if (studentIds.length === 0) {
      res.status(400).json({ error: "Pilih minimal 1 murid untuk ditambahkan ke kelas." });
      return;
    }
    const result = await Student.updateMany(
      { _id: { $in: studentIds }, is_active: true },
      { $set: { kelas_id: cls._id } }
    );
    res.json({
      message: `${result.modifiedCount} murid berhasil ditambahkan ke kelas ${cls.nama_kelas}.`,
      modifiedCount: result.modifiedCount
    });
  });
  router.post("/classes/:id/members/remove", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    const cls = await ClassModel.findById(req.params.id);
    if (!cls) {
      res.status(404).json({ error: "Kelas tidak ditemukan." });
      return;
    }
    const studentIds = Array.isArray(req.body?.studentIds) ? req.body.studentIds.filter((id) => typeof id === "string" && id.trim().length > 0) : [];
    if (studentIds.length === 0) {
      res.status(400).json({ error: "Pilih minimal 1 murid untuk dikeluarkan dari kelas." });
      return;
    }
    const result = await Student.updateMany(
      { _id: { $in: studentIds }, kelas_id: cls._id },
      { $set: { kelas_id: null } }
    );
    res.json({
      message: `${result.modifiedCount} murid dikeluarkan dari kelas ${cls.nama_kelas} (data murid tetap tersimpan di database).`,
      modifiedCount: result.modifiedCount
    });
  });
  router.get("/students", requireAuth, async (req, res) => {
    const filter = {};
    if (req.query.include_inactive !== "true") {
      filter.is_active = true;
    }
    if (req.query.unassigned === "true") {
      filter.kelas_id = null;
    } else if (typeof req.query.kelas_id === "string" && req.query.kelas_id) {
      filter.kelas_id = req.query.kelas_id;
    }
    const students = await Student.find(filter).populate("kelas_id", "nama_kelas tingkat").sort({ nama: 1 }).collation({ locale: "id", strength: 2 });
    res.json(students);
  });
  router.post("/students", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    const nama = typeof req.body?.nama === "string" ? req.body.nama.trim().toUpperCase() : "";
    const kelas_id = req.body?.kelas_id || null;
    if (!nama) {
      res.status(400).json({ error: "Nama murid wajib diisi." });
      return;
    }
    const created = await Student.create({
      nama,
      nisn: typeof req.body?.nisn === "string" ? req.body.nisn.trim() : "",
      nis: typeof req.body?.nis === "string" ? req.body.nis.trim() : "",
      jk: req.body?.jk === "P" ? "P" : "L",
      kelas_id,
      is_active: true
    });
    res.status(201).json(created);
  });
  router.put("/students/:id", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    const student = await Student.findById(req.params.id);
    if (!student) {
      res.status(404).json({ error: "Data murid tidak ditemukan." });
      return;
    }
    if (typeof req.body?.nama === "string" && req.body.nama.trim()) student.nama = req.body.nama.trim().toUpperCase();
    if (typeof req.body?.nisn === "string") student.nisn = req.body.nisn.trim();
    if (typeof req.body?.nis === "string") student.nis = req.body.nis.trim();
    if (req.body?.jk === "L" || req.body?.jk === "P") student.jk = req.body.jk;
    if (req.body?.kelas_id !== void 0) student.kelas_id = req.body.kelas_id || null;
    if (typeof req.body?.is_active === "boolean") student.is_active = req.body.is_active;
    await student.save();
    res.json(student);
  });
  router.delete("/students/:id", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    await Student.findByIdAndUpdate(req.params.id, { is_active: false });
    res.json({ message: "Murid berhasil dinonaktifkan (soft delete)." });
  });
  const ALL_DAPODIK_MODULES = [
    "getSekolah",
    "getGtk",
    "getPesertaDidik",
    "getRombonganBelajar"
  ];
  const DAPODIK_MODULE_LABELS = {
    getSekolah: "Data Profil Sekolah",
    getGtk: "Data Guru & Tenaga Kependidikan",
    getPesertaDidik: "Data Anggota Murid Buku Induk",
    getRombonganBelajar: "Data Rombongan Belajar (Kelas)"
  };
  const dapodikJobs = /* @__PURE__ */ new Map();
  const saveConnectionPayload = async (conn) => {
    if (!conn || typeof conn !== "object") return;
    const c = conn;
    const settings = await Setting.findOne();
    if (!settings) return;
    if (typeof c.npsn === "string") settings.npsn = c.npsn.trim();
    if (typeof c.dapodik_ip === "string") settings.dapodik_ip = c.dapodik_ip.trim();
    if (typeof c.dapodik_port === "string") settings.dapodik_port = c.dapodik_port.trim();
    if (typeof c.dapodik_token === "string") settings.dapodik_token = c.dapodik_token.trim();
    if (typeof c.dapodik_use_simulator === "boolean") {
      settings.dapodik_use_simulator = process.env.NODE_ENV === "production" ? false : c.dapodik_use_simulator;
    }
    await settings.save();
  };
  router.post("/dapodik/sync/start", requireAuth, requireRoles("admin"), async (req, res) => {
    try {
      const isProd = process.env.NODE_ENV === "production";
      const forceSimulator = isProd ? false : req.body?.useSimulator === void 0 ? void 0 : Boolean(req.body.useSimulator);
      const syncType = req.body?.mode === "fresh" ? "fresh" : "sync";
      const requestedModulesRaw = Array.isArray(req.body?.modules) ? req.body.modules : typeof req.body?.moduleId === "string" ? [req.body.moduleId] : ALL_DAPODIK_MODULES;
      const targetModules = requestedModulesRaw.filter(
        (m) => typeof m === "string" && ALL_DAPODIK_MODULES.includes(m)
      );
      const modulesToRun = targetModules.length > 0 ? targetModules : ALL_DAPODIK_MODULES;
      if (forceSimulator !== true) {
        await saveConnectionPayload(req.body?.connection);
      }
      const cutoff = Date.now() - 15 * 60 * 1e3;
      for (const [k, v] of dapodikJobs.entries()) {
        if (v.updatedAt < cutoff) dapodikJobs.delete(k);
      }
      const jobId = `dp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const initialSteps = [
        ...syncType === "fresh" ? [
          {
            id: "clear",
            label: "Kosongkan Data Awal (Murid, Guru & Akun, Kelas, Mapel, Pembelajaran)",
            status: "pending",
            progress: 0,
            detail: "Menunggu antrean"
          }
        ] : [],
        ...modulesToRun.map((m) => ({
          id: m,
          label: DAPODIK_MODULE_LABELS[m],
          status: "pending",
          progress: 0,
          detail: "Menunggu antrean"
        }))
      ];
      const job = {
        jobId,
        status: "running",
        syncType,
        steps: initialSteps,
        updatedAt: Date.now()
      };
      dapodikJobs.set(jobId, job);
      void pullFromDapodik({
        forceSimulator,
        syncType,
        modules: modulesToRun,
        onProgress: (ev) => {
          const step = job.steps.find((s) => s.id === ev.stepId);
          if (step) {
            step.status = ev.status;
            if (typeof ev.progress === "number") {
              step.progress = ev.progress;
            } else if (ev.status === "done" || ev.status === "error") {
              step.progress = 100;
            }
            if (ev.detail !== void 0) step.detail = ev.detail;
          }
          job.updatedAt = Date.now();
        }
      }).then((summary) => {
        job.status = "done";
        job.result = summary;
        job.updatedAt = Date.now();
      }).catch((err) => {
        console.error("[DAPODIK ASYNC SYNC ERROR]", err);
        job.status = "error";
        job.error = err instanceof Error ? err.message : "Gagal menarik data dari Dapodik.";
        let hitError = false;
        for (const st of job.steps) {
          if (st.status === "error") {
            hitError = true;
            st.progress = 100;
            continue;
          }
          if (st.status === "running" && !hitError) {
            st.status = "error";
            st.progress = 100;
            st.detail = job.error;
            hitError = true;
          }
        }
        if (!hitError && job.steps.length > 0) {
          job.steps[0].status = "error";
          job.steps[0].progress = 100;
          job.steps[0].detail = job.error;
        }
        job.updatedAt = Date.now();
      });
      res.json({ jobId });
    } catch (err) {
      console.error("[DAPODIK START ERROR]", err);
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal memulai sinkronisasi Dapodik." });
    }
  });
  router.get("/dapodik/sync/status/:jobId", requireAuth, requireRoles("admin"), (req, res) => {
    const job = dapodikJobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: "Sesi progres sinkronisasi tidak ditemukan." });
      return;
    }
    res.json(job);
  });
  router.post("/dapodik/sync", requireAuth, requireRoles("admin"), async (req, res) => {
    try {
      const isProd = process.env.NODE_ENV === "production";
      const forceSimulator = isProd ? false : req.body?.useSimulator === void 0 ? void 0 : Boolean(req.body.useSimulator);
      const syncType = req.body?.mode === "fresh" ? "fresh" : "sync";
      if (forceSimulator !== true) {
        await saveConnectionPayload(req.body?.connection);
      }
      const summary = await pullFromDapodik({ forceSimulator, syncType });
      res.json(summary);
    } catch (err) {
      console.error("[DAPODIK SYNC ERROR]", err);
      res.status(502).json({ error: err instanceof Error ? err.message : "Gagal menarik data dari Dapodik." });
    }
  });
  router.get("/subjects", requireAuth, async (_req, res) => {
    const subjects = await Subject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 });
    res.json(subjects);
  });
  router.post("/subjects", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    const nama_mapel = typeof req.body?.nama_mapel === "string" ? req.body.nama_mapel.trim() : "";
    if (!nama_mapel) {
      res.status(400).json({ error: "Nama mata pelajaran wajib diisi." });
      return;
    }
    const rawKelompok = typeof req.body?.kelompok === "string" ? req.body.kelompok : "";
    const kelompok = ["A", "B", "C", "Mulok", ""].includes(rawKelompok) ? rawKelompok : "";
    const is_mulok = Boolean(req.body?.is_mulok) || kelompok === "Mulok";
    const subMapel = Array.isArray(req.body?.sub_mapel) ? req.body.sub_mapel.filter((s) => s?.nama_sub && s.nama_sub.trim()).map((s) => ({
      nama_sub: s.nama_sub.trim(),
      kkm: Number(s.kkm || 75),
      format_nilai: ["angka", "huruf", "level"].includes(s.format_nilai || "") ? s.format_nilai : "angka"
    })) : [];
    const created = await Subject.create({
      nama_mapel,
      kode_mapel: typeof req.body?.kode_mapel === "string" ? req.body.kode_mapel.trim().toUpperCase() : "",
      kelompok,
      is_mulok,
      kkm: Number(req.body?.kkm || 75),
      format_nilai: ["angka", "huruf", "level"].includes(req.body?.format_nilai) ? req.body.format_nilai : "angka",
      sub_mapel: subMapel,
      urutan: Number(req.body?.urutan || 99),
      is_dapodik: false,
      is_active: true
    });
    res.status(201).json(created);
  });
  router.put("/subjects/mapping/bulk", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    for (const item of items) {
      if (!item?._id) continue;
      const update = {};
      if (item.urutan !== void 0) update.urutan = Number(item.urutan);
      if (typeof item.kelompok === "string" && ["A", "B", "C", "Mulok", ""].includes(item.kelompok)) {
        update.kelompok = item.kelompok;
        update.is_mulok = item.kelompok === "Mulok";
      }
      await Subject.findByIdAndUpdate(item._id, update);
    }
    const updated = await Subject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 });
    res.json(updated);
  });
  router.put("/subjects/:id", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    const subj = await Subject.findById(req.params.id);
    if (!subj) {
      res.status(404).json({ error: "Mata pelajaran tidak ditemukan." });
      return;
    }
    if (typeof req.body?.nama_mapel === "string" && req.body.nama_mapel.trim()) {
      subj.nama_mapel = req.body.nama_mapel.trim();
    }
    if (typeof req.body?.kode_mapel === "string") subj.kode_mapel = req.body.kode_mapel.trim().toUpperCase();
    if (typeof req.body?.kelompok === "string" && ["A", "B", "C", "Mulok", ""].includes(req.body.kelompok)) {
      subj.kelompok = req.body.kelompok;
      subj.is_mulok = req.body.kelompok === "Mulok" || Boolean(req.body.is_mulok);
    }
    if (req.body?.kkm !== void 0) subj.kkm = Number(req.body.kkm);
    if (req.body?.format_nilai && ["angka", "huruf", "level"].includes(req.body.format_nilai)) {
      subj.format_nilai = req.body.format_nilai;
    }
    if (req.body?.urutan !== void 0) subj.urutan = Number(req.body.urutan);
    if (Array.isArray(req.body?.sub_mapel)) {
      subj.sub_mapel = req.body.sub_mapel.filter((s) => s?.nama_sub && s.nama_sub.trim()).map((s) => ({
        ...s._id ? { _id: s._id } : {},
        nama_sub: s.nama_sub.trim(),
        kkm: Number(s.kkm || subj.kkm || 75),
        format_nilai: ["angka", "huruf", "level"].includes(s.format_nilai || "") ? s.format_nilai : subj.format_nilai
      }));
    }
    await subj.save();
    res.json(subj);
  });
  router.delete("/subjects/:id", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    await Subject.findByIdAndUpdate(req.params.id, { is_active: false });
    res.json({ message: "Mata pelajaran dinonaktifkan." });
  });
  router.get("/teacher-subjects", requireAuth, async (req, res) => {
    const filter = {};
    if (req.query.mine === "true" || req.user.role === "guru" || req.user.role === "wali_kelas") {
      filter.guru_id = req.user.id;
    }
    const list = await TeacherSubject.find(filter).populate("guru_id", "nama_lengkap gelar username").populate("mapel_id", "nama_mapel kelompok is_mulok kkm format_nilai sub_mapel").populate("kelas_id", "nama_kelas tingkat");
    res.json(list);
  });
  router.put(
    "/teacher-subjects/by-guru/:guruId",
    requireAuth,
    requireRoles("kurikulum", "admin"),
    async (req, res) => {
      try {
        const guruId = req.params.guruId;
        const assignments = Array.isArray(req.body?.assignments) ? req.body.assignments : [];
        await TeacherSubject.deleteMany({ guru_id: guruId });
        const uniquePairs = /* @__PURE__ */ new Map();
        for (const item of assignments) {
          if (item?.mapel_id && item?.kelas_id) {
            uniquePairs.set(`${item.mapel_id}:${item.kelas_id}`, {
              guru_id: guruId,
              mapel_id: String(item.mapel_id),
              kelas_id: String(item.kelas_id)
            });
          }
        }
        if (uniquePairs.size > 0) {
          await TeacherSubject.insertMany(Array.from(uniquePairs.values()));
        }
        const updated = await TeacherSubject.find({ guru_id: guruId }).populate("guru_id", "nama_lengkap gelar username").populate("mapel_id", "nama_mapel kelompok is_mulok kkm format_nilai sub_mapel").populate("kelas_id", "nama_kelas tingkat");
        res.json(updated);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : "Gagal menyimpan penugasan guru." });
      }
    }
  );
  router.post("/teacher-subjects", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    try {
      const { guru_id, mapel_id, kelas_id } = req.body || {};
      if (!guru_id || !mapel_id || !kelas_id) {
        res.status(400).json({ error: "Guru, mata pelajaran, dan kelas wajib dipilih." });
        return;
      }
      const doc = await TeacherSubject.findOneAndUpdate(
        { guru_id, mapel_id, kelas_id },
        { guru_id, mapel_id, kelas_id },
        { upsert: true, new: true }
      );
      const populated = await doc.populate([
        { path: "guru_id", select: "nama_lengkap gelar username" },
        { path: "mapel_id", select: "nama_mapel kelompok is_mulok kkm format_nilai sub_mapel" },
        { path: "kelas_id", select: "nama_kelas tingkat" }
      ]);
      res.status(201).json(populated);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal menyimpan pengampu mapel." });
    }
  });
  router.delete("/teacher-subjects/:id", requireAuth, requireRoles("kurikulum", "admin"), async (req, res) => {
    await TeacherSubject.findByIdAndDelete(req.params.id);
    res.json({ message: "Pengampu mapel dihapus." });
  });
  router.get("/ekskul-list", requireAuth, async (_req, res) => {
    const list = await EkskulList.find({ is_active: true }).populate("pembina_id", "nama_lengkap gelar username").sort({ nama_ekskul: 1 });
    res.json(list);
  });
  router.post(
    "/ekskul-list",
    requireAuth,
    requireRoles("kurikulum", "admin", "koordinator_ekskul"),
    async (req, res) => {
      try {
        const nama_ekskul = typeof req.body?.nama_ekskul === "string" ? req.body.nama_ekskul.trim() : "";
        const pembina = typeof req.body?.pembina === "string" ? req.body.pembina.trim() : "";
        const pembina_id = req.body?.pembina_id || null;
        const deskripsi_umum = typeof req.body?.deskripsi_umum === "string" ? req.body.deskripsi_umum.trim() : "";
        if (!nama_ekskul) {
          res.status(400).json({ error: "Nama ekstrakurikuler wajib diisi." });
          return;
        }
        const item = await EkskulList.findOneAndUpdate(
          { nama_ekskul },
          { nama_ekskul, pembina, pembina_id, deskripsi_umum, is_active: true },
          { upsert: true, new: true }
        );
        res.status(201).json(item);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : "Gagal menambah ekskul." });
      }
    }
  );
  router.put(
    "/ekskul-list/:id",
    requireAuth,
    requireRoles("kurikulum", "admin", "koordinator_ekskul"),
    async (req, res) => {
      const item = await EkskulList.findById(req.params.id);
      if (!item) {
        res.status(404).json({ error: "Ekstrakurikuler tidak ditemukan." });
        return;
      }
      if (typeof req.body?.nama_ekskul === "string" && req.body.nama_ekskul.trim()) {
        item.nama_ekskul = req.body.nama_ekskul.trim();
      }
      if (typeof req.body?.pembina === "string") item.pembina = req.body.pembina.trim();
      if (req.body?.pembina_id !== void 0) item.pembina_id = req.body.pembina_id || null;
      if (typeof req.body?.deskripsi_umum === "string") item.deskripsi_umum = req.body.deskripsi_umum.trim();
      await item.save();
      const populated = await item.populate("pembina_id", "nama_lengkap gelar username");
      res.json(populated);
    }
  );
  router.delete(
    "/ekskul-list/:id",
    requireAuth,
    requireRoles("kurikulum", "admin", "koordinator_ekskul"),
    async (req, res) => {
      await EkskulList.findByIdAndUpdate(req.params.id, { is_active: false });
      res.json({ message: "Ekstrakurikuler dinonaktifkan." });
    }
  );
  router.get("/ekskul/dashboard", requireAuth, async (_req, res) => {
    const [activePeriod, settings, ekskulList, totalStudents] = await Promise.all([
      Period.findOne({ is_active: true }),
      Setting.findOne(),
      EkskulList.find({ is_active: true }).populate("pembina_id", "nama_lengkap gelar"),
      Student.countDocuments({ is_active: true })
    ]);
    const entries = activePeriod ? await Extracurricular.find({ period_id: activePeriod._id }) : [];
    const templates = await EkskulGradeDesc.find();
    const perEkskul = ekskulList.map((ex) => {
      const exEntries = entries.filter((e) => e.nama_ekskul === ex.nama_ekskul);
      const dinilai = exEntries.filter((e) => e.keterangan && e.keterangan.trim()).length;
      const dist = { A: 0, B: 0, C: 0, D: 0 };
      for (const e of exEntries) {
        if (e.nilai === "A" || e.nilai === "B" || e.nilai === "C" || e.nilai === "D") {
          dist[e.nilai]++;
        }
      }
      const templateCount = templates.filter((t) => String(t.ekskul_id) === String(ex._id)).length;
      return {
        _id: ex._id,
        nama_ekskul: ex.nama_ekskul,
        pembina: ex.pembina || "-",
        jumlahPeserta: exEntries.length,
        jumlahDinilai: dinilai,
        distribusi: dist,
        templateCount
      };
    });
    res.json({
      activePeriod,
      ekskulInputBy: settings?.ekskul_input_by || "walikelas",
      totalStudents,
      perEkskul
    });
  });
  router.get("/ekskul/descriptions", requireAuth, async (req, res) => {
    const filter = {};
    if (typeof req.query.ekskul_id === "string" && req.query.ekskul_id) {
      filter.ekskul_id = req.query.ekskul_id;
    }
    const list = await EkskulGradeDesc.find(filter);
    res.json(list);
  });
  router.put(
    "/ekskul/descriptions",
    requireAuth,
    requireRoles("koordinator_ekskul", "admin", "kurikulum"),
    async (req, res) => {
      const { ekskul_id, nilai, deskripsi } = req.body || {};
      if (!ekskul_id || !["A", "B", "C", "D"].includes(nilai)) {
        res.status(400).json({ error: "Ekskul dan predikat nilai (A/B/C/D) wajib valid." });
        return;
      }
      const rawDesc = typeof deskripsi === "string" ? deskripsi.trim() : "";
      const saved = await EkskulGradeDesc.findOneAndUpdate(
        { ekskul_id, nilai },
        { ekskul_id, nilai, deskripsi: trimTextMax(rawDesc, 120) },
        { upsert: true, new: true }
      );
      res.json(saved);
    }
  );
  router.post(
    "/ekskul/ai-suggest",
    requireAuth,
    requireRoles("koordinator_ekskul", "admin", "kurikulum"),
    async (req, res) => {
      try {
        const namaEkskul = typeof req.body?.nama_ekskul === "string" ? req.body.nama_ekskul.trim() : "";
        const nilai = typeof req.body?.nilai === "string" ? req.body.nilai.trim() : "B";
        const konteks = typeof req.body?.konteks === "string" ? req.body.konteks.trim() : "";
        if (!namaEkskul) {
          res.status(400).json({ error: "Nama ekstrakurikuler wajib diisi." });
          return;
        }
        const predikatMap = {
          A: "Sangat Baik",
          B: "Baik",
          C: "Cukup",
          D: "Perlu Bimbingan"
        };
        const labelPredikat = predikatMap[nilai] || nilai;
        const prompt = `Buatlah satu saran deskripsi nilai rapor ekstrakurikuler sekolah di Indonesia dalam Bahasa Indonesia yang baku, positif, dan padat (WAJIB maksimal 120 karakter termasuk spasi, tanpa tanda kutip dan tanpa awalan daftar).
Ekstrakurikuler: ${namaEkskul}
Predikat Nilai: ${nilai} (${labelPredikat})
${konteks ? `Catatan tambahan pembina: ${konteks}` : ""}
Fokus pada sikap, keaktifan latihan, dan capaian keterampilan murid pada kegiatan tersebut.`;
        const suggestion = await runGeminiWithRetry("ekskul-single", async (ai) => {
          const interaction = await ai.interactions.create({
            model: GEMINI_TEXT_MODEL,
            input: prompt,
            system_instruction: "Anda adalah koordinator ekstrakurikuler sekolah Indonesia. Setiap jawaban HARUS tidak lebih dari 120 karakter termasuk spasi.",
            generation_config: { thinking_level: "minimal" },
            store: false
          });
          const raw = extractInteractionText(interaction).replace(/^["']|["']$/g, "").trim();
          const cleaned = trimTextMax(raw, 120);
          if (!cleaned) {
            throw new Error("Gemini tidak mengembalikan teks saran.");
          }
          return cleaned;
        });
        res.json({ suggestion });
      } catch (err) {
        const { status, message } = getGeminiHttpError(err, "Gagal membuat saran deskripsi dengan Gemini.");
        res.status(status).json({ error: message });
      }
    }
  );
  router.post(
    "/ekskul/ai-suggest-bulk",
    requireAuth,
    requireRoles("koordinator_ekskul", "admin", "kurikulum"),
    async (req, res) => {
      try {
        const namaEkskul = typeof req.body?.nama_ekskul === "string" ? req.body.nama_ekskul.trim() : "";
        const konteks = typeof req.body?.konteks === "string" ? req.body.konteks.trim() : "";
        if (!namaEkskul) {
          res.status(400).json({ error: "Nama ekstrakurikuler wajib diisi." });
          return;
        }
        const prompt = `Buatlah saran deskripsi nilai rapor ekstrakurikuler sekolah di Indonesia untuk keempat predikat nilai sekaligus (A = Sangat Baik, B = Baik, C = Cukup, D = Perlu Bimbingan).
Ekstrakurikuler: ${namaEkskul}
${konteks ? `Fokus/konteks pembina: ${konteks}` : ""}
Aturan WAJIB:
- Bahasa Indonesia baku, positif, dan padat.
- MASING-MASING deskripsi (A, B, C, dan D) HARUS tidak lebih dari 120 karakter termasuk spasi.
- Tanpa tanda kutip pembuka/penutup.`;
        const suggestions = await runGeminiWithRetry("ekskul-bulk", async (ai) => {
          const interaction = await ai.interactions.create({
            model: GEMINI_TEXT_MODEL,
            input: prompt,
            system_instruction: "Anda adalah koordinator ekstrakurikuler sekolah Indonesia. Kembalikan JSON object berisi key A, B, C, D dengan panjang masing-masing string maksimal 120 karakter.",
            generation_config: { thinking_level: "minimal" },
            store: false,
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: {
                type: "object",
                properties: {
                  A: { type: "string" },
                  B: { type: "string" },
                  C: { type: "string" },
                  D: { type: "string" }
                },
                required: ["A", "B", "C", "D"]
              }
            }
          });
          const rawText = extractInteractionText(interaction);
          const parsed = parseGeminiJson(rawText, "object");
          return {
            A: trimTextMax(String(parsed.A || "").trim(), 120),
            B: trimTextMax(String(parsed.B || "").trim(), 120),
            C: trimTextMax(String(parsed.C || "").trim(), 120),
            D: trimTextMax(String(parsed.D || "").trim(), 120)
          };
        });
        res.json({ suggestions });
      } catch (err) {
        const { status, message } = getGeminiHttpError(
          err,
          "Gagal membuat saran massal deskripsi ekskul dengan Gemini."
        );
        res.status(status).json({ error: message });
      }
    }
  );
  router.get("/ekskul/grades", requireAuth, async (req, res) => {
    const period_id = String(req.query.period_id || "");
    const nama_ekskul = String(req.query.nama_ekskul || "");
    const kelas_id = String(req.query.kelas_id || "");
    if (!period_id || !nama_ekskul) {
      res.status(400).json({ error: "Parameter period_id dan nama_ekskul wajib diisi." });
      return;
    }
    const studentFilter = { is_active: true };
    if (kelas_id) studentFilter.kelas_id = kelas_id;
    const students = await Student.find(studentFilter).populate("kelas_id", "nama_kelas").sort({ nama: 1 });
    const entries = await Extracurricular.find({
      period_id,
      nama_ekskul,
      student_id: { $in: students.map((s) => s._id) }
    });
    res.json({ students, entries });
  });
  router.post(
    "/ekskul/grades/bulk",
    requireAuth,
    requireRoles("koordinator_ekskul", "admin", "kurikulum"),
    async (req, res) => {
      const { period_id, nama_ekskul, items } = req.body || {};
      if (!period_id || !nama_ekskul || !Array.isArray(items)) {
        res.status(400).json({ error: "Data penilaian ekskul tidak lengkap." });
        return;
      }
      let saved = 0;
      for (const item of items) {
        if (!item?.student_id) continue;
        if (!item.ikut) {
          await Extracurricular.deleteMany({ student_id: item.student_id, period_id, nama_ekskul });
          continue;
        }
        const rawKet = typeof item.keterangan === "string" ? item.keterangan.trim() : "";
        const predNilai = typeof item.nilai === "string" && item.nilai.trim() ? item.nilai.trim().toUpperCase() : "B";
        const finalKet = trimTextMax(rawKet || ekskulPredicateLabel(predNilai), 120);
        await Extracurricular.findOneAndUpdate(
          { student_id: item.student_id, period_id, nama_ekskul },
          {
            student_id: item.student_id,
            period_id,
            nama_ekskul,
            nilai: predNilai,
            keterangan: finalKet
          },
          { upsert: true, new: true }
        );
        saved++;
      }
      res.json({ message: `${saved} data nilai ekstrakurikuler disimpan.` });
    }
  );
  router.get("/grades", requireAuth, async (req, res) => {
    const period_id = String(req.query.period_id || "");
    const kelas_id = String(req.query.kelas_id || "");
    const subject_id = String(req.query.subject_id || "");
    if (!period_id || !kelas_id || !subject_id) {
      res.status(400).json({ error: "Parameter period_id, kelas_id, dan subject_id wajib diisi." });
      return;
    }
    const [students, subject, grades, weightDoc] = await Promise.all([
      Student.find({ kelas_id, is_active: true }).sort({ nama: 1 }),
      Subject.findById(subject_id),
      Grade.find({ period_id, subject_id }),
      SubSubjectWeight.findOne({ period_id, subject_id, kelas_id })
    ]);
    if (!subject) {
      res.status(404).json({ error: "Mata pelajaran tidak ditemukan." });
      return;
    }
    res.json({ students, subject, grades, weights: weightDoc?.weights || [] });
  });
  router.put("/grades/weights", requireAuth, async (req, res) => {
    try {
      const { period_id, kelas_id, subject_id, weights } = req.body || {};
      if (!period_id || !kelas_id || !subject_id || !Array.isArray(weights)) {
        res.status(400).json({ error: "Data bobot sub-mapel tidak lengkap." });
        return;
      }
      if (req.user.role === "guru" || req.user.role === "wali_kelas") {
        const assigned = await TeacherSubject.findOne({
          guru_id: req.user.id,
          mapel_id: subject_id,
          kelas_id
        });
        if (!assigned) {
          res.status(403).json({ error: "Hanya guru pengampu yang dapat mengatur bobot sub-mapel kelas ini." });
          return;
        }
      }
      const subject = await Subject.findById(subject_id);
      if (!subject) {
        res.status(404).json({ error: "Mata pelajaran tidak ditemukan." });
        return;
      }
      const sanitized = weights.filter((w) => Boolean(w?.sub_subject_id)).map((w) => ({
        sub_subject_id: w.sub_subject_id,
        bobot: Math.max(0, Math.min(100, Number(w.bobot ?? 0)))
      }));
      const total = sanitized.reduce((acc, w) => acc + w.bobot, 0);
      if (sanitized.length > 0 && Math.abs(total - 100) > 0.01) {
        res.status(400).json({ error: `Total bobot persentase sub-mapel harus tepat 100% (saat ini ${total}%).` });
        return;
      }
      const saved = await SubSubjectWeight.findOneAndUpdate(
        { period_id, subject_id, kelas_id },
        { period_id, subject_id, kelas_id, weights: sanitized },
        { upsert: true, new: true }
      );
      res.json({ weights: saved.weights, message: "Bobot persentase sub-mapel berhasil disimpan." });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal menyimpan bobot sub-mapel." });
    }
  });
  router.post("/grades/bulk", requireAuth, async (req, res) => {
    try {
      const { period_id, kelas_id, subject_id, items, weights } = req.body || {};
      if (!period_id || !kelas_id || !subject_id || !Array.isArray(items)) {
        res.status(400).json({ error: "Data input nilai tidak lengkap." });
        return;
      }
      if (req.user.role === "guru" || req.user.role === "wali_kelas") {
        const assigned = await TeacherSubject.findOne({
          guru_id: req.user.id,
          mapel_id: subject_id,
          kelas_id
        });
        if (!assigned) {
          res.status(403).json({ error: "Anda hanya dapat menginput nilai untuk mapel dan kelas yang ditugaskan di Data Pembelajaran." });
          return;
        }
      }
      const [subject, settings] = await Promise.all([
        Subject.findById(subject_id),
        Setting.findOne().select("capaian_ranges")
      ]);
      if (!subject) {
        res.status(404).json({ error: "Mata pelajaran tidak ditemukan." });
        return;
      }
      if (Array.isArray(weights) && weights.length > 0 && subject.sub_mapel.length > 0) {
        const sanitizedWeights = weights.filter((w) => Boolean(w?.sub_subject_id)).map((w) => ({
          sub_subject_id: w.sub_subject_id,
          bobot: Math.max(0, Math.min(100, Number(w.bobot ?? 0)))
        }));
        const totalBobot = sanitizedWeights.reduce((acc, w) => acc + w.bobot, 0);
        if (Math.abs(totalBobot - 100) > 0.01) {
          res.status(400).json({ error: `Total bobot persentase sub-mapel harus tepat 100% (saat ini ${totalBobot}%).` });
          return;
        }
        await SubSubjectWeight.findOneAndUpdate(
          { period_id, subject_id, kelas_id },
          { period_id, subject_id, kelas_id, weights: sanitizedWeights },
          { upsert: true, new: true }
        );
      }
      let savedCount = 0;
      for (const item of items) {
        if (!item?.student_id) continue;
        const subId = item.sub_subject_id || null;
        const subObj = subId ? subject.sub_mapel.find((s) => String(s._id) === String(subId)) : null;
        const effectiveFormat = subObj?.format_nilai || subject.format_nilai;
        const effectiveKkm = subObj?.kkm ?? subject.kkm;
        let nilaiAngka = null;
        let nilaiHuruf = "";
        let terbilang = "-";
        if (effectiveFormat === "angka") {
          if (item.nilai_angka !== "" && item.nilai_angka !== null && item.nilai_angka !== void 0) {
            const rawStr = String(item.nilai_angka).replace(",", ".").trim();
            const parsed = Number(rawStr);
            if (rawStr !== "" && Number.isFinite(parsed)) {
              nilaiAngka = clampAndRoundUpGrade(parsed);
              terbilang = angkaKeTerbilang(nilaiAngka);
            }
          }
        } else {
          nilaiHuruf = typeof item.nilai_huruf === "string" ? item.nilai_hur.trim() : "";
          terbilang = nilaiHuruf || "-";
        }
        const predikat = hitungPredikat(nilaiAngka, nilaiHuruf, effectiveKkm, effectiveFormat);
        const autoCapaian = capaianKurikulumMerdeka(nilaiAngka, nilaiHuruf, effectiveFormat, settings?.capaian_ranges);
        const capaian = typeof item.capaian_kompetensi === "string" && item.capaian_kompetensi.trim() ? item.capaian_kompetensi.trim() : autoCapaian;
        await Grade.findOneAndUpdate(
          {
            student_id: item.student_id,
            period_id,
            subject_id,
            sub_subject_id: subId
          },
          {
            student_id: item.student_id,
            period_id,
            subject_id,
            sub_subject_id: subId,
            nilai_angka: nilaiAngka,
            nilai_huruf: nilaiHuruf,
            predikat,
            terbilang,
            capaian_kompetensi: capaian
          },
          { upsert: true, new: true }
        );
        savedCount++;
      }
      res.json({ message: `${savedCount} data nilai berhasil disimpan.`, savedCount });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal menyimpan nilai." });
    }
  });
  router.get("/homeroom/data", requireAuth, async (req, res) => {
    const period_id = String(req.query.period_id || "");
    const kelas_id = String(req.query.kelas_id || "");
    if (!period_id || !kelas_id) {
      res.status(400).json({ error: "Parameter period_id dan kelas_id wajib diisi." });
      return;
    }
    if (!canManageHomeroomClass(req.user, kelas_id)) {
      res.status(403).json({ error: "Anda bukan Wali Kelas untuk kelas yang dipilih." });
      return;
    }
    const students = await Student.find({ kelas_id, is_active: true }).sort({ nama: 1 });
    const studentIds = students.map((s) => s._id);
    const [subjects, grades, attendances, extracurriculars, notes, subSubjectWeights, classAssignments] = await Promise.all([
      Subject.find({ is_active: true }).sort({ kelompok: 1, urutan: 1, nama_mapel: 1 }),
      Grade.find({ period_id, student_id: { $in: studentIds } }),
      Attendance.find({ period_id, student_id: { $in: studentIds } }),
      Extracurricular.find({ period_id, student_id: { $in: studentIds } }),
      HomeroomNote.find({ period_id, student_id: { $in: studentIds } }),
      SubSubjectWeight.find({ period_id, kelas_id }),
      TeacherSubject.find({ kelas_id }).select("mapel_id")
    ]);
    const assignedSubjectIds = classAssignments.map((a) => String(a.mapel_id));
    res.json({
      students,
      subjects,
      grades,
      attendances,
      extracurriculars,
      notes,
      subSubjectWeights,
      assignedSubjectIds
    });
  });
  router.post("/homeroom/attendance/bulk", requireAuth, async (req, res) => {
    const { period_id, kelas_id, items } = req.body || {};
    if (!period_id || !kelas_id || !Array.isArray(items)) {
      res.status(400).json({ error: "Data kehadiran tidak lengkap." });
      return;
    }
    if (!canManageHomeroomClass(req.user, kelas_id)) {
      res.status(403).json({ error: "Akses ditolak untuk kelas ini." });
      return;
    }
    for (const item of items) {
      if (!item?.student_id) continue;
      await Attendance.findOneAndUpdate(
        { student_id: item.student_id, period_id },
        {
          student_id: item.student_id,
          period_id,
          sakit: Math.max(0, Number(item.sakit || 0)),
          izin: Math.max(0, Number(item.izin || 0)),
          tanpa_keterangan: Math.max(0, Number(item.tanpa_keterangan || 0))
        },
        { upsert: true, new: true }
      );
    }
    res.json({ message: "Data kehadiran murid berhasil disimpan." });
  });
  router.post("/homeroom/notes/bulk", requireAuth, async (req, res) => {
    const { period_id, kelas_id, items } = req.body || {};
    if (!period_id || !kelas_id || !Array.isArray(items)) {
      res.status(400).json({ error: "Data catatan wali kelas tidak lengkap." });
      return;
    }
    if (!canManageHomeroomClass(req.user, kelas_id)) {
      res.status(403).json({ error: "Akses ditolak untuk kelas ini." });
      return;
    }
    for (const item of items) {
      if (!item?.student_id) continue;
      await HomeroomNote.findOneAndUpdate(
        { student_id: item.student_id, period_id },
        {
          student_id: item.student_id,
          period_id,
          catatan: trimTextMax(typeof item.catatan === "string" ? item.catatan : "", 300)
        },
        { upsert: true, new: true }
      );
    }
    res.json({ message: "Catatan wali kelas berhasil disimpan." });
  });
  router.post("/homeroom/ai-note-suggest", requireAuth, async (req, res) => {
    try {
      const { period_id, kelas_id, student_id } = req.body || {};
      if (!period_id || !kelas_id || !student_id) {
        res.status(400).json({ error: "Data murid, kelas, dan periode wajib diisi." });
        return;
      }
      if (!mongoose3.Types.ObjectId.isValid(String(period_id)) || !mongoose3.Types.ObjectId.isValid(String(kelas_id)) || !mongoose3.Types.ObjectId.isValid(String(student_id))) {
        res.status(400).json({ error: "ID murid, kelas, atau periode tidak valid." });
        return;
      }
      if (!canManageHomeroomClass(req.user, String(kelas_id))) {
        res.status(403).json({ error: "Akses ditolak untuk kelas ini." });
        return;
      }
      const [student, grades, att, ekskuls] = await Promise.all([
        Student.findById(student_id),
        Grade.find({ period_id, student_id }).populate("subject_id", "nama_mapel kkm format_nilai"),
        Attendance.findOne({ period_id, student_id }),
        Extracurricular.find({ period_id, student_id })
      ]);
      if (!student) {
        res.status(404).json({ error: "Murid tidak ditemukan." });
        return;
      }
      const nilaiSummary = grades.map((g) => {
        const s = g.subject_id;
        const val = g.nilai_angka !== null && g.nilai_angka !== void 0 ? g.nilai_angka : g.nilai_huruf || "-";
        return `${s?.nama_mapel || "Mapel"}: ${val}`;
      }).slice(0, 14).join(", ");
      const ekskulSummary = ekskuls.length > 0 ? ekskuls.map((e) => `${e.nama_ekskul} (${e.nilai || "B"})`).join(", ") : "Belum mengikuti ekskul";
      const attSummary = `Sakit ${att?.sakit ?? 0} hari, Izin ${att?.izin ?? 0} hari, Tanpa Keterangan ${att?.tanpa_keterangan ?? 0} hari`;
      const prompt = `Buatkan satu catatan wali kelas rapor yang hangat, konstruktif, dan memotivasi untuk murid bernama ${student.nama}.
Data Akademik: ${nilaiSummary || "Belum ada nilai masuk"}
Data Ekstrakurikuler: ${ekskulSummary}
Data Kehadiran: ${attSummary}
Aturan WAJIB: Gabungkan apresiasi capaian akademik/ekskul, perhatian terhadap kehadiran (jika ada ketidakhadiran), serta berikan saran atau motivasi belajar yang membangun. Panjang tulisan WAJIB maksimal 300 karakter termasuk spasi, tanpa tanda kutip dan tanpa format poin.`;
      const suggestion = await runGeminiWithRetry("homeroom-single", async (ai) => {
        const interaction = await ai.interactions.create({
          model: GEMINI_TEXT_MODEL,
          input: prompt,
          system_instruction: "Anda adalah wali kelas sekolah Indonesia yang menulis catatan rapor personal, santun, dan memotivasi. Jawaban WAJIB paling banyak 300 karakter.",
          generation_config: { thinking_level: "minimal" },
          store: false
        });
        const raw = extractInteractionText(interaction).replace(/^["']|["']$/g, "").trim();
        const cleaned = trimTextMax(raw, 300);
        if (!cleaned) {
          throw new Error("Gemini tidak mengembalikan saran catatan.");
        }
        return cleaned;
      });
      res.json({ suggestion });
    } catch (err) {
      const { status, message } = getGeminiHttpError(err, "Gagal menyusun saran catatan wali kelas.");
      res.status(status).json({ error: message });
    }
  });
  router.post("/homeroom/ai-note-suggest-bulk", requireAuth, async (req, res) => {
    try {
      const { period_id, kelas_id } = req.body || {};
      if (!period_id || !kelas_id) {
        res.status(400).json({ error: "Data kelas dan periode wajib diisi." });
        return;
      }
      if (!mongoose3.Types.ObjectId.isValid(String(period_id)) || !mongoose3.Types.ObjectId.isValid(String(kelas_id))) {
        res.status(400).json({ error: "ID kelas atau periode tidak valid." });
        return;
      }
      if (!canManageHomeroomClass(req.user, String(kelas_id))) {
        res.status(403).json({ error: "Akses ditolak untuk kelas ini." });
        return;
      }
      const students = await Student.find({ kelas_id, is_active: true }).sort({ nama: 1 });
      if (students.length === 0) {
        res.json({ suggestions: {} });
        return;
      }
      const studentIds = students.map((s) => s._id);
      const [grades, attendances, ekskuls] = await Promise.all([
        Grade.find({ period_id, student_id: { $in: studentIds } }).populate("subject_id", "nama_mapel"),
        Attendance.find({ period_id, student_id: { $in: studentIds } }),
        Extracurricular.find({ period_id, student_id: { $in: studentIds } })
      ]);
      const gradesByStudent = /* @__PURE__ */ new Map();
      for (const g of grades) {
        const sid = String(g.student_id);
        const s = g.subject_id;
        const val = g.nilai_angka !== null && g.nilai_angka !== void 0 ? g.nilai_angka : g.nilai_huruf || "";
        if (!val && val !== 0) continue;
        const list = gradesByStudent.get(sid) || [];
        if (list.length < 8) {
          list.push(`${s?.nama_mapel || "Mapel"}:${val}`);
          gradesByStudent.set(sid, list);
        }
      }
      const attByStudent = /* @__PURE__ */ new Map();
      for (const a of attendances) {
        attByStudent.set(String(a.student_id), {
          sakit: a.sakit ?? 0,
          izin: a.izin ?? 0,
          alpha: a.tanpa_keterangan ?? 0
        });
      }
      const ekskulByStudent = /* @__PURE__ */ new Map();
      for (const e of ekskuls) {
        const sid = String(e.student_id);
        const list = ekskulByStudent.get(sid) || [];
        if (e.nama_ekskul) {
          list.push(`${e.nama_ekskul}(${e.nilai || "B"})`);
          ekskulByStudent.set(sid, list);
        }
      }
      const chunkSize = 8;
      const chunks = [];
      for (let i = 0; i < students.length; i += chunkSize) {
        chunks.push(students.slice(i, i + chunkSize));
      }
      const processChunk = async (chunk, chunkIdx) => {
        const studentPayloads = chunk.map((st) => {
          const sid = String(st._id);
          const stAtt = attByStudent.get(sid);
          return {
            student_id: sid,
            nama: st.nama,
            nilai: (gradesByStudent.get(sid) || []).join(", ") || "Belum ada nilai",
            ekskul: (ekskulByStudent.get(sid) || []).join(", ") || "Belum ada",
            absen: stAtt ? `S${stAtt.sakit} I${stAtt.izin} A${stAtt.alpha}` : "S0 I0 A0"
          };
        });
        const prompt = `Buatkan catatan wali kelas rapor yang hangat, konstruktif, dan memotivasi untuk setiap murid berikut:
${JSON.stringify(studentPayloads)}

Aturan WAJIB:
- Gabungkan apresiasi capaian akademik/ekskul, perhatian kehadiran, dan motivasi belajar personal.
- Panjang tiap catatan MAKSIMAL 300 karakter termasuk spasi, tanpa tanda kutip atau bullet.
- Gunakan student_id yang persis sama dengan input. Kembalikan JSON array [{ student_id, catatan }].`;
        return runGeminiWithRetry(`homeroom-bulk-${chunkIdx + 1}`, async (ai) => {
          const interaction = await ai.interactions.create({
            model: GEMINI_TEXT_MODEL,
            input: prompt,
            system_instruction: "Anda adalah wali kelas sekolah Indonesia. Kembalikan JSON array [{student_id, catatan}] dengan catatan paling banyak 300 karakter termasuk spasi.",
            generation_config: { thinking_level: "minimal" },
            store: false,
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    student_id: { type: "string" },
                    catatan: { type: "string" }
                  },
                  required: ["student_id", "catatan"]
                }
              }
            }
          });
          const rawText = extractInteractionText(interaction);
          const list = parseGeminiJson(rawText, "array");
          const results = [];
          for (const item of list) {
            const sid = String(item?.student_id || item?.id || "").trim();
            const catatan = typeof item?.catatan === "string" ? trimTextMax(item.catatan.trim(), 300) : "";
            if (sid && catatan) {
              results.push({ student_id: sid, catatan });
            }
          }
          if (results.length === 0) {
            throw new Error("Gemini mengembalikan daftar catatan kosong.");
          }
          return results;
        });
      };
      const suggestions = {};
      const concurrency = 3;
      for (let i = 0; i < chunks.length; i += concurrency) {
        const batch = chunks.slice(i, i + concurrency);
        const batchResults = await Promise.all(
          batch.map((chunk, offset) => processChunk(chunk, i + offset))
        );
        for (const chunkItems of batchResults) {
          for (const item of chunkItems) {
            suggestions[item.student_id] = item.catatan;
          }
        }
      }
      res.json({ suggestions });
    } catch (err) {
      console.error("[GEMINI:homeroom-bulk] Request error:", err);
      const { status, message } = getGeminiHttpError(
        err,
        "Gagal menyusun saran catatan wali kelas massal."
      );
      res.status(status).json({ error: message });
    }
  });
  router.post("/homeroom/extracurricular", requireAuth, async (req, res) => {
    const { period_id, kelas_id, student_id, nama_ekskul, nilai, keterangan } = req.body || {};
    if (!period_id || !kelas_id || !student_id || !nama_ekskul) {
      res.status(400).json({ error: "Data ekstrakurikuler tidak lengkap." });
      return;
    }
    if (!canManageHomeroomClass(req.user, kelas_id)) {
      res.status(403).json({ error: "Akses ditolak untuk kelas ini." });
      return;
    }
    const settings = await Setting.findOne();
    if (settings?.ekskul_input_by === "pembina" && req.user.role !== "admin" && req.user.role !== "kurikulum") {
      res.status(403).json({
        error: "Input nilai ekstrakurikuler saat ini diatur untuk Pembina / Koordinator Ekskul."
      });
      return;
    }
    const predNilai = typeof nilai === "string" && nilai.trim() ? nilai.trim().toUpperCase() : "B";
    const rawKet = typeof keterangan === "string" ? keterangan.trim() : "";
    const created = await Extracurricular.create({
      student_id,
      period_id,
      nama_ekskul: String(nama_ekskul).trim(),
      nilai: predNilai,
      keterangan: trimTextMax(rawKet || ekskulPredicateLabel(predNilai), 120)
    });
    res.status(201).json(created);
  });
  router.delete("/homeroom/extracurricular/:id", requireAuth, async (req, res) => {
    const item = await Extracurricular.findById(req.params.id);
    if (!item) {
      res.status(404).json({ error: "Catatan ekskul tidak ditemukan." });
      return;
    }
    const student = await Student.findById(item.student_id);
    if (student && !canManageHomeroomClass(req.user, String(student.kelas_id))) {
      res.status(403).json({ error: "Akses ditolak." });
      return;
    }
    const settings = await Setting.findOne();
    if (settings?.ekskul_input_by === "pembina" && req.user.role !== "admin" && req.user.role !== "kurikulum") {
      res.status(403).json({
        error: "Input nilai ekstrakurikuler saat ini diatur untuk Pembina / Koordinator Ekskul."
      });
      return;
    }
    await item.deleteOne();
    res.json({ message: "Data ekstrakurikuler dihapus." });
  });
  router.post("/homeroom/extracurricular/bulk", requireAuth, async (req, res) => {
    try {
      const { period_id, kelas_id, items } = req.body || {};
      if (!period_id || !kelas_id || !Array.isArray(items)) {
        res.status(400).json({ error: "Data ekstrakurikuler tidak lengkap." });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelas_id)) {
        res.status(403).json({ error: "Akses ditolak untuk kelas ini." });
        return;
      }
      const settings = await Setting.findOne();
      if (settings?.ekskul_input_by === "pembina" && req.user.role !== "admin" && req.user.role !== "kurikulum") {
        res.status(403).json({
          error: "Input nilai ekstrakurikuler saat ini diatur untuk Pembina / Koordinator Ekskul."
        });
        return;
      }
      let savedCount = 0;
      for (const item of items) {
        if (!item?.student_id) continue;
        const slots = Array.isArray(item.slots) ? item.slots.slice(0, 3) : [];
        const seenNames = /* @__PURE__ */ new Set();
        const docsToInsert = [];
        for (const slot of slots) {
          const nama = typeof slot?.nama_ekskul === "string" ? slot.nama_ekskul.trim() : "";
          if (!nama || seenNames.has(nama.toLowerCase())) continue;
          seenNames.add(nama.toLowerCase());
          const rawNilai = typeof slot?.nilai === "string" ? slot.nilai.trim().toUpperCase() : "B";
          const nilai = ["A", "B", "C", "D"].includes(rawNilai) ? rawNilai : "B";
          docsToInsert.push({
            student_id: item.student_id,
            period_id,
            nama_ekskul: nama,
            nilai,
            keterangan: ekskulPredicateLabel(nilai)
          });
        }
        await Extracurricular.deleteMany({ student_id: item.student_id, period_id });
        if (docsToInsert.length > 0) {
          await Extracurricular.insertMany(docsToInsert);
          savedCount += docsToInsert.length;
        }
      }
      const freshEntries = await Extracurricular.find({
        period_id,
        student_id: { $in: items.map((i) => i.student_id).filter(Boolean) }
      });
      res.json({
        message: `Berhasil menyimpan ${savedCount} entri nilai ekstrakurikuler (maks. 3 ekskul per murid).`,
        extracurriculars: freshEntries
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal menyimpan data ekskul kelas." });
    }
  });
  router.get("/grades/excel-template", requireAuth, async (req, res) => {
    try {
      const period_id = String(req.query.period_id || "");
      const subject_id = String(req.query.subject_id || "");
      const kelas_id_filter = String(req.query.kelas_id || "").trim();
      const mode = String(req.query.mode || "STS").toUpperCase() === "MULOK" ? "MULOK" : "STS";
      if (!period_id || !subject_id) {
        res.status(400).json({ error: "Parameter period_id dan subject_id wajib diisi." });
        return;
      }
      const subject = await Subject.findById(subject_id);
      if (!subject) {
        res.status(404).json({ error: "Mata pelajaran tidak ditemukan." });
        return;
      }
      let targetClasses = await ClassModel.find({ is_active: true }).sort({ tingkat: 1, nama_kelas: 1 });
      if (req.user.role === "guru" || req.user.role === "wali_kelas") {
        const myAssigns = await TeacherSubject.find({
          guru_id: req.user.id,
          mapel_id: subject_id
        });
        const allowedIds = new Set(myAssigns.map((a) => String(a.kelas_id)));
        targetClasses = targetClasses.filter((c) => allowedIds.has(String(c._id)));
        if (targetClasses.length === 0) {
          res.status(403).json({ error: "Anda belum ditugaskan mengampu mata pelajaran ini pada kelas manapun." });
          return;
        }
      }
      if (kelas_id_filter) {
        targetClasses = targetClasses.filter((c) => String(c._id) === kelas_id_filter);
        if (targetClasses.length === 0) {
          res.status(403).json({ error: "Kelas yang dipilih tidak tersedia atau bukan kelas yang Anda ampu." });
          return;
        }
      }
      if (targetClasses.length === 0) {
        res.status(400).json({ error: "Belum ada data kelas aktif." });
        return;
      }
      const classIds = targetClasses.map((c) => c._id);
      const [students, grades] = await Promise.all([
        Student.find({ kelas_id: { $in: classIds }, is_active: true }).sort({ nama: 1 }),
        Grade.find({ period_id, subject_id })
      ]);
      const studentsByClass = /* @__PURE__ */ new Map();
      for (const st of students) {
        const cid = String(st.kelas_id);
        const list = studentsByClass.get(cid) || [];
        list.push(st);
        studentsByClass.set(cid, list);
      }
      const buffer = await buildGradesExcelWorkbook({
        subject,
        classes: targetClasses,
        studentsByClass,
        grades,
        mode
      });
      const safeMapel = subject.nama_mapel.replace(/[^a-zA-Z0-9_-]/g, "_");
      const scopeSuffix = kelas_id_filter && targetClasses.length === 1 ? `_${targetClasses[0].nama_kelas.replace(/[^a-zA-Z0-9_-]/g, "_")}` : "_Massal";
      const filename = `Template_Nilai_${safeMapel}${scopeSuffix}.xlsx`;
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.status(200).end(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal membuat template Excel nilai." });
    }
  });
  router.post(
    "/grades/excel-import",
    requireAuth,
    uploadExcel.single("file"),
    async (req, res) => {
      try {
        const period_id = String(req.body?.period_id || "");
        const subject_id = String(req.body?.subject_id || "");
        if (!period_id || !subject_id || !req.file) {
          res.status(400).json({ error: "File Excel, period_id, dan subject_id wajib disediakan." });
          return;
        }
        const [subject, settings] = await Promise.all([
          Subject.findById(subject_id),
          Setting.findOne().select("capaian_ranges")
        ]);
        if (!subject) {
          res.status(404).json({ error: "Mata pelajaran tidak ditemukan." });
          return;
        }
        const allClasses = await ClassModel.find({ is_active: true });
        let allowedClassIds = null;
        if (req.user.role === "guru" || req.user.role === "wali_kelas") {
          const myAssigns = await TeacherSubject.find({ guru_id: req.user.id, mapel_id: subject_id });
          allowedClassIds = new Set(myAssigns.map((a) => String(a.kelas_id)));
          if (allowedClassIds.size === 0) {
            res.status(403).json({ error: "Anda tidak terdaftar sebagai pengampu mata pelajaran ini." });
            return;
          }
        }
        const wb = readWorkbookSafe(req.file.buffer);
        let importedCount = 0;
        const classesProcessed = [];
        const skippedSheets = [];
        const hasSubMapel = subject.sub_mapel && subject.sub_mapel.length > 0;
        for (const sheetName of wb.SheetNames) {
          const normSheet = normalizeSheetCompare(sheetName);
          if (normSheet === "petunjuk pengisian") continue;
          const matchedClass = allClasses.find((c) => normalizeSheetCompare(c.nama_kelas) === normSheet);
          if (!matchedClass) {
            skippedSheets.push(`${sheetName} (kelas tidak ditemukan)`);
            continue;
          }
          if (allowedClassIds && !allowedClassIds.has(String(matchedClass._id))) {
            skippedSheets.push(`${sheetName} (bukan kelas yang Anda ampu)`);
            continue;
          }
          const ws = wb.Sheets[sheetName];
          const rows = XLSX2.utils.sheet_to_json(ws, { defval: "" });
          const classStudents = await Student.find({ kelas_id: matchedClass._id, is_active: true });
          classesProcessed.push(matchedClass.nama_kelas);
          for (const row of rows) {
            const student = matchStudentInList(row, classStudents);
            if (!student) continue;
            if (hasSubMapel) {
              for (const sub of subject.sub_mapel) {
                const subKey = Object.keys(row).find(
                  (k) => k.trim().toLowerCase() === sub.nama_sub.trim().toLowerCase()
                );
                if (!subKey) continue;
                const rawVal = row[subKey];
                if (rawVal === "" || rawVal === null || rawVal === void 0) continue;
                const fmt = sub.format_nilai || subject.format_nilai;
                let nilaiAngka = null;
                let nilaiHuruf = "";
                let terbilang = "-";
                if (fmt === "angka") {
                  const parsed = Number(String(rawVal).replace(",", ".").trim());
                  if (!Number.isFinite(parsed)) continue;
                  nilaiAngka = clampAndRoundUpGrade(parsed);
                  terbilang = angkaKeTerbilang(nilaiAngka);
                } else {
                  nilaiHuruf = String(rawVal).trim();
                  terbilang = nilaiHuruf || "-";
                }
                await Grade.findOneAndUpdate(
                  { student_id: student._id, period_id, subject_id, sub_subject_id: sub._id },
                  {
                    student_id: student._id,
                    period_id,
                    subject_id,
                    sub_subject_id: sub._id,
                    nilai_angka: nilaiAngka,
                    nilai_huruf: nilaiHuruf,
                    predikat: hitungPredikat(nilaiAngka, nilaiHuruf, sub.kkm ?? subject.kkm, fmt),
                    terbilang,
                    capaian_kompetensi: capaianKurikulumMerdeka(nilaiAngka, nilaiHuruf, fmt, settings?.capaian_ranges)
                  },
                  { upsert: true, new: true }
                );
                importedCount++;
              }
            } else {
              const nilaiKey = Object.keys(row).find((k) => {
                const lk = k.trim().toLowerCase();
                return lk === "nilai" || lk === "nilai akhir" || lk.startsWith("nilai");
              });
              const catatanKey = Object.keys(row).find((k) => {
                const lk = k.trim().toLowerCase();
                return lk === "catatan" || lk === "deskripsi" || lk === "keterangan";
              });
              if (!nilaiKey) continue;
              const rawVal = row[nilaiKey];
              if (rawVal === "" || rawVal === null || rawVal === void 0) continue;
              let nilaiAngka = null;
              let nilaiHuruf = "";
              let terbilang = "-";
              if (subject.format_nilai === "angka") {
                const parsed = Number(String(rawVal).replace(",", ".").trim());
                if (!Number.isFinite(parsed)) continue;
                nilaiAngka = clampAndRoundUpGrade(parsed);
                terbilang = angkaKeTerbilang(nilaiAngka);
              } else {
                nilaiHuruf = String(rawVal).trim();
                terbilang = nilaiHuruf || "-";
              }
              const manualNote = catatanKey ? String(row[catatanKey] ?? "").trim() : "";
              const capaian = manualNote || capaianKurikulumMerdeka(nilaiAngka, nilaiHuruf, subject.format_nilai, settings?.capaian_ranges);
              await Grade.findOneAndUpdate(
                { student_id: student._id, period_id, subject_id, sub_subject_id: null },
                {
                  student_id: student._id,
                  period_id,
                  subject_id,
                  sub_subject_id: null,
                  nilai_angka: nilaiAngka,
                  nilai_huruf: nilaiHuruf,
                  predikat: hitungPredikat(nilaiAngka, nilaiHuruf, subject.kkm, subject.format_nilai),
                  terbilang,
                  capaian_kompetensi: capaian
                },
                { upsert: true, new: true }
              );
              importedCount++;
            }
          }
        }
        if (classesProcessed.length === 0) {
          res.status(400).json({
            error: `Tidak ada sheet yang cocok dengan kelas yang diampu (${skippedSheets.join(", ") || "sheet kosong"}).`
          });
          return;
        }
        res.json({
          importedCount,
          classesProcessed,
          skippedSheets,
          message: `Berhasil mengimpor ${importedCount} entri nilai pada ${classesProcessed.join(", ")}.${skippedSheets.length > 0 ? ` Sheet dilewati: ${skippedSheets.join("; ")}` : ""}`
        });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : "Gagal mengimpor Excel nilai." });
      }
    }
  );
  router.get("/homeroom/attendance/excel-template", requireAuth, async (req, res) => {
    try {
      const period_id = String(req.query.period_id || "");
      const kelas_id = String(req.query.kelas_id || "");
      if (!period_id || !kelas_id) {
        res.status(400).json({ error: "Parameter period_id dan kelas_id wajib diisi." });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelas_id)) {
        res.status(403).json({ error: "Akses ditolak untuk kelas ini." });
        return;
      }
      const [kelas, students, attendances] = await Promise.all([
        ClassModel.findById(kelas_id),
        Student.find({ kelas_id, is_active: true }).sort({ nama: 1 }),
        Attendance.find({ period_id })
      ]);
      const buffer = await buildAttendanceExcelWorkbook({ students, attendances });
      const safeKelas = (kelas?.nama_kelas || "Kelas").replace(/[^a-zA-Z0-9_-]/g, "_");
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename="Template_Kehadiran_${safeKelas}.xlsx"`);
      res.status(200).end(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal membuat template Excel kehadiran." });
    }
  });
  router.post(
    "/homeroom/attendance/excel-import",
    requireAuth,
    uploadExcel.single("file"),
    async (req, res) => {
      try {
        const period_id = String(req.body?.period_id || "");
        const kelas_id = String(req.body?.kelas_id || "");
        if (!period_id || !kelas_id || !req.file) {
          res.status(400).json({ error: "File Excel, period_id, dan kelas_id wajib disediakan." });
          return;
        }
        if (!canManageHomeroomClass(req.user, kelas_id)) {
          res.status(403).json({ error: "Akses ditolak untuk kelas ini." });
          return;
        }
        const wb = readWorkbookSafe(req.file.buffer);
        const firstSheet = wb.SheetNames.find((n) => normalizeSheetCompare(n) !== "petunjuk pengisian") || wb.SheetNames[0];
        if (!firstSheet) {
          res.status(400).json({ error: "File Excel tidak memiliki sheet." });
          return;
        }
        const rows = XLSX2.utils.sheet_to_json(wb.Sheets[firstSheet], { defval: "" });
        const students = await Student.find({ kelas_id, is_active: true });
        let importedCount = 0;
        for (const row of rows) {
          const st = matchStudentInList(row, students);
          if (!st) continue;
          const getNum = (names) => {
            for (const key of Object.keys(row)) {
              if (names.includes(key.trim().toLowerCase())) {
                const n = Number(row[key] ?? 0);
                return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
              }
            }
            return 0;
          };
          await Attendance.findOneAndUpdate(
            { student_id: st._id, period_id },
            {
              student_id: st._id,
              period_id,
              sakit: getNum(["sakit"]),
              izin: getNum(["izin"]),
              tanpa_keterangan: getNum(["tanpa keterangan", "alpa", "alpha", "tanpa_keterangan"])
            },
            { upsert: true, new: true }
          );
          importedCount++;
        }
        res.json({ importedCount, message: `Berhasil mengimpor kehadiran untuk ${importedCount} murid.` });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : "Gagal mengimpor Excel kehadiran." });
      }
    }
  );
  router.get("/ekskul/excel-template", requireAuth, async (req, res) => {
    try {
      const period_id = String(req.query.period_id || "");
      const nama_ekskul = String(req.query.nama_ekskul || "").trim();
      const kelas_id = String(req.query.kelas_id || "").trim();
      if (!period_id) {
        res.status(400).json({ error: "Parameter period_id wajib diisi." });
        return;
      }
      if (req.user.role === "wali_kelas" && (!kelas_id || !canManageHomeroomClass(req.user, kelas_id))) {
        res.status(403).json({ error: "Akses ditolak untuk kelas ini." });
        return;
      }
      if (!nama_ekskul) {
        if (!kelas_id) {
          res.status(400).json({ error: "Parameter kelas_id wajib diisi untuk template ekskul wali kelas." });
          return;
        }
        const [kelas, students2, ekskulMasterList] = await Promise.all([
          ClassModel.findById(kelas_id),
          Student.find({ kelas_id, is_active: true }).sort({ nama: 1 }),
          EkskulList.find({ is_active: true }).sort({ nama_ekskul: 1 })
        ]);
        const entries2 = await Extracurricular.find({
          period_id,
          student_id: { $in: students2.map((s) => s._id) }
        });
        const buffer2 = await buildHomeroomEkskulExcelWorkbook({
          kelasName: kelas?.nama_kelas || "Kelas",
          students: students2,
          entries: entries2,
          ekskulNames: ekskulMasterList.map((e) => e.nama_ekskul)
        });
        const safeKelas = (kelas?.nama_kelas || "Kelas").replace(/[^a-zA-Z0-9_-]/g, "_");
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename="Template_Ekskul_Kelas_${safeKelas}.xlsx"`);
        res.status(200).end(buffer2);
        return;
      }
      const studentFilter = { is_active: true };
      if (kelas_id) studentFilter.kelas_id = kelas_id;
      const [students, entries] = await Promise.all([
        Student.find(studentFilter).populate("kelas_id", "nama_kelas").sort({ nama: 1 }),
        Extracurricular.find({ period_id, nama_ekskul })
      ]);
      const buffer = await buildEkskulExcelWorkbook({ students, entries });
      const safeEx = nama_ekskul.replace(/[^a-zA-Z0-9_-]/g, "_");
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename="Template_Ekskul_${safeEx}.xlsx"`);
      res.status(200).end(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal membuat template Excel ekskul." });
    }
  });
  router.post(
    "/ekskul/excel-import",
    requireAuth,
    uploadExcel.single("file"),
    async (req, res) => {
      try {
        const period_id = String(req.body?.period_id || "");
        const nama_ekskul = String(req.body?.nama_ekskul || "").trim();
        const kelas_id = String(req.body?.kelas_id || "").trim();
        if (!period_id || !req.file) {
          res.status(400).json({ error: "File Excel dan period_id wajib disediakan." });
          return;
        }
        const settings = await Setting.findOne();
        const isAllowedCoordinator = ["admin", "kurikulum", "koordinator_ekskul"].includes(req.user.role);
        const isAllowedHomeroom = Boolean(kelas_id) && canManageHomeroomClass(req.user, kelas_id) && (settings?.ekskul_input_by || "walikelas") === "walikelas";
        if (!isAllowedCoordinator && !isAllowedHomeroom) {
          res.status(403).json({
            error: "Anda tidak memiliki izin mengimpor nilai ekstrakurikuler pada mode penilai saat ini."
          });
          return;
        }
        const wb = readWorkbookSafe(req.file.buffer);
        const firstSheet = wb.SheetNames.find((n) => normalizeSheetCompare(n) !== "petunjuk pengisian") || wb.SheetNames[0];
        if (!firstSheet) {
          res.status(400).json({ error: "File Excel tidak memiliki sheet." });
          return;
        }
        const rows = XLSX2.utils.sheet_to_json(wb.Sheets[firstSheet], { defval: "" });
        const studentFilter = { is_active: true };
        if (kelas_id) studentFilter.kelas_id = kelas_id;
        const students = await Student.find(studentFilter);
        if (!nama_ekskul) {
          let importedEntries = 0;
          let matchedStudents = 0;
          for (const row of rows) {
            const st = matchStudentInList(row, students);
            if (!st) continue;
            matchedStudents++;
            const getVal = (candidates) => {
              for (const key of Object.keys(row)) {
                if (candidates.includes(key.trim().toLowerCase())) {
                  return String(row[key] ?? "").trim();
                }
              }
              return "";
            };
            const slotCandidates = [
              { nama: getVal(["ekskul 1", "ekstrakurikuler 1"]), nilai: getVal(["nilai 1", "predikat 1"]) },
              { nama: getVal(["ekskul 2", "ekstrakurikuler 2"]), nilai: getVal(["nilai 2", "predikat 2"]) },
              { nama: getVal(["ekskul 3", "ekstrakurikuler 3"]), nilai: getVal(["nilai 3", "predikat 3"]) }
            ];
            const seen = /* @__PURE__ */ new Set();
            const toSave = [];
            for (const s of slotCandidates) {
              if (!s.nama || seen.has(s.nama.toLowerCase())) continue;
              seen.add(s.nama.toLowerCase());
              const rawN = s.nilai.toUpperCase();
              const pred = ["A", "B", "C", "D"].includes(rawN) ? rawN : "B";
              toSave.push({
                student_id: st._id,
                period_id,
                nama_ekskul: s.nama,
                nilai: pred,
                keterangan: ekskulPredicateLabel(pred)
              });
            }
            await Extracurricular.deleteMany({ student_id: st._id, period_id });
            if (toSave.length > 0) {
              await Extracurricular.insertMany(toSave);
              importedEntries += toSave.length;
            }
          }
          res.json({
            importedCount: importedEntries,
            message: `Berhasil mengimpor ${importedEntries} entri ekskul untuk ${matchedStudents} murid.`
          });
          return;
        }
        let importedCount = 0;
        for (const row of rows) {
          const st = matchStudentInList(row, students);
          if (!st) continue;
          const getField = (candidates) => {
            for (const key of Object.keys(row)) {
              if (candidates.includes(key.trim().toLowerCase())) {
                return String(row[key] ?? "").trim();
              }
            }
            return "";
          };
          const ikutRaw = getField(["ikut (ya/tidak)", "ikut", "peserta"]).toLowerCase();
          const predRaw = getField(["predikat (a/b/c/d)", "predikat", "nilai"]).toUpperCase();
          const descRaw = getField(["deskripsi", "keterangan", "keterangan (opsional)", "deskripsi (maks 120 karakter)"]);
          const isNotParticipating = ["tidak", "no", "n", "0", "false"].includes(ikutRaw);
          const isParticipating = ["ya", "yes", "y", "1", "true", "ikut"].includes(ikutRaw) || !isNotParticipating && ["A", "B", "C", "D"].includes(predRaw);
          if (isNotParticipating) {
            await Extracurricular.deleteMany({ student_id: st._id, period_id, nama_ekskul });
            continue;
          }
          if (!isParticipating) continue;
          const nilai = ["A", "B", "C", "D"].includes(predRaw) ? predRaw : "B";
          const finalDesc = trimTextMax(descRaw || ekskulPredicateLabel(nilai), 120);
          await Extracurricular.findOneAndUpdate(
            { student_id: st._id, period_id, nama_ekskul },
            {
              student_id: st._id,
              period_id,
              nama_ekskul,
              nilai,
              keterangan: finalDesc
            },
            { upsert: true, new: true }
          );
          importedCount++;
        }
        res.json({
          importedCount,
          message: `Berhasil mengimpor ${importedCount} data peserta & nilai ekskul ${nama_ekskul}.`
        });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : "Gagal mengimpor Excel ekskul." });
      }
    }
  );
  router.post(
    "/leger/parse-erapor",
    requireAuth,
    uploadExcel.single("file"),
    async (req, res) => {
      try {
        const kelas_id = String(req.body?.kelas_id || "");
        if (!kelas_id || !req.file) {
          res.status(400).json({ error: "File Leger eRapor resmi (.xlsx/.xls) dan kelas_id wajib disediakan." });
          return;
        }
        if (!canManageHomeroomClass(req.user, kelas_id)) {
          res.status(403).json({ error: "Akses ditolak untuk kelas ini." });
          return;
        }
        const [kelas, students] = await Promise.all([
          ClassModel.findById(kelas_id),
          Student.find({ kelas_id, is_active: true }).sort({ nama: 1 })
        ]);
        const parsed = parseOfficialEraporLeger(req.file.buffer, students, kelas?.nama_kelas);
        res.json(parsed);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : "Gagal membaca file Leger eRapor resmi." });
      }
    }
  );
  router.post("/leger/excel", requireAuth, async (req, res) => {
    try {
      const { period_id, kelas_id, mode, mulokWeightPct, nasionalWeightPct, mulokColumns, nasionalColumns, rows, sortLabel } = req.body || {};
      if (!period_id || !kelas_id || !Array.isArray(rows) || !Array.isArray(mulokColumns)) {
        res.status(400).json({ error: "Data leger nilai tidak lengkap." });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelas_id)) {
        res.status(403).json({ error: "Akses ditolak untuk kelas ini." });
        return;
      }
      const [settings, period, kelas] = await Promise.all([
        Setting.findOne(),
        Period.findById(period_id),
        ClassModel.findById(kelas_id).populate("wali_kelas_id", "nama_lengkap nip nuptk gelar")
      ]);
      if (!period || !kelas) {
        res.status(404).json({ error: "Periode atau kelas tidak ditemukan." });
        return;
      }
      const waliObj = kelas.wali_kelas_id;
      const buffer = await buildLegerExcelWorkbook({
        title: mode === "gabungan" ? `LEGER NILAI GABUNGAN (MULOK ${mulokWeightPct ?? 50}% + NASIONAL ${nasionalWeightPct ?? 50}%)` : mode === "mulok" ? "LEGER NILAI MUATAN LOKAL (MULOK)" : "LEGER NILAI TENGAH SEMESTER (STS)",
        subtitle: `Kelas ${kelas.nama_kelas} \xB7 Tahun Ajaran ${period.tahun_ajaran} \xB7 Semester ${period.semester} (${period.type})${sortLabel ? ` \xB7 Urutan: ${sortLabel}` : ""}`,
        schoolName: settings?.nama_sekolah || "SMP IBNU AQIL",
        schoolAddr: settings?.alamat || "",
        kelasName: kelas.nama_kelas,
        waliName: formatNamaDenganGelar(waliObj?.nama_lengkap || "Belum Ditentukan", waliObj?.gelar),
        waliNipLine: formatNipOrNuptk(waliObj?.nip, waliObj?.nuptk),
        kepsekName: formatNamaDenganGelar(settings?.nama_kepsek || "Kepala Sekolah", settings?.gelar_kepsek),
        kepsekNipLine: formatNipOrNuptk(settings?.nip_kepsek, settings?.nuptk_kepsek),
        tempatCetak: settings?.tempat_cetak || "Ciomas",
        titimangsa: period.titimangsa || settings?.titimangsa || "",
        mode: mode === "gabungan" ? "gabungan" : mode === "mulok" ? "mulok" : "sts",
        mulokWeightPct,
        nasionalWeightPct,
        mulokColumns,
        nasionalColumns: Array.isArray(nasionalColumns) ? nasionalColumns : [],
        rows
      });
      const safeClass = kelas.nama_kelas.replace(/[^a-zA-Z0-9_-]/g, "_");
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename="Leger_Nilai_${safeClass}.xlsx"`);
      res.status(200).end(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal membuat file Excel Leger Nilai." });
    }
  });
  router.post("/leger/pdf", requireAuth, async (req, res) => {
    try {
      const { period_id, kelas_id, mode, mulokWeightPct, nasionalWeightPct, mulokColumns, nasionalColumns, rows, sortLabel } = req.body || {};
      if (!period_id || !kelas_id || !Array.isArray(rows) || !Array.isArray(mulokColumns)) {
        res.status(400).json({ error: "Data leger nilai tidak lengkap." });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelas_id)) {
        res.status(403).json({ error: "Akses ditolak untuk kelas ini." });
        return;
      }
      const [settings, period, kelas] = await Promise.all([
        Setting.findOne(),
        Period.findById(period_id),
        ClassModel.findById(kelas_id).populate("wali_kelas_id", "nama_lengkap nip nuptk gelar")
      ]);
      if (!period || !kelas) {
        res.status(404).json({ error: "Periode atau kelas tidak ditemukan." });
        return;
      }
      const waliObj = kelas.wali_kelas_id;
      const { fileId, filename } = await generateLegerPdfFile({
        title: mode === "gabungan" ? `LEGER NILAI GABUNGAN (MULOK ${mulokWeightPct ?? 50}% + NASIONAL ${nasionalWeightPct ?? 50}%)` : mode === "mulok" ? "LEGER NILAI MUATAN LOKAL (MULOK)" : "LEGER NILAI TENGAH SEMESTER (STS)",
        subtitle: `Kelas ${kelas.nama_kelas} \xB7 Tahun Ajaran ${period.tahun_ajaran} \xB7 Semester ${period.semester} (${period.type})${sortLabel ? ` \xB7 Urutan: ${sortLabel}` : ""}`,
        schoolName: settings?.nama_sekolah || "SMP IBNU AQIL",
        schoolAddr: settings?.alamat || "",
        kelasName: kelas.nama_kelas,
        waliName: formatNamaDenganGelar(waliObj?.nama_lengkap || "Belum Ditentukan", waliObj?.gelar),
        waliNipLine: formatNipOrNuptk(waliObj?.nip, waliObj?.nuptk),
        kepsekName: formatNamaDenganGelar(settings?.nama_kepsek || "Kepala Sekolah", settings?.gelar_kepsek),
        kepsekNipLine: formatNipOrNuptk(settings?.nip_kepsek, settings?.nuptk_kepsek),
        tempatCetak: settings?.tempat_cetak || "Ciomas",
        titimangsa: period.titimangsa || settings?.titimangsa || "",
        mode: mode === "gabungan" ? "gabungan" : mode === "mulok" ? "mulok" : "sts",
        mulokWeightPct,
        nasionalWeightPct,
        mulokColumns,
        nasionalColumns: Array.isArray(nasionalColumns) ? nasionalColumns : [],
        rows
      });
      res.json({ fileId, filename });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal membuat file PDF Leger Nilai." });
    }
  });
  router.get("/admin/backup", requireAuth, requireRoles("admin"), async (req, res) => {
    try {
      const scopeRaw = String(req.query.scope || "full");
      const scope = ["full", "semester", "period"].includes(scopeRaw) ? scopeRaw : "full";
      const [
        settings,
        users,
        periods,
        classes,
        students,
        subjects,
        teacherSubjects,
        ekskulLists,
        ekskulGradeDescs
      ] = await Promise.all([
        Setting.find().lean(),
        User.find().lean(),
        Period.find().lean(),
        ClassModel.find().lean(),
        Student.find().lean(),
        Subject.find().lean(),
        TeacherSubject.find().lean(),
        EkskulList.find().lean(),
        EkskulGradeDesc.find().lean()
      ]);
      let targetPeriods = periods;
      let periodFilter = {};
      if (scope === "semester" || scope === "period") {
        const activePeriod = periods.find((p) => p.is_active) || periods[0];
        if (!activePeriod) {
          res.status(400).json({ error: "Belum ada periode Tahun Ajaran aktif untuk di-backup." });
          return;
        }
        if (scope === "semester") {
          targetPeriods = periods.filter(
            (p) => p.tahun_ajaran === activePeriod.tahun_ajaran && p.semester === activePeriod.semester
          );
        } else {
          targetPeriods = [activePeriod];
        }
        periodFilter = { period_id: { $in: targetPeriods.map((p) => p._id) } };
      }
      const [grades, attendances, extracurriculars, homeroomNotes] = await Promise.all([
        Grade.find(periodFilter).lean(),
        Attendance.find(periodFilter).lean(),
        Extracurricular.find(periodFilter).lean(),
        HomeroomNote.find(periodFilter).lean()
      ]);
      const activePeriodMeta = periods.find((p) => p.is_active);
      const payload = {
        app: "e-Rapor STS & Mulok SMP Ibnu Aqil",
        version: 1,
        scope,
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        activePeriodMeta: activePeriodMeta ? {
          tahun_ajaran: activePeriodMeta.tahun_ajaran,
          semester: activePeriodMeta.semester,
          type: activePeriodMeta.type
        } : null,
        collections: {
          settings,
          users,
          periods: targetPeriods,
          classes,
          students,
          subjects,
          teacherSubjects,
          ekskulLists,
          ekskulGradeDescs,
          grades,
          attendances,
          extracurriculars,
          homeroomNotes
        }
      };
      const dateTag = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      const filename = `backup_erapor_${scope}_${dateTag}.json`;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.status(200).send(JSON.stringify(payload, null, 2));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal membuat backup database." });
    }
  });
  router.post(
    "/admin/restore",
    requireAuth,
    requireRoles("admin"),
    uploadBackup.single("file"),
    async (req, res) => {
      try {
        let parsedRaw = req.body;
        if (req.file) {
          parsedRaw = JSON.parse(req.file.buffer.toString("utf8"));
        }
        const safePayload = sanitizePlainValue(parsedRaw);
        if (!safePayload || typeof safePayload !== "object" || !safePayload.collections) {
          res.status(400).json({ error: "Format file backup JSON tidak valid." });
          return;
        }
        const scope = ["full", "semester", "period"].includes(String(safePayload.scope || "")) ? String(safePayload.scope) : "full";
        const cols = safePayload.collections;
        const asArr = (name) => Array.isArray(cols[name]) ? cols[name] : [];
        const masterPairs = [
          ["settings", Setting],
          ["users", User],
          ["classes", ClassModel],
          ["students", Student],
          ["subjects", Subject],
          ["teacherSubjects", TeacherSubject],
          ["ekskulLists", EkskulList],
          ["ekskulGradeDescs", EkskulGradeDesc]
        ];
        const restoredCounts = {};
        if (scope === "full") {
          for (const [key, Model] of masterPairs) {
            const arr = asArr(key);
            await Model.deleteMany({});
            if (arr.length > 0) await Model.insertMany(arr);
            restoredCounts[key] = arr.length;
          }
          const fullAcademicPairs = [
            ["periods", Period],
            ["grades", Grade],
            ["attendances", Attendance],
            ["extracurriculars", Extracurricular],
            ["homeroomNotes", HomeroomNote]
          ];
          for (const [key, Model] of fullAcademicPairs) {
            const arr = asArr(key);
            await Model.deleteMany({});
            if (arr.length > 0) await Model.insertMany(arr);
            restoredCounts[key] = arr.length;
          }
        } else {
          for (const [key, Model] of masterPairs) {
            const arr = asArr(key);
            if (arr.length === 0) continue;
            for (const doc of arr) {
              const rec = doc;
              if (rec._id) {
                await Model.findByIdAndUpdate(rec._id, rec, { upsert: true });
              }
            }
            restoredCounts[key] = arr.length;
          }
          const backupPeriods = asArr("periods");
          const targetPeriodIds = backupPeriods.map((p) => p._id).filter(Boolean);
          if (targetPeriodIds.length > 0) {
            await Period.deleteMany({ _id: { $in: targetPeriodIds } });
            await Period.insertMany(backupPeriods);
            restoredCounts.periods = backupPeriods.length;
            const academicPairs = [
              ["grades", Grade],
              ["attendances", Attendance],
              ["extracurriculars", Extracurricular],
              ["homeroomNotes", HomeroomNote]
            ];
            for (const [key, Model] of academicPairs) {
              const arr = asArr(key);
              await Model.deleteMany({ period_id: { $in: targetPeriodIds } });
              if (arr.length > 0) await Model.insertMany(arr);
              restoredCounts[key] = arr.length;
            }
          }
        }
        const hasActivePeriod = await Period.exists({ is_active: true });
        if (!hasActivePeriod) {
          const firstPeriod = await Period.findOne();
          if (firstPeriod) {
            firstPeriod.is_active = true;
            await firstPeriod.save();
          }
        }
        res.json({
          scope,
          restoredCounts,
          message: `Restore database (${scope}) berhasil diterapkan.`
        });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : "Gagal me-restore database." });
      }
    }
  );
  const generatedStudentReports = /* @__PURE__ */ new Map();
  router.post("/pdf/preview", requireAuth, async (req, res) => {
    try {
      const { period_id, kelas_id, student_id, template_type, margins } = req.body || {};
      if (!period_id || !kelas_id || !["STS", "MULOK"].includes(template_type)) {
        res.status(400).json({ error: "Parameter pratinjau rapor tidak valid." });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelas_id)) {
        res.status(403).json({ error: "Anda tidak memiliki izin mencetak rapor untuk kelas ini." });
        return;
      }
      const { html, filename } = await buildReportHtml({
        periodId: period_id,
        classId: kelas_id,
        studentId: student_id || void 0,
        templateType: template_type,
        margins
      });
      res.json({ html, filename });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal membuat pratinjau rapor." });
    }
  });
  router.get("/pdf/class-files", requireAuth, async (req, res) => {
    const period_id = String(req.query.period_id || "");
    const kelas_id = String(req.query.kelas_id || "");
    const template_type = String(req.query.template_type || "STS");
    if (!period_id || !kelas_id) {
      res.status(400).json({ error: "Parameter period_id dan kelas_id wajib diisi." });
      return;
    }
    if (!canManageHomeroomClass(req.user, kelas_id)) {
      res.status(403).json({ error: "Akses ditolak untuk kelas ini." });
      return;
    }
    const students = await Student.find({ kelas_id, is_active: true }).select("_id");
    const files = {};
    for (const st of students) {
      const key = `${period_id}:${kelas_id}:${template_type}:${String(st._id)}`;
      const entry = generatedStudentReports.get(key);
      if (entry) {
        const target = safeResolveInside(TEMP_PDF_DIR, entry.fileId);
        if (target && fs3.existsSync(target)) {
          files[String(st._id)] = entry;
        } else {
          generatedStudentReports.delete(key);
        }
      }
    }
    res.json({ files });
  });
  router.post("/pdf/generate-class-files", requireAuth, async (req, res) => {
    try {
      const { period_id, kelas_id, template_type, margins } = req.body || {};
      if (!period_id || !kelas_id || !["STS", "MULOK"].includes(template_type)) {
        res.status(400).json({ error: "Parameter generate rapor kelas tidak valid." });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelas_id)) {
        res.status(403).json({ error: "Anda tidak memiliki izin mencetak rapor untuk kelas ini." });
        return;
      }
      const generated = await generateClassPerStudentPdfFiles({
        periodId: period_id,
        classId: kelas_id,
        templateType: template_type,
        margins
      });
      const files = {};
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      for (const item of generated) {
        const key = `${period_id}:${kelas_id}:${template_type}:${item.studentId}`;
        const entry = { fileId: item.fileId, filename: item.filename, createdAt: nowIso };
        generatedStudentReports.set(key, entry);
        files[item.studentId] = entry;
      }
      res.json({ count: generated.length, files });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal membuat file PDF per murid." });
    }
  });
  router.post("/pdf/generate", requireAuth, async (req, res) => {
    try {
      const { period_id, kelas_id, student_id, template_type, margins } = req.body || {};
      if (!period_id || !kelas_id || !["STS", "MULOK"].includes(template_type)) {
        res.status(400).json({ error: "Parameter cetak PDF tidak valid." });
        return;
      }
      if (!canManageHomeroomClass(req.user, kelas_id)) {
        res.status(403).json({ error: "Anda tidak memiliki izin mencetak rapor untuk kelas ini." });
        return;
      }
      const { fileId, filename } = await generatePdfFile({
        periodId: period_id,
        classId: kelas_id,
        studentId: student_id || void 0,
        templateType: template_type,
        margins
      });
      if (student_id) {
        const key = `${period_id}:${kelas_id}:${template_type}:${String(student_id)}`;
        generatedStudentReports.set(key, {
          fileId,
          filename,
          createdAt: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      res.json({ fileId, filename });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Gagal membuat file PDF." });
    }
  });
  router.get("/pdf/download/:fileId", requireAuth, async (req, res) => {
    try {
      const cleanFileId = path4.basename(req.params.fileId);
      if (!/^rapor_\d+_[a-z0-9]+\.pdf$/i.test(cleanFileId)) {
        res.status(400).json({ error: "Nama file PDF tidak valid." });
        return;
      }
      const targetPath = safeResolveInside(TEMP_PDF_DIR, cleanFileId);
      if (!targetPath || !fs3.existsSync(targetPath)) {
        res.status(404).json({ error: "File PDF sudah kedaluwarsa atau telah dihapus." });
        return;
      }
      const downloadName = typeof req.query.name === "string" && req.query.name.trim() ? path4.basename(req.query.name.trim()).replace(/[^a-zA-Z0-9._-]/g, "_") : cleanFileId;
      const pdfBuffer = await fs3.promises.readFile(targetPath);
      if (req.query.keep !== "1") {
        fs3.unlink(targetPath, () => {
        });
      }
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${downloadName}"`);
      res.setHeader("Content-Length", String(pdfBuffer.length));
      res.setHeader("Cache-Control", "no-store");
      res.status(200).end(pdfBuffer);
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({ error: err instanceof Error ? err.message : "Gagal mengunduh PDF." });
      }
    }
  });
  return router;
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path5.dirname(__filename);
async function startServer() {
  ensureDirectories();
  await connectDatabase();
  await seedInitialData();
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "25mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use("/uploads", express.static(UPLOADS_DIR));
  app.use("/api", createApiRouter());
  const cleanupTimer = setInterval(async () => {
    try {
      const settings = await Setting.findOne();
      const mins = settings?.temp_cleanup_minutes || 30;
      const deleted = await cleanupOldTempPdfs(mins);
      if (deleted > 0) {
        console.log(`[CLEANUP] Menghapus ${deleted} file PDF sementara (> ${mins} menit).`);
      }
    } catch {
    }
  }, 5 * 60 * 1e3);
  const isProd = process.env.NODE_ENV === "production";
  if (isProd) {
    const distPath = path5.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path5.resolve(distPath, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  }
  const PORT = Number(process.env.PORT || 3e3);
  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`[SERVER] e-Rapor STS & Mulok berjalan di http://0.0.0.0:${PORT}`);
  });
  const shutdown = async () => {
    clearInterval(cleanupTimer);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
startServer().catch((err) => {
  console.error("[FATAL] Gagal menjalankan server:", err);
  process.exit(1);
});
