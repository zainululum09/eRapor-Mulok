import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, Edit3, Plus, Save, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { apiRequest, downloadWithAuth, uploadWithAuth } from '../../api';
import { askConfirm, hideLoading, reportError, showLoading } from '../../utils/notify';
import {
  ClassRecord,
  EkskulGradeDescRecord,
  EkskulMaster,
  ExtracurricularRecord,
  PeriodRecord,
  SchoolSetting,
  StudentRecord,
  UserRecord,
} from '../../types';
import { ekskulPredicateLabelClient, formatNamaGelar } from '../../utils/terbilang';
import { TablePagination } from '../TablePagination';

/* 2. DAFTAR EKSKUL & PENETAPAN PEMBINA */
export const EkskulDaftarSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [list, setList] = useState<EkskulMaster[]>([]);
  const [teachers, setTeachers] = useState<UserRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nama, setNama] = useState('');
  const [pembinaId, setPembinaId] = useState('');
  const [pembinaName, setPembinaName] = useState('');
  const [deskripsiUmum, setDeskripsiUmum] = useState('');
  const [savingModal, setSavingModal] = useState(false);

  const loadList = async () => {
    const [rows, uList] = await Promise.all([
      apiRequest<EkskulMaster[]>('/api/ekskul-list'),
      apiRequest<UserRecord[]>('/api/users').catch(() => [] as UserRecord[]),
    ]);
    setList(rows);
    setTeachers(uList.filter((u) => u.is_active && u.role !== 'admin'));
    setSelectedIds((prev) => prev.filter((id) => rows.some((r) => r._id === id)));
  };

  useEffect(() => {
    void loadList();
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
    setPembinaId('');
    setPembinaName('');
    setDeskripsiUmum('');
    setModalOpen(true);
  };

  const openEditModal = (ex: EkskulMaster) => {
    const curPembinaId =
      typeof ex.pembina_id === 'object' && ex.pembina_id !== null
        ? ex.pembina_id._id
        : typeof ex.pembina_id === 'string'
        ? ex.pembina_id
        : '';
    setEditingId(ex._id);
    setNama(ex.nama_ekskul);
    setPembinaId(curPembinaId);
    setPembinaName(ex.pembina || '');
    setDeskripsiUmum(ex.deskripsi_umum || '');
    setModalOpen(true);
  };

  const handleSelectTeacher = (guruId: string) => {
    setPembinaId(guruId);
    if (guruId) {
      const guru = teachers.find((t) => t._id === guruId);
      if (guru) {
        setPembinaName(formatNamaGelar(guru.nama_lengkap, guru.gelar));
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nama.trim()) return;
    setSavingModal(true);
    try {
      const payload = {
        nama_ekskul: nama.trim(),
        pembina_id: pembinaId || null,
        pembina: pembinaName.trim(),
        deskripsi_umum: deskripsiUmum.trim(),
      };
      if (editingId) {
        await apiRequest(`/api/ekskul-list/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify('Data ekstrakurikuler & pembina berhasil diperbarui.');
      } else {
        await apiRequest('/api/ekskul-list', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('Ekstrakurikuler baru berhasil ditambahkan.');
      }
      setModalOpen(false);
      setSelectedIds([]);
      await loadList();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan ekstrakurikuler.', true);
    } finally {
      setSavingModal(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    const confirmed = await askConfirm({
      title: 'Nonaktifkan Ekstrakurikuler?',
      message: `Sebanyak ${selectedIds.length} ekstrakurikuler terpilih akan dinonaktifkan. Lanjutkan?`,
      okLabel: 'Ya, Nonaktifkan',
      danger: true,
    });
    if (!confirmed) return;
    showLoading('Menonaktifkan ekstrakurikuler...');
    try {
      await Promise.all(selectedIds.map((id) => apiRequest(`/api/ekskul-list/${id}`, { method: 'DELETE' })));
      onNotify(`${selectedIds.length} ekstrakurikuler dinonaktifkan.`);
      setSelectedIds([]);
      await loadList();
    } catch (err) {
      reportError('Gagal Menonaktifkan', err instanceof Error ? err.message : 'Gagal menghapus ekstrakurikuler.');
    } finally {
      hideLoading();
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900">Daftar Ekstrakurikuler &amp; Penetapan Pembina</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Kelola daftar ekstrakurikuler beserta pembinanya. Klik tombol <strong>Edit</strong> pada baris ekskul untuk mengubah atau menetapkan pembina.
          </p>
        </div>

        {/* Top Action Toolbar */}
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0c4a36] hover:bg-[#065f46] text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Ekskul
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

        <div className="data-table-shell table-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold">
                <th className="px-3 py-3 w-11 text-center">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleSelectAllPage}
                    aria-label="Pilih semua ekskul di halaman ini"
                    className="rounded border-white/60 bg-white/90 text-[#0c4a36]"
                  />
                </th>
                <th className="px-4 py-3 text-center">Nama Ekstrakurikuler</th>
                <th className="px-4 py-3 text-center">Pembina</th>
                <th className="px-4 py-3 text-center">Keterangan</th>
                <th className="px-3 py-3 w-24 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {pagedList.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Belum ada ekstrakurikuler aktif.
                  </td>
                </tr>
              ) : (
                pagedList.map((ex) => {
                  const checked = selectedIds.includes(ex._id);
                  const linkedGuru =
                    typeof ex.pembina_id === 'object' && ex.pembina_id !== null
                      ? formatNamaGelar(ex.pembina_id.nama_lengkap, ex.pembina_id.gelar)
                      : '';
                  return (
                    <tr
                      key={ex._id}
                      className={`transition-colors ${
                        checked ? 'bg-emerald-100/80' : 'odd:bg-white even:bg-slate-50/80 hover:bg-emerald-50/75'
                      }`}
                    >
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRow(ex._id)}
                          aria-label={`Pilih ${ex.nama_ekskul}`}
                          className="rounded border-slate-300 text-[#0c4a36]"
                        />
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{ex.nama_ekskul}</td>
                      <td className="px-4 py-2.5 text-slate-700">
                        <div>{ex.pembina || linkedGuru || '-'}</div>
                        {linkedGuru && (
                          <div className="text-[11px] text-emerald-700">Akun Sekolah</div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">{ex.deskripsi_umum || '-'}</td>
                      <td className="px-3 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => openEditModal(ex)}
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
          totalItems={list.length}
          currentPage={safePage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="ekskul"
        />
      </div>

      {/* Modal Tambah / Edit Ekskul + Penetapan Pembina */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-emerald-50/70">
              <h3 className="text-base font-bold text-slate-900">
                {editingId ? 'Edit Ekstrakurikuler & Pembina' : 'Tambah Ekstrakurikuler Baru'}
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
                  Pilih Pembina (Akun Guru / Staf Sekolah)
                </label>
                <select
                  value={pembinaId}
                  onChange={(e) => handleSelectTeacher(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Pembina Luar / Input Manual --</option>
                  {teachers.map((t) => (
                    <option key={t._id} value={t._id}>
                      {formatNamaGelar(t.nama_lengkap, t.gelar)}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  Akun yang dipilih otomatis mendapat akses <strong>Pembina Ekskul</strong> untuk mendata murid peserta &amp; menginput nilai ekskul ini (bisa membina lebih dari 1 ekskul).
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Nama Tampil Pembina
                </label>
                <input
                  type="text"
                  value={pembinaName}
                  onChange={(e) => setPembinaName(e.target.value)}
                  placeholder="Otomatis terisi dari akun guru atau ketik manual..."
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

