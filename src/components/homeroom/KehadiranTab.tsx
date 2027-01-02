import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Save,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest, downloadAuthenticatedPdf, downloadWithAuth, postDownloadWithAuth, uploadWithAuth } from '../../api';
import {
  AttendanceRecord,
  AuthUser,
  ClassRecord,
  EkskulMaster,
  ExtracurricularRecord,
  GradeFormat,
  GradeRecord,
  HomeroomNoteRecord,
  PeriodRecord,
  SchoolSetting,
  StudentRecord,
  SubjectRecord,
} from '../../types';
import { TablePagination } from '../TablePagination';
import { filterActiveSubMapelForTingkatClient, roundUpScoreClient } from '../../utils/terbilang';
import type { HomeroomController } from './useHomeroomController';

export const KehadiranTab: React.FC<{ c: HomeroomController }> = ({ c }) => {
  const {
    attExcelInputRef,
    attForm,
    currentPage,
    handleDownloadAttendanceTemplate,
    handleImportAttendanceExcel,
    importingExcel,
    pageSize,
    pagedStudents,
    safePage,
    saveAttendance,
    saving,
    setAttForm,
    setCurrentPage,
    setPageSize,
    students,
    totalItems,
  } = c;

  return (
        <div className="bg-white border border-emerald-200/80 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Input Ketidakhadiran Murid</h3>
              <p className="text-xs text-slate-500 mt-0.5">Masukkan jumlah hari Sakit, Izin, dan Tanpa Keterangan secara langsung atau via Excel (1 sheet + Petunjuk Pengisian).</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadAttendanceTemplate}
                disabled={students.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#059669] hover:bg-[#047857] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Template Excel
              </button>
              <button
                type="button"
                onClick={() => attExcelInputRef.current?.click()}
                disabled={importingExcel || students.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#d97706] hover:bg-amber-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                {importingExcel ? 'Mengimpor...' : 'Import Excel'}
              </button>
              <input
                ref={attExcelInputRef}
                type="file"
                accept=".xlsx,.csv"
                className="hidden"
                onChange={handleImportAttendanceExcel}
              />
            </div>
          </div>
          <div className="data-table-shell table-scroll">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold">
                  <th className="px-4 py-3 w-12 text-center">No</th>
                  <th className="px-4 py-3 text-center">Nama Murid</th>
                  <th className="px-4 py-3 w-36 text-center">Sakit (hari)</th>
                  <th className="px-4 py-3 w-36 text-center">Izin (hari)</th>
                  <th className="px-4 py-3 w-44 text-center">Tanpa Keterangan (hari)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {pagedStudents.map((st, idx) => {
                  const rowNum = (safePage - 1) * pageSize + idx + 1;
                  const row = attForm[st._id] || { sakit: 0, izin: 0, tanpa_keterangan: 0 };
                  return (
                    <tr key={st._id} className="odd:bg-white even:bg-emerald-50/35 hover:bg-emerald-50/75 transition-colors">
                      <td className="px-4 py-2.5 text-center font-mono-tabular text-slate-500">{rowNum}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{st.nama}</td>
                      {(['sakit', 'izin', 'tanpa_keterangan'] as const).map((field) => (
                        <td key={field} className="px-4 py-2 text-center">
                          <input
                            type="number"
                            min={0}
                            value={row[field]}
                            onChange={(e) =>
                              setAttForm((prev) => ({
                                ...prev,
                                [st._id]: { ...row, [field]: Math.max(0, Number(e.target.value || 0)) },
                              }))
                            }
                            className="w-24 px-2.5 py-1.5 text-center text-sm font-mono-tabular border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TablePagination
            totalItems={students.length}
            currentPage={safePage}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            itemLabel="murid"
          />
          <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-600">
              Total <strong className="font-mono-tabular">{students.length}</strong> murid pada rombel ini.
            </span>
            <button
              type="button"
              onClick={saveAttendance}
              disabled={saving || students.length === 0}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan Kehadiran'}
            </button>
          </div>
        </div>
  );
};
