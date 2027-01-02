import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Save, Upload } from 'lucide-react';
import { apiRequest, downloadWithAuth, isUnauthorizedError, uploadWithAuth } from '../../api';
import {
  AuthUser,
  ClassRecord,
  EkskulMaster,
  ExtracurricularRecord,
  PeriodRecord,
  SchoolSetting,
  StudentRecord,
} from '../../types';
import { ekskulPredicateLabelClient, hasRoleClient } from '../../utils/terbilang';
import { TablePagination } from '../TablePagination';

/* 5. INPUT NILAI EKSKUL (HANYA PESERTA TERDAFTAR) */
interface EkskulGradeRow {
  nilai: 'A' | 'B' | 'C' | 'D';
  keterangan: string;
}

export const EkskulNilaiSection: React.FC<{ user: AuthUser; onNotify: (m: string, e?: boolean) => void }> = ({
  user,
  onNotify,
}) => {
  const isCoordinator = hasRoleClient(user, 'admin', 'kurikulum', 'koordinator_ekskul');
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
    const ekskulEndpoint = isCoordinator ? '/api/ekskul-list' : '/api/ekskul-list?mine=true';
    Promise.all([
      apiRequest<PeriodRecord[]>('/api/periods'),
      apiRequest<EkskulMaster[]>(ekskulEndpoint),
      apiRequest<ClassRecord[]>('/api/classes'),
      apiRequest<SchoolSetting>('/api/settings'),
    ])
      .then(([pList, eList, cList, s]) => {
        const active = pList.find((p) => p.is_active) || pList[0] || null;
        setActivePeriod(active);
        setEkskulList(eList);
        setClasses(cList);
        setInputMode(s.ekskul_input_by || 'walikelas');
        if (eList.length > 0) setSelectedEkskulId(eList[0]._id);
      })
      .catch((err) => {
        if (!isUnauthorizedError(err)) {
          onNotify(err instanceof Error ? err.message : 'Gagal memuat data nilai ekstrakurikuler.', true);
        }
      });
  }, [isCoordinator, onNotify]);

  const selectedEkskul = useMemo(
    () => ekskulList.find((e) => e._id === selectedEkskulId) || null,
    [ekskulList, selectedEkskulId]
  );

  const loadEkskulGrades = () => {
    if (!selectedPeriodId || !selectedEkskul) return;
    setLoading(true);
    apiRequest<{ students: StudentRecord[]; entries: ExtracurricularRecord[] }>(
      `/api/ekskul/grades?only_participants=true&period_id=${encodeURIComponent(selectedPeriodId)}&nama_ekskul=${encodeURIComponent(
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
          nextRows[st._id] = {
            nilai: pred,
            keterangan: existing?.keterangan?.trim() || ekskulPredicateLabelClient(pred),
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
    setRows((prev) => ({
      ...prev,
      [studentId]: {
        nilai: nextNilai,
        keterangan: ekskulPredicateLabelClient(nextNilai),
      },
    }));
  };

  const totalPages = Math.max(1, Math.ceil(students.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedStudents = useMemo(
    () => students.slice((safePage - 1) * pageSize, safePage * pageSize),
    [students, safePage, pageSize]
  );

  const handleSave = async () => {
    if (!selectedPeriodId || !selectedEkskul || students.length === 0) return;
    setSaving(true);
    try {
      const items = students.map((st) => {
        const r = rows[st._id] || { nilai: 'B', keterangan: '' };
        return {
          student_id: st._id,
          ikut: true,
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
      onNotify(`Template Excel ekskul ${selectedEkskul.nama_ekskul} berhasil diunduh.`);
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
    <div className="space-y-4">
      {inputMode === 'walikelas' && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-800">
          {isCoordinator ? (
            <>
              Saat ini mode penilai aktif diatur ke <strong>Wali Kelas</strong>. Anda tetap dapat menyiapkan nilai ekskul di sini, atau ubah penilai menjadi <strong>Pembina / Koordinator Ekskul</strong> melalui menu Dashboard Ekskul.
            </>
          ) : (
            <>
              Saat ini mode penilai aktif diatur ke <strong>Wali Kelas</strong>. Anda tetap dapat menginput nilai untuk peserta ekstrakurikuler yang Anda bina di sini.
            </>
          )}
        </div>
      )}

      {ekskulList.length === 0 && !loading && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
          {isCoordinator
            ? 'Belum ada ekstrakurikuler aktif. Tambahkan ekstrakurikuler terlebih dahulu melalui menu Daftar Ekskul.'
            : 'Akun Anda belum ditugaskan sebagai pembina pada ekstrakurikuler manapun. Hubungi Koordinator Ekskul untuk penetapan ekskul binaan Anda.'}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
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
            <label className="block text-xs font-medium text-slate-600 mb-1">Filter Kelas</label>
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
            disabled={!selectedEkskul}
            onClick={handleDownloadTemplate}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Template Excel
          </button>
          <button
            type="button"
            disabled={importingExcel || !selectedEkskul}
            onClick={() => excelInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {importingExcel ? 'Mengimpor...' : 'Import Excel'}
          </button>
          <input
            ref={excelInputRef}
            type="file"
            accept=".xlsx,.csv"
            className="hidden"
            onChange={handleImportExcel}
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Memuat peserta ekstrakurikuler...</div>
        ) : students.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-600 space-y-1">
            <p className="font-semibold text-slate-800">
              Belum ada peserta terdaftar untuk {selectedEkskul?.nama_ekskul || 'ekskul ini'}{selectedClassId ? ' pada kelas yang dipilih' : ''}.
            </p>
            <p className="text-xs text-slate-500">
              Silakan tambahkan murid peserta terlebih dahulu melalui menu <strong>Peserta Ekskul</strong>.
            </p>
          </div>
        ) : (
          <div className="data-table-shell table-scroll">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold">
                  <th className="px-3 py-3 w-12 text-center">No</th>
                  <th className="px-4 py-3 min-w-[200px] text-center">Nama Murid</th>
                  <th className="px-4 py-3 w-28 text-center">Kelas</th>
                  <th className="px-4 py-3 w-28 text-center">Predikat</th>
                  <th className="px-4 py-3 min-w-[280px] text-center">Keterangan Predikat (Maks. 120 Karakter)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {pagedStudents.map((st, idx) => {
                  const rowNum = (safePage - 1) * pageSize + idx + 1;
                  const row = rows[st._id] || {
                    nilai: 'B',
                    keterangan: ekskulPredicateLabelClient('B'),
                  };
                  const kelasNama =
                    typeof st.kelas_id === 'object' && st.kelas_id !== null ? st.kelas_id.nama_kelas : '-';
                  return (
                    <tr key={st._id} className="odd:bg-white even:bg-slate-50/80 hover:bg-emerald-50/75 transition-colors">
                      <td className="px-3 py-2.5 text-center font-mono-tabular text-slate-500">{rowNum}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">{st.nama}</div>
                        <div className="text-xs text-slate-500 font-mono-tabular">NISN {st.nisn || '-'}</div>
                      </td>
                      <td className="px-4 py-2.5 text-center text-xs font-medium text-slate-700">{kelasNama}</td>
                      <td className="px-4 py-2.5 text-center">
                        <select
                          value={row.nilai}
                          onChange={(e) => handleGradeChange(st._id, e.target.value as 'A' | 'B' | 'C' | 'D')}
                          className="w-20 px-2.5 py-1.5 text-sm text-center font-semibold border border-slate-300 rounded-md bg-white"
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
                            value={row.keterangan}
                            onChange={(e) =>
                              setRows((prev) => ({
                                ...prev,
                                [st._id]: { ...row, keterangan: e.target.value.slice(0, 120) },
                              }))
                            }
                            placeholder={ekskulPredicateLabelClient(row.nilai)}
                            className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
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
          <>
            <TablePagination
              totalItems={students.length}
              currentPage={safePage}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
              itemLabel="peserta"
            />
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-600">
                Menampilkan <strong className="font-mono-tabular">{students.length}</strong> peserta terdaftar pada{' '}
                <strong>{selectedEkskul?.nama_ekskul}</strong>.
              </span>
              <button
                type="button"
                disabled={saving || students.length === 0}
                onClick={handleSave}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Menyimpan...' : 'Simpan Nilai Ekskul'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
