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

/* 3. DATA KELAS & WALI KELAS + POPUP ANGGOTA KELAS */
export const DataKelasSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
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

  const openEditModal = (cls: ClassRecord) => {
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
          Klik tombol <strong>Edit</strong> pada baris kelas untuk menetapkan Wali Kelas. Klik <strong>Lihat Anggota</strong> untuk mengelola murid per rombel tanpa menghapus data murid dari database.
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

      <div className="data-table-shell table-scroll">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold">
              <th className="px-3 py-3 w-11 text-center">
                <input
                  type="checkbox"
                  checked={allPageSelected}
                  onChange={toggleSelectAllPage}
                  aria-label="Pilih semua kelas di halaman ini"
                  className="rounded border-white/60 bg-white/90 text-[#0c4a36]"
                />
              </th>
              <th className="px-4 py-3 text-center">Nama Kelas</th>
              <th className="px-4 py-3 w-24 text-center">Tingkat</th>
              <th className="px-4 py-3 w-28 text-center">Jumlah Murid</th>
              <th className="px-4 py-3 min-w-[200px] text-center">Wali Kelas</th>
              <th className="px-4 py-3 w-52 text-center">Aksi</th>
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
                    <td className="px-3 py-2 text-center">
                      <div className="inline-flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(cls)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#0c4a36] hover:bg-[#065f46] text-white text-xs font-semibold rounded-md whitespace-nowrap transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => openMembersModal(cls)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold rounded-md whitespace-nowrap transition-colors"
                        >
                          <Users className="w-3.5 h-3.5" />
                          Anggota
                        </button>
                      </div>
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

