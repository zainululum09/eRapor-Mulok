import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  GripVertical,
  Plus,
  Power,
  RotateCcw,
  Save,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../../api';
import { askConfirm, hideLoading, reportError, showLoading } from '../../utils/notify';
import {
  CapaianRange,
  ClassRecord,
  GradeFormat,
  PeriodRecord,
  SchoolSetting,
  StudentRecord,
  SubjectGroup,
  SubjectRecord,
  SubSubjectRecord,
  TeacherSubjectRecord,
  UserRecord,
} from '../../types';
import {
  DEFAULT_CAPAIAN_RANGES_CLIENT,
  DEFAULT_HURUF_OPTIONS_CLIENT,
  DEFAULT_LEVEL_OPTIONS_CLIENT,
  capaianKurikulumMerdekaClient,
  formatNamaGelar,
} from '../../utils/terbilang';
import { TablePagination } from '../TablePagination';

/* 4. DATA PEMBELAJARAN (TABEL GURU + TOOLBAR PENUGASAN + CHECKLIST MODAL) */
interface DraftAssignment {
  mapel_id: string;
  kelas_id: string;
}

export const DataPembelajaranSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [teachers, setTeachers] = useState<UserRecord[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [assignments, setAssignments] = useState<TeacherSubjectRecord[]>([]);

  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Modal state
  const [modalTeacher, setModalTeacher] = useState<UserRecord | null>(null);
  const [draftAssignments, setDraftAssignments] = useState<DraftAssignment[]>([]);
  const [selectedMapelId, setSelectedMapelId] = useState('');
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [savingModal, setSavingModal] = useState(false);

  // Pengaturan izin input nilai untuk Wali Kelas
  const [allowWaliSts, setAllowWaliSts] = useState(true);
  const [allowWaliMulok, setAllowWaliMulok] = useState(true);
  const [savingWaliPerm, setSavingWaliPerm] = useState<'sts' | 'mulok' | null>(null);

  const loadAll = async () => {
    const [uList, sList, cList, aList, schoolSetting] = await Promise.all([
      apiRequest<UserRecord[]>('/api/users'),
      apiRequest<SubjectRecord[]>('/api/subjects'),
      apiRequest<ClassRecord[]>('/api/classes'),
      apiRequest<TeacherSubjectRecord[]>('/api/teacher-subjects'),
      apiRequest<SchoolSetting>('/api/settings').catch(() => null),
    ]);
    const activeTeachers = uList.filter((u) => u.is_active && u.role !== 'admin');
    setTeachers(activeTeachers);
    setSubjects(sList);
    setClasses(cList);
    setAssignments(aList);
    if (schoolSetting) {
      setAllowWaliSts(schoolSetting.allow_wali_kelas_input_sts !== false);
      setAllowWaliMulok(schoolSetting.allow_wali_kelas_input_mulok !== false);
    }
    if (sList.length > 0 && !selectedMapelId) setSelectedMapelId(sList[0]._id);
  };

  const handleToggleWaliPermission = async (target: 'sts' | 'mulok') => {
    const nextVal = target === 'sts' ? !allowWaliSts : !allowWaliMulok;
    setSavingWaliPerm(target);
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(
          target === 'sts'
            ? { allow_wali_kelas_input_sts: nextVal }
            : { allow_wali_kelas_input_mulok: nextVal }
        ),
      });
      if (target === 'sts') setAllowWaliSts(nextVal);
      else setAllowWaliMulok(nextVal);
      onNotify(
        `Izin input nilai ${target === 'sts' ? 'STS' : 'Mulok'} untuk Wali Kelas ${nextVal ? 'diaktifkan' : 'dinonaktifkan'}.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui izin input Wali Kelas.', true);
    } finally {
      setSavingWaliPerm(null);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const filteredTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter((g) => {
      if (g.nama_lengkap.toLowerCase().includes(q) || (g.nip || '').includes(q) || (g.nuptk || '').includes(q)) {
        return true;
      }
      const guruAssigns = assignments.filter((a) => String(a.guru_id?._id) === String(g._id));
      return guruAssigns.some(
        (a) =>
          (a.mapel_id?.nama_mapel || '').toLowerCase().includes(q) ||
          (a.kelas_id?.nama_kelas || '').toLowerCase().includes(q)
      );
    });
  }, [teachers, assignments, search]);

  const totalPages = Math.max(1, Math.ceil(filteredTeachers.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedTeachers = useMemo(
    () => filteredTeachers.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredTeachers, safePage, pageSize]
  );

  const getClassesForMapel = (draft: DraftAssignment[], mapelId: string) =>
    Array.from(new Set(draft.filter((item) => item.mapel_id === mapelId).map((item) => item.kelas_id)));

  const syncDraftForMapel = (draft: DraftAssignment[], mapelId: string, classIds: string[]): DraftAssignment[] => {
    const kept = draft.filter((item) => item.mapel_id !== mapelId);
    const uniqueClassIds = Array.from(new Set(classIds));
    return [...kept, ...uniqueClassIds.map((cid) => ({ mapel_id: mapelId, kelas_id: cid }))];
  };

  const openAssignmentModal = (guru: UserRecord) => {
    const current = assignments
      .filter((a) => String(a.guru_id?._id) === String(guru._id))
      .map((a) => ({
        mapel_id: String(a.mapel_id?._id || ''),
        kelas_id: String(a.kelas_id?._id || ''),
      }))
      .filter((a) => a.mapel_id && a.kelas_id);

    const initialMapelId = current[0]?.mapel_id || subjects[0]?._id || '';
    setDraftAssignments(current);
    setSelectedMapelId(initialMapelId);
    setSelectedClassIds(getClassesForMapel(current, initialMapelId));
    setModalTeacher(guru);
  };

  const closeModal = () => {
    setModalTeacher(null);
    setDraftAssignments([]);
    setSelectedClassIds([]);
  };

  const handleSelectMapelChange = (nextMapelId: string) => {
    setSelectedMapelId(nextMapelId);
    setSelectedClassIds(getClassesForMapel(draftAssignments, nextMapelId));
  };

  const toggleClassCheckbox = (kelasId: string) => {
    setSelectedClassIds((prev) => {
      const nextIds = prev.includes(kelasId) ? prev.filter((id) => id !== kelasId) : [...prev, kelasId];
      if (selectedMapelId) {
        setDraftAssignments((dPrev) => syncDraftForMapel(dPrev, selectedMapelId, nextIds));
      }
      return nextIds;
    });
  };

  const toggleSelectAllClassesInModal = () => {
    const allIds = classes.map((c) => c._id);
    const nextIds = selectedClassIds.length === classes.length ? [] : allIds;
    setSelectedClassIds(nextIds);
    if (selectedMapelId) {
      setDraftAssignments((prev) => syncDraftForMapel(prev, selectedMapelId, nextIds));
    }
  };

  const handleAddDraftAssignment = () => {
    if (!selectedMapelId || selectedClassIds.length === 0) {
      onNotify('Pilih mata pelajaran dan minimal satu kelas terlebih dahulu.', true);
      return;
    }
    setDraftAssignments((prev) => syncDraftForMapel(prev, selectedMapelId, selectedClassIds));
    onNotify('Daftar penugasan diperbarui pada pratinjau.');
  };

  const handleResetDraft = () => {
    setDraftAssignments([]);
    setSelectedClassIds([]);
  };

  const handleRemoveDraftItem = (mapelId: string, kelasId: string) => {
    setDraftAssignments((prev) => {
      const next = prev.filter((item) => !(item.mapel_id === mapelId && item.kelas_id === kelasId));
      if (mapelId === selectedMapelId) {
        setSelectedClassIds(getClassesForMapel(next, mapelId));
      }
      return next;
    });
  };

  const handleSaveModal = async () => {
    if (!modalTeacher) return;
    setSavingModal(true);
    try {
      await apiRequest(`/api/teacher-subjects/by-guru/${modalTeacher._id}`, {
        method: 'PUT',
        body: JSON.stringify({ assignments: draftAssignments }),
      });
      onNotify(`Penugasan pembelajaran untuk ${modalTeacher.nama_lengkap} berhasil disimpan.`);
      closeModal();
      loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan penugasan.', true);
    } finally {
      setSavingModal(false);
    }
  };

  const groupedDraft = useMemo(() => {
    const map = new Map<string, { mapel: SubjectRecord | undefined; kelasItems: Array<{ id: string; nama: string }> }>();
    for (const item of draftAssignments) {
      const m = subjects.find((s) => s._id === item.mapel_id);
      const c = classes.find((cl) => cl._id === item.kelas_id);
      if (!map.has(item.mapel_id)) {
        map.set(item.mapel_id, { mapel: m, kelasItems: [] });
      }
      map.get(item.mapel_id)!.kelasItems.push({ id: item.kelas_id, nama: c?.nama_kelas || item.kelas_id });
    }
    return Array.from(map.entries());
  }, [draftAssignments, subjects, classes]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-emerald-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Izin Input Nilai untuk Wali Kelas</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Atur apakah akun dengan peran Wali Kelas diperbolehkan menginput atau mengimpor nilai STS dan Mulok secara langsung.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 shrink-0">
          <button
            type="button"
            role="switch"
            aria-checked={allowWaliSts}
            disabled={savingWaliPerm !== null}
            onClick={() => handleToggleWaliPermission('sts')}
            className="inline-flex items-center gap-3 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-slate-100/80 disabled:opacity-60 transition-colors"
          >
            <div className="text-left leading-tight">
              <div className="text-xs font-semibold text-slate-800">Input Nilai STS</div>
              <div className={`text-[11px] font-medium ${allowWaliSts ? 'text-emerald-700' : 'text-slate-500'}`}>
                {allowWaliSts ? 'Diizinkan' : 'Dinonaktifkan'}
              </div>
            </div>
            <span
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ease-in-out ${
                allowWaliSts ? 'bg-[#059669]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-200 ease-in-out ${
                  allowWaliSts ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={allowWaliMulok}
            disabled={savingWaliPerm !== null}
            onClick={() => handleToggleWaliPermission('mulok')}
            className="inline-flex items-center gap-3 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-slate-100/80 disabled:opacity-60 transition-colors"
          >
            <div className="text-left leading-tight">
              <div className="text-xs font-semibold text-slate-800">Input Nilai Mulok</div>
              <div className={`text-[11px] font-medium ${allowWaliMulok ? 'text-emerald-700' : 'text-slate-500'}`}>
                {allowWaliMulok ? 'Diizinkan' : 'Dinonaktifkan'}
              </div>
            </div>
            <span
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ease-in-out ${
                allowWaliMulok ? 'bg-[#059669]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-200 ease-in-out ${
                  allowWaliMulok ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Data Pembelajaran Guru</h2>
            <p className="text-xs text-slate-600 mt-1">
              Data pembelajaran awal ditarik otomatis dari Dapodik oleh Admin. Klik tombol <strong>Penugasan</strong> pada kolom kanan guru untuk menyesuaikan mata pelajaran serta kelas yang diampu.
            </p>
          </div>
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Cari nama guru, mapel, atau kelas..."
            className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white w-full sm:w-72 shrink-0"
          />
        </div>

        <div className="data-table-shell table-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold">
                <th className="px-3 py-3 w-12 text-center">No</th>
                <th className="px-4 py-3 min-w-[220px] text-center">Nama Guru</th>
                <th className="px-4 py-3 w-40 text-center">NIP / NUPTK</th>
                <th className="px-4 py-3 text-center">Mata Pelajaran &amp; Kelas yang Diampu</th>
                <th className="px-4 py-3 w-36 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {pagedTeachers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Tidak ada data guru yang sesuai.
                  </td>
                </tr>
              ) : (
                pagedTeachers.map((guru, idx) => {
                  const rowNum = (safePage - 1) * pageSize + idx + 1;
                  const guruAssigns = assignments.filter((a) => String(a.guru_id?._id) === String(guru._id));
                  const byMapel = new Map<string, string[]>();
                  for (const a of guruAssigns) {
                    const mName = a.mapel_id?.nama_mapel || '-';
                    const kName = a.kelas_id?.nama_kelas || '-';
                    const arr = byMapel.get(mName) || [];
                    arr.push(kName);
                    byMapel.set(mName, arr);
                  }

                  return (
                    <tr
                      key={guru._id}
                      className="align-top odd:bg-white even:bg-slate-50/80 hover:bg-emerald-50/75 transition-colors"
                    >
                      <td className="px-3 py-3 text-center font-mono-tabular text-slate-500">{rowNum}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{formatNamaGelar(guru.nama_lengkap, guru.gelar)}</div>
                        <div className="text-xs text-slate-500">{guru.is_dapodik ? 'Dapodik' : 'Non-Dapodik'}</div>
                      </td>
                      <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600">
                        {guru.nip || guru.nuptk || '-'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {byMapel.size === 0 ? (
                          <span className="text-slate-400">Belum ada penugasan pembelajaran</span>
                        ) : (
                          <div className="space-y-1">
                            {Array.from(byMapel.entries()).map(([mName, kNames]) => (
                              <div key={mName}>
                                <span className="font-semibold text-slate-900">{mName}:</span>{' '}
                                <span className="text-slate-600">{kNames.join(', ')}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => openAssignmentModal(guru)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0c4a36] hover:bg-[#065f46] text-white text-xs font-semibold rounded-md whitespace-nowrap transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Penugasan
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          totalItems={filteredTeachers.length}
          currentPage={safePage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="guru"
        />
      </div>

      {/* Modal Penugasan Pembelajaran */}
      {modalTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/50" onClick={closeModal} />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl flex flex-col max-h-[90vh]"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-emerald-50/70 rounded-t-xl">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Penugasan Pembelajaran · {formatNamaGelar(modalTeacher.nama_lengkap, modalTeacher.gelar)}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kelas yang sudah diampu untuk mata pelajaran terpilih otomatis tercentang.
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Tutup modal"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {/* Current Draft Assignments */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-bold text-slate-800">
                    Daftar Mapel &amp; Kelas yang Diampu ({draftAssignments.length} penugasan)
                  </span>
                  <button
                    type="button"
                    onClick={handleResetDraft}
                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium rounded-md"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset
                  </button>
                </div>

                {groupedDraft.length === 0 ? (
                  <div className="p-4 border border-dashed border-slate-300 rounded-lg text-xs text-slate-500 text-center">
                    Belum ada penugasan pada daftar sementara. Pilih mata pelajaran dan centang kelas di bawah.
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                    {groupedDraft.map(([mapelId, info]) => (
                      <div key={mapelId} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-slate-900">
                            {info.mapel?.nama_mapel || mapelId}
                          </div>
                          <div className="text-xs text-slate-600 mt-1 flex flex-wrap gap-2">
                            {info.kelasItems.map((k) => (
                              <span
                                key={k.id}
                                className="inline-flex items-center gap-1 text-xs text-slate-700 bg-slate-100 px-2 py-0.5 rounded"
                              >
                                {k.nama}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveDraftItem(mapelId, k.id)}
                                  className="text-slate-400 hover:text-red-600"
                                  title={`Hapus ${k.nama}`}
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Add/Edit Assignment Form: Mapel Dropdown + Kelas Checkboxes */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-4">
                <div className="text-xs font-bold text-slate-800">Pilih Mata Pelajaran &amp; Kelas yang Diampu</div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Pilih Mata Pelajaran</label>
                  <select
                    value={selectedMapelId}
                    onChange={(e) => handleSelectMapelChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {subjects.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.nama_mapel} ({s.kelompok || 'Tanpa Kelompok'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-600">Pilih Kelas (Checklist)</label>
                    <button
                      type="button"
                      onClick={toggleSelectAllClassesInModal}
                      className="text-xs font-medium text-[#0c4a36] hover:underline"
                    >
                      {selectedClassIds.length === classes.length ? 'Batal Pilih Semua' : 'Pilih Semua Kelas'}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {classes.map((c) => {
                      const checked = selectedClassIds.includes(c._id);
                      return (
                        <label
                          key={c._id}
                          className={`flex items-center gap-2 px-3 py-2 text-xs border rounded-md cursor-pointer transition-colors ${
                            checked
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-semibold'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleClassCheckbox(c._id)}
                            className="rounded border-slate-300 text-[#0c4a36]"
                          />
                          <span>{c.nama_kelas}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleAddDraftAssignment}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-emerald-600 text-emerald-700 hover:bg-emerald-50 text-xs font-semibold rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Penugasan
                  </button>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-2 bg-slate-50 rounded-b-xl">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingModal}
                onClick={handleSaveModal}
                className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg"
              >
                <Save className="w-3.5 h-3.5" />
                {savingModal ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

