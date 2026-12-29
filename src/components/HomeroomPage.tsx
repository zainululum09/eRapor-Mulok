import React from 'react';
import { RefreshCw } from 'lucide-react';
import type { HomeroomPageProps } from './homeroom/types';
import { useHomeroomController } from './homeroom/useHomeroomController';
import { RecapTab } from './homeroom/RecapTab';
import { KehadiranTab } from './homeroom/KehadiranTab';
import { EkskulTab } from './homeroom/EkskulTab';
import { CatatanTab } from './homeroom/CatatanTab';

export const HomeroomPage: React.FC<HomeroomPageProps> = (props) => {
  const { mode } = props;
  const c = useHomeroomController(props);
  const {
    activePeriod,
    allowedClasses,
    loading,
    selectedClassId,
    setSelectedClassId,
  } = c;

  if (allowedClasses.length === 0) {
    return (
      <div className="bg-white border border-emerald-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Akun Anda belum ditugaskan sebagai Wali Kelas pada rombel manapun. Hubungi Kurikulum untuk menetapkan Wali Kelas.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Toolbar: Periode Aktif (Read-only) + Kelas Perwalian */}
      <div className="bg-white border border-emerald-200/80 rounded-xl p-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-2xl">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Periode Rapor (Aktif)</label>
            <div className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-800 font-medium">
              {activePeriod
                ? `${activePeriod.tahun_ajaran} · ${activePeriod.semester} (${activePeriod.type})`
                : 'Memuat periode aktif...'}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Kelas Perwalian</label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              {allowedClasses.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.nama_kelas}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-emerald-200/80 rounded-xl p-8 text-center text-sm text-slate-500">
          Memuat data kelas...
        </div>
      ) : mode === 'recap' ? (
        <RecapTab c={c} />
      ) : mode === 'kehadiran' ? (
        <KehadiranTab c={c} />
      ) : mode === 'ekskul' ? (
        <EkskulTab c={c} />
      ) : (
        <CatatanTab c={c} />
      )}
    </div>
  );
};
