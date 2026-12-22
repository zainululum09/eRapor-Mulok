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
import { apiRequest } from '../api';
import { askConfirm, hideLoading, reportError, showLoading } from '../utils/notify';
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
} from '../types';
import {
  DEFAULT_CAPAIAN_RANGES_CLIENT,
  DEFAULT_HURUF_OPTIONS_CLIENT,
  DEFAULT_LEVEL_OPTIONS_CLIENT,
  capaianKurikulumMerdekaClient,
  formatNamaGelar,
} from '../utils/terbilang';
import { TablePagination } from './TablePagination';

export type CurriculumSection =
  | 'guru'
  | 'siswa'
  | 'kelas'
  | 'pembelajaran'
  | 'mapel'
  | 'mapping'
  | 'predikat-kolom'
  | 'tanggal';

interface PageProps {
  section: CurriculumSection;
  onNotify: (msg: string, isError?: boolean) => void;
  onPeriodActivated?: () => void;
}

export const CurriculumPages: React.FC<PageProps> = ({ section, onNotify, onPeriodActivated }) => {
  switch (section) {
    case 'guru':
      return <DataGuruSection onNotify={onNotify} />;
    case 'siswa':
      return <DataSiswaSection onNotify={onNotify} />;
    case 'kelas':
      return <DataKelasSection onNotify={onNotify} />;
    case 'pembelajaran':
      return <DataPembelajaranSection onNotify={onNotify} />;
    case 'mapel':
      return <MataPelajaranSection onNotify={onNotify} />;
    case 'mapping':
      return <MappingRaporSection onNotify={onNotify} />;
    case 'predikat-kolom':
      return <PredikatKolomSection onNotify={onNotify} />;
    case 'tanggal':
      return <TanggalRaporSection onNotify={onNotify} onPeriodActivated={onPeriodActivated} />;
  }
};

/* 1. DATA GURU */
const DataGuruSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Modal Tambah / Edit Guru
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [namaGuru, setNamaGuru] = useState('');
  const [gelarGuru, setGelarGuru] = useState('');
  const [nipGuru, setNipGuru] = useState('');
  const [nuptkGuru, setNuptkGuru] = useState('');
  const [roleGuru, setRoleGuru] = useState<'guru' | 'wali_kelas'>('guru');
  const [savingModal, setSavingModal] = useState(false);

  const loadTeachers = async () => {
    const uList = await apiRequest<UserRecord[]>('/api/users');
    const activeTeachers = uList.filter((u) => u.is_active && u.role !== 'admin');
    setUsers(activeTeachers);
    setSelectedIds((prev) => prev.filter((id) => activeTeachers.some((u) => u._id === id)));
  };

  useEffect(() => {
    loadTeachers();
  }, []);

  const filteredTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.nama_lengkap.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.nip || '').includes(q) ||
        (u.nuptk || '').includes(q) ||
        (u.gelar || '').toLowerCase().includes(q)
    );
  }, [users, search]);

  const totalPages = Math.max(1, Math.ceil(filteredTeachers.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedTeachers = useMemo(
    () => filteredTeachers.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredTeachers, safePage, pageSize]
  );

  const allPageSelected = pagedTeachers.length > 0 && pagedTeachers.every((u) => selectedIds.includes(u._id));
  const toggleSelectAllPage = () => {
    const pageIds = pagedTeachers.map((u) => u._id);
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
    setNamaGuru('');
    setGelarGuru('');
    setNipGuru('');
    setNuptkGuru('');
    setRoleGuru('guru');
    setModalOpen(true);
  };

  const openEditModal = () => {
    if (selectedIds.length !== 1) return;
    const u = users.find((item) => item._id === selectedIds[0]);
    if (!u) return;
    setEditingId(u._id);
    setNamaGuru(u.nama_lengkap || '');
    setGelarGuru(u.gelar || '');
    setNipGuru(u.nip || '');
    setNuptkGuru(u.nuptk || '');
    setRoleGuru(u.role === 'wali_kelas' ? 'wali_kelas' : 'guru');
    setModalOpen(true);
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!namaGuru.trim()) return;
    setSavingModal(true);
    try {
      if (editingId) {
        await apiRequest(`/api/users/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify({
            nama_lengkap: namaGuru.trim(),
            gelar: gelarGuru.trim(),
            nip: nipGuru.trim(),
            nuptk: nuptkGuru.trim(),
            role: roleGuru,
          }),
        });
        onNotify('Data guru berhasil diperbarui.');
      } else {
        const created = await apiRequest<UserRecord>('/api/users', {
          method: 'POST',
          body: JSON.stringify({
            nama_lengkap: namaGuru.trim(),
            gelar: gelarGuru.trim(),
            nip: nipGuru.trim(),
            nuptk: nuptkGuru.trim(),
            role: roleGuru,
          }),
        });
        onNotify(`Guru non-Dapodik ditambahkan (username: ${created.username}).`);
      }
      setModalOpen(false);
      setSelectedIds([]);
      loadTeachers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan data guru.', true);
    } finally {
      setSavingModal(false);
    }
  };

  const handleDeactivateSelected = async () => {
    if (selectedIds.length === 0) return;
    try {
      await Promise.all(
        selectedIds.map((id) =>
          apiRequest(`/api/users/${id}`, {
            method: 'PUT',
            body: JSON.stringify({ is_active: false }),
          })
        )
      );
      onNotify(`${selectedIds.length} data guru berhasil dinonaktifkan.`);
      setSelectedIds([]);
      loadTeachers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menonaktifkan guru.', true);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">Daftar Guru &amp; Gelar Sarjana</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Gelar, NIP, dan NUPTK guru tampil pada pengesahan rapor. Centang tepat 1 baris lalu klik <strong>Edit</strong> untuk memperbarui data guru melalui modal.
          </p>
        </div>

        {/* Top Action Toolbar */}
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0c4a36] hover:bg-[#065f46] text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Tambah Guru
            </button>
            <button
              type="button"
              disabled={selectedIds.length !== 1}
              onClick={openEditModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#059669] hover:bg-[#047857] disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              title="Centang tepat 1 guru untuk mengedit"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={handleDeactivateSelected}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Power className="w-3.5 h-3.5" />
              Nonaktifkan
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
            placeholder="Cari nama guru, username, NIP/NUPTK..."
            className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white w-full lg:w-72"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
                <th className="px-3 py-3 w-11 text-center">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleSelectAllPage}
                    aria-label="Pilih semua guru di halaman ini"
                    className="rounded border-white/60 bg-white/90 text-[#0c4a36]"
                  />
                </th>
                <th className="px-4 py-3">Nama Lengkap</th>
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3 w-44">NIP</th>
                <th className="px-4 py-3 w-44">NUPTK</th>
                <th className="px-4 py-3 w-44">Gelar Sarjana</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {pagedTeachers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Tidak ada data guru aktif yang sesuai.
                  </td>
                </tr>
              ) : (
                pagedTeachers.map((u) => {
                  const checked = selectedIds.includes(u._id);
                  return (
                    <tr
                      key={u._id}
                      className={`transition-colors ${
                        checked ? 'bg-emerald-100/80' : 'odd:bg-white even:bg-slate-50/80 hover:bg-emerald-50/75'
                      }`}
                    >
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRow(u._id)}
                          aria-label={`Pilih ${u.nama_lengkap}`}
                          className="rounded border-slate-300 text-[#0c4a36]"
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">{formatNamaGelar(u.nama_lengkap, u.gelar)}</div>
                        <div className="text-xs text-slate-500">
                          {u.is_dapodik ? 'Sumber: Dapodik' : 'Guru Non-Dapodik'}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono-tabular text-xs text-slate-600">{u.username}</td>
                      <td className="px-4 py-2.5 font-mono-tabular text-xs text-slate-700">{u.nip || '-'}</td>
                      <td className="px-4 py-2.5 font-mono-tabular text-xs text-slate-700">{u.nuptk || '-'}</td>
                      <td className="px-4 py-2.5 text-xs text-slate-700">{u.gelar || '-'}</td>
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

      {/* Modal Tambah / Edit Guru */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-emerald-50/70">
              <h3 className="text-base font-bold text-slate-900">
                {editingId ? 'Edit Data Guru' : 'Tambah Guru Non-Dapodik'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-500 hover:bg-slate-200/70 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveModal} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Nama Lengkap (tanpa gelar)</label>
                  <input
                    type="text"
                    required
                    value={namaGuru}
                    onChange={(e) => setNamaGuru(e.target.value)}
                    placeholder="Contoh: AHMAD FAUZI"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Gelar Sarjana</label>
                  <input
                    type="text"
                    value={gelarGuru}
                    onChange={(e) => setGelarGuru(e.target.value)}
                    placeholder="S.Pd.I"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">NIP</label>
                  <input
                    type="text"
                    value={nipGuru}
                    onChange={(e) => setNipGuru(e.target.value)}
                    placeholder="NIP"
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">NUPTK</label>
                  <input
                    type="text"
                    value={nuptkGuru}
                    onChange={(e) => setNuptkGuru(e.target.value)}
                    placeholder="NUPTK"
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Peran</label>
                  <select
                    value={roleGuru}
                    onChange={(e) => setRoleGuru(e.target.value as 'guru' | 'wali_kelas')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="guru">Guru Pengampu</option>
                    <option value="wali_kelas">Wali Kelas</option>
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

/* 2. DATA SISWA (MURID) — DEFAULT SEMUA KELAS, URUT ABJAD */
const DataSiswaSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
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

  const openEditModal = () => {
    if (selectedIds.length !== 1) return;
    const st = students.find((s) => s._id === selectedIds[0]);
    if (!st) return;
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
            Menampilkan seluruh murid aktif secara berurutan abjad. Centang tepat 1 baris untuk mengedit data murid.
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
              disabled={selectedIds.length !== 1}
              onClick={openEditModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#059669] hover:bg-[#047857] disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              title="Centang tepat 1 murid untuk mengedit"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit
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

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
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
                <th className="px-4 py-3">Nama Murid</th>
                <th className="px-4 py-3 w-36">Kelas</th>
                <th className="px-4 py-3">NISN</th>
                <th className="px-4 py-3">NIS</th>
                <th className="px-4 py-3 text-center w-16">L/P</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {pagedStudents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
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

/* 3. DATA KELAS & WALI KELAS + POPUP ANGGOTA KELAS */
const DataKelasSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [teachers, setTeachers] = useState<UserRecord[]>([]);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [className, setClassName] = useState('');
  const [classTingkat, setClassTingkat] = useState(7);
  const [classWaliId, setClassWaliId] = useState('');
  const [savingModal, setSavingModal] = useState(false);

  // Modal Anggota Kelas
  const [membersClass, setMembersClass] = useState<ClassRecord | null>(null);
  const [membersList, setMembersList] = useState<StudentRecord[]>([]);
  const [unassignedList, setUnassignedList] = useState<StudentRecord[]>([]);
  const [membersTab, setMembersTab] = useState<'members' | 'unassigned'>('members');
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersSaving, setMembersSaving] = useState(false);
  const [membersSearch, setMembersSearch] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [membersPage, setMembersPage] = useState(1);
  const [membersPageSize, setMembersPageSize] = useState(25);

  const loadAll = async () => {
    const [cList, uList] = await Promise.all([
      apiRequest<ClassRecord[]>('/api/classes'),
      apiRequest<UserRecord[]>('/api/users'),
    ]);
    setClasses(cList);
    setTeachers(uList.filter((u) => u.is_active && u.role !== 'admin'));
    setSelectedIds((prev) => prev.filter((id) => cList.some((c) => c._id === id)));
  };

  useEffect(() => {
    loadAll();
  }, []);

  const filteredClasses = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return classes;
    return classes.filter(
      (c) =>
        c.nama_kelas.toLowerCase().includes(q) ||
        String(c.tingkat).includes(q) ||
        (c.wali_kelas_id?.nama_lengkap || '').toLowerCase().includes(q)
    );
  }, [classes, search]);

  const totalPages = Math.max(1, Math.ceil(filteredClasses.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedClasses = useMemo(
    () => filteredClasses.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredClasses, safePage, pageSize]
  );

  const allPageSelected = pagedClasses.length > 0 && pagedClasses.every((c) => selectedIds.includes(c._id));
  const toggleSelectAllPage = () => {
    const pageIds = pagedClasses.map((c) => c._id);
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
    setClassName('');
    setClassTingkat(7);
    setClassWaliId('');
    setModalOpen(true);
  };

  const openEditModal = () => {
    if (selectedIds.length !== 1) return;
    const cls = classes.find((c) => c._id === selectedIds[0]);
    if (!cls) return;
    setEditingId(cls._id);
    setClassName(cls.nama_kelas);
    setClassTingkat(cls.tingkat);
    setClassWaliId(cls.wali_kelas_id?._id || '');
    setModalOpen(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!className.trim()) return;
    setSavingModal(true);
    try {
      if (editingId) {
        await apiRequest(`/api/classes/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify({
            nama_kelas: className.trim(),
            tingkat: classTingkat,
            wali_kelas_id: classWaliId || null,
          }),
        });
        onNotify('Data kelas berhasil diperbarui.');
      } else {
        await apiRequest('/api/classes', {
          method: 'POST',
          body: JSON.stringify({
            nama_kelas: className.trim(),
            tingkat: classTingkat,
            wali_kelas_id: classWaliId || null,
          }),
        });
        onNotify('Kelas baru ditambahkan.');
      }
      setModalOpen(false);
      setSelectedIds([]);
      loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan kelas.', true);
    } finally {
      setSavingModal(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    const confirmed = await askConfirm({
      title: 'Hapus Kelas Terpilih?',
      message: `Sebanyak ${selectedIds.length} kelas akan dihapus dari daftar aktif. Lanjutkan?`,
      okLabel: 'Ya, Hapus',
      danger: true,
    });
    if (!confirmed) return;
    showLoading('Menghapus kelas...');
    try {
      await Promise.all(selectedIds.map((id) => apiRequest(`/api/classes/${id}`, { method: 'DELETE' })));
      onNotify(`${selectedIds.length} kelas berhasil dihapus.`);
      setSelectedIds([]);
      loadAll();
    } catch (err) {
      reportError('Gagal Menghapus Kelas', err instanceof Error ? err.message : 'Gagal menghapus kelas.');
    } finally {
      hideLoading();
    }
  };

  // --- ANGGOTA KELAS MODAL HANDLERS ---
  const fetchClassMembers = async (classId: string) => {
    setMembersLoading(true);
    try {
      const res = await apiRequest<{
        classInfo: ClassRecord;
        members: StudentRecord[];
        unassigned: StudentRecord[];
      }>(`/api/classes/${classId}/members`);
      setMembersClass(res.classInfo);
      setMembersList(res.members);
      setUnassignedList(res.unassigned);
      setSelectedMemberIds([]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat anggota kelas.', true);
    } finally {
      setMembersLoading(false);
    }
  };

  const openMembersModal = (cls: ClassRecord) => {
    setMembersClass(cls);
    setMembersTab('members');
    setMembersSearch('');
    setSelectedMemberIds([]);
    setMembersPage(1);
    fetchClassMembers(cls._id);
  };

  const activeMemberSource = membersTab === 'members' ? membersList : unassignedList;
  const filteredModalStudents = useMemo(() => {
    const q = membersSearch.trim().toLowerCase();
    if (!q) return activeMemberSource;
    return activeMemberSource.filter(
      (s) =>
        s.nama.toLowerCase().includes(q) ||
        (s.nisn || '').toLowerCase().includes(q) ||
        (s.nis || '').toLowerCase().includes(q)
    );
  }, [activeMemberSource, membersSearch]);

  const totalModalPages = Math.max(1, Math.ceil(filteredModalStudents.length / membersPageSize));
  const safeModalPage = Math.min(membersPage, totalModalPages);
  const pagedModalStudents = useMemo(
    () => filteredModalStudents.slice((safeModalPage - 1) * membersPageSize, safeModalPage * membersPageSize),
    [filteredModalStudents, safeModalPage, membersPageSize]
  );

  const allModalPageSelected =
    pagedModalStudents.length > 0 && pagedModalStudents.every((s) => selectedMemberIds.includes(s._id));
  const toggleModalSelectAllPage = () => {
    const pageIds = pagedModalStudents.map((s) => s._id);
    if (allModalPageSelected) {
      setSelectedMemberIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedMemberIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };
  const toggleModalRow = (id: string) => {
    setSelectedMemberIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleRemoveFromClass = async () => {
    if (!membersClass || selectedMemberIds.length === 0) return;
    setMembersSaving(true);
    try {
      const res = await apiRequest<{ message: string }>(`/api/classes/${membersClass._id}/members/remove`, {
        method: 'POST',
        body: JSON.stringify({ studentIds: selectedMemberIds }),
      });
      onNotify(res.message);
      await Promise.all([fetchClassMembers(membersClass._id), loadAll()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengeluarkan murid dari kelas.', true);
    } finally {
      setMembersSaving(false);
    }
  };

  const handleAddToClass = async () => {
    if (!membersClass || selectedMemberIds.length === 0) return;
    setMembersSaving(true);
    try {
      const res = await apiRequest<{ message: string }>(`/api/classes/${membersClass._id}/members/add`, {
        method: 'POST',
        body: JSON.stringify({ studentIds: selectedMemberIds }),
      });
      onNotify(res.message);
      await Promise.all([fetchClassMembers(membersClass._id), loadAll()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambahkan murid ke kelas.', true);
    } finally {
      setMembersSaving(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200">
        <h2 className="text-base font-bold text-slate-900">Data Kelas &amp; Penetapan Wali Kelas</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Centang 1 baris lalu klik <strong>Edit</strong> untuk menetapkan Wali Kelas. Klik <strong>Lihat Anggota</strong> untuk mengelola murid per rombel tanpa menghapus data murid dari database.
        </p>
      </div>

      {/* Top Action Toolbar */}
      <div className="px-6 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0c4a36] hover:bg-[#065f46] text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Kelas
          </button>
          <button
            type="button"
            disabled={selectedIds.length !== 1}
            onClick={openEditModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#059669] hover:bg-[#047857] disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit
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
          placeholder="Cari nama kelas atau wali kelas..."
          className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white w-full sm:w-64"
        />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
              <th className="px-3 py-3 w-11 text-center">
                <input
                  type="checkbox"
                  checked={allPageSelected}
                  onChange={toggleSelectAllPage}
                  aria-label="Pilih semua kelas di halaman ini"
                  className="rounded border-white/60 bg-white/90 text-[#0c4a36]"
                />
              </th>
              <th className="px-4 py-3">Nama Kelas</th>
              <th className="px-4 py-3 w-24 text-center">Tingkat</th>
              <th className="px-4 py-3 w-28 text-center">Jumlah Murid</th>
              <th className="px-4 py-3 min-w-[220px]">Wali Kelas</th>
              <th className="px-4 py-3 w-44 text-center">Anggota Kelas</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80">
            {pagedClasses.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  Tidak ada data kelas yang sesuai.
                </td>
              </tr>
            ) : (
              pagedClasses.map((cls) => {
                const checked = selectedIds.includes(cls._id);
                return (
                  <tr
                    key={cls._id}
                    className={`transition-colors ${
                      checked ? 'bg-emerald-100/80' : 'odd:bg-white even:bg-slate-50/80 hover:bg-emerald-50/75'
                    }`}
                  >
                    <td className="px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleRow(cls._id)}
                        aria-label={`Pilih ${cls.nama_kelas}`}
                        className="rounded border-slate-300 text-[#0c4a36]"
                      />
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{cls.nama_kelas}</td>
                    <td className="px-4 py-2.5 text-center font-mono-tabular text-slate-700">{cls.tingkat}</td>
                    <td className="px-4 py-2.5 text-center font-mono-tabular text-slate-700">{cls.studentCount ?? 0}</td>
                    <td className="px-4 py-2.5 text-slate-800">
                      {cls.wali_kelas_id ? (
                        formatNamaGelar(cls.wali_kelas_id.nama_lengkap, cls.wali_kelas_id.gelar)
                      ) : (
                        <span className="text-slate-400 italic">Belum Ditentukan</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => openMembersModal(cls)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold rounded-md whitespace-nowrap transition-colors"
                      >
                        <Users className="w-3.5 h-3.5" />
                        Lihat Anggota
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
        totalItems={filteredClasses.length}
        currentPage={safePage}
        pageSize={pageSize}
        onPageChange={setCurrentPage}
        onPageSizeChange={setPageSize}
        itemLabel="kelas"
      />

      {/* Modal Tambah / Edit Kelas */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-emerald-50/70">
              <h3 className="text-base font-bold text-slate-900">
                {editingId ? 'Edit Data Kelas' : 'Tambah Kelas Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-500 hover:bg-slate-200/70 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveClass} className="p-6 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Nama Kelas</label>
                  <input
                    type="text"
                    required
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    placeholder="Contoh: 7 A"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Tingkat</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={classTingkat}
                    onChange={(e) => setClassTingkat(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Wali Kelas (Opsional)</label>
                <select
                  value={classWaliId}
                  onChange={(e) => setClassWaliId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Belum Ditentukan --</option>
                  {teachers.map((t) => (
                    <option key={t._id} value={t._id}>
                      {formatNamaGelar(t.nama_lengkap, t.gelar)}
                    </option>
                  ))}
                </select>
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

      {/* Modal Lihat & Kelola Anggota Kelas */}
      {membersClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMembersClass(null)} />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-4xl bg-white border border-slate-200 rounded-xl shadow-xl flex flex-col max-h-[90vh] overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-emerald-50/70">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Anggota Kelas {membersClass.nama_kelas} (Tingkat {membersClass.tingkat})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Wali Kelas:{' '}
                  {membersClass.wali_kelas_id
                    ? formatNamaGelar(membersClass.wali_kelas_id.nama_lengkap, membersClass.wali_kelas_id.gelar)
                    : 'Belum Ditentukan'}
                  {' · '}Mengeluarkan murid dari kelas tidak akan menghapus data murid dari database.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMembersClass(null)}
                aria-label="Tutup modal anggota kelas"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tab & Toolbar */}
            <div className="px-6 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMembersTab('members');
                      setSelectedMemberIds([]);
                      setMembersPage(1);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      membersTab === 'members'
                        ? 'bg-[#0c4a36] text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Anggota Kelas ({membersList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMembersTab('unassigned');
                      setSelectedMemberIds([]);
                      setMembersPage(1);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      membersTab === 'unassigned'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Tambah Anggota ({unassignedList.length})
                  </button>
                </div>

                {membersTab === 'members' ? (
                  <button
                    type="button"
                    disabled={selectedMemberIds.length === 0 || membersSaving}
                    onClick={handleRemoveFromClass}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                  >
                    <UserMinus className="w-3.5 h-3.5" />
                    {membersSaving ? 'Memproses...' : 'Keluarkan dari Kelas'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={selectedMemberIds.length === 0 || membersSaving}
                    onClick={handleAddToClass}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {membersSaving ? 'Memproses...' : 'Tambahkan ke Kelas'}
                  </button>
                )}

                {selectedMemberIds.length > 0 && (
                  <span className="text-xs font-medium text-emerald-700">{selectedMemberIds.length} dipilih</span>
                )}
              </div>

              <input
                type="search"
                value={membersSearch}
                onChange={(e) => {
                  setMembersSearch(e.target.value);
                  setMembersPage(1);
                }}
                placeholder="Cari nama murid, NISN, atau NIS..."
                className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white w-full lg:w-64"
              />
            </div>

            <div className="flex-1 overflow-y-auto">
              {membersLoading ? (
                <div className="p-10 text-center text-sm text-slate-500">Memuat daftar murid...</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
                        <th className="px-3 py-3 w-11 text-center">
                          <input
                            type="checkbox"
                            checked={allModalPageSelected}
                            onChange={toggleModalSelectAllPage}
                            aria-label="Pilih semua murid di halaman ini"
                            className="rounded border-white/60 bg-white/90 text-[#0c4a36]"
                          />
                        </th>
                        <th className="px-3 py-3 w-12 text-center">No</th>
                        <th className="px-4 py-3">Nama Murid</th>
                        <th className="px-4 py-3 w-36">NISN</th>
                        <th className="px-4 py-3 w-32">NIS</th>
                        <th className="px-4 py-3 w-16 text-center">L/P</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80">
                      {pagedModalStudents.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                            {membersTab === 'members'
                              ? 'Belum ada murid yang terdaftar pada kelas ini.'
                              : 'Semua murid aktif sudah terdaftar pada rombel/kelas.'}
                          </td>
                        </tr>
                      ) : (
                        pagedModalStudents.map((st, idx) => {
                          const checked = selectedMemberIds.includes(st._id);
                          const rowNum = (safeModalPage - 1) * membersPageSize + idx + 1;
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
                                  onChange={() => toggleModalRow(st._id)}
                                  aria-label={`Pilih ${st.nama}`}
                                  className="rounded border-slate-300 text-[#0c4a36]"
                                />
                              </td>
                              <td className="px-3 py-2.5 text-center font-mono-tabular text-slate-500">{rowNum}</td>
                              <td className="px-4 py-2.5 font-medium text-slate-900">{st.nama}</td>
                              <td className="px-4 py-2.5 font-mono-tabular text-slate-700">{st.nisn || '-'}</td>
                              <td className="px-4 py-2.5 font-mono-tabular text-slate-700">{st.nis || '-'}</td>
                              <td className="px-4 py-2.5 text-center text-slate-700">{st.jk}</td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {!membersLoading && filteredModalStudents.length > 0 && (
              <TablePagination
                totalItems={filteredModalStudents.length}
                currentPage={safeModalPage}
                pageSize={membersPageSize}
                onPageChange={setMembersPage}
                onPageSizeChange={setMembersPageSize}
                itemLabel="murid"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};

/* 4. DATA PEMBELAJARAN (TABEL GURU + TOOLBAR PENUGASAN + CHECKLIST MODAL) */
interface DraftAssignment {
  mapel_id: string;
  kelas_id: string;
}

const DataPembelajaranSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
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

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
                <th className="px-3 py-3 w-12 text-center">No</th>
                <th className="px-4 py-3 min-w-[220px]">Nama Guru</th>
                <th className="px-4 py-3 w-40">NIP / NUPTK</th>
                <th className="px-4 py-3">Mata Pelajaran &amp; Kelas yang Diampu</th>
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

/* 5. MATA PELAJARAN (MODAL POPUP TAMBAH & EDIT + TABEL TANPA KOLOM AKSI) */
const MataPelajaranSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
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

  const openEditModal = () => {
    if (selectedIds.length !== 1) return;
    const s = subjects.find((item) => item._id === selectedIds[0]);
    if (!s) return;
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
            Kelola mata pelajaran reguler, Muatan Lokal (Mulok), serta sub-mapel menggunakan modal. Centang 1 baris untuk mengedit.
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
              disabled={selectedIds.length !== 1}
              onClick={openEditModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#059669] hover:bg-[#047857] disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              title="Centang tepat 1 mata pelajaran untuk mengedit"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit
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

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
                <th className="px-3 py-3 w-11 text-center">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleSelectAllPage}
                    aria-label="Pilih semua mata pelajaran di halaman ini"
                    className="rounded border-white/60 bg-white/90 text-[#0c4a36]"
                  />
                </th>
                <th className="px-4 py-3">Mata Pelajaran</th>
                <th className="px-4 py-3 w-36">Kelompok</th>
                <th className="px-4 py-3 w-28">Format</th>
                <th className="px-4 py-3 w-24 text-center">KKM</th>
                <th className="px-4 py-3">Sub-Mapel</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {pagedSubjects.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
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

/* 6. DATA MAPPING RAPOR (DRAG & DROP REORDERING + KELOMPOK OPSIONAL) */
const MappingRaporSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const loadSubjects = async () => {
    const list = await apiRequest<SubjectRecord[]>('/api/subjects');
    setSubjects([...list].sort((a, b) => (a.urutan ?? 99) - (b.urutan ?? 99)));
  };

  useEffect(() => {
    loadSubjects();
  }, []);

  const handleDragStart = (index: number, e: React.DragEvent<HTMLTableRowElement>) => {
    setDragIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleDragOver = (index: number, e: React.DragEvent<HTMLTableRowElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDrop = (targetIndex: number, e: React.DragEvent<HTMLTableRowElement>) => {
    e.preventDefault();
    const sourceIndex = dragIndex ?? Number(e.dataTransfer.getData('text/plain'));
    setDragIndex(null);
    setDragOverIndex(null);
    if (Number.isNaN(sourceIndex) || sourceIndex === targetIndex || sourceIndex < 0 || sourceIndex >= subjects.length) {
      return;
    }
    const next = [...subjects];
    const [moved] = next.splice(sourceIndex, 1);
    next.splice(targetIndex, 0, moved);
    setSubjects(next.map((s, idx) => ({ ...s, urutan: idx + 1 })));
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleSaveMapping = async () => {
    setSaving(true);
    try {
      const items = subjects.map((s, idx) => ({
        _id: s._id,
        urutan: Number(s.urutan || idx + 1),
        kelompok: s.kelompok || '',
      }));
      const updated = await apiRequest<SubjectRecord[]>('/api/subjects/mapping/bulk', {
        method: 'PUT',
        body: JSON.stringify({ items }),
      });
      setSubjects([...updated].sort((a, b) => (a.urutan ?? 99) - (b.urutan ?? 99)));
      onNotify('Urutan dan pengelompokan mata pelajaran di rapor berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan mapping rapor.', true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">Data Mapping Rapor (Drag &amp; Drop Urutan &amp; Kelompok)</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Seret baris mata pelajaran untuk mengatur urutan tampil pada PDF rapor. Pilih <strong>Tanpa Kelompok</strong> jika rapor tidak memakai pemisah Kelompok A/B/C.
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleSaveMapping}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Menyimpan...' : 'Simpan Mapping Rapor'}
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
              <th className="px-3 py-3 w-12 text-center">Seret</th>
              <th className="px-4 py-3 w-24">Urutan</th>
              <th className="px-4 py-3">Mata Pelajaran</th>
              <th className="px-4 py-3 w-36">Jenis</th>
              <th className="px-4 py-3 w-64">Kelompok Rapor (Opsional)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80">
            {subjects.map((s, idx) => {
              const isDragging = dragIndex === idx;
              const isDragOver = dragOverIndex === idx && dragIndex !== idx;
              return (
                <tr
                  key={s._id}
                  draggable
                  onDragStart={(e) => handleDragStart(idx, e)}
                  onDragOver={(e) => handleDragOver(idx, e)}
                  onDrop={(e) => handleDrop(idx, e)}
                  onDragEnd={handleDragEnd}
                  className={`transition-colors cursor-grab active:cursor-grabbing ${
                    isDragging
                      ? 'opacity-50 bg-emerald-100'
                      : isDragOver
                      ? 'bg-emerald-100/80 outline outline-2 -outline-offset-2 outline-[#0c4a36]'
                      : 'odd:bg-white even:bg-slate-50/80 hover:bg-emerald-50/75'
                  }`}
                >
                  <td className="px-3 py-2.5 text-center text-slate-400 hover:text-[#0c4a36]">
                    <GripVertical className="w-4 h-4 mx-auto" />
                  </td>
                  <td className="px-4 py-2.5">
                    <input
                      type="number"
                      min={1}
                      value={s.urutan ?? idx + 1}
                      onChange={(e) => {
                        const val = Number(e.target.value || 1);
                        setSubjects((prev) => prev.map((row) => (row._id === s._id ? { ...row, urutan: val } : row)));
                      }}
                      className="w-16 px-2 py-1 text-xs text-center font-mono-tabular border border-slate-300 rounded-md bg-white"
                    />
                  </td>
                  <td className="px-4 py-2.5 font-medium text-slate-900">
                    {s.nama_mapel}
                    {s.kode_mapel && (
                      <span className="ml-2 text-xs font-mono-tabular text-slate-400">({s.kode_mapel})</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-600">
                    {s.is_mulok || s.kelompok === 'Mulok' ? 'Muatan Lokal' : 'Reguler'}
                  </td>
                  <td className="px-4 py-2.5">
                    <select
                      value={s.kelompok || ''}
                      onChange={(e) => {
                        const nextKelompok = e.target.value as SubjectGroup;
                        setSubjects((prev) =>
                          prev.map((row) => (row._id === s._id ? { ...row, kelompok: nextKelompok } : row))
                        );
                      }}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                    >
                      <option value="">Tanpa Kelompok</option>
                      <option value="A">Kelompok A</option>
                      <option value="B">Kelompok B</option>
                      <option value="C">Kelompok C</option>
                      <option value="Mulok">Mulok (Muatan Lokal)</option>
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* 7. TANGGAL RAPOR (PERIODE, TAHUN AJARAN, TITIMANGSA & KEPSEK) */
const TanggalRaporSection: React.FC<{
  onNotify: (m: string, e?: boolean) => void;
  onPeriodActivated?: () => void;
}> = ({ onNotify, onPeriodActivated }) => {
  const [periods, setPeriods] = useState<PeriodRecord[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [periodModalOpen, setPeriodModalOpen] = useState(false);
  const [editingPeriodId, setEditingPeriodId] = useState<string | null>(null);
  const [tahunAjaran, setTahunAjaran] = useState('2026/2027');
  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>('Ganjil');
  const [type, setType] = useState<'STS' | 'ASAS'>('STS');
  const [pTitimangsa, setPTitimangsa] = useState('');
  const [savingPeriod, setSavingPeriod] = useState(false);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [deletingPeriod, setDeletingPeriod] = useState<PeriodRecord | null>(null);
  const [deletingSaving, setDeletingSaving] = useState(false);

  const [tempatCetak, setTempatCetak] = useState('');
  const [titimangsa, setTitimangsa] = useState('');
  const [namaKepsek, setNamaKepsek] = useState('');
  const [gelarKepsek, setGelarKepsek] = useState('');
  const [nipKepsek, setNipKepsek] = useState('');
  const [nuptkKepsek, setNuptkKepsek] = useState('');

  const loadData = async () => {
    const [pList, s] = await Promise.all([
      apiRequest<PeriodRecord[]>('/api/periods'),
      apiRequest<SchoolSetting>('/api/settings'),
    ]);
    setPeriods(pList);
    setTempatCetak(s.tempat_cetak || '');
    setTitimangsa(s.titimangsa || '');
    setNamaKepsek(s.nama_kepsek || '');
    setGelarKepsek(s.gelar_kepsek || '');
    setNipKepsek(s.nip_kepsek || '');
    setNuptkKepsek(s.nuptk_kepsek || '');
  };

  useEffect(() => {
    loadData();
  }, []);

  const totalPages = Math.max(1, Math.ceil(periods.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedPeriods = useMemo(
    () => periods.slice((safePage - 1) * pageSize, safePage * pageSize),
    [periods, safePage, pageSize]
  );

  const openAddPeriodModal = () => {
    const active = periods.find((p) => p.is_active) || periods[0];
    setEditingPeriodId(null);
    setTahunAjaran(active?.tahun_ajaran || '2026/2027');
    setSemester('Ganjil');
    setType('STS');
    setPTitimangsa('');
    setPeriodModalOpen(true);
  };

  const openEditPeriodModal = (p: PeriodRecord) => {
    setEditingPeriodId(p._id);
    setTahunAjaran(p.tahun_ajaran);
    setSemester(p.semester);
    setType(p.type);
    setPTitimangsa(p.titimangsa || '');
    setPeriodModalOpen(true);
  };

  const handleSavePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPeriod(true);
    try {
      if (editingPeriodId) {
        await apiRequest(`/api/periods/${editingPeriodId}`, {
          method: 'PUT',
          body: JSON.stringify({ tahun_ajaran: tahunAjaran, semester, type, titimangsa: pTitimangsa }),
        });
        onNotify('Data periode Tahun Ajaran berhasil diperbarui.');
      } else {
        await apiRequest('/api/periods', {
          method: 'POST',
          body: JSON.stringify({ tahun_ajaran: tahunAjaran, semester, type, titimangsa: pTitimangsa }),
        });
        onNotify('Periode Tahun Ajaran baru ditambahkan.');
      }
      setPeriodModalOpen(false);
      await loadData();
      onPeriodActivated?.();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan data periode.', true);
    } finally {
      setSavingPeriod(false);
    }
  };

  const handleActivatePeriod = async (id: string) => {
    setActivatingId(id);
    try {
      await apiRequest(`/api/periods/${id}/activate`, { method: 'POST' });
      onNotify('Periode aktif berhasil diubah.');
      await loadData();
      onPeriodActivated?.();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengaktifkan periode.', true);
    } finally {
      setActivatingId(null);
    }
  };

  const handleConfirmDeletePeriod = async () => {
    if (!deletingPeriod) return;
    setDeletingSaving(true);
    try {
      await apiRequest(`/api/periods/${deletingPeriod._id}`, { method: 'DELETE' });
      onNotify('Periode berhasil dihapus.');
      setDeletingPeriod(null);
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus periode.', true);
    } finally {
      setDeletingSaving(false);
    }
  };

  const handleSaveAcademicSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          tempat_cetak: tempatCetak,
          titimangsa,
          nama_kepsek: namaKepsek,
          gelar_kepsek: gelarKepsek,
          nip_kepsek: nipKepsek,
          nuptk_kepsek: nuptkKepsek,
        }),
      });
      onNotify('Titimangsa cetak & identitas Kepala Sekolah berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan cetak.', true);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSaveAcademicSettings} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">Titimangsa Cetak &amp; Identitas Kepala Sekolah</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Tempat Cetak</label>
            <input
              type="text"
              value={tempatCetak}
              onChange={(e) => setTempatCetak(e.target.value)}
              placeholder="Contoh: Ciomas"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Tanggal Titimangsa Default</label>
            <input
              type="text"
              value={titimangsa}
              onChange={(e) => setTitimangsa(e.target.value)}
              placeholder="Contoh: 20 Oktober 2025"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Pratinjau Titimangsa</label>
            <div className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700">
              {tempatCetak}, {titimangsa}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Nama Kepala Sekolah</label>
            <input
              type="text"
              value={namaKepsek}
              onChange={(e) => setNamaKepsek(e.target.value)}
              placeholder="Contoh: ADE IRAWAN"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Gelar Sarjana Kepsek</label>
            <input
              type="text"
              value={gelarKepsek}
              onChange={(e) => setGelarKepsek(e.target.value)}
              placeholder="Contoh: S.Pd.I"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">NIP &amp; NUPTK Kepala Sekolah</label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={nipKepsek}
                onChange={(e) => setNipKepsek(e.target.value)}
                placeholder="NIP (jika ada)"
                className="w-full px-2.5 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={nuptkKepsek}
                onChange={(e) => setNuptkKepsek(e.target.value)}
                placeholder="NUPTK"
                className="w-full px-2.5 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
              />
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Jika NIP kosong, rapor PDF otomatis menampilkan NUPTK.
            </div>
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] text-white text-sm font-semibold rounded-lg whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            Simpan Pengaturan Cetak
          </button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">Manajemen Periode &amp; Riwayat Tahun Ajaran</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Periode STS Ganjil, ASAS Ganjil, STS Genap, dan ASAS Genap otomatis disiapkan saat sinkronisasi Dapodik. Atur tanggal rapor atau ubah periode langsung melalui tombol aksi.
            </p>
          </div>
          <button
            type="button"
            onClick={openAddPeriodModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0c4a36] hover:bg-[#065f46] text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Periode
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
                <th className="px-4 py-3">Tahun Ajaran</th>
                <th className="px-4 py-3">Semester</th>
                <th className="px-4 py-3">Jenis Rapor</th>
                <th className="px-4 py-3">Tanggal / Titimangsa Rapor</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right w-56">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {pagedPeriods.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Belum ada data periode. Klik Tambah Periode atau lakukan sinkronisasi Dapodik.
                  </td>
                </tr>
              ) : (
                pagedPeriods.map((p) => (
                  <tr
                    key={p._id}
                    className={`transition-colors ${
                      p.is_active ? 'bg-emerald-50/70' : 'odd:bg-white even:bg-slate-50/80 hover:bg-emerald-50/50'
                    }`}
                  >
                    <td className="px-4 py-3 font-mono-tabular font-semibold text-slate-900">{p.tahun_ajaran}</td>
                    <td className="px-4 py-3 text-slate-700">{p.semester}</td>
                    <td className="px-4 py-3 font-medium text-slate-800">{p.type}</td>
                    <td className="px-4 py-3">
                      {p.titimangsa ? (
                        <span className="text-slate-700">{p.titimangsa}</span>
                      ) : (
                        <span className="text-xs text-amber-700">Belum diatur</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium">
                      {p.is_active ? (
                        <span className="text-emerald-700 font-semibold">Periode Aktif</span>
                      ) : (
                        <span className="text-slate-500">Arsip / Non-aktif</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {!p.is_active && (
                          <button
                            type="button"
                            disabled={activatingId === p._id}
                            onClick={() => handleActivatePeriod(p._id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white text-xs font-semibold rounded-md whitespace-nowrap transition-colors"
                          >
                            <Check className="w-3.5 h-3.5" />
                            {activatingId === p._id ? 'Mengaktifkan...' : 'Aktifkan'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditPeriodModal(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-md whitespace-nowrap transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[#0c4a36]" />
                          Edit
                        </button>
                        {!p.is_active && (
                          <button
                            type="button"
                            onClick={() => setDeletingPeriod(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-rose-200 hover:bg-rose-50 text-rose-600 text-xs font-semibold rounded-md whitespace-nowrap transition-colors"
                            title="Hapus periode"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          totalItems={periods.length}
          currentPage={safePage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="periode"
        />
      </div>

      {/* Modal Tambah / Edit Periode */}
      {periodModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-emerald-50/70">
              <h3 className="text-base font-bold text-slate-900">
                {editingPeriodId ? 'Edit Periode Tahun Ajaran' : 'Tambah Periode Tahun Ajaran'}
              </h3>
              <button
                type="button"
                onClick={() => setPeriodModalOpen(false)}
                className="p-1.5 text-slate-500 hover:bg-slate-200/70 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSavePeriod} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Tahun Ajaran</label>
                <input
                  type="text"
                  value={tahunAjaran}
                  onChange={(e) => setTahunAjaran(e.target.value)}
                  placeholder="2026/2027"
                  required
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Semester</label>
                  <select
                    value={semester}
                    onChange={(e) => setSemester(e.target.value as 'Ganjil' | 'Genap')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Jenis Rapor</label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as 'STS' | 'ASAS')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="STS">STS (Tengah Semester)</option>
                    <option value="ASAS">ASAS (Akhir Semester / Mulok)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Tanggal / Titimangsa Rapor</label>
                <input
                  type="text"
                  value={pTitimangsa}
                  onChange={(e) => setPTitimangsa(e.target.value)}
                  placeholder="Contoh: 20 Oktober 2026"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setPeriodModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingPeriod}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingPeriod ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Periode */}
      {deletingPeriod && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">Hapus Periode Rapor?</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Anda akan menghapus periode{' '}
                <strong>
                  {deletingPeriod.tahun_ajaran} · {deletingPeriod.semester} ({deletingPeriod.type})
                </strong>
                . Pastikan tidak ada data nilai yang masih dibutuhkan pada periode tersebut.
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingPeriod(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingSaving}
                onClick={handleConfirmDeletePeriod}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300 text-white text-xs font-semibold rounded-lg"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingSaving ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* 8. PENGATURAN PREDIKAT CAPAIAN KOMPETENSI & LEBAR KOLOM RAPOR STS */
const PredikatKolomSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [ranges, setRanges] = useState<CapaianRange[]>(DEFAULT_CAPAIAN_RANGES_CLIENT.map((r) => ({ ...r })));
  const [selectedRangeIndices, setSelectedRangeIndices] = useState<number[]>([]);
  const [colTerbilangPct, setColTerbilangPct] = useState<number>(31);
  const [colCapaianPct, setColCapaianPct] = useState<number>(26);
  const [hurufOptions, setHurufOptions] = useState<string[]>([...DEFAULT_HURUF_OPTIONS_CLIENT]);
  const [levelOptions, setLevelOptions] = useState<string[]>([...DEFAULT_LEVEL_OPTIONS_CLIENT]);
  const [newHurufItem, setNewHurufItem] = useState('');
  const [newLevelItem, setNewLevelItem] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingRanges, setSavingRanges] = useState(false);
  const [savingCols, setSavingCols] = useState(false);
  const [savingOptions, setSavingOptions] = useState(false);
  const [testScore, setTestScore] = useState<string>('82');

  useEffect(() => {
    apiRequest<SchoolSetting>('/api/settings')
      .then((s) => {
        if (Array.isArray(s.capaian_ranges) && s.capaian_ranges.length > 0) {
          setRanges([...s.capaian_ranges].sort((a, b) => Number(b.min) - Number(a.min)));
        }
        if (typeof s.pdf_col_terbilang_pct === 'number') {
          setColTerbilangPct(s.pdf_col_terbilang_pct);
        }
        if (typeof s.pdf_col_capaian_pct === 'number') {
          setColCapaianPct(s.pdf_col_capaian_pct);
        }
        if (Array.isArray(s.huruf_options) && s.huruf_options.length > 0) {
          setHurufOptions(s.huruf_options);
        }
        if (Array.isArray(s.level_options) && s.level_options.length > 0) {
          setLevelOptions(s.level_options);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleSaveRanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ranges.length < 2) {
      onNotify('Minimal harus ada 2 predikat Capaian Kompetensi.', true);
      return;
    }
    for (const r of ranges) {
      if (!r.label.trim()) {
        onNotify('Semua nama predikat Capaian Kompetensi wajib diisi.', true);
        return;
      }
      if (Number.isNaN(Number(r.min)) || Number.isNaN(Number(r.max)) || r.min < 0 || r.max > 100 || r.min > r.max) {
        onNotify(`Rentang nilai untuk "${r.label}" harus 0–100 dengan Min <= Max.`, true);
        return;
      }
    }
    setSavingRanges(true);
    try {
      const updated = await apiRequest<SchoolSetting>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ capaian_ranges: ranges }),
      });
      if (Array.isArray(updated.capaian_ranges)) {
        setRanges([...updated.capaian_ranges].sort((a, b) => Number(b.min) - Number(a.min)));
      }
      onNotify('Pengaturan range predikat Capaian Kompetensi berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan range predikat.', true);
    } finally {
      setSavingRanges(false);
    }
  };

  const handleResetRanges = () => {
    setRanges(DEFAULT_CAPAIAN_RANGES_CLIENT.map((r) => ({ ...r })));
    setSelectedRangeIndices([]);
  };

  const handleDeleteSelectedRanges = () => {
    if (selectedRangeIndices.length === 0) return;
    const remaining = ranges.filter((_, i) => !selectedRangeIndices.includes(i));
    if (remaining.length < 2) {
      onNotify('Minimal harus tersisa 2 predikat Capaian Kompetensi.', true);
      return;
    }
    setRanges(remaining);
    setSelectedRangeIndices([]);
  };

  const colNoPct = 5;
  const colNilaiPct = 11;
  const safeTerbilang = Number.isFinite(colTerbilangPct) ? colTerbilangPct : 0;
  const safeCapaian = Number.isFinite(colCapaianPct) ? colCapaianPct : 0;
  const colMapelPct = 100 - colNoPct - colNilaiPct - safeTerbilang - safeCapaian;
  const isColWidthValid =
    safeTerbilang >= 10 &&
    safeTerbilang <= 50 &&
    safeCapaian >= 10 &&
    safeCapaian <= 50 &&
    colMapelPct >= 15;

  const handleSaveColumnWidths = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isColWidthValid) {
      onNotify(
        'Pastikan Terbilang dan Capaian masing-masing 10%–50%, serta total keduanya maksimal 69% agar kolom Mata Pelajaran minimal 15%.',
        true
      );
      return;
    }
    setSavingCols(true);
    try {
      const updated = await apiRequest<SchoolSetting>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          pdf_col_terbilang_pct: Math.round(safeTerbilang),
          pdf_col_capaian_pct: Math.round(safeCapaian),
        }),
      });
      if (typeof updated.pdf_col_terbilang_pct === 'number') setColTerbilangPct(updated.pdf_col_terbilang_pct);
      if (typeof updated.pdf_col_capaian_pct === 'number') setColCapaianPct(updated.pdf_col_capaian_pct);
      onNotify('Pengaturan persentase lebar kolom rapor STS berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan lebar kolom.', true);
    } finally {
      setSavingCols(false);
    }
  };

  const sanitizeOptionList = (items: string[]): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of items) {
      const cleaned = raw.trim().replace(/[,"]/g, '');
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(cleaned);
      }
    }
    return out;
  };

  const handleAddHurufOption = () => {
    const cleaned = newHurufItem.trim().replace(/[,"]/g, '');
    if (!cleaned) return;
    if (cleaned.length > 40) {
      onNotify('Opsi nilai huruf maksimal 40 karakter.', true);
      return;
    }
    if (hurufOptions.length >= 20) {
      onNotify('Daftar nilai huruf maksimal 20 opsi.', true);
      return;
    }
    if (hurufOptions.some((h) => h.toLowerCase() === cleaned.toLowerCase())) {
      onNotify(`Opsi "${cleaned}" sudah ada di daftar nilai huruf.`, true);
      return;
    }
    setHurufOptions((prev) => [...prev, cleaned]);
    setNewHurufItem('');
  };

  const handleAddLevelOption = () => {
    const cleaned = newLevelItem.trim().replace(/[,"]/g, '');
    if (!cleaned) return;
    if (cleaned.length > 40) {
      onNotify('Opsi nilai level maksimal 40 karakter.', true);
      return;
    }
    if (levelOptions.length >= 20) {
      onNotify('Daftar nilai level maksimal 20 opsi.', true);
      return;
    }
    if (levelOptions.some((l) => l.toLowerCase() === cleaned.toLowerCase())) {
      onNotify(`Opsi "${cleaned}" sudah ada di daftar nilai level.`, true);
      return;
    }
    setLevelOptions((prev) => [...prev, cleaned]);
    setNewLevelItem('');
  };

  const handleSaveGradeOptions = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanHuruf = sanitizeOptionList(hurufOptions);
    const cleanLevel = sanitizeOptionList(levelOptions);
    if (cleanHuruf.length < 1 || cleanHuruf.length > 20) {
      onNotify('Daftar nilai huruf minimal 1 opsi dan maksimal 20 opsi.', true);
      return;
    }
    if (cleanLevel.length < 1 || cleanLevel.length > 20) {
      onNotify('Daftar nilai level minimal 1 opsi dan maksimal 20 opsi.', true);
      return;
    }
    setSavingOptions(true);
    showLoading('Menyimpan daftar nilai huruf & level...');
    try {
      const updated = await apiRequest<SchoolSetting>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          huruf_options: cleanHuruf,
          level_options: cleanLevel,
        }),
      });
      if (Array.isArray(updated.huruf_options) && updated.huruf_options.length > 0) {
        setHurufOptions(updated.huruf_options);
      } else {
        setHurufOptions(cleanHuruf);
      }
      if (Array.isArray(updated.level_options) && updated.level_options.length > 0) {
        setLevelOptions(updated.level_options);
      } else {
        setLevelOptions(cleanLevel);
      }
      onNotify('Daftar nilai huruf dan level berhasil disimpan.');
    } catch (err) {
      reportError('Gagal Menyimpan', err instanceof Error ? err.message : 'Gagal menyimpan daftar nilai huruf & level.');
    } finally {
      hideLoading();
      setSavingOptions(false);
    }
  };

  const simulatedCapaian = capaianKurikulumMerdekaClient(testScore, '', 'angka', ranges);

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
        Memuat pengaturan predikat &amp; kolom...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KARTU 1: RANGE PREDIKAT CAPAIAN KOMPETENSI */}
      <form onSubmit={handleSaveRanges} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Pengaturan Range Predikat Capaian Kompetensi (STS)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tentukan rentang nilai dan label predikat Capaian Kompetensi yang otomatis tampil di Input Nilai STS maupun PDF Rapor STS.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleResetRanges}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Default
            </button>
            <button
              type="button"
              disabled={ranges.length >= 8}
              onClick={() => setRanges([...ranges, { label: 'Predikat Baru', min: 0, max: 50 }])}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Predikat
            </button>
            <button
              type="button"
              disabled={selectedRangeIndices.length === 0}
              onClick={handleDeleteSelectedRanges}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus Terpilih
            </button>
            <button
              type="submit"
              disabled={savingRanges}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              {savingRanges ? 'Menyimpan...' : 'Simpan Range Predikat'}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
                <th className="px-3 py-3 w-11 text-center">
                  <input
                    type="checkbox"
                    checked={ranges.length > 0 && selectedRangeIndices.length === ranges.length}
                    onChange={() =>
                      setSelectedRangeIndices(
                        selectedRangeIndices.length === ranges.length ? [] : ranges.map((_, idx) => idx)
                      )
                    }
                    aria-label="Pilih semua baris predikat"
                    className="rounded border-white/60 bg-white/90 text-[#0c4a36]"
                  />
                </th>
                <th className="px-4 py-3 w-14 text-center">No</th>
                <th className="px-4 py-3">Label Predikat Capaian Kompetensi</th>
                <th className="px-4 py-3 w-36 text-center">Nilai Minimum</th>
                <th className="px-4 py-3 w-36 text-center">Nilai Maksimum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {ranges.map((row, idx) => {
                const checked = selectedRangeIndices.includes(idx);
                return (
                  <tr key={idx} className={checked ? 'bg-emerald-100/80' : 'odd:bg-white even:bg-slate-50/80 hover:bg-emerald-50/75 transition-colors'}>
                    <td className="px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedRangeIndices((prev) =>
                            prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
                          )
                        }
                        aria-label={`Pilih predikat ${row.label}`}
                        className="rounded border-slate-300 text-[#0c4a36]"
                      />
                    </td>
                    <td className="px-4 py-2.5 text-center font-mono-tabular text-slate-500">{idx + 1}</td>
                    <td className="px-4 py-2">
                      <input
                        type="text"
                        value={row.label}
                        onChange={(e) => {
                          const val = e.target.value;
                          setRanges((prev) => prev.map((item, i) => (i === idx ? { ...item, label: val } : item)));
                        }}
                        required
                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </td>
                    <td className="px-4 py-2">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={row.min}
                        onChange={(e) => {
                          const val = Math.max(0, Math.min(100, Number(e.target.value || 0)));
                          setRanges((prev) => prev.map((item, i) => (i === idx ? { ...item, min: val } : item)));
                        }}
                        className="w-full px-3 py-1.5 text-sm text-center font-mono-tabular border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </td>
                    <td className="px-4 py-2">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={row.max}
                        onChange={(e) => {
                          const val = Math.max(0, Math.min(100, Number(e.target.value || 0)));
                          setRanges((prev) => prev.map((item, i) => (i === idx ? { ...item, max: val } : item)));
                        }}
                        className="w-full px-3 py-1.5 text-sm text-center font-mono-tabular border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            Urutan evaluasi otomatis dimulai dari nilai minimum tertinggi ke terendah saat disimpan.
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-600 font-medium">Uji Nilai:</span>
            <input
              type="number"
              min={0}
              max={100}
              value={testScore}
              onChange={(e) => setTestScore(e.target.value)}
              className="w-20 px-2.5 py-1 text-center font-mono-tabular border border-slate-300 rounded-md bg-white"
            />
            <span className="text-slate-500">→</span>
            <span className="font-semibold text-emerald-700">{simulatedCapaian}</span>
          </div>
        </div>
      </form>

      {/* KARTU 2: PENGATURAN LEBAR KOLOM TERBILANG & CAPAIAN KOMPETENSI (%) */}
      <form onSubmit={handleSaveColumnWidths} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Pengaturan Lebar Kolom Tabel Rapor STS (%)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Atur lebar kolom <strong>Terbilang</strong> dan <strong>Capaian Kompetensi</strong> dalam persentase. Lebar kolom <strong>Mata Pelajaran</strong> otomatis menyesuaikan sisa lebar tabel agar total tepat 100%.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setColTerbilangPct(31);
                setColCapaianPct(26);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Default (31% / 26%)
            </button>
            <button
              type="submit"
              disabled={savingCols || !isColWidthValid}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              {savingCols ? 'Menyimpan...' : 'Simpan Lebar Kolom'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <label className="block text-xs font-medium text-slate-500 mb-1">Kolom No (Tetap)</label>
            <div className="text-lg font-bold font-mono-tabular text-slate-700">{colNoPct}%</div>
          </div>

          <div className={`p-3.5 rounded-lg border ${colMapelPct >= 15 ? 'bg-emerald-50/60 border-emerald-200' : 'bg-rose-50 border-rose-200'}`}>
            <label className="block text-xs font-medium text-slate-600 mb-1">Kolom Mata Pelajaran (Otomatis)</label>
            <div className={`text-lg font-bold font-mono-tabular ${colMapelPct >= 15 ? 'text-emerald-800' : 'text-rose-700'}`}>
              {colMapelPct}%
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Minimal 15%</div>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <label className="block text-xs font-medium text-slate-500 mb-1">Kolom Nilai Akhir (Tetap)</label>
            <div className="text-lg font-bold font-mono-tabular text-slate-700">{colNilaiPct}%</div>
          </div>

          <div className="p-3.5 rounded-lg bg-indigo-50/60 border border-indigo-200">
            <label className="block text-xs font-semibold text-indigo-900 mb-1">Lebar Terbilang (%)</label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={10}
                max={50}
                value={colTerbilangPct}
                onChange={(e) => setColTerbilangPct(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-sm font-bold font-mono-tabular bg-white border border-indigo-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <span className="text-sm font-semibold text-indigo-800">%</span>
            </div>
            <div className="text-[11px] text-indigo-700 mt-1">Rentang 10% – 50%</div>
          </div>

          <div className="p-3.5 rounded-lg bg-teal-50/60 border border-teal-200">
            <label className="block text-xs font-semibold text-teal-900 mb-1">Lebar Capaian Kompetensi (%)</label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={10}
                max={50}
                value={colCapaianPct}
                onChange={(e) => setColCapaianPct(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-sm font-bold font-mono-tabular bg-white border border-teal-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
              <span className="text-sm font-semibold text-teal-800">%</span>
            </div>
            <div className="text-[11px] text-teal-700 mt-1">Rentang 10% – 50%</div>
          </div>
        </div>

        {!isColWidthValid && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
            Lebar Terbilang dan Capaian Kompetensi harus berada antara 10%–50% dan total keduanya maksimal 69% agar kolom Mata Pelajaran tetap minimal 15%.
          </div>
        )}

        <div>
          <div className="text-xs font-semibold text-slate-700 mb-2">Pratinjau Proporsi Kolom Rapor STS (Total 100%)</div>
          <div className="w-full border border-slate-300 rounded-lg overflow-hidden flex text-[11px] font-semibold text-center">
            <div style={{ width: `${colNoPct}%` }} className="py-2 bg-slate-100 text-slate-700 border-r border-slate-300 truncate px-1">
              No ({colNoPct}%)
            </div>
            <div
              style={{ width: `${Math.max(5, colMapelPct)}%` }}
              className="py-2 bg-emerald-100 text-emerald-900 border-r border-slate-300 truncate px-2"
            >
              Mata Pelajaran ({colMapelPct}%)
            </div>
            <div style={{ width: `${colNilaiPct}%` }} className="py-2 bg-slate-100 text-slate-700 border-r border-slate-300 truncate px-1">
              Nilai ({colNilaiPct}%)
            </div>
            <div
              style={{ width: `${Math.max(5, safeTerbilang)}%` }}
              className="py-2 bg-indigo-100 text-indigo-900 border-r border-slate-300 truncate px-2"
            >
              Terbilang ({safeTerbilang}%)
            </div>
            <div
              style={{ width: `${Math.max(5, safeCapaian)}%` }}
              className="py-2 bg-teal-100 text-teal-900 truncate px-2"
            >
              Capaian ({safeCapaian}%)
            </div>
          </div>
        </div>
      </form>

      {/* KARTU 3: DAFTAR NILAI HURUF & NILAI LEVEL */}
      <form onSubmit={handleSaveGradeOptions} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Daftar Nilai Huruf &amp; Nilai Level</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Opsi dropdown ini otomatis dipakai pada halaman <strong>Input Nilai</strong> serta validasi dropdown pada <strong>Template Excel</strong>. Karakter koma dan tanda kutip ganda otomatis dibersihkan.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setHurufOptions([...DEFAULT_HURUF_OPTIONS_CLIENT]);
                setLevelOptions([...DEFAULT_LEVEL_OPTIONS_CLIENT]);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Default
            </button>
            <button
              type="submit"
              disabled={savingOptions}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              {savingOptions ? 'Menyimpan...' : 'Simpan Daftar Nilai'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Kolom Daftar Nilai Huruf */}
          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-800">Daftar Nilai Huruf</h3>
                <p className="text-[11px] text-slate-500">Digunakan untuk mapel/sub-mapel berformat Huruf (mis. A, B, C, D, E).</p>
              </div>
              <span className="text-xs font-mono-tabular font-semibold text-slate-500">{hurufOptions.length}/20</span>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1 table-scroll">
              {hurufOptions.map((item, idx) => (
                <div key={`huruf-${idx}`} className="flex items-center gap-2">
                  <span className="w-6 text-center text-xs font-mono-tabular text-slate-400">{idx + 1}</span>
                  <input
                    type="text"
                    maxLength={40}
                    value={item}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHurufOptions((prev) => prev.map((entry, i) => (i === idx ? val : entry)));
                    }}
                    className="flex-1 px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <button
                    type="button"
                    disabled={hurufOptions.length <= 1}
                    onClick={() => setHurufOptions((prev) => prev.filter((_, i) => i !== idx))}
                    title="Hapus opsi"
                    className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
              <input
                type="text"
                maxLength={40}
                value={newHurufItem}
                onChange={(e) => setNewHurufItem(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddHurufOption();
                  }
                }}
                placeholder="Tambah opsi nilai huruf (mis. A+, B-)"
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="button"
                onClick={handleAddHurufOption}
                disabled={!newHurufItem.trim() || hurufOptions.length >= 20}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah
              </button>
            </div>
          </div>

          {/* Kolom Daftar Nilai Level */}
          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-800">Daftar Nilai Level</h3>
                <p className="text-[11px] text-slate-500">Digunakan untuk mapel/sub-mapel berformat Level (mis. IQRO 1–6, Al-Qur&apos;an).</p>
              </div>
              <span className="text-xs font-mono-tabular font-semibold text-slate-500">{levelOptions.length}/20</span>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1 table-scroll">
              {levelOptions.map((item, idx) => (
                <div key={`level-${idx}`} className="flex items-center gap-2">
                  <span className="w-6 text-center text-xs font-mono-tabular text-slate-400">{idx + 1}</span>
                  <input
                    type="text"
                    maxLength={40}
                    value={item}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLevelOptions((prev) => prev.map((entry, i) => (i === idx ? val : entry)));
                    }}
                    className="flex-1 px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <button
                    type="button"
                    disabled={levelOptions.length <= 1}
                    onClick={() => setLevelOptions((prev) => prev.filter((_, i) => i !== idx))}
                    title="Hapus opsi"
                    className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
              <input
                type="text"
                maxLength={40}
                value={newLevelItem}
                onChange={(e) => setNewLevelItem(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddLevelOption();
                  }
                }}
                placeholder="Tambah opsi level (mis. Jilid 1, Tahfiz)"
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="button"
                onClick={handleAddLevelOption}
                disabled={!newLevelItem.trim() || levelOptions.length >= 20}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};
