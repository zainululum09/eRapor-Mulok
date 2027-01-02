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

/* 5. MATA PELAJARAN (MODAL POPUP TAMBAH & EDIT + TABEL TANPA KOLOM AKSI) */
export const MataPelajaranSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [availableTingkats, setAvailableTingkats] = useState<number[]>([7, 8, 9]);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSubjId, setEditingSubjId] = useState<string | null>(null);
  const [namaMapel, setNamaMapel] = useState('');
  const [kodeMapel, setKodeMapel] = useState('');
  const [kelompok, setKelompok] = useState<SubjectGroup>('');
  const [kkm, setKkm] = useState(75);
  const [formatNilai, setFormatNilai] = useState<GradeFormat>('angka');
  const [subMapel, setSubMapel] = useState<SubSubjectRecord[]>([]);
  const [savingModal, setSavingModal] = useState(false);

  const loadData = async () => {
    const [sList, cList] = await Promise.all([
      apiRequest<SubjectRecord[]>('/api/subjects'),
      apiRequest<ClassRecord[]>('/api/classes').catch(() => [] as ClassRecord[]),
    ]);
    setSubjects(sList);
    setSelectedIds((prev) => prev.filter((id) => sList.some((s) => s._id === id)));
    const tingkats = Array.from(
      new Set(cList.map((c) => Number(c.tingkat)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 12))
    ).sort((a, b) => a - b);
    if (tingkats.length > 0) {
      setAvailableTingkats(tingkats);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredSubjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return subjects;
    return subjects.filter(
      (s) =>
        s.nama_mapel.toLowerCase().includes(q) ||
        (s.kode_mapel || '').toLowerCase().includes(q) ||
        (s.kelompok || 'Tanpa Kelompok').toLowerCase().includes(q) ||
        s.sub_mapel.some((sm) => sm.nama_sub.toLowerCase().includes(q))
    );
  }, [subjects, search]);

  const totalPages = Math.max(1, Math.ceil(filteredSubjects.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedSubjects = useMemo(
    () => filteredSubjects.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredSubjects, safePage, pageSize]
  );

  const allPageSelected = pagedSubjects.length > 0 && pagedSubjects.every((s) => selectedIds.includes(s._id));
  const toggleSelectAllPage = () => {
    const pageIds = pagedSubjects.map((s) => s._id);
    if (allPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };
  const toggleRow = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const openAddModal = () => {
    setEditingSubjId(null);
    setNamaMapel('');
    setKodeMapel('');
    setKelompok('');
    setKkm(75);
    setFormatNilai('angka');
    setSubMapel([]);
    setModalOpen(true);
  };

  const openEditModal = (s: SubjectRecord) => {
    setEditingSubjId(s._id);
    setNamaMapel(s.nama_mapel);
    setKodeMapel(s.kode_mapel || '');
    setKelompok(s.kelompok);
    setKkm(s.kkm);
    setFormatNilai(s.format_nilai);
    setSubMapel(
      s.sub_mapel
        ? s.sub_mapel.map((sm) => ({
            ...sm,
            is_active: sm.is_active !== false,
            tingkat: Array.isArray(sm.tingkat) ? sm.tingkat.map(Number).filter(Number.isFinite) : [],
          }))
        : []
    );
    setModalOpen(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!namaMapel.trim()) return;
    setSavingModal(true);
    showLoading('Menyimpan mata pelajaran...');
    try {
      const payload = {
        nama_mapel: namaMapel.trim(),
        kode_mapel: kodeMapel.trim(),
        kelompok,
        is_mulok: kelompok === 'Mulok',
        format_nilai: formatNilai,
        kkm: formatNilai === 'angka' ? kkm : 0,
        sub_mapel: subMapel.map((sm) => ({
          ...sm,
          kkm: sm.format_nilai === 'angka' ? sm.kkm : 0,
          is_active: sm.is_active !== false,
          tingkat: Array.isArray(sm.tingkat) ? [...sm.tingkat].sort((a, b) => a - b) : [],
        })),
      };

      if (editingSubjId) {
        await apiRequest(`/api/subjects/${editingSubjId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify('Mata pelajaran berhasil diperbarui.');
      } else {
        await apiRequest('/api/subjects', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('Mata pelajaran baru ditambahkan.');
      }
      setModalOpen(false);
      setSelectedIds([]);
      loadData();
    } catch (err) {
      reportError('Gagal Menyimpan Mapel', err instanceof Error ? err.message : 'Gagal menyimpan mata pelajaran.');
    } finally {
      hideLoading();
      setSavingModal(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    const confirmed = await askConfirm({
      title: 'Nonaktifkan Mata Pelajaran?',
      message: `Sebanyak ${selectedIds.length} mata pelajaran terpilih akan dinonaktifkan. Lanjutkan?`,
      okLabel: 'Ya, Nonaktifkan',
      danger: true,
    });
    if (!confirmed) return;
    showLoading('Menonaktifkan mata pelajaran...');
    try {
      await Promise.all(selectedIds.map((id) => apiRequest(`/api/subjects/${id}`, { method: 'DELETE' })));
      onNotify(`${selectedIds.length} mata pelajaran dinonaktifkan.`);
      setSelectedIds([]);
      loadData();
    } catch (err) {
      reportError('Gagal Menonaktifkan', err instanceof Error ? err.message : 'Gagal menghapus mata pelajaran.');
    } finally {
      hideLoading();
    }
  };

  const handleAddSubRow = () => {
    setSubMapel((prev) => [
      ...prev,
      { nama_sub: '', kkm: kkm || 75, format_nilai: formatNilai, is_active: true, tingkat: [] },
    ]);
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">Daftar Mata Pelajaran Aktif</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Kelola mata pelajaran reguler, Muatan Lokal (Mulok), serta sub-mapel menggunakan modal. Klik tombol <strong>Edit</strong> pada baris mapel untuk mengubah data.
          </p>
        </div>

        {/* Top Action Toolbar */}
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0c4a36] hover:bg-[#065f46] text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Mata Pelajaran
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={handleDeleteSelected}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus
            </button>
            {selectedIds.length > 0 && (
              <span className="text-xs font-medium text-emerald-700 ml-1">{selectedIds.length} dipilih</span>
            )}
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Cari mata pelajaran, kode, atau sub-mapel..."
            className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white w-full sm:w-64"
          />
        </div>

        <div className="data-table-shell table-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold">
                <th className="px-3 py-3 w-11 text-center">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleSelectAllPage}
                    aria-label="Pilih semua mata pelajaran di halaman ini"
                    className="rounded border-white/60 bg-white/90 text-[#0c4a36]"
                  />
                </th>
                <th className="px-4 py-3 text-center">Mata Pelajaran</th>
                <th className="px-4 py-3 w-36 text-center">Kelompok</th>
                <th className="px-4 py-3 w-24 text-center">Format</th>
                <th className="px-4 py-3 w-20 text-center">KKM</th>
                <th className="px-4 py-3 text-center">Sub-Mapel</th>
                <th className="px-3 py-3 w-24 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {pagedSubjects.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Tidak ada mata pelajaran yang sesuai.
                  </td>
                </tr>
              ) : (
                pagedSubjects.map((s) => {
                  const checked = selectedIds.includes(s._id);
                  return (
                    <tr
                      key={s._id}
                      className={`transition-colors ${
                        checked ? 'bg-emerald-100/80' : 'odd:bg-white even:bg-slate-50/80 hover:bg-emerald-50/75'
                      }`}
                    >
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRow(s._id)}
                          aria-label={`Pilih ${s.nama_mapel}`}
                          className="rounded border-slate-300 text-[#0c4a36]"
                        />
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        {s.nama_mapel}
                        {s.kode_mapel && (
                          <span className="ml-2 text-xs font-mono-tabular text-slate-400">({s.kode_mapel})</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">{s.kelompok || 'Tanpa Kelompok'}</td>
                      <td className="px-4 py-2.5 capitalize text-slate-700">{s.format_nilai}</td>
                      <td className="px-4 py-2.5 text-center font-mono-tabular text-slate-700">
                        {s.format_nilai === 'angka' ? s.kkm : '-'}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">
                        {(() => {
                          if (!s.sub_mapel || s.sub_mapel.length === 0) return '-';
                          const active = s.sub_mapel.filter((sm) => sm.is_active !== false);
                          const inactiveCount = s.sub_mapel.length - active.length;
                          if (active.length === 0) {
                            return (
                              <span className="text-slate-400 italic">
                                Semua sub-mapel nonaktif ({inactiveCount} arsip · input ke mapel induk)
                              </span>
                            );
                          }
                          return (
                            <>
                              <span>
                                {active
                                  .map((sm) => {
                                    const tList = Array.isArray(sm.tingkat) && sm.tingkat.length > 0 ? sm.tingkat : [];
                                    return tList.length > 0
                                      ? `${sm.nama_sub} (Kls ${tList.join(',')})`
                                      : sm.nama_sub;
                                  })
                                  .join(' · ')}
                              </span>
                              {inactiveCount > 0 && (
                                <span className="ml-1.5 text-slate-400">({inactiveCount} nonaktif)</span>
                              )}
                            </>
                          );
                        })()}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => openEditModal(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold rounded-md whitespace-nowrap transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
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
          totalItems={filteredSubjects.length}
          currentPage={safePage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="mata pelajaran"
        />
      </div>

      {/* Modal Tambah / Edit Mata Pelajaran */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setModalOpen(false)} />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl flex flex-col max-h-[90vh]"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-emerald-50/70 rounded-t-xl">
              <h3 className="text-base font-bold text-slate-900">
                {editingSubjId ? 'Edit Mata Pelajaran & Sub-Mapel' : 'Tambah Mata Pelajaran Reguler / Mulok'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-500 hover:bg-slate-200/70 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSubject} className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Nama Mata Pelajaran</label>
                  <input
                    type="text"
                    value={namaMapel}
                    onChange={(e) => setNamaMapel(e.target.value)}
                    required
                    placeholder="Contoh: PKKA (Praktik Ibadah)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Kode Singkat</label>
                  <input
                    type="text"
                    value={kodeMapel}
                    onChange={(e) => setKodeMapel(e.target.value)}
                    placeholder="PKKA"
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Kelompok (Opsional)</label>
                  <select
                    value={kelompok}
                    onChange={(e) => setKelompok(e.target.value as SubjectGroup)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Tanpa Kelompok</option>
                    <option value="A">Kelompok A (Umum)</option>
                    <option value="B">Kelompok B</option>
                    <option value="C">Kelompok C</option>
                    <option value="Mulok">Muatan Lokal (Mulok)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Format Nilai</label>
                  <select
                    value={formatNilai}
                    onChange={(e) => setFormatNilai(e.target.value as GradeFormat)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="angka">Angka</option>
                    <option value="huruf">Huruf</option>
                    <option value="level">Level (IQRO)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    KKM {formatNilai !== 'angka' && <span className="text-slate-400">(opsional)</span>}
                  </label>
                  {formatNilai === 'angka' ? (
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={kkm}
                      onChange={(e) => setKkm(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                    />
                  ) : (
                    <div className="w-full px-3 py-2 text-xs border border-dashed border-slate-300 rounded-lg bg-slate-50 text-slate-500">
                      Tidak diperlukan untuk Huruf/Level
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Sub-Mapel (Opsional, misal komponen nilai STS atau Mulok PKKA)
                  </span>
                  <button
                    type="button"
                    onClick={handleAddSubRow}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 border border-emerald-200 hover:bg-emerald-50 rounded-md"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Sub-Mapel
                  </button>
                </div>
                {subMapel.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] text-slate-500">
                      Atur <strong>Tingkat Kelas</strong> bila sub-mapel berbeda tiap tingkat (kosong/Semua = berlaku untuk semua tingkat). Gunakan toggle Aktif/Nonaktif agar riwayat nilai lama tetap tersimpan sebagai arsip.
                    </p>
                    {subMapel.map((sub, idx) => {
                      const isSubActive = sub.is_active !== false;
                      const selectedTingkats = Array.isArray(sub.tingkat) ? sub.tingkat.map(Number) : [];
                      const isAllTingkat = selectedTingkats.length === 0;
                      const toggleTingkat = (t: number) => {
                        const nextList = selectedTingkats.includes(t)
                          ? selectedTingkats.filter((x) => x !== t)
                          : [...selectedTingkats, t].sort((a, b) => a - b);
                        const next = [...subMapel];
                        next[idx] = { ...sub, tingkat: nextList };
                        setSubMapel(next);
                      };
                      const tingkatChoices = Array.from(new Set([...availableTingkats, ...selectedTingkats])).sort(
                        (a, b) => a - b
                      );
                      return (
                        <div
                          key={sub._id || idx}
                          className={`p-2.5 rounded-lg border transition-colors space-y-2 ${
                            isSubActive ? 'bg-white border-slate-200' : 'bg-slate-50 border-dashed border-slate-300 opacity-75'
                          }`}
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                            <input
                              type="text"
                              value={sub.nama_sub}
                              onChange={(e) => {
                                const next = [...subMapel];
                                next[idx] = { ...sub, nama_sub: e.target.value };
                                setSubMapel(next);
                              }}
                              placeholder={`Nama Sub-Mapel ${idx + 1}`}
                              className={`sm:col-span-5 px-3 py-1.5 text-xs border border-slate-300 rounded-md ${
                                isSubActive ? 'bg-white text-slate-900' : 'bg-slate-100 text-slate-500 line-through'
                              }`}
                            />
                            <select
                              value={sub.format_nilai}
                              onChange={(e) => {
                                const next = [...subMapel];
                                next[idx] = { ...sub, format_nilai: e.target.value as GradeFormat };
                                setSubMapel(next);
                              }}
                              className="sm:col-span-2 px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                            >
                              <option value="angka">Angka</option>
                              <option value="huruf">Huruf</option>
                              <option value="level">Level</option>
                            </select>
                            {sub.format_nilai === 'angka' ? (
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={sub.kkm}
                                onChange={(e) => {
                                  const next = [...subMapel];
                                  next[idx] = { ...sub, kkm: Number(e.target.value) };
                                  setSubMapel(next);
                                }}
                                placeholder="KKM"
                                className="sm:col-span-2 px-2.5 py-1.5 text-xs font-mono-tabular border border-slate-300 rounded-md bg-white"
                              />
                            ) : (
                              <div className="sm:col-span-2 px-2 py-1.5 text-[11px] text-center border border-dashed border-slate-300 rounded-md bg-slate-50 text-slate-400">
                                Tanpa KKM
                              </div>
                            )}
                            <div className="sm:col-span-2 flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                role="switch"
                                aria-checked={isSubActive}
                                title={isSubActive ? 'Nonaktifkan (arsipkan nilai lama)' : 'Aktifkan kembali sub-mapel'}
                                onClick={() => {
                                  const next = [...subMapel];
                                  next[idx] = { ...sub, is_active: !isSubActive };
                                  setSubMapel(next);
                                }}
                                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ease-in-out ${
                                  isSubActive ? 'bg-[#059669]' : 'bg-slate-300'
                                }`}
                              >
                                <span
                                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform duration-200 ease-in-out ${
                                    isSubActive ? 'translate-x-[18px]' : 'translate-x-1'
                                  }`}
                                />
                              </button>
                              <span className={`text-[11px] font-medium ${isSubActive ? 'text-emerald-700' : 'text-slate-500'}`}>
                                {isSubActive ? 'Aktif' : 'Arsip'}
                              </span>
                            </div>
                            <button
                              type="button"
                              title="Hapus baris sub-mapel (gunakan toggle untuk mengarsipkan)"
                              onClick={async () => {
                                if (sub._id) {
                                  const ok = await askConfirm({
                                    title: 'Hapus Permanen Sub-Mapel?',
                                    message: `Sub-mapel "${sub.nama_sub}" mungkin memiliki riwayat nilai. Disarankan menggunakan toggle Nonaktif agar data tetap tersimpan. Tetap hapus dari daftar?`,
                                    okLabel: 'Ya, Hapus',
                                    danger: true,
                                  });
                                  if (!ok) return;
                                }
                                setSubMapel(subMapel.filter((_, i) => i !== idx));
                              }}
                              className="sm:col-span-1 p-1.5 text-red-600 hover:bg-red-50 rounded-md justify-self-end"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                            <span className="text-[11px] font-medium text-slate-500 mr-1">Tingkat berlaku:</span>
                            <button
                              type="button"
                              onClick={() => {
                                const next = [...subMapel];
                                next[idx] = { ...sub, tingkat: [] };
                                setSubMapel(next);
                              }}
                              className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                                isAllTingkat
                                  ? 'bg-[#0c4a36] text-white border-[#0c4a36]'
                                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              Semua
                            </button>
                            {tingkatChoices.map((t) => {
                              const active = selectedTingkats.includes(t);
                              return (
                                <button
                                  key={t}
                                  type="button"
                                  onClick={() => toggleTingkat(t)}
                                  className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                                    active
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                                  }`}
                                >
                                  Kelas {t}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingModal ? 'Menyimpan...' : editingSubjId ? 'Simpan Perubahan' : 'Simpan Mata Pelajaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

