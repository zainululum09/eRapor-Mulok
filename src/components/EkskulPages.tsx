import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, Edit3, Plus, Save, Sparkles, Trash2, Upload, Users, X } from 'lucide-react';
import { apiRequest, downloadWithAuth, uploadWithAuth } from '../api';
import {
  ClassRecord,
  EkskulGradeDescRecord,
  EkskulMaster,
  ExtracurricularRecord,
  PeriodRecord,
  SchoolSetting,
  StudentRecord,
  UserRecord,
} from '../types';
import { ekskulPredicateLabelClient, formatNamaGelar } from '../utils/terbilang';
import { TablePagination } from './TablePagination';

interface EkskulPagesProps {
  section: 'ekskul-dashboard' | 'ekskul-daftar' | 'ekskul-pembina' | 'ekskul-deskripsi' | 'ekskul-nilai';
  onNotify: (msg: string, isError?: boolean) => void;
}

export const EkskulPages: React.FC<EkskulPagesProps> = ({ section, onNotify }) => {
  if (section === 'ekskul-dashboard') return <EkskulDashboardSection onNotify={onNotify} />;
  if (section === 'ekskul-daftar') return <EkskulDaftarSection onNotify={onNotify} />;
  if (section === 'ekskul-pembina') return <EkskulPembinaSection onNotify={onNotify} />;
  if (section === 'ekskul-deskripsi') return <EkskulDeskripsiSection onNotify={onNotify} />;
  return <EkskulNilaiSection onNotify={onNotify} />;
};

/* 1. DASHBOARD KOORDINATOR EKSKUL + PENGATURAN PENILAI */
interface EkskulDashboardData {
  activePeriod: PeriodRecord | null;
  ekskulInputBy: 'walikelas' | 'pembina';
  totalStudents: number;
  perEkskul: Array<{
    _id: string;
    nama_ekskul: string;
    pembina: string;
    jumlahPeserta: number;
    jumlahDinilai: number;
    distribusi: { A: number; B: number; C: number; D: number };
    templateCount: number;
  }>;
}

const EkskulDashboardSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [data, setData] = useState<EkskulDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingSetting, setSavingSetting] = useState(false);

  const loadData = () => {
    setLoading(true);
    apiRequest<EkskulDashboardData>('/api/ekskul/dashboard')
      .then(setData)
      .catch((err) => onNotify(err instanceof Error ? err.message : 'Gagal memuat dashboard ekskul.', true))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleChangeInputBy = async (mode: 'walikelas' | 'pembina') => {
    setSavingSetting(true);
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ ekskul_input_by: mode }),
      });
      setData((prev) => (prev ? { ...prev, ekskulInputBy: mode } : prev));
      onNotify(
        mode === 'pembina'
          ? 'Penilaian ekskul sekarang diinput oleh Pembina / Koordinator Ekskul.'
          : 'Penilaian ekskul sekarang diinput oleh Wali Kelas masing-masing.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah pengaturan penilai.', true);
    } finally {
      setSavingSetting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
        Memuat statistik ekstrakurikuler...
      </div>
    );
  }

  const totalEkskul = data?.perEkskul.length ?? 0;
  const totalPeserta = data?.perEkskul.reduce((acc, row) => acc + row.jumlahPeserta, 0) ?? 0;
  const totalDinilai = data?.perEkskul.reduce((acc, row) => acc + row.jumlahDinilai, 0) ?? 0;

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Ekskul Aktif</div>
          <div className="text-2xl font-bold text-slate-900 font-mono-tabular mt-2">{totalEkskul}</div>
          <div className="text-xs text-slate-500 mt-1">Program ekstrakurikuler sekolah</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Peserta Ekskul</div>
          <div className="text-2xl font-bold text-slate-900 font-mono-tabular mt-2">{totalPeserta}</div>
          <div className="text-xs text-slate-500 mt-1">
            Dari {data?.totalStudents ?? 0} murid aktif
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Penilaian Terkirim</div>
          <div className="text-2xl font-bold text-slate-900 font-mono-tabular mt-2">
            {totalDinilai} / {totalPeserta}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {data?.activePeriod
              ? `${data.activePeriod.tahun_ajaran} · ${data.activePeriod.semester}`
              : 'Belum ada periode aktif'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Penilai Ekskul Aktif</div>
          <div className="text-base font-bold text-sky-700 mt-2">
            {data?.ekskulInputBy === 'pembina' ? 'Pembina / Koordinator Ekskul' : 'Wali Kelas'}
          </div>
          <div className="text-xs text-slate-500 mt-1">Dapat diubah di bawah ini</div>
        </div>
      </div>

      {/* Pengaturan Penilai Ekskul */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Pengaturan Kewenangan Input Nilai Ekskul</h2>
            <p className="text-xs text-slate-500 mt-1">
              Tentukan siapa yang menginput nilai &amp; deskripsi ekstrakurikuler murid sebelum dicetak ke rapor.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={savingSetting}
              onClick={() => handleChangeInputBy('walikelas')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                data?.ekskulInputBy === 'walikelas'
                  ? 'bg-[#0088ff] border-[#0088ff] text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              Diinput oleh Wali Kelas
            </button>
            <button
              type="button"
              disabled={savingSetting}
              onClick={() => handleChangeInputBy('pembina')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                data?.ekskulInputBy === 'pembina'
                  ? 'bg-[#0088ff] border-[#0088ff] text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              Diinput oleh Pembina / Koordinator Ekskul
            </button>
          </div>
        </div>
      </div>

      {/* Statistik per Ekskul */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-base font-bold text-slate-900">Statistik Penilaian per Ekstrakurikuler</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Rekap jumlah peserta, status kelengkapan deskripsi, sebaran predikat nilai, dan kesiapan template deskripsi.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0284c7] to-[#0369a1] text-white text-xs font-semibold text-left">
                <th className="px-4 py-3">Ekstrakurikuler</th>
                <th className="px-4 py-3">Pembina</th>
                <th className="px-4 py-3 text-center">Peserta</th>
                <th className="px-4 py-3 text-center">Sudah Dinilai</th>
                <th className="px-4 py-3 text-center">Sebaran Nilai (A / B / C / D)</th>
                <th className="px-4 py-3 text-center">Template Deskripsi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {data?.perEkskul.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Belum ada ekstrakurikuler terdaftar.
                  </td>
                </tr>
              ) : (
                data?.perEkskul.map((row) => {
                  const pct = row.jumlahPeserta > 0 ? Math.round((row.jumlahDinilai / row.jumlahPeserta) * 100) : 0;
                  return (
                    <tr key={row._id} className="odd:bg-white even:bg-slate-50/80 hover:bg-sky-50/75 transition-colors">
                      <td className="px-4 py-3 font-semibold text-slate-900">{row.nama_ekskul}</td>
                      <td className="px-4 py-3 text-slate-700">{row.pembina || '-'}</td>
                      <td className="px-4 py-3 text-center font-mono-tabular text-slate-900">{row.jumlahPeserta}</td>
                      <td className="px-4 py-3 text-center font-mono-tabular">
                        <span className={pct === 100 && row.jumlahPeserta > 0 ? 'text-sky-700 font-semibold' : 'text-slate-700'}>
                          {row.jumlahDinilai} ({pct}%)
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center font-mono-tabular text-xs text-slate-700">
                        {row.distribusi.A} / {row.distribusi.B} / {row.distribusi.C} / {row.distribusi.D}
                      </td>
                      <td className="px-4 py-3 text-center font-mono-tabular text-xs">
                        <span className={row.templateCount >= 4 ? 'text-sky-700 font-semibold' : 'text-amber-700'}>
                          {row.templateCount} / 4 predikat
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* 2. DAFTAR EKSKUL */
const EkskulDaftarSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [list, setList] = useState<EkskulMaster[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nama, setNama] = useState('');
  const [deskripsiUmum, setDeskripsiUmum] = useState('');
  const [savingModal, setSavingModal] = useState(false);

  const loadList = () => {
    apiRequest<EkskulMaster[]>('/api/ekskul-list').then((rows) => {
      setList(rows);
      setSelectedIds((prev) => prev.filter((id) => rows.some((r) => r._id === id)));
    });
  };

  useEffect(() => {
    loadList();
  }, []);

  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedList = useMemo(
    () => list.slice((safePage - 1) * pageSize, safePage * pageSize),
    [list, safePage, pageSize]
  );

  const allPageSelected = pagedList.length > 0 && pagedList.every((ex) => selectedIds.includes(ex._id));
  const toggleSelectAllPage = () => {
    const pageIds = pagedList.map((ex) => ex._id);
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
    setNama('');
    setDeskripsiUmum('');
    setModalOpen(true);
  };

  const openEditModal = () => {
    if (selectedIds.length !== 1) return;
    const ex = list.find((item) => item._id === selectedIds[0]);
    if (!ex) return;
    setEditingId(ex._id);
    setNama(ex.nama_ekskul);
    setDeskripsiUmum(ex.deskripsi_umum || '');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nama.trim()) return;
    setSavingModal(true);
    try {
      if (editingId) {
        await apiRequest(`/api/ekskul-list/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify({ nama_ekskul: nama.trim(), deskripsi_umum: deskripsiUmum.trim() }),
        });
        onNotify('Data ekstrakurikuler diperbarui.');
      } else {
        await apiRequest('/api/ekskul-list', {
          method: 'POST',
          body: JSON.stringify({ nama_ekskul: nama.trim(), deskripsi_umum: deskripsiUmum.trim() }),
        });
        onNotify('Ekstrakurikuler baru ditambahkan.');
      }
      setModalOpen(false);
      setSelectedIds([]);
      loadList();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan ekstrakurikuler.', true);
    } finally {
      setSavingModal(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    try {
      await Promise.all(selectedIds.map((id) => apiRequest(`/api/ekskul-list/${id}`, { method: 'DELETE' })));
      onNotify(`${selectedIds.length} ekstrakurikuler dinonaktifkan.`);
      setSelectedIds([]);
      loadList();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus ekstrakurikuler.', true);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">Daftar Ekstrakurikuler Aktif</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Kelola daftar ekstrakurikuler sekolah. Centang tepat 1 baris untuk mengedit.
          </p>
        </div>

        {/* Top Action Toolbar */}
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0088ff] hover:bg-sky-600 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Ekskul
          </button>
          <button
            type="button"
            disabled={selectedIds.length !== 1}
            onClick={openEditModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-sky-600 hover:bg-sky-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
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
            <span className="text-xs font-medium text-sky-700 ml-1">{selectedIds.length} dipilih</span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0284c7] to-[#0369a1] text-white text-xs font-semibold text-left">
                <th className="px-3 py-3 w-11 text-center">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleSelectAllPage}
                    aria-label="Pilih semua ekskul di halaman ini"
                    className="rounded border-white/60 bg-white/90 text-[#0088ff]"
                  />
                </th>
                <th className="px-4 py-3">Nama Ekstrakurikuler</th>
                <th className="px-4 py-3">Pembina</th>
                <th className="px-4 py-3">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {pagedList.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    Belum ada ekstrakurikuler aktif.
                  </td>
                </tr>
              ) : (
                pagedList.map((ex) => {
                  const checked = selectedIds.includes(ex._id);
                  return (
                    <tr
                      key={ex._id}
                      className={`transition-colors ${
                        checked ? 'bg-sky-100/80' : 'odd:bg-white even:bg-slate-50/80 hover:bg-sky-50/75'
                      }`}
                    >
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRow(ex._id)}
                          aria-label={`Pilih ${ex.nama_ekskul}`}
                          className="rounded border-slate-300 text-[#0088ff]"
                        />
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{ex.nama_ekskul}</td>
                      <td className="px-4 py-2.5 text-slate-700">{ex.pembina || '-'}</td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">{ex.deskripsi_umum || '-'}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          totalItems={list.length}
          currentPage={safePage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="ekskul"
        />
      </div>

      {/* Modal Tambah / Edit Ekskul */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-sky-50/70">
              <h3 className="text-base font-bold text-slate-900">
                {editingId ? 'Edit Ekstrakurikuler' : 'Tambah Ekstrakurikuler Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-500 hover:bg-slate-200/70 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Nama Ekstrakurikuler</label>
                <input
                  type="text"
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  required
                  placeholder="Contoh: Pramuka, Tahfidz, Futsal"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Keterangan / Fokus Kegiatan (Opsional)
                </label>
                <input
                  type="text"
                  value={deskripsiUmum}
                  onChange={(e) => setDeskripsiUmum(e.target.value)}
                  placeholder="Ringkasan fokus kegiatan ekskul..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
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
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0088ff] hover:bg-sky-600 disabled:bg-sky-300 text-white text-xs font-semibold rounded-lg"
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

/* 3. PEMBINA EKSKUL */
const EkskulPembinaSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [list, setList] = useState<EkskulMaster[]>([]);
  const [teachers, setTeachers] = useState<UserRecord[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const loadAll = async () => {
    const [eList, uList] = await Promise.all([
      apiRequest<EkskulMaster[]>('/api/ekskul-list'),
      apiRequest<UserRecord[]>('/api/users'),
    ]);
    setList(eList);
    setTeachers(uList.filter((u) => u.is_active && u.role !== 'admin'));
  };

  useEffect(() => {
    loadAll();
  }, []);

  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedList = useMemo(
    () => list.slice((safePage - 1) * pageSize, safePage * pageSize),
    [list, safePage, pageSize]
  );

  const handleAssignPembina = async (ekskulId: string, guruId: string) => {
    const guru = teachers.find((t) => t._id === guruId);
    const pembinaName = guru ? formatNamaGelar(guru.nama_lengkap, guru.gelar) : '';
    try {
      await apiRequest(`/api/ekskul-list/${ekskulId}`, {
        method: 'PUT',
        body: JSON.stringify({
          pembina_id: guruId || null,
          pembina: pembinaName,
        }),
      });
      onNotify('Pembina ekstrakurikuler berhasil ditetapkan.');
      loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menetapkan pembina.', true);
    }
  };

  const handleManualPembina = async (ekskulId: string, name: string) => {
    await apiRequest(`/api/ekskul-list/${ekskulId}`, {
      method: 'PUT',
      body: JSON.stringify({ pembina: name }),
    });
    onNotify('Nama pembina berhasil diperbarui.');
    loadAll();
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200">
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Users className="w-4 h-4 text-sky-600" />
          Penetapan Pembina Ekstrakurikuler
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Pilih Pembina dari daftar guru/pegawai sekolah atau tuliskan nama pembina luar secara langsung.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gradient-to-r from-[#0284c7] to-[#0369a1] text-white text-xs font-semibold text-left">
              <th className="px-4 py-3">Ekstrakurikuler</th>
              <th className="px-4 py-3 min-w-[260px]">Pilih Pembina (Akun Guru/Staf)</th>
              <th className="px-4 py-3 min-w-[240px]">Nama Tampil Pembina</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80">
            {pagedList.map((ex) => {
              const currentPembinaId =
                typeof ex.pembina_id === 'object' && ex.pembina_id !== null
                  ? ex.pembina_id._id
                  : typeof ex.pembina_id === 'string'
                  ? ex.pembina_id
                  : '';
              return (
                <tr key={ex._id} className="odd:bg-white even:bg-slate-50/80 hover:bg-sky-50/75 transition-colors">
                  <td className="px-4 py-3 font-semibold text-slate-900">{ex.nama_ekskul}</td>
                  <td className="px-4 py-2.5">
                    <select
                      value={currentPembinaId}
                      onChange={(e) => handleAssignPembina(ex._id, e.target.value)}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                    >
                      <option value="">-- Pilih Guru / Pembina Luar --</option>
                      {teachers.map((t) => (
                        <option key={t._id} value={t._id}>
                          {formatNamaGelar(t.nama_lengkap, t.gelar)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2.5">
                    <input
                      type="text"
                      defaultValue={ex.pembina || ''}
                      onBlur={(e) => {
                        if (e.target.value !== (ex.pembina || '')) {
                          handleManualPembina(ex._id, e.target.value);
                        }
                      }}
                      placeholder="Nama Pembina..."
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <TablePagination
        totalItems={list.length}
        currentPage={safePage}
        pageSize={pageSize}
        onPageChange={setCurrentPage}
        onPageSizeChange={setPageSize}
        itemLabel="ekskul"
      />
    </div>
  );
};

/* 4. DESKRIPSI NILAI EKSKUL + 1 BUTTON SARAN GEMINI 3.5 MASSAL (TERIMA / TOLAK PER PREDIKAT) */
const GRADE_LEVELS: Array<{ nilai: 'A' | 'B' | 'C' | 'D'; label: string }> = [
  { nilai: 'A', label: 'A · Sangat Baik' },
  { nilai: 'B', label: 'B · Baik' },
  { nilai: 'C', label: 'C · Cukup' },
  { nilai: 'D', label: 'D · Perlu Bimbingan' },
];

const EkskulDeskripsiSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [ekskulList, setEkskulList] = useState<EkskulMaster[]>([]);
  const [selectedEkskulId, setSelectedEkskulId] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({ A: '', B: '', C: '', D: '' });
  const [suggestions, setSuggestions] = useState<Record<string, string>>({});
  const [loadingBulkAi, setLoadingBulkAi] = useState(false);
  const [savingNilai, setSavingNilai] = useState<Record<string, boolean>>({});
  const [konteks, setKonteks] = useState('');

  useEffect(() => {
    apiRequest<EkskulMaster[]>('/api/ekskul-list').then((list) => {
      setEkskulList(list);
      if (list.length > 0) setSelectedEkskulId(list[0]._id);
    });
  }, []);

  useEffect(() => {
    if (!selectedEkskulId) return;
    setSuggestions({});
    apiRequest<EkskulGradeDescRecord[]>(
      `/api/ekskul/descriptions?ekskul_id=${encodeURIComponent(selectedEkskulId)}`
    ).then((rows) => {
      const next: Record<string, string> = { A: '', B: '', C: '', D: '' };
      for (const r of rows) {
        next[r.nilai] = r.deskripsi || '';
      }
      setDrafts(next);
    });
  }, [selectedEkskulId]);

  const selectedEkskul = useMemo(
    () => ekskulList.find((e) => e._id === selectedEkskulId) || null,
    [ekskulList, selectedEkskulId]
  );

  const handleGenerateBulkAi = async () => {
    if (!selectedEkskul) return;
    setLoadingBulkAi(true);
    try {
      const res = await apiRequest<{ suggestions: Record<'A' | 'B' | 'C' | 'D', string> }>(
        '/api/ekskul/ai-suggest-bulk',
        {
          method: 'POST',
          body: JSON.stringify({
            nama_ekskul: selectedEkskul.nama_ekskul,
            konteks: konteks || selectedEkskul.deskripsi_umum || '',
          }),
        }
      );
      setSuggestions(res.suggestions || {});
      onNotify(
        `Saran Gemini 3.5 untuk seluruh predikat (A–D) pada ${selectedEkskul.nama_ekskul} berhasil disusun. Pilih Terima atau Tolak di tiap kartu.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal meminta saran massal Gemini 3.5.', true);
    } finally {
      setLoadingBulkAi(false);
    }
  };

  const handleAcceptSuggestion = (nilai: string) => {
    const sug = suggestions[nilai];
    if (!sug) return;
    setDrafts((prev) => ({ ...prev, [nilai]: sug.slice(0, 120) }));
    setSuggestions((prev) => {
      const next = { ...prev };
      delete next[nilai];
      return next;
    });
    onNotify(`Saran untuk predikat ${nilai} diterapkan ke editor (maks. 120 karakter). Anda masih dapat mengeditnya sebelum disimpan.`);
  };

  const handleRejectSuggestion = (nilai: string) => {
    setSuggestions((prev) => {
      const next = { ...prev };
      delete next[nilai];
      return next;
    });
  };

  const handleSave = async (nilai: 'A' | 'B' | 'C' | 'D') => {
    if (!selectedEkskulId) return;
    setSavingNilai((prev) => ({ ...prev, [nilai]: true }));
    try {
      await apiRequest('/api/ekskul/descriptions', {
        method: 'PUT',
        body: JSON.stringify({
          ekskul_id: selectedEkskulId,
          nilai,
          deskripsi: (drafts[nilai] || '').slice(0, 120),
        }),
      });
      onNotify(`Deskripsi nilai ${nilai} untuk ${selectedEkskul?.nama_ekskul} berhasil disimpan.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan deskripsi.', true);
    } finally {
      setSavingNilai((prev) => ({ ...prev, [nilai]: false }));
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Template Deskripsi Nilai per Ekstrakurikuler</h2>
            <p className="text-xs text-slate-500 mt-1">
              Atur deskripsi otomatis untuk predikat A, B, C, dan D (<strong>maksimal 120 karakter</strong> per deskripsi). Gunakan tombol saran massal untuk menyusun keempat predikat sekaligus lalu pilih Terima atau Tolak di masing-masing kartu.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingBulkAi || !selectedEkskul}
            onClick={handleGenerateBulkAi}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {loadingBulkAi ? 'Menyusun Saran A–D...' : 'Saran Gemini 3.5 (Semua Predikat A–D)'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Pilih Ekstrakurikuler</label>
            <select
              value={selectedEkskulId}
              onChange={(e) => setSelectedEkskulId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {ekskulList.map((ex) => (
                <option key={ex._id} value={ex._id}>
                  {ex.nama_ekskul}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Konteks Tambahan untuk Saran Gemini 3.5 (Opsional)
            </label>
            <input
              type="text"
              value={konteks}
              onChange={(e) => setKonteks(e.target.value)}
              placeholder="Contoh: Fokus baris-berbaris, tali-temali, dan kedisiplinan"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {GRADE_LEVELS.map(({ nilai, label }) => {
          const suggestion = suggestions[nilai];
          const isSaving = Boolean(savingNilai[nilai]);
          const draftText = drafts[nilai] || '';

          return (
            <div key={nilai} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">{label}</h3>
              </div>

              {suggestion && (
                <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-lg space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-amber-900">
                    <span>Saran Gemini 3.5 (Tinjau sebelum digunakan)</span>
                    <span className="font-mono-tabular">{suggestion.length}/120</span>
                  </div>
                  <p className="text-xs text-slate-800 leading-relaxed">{suggestion}</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAcceptSuggestion(nilai)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0088ff] hover:bg-sky-600 text-white text-xs font-semibold rounded-md"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Terima Saran
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRejectSuggestion(nilai)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-md"
                    >
                      <X className="w-3.5 h-3.5" />
                      Tolak
                    </button>
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-600">
                    Deskripsi Rapor (Maks. 120 Karakter)
                  </label>
                  <span
                    className={`text-[11px] font-mono-tabular ${
                      draftText.length >= 120 ? 'text-amber-700 font-semibold' : 'text-slate-500'
                    }`}
                  >
                    {draftText.length}/120 karakter
                  </span>
                </div>
                <textarea
                  rows={3}
                  maxLength={120}
                  value={draftText}
                  onChange={(e) => setDrafts((prev) => ({ ...prev, [nilai]: e.target.value.slice(0, 120) }))}
                  placeholder={`Tuliskan deskripsi capaian predikat ${nilai} (maks. 120 karakter)...`}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleSave(nilai)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0088ff] hover:bg-sky-600 disabled:bg-sky-300 text-white text-xs font-semibold rounded-lg"
                >
                  <Save className="w-3.5 h-3.5" />
                  {isSaving ? 'Menyimpan...' : `Simpan Deskripsi ${nilai}`}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* 5. INPUT NILAI EKSKUL OLEH PEMBINA / KOORDINATOR (PERIODE AKTIF READ-ONLY) */
interface EkskulGradeRow {
  ikut: boolean;
  nilai: 'A' | 'B' | 'C' | 'D';
  keterangan: string;
}

const EkskulNilaiSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [activePeriod, setActivePeriod] = useState<PeriodRecord | null>(null);
  const [ekskulList, setEkskulList] = useState<EkskulMaster[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [inputMode, setInputMode] = useState<'walikelas' | 'pembina'>('walikelas');

  const [selectedEkskulId, setSelectedEkskulId] = useState('');
  const [selectedClassId, setSelectedClassId] = useState('');

  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [rows, setRows] = useState<Record<string, EkskulGradeRow>>({});
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importingExcel, setImportingExcel] = useState(false);
  const excelInputRef = useRef<HTMLInputElement | null>(null);

  const selectedPeriodId = activePeriod?._id || '';

  useEffect(() => {
    Promise.all([
      apiRequest<PeriodRecord[]>('/api/periods'),
      apiRequest<EkskulMaster[]>('/api/ekskul-list'),
      apiRequest<ClassRecord[]>('/api/classes'),
      apiRequest<SchoolSetting>('/api/settings'),
    ]).then(([pList, eList, cList, s]) => {
      const active = pList.find((p) => p.is_active) || pList[0] || null;
      setActivePeriod(active);
      setEkskulList(eList);
      setClasses(cList);
      setInputMode(s.ekskul_input_by || 'walikelas');
      if (eList.length > 0) setSelectedEkskulId(eList[0]._id);
      if (cList.length > 0) setSelectedClassId(cList[0]._id);
    });
  }, []);

  const selectedEkskul = useMemo(
    () => ekskulList.find((e) => e._id === selectedEkskulId) || null,
    [ekskulList, selectedEkskulId]
  );

  const loadEkskulGrades = () => {
    if (!selectedPeriodId || !selectedEkskul) return;
    setLoading(true);
    apiRequest<{ students: StudentRecord[]; entries: ExtracurricularRecord[] }>(
      `/api/ekskul/grades?period_id=${encodeURIComponent(selectedPeriodId)}&nama_ekskul=${encodeURIComponent(
        selectedEkskul.nama_ekskul
      )}${selectedClassId ? `&kelas_id=${encodeURIComponent(selectedClassId)}` : ''}`
    )
      .then((gradeRes) => {
        setStudents(gradeRes.students);
        setCurrentPage(1);
        const nextRows: Record<string, EkskulGradeRow> = {};
        for (const st of gradeRes.students) {
          const existing = gradeRes.entries.find((e) => String(e.student_id) === String(st._id));
          const pred = (existing && ['A', 'B', 'C', 'D'].includes(existing.nilai || '') ? existing.nilai : 'B') as
            | 'A'
            | 'B'
            | 'C'
            | 'D';
          nextRows[st._id] = existing
            ? {
                ikut: true,
                nilai: pred,
                keterangan: existing.keterangan?.trim() || ekskulPredicateLabelClient(pred),
              }
            : {
                ikut: false,
                nilai: 'B',
                keterangan: ekskulPredicateLabelClient('B'),
              };
        }
        setRows(nextRows);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadEkskulGrades();
  }, [selectedPeriodId, selectedEkskul, selectedClassId]);

  const handleGradeChange = (studentId: string, nextNilai: 'A' | 'B' | 'C' | 'D') => {
    setRows((prev) => {
      const cur = prev[studentId] || { ikut: true, nilai: 'B', keterangan: '' };
      return {
        ...prev,
        [studentId]: {
          ...cur,
          ikut: true,
          nilai: nextNilai,
          keterangan: ekskulPredicateLabelClient(nextNilai),
        },
      };
    });
  };

  const totalPages = Math.max(1, Math.ceil(students.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedStudents = useMemo(
    () => students.slice((safePage - 1) * pageSize, safePage * pageSize),
    [students, safePage, pageSize]
  );

  const handleSave = async () => {
    if (!selectedPeriodId || !selectedEkskul) return;
    setSaving(true);
    try {
      const items = students.map((st) => {
        const r = rows[st._id] || { ikut: false, nilai: 'B', keterangan: '' };
        return {
          student_id: st._id,
          ikut: r.ikut,
          nilai: r.nilai,
          keterangan: r.keterangan,
        };
      });
      const res = await apiRequest<{ message: string }>('/api/ekskul/grades/bulk', {
        method: 'POST',
        body: JSON.stringify({
          period_id: selectedPeriodId,
          nama_ekskul: selectedEkskul.nama_ekskul,
          items,
        }),
      });
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan nilai ekskul.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadTemplate = async () => {
    if (!selectedPeriodId || !selectedEkskul) return;
    try {
      const safeName = selectedEkskul.nama_ekskul.replace(/[^a-zA-Z0-9_-]/g, '_');
      await downloadWithAuth(
        `/api/ekskul/excel-template?period_id=${encodeURIComponent(selectedPeriodId)}&nama_ekskul=${encodeURIComponent(
          selectedEkskul.nama_ekskul
        )}${selectedClassId ? `&kelas_id=${encodeURIComponent(selectedClassId)}` : ''}`,
        `Template_Ekskul_${safeName}.xlsx`
      );
      onNotify(`Template Excel ekskul ${selectedEkskul.nama_ekskul} (1 sheet) berhasil diunduh.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh template Excel ekskul.', true);
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedPeriodId || !selectedEkskul) return;
    setImportingExcel(true);
    try {
      const extra: Record<string, string> = {
        period_id: selectedPeriodId,
        nama_ekskul: selectedEkskul.nama_ekskul,
      };
      if (selectedClassId) extra.kelas_id = selectedClassId;
      const res = await uploadWithAuth<{ message: string }>('/api/ekskul/excel-import', file, extra);
      onNotify(res.message);
      loadEkskulGrades();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengimpor file Excel ekskul.', true);
    } finally {
      setImportingExcel(false);
    }
  };

  return (
    <div className="space-y-5">
      {inputMode === 'walikelas' && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-800">
          Saat ini mode penilai aktif diatur ke <strong>Wali Kelas</strong>. Anda tetap dapat menyiapkan nilai peserta ekskul di sini, atau ubah penilai menjadi <strong>Pembina / Koordinator Ekskul</strong> melalui menu Dashboard Ekskul.
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Periode Rapor (Aktif)</label>
            <div className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-800 font-medium">
              {activePeriod
                ? `${activePeriod.tahun_ajaran} · ${activePeriod.semester} (${activePeriod.type})`
                : 'Memuat...'}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Ekstrakurikuler</label>
            <select
              value={selectedEkskulId}
              onChange={(e) => setSelectedEkskulId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {ekskulList.map((ex) => (
                <option key={ex._id} value={ex._id}>
                  {ex.nama_ekskul}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Kelas / Rombel</label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Semua Kelas</option>
              {classes.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.nama_kelas}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={!selectedEkskul || students.length === 0}
            onClick={handleDownloadTemplate}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Template Excel
          </button>
          <button
            type="button"
            disabled={importingExcel || !selectedEkskul || students.length === 0}
            onClick={() => excelInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {importingExcel ? 'Mengimpor...' : 'Import Excel'}
          </button>
          <input
            ref={excelInputRef}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={handleImportExcel}
          />
          <button
            type="button"
            disabled={saving || students.length === 0}
            onClick={handleSave}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0088ff] hover:bg-sky-600 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Menyimpan...' : 'Simpan Nilai Ekskul'}
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Memuat daftar murid...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gradient-to-r from-[#0284c7] to-[#0369a1] text-white text-xs font-semibold text-left">
                  <th className="px-4 py-3 w-16 text-center">Ikut</th>
                  <th className="px-4 py-3 min-w-[200px]">Nama Murid</th>
                  <th className="px-4 py-3 w-28">Predikat</th>
                  <th className="px-4 py-3 min-w-[300px]">Keterangan Predikat (Otomatis)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {pagedStudents.map((st) => {
                  const row = rows[st._id] || {
                    ikut: false,
                    nilai: 'B',
                    keterangan: ekskulPredicateLabelClient('B'),
                  };
                  const kelasNama =
                    typeof st.kelas_id === 'object' && st.kelas_id !== null ? st.kelas_id.nama_kelas : '';
                  return (
                    <tr key={st._id} className="odd:bg-white even:bg-slate-50/80 hover:bg-sky-50/75 transition-colors">
                      <td className="px-4 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={row.ikut}
                          onChange={(e) =>
                            setRows((prev) => ({
                              ...prev,
                              [st._id]: { ...row, ikut: e.target.checked },
                            }))
                          }
                          className="rounded border-slate-300 text-[#0088ff]"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{st.nama}</div>
                        <div className="text-xs text-slate-500 font-mono-tabular">
                          {kelasNama ? `${kelasNama} · ` : ''}NISN {st.nisn || '-'}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <select
                          disabled={!row.ikut}
                          value={row.nilai}
                          onChange={(e) => handleGradeChange(st._id, e.target.value as 'A' | 'B' | 'C' | 'D')}
                          className="w-24 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-100"
                        >
                          <option value="A">A</option>
                          <option value="B">B</option>
                          <option value="C">C</option>
                          <option value="D">D</option>
                        </select>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            maxLength={120}
                            disabled={!row.ikut}
                            value={row.keterangan}
                            onChange={(e) =>
                              setRows((prev) => ({
                                ...prev,
                                [st._id]: { ...row, keterangan: e.target.value.slice(0, 120) },
                              }))
                            }
                            placeholder={ekskulPredicateLabelClient(row.nilai)}
                            className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white disabled:bg-slate-100"
                          />
                          <span className="text-[11px] font-mono-tabular text-slate-500 w-12 text-right shrink-0">
                            {row.keterangan.length}/120
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && students.length > 0 && (
          <TablePagination
            totalItems={students.length}
            currentPage={safePage}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            itemLabel="murid"
          />
        )}
      </div>
    </div>
  );
};
