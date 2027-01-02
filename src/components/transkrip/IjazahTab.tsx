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

export const IjazahTab: React.FC<{ c: TranskripController }> = ({ c }) => {
  const {
    activeTab,
    canEditData,
    filteredStudents,
    handleImportIjazah,
    handleSaveStudentIjazah,
    ijazahDrafts,
    ijazahFileInputRef,
    onNotify,
    selectedKelasId,
    setIjazahDrafts,
  } = c;

  return (
    <>
      {activeTab === 'ijazah' && (
        <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Nomor Ijazah &amp; Tempat Tanggal Lahir</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                TTL diambil otomatis dari database dan tetap dapat diedit manual di tabel ini. Template Excel tetap menyertakan kolom TTL, namun saat import tidak akan menimpa TTL yang sudah ada di database.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadWithAuth(
                    `/api/transkrip/ijazah-template?kelas_id=${encodeURIComponent(selectedKelasId)}`,
                    'Template_Nomor_Ijazah_TTL_Kelas_9.xlsx'
                  ).catch((err) => onNotify(err instanceof Error ? err.message : 'Gagal mengunduh template.', true))
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh Template
              </button>
              {canEditData && (
                <>
                  <input
                    ref={ijazahFileInputRef}
                    type="file"
                    accept=".xlsx,.csv"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleImportIjazah(file);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => ijazahFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828]"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import Excel
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="data-table-shell table-scroll">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-[#0c4a36] text-white">
                <tr>
                  <th className="px-3 py-2.5 text-center w-10">No</th>
                  <th className="px-3 py-2.5 text-center">Nama Murid</th>
                  <th className="px-3 py-2.5 text-center">Kelas</th>
                  <th className="px-3 py-2.5 text-center">NISN</th>
                  <th className="px-3 py-2.5 text-center">Tempat Lahir</th>
                  <th className="px-3 py-2.5 text-center">Tanggal Lahir</th>
                  <th className="px-3 py-2.5 text-center">Nomor Ijazah</th>
                  {canEditData && <th className="px-3 py-2.5 text-center w-24">Simpan</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredStudents.map((st, idx) => {
                  const d = ijazahDrafts[st._id] || {
                    tempat_lahir: st.tempat_lahir || '',
                    tanggal_lahir: st.tanggal_lahir || '',
                    nomor_ijazah: st.nomor_ijazah || '',
                  };
                  return (
                    <tr key={st._id} className="hover:bg-emerald-50/40">
                      <td className="px-3 py-2 text-center font-mono-tabular">{idx + 1}</td>
                      <td className="px-3 py-2 font-semibold text-slate-900">{st.nama}</td>
                      <td className="px-3 py-2 text-center">{st.kelasNama}</td>
                      <td className="px-3 py-2 font-mono-tabular">{st.nisn || '-'}</td>
                      <td className="px-3 py-1.5">
                        <input
                          type="text"
                          disabled={!canEditData}
                          value={d.tempat_lahir}
                          onChange={(e) =>
                            setIjazahDrafts((prev) => ({
                              ...prev,
                              [st._id]: { ...d, tempat_lahir: e.target.value },
                            }))
                          }
                          placeholder="Contoh: BOGOR"
                          className="w-32 px-2 py-1 border border-slate-300 rounded text-xs disabled:bg-slate-100"
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        <input
                          type="text"
                          disabled={!canEditData}
                          value={d.tanggal_lahir}
                          onChange={(e) =>
                            setIjazahDrafts((prev) => ({
                              ...prev,
                              [st._id]: { ...d, tanggal_lahir: e.target.value },
                            }))
                          }
                          placeholder="30 MARET 2011"
                          className="w-36 px-2 py-1 border border-slate-300 rounded text-xs disabled:bg-slate-100"
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        <input
                          type="text"
                          disabled={!canEditData}
                          value={d.nomor_ijazah}
                          onChange={(e) =>
                            setIjazahDrafts((prev) => ({
                              ...prev,
                              [st._id]: { ...d, nomor_ijazah: e.target.value },
                            }))
                          }
                          placeholder="121202658276560"
                          className="w-44 px-2 py-1 border border-slate-300 rounded text-xs font-mono-tabular disabled:bg-slate-100"
                        />
                      </td>
                      {canEditData && (
                        <td className="px-3 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleSaveStudentIjazah(st._id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0c4a36] text-white hover:bg-[#083828] font-semibold"
                          >
                            <Save className="w-3 h-3" />
                            Simpan
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
                {filteredStudents.length === 0 && (
                  <tr>
                    <td colSpan={canEditData ? 8 : 7} className="px-4 py-8 text-center text-slate-500">
                      Belum ada murid kelas 9 aktif.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
};
