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

export const CatatanTab: React.FC<{ c: HomeroomController }> = ({ c }) => {
  const {
    acceptNoteSuggestion,
    currentPage,
    handleBulkSuggestNoteAi,
    loadingBulkAi,
    noteForm,
    noteSuggestions,
    pageSize,
    pagedStudents,
    rejectNoteSuggestion,
    safePage,
    saveNotes,
    saving,
    setCurrentPage,
    setNoteForm,
    setPageSize,
    students,
    totalItems,
  } = c;

  return (
        /* CATATAN WALI KELAS — 1 BUTTON GEMINI MASSAL + TERIMA/TOLAK DI TIAP MURID */
        <div className="bg-white border border-emerald-200/80 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Catatan Wali Kelas</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Catatan perkembangan akademik, ekskul, kehadiran, serta motivasi murid (maksimal 300 karakter). Gunakan tombol saran massal untuk menyusun draf bagi seluruh murid di kelas ini.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleBulkSuggestNoteAi}
                disabled={loadingBulkAi || students.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#d97706] hover:bg-amber-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                {loadingBulkAi ? 'Menyusun Saran Semua Murid...' : 'Saran Gemini 3.5 (Semua Murid)'}
              </button>
              <button
                type="button"
                onClick={saveNotes}
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Menyimpan...' : 'Simpan Catatan'}
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-200">
            {pagedStudents.map((st, idx) => {
              const rowNum = (safePage - 1) * pageSize + idx + 1;
              const noteText = noteForm[st._id] || '';
              const sug = noteSuggestions[st._id];
              return (
                <div key={st._id} className="p-4 flex flex-col lg:flex-row lg:items-start gap-3 odd:bg-white even:bg-emerald-50/30">
                  <div className="lg:w-60 shrink-0">
                    <div className="text-sm font-medium text-slate-900">
                      {rowNum}. {st.nama}
                    </div>
                    <div className="text-xs text-slate-500 font-mono-tabular mt-0.5">NISN {st.nisn || '-'}</div>
                  </div>

                  <div className="flex-1 space-y-2">
                    {sug && (
                      <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg space-y-2">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-amber-900">
                          <span>Saran Gemini 3.5 (Berdasarkan Nilai, Ekskul &amp; Kehadiran)</span>
                          <span className="font-mono-tabular">{sug.length}/300</span>
                        </div>
                        <p className="text-xs text-slate-800 leading-relaxed">{sug}</p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => acceptNoteSuggestion(st._id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0c4a36] hover:bg-[#065f46] text-white text-xs font-semibold rounded-md"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Terima Saran
                          </button>
                          <button
                            type="button"
                            onClick={() => rejectNoteSuggestion(st._id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-md"
                          >
                            <X className="w-3.5 h-3.5" />
                            Tolak
                          </button>
                        </div>
                      </div>
                    )}
                    <div>
                      <textarea
                        rows={2}
                        maxLength={300}
                        value={noteText}
                        onChange={(e) =>
                          setNoteForm((prev) => ({ ...prev, [st._id]: e.target.value.slice(0, 300) }))
                        }
                        placeholder="Tuliskan catatan wali kelas & motivasi (maks. 300 karakter)..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                      <div className="flex justify-end mt-1">
                        <span
                          className={`text-[11px] font-mono-tabular ${
                            noteText.length >= 300 ? 'text-amber-700 font-semibold' : 'text-slate-500'
                          }`}
                        >
                          {noteText.length}/300 karakter
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <TablePagination
            totalItems={students.length}
            currentPage={safePage}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            itemLabel="murid"
          />
        </div>
  );
};
