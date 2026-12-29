import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Fingerprint,
  Globe,
  GraduationCap,
  HardDrive,
  KeyRound,
  Layers,
  LayoutGrid,
  ListChecks,
  Loader2,
  Play,
  Power,
  Save,
  School,
  Trash2,
  Upload,
  UserCheck,
  UserCog,
  UserPlus,
  X,
} from 'lucide-react';
import { apiRequest, downloadWithAuth, uploadWithAuth } from '../../api';
import { hideLoading, reportError, reportSuccess, showLoading } from '../../utils/notify';
import {
  DapodikModuleId,
  DapodikSyncResult,
  DapodikSyncStatusResponse,
  DapodikSyncStep,
  PeriodRecord,
  SchoolSetting,
  UserRecord,
  UserRole,
} from '../../types';
import { roleLabel } from '../../utils/terbilang';
import { TablePagination } from '../TablePagination';

/* 5. BACKUP & RESTORE DATABASE (KHUSUS ADMIN) */
export const AdminBackupSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [downloadingScope, setDownloadingScope] = useState<'full' | 'semester' | 'period' | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [restoreResult, setRestoreResult] = useState<{
    scope: string;
    message: string;
    restoredCounts: Record<string, number>;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Kosongkan per kategori / periode
  const [periods, setPeriods] = useState<PeriodRecord[]>([]);
  const [clearCategories, setClearCategories] = useState<string[]>([]);
  const [clearScope, setClearScope] = useState<'active_period' | 'specific_period' | 'all_periods'>('active_period');
  const [clearPeriodId, setClearPeriodId] = useState('');
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearConfirmText, setClearConfirmText] = useState('');
  const [clearingCategory, setClearingCategory] = useState(false);
  const [clearResult, setClearResult] = useState<{
    message: string;
    deletedCounts: Record<string, number>;
  } | null>(null);

  // Reset Awal (Factory Reset)
  const [keepDapodikSettings, setKeepDapodikSettings] = useState(true);
  const [keepSchoolAssets, setKeepSchoolAssets] = useState(true);
  const [keepLoginLogs, setKeepLoginLogs] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resettingAll, setResettingAll] = useState(false);
  const [resetResult, setResetResult] = useState<{
    message: string;
    deletedCounts: Record<string, number>;
  } | null>(null);

  useEffect(() => {
    apiRequest<PeriodRecord[]>('/api/periods')
      .then((list) => {
        setPeriods(list);
        const active = list.find((p) => p.is_active) || list[0];
        if (active) setClearPeriodId(active._id);
      })
      .catch(() => {});
  }, []);

  const toggleClearCategory = (id: string) => {
    setClearCategories((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const handleClearCategory = async () => {
    if (clearConfirmText.trim().toUpperCase() !== 'KOSONGKAN') {
      onNotify('Ketik persis KOSONGKAN untuk mengonfirmasi penghapusan.', true);
      return;
    }
    setClearingCategory(true);
    showLoading('Mengosongkan data terpilih...');
    try {
      const res = await apiRequest<{
        message: string;
        scopeLabel: string;
        deletedCounts: Record<string, number>;
      }>('/api/admin/data/clear-category', {
        method: 'POST',
        body: JSON.stringify({
          categories: clearCategories,
          scope: clearScope,
          periodId: clearScope === 'specific_period' ? clearPeriodId : undefined,
          confirmText: clearConfirmText.trim().toUpperCase(),
        }),
      });
      setClearResult({ message: res.message, deletedCounts: res.deletedCounts });
      setClearModalOpen(false);
      setClearConfirmText('');
      setClearCategories([]);
      reportSuccess('Data Berhasil Dikosongkan', res.message);
    } catch (err) {
      reportError('Gagal Mengosongkan Data', err instanceof Error ? err.message : 'Gagal mengosongkan data kategori.');
    } finally {
      hideLoading();
      setClearingCategory(false);
    }
  };

  const handleFactoryReset = async () => {
    if (resetConfirmText.trim().toUpperCase() !== 'RESET SEMUA') {
      onNotify('Ketik persis RESET SEMUA untuk mengonfirmasi reset awal.', true);
      return;
    }
    setResettingAll(true);
    showLoading('Mereset database ke kondisi awal...');
    try {
      const res = await apiRequest<{
        message: string;
        deletedCounts: Record<string, number>;
      }>('/api/admin/data/factory-reset', {
        method: 'POST',
        body: JSON.stringify({
          keepDapodikSettings,
          keepSchoolAssets,
          keepLoginLogs,
          confirmText: resetConfirmText.trim().toUpperCase(),
        }),
      });
      setResetResult({ message: res.message, deletedCounts: res.deletedCounts });
      setResetModalOpen(false);
      setResetConfirmText('');
      setPeriods([]);
      reportSuccess('Reset Database Selesai', res.message);
    } catch (err) {
      reportError('Gagal Reset Database', err instanceof Error ? err.message : 'Gagal mereset seluruh database.');
    } finally {
      hideLoading();
      setResettingAll(false);
    }
  };

  const handleBackup = async (scope: 'full' | 'semester' | 'period') => {
    setDownloadingScope(scope);
    showLoading(`Menyiapkan backup (${scope})...`);
    try {
      const dateTag = new Date().toISOString().slice(0, 10);
      await downloadWithAuth(
        `/api/admin/backup?scope=${scope}`,
        `backup_erapor_${scope}_${dateTag}.json`
      );
      onNotify(`Backup database (${scope}) berhasil diunduh.`);
    } catch (err) {
      reportError('Backup Gagal', err instanceof Error ? err.message : 'Gagal membuat backup database.');
    } finally {
      hideLoading();
      setDownloadingScope(null);
    }
  };

  const handleRestore = async () => {
    if (!selectedFile) {
      onNotify('Pilih file backup .json terlebih dahulu.', true);
      return;
    }
    setRestoring(true);
    showLoading('Memulihkan database dari backup...');
    try {
      const res = await uploadWithAuth<{
        scope: string;
        message: string;
        restoredCounts: Record<string, number>;
      }>('/api/admin/restore', selectedFile);
      setRestoreResult(res);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      reportSuccess('Restore Berhasil', res.message);
    } catch (err) {
      reportError('Restore Gagal', err instanceof Error ? err.message : 'Gagal me-restore database.');
    } finally {
      hideLoading();
      setRestoring(false);
    }
  };

  const backupOptions = [
    {
      scope: 'full' as const,
      title: 'Full Backup Database',
      desc: 'Mencadangkan seluruh data aplikasi: pengaturan sekolah, akun guru, siswa, kelas, mapel, seluruh Tahun Ajaran, nilai, kehadiran, dan ekskul.',
      btnClass: 'bg-indigo-600 hover:bg-indigo-700',
    },
    {
      scope: 'semester' as const,
      title: 'Backup Semester Tahun Ajaran Aktif',
      desc: 'Mencadangkan data master beserta seluruh periode rapor (STS & ASAS) pada Tahun Ajaran dan Semester yang sedang aktif.',
      btnClass: 'bg-[#0c4a36] hover:bg-[#065f46]',
    },
    {
      scope: 'period' as const,
      title: 'Backup Periode Tahun Ajaran Aktif',
      desc: 'Mencadangkan data master beserta data nilai, absensi, dan ekskul hanya pada satu periode rapor yang sedang aktif saat ini.',
      btnClass: 'bg-emerald-600 hover:bg-emerald-700',
    },
  ];

  const categoryOptions = [
    { id: 'grades_sts', label: 'Nilai STS', desc: 'Menghapus nilai mata pelajaran reguler (non-Mulok).' },
    { id: 'grades_mulok', label: 'Nilai Mulok', desc: 'Menghapus nilai mata pelajaran Muatan Lokal & sub-mapel.' },
    { id: 'attendances', label: 'Kehadiran Murid', desc: 'Menghapus rekap sakit, izin, dan tanpa keterangan.' },
    { id: 'homeroom_notes', label: 'Catatan Wali Kelas', desc: 'Menghapus seluruh catatan perkembangan wali kelas.' },
    { id: 'extracurriculars', label: 'Nilai Ekstrakurikuler', desc: 'Menghapus capaian dan predikat ekskul murid.' },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-emerald-50 text-[#0c4a36] shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Backup Database e-Rapor (.json)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pilih cakupan cadangan database sesuai kebutuhan sebelum melakukan pembaruan data besar atau perpindahan Tahun Ajaran.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {backupOptions.map((opt) => (
            <div key={opt.scope} className="border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 bg-emerald-50/20">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{opt.title}</h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{opt.desc}</p>
              </div>
              <button
                type="button"
                disabled={downloadingScope !== null}
                onClick={() => handleBackup(opt.scope)}
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 ${opt.btnClass} disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap`}
              >
                <Download className="w-4 h-4" />
                {downloadingScope === opt.scope ? 'Menyiapkan File...' : 'Unduh Backup (.json)'}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-amber-50 text-amber-600 shrink-0">
            <Upload className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Restore Database dari File Backup</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Unggah file <span className="font-mono-tabular">.json</span> hasil unduhan fitur Backup di atas. Restore <strong>Full</strong> mengganti seluruh database; Restore <strong>Semester/Periode</strong> memperbarui data periode terkait.
            </p>
          </div>
        </div>

        <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
          Disarankan melakukan <strong>Full Backup Database</strong> terlebih dahulu sebelum menjalankan proses restore agar data saat ini tetap aman.
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            className="flex-1 text-xs text-slate-700 file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-800 hover:file:bg-emerald-100 border border-slate-300 rounded-lg p-1.5"
          />
          <button
            type="button"
            disabled={restoring || !selectedFile}
            onClick={handleRestore}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:bg-amber-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            <Upload className="w-4 h-4" />
            {restoring ? 'Memulihkan Database...' : 'Restore Database Sekarang'}
          </button>
        </div>

        {restoreResult && (
          <div className="pt-4 border-t border-slate-200 space-y-2">
            <div className="text-xs font-semibold text-emerald-700">
              {restoreResult.message} (Cakupan: {restoreResult.scope})
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {Object.entries(restoreResult.restoredCounts || {}).map(([col, cnt]) => (
                <div key={col} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
                  <span className="text-slate-600">{col}</span>
                  <span className="font-mono-tabular font-bold text-slate-900">{cnt}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Kosongkan Data per Kategori / Periode */}
      <div className="bg-white border border-rose-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-rose-50 text-rose-600 shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Kosongkan Data per Kategori / Periode</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Hapus data penilaian tertentu tanpa menghapus akun guru, siswa, kelas, mata pelajaran, ataupun pengaturan sekolah.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={downloadingScope !== null}
            onClick={() => handleBackup('period')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white hover:bg-emerald-50 border border-emerald-300 text-[#0c4a36] text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Backup Periode Dulu
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {categoryOptions.map((cat) => {
            const checked = clearCategories.includes(cat.id);
            return (
              <label
                key={cat.id}
                className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                  checked ? 'border-rose-300 bg-rose-50/70' : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleClearCategory(cat.id)}
                  className="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                />
                <span>
                  <span className="block text-xs font-bold text-slate-900">{cat.label}</span>
                  <span className="block text-[11px] text-slate-500 mt-0.5">{cat.desc}</span>
                </span>
              </label>
            );
          })}
        </div>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-2 border-t border-slate-200">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-xl">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Cakupan Periode</label>
              <select
                value={clearScope}
                onChange={(e) => setClearScope(e.target.value as 'active_period' | 'specific_period' | 'all_periods')}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="active_period">Periode Aktif Saat Ini</option>
                <option value="specific_period">Pilih Periode Tertentu</option>
                <option value="all_periods">Semua Periode</option>
              </select>
            </div>
            {clearScope === 'specific_period' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Periode Tujuan</label>
                <select
                  value={clearPeriodId}
                  onChange={(e) => setClearPeriodId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {periods.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.type} {p.semester} · {p.tahun_ajaran}{p.is_active ? ' (Aktif)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <button
            type="button"
            disabled={clearCategories.length === 0 || (clearScope === 'specific_period' && !clearPeriodId)}
            onClick={() => {
              setClearConfirmText('');
              setClearModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-4 h-4" />
            Kosongkan Data Terpilih
          </button>
        </div>

        {clearResult && (
          <div className="pt-4 border-t border-slate-200 space-y-2">
            <div className="text-xs font-semibold text-emerald-700">{clearResult.message}</div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              {Object.entries(clearResult.deletedCounts).map(([label, cnt]) => (
                <div key={label} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2">
                  <span className="text-slate-600 truncate">{label}</span>
                  <span className="font-mono-tabular font-bold text-slate-900">{cnt}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Kosongkan Semua Data (Reset Awal) */}
      <div className="bg-rose-50/40 border border-rose-300 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-rose-100 text-rose-700 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-rose-950">Kosongkan Semua Data (Reset Awal)</h2>
              <p className="text-xs text-rose-800/80 mt-0.5">
                Menghapus seluruh data murid, kelas, mata pelajaran, pembelajaran, nilai, kehadiran, ekskul, catatan wali kelas, periode rapor, dan akun selain akun Admin Anda saat ini.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={downloadingScope !== null}
            onClick={() => handleBackup('full')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white hover:bg-emerald-50 border border-emerald-300 text-[#0c4a36] text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Full Backup Dulu
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <label className="flex items-center gap-2.5 p-3 rounded-lg bg-white border border-emerald-200 text-slate-700">
            <input type="checkbox" checked disabled className="rounded border-emerald-400 text-[#0c4a36]" />
            <span>Pertahankan akun Admin yang sedang login (wajib agar tidak terkunci keluar)</span>
          </label>
          <label className="flex items-center gap-2.5 p-3 rounded-lg bg-white border border-slate-200 text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={keepDapodikSettings}
              onChange={(e) => setKeepDapodikSettings(e.target.checked)}
              className="rounded border-slate-300 text-[#0c4a36]"
            />
            <span>Pertahankan konfigurasi koneksi Web Service Dapodik</span>
          </label>
          <label className="flex items-center gap-2.5 p-3 rounded-lg bg-white border border-slate-200 text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={keepSchoolAssets}
              onChange={(e) => setKeepSchoolAssets(e.target.checked)}
              className="rounded border-slate-300 text-[#0c4a36]"
            />
            <span>Pertahankan Logo, Kop Surat, dan TTD Kepala Sekolah</span>
          </label>
          <label className="flex items-center gap-2.5 p-3 rounded-lg bg-white border border-slate-200 text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={keepLoginLogs}
              onChange={(e) => setKeepLoginLogs(e.target.checked)}
              className="rounded border-slate-300 text-[#0c4a36]"
            />
            <span>Pertahankan riwayat Log Aktivitas Login Pengguna</span>
          </label>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={() => {
              setResetConfirmText('');
              setResetModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <AlertTriangle className="w-4 h-4" />
            Reset Semua Data ke Awal
          </button>
        </div>

        {resetResult && (
          <div className="pt-4 border-t border-rose-200 space-y-2">
            <div className="text-xs font-semibold text-emerald-800">{resetResult.message}</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {Object.entries(resetResult.deletedCounts).map(([label, cnt]) => (
                <div key={label} className="px-3 py-2 bg-white border border-rose-200 rounded-lg flex items-center justify-between gap-2">
                  <span className="text-slate-600 truncate">{label}</span>
                  <span className="font-mono-tabular font-bold text-slate-900">{cnt}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Modal Konfirmasi Kosongkan Kategori */}
      {clearModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setClearModalOpen(false)} />
          <div role="dialog" aria-modal="true" className="relative z-10 w-full max-w-md bg-white border border-rose-200 rounded-xl shadow-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-rose-700">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="text-base font-bold">Konfirmasi Kosongkan Data</h3>
              </div>
              <button type="button" onClick={() => setClearModalOpen(false)} className="p-1 text-slate-500 hover:bg-slate-100 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tindakan ini akan menghapus <strong>{clearCategories.length} kategori data</strong> secara permanen pada cakupan{' '}
              <strong>
                {clearScope === 'active_period'
                  ? 'Periode Aktif'
                  : clearScope === 'all_periods'
                  ? 'Semua Periode'
                  : 'Periode Terpilih'}
              </strong>
              . Pastikan Anda sudah mengunduh cadangan backup bila diperlukan.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Ketik <span className="font-mono-tabular font-bold text-rose-700">KOSONGKAN</span> untuk melanjutkan
              </label>
              <input
                type="text"
                value={clearConfirmText}
                onChange={(e) => setClearConfirmText(e.target.value)}
                placeholder="KOSONGKAN"
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setClearModalOpen(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={clearingCategory || clearConfirmText.trim().toUpperCase() !== 'KOSONGKAN'}
                onClick={handleClearCategory}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300 text-white text-xs font-semibold rounded-lg"
              >
                {clearingCategory ? 'Menghapus...' : 'Ya, Kosongkan Data'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Reset Awal */}
      {resetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setResetModalOpen(false)} />
          <div role="dialog" aria-modal="true" className="relative z-10 w-full max-w-md bg-white border border-rose-300 rounded-xl shadow-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-rose-700">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="text-base font-bold">Konfirmasi Reset Semua Data</h3>
              </div>
              <button type="button" onClick={() => setResetModalOpen(false)} className="p-1 text-slate-500 hover:bg-slate-100 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Seluruh data transaksi dan data master (Murid, Kelas, Mapel, Pembelajaran, Nilai, Ekskul, Periode, dan akun selain akun Admin Anda saat ini) akan dihapus permanen.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Ketik <span className="font-mono-tabular font-bold text-rose-700">RESET SEMUA</span> untuk melanjutkan
              </label>
              <input
                type="text"
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder="RESET SEMUA"
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={resettingAll || resetConfirmText.trim().toUpperCase() !== 'RESET SEMUA'}
                onClick={handleFactoryReset}
                className="px-4 py-2 bg-rose-700 hover:bg-rose-800 disabled:bg-rose-300 text-white text-xs font-semibold rounded-lg"
              >
                {resettingAll ? 'Mereset...' : 'Ya, Reset Semua Data'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

