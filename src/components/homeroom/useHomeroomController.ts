import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Save,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest, downloadAuthenticatedPdf, downloadWithAuth, isUnauthorizedError, postDownloadWithAuth, uploadWithAuth } from '../../api';
import {
  AttendanceRecord,
  AuthUser,
  ClassRecord,
  EkskulMaster,
  ExtracurricularRecord,
  GradeFormat,
  GradeRecord,
  HomeroomNoteRecord,
  PeriodRecord,
  SchoolSetting,
  StudentRecord,
  SubjectRecord,
} from '../../types';
import { TablePagination } from '../TablePagination';
import { filterActiveSubMapelForTingkatClient, roundUpScoreClient } from '../../utils/terbilang';
import {
  type ComputedLegerRow,
  type EkskulSlot,
  type HomeroomPageProps,
  type LegerSubjectColumn,
  type ParsedEraporState,
  makeEmptySlots,
} from './types';

export function useHomeroomController({ mode, user, onNotify }: HomeroomPageProps) {
  const [activePeriod, setActivePeriod] = useState<PeriodRecord | null>(null);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [ekskulMaster, setEkskulMaster] = useState<EkskulMaster[]>([]);
  const [ekskulInputBy, setEkskulInputBy] = useState<'walikelas' | 'pembina'>('walikelas');

  const [selectedClassId, setSelectedClassId] = useState('');

  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [assignedSubjectIds, setAssignedSubjectIds] = useState<string[]>([]);
  const [grades, setGrades] = useState<GradeRecord[]>([]);
  const [attForm, setAttForm] = useState<Record<string, { sakit: number; izin: number; tanpa_keterangan: number }>>({});
  const [noteForm, setNoteForm] = useState<Record<string, string>>({});
  const [ekskulSlots, setEkskulSlots] = useState<Record<string, EkskulSlot[]>>({});

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Leger Nilai controls
  const [legerMode, setLegerMode] = useState<'mulok' | 'gabungan'>('mulok');
  const [sortBy, setSortBy] = useState<'nama' | 'jumlah'>('nama');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [mulokWeightPct, setMulokWeightPct] = useState<number>(50);
  const [eraporData, setEraporData] = useState<ParsedEraporState | null>(null);
  const [parsingErapor, setParsingErapor] = useState(false);
  const [exportingLeger, setExportingLeger] = useState<'excel' | 'pdf' | null>(null);

  const [noteSuggestions, setNoteSuggestions] = useState<Record<string, string>>({});
  const [noteStyle, setNoteStyle] = useState<'formal' | 'hangat' | 'santai'>('hangat');
  const [noteSuggestionStyle, setNoteSuggestionStyle] = useState<'formal' | 'hangat' | 'santai'>('hangat');
  const [loadingBulkAi, setLoadingBulkAi] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importingExcel, setImportingExcel] = useState(false);
  const attExcelInputRef = useRef<HTMLInputElement | null>(null);
  const ekskulExcelInputRef = useRef<HTMLInputElement | null>(null);

  const selectedPeriodId = activePeriod?._id || '';
  const isAsasActive = activePeriod?.type === 'ASAS';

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
    }).catch((err) => {
      if (!isUnauthorizedError(err)) {
        onNotify(err instanceof Error ? err.message : 'Gagal memuat data perwalian.', true);
      }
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
    setEraporData(null);
    setCurrentPage(1);
    apiRequest<{
      students: StudentRecord[];
      subjects: SubjectRecord[];
      grades: GradeRecord[];
      attendances: AttendanceRecord[];
      extracurriculars: ExtracurricularRecord[];
      notes: HomeroomNoteRecord[];
      assignedSubjectIds?: string[];
    }>(
      `/api/homeroom/data?period_id=${encodeURIComponent(selectedPeriodId)}&kelas_id=${encodeURIComponent(
        selectedClassId
      )}`
    )
      .then((res) => {
        setStudents(res.students);
        setSubjects(res.subjects);
        setGrades(res.grades);
        setAssignedSubjectIds(res.assignedSubjectIds || []);

        const nextAtt: Record<string, { sakit: number; izin: number; tanpa_keterangan: number }> = {};
        const nextNotes: Record<string, string> = {};
        const nextSlots: Record<string, EkskulSlot[]> = {};

        for (const st of res.students) {
          const att = res.attendances.find((a) => String(a.student_id) === String(st._id));
          nextAtt[st._id] = {
            sakit: att?.sakit ?? 0,
            izin: att?.izin ?? 0,
            tanpa_keterangan: att?.tanpa_keterangan ?? 0,
          };
          const note = res.notes.find((n) => String(n.student_id) === String(st._id));
          nextNotes[st._id] = note?.catatan ?? '';

          const stEkskuls = res.extracurriculars
            .filter((ex) => String(ex.student_id) === String(st._id))
            .slice(0, 3);
          const slots = makeEmptySlots();
          stEkskuls.forEach((ex, i) => {
            const normNilai = (['A', 'B', 'C', 'D'].includes(String(ex.nilai).toUpperCase())
              ? String(ex.nilai).toUpperCase()
              : 'B') as 'A' | 'B' | 'C' | 'D';
            slots[i] = {
              nama_ekskul: ex.nama_ekskul || '',
              nilai: normNilai,
            };
          });
          nextSlots[st._id] = slots;
        }
        setAttForm(nextAtt);
        setNoteForm(nextNotes);
        setEkskulSlots(nextSlots);
      })
      .catch((err) => onNotify(err instanceof Error ? err.message : 'Gagal memuat data perwalian.', true))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadHomeroomData();
  }, [selectedPeriodId, selectedClassId]);

  useEffect(() => {
    setCurrentPage(1);
  }, [mode]);

  const canEditEkskul =
    ekskulInputBy === 'walikelas' || user.role === 'admin' || user.role === 'kurikulum';

  // Filter mapel untuk Leger sesuai penugasan kelas + nilai yang terisi + jenis periode (ASAS -> Mulok saja)
  const legerSubjects = useMemo(() => {
    const assignedSet = new Set(assignedSubjectIds);
    const gradedSubjectIds = new Set(grades.map((g) => String(g.subject_id)));
    return subjects.filter((sub) => {
      if (isAsasActive && !(sub.is_mulok || sub.kelompok === 'Mulok')) {
        return false;
      }
      if (assignedSet.size > 0) {
        return assignedSet.has(String(sub._id)) || gradedSubjectIds.has(String(sub._id));
      }
      return true;
    });
  }, [subjects, assignedSubjectIds, grades, isAsasActive]);

  const selectedClassTingkat = useMemo(() => {
    const cls = classes.find((c) => String(c._id) === String(selectedClassId));
    return cls?.tingkat ?? null;
  }, [classes, selectedClassId]);

  // Ekspansi setiap sub-mapel menjadi kolom tersendiri agar Leger menghitung submapel langsung (bukan rata-rata submapel)
  const legerColumns: LegerSubjectColumn[] = useMemo(() => {
    const cols: LegerSubjectColumn[] = [];
    for (const sub of legerSubjects) {
      const parentShort = sub.kode_mapel || sub.nama_mapel;
      const activeSubMapel = filterActiveSubMapelForTingkatClient(sub.sub_mapel, selectedClassTingkat);
      if (activeSubMapel.length > 0) {
        for (const sm of activeSubMapel) {
          const smId = String(sm._id || '');
          cols.push({
            key: `${sub._id}::${smId || sm.nama_sub}`,
            subjectId: sub._id,
            subSubjectId: smId || undefined,
            label: `${parentShort} - ${sm.nama_sub}`,
            shortTitle: sm.nama_sub,
            parentLabel: parentShort,
            kkm: Number(sm.kkm ?? sub.kkm),
            formatNilai: sm.format_nilai || sub.format_nilai,
            isSubMapel: true,
          });
        }
      } else {
        cols.push({
          key: sub._id,
          subjectId: sub._id,
          label: parentShort,
          shortTitle: sub.kode_mapel || sub.nama_mapel.slice(0, 12),
          kkm: Number(sub.kkm),
          formatNilai: sub.format_nilai,
          isSubMapel: false,
        });
      }
    }
    return cols;
  }, [legerSubjects, selectedClassTingkat]);

  const effectiveLegerMode: 'mulok' | 'sts' | 'gabungan' = isAsasActive
    ? legerMode
    : 'sts';
  const nasionalWeightPct = Math.max(0, Math.min(100, 100 - mulokWeightPct));
  const isGabunganReady =
    effectiveLegerMode === 'gabungan' && Boolean(eraporData && eraporData.nationalSubjects.length > 0);

  // Hitung seluruh baris Leger (Jumlah, Rata-rata, Rank, dan Sort) langsung dari tiap mapel / submapel
  const computedLegerRows: ComputedLegerRow[] = useMemo(() => {
    const rawRows = students.map((st) => {
      const mulokValues: Record<string, string | number> = {};
      let mulokSum = 0;
      let mulokNumericCount = 0;

      for (const col of legerColumns) {
        let gradeRec: GradeRecord | undefined;
        if (col.isSubMapel) {
          gradeRec = grades.find(
            (g) =>
              String(g.student_id) === String(st._id) &&
              String(g.subject_id) === String(col.subjectId) &&
              String(g.sub_subject_id || '') === String(col.subSubjectId || '')
          );
        } else {
          gradeRec =
            grades.find(
              (g) =>
                String(g.student_id) === String(st._id) &&
                String(g.subject_id) === String(col.subjectId) &&
                !g.sub_subject_id
            ) ||
            grades.find(
              (g) =>
                String(g.student_id) === String(st._id) &&
                String(g.subject_id) === String(col.subjectId)
            );
        }

        let display: string | number = '-';
        if (gradeRec) {
          if (col.formatNilai === 'angka') {
            if (gradeRec.nilai_angka !== null && gradeRec.nilai_angka !== undefined) {
              const val = roundUpScoreClient(Number(gradeRec.nilai_angka));
              display = val;
              mulokSum += val;
              mulokNumericCount += 1;
            }
          } else {
            display = gradeRec.nilai_huruf || '-';
          }
        }
        mulokValues[col.key] = display;
      }

      const exactRataMulok = mulokNumericCount > 0 ? mulokSum / mulokNumericCount : null;
      const rataMulok = exactRataMulok !== null ? roundUpScoreClient(exactRataMulok) : null;

      const nasionalValues: Record<string, string | number> = {};
      let nasSum = 0;
      let nasNumericCount = 0;
      if (isGabunganReady && eraporData) {
        const studentNas = eraporData.scoresByStudent[st._id] || {};
        for (const subjLabel of eraporData.nationalSubjects) {
          const val = studentNas[subjLabel];
          if (val !== null && val !== undefined && !Number.isNaN(Number(val))) {
            const num = roundUpScoreClient(Number(val));
            nasionalValues[subjLabel] = num;
            nasSum += num;
            nasNumericCount += 1;
          } else {
            nasionalValues[subjLabel] = '-';
          }
        }
      }
      const exactRataNasional = nasNumericCount > 0 ? nasSum / nasNumericCount : null;
      const rataNasional = exactRataNasional !== null ? roundUpScoreClient(exactRataNasional) : null;

      let jumlah = roundUpScoreClient(mulokSum);
      let rataRata = rataMulok;

      if (isGabunganReady) {
        jumlah = roundUpScoreClient(mulokSum + nasSum);
        if (exactRataMulok !== null && exactRataNasional !== null) {
          rataRata = roundUpScoreClient(
            (exactRataMulok * mulokWeightPct) / 100 + (exactRataNasional * nasionalWeightPct) / 100
          );
        } else if (rataMulok !== null) {
          rataRata = rataMulok;
        } else if (rataNasional !== null) {
          rataRata = rataNasional;
        } else {
          rataRata = null;
        }
      }

      return {
        no: 0,
        studentId: st._id,
        nis: (st.nis || '').trim() || '-',
        nisn: (st.nisn || '').trim() || '-',
        nama: st.nama,
        mulokValues,
        nasionalValues,
        rataMulok,
        rataNasional,
        jumlah,
        rataRata,
        rank: 0,
      };
    });

    // Hitung Rank berdasarkan Jumlah nilai tertinggi untuk semua mode (STS, Mulok, maupun Gabungan)
    const rankSorted = [...rawRows].sort((a, b) => {
      if (b.jumlah !== a.jumlah) return b.jumlah - a.jumlah;
      return a.nama.localeCompare(b.nama, 'id');
    });

    let lastScore: number | null = null;
    let currentRank = 0;
    const rankMap = new Map<string, number>();
    rankSorted.forEach((item, idx) => {
      const score = item.jumlah;
      if (lastScore === null || score !== lastScore) {
        currentRank = idx + 1;
        lastScore = score;
      }
      rankMap.set(item.studentId, currentRank);
    });

    const withRank = rawRows.map((r) => ({ ...r, rank: rankMap.get(r.studentId) || 1 }));

    // Terapkan pengurutan pilihan pengguna
    withRank.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'nama') {
        cmp = a.nama.localeCompare(b.nama, 'id');
      } else {
        cmp = a.jumlah - b.jumlah;
        if (cmp === 0) cmp = a.nama.localeCompare(b.nama, 'id');
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return withRank.map((r, idx) => ({ ...r, no: idx + 1 }));
  }, [
    students,
    legerColumns,
    grades,
    isGabunganReady,
    eraporData,
    mulokWeightPct,
    nasionalWeightPct,
    sortBy,
    sortDir,
  ]);

  const loadSavedEraporLeger = async (showToast = false) => {
    if (!selectedPeriodId || !selectedClassId) return;
    setParsingErapor(true);
    try {
      const res = await apiRequest<ParsedEraporState & { hasData: boolean }>(
        `/api/leger/saved-erapor?period_id=${encodeURIComponent(selectedPeriodId)}&kelas_id=${encodeURIComponent(
          selectedClassId
        )}`
      );
      if (res.hasData) {
        setEraporData(res);
        if (showToast) {
          onNotify(
            `Nilai eRapor resmi berhasil dimuat (${res.matchedCount}/${res.totalRows} murid, ${res.nationalSubjects.length} mapel).`
          );
        }
      } else {
        setEraporData(null);
        if (showToast) {
          onNotify(
            'Belum ada nilai eRapor resmi tersimpan untuk kelas dan semester aktif ini. Unggah dulu di menu Leger & Rekap Semester.',
            true
          );
        }
      }
    } catch (err) {
      setEraporData(null);
      if (showToast) {
        onNotify(err instanceof Error ? err.message : 'Gagal mengambil nilai eRapor resmi tersimpan.', true);
      }
    } finally {
      setParsingErapor(false);
    }
  };

  useEffect(() => {
    if (mode === 'recap' && isAsasActive && selectedPeriodId && selectedClassId) {
      loadSavedEraporLeger(false);
    }
  }, [mode, isAsasActive, selectedPeriodId, selectedClassId]);

  const buildLegerPayload = () => {
    const sortLabel = `${sortBy === 'nama' ? 'Abjad Nama' : 'Jumlah Nilai'} (${
      sortDir === 'asc' ? 'Ascending' : 'Descending'
    })`;
    return {
      period_id: selectedPeriodId,
      kelas_id: selectedClassId,
      mode: effectiveLegerMode,
      mulokWeightPct,
      nasionalWeightPct,
      mulokColumns: legerColumns.map((col) => ({
        key: col.key,
        label: col.label,
        ...(col.isSubMapel ? {} : { kkm: col.kkm }),
      })),
      nasionalColumns: isGabunganReady && eraporData
        ? eraporData.nationalSubjects.map((label) => ({ key: label, label }))
        : [],
      rows: computedLegerRows,
      sortLabel,
    };
  };

  const handleExportLegerExcel = async () => {
    if (!selectedPeriodId || !selectedClassId) return;
    if (effectiveLegerMode === 'gabungan' && !isGabunganReady) {
      onNotify('Belum ada nilai eRapor resmi tersimpan untuk kelas dan semester aktif ini. Silakan unggah terlebih dahulu di menu Leger & Rekap Semester.', true);
      return;
    }
    setExportingLeger('excel');
    try {
      const clsName = allowedClasses.find((c) => c._id === selectedClassId)?.nama_kelas || 'Kelas';
      await postDownloadWithAuth(
        '/api/leger/excel',
        buildLegerPayload(),
        `Leger_Nilai_${clsName.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`
      );
      onNotify('Leger Nilai Excel berhasil diunduh.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengekspor Leger Excel.', true);
    } finally {
      setExportingLeger(null);
    }
  };

  const handleExportLegerPdf = async () => {
    if (!selectedPeriodId || !selectedClassId) return;
    if (effectiveLegerMode === 'gabungan' && !isGabunganReady) {
      onNotify('Belum ada nilai eRapor resmi tersimpan untuk kelas dan semester aktif ini. Silakan unggah terlebih dahulu di menu Leger & Rekap Semester.', true);
      return;
    }
    setExportingLeger('pdf');
    try {
      const res = await apiRequest<{ fileId: string; filename: string }>('/api/leger/pdf', {
        method: 'POST',
        body: JSON.stringify(buildLegerPayload()),
      });
      await downloadAuthenticatedPdf(res.fileId, res.filename, false);
      onNotify(`Leger Nilai PDF (${res.filename}) berhasil diunduh.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat Leger PDF.', true);
    } finally {
      setExportingLeger(null);
    }
  };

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

  const saveEkskulsBulk = async () => {
    if (!selectedPeriodId || !selectedClassId) return;
    setSaving(true);
    try {
      const items = students.map((st) => ({
        student_id: st._id,
        slots: (ekskulSlots[st._id] || makeEmptySlots()).map((s) => ({
          nama_ekskul: s.nama_ekskul,
          nilai: s.nilai,
        })),
      }));
      const res = await apiRequest<{ message: string }>('/api/homeroom/extracurricular/bulk', {
        method: 'POST',
        body: JSON.stringify({ period_id: selectedPeriodId, kelas_id: selectedClassId, items }),
      });
      onNotify(res.message);
      loadHomeroomData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan nilai ekstrakurikuler.', true);
    } finally {
      setSaving(false);
    }
  };

  const updateStudentEkskulSlot = (
    studentId: string,
    slotIndex: number,
    patch: Partial<EkskulSlot>
  ) => {
    setEkskulSlots((prev) => {
      const current = [...(prev[studentId] || makeEmptySlots())];
      while (current.length < 3) current.push({ nama_ekskul: '', nilai: 'B' });
      current[slotIndex] = { ...current[slotIndex], ...patch };
      return { ...prev, [studentId]: current };
    });
  };

  const handleBulkSuggestNoteAi = async () => {
    if (!selectedPeriodId || !selectedClassId) return;
    setLoadingBulkAi(true);
    const styleLabels: Record<'formal' | 'hangat' | 'santai', string> = {
      formal: 'Formal & Santun',
      hangat: 'Hangat & Memotivasi',
      santai: 'Santai & Inspiratif',
    };
    try {
      const res = await apiRequest<{
        suggestions: Record<string, string>;
        style?: 'formal' | 'hangat' | 'santai';
        maxSubjectsRead?: number;
      }>('/api/homeroom/ai-note-suggest-bulk', {
        method: 'POST',
        body: JSON.stringify({
          period_id: selectedPeriodId,
          kelas_id: selectedClassId,
          style: noteStyle,
        }),
      });
      const count = Object.keys(res.suggestions || {}).length;
      const appliedStyle = res.style || noteStyle;
      setNoteSuggestions(res.suggestions || {});
      setNoteSuggestionStyle(appliedStyle);
      const mapelInfo = res.maxSubjectsRead ? ` (membaca hingga ${res.maxSubjectsRead} mapel)` : '';
      onNotify(
        `Saran Gemini (${styleLabels[appliedStyle]}) berhasil dibuat untuk ${count} murid${mapelInfo}. Silakan pilih Terima Saran atau Tolak di tiap baris.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyusun saran massal Gemini.', true);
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

  const totalItems = mode === 'recap' ? computedLegerRows.length : students.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedStudents = useMemo(
    () => students.slice((safePage - 1) * pageSize, safePage * pageSize),
    [students, safePage, pageSize]
  );
  const pagedLegerRows = useMemo(
    () => computedLegerRows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [computedLegerRows, safePage, pageSize]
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
    if (!selectedPeriodId || !selectedClassId) return;
    try {
      const clsName = allowedClasses.find((c) => c._id === selectedClassId)?.nama_kelas || 'Kelas';
      await downloadWithAuth(
        `/api/ekskul/excel-template?period_id=${encodeURIComponent(selectedPeriodId)}&kelas_id=${encodeURIComponent(
          selectedClassId
        )}`,
        `Template_Ekskul_Wali_${clsName.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`
      );
      onNotify('Template Excel ekstrakurikuler (maks. 3 ekskul + dropdown nama ekskul & nilai) berhasil diunduh.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh template ekskul.', true);
    }
  };

  const handleImportEkskulExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedPeriodId || !selectedClassId) return;
    setImportingExcel(true);
    try {
      const res = await uploadWithAuth<{ message: string }>('/api/ekskul/excel-import', file, {
        period_id: selectedPeriodId,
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


  return {
    acceptNoteSuggestion,
    activePeriod,
    allowedClasses,
    assignedSubjectIds,
    attExcelInputRef,
    attForm,
    buildLegerPayload,
    canEditEkskul,
    classes,
    computedLegerRows,
    currentPage,
    effectiveLegerMode,
    ekskulExcelInputRef,
    ekskulInputBy,
    ekskulMaster,
    ekskulSlots,
    eraporData,
    exportingLeger,
    grades,
    handleBulkSuggestNoteAi,
    handleDownloadAttendanceTemplate,
    handleDownloadEkskulTemplate,
    handleExportLegerExcel,
    handleExportLegerPdf,
    handleImportAttendanceExcel,
    handleImportEkskulExcel,
    importingExcel,
    isAsasActive,
    isGabunganReady,
    legerColumns,
    legerMode,
    legerSubjects,
    loadHomeroomData,
    loadSavedEraporLeger,
    loading,
    loadingBulkAi,
    mode,
    mulokWeightPct,
    nasionalWeightPct,
    noteForm,
    noteStyle,
    noteSuggestionStyle,
    noteSuggestions,
    onNotify,
    pageSize,
    pagedLegerRows,
    pagedStudents,
    parsingErapor,
    rejectNoteSuggestion,
    safePage,
    saveAttendance,
    saveEkskulsBulk,
    saveNotes,
    saving,
    selectedClassId,
    selectedClassTingkat,
    selectedPeriodId,
    setActivePeriod,
    setAssignedSubjectIds,
    setAttForm,
    setClasses,
    setCurrentPage,
    setEkskulInputBy,
    setEkskulMaster,
    setEkskulSlots,
    setEraporData,
    setExportingLeger,
    setGrades,
    setImportingExcel,
    setLegerMode,
    setLoading,
    setLoadingBulkAi,
    setMulokWeightPct,
    setNoteForm,
    setNoteStyle,
    setNoteSuggestions,
    setPageSize,
    setParsingErapor,
    setSaving,
    setSelectedClassId,
    setSortBy,
    setSortDir,
    setStudents,
    setSubjects,
    sortBy,
    sortDir,
    students,
    subjects,
    totalItems,
    totalPages,
    updateStudentEkskulSlot,
    user,
  };
}

export type HomeroomController = ReturnType<typeof useHomeroomController>;
