import React, { useEffect, useMemo, useState } from 'react';
import { Save, Search } from 'lucide-react';
import { apiRequest, isUnauthorizedError } from '../../api';
import {
  AuthUser,
  ClassRecord,
  EkskulMaster,
  ExtracurricularRecord,
  PeriodRecord,
  StudentRecord,
} from '../../types';
import { hasRoleClient } from '../../utils/terbilang';
import { TablePagination } from '../TablePagination';

/* ATUR PESERTA EKSKUL (TERPISAH DARI INPUT NILAI) */
export const EkskulPesertaSection: React.FC<{ user: AuthUser; onNotify: (m: string, e?: boolean) => void }> = ({
  user,
  onNotify,
}) => {
  const isCoordinator = hasRoleClient(user, 'admin', 'kurikulum', 'koordinator_ekskul');
  const [activePeriod, setActivePeriod] = useState<PeriodRecord | null>(null);
  const [ekskulList, setEkskulList] = useState<EkskulMaster[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);

  const [selectedEkskulId, setSelectedEkskulId] = useState('');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [search, setSearch] = useState('');

  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const selectedPeriodId = activePeriod?._id || '';

  useEffect(() => {
    const ekskulEndpoint = isCoordinator ? '/api/ekskul-list' : '/api/ekskul-list?mine=true';
    Promise.all([
      apiRequest<PeriodRecord[]>('/api/periods'),
      apiRequest<EkskulMaster[]>(ekskulEndpoint),
      apiRequest<ClassRecord[]>('/api/classes'),
    ])
      .then(([pList, eList, cList]) => {
        const active = pList.find((p) => p.is_active) || pList[0] || null;
        setActivePeriod(active);
        setEkskulList(eList);
        setClasses(cList);
        if (eList.length > 0) setSelectedEkskulId(eList[0]._id);
        if (cList.length > 0) setSelectedClassId(cList[0]._id);
      })
      .catch((err) => {
        if (!isUnauthorizedError(err)) {
          onNotify(err instanceof Error ? err.message : 'Gagal memuat data peserta ekstrakurikuler.', true);
        }
      });
  }, [isCoordinator, onNotify]);

  const selectedEkskul = useMemo(
    () => ekskulList.find((e) => e._id === selectedEkskulId) || null,
    [ekskulList, selectedEkskulId]
  );

  const loadParticipants = () => {
    if (!selectedPeriodId || !selectedEkskul) return;
    setLoading(true);
    apiRequest<{ students: StudentRecord[]; entries: ExtracurricularRecord[] }>(
      `/api/ekskul/grades?period_id=${encodeURIComponent(selectedPeriodId)}&nama_ekskul=${encodeURIComponent(
        selectedEkskul.nama_ekskul
      )}${selectedClassId ? `&kelas_id=${encodeURIComponent(selectedClassId)}` : ''}`
    )
      .then((res) => {
        setStudents(res.students);
        setSelectedIds(new Set(res.entries.map((e) => String(e.student_id))));
        setCurrentPage(1);
      })
      .catch((err) => {
        onNotify(err instanceof Error ? err.message : 'Gagal memuat daftar murid.', true);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadParticipants();
  }, [selectedPeriodId, selectedEkskul, selectedClassId]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (st) => st.nama.toLowerCase().includes(q) || (st.nisn || '').toLowerCase().includes(q)
    );
  }, [students, search]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedStudents = useMemo(
    () => filteredStudents.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredStudents, safePage, pageSize]
  );

  const allPageSelected = pagedStudents.length > 0 && pagedStudents.every((s) => selectedIds.has(s._id));
  const toggleSelectAllPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        pagedStudents.forEach((s) => next.delete(s._id));
      } else {
        pagedStudents.forEach((s) => next.add(s._id));
      }
      return next;
    });
  };

  const toggleStudent = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSave = async () => {
    if (!selectedPeriodId || !selectedEkskul) return;
    setSaving(true);
    try {
      const scopeIds = students.map((s) => s._id);
      const checkedIds = scopeIds.filter((id) => selectedIds.has(id));
      const res = await apiRequest<{ message: string }>('/api/ekskul/participants/bulk', {
        method: 'POST',
        body: JSON.stringify({
          period_id: selectedPeriodId,
          nama_ekskul: selectedEkskul.nama_ekskul,
          student_ids: checkedIds,
          scope_student_ids: scopeIds,
        }),
      });
      onNotify(res.message);
      loadParticipants();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan peserta ekskul.', true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {ekskulList.length === 0 && !loading && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
          {isCoordinator
            ? 'Belum ada ekstrakurikuler aktif. Tambahkan ekstrakurikuler terlebih dahulu melalui menu Daftar Ekskul.'
            : 'Akun Anda belum ditugaskan sebagai pembina pada ekstrakurikuler manapun. Hubungi Koordinator Ekskul untuk penetapan ekskul binaan Anda.'}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Atur Peserta Ekstrakurikuler</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Centang murid yang mengikuti kegiatan ini. Nilai murid yang sudah terdaftar tidak akan hilang selama centangnya tetap aktif. Setelah selesai, isi predikat &amp; keterangan pada menu <strong>Input Nilai Ekskul</strong>.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Periode Rapor (Aktif)</label>
            <div className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-800 font-medium truncate">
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
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Cari Murid</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Nama atau NISN..."
                className="w-full pl-8 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Memuat daftar murid...</div>
        ) : (
          <div className="data-table-shell table-scroll">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold">
                  <th className="px-3 py-3 w-14 text-center">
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
                  <th className="px-4 py-3 w-36 text-center">NISN</th>
                  <th className="px-4 py-3 w-32 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {pagedStudents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      Tidak ada murid yang sesuai dengan filter.
                    </td>
                  </tr>
                ) : (
                  pagedStudents.map((st, idx) => {
                    const checked = selectedIds.has(st._id);
                    const rowNum = (safePage - 1) * pageSize + idx + 1;
                    const kelasNama =
                      typeof st.kelas_id === 'object' && st.kelas_id !== null ? st.kelas_id.nama_kelas : '-';
                    return (
                      <tr
                        key={st._id}
                        className={`transition-colors cursor-pointer ${
                          checked ? 'bg-emerald-50/90' : 'odd:bg-white even:bg-slate-50/70 hover:bg-emerald-50/50'
                        }`}
                        onClick={() => toggleStudent(st._id)}
                      >
                        <td className="px-3 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleStudent(st._id)}
                            aria-label={`Ikutkan ${st.nama}`}
                            className="rounded border-slate-300 text-[#0c4a36]"
                          />
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono-tabular text-slate-500">{rowNum}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{st.nama}</td>
                        <td className="px-4 py-2.5 text-center text-slate-700">{kelasNama}</td>
                        <td className="px-4 py-2.5 text-center font-mono-tabular text-xs text-slate-600">
                          {st.nisn || '-'}
                        </td>
                        <td className="px-4 py-2.5 text-center text-xs font-semibold">
                          {checked ? (
                            <span className="text-emerald-700">Peserta Aktif</span>
                          ) : (
                            <span className="text-slate-400">Belum Ikut</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {!loading && filteredStudents.length > 0 && (
          <TablePagination
            totalItems={filteredStudents.length}
            currentPage={safePage}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            itemLabel="murid"
          />
        )}

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-600">
            Terpilih <strong className="font-mono-tabular text-emerald-800">{selectedIds.size}</strong> peserta pada tampilan{' '}
            <strong>{selectedClassId ? classes.find((c) => c._id === selectedClassId)?.nama_kelas || 'Kelas' : 'Semua Kelas'}</strong>.
          </span>
          <button
            type="button"
            disabled={saving || !selectedEkskul || students.length === 0}
            onClick={handleSave}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Menyimpan...' : 'Simpan Peserta Ekskul'}
          </button>
        </div>
      </div>
    </div>
  );
};
