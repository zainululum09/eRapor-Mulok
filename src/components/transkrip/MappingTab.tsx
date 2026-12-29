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

export const MappingTab: React.FC<{ c: TranskripController }> = ({ c }) => {
  const {
    activeTab,
    editingSubject,
    handleAddDefaultSubjects,
    handleConfirmMergeSubjects,
    handleDeleteSubject,
    handleSaveSettings,
    handleSaveSubject,
    isAdminOrKurikulum,
    mergeAliases,
    mergeDeleteSources,
    mergeSourceIds,
    mergeStrategy,
    mergeTargetId,
    mergingSubjects,
    meta,
    openAddSubject,
    openEditSubject,
    openMergeModal,
    setMergeAliases,
    setMergeDeleteSources,
    setMergeSourceIds,
    setMergeStrategy,
    setMergeTargetId,
    setSettingsForm,
    setShowMergeModal,
    setShowSubjectModal,
    setSubjectForm,
    settingsForm,
    showMergeModal,
    showSubjectModal,
    subjectForm,
    subjects,
    toggleSourceMulok,
  } = c;

  return (
    <>
      {activeTab === 'mapping' && (
        <div className="space-y-4">
          {/* Pengaturan Surat Transkrip */}
          <form
            onSubmit={handleSaveSettings}
            className="bg-white border border-emerald-200 rounded-xl p-5 shadow-xs space-y-4"
          >
            <div>
              <h3 className="text-sm font-bold text-[#0c4a36]">Pengaturan Lembar Transkrip Nilai</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Isian berikut berlaku sama untuk seluruh murid kelas 9 saat mencetak Transkrip Nilai.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <label className="block">
                <span className="font-semibold text-slate-700">Nomor Surat Transkrip</span>
                <input
                  type="text"
                  disabled={!isAdminOrKurikulum}
                  value={settingsForm.transkrip_nomor_surat}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({ ...prev, transkrip_nomor_surat: e.target.value }))
                  }
                  placeholder="400.3.11/NPSN"
                  className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Tanggal Kelulusan</span>
                <input
                  type="text"
                  disabled={!isAdminOrKurikulum}
                  value={settingsForm.transkrip_tanggal_kelulusan}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({ ...prev, transkrip_tanggal_kelulusan: e.target.value }))
                  }
                  placeholder="02 Juni 2025"
                  className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Tempat Cetak</span>
                <input
                  type="text"
                  disabled={!isAdminOrKurikulum}
                  value={settingsForm.transkrip_tempat_cetak}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({ ...prev, transkrip_tempat_cetak: e.target.value }))
                  }
                  placeholder="Kabupaten Bogor"
                  className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Tanggal Cetak</span>
                <input
                  type="text"
                  disabled={!isAdminOrKurikulum}
                  value={settingsForm.transkrip_tanggal_cetak}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({ ...prev, transkrip_tanggal_cetak: e.target.value }))
                  }
                  placeholder="30 Juni 2026"
                  className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </label>
            </div>
            {isAdminOrKurikulum && (
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828]"
              >
                <Save className="w-3.5 h-3.5" />
                Simpan Pengaturan Transkrip
              </button>
            )}
          </form>

          {/* Mapping Mapel Transkrip (Terpisah dari STS & Mulok) */}
          <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Mapping Mata Pelajaran Transkrip</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mapping ini <strong>terpisah</strong> dari Rapor STS dan Rapor Mulok. Transkrip <strong>hanya menampilkan mapel yang berlaku untuk Kelas 9</strong> (kosongkan tingkat untuk berlaku semua tingkat termasuk Kelas 9).
                </p>
              </div>
              {isAdminOrKurikulum && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleAddDefaultSubjects}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Tambah Default Kurikulum
                  </button>
                  <button
                    type="button"
                    disabled={subjects.length < 2}
                    onClick={openMergeModal}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100 disabled:opacity-50"
                  >
                    <GitMerge className="w-3.5 h-3.5" />
                    Gabungkan ke Payung
                  </button>
                  <button
                    type="button"
                    onClick={openAddSubject}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Mapel
                  </button>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-[#0c4a36] text-white">
                  <tr>
                    <th className="px-3 py-2.5 text-center w-14">Urutan</th>
                    <th className="px-3 py-2.5">Nama Mata Pelajaran di Transkrip</th>
                    <th className="px-3 py-2.5 text-center">Kategori</th>
                    <th className="px-3 py-2.5 text-center">Tingkat</th>
                    <th className="px-3 py-2.5">Alias Header Excel</th>
                    <th className="px-3 py-2.5">Tautan Mulok Internal</th>
                    <th className="px-3 py-2.5 text-center">Status</th>
                    {isAdminOrKurikulum && <th className="px-3 py-2.5 text-center w-32">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {subjects.map((subj) => {
                    const linkedNames = (subj.source_subject_ids || [])
                      .map((item) => (typeof item === 'string' ? '' : item.nama_mapel))
                      .filter(Boolean);
                    const tList = Array.isArray(subj.tingkat) ? subj.tingkat : [];
                    const appliesTo9 = tList.length === 0 || tList.includes(9);
                    return (
                      <tr key={subj._id} className="hover:bg-emerald-50/40">
                        <td className="px-3 py-2 text-center font-mono-tabular font-semibold">{subj.urutan}</td>
                        <td className="px-3 py-2 font-semibold text-slate-900">{subj.nama_mapel}</td>
                        <td className="px-3 py-2 text-center">
                          {subj.kategori === 'mulok' ? 'Muatan Lokal' : 'Nasional'}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span className={appliesTo9 ? 'text-slate-700' : 'text-amber-700 font-semibold'}>
                            {tList.length === 0 ? 'Semua' : `Kelas ${tList.join(', ')}`}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-600">{(subj.aliases || []).join(', ') || '-'}</td>
                        <td className="px-3 py-2 text-slate-600">
                          {subj.kategori === 'mulok' ? linkedNames.join(', ') || '(belum ditautkan)' : '-'}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {subj.is_active !== false ? (
                            <span className="text-emerald-700 font-semibold">Aktif</span>
                          ) : (
                            <span className="text-slate-400">Nonaktif</span>
                          )}
                        </td>
                        {isAdminOrKurikulum && (
                          <td className="px-3 py-2 text-center">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditSubject(subj)}
                                className="px-2 py-1 rounded border border-emerald-300 bg-emerald-50 text-[#0c4a36] hover:bg-emerald-100 font-semibold"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSubject(subj)}
                                className="px-2 py-1 rounded border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 font-semibold"
                              >
                                Hapus
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: TAMBAH / EDIT MAPPING MAPEL TRANSKRIP */}
      {showSubjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSaveSubject}
            className="bg-white rounded-xl border border-emerald-200 shadow-xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-[#0c4a36] text-white flex items-center justify-between">
              <h4 className="text-sm font-bold">
                {editingSubject ? 'Edit Mapel Transkrip' : 'Tambah Mapel Transkrip'}
              </h4>
              <button type="button" onClick={() => setShowSubjectModal(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <label className="block">
                <span className="font-semibold text-slate-700">Nama Mata Pelajaran (tampil di transkrip)</span>
                <input
                  type="text"
                  required
                  value={subjectForm.nama_mapel}
                  onChange={(e) => setSubjectForm((p) => ({ ...p, nama_mapel: e.target.value }))}
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Kategori</span>
                  <select
                    value={subjectForm.kategori}
                    onChange={(e) =>
                      setSubjectForm((p) => ({ ...p, kategori: e.target.value as 'nasional' | 'mulok' }))
                    }
                    className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="nasional">Muatan Nasional</option>
                    <option value="mulok">Muatan Lokal</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Nomor Urut</span>
                  <input
                    type="number"
                    min={1}
                    value={subjectForm.urutan}
                    onChange={(e) => setSubjectForm((p) => ({ ...p, urutan: Number(e.target.value) }))}
                    className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </label>
              </div>
              <label className="block">
                <span className="font-semibold text-slate-700">Alias Nama Kolom Excel (pisahkan dengan koma)</span>
                <input
                  type="text"
                  value={subjectForm.aliasesText}
                  onChange={(e) => setSubjectForm((p) => ({ ...p, aliasesText: e.target.value }))}
                  placeholder="Contoh: B. Indonesia, BINDO, BTA, QURPI"
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
                <span className="block text-[11px] text-slate-500 mt-1">
                  Tambahkan kode/nama mapel yang berubah antar tingkat (misalnya <strong>QURPI</strong> pada payung <strong>BTA</strong>) agar tergabung lurus menjadi 1 baris 6 semester.
                </span>
              </label>

              <div>
                <div className="font-semibold text-slate-700 mb-1.5">
                  Berlaku untuk Tingkat (kosongkan = Semua Tingkat termasuk Kelas 9)
                </div>
                <div className="flex flex-wrap gap-2">
                  {[7, 8, 9].map((lvl) => {
                    const checked = subjectForm.tingkat.includes(lvl);
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() =>
                          setSubjectForm((p) => ({
                            ...p,
                            tingkat: p.tingkat.includes(lvl)
                              ? p.tingkat.filter((t) => t !== lvl)
                              : [...p.tingkat, lvl].sort((a, b) => a - b),
                          }))
                        }
                        className={`px-3 py-1 rounded-lg border font-semibold transition-colors ${
                          checked
                            ? 'bg-[#0c4a36] text-white border-[#0c4a36]'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-emerald-50'
                        }`}
                      >
                        Kelas {lvl}
                      </button>
                    );
                  })}
                </div>
              </div>

              {subjectForm.kategori === 'mulok' && (
                <div>
                  <div className="font-semibold text-slate-700 mb-1.5">
                    Tautan Mapel Induk Mulok Internal (untuk tarik rata-rata sub-mapel)
                  </div>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto border border-slate-200 rounded-lg p-2.5">
                    {(meta?.mulokSubjects || []).length === 0 ? (
                      <div className="text-slate-500">Belum ada mapel Mulok aktif di aplikasi.</div>
                    ) : (
                      (meta?.mulokSubjects || []).map((m) => (
                        <label key={m._id} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={subjectForm.source_subject_ids.includes(m._id)}
                            onChange={() => toggleSourceMulok(m._id)}
                            className="rounded border-slate-300 text-[#0c4a36]"
                          />
                          <span>{m.nama_mapel}</span>
                        </label>
                      ))
                    )}
                  </div>
                </div>
              )}

              <label className="inline-flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={subjectForm.is_active}
                  onChange={(e) => setSubjectForm((p) => ({ ...p, is_active: e.target.checked }))}
                  className="rounded border-slate-300 text-[#0c4a36]"
                />
                <span className="font-semibold text-slate-700">Aktif dan ditampilkan di lembar transkrip</span>
              </label>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSubjectModal(false)}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828]"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: GABUNGKAN MAPEL KE PAYUNG (6 SEMESTER) */}
      {showMergeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
          <form
            onSubmit={handleConfirmMergeSubjects}
            className="bg-white rounded-xl border border-emerald-200 shadow-xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-[#0c4a36] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GitMerge className="w-4 h-4 text-emerald-200" />
                <h4 className="text-sm font-bold">Gabungkan Mapel ke 1 Payung Utama</h4>
              </div>
              <button type="button" onClick={() => setShowMergeModal(false)} aria-label="Tutup">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              <div className="p-3 rounded-lg bg-sky-50 border border-sky-200 text-sky-900">
                Gunakan fitur ini bila ada mapel Mulok yang berganti nama antar tingkat (contoh: <strong>BTA</strong> Kelas 7, <strong>QURPI</strong> Kelas 8, <strong>BTA</strong> Kelas 9) agar menjadi <strong>1 baris lurus 6 semester</strong> di transkrip.
              </div>

              <label className="block">
                <span className="font-semibold text-slate-700">Payung Mapel Tujuan (yang dipertahankan)</span>
                <select
                  value={mergeTargetId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setMergeTargetId(nextId);
                    setMergeSourceIds((prev) => prev.filter((id) => id !== nextId));
                  }}
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {subjects.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.nama_mapel} ({s.kategori === 'mulok' ? 'Mulok' : 'Nasional'})
                    </option>
                  ))}
                </select>
              </label>

              <div>
                <div className="font-semibold text-slate-700 mb-1.5">
                  Pilih Mapel Sumber yang Akan Digabung ke Payung Tujuan
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto border border-slate-200 rounded-lg p-2.5 bg-slate-50/50">
                  {subjects
                    .filter((s) => s._id !== mergeTargetId)
                    .map((s) => {
                      const checked = mergeSourceIds.includes(s._id);
                      return (
                        <label
                          key={s._id}
                          className={`flex items-start gap-2.5 p-2 rounded-lg border cursor-pointer transition-colors ${
                            checked
                              ? 'border-emerald-400 bg-emerald-50/70'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setMergeSourceIds((prev) =>
                                prev.includes(s._id)
                                  ? prev.filter((x) => x !== s._id)
                                  : [...prev, s._id]
                              )
                            }
                            className="mt-0.5 rounded border-slate-300 text-[#0c4a36]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-slate-900">{s.nama_mapel}</div>
                            <div className="text-[11px] text-slate-500">
                              {s.kategori === 'mulok' ? 'Muatan Lokal' : 'Nasional'}
                              {s.aliases?.length ? ` · Alias: ${s.aliases.join(', ')}` : ''}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                </div>
              </div>

              <label className="block">
                <span className="font-semibold text-slate-700">Jika Ada Nilai di Semester yang Sama</span>
                <select
                  value={mergeStrategy}
                  onChange={(e) =>
                    setMergeStrategy(e.target.value as 'average' | 'keep_target' | 'prefer_source')
                  }
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="average">Rata-ratakan kedua nilai (disarankan)</option>
                  <option value="keep_target">Pertahankan nilai Payung Tujuan</option>
                  <option value="prefer_source">Utamakan nilai Mapel Sumber</option>
                </select>
              </label>

              <div className="space-y-2 pt-1">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mergeAliases}
                    onChange={(e) => setMergeAliases(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-[#0c4a36]"
                  />
                  <span className="text-slate-700">
                    Simpan nama &amp; alias mapel sumber ke payung tujuan (agar upload leger berikutnya otomatis masuk ke payung ini)
                  </span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mergeDeleteSources}
                    onChange={(e) => setMergeDeleteSources(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-[#0c4a36]"
                  />
                  <span className="text-slate-700">
                    Hapus baris mapel sumber setelah seluruh nilai dipindahkan
                  </span>
                </label>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowMergeModal(false)}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={mergingSubjects || mergeSourceIds.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#0c4a36] text-white hover:bg-[#083828] disabled:opacity-50"
              >
                <GitMerge className="w-3.5 h-3.5" />
                {mergingSubjects ? 'Menggabungkan...' : 'Gabungkan Sekarang'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
