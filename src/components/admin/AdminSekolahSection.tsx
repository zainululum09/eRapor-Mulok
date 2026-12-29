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

/* 2. DATA SEKOLAH & PEMBERSIHAN PDF SEMENTARA */
export const AdminSekolahSection: React.FC<{ onNotify: (m: string, e?: boolean) => void; onSettingsUpdated?: () => void }> = ({
  onNotify,
  onSettingsUpdated,
}) => {
  const [form, setForm] = useState<SchoolSetting | null>(null);
  const [tempFiles, setTempFiles] = useState<Array<{ name: string; sizeBytes: number; ageMinutes: number }>>([]);
  const [saving, setSaving] = useState(false);

  const loadAll = async () => {
    const [s, t] = await Promise.all([
      apiRequest<SchoolSetting>('/api/settings'),
      apiRequest<{ files: typeof tempFiles }>('/api/temp-pdf'),
    ]);
    setForm(s);
    setTempFiles(t.files);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          nama_sekolah: form.nama_sekolah,
          npsn: form.npsn,
          status_akreditasi: form.status_akreditasi || '',
          alamat: form.alamat,
          kontak: form.kontak,
          email_sekolah: form.email_sekolah,
          default_password: form.default_password,
          temp_cleanup_minutes: form.temp_cleanup_minutes,
        }),
      });
      onSettingsUpdated?.();
      onNotify('Data sekolah dan pengaturan global berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan data sekolah.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleCleanup = async (all: boolean) => {
    const res = await apiRequest<{ deleted: number; files: typeof tempFiles }>('/api/temp-pdf/cleanup', {
      method: 'POST',
      body: JSON.stringify({ all }),
    });
    setTempFiles(res.files);
    onNotify(`${res.deleted} file PDF sementara berhasil dibersihkan.`);
  };

  if (!form) {
    return <div className="bg-white border border-slate-200 rounded-lg p-8 text-sm text-slate-500">Memuat data sekolah...</div>;
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">Data Identitas Sekolah &amp; Pengaturan Global</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Nama Sekolah</label>
            <input
              type="text"
              value={form.nama_sekolah}
              onChange={(e) => setForm({ ...form, nama_sekolah: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">NPSN</label>
            <input
              type="text"
              value={form.npsn}
              onChange={(e) => setForm({ ...form, npsn: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Status Akreditasi (Kop Rapor)</label>
            <input
              type="text"
              value={form.status_akreditasi || ''}
              onChange={(e) => setForm({ ...form, status_akreditasi: e.target.value })}
              placeholder="Contoh: Terakreditasi A"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-600 mb-1">Alamat Lengkap Sekolah</label>
            <input
              type="text"
              value={form.alamat}
              onChange={(e) => setForm({ ...form, alamat: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Kontak / Telepon / Email</label>
            <input
              type="text"
              value={form.kontak}
              onChange={(e) => setForm({ ...form, kontak: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Sandi Default Akun</label>
            <input
              type="text"
              value={form.default_password}
              onChange={(e) => setForm({ ...form, default_password: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Auto-Hapus temp_pdf (Menit)</label>
            <input
              type="number"
              min={5}
              max={1440}
              value={form.temp_cleanup_minutes}
              onChange={(e) => setForm({ ...form, temp_cleanup_minutes: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
            />
          </div>
        </div>
        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0c4a36] hover:bg-[#065f46] text-white text-sm font-semibold rounded-lg"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Menyimpan...' : 'Simpan Data Sekolah'}
          </button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">Pembersihan Folder Sementara (temp_pdf/)</h3>
          <p className="text-xs text-slate-500 mt-1">
            Saat ini terdapat <strong className="font-mono-tabular text-slate-900">{tempFiles.length}</strong> file PDF sementara di server.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleCleanup(false)}
            className="px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-xs font-medium text-slate-800 rounded-lg"
          >
            Hapus File &gt; {form.temp_cleanup_minutes} Menit
          </button>
          <button
            type="button"
            onClick={() => handleCleanup(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-medium rounded-lg"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Bersihkan Semua
          </button>
        </div>
      </div>
    </div>
  );
};

