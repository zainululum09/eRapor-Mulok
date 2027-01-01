import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Award, BookOpen, Calendar, FileText, GraduationCap, History, Users } from 'lucide-react';
import { apiRequest } from '../api';
import { AuthUser, LoginLogEntry, PeriodRecord } from '../types';
import { formatNamaGelar, formatUserRolesLabel, hasRoleClient, roleLabel } from '../utils/terbilang';

interface TeacherStatRow {
  assignmentId: string;
  mapelId: string;
  namaMapel: string;
  kelompok: string;
  kelasId: string;
  namaKelas: string;
  totalMurid: number;
  dinilaiCount: number;
  status: 'Lengkap' | 'Sebagian' | 'Belum';
}

interface HomeroomStatBlock {
  kelasId: string;
  namaKelas: string;
  totalMurid: number;
  attendanceCount?: number;
  noteCount?: number;
  ekskulStudentCount?: number;
  subjects: Array<{
    subjectId: string;
    namaMapel: string;
    kelompok: string;
    pengampu: string;
    dinilaiCount: number;
    totalMurid: number;
    status: 'Sudah Mengirim' | 'Sebagian' | 'Belum Mengirim';
  }>;
}

interface DashboardData {
  activePeriod: PeriodRecord | null;
  stats: {
    totalMurid: number;
    totalKelas: number;
    totalMapel: number;
    totalGuru: number;
  };
  school: {
    nama_sekolah: string;
    npsn: string;
    alamat: string;
    tempat_cetak: string;
    titimangsa: string;
    ekskul_input_by?: 'walikelas' | 'pembina';
    allow_wali_kelas_input_sts?: boolean;
    allow_wali_kelas_input_mulok?: boolean;
  };
  myAssignments: Array<{
    _id: string;
    mapel_id: { _id: string; nama_mapel: string; kelompok: string; is_mulok: boolean; format_nilai: string; kkm: number };
    kelas_id: { _id: string; nama_kelas: string; tingkat: number };
  }>;
  myHomeroomClasses: Array<{ _id: string; nama_kelas: string; tingkat: number }>;
  teacherStats: TeacherStatRow[];
  homeroomStats: HomeroomStatBlock[];
  loginLogs?: LoginLogEntry[];
  tempFilesCount: number;
  isProduction?: boolean;
}

interface DashboardHomeProps {
  user: AuthUser;
  onNavigate: (page: string) => void;
}

export const DashboardHome: React.FC<DashboardHomeProps> = ({ user, onNavigate }) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<DashboardData>('/api/dashboard')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  const groupedTeacherStats = useMemo(() => {
    const map = new Map<string, { namaMapel: string; kelompok: string; rows: TeacherStatRow[] }>();
    for (const row of data?.teacherStats || []) {
      const existing = map.get(row.mapelId);
      if (existing) {
        existing.rows.push(row);
      } else {
        map.set(row.mapelId, { namaMapel: row.namaMapel, kelompok: row.kelompok, rows: [row] });
      }
    }
    return Array.from(map.entries());
  }, [data?.teacherStats]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-emerald-200/80 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-56 bg-white border border-emerald-200/80 rounded-xl animate-pulse" />
      </div>
    );
  }

  const isStsActive = data?.activePeriod?.type === 'STS';
  const isAsasActive = data?.activePeriod?.type === 'ASAS';
  const isKurikulum = hasRoleClient(user, 'kurikulum', 'admin');
  const isKoordinatorEkskul = hasRoleClient(user, 'koordinator_ekskul', 'admin');
  const isPembinaEkskul =
    hasRoleClient(user, 'pembina_ekskul') || (user.supervisedEkskulIds?.length || 0) > 0;
  const hasMulokTeaching =
    (data?.myAssignments || []).some((a) => a.mapel_id?.is_mulok || a.mapel_id?.kelompok === 'Mulok') ||
    Boolean(user.hasMulokAssignment);

  const activeInputPage = isAsasActive ? 'nilai-mulok' : 'nilai-sts';
  const activeInputLabel = isAsasActive ? 'Input Nilai Mulok' : 'Input Nilai STS';
  const isHomeroomWali = hasRoleClient(user, 'wali_kelas') || user.homeroomClassIds.length > 0;
  const allowWaliInputMulok = data?.school?.allow_wali_kelas_input_mulok !== false;
  const allowWaliInputSts = data?.school?.allow_wali_kelas_input_sts !== false;
  const hasAnyTeaching = (data?.myAssignments || []).length > 0;
  const showInputCta = isAsasActive
    ? isKurikulum || hasMulokTeaching || (isHomeroomWali && allowWaliInputMulok)
    : isKurikulum || hasAnyTeaching || !isHomeroomWali || allowWaliInputSts;

  const periodText = data?.activePeriod
    ? `Tahun Ajaran ${data.activePeriod.tahun_ajaran} · Semester ${data.activePeriod.semester} · Rapor ${data.activePeriod.type}`
    : 'Belum ada periode rapor aktif';

  const teacherFlatRows = data?.teacherStats || [];
  const teacherDoneCount = teacherFlatRows.filter((r) => r.status === 'Lengkap').length;

  // Saat ASAS: Statistik Pengiriman Nilai Pengajaran Anda disembunyikan bila guru tidak mengampu mapel Mulok
  const showTeacherStats = isAsasActive
    ? hasMulokTeaching && teacherFlatRows.length > 0
    : groupedTeacherStats.length > 0 || user.role === 'guru';

  const homeroomList = data?.homeroomStats || [];
  const showHomeroomStats = homeroomList.length > 0;
  const sideBySideStats = showTeacherStats && showHomeroomStats;

  const teacherCard = showTeacherStats ? (
    <div className="bg-white border border-emerald-200/80 rounded-xl overflow-hidden shadow-2xs">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">Statistik Pengiriman Nilai Pengajaran Anda</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {teacherDoneCount} dari {teacherFlatRows.length} penugasan kelas sudah lengkap dikirim ({groupedTeacherStats.length} mata pelajaran).
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate(activeInputPage)}
          className="px-3.5 py-1.5 bg-[#0c4a36] hover:bg-[#065f46] text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          Buka {activeInputLabel}
        </button>
      </div>

      {teacherFlatRows.length === 0 ? (
        <div className="p-6 text-sm text-slate-500">
          Belum ada penugasan pembelajaran pada akun Anda. Kurikulum dapat menetapkan mapel dan kelas di menu Data Pembelajaran.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
                <th className="px-4 py-2.5">Mata Pelajaran</th>
                <th className="px-4 py-2.5 w-28">Kelas</th>
                <th className="px-4 py-2.5 text-center w-32">Progres Nilai</th>
                <th className="px-4 py-2.5 text-right w-36">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {teacherFlatRows.map((r) => (
                <tr key={r.assignmentId} className="odd:bg-white even:bg-emerald-50/35 hover:bg-emerald-50/75 transition-colors">
                  <td className="px-4 py-2.5">
                    <span className="font-medium text-slate-900">{r.namaMapel}</span>
                    <span className="ml-2 text-xs text-slate-400">
                      · {r.kelompok === 'Umum' || !r.kelompok ? 'Tanpa Kelompok' : `Kelompok ${r.kelompok}`}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-xs font-semibold text-slate-800">{r.namaKelas}</td>
                  <td className="px-4 py-2.5 text-center font-mono-tabular text-xs text-slate-700">
                    {r.dinilaiCount} / {r.totalMurid}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs font-semibold">
                    <span
                      className={
                        r.status === 'Lengkap'
                          ? 'text-emerald-700'
                          : r.status === 'Sebagian'
                          ? 'text-amber-700'
                          : 'text-slate-500'
                      }
                    >
                      {r.status === 'Lengkap' ? 'Sudah Mengirim' : r.status === 'Sebagian' ? 'Sebagian' : 'Belum Mengirim'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  ) : null;

  const homeroomCards = showHomeroomStats ? (
    <div className="space-y-5">
      {homeroomList.map((clsStat) => {
        const doneSubjects = clsStat.subjects.filter((s) => s.status === 'Sudah Mengirim').length;
        return (
          <div key={clsStat.kelasId} className="bg-white border border-emerald-200/80 rounded-xl overflow-hidden shadow-2xs">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Statistik Status Penilaian · {clsStat.namaKelas}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {doneSubjects} dari {clsStat.subjects.length} mata pelajaran {isAsasActive ? 'Mulok ' : ''}sudah lengkap dikirim ({clsStat.totalMurid} murid).
                </p>
                {isAsasActive && (
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
                    <span>
                      Kehadiran: <strong className="font-mono-tabular text-[#0c4a36]">{clsStat.attendanceCount ?? 0}/{clsStat.totalMurid}</strong>
                    </span>
                    <span>
                      Ekskul: <strong className="font-mono-tabular text-[#059669]">{clsStat.ekskulStudentCount ?? 0}/{clsStat.totalMurid}</strong>
                    </span>
                    <span>
                      Catatan Wali: <strong className="font-mono-tabular text-amber-700">{clsStat.noteCount ?? 0}/{clsStat.totalMurid}</strong>
                    </span>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('kehadiran')}
                  className="px-3 py-1.5 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-xs font-semibold text-emerald-800 rounded-md whitespace-nowrap"
                >
                  Kehadiran
                </button>
                {isAsasActive && (
                  <button
                    type="button"
                    onClick={() => onNavigate('ekskul-wali')}
                    className="px-3 py-1.5 bg-teal-50 border border-teal-200 hover:bg-teal-100 text-xs font-semibold text-teal-800 rounded-md whitespace-nowrap"
                  >
                    Ekskul
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('catatan-wali')}
                  className="px-3 py-1.5 bg-amber-50 border border-amber-200 hover:bg-amber-100 text-xs font-semibold text-amber-800 rounded-md whitespace-nowrap"
                >
                  Catatan Wali
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('rekap-nilai')}
                  className="px-3 py-1.5 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-xs font-semibold text-[#0c4a36] rounded-md whitespace-nowrap"
                >
                  Rekap &amp; Leger
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('cetak-pdf')}
                  className="px-3 py-1.5 bg-[#0c4a36] hover:bg-[#065f46] text-xs font-semibold text-white rounded-md whitespace-nowrap"
                >
                  Cetak Rapor
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
                    <th className="px-4 py-2.5">Mata Pelajaran</th>
                    <th className="px-4 py-2.5">Guru Pengampu</th>
                    <th className="px-4 py-2.5 text-center w-28">Progres Nilai</th>
                    <th className="px-4 py-2.5 text-right w-36">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80">
                  {clsStat.subjects.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-xs text-slate-500">
                        Belum ada mata pelajaran {isAsasActive ? 'Mulok ' : ''}yang ditugaskan pada kelas ini.
                      </td>
                    </tr>
                  ) : (
                    clsStat.subjects.map((sub) => (
                      <tr key={sub.subjectId} className="odd:bg-white even:bg-emerald-50/35 hover:bg-emerald-50/75 transition-colors">
                        <td className="px-4 py-2.5">
                          <span className="font-medium text-slate-900">{sub.namaMapel}</span>
                          <span className="ml-2 text-xs text-slate-400">
                            · {sub.kelompok === 'Umum' || !sub.kelompok ? 'Tanpa Kelompok' : sub.kelompok}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-700">{sub.pengampu}</td>
                        <td className="px-4 py-2.5 text-center font-mono-tabular text-xs text-slate-700">
                          {sub.dinilaiCount} / {sub.totalMurid}
                        </td>
                        <td className="px-4 py-2.5 text-right text-xs font-semibold">
                          <span
                            className={
                              sub.status === 'Sudah Mengirim'
                                ? 'text-emerald-700'
                                : sub.status === 'Sebagian'
                                ? 'text-amber-700'
                                : 'text-slate-500'
                            }
                          >
                            {sub.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  ) : null;

  return (
    <div className="space-y-6">
      {/* Welcome & School Banner (SPMB Ibnu Aqil Emerald & Amber Accent) */}
      <div className="bg-gradient-to-r from-emerald-50 via-teal-50/70 to-amber-50/50 border border-emerald-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4 shadow-2xs">
        <div>
          <div className="text-xs font-semibold text-[#0c4a36]">{formatUserRolesLabel(user)}</div>
          <h2 className="text-xl font-bold text-slate-900 mt-1">
            Selamat datang, {formatNamaGelar(user.nama_lengkap, user.gelar)}
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            {data?.school.nama_sekolah} · {periodText}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isAsasActive && isKoordinatorEkskul && (
            <button
              type="button"
              onClick={() => onNavigate('ekskul-dashboard')}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#d97706] hover:bg-amber-700 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Award className="w-4 h-4" />
              Kelola Ekstrakurikuler
            </button>
          )}
          {isAsasActive && !isKoordinatorEkskul && isPembinaEkskul && (
            <button
              type="button"
              onClick={() => onNavigate('ekskul-nilai')}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#d97706] hover:bg-amber-700 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Award className="w-4 h-4" />
              Peserta &amp; Nilai Ekskul
            </button>
          )}
          {showInputCta && (
            <button
              type="button"
              onClick={() => onNavigate(activeInputPage)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#059669] hover:bg-[#047857] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {activeInputLabel}
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
          {(isHomeroomWali || isKurikulum) && (
            <button
              type="button"
              onClick={() => onNavigate('cetak-pdf')}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <FileText className="w-4 h-4" />
              Cetak Rapor
            </button>
          )}
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-emerald-50/90 border border-emerald-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-emerald-950 text-xs font-semibold">
            <span>Total Murid Aktif</span>
            <span className="p-1.5 rounded-lg bg-[#0c4a36] text-white shadow-xs">
              <GraduationCap className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2 font-mono-tabular">
            {data?.stats.totalMurid ?? 0}
          </div>
          <div className="text-xs text-emerald-800/80 mt-1">Tersebar di {data?.stats.totalKelas ?? 0} rombongan belajar</div>
        </div>

        <div className="bg-teal-50/90 border border-teal-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-teal-950 text-xs font-semibold">
            <span>Mata Pelajaran</span>
            <span className="p-1.5 rounded-lg bg-[#059669] text-white shadow-xs">
              <BookOpen className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2 font-mono-tabular">
            {data?.stats.totalMapel ?? 0}
          </div>
          <div className="text-xs text-teal-800/80 mt-1">Termasuk Mapel Reguler &amp; Mulok</div>
        </div>

        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-emerald-950 text-xs font-semibold">
            <span>Pendidik &amp; Wali Kelas</span>
            <span className="p-1.5 rounded-lg bg-[#065f46] text-white shadow-xs">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2 font-mono-tabular">
            {data?.stats.totalGuru ?? 0}
          </div>
          <div className="text-xs text-emerald-800/80 mt-1">Guru Dapodik &amp; Non-Dapodik</div>
        </div>

        <div className="bg-amber-50/90 border border-amber-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-amber-950 text-xs font-semibold">
            <span>Titimangsa Cetak</span>
            <span className="p-1.5 rounded-lg bg-[#d97706] text-white shadow-xs">
              <Calendar className="w-4 h-4" />
            </span>
          </div>
          <div className="text-base font-bold text-slate-900 mt-2 truncate">
            {data?.school.tempat_cetak}, {data?.school.titimangsa}
          </div>
          <div className="text-xs text-amber-900/80 mt-1">
            {data?.activePeriod ? `Periode ${data.activePeriod.type} ${data.activePeriod.semester}` : 'Atur periode di Tanggal Rapor'}
          </div>
        </div>
      </div>

      {/* Tabel Statistik Bersampingan (Jika Pengampu sekaligus Wali Kelas) */}
      {(showTeacherStats || showHomeroomStats) && (
        <div className={sideBySideStats ? 'grid grid-cols-1 xl:grid-cols-2 gap-6 items-start' : 'space-y-6'}>
          {teacherCard}
          {homeroomCards}
        </div>
      )}

      {/* Panduan Alur Kerja (disembunyikan saat mode production) */}
      {!data?.isProduction && (
        <div className="bg-white border border-emerald-200/80 rounded-xl p-6">
          <h3 className="text-base font-semibold text-slate-900 mb-3">Panduan Alur Kerja Peran</h3>
          <div className={`grid grid-cols-1 md:grid-cols-2 ${isStsActive ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} gap-4 text-xs text-slate-700`}>
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="font-bold text-slate-900 mb-1">1. Admin Teknis</div>
              Atur Web Service Dapodik, jalankan Tarik Data Dapodik, kelola akun, identitas sekolah, dan file sementara ({data?.tempFilesCount ?? 0} file).
            </div>
            <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-lg">
              <div className="font-bold text-[#0c4a36] mb-1">2. Kurikulum / Panitia</div>
              Lengkapi Data Guru, Siswa, Kelas, Penugasan Pembelajaran, Mata Pelajaran, Mapping Urutan Rapor, dan Tanggal Rapor.
            </div>
            {!isStsActive && (
              <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-lg">
                <div className="font-bold text-amber-900 mb-1">3. Koordinator Ekskul</div>
                Kelola daftar ekskul, pembina, template deskripsi per nilai, dan tentukan penilai ekskul.
              </div>
            )}
            <div className="p-3.5 bg-teal-50/70 border border-teal-200 rounded-lg">
              <div className="font-bold text-teal-900 mb-1">{isStsActive ? '3.' : '4.'} Guru &amp; Wali Kelas</div>
              Guru menginput nilai sesuai periode aktif ({isAsasActive ? 'ASAS / Mulok' : 'STS'}); Wali Kelas melengkapi kehadiran, catatan, memeriksa kelengkapan nilai, generate leger, dan cetak PDF.
            </div>
          </div>
        </div>
      )}

      {/* Log Aktivitas Login Pengguna (terlihat oleh semua peran) */}
      <div className="bg-white border border-emerald-200/80 rounded-xl overflow-hidden shadow-2xs">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-emerald-50 text-[#0c4a36]">
            <History className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">Log Aktivitas Login Pengguna</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Riwayat masuk terbaru ke portal e-Rapor (format waktu 24 jam WIB).
            </p>
          </div>
        </div>
        <div className="table-scroll overflow-x-auto overflow-y-auto max-h-72">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10">
              <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
                <th className="px-4 py-2.5 w-32">Tanggal</th>
                <th className="px-4 py-2.5 w-28">Waktu</th>
                <th className="px-4 py-2.5">Recent User Login</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {(data?.loginLogs || []).length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-6 text-center text-xs text-slate-500">
                    Belum ada aktivitas login yang tercatat.
                  </td>
                </tr>
              ) : (
                (data?.loginLogs || []).map((log) => (
                  <tr key={log.id} className="odd:bg-white even:bg-emerald-50/35 hover:bg-emerald-50/75 transition-colors">
                    <td className="px-4 py-2.5 font-mono-tabular text-xs text-slate-700">{log.tanggal}</td>
                    <td className="px-4 py-2.5 font-mono-tabular text-xs text-slate-700">{log.waktu}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-800">
                      <span className="font-medium">{log.pesan}</span>
                      <span className="ml-2 text-slate-400">· {roleLabel(log.role)}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
