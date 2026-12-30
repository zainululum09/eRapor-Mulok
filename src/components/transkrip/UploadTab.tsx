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

export const UploadTab: React.FC<{ c: TranskripController }> = ({ c }) => {
  const {
    activeTab,
    batches,
    buildSemesterPreviewSlots,
    canEditData,
    handleDeleteBatch,
    handlePullMulok,
    handleSelectLegerFile,
    isAdminOrKurikulum,
    legerFileInputRef,
    meta,
    onNotify,
    pullKelasId,
    pullPeriodId,
    pullSemester,
    pullTa,
    pullTingkat,
    selectedKelasId,
    setPullKelasId,
    setPullPeriodId,
    setPullSemester,
    setPullTa,
    setPullTingkat,
    setUploadBaseTaKelas9,
    setUploadMode,
    setUploadSheetName,
    uploadBaseTaKelas9,
    uploadKelasLabel,
    uploadMode,
    uploadResult,
    uploadSemester,
    uploadSheetName,
    uploadTa,
    uploadTingkat,
    user,
  } = c;

  const isAsasActive = meta?.activePeriod?.type === 'ASAS';

  return (
    <>
      {activeTab === 'upload' && (
        <div className="space-y-4">
          {!canEditData && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900">
              Anda masuk sebagai <strong>{user.role}</strong>. Upload leger dan penarikan nilai Mulok hanya dapat dilakukan oleh Admin atau Kurikulum.
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Card 1: Upload Excel Leger (Per Semester / Semua Semester) */}
            <div className="bg-white border border-emerald-200 rounded-xl p-5 shadow-xs space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#0c4a36]">1. Upload Leger Nilai (Excel)</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Pilih jenis format file leger. Nilai dicocokkan berdasarkan <strong>NISN / NIS / Nama Murid</strong>. Sebelum nilai disimpan, sistem akan menampilkan konfirmasi mapping kode mapel bila ada perubahan kode.
                </p>
              </div>

              {/* Pilihan Jenis Upload */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setUploadMode('per_semester')}
                  className={`text-left p-3 rounded-lg border transition-colors ${
                    uploadMode === 'per_semester'
                      ? 'border-[#0c4a36] bg-emerald-50 ring-1 ring-[#0c4a36]'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-bold text-[#0c4a36]">Per Semester</div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    TA, Semester, Tingkat &amp; Kelas dibaca otomatis dari judul file (contoh: 2026/2027 GANJIL).
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setUploadMode('all_semesters')}
                  className={`text-left p-3 rounded-lg border transition-colors ${
                    uploadMode === 'all_semesters'
                      ? 'border-[#0c4a36] bg-emerald-50 ring-1 ring-[#0c4a36]'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-bold text-[#0c4a36]">Semua Semester (Smt 1–6)</div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    Format gabungan Smt1 s.d. Smt6 per mapel. Kolom rerata otomatis dilewati.
                  </div>
                </button>
              </div>

              {uploadMode === 'per_semester' ? (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                  <div className="font-semibold text-slate-800">Deteksi Otomatis Aktif</div>
                  <div>
                    Sistem otomatis membaca <strong>Tahun Ajaran</strong>, <strong>Semester (Ganjil/Genap)</strong>, <strong>Tingkat</strong>, dan <strong>Label Kelas</strong> dari file Excel saat diunggah. Anda tetap dapat mengeditnya di jendela konfirmasi sebelum disimpan.
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs space-y-2">
                  <label className="block">
                    <span className="font-semibold text-[#0c4a36]">Tahun Ajaran Kelas 9 (Acuan)</span>
                    <input
                      type="text"
                      value={uploadBaseTaKelas9}
                      onChange={(e) => setUploadBaseTaKelas9(e.target.value)}
                      placeholder="Contoh: 2026/2027"
                      className="mt-1 w-full sm:w-48 px-3 py-1.5 border border-emerald-300 rounded-lg bg-white font-mono-tabular"
                    />
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {buildSemesterPreviewSlots(uploadBaseTaKelas9).map((slot) => (
                      <span
                        key={slot.label}
                        className="inline-flex items-center px-2 py-0.5 rounded bg-white border border-emerald-200 text-[11px] text-slate-700"
                      >
                        <strong>{slot.label}</strong>: {slot.kelas} ({slot.ta})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <label className="block text-xs">
                <span className="font-semibold text-slate-700">Filter Nama Sheet (opsional, kosongkan untuk baca semua sheet kelas)</span>
                <input
                  type="text"
                  value={uploadSheetName}
                  onChange={(e) => setUploadSheetName(e.target.value)}
                  placeholder="Contoh: 9A (kosongkan bila semua sheet)"
                  className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </label>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const qs = new URLSearchParams({
                      tahun_ajaran: uploadTa.trim() || meta?.activePeriod?.tahun_ajaran || '2025/2026',
                      semester: uploadSemester,
                      tingkat: String(uploadTingkat),
                      kelas_label: uploadKelasLabel.trim(),
                      kelas_id: selectedKelasId,
                    });
                    downloadWithAuth(
                      `/api/transkrip/leger-template?${qs.toString()}`,
                      `Template_Leger_Transkrip_${uploadSemester}.xlsx`
                    ).catch((err) => onNotify(err instanceof Error ? err.message : 'Gagal mengunduh template.', true));
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100"
                >
                  <Download className="w-3.5 h-3.5" />
                  Template Per Semester
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const baseTa = uploadBaseTaKelas9.trim() || meta?.activePeriod?.tahun_ajaran || '2026/2027';
                    const qs = new URLSearchParams({
                      base_ta_kelas_9: baseTa,
                      kelas_id: selectedKelasId,
                      kelas_label: uploadKelasLabel.trim(),
                    });
                    downloadWithAuth(
                      `/api/transkrip/leger-all-template?${qs.toString()}`,
                      `Template_Leger_6_Semester_${baseTa.replace(/[^a-zA-Z0-9_-]/g, '-')}.xlsx`
                    ).catch((err) =>
                      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh template 6 semester.', true)
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Template 6 Semester
                </button>
                {canEditData && isAsasActive && (
                  <>
                    <input
                      ref={legerFileInputRef}
                      type="file"
                      accept=".xlsx,.csv"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleSelectLegerFile(file);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => legerFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828]"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {uploadMode === 'all_semesters'
                        ? 'Upload Leger Semua Semester'
                        : 'Upload Leger Per Semester'}
                    </button>
                  </>
                )}
              </div>

              {uploadResult && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs space-y-2">
                  <div className="font-semibold text-emerald-900">{uploadResult.message}</div>
                  {uploadResult.semestersTouched && uploadResult.semestersTouched.length > 0 && (
                    <div className="text-slate-700">
                      <strong>Semester tersimpan:</strong> {uploadResult.semestersTouched.join(' · ')}
                    </div>
                  )}
                  {uploadResult.matchedSubjectLabels && uploadResult.matchedSubjectLabels.length > 0 && (
                    <div className="text-slate-700">
                      <strong>Kolom terpetakan:</strong>{' '}
                      {uploadResult.matchedSubjectLabels.map((m) => `${m.column} → ${m.namaMapel}`).join(', ')}
                    </div>
                  )}
                  {uploadResult.unmatchedColumns && uploadResult.unmatchedColumns.length > 0 && (
                    <div className="text-amber-800">
                      <strong>Kolom dilewati / tidak cocok:</strong>{' '}
                      {uploadResult.unmatchedColumns.join(', ')}
                    </div>
                  )}
                  {uploadResult.unmatchedStudentSamples && uploadResult.unmatchedStudentSamples.length > 0 && (
                    <div className="text-amber-800">
                      <strong>Contoh murid tidak ditemukan:</strong>{' '}
                      {uploadResult.unmatchedStudentSamples.join(', ')}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Card 2: Tarik Nilai Mulok Internal */}
            <div className="bg-white border border-emerald-200 rounded-xl p-5 shadow-xs space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#0c4a36]">2. Tarik Nilai Mulok dari Aplikasi</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Otomatis mengambil nilai <strong>rata-rata sub-mapel angka</strong> untuk setiap mapel induk Muatan Lokal yang telah ditautkan pada tab <strong>Mapping &amp; Pengaturan</strong>.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="block sm:col-span-2">
                  <span className="font-semibold text-slate-700">Periode Rapor Internal Sumber</span>
                  <select
                    value={pullPeriodId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPullPeriodId(val);
                      const found = meta?.allPeriods.find((p) => p._id === val);
                      if (found) {
                        setPullTa(found.tahun_ajaran);
                        setPullSemester(found.semester);
                      }
                    }}
                    className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">— Pilih Periode —</option>
                    {(meta?.allPeriods || []).map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.tahun_ajaran} · {p.semester} ({p.type}){p.is_active ? ' — Aktif' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Kelas Sumber</span>
                  <select
                    value={pullKelasId}
                    onChange={(e) => setPullKelasId(e.target.value)}
                    className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="ALL">Semua Kelas Aktif</option>
                    {(meta?.allClasses || []).map((k) => (
                      <option key={k._id} value={k._id}>
                        {k.nama_kelas} (Tingkat {k.tingkat})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Simpan sebagai Tingkat</span>
                  <select
                    value={pullTingkat}
                    onChange={(e) => setPullTingkat(e.target.value)}
                    className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Otomatis sesuai kelas</option>
                    <option value="7">Kelas 7</option>
                    <option value="8">Kelas 8</option>
                    <option value="9">Kelas 9</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Label Tahun Ajaran</span>
                  <input
                    type="text"
                    value={pullTa}
                    onChange={(e) => setPullTa(e.target.value)}
                    placeholder="Contoh: 2025/2026"
                    className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Label Semester</span>
                  <select
                    value={pullSemester}
                    onChange={(e) => setPullSemester(e.target.value as SemesterType)}
                    className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                </label>
              </div>

              {canEditData && (
                <button
                  type="button"
                  onClick={handlePullMulok}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
                >
                  <Layers className="w-3.5 h-3.5" />
                  Tarik Rata-rata Nilai Mulok Internal
                </button>
              )}
            </div>
          </div>

          {/* Riwayat Batch Semester Tersimpan */}
          <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 border-b border-emerald-100">
              <h3 className="text-sm font-bold text-slate-900">Data Nilai Semester Tersimpan</h3>
            </div>
            {batches.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Belum ada leger semester yang diunggah atau ditarik.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="px-4 py-2.5">Tahun Ajaran</th>
                      <th className="px-4 py-2.5">Semester</th>
                      <th className="px-4 py-2.5 text-center">Tingkat</th>
                      <th className="px-4 py-2.5">Sumber</th>
                      <th className="px-4 py-2.5">Label Kelas Terdeteksi</th>
                      <th className="px-4 py-2.5 text-center">Murid</th>
                      <th className="px-4 py-2.5 text-center">Total Nilai</th>
                      {isAdminOrKurikulum && <th className="px-4 py-2.5 text-center w-24">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {batches.map((b, i) => (
                      <tr key={`${b.tahun_ajaran}-${b.semester}-${b.tingkat}-${b.source}-${i}`} className="hover:bg-slate-50">
                        <td className="px-4 py-2 font-mono-tabular font-semibold">{b.tahun_ajaran}</td>
                        <td className="px-4 py-2">{b.semester}</td>
                        <td className="px-4 py-2 text-center font-semibold">Kelas {b.tingkat}</td>
                        <td className="px-4 py-2">
                          {b.source === 'internal_mulok'
                            ? 'Mulok Internal'
                            : b.source === 'excel'
                            ? 'Upload Excel'
                            : 'Manual'}
                        </td>
                        <td className="px-4 py-2 text-slate-600">{(b.kelasLabels || []).filter(Boolean).join(', ') || '-'}</td>
                        <td className="px-4 py-2 text-center font-mono-tabular">{b.studentCount}</td>
                        <td className="px-4 py-2 text-center font-mono-tabular">{b.entryCount}</td>
                        {isAdminOrKurikulum && (
                          <td className="px-4 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleDeleteBatch(b)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-red-700 bg-red-50 hover:bg-red-100 rounded border border-red-200 font-semibold"
                            >
                              <Trash2 className="w-3 h-3" />
                              Hapus
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
