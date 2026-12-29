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

/* 8. PENGATURAN PREDIKAT CAPAIAN KOMPETENSI & LEBAR KOLOM RAPOR STS */
export const PredikatKolomSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [ranges, setRanges] = useState<CapaianRange[]>(DEFAULT_CAPAIAN_RANGES_CLIENT.map((r) => ({ ...r })));
  const [selectedRangeIndices, setSelectedRangeIndices] = useState<number[]>([]);
  const [colTerbilangPct, setColTerbilangPct] = useState<number>(31);
  const [colCapaianPct, setColCapaianPct] = useState<number>(26);
  const [hurufOptions, setHurufOptions] = useState<string[]>([...DEFAULT_HURUF_OPTIONS_CLIENT]);
  const [levelOptions, setLevelOptions] = useState<string[]>([...DEFAULT_LEVEL_OPTIONS_CLIENT]);
  const [newHurufItem, setNewHurufItem] = useState('');
  const [newLevelItem, setNewLevelItem] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingRanges, setSavingRanges] = useState(false);
  const [savingCols, setSavingCols] = useState(false);
  const [savingOptions, setSavingOptions] = useState(false);
  const [testScore, setTestScore] = useState<string>('82');

  useEffect(() => {
    apiRequest<SchoolSetting>('/api/settings')
      .then((s) => {
        if (Array.isArray(s.capaian_ranges) && s.capaian_ranges.length > 0) {
          setRanges([...s.capaian_ranges].sort((a, b) => Number(b.min) - Number(a.min)));
        }
        if (typeof s.pdf_col_terbilang_pct === 'number') {
          setColTerbilangPct(s.pdf_col_terbilang_pct);
        }
        if (typeof s.pdf_col_capaian_pct === 'number') {
          setColCapaianPct(s.pdf_col_capaian_pct);
        }
        if (Array.isArray(s.huruf_options) && s.huruf_options.length > 0) {
          setHurufOptions(s.huruf_options);
        }
        if (Array.isArray(s.level_options) && s.level_options.length > 0) {
          setLevelOptions(s.level_options);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleSaveRanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ranges.length < 2) {
      onNotify('Minimal harus ada 2 predikat Capaian Kompetensi.', true);
      return;
    }
    for (const r of ranges) {
      if (!r.label.trim()) {
        onNotify('Semua nama predikat Capaian Kompetensi wajib diisi.', true);
        return;
      }
      if (Number.isNaN(Number(r.min)) || Number.isNaN(Number(r.max)) || r.min < 0 || r.max > 100 || r.min > r.max) {
        onNotify(`Rentang nilai untuk "${r.label}" harus 0–100 dengan Min <= Max.`, true);
        return;
      }
    }
    setSavingRanges(true);
    try {
      const updated = await apiRequest<SchoolSetting>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ capaian_ranges: ranges }),
      });
      if (Array.isArray(updated.capaian_ranges)) {
        setRanges([...updated.capaian_ranges].sort((a, b) => Number(b.min) - Number(a.min)));
      }
      onNotify('Pengaturan range predikat Capaian Kompetensi berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan range predikat.', true);
    } finally {
      setSavingRanges(false);
    }
  };

  const handleResetRanges = () => {
    setRanges(DEFAULT_CAPAIAN_RANGES_CLIENT.map((r) => ({ ...r })));
    setSelectedRangeIndices([]);
  };

  const handleDeleteSelectedRanges = () => {
    if (selectedRangeIndices.length === 0) return;
    const remaining = ranges.filter((_, i) => !selectedRangeIndices.includes(i));
    if (remaining.length < 2) {
      onNotify('Minimal harus tersisa 2 predikat Capaian Kompetensi.', true);
      return;
    }
    setRanges(remaining);
    setSelectedRangeIndices([]);
  };

  const colNoPct = 5;
  const colNilaiPct = 11;
  const safeTerbilang = Number.isFinite(colTerbilangPct) ? colTerbilangPct : 0;
  const safeCapaian = Number.isFinite(colCapaianPct) ? colCapaianPct : 0;
  const colMapelPct = 100 - colNoPct - colNilaiPct - safeTerbilang - safeCapaian;
  const isColWidthValid =
    safeTerbilang >= 10 &&
    safeTerbilang <= 50 &&
    safeCapaian >= 10 &&
    safeCapaian <= 50 &&
    colMapelPct >= 15;

  const handleSaveColumnWidths = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isColWidthValid) {
      onNotify(
        'Pastikan Terbilang dan Capaian masing-masing 10%–50%, serta total keduanya maksimal 69% agar kolom Mata Pelajaran minimal 15%.',
        true
      );
      return;
    }
    setSavingCols(true);
    try {
      const updated = await apiRequest<SchoolSetting>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          pdf_col_terbilang_pct: Math.round(safeTerbilang),
          pdf_col_capaian_pct: Math.round(safeCapaian),
        }),
      });
      if (typeof updated.pdf_col_terbilang_pct === 'number') setColTerbilangPct(updated.pdf_col_terbilang_pct);
      if (typeof updated.pdf_col_capaian_pct === 'number') setColCapaianPct(updated.pdf_col_capaian_pct);
      onNotify('Pengaturan persentase lebar kolom rapor STS berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan lebar kolom.', true);
    } finally {
      setSavingCols(false);
    }
  };

  const sanitizeOptionList = (items: string[]): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of items) {
      const cleaned = raw.trim().replace(/[,"]/g, '');
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(cleaned);
      }
    }
    return out;
  };

  const handleAddHurufOption = () => {
    const cleaned = newHurufItem.trim().replace(/[,"]/g, '');
    if (!cleaned) return;
    if (cleaned.length > 40) {
      onNotify('Opsi nilai huruf maksimal 40 karakter.', true);
      return;
    }
    if (hurufOptions.length >= 20) {
      onNotify('Daftar nilai huruf maksimal 20 opsi.', true);
      return;
    }
    if (hurufOptions.some((h) => h.toLowerCase() === cleaned.toLowerCase())) {
      onNotify(`Opsi "${cleaned}" sudah ada di daftar nilai huruf.`, true);
      return;
    }
    setHurufOptions((prev) => [...prev, cleaned]);
    setNewHurufItem('');
  };

  const handleAddLevelOption = () => {
    const cleaned = newLevelItem.trim().replace(/[,"]/g, '');
    if (!cleaned) return;
    if (cleaned.length > 40) {
      onNotify('Opsi nilai level maksimal 40 karakter.', true);
      return;
    }
    if (levelOptions.length >= 20) {
      onNotify('Daftar nilai level maksimal 20 opsi.', true);
      return;
    }
    if (levelOptions.some((l) => l.toLowerCase() === cleaned.toLowerCase())) {
      onNotify(`Opsi "${cleaned}" sudah ada di daftar nilai level.`, true);
      return;
    }
    setLevelOptions((prev) => [...prev, cleaned]);
    setNewLevelItem('');
  };

  const handleSaveGradeOptions = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanHuruf = sanitizeOptionList(hurufOptions);
    const cleanLevel = sanitizeOptionList(levelOptions);
    if (cleanHuruf.length < 1 || cleanHuruf.length > 20) {
      onNotify('Daftar nilai huruf minimal 1 opsi dan maksimal 20 opsi.', true);
      return;
    }
    if (cleanLevel.length < 1 || cleanLevel.length > 20) {
      onNotify('Daftar nilai level minimal 1 opsi dan maksimal 20 opsi.', true);
      return;
    }
    setSavingOptions(true);
    showLoading('Menyimpan daftar nilai huruf & level...');
    try {
      const updated = await apiRequest<SchoolSetting>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          huruf_options: cleanHuruf,
          level_options: cleanLevel,
        }),
      });
      if (Array.isArray(updated.huruf_options) && updated.huruf_options.length > 0) {
        setHurufOptions(updated.huruf_options);
      } else {
        setHurufOptions(cleanHuruf);
      }
      if (Array.isArray(updated.level_options) && updated.level_options.length > 0) {
        setLevelOptions(updated.level_options);
      } else {
        setLevelOptions(cleanLevel);
      }
      onNotify('Daftar nilai huruf dan level berhasil disimpan.');
    } catch (err) {
      reportError('Gagal Menyimpan', err instanceof Error ? err.message : 'Gagal menyimpan daftar nilai huruf & level.');
    } finally {
      hideLoading();
      setSavingOptions(false);
    }
  };

  const simulatedCapaian = capaianKurikulumMerdekaClient(testScore, '', 'angka', ranges);

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
        Memuat pengaturan predikat &amp; kolom...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KARTU 1: RANGE PREDIKAT CAPAIAN KOMPETENSI */}
      <form onSubmit={handleSaveRanges} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Pengaturan Range Predikat Capaian Kompetensi (STS)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tentukan rentang nilai dan label predikat Capaian Kompetensi yang otomatis tampil di Input Nilai STS maupun PDF Rapor STS.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleResetRanges}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Default
            </button>
            <button
              type="button"
              disabled={ranges.length >= 8}
              onClick={() => setRanges([...ranges, { label: 'Predikat Baru', min: 0, max: 50 }])}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Predikat
            </button>
            <button
              type="button"
              disabled={selectedRangeIndices.length === 0}
              onClick={handleDeleteSelectedRanges}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus Terpilih
            </button>
            <button
              type="submit"
              disabled={savingRanges}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              {savingRanges ? 'Menyimpan...' : 'Simpan Range Predikat'}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
                <th className="px-3 py-3 w-11 text-center">
                  <input
                    type="checkbox"
                    checked={ranges.length > 0 && selectedRangeIndices.length === ranges.length}
                    onChange={() =>
                      setSelectedRangeIndices(
                        selectedRangeIndices.length === ranges.length ? [] : ranges.map((_, idx) => idx)
                      )
                    }
                    aria-label="Pilih semua baris predikat"
                    className="rounded border-white/60 bg-white/90 text-[#0c4a36]"
                  />
                </th>
                <th className="px-4 py-3 w-14 text-center">No</th>
                <th className="px-4 py-3">Label Predikat Capaian Kompetensi</th>
                <th className="px-4 py-3 w-36 text-center">Nilai Minimum</th>
                <th className="px-4 py-3 w-36 text-center">Nilai Maksimum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {ranges.map((row, idx) => {
                const checked = selectedRangeIndices.includes(idx);
                return (
                  <tr key={idx} className={checked ? 'bg-emerald-100/80' : 'odd:bg-white even:bg-slate-50/80 hover:bg-emerald-50/75 transition-colors'}>
                    <td className="px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedRangeIndices((prev) =>
                            prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
                          )
                        }
                        aria-label={`Pilih predikat ${row.label}`}
                        className="rounded border-slate-300 text-[#0c4a36]"
                      />
                    </td>
                    <td className="px-4 py-2.5 text-center font-mono-tabular text-slate-500">{idx + 1}</td>
                    <td className="px-4 py-2">
                      <input
                        type="text"
                        value={row.label}
                        onChange={(e) => {
                          const val = e.target.value;
                          setRanges((prev) => prev.map((item, i) => (i === idx ? { ...item, label: val } : item)));
                        }}
                        required
                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </td>
                    <td className="px-4 py-2">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={row.min}
                        onChange={(e) => {
                          const val = Math.max(0, Math.min(100, Number(e.target.value || 0)));
                          setRanges((prev) => prev.map((item, i) => (i === idx ? { ...item, min: val } : item)));
                        }}
                        className="w-full px-3 py-1.5 text-sm text-center font-mono-tabular border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </td>
                    <td className="px-4 py-2">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={row.max}
                        onChange={(e) => {
                          const val = Math.max(0, Math.min(100, Number(e.target.value || 0)));
                          setRanges((prev) => prev.map((item, i) => (i === idx ? { ...item, max: val } : item)));
                        }}
                        className="w-full px-3 py-1.5 text-sm text-center font-mono-tabular border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            Urutan evaluasi otomatis dimulai dari nilai minimum tertinggi ke terendah saat disimpan.
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-600 font-medium">Uji Nilai:</span>
            <input
              type="number"
              min={0}
              max={100}
              value={testScore}
              onChange={(e) => setTestScore(e.target.value)}
              className="w-20 px-2.5 py-1 text-center font-mono-tabular border border-slate-300 rounded-md bg-white"
            />
            <span className="text-slate-500">→</span>
            <span className="font-semibold text-emerald-700">{simulatedCapaian}</span>
          </div>
        </div>
      </form>

      {/* KARTU 2: PENGATURAN LEBAR KOLOM TERBILANG & CAPAIAN KOMPETENSI (%) */}
      <form onSubmit={handleSaveColumnWidths} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Pengaturan Lebar Kolom Tabel Rapor STS (%)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Atur lebar kolom <strong>Terbilang</strong> dan <strong>Capaian Kompetensi</strong> dalam persentase. Lebar kolom <strong>Mata Pelajaran</strong> otomatis menyesuaikan sisa lebar tabel agar total tepat 100%.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setColTerbilangPct(31);
                setColCapaianPct(26);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Default (31% / 26%)
            </button>
            <button
              type="submit"
              disabled={savingCols || !isColWidthValid}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              {savingCols ? 'Menyimpan...' : 'Simpan Lebar Kolom'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <label className="block text-xs font-medium text-slate-500 mb-1">Kolom No (Tetap)</label>
            <div className="text-lg font-bold font-mono-tabular text-slate-700">{colNoPct}%</div>
          </div>

          <div className={`p-3.5 rounded-lg border ${colMapelPct >= 15 ? 'bg-emerald-50/60 border-emerald-200' : 'bg-rose-50 border-rose-200'}`}>
            <label className="block text-xs font-medium text-slate-600 mb-1">Kolom Mata Pelajaran (Otomatis)</label>
            <div className={`text-lg font-bold font-mono-tabular ${colMapelPct >= 15 ? 'text-emerald-800' : 'text-rose-700'}`}>
              {colMapelPct}%
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Minimal 15%</div>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <label className="block text-xs font-medium text-slate-500 mb-1">Kolom Nilai Akhir (Tetap)</label>
            <div className="text-lg font-bold font-mono-tabular text-slate-700">{colNilaiPct}%</div>
          </div>

          <div className="p-3.5 rounded-lg bg-indigo-50/60 border border-indigo-200">
            <label className="block text-xs font-semibold text-indigo-900 mb-1">Lebar Terbilang (%)</label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={10}
                max={50}
                value={colTerbilangPct}
                onChange={(e) => setColTerbilangPct(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-sm font-bold font-mono-tabular bg-white border border-indigo-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <span className="text-sm font-semibold text-indigo-800">%</span>
            </div>
            <div className="text-[11px] text-indigo-700 mt-1">Rentang 10% – 50%</div>
          </div>

          <div className="p-3.5 rounded-lg bg-teal-50/60 border border-teal-200">
            <label className="block text-xs font-semibold text-teal-900 mb-1">Lebar Capaian Kompetensi (%)</label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={10}
                max={50}
                value={colCapaianPct}
                onChange={(e) => setColCapaianPct(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-sm font-bold font-mono-tabular bg-white border border-teal-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
              <span className="text-sm font-semibold text-teal-800">%</span>
            </div>
            <div className="text-[11px] text-teal-700 mt-1">Rentang 10% – 50%</div>
          </div>
        </div>

        {!isColWidthValid && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
            Lebar Terbilang dan Capaian Kompetensi harus berada antara 10%–50% dan total keduanya maksimal 69% agar kolom Mata Pelajaran tetap minimal 15%.
          </div>
        )}

        <div>
          <div className="text-xs font-semibold text-slate-700 mb-2">Pratinjau Proporsi Kolom Rapor STS (Total 100%)</div>
          <div className="w-full border border-slate-300 rounded-lg overflow-hidden flex text-[11px] font-semibold text-center">
            <div style={{ width: `${colNoPct}%` }} className="py-2 bg-slate-100 text-slate-700 border-r border-slate-300 truncate px-1">
              No ({colNoPct}%)
            </div>
            <div
              style={{ width: `${Math.max(5, colMapelPct)}%` }}
              className="py-2 bg-emerald-100 text-emerald-900 border-r border-slate-300 truncate px-2"
            >
              Mata Pelajaran ({colMapelPct}%)
            </div>
            <div style={{ width: `${colNilaiPct}%` }} className="py-2 bg-slate-100 text-slate-700 border-r border-slate-300 truncate px-1">
              Nilai ({colNilaiPct}%)
            </div>
            <div
              style={{ width: `${Math.max(5, safeTerbilang)}%` }}
              className="py-2 bg-indigo-100 text-indigo-900 border-r border-slate-300 truncate px-2"
            >
              Terbilang ({safeTerbilang}%)
            </div>
            <div
              style={{ width: `${Math.max(5, safeCapaian)}%` }}
              className="py-2 bg-teal-100 text-teal-900 truncate px-2"
            >
              Capaian ({safeCapaian}%)
            </div>
          </div>
        </div>
      </form>

      {/* KARTU 3: DAFTAR NILAI HURUF & NILAI LEVEL */}
      <form onSubmit={handleSaveGradeOptions} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Daftar Nilai Huruf &amp; Nilai Level</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Opsi dropdown ini otomatis dipakai pada halaman <strong>Input Nilai</strong> serta validasi dropdown pada <strong>Template Excel</strong>. Karakter koma dan tanda kutip ganda otomatis dibersihkan.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setHurufOptions([...DEFAULT_HURUF_OPTIONS_CLIENT]);
                setLevelOptions([...DEFAULT_LEVEL_OPTIONS_CLIENT]);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Default
            </button>
            <button
              type="submit"
              disabled={savingOptions}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              {savingOptions ? 'Menyimpan...' : 'Simpan Daftar Nilai'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Kolom Daftar Nilai Huruf */}
          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-800">Daftar Nilai Huruf</h3>
                <p className="text-[11px] text-slate-500">Digunakan untuk mapel/sub-mapel berformat Huruf (mis. A, B, C, D, E).</p>
              </div>
              <span className="text-xs font-mono-tabular font-semibold text-slate-500">{hurufOptions.length}/20</span>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1 table-scroll">
              {hurufOptions.map((item, idx) => (
                <div key={`huruf-${idx}`} className="flex items-center gap-2">
                  <span className="w-6 text-center text-xs font-mono-tabular text-slate-400">{idx + 1}</span>
                  <input
                    type="text"
                    maxLength={40}
                    value={item}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHurufOptions((prev) => prev.map((entry, i) => (i === idx ? val : entry)));
                    }}
                    className="flex-1 px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <button
                    type="button"
                    disabled={hurufOptions.length <= 1}
                    onClick={() => setHurufOptions((prev) => prev.filter((_, i) => i !== idx))}
                    title="Hapus opsi"
                    className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
              <input
                type="text"
                maxLength={40}
                value={newHurufItem}
                onChange={(e) => setNewHurufItem(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddHurufOption();
                  }
                }}
                placeholder="Tambah opsi nilai huruf (mis. A+, B-)"
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="button"
                onClick={handleAddHurufOption}
                disabled={!newHurufItem.trim() || hurufOptions.length >= 20}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah
              </button>
            </div>
          </div>

          {/* Kolom Daftar Nilai Level */}
          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-800">Daftar Nilai Level</h3>
                <p className="text-[11px] text-slate-500">Digunakan untuk mapel/sub-mapel berformat Level (mis. IQRO 1–6, Al-Qur&apos;an).</p>
              </div>
              <span className="text-xs font-mono-tabular font-semibold text-slate-500">{levelOptions.length}/20</span>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1 table-scroll">
              {levelOptions.map((item, idx) => (
                <div key={`level-${idx}`} className="flex items-center gap-2">
                  <span className="w-6 text-center text-xs font-mono-tabular text-slate-400">{idx + 1}</span>
                  <input
                    type="text"
                    maxLength={40}
                    value={item}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLevelOptions((prev) => prev.map((entry, i) => (i === idx ? val : entry)));
                    }}
                    className="flex-1 px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <button
                    type="button"
                    disabled={levelOptions.length <= 1}
                    onClick={() => setLevelOptions((prev) => prev.filter((_, i) => i !== idx))}
                    title="Hapus opsi"
                    className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
              <input
                type="text"
                maxLength={40}
                value={newLevelItem}
                onChange={(e) => setNewLevelItem(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddLevelOption();
                  }
                }}
                placeholder="Tambah opsi level (mis. Jilid 1, Tahfiz)"
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="button"
                onClick={handleAddLevelOption}
                disabled={!newLevelItem.trim() || levelOptions.length >= 20}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};

