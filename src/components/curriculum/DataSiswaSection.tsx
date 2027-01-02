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

/* 2. DATA SISWA (MURID) — DEFAULT SEMUA KELAS, URUT ABJAD */
export const DataSiswaSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [selectedClassId, setSelectedClassId] = useState(''); // Default Semua Kelas
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [stNama, setStNama] = useState('');
  const [stNisn, setStNisn] = useState('');
  const [stNis, setStNis] = useState('');
  const [stJk, setStJk] = useState<'L' | 'P'>('L');
  const [stKelas, setStKelas] = useState('');
  const [savingModal, setSavingModal] = useState(false);

  const loadClasses = async () => {
    const cList = await apiRequest<ClassRecord[]>('/api/classes');
    setClasses(cList);
  };

  const loadStudents = async (cid: string) => {
    const q = cid ? `?kelas_id=${encodeURIComponent(cid)}` : '';
    const sList = await apiRequest<StudentRecord[]>(`/api/students${q}`);
    const sorted = [...sList].sort((a, b) => a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' }));
    setStudents(sorted);
    setSelectedIds((prev) => prev.filter((id) => sorted.some((s) => s._id === id)));
  };

  useEffect(() => {
    loadClasses();
  }, []);

  useEffect(() => {
    loadStudents(selectedClassId);
  }, [selectedClassId]);

  const getKelasNama = (st: StudentRecord) => {
    if (!st.kelas_id) return 'Belum Terdaftar';
    if (typeof st.kelas_id === 'object' && st.kelas_id !== null) return st.kelas_id.nama_kelas;
    return classes.find((c) => c._id === st.kelas_id)?.nama_kelas || 'Belum Terdaftar';
  };

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.nama.toLowerCase().includes(q) ||
        (s.nisn || '').toLowerCase().includes(q) ||
        (s.nis || '').toLowerCase().includes(q) ||
        getKelasNama(s).toLowerCase().includes(q)
    );
  }, [students, search, classes]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedStudents = useMemo(
    () => filteredStudents.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredStudents, safePage, pageSize]
  );

  const allPageSelected = pagedStudents.length > 0 && pagedStudents.every((s) => selectedIds.includes(s._id));
  const toggleSelectAllPage = () => {
    const pageIds = pagedStudents.map((s) => s._id);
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
    setEditingId(null);
    setStNama('');
    setStNisn('');
    setStNis('');
    setStJk('L');
    setStKelas(selectedClassId || classes[0]?._id || '');
    setModalOpen(true);
  };

  const openEditModal = (st: StudentRecord) => {
    setEditingId(st._id);
    setStNama(st.nama);
    setStNisn(st.nisn || '');
    setStNis(st.nis || '');
    setStJk(st.jk);
    setStKelas(st.kelas_id ? (typeof st.kelas_id === 'string' ? st.kelas_id : st.kelas_id._id) : '');
    setModalOpen(true);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetKelas = stKelas || null;
    if (!stNama.trim()) {
      onNotify('Nama murid wajib diisi.', true);
      return;
    }
    setSavingModal(true);
    try {
      if (editingId) {
        await apiRequest(`/api/students/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify({ nama: stNama.trim(), nisn: stNisn.trim(), nis: stNis.trim(), jk: stJk, kelas_id: targetKelas }),
        });
        onNotify('Data murid berhasil diperbarui.');
      } else {
        await apiRequest('/api/students', {
          method: 'POST',
          body: JSON.stringify({ nama: stNama.trim(), nisn: stNisn.trim(), nis: stNis.trim(), jk: stJk, kelas_id: targetKelas }),
        });
        onNotify('Murid baru ditambahkan.');
      }
      setModalOpen(false);
      setSelectedIds([]);
      loadStudents(selectedClassId);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan data murid.', true);
    } finally {
      setSavingModal(false);
    }
  };

  const handleDeactivateSelected = async () => {
    if (selectedIds.length === 0) return;
    try {
      await Promise.all(selectedIds.map((id) => apiRequest(`/api/students/${id}`, { method: 'DELETE' })));
      onNotify(`${selectedIds.length} data murid dinonaktifkan.`);
      setSelectedIds([]);
      loadStudents(selectedClassId);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menonaktifkan murid.', true);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">Data Murid</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Menampilkan seluruh murid aktif secara berurutan abjad. Klik tombol <strong>Edit</strong> pada baris murid untuk mengubah data.
          </p>
        </div>

        {/* Top Action Toolbar & Filter */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0c4a36] hover:bg-[#065f46] text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Murid
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={handleDeactivateSelected}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Nonaktifkan
            </button>
            {selectedIds.length > 0 && (
              <span className="text-xs font-medium text-emerald-700 ml-1">{selectedIds.length} dipilih</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-slate-600 whitespace-nowrap">Filter Kelas:</label>
              <select
                value={selectedClassId}
                onChange={(e) => {
                  setSelectedClassId(e.target.value);
                  setCurrentPage(1);
                }}
                className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Semua Kelas</option>
                {classes.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.nama_kelas}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Cari nama, NISN, NIS, atau kelas..."
              className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white w-full sm:w-64"
            />
          </div>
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
                    aria-label="Pilih semua murid di halaman ini"
                    className="rounded border-white/60 bg-white/90 text-[#0c4a36]"
                  />
                </th>
                <th className="px-3 py-3 w-12 text-center">No</th>
                <th className="px-4 py-3 text-center">Nama Murid</th>
                <th className="px-4 py-3 w-32 text-center">Kelas</th>
                <th className="px-4 py-3 text-center">NISN</th>
                <th className="px-4 py-3 text-center">NIS</th>
                <th className="px-4 py-3 text-center w-16">L/P</th>
                <th className="px-3 py-3 text-center w-24">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {pagedStudents.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    Tidak ada data murid yang sesuai.
                  </td>
                </tr>
              ) : (
                pagedStudents.map((st, idx) => {
                  const checked = selectedIds.includes(st._id);
                  const rowNum = (safePage - 1) * pageSize + idx + 1;
                  return (
                    <tr
                      key={st._id}
                      className={`transition-colors ${
                        checked ? 'bg-emerald-100/80' : 'odd:bg-white even:bg-slate-50/80 hover:bg-emerald-50/75'
                      }`}
                    >
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRow(st._id)}
                          aria-label={`Pilih ${st.nama}`}
                          className="rounded border-slate-300 text-[#0c4a36]"
                        />
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono-tabular text-slate-500">{rowNum}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{st.nama}</td>
                      <td className="px-4 py-2.5 text-slate-700 font-medium">{getKelasNama(st)}</td>
                      <td className="px-4 py-2.5 font-mono-tabular text-slate-700">{st.nisn || '-'}</td>
                      <td className="px-4 py-2.5 font-mono-tabular text-slate-700">{st.nis || '-'}</td>
                      <td className="px-4 py-2.5 text-center text-slate-700">{st.jk}</td>
                      <td className="px-3 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => openEditModal(st)}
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
          totalItems={filteredStudents.length}
          currentPage={safePage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="murid"
        />
      </div>

      {/* Modal Tambah / Edit Murid */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-emerald-50/70">
              <h3 className="text-base font-bold text-slate-900">
                {editingId ? 'Edit Data Murid' : 'Tambah Data Murid Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-500 hover:bg-slate-200/70 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveStudent} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Nama Lengkap Murid</label>
                <input
                  type="text"
                  required
                  value={stNama}
                  onChange={(e) => setStNama(e.target.value)}
                  placeholder="Nama sesuai akta/rapor"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">NISN</label>
                  <input
                    type="text"
                    value={stNisn}
                    onChange={(e) => setStNisn(e.target.value)}
                    placeholder="015..."
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">NIS</label>
                  <input
                    type="text"
                    value={stNis}
                    onChange={(e) => setStNis(e.target.value)}
                    placeholder="2223..."
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Jenis Kelamin</label>
                  <select
                    value={stJk}
                    onChange={(e) => setStJk(e.target.value as 'L' | 'P')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Kelas / Rombel (Opsional)</label>
                  <select
                    value={stKelas}
                    onChange={(e) => setStKelas(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Belum Terdaftar di Kelas --</option>
                    {classes.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.nama_kelas}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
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
                  {savingModal ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

