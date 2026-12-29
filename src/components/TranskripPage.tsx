import React from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { type TranskripPageProps } from './transkrip/helpers';
import { useTranskripController } from './transkrip/useTranskripController';
import { CetakTab } from './transkrip/CetakTab';
import { RekapTab } from './transkrip/RekapTab';
import { InputTab } from './transkrip/InputTab';
import { UploadTab } from './transkrip/UploadTab';
import { IjazahTab } from './transkrip/IjazahTab';
import { MappingTab } from './transkrip/MappingTab';
import { TranskripModals } from './transkrip/TranskripModals';

export type { TranskripTabId } from './transkrip/helpers';

export const TranskripPage: React.FC<TranskripPageProps> = (props) => {
  const c = useTranskripController(props);
  const {
    activeTab,
    isCetakView,
    kelas9List,
    loadBatches,
    loadMeta,
    loadRecap,
    loadingRecap,
    meta,
    recap,
    searchTerm,
    selectedKelasId,
    setSearchTerm,
    setSelectedKelasId,
  } = c;

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-emerald-200 rounded-xl p-5 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#0c4a36]">Transkrip Nilai Kelas 9</h2>
            <p className="text-xs text-slate-600 mt-1">
              Menu aktif setiap periode <strong>ASAS</strong> dan khusus untuk peran <strong>Admin</strong> serta <strong>Kurikulum</strong>. Nilai transkrip dihitung otomatis dari rata-rata seluruh semester yang telah diunggah.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900">
              Murid Kelas 9: <strong className="font-mono-tabular">{meta?.counts.totalKelas9Students ?? 0}</strong>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
              Mapel Transkrip: <strong className="font-mono-tabular">{meta?.counts.subjectCount ?? 0}</strong>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-sky-900">
              Semester Tersimpan: <strong className="font-mono-tabular">{recap?.semesters.length ?? 0}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Kelas 9 Bar (shared for Cetak, Cetak Detail, Rekap, Ijazah) */}
      {(isCetakView || activeTab === 'rekap' || activeTab === 'ijazah') && (
        <div className="bg-white border border-emerald-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-semibold text-slate-700">
              Kelas 9:
              <select
                value={selectedKelasId}
                onChange={(e) => setSelectedKelasId(e.target.value)}
                className="ml-2 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="ALL">Semua Kelas 9</option>
                {kelas9List.map((k) => (
                  <option key={k._id} value={k._id}>
                    {k.nama_kelas}
                  </option>
                ))}
              </select>
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari nama, NISN, no. ijazah..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white w-56 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              loadMeta();
              loadRecap(selectedKelasId);
              loadBatches();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-200 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100 self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingRecap ? 'animate-spin' : ''}`} />
            Muat Ulang
          </button>
        </div>
      )}
      <CetakTab c={c} />
      <RekapTab c={c} />
      <InputTab c={c} />
      <UploadTab c={c} />
      <IjazahTab c={c} />
      <MappingTab c={c} />
      <TranskripModals c={c} />
    </div>
  );
};
