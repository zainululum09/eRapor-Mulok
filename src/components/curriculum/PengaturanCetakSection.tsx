import React, { useEffect, useState } from 'react';
import { Columns3, FileText, Layers, Maximize2, PenTool, Printer, RotateCcw, Save } from 'lucide-react';
import { apiRequest } from '../../api';
import { SchoolSetting } from '../../types';
import { hideLoading, reportError, showLoading } from '../../utils/notify';

type PaperSizeOption = 'A4' | 'F4' | 'Letter' | 'Legal';
type KepsekPositionOption = 'dibawah' | 'sejajar';

const PAPER_OPTIONS: Array<{ value: PaperSizeOption; title: string; dims: string; desc: string }> = [
  { value: 'A4', title: 'A4 (Default)', dims: '210 × 297 mm', desc: 'Standar rapor & cetak umum' },
  { value: 'F4', title: 'F4 / Folio', dims: '215 × 330 mm', desc: 'Standar kertas folio Indonesia' },
  { value: 'Letter', title: 'Letter (US)', dims: '215,9 × 279,4 mm', desc: 'Standar kuarto / letter' },
  { value: 'Legal', title: 'Legal (US)', dims: '215,9 × 355,6 mm', desc: 'Kertas panjang untuk tabel padat' },
];

export const PengaturanCetakSection: React.FC<{
  onNotify: (msg: string, isError?: boolean) => void;
}> = ({ onNotify }) => {
  const [paperSize, setPaperSize] = useState<PaperSizeOption>('A4');
  const [margins, setMargins] = useState({ top: 8, right: 8, bottom: 8, left: 8 });
  const [showSubmapelSts, setShowSubmapelSts] = useState(true);
  const [showSubmapelMulok, setShowSubmapelMulok] = useState(true);
  const [colTerbilangPct, setColTerbilangPct] = useState<number>(31);
  const [colCapaianPct, setColCapaianPct] = useState<number>(26);
  const [kepsekPos, setKepsekPos] = useState<KepsekPositionOption>('dibawah');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiRequest<SchoolSetting>('/api/settings')
      .then((s) => {
        if (cancelled) return;
        const p = s.pdf_paper_size;
        setPaperSize(p === 'F4' || p === 'Letter' || p === 'Legal' ? p : 'A4');
        setMargins({
          top: s.pdf_margin_top ?? 8,
          right: s.pdf_margin_right ?? 8,
          bottom: s.pdf_margin_bottom ?? 8,
          left: s.pdf_margin_left ?? 8,
        });
        const legacyShow = s.pdf_show_submapel !== false;
        setShowSubmapelSts(
          typeof s.pdf_show_submapel_sts === 'boolean' ? s.pdf_show_submapel_sts : legacyShow
        );
        setShowSubmapelMulok(
          typeof s.pdf_show_submapel_mulok === 'boolean' ? s.pdf_show_submapel_mulok : legacyShow
        );
        if (typeof s.pdf_col_terbilang_pct === 'number') {
          setColTerbilangPct(s.pdf_col_terbilang_pct);
        }
        if (typeof s.pdf_col_capaian_pct === 'number') {
          setColCapaianPct(s.pdf_col_capaian_pct);
        }
        setKepsekPos(s.pdf_kepsek_ttd_position === 'sejajar' ? 'sejajar' : 'dibawah');
      })
      .catch((err) => {
        if (!cancelled) {
          onNotify(err instanceof Error ? err.message : 'Gagal memuat pengaturan cetak.', true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [onNotify]);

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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isColWidthValid) {
      onNotify(
        'Pastikan lebar kolom Terbilang dan Capaian masing-masing 10%–50%, serta total keduanya maksimal 69% agar kolom Mata Pelajaran minimal 15%.',
        true
      );
      return;
    }
    setSaving(true);
    showLoading('Menyimpan pengaturan cetak seragam...');
    try {
      const updated = await apiRequest<SchoolSetting>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          pdf_paper_size: paperSize,
          pdf_margin_top: margins.top,
          pdf_margin_right: margins.right,
          pdf_margin_bottom: margins.bottom,
          pdf_margin_left: margins.left,
          pdf_show_submapel_sts: showSubmapelSts,
          pdf_show_submapel_mulok: showSubmapelMulok,
          pdf_col_terbilang_pct: Math.round(safeTerbilang),
          pdf_col_capaian_pct: Math.round(safeCapaian),
          pdf_kepsek_ttd_position: kepsekPos,
        }),
      });
      if (typeof updated.pdf_col_terbilang_pct === 'number') setColTerbilangPct(updated.pdf_col_terbilang_pct);
      if (typeof updated.pdf_col_capaian_pct === 'number') setColCapaianPct(updated.pdf_col_capaian_pct);
      onNotify(
        `Pengaturan cetak disimpan (${paperSize}, Margin ${margins.top}/${margins.right}/${margins.bottom}/${margins.left} mm, Kolom ${Math.round(safeTerbilang)}%/${Math.round(safeCapaian)}%, Submapel STS: ${
          showSubmapelSts ? 'Tampil' : 'Tersembunyi'
        }, Submapel Mulok: ${showSubmapelMulok ? 'Tampil' : 'Tersembunyi'}, TTD Kepsek: ${
          kepsekPos === 'sejajar' ? 'Sejajar Wali Kelas' : 'Di Bawah'
        }).`
      );
    } catch (err) {
      reportError('Gagal Menyimpan', err instanceof Error ? err.message : 'Gagal menyimpan pengaturan cetak.');
    } finally {
      hideLoading();
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 flex flex-col items-center justify-center gap-3 text-slate-600">
        <div className="w-8 h-8 rounded-full border-4 border-emerald-100 border-t-[#0c4a36] animate-spin" />
        <div className="text-sm font-medium">Memuat pengaturan cetak...</div>
      </div>
    );
  }

  const activePaper = PAPER_OPTIONS.find((p) => p.value === paperSize) || PAPER_OPTIONS[0];

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-emerald-200/80 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
            <Printer className="w-5 h-5 text-[#0c4a36]" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Pengaturan Cetak Rapor Seragam</h2>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              Seluruh pengaturan di halaman ini dikelola terpusat oleh Kurikulum/Admin dan otomatis berlaku seragam untuk semua wali kelas saat pratinjau maupun cetak rapor STS &amp; Mulok.
            </p>
          </div>
        </div>
        <button
          type="submit"
          disabled={saving || !isColWidthValid}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-sm font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Menyimpan...' : 'Simpan Pengaturan Cetak'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Ukuran Kertas */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#0c4a36]" />
            <h3 className="text-sm font-bold text-slate-900">Ukuran Kertas Cetak</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {PAPER_OPTIONS.map((opt) => {
              const selected = paperSize === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPaperSize(opt.value)}
                  className={`text-left p-3.5 rounded-lg border-2 transition-colors ${
                    selected
                      ? 'border-[#0c4a36] bg-emerald-50/70'
                      : 'border-slate-200 bg-white hover:border-emerald-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-sm font-bold ${selected ? 'text-[#0c4a36]' : 'text-slate-900'}`}>
                      {opt.title}
                    </span>
                    <span
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                        selected ? 'border-[#0c4a36]' : 'border-slate-300'
                      }`}
                    >
                      {selected && <span className="w-2 h-2 rounded-full bg-[#0c4a36]" />}
                    </span>
                  </div>
                  <div className="text-xs font-mono-tabular font-semibold text-emerald-700 mt-1">{opt.dims}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</div>
                </button>
              );
            })}
          </div>
          <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            Ukuran aktif saat ini: <strong className="text-slate-800">{activePaper.title} ({activePaper.dims})</strong>. Pratinjau rapor akan mengikuti proporsi kertas ini.
          </div>
        </div>

        {/* Margin Halaman */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Maximize2 className="w-4 h-4 text-[#0c4a36]" />
            <h3 className="text-sm font-bold text-slate-900">Margin Halaman (milimeter)</h3>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {(
              [
                { key: 'top', label: 'Margin Atas (mm)' },
                { key: 'bottom', label: 'Margin Bawah (mm)' },
                { key: 'left', label: 'Margin Kiri (mm)' },
                { key: 'right', label: 'Margin Kanan (mm)' },
              ] as const
            ).map((m) => (
              <div key={m.key}>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">{m.label}</label>
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={margins[m.key]}
                  onChange={(e) => {
                    const val = Math.max(0, Math.min(40, Number(e.target.value || 0)));
                    setMargins((prev) => ({ ...prev, [m.key]: val }));
                  }}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            ))}
          </div>
          <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 leading-relaxed">
            Rentang yang disarankan: <strong className="text-slate-700">6–12 mm</strong> agar tabel rapor, kop surat, dan blok tanda tangan tetap proporsional dalam satu halaman.
          </div>
        </div>
      </div>

      {/* Toggle Submapel STS & Mulok */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-[#0c4a36]" />
          <h3 className="text-sm font-bold text-slate-900">Tampilan Submapel pada Rapor</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Toggle STS */}
          <div className="flex items-start sm:items-center gap-4 p-4 rounded-lg border border-emerald-200/90 bg-emerald-50/50">
            <button
              type="button"
              id="toggle-show-submapel-sts"
              role="switch"
              aria-checked={showSubmapelSts}
              onClick={() => setShowSubmapelSts((prev) => !prev)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer mt-0.5 sm:mt-0 ${
                showSubmapelSts ? 'bg-[#0c4a36]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  showSubmapelSts ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
            <label htmlFor="toggle-show-submapel-sts" className="text-sm leading-snug cursor-pointer">
              <div className="font-semibold text-slate-900">Submapel pada Rapor STS</div>
              <div className="text-xs text-slate-600 mt-0.5">
                {showSubmapelSts
                  ? 'Aktif: submapel ditampilkan di bawah nama mapel utama pada rapor STS.'
                  : 'Nonaktif: hanya mapel utama dan nilai akhirnya yang dicetak pada rapor STS.'}
              </div>
            </label>
          </div>

          {/* Toggle Mulok */}
          <div className="flex items-start sm:items-center gap-4 p-4 rounded-lg border border-emerald-200/90 bg-emerald-50/50">
            <button
              type="button"
              id="toggle-show-submapel-mulok"
              role="switch"
              aria-checked={showSubmapelMulok}
              onClick={() => setShowSubmapelMulok((prev) => !prev)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer mt-0.5 sm:mt-0 ${
                showSubmapelMulok ? 'bg-[#0c4a36]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  showSubmapelMulok ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
            <label htmlFor="toggle-show-submapel-mulok" className="text-sm leading-snug cursor-pointer">
              <div className="font-semibold text-slate-900">Submapel pada Rapor Mulok</div>
              <div className="text-xs text-slate-600 mt-0.5">
                {showSubmapelMulok
                  ? 'Aktif: submapel ditampilkan di bawah nama mapel utama pada rapor Mulok.'
                  : 'Nonaktif: hanya mapel utama dan nilai akhirnya yang dicetak pada rapor Mulok.'}
              </div>
            </label>
          </div>
        </div>
      </div>

      {/* Pengaturan Lebar Kolom Tabel Rapor STS (%) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Columns3 className="w-4 h-4 text-[#0c4a36]" />
              <h3 className="text-sm font-bold text-slate-900">Lebar Kolom Tabel Rapor STS (%)</h3>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Atur lebar kolom <strong>Terbilang</strong> dan <strong>Capaian Kompetensi</strong> dalam persentase. Lebar kolom <strong>Mata Pelajaran</strong> otomatis menyesuaikan sisa lebar tabel agar total tepat 100%.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setColTerbilangPct(31);
              setColCapaianPct(26);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Default (31% / 26%)
          </button>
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
      </div>

      {/* Posisi TTD Kepala Sekolah */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <PenTool className="w-4 h-4 text-[#0c4a36]" />
          <h3 className="text-sm font-bold text-slate-900">Posisi Nama &amp; Tanda Tangan Kepala Sekolah</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Opsi 1: Di Bawah */}
          <button
            type="button"
            onClick={() => setKepsekPos('dibawah')}
            className={`text-left p-4 rounded-xl border-2 transition-colors space-y-3 ${
              kepsekPos === 'dibawah'
                ? 'border-[#0c4a36] bg-emerald-50/60'
                : 'border-slate-200 bg-white hover:border-emerald-300 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className={`text-sm font-bold ${kepsekPos === 'dibawah' ? 'text-[#0c4a36]' : 'text-slate-900'}`}>
                  Di Bawah (Tengah)
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Orang Tua &amp; Wali Kelas di baris atas, Kepala Sekolah di tengah bawah.
                </div>
              </div>
              <span
                className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                  kepsekPos === 'dibawah' ? 'border-[#0c4a36]' : 'border-slate-300'
                }`}
              >
                {kepsekPos === 'dibawah' && <span className="w-2 h-2 rounded-full bg-[#0c4a36]" />}
              </span>
            </div>

            {/* Mini Layout Preview */}
            <div className="bg-white border border-slate-200 rounded-lg p-3 text-[10px] text-slate-600 space-y-2.5">
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="border border-dashed border-slate-300 rounded px-2 py-1.5">
                  <div className="text-slate-400">Orang Tua / Wali</div>
                  <div className="h-3" />
                  <div className="font-semibold text-slate-700 border-t border-slate-300 pt-0.5">...........</div>
                </div>
                <div className="border border-dashed border-slate-300 rounded px-2 py-1.5">
                  <div className="text-slate-400">Wali Kelas</div>
                  <div className="h-3" />
                  <div className="font-semibold text-slate-700 border-t border-slate-300 pt-0.5">Nama Wali</div>
                </div>
              </div>
              <div className="flex justify-center">
                <div className="w-1/2 border border-dashed border-emerald-400 bg-emerald-50/60 rounded px-2 py-1.5 text-center">
                  <div className="text-[#0c4a36] font-medium">Mengetahui, Kepala Sekolah</div>
                  <div className="h-3" />
                  <div className="font-bold text-[#0c4a36] border-t border-emerald-400 pt-0.5">Nama Kepsek</div>
                </div>
              </div>
            </div>
          </button>

          {/* Opsi 2: Sejajar */}
          <button
            type="button"
            onClick={() => setKepsekPos('sejajar')}
            className={`text-left p-4 rounded-xl border-2 transition-colors space-y-3 ${
              kepsekPos === 'sejajar'
                ? 'border-[#0c4a36] bg-emerald-50/60'
                : 'border-slate-200 bg-white hover:border-emerald-300 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className={`text-sm font-bold ${kepsekPos === 'sejajar' ? 'text-[#0c4a36]' : 'text-slate-900'}`}>
                  Sejajar dengan Wali Kelas (3 Kolom)
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Orang Tua, Kepala Sekolah, dan Wali Kelas berada dalam satu baris sejajar.
                </div>
              </div>
              <span
                className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                  kepsekPos === 'sejajar' ? 'border-[#0c4a36]' : 'border-slate-300'
                }`}
              >
                {kepsekPos === 'sejajar' && <span className="w-2 h-2 rounded-full bg-[#0c4a36]" />}
              </span>
            </div>

            {/* Mini Layout Preview */}
            <div className="bg-white border border-slate-200 rounded-lg p-3 text-[10px] text-slate-600 flex items-center min-h-[108px]">
              <div className="grid grid-cols-3 gap-1.5 w-full text-center">
                <div className="border border-dashed border-slate-300 rounded px-1.5 py-2">
                  <div className="text-slate-400">Orang Tua</div>
                  <div className="h-4" />
                  <div className="font-semibold text-slate-700 border-t border-slate-300 pt-0.5">...........</div>
                </div>
                <div className="border border-dashed border-emerald-400 bg-emerald-50/60 rounded px-1.5 py-2">
                  <div className="text-[#0c4a36] font-medium">Kepala Sekolah</div>
                  <div className="h-4" />
                  <div className="font-bold text-[#0c4a36] border-t border-emerald-400 pt-0.5">Nama Kepsek</div>
                </div>
                <div className="border border-dashed border-slate-300 rounded px-1.5 py-2">
                  <div className="text-slate-400">Wali Kelas</div>
                  <div className="h-4" />
                  <div className="font-semibold text-slate-700 border-t border-slate-300 pt-0.5">Nama Wali</div>
                </div>
              </div>
            </div>
          </button>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving || !isColWidthValid}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-sm font-semibold rounded-lg whitespace-nowrap transition-colors"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Menyimpan...' : 'Simpan Pengaturan Cetak'}
        </button>
      </div>
    </form>
  );
};
