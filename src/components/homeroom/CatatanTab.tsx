import React from 'react';
import { Check, Save, Sparkles, X } from 'lucide-react';
import { TablePagination } from '../TablePagination';
import type { HomeroomController } from './useHomeroomController';

const NOTE_STYLE_OPTIONS: Array<{
  value: 'formal' | 'hangat' | 'santai';
  label: string;
  desc: string;
}> = [
  {
    value: 'formal',
    label: 'Formal & Santun',
    desc: 'Bahasa baku & resmi, cocok untuk rapor akhir semester (ASAS).',
  },
  {
    value: 'hangat',
    label: 'Hangat & Memotivasi',
    desc: 'Semi-formal, akrab, plus kalimat mutiara penyemangat.',
  },
  {
    value: 'santai',
    label: 'Santai & Inspiratif',
    desc: 'Non-formal sopan, sentuhan candaan ringan positif & kalimat mutiara.',
  },
];

const STYLE_LABEL_MAP: Record<'formal' | 'hangat' | 'santai', string> = {
  formal: 'Formal & Santun',
  hangat: 'Hangat & Memotivasi',
  santai: 'Santai & Inspiratif',
};

export const CatatanTab: React.FC<{ c: HomeroomController }> = ({ c }) => {
  const {
    acceptNoteSuggestion,
    handleBulkSuggestNoteAi,
    loadingBulkAi,
    noteForm,
    noteStyle,
    noteSuggestionStyle,
    noteSuggestions,
    pageSize,
    pagedStudents,
    rejectNoteSuggestion,
    safePage,
    saveNotes,
    saving,
    setCurrentPage,
    setNoteForm,
    setNoteStyle,
    setPageSize,
    students,
  } = c;

  const activeStyleInfo =
    NOTE_STYLE_OPTIONS.find((opt) => opt.value === noteStyle) || NOTE_STYLE_OPTIONS[1];

  return (
    /* CATATAN WALI KELAS — PILIHAN GAYA BAHASA + 1 BUTTON GEMINI MASSAL + TERIMA/TOLAK DI TIAP MURID */
    <div className="bg-white border border-emerald-200/80 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Catatan Wali Kelas</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Membaca seluruh nilai mapel nasional, muatan lokal (mulok), kehadiran, dan keaktifan ekskul murid (maksimal 300 karakter).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <select
              aria-label="Gaya Bahasa Catatan"
              value={noteStyle}
              onChange={(e) => setNoteStyle(e.target.value as 'formal' | 'hangat' | 'santai')}
              className="px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              {NOTE_STYLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  Gaya: {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleBulkSuggestNoteAi}
              disabled={loadingBulkAi || students.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#d97706] hover:bg-amber-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {loadingBulkAi ? 'Menyusun Saran Semua Murid...' : 'Saran Gemini (Semua Murid)'}
            </button>
          </div>
        </div>

        <div className="text-xs text-slate-600 bg-emerald-50/50 border border-emerald-100 rounded-lg px-3 py-2">
          Gaya aktif: <strong className="text-[#0c4a36]">{activeStyleInfo.label}</strong> — {activeStyleInfo.desc}
        </div>
      </div>

      <div className="divide-y divide-slate-200">
        {pagedStudents.map((st, idx) => {
          const rowNum = (safePage - 1) * pageSize + idx + 1;
          const noteText = noteForm[st._id] || '';
          const sug = noteSuggestions[st._id];
          return (
            <div key={st._id} className="p-4 flex flex-col lg:flex-row lg:items-start gap-3 odd:bg-white even:bg-emerald-50/30">
              <div className="lg:w-60 shrink-0">
                <div className="text-sm font-medium text-slate-900">
                  {rowNum}. {st.nama}
                </div>
                <div className="text-xs text-slate-500 font-mono-tabular mt-0.5">NISN {st.nisn || '-'}</div>
              </div>

              <div className="flex-1 space-y-2">
                {sug && (
                  <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-amber-900">
                      <span>
                        Saran Gemini · {STYLE_LABEL_MAP[noteSuggestionStyle]} (Nilai Nasional, Mulok, Ekskul &amp; Kehadiran)
                      </span>
                      <span className="font-mono-tabular shrink-0">{sug.length}/300</span>
                    </div>
                    <p className="text-xs text-slate-800 leading-relaxed">{sug}</p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => acceptNoteSuggestion(st._id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0c4a36] hover:bg-[#065f46] text-white text-xs font-semibold rounded-md"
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
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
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
      <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-slate-600">
          Total <strong className="font-mono-tabular">{students.length}</strong> catatan murid pada rombel ini.
        </span>
        <button
          type="button"
          onClick={saveNotes}
          disabled={saving || students.length === 0}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Menyimpan...' : 'Simpan Catatan'}
        </button>
      </div>
    </div>
  );
};
