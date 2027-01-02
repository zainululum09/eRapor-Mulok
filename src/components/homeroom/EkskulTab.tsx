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
import { makeEmptySlots } from './types';
import type { HomeroomController } from './useHomeroomController';

export const EkskulTab: React.FC<{ c: HomeroomController }> = ({ c }) => {
  const {
    canEditEkskul,
    currentPage,
    ekskulExcelInputRef,
    ekskulMaster,
    ekskulSlots,
    handleDownloadEkskulTemplate,
    handleImportEkskulExcel,
    importingExcel,
    pageSize,
    pagedStudents,
    safePage,
    saveEkskulsBulk,
    saving,
    setCurrentPage,
    setPageSize,
    students,
    totalItems,
    updateStudentEkskulSlot,
  } = c;

  return (
        /* INPUT NILAI EKSKUL INLINE TABLE (MAKS. 3 EKSKUL PER MURID + TEMPLATE DROPDOWN EXCEL) */
        <div className="space-y-4">
          {!canEditEkskul && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-900">
              <strong>Mode Penilai Pembina / Koordinator Ekskul Aktif:</strong> Penginputan nilai ekstrakurikuler saat ini diatur untuk Pembina / Koordinator Ekskul. Data pada tabel di bawah bersifat hanya-baca bagi Wali Kelas.
            </div>
          )}

          <div className="bg-white border border-emerald-200/80 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Input Nilai Ekstrakurikuler Murid (Maks. 3 Ekskul)</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pilih maksimal 3 kegiatan ekstrakurikuler dan nilai predikat (A–D) langsung pada tabel, atau unduh Template Excel yang memuat dropdown daftar ekskul &amp; nilai.
                </p>
              </div>
              {canEditEkskul && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleDownloadEkskulTemplate}
                    disabled={students.length === 0}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#059669] hover:bg-[#047857] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Template Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => ekskulExcelInputRef.current?.click()}
                    disabled={importingExcel || students.length === 0}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#d97706] hover:bg-amber-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {importingExcel ? 'Mengimpor...' : 'Import Excel'}
                  </button>
                  <input
                    ref={ekskulExcelInputRef}
                    type="file"
                    accept=".xlsx,.csv"
                    className="hidden"
                    onChange={handleImportEkskulExcel}
                  />
                </div>
              )}
            </div>

            <div className="data-table-shell table-scroll">
              <table className="w-full text-xs sm:text-sm">
                <thead>
                  <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold">
                    <th className="px-3 py-3 w-12 text-center">No</th>
                    <th className="px-4 py-3 min-w-[180px] text-center">Nama Murid</th>
                    <th className="px-2.5 py-3 min-w-[155px] text-center">Ekskul 1</th>
                    <th className="px-2 py-3 w-20 text-center">Nilai</th>
                    <th className="px-2.5 py-3 min-w-[155px] text-center">Ekskul 2</th>
                    <th className="px-2 py-3 w-20 text-center">Nilai</th>
                    <th className="px-2.5 py-3 min-w-[155px] text-center">Ekskul 3</th>
                    <th className="px-2 py-3 w-20 text-center">Nilai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80">
                  {pagedStudents.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                        Belum ada murid pada rombel ini.
                      </td>
                    </tr>
                  ) : (
                    pagedStudents.map((st, idx) => {
                      const rowNum = (safePage - 1) * pageSize + idx + 1;
                      const slots = ekskulSlots[st._id] || makeEmptySlots();

                      return (
                        <tr key={st._id} className="odd:bg-white even:bg-emerald-50/35 hover:bg-emerald-50/75 transition-colors">
                          <td className="px-3 py-2.5 text-center font-mono-tabular text-slate-500">{rowNum}</td>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-slate-900">{st.nama}</div>
                            <div className="text-[11px] text-slate-500 font-mono-tabular">NISN {st.nisn || '-'}</div>
                          </td>
                          {[0, 1, 2].map((slotIdx) => {
                            const slot = slots[slotIdx] || { nama_ekskul: '', nilai: 'B' as const };
                            const otherSelected = new Set(
                              slots
                                .filter((_, i) => i !== slotIdx)
                                .map((s) => s.nama_ekskul.trim().toLowerCase())
                                .filter(Boolean)
                            );

                            return (
                              <React.Fragment key={slotIdx}>
                                <td className="px-2 py-2">
                                  <select
                                    disabled={!canEditEkskul}
                                    value={slot.nama_ekskul}
                                    onChange={(e) =>
                                      updateStudentEkskulSlot(st._id, slotIdx, {
                                        nama_ekskul: e.target.value,
                                      })
                                    }
                                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                                  >
                                    <option value="">-- Tidak Ada --</option>
                                    {ekskulMaster.map((ex) => {
                                      const dup = otherSelected.has(ex.nama_ekskul.trim().toLowerCase());
                                      return (
                                        <option key={ex._id} value={ex.nama_ekskul} disabled={dup}>
                                          {ex.nama_ekskul}
                                        </option>
                                      );
                                    })}
                                    {slot.nama_ekskul &&
                                      !ekskulMaster.some((ex) => ex.nama_ekskul === slot.nama_ekskul) && (
                                        <option value={slot.nama_ekskul}>{slot.nama_ekskul}</option>
                                      )}
                                  </select>
                                </td>
                                <td className="px-1.5 py-2 text-center">
                                  <select
                                    disabled={!canEditEkskul || !slot.nama_ekskul}
                                    value={slot.nilai}
                                    onChange={(e) =>
                                      updateStudentEkskulSlot(st._id, slotIdx, {
                                        nilai: e.target.value as 'A' | 'B' | 'C' | 'D',
                                      })
                                    }
                                    className="w-16 px-2 py-1.5 text-xs font-mono-tabular font-semibold border border-slate-300 rounded-md bg-white disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                                  >
                                    <option value="A">A</option>
                                    <option value="B">B</option>
                                    <option value="C">C</option>
                                    <option value="D">D</option>
                                  </select>
                                </td>
                              </React.Fragment>
                            );
                          })}
                        </tr>
                      );
                    })
                  )}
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
            {canEditEkskul && (
              <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-600">
                  Total <strong className="font-mono-tabular">{students.length}</strong> murid pada rombel ini.
                </span>
                <button
                  type="button"
                  onClick={saveEkskulsBulk}
                  disabled={saving || students.length === 0}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Menyimpan...' : 'Simpan Nilai Ekskul'}
                </button>
              </div>
            )}
          </div>
        </div>
  );
};
