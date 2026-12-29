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

/* 4. DATA LOGO & TTD KEPALA SEKOLAH */
export const AdminAsetSection: React.FC<{ onNotify: (m: string, e?: boolean) => void; onSettingsUpdated?: () => void }> = ({
  onNotify,
  onSettingsUpdated,
}) => {
  const [form, setForm] = useState<SchoolSetting | null>(null);

  useEffect(() => {
    apiRequest<SchoolSetting>('/api/settings').then(setForm).catch(() => {});
  }, []);

  const handleUpload = async (field: 'logo_path' | 'kop_path' | 'ttd_kepsek_path', file?: File) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await apiRequest<{ settings: SchoolSetting }>(`/api/settings/upload/${field}`, {
        method: 'POST',
        body: fd,
      });
      setForm(res.settings);
      onSettingsUpdated?.();
      onNotify('Gambar berhasil diunggah dan tersimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunggah gambar.', true);
    }
  };

  if (!form) {
    return <div className="bg-white border border-slate-200 rounded-lg p-8 text-sm text-slate-500">Memuat aset sekolah...</div>;
  }

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-6">
      <div className="mb-5">
        <h2 className="text-base font-bold text-slate-900">Data Logo Sekolah, Kop Surat &amp; TTD Kepala Sekolah</h2>
        <p className="text-xs text-slate-500 mt-1">
          Unggah gambar kop surat utuh (otomatis direntangkan ke ukuran <strong>3 × 20 cm</strong> posisi rata kiri di PDF), atau biarkan kosong untuk menggunakan Kop Otomatis (Logo + Nama Sekolah + Identitas + Status Akreditasi). Untuk TTD Kepala Sekolah, latar belakang polos/putih akan otomatis dihapus menjadi PNG transparan.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {[
          {
            field: 'logo_path' as const,
            label: 'Logo Sekolah (PNG/JPG)',
            emptyHint: 'Belum diunggah (dipakai pada Kop Otomatis)',
            val: form.logo_path,
          },
          {
            field: 'kop_path' as const,
            label: 'Gambar Kop Surat Utuh (3 × 20 cm Rata Kiri, Opsional)',
            emptyHint: 'Kosong = pakai Kop Otomatis (Logo + Identitas + Akreditasi)',
            val: form.kop_path,
          },
          {
            field: 'ttd_kepsek_path' as const,
            label: 'Tanda Tangan Kepala Sekolah (Auto-Transparan)',
            emptyHint: 'Belum diunggah (latar belakang otomatis dihapus)',
            val: form.ttd_kepsek_path,
          },
        ].map((item) => (
          <div key={item.field} className="p-4 border border-slate-200 rounded-lg space-y-3">
            <div className="text-xs font-semibold text-slate-800">{item.label}</div>
            {item.val ? (
              <img
                src={`/uploads/${item.val}`}
                alt={item.label}
                referrerPolicy="no-referrer"
                className="h-28 w-full object-contain bg-slate-50 rounded border border-slate-100 p-2"
              />
            ) : (
              <div className="h-28 flex items-center justify-center bg-slate-50 rounded border border-dashed border-slate-300 text-xs text-slate-400 text-center px-3">
                {item.emptyHint}
              </div>
            )}
            <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#0c4a36] hover:bg-[#065f46] text-white text-xs font-semibold rounded-md cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Pilih File Gambar
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => handleUpload(item.field, e.target.files?.[0])}
              />
            </label>
          </div>
        ))}
      </div>
    </div>
  );
};

