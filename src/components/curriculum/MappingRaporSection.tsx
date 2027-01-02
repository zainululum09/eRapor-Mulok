import React, { useEffect, useState } from 'react';
import { Copy, GripVertical, Save } from 'lucide-react';
import { apiRequest } from '../../api';
import { askConfirm } from '../../utils/notify';
import { SubjectGroup, SubjectRecord } from '../../types';

interface MappingApiResponse {
  tingkat: number;
  hasCustomMapping: boolean;
  availableTingkats: number[];
  subjects: SubjectRecord[];
  message?: string;
}

/* 6. DATA MAPPING RAPOR PER TINGKAT (DRAG & DROP URUTAN, KELOMPOK, & SALIN DARI TINGKAT) */
export const MappingRaporSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [availableTingkats, setAvailableTingkats] = useState<number[]>([7, 8, 9]);
  const [selectedTingkat, setSelectedTingkat] = useState<number>(7);
  const [copyFromTingkat, setCopyFromTingkat] = useState<number>(7);
  const [hasCustomMapping, setHasCustomMapping] = useState(false);

  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const loadMapping = async (tingkat?: number) => {
    setLoading(true);
    try {
      const qs = tingkat ? `?tingkat=${encodeURIComponent(String(tingkat))}` : '';
      const res = await apiRequest<MappingApiResponse>(`/api/subjects/mapping${qs}`);
      if (!res || !Array.isArray(res.subjects)) {
        throw new Error('Data mapping rapor tidak valid. Pastikan server sudah dibangun ulang (npm run build) dan berjalan normal.');
      }
      const nextTingkats = Array.isArray(res.availableTingkats) && res.availableTingkats.length > 0
        ? res.availableTingkats
        : [7, 8, 9];
      setAvailableTingkats(nextTingkats);
      setSelectedTingkat(res.tingkat || nextTingkats[0]);
      setHasCustomMapping(Boolean(res.hasCustomMapping));
      setSubjects([...res.subjects].sort((a, b) => (a.urutan ?? 99) - (b.urutan ?? 99)));
      const other = nextTingkats.find((t) => t !== res.tingkat);
      if (other !== undefined) {
        setCopyFromTingkat((prev) =>
          prev !== res.tingkat && nextTingkats.includes(prev) ? prev : other
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat mapping rapor.', true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMapping();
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
      const res = await apiRequest<MappingApiResponse>('/api/subjects/mapping/bulk', {
        method: 'PUT',
        body: JSON.stringify({ tingkat: selectedTingkat, items }),
      });
      setSubjects([...res.subjects].sort((a, b) => (a.urutan ?? 99) - (b.urutan ?? 99)));
      setHasCustomMapping(true);
      onNotify(res.message || `Mapping rapor Tingkat ${selectedTingkat} berhasil disimpan.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan mapping rapor.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyFromTingkat = async () => {
    if (copyFromTingkat === selectedTingkat) {
      onNotify('Pilih tingkat asal yang berbeda dari tingkat yang sedang dibuka.', true);
      return;
    }
    const confirmed = await askConfirm({
      title: `Salin Mapping ke Tingkat ${selectedTingkat}?`,
      message: `Urutan dan pengelompokan mata pelajaran pada Tingkat ${selectedTingkat} akan diganti mengikuti Tingkat ${copyFromTingkat}. Lanjutkan?`,
      okLabel: 'Ya, Salin Mapping',
    });
    if (!confirmed) return;
    setCopying(true);
    try {
      const res = await apiRequest<MappingApiResponse>('/api/subjects/mapping/copy', {
        method: 'POST',
        body: JSON.stringify({ fromTingkat: copyFromTingkat, toTingkat: selectedTingkat }),
      });
      setSubjects([...res.subjects].sort((a, b) => (a.urutan ?? 99) - (b.urutan ?? 99)));
      setHasCustomMapping(true);
      onNotify(res.message || `Mapping disalin dari Tingkat ${copyFromTingkat} ke Tingkat ${selectedTingkat}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyalin mapping rapor.', true);
    } finally {
      setCopying(false);
    }
  };

  const otherTingkats = availableTingkats.filter((t) => t !== selectedTingkat);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 space-y-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Data Mapping Rapor per Tingkat (Drag &amp; Drop Urutan &amp; Kelompok)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Setiap tingkat kelas memiliki urutan dan pengelompokan mata pelajaran sendiri pada PDF rapor. Pilih tingkat di bawah, seret baris untuk mengurutkan, atau gunakan <strong>Salin dari Tingkat</strong>.
          </p>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-600 mr-1">Tingkat:</span>
            {availableTingkats.map((t) => {
              const active = t === selectedTingkat;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => void loadMapping(t)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                    active
                      ? 'bg-[#0c4a36] text-white border-[#0c4a36]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-emerald-50'
                  }`}
                >
                  Tingkat {t}
                </button>
              );
            })}
            <span
              className={`ml-1 text-xs font-medium ${hasCustomMapping ? 'text-emerald-700' : 'text-amber-700'}`}
            >
              {hasCustomMapping ? '(Mapping khusus aktif)' : '(Mengikuti urutan bawaan)'}
            </span>
          </div>

          {otherTingkats.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label className="text-xs font-medium text-slate-600 whitespace-nowrap">Salin dari:</label>
              <select
                value={copyFromTingkat}
                onChange={(e) => setCopyFromTingkat(Number(e.target.value))}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
              >
                {otherTingkats.map((t) => (
                  <option key={t} value={t}>
                    Tingkat {t}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={copying || loading}
                onClick={handleCopyFromTingkat}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#059669] hover:bg-[#047857] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" />
                {copying ? 'Menyalin...' : 'Salin dari Tingkat'}
              </button>
            </div>
          )}
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-sm text-slate-500">Memuat mapping rapor Tingkat {selectedTingkat}...</div>
      ) : (
        <div className="data-table-shell table-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold">
                <th className="px-3 py-3 w-14 text-center">Seret</th>
                <th className="px-4 py-3 w-24 text-center">Urutan</th>
                <th className="px-4 py-3 text-center">Mata Pelajaran</th>
                <th className="px-4 py-3 w-36 text-center">Jenis</th>
                <th className="px-4 py-3 w-64 text-center">Kelompok Rapor (Opsional)</th>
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
                    <td className="px-4 py-2.5 text-center">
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
                    <td className="px-4 py-2.5 text-center text-xs text-slate-600">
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
      )}

      {/* Save button below table */}
      <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-slate-600">
          Menampilkan <strong className="font-mono-tabular">{subjects.length}</strong> mata pelajaran untuk{' '}
          <strong>Tingkat {selectedTingkat}</strong>.
        </span>
        <button
          type="button"
          disabled={saving || loading || subjects.length === 0}
          onClick={handleSaveMapping}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Menyimpan...' : `Simpan Mapping Tingkat ${selectedTingkat}`}
        </button>
      </div>
    </div>
  );
};
