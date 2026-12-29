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

/* 6. DATA MAPPING RAPOR (DRAG & DROP REORDERING + KELOMPOK OPSIONAL) */
export const MappingRaporSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const loadSubjects = async () => {
    const list = await apiRequest<SubjectRecord[]>('/api/subjects');
    setSubjects([...list].sort((a, b) => (a.urutan ?? 99) - (b.urutan ?? 99)));
  };

  useEffect(() => {
    loadSubjects();
  }, []);

  const handleDragStart = (index: number, e: React.DragEvent<HTMLTableRowElement>) => {
    setDragIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleDragOver = (index: number, e: React.DragEvent<HTMLTableRowElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDrop = (targetIndex: number, e: React.DragEvent<HTMLTableRowElement>) => {
    e.preventDefault();
    const sourceIndex = dragIndex ?? Number(e.dataTransfer.getData('text/plain'));
    setDragIndex(null);
    setDragOverIndex(null);
    if (Number.isNaN(sourceIndex) || sourceIndex === targetIndex || sourceIndex < 0 || sourceIndex >= subjects.length) {
      return;
    }
    const next = [...subjects];
    const [moved] = next.splice(sourceIndex, 1);
    next.splice(targetIndex, 0, moved);
    setSubjects(next.map((s, idx) => ({ ...s, urutan: idx + 1 })));
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleSaveMapping = async () => {
    setSaving(true);
    try {
      const items = subjects.map((s, idx) => ({
        _id: s._id,
        urutan: Number(s.urutan || idx + 1),
        kelompok: s.kelompok || '',
      }));
      const updated = await apiRequest<SubjectRecord[]>('/api/subjects/mapping/bulk', {
        method: 'PUT',
        body: JSON.stringify({ items }),
      });
      setSubjects([...updated].sort((a, b) => (a.urutan ?? 99) - (b.urutan ?? 99)));
      onNotify('Urutan dan pengelompokan mata pelajaran di rapor berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan mapping rapor.', true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">Data Mapping Rapor (Drag &amp; Drop Urutan &amp; Kelompok)</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Seret baris mata pelajaran untuk mengatur urutan tampil pada PDF rapor. Pilih <strong>Tanpa Kelompok</strong> jika rapor tidak memakai pemisah Kelompok A/B/C.
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleSaveMapping}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Menyimpan...' : 'Simpan Mapping Rapor'}
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
              <th className="px-3 py-3 w-12 text-center">Seret</th>
              <th className="px-4 py-3 w-24">Urutan</th>
              <th className="px-4 py-3">Mata Pelajaran</th>
              <th className="px-4 py-3 w-36">Jenis</th>
              <th className="px-4 py-3 w-64">Kelompok Rapor (Opsional)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80">
            {subjects.map((s, idx) => {
              const isDragging = dragIndex === idx;
              const isDragOver = dragOverIndex === idx && dragIndex !== idx;
              return (
                <tr
                  key={s._id}
                  draggable
                  onDragStart={(e) => handleDragStart(idx, e)}
                  onDragOver={(e) => handleDragOver(idx, e)}
                  onDrop={(e) => handleDrop(idx, e)}
                  onDragEnd={handleDragEnd}
                  className={`transition-colors cursor-grab active:cursor-grabbing ${
                    isDragging
                      ? 'opacity-50 bg-emerald-100'
                      : isDragOver
                      ? 'bg-emerald-100/80 outline outline-2 -outline-offset-2 outline-[#0c4a36]'
                      : 'odd:bg-white even:bg-slate-50/80 hover:bg-emerald-50/75'
                  }`}
                >
                  <td className="px-3 py-2.5 text-center text-slate-400 hover:text-[#0c4a36]">
                    <GripVertical className="w-4 h-4 mx-auto" />
                  </td>
                  <td className="px-4 py-2.5">
                    <input
                      type="number"
                      min={1}
                      value={s.urutan ?? idx + 1}
                      onChange={(e) => {
                        const val = Number(e.target.value || 1);
                        setSubjects((prev) => prev.map((row) => (row._id === s._id ? { ...row, urutan: val } : row)));
                      }}
                      className="w-16 px-2 py-1 text-xs text-center font-mono-tabular border border-slate-300 rounded-md bg-white"
                    />
                  </td>
                  <td className="px-4 py-2.5 font-medium text-slate-900">
                    {s.nama_mapel}
                    {s.kode_mapel && (
                      <span className="ml-2 text-xs font-mono-tabular text-slate-400">({s.kode_mapel})</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-600">
                    {s.is_mulok || s.kelompok === 'Mulok' ? 'Muatan Lokal' : 'Reguler'}
                  </td>
                  <td className="px-4 py-2.5">
                    <select
                      value={s.kelompok || ''}
                      onChange={(e) => {
                        const nextKelompok = e.target.value as SubjectGroup;
                        setSubjects((prev) =>
                          prev.map((row) => (row._id === s._id ? { ...row, kelompok: nextKelompok } : row))
                        );
                      }}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                    >
                      <option value="">Tanpa Kelompok</option>
                      <option value="A">Kelompok A</option>
                      <option value="B">Kelompok B</option>
                      <option value="C">Kelompok C</option>
                      <option value="Mulok">Mulok (Muatan Lokal)</option>
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

