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

/* 1. DATA GURU */
export const DataGuruSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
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

  const openEditModal = (u: UserRecord) => {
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
        const existingUser = users.find((u) => u._id === editingId);
        const canUpdateRole = !existingUser || existingUser.role === 'guru' || existingUser.role === 'wali_kelas';
        const body: Record<string, unknown> = {
          nama_lengkap: namaGuru.trim(),
          gelar: gelarGuru.trim(),
          nip: nipGuru.trim(),
          nuptk: nuptkGuru.trim(),
        };
        if (canUpdateRole) body.role = roleGuru;
        await apiRequest(`/api/users/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(body),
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
            Gelar, NIP, dan NUPTK guru tampil pada pengesahan rapor. Klik tombol <strong>Edit</strong> pada baris guru untuk memperbarui data.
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

        <div className="data-table-shell table-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold">
                <th className="px-3 py-3 w-11 text-center">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleSelectAllPage}
                    aria-label="Pilih semua guru di halaman ini"
                    className="rounded border-white/60 bg-white/90 text-[#0c4a36]"
                  />
                </th>
                <th className="px-4 py-3 text-center">Nama Lengkap</th>
                <th className="px-4 py-3 text-center">Username</th>
                <th className="px-4 py-3 w-44 text-center">NIP</th>
                <th className="px-4 py-3 w-44 text-center">NUPTK</th>
                <th className="px-4 py-3 w-36 text-center">Gelar Sarjana</th>
                <th className="px-3 py-3 w-24 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {pagedTeachers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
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
                      <td className="px-3 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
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

