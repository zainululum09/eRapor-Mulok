import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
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
import { fmtId } from './helpers';
import type { TranskripController } from './useTranskripController';

export const RekapTab: React.FC<{ c: TranskripController }> = ({ c }) => {
  const {
    activeTab,
    detailStudent,
    exportingRecapExcel,
    filteredStudents,
    handleExportRecapExcel,
    handlePreview,
    openInputForStudent,
    recap,
    recapViewMode,
    setDetailStudentId,
    setRecapViewMode,
  } = c;

  const [showOnlyMismatch, setShowOnlyMismatch] = useState(false);

  const getGradeLevelKey = (kelasNama: string): string => {
    const raw = (kelasNama || '').trim().toUpperCase();
    const numMatch = raw.match(/(?:KELAS\s*)?(\d+)/);
    if (numMatch) return numMatch[1];
    if (/\bIX\b|^IX/.test(raw)) return '9';
    if (/\bVIII\b|^VIII/.test(raw)) return '8';
    if (/\bVII\b|^VII/.test(raw)) return '7';
    return raw || 'DEFAULT';
  };

  // Hitung jumlah semester terbanyak/umum (modus) per tingkat untuk menandai murid yang jumlah semesternya berbeda
  const { expectedSemesterByLevel, mismatchedStudentIds } = useMemo(() => {
    const allStudents = recap?.students || [];
    const countsByLevel = new Map<string, Map<number, number>>();
    for (const st of allStudents) {
      const levelKey = getGradeLevelKey(st.kelasNama);
      const count = Number(st.filledSemesterCount || 0);
      if (!countsByLevel.has(levelKey)) countsByLevel.set(levelKey, new Map());
      const freq = countsByLevel.get(levelKey)!;
      freq.set(count, (freq.get(count) || 0) + 1);
    }

    const expected = new Map<string, number>();
    for (const [levelKey, freq] of countsByLevel.entries()) {
      let bestCount = 0;
      let bestFreq = -1;
      for (const [semCount, f] of freq.entries()) {
        // Jika frekuensi seri, pilih jumlah semester yang lebih tinggi sebagai acuan
        if (f > bestFreq || (f === bestFreq && semCount > bestCount)) {
          bestFreq = f;
          bestCount = semCount;
        }
      }
      expected.set(levelKey, bestCount);
    }

    const mismatched = new Set<string>();
    for (const st of allStudents) {
      const levelKey = getGradeLevelKey(st.kelasNama);
      const target = expected.get(levelKey);
      if (target !== undefined && target > 0 && Number(st.filledSemesterCount || 0) !== target) {
        mismatched.add(st._id);
      }
    }

    return { expectedSemesterByLevel: expected, mismatchedStudentIds: mismatched };
  }, [recap?.students]);

  const visibleMismatchCount = useMemo(
    () => filteredStudents.filter((st) => mismatchedStudentIds.has(st._id)).length,
    [filteredStudents, mismatchedStudentIds]
  );

  useEffect(() => {
    if (visibleMismatchCount === 0 && showOnlyMismatch) {
      setShowOnlyMismatch(false);
    }
  }, [visibleMismatchCount, showOnlyMismatch]);

  const displayedStudents = useMemo(
    () => (showOnlyMismatch ? filteredStudents.filter((st) => mismatchedStudentIds.has(st._id)) : filteredStudents),
    [filteredStudents, mismatchedStudentIds, showOnlyMismatch]
  );

  return (
    <>
      {activeTab === 'rekap' && (
        <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Rekap Nilai Semester &amp; Rata-rata Transkrip</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Menampilkan rata-rata tiap mata pelajaran lintas seluruh semester yang sudah diunggah ({recap?.semesters.length || 0} semester).
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setRecapViewMode('matrix')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                  recapViewMode === 'matrix'
                    ? 'bg-[#0c4a36] text-white border-[#0c4a36]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Tabel Rata-rata Semua Murid
              </button>
              <button
                type="button"
                onClick={() => setRecapViewMode('detail')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                  recapViewMode === 'detail'
                    ? 'bg-[#0c4a36] text-white border-[#0c4a36]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Rincian Per Semester Murid
              </button>
              {recapViewMode === 'matrix' ? (
                <button
                  type="button"
                  disabled={exportingRecapExcel || !recap || recap.students.length === 0}
                  onClick={() => handleExportRecapExcel('matrix')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Excel Rata-rata
                </button>
              ) : (
                <button
                  type="button"
                  disabled={exportingRecapExcel || !recap || recap.students.length === 0}
                  onClick={() => handleExportRecapExcel('detail')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Excel Semua Murid
                </button>
              )}
            </div>
          </div>

          {recapViewMode === 'matrix' ? (
            <>
              {visibleMismatchCount > 0 && (
                <div className="px-5 py-2.5 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      Ditemukan <strong>{visibleMismatchCount} murid</strong> dengan jumlah semester terisi yang berbeda
                      dari teman 1 tingkatnya (baris ditandai warna kuning).
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowOnlyMismatch((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                      showOnlyMismatch
                        ? 'bg-amber-700 text-white border-amber-800 hover:bg-amber-800'
                        : 'bg-white text-amber-900 border-amber-400 hover:bg-amber-100'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {showOnlyMismatch ? 'Tampilkan Semua' : 'Tampilkan'}
                  </button>
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-[#0c4a36] text-white">
                    <tr>
                      <th className="px-2 py-2 border border-emerald-800 text-center w-10">No</th>
                      <th className="px-2.5 py-2 border border-emerald-800 text-left min-w-[230px]">Nama Murid</th>
                      <th className="px-2 py-2 border border-emerald-800 text-center">Kls</th>
                      <th className="px-2 py-2 border border-emerald-800 text-center">Sem</th>
                      {(recap?.subjects || []).map((subj) => (
                        <th
                          key={subj._id}
                          className={`px-1.5 py-2 border border-emerald-800 text-center align-bottom ${
                            subj.kategori === 'mulok' ? 'bg-emerald-700' : 'bg-blue-900'
                          }`}
                          title={subj.nama_mapel}
                        >
                          <div className="[writing-mode:vertical-rl] rotate-180 mx-auto max-h-36 text-[10px] leading-tight font-semibold whitespace-nowrap overflow-hidden text-ellipsis">
                            {subj.nama_mapel}
                          </div>
                        </th>
                      ))}
                      <th className="px-2.5 py-2 border border-emerald-800 bg-amber-700 text-center">Rata-rata</th>
                      <th className="px-2.5 py-2 border border-emerald-800 bg-[#083828] text-center whitespace-nowrap">
                        Rincian
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {displayedStudents.map((st, idx) => {
                      const isSemMismatch = mismatchedStudentIds.has(st._id);
                      const expectedSem = expectedSemesterByLevel.get(getGradeLevelKey(st.kelasNama)) ?? 0;
                      const mismatchTitle = `Jumlah semester terisi (${st.filledSemesterCount}) berbeda dengan teman 1 tingkat (umumnya ${expectedSem} semester).`;
                      return (
                        <tr
                          key={st._id}
                          className={
                            isSemMismatch
                              ? 'bg-amber-50/75 hover:bg-amber-100/70'
                              : 'hover:bg-emerald-50/40'
                          }
                        >
                          <td
                            className={`px-2 py-2 text-center font-mono-tabular border-r border-slate-200 ${
                              isSemMismatch ? 'border-l-4 border-l-amber-500' : ''
                            }`}
                          >
                            {idx + 1}
                          </td>
                          <td className="px-2.5 py-2 font-semibold text-slate-900 border-r border-slate-200">
                            <div className="flex flex-col items-start gap-1">
                              <button
                                type="button"
                                className="text-left hover:text-[#0c4a36] hover:underline"
                                onClick={() => {
                                  setDetailStudentId(st._id);
                                  setRecapViewMode('detail');
                                }}
                              >
                                {st.nama}
                              </button>
                              {isSemMismatch && (
                                <span
                                  title={mismatchTitle}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-200/80 text-amber-950 text-[10px] font-semibold"
                                >
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                  Smt berbeda ({st.filledSemesterCount}/{expectedSem})
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-center border-r border-slate-200">{st.kelasNama}</td>
                          <td
                            title={isSemMismatch ? mismatchTitle : undefined}
                            className={`px-2 py-2 text-center font-mono-tabular border-r border-slate-200 ${
                              isSemMismatch ? 'font-bold text-amber-900 bg-amber-200/50' : ''
                            }`}
                          >
                            {st.filledSemesterCount}
                          </td>
                          {(recap?.subjects || []).map((subj) => (
                            <td
                              key={subj._id}
                              className="px-1.5 py-2 text-center font-mono-tabular border-r border-slate-100"
                            >
                              {fmtId(st.subjectAverages[subj._id])}
                            </td>
                          ))}
                          <td className="px-2.5 py-2 text-center font-bold font-mono-tabular bg-amber-50 text-amber-900 border-r border-slate-200">
                            {fmtId(st.overallAverage)}
                          </td>
                          <td className="px-2 py-2 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                if (isSemMismatch) {
                                  openInputForStudent(st._id, st.nama, st.kelas_id);
                                } else {
                                  setDetailStudentId(st._id);
                                  setRecapViewMode('detail');
                                }
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-[11px] font-semibold transition-colors ${
                                isSemMismatch
                                  ? 'bg-amber-100 hover:bg-amber-600 text-amber-900 hover:text-white border-amber-400'
                                  : 'bg-emerald-50 hover:bg-[#0c4a36] text-[#0c4a36] hover:text-white border-emerald-300'
                              }`}
                              title={
                                isSemMismatch
                                  ? `Jumlah semester berbeda (${st.filledSemesterCount}/${expectedSem}) — klik untuk melengkapi nilai di halaman Input Nilai Manual`
                                  : `Lihat rincian nilai per semester ${st.nama}`
                              }
                            >
                              {isSemMismatch ? (
                                <ClipboardCheck className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                              Rincian
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {displayedStudents.length === 0 && (
                      <tr>
                        <td
                          colSpan={6 + (recap?.subjects.length || 0)}
                          className="px-4 py-8 text-center text-slate-500"
                        >
                          Belum ada data murid kelas 9 untuk ditampilkan.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-semibold text-slate-700">
                  Pilih Murid:
                  <select
                    value={detailStudent?._id || ''}
                    onChange={(e) => setDetailStudentId(e.target.value)}
                    className="ml-2 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {(recap?.students || []).map((st) => (
                      <option key={st._id} value={st._id}>
                        {st.nama} ({st.kelasNama} · {st.nisn || st.nis || '-'})
                      </option>
                    ))}
                  </select>
                </label>
                {detailStudent && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={exportingRecapExcel}
                      onClick={() => handleExportRecapExcel('detail', detailStudent._id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export Excel Murid Ini
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePreview(detailStudent._id, `Transkrip — ${detailStudent.nama}`, 'summary')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Pratinjau Ringkas
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePreview(detailStudent._id, `Transkrip Detail — ${detailStudent.nama}`, 'detail')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828]"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      Pratinjau Detail Semester
                    </button>
                  </div>
                )}
              </div>

              {detailStudent && (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs border-collapse">
                    <thead className="bg-[#0c4a36] text-white">
                      <tr>
                        <th className="px-2.5 py-2 border border-emerald-800 text-center w-10">No</th>
                        <th className="px-3 py-2 border border-emerald-800 text-left min-w-[240px]">Mata Pelajaran</th>
                        {(recap?.semesters || []).map((sem) => (
                          <th key={sem.key} className="px-2.5 py-2 border border-emerald-800 text-center whitespace-nowrap">
                            <div>Kls {sem.tingkat} · {sem.semester}</div>
                            <div className="text-[10px] text-amber-200 font-normal">{sem.tahun_ajaran}</div>
                          </th>
                        ))}
                        <th className="px-3 py-2 border border-emerald-800 bg-amber-700 text-center whitespace-nowrap">
                          Rata-rata Akhir
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {(recap?.subjects || []).map((subj, idx) => (
                        <tr key={subj._id} className="hover:bg-emerald-50/40">
                          <td className="px-2.5 py-2 text-center font-mono-tabular border-r border-slate-200">
                            {idx + 1}.
                          </td>
                          <td className="px-3 py-2 border-r border-slate-200">
                            <span className="font-medium text-slate-900">{subj.nama_mapel}</span>
                          </td>
                          {(recap?.semesters || []).map((sem) => (
                            <td key={sem.key} className="px-2.5 py-2 text-center font-mono-tabular border-r border-slate-100">
                              {fmtId(detailStudent.semesterValues[sem.key]?.[subj._id] ?? null)}
                            </td>
                          ))}
                          <td className="px-3 py-2 text-center font-bold font-mono-tabular bg-amber-50 text-amber-900">
                            {fmtId(detailStudent.subjectAverages[subj._id])}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-slate-100 font-bold">
                        <td
                          colSpan={2 + (recap?.semesters.length || 0)}
                          className="px-3 py-2.5 text-right text-slate-900"
                        >
                          Rata-rata Keseluruhan
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono-tabular text-[#0c4a36] bg-amber-100">
                          {fmtId(detailStudent.overallAverage)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
};
