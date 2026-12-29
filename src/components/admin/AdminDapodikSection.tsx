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

export const AdminDapodikSection: React.FC<{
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

