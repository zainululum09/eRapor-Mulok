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

export const TranskripModals: React.FC<{ c: TranskripController }> = ({ c }) => {
  const {
    buildSemesterPreviewSlots,
    columnMapDraft,
    confirmBaseTaKelas9,
    confirmKelasLabel,
    confirmMode,
    confirmSemester,
    confirmTa,
    confirmTingkat,
    handleBrowserPrint,
    handleConfirmUploadLeger,
    handleDownloadPdf,
    inspectResult,
    pendingUploadFile,
    previewFrameRef,
    previewHtml,
    previewLayout,
    previewStudentId,
    previewTitle,
    saveAliases,
    setColumnMapDraft,
    setConfirmBaseTaKelas9,
    setConfirmKelasLabel,
    setConfirmSemester,
    setConfirmTa,
    setConfirmTingkat,
    setInspectResult,
    setPendingUploadFile,
    setPreviewHtml,
    setSaveAliases,
    subjects,
  } = c;

  return (
    <>
      {/* MODAL: KONFIRMASI MAPPING KODE MAPEL & DATA UPLOAD LEGER */}
      {inspectResult && pendingUploadFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4">
          <div className="bg-white rounded-xl shadow-xl border border-emerald-200 w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0c4a36] text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Konfirmasi Mapping &amp; Data Upload Leger</h3>
                <p className="text-[11px] text-emerald-100 mt-0.5 truncate max-w-lg">
                  File: {pendingUploadFile.name} · Mode:{' '}
                  {confirmMode === 'all_semesters' ? 'Semua Semester (Smt 1–6)' : 'Per Semester'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setInspectResult(null);
                  setPendingUploadFile(null);
                }}
                className="p-1 rounded hover:bg-white/15"
                aria-label="Tutup konfirmasi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Detected Metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                {confirmMode === 'per_semester' ? (
                  <>
                    <label className="block">
                      <span className="font-semibold text-slate-700">Tahun Ajaran</span>
                      <input
                        type="text"
                        value={confirmTa}
                        onChange={(e) => setConfirmTa(e.target.value)}
                        placeholder="2026/2027"
                        className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
                      />
                      {inspectResult.detectedTahunAjaran && (
                        <span className="text-[10px] text-emerald-700">Terbaca otomatis</span>
                      )}
                    </label>
                    <label className="block">
                      <span className="font-semibold text-slate-700">Semester</span>
                      <select
                        value={confirmSemester}
                        onChange={(e) => setConfirmSemester(e.target.value as SemesterType)}
                        className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="Ganjil">Ganjil</option>
                        <option value="Genap">Genap</option>
                      </select>
                      {inspectResult.detectedSemester && (
                        <span className="text-[10px] text-emerald-700">Terbaca otomatis</span>
                      )}
                    </label>
                    <label className="block">
                      <span className="font-semibold text-slate-700">Tingkat</span>
                      <select
                        value={confirmTingkat}
                        onChange={(e) => setConfirmTingkat(Number(e.target.value))}
                        className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value={7}>Kelas 7</option>
                        <option value={8}>Kelas 8</option>
                        <option value={9}>Kelas 9</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="font-semibold text-slate-700">Label Kelas</span>
                      <input
                        type="text"
                        value={confirmKelasLabel}
                        onChange={(e) => setConfirmKelasLabel(e.target.value)}
                        placeholder="9 B"
                        className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      />
                    </label>
                  </>
                ) : (
                  <div className="sm:col-span-4 space-y-2">
                    <div className="flex flex-wrap items-end gap-3">
                      <label className="block">
                        <span className="font-semibold text-slate-700">TA Kelas 9 (Acuan)</span>
                        <input
                          type="text"
                          value={confirmBaseTaKelas9}
                          onChange={(e) => setConfirmBaseTaKelas9(e.target.value)}
                          placeholder="2026/2027"
                          className="mt-1 w-40 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono-tabular"
                        />
                      </label>
                      <label className="block">
                        <span className="font-semibold text-slate-700">Label Kelas</span>
                        <input
                          type="text"
                          value={confirmKelasLabel}
                          onChange={(e) => setConfirmKelasLabel(e.target.value)}
                          placeholder="9 A"
                          className="mt-1 w-32 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        />
                      </label>
                      <div className="text-[11px] text-slate-600 pb-1.5">
                        Semester berisi nilai:{' '}
                        <strong className="text-[#0c4a36]">
                          {inspectResult.detectedSemestersPresent.length > 0
                            ? inspectResult.detectedSemestersPresent.map((s) => `Smt${s}`).join(', ')
                            : 'Tidak terdeteksi'}
                        </strong>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {buildSemesterPreviewSlots(confirmBaseTaKelas9).map((slot) => (
                        <span
                          key={slot.label}
                          className="inline-flex items-center px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] text-slate-700"
                        >
                          <strong>{slot.label}</strong>: {slot.kelas} ({slot.ta})
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Ringkasan Murid */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200">
                <div className="text-emerald-900">
                  <strong>{inspectResult.matchedStudents}</strong> dari <strong>{inspectResult.totalRows}</strong> baris murid cocok dengan database · Sheet: {inspectResult.sheetNamesProcessed.join(', ')}
                </div>
                {inspectResult.unmatchedStudentSamples.length > 0 && (
                  <div className="text-[11px] text-amber-800">
                    Tidak cocok: {inspectResult.unmatchedStudentSamples.slice(0, 3).join(', ')}
                    {inspectResult.unmatchedStudentSamples.length > 3 ? '…' : ''}
                  </div>
                )}
              </div>

              {/* Peringatan kode belum cocok */}
              {inspectResult.columns.some((c) => !columnMapDraft[c.rawLabel]) && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <div>
                    <strong>Konfirmasi Mapping Diperlukan!</strong> Terdapat kode/nama mata pelajaran yang belum dikenali (ditandai kuning). Pilih mata pelajaran transkrip tujuan untuk setiap kode tersebut atau pilih <em>Lewati / Jangan Import</em> sebelum menyimpan.
                  </div>
                </div>
              )}

              {/* Info jika beberapa kolom Excel diarahkan ke 1 payung mapel yang sama */}
              {(() => {
                const grouped = new Map<string, string[]>();
                for (const col of inspectResult.columns) {
                  const target = columnMapDraft[col.rawLabel];
                  if (!target || target === '__SKIP__') continue;
                  if (!grouped.has(target)) grouped.set(target, []);
                  grouped.get(target)!.push(col.rawLabel);
                }
                const sharedGroups = Array.from(grouped.entries()).filter(([, cols]) => cols.length > 1);
                if (sharedGroups.length === 0) return null;
                return (
                  <div className="flex items-start gap-2.5 p-3 rounded-lg bg-sky-50 border border-sky-200 text-sky-900">
                    <GitMerge className="w-4 h-4 shrink-0 mt-0.5 text-sky-700" />
                    <div>
                      <strong>Penggabungan ke Payung Aktif:</strong> Beberapa kolom Excel diarahkan ke mapel yang sama (jika terisi pada semester yang sama, nilainya otomatis <strong>dirata-ratakan</strong>):{' '}
                      {sharedGroups
                        .map(([targetId, cols]) => {
                          const targetName =
                            inspectResult.subjects.find((s) => s._id === targetId)?.nama_mapel || 'Payung';
                          return `${cols.join(' + ')} → ${targetName}`;
                        })
                        .join('; ')}
                      .
                    </div>
                  </div>
                );
              })()}

              {/* Tabel Mapping Kolom */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="px-3 py-2">Kode / Nama Kolom di Excel</th>
                      <th className="px-3 py-2 w-32 text-center">Status Deteksi</th>
                      <th className="px-3 py-2">Masuk ke Mata Pelajaran Transkrip</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {inspectResult.columns.map((col) => {
                      const val = columnMapDraft[col.rawLabel] || '';
                      const isUnassigned = !val;
                      const isSkipped = val === '__SKIP__';
                      return (
                        <tr
                          key={col.rawLabel}
                          className={
                            isUnassigned
                              ? 'bg-amber-50/90'
                              : isSkipped
                              ? 'bg-slate-50 text-slate-500'
                              : 'bg-white'
                          }
                        >
                          <td className="px-3 py-2 font-mono-tabular font-semibold text-slate-900">
                            {col.rawLabel}
                            {col.semestersFound && col.semestersFound.length > 0 && (
                              <div className="text-[10px] font-sans font-normal text-slate-500">
                                Kolom: {col.semestersFound.map((s) => `Smt${s}`).join(', ')}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-center">
                            {isUnassigned ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                                <AlertTriangle className="w-3 h-3" />
                                Perlu Mapping
                              </span>
                            ) : isSkipped ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-semibold">
                                Dilewati
                              </span>
                            ) : col.matchType === 'exact' && val === col.matchedSubjectId ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                                <CheckCircle2 className="w-3 h-3" />
                                Cocok
                              </span>
                            ) : col.matchType === 'alias' && val === col.matchedSubjectId ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                                <CheckCircle2 className="w-3 h-3" />
                                Alias
                              </span>
                            ) : col.matchType === 'partial' && val === col.matchedSubjectId ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-semibold">
                                Mirip
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[10px] font-semibold">
                                <CheckCircle2 className="w-3 h-3" />
                                Dikonfirmasi
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <select
                              value={val}
                              onChange={(e) =>
                                setColumnMapDraft((prev) => ({
                                  ...prev,
                                  [col.rawLabel]: e.target.value,
                                }))
                              }
                              className={`w-full px-2.5 py-1.5 rounded-lg border text-xs bg-white ${
                                isUnassigned
                                  ? 'border-amber-400 ring-1 ring-amber-300'
                                  : 'border-slate-300'
                              }`}
                            >
                              <option value="">— Pilih Mata Pelajaran Tujuan —</option>
                              {inspectResult.subjects.map((subj) => (
                                <option key={subj._id} value={subj._id}>
                                  {subj.nama_mapel} ({subj.kategori === 'mulok' ? 'Mulok' : 'Nasional'})
                                </option>
                              ))}
                              <option value="__SKIP__">— Lewati / Jangan Import —</option>
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={saveAliases}
                  onChange={(e) => setSaveAliases(e.target.checked)}
                  className="rounded border-slate-300 text-[#0c4a36]"
                />
                <span className="text-slate-700 font-medium">
                  Simpan kode mapel yang dikonfirmasi sebagai alias otomatis untuk upload berikutnya
                </span>
              </label>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setInspectResult(null);
                  setPendingUploadFile(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={inspectResult.columns.some((c) => !columnMapDraft[c.rawLabel])}
                onClick={handleConfirmUploadLeger}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Konfirmasi &amp; Simpan Nilai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: PRATINJAU TRANSKRIP HTML */}
      {previewHtml && (
        <div className="fixed inset-0 z-50 flex flex-col bg-slate-900/75 p-3 sm:p-5">
          <div className="bg-white rounded-t-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200">
            <div className="text-sm font-bold text-[#0c4a36] truncate">{previewTitle}</div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleBrowserPrint}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak via Browser
              </button>
              <button
                type="button"
                onClick={() => handleDownloadPdf(previewStudentId || undefined, previewLayout)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828]"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh PDF
              </button>
              <button
                type="button"
                onClick={() => setPreviewHtml('')}
                className="p-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100"
                aria-label="Tutup pratinjau"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <iframe
            ref={previewFrameRef}
            title="Pratinjau Transkrip Nilai"
            srcDoc={previewHtml}
            className="flex-1 w-full bg-slate-200 rounded-b-xl border-0"
          />
        </div>
      )}
    </>
  );
};
