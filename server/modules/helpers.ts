import mongoose from "mongoose";
import {
  ClassModel,
  DEFAULT_TRANSKRIP_SUBJECTS,
  type ISubSubject,
  Period,
  ReportMapping,
  Student,
  Subject,
  TranskripSemesterGrade,
  TranskripSubject,
} from "../models.js";
import type { Response } from "express";
import { type AuthenticatedRequest, hasAnyRole } from "../auth.js";
import { filterActiveSubMapelForTingkat } from "../utils.js";

export function sanitizePlainValue(val: unknown): unknown {
  if (val === null || val === undefined) return val;
  if (Array.isArray(val)) return val.map(sanitizePlainValue);
  if (typeof val === "object") {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype" || k.startsWith("$")) continue;
      clean[k] = sanitizePlainValue(v);
    }
    return clean;
  }
  return val;
}

export function canManageHomeroomClass(user: AuthenticatedRequest["user"], kelasId: string): boolean {
  if (!user) return false;
  if (hasAnyRole(user, "admin", "kurikulum")) return true;
  return user.homeroomClassIds.includes(String(kelasId));
}

export async function ensureActiveAsasPeriod(res: Response): Promise<boolean> {
  const activePeriod = await Period.findOne({ is_active: true }).select("type tahun_ajaran semester").lean();
  if (!activePeriod) {
    res.status(403).json({
      error: "Belum ada periode akademik aktif. Fitur upload leger hanya aktif ketika periode ASAS aktif.",
    });
    return false;
  }
  if (activePeriod.type !== "ASAS") {
    res.status(403).json({
      error: `Upload leger hanya aktif ketika periode ASAS sedang aktif (periode saat ini: ${activePeriod.type}).`,
    });
    return false;
  }
  return true;
}

let ensureTranskripPromise: Promise<void> | null = null;
let transkripDedupedOnce = false;

async function deduplicateTranskripSubjects(): Promise<{ removedSubjects: number; movedGrades: number; removedGrades: number }> {
  const allDocs = await TranskripSubject.find().sort({ urutan: 1, createdAt: 1, _id: 1 });
  const groups = new Map<string, typeof allDocs>();
  for (const doc of allDocs) {
    const key = String(doc.nama_mapel || '').trim().toLowerCase();
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(doc);
  }

  const dupGroups = Array.from(groups.values()).filter((g) => g.length > 1);
  if (dupGroups.length === 0) {
    return { removedSubjects: 0, movedGrades: 0, removedGrades: 0 };
  }

  const gradeCountsRaw = await TranskripSemesterGrade.aggregate<{ _id: mongoose.Types.ObjectId; cnt: number }>([
    { $group: { _id: '$transkrip_subject_id', cnt: { $sum: 1 } } },
  ]);
  const gradeCountMap = new Map<string, number>();
  for (const row of gradeCountsRaw) {
    gradeCountMap.set(String(row._id), row.cnt);
  }

  let removedSubjects = 0;
  let movedGrades = 0;
  let removedGrades = 0;

  for (const group of dupGroups) {
    // Pilih dokumen utama: paling banyak nilai terkait, lalu mapping sumber terbanyak, lalu alias terbanyak, lalu paling lama
    const sorted = [...group].sort((a, b) => {
      const ga = gradeCountMap.get(String(a._id)) || 0;
      const gb = gradeCountMap.get(String(b._id)) || 0;
      if (ga !== gb) return gb - ga;
      const sa = Array.isArray(a.source_subject_ids) ? a.source_subject_ids.length : 0;
      const sb = Array.isArray(b.source_subject_ids) ? b.source_subject_ids.length : 0;
      if (sa !== sb) return sb - sa;
      const aa = Array.isArray(a.aliases) ? a.aliases.length : 0;
      const ab = Array.isArray(b.aliases) ? b.aliases.length : 0;
      if (aa !== ab) return ab - aa;
      return String(a._id).localeCompare(String(b._id));
    });

    const keeper = sorted[0];
    const duplicates = sorted.slice(1);

    const aliasSet = new Map<string, string>();
    for (const al of keeper.aliases || []) {
      const t = String(al || '').trim();
      if (t && !aliasSet.has(t.toLowerCase())) aliasSet.set(t.toLowerCase(), t);
    }
    const sourceSet = new Set<string>((keeper.source_subject_ids || []).map((id: unknown) => String(id)));
    const tingkatSet = new Set<number>(Array.isArray(keeper.tingkat) ? keeper.tingkat : []);
    let keeperDirty = false;

    for (const dup of duplicates) {
      for (const al of dup.aliases || []) {
        const t = String(al || '').trim();
        if (t && !aliasSet.has(t.toLowerCase())) {
          aliasSet.set(t.toLowerCase(), t);
          keeperDirty = true;
        }
      }
      for (const sid of dup.source_subject_ids || []) {
        const s = String(sid);
        if (!sourceSet.has(s)) {
          sourceSet.add(s);
          keeperDirty = true;
        }
      }
      if (Array.isArray(dup.tingkat)) {
        for (const t of dup.tingkat) {
          if (!tingkatSet.has(t)) {
            tingkatSet.add(t);
            keeperDirty = true;
          }
        }
      }

      // Pindahkan seluruh nilai dari dokumen duplikat ke dokumen utama tanpa menghilangkan nilai
      const dupGrades = await TranskripSemesterGrade.find({ transkrip_subject_id: dup._id });
      for (const g of dupGrades) {
        const existingKeeperGrade = await TranskripSemesterGrade.findOne({
          student_id: g.student_id,
          tahun_ajaran: g.tahun_ajaran,
          semester: g.semester,
          transkrip_subject_id: keeper._id,
        });
        if (!existingKeeperGrade) {
          g.transkrip_subject_id = keeper._id as mongoose.Types.ObjectId;
          await g.save();
          movedGrades++;
        } else {
          const gTime = g.updatedAt ? new Date(g.updatedAt).getTime() : 0;
          const kTime = existingKeeperGrade.updatedAt ? new Date(existingKeeperGrade.updatedAt).getTime() : 0;
          if (gTime > kTime) {
            existingKeeperGrade.nilai = g.nilai;
            existingKeeperGrade.tingkat = g.tingkat;
            existingKeeperGrade.kelas_label = g.kelas_label;
            existingKeeperGrade.source = g.source;
            await existingKeeperGrade.save();
          }
          await TranskripSemesterGrade.deleteOne({ _id: g._id });
          removedGrades++;
        }
      }

      await TranskripSubject.deleteOne({ _id: dup._id });
      removedSubjects++;
    }

    if (keeperDirty) {
      keeper.aliases = Array.from(aliasSet.values());
      keeper.source_subject_ids = Array.from(sourceSet).map((id) => new mongoose.Types.ObjectId(id));
      if (tingkatSet.size > 0) {
        keeper.tingkat = Array.from(tingkatSet).sort((a, b) => a - b);
      }
      await keeper.save();
    }
  }

  return { removedSubjects, movedGrades, removedGrades };
}

async function ensureDefaultTranskripSubjects() {
  if (ensureTranskripPromise) {
    return ensureTranskripPromise;
  }
  ensureTranskripPromise = (async () => {
    if (!transkripDedupedOnce) {
      await deduplicateTranskripSubjects();
      transkripDedupedOnce = true;
    }
    const count = await TranskripSubject.countDocuments();
    if (count > 0) return;
    const internalMulok = await Subject.find({ is_mulok: true, is_active: true }).select('_id nama_mapel');
    const docs = DEFAULT_TRANSKRIP_SUBJECTS.map((def) => {
      let sourceIds: mongoose.Types.ObjectId[] = [];
      if (def.kategori === 'mulok') {
        const lowerName = def.nama_mapel.toLowerCase();
        const lowerAliases = def.aliases.map((a) => a.toLowerCase());
        const matched = internalMulok.filter((m) => {
          const mn = String(m.nama_mapel || '').toLowerCase();
          return (
            lowerName.includes(mn) ||
            mn.includes(lowerName.replace(/^muatan lokal\s+/i, '').trim()) ||
            lowerAliases.some((al) => al.length >= 3 && (mn === al || mn.includes(al)))
          );
        });
        sourceIds = matched.map((m) => m._id as mongoose.Types.ObjectId);
      }
      return {
        nama_mapel: def.nama_mapel,
        kategori: def.kategori,
        aliases: def.aliases,
        urutan: def.urutan,
        source_subject_ids: sourceIds,
        is_active: true,
      };
    });
    await TranskripSubject.insertMany(docs);
  })().finally(() => {
    ensureTranskripPromise = null;
  });
  return ensureTranskripPromise;
}

interface TranskripRecapRow {
  _id: string;
  nisn: string;
  nis: string;
  nama: string;
  jk: 'L' | 'P';
  kelas_id: string;
  kelasNama: string;
  tempat_lahir: string;
  tanggal_lahir: string;
  nomor_ijazah: string;
  semesterValues: Record<string, Record<string, number>>;
  slotValues: Record<string, Array<number | null>>;
  subjectAverages: Record<string, number | null>;
  overallAverage: number | null;
  filledSemesterCount: number;
  filledSubjectCount: number;
  totalSubjects: number;
}

function isTranskripSubjectForKelas9(
  ts: { is_active?: boolean; tingkat?: number[]; kategori?: string; source_subject_ids?: unknown[] },
  internalSubjectMap: Map<string, { sub_mapel?: ISubSubject[] }>
): boolean {
  if (ts.is_active === false) return false;
  if (Array.isArray(ts.tingkat) && ts.tingkat.length > 0 && !ts.tingkat.includes(9)) {
    return false;
  }
  if (ts.kategori === 'mulok' && Array.isArray(ts.source_subject_ids) && ts.source_subject_ids.length > 0) {
    const linkedDocs = ts.source_subject_ids
      .map((id) => internalSubjectMap.get(String(id)))
      .filter((d): d is { sub_mapel?: ISubSubject[] } => Boolean(d));
    if (linkedDocs.length > 0) {
      const allHaveSubMapel = linkedDocs.every((d) => Array.isArray(d.sub_mapel) && d.sub_mapel.length > 0);
      if (allHaveSubMapel) {
        const hasAnyForKelas9 = linkedDocs.some(
          (d) => filterActiveSubMapelForTingkat<ISubSubject>(d.sub_mapel || [], 9).length > 0
        );
        if (!hasAnyForKelas9) return false;
      }
    }
  }
  return true;
}

async function computeTranskripRecapData(opts: { kelasId?: string; studentId?: string } = {}) {
  await ensureDefaultTranskripSubjects();
  const [kelas9List, allActiveSubjects, allInternalSubjects] = await Promise.all([
    ClassModel.find({ is_active: true, tingkat: 9 }).sort({ nama_kelas: 1 }),
    TranskripSubject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 }),
    Subject.find({ is_active: true }).select('_id sub_mapel'),
  ]);
  const internalSubjMap = new Map(allInternalSubjects.map((s) => [String(s._id), s]));
  const subjects = allActiveSubjects.filter((ts) => isTranskripSubjectForKelas9(ts, internalSubjMap));

  const kelas9Ids = kelas9List.map((k) => String(k._id));
  const kelasNameMap = new Map(kelas9List.map((k) => [String(k._id), k.nama_kelas]));

  let targetClassIds = kelas9Ids;
  if (opts.kelasId && opts.kelasId !== 'ALL' && !opts.studentId) {
    if (!kelas9Ids.includes(opts.kelasId)) {
      return {
        kelas9List,
        subjects,
        semesters: [] as Array<{ key: string; tahun_ajaran: string; semester: string; tingkat: number; label: string }>,
        students: [] as TranskripRecapRow[],
      };
    }
    targetClassIds = [opts.kelasId];
  }

  const studentQuery: Record<string, unknown> = {
    is_active: true,
    kelas_id: { $in: targetClassIds },
  };
  if (opts.studentId) {
    studentQuery._id = opts.studentId;
  }

  const students = await Student.find(studentQuery).sort({ nama: 1 });
  const studentIds = students.map((s) => s._id);
  const grades =
    studentIds.length > 0
      ? await TranskripSemesterGrade.find({ student_id: { $in: studentIds } })
      : [];

  const semMetaMap = new Map<
    string,
    { key: string; tahun_ajaran: string; semester: string; tingkatCounts: Map<number, number> }
  >();
  const gradesByStudent = new Map<string, typeof grades>();

  for (const g of grades) {
    const sid = String(g.student_id);
    if (!gradesByStudent.has(sid)) gradesByStudent.set(sid, []);
    gradesByStudent.get(sid)!.push(g);

    const taClean = String(g.tahun_ajaran || '').trim();
    const semClean = g.semester === 'Genap' ? 'Genap' : 'Ganjil';
    const tingkatNum = Number(g.tingkat);
    const semKey = `${taClean}__${semClean}`;
    if (!semMetaMap.has(semKey)) {
      semMetaMap.set(semKey, {
        key: semKey,
        tahun_ajaran: taClean,
        semester: semClean,
        tingkatCounts: new Map<number, number>(),
      });
    }
    const meta = semMetaMap.get(semKey)!;
    if (Number.isFinite(tingkatNum) && tingkatNum >= 7 && tingkatNum <= 9) {
      meta.tingkatCounts.set(tingkatNum, (meta.tingkatCounts.get(tingkatNum) || 0) + 1);
    }
  }

  const semesters = Array.from(semMetaMap.values())
    .map((m) => {
      let bestTingkat = 7;
      let bestCount = -1;
      for (const [t, c] of m.tingkatCounts.entries()) {
        if (c > bestCount) {
          bestCount = c;
          bestTingkat = t;
        }
      }
      return {
        key: m.key,
        tahun_ajaran: m.tahun_ajaran,
        semester: m.semester,
        tingkat: bestTingkat,
        label: `Kls ${bestTingkat} · ${m.tahun_ajaran} ${m.semester}`,
      };
    })
    .sort((a, b) => {
      if (a.tahun_ajaran !== b.tahun_ajaran) return a.tahun_ajaran.localeCompare(b.tahun_ajaran);
      return a.semester === b.semester ? 0 : a.semester === 'Ganjil' ? -1 : 1;
    });

  // Fallback mapping tahun_ajaran__semester -> tingkat dominan jika ada record dengan tingkat di luar 7..9
  const semDominantTingkat = new Map<string, number>();
  for (const s of semesters) {
    semDominantTingkat.set(s.key, s.tingkat);
  }

  const studentRows: TranskripRecapRow[] = students.map((st) => {
    const sid = String(st._id);
    const stGrades = gradesByStudent.get(sid) || [];
    const semesterValues: Record<string, Record<string, number>> = {};
    const slotValues: Record<string, Array<number | null>> = {};
    const slotUpdatedTracker: Record<string, Array<{ updatedAt: number; ta: string; source: string } | null>> = {};
    const nonSlottedBuckets = new Map<string, number[]>();
    const filledSlotsSet = new Set<number>();

    for (const g of stGrades) {
      const nilaiNum = Number(g.nilai);
      if (!Number.isFinite(nilaiNum)) continue;
      const taClean = String(g.tahun_ajaran || '').trim();
      const semClean: 'Ganjil' | 'Genap' = g.semester === 'Genap' ? 'Genap' : 'Ganjil';
      const semKey = `${taClean}__${semClean}`;
      const subjId = String(g.transkrip_subject_id);
      if (!semesterValues[semKey]) semesterValues[semKey] = {};
      semesterValues[semKey][subjId] = nilaiNum;

      const rawTingkat = Number(g.tingkat);
      const effectiveTingkat =
        rawTingkat >= 7 && rawTingkat <= 9 ? rawTingkat : semDominantTingkat.get(semKey) || 0;

      if (effectiveTingkat >= 7 && effectiveTingkat <= 9) {
        const slotIdx = (effectiveTingkat - 7) * 2 + (semClean === 'Genap' ? 1 : 0);
        filledSlotsSet.add(slotIdx);
        if (!slotValues[subjId]) {
          slotValues[subjId] = [null, null, null, null, null, null];
          slotUpdatedTracker[subjId] = [null, null, null, null, null, null];
        }
        const prev = slotUpdatedTracker[subjId][slotIdx];
        const ts = g.updatedAt ? new Date(g.updatedAt).getTime() : 0;
        const src = String(g.source || 'excel');
        // Pilih record terbaru pada slot yang sama (jika timestamp sama, dahulukan input manual)
        const shouldReplace =
          !prev ||
          ts > prev.updatedAt ||
          (ts === prev.updatedAt && src === 'manual' && prev.source !== 'manual') ||
          (ts === prev.updatedAt && src === prev.source && taClean.localeCompare(prev.ta) >= 0);
        if (shouldReplace) {
          slotValues[subjId][slotIdx] = nilaiNum;
          slotUpdatedTracker[subjId][slotIdx] = { updatedAt: ts, ta: taClean, source: src };
        }
      } else {
        if (!nonSlottedBuckets.has(subjId)) nonSlottedBuckets.set(subjId, []);
        nonSlottedBuckets.get(subjId)!.push(nilaiNum);
      }
    }

    const subjectAverages: Record<string, number | null> = {};
    const validSubjAvgs: number[] = [];
    let filledSubjectCount = 0;

    for (const subj of subjects) {
      const subId = String(subj._id);
      const slots = slotValues[subId] || [];
      const vals: number[] = [];
      for (const v of slots) {
        if (typeof v === 'number' && Number.isFinite(v)) vals.push(v);
      }
      const extra = nonSlottedBuckets.get(subId);
      if (extra && extra.length > 0) vals.push(...extra);

      if (vals.length === 0) {
        subjectAverages[subId] = null;
      } else {
        const avg = vals.reduce((acc, v) => acc + v, 0) / vals.length;
        const rounded = Math.round(avg * 100) / 100;
        subjectAverages[subId] = rounded;
        validSubjAvgs.push(rounded);
        filledSubjectCount++;
      }
    }

    const overallAverage =
      validSubjAvgs.length > 0
        ? Math.round((validSubjAvgs.reduce((acc, v) => acc + v, 0) / validSubjAvgs.length) * 100) / 100
        : null;

    // Pastikan jumlah semester terisi mencerminkan slot semester unik (1..6) atau fallback semKey
    const filledSemesterCount =
      filledSlotsSet.size > 0 ? filledSlotsSet.size : Object.keys(semesterValues).length;

    return {
      _id: sid,
      nisn: st.nisn || '',
      nis: st.nis || '',
      nama: st.nama,
      jk: st.jk,
      kelas_id: st.kelas_id ? String(st.kelas_id) : '',
      kelasNama: kelasNameMap.get(String(st.kelas_id)) || '-',
      tempat_lahir: st.tempat_lahir || '',
      tanggal_lahir: st.tanggal_lahir || '',
      nomor_ijazah: st.nomor_ijazah || '',
      semesterValues,
      slotValues,
      subjectAverages,
      overallAverage,
      filledSemesterCount,
      filledSubjectCount,
      totalSubjects: subjects.length,
    };
  });

  return { kelas9List, subjects, semesters, students: studentRows };
}


async function computeClassSemesterRecapData(kelasId: string, opts: { studentId?: string } = {}) {
  await ensureDefaultTranskripSubjects();
  const kelas = await ClassModel.findOne({ _id: kelasId, is_active: true });
  if (!kelas) {
    throw new Error('Kelas perwalian tidak ditemukan.');
  }

  const studentQuery: Record<string, unknown> = { is_active: true, kelas_id: kelas._id };
  if (opts.studentId) {
    if (!mongoose.isValidObjectId(opts.studentId)) {
      throw new Error('ID murid tidak valid.');
    }
    studentQuery._id = opts.studentId;
  }

  const [activePeriod, students, allActiveSubjects] = await Promise.all([
    Period.findOne({ is_active: true }),
    Student.find(studentQuery).sort({ nama: 1 }),
    TranskripSubject.find({ is_active: true }).sort({ urutan: 1, nama_mapel: 1 }),
  ]);

  const studentIds = students.map((s) => s._id);
  const grades =
    studentIds.length > 0
      ? await TranskripSemesterGrade.find({ student_id: { $in: studentIds } })
      : [];

  const gradeSubjectIds = new Set(grades.map((g) => String(g.transkrip_subject_id)));
  const subjects = allActiveSubjects.filter(
    (ts) =>
      gradeSubjectIds.has(String(ts._id)) ||
      !Array.isArray(ts.tingkat) ||
      ts.tingkat.length === 0 ||
      ts.tingkat.includes(kelas.tingkat)
  );

  const semMetaMap = new Map<
    string,
    { key: string; tahun_ajaran: string; semester: string; tingkatCounts: Map<number, number> }
  >();
  const gradesByStudent = new Map<string, typeof grades>();

  for (const g of grades) {
    const sid = String(g.student_id);
    if (!gradesByStudent.has(sid)) gradesByStudent.set(sid, []);
    gradesByStudent.get(sid)!.push(g);

    const semKey = `${g.tahun_ajaran}__${g.semester}`;
    if (!semMetaMap.has(semKey)) {
      semMetaMap.set(semKey, {
        key: semKey,
        tahun_ajaran: g.tahun_ajaran,
        semester: g.semester,
        tingkatCounts: new Map<number, number>(),
      });
    }
    const meta = semMetaMap.get(semKey)!;
    meta.tingkatCounts.set(g.tingkat, (meta.tingkatCounts.get(g.tingkat) || 0) + 1);
  }

  const semesters = Array.from(semMetaMap.values())
    .map((m) => {
      let bestTingkat = kelas.tingkat;
      let bestCount = -1;
      for (const [t, c] of m.tingkatCounts.entries()) {
        if (c > bestCount) {
          bestCount = c;
          bestTingkat = t;
        }
      }
      return {
        key: m.key,
        tahun_ajaran: m.tahun_ajaran,
        semester: m.semester,
        tingkat: bestTingkat,
        label: `Kls ${bestTingkat} · ${m.tahun_ajaran} ${m.semester}`,
      };
    })
    .sort((a, b) => {
      if (a.tahun_ajaran !== b.tahun_ajaran) return a.tahun_ajaran.localeCompare(b.tahun_ajaran);
      return a.semester === b.semester ? 0 : a.semester === 'Ganjil' ? -1 : 1;
    });

  const studentRows = students.map((st) => {
    const sid = String(st._id);
    const stGrades = gradesByStudent.get(sid) || [];
    const semesterValues: Record<string, Record<string, number>> = {};
    const subjectBuckets = new Map<string, number[]>();

    for (const g of stGrades) {
      const semKey = `${g.tahun_ajaran}__${g.semester}`;
      const subId = String(g.transkrip_subject_id);
      if (!semesterValues[semKey]) semesterValues[semKey] = {};
      semesterValues[semKey][subId] = g.nilai;
      if (!subjectBuckets.has(subId)) subjectBuckets.set(subId, []);
      subjectBuckets.get(subId)!.push(g.nilai);
    }

    const subjectAverages: Record<string, number | null> = {};
    const validSubjAvgs: number[] = [];
    let filledSubjectCount = 0;

    for (const subj of subjects) {
      const subId = String(subj._id);
      const vals = subjectBuckets.get(subId) || [];
      if (vals.length === 0) {
        subjectAverages[subId] = null;
      } else {
        const rounded = Math.round((vals.reduce((acc, v) => acc + v, 0) / vals.length) * 100) / 100;
        subjectAverages[subId] = rounded;
        validSubjAvgs.push(rounded);
        filledSubjectCount++;
      }
    }

    const overallAverage =
      validSubjAvgs.length > 0
        ? Math.round((validSubjAvgs.reduce((acc, v) => acc + v, 0) / validSubjAvgs.length) * 100) / 100
        : null;

    return {
      _id: sid,
      nisn: st.nisn || '',
      nis: st.nis || '',
      nama: st.nama,
      jk: st.jk,
      kelas_id: String(kelas._id),
      kelasNama: kelas.nama_kelas,
      semesterValues,
      subjectAverages,
      overallAverage,
      filledSemesterCount: Object.keys(semesterValues).length,
      filledSubjectCount,
      totalSubjects: subjects.length,
    };
  });

  return {
    kelas: {
      _id: String(kelas._id),
      nama_kelas: kelas.nama_kelas,
      tingkat: kelas.tingkat,
    },
    activePeriod: activePeriod
      ? {
          _id: String(activePeriod._id),
          tahun_ajaran: activePeriod.tahun_ajaran,
          semester: activePeriod.semester,
          type: activePeriod.type,
        }
      : null,
    subjects: subjects.map((s) => ({
      _id: String(s._id),
      nama_mapel: s.nama_mapel,
      kategori: s.kategori,
      urutan: s.urutan,
    })),
    semesters,
    students: studentRows,
  };
}


async function applyReportMappingForTingkat<
  T extends { _id: unknown; urutan?: number; kelompok?: string; is_mulok?: boolean; nama_mapel?: string; toObject?: () => Record<string, unknown> }
>(subjects: T[], tingkat?: number | null): Promise<{ subjects: Array<Record<string, unknown>>; hasCustomMapping: boolean }> {
  const numTingkat = Number(tingkat);
  const mappingDoc =
    Number.isInteger(numTingkat) && numTingkat >= 1 && numTingkat <= 12
      ? await ReportMapping.findOne({ tingkat: numTingkat }).lean()
      : null;

  const mapBySubjId = new Map<string, { urutan: number; kelompok: string }>();
  if (mappingDoc && Array.isArray(mappingDoc.items)) {
    for (const it of mappingDoc.items) {
      mapBySubjId.set(String(it.subject_id), {
        urutan: Number(it.urutan ?? 99),
        kelompok: typeof it.kelompok === "string" ? it.kelompok : "",
      });
    }
  }

  const mapped = subjects.map((s) => {
    const plain = typeof s.toObject === "function" ? s.toObject() : { ...(s as unknown as Record<string, unknown>) };
    const override = mapBySubjId.get(String(s._id));
    if (override) {
      plain.urutan = override.urutan;
      plain.kelompok = override.kelompok;
      plain.is_mulok = override.kelompok === "Mulok";
    }
    return plain;
  });

  mapped.sort((a, b) => {
    const ua = Number(a.urutan ?? 99);
    const ub = Number(b.urutan ?? 99);
    if (ua !== ub) return ua - ub;
    return String(a.nama_mapel || "").localeCompare(String(b.nama_mapel || ""), "id");
  });

  return { subjects: mapped, hasCustomMapping: Boolean(mappingDoc) };
}

export {
  applyReportMappingForTingkat,
  deduplicateTranskripSubjects,
  ensureDefaultTranskripSubjects,
  isTranskripSubjectForKelas9,
  computeTranskripRecapData,
  computeClassSemesterRecapData,
};
export type { TranskripRecapRow };
