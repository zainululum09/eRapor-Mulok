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

/* 7. TANGGAL RAPOR (PERIODE, TAHUN AJARAN, TITIMANGSA & KEPSEK) */
export const TanggalRaporSection: React.FC<{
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
      onNotify('Titimangsa & identitas Kepala Sekolah berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan titimangsa.', true);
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
        <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            Pengaturan ukuran kertas, margin, tampilan submapel, dan posisi tanda tangan Kepala Sekolah dapat diatur seragam melalui menu{' '}
            <strong className="text-[#0c4a36]">Pengaturan Cetak</strong>.
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] text-white text-sm font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            <Save className="w-4 h-4" />
            Simpan Titimangsa &amp; Kepsek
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

