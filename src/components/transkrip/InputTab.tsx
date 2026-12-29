import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  GitMerge,
  Layers,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  apiRequest,
  downloadAuthenticatedPdf,
  downloadAuthenticatedZip,
  downloadWithAuth,
  uploadWithAuth,
} from '../../api';
import {
  AuthUser,
  SemesterType,
  TranskripInspectResponse,
  TranskripMetaResponse,
  TranskripRecapResponse,
  TranskripRecapStudent,
  TranskripSemesterBatch,
  TranskripSubjectRecord,
  TranskripUploadMode,
} from '../../types';
import { askConfirm, hideLoading, reportError, reportSuccess, showLoading } from '../../utils/notify';
import { TablePagination } from '../TablePagination';

import type { TranskripController } from './useTranskripController';

export const InputTab: React.FC<{ c: TranskripController }> = ({ c }) => {
  const {
    activeTab,
    canEditData,
    currentPage,
    handleInputCellChange,
    handleSaveInputGrades,
    inputDirtyKeys,
    inputDrafts,
    inputFilteredStudents,
    inputGrid,
    inputKelasId,
    inputPageSize,
    inputPagedStudents,
    inputSafePage,
    inputSearch,
    inputSemester,
    inputTa,
    inputTingkat,
    kelas9List,
    loadInputGrid,
    loadingInputGrid,
    pageSize,
    savingInputGrid,
    setInputKelasId,
    setInputPage,
    setInputPageSize,
    setInputSearch,
    setInputSemester,
    setInputTa,
    setInputTingkat,
    subjects,
  } = c;

  return (
    <>
      {activeTab === 'input' && (
        <div className="space-y-4">
          <div className="bg-white border border-emerald-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Form Input Nilai Transkrip Manual</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pilih tahun ajaran, semester, dan tingkat kelas lalu isi atau koreksi nilai langsung (skala 0–100). Kosongkan sel untuk menghapus nilai.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {inputDirtyKeys.size > 0 && (
                  <span className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-amber-100 border border-amber-300 text-amber-900">
                    {inputDirtyKeys.size} perubahan belum disimpan
                  </span>
                )}
                <button
                  type="button"
                  disabled={savingInputGrid || inputDirtyKeys.size === 0 || !canEditData}
                  onClick={handleSaveInputGrades}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828] disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingInputGrid ? 'Menyimpan...' : 'Simpan Semua Nilai'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              <label className="text-xs font-semibold text-slate-700">
                Kelas 9
                <select
                  value={inputKelasId}
                  onChange={(e) => setInputKelasId(e.target.value)}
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
                Tahun Ajaran
                <input
                  type="text"
                  value={inputTa}
                  onChange={(e) => setInputTa(e.target.value)}
                  placeholder="2025/2026"
                  className="mt-1 w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </label>

              <label className="text-xs font-semibold text-slate-700">
                Semester
                <select
                  value={inputSemester}
                  onChange={(e) => setInputSemester(e.target.value === 'Genap' ? 'Genap' : 'Ganjil')}
                  className="mt-1 w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </label>

              <label className="text-xs font-semibold text-slate-700">
                Tingkat Saat Nilai Diambil
                <select
                  value={inputTingkat}
                  onChange={(e) => setInputTingkat(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value={7}>Kelas 7</option>
                  <option value={8}>Kelas 8</option>
                  <option value={9}>Kelas 9</option>
                </select>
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
                      setInputPage(1);
                    }}
                    placeholder="Nama / NISN..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </label>

              <button
                type="button"
                disabled={loadingInputGrid}
                onClick={() => loadInputGrid()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingInputGrid ? 'animate-spin' : ''}`} />
                Muat Data
              </button>
            </div>
          </div>

          <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-xs">
            {inputGrid && (
              <div className="px-5 py-3 border-b border-emerald-100 bg-emerald-50/50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                <div>
                  Menampilkan form nilai untuk <strong>TA {inputGrid.tahun_ajaran} {inputGrid.semester}</strong> · Tingkat <strong>Kelas {inputGrid.tingkat}</strong> ({inputGrid.students.length} murid, {inputGrid.subjects.length} mapel)
                </div>
                <div className="text-[11px] text-slate-500">
                  Sel berwarna kuning menandakan perubahan yang belum disimpan.
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-[#0c4a36] text-white">
                  <tr>
                    <th className="px-2 py-2 border border-emerald-800 text-center w-10 sticky left-0 bg-[#0c4a36] z-10">No</th>
                    <th className="px-2.5 py-2 border border-emerald-800 text-left min-w-[190px] sticky left-10 bg-[#0c4a36] z-10">Nama Murid</th>
                    <th className="px-2 py-2 border border-emerald-800 text-center w-14">Kls</th>
                    {(inputGrid?.subjects || []).map((subj) => (
                      <th
                        key={subj._id}
                        className={`px-1.5 py-2 border border-emerald-800 text-center align-bottom min-w-[68px] ${
                          subj.kategori === 'mulok' ? 'bg-emerald-700' : 'bg-blue-900'
                        }`}
                        title={subj.nama_mapel}
                      >
                        <div className="[writing-mode:vertical-rl] rotate-180 mx-auto max-h-32 text-[10px] leading-tight font-semibold whitespace-nowrap overflow-hidden text-ellipsis">
                          {subj.nama_mapel}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {loadingInputGrid && (
                    <tr>
                      <td
                        colSpan={3 + (inputGrid?.subjects.length || 1)}
                        className="px-4 py-10 text-center text-slate-500"
                      >
                        Memuat data nilai murid...
                      </td>
                    </tr>
                  )}
                  {!loadingInputGrid && inputPagedStudents.map((st, idx) => {
                    const rowNumber = (inputSafePage - 1) * inputPageSize + idx + 1;
                    return (
                      <tr key={st._id} className="hover:bg-emerald-50/30">
                        <td className="px-2 py-1.5 text-center font-mono-tabular border-r border-slate-200 bg-white sticky left-0 z-10">
                          {rowNumber}
                        </td>
                        <td className="px-2.5 py-1.5 border-r border-slate-200 bg-white sticky left-10 z-10">
                          <div className="font-semibold text-slate-900 leading-tight">{st.nama}</div>
                          <div className="text-[10px] text-slate-500 font-mono-tabular">{st.nisn || st.nis || '-'}</div>
                        </td>
                        <td className="px-2 py-1.5 text-center border-r border-slate-200 whitespace-nowrap">
                          {st.kelasNama}
                        </td>
                        {(inputGrid?.subjects || []).map((subj) => {
                          const key = `${st._id}__${subj._id}`;
                          const isDirty = inputDirtyKeys.has(key);
                          const savedMeta = inputGrid?.values[st._id]?.[subj._id];
                          const srcLabel =
                            savedMeta?.source === 'excel'
                              ? 'Sumber: Upload Excel'
                              : savedMeta?.source === 'internal_mulok'
                              ? 'Sumber: Mulok Internal'
                              : savedMeta?.source === 'manual'
                              ? 'Sumber: Input Manual'
                              : 'Belum diisi';
                          return (
                            <td
                              key={subj._id}
                              className={`p-1 border-r border-slate-100 text-center ${
                                isDirty ? 'bg-amber-50' : ''
                              }`}
                            >
                              <input
                                type="text"
                                inputMode="decimal"
                                value={inputDrafts[key] ?? ''}
                                onChange={(e) => handleInputCellChange(st._id, subj._id, e.target.value)}
                                title={srcLabel}
                                placeholder="-"
                                disabled={!canEditData}
                                className={`w-14 px-1.5 py-1 text-center text-xs font-mono-tabular rounded border focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                                  isDirty
                                    ? 'border-amber-400 bg-amber-50 font-semibold text-amber-950'
                                    : savedMeta
                                    ? 'border-emerald-200 bg-white text-slate-900'
                                    : 'border-slate-200 bg-slate-50/70 text-slate-700'
                                }`}
                              />
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                  {!loadingInputGrid && (!inputGrid || inputFilteredStudents.length === 0) && (
                    <tr>
                      <td
                        colSpan={3 + (inputGrid?.subjects.length || 1)}
                        className="px-4 py-10 text-center text-slate-500"
                      >
                        {inputGrid
                          ? 'Tidak ada murid kelas 9 yang cocok dengan filter.'
                          : 'Klik tombol "Muat Data" untuk membuka form input nilai.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {inputGrid && inputFilteredStudents.length > 0 && (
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
            )}
          </div>
        </div>
      )}
    </>
  );
};
