import React from 'react';
import { AlertTriangle, Filter, RefreshCw, Save, Search, X } from 'lucide-react';
import { TablePagination } from '../TablePagination';
import type { TranskripController } from './useTranskripController';

const FROZEN_NO_W = 44;
const FROZEN_NAME_W = 216;
const FROZEN_KELAS_W = 68;
const FROZEN_NAME_LEFT = FROZEN_NO_W;
const FROZEN_KELAS_LEFT = FROZEN_NO_W + FROZEN_NAME_W;

const SLOT_HEADERS_FALLBACK = [
  { slot: 1, index: 0, tingkat: 7, semester: 'Ganjil' as const, label: 'S1', fullLabel: 'Kls 7 Ganjil', defaultTa: '' },
  { slot: 2, index: 1, tingkat: 7, semester: 'Genap' as const, label: 'S2', fullLabel: 'Kls 7 Genap', defaultTa: '' },
  { slot: 3, index: 2, tingkat: 8, semester: 'Ganjil' as const, label: 'S3', fullLabel: 'Kls 8 Ganjil', defaultTa: '' },
  { slot: 4, index: 3, tingkat: 8, semester: 'Genap' as const, label: 'S4', fullLabel: 'Kls 8 Genap', defaultTa: '' },
  { slot: 5, index: 4, tingkat: 9, semester: 'Ganjil' as const, label: 'S5', fullLabel: 'Kls 9 Ganjil', defaultTa: '' },
  { slot: 6, index: 5, tingkat: 9, semester: 'Genap' as const, label: 'S6', fullLabel: 'Kls 9 Genap', defaultTa: '' },
];

export const InputTab: React.FC<{ c: TranskripController }> = ({ c }) => {
  const {
    activeTab,
    canEditData,
    handleInputCellChange,
    handleSaveInputGrades,
    inputBaseTa,
    inputDirtyKeys,
    inputDrafts,
    inputFilteredStudents,
    inputFocusStudentId,
    inputGrid,
    inputKelasId,
    inputMismatchCount,
    inputOnlyMismatch,
    inputPageSize,
    inputPagedStudents,
    inputSafePage,
    inputSearch,
    kelas9List,
    loadInputGrid,
    loadingInputGrid,
    savingInputGrid,
    setInputBaseTa,
    setInputFocusStudentId,
    setInputKelasId,
    setInputOnlyMismatch,
    setInputPage,
    setInputPageSize,
    setInputSearch,
  } = c;

  if (activeTab !== 'input') return null;

  const slots = inputGrid?.slots?.length === 6 ? inputGrid.slots : SLOT_HEADERS_FALLBACK;
  const subjects = inputGrid?.subjects || [];

  const outOfRangeCount = Object.values(inputDrafts).reduce((acc, raw) => {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed) return acc;
    const num = Number(trimmed.replace(',', '.'));
    if (!Number.isFinite(num)) return acc;
    return num < 10 || num > 100 ? acc + 1 : acc;
  }, 0);

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    subjIdx: number,
    slotIdx: number
  ) => {
    let targetRow = rowIdx;
    let targetSubj = subjIdx;
    let targetSlot = slotIdx;

    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      targetRow = rowIdx + 1;
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      targetRow = rowIdx - 1;
    } else if (e.key === 'ArrowRight' && e.currentTarget.selectionEnd === e.currentTarget.value.length) {
      e.preventDefault();
      if (slotIdx < 5) {
        targetSlot = slotIdx + 1;
      } else if (subjIdx < subjects.length - 1) {
        targetSubj = subjIdx + 1;
        targetSlot = 0;
      }
    } else if (e.key === 'ArrowLeft' && e.currentTarget.selectionStart === 0) {
      e.preventDefault();
      if (slotIdx > 0) {
        targetSlot = slotIdx - 1;
      } else if (subjIdx > 0) {
        targetSubj = subjIdx - 1;
        targetSlot = 5;
      }
    } else {
      return;
    }

    const nextEl = document.querySelector<HTMLInputElement>(
      `input[data-grid-pos="${targetRow}-${targetSubj}-${targetSlot}"]`
    );
    if (nextEl) {
      nextEl.focus();
      nextEl.select();
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-emerald-200 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Input Nilai Transkrip (Grid 6 Semester)</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Setiap mata pelajaran memiliki 6 kolom semester (S1–S6: Kelas 7 Ganjil s.d. Kelas 9 Genap). Kolom No, Nama, dan Kelas terkunci (freeze); geser kanan untuk mengisi mata pelajaran lain.
            </p>
          </div>
          {inputDirtyKeys.size > 0 && (
            <span className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-amber-100 border border-amber-300 text-amber-900 shrink-0 self-start">
              {inputDirtyKeys.size} sel diubah
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <label className="text-xs font-semibold text-slate-700">
            Kelas 9
            <select
              value={inputKelasId}
              onChange={(e) => {
                const next = e.target.value;
                setInputKelasId(next);
                setInputFocusStudentId('');
                void loadInputGrid({ kelasId: next });
              }}
              className="mt-1 w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Kelas 9</option>
              {kelas9List.map((k) => (
                <option key={k._id} value={k._id}>
                  {k.nama_kelas}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs font-semibold text-slate-700">
            TA Acuan Kelas 9
            <input
              type="text"
              value={inputBaseTa}
              onChange={(e) => setInputBaseTa(e.target.value)}
              placeholder="2025/2026"
              className="mt-1 w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono-tabular"
            />
          </label>

          <label className="text-xs font-semibold text-slate-700">
            Cari Murid
            <div className="relative mt-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={inputSearch}
                onChange={(e) => {
                  setInputSearch(e.target.value);
                  setInputFocusStudentId('');
                  setInputPage(1);
                }}
                placeholder="Nama / NISN..."
                className="w-full pl-8 pr-7 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
              {inputSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setInputSearch('');
                    setInputFocusStudentId('');
                    setInputPage(1);
                  }}
                  aria-label="Hapus pencarian"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </label>

          <button
            type="button"
            disabled={inputMismatchCount === 0 && !inputOnlyMismatch}
            onClick={() => {
              setInputOnlyMismatch((prev) => !prev);
              setInputPage(1);
            }}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors disabled:opacity-50 ${
              inputOnlyMismatch
                ? 'bg-amber-600 text-white border-amber-700 hover:bg-amber-700'
                : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            {inputOnlyMismatch
              ? 'Tampilkan Semua'
              : `Hanya Smt Berbeda (${inputMismatchCount})`}
          </button>

          <button
            type="button"
            disabled={loadingInputGrid}
            onClick={() => void loadInputGrid()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingInputGrid ? 'animate-spin' : ''}`} />
            Muat Data
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
          {slots.map((sl) => (
            <span
              key={sl.slot}
              className={`px-2 py-0.5 rounded border ${
                sl.tingkat === 7
                  ? 'bg-sky-50 border-sky-200 text-sky-900'
                  : sl.tingkat === 8
                  ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <strong>{sl.label}</strong>: {sl.fullLabel}
              {sl.defaultTa ? ` (${sl.defaultTa})` : ''}
            </span>
          ))}
        </div>
      </div>

      <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-xs">
        {inputGrid && (
          <div className="px-5 py-2.5 border-b border-emerald-100 bg-emerald-50/50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
            <div>
              Menampilkan <strong>{inputFilteredStudents.length} murid</strong> × <strong>{subjects.length} mapel</strong> × <strong>6 semester</strong> ({subjects.length * 6} kolom nilai).
              {inputFocusStudentId && (
                <span className="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 font-semibold text-[11px]">
                  Fokus dari Rincian Rekap
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-amber-100 border border-amber-400 mr-1 align-middle" />Belum disimpan</span>
              <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-white border border-emerald-300 mr-1 align-middle" />Sudah tersimpan</span>
              <span>Kosongkan sel untuk menghapus nilai</span>
            </div>
          </div>
        )}

        {outOfRangeCount > 0 && (
          <div className="mx-4 mt-3 px-3.5 py-2 rounded-lg bg-rose-50 border border-rose-300 text-xs text-rose-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Peringatan: ditemukan <strong>{outOfRangeCount}</strong> sel nilai di bawah <strong>10</strong> atau di atas <strong>100</strong> (ditandai warna merah).
            </span>
          </div>
        )}

        <div className="mx-4 my-3 border border-slate-300 rounded-lg overflow-auto max-h-[64vh] table-scroll">
          <table className="w-max min-w-full text-xs border-separate border-spacing-0">
            <thead>
              {/* Row 1: Frozen Columns + Grouped Subject Headers */}
              <tr>
                <th
                  rowSpan={2}
                  style={{ width: FROZEN_NO_W, minWidth: FROZEN_NO_W, maxWidth: FROZEN_NO_W, left: 0 }}
                  className="sticky top-0 z-30 px-1.5 py-2 bg-[#0c4a36] text-white border-b border-r border-emerald-800 text-center font-semibold"
                >
                  No
                </th>
                <th
                  rowSpan={2}
                  style={{ width: FROZEN_NAME_W, minWidth: FROZEN_NAME_W, maxWidth: FROZEN_NAME_W, left: FROZEN_NAME_LEFT }}
                  className="sticky top-0 z-30 px-2.5 py-2 bg-[#0c4a36] text-white border-b border-r border-emerald-800 text-left font-semibold"
                >
                  Nama Murid
                </th>
                <th
                  rowSpan={2}
                  style={{ width: FROZEN_KELAS_W, minWidth: FROZEN_KELAS_W, maxWidth: FROZEN_KELAS_W, left: FROZEN_KELAS_LEFT }}
                  className="sticky top-0 z-30 px-1.5 py-2 bg-[#0c4a36] text-white border-b border-r-2 border-emerald-950 text-center font-semibold shadow-[4px_0_8px_-2px_rgba(0,0,0,0.22)]"
                >
                  Kelas
                </th>
                {subjects.map((subj) => (
                  <th
                    key={subj._id}
                    colSpan={6}
                    title={`${subj.nama_mapel} (${subj.kategori === 'mulok' ? 'Muatan Lokal' : 'Nasional'})`}
                    className={`sticky top-0 z-20 px-2 py-2 text-white border-b border-r-2 border-white/40 text-center font-semibold whitespace-nowrap ${
                      subj.kategori === 'mulok' ? 'bg-emerald-700' : 'bg-blue-900'
                    }`}
                  >
                    <div className="truncate max-w-[290px] mx-auto text-[11px]">{subj.nama_mapel}</div>
                  </th>
                ))}
              </tr>
              {/* Row 2: Semester S1..S6 Sub-headers */}
              <tr>
                {subjects.map((subj) =>
                  slots.map((sl, sIdx) => (
                    <th
                      key={`${subj._id}__${sl.slot}`}
                      title={`${subj.nama_mapel} — ${sl.fullLabel}${sl.defaultTa ? ` · TA ${sl.defaultTa}` : ''}`}
                      className={`sticky top-[34px] z-20 px-1 py-1.5 w-[50px] min-w-[50px] text-[10px] font-bold text-center border-b border-slate-300 ${
                        sIdx === 5 ? 'border-r-2 border-slate-400' : 'border-r border-slate-300'
                      } ${
                        subj.kategori === 'mulok'
                          ? sl.semester === 'Ganjil'
                            ? 'bg-emerald-100 text-emerald-950'
                            : 'bg-emerald-200/80 text-emerald-950'
                          : sl.semester === 'Ganjil'
                          ? 'bg-blue-100 text-blue-950'
                          : 'bg-blue-200/80 text-blue-950'
                      }`}
                    >
                      {sl.label}
                    </th>
                  ))
                )}
              </tr>
            </thead>
            <tbody>
              {loadingInputGrid && (
                <tr>
                  <td
                    colSpan={3 + subjects.length * 6}
                    className="px-4 py-12 text-center text-slate-500 bg-white"
                  >
                    Memuat data nilai 6 semester...
                  </td>
                </tr>
              )}
              {!loadingInputGrid &&
                inputPagedStudents.map((st, rowIdx) => {
                  const rowNumber = (inputSafePage - 1) * inputPageSize + rowIdx + 1;
                  const isFocused = inputFocusStudentId === st._id;
                  const rowBgOpaque = isFocused
                    ? 'bg-amber-100'
                    : st.isSemMismatch
                    ? 'bg-amber-50'
                    : rowIdx % 2 === 1
                    ? 'bg-slate-50'
                    : 'bg-white';

                  return (
                    <tr key={st._id} className="group">
                      <td
                        style={{ width: FROZEN_NO_W, minWidth: FROZEN_NO_W, maxWidth: FROZEN_NO_W, left: 0 }}
                        className={`sticky z-10 px-1.5 py-1.5 text-center font-mono-tabular border-b border-r border-slate-200 ${rowBgOpaque} ${
                          st.isSemMismatch ? 'border-l-4 border-l-amber-500' : ''
                        }`}
                      >
                        {rowNumber}
                      </td>
                      <td
                        style={{ width: FROZEN_NAME_W, minWidth: FROZEN_NAME_W, maxWidth: FROZEN_NAME_W, left: FROZEN_NAME_LEFT }}
                        className={`sticky z-10 px-2.5 py-1.5 border-b border-r border-slate-200 ${rowBgOpaque}`}
                      >
                        <div className="font-semibold text-slate-900 leading-tight truncate" title={st.nama}>
                          {st.nama}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-mono-tabular mt-0.5">
                          <span>{st.nisn || st.nis || '-'}</span>
                          {st.isSemMismatch && (
                            <span
                              title={`Jumlah semester terisi (${st.filledSemesterCount}) berbeda dari teman satu tingkatnya (umumnya ${inputGrid?.expectedSemesterCount || 0} semester).`}
                              className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded bg-amber-200 text-amber-950 font-sans font-semibold"
                            >
                              <AlertTriangle className="w-2.5 h-2.5" />
                              {st.filledSemesterCount}/{inputGrid?.expectedSemesterCount || 0} smt
                            </span>
                          )}
                        </div>
                      </td>
                      <td
                        style={{ width: FROZEN_KELAS_W, minWidth: FROZEN_KELAS_W, maxWidth: FROZEN_KELAS_W, left: FROZEN_KELAS_LEFT }}
                        className={`sticky z-10 px-1.5 py-1.5 text-center font-medium text-slate-700 border-b border-r-2 border-slate-300 shadow-[4px_0_8px_-2px_rgba(15,23,42,0.12)] whitespace-nowrap ${rowBgOpaque}`}
                      >
                        {st.kelasNama}
                      </td>
                      {subjects.map((subj, subjIdx) => {
                        const slotArr = inputGrid?.values[st._id]?.[subj._id] || [];
                        return slots.map((sl, slotIdx) => {
                          const key = `${st._id}__${subj._id}__${sl.slot}`;
                          const isDirty = inputDirtyKeys.has(key);
                          const savedMeta = slotArr[sl.index] || null;
                          const srcText =
                            savedMeta?.source === 'excel'
                              ? 'Upload Excel'
                              : savedMeta?.source === 'internal_mulok'
                              ? 'Mulok Internal'
                              : savedMeta?.source === 'manual'
                              ? 'Input Manual'
                              : '';
                          const title = savedMeta
                            ? `${subj.nama_mapel} · ${sl.fullLabel} (${savedMeta.tahun_ajaran}) — Sumber: ${srcText}`
                            : `${subj.nama_mapel} · ${sl.fullLabel}${sl.defaultTa ? ` (${sl.defaultTa})` : ''} — Belum diisi`;

                          const cellVal = inputDrafts[key] ?? '';
                          const parsedCell = cellVal.trim() ? Number(cellVal.replace(',', '.')) : NaN;
                          const isOutOfRange = Number.isFinite(parsedCell) && (parsedCell < 10 || parsedCell > 100);

                          return (
                            <td
                              key={key}
                              className={`p-0.5 border-b border-slate-200 text-center ${
                                slotIdx === 5 ? 'border-r-2 border-slate-300' : 'border-r border-slate-100'
                              } ${isOutOfRange ? 'bg-rose-100/80' : isDirty ? 'bg-amber-100/70' : rowBgOpaque}`}
                            >
                              <input
                                type="text"
                                inputMode="decimal"
                                data-grid-pos={`${rowIdx}-${subjIdx}-${slotIdx}`}
                                value={cellVal}
                                onChange={(e) => handleInputCellChange(st._id, subj._id, sl.slot, e.target.value)}
                                onKeyDown={(e) => handleCellKeyDown(e, rowIdx, subjIdx, slotIdx)}
                                title={
                                  isOutOfRange
                                    ? `${title} — PERINGATAN: Nilai di luar rentang 10–100!`
                                    : title
                                }
                                placeholder="-"
                                disabled={!canEditData}
                                className={`w-[44px] h-[28px] px-1 text-center text-[11px] font-mono-tabular rounded border focus:outline-none focus:ring-2 focus:z-10 relative ${
                                  isOutOfRange
                                    ? 'border-rose-500 bg-rose-50 font-bold text-rose-900 focus:ring-rose-400'
                                    : isDirty
                                    ? 'border-amber-500 bg-amber-50 font-bold text-amber-950 focus:ring-emerald-500'
                                    : savedMeta
                                    ? 'border-emerald-200 bg-white text-slate-900 font-medium focus:ring-emerald-500'
                                    : 'border-slate-200/90 bg-slate-50/70 text-slate-700 focus:ring-emerald-500'
                                }`}
                              />
                            </td>
                          );
                        });
                      })}
                    </tr>
                  );
                })}
              {!loadingInputGrid && (!inputGrid || inputFilteredStudents.length === 0) && (
                <tr>
                  <td
                    colSpan={3 + Math.max(1, subjects.length) * 6}
                    className="px-4 py-12 text-center text-slate-500 bg-white"
                  >
                    {inputGrid
                      ? 'Tidak ada murid kelas 9 yang cocok dengan filter.'
                      : 'Klik tombol "Muat Data" untuk membuka grid nilai 6 semester.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {inputGrid && inputFilteredStudents.length > 0 && (
          <>
            <TablePagination
              currentPage={inputSafePage}
              totalItems={inputFilteredStudents.length}
              pageSize={inputPageSize}
              onPageChange={setInputPage}
              onPageSizeChange={(sz) => {
                setInputPageSize(sz);
                setInputPage(1);
              }}
            />
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2">
                <span>
                  {inputDirtyKeys.size > 0
                    ? `${inputDirtyKeys.size} sel siap disimpan.`
                    : 'Belum ada perubahan pada grid.'}
                </span>
                {outOfRangeCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {outOfRangeCount} nilai di luar 10–100
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={savingInputGrid || inputDirtyKeys.size === 0 || !canEditData}
                onClick={handleSaveInputGrades}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828] disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {savingInputGrid ? 'Menyimpan...' : 'Simpan Semua Nilai'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
