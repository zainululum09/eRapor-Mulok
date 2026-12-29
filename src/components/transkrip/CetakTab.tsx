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
import { fmtId } from './helpers';
import type { TranskripController } from './useTranskripController';

export const CetakTab: React.FC<{ c: TranskripController }> = ({ c }) => {
  const {
    activeTab,
    canEditData,
    currentPage,
    exportingBulk,
    filteredStudents,
    handleDownloadPdf,
    handleDownloadZip,
    handlePreview,
    handleSaveDefaultMargins,
    isCetakView,
    kelas9List,
    margins,
    meta,
    pageSize,
    pagedStudents,
    safePage,
    savingMargins,
    setCurrentPage,
    setMargins,
    setPageSize,
  } = c;

  return (
    <>
      {isCetakView && (
        <div className="space-y-4">
          <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {activeTab === 'cetak-detail'
                    ? 'Daftar Murid Kelas 9 — Transkrip Detail (Semester I–VI)'
                    : 'Daftar Murid Kelas 9 — Transkrip Ringkas'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeTab === 'cetak-detail'
                    ? 'Menampilkan nilai setiap semester (I s.d. VI) beserta Nilai Rata-Rata per mata pelajaran. '
                    : ''}
                  Nomor Surat: <strong>{meta?.settings.transkrip_nomor_surat || '(belum diatur)'}</strong> · Tanggal Kelulusan:{' '}
                  <strong>{meta?.settings.transkrip_tanggal_kelulusan || '(belum diatur)'}</strong>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={filteredStudents.length === 0}
                  onClick={() =>
                    handlePreview(
                      undefined,
                      activeTab === 'cetak-detail'
                        ? 'Pratinjau Transkrip Detail Massal'
                        : 'Pratinjau Transkrip Massal'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100 disabled:opacity-50"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Pratinjau Massal
                </button>
                <button
                  type="button"
                  disabled={filteredStudents.length === 0 || exportingBulk}
                  onClick={() => handleDownloadZip()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <FolderArchive className="w-3.5 h-3.5" />
                  {exportingBulk ? 'Memproses...' : 'Unduh ZIP (Per Murid)'}
                </button>
                <button
                  type="button"
                  disabled={filteredStudents.length === 0 || exportingBulk}
                  onClick={() => handleDownloadPdf(undefined)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828] disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  {exportingBulk ? 'Memproses...' : 'Unduh PDF Massal'}
                </button>
              </div>
            </div>

            {/* Pengaturan Margin PDF Transkrip (sama seperti Cetak Rapor) */}
            <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/60 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1 max-w-xl">
                {(
                  [
                    { key: 'top', label: 'Margin Atas (mm)' },
                    { key: 'bottom', label: 'Margin Bawah (mm)' },
                    { key: 'left', label: 'Margin Kiri (mm)' },
                    { key: 'right', label: 'Margin Kanan (mm)' },
                  ] as const
                ).map((m) => (
                  <div key={m.key}>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">{m.label}</label>
                    <input
                      type="number"
                      min={0}
                      max={40}
                      value={margins[m.key]}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(40, Number(e.target.value || 0)));
                        setMargins((prev) => ({ ...prev, [m.key]: val }));
                      }}
                      className="w-full px-2.5 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                ))}
              </div>
              {canEditData && (
                <button
                  type="button"
                  onClick={handleSaveDefaultMargins}
                  disabled={savingMargins}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-amber-50 border border-amber-200 hover:bg-amber-100 text-amber-800 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingMargins ? 'Menyimpan...' : 'Simpan Default Margin'}
                </button>
              )}
            </div>

            {kelas9List.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Belum ada kelas tingkat 9 yang aktif di data sekolah. Tambahkan kelas tingkat 9 terlebih dahulu pada menu Data Kelas.
              </div>
            ) : filteredStudents.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Tidak ada murid kelas 9 yang sesuai filter pencarian.
              </div>
            ) : (
              <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-[#0c4a36] text-white">
                    <tr>
                      <th className="px-3 py-2.5 text-center w-10">No</th>
                      <th className="px-3 py-2.5">Nama Murid</th>
                      <th className="px-3 py-2.5 text-center">Kelas</th>
                      <th className="px-3 py-2.5">NISN</th>
                      <th className="px-3 py-2.5">TTL</th>
                      <th className="px-3 py-2.5">Nomor Ijazah</th>
                      <th className="px-3 py-2.5 text-center">Semester</th>
                      <th className="px-3 py-2.5 text-center">Rata-rata</th>
                      <th className="px-3 py-2.5 text-center w-44">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {pagedStudents.map((st, idx) => {
                      const rowNum = (safePage - 1) * pageSize + idx + 1;
                      const ttl = [st.tempat_lahir, st.tanggal_lahir].filter(Boolean).join(', ');
                      return (
                        <tr key={st._id} className="hover:bg-emerald-50/40">
                          <td className="px-3 py-2 text-center font-mono-tabular">{rowNum}</td>
                          <td className="px-3 py-2 font-semibold text-slate-900">{st.nama}</td>
                          <td className="px-3 py-2 text-center">{st.kelasNama}</td>
                          <td className="px-3 py-2 font-mono-tabular">{st.nisn || '-'}</td>
                          <td className="px-3 py-2 text-slate-700">{ttl || <span className="text-amber-700">Kosong</span>}</td>
                          <td className="px-3 py-2 font-mono-tabular">
                            {st.nomor_ijazah || <span className="text-amber-700">Kosong</span>}
                          </td>
                          <td className="px-3 py-2 text-center font-mono-tabular">{st.filledSemesterCount}</td>
                          <td className="px-3 py-2 text-center font-bold font-mono-tabular text-[#0c4a36]">
                            {fmtId(st.overallAverage)}
                          </td>
                          <td className="px-3 py-2 text-center">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  handlePreview(
                                    st._id,
                                    activeTab === 'cetak-detail'
                                      ? `Transkrip Detail — ${st.nama}`
                                      : `Transkrip — ${st.nama}`
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100 font-semibold"
                              >
                                <Eye className="w-3 h-3" />
                                Lihat
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadPdf(st._id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0c4a36] text-white hover:bg-[#083828] font-semibold"
                              >
                                <Download className="w-3 h-3" />
                                PDF
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
                <TablePagination
                  totalItems={filteredStudents.length}
                  currentPage={safePage}
                  pageSize={pageSize}
                  onPageChange={setCurrentPage}
                  onPageSizeChange={setPageSize}
                  itemLabel="murid"
                />
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};
