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
import { apiRequest, downloadWithAuth, uploadWithAuth } from '../api';
import { hideLoading, reportError, reportSuccess, showLoading } from '../utils/notify';
import {
  DapodikModuleId,
  DapodikSyncResult,
  DapodikSyncStatusResponse,
  DapodikSyncStep,
  PeriodRecord,
  SchoolSetting,
  UserRecord,
  UserRole,
} from '../types';
import { roleLabel } from '../utils/terbilang';
import { TablePagination } from './TablePagination';

interface AdminPagesProps {
  section: 'admin-dapodik' | 'admin-sekolah' | 'admin-akun' | 'admin-aset' | 'admin-backup';
  onNotify: (msg: string, isError?: boolean) => void;
  onSettingsUpdated?: () => void;
  isProduction?: boolean;
}

export const AdminPages: React.FC<AdminPagesProps> = ({
  section,
  onNotify,
  onSettingsUpdated,
  isProduction = false,
}) => {
  if (section === 'admin-dapodik') {
    return <AdminDapodikSection onNotify={onNotify} onSettingsUpdated={onSettingsUpdated} isProduction={isProduction} />;
  }
  if (section === 'admin-sekolah') return <AdminSekolahSection onNotify={onNotify} onSettingsUpdated={onSettingsUpdated} />;
  if (section === 'admin-akun') return <AdminAkunSection onNotify={onNotify} isProduction={isProduction} />;
  if (section === 'admin-backup') return <AdminBackupSection onNotify={onNotify} />;
  return <AdminAsetSection onNotify={onNotify} onSettingsUpdated={onSettingsUpdated} />;
};

/* 1. KONEKSI WEB SERVICE & TARIK DATA DAPODIK (KHUSUS ADMIN) */
interface DapodikModuleMeta {
  id: DapodikModuleId;
  num: number;
  title: string;
}

const DAPODIK_MODULES: DapodikModuleMeta[] = [
  { id: 'getSekolah', num: 1, title: 'Data Profil Sekolah' },
  { id: 'getGtk', num: 2, title: 'Data Guru & Tenaga Kependidikan' },
  { id: 'getPesertaDidik', num: 3, title: 'Data Anggota Murid Buku Induk' },
  { id: 'getRombonganBelajar', num: 4, title: 'Data Rombongan Belajar (Kelas)' },
];

function formatDapodikUrlDisplay(ip?: string, port?: string): string {
  const cleanIp = (ip || '').trim();
  const cleanPort = (port || '').trim() || '5774';
  if (!cleanIp) return '';
  if (/^https?:\/\//i.test(cleanIp)) return cleanIp;
  if (cleanIp.includes(':')) return `http://${cleanIp}`;
  return `http://${cleanIp}:${cleanPort}`;
}

function parseDapodikUrlInput(rawInput: string, fallbackPort?: string): { dapodik_ip: string; dapodik_port: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { dapodik_ip: '', dapodik_port: (fallbackPort || '5774').trim() };
  }
  const hasProto = /^https?:\/\//i.test(trimmed);
  try {
    const u = new URL(hasProto ? trimmed : `http://${trimmed}`);
    const port = u.port || (fallbackPort || '5774').trim() || '5774';
    return {
      dapodik_ip: hasProto ? `${u.protocol}//${u.hostname}:${port}` : trimmed,
      dapodik_port: port,
    };
  } catch {
    return {
      dapodik_ip: trimmed,
      dapodik_port: (fallbackPort || '5774').trim() || '5774',
    };
  }
}

const AdminDapodikSection: React.FC<{
  onNotify: (m: string, e?: boolean) => void;
  onSettingsUpdated?: () => void;
  isProduction?: boolean;
}> = ({
  onNotify,
  onSettingsUpdated,
  isProduction = false,
}) => {
  const [form, setForm] = useState<SchoolSetting | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [runningSingleModule, setRunningSingleModule] = useState<DapodikModuleId | null>(null);
  const [confirmFreshModal, setConfirmFreshModal] = useState(false);
  const [moduleStates, setModuleStates] = useState<Record<DapodikModuleId, DapodikSyncStep>>({
    getSekolah: { id: 'getSekolah', label: 'Data Profil Sekolah', status: 'pending', progress: 0, detail: 'Menunggu antrean' },
    getGtk: { id: 'getGtk', label: 'Data Guru & Tenaga Kependidikan', status: 'pending', progress: 0, detail: 'Menunggu antrean' },
    getPesertaDidik: { id: 'getPesertaDidik', label: 'Data Anggota Murid Buku Induk', status: 'pending', progress: 0, detail: 'Menunggu antrean' },
    getRombonganBelajar: { id: 'getRombonganBelajar', label: 'Data Rombongan Belajar (Kelas)', status: 'pending', progress: 0, detail: 'Menunggu antrean' },
  });
  const [clearStep, setClearStep] = useState<DapodikSyncStep | null>(null);
  const [result, setResult] = useState<DapodikSyncResult | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const loadSettings = () => {
    setLoadError('');
    apiRequest<SchoolSetting>('/api/settings')
      .then((s) => {
        setForm(s);
        setUrlInput(formatDapodikUrlDisplay(s.dapodik_ip, s.dapodik_port));
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'Gagal memuat pengaturan koneksi.'));
  };

  useEffect(() => {
    loadSettings();
    return () => {
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
      }
    };
  }, []);

  const handleSaveConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const parsedUrl = parseDapodikUrlInput(urlInput, form.dapodik_port);
    setSaving(true);
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          npsn: form.npsn,
          dapodik_ip: parsedUrl.dapodik_ip,
          dapodik_port: parsedUrl.dapodik_port,
          dapodik_token: form.dapodik_token,
          dapodik_use_simulator: isProduction ? false : form.dapodik_use_simulator,
        }),
      });
      setForm((prev) =>
        prev
          ? { ...prev, dapodik_ip: parsedUrl.dapodik_ip, dapodik_port: parsedUrl.dapodik_port }
          : prev
      );
      onSettingsUpdated?.();
      onNotify('Konfigurasi WebService Dapodik berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi Dapodik.', true);
    } finally {
      setSaving(false);
    }
  };

  const applyStepsFromServer = (steps: DapodikSyncStep[]) => {
    const clearFound = steps.find((s) => s.id === 'clear') || null;
    if (clearFound) setClearStep(clearFound);

    setModuleStates((prev) => {
      const next = { ...prev };
      for (const st of steps) {
        if (
          st.id === 'getSekolah' ||
          st.id === 'getGtk' ||
          st.id === 'getPesertaDidik' ||
          st.id === 'getRombonganBelajar'
        ) {
          next[st.id] = {
            ...st,
            progress: typeof st.progress === 'number' ? st.progress : st.status === 'done' || st.status === 'error' ? 100 : 0,
          };
        }
      }
      return next;
    });
  };

  const pollSyncStatus = async (jobId: string, targetModules: DapodikModuleId[]) => {
    try {
      const status = await apiRequest<DapodikSyncStatusResponse>(`/api/dapodik/sync/status/${encodeURIComponent(jobId)}`);
      applyStepsFromServer(status.steps || []);
      if (status.status === 'running') {
        pollTimerRef.current = window.setTimeout(() => {
          void pollSyncStatus(jobId, targetModules);
        }, 250);
        return;
      }
      setSyncing(false);
      setRunningSingleModule(null);
      if (status.status === 'done' && status.result) {
        setResult(status.result);
        loadSettings();
        onSettingsUpdated?.();
        onNotify(status.result.pesan || 'Sinkronisasi Dapodik selesai.');
      } else if (status.status === 'error') {
        const msg = status.error || 'Gagal menarik data Dapodik.';
        onNotify(msg, true);
      }
    } catch (err) {
      setSyncing(false);
      setRunningSingleModule(null);
      const msg = err instanceof Error ? err.message : 'Gagal memantau progres sinkronisasi Dapodik.';
      setModuleStates((prev) => {
        const next = { ...prev };
        const firstMod = targetModules[0];
        if (firstMod) {
          next[firstMod] = { ...next[firstMod], status: 'error', progress: 100, detail: msg };
        }
        return next;
      });
      onNotify(msg, true);
    }
  };

  const handleRunModules = async (mode: 'fresh' | 'sync', targetModules: DapodikModuleId[]) => {
    if (!form) return;
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }

    const useSimulator = !isProduction && Boolean(form.dapodik_use_simulator);
    const parsedUrl = parseDapodikUrlInput(urlInput, form.dapodik_port);

    setConfirmFreshModal(false);
    setResult(null);

    if (!useSimulator && (!parsedUrl.dapodik_ip.trim() || !form.dapodik_token.trim())) {
      const errMsg = 'Gagal: URL Dapodik atau Token Bearer wajib diisi!';
      setModuleStates((prev) => {
        const next = { ...prev };
        const failMod = targetModules[0];
        if (failMod) {
          next[failMod] = { ...next[failMod], status: 'error', progress: 100, detail: errMsg };
        }
        return next;
      });
      onNotify(errMsg, true);
      return;
    }

    setSyncing(true);
    setRunningSingleModule(targetModules.length === 1 ? targetModules[0] : null);
    setClearStep(
      mode === 'fresh'
        ? {
            id: 'clear',
            label: 'Mengosongkan data awal sebelum penarikan...',
            status: 'running',
            progress: 25,
            detail: 'Mengosongkan data awal...',
          }
        : null
    );

    setModuleStates((prev) => {
      const next = { ...prev };
      for (const m of targetModules) {
        const meta = DAPODIK_MODULES.find((item) => item.id === m);
        next[m] = {
          id: m,
          label: meta?.title || m,
          status: m === targetModules[0] && mode !== 'fresh' ? 'running' : 'pending',
          progress: m === targetModules[0] && mode !== 'fresh' ? 10 : 0,
          detail: m === targetModules[0] && mode !== 'fresh' ? 'Menghubungkan...' : 'Menunggu antrean',
        };
      }
      return next;
    });

    try {
      const startRes = await apiRequest<{ jobId: string }>('/api/dapodik/sync/start', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          modules: targetModules,
          useSimulator,
          connection: !useSimulator
            ? {
                npsn: form.npsn,
                dapodik_ip: parsedUrl.dapodik_ip,
                dapodik_port: parsedUrl.dapodik_port,
                dapodik_token: form.dapodik_token,
                dapodik_use_simulator: useSimulator,
              }
            : undefined,
        }),
      });
      void pollSyncStatus(startRes.jobId, targetModules);
    } catch (err) {
      setSyncing(false);
      setRunningSingleModule(null);
      const msg = err instanceof Error ? err.message : 'Gagal memulai sinkronisasi Dapodik.';
      setModuleStates((prev) => {
        const next = { ...prev };
        const failMod = targetModules[0];
        if (failMod) {
          next[failMod] = { ...next[failMod], status: 'error', progress: 100, detail: msg };
        }
        return next;
      });
      onNotify(msg, true);
    }
  };

  const renderModuleIcon = (id: DapodikModuleId) => {
    if (id === 'getSekolah') return <School className="w-5 h-5" />;
    if (id === 'getGtk') return <UserCog className="w-5 h-5" />;
    if (id === 'getPesertaDidik') return <GraduationCap className="w-5 h-5" />;
    return <LayoutGrid className="w-5 h-5" />;
  };

  if (loadError) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-sm text-rose-800 space-y-3">
        <div>{loadError}</div>
        <button
          type="button"
          onClick={loadSettings}
          className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xl"
        >
          Muat Ulang
        </button>
      </div>
    );
  }

  if (!form) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-sm text-slate-500">
        Memuat pengaturan koneksi WebService Dapodik...
      </div>
    );
  }

  const allModuleIds: DapodikModuleId[] = DAPODIK_MODULES.map((m) => m.id);

  return (
    <div className="space-y-6">
      {/* CARD 1: KONFIGURASI WEBSERVICE DAPODIK */}
      <form
        onSubmit={handleSaveConnection}
        className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Konfigurasi WebService Dapodik</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Atur alamat IP lokal/jaringan server Dapodik dan token otentikasi.
              </p>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0f172a] hover:bg-slate-800 disabled:bg-slate-400 text-white text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Menyimpan...' : 'Simpan Konfigurasi'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1.5">
              URL / IP Address Dapodik
            </label>
            <div className="relative">
              <Globe className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Contoh: http://127.0.0.1:5774"
                className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono-tabular border border-slate-200 rounded-xl bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-500 transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1.5">NPSN</label>
            <div className="relative">
              <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={form.npsn}
                onChange={(e) => setForm({ ...form, npsn: e.target.value })}
                placeholder="Contoh: 20202525"
                className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono-tabular border border-slate-200 rounded-xl bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-500 transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1.5">
              Token WebService Dapodik (Bearer)
            </label>
            <div className="relative">
              <Fingerprint className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showToken ? 'text' : 'password'}
                value={form.dapodik_token}
                onChange={(e) => setForm({ ...form, dapodik_token: e.target.value })}
                placeholder="Masukkan token WebService Dapodik lokal Anda..."
                className="w-full pl-10 pr-10 py-2.5 text-sm font-mono-tabular border border-slate-200 rounded-xl bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-500 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowToken((prev) => !prev)}
                aria-label={showToken ? 'Sembunyikan token' : 'Tampilkan token'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
              >
                {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        {!isProduction && (
          <div className="pt-1 flex items-center justify-between">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={form.dapodik_use_simulator}
                onChange={(e) => setForm({ ...form, dapodik_use_simulator: e.target.checked })}
                className="rounded border-slate-300 text-[#0c4a36]"
              />
              Gunakan Simulator Dapodik Lokal (untuk uji coba tanpa LAN Dapodik)
            </label>
          </div>
        )}
      </form>

      {/* CARD 2: DAFTAR MODUL SINKRONISASI DATA */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Daftar Modul Sinkronisasi Data</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Jalankan sinkronisasi secara parsial atau sekaligus berurutan.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmFreshModal(true)}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 text-indigo-700 text-xs font-semibold rounded-xl whitespace-nowrap transition-colors"
              title="Kosongkan data awal lalu tarik ulang semua modul Dapodik"
            >
              <Download className="w-4 h-4" />
              Tarik Data Awal
            </button>
            <button
              type="button"
              onClick={() => void handleRunModules('sync', allModuleIds)}
              disabled={syncing}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:bg-amber-300 text-white text-xs font-semibold rounded-xl whitespace-nowrap transition-colors shadow-xs"
            >
              {syncing && !runningSingleModule ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ListChecks className="w-4 h-4" />
              )}
              {syncing && !runningSingleModule
                ? 'Sedang Menyinkronkan...'
                : 'Sinkronkan Semua Modul Secara Berurutan'}
            </button>
          </div>
        </div>

        {/* Status Pembersihan Awal saat mode Tarik Data Awal (fresh) */}
        {clearStep && (
          <div className="mt-4 px-4 py-3 rounded-xl border border-indigo-200 bg-indigo-50/70 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 text-indigo-900 font-medium">
              {clearStep.status === 'running' ? (
                <Loader2 className="w-4 h-4 text-indigo-600 animate-spin shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              )}
              <span>{clearStep.detail || clearStep.label}</span>
            </div>
            <span className="font-mono-tabular text-indigo-700 font-semibold">
              {clearStep.status === 'done' ? '100%' : `${clearStep.progress ?? 35}%`}
            </span>
          </div>
        )}

        {/* Daftar 4 Modul + Progress Bar */}
        <div className="divide-y divide-slate-100 mt-1">
          {DAPODIK_MODULES.map((mod) => {
            const st = moduleStates[mod.id];
            const isRunning = st.status === 'running';
            const isDone = st.status === 'done';
            const isError = st.status === 'error';
            const pct = isDone || isError ? 100 : isRunning ? Math.max(8, st.progress ?? 15) : 0;

            return (
              <div
                key={mod.id}
                className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                {/* Left: Icon + Title + Modul # */}
                <div className="flex items-center gap-3.5 md:w-[340px] shrink-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      isError
                        ? 'bg-rose-50 text-rose-600'
                        : isDone
                        ? 'bg-emerald-50 text-emerald-600'
                        : isRunning
                        ? 'bg-emerald-50 text-[#0c4a36]'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {isRunning ? <Loader2 className="w-5 h-5 animate-spin" /> : renderModuleIcon(mod.id)}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <span className="text-sm font-bold text-slate-900">{mod.title}</span>
                    <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md whitespace-nowrap">
                      Modul #{mod.num}
                    </span>
                  </div>
                </div>

                {/* Middle: Status message + Progress bar */}
                <div className="flex-1 min-w-0 md:max-w-md space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span
                      className={`truncate font-medium ${
                        isError
                          ? 'text-rose-600 font-semibold'
                          : isDone
                          ? 'text-emerald-600 font-semibold'
                          : isRunning
                          ? 'text-[#0c4a36] font-semibold'
                          : 'text-slate-400'
                      }`}
                      title={st.detail || 'Menunggu antrean'}
                    >
                      {st.detail || 'Menunggu antrean'}
                    </span>
                    {(isRunning || isDone) && (
                      <span
                        className={`font-mono-tabular shrink-0 font-semibold ${
                          isDone ? 'text-emerald-600' : 'text-[#0c4a36]'
                        }`}
                      >
                        {pct}%
                      </span>
                    )}
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ease-out ${
                        isError
                          ? 'bg-rose-500'
                          : isDone
                          ? 'bg-emerald-500'
                          : isRunning
                          ? 'bg-[#0c4a36]'
                          : 'bg-transparent'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Right: Mulai Sync button */}
                <div className="shrink-0 flex justify-end">
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => void handleRunModules('sync', [mod.id])}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border whitespace-nowrap transition-colors ${
                      isRunning
                        ? 'border-emerald-200 bg-emerald-50 text-[#0c4a36] cursor-wait'
                        : isError
                        ? 'border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 disabled:opacity-60'
                        : isDone
                        ? 'border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-700 disabled:opacity-60'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-50'
                    }`}
                  >
                    {isRunning ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3 h-3 fill-current" />
                    )}
                    {isRunning ? 'Memproses...' : 'Mulai Sync'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Ringkasan Hasil Sinkronisasi */}
        {result && (
          <div className="mt-5 pt-5 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-sm font-bold text-slate-900">
                Ringkasan Hasil ({result.mode === 'simulator' ? 'Simulator' : 'WebService Live'} ·{' '}
                {result.syncType === 'fresh' ? 'Tarik Data Awal' : 'Sinkronisasi'})
              </div>
              <span className="text-xs text-emerald-700 font-medium">{result.pesan}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mt-3">
              {result.tahunAjaran && (
                <div className="p-3 bg-emerald-50/70 rounded-xl border border-emerald-200">
                  <div className="text-xs text-emerald-800">Periode Otomatis</div>
                  <div className="text-sm font-bold font-mono-tabular text-[#0c4a36] mt-1">
                    {result.tahunAjaran} · {result.semesterAktif || 'Ganjil'}
                  </div>
                </div>
              )}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-xs text-slate-500">Murid Baru / Dicek</div>
                <div className="text-base font-bold font-mono-tabular text-slate-900 mt-1">
                  +{result.muridDitambah} / {result.muridDiperbarui}
                </div>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-xs text-slate-500">Kelas Baru / Dicek</div>
                <div className="text-base font-bold font-mono-tabular text-slate-900 mt-1">
                  +{result.kelasDitambah} / {result.kelasDiperbarui}
                </div>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-xs text-slate-500">Guru Baru / Dicek</div>
                <div className="text-base font-bold font-mono-tabular text-slate-900 mt-1">
                  +{result.guruDitambah} / {result.guruDiperbarui}
                </div>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-xs text-slate-500">Mapel Baru</div>
                <div className="text-base font-bold font-mono-tabular text-slate-900 mt-1">+{result.mapelDitambah}</div>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-xs text-slate-500">Pembelajaran Baru</div>
                <div className="text-base font-bold font-mono-tabular text-slate-900 mt-1">
                  +{result.pembelajaranDitambah ?? 0}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modal Konfirmasi Tarik Data Awal (Reset Data Master Sebelum Tarik Dapodik) */}
      {confirmFreshModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-amber-100 text-amber-700 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Konfirmasi Tarik Data Awal</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Mode <strong>Tarik Data Awal</strong> akan mengosongkan database{' '}
                  <strong>Murid, Guru &amp; Akun (non-admin), Kelas, Mata Pelajaran, dan Pembelajaran</strong>{' '}
                  terlebih dahulu sebelum menyinkronkan seluruh modul secara berurutan. Jika hanya ingin memperbarui tanpa mengosongkan data, gunakan tombol{' '}
                  <strong>Sinkronkan Semua Modul Secara Berurutan</strong>.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmFreshModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleRunModules('fresh', allModuleIds)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl"
              >
                <Download className="w-3.5 h-3.5" />
                Ya, Kosongkan &amp; Sinkronkan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* 2. DATA SEKOLAH & PEMBERSIHAN PDF SEMENTARA */
const AdminSekolahSection: React.FC<{ onNotify: (m: string, e?: boolean) => void; onSettingsUpdated?: () => void }> = ({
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

/* 3. DATA GURU & AKUN */
const AdminAkunSection: React.FC<{ onNotify: (m: string, e?: boolean) => void; isProduction?: boolean }> = ({
  onNotify,
  isProduction = false,
}) => {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [defaultPassword, setDefaultPassword] = useState('');
  const [savingDefaultPass, setSavingDefaultPass] = useState(false);
  const [generatingAccounts, setGeneratingAccounts] = useState(false);

  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [editingUser, setEditingUser] = useState<{
    _id: string | null;
    nama_lengkap: string;
    gelar: string;
    nip: string;
    nuptk: string;
    username: string;
    role: UserRole;
    is_active: boolean;
    password: string;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingUsers, setDeletingUsers] = useState<UserRecord[]>([]);
  const [deletingSaving, setDeletingSaving] = useState(false);

  const loadUsers = () => {
    apiRequest<UserRecord[]>('/api/users').then((list) => {
      setUsers(list);
      setSelectedIds((prev) => prev.filter((id) => list.some((u) => u._id === id)));
    });
  };

  useEffect(() => {
    loadUsers();
    apiRequest<SchoolSetting>('/api/settings')
      .then((s) => {
        if (s.default_password) setDefaultPassword(s.default_password);
      })
      .catch(() => {});
  }, []);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.nama_lengkap.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.nip || '').includes(q) ||
        (u.nuptk || '').includes(q) ||
        roleLabel(u.role).toLowerCase().includes(q)
    );
  }, [users, search]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedUsers = useMemo(
    () => filteredUsers.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredUsers, safePage, pageSize]
  );

  const allPageSelected = pagedUsers.length > 0 && pagedUsers.every((u) => selectedIds.includes(u._id));
  const toggleSelectAllPage = () => {
    const pageIds = pagedUsers.map((u) => u._id);
    if (allPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };
  const toggleRow = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSaveDefaultPassword = async () => {
    const clean = defaultPassword.trim();
    if (clean.length < 6) {
      onNotify('Password default minimal 6 karakter.', true);
      return;
    }
    setSavingDefaultPass(true);
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ default_password: clean }),
      });
      onNotify(`Password default akun berhasil disimpan (${clean}).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan password default.', true);
    } finally {
      setSavingDefaultPass(false);
    }
  };

  const handleGenerateFromTeachers = async () => {
    const clean = defaultPassword.trim();
    if (clean.length < 6) {
      onNotify('Password default minimal 6 karakter sebelum generate akun.', true);
      return;
    }
    setGeneratingAccounts(true);
    try {
      const res = await apiRequest<{ message: string; default_password: string }>(
        '/api/users/generate-from-teachers',
        {
          method: 'POST',
          body: JSON.stringify({ default_password: clean }),
        }
      );
      onNotify(res.message);
      loadUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal generate akun dari data guru.', true);
    } finally {
      setGeneratingAccounts(false);
    }
  };


  const handleBatchToggleActive = async () => {
    const selected = users.filter((u) => selectedIds.includes(u._id));
    if (selected.length === 0) return;
    const anyInactive = selected.some((u) => !u.is_active);
    const targetActive = anyInactive;
    try {
      await Promise.all(
        selected.map((u) =>
          apiRequest(`/api/users/${u._id}`, {
            method: 'PUT',
            body: JSON.stringify({ is_active: targetActive }),
          })
        )
      );
      onNotify(`${selected.length} akun berhasil ${targetActive ? 'diaktifkan' : 'dinonaktifkan'}.`);
      setSelectedIds([]);
      loadUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui status akun.', true);
    }
  };

  const handleBatchResetPassword = async () => {
    if (selectedIds.length === 0) return;
    try {
      const results = await Promise.all(
        selectedIds.map((id) =>
          apiRequest<{ message: string }>(`/api/users/${id}/reset-password`, { method: 'POST' })
        )
      );
      onNotify(
        selectedIds.length === 1
          ? results[0].message
          : `${selectedIds.length} akun berhasil direset ke kata sandi default.`
      );
      setSelectedIds([]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mereset kata sandi.', true);
    }
  };

  const openCreateModal = () => {
    setEditingUser({
      _id: null,
      nama_lengkap: '',
      gelar: '',
      nip: '',
      nuptk: '',
      username: '',
      role: 'guru',
      is_active: true,
      password: '',
    });
  };

  const openEditSelected = () => {
    if (selectedIds.length !== 1) return;
    const u = users.find((item) => item._id === selectedIds[0]);
    if (!u) return;
    setEditingUser({
      _id: u._id,
      nama_lengkap: u.nama_lengkap || '',
      gelar: u.gelar || '',
      nip: u.nip || '',
      nuptk: u.nuptk || '',
      username: u.username || '',
      role: u.role,
      is_active: u.is_active,
      password: '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!editingUser.nama_lengkap.trim()) {
      onNotify('Nama lengkap wajib diisi.', true);
      return;
    }
    setSavingEdit(true);
    try {
      const payload: Record<string, unknown> = {
        nama_lengkap: editingUser.nama_lengkap.trim(),
        gelar: editingUser.gelar.trim(),
        nip: editingUser.nip.trim(),
        nuptk: editingUser.nuptk.trim(),
        username: editingUser.username.trim(),
        role: editingUser.role,
        is_active: editingUser.is_active,
      };
      if (editingUser.password.trim()) {
        payload.password = editingUser.password.trim();
      }

      if (editingUser._id) {
        await apiRequest(`/api/users/${editingUser._id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify(`Data akun ${editingUser.nama_lengkap} berhasil diperbarui.`);
      } else {
        const created = await apiRequest<UserRecord>('/api/users', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify(`Akun baru "${created.username}" berhasil dibuat.`);
      }
      setEditingUser(null);
      setSelectedIds([]);
      loadUsers();
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : editingUser._id
          ? 'Gagal memperbarui akun pengguna.'
          : 'Gagal membuat akun pengguna baru.',
        true
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (deletingUsers.length === 0) return;
    setDeletingSaving(true);
    showLoading('Menghapus akun pengguna...');
    try {
      for (const u of deletingUsers) {
        await apiRequest<{ message: string }>(`/api/users/${u._id}`, { method: 'DELETE' });
      }
      reportSuccess('Akun Dihapus', `${deletingUsers.length} akun pengguna berhasil dihapus.`);
      setDeletingUsers([]);
      setSelectedIds([]);
      loadUsers();
    } catch (err) {
      reportError('Gagal Menghapus Akun', err instanceof Error ? err.message : 'Gagal menghapus akun pengguna.');
    } finally {
      hideLoading();
      setDeletingSaving(false);
    }
  };

  const selectedUsers = users.filter((u) => selectedIds.includes(u._id));
  const toggleActionLabel = selectedUsers.some((u) => !u.is_active) ? 'Aktifkan' : 'Nonaktifkan';

  return (
    <div className="space-y-6">
      {/* Pengaturan Password Default + Generate Akun dari Data Guru */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1 max-w-xl">
          <h2 className="text-base font-bold text-slate-900">Pengaturan Password Default &amp; Generate Akun Guru</h2>
          <p className="text-xs text-slate-500">
            Atur password default untuk akun guru/wali kelas baru atau sinkronkan seluruh data guru menjadi akun aktif secara otomatis.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2.5 shrink-0">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Password Default Akun</label>
            <input
              type="text"
              value={defaultPassword}
              onChange={(e) => setDefaultPassword(e.target.value)}
              placeholder={isProduction ? 'Minimal 6 karakter' : 'erapor123'}
              className="w-44 px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          <button
            type="button"
            disabled={savingDefaultPass}
            onClick={handleSaveDefaultPassword}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5 text-[#0c4a36]" />
            {savingDefaultPass ? 'Menyimpan...' : 'Simpan Password Default'}
          </button>
          <button
            type="button"
            disabled={generatingAccounts}
            onClick={handleGenerateFromTeachers}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <UserCheck className="w-4 h-4" />
            {generatingAccounts ? 'Memproses...' : 'Generate Akun dari Data Guru'}
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Top Action Toolbar (No Aksi Column) */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0c4a36] hover:bg-[#065f46] text-white rounded-lg whitespace-nowrap transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Tambah Akun
            </button>
            <button
              type="button"
              disabled={selectedIds.length !== 1}
              onClick={openEditSelected}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#059669] hover:bg-[#047857] disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-lg whitespace-nowrap transition-colors"
              title="Pilih tepat 1 data untuk mengedit"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={handleBatchResetPassword}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-600 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-lg whitespace-nowrap transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Reset Sandi
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={handleBatchToggleActive}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-600 hover:bg-slate-700 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-lg whitespace-nowrap transition-colors"
            >
              <Power className="w-3.5 h-3.5" />
              {toggleActionLabel}
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={() => setDeletingUsers(selectedUsers)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-lg whitespace-nowrap transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus
            </button>
            {selectedIds.length > 0 && (
              <span className="text-xs font-medium text-emerald-700 ml-1">
                {selectedIds.length} dipilih
              </span>
            )}
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Cari nama, username, NIP/NUPTK..."
            className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white w-full lg:w-64"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
                <th className="px-3 py-3 w-11 text-center">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleSelectAllPage}
                    aria-label="Pilih semua akun di halaman ini"
                    className="rounded border-white/60 bg-white/90 text-[#0c4a36]"
                  />
                </th>
                <th className="px-4 py-3">Nama Lengkap</th>
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3 w-28">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {pagedUsers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    Tidak ada akun pengguna yang sesuai.
                  </td>
                </tr>
              ) : (
                pagedUsers.map((u) => {
                  const checked = selectedIds.includes(u._id);
                  return (
                    <tr
                      key={u._id}
                      className={`transition-colors ${
                        checked ? 'bg-emerald-100/80' : 'odd:bg-white even:bg-slate-50/80 hover:bg-emerald-50/75'
                      }`}
                    >
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRow(u._id)}
                          aria-label={`Pilih ${u.nama_lengkap}`}
                          className="rounded border-slate-300 text-[#0c4a36]"
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">
                          {u.nama_lengkap}
                          {u.gelar ? `, ${u.gelar}` : ''}
                        </div>
                        <div className="text-xs text-slate-500">
                          {u.is_dapodik ? 'Sumber: Dapodik' : 'Akun Manual'}
                          {u.nip ? ` · NIP ${u.nip}` : u.nuptk ? ` · NUPTK ${u.nuptk}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono-tabular text-xs text-slate-700">{u.username}</td>
                      <td className="px-4 py-2.5 text-xs font-medium">
                        {u.is_active ? (
                          <span className="text-emerald-700 font-semibold">Aktif</span>
                        ) : (
                          <span className="text-rose-600 font-semibold">Nonaktif</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          totalItems={filteredUsers.length}
          currentPage={safePage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="akun"
        />
      </div>

      {/* MODAL TAMBAH / EDIT AKUN GURU */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-emerald-50/70">
              <h3 className="text-base font-bold text-slate-900">
                {editingUser._id ? 'Edit Data Akun Guru / Pengguna' : 'Tambah Akun Guru / Pengguna Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-200/70 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Nama Lengkap</label>
                  <input
                    type="text"
                    required
                    value={editingUser.nama_lengkap}
                    onChange={(e) => setEditingUser({ ...editingUser, nama_lengkap: e.target.value })}
                    placeholder="Contoh: AHMAD FAUZI"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Gelar</label>
                  <input
                    type="text"
                    value={editingUser.gelar}
                    onChange={(e) => setEditingUser({ ...editingUser, gelar: e.target.value })}
                    placeholder="S.Pd"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Username {!editingUser._id && '(Opsional)'}
                  </label>
                  <input
                    type="text"
                    required={Boolean(editingUser._id)}
                    value={editingUser.username}
                    onChange={(e) => setEditingUser({ ...editingUser, username: e.target.value })}
                    placeholder={
                      !editingUser._id
                        ? editingUser.nama_lengkap.toLowerCase().replace(/[^a-z0-9]/g, '') || 'Otomatis dari nama'
                        : ''
                    }
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Peran</label>
                  <select
                    value={editingUser.role}
                    onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value as UserRole })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="guru">{roleLabel('guru')}</option>
                    <option value="wali_kelas">{roleLabel('wali_kelas')}</option>
                    <option value="koordinator_ekskul">{roleLabel('koordinator_ekskul')}</option>
                    <option value="kurikulum">{roleLabel('kurikulum')}</option>
                    <option value="admin">{roleLabel('admin')}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">NIP</label>
                  <input
                    type="text"
                    value={editingUser.nip}
                    onChange={(e) => setEditingUser({ ...editingUser, nip: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">NUPTK</label>
                  <input
                    type="text"
                    value={editingUser.nuptk}
                    onChange={(e) => setEditingUser({ ...editingUser, nuptk: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {editingUser._id ? 'Kata Sandi Baru (Opsional)' : 'Kata Sandi (Opsional)'}
                  </label>
                  <input
                    type="password"
                    value={editingUser.password}
                    onChange={(e) => setEditingUser({ ...editingUser, password: e.target.value })}
                    placeholder={
                      editingUser._id ? 'Kosongkan jika tidak diubah' : 'Kosongkan untuk sandi default'
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="pt-5">
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingUser.is_active}
                      onChange={(e) => setEditingUser({ ...editingUser, is_active: e.target.checked })}
                      className="rounded border-slate-300 text-emerald-600"
                    />
                    Akun Aktif
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#059669] hover:bg-[#047857] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingEdit ? 'Menyimpan...' : editingUser._id ? 'Simpan Perubahan' : 'Buat Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL KONFIRMASI HAPUS AKUN */}
      {deletingUsers.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-lg bg-rose-100 text-rose-600 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {deletingUsers.length === 1
                    ? 'Hapus Akun Pengguna?'
                    : `Hapus ${deletingUsers.length} Akun Pengguna?`}
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {deletingUsers.length === 1 ? (
                    <>
                      Akun <strong>{deletingUsers[0].nama_lengkap}</strong> (
                      <span className="font-mono-tabular">{deletingUsers[0].username}</span>) beserta penugasan
                      pembelajarannya akan dihapus secara permanen.
                    </>
                  ) : (
                    <>
                      Sebanyak <strong>{deletingUsers.length} akun terpilih</strong> beserta penugasan pembelajarannya
                      akan dihapus secara permanen.
                    </>
                  )}{' '}
                  Tindakan ini tidak dapat dibatalkan.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingUsers([])}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingSaving}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300 text-white text-xs font-semibold rounded-lg"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingSaving ? 'Menghapus...' : 'Ya, Hapus Akun'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* 4. DATA LOGO & TTD KEPALA SEKOLAH */
const AdminAsetSection: React.FC<{ onNotify: (m: string, e?: boolean) => void; onSettingsUpdated?: () => void }> = ({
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

/* 5. BACKUP & RESTORE DATABASE (KHUSUS ADMIN) */
const AdminBackupSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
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
