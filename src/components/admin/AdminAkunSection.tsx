import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Fingerprint,
  Globe,
  GraduationCap,
  HardDrive,
  KeyRound,
  Layers,
  LayoutGrid,
  ListChecks,
  Loader2,
  Play,
  Power,
  Save,
  School,
  Trash2,
  Upload,
  UserCheck,
  UserCog,
  UserPlus,
  X,
} from 'lucide-react';
import { apiRequest, downloadWithAuth, uploadWithAuth } from '../../api';
import { hideLoading, reportError, reportSuccess, showLoading } from '../../utils/notify';
import {
  DapodikModuleId,
  DapodikSyncResult,
  DapodikSyncStatusResponse,
  DapodikSyncStep,
  PeriodRecord,
  SchoolSetting,
  UserRecord,
  UserRole,
} from '../../types';
import { ASSIGNABLE_ADDITIONAL_ROLES_CLIENT, roleLabel } from '../../utils/terbilang';
import { TablePagination } from '../TablePagination';

/* 3. DATA GURU & AKUN */
export const AdminAkunSection: React.FC<{ onNotify: (m: string, e?: boolean) => void; isProduction?: boolean }> = ({
  onNotify,
  isProduction = false,
}) => {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [defaultPassword, setDefaultPassword] = useState('');
  const [savingDefaultPass, setSavingDefaultPass] = useState(false);
  const [generatingAccounts, setGeneratingAccounts] = useState(false);

  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [editingUser, setEditingUser] = useState<{
    _id: string | null;
    nama_lengkap: string;
    gelar: string;
    nip: string;
    nuptk: string;
    username: string;
    role: UserRole;
    additional_roles: UserRole[];
    is_active: boolean;
    password: string;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingUsers, setDeletingUsers] = useState<UserRecord[]>([]);
  const [deletingSaving, setDeletingSaving] = useState(false);

  const loadUsers = () => {
    apiRequest<UserRecord[]>('/api/users').then((list) => {
      setUsers(list);
      setSelectedIds((prev) => prev.filter((id) => list.some((u) => u._id === id)));
    });
  };

  useEffect(() => {
    loadUsers();
    apiRequest<SchoolSetting>('/api/settings')
      .then((s) => {
        if (s.default_password) setDefaultPassword(s.default_password);
      })
      .catch(() => {});
  }, []);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.nama_lengkap.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.nip || '').includes(q) ||
        (u.nuptk || '').includes(q) ||
        roleLabel(u.role).toLowerCase().includes(q) ||
        (u.additional_roles || []).some((r) => roleLabel(r).toLowerCase().includes(q))
    );
  }, [users, search]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedUsers = useMemo(
    () => filteredUsers.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredUsers, safePage, pageSize]
  );

  const allPageSelected = pagedUsers.length > 0 && pagedUsers.every((u) => selectedIds.includes(u._id));
  const toggleSelectAllPage = () => {
    const pageIds = pagedUsers.map((u) => u._id);
    if (allPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };
  const toggleRow = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSaveDefaultPassword = async () => {
    const clean = defaultPassword.trim();
    if (clean.length < 6) {
      onNotify('Password default minimal 6 karakter.', true);
      return;
    }
    setSavingDefaultPass(true);
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ default_password: clean }),
      });
      onNotify(`Password default akun berhasil disimpan (${clean}).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan password default.', true);
    } finally {
      setSavingDefaultPass(false);
    }
  };

  const handleGenerateFromTeachers = async () => {
    const clean = defaultPassword.trim();
    if (clean.length < 6) {
      onNotify('Password default minimal 6 karakter sebelum generate akun.', true);
      return;
    }
    setGeneratingAccounts(true);
    try {
      const res = await apiRequest<{ message: string; default_password: string }>(
        '/api/users/generate-from-teachers',
        {
          method: 'POST',
          body: JSON.stringify({ default_password: clean }),
        }
      );
      onNotify(res.message);
      loadUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal generate akun dari data guru.', true);
    } finally {
      setGeneratingAccounts(false);
    }
  };


  const handleBatchToggleActive = async () => {
    const selected = users.filter((u) => selectedIds.includes(u._id));
    if (selected.length === 0) return;
    const anyInactive = selected.some((u) => !u.is_active);
    const targetActive = anyInactive;
    try {
      await Promise.all(
        selected.map((u) =>
          apiRequest(`/api/users/${u._id}`, {
            method: 'PUT',
            body: JSON.stringify({ is_active: targetActive }),
          })
        )
      );
      onNotify(`${selected.length} akun berhasil ${targetActive ? 'diaktifkan' : 'dinonaktifkan'}.`);
      setSelectedIds([]);
      loadUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui status akun.', true);
    }
  };

  const handleBatchResetPassword = async () => {
    if (selectedIds.length === 0) return;
    try {
      const results = await Promise.all(
        selectedIds.map((id) =>
          apiRequest<{ message: string }>(`/api/users/${id}/reset-password`, { method: 'POST' })
        )
      );
      onNotify(
        selectedIds.length === 1
          ? results[0].message
          : `${selectedIds.length} akun berhasil direset ke kata sandi default.`
      );
      setSelectedIds([]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mereset kata sandi.', true);
    }
  };

  const openCreateModal = () => {
    setEditingUser({
      _id: null,
      nama_lengkap: '',
      gelar: '',
      nip: '',
      nuptk: '',
      username: '',
      role: 'guru',
      additional_roles: [],
      is_active: true,
      password: '',
    });
  };

  const openEditRow = (u: UserRecord) => {
    setEditingUser({
      _id: u._id,
      nama_lengkap: u.nama_lengkap || '',
      gelar: u.gelar || '',
      nip: u.nip || '',
      nuptk: u.nuptk || '',
      username: u.username || '',
      role: u.role,
      additional_roles: Array.isArray(u.additional_roles)
        ? u.additional_roles.filter((r) => r !== u.role && ASSIGNABLE_ADDITIONAL_ROLES_CLIENT.includes(r))
        : [],
      is_active: u.is_active,
      password: '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!editingUser.nama_lengkap.trim()) {
      onNotify('Nama lengkap wajib diisi.', true);
      return;
    }
    setSavingEdit(true);
    try {
      const payload: Record<string, unknown> = {
        nama_lengkap: editingUser.nama_lengkap.trim(),
        gelar: editingUser.gelar.trim(),
        nip: editingUser.nip.trim(),
        nuptk: editingUser.nuptk.trim(),
        username: editingUser.username.trim(),
        role: editingUser.role,
        additional_roles: editingUser.additional_roles.filter((r) => r !== editingUser.role),
        is_active: editingUser.is_active,
      };
      if (editingUser.password.trim()) {
        payload.password = editingUser.password.trim();
      }

      if (editingUser._id) {
        await apiRequest(`/api/users/${editingUser._id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify(`Data akun ${editingUser.nama_lengkap} berhasil diperbarui.`);
      } else {
        const created = await apiRequest<UserRecord>('/api/users', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify(`Akun baru "${created.username}" berhasil dibuat.`);
      }
      setEditingUser(null);
      setSelectedIds([]);
      loadUsers();
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : editingUser._id
          ? 'Gagal memperbarui akun pengguna.'
          : 'Gagal membuat akun pengguna baru.',
        true
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (deletingUsers.length === 0) return;
    setDeletingSaving(true);
    showLoading('Menghapus akun pengguna...');
    try {
      for (const u of deletingUsers) {
        await apiRequest<{ message: string }>(`/api/users/${u._id}`, { method: 'DELETE' });
      }
      reportSuccess('Akun Dihapus', `${deletingUsers.length} akun pengguna berhasil dihapus.`);
      setDeletingUsers([]);
      setSelectedIds([]);
      loadUsers();
    } catch (err) {
      reportError('Gagal Menghapus Akun', err instanceof Error ? err.message : 'Gagal menghapus akun pengguna.');
    } finally {
      hideLoading();
      setDeletingSaving(false);
    }
  };

  const selectedUsers = users.filter((u) => selectedIds.includes(u._id));
  const toggleActionLabel = selectedUsers.some((u) => !u.is_active) ? 'Aktifkan' : 'Nonaktifkan';

  return (
    <div className="space-y-6">
      {/* Pengaturan Password Default + Generate Akun dari Data Guru */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1 max-w-xl">
          <h2 className="text-base font-bold text-slate-900">Pengaturan Password Default &amp; Generate Akun Guru</h2>
          <p className="text-xs text-slate-500">
            Atur password default untuk akun guru/wali kelas baru atau sinkronkan seluruh data guru menjadi akun aktif secara otomatis.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2.5 shrink-0">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Password Default Akun</label>
            <input
              type="text"
              value={defaultPassword}
              onChange={(e) => setDefaultPassword(e.target.value)}
              placeholder={isProduction ? 'Minimal 6 karakter' : 'erapor123'}
              className="w-44 px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          <button
            type="button"
            disabled={savingDefaultPass}
            onClick={handleSaveDefaultPassword}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5 text-[#0c4a36]" />
            {savingDefaultPass ? 'Menyimpan...' : 'Simpan Password Default'}
          </button>
          <button
            type="button"
            disabled={generatingAccounts}
            onClick={handleGenerateFromTeachers}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <UserCheck className="w-4 h-4" />
            {generatingAccounts ? 'Memproses...' : 'Generate Akun dari Data Guru'}
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Top Action Toolbar (No Aksi Column) */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0c4a36] hover:bg-[#065f46] text-white rounded-lg whitespace-nowrap transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Tambah Akun
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={handleBatchResetPassword}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-600 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-lg whitespace-nowrap transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Reset Sandi
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={handleBatchToggleActive}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-600 hover:bg-slate-700 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-lg whitespace-nowrap transition-colors"
            >
              <Power className="w-3.5 h-3.5" />
              {toggleActionLabel}
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={() => setDeletingUsers(selectedUsers)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-lg whitespace-nowrap transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus
            </button>
            {selectedIds.length > 0 && (
              <span className="text-xs font-medium text-emerald-700 ml-1">
                {selectedIds.length} dipilih
              </span>
            )}
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Cari nama, username, NIP/NUPTK..."
            className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white w-full lg:w-64"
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
                    aria-label="Pilih semua akun di halaman ini"
                    className="rounded border-white/60 bg-white/90 text-[#0c4a36]"
                  />
                </th>
                <th className="px-4 py-3 text-center">Nama Lengkap</th>
                <th className="px-4 py-3 text-center">Peran &amp; Tugas Tambahan</th>
                <th className="px-4 py-3 text-center">Username</th>
                <th className="px-4 py-3 w-28 text-center">Status</th>
                <th className="px-3 py-3 w-24 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {pagedUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Tidak ada akun pengguna yang sesuai.
                  </td>
                </tr>
              ) : (
                pagedUsers.map((u) => {
                  const checked = selectedIds.includes(u._id);
                  const extras = (u.additional_roles || []).filter((r) => r !== u.role);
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
                        <div className="font-medium text-slate-900">
                          {u.nama_lengkap}
                          {u.gelar ? `, ${u.gelar}` : ''}
                        </div>
                        <div className="text-xs text-slate-500">
                          {u.is_dapodik ? 'Sumber: Dapodik' : 'Akun Manual'}
                          {u.nip ? ` · NIP ${u.nip}` : u.nuptk ? ` · NUPTK ${u.nuptk}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        <div className="font-semibold text-slate-800">{roleLabel(u.role)}</div>
                        {extras.length > 0 && (
                          <div className="text-emerald-700 mt-0.5">
                            + {extras.map(roleLabel).join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono-tabular text-xs text-slate-700">{u.username}</td>
                      <td className="px-4 py-2.5 text-center text-xs font-medium">
                        {u.is_active ? (
                          <span className="text-emerald-700 font-semibold">Aktif</span>
                        ) : (
                          <span className="text-rose-600 font-semibold">Nonaktif</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => openEditRow(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-[#059669] hover:bg-[#047857] text-white rounded-md whitespace-nowrap transition-colors"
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
          totalItems={filteredUsers.length}
          currentPage={safePage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="akun"
        />
      </div>

      {/* MODAL TAMBAH / EDIT AKUN GURU */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-emerald-50/70">
              <h3 className="text-base font-bold text-slate-900">
                {editingUser._id ? 'Edit Data Akun Guru / Pengguna' : 'Tambah Akun Guru / Pengguna Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-200/70 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Nama Lengkap</label>
                  <input
                    type="text"
                    required
                    value={editingUser.nama_lengkap}
                    onChange={(e) => setEditingUser({ ...editingUser, nama_lengkap: e.target.value })}
                    placeholder="Contoh: AHMAD FAUZI"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Gelar</label>
                  <input
                    type="text"
                    value={editingUser.gelar}
                    onChange={(e) => setEditingUser({ ...editingUser, gelar: e.target.value })}
                    placeholder="S.Pd"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Username {!editingUser._id && '(Opsional)'}
                  </label>
                  <input
                    type="text"
                    required={Boolean(editingUser._id)}
                    value={editingUser.username}
                    onChange={(e) => setEditingUser({ ...editingUser, username: e.target.value })}
                    placeholder={
                      !editingUser._id
                        ? editingUser.nama_lengkap.toLowerCase().replace(/[^a-z0-9]/g, '') || 'Otomatis dari nama'
                        : ''
                    }
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Peran Utama</label>
                  <select
                    value={editingUser.role}
                    onChange={(e) => {
                      const nextRole = e.target.value as UserRole;
                      setEditingUser({
                        ...editingUser,
                        role: nextRole,
                        additional_roles: editingUser.additional_roles.filter((r) => r !== nextRole),
                      });
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="guru">{roleLabel('guru')}</option>
                    <option value="wali_kelas">{roleLabel('wali_kelas')}</option>
                    <option value="pembina_ekskul">{roleLabel('pembina_ekskul')}</option>
                    <option value="koordinator_ekskul">{roleLabel('koordinator_ekskul')}</option>
                    <option value="kurikulum">{roleLabel('kurikulum')}</option>
                    <option value="admin">{roleLabel('admin')}</option>
                  </select>
                </div>
              </div>

              <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/40 p-3.5 space-y-2">
                <div>
                  <div className="text-xs font-semibold text-slate-800">Tugas Tambahan (Akses Ganda)</div>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Semua peran selain <strong>Guru Pengampu</strong> berlaku sebagai tugas tambahan: pengguna tetap dapat menginput nilai akademik sesuai mapel yang diampu serta menjalankan tugas tambahannya.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {ASSIGNABLE_ADDITIONAL_ROLES_CLIENT.filter((r) => r !== editingUser.role).map((extraRole) => {
                    const checked = editingUser.additional_roles.includes(extraRole);
                    return (
                      <label
                        key={extraRole}
                        className="inline-flex items-center gap-2 text-xs text-slate-800 cursor-pointer select-none"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setEditingUser({
                              ...editingUser,
                              additional_roles: e.target.checked
                                ? [...editingUser.additional_roles, extraRole]
                                : editingUser.additional_roles.filter((r) => r !== extraRole),
                            });
                          }}
                          className="rounded border-slate-300 text-[#0c4a36]"
                        />
                        <span>{roleLabel(extraRole)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">NIP</label>
                  <input
                    type="text"
                    value={editingUser.nip}
                    onChange={(e) => setEditingUser({ ...editingUser, nip: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">NUPTK</label>
                  <input
                    type="text"
                    value={editingUser.nuptk}
                    onChange={(e) => setEditingUser({ ...editingUser, nuptk: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {editingUser._id ? 'Kata Sandi Baru (Opsional)' : 'Kata Sandi (Opsional)'}
                  </label>
                  <input
                    type="password"
                    value={editingUser.password}
                    onChange={(e) => setEditingUser({ ...editingUser, password: e.target.value })}
                    placeholder={
                      editingUser._id ? 'Kosongkan jika tidak diubah' : 'Kosongkan untuk sandi default'
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="pt-5">
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingUser.is_active}
                      onChange={(e) => setEditingUser({ ...editingUser, is_active: e.target.checked })}
                      className="rounded border-slate-300 text-emerald-600"
                    />
                    Akun Aktif
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#059669] hover:bg-[#047857] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingEdit ? 'Menyimpan...' : editingUser._id ? 'Simpan Perubahan' : 'Buat Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL KONFIRMASI HAPUS AKUN */}
      {deletingUsers.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-lg bg-rose-100 text-rose-600 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {deletingUsers.length === 1
                    ? 'Hapus Akun Pengguna?'
                    : `Hapus ${deletingUsers.length} Akun Pengguna?`}
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {deletingUsers.length === 1 ? (
                    <>
                      Akun <strong>{deletingUsers[0].nama_lengkap}</strong> (
                      <span className="font-mono-tabular">{deletingUsers[0].username}</span>) beserta penugasan
                      pembelajarannya akan dihapus secara permanen.
                    </>
                  ) : (
                    <>
                      Sebanyak <strong>{deletingUsers.length} akun terpilih</strong> beserta penugasan pembelajarannya
                      akan dihapus secara permanen.
                    </>
                  )}{' '}
                  Tindakan ini tidak dapat dibatalkan.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingUsers([])}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingSaving}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300 text-white text-xs font-semibold rounded-lg"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingSaving ? 'Menghapus...' : 'Ya, Hapus Akun'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

