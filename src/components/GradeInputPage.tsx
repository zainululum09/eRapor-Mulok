import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, Download, FileDown, FileSpreadsheet, Percent, Save, Upload, X } from 'lucide-react';
import { apiRequest, downloadWithAuth, isUnauthorizedError, uploadWithAuth } from '../api';
import {
  AuthUser,
  CapaianRange,
  ClassRecord,
  GradeRecord,
  PeriodRecord,
  SchoolSetting,
  StudentRecord,
  SubjectRecord,
  SubSubjectWeightItem,
  TeacherSubjectRecord,
} from '../types';
import {
  DEFAULT_CAPAIAN_RANGES_CLIENT,
  DEFAULT_HURUF_OPTIONS_CLIENT,
  DEFAULT_LEVEL_OPTIONS_CLIENT,
  angkaKeTerbilangClient,
  capaianKurikulumMerdekaClient,
  clampAndRoundUpGradeClient,
  filterActiveSubMapelForTingkatClient,
  hasRoleClient,
  hitungPredikatClient,
} from '../utils/terbilang';
import { TablePagination } from './TablePagination';
import { askConfirm, hideLoading, reportError, reportSuccess, showLoading } from '../utils/notify';

interface GradeInputPageProps {
  mode: 'STS' | 'MULOK';
  user: AuthUser;
  onNotify: (msg: string, isError?: boolean) => void;
}

interface EditableCell {
  nilai_angka: string;
  nilai_huruf: string;
  capaian_kompetensi: string;
}

function buildInitialWeightsMap(
  subMapel: SubjectRecord['sub_mapel'],
  existing: SubSubjectWeightItem[] = []
): Record<string, string> {
  const map: Record<string, string> = {};
  if (!subMapel || subMapel.length === 0) return map;

  const existingMap = new Map(existing.map((w) => [String(w.sub_subject_id), w.bobot]));
  const hasAllExisting = subMapel.every((s) => existingMap.has(String(s._id)));

  if (hasAllExisting) {
    for (const s of subMapel) {
      map[String(s._id)] = String(existingMap.get(String(s._id)) ?? 0);
    }
    return map;
  }

  const base = Math.floor(100 / subMapel.length);
  let remainder = 100 - base * subMapel.length;
  for (const s of subMapel) {
    const val = base + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
    map[String(s._id)] = String(val);
  }
  return map;
}

export const GradeInputPage: React.FC<GradeInputPageProps> = ({ mode, user, onNotify }) => {
  const [activePeriod, setActivePeriod] = useState<PeriodRecord | null>(null);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [assignments, setAssignments] = useState<TeacherSubjectRecord[]>([]);

  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [selectedSubId, setSelectedSubId] = useState('');

  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [activeSubject, setActiveSubject] = useState<SubjectRecord | null>(null);
  const [rows, setRows] = useState<Record<string, EditableCell>>({});
  const [subRows, setSubRows] = useState<Record<string, Record<string, string>>>({});
  const [subWeights, setSubWeights] = useState<Record<string, string>>({});

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingWeights, setSavingWeights] = useState(false);
  const [importingExcel, setImportingExcel] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [openMenu, setOpenMenu] = useState<'template' | 'export' | null>(null);
  const [savedFlag, setSavedFlag] = useState(false);
  const [capaianRanges, setCapaianRanges] = useState<CapaianRange[]>(DEFAULT_CAPAIAN_RANGES_CLIENT);
  const [hurufOptions, setHurufOptions] = useState<string[]>(DEFAULT_HURUF_OPTIONS_CLIENT);
  const [levelOptions, setLevelOptions] = useState<string[]>(DEFAULT_LEVEL_OPTIONS_CLIENT);
  const [allowWaliSts, setAllowWaliSts] = useState(true);
  const [allowWaliMulok, setAllowWaliMulok] = useState(true);
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const toolbarMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (toolbarMenuRef.current && !toolbarMenuRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  const selectedPeriodId = activePeriod?._id || '';

  useEffect(() => {
    const isRestrictedTeacher = !hasRoleClient(user, 'admin', 'kurikulum');
    Promise.all([
      apiRequest<PeriodRecord[]>('/api/periods'),
      apiRequest<ClassRecord[]>('/api/classes'),
      apiRequest<SubjectRecord[]>('/api/subjects'),
      apiRequest<TeacherSubjectRecord[]>(isRestrictedTeacher ? '/api/teacher-subjects?mine=true' : '/api/teacher-subjects'),
      apiRequest<SchoolSetting>('/api/settings').catch(() => null),
    ]).then(([pList, cList, sList, aList, schoolSetting]) => {
      const active = pList.find((p) => p.is_active) || pList[0] || null;
      setActivePeriod(active);
      setClasses(cList);
      setSubjects(sList);
      setAssignments(aList);
      if (schoolSetting?.capaian_ranges && schoolSetting.capaian_ranges.length > 0) {
        setCapaianRanges(schoolSetting.capaian_ranges);
      }
      if (Array.isArray(schoolSetting?.huruf_options) && schoolSetting.huruf_options.length > 0) {
        setHurufOptions(schoolSetting.huruf_options);
      }
      if (Array.isArray(schoolSetting?.level_options) && schoolSetting.level_options.length > 0) {
        setLevelOptions(schoolSetting.level_options);
      }
      if (schoolSetting) {
        setAllowWaliSts(schoolSetting.allow_wali_kelas_input_sts !== false);
        setAllowWaliMulok(schoolSetting.allow_wali_kelas_input_mulok !== false);
      }
    }).catch((err) => {
      if (!isUnauthorizedError(err)) {
        onNotify(err instanceof Error ? err.message : 'Gagal memuat data penilaian.', true);
      }
    });
  }, [mode, user]);

  const isGlobalManager = hasRoleClient(user, 'admin', 'kurikulum');
  const isHomeroomWali = hasRoleClient(user, 'wali_kelas') || user.homeroomClassIds.length > 0;
  const waliModeAllowed = mode === 'MULOK' ? allowWaliMulok : allowWaliSts;

  const availableClasses = useMemo(() => {
    if (isGlobalManager) return classes;
    const relevantAssigns =
      mode === 'MULOK'
        ? assignments.filter((a) => a.mapel_id?.is_mulok || a.mapel_id?.kelompok === 'Mulok')
        : assignments;
    const assignedClassIds = new Set(relevantAssigns.map((a) => a.kelas_id?._id));
    if (isHomeroomWali && waliModeAllowed) {
      for (const hcid of user.homeroomClassIds) {
        assignedClassIds.add(hcid);
      }
    }
    return classes.filter((c) => assignedClassIds.has(c._id));
  }, [classes, assignments, isGlobalManager, user.homeroomClassIds, isHomeroomWali, waliModeAllowed, mode]);

  useEffect(() => {
    if (availableClasses.length > 0 && !availableClasses.some((c) => c._id === selectedClassId)) {
      setSelectedClassId(availableClasses[0]._id);
    } else if (availableClasses.length === 0) {
      setSelectedClassId('');
    }
  }, [availableClasses, selectedClassId]);

  const availableSubjects = useMemo(() => {
    let base = subjects;
    if (mode === 'MULOK') {
      base = subjects.filter((s) => s.is_mulok || s.kelompok === 'Mulok');
    }
    if (isGlobalManager) return base;
    if (isHomeroomWali && waliModeAllowed && user.homeroomClassIds.includes(selectedClassId)) {
      return base;
    }
    const allowedIds = new Set(
      assignments.filter((a) => a.kelas_id?._id === selectedClassId).map((a) => a.mapel_id?._id)
    );
    return base.filter((s) => allowedIds.has(s._id));
  }, [subjects, mode, isGlobalManager, user.homeroomClassIds, isHomeroomWali, waliModeAllowed, assignments, selectedClassId]);

  useEffect(() => {
    if (availableSubjects.length > 0 && !availableSubjects.some((s) => s._id === selectedSubjectId)) {
      setSelectedSubjectId(availableSubjects[0]._id);
    } else if (availableSubjects.length === 0) {
      setSelectedSubjectId('');
    }
  }, [availableSubjects, selectedSubjectId]);

  const selectedClassTingkat = useMemo(() => {
    const cls = classes.find((c) => String(c._id) === String(selectedClassId));
    return cls?.tingkat ?? null;
  }, [classes, selectedClassId]);

  const applyLoadedGrades = (
    res: { students: StudentRecord[]; subject: SubjectRecord; grades: GradeRecord[]; weights?: SubSubjectWeightItem[] },
    preferredSubId?: string
  ) => {
    setStudents(res.students);
    setActiveSubject(res.subject);
    const activeSubs = filterActiveSubMapelForTingkatClient(res.subject.sub_mapel, selectedClassTingkat);
    const firstSub = activeSubs[0]?._id || '';
    const validPreferred = preferredSubId && activeSubs.some((sm) => String(sm._id) === String(preferredSubId)) ? preferredSubId : '';
    const targetSubId = mode === 'MULOK' && activeSubs.length > 0 ? validPreferred || firstSub : '';
    setSelectedSubId(targetSubId);

    const nextRows: Record<string, EditableCell> = {};
    const nextSubRows: Record<string, Record<string, string>> = {};
    for (const st of res.students) {
      const g = res.grades.find(
        (item) =>
          String(item.student_id) === String(st._id) &&
          String(item.sub_subject_id || '') === String(targetSubId || '')
      );
      nextRows[st._id] = {
        nilai_angka:
          g?.nilai_angka !== null && g?.nilai_angka !== undefined
            ? String(clampAndRoundUpGradeClient(Number(g.nilai_angka)))
            : '',
        nilai_huruf: g?.nilai_huruf || '',
        capaian_kompetensi: g?.capaian_kompetensi || '',
      };

      const perSub: Record<string, string> = {};
      for (const sm of activeSubs) {
        const sg = res.grades.find(
          (item) =>
            String(item.student_id) === String(st._id) &&
            String(item.sub_subject_id || '') === String(sm._id)
        );
        perSub[String(sm._id)] =
          sg?.nilai_angka !== null && sg?.nilai_angka !== undefined
            ? String(clampAndRoundUpGradeClient(Number(sg.nilai_angka)))
            : '';
      }
      nextSubRows[st._id] = perSub;
    }

    setRows(nextRows);
    setSubRows(nextSubRows);
    setSubWeights(buildInitialWeightsMap(activeSubs, res.weights || []));
  };

  useEffect(() => {
    if (!selectedPeriodId || !selectedClassId || !selectedSubjectId) {
      setStudents([]);
      setActiveSubject(null);
      return;
    }

    setLoading(true);
    setSavedFlag(false);
    setCurrentPage(1);
    apiRequest<{
      students: StudentRecord[];
      subject: SubjectRecord;
      grades: GradeRecord[];
      weights?: SubSubjectWeightItem[];
    }>(
      `/api/grades?period_id=${encodeURIComponent(selectedPeriodId)}&kelas_id=${encodeURIComponent(
        selectedClassId
      )}&subject_id=${encodeURIComponent(selectedSubjectId)}`
    )
      .then((res) => applyLoadedGrades(res))
      .catch((err) => onNotify(err instanceof Error ? err.message : 'Gagal memuat nilai.', true))
      .finally(() => setLoading(false));
  }, [selectedPeriodId, selectedClassId, selectedSubjectId, mode]);

  const handleSubSubjectChange = (subId: string) => {
    setSelectedSubId(subId);
    if (!selectedPeriodId || !selectedClassId || !selectedSubjectId) return;
    setLoading(true);
    apiRequest<{
      students: StudentRecord[];
      subject: SubjectRecord;
      grades: GradeRecord[];
      weights?: SubSubjectWeightItem[];
    }>(
      `/api/grades?period_id=${encodeURIComponent(selectedPeriodId)}&kelas_id=${encodeURIComponent(
        selectedClassId
      )}&subject_id=${encodeURIComponent(selectedSubjectId)}`
    )
      .then((res) => applyLoadedGrades(res, subId))
      .finally(() => setLoading(false));
  };

  const activeSubMapel = useMemo(
    () => filterActiveSubMapelForTingkatClient(activeSubject?.sub_mapel, selectedClassTingkat),
    [activeSubject, selectedClassTingkat]
  );

  const canEditWeights = useMemo(() => {
    if (isGlobalManager) return true;
    return assignments.some(
      (a) =>
        String(a.kelas_id?._id) === String(selectedClassId) &&
        String(a.mapel_id?._id) === String(selectedSubjectId)
    );
  }, [isGlobalManager, assignments, selectedClassId, selectedSubjectId]);

  const hasWeightedSts = mode === 'STS' && activeSubMapel.length > 0;

  const totalWeight = useMemo(() => {
    if (!hasWeightedSts) return 100;
    return activeSubMapel.reduce((acc, sm) => acc + (Number(subWeights[String(sm._id)] || 0) || 0), 0);
  }, [hasWeightedSts, activeSubMapel, subWeights]);

  const isWeightValid = !hasWeightedSts || Math.abs(totalWeight - 100) < 0.01;

  const activeSubObj = useMemo(() => {
    if (!selectedSubId) return null;
    return activeSubMapel.find((s) => String(s._id) === String(selectedSubId)) || null;
  }, [activeSubMapel, selectedSubId]);

  const effectiveFormat = activeSubObj?.format_nilai || activeSubject?.format_nilai || 'angka';
  const effectiveKkm = activeSubObj?.kkm ?? activeSubject?.kkm ?? 75;
  const isWaliBlocked =
    !isGlobalManager &&
    isHomeroomWali &&
    !canEditWeights &&
    (mode === 'MULOK' ? !allowWaliMulok : !allowWaliSts);

  const updateCell = (studentId: string, field: keyof EditableCell, value: string) => {
    setSavedFlag(false);
    setRows((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || { nilai_angka: '', nilai_huruf: '', capaian_kompetensi: '' }),
        [field]: value,
      },
    }));
  };

  const updateSubCell = (studentId: string, subId: string, value: string) => {
    setSavedFlag(false);
    setSubRows((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || {}),
        [subId]: value,
      },
    }));
  };

  const parseRawGradeNum = (raw: string | undefined): number | null => {
    if (raw === undefined) return null;
    const cleaned = String(raw).replace(',', '.').trim();
    if (!cleaned) return null;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
  };

  const parseRoundedGradeInput = (raw: string | undefined): number | null => {
    const num = parseRawGradeNum(raw);
    if (num === null) return null;
    return clampAndRoundUpGradeClient(num);
  };

  const [importRangeWarnings, setImportRangeWarnings] = useState<
    Array<{ className: string; studentName: string; subName?: string; rawValue: number; type: 'above_100' | 'below_10' }>
  >([]);

  const outOfRangeEntries = useMemo(() => {
    const list: Array<{ studentName: string; subName?: string; rawValue: number; type: 'above_100' | 'below_10' }> = [];
    if (hasWeightedSts && activeSubject) {
      for (const st of students) {
        const perSub = subRows[st._id] || {};
        for (const sm of activeSubMapel) {
          const num = parseRawGradeNum(perSub[String(sm._id)]);
          if (num !== null && (num > 100 || num < 10)) {
            list.push({
              studentName: st.nama,
              subName: sm.nama_sub,
              rawValue: num,
              type: num > 100 ? 'above_100' : 'below_10',
            });
          }
        }
      }
    } else if (effectiveFormat === 'angka') {
      for (const st of students) {
        const num = parseRawGradeNum(rows[st._id]?.nilai_angka);
        if (num !== null && (num > 100 || num < 10)) {
          list.push({
            studentName: st.nama,
            rawValue: num,
            type: num > 100 ? 'above_100' : 'below_10',
          });
        }
      }
    }
    return list;
  }, [hasWeightedSts, activeSubject, students, subRows, activeSubMapel, effectiveFormat, rows]);

  const computeWeightedStsScore = (studentId: string): number | null => {
    if (activeSubMapel.length === 0) return null;
    const studentMap = subRows[studentId] || {};
    let weightedSum = 0;
    let totalUsedWeight = 0;
    for (const sm of activeSubMapel) {
      const sid = String(sm._id);
      const raw = studentMap[sid];
      if (raw !== undefined && raw !== '') {
        const num = Number(String(raw).replace(',', '.').trim());
        if (Number.isFinite(num)) {
          const bobot = Number(subWeights[sid] || 0) || 0;
          weightedSum += Math.max(0, Math.min(100, num)) * bobot;
          totalUsedWeight += bobot;
        }
      }
    }
    if (totalUsedWeight <= 0) return null;
    return clampAndRoundUpGradeClient(weightedSum / totalUsedWeight);
  };

  const handleEqualizeWeights = () => {
    if (!canEditWeights || activeSubMapel.length === 0) return;
    setSavedFlag(false);
    setSubWeights(buildInitialWeightsMap(activeSubMapel, []));
  };

  const handleSaveWeights = async () => {
    if (!canEditWeights || !selectedPeriodId || !selectedClassId || !selectedSubjectId || activeSubMapel.length === 0) return;
    if (!isWeightValid) {
      onNotify(`Total bobot sub-mapel harus tepat 100% (saat ini ${totalWeight}%).`, true);
      return;
    }
    setSavingWeights(true);
    showLoading('Menyimpan bobot sub-mapel...');
    try {
      const weightsPayload = activeSubMapel.map((sm) => ({
        sub_subject_id: String(sm._id),
        bobot: Number(subWeights[String(sm._id)] || 0),
      }));
      const res = await apiRequest<{ message: string }>('/api/grades/weights', {
        method: 'PUT',
        body: JSON.stringify({
          period_id: selectedPeriodId,
          kelas_id: selectedClassId,
          subject_id: selectedSubjectId,
          weights: weightsPayload,
        }),
      });
      onNotify(res.message);
    } catch (err) {
      reportError('Gagal Menyimpan Bobot', err instanceof Error ? err.message : 'Gagal menyimpan bobot sub-mapel.');
    } finally {
      hideLoading();
      setSavingWeights(false);
    }
  };

  const handleSave = async () => {
    if (!selectedPeriodId || !selectedClassId || !selectedSubjectId) return;
    if (hasWeightedSts && canEditWeights && !isWeightValid) {
      onNotify(`Total bobot persentase sub-mapel harus tepat 100% sebelum menyimpan (saat ini ${totalWeight}%).`, true);
      return;
    }
    if (outOfRangeEntries.length > 0) {
      const sample = outOfRangeEntries
        .slice(0, 6)
        .map((w) => `${w.studentName}${w.subName ? ` (${w.subName})` : ''}: ${w.rawValue}`)
        .join(', ');
      const extra = outOfRangeEntries.length > 6 ? ` dan ${outOfRangeEntries.length - 6} lainnya` : '';
      const hasAbove100 = outOfRangeEntries.some((w) => w.type === 'above_100');
      const confirmed = await askConfirm({
        title: 'Peringatan Nilai di Luar Rentang 10–100',
        message: `Ditemukan ${outOfRangeEntries.length} nilai di bawah 10 atau di atas 100 (${sample}${extra}).${
          hasAbove100 ? ' Nilai di atas 100 akan otomatis dibatasi menjadi 100 saat disimpan.' : ''
        } Tetap lanjutkan menyimpan?`,
        okLabel: 'Ya, Tetap Simpan',
        danger: hasAbove100,
      });
      if (!confirmed) return;
    }
    setSaving(true);
    showLoading('Menyimpan semua nilai...');
    try {
      if (hasWeightedSts && activeSubject) {
        const items: Array<{
          student_id: string;
          sub_subject_id: string;
          nilai_angka: number | null;
          nilai_huruf: string;
          capaian_kompetensi: string;
        }> = [];
        for (const st of students) {
          const perSub = subRows[st._id] || {};
          for (const sm of activeSubMapel) {
            const sid = String(sm._id);
            const parsedNum = parseRoundedGradeInput(perSub[sid]);
            items.push({
              student_id: st._id,
              sub_subject_id: sid,
              nilai_angka: parsedNum,
              nilai_huruf: '',
              capaian_kompetensi: capaianKurikulumMerdekaClient(parsedNum, '', 'angka', capaianRanges),
            });
          }
        }
        const weightsPayload = canEditWeights
          ? activeSubMapel.map((sm) => ({
              sub_subject_id: String(sm._id),
              bobot: Number(subWeights[String(sm._id)] || 0),
            }))
          : undefined;
        const res = await apiRequest<{ message: string }>('/api/grades/bulk', {
          method: 'POST',
          body: JSON.stringify({
            period_id: selectedPeriodId,
            kelas_id: selectedClassId,
            subject_id: selectedSubjectId,
            ...(weightsPayload ? { weights: weightsPayload } : {}),
            items,
          }),
        });
        setSubRows((prev) => {
          const rounded: Record<string, Record<string, string>> = {};
          for (const st of students) {
            const perSub = prev[st._id] || {};
            rounded[st._id] = {};
            for (const sm of activeSubMapel) {
              const sid = String(sm._id);
              const val = parseRoundedGradeInput(perSub[sid]);
              rounded[st._id][sid] = val !== null ? String(val) : '';
            }
          }
          return rounded;
        });
        setSavedFlag(true);
        onNotify(res.message);
      } else {
        const items = students.map((st) => {
          const cell = rows[st._id] || { nilai_angka: '', nilai_huruf: '', capaian_kompetensi: '' };
          const parsedNum = parseRoundedGradeInput(cell.nilai_angka);
          const autoStsCapaian = capaianKurikulumMerdekaClient(parsedNum, cell.nilai_huruf, effectiveFormat, capaianRanges);
          return {
            student_id: st._id,
            sub_subject_id: selectedSubId || null,
            nilai_angka: effectiveFormat === 'angka' ? parsedNum : null,
            nilai_huruf: effectiveFormat !== 'angka' ? cell.nilai_huruf : '',
            capaian_kompetensi: mode === 'STS' ? autoStsCapaian : cell.capaian_kompetensi,
          };
        });

        const res = await apiRequest<{ message: string }>('/api/grades/bulk', {
          method: 'POST',
          body: JSON.stringify({
            period_id: selectedPeriodId,
            kelas_id: selectedClassId,
            subject_id: selectedSubjectId,
            items,
          }),
        });
        if (effectiveFormat === 'angka') {
          setRows((prev) => {
            const next = { ...prev };
            for (const st of students) {
              const cur = next[st._id];
              if (cur) {
                const rounded = parseRoundedGradeInput(cur.nilai_angka);
                next[st._id] = { ...cur, nilai_angka: rounded !== null ? String(rounded) : '' };
              }
            }
            return next;
          });
        }
        setSavedFlag(true);
        onNotify(res.message);
      }
    } catch (err) {
      reportError('Gagal Menyimpan Nilai', err instanceof Error ? err.message : 'Gagal menyimpan nilai.');
    } finally {
      hideLoading();
      setSaving(false);
    }
  };

  const reloadCurrentGrades = () => {
    if (!selectedPeriodId || !selectedClassId || !selectedSubjectId) return;
    setLoading(true);
    apiRequest<{
      students: StudentRecord[];
      subject: SubjectRecord;
      grades: GradeRecord[];
      weights?: SubSubjectWeightItem[];
    }>(
      `/api/grades?period_id=${encodeURIComponent(selectedPeriodId)}&kelas_id=${encodeURIComponent(
        selectedClassId
      )}&subject_id=${encodeURIComponent(selectedSubjectId)}`
    )
      .then((res) => applyLoadedGrades(res, selectedSubId))
      .finally(() => setLoading(false));
  };

  const handleDownloadTemplate = async (singleClassOnly: boolean) => {
    setOpenMenu(null);
    if (!selectedPeriodId || !selectedSubjectId) return;
    if (singleClassOnly && !selectedClassId) return;
    try {
      const subjName = availableSubjects.find((s) => s._id === selectedSubjectId)?.nama_mapel || 'Mapel';
      const clsName = availableClasses.find((c) => c._id === selectedClassId)?.nama_kelas || 'Kelas';
      const safeSubj = subjName.replace(/[^a-zA-Z0-9_-]/g, '_');
      const safeCls = clsName.replace(/[^a-zA-Z0-9_-]/g, '_');

      const query = new URLSearchParams({
        period_id: selectedPeriodId,
        subject_id: selectedSubjectId,
        mode,
      });
      if (singleClassOnly && selectedClassId) {
        query.set('kelas_id', selectedClassId);
      }

      const filename = singleClassOnly
        ? `Template_Nilai_${safeSubj}_${safeCls}.xlsx`
        : `Template_Nilai_Massal_${safeSubj}.xlsx`;

      await downloadWithAuth(`/api/grades/excel-template?${query.toString()}`, filename);
      onNotify(
        singleClassOnly
          ? `Template Excel kelas ${clsName} berhasil diunduh (lengkap dengan Petunjuk Pengisian & dropdown).`
          : 'Template Excel massal berhasil diunduh (1 file berisi sheet seluruh kelas yang Anda ampu).'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunduh template Excel.', true);
    }
  };

  const handleExportExcel = async (singleClassOnly: boolean) => {
    setOpenMenu(null);
    if (!selectedPeriodId || !selectedSubjectId) return;
    if (singleClassOnly && !selectedClassId) return;
    setExportingExcel(true);
    showLoading('Menyiapkan file export nilai Excel...');
    try {
      const subjName = availableSubjects.find((s) => s._id === selectedSubjectId)?.nama_mapel || 'Mapel';
      const clsName = availableClasses.find((c) => c._id === selectedClassId)?.nama_kelas || 'Kelas';
      const safeSubj = subjName.replace(/[^a-zA-Z0-9_-]/g, '_');
      const safeCls = clsName.replace(/[^a-zA-Z0-9_-]/g, '_');

      const query = new URLSearchParams({
        period_id: selectedPeriodId,
        subject_id: selectedSubjectId,
        mode,
      });
      if (singleClassOnly && selectedClassId) {
        query.set('kelas_id', selectedClassId);
      }

      const filename = singleClassOnly
        ? `Export_Nilai_${safeSubj}_${safeCls}.xlsx`
        : `Export_Nilai_Massal_${safeSubj}.xlsx`;

      await downloadWithAuth(`/api/grades/excel-export?${query.toString()}`, filename);
      onNotify(
        singleClassOnly
          ? `Data nilai kelas ${clsName} berhasil diekspor ke Excel.`
          : 'Data nilai massal seluruh kelas yang Anda ampu berhasil diekspor ke Excel.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengekspor nilai ke Excel.', true);
    } finally {
      hideLoading();
      setExportingExcel(false);
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedPeriodId || !selectedSubjectId) return;
    setImportingExcel(true);
    showLoading('Mengimpor nilai dari Excel...');
    try {
      const res = await uploadWithAuth<{
        message: string;
        warnings?: Array<{ className: string; studentName: string; subName?: string; rawValue: number; type: 'above_100' | 'below_10' }>;
      }>('/api/grades/excel-import', file, {
        period_id: selectedPeriodId,
        subject_id: selectedSubjectId,
      });
      const warnings = Array.isArray(res.warnings) ? res.warnings : [];
      setImportRangeWarnings(warnings);
      if (warnings.length > 0) {
        onNotify(`Import selesai dengan ${warnings.length} peringatan nilai < 10 atau > 100. Periksa kotak peringatan di bawah.`, true);
      } else {
        reportSuccess('Import Excel Selesai', res.message);
      }
      reloadCurrentGrades();
    } catch (err) {
      reportError('Gagal Import Excel', err instanceof Error ? err.message : 'Gagal mengimpor file Excel nilai.');
    } finally {
      hideLoading();
      setImportingExcel(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(students.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedStudents = useMemo(
    () => students.slice((safePage - 1) * pageSize, safePage * pageSize),
    [students, safePage, pageSize]
  );

  const sortedRanges = useMemo(
    () => [...capaianRanges].sort((a, b) => Number(b.min) - Number(a.min)),
    [capaianRanges]
  );

  const getCapaianColor = (capaianText: string) => {
    const tierIdx = sortedRanges.findIndex((r) => r.label === capaianText);
    return capaianText === '-'
      ? 'text-slate-400'
      : tierIdx === 0
      ? 'text-sky-700'
      : tierIdx === 1
      ? 'text-teal-700'
      : tierIdx === 2
      ? 'text-indigo-700'
      : tierIdx === 3
      ? 'text-amber-700'
      : 'text-rose-700';
  };

  return (
    <div className="space-y-5">
      {/* Filter Toolbar (Periode mengacu ke periode aktif read-only) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 flex-1">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Periode Rapor (Aktif)</label>
              <div className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-800 font-medium truncate">
                {activePeriod
                  ? `${activePeriod.tahun_ajaran} · ${activePeriod.semester} (${activePeriod.type})`
                  : 'Memuat...'}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Kelas / Rombel</label>
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                {availableClasses.length === 0 && <option value="">Tidak ada kelas</option>}
                {availableClasses.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.nama_kelas}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Mata Pelajaran</label>
              <select
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                {availableSubjects.length === 0 && <option value="">Tidak ada mapel diampu</option>}
                {availableSubjects.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.nama_mapel} ({s.kelompok || 'Tanpa Kelompok'})
                  </option>
                ))}
              </select>
            </div>

            {mode === 'MULOK' && activeSubMapel.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Sub-Mapel / Materi</label>
                <select
                  value={selectedSubId}
                  onChange={(e) => handleSubSubjectChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  {activeSubMapel.map((sub) => (
                    <option key={sub._id} value={sub._id}>
                      {sub.nama_sub} (KKM {sub.kkm})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div ref={toolbarMenuRef} className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Dropdown Unduh Template */}
            <div className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={openMenu === 'template'}
                onClick={() => setOpenMenu((prev) => (prev === 'template' ? null : 'template'))}
                disabled={!selectedSubjectId || !selectedPeriodId}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 disabled:bg-slate-100 disabled:border-slate-200 disabled:text-slate-400 text-[#0c4a36] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh Template
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${openMenu === 'template' ? 'rotate-180' : ''}`} />
              </button>
              {openMenu === 'template' && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-56 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-30"
                >
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!selectedClassId}
                    onClick={() => handleDownloadTemplate(true)}
                    className="w-full text-left px-3.5 py-2 text-xs hover:bg-emerald-50 disabled:opacity-50 flex flex-col gap-0.5 transition-colors"
                  >
                    <span className="font-semibold text-slate-900">Template Kelas Ini</span>
                    <span className="text-[11px] text-slate-500">Hanya kelas yang sedang dibuka</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleDownloadTemplate(false)}
                    className="w-full text-left px-3.5 py-2 text-xs hover:bg-emerald-50 flex flex-col gap-0.5 transition-colors border-t border-slate-100"
                  >
                    <span className="font-semibold text-slate-900">Template Massal</span>
                    <span className="text-[11px] text-slate-500">Semua kelas yang Anda ampu</span>
                  </button>
                </div>
              )}
            </div>

            {/* Dropdown Export Excel */}
            <div className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={openMenu === 'export'}
                onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
                disabled={exportingExcel || !selectedSubjectId || !selectedPeriodId}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 bg-[#059669] hover:bg-[#047857] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5" />
                {exportingExcel ? 'Mengekspor...' : 'Export Excel'}
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${openMenu === 'export' ? 'rotate-180' : ''}`} />
              </button>
              {openMenu === 'export' && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-56 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-30"
                >
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!selectedClassId}
                    onClick={() => handleExportExcel(true)}
                    className="w-full text-left px-3.5 py-2 text-xs hover:bg-emerald-50 disabled:opacity-50 flex flex-col gap-0.5 transition-colors"
                  >
                    <span className="font-semibold text-slate-900">Export Kelas Ini</span>
                    <span className="text-[11px] text-slate-500">Unduh nilai kelas yang sedang dibuka</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleExportExcel(false)}
                    className="w-full text-left px-3.5 py-2 text-xs hover:bg-emerald-50 flex flex-col gap-0.5 transition-colors border-t border-slate-100"
                  >
                    <span className="font-semibold text-slate-900">Export Massal</span>
                    <span className="text-[11px] text-slate-500">Unduh nilai semua kelas yang diampu</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => excelInputRef.current?.click()}
              disabled={isWaliBlocked || importingExcel || !selectedSubjectId || !selectedPeriodId}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 bg-[#d97706] hover:bg-amber-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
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

        {isWaliBlocked && (
          <div className="mt-3 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
            Izin input/import nilai <strong>{mode === 'MULOK' ? 'Mulok' : 'STS'}</strong> untuk akun Wali Kelas sedang dinonaktifkan oleh Kurikulum. Anda tetap dapat melihat daftar nilai dan mengunduh template.
          </div>
        )}

        {activeSubject && (
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
            <span>Format Nilai: <strong className="text-slate-900 capitalize">{effectiveFormat}</strong></span>
            {effectiveFormat === 'angka' && (
              <>
                <span aria-hidden="true">·</span>
                <span>KKM: <strong className="font-mono-tabular text-slate-900">{effectiveKkm}</strong></span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>Jumlah Murid: <strong className="font-mono-tabular text-slate-900">{students.length}</strong></span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-[#059669]">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Template Excel menyertakan sheet Petunjuk Pengisian &amp; dropdown pilihan nilai huruf/level.
            </span>
          </div>
        )}
      </div>

      {/* Bobot Persentase Sub-Mapel untuk STS */}
      {hasWeightedSts && activeSubject && (
        <div className="bg-white border border-emerald-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Percent className="w-4 h-4 text-[#0c4a36]" />
                Bobot Persentase Sub-Mapel untuk Nilai Akhir STS
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {canEditWeights
                  ? `Mata pelajaran ini memiliki ${activeSubMapel.length} sub-mapel aktif. Nilai akhir STS dihitung otomatis berdasarkan bobot persentase masing-masing sub-mapel (total harus tepat 100%).`
                  : 'Bobot persentase sub-mapel hanya dapat ditentukan oleh Kurikulum atau Guru Pengampu. Anda tetap dapat menginput nilai murid di bawah.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span
                className={`px-3 py-1.5 rounded-lg text-xs font-mono-tabular font-bold border ${
                  isWeightValid
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                Total Bobot: {totalWeight}%
              </span>
              {canEditWeights && (
                <>
                  <button
                    type="button"
                    onClick={handleEqualizeWeights}
                    className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap"
                  >
                    Bagi Rata 100%
                  </button>
                  <button
                    type="button"
                    disabled={savingWeights || !isWeightValid}
                    onClick={handleSaveWeights}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingWeights ? 'Menyimpan...' : 'Simpan Bobot'}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {activeSubMapel.map((sm) => {
              const sid = String(sm._id);
              return (
                <div key={sid} className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-800 truncate" title={sm.nama_sub}>
                      {sm.nama_sub}
                    </div>
                    <div className="text-[11px] text-slate-500">KKM {sm.kkm}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      disabled={!canEditWeights}
                      value={subWeights[sid] ?? '0'}
                      onChange={(e) => {
                        setSavedFlag(false);
                        setSubWeights((prev) => ({ ...prev, [sid]: e.target.value }));
                      }}
                      className="w-20 px-2.5 py-1.5 text-sm text-center font-bold font-mono-tabular bg-white disabled:bg-slate-100 disabled:text-slate-500 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <span className="text-xs font-semibold text-slate-600">%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Peringatan Nilai di Luar Rentang 10–100 (Input Manual / Import Excel) */}
      {(outOfRangeEntries.length > 0 || importRangeWarnings.length > 0) && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-2 text-xs text-amber-950">
          {outOfRangeEntries.length > 0 && (
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-rose-800">
                  Ditemukan {outOfRangeEntries.length} nilai input manual di bawah 10 atau di atas 100.
                </div>
                <div className="text-amber-900 mt-0.5">
                  Contoh:{' '}
                  {outOfRangeEntries
                    .slice(0, 8)
                    .map((w) => `${w.studentName}${w.subName ? ` (${w.subName})` : ''}: ${w.rawValue}`)
                    .join(' · ')}
                  {outOfRangeEntries.length > 8 ? ` · +${outOfRangeEntries.length - 8} lainnya` : ''}
                </div>
              </div>
            </div>
          )}
          {importRangeWarnings.length > 0 && (
            <div className="flex items-start justify-between gap-3 pt-1 border-t border-amber-200/80">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-amber-900">
                    Peringatan Import Excel: {importRangeWarnings.length} nilai ditemukan di luar rentang 10–100.
                  </div>
                  <div className="mt-0.5 text-amber-900/90">
                    {importRangeWarnings
                      .slice(0, 12)
                      .map(
                        (w) =>
                          `${w.className} - ${w.studentName}${w.subName ? ` (${w.subName})` : ''}: ${w.rawValue}`
                      )
                      .join(' · ')}
                    {importRangeWarnings.length > 12 ? ` · +${importRangeWarnings.length - 12} lainnya` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setImportRangeWarnings([])}
                className="p-1 text-amber-700 hover:bg-amber-100 rounded"
                aria-label="Tutup peringatan import"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Data Grid */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Memuat daftar murid...</div>
        ) : availableSubjects.length === 0 || availableClasses.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-600">
            Anda belum memiliki penugasan pembelajaran {mode === 'MULOK' ? 'Mulok ' : ''}pada kelas ini. Hubungi bagian Kurikulum untuk menetapkan mapel &amp; kelas pada menu Data Pembelajaran.
          </div>
        ) : students.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Pilih kelas dan mata pelajaran untuk mulai menginput nilai murid pada periode aktif.
          </div>
        ) : hasWeightedSts && activeSubject ? (
          <>
            <div className="data-table-shell table-scroll">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold">
                    <th className="px-4 py-3 w-12 text-center">No</th>
                    <th className="px-4 py-3 min-w-[200px] text-center">Nama Murid &amp; NISN</th>
                    {activeSubMapel.map((sm) => (
                      <th key={String(sm._id)} className="px-3 py-3 w-36 text-center">
                        <div>{sm.nama_sub}</div>
                        <div className="text-[11px] font-normal text-amber-200 font-mono-tabular">
                          Bobot {subWeights[String(sm._id)] || 0}%
                        </div>
                      </th>
                    ))}
                    <th className="px-4 py-3 w-28 text-center">Nilai Akhir</th>
                    <th className="px-4 py-3 w-44 text-center">Terbilang (Otomatis)</th>
                    <th className="px-4 py-3 min-w-[200px] text-center">Capaian Kurikulum Merdeka</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80">
                  {pagedStudents.map((st, idx) => {
                    const rowNum = (safePage - 1) * pageSize + idx + 1;
                    const finalScore = computeWeightedStsScore(st._id);
                    const terbilang = finalScore !== null ? angkaKeTerbilangClient(finalScore) : '-';
                    const capaianSts =
                      finalScore !== null ? capaianKurikulumMerdekaClient(finalScore, '', 'angka', capaianRanges) : '-';
                    const isBelowKkm = finalScore !== null && finalScore < effectiveKkm;

                    return (
                      <tr key={st._id} className="odd:bg-white even:bg-emerald-50/30 hover:bg-emerald-50/75 transition-colors">
                        <td className="px-4 py-3 text-center font-mono-tabular text-slate-500">{rowNum}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{st.nama}</div>
                          <div className="text-xs text-slate-500 font-mono-tabular">
                            NISN {st.nisn || '-'} · {st.jk === 'P' ? 'Perempuan' : 'Laki-laki'}
                          </div>
                        </td>
                        {activeSubMapel.map((sm) => {
                          const sid = String(sm._id);
                          const val = subRows[st._id]?.[sid] ?? '';
                          const rawSubNum = parseRawGradeNum(val);
                          const subOutOfRange = rawSubNum !== null && (rawSubNum > 100 || rawSubNum < 10);
                          const subBelow = val !== '' && !subOutOfRange && Number(val) < (sm.kkm ?? effectiveKkm);
                          return (
                            <td key={sid} className="px-3 py-2.5 text-center">
                              <input
                                type="number"
                                step="any"
                                value={val}
                                onChange={(e) => updateSubCell(st._id, sid, e.target.value)}
                                onBlur={(e) => {
                                  const raw = parseRawGradeNum(e.target.value);
                                  if (raw !== null && (raw > 100 || raw < 10)) return;
                                  const rounded = parseRoundedGradeInput(e.target.value);
                                  updateSubCell(st._id, sid, rounded !== null ? String(rounded) : '');
                                }}
                                placeholder="0-100"
                                title={subOutOfRange ? 'Peringatan: nilai harus antara 10 sampai 100' : undefined}
                                className={`w-24 px-2.5 py-1.5 text-sm text-center font-mono-tabular border rounded-md bg-white focus:outline-none focus:ring-2 ${
                                  subOutOfRange
                                    ? 'border-rose-500 bg-rose-50 text-rose-900 font-bold focus:ring-rose-400'
                                    : subBelow
                                    ? 'border-amber-400 bg-amber-50/50 text-amber-900 focus:ring-sky-500'
                                    : 'border-slate-300 focus:ring-sky-500'
                                }`}
                              />
                              {subOutOfRange && (
                                <div className="text-[10px] font-semibold text-rose-600 mt-0.5">
                                  {rawSubNum! > 100 ? '> 100' : '< 10'}
                                </div>
                              )}
                            </td>
                          );
                        })}
                        <td
                          className={`px-4 py-3 text-center font-mono-tabular font-bold text-base ${
                            isBelowKkm ? 'text-amber-700' : 'text-slate-900'
                          }`}
                        >
                          {finalScore !== null ? finalScore : '-'}
                        </td>
                        <td className="px-4 py-3 text-slate-700 text-xs leading-relaxed">{terbilang}</td>
                        <td className={`px-4 py-3 text-xs font-semibold ${getCapaianColor(capaianSts)}`}>
                          {capaianSts}
                        </td>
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
          </>
        ) : (
          <>
            <div className="data-table-shell table-scroll">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold">
                    <th className="px-4 py-3 w-12 text-center">No</th>
                    <th className="px-4 py-3 min-w-[210px] text-center">Nama Murid &amp; NISN</th>
                    <th className="px-4 py-3 w-36 text-center">
                      {effectiveFormat === 'angka' ? 'Nilai (10-100)' : effectiveFormat === 'level' ? 'Level Bacaan' : 'Nilai Huruf'}
                    </th>
                    {mode === 'STS' ? (
                      <>
                        <th className="px-4 py-3 w-48 text-center">Terbilang (Otomatis)</th>
                        <th className="px-4 py-3 min-w-[240px] text-center">Capaian Kurikulum Merdeka (Otomatis)</th>
                      </>
                    ) : (
                      <>
                        <th className="px-4 py-3 w-24 text-center">KKM</th>
                        <th className="px-4 py-3 w-44 text-center">Predikat (Otomatis)</th>
                        <th className="px-4 py-3 min-w-[220px] text-center">Catatan / Deskripsi</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80">
                  {pagedStudents.map((st, idx) => {
                    const rowNum = (safePage - 1) * pageSize + idx + 1;
                    const cell = rows[st._id] || { nilai_angka: '', nilai_huruf: '', capaian_kompetensi: '' };
                    const previewNum = parseRoundedGradeInput(cell.nilai_angka);
                    const terbilang =
                      effectiveFormat === 'angka'
                        ? angkaKeTerbilangClient(previewNum)
                        : cell.nilai_huruf || '-';
                    const predikat = hitungPredikatClient(
                      previewNum,
                      cell.nilai_huruf,
                      effectiveKkm,
                      effectiveFormat
                    );
                    const capaianSts = capaianKurikulumMerdekaClient(
                      previewNum,
                      cell.nilai_huruf,
                      effectiveFormat,
                      capaianRanges
                    );
                    const isBelowKkm =
                      effectiveFormat === 'angka' &&
                      previewNum !== null &&
                      previewNum < effectiveKkm;

                    return (
                      <tr key={st._id} className="odd:bg-white even:bg-emerald-50/30 hover:bg-emerald-50/75 transition-colors align-middle">
                        <td className="px-4 py-3 text-center font-mono-tabular text-slate-500">{rowNum}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{st.nama}</div>
                          <div className="text-xs text-slate-500 font-mono-tabular">
                            NISN {st.nisn || '-'} · {st.jk === 'P' ? 'Perempuan' : 'Laki-laki'}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          {effectiveFormat === 'angka' ? (() => {
                            const rawNum = parseRawGradeNum(cell.nilai_angka);
                            const isOutOfRange = rawNum !== null && (rawNum > 100 || rawNum < 10);
                            return (
                              <div className="inline-flex flex-col items-center">
                                <input
                                  type="number"
                                  step="any"
                                  value={cell.nilai_angka}
                                  onChange={(e) => updateCell(st._id, 'nilai_angka', e.target.value)}
                                  onBlur={(e) => {
                                    const raw = parseRawGradeNum(e.target.value);
                                    if (raw !== null && (raw > 100 || raw < 10)) return;
                                    const rounded = parseRoundedGradeInput(e.target.value);
                                    updateCell(st._id, 'nilai_angka', rounded !== null ? String(rounded) : '');
                                  }}
                                  placeholder="10-100"
                                  title={isOutOfRange ? 'Peringatan: nilai harus antara 10 sampai 100' : undefined}
                                  className={`w-28 px-3 py-1.5 text-sm text-center font-mono-tabular border rounded-md bg-white focus:outline-none focus:ring-2 ${
                                    isOutOfRange
                                      ? 'border-rose-500 bg-rose-50 text-rose-900 font-bold focus:ring-rose-400'
                                      : isBelowKkm
                                      ? 'border-amber-400 bg-amber-50/50 text-amber-900 focus:ring-sky-500'
                                      : 'border-slate-300 focus:ring-sky-500'
                                  }`}
                                />
                                {isOutOfRange && (
                                  <span className="text-[10px] font-semibold text-rose-600 mt-0.5">
                                    {rawNum! > 100 ? 'Melebihi 100!' : 'Di bawah 10!'}
                                  </span>
                                )}
                              </div>
                            );
                          })() : effectiveFormat === 'level' ? (
                            <select
                              value={cell.nilai_huruf}
                              onChange={(e) => updateCell(st._id, 'nilai_huruf', e.target.value)}
                              className="w-36 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                            >
                              <option value="">-- Pilih Level --</option>
                              {cell.nilai_huruf && !levelOptions.includes(cell.nilai_huruf) && (
                                <option value={cell.nilai_huruf}>{cell.nilai_huruf}</option>
                              )}
                              {levelOptions.map((lvl) => (
                                <option key={lvl} value={lvl}>
                                  {lvl}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <select
                              value={cell.nilai_huruf}
                              onChange={(e) => updateCell(st._id, 'nilai_huruf', e.target.value)}
                              className="w-24 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                            >
                              <option value="">-</option>
                              {cell.nilai_huruf && !hurufOptions.includes(cell.nilai_huruf) && (
                                <option value={cell.nilai_huruf}>{cell.nilai_huruf}</option>
                              )}
                              {hurufOptions.map((h) => (
                                <option key={h} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>

                        {mode === 'STS' ? (
                          <>
                            <td className="px-4 py-3 text-slate-700 text-xs leading-relaxed">{terbilang}</td>
                            <td className={`px-4 py-3 text-xs font-semibold ${getCapaianColor(capaianSts)}`}>
                              {capaianSts || '-'}
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="px-4 py-3 text-center font-mono-tabular text-slate-600">{effectiveKkm}</td>
                            <td className="px-4 py-3 text-xs font-medium text-slate-800">{predikat}</td>
                            <td className="px-4 py-2.5">
                              <input
                                type="text"
                                value={cell.capaian_kompetensi}
                                onChange={(e) => updateCell(st._id, 'capaian_kompetensi', e.target.value)}
                                placeholder="Keterangan singkat (opsional)"
                                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                              />
                            </td>
                          </>
                        )}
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
          </>
        )}

        {!loading && students.length > 0 && selectedSubjectId && (
          <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2">
              <span>
                Total <strong className="font-mono-tabular">{students.length}</strong> murid pada kelas ini.
              </span>
              {outOfRangeEntries.length > 0 && (
                <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {outOfRangeEntries.length} nilai di luar 10–100
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleSave}
              disabled={isWaliBlocked || saving || students.length === 0 || !selectedSubjectId || (canEditWeights && !isWeightValid)}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
            >
              {savedFlag ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              {saving ? 'Menyimpan...' : savedFlag ? 'Tersimpan' : 'Simpan Semua Nilai'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
