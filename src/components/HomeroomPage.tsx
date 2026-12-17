import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, Plus, Save, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { apiRequest, downloadWithAuth, uploadWithAuth } from '../api';
import {
  AttendanceRecord,
  AuthUser,
  ClassRecord,
  EkskulMaster,
  ExtracurricularRecord,
  GradeRecord,
  HomeroomNoteRecord,
  PeriodRecord,
  SchoolSetting,
  StudentRecord,
  SubjectRecord,
  SubSubjectWeightDoc,
} from '../types';
import { ekskulPredicateLabelClient } from '../utils/terbilang';
import { TablePagination } from './TablePagination';

interface HomeroomPageProps {
  mode: 'kehadiran' | 'ekskul' | 'catatan' | 'recap';
  user: AuthUser;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const HomeroomPage: React.FC<HomeroomPageProps> = ({ mode, user, onNotify }) => {
  const [activePeriod, setActivePeriod] = useState<PeriodRecord | null>(null);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [ekskulMaster, setEkskulMaster] = useState<EkskulMaster[]>([]);
  const [ekskulInputBy, setEkskulInputBy] = useState<'walikelas' | 'pembina'>('walikelas');

  const [selectedClassId, setSelectedClassId] = useState('');

  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [grades, setGrades] = useState<GradeRecord[]>([]);
  const [subSubjectWeights, setSubSubjectWeights] = useState<SubSubjectWeightDoc[]>([]);
  const [attForm, setAttForm] = useState<Record<string, { sakit: number; izin: number; tanpa_keterangan: number }>>({});
  const [noteForm, setNoteForm] = useState<Record<string, string>>({});
  const [ekskuls, setEkskuls] = useState<ExtracurricularRecord[]>([]);
  const [selectedEkskulIds, setSelectedEkskulIds] = useState<string[]>([]);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // New ekskul form state
  const [ekskulStudentId, setEkskulStudentId] = useState('');
  const [ekskulName, setEkskulName] = useState('');
  const [ekskulNilai, setEkskulNilai] = useState<'A' | 'B' | 'C' | 'D'>('B');
  const [ekskulDesc, setEkskulDesc] = useState(ekskulPredicateLabelClient('B'));
  const [noteSuggestions, setNoteSuggestions] = useState<Record<string, string>>({});
  const [loadingBulkAi, setLoadingBulkAi] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importingExcel, setImportingExcel] = useState(false);
  const attExcelInputRef = useRef<HTMLInputElement | null>(null);
  const ekskulExcelInputRef = useRef<HTMLInputElement | null>(null);

  const selectedPeriodId = activePeriod?._id || '';

  useEffect(() => {
    Promise.all([
      apiRequest<PeriodRecord[]>('/api/periods'),
      apiRequest<ClassRecord[]>('/api/classes'),
      apiRequest<EkskulMaster[]>('/api/ekskul-list'),
      apiRequest<SchoolSetting>('/api/settings'),
    ]).then(([pList, cList, exList, s]) => {
      const active = pList.find((p) => p.is_active) || pList[0] || null;
      setActivePeriod(active);
      setClasses(cList);
      setEkskulMaster(exList);
      setEkskulInputBy(s.ekskul_input_by || 'walikelas');
      if (exList.length > 0) {
        setEkskulName(exList[0].nama_ekskul);
      }
      setEkskulDesc(ekskulPredicateLabelClient('B'));
    });
  }, []);

  const allowedClasses = useMemo(() => {
    if (user.role === 'admin' || user.role === 'kurikulum') return classes;
    return classes.filter((c) => user.homeroomClassIds.includes(c._id));
  }, [classes, user]);

  useEffect(() => {
    if (allowedClasses.length > 0 && !allowedClasses.some((c) => c._id === selectedClassId)) {
      setSelectedClassId(allowedClasses[0]._id);
    }
  }, [allowedClasses, selectedClassId]);

  const loadHomeroomData = () => {
    if (!selectedPeriodId || !selectedClassId) return;
    setLoading(true);
    setNoteSuggestions({});
    setSelectedEkskulIds([]);
    setCurrentPage(1);
    apiRequest<{
      students: StudentRecord[];
      subjects: SubjectRecord[];
      grades: GradeRecord[];
      attendances: AttendanceRecord[];
      extracurriculars: ExtracurricularRecord[];
      notes: HomeroomNoteRecord[];
      subSubjectWeights?: SubSubjectWeightDoc[];
    }>(
      `/api/homeroom/data?period_id=${encodeURIComponent(selectedPeriodId)}&kelas_id=${encodeURIComponent(
        selectedClassId
      )}`
    )
      .then((res) => {
        setStudents(res.students);
        setSubjects(res.subjects);
        setGrades(res.grades);
        setEkskuls(res.extracurriculars);
        setSubSubjectWeights(res.subSubjectWeights || []);
        if (res.students.length > 0 && !res.students.some((s) => s._id === ekskulStudentId)) {
          setEkskulStudentId(res.students[0]._id);
        }

        const nextAtt: Record<string, { sakit: number; izin: number; tanpa_keterangan: number }> = {};
        const nextNotes: Record<string, string> = {};
        for (const st of res.students) {
          const att = res.attendances.find((a) => String(a.student_id) === String(st._id));
          nextAtt[st._id] = {
            sakit: att?.sakit ?? 0,
            izin: att?.izin ?? 0,
            tanpa_keterangan: att?.tanpa_keterangan ?? 0,
          };
          const note = res.notes.find((n) => String(n.student_id) === String(st._id));
          nextNotes[st._id] = note?.catatan ?? '';
        }
        setAttForm(nextAtt);
        setNoteForm(nextNotes);
      })
      .catch((err) => onNotify(err instanceof Error ? err.message : 'Gagal memuat data perwalian.', true))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadHomeroomData();
  }, [selectedPeriodId, selectedClassId]);

  useEffect(() => {
    setCurrentPage(1);
    setSelectedEkskulIds([]);
  }, [mode]);

  const syncTemplateDesc = (_nextName: string, nextNilai: 'A' | 'B' | 'C' | 'D') => {
    setEkskulDesc(ekskulPredicateLabelClient(nextNilai));
  };

  const canEditEkskul =
    ekskulInputBy === 'walikelas' || user.role === 'admin' || user.role === 'kurikulum';

  const saveAttendance = async () => {
    if (!selectedPeriodId) return;
    setSaving(true);
    try {
      const items = students.map((st) => ({
        student_id: st._id,
        ...(attForm[st._id] || { sakit: 0, izin: 0, tanpa_keterangan: 0 }),
      }));
      await apiRequest('/api/homeroom/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify({ period_id: selectedPeriodId, kelas_id: selectedClassId, items }),
      });
      onNotify('Data kehadiran murid berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan kehadiran.', true);
    } finally {
      setSaving(false);
    }
  };

  const saveNotes = async () => {
    if (!selectedPeriodId) return;
    setSaving(true);
    try {
      const items = students.map((st) => ({
        student_id: st._id,
        catatan: (noteForm[st._id] || '').slice(0, 300),
      }));
      await apiRequest('/api/homeroom/notes/bulk', {
        method: 'POST',
        body: JSON.stringify({ period_id: selectedPeriodId, kelas_id: selectedClassId, items }),
      });
      onNotify('Catatan wali kelas berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan catatan.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleBulkSuggestNoteAi = async () => {
    if (!selectedPeriodId || !selectedClassId) return;
    setLoadingBulkAi(true);
    try {
      const res = await apiRequest<{ suggestions: Record<string, string> }>('/api/homeroom/ai-note-suggest-bulk', {
        method: 'POST',
        body: JSON.stringify({
          period_id: selectedPeriodId,
          kelas_id: selectedClassId,
        }),
      });
      const count = Object.keys(res.suggestions || {}).length;
      setNoteSuggestions(res.suggestions || {});
      onNotify(`Saran Gemini 3.5 berhasil dibuat untuk ${count} murid. Silakan pilih Terima Saran atau Tolak di tiap baris.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyusun saran massal Gemini 3.5.', true);
    } finally {
      setLoadingBulkAi(false);
    }
  };

  const acceptNoteSuggestion = (studentId: string) => {
    const sug = noteSuggestions[studentId];
    if (!sug) return;
    setNoteForm((prev) => ({ ...prev, [studentId]: sug.slice(0, 300) }));
    setNoteSuggestions((prev) => {
      const next = { ...prev };
      delete next[studentId];
      return next;
    });
    onNotify('Saran catatan wali diterapkan (maks. 300 karakter). Anda dapat mengeditnya sebelum disimpan.');
  };

  const rejectNoteSuggestion = (studentId: string) => {
    setNoteSuggestions((prev) => {
      const next = { ...prev };
      delete next[studentId];
      return next;
    });
  };

  const addEkskul = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ekskulStudentId || !ekskulName || !selectedPeriodId) return;
    try {
      const created = await apiRequest<ExtracurricularRecord>('/api/homeroom/extracurricular', {
        method: 'POST',
        body: JSON.stringify({
          period_id: selectedPeriodId,
          kelas_id: selectedClassId,
          student_id: ekskulStudentId,
          nama_ekskul: ekskulName,
          nilai: ekskulNilai,
          keterangan: ekskulDesc.slice(0, 120),
        }),
      });
      setEkskuls((prev) => [...prev, created]);
      onNotify('Ekstrakurikuler murid ditambahkan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambah ekskul.', true);
    }
  };

  const handleDeleteSelectedEkskul = async () => {
    if (selectedEkskulIds.length === 0) return;
    try {
      await Promise.all(
        selectedEkskulIds.map((id) => apiRequest(`/api/homeroom/extracurricular/${id}`, { method: 'DELETE' }))
      );
      setEkskuls((prev) => prev.filter((e) => !selectedEkskulIds.includes(e._id)));
      onNotify(`${selectedEkskulIds.length} data ekstrakurikuler dihapus.`);
      setSelectedEkskulIds([]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus ekskul.', true);
    }
  };

  const activeItems = mode === 'ekskul' ? ekskuls : students;
  const totalPages = Math.max(1, Math.ceil(activeItems.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedStudents = useMemo(
    () => students.slice((safePage - 1) * pageSize, safePage * pageSize),
    [students, safePage, pageSize]
  );
  const pagedEkskuls = useMemo(
    () => ekskuls.slice((safePage - 1) * pageSize, safePage * pageSize),
    [ekskuls, safePage, pageSize]
  );

  const handleDownloadAttendanceTemplate = async () => {
    if (!selectedPeriodId || !selectedClassId) return;
    try {
      await downloadWithAuth(
        `/api/homeroom/attendance/excel-template?period_id=${encodeURIComponent(selectedPeriodId)}&kelas_id=${encodeURIComponent(
          selectedClassId
        )}`,
        'Template_Kehadiran.xlsx'
      );
      onNotify('Template Excel kehadiran berhasil diunduh.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh template kehadiran.', true);
    }
  };

  const handleImportAttendanceExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedPeriodId || !selectedClassId) return;
    setImportingExcel(true);
    try {
      const res = await uploadWithAuth<{ message: string }>('/api/homeroom/attendance/excel-import', file, {
        period_id: selectedPeriodId,
        kelas_id: selectedClassId,
      });
      onNotify(res.message);
      loadHomeroomData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengimpor Excel kehadiran.', true);
    } finally {
      setImportingExcel(false);
    }
  };

  const handleDownloadEkskulTemplate = async () => {
    if (!selectedPeriodId || !selectedClassId || !ekskulName) return;
    try {
      const safeName = ekskulName.replace(/[^a-zA-Z0-9_-]/g, '_');
      await downloadWithAuth(
        `/api/ekskul/excel-template?period_id=${encodeURIComponent(selectedPeriodId)}&nama_ekskul=${encodeURIComponent(
          ekskulName
        )}&kelas_id=${encodeURIComponent(selectedClassId)}`,
        `Template_Ekskul_${safeName}.xlsx`
      );
      onNotify(`Template Excel ekskul ${ekskulName} (1 sheet) berhasil diunduh.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh template ekskul.', true);
    }
  };

  const handleImportEkskulExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedPeriodId || !selectedClassId || !ekskulName) return;
    setImportingExcel(true);
    try {
      const res = await uploadWithAuth<{ message: string }>('/api/ekskul/excel-import', file, {
        period_id: selectedPeriodId,
        nama_ekskul: ekskulName,
        kelas_id: selectedClassId,
      });
      onNotify(res.message);
      loadHomeroomData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengimpor Excel ekskul.', true);
    } finally {
      setImportingExcel(false);
    }
  };

  if (allowedClasses.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Akun Anda belum ditugaskan sebagai Wali Kelas pada rombel manapun. Hubungi Kurikulum untuk menetapkan Wali Kelas.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Toolbar: Periode Aktif (Read-only) + Kelas Perwalian */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-2xl">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Periode Rapor (Aktif)</label>
            <div className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-800 font-medium">
              {activePeriod
                ? `${activePeriod.tahun_ajaran} · ${activePeriod.semester} (${activePeriod.type})`
                : 'Memuat periode aktif...'}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Kelas Perwalian</label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              {allowedClasses.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.nama_kelas}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          Memuat data kelas...
        </div>
      ) : mode === 'recap' ? (
        /* REKAP NILAI MATRIX */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Rekap Nilai Seluruh Mata Pelajaran</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Menampilkan nilai murid pada periode aktif untuk pengecekan kelengkapan sebelum cetak PDF.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-gradient-to-r from-[#0284c7] to-[#0369a1] text-white text-xs font-semibold">
                  <th className="px-3 py-2.5 text-center w-10 sticky left-0 bg-[#0284c7] z-10">No</th>
                  <th className="px-3 py-2.5 text-left min-w-[180px] sticky left-10 bg-[#0284c7] z-10">Nama Murid</th>
                  {subjects.map((sub) => (
                    <th key={sub._id} className="px-2.5 py-2.5 text-center min-w-[80px]" title={sub.nama_mapel}>
                      <div>{sub.kode_mapel || sub.nama_mapel.slice(0, 8)}</div>
                      <div className="text-[10px] font-normal text-sky-100">KKM {sub.kkm}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {pagedStudents.map((st, idx) => {
                  const rowNum = (safePage - 1) * pageSize + idx + 1;
                  return (
                    <tr key={st._id} className="group odd:bg-white even:bg-slate-50 hover:bg-sky-50/75 transition-colors">
                      <td className="px-3 py-2.5 text-center font-mono-tabular text-slate-500 sticky left-0 group-odd:bg-white group-even:bg-slate-50 group-hover:bg-sky-50">
                        {rowNum}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-900 sticky left-10 group-odd:bg-white group-even:bg-slate-50 group-hover:bg-sky-50 whitespace-nowrap">
                        {st.nama}
                      </td>
                      {subjects.map((sub) => {
                        const matches = grades.filter(
                          (g) => String(g.student_id) === String(st._id) && String(g.subject_id) === String(sub._id)
                        );
                        let display = '-';
                        if (matches.length > 0) {
                          if (sub.sub_mapel.length > 0) {
                            const weightDoc = subSubjectWeights.find(
                              (w) => String(w.subject_id) === String(sub._id)
                            );
                            const weightMap = new Map(
                              (weightDoc?.weights || []).map((w) => [String(w.sub_subject_id), Number(w.bobot) || 0])
                            );
                            const defaultWeight = 100 / sub.sub_mapel.length;
                            let weightedSum = 0;
                            let totalUsedWeight = 0;
                            for (const sm of sub.sub_mapel) {
                              const sg = matches.find((m) => String(m.sub_subject_id || '') === String(sm._id));
                              if (sg && sg.nilai_angka !== null && sg.nilai_angka !== undefined) {
                                const bobot = weightMap.has(String(sm._id))
                                  ? (weightMap.get(String(sm._id)) as number)
                                  : defaultWeight;
                                weightedSum += Number(sg.nilai_angka) * bobot;
                                totalUsedWeight += bobot;
                              }
                            }
                            if (totalUsedWeight > 0) {
                              display = String(Math.round(weightedSum / totalUsedWeight));
                            } else {
                              const nums = matches
                                .map((m) => m.nilai_angka)
                                .filter((v): v is number => v !== null && v !== undefined);
                              display =
                                nums.length > 0 ? String(Math.round(nums.reduce((a, b) => a + b, 0) / nums.length)) : '-';
                            }
                          } else if (sub.format_nilai === 'angka') {
                            display =
                              matches[0].nilai_angka !== null && matches[0].nilai_angka !== undefined
                                ? String(matches[0].nilai_angka)
                                : '-';
                          } else {
                            display = matches[0].nilai_huruf || '-';
                          }
                        }
                        const below = display !== '-' && !Number.isNaN(Number(display)) && Number(display) < sub.kkm;
                        return (
                          <td
                            key={sub._id}
                            className={`px-2.5 py-2.5 text-center font-mono-tabular ${
                              below ? 'text-amber-700 font-semibold bg-amber-50/40' : 'text-slate-700'
                            }`}
                          >
                            {display}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TablePagination
            totalItems={students.length}
            currentPage={safePage}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            itemLabel="murid"
          />
        </div>
      ) : mode === 'kehadiran' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Input Ketidakhadiran Murid</h3>
              <p className="text-xs text-slate-500 mt-0.5">Masukkan jumlah hari Sakit, Izin, dan Tanpa Keterangan secara langsung atau via Excel (1 sheet).</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadAttendanceTemplate}
                disabled={students.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Template Excel
              </button>
              <button
                type="button"
                onClick={() => attExcelInputRef.current?.click()}
                disabled={importingExcel || students.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                {importingExcel ? 'Mengimpor...' : 'Import Excel'}
              </button>
              <input
                ref={attExcelInputRef}
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={handleImportAttendanceExcel}
              />
              <button
                type="button"
                onClick={saveAttendance}
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#0088ff] hover:bg-sky-600 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Menyimpan...' : 'Simpan Kehadiran'}
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gradient-to-r from-[#0284c7] to-[#0369a1] text-white text-xs font-semibold text-left">
                  <th className="px-4 py-3 w-12 text-center">No</th>
                  <th className="px-4 py-3">Nama Murid</th>
                  <th className="px-4 py-3 w-36 text-center">Sakit (hari)</th>
                  <th className="px-4 py-3 w-36 text-center">Izin (hari)</th>
                  <th className="px-4 py-3 w-44 text-center">Tanpa Keterangan (hari)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {pagedStudents.map((st, idx) => {
                  const rowNum = (safePage - 1) * pageSize + idx + 1;
                  const row = attForm[st._id] || { sakit: 0, izin: 0, tanpa_keterangan: 0 };
                  return (
                    <tr key={st._id} className="odd:bg-white even:bg-slate-50/80 hover:bg-sky-50/75 transition-colors">
                      <td className="px-4 py-2.5 text-center font-mono-tabular text-slate-500">{rowNum}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{st.nama}</td>
                      {(['sakit', 'izin', 'tanpa_keterangan'] as const).map((field) => (
                        <td key={field} className="px-4 py-2 text-center">
                          <input
                            type="number"
                            min={0}
                            value={row[field]}
                            onChange={(e) =>
                              setAttForm((prev) => ({
                                ...prev,
                                [st._id]: { ...row, [field]: Math.max(0, Number(e.target.value || 0)) },
                              }))
                            }
                            className="w-24 px-2.5 py-1.5 text-center text-sm font-mono-tabular border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TablePagination
            totalItems={students.length}
            currentPage={safePage}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            itemLabel="murid"
          />
        </div>
      ) : mode === 'ekskul' ? (
        <div className="space-y-5">
          {!canEditEkskul ? (
            <div className="bg-sky-50 border border-sky-200 rounded-xl p-5 text-sm text-sky-900">
              <strong>Mode Penilai Pembina / Koordinator Ekskul Aktif:</strong> Penginputan nilai dan deskripsi ekstrakurikuler saat ini ditugaskan kepada Pembina / Koordinator Ekskul. Data yang sudah diinput tetap tampil di tabel bawah ini untuk keperluan cetak rapor.
            </div>
          ) : (
            <form onSubmit={addEkskul} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">Tambah Kegiatan Ekstrakurikuler Murid</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pilih ekstrakurikuler lalu tambahkan manual atau unduh/impor Excel (1 sheet) untuk ekskul terpilih.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleDownloadEkskulTemplate}
                    disabled={!ekskulName || students.length === 0}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Template Excel ({ekskulName || 'Ekskul'})
                  </button>
                  <button
                    type="button"
                    onClick={() => ekskulExcelInputRef.current?.click()}
                    disabled={importingExcel || !ekskulName || students.length === 0}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {importingExcel ? 'Mengimpor...' : 'Import Excel'}
                  </button>
                  <input
                    ref={ekskulExcelInputRef}
                    type="file"
                    accept=".xlsx,.xls"
                    className="hidden"
                    onChange={handleImportEkskulExcel}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Murid</label>
                  <select
                    value={ekskulStudentId}
                    onChange={(e) => setEkskulStudentId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {students.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.nama}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Ekstrakurikuler</label>
                  <select
                    value={ekskulName}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setEkskulName(nextName);
                      syncTemplateDesc(nextName, ekskulNilai);
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {ekskulMaster.map((ex) => (
                      <option key={ex._id} value={ex.nama_ekskul}>
                        {ex.nama_ekskul}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-1">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Nilai</label>
                  <select
                    value={ekskulNilai}
                    onChange={(e) => {
                      const nextVal = e.target.value as 'A' | 'B' | 'C' | 'D';
                      setEkskulNilai(nextVal);
                      syncTemplateDesc(ekskulName, nextVal);
                    }}
                    className="w-full px-2 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="A">A</option>
                    <option value="B">B</option>
                    <option value="C">C</option>
                    <option value="D">D</option>
                  </select>
                </div>
                <div className="md:col-span-3">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-600">Keterangan / Capaian</label>
                    <span className="text-[11px] font-mono-tabular text-slate-500">
                      {ekskulDesc.length}/120
                    </span>
                  </div>
                  <input
                    type="text"
                    maxLength={120}
                    value={ekskulDesc}
                    onChange={(e) => setEkskulDesc(e.target.value.slice(0, 120))}
                    placeholder={ekskulPredicateLabelClient(ekskulNilai)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="md:col-span-2">
                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#0088ff] hover:bg-sky-600 text-white text-sm font-medium rounded-lg whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    Tambah
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {canEditEkskul && (
              <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={selectedEkskulIds.length === 0}
                  onClick={handleDeleteSelectedEkskul}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus Terpilih
                </button>
                {selectedEkskulIds.length > 0 && (
                  <span className="text-xs font-medium text-sky-700 ml-1">{selectedEkskulIds.length} dipilih</span>
                )}
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gradient-to-r from-[#0284c7] to-[#0369a1] text-white text-xs font-semibold text-left">
                    {canEditEkskul && (
                      <th className="px-3 py-3 w-11 text-center">
                        <input
                          type="checkbox"
                          checked={
                            pagedEkskuls.length > 0 &&
                            pagedEkskuls.every((ex) => selectedEkskulIds.includes(ex._id))
                          }
                          onChange={() => {
                            const pageIds = pagedEkskuls.map((ex) => ex._id);
                            const allSel = pageIds.length > 0 && pageIds.every((id) => selectedEkskulIds.includes(id));
                            if (allSel) {
                              setSelectedEkskulIds((prev) => prev.filter((id) => !pageIds.includes(id)));
                            } else {
                              setSelectedEkskulIds((prev) => Array.from(new Set([...prev, ...pageIds])));
                            }
                          }}
                          aria-label="Pilih semua data ekskul di halaman ini"
                          className="rounded border-white/60 bg-white/90 text-[#0088ff]"
                        />
                      </th>
                    )}
                    <th className="px-4 py-3">Nama Murid</th>
                    <th className="px-4 py-3">Ekstrakurikuler</th>
                    <th className="px-4 py-3 w-20 text-center">Nilai</th>
                    <th className="px-4 py-3">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80">
                  {pagedEkskuls.length === 0 ? (
                    <tr>
                      <td colSpan={canEditEkskul ? 5 : 4} className="px-4 py-6 text-center text-slate-500">
                        Belum ada data ekstrakurikuler pada kelas &amp; periode aktif ini.
                      </td>
                    </tr>
                  ) : (
                    pagedEkskuls.map((ex) => {
                      const st = students.find((s) => s._id === ex.student_id);
                      const checked = selectedEkskulIds.includes(ex._id);
                      return (
                        <tr
                          key={ex._id}
                          className={`transition-colors ${
                            checked ? 'bg-sky-100/80' : 'odd:bg-white even:bg-slate-50/80 hover:bg-sky-50/75'
                          }`}
                        >
                          {canEditEkskul && (
                            <td className="px-3 py-2.5 text-center">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSelectedEkskulIds((prev) =>
                                    prev.includes(ex._id) ? prev.filter((x) => x !== ex._id) : [...prev, ex._id]
                                  )
                                }
                                aria-label={`Pilih ekskul ${st?.nama || ''} ${ex.nama_ekskul}`}
                                className="rounded border-slate-300 text-[#0088ff]"
                              />
                            </td>
                          )}
                          <td className="px-4 py-2.5 font-medium text-slate-900">{st?.nama || '-'}</td>
                          <td className="px-4 py-2.5 text-slate-700">{ex.nama_ekskul}</td>
                          <td className="px-4 py-2.5 text-center font-mono-tabular font-semibold text-slate-800">
                            {ex.nilai || 'B'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {ex.keterangan?.trim() || ekskulPredicateLabelClient(ex.nilai)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <TablePagination
              totalItems={ekskuls.length}
              currentPage={safePage}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
              itemLabel="entri ekskul"
            />
          </div>
        </div>
      ) : (
        /* CATATAN WALI KELAS — 1 BUTTON GEMINI MASSAL + TERIMA/TOLAK DI TIAP MURID */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Catatan Wali Kelas</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Catatan perkembangan akademik, ekskul, kehadiran, serta motivasi murid (maksimal 300 karakter). Gunakan tombol saran massal untuk menyusun draf bagi seluruh murid di kelas ini.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleBulkSuggestNoteAi}
                disabled={loadingBulkAi || students.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold rounded-lg whitespace-nowrap disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                {loadingBulkAi ? 'Menyusun Saran Semua Murid...' : 'Saran Gemini 3.5 (Semua Murid)'}
              </button>
              <button
                type="button"
                onClick={saveNotes}
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#0088ff] hover:bg-sky-600 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Menyimpan...' : 'Simpan Catatan'}
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-200">
            {pagedStudents.map((st, idx) => {
              const rowNum = (safePage - 1) * pageSize + idx + 1;
              const noteText = noteForm[st._id] || '';
              const sug = noteSuggestions[st._id];
              return (
                <div key={st._id} className="p-4 flex flex-col lg:flex-row lg:items-start gap-3 odd:bg-white even:bg-sky-50/40">
                  <div className="lg:w-60 shrink-0">
                    <div className="text-sm font-medium text-slate-900">
                      {rowNum}. {st.nama}
                    </div>
                    <div className="text-xs text-slate-500 font-mono-tabular mt-0.5">NISN {st.nisn || '-'}</div>
                  </div>

                  <div className="flex-1 space-y-2">
                    {sug && (
                      <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg space-y-2">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-amber-900">
                          <span>Saran Gemini 3.5 (Berdasarkan Nilai, Ekskul &amp; Kehadiran)</span>
                          <span className="font-mono-tabular">{sug.length}/300</span>
                        </div>
                        <p className="text-xs text-slate-800 leading-relaxed">{sug}</p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => acceptNoteSuggestion(st._id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0088ff] hover:bg-sky-600 text-white text-xs font-semibold rounded-md"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Terima Saran
                          </button>
                          <button
                            type="button"
                            onClick={() => rejectNoteSuggestion(st._id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-md"
                          >
                            <X className="w-3.5 h-3.5" />
                            Tolak
                          </button>
                        </div>
                      </div>
                    )}
                    <div>
                      <textarea
                        rows={2}
                        maxLength={300}
                        value={noteText}
                        onChange={(e) =>
                          setNoteForm((prev) => ({ ...prev, [st._id]: e.target.value.slice(0, 300) }))
                        }
                        placeholder="Tuliskan catatan wali kelas & motivasi (maks. 300 karakter)..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                      <div className="flex justify-end mt-1">
                        <span
                          className={`text-[11px] font-mono-tabular ${
                            noteText.length >= 300 ? 'text-amber-700 font-semibold' : 'text-slate-500'
                          }`}
                        >
                          {noteText.length}/300 karakter
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <TablePagination
            totalItems={students.length}
            currentPage={safePage}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            itemLabel="murid"
          />
        </div>
      )}
    </div>
  );
};
