import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, Edit3, Plus, Save, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { apiRequest, downloadWithAuth, uploadWithAuth } from '../../api';
import {
  ClassRecord,
  EkskulGradeDescRecord,
  EkskulMaster,
  ExtracurricularRecord,
  PeriodRecord,
  SchoolSetting,
  StudentRecord,
  UserRecord,
} from '../../types';
import { ekskulPredicateLabelClient, formatNamaGelar } from '../../utils/terbilang';
import { TablePagination } from '../TablePagination';

/* 4. DESKRIPSI NILAI EKSKUL + 1 BUTTON SARAN GEMINI 3.5 MASSAL (TERIMA / TOLAK PER PREDIKAT) */
const GRADE_LEVELS: Array<{ nilai: 'A' | 'B' | 'C' | 'D'; label: string }> = [
  { nilai: 'A', label: 'A · Sangat Baik' },
  { nilai: 'B', label: 'B · Baik' },
  { nilai: 'C', label: 'C · Cukup' },
  { nilai: 'D', label: 'D · Perlu Bimbingan' },
];

export const EkskulDeskripsiSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [ekskulList, setEkskulList] = useState<EkskulMaster[]>([]);
  const [selectedEkskulId, setSelectedEkskulId] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({ A: '', B: '', C: '', D: '' });
  const [suggestions, setSuggestions] = useState<Record<string, string>>({});
  const [loadingBulkAi, setLoadingBulkAi] = useState(false);
  const [savingNilai, setSavingNilai] = useState<Record<string, boolean>>({});
  const [konteks, setKonteks] = useState('');

  useEffect(() => {
    apiRequest<EkskulMaster[]>('/api/ekskul-list').then((list) => {
      setEkskulList(list);
      if (list.length > 0) setSelectedEkskulId(list[0]._id);
    });
  }, []);

  useEffect(() => {
    if (!selectedEkskulId) return;
    setSuggestions({});
    apiRequest<EkskulGradeDescRecord[]>(
      `/api/ekskul/descriptions?ekskul_id=${encodeURIComponent(selectedEkskulId)}`
    ).then((rows) => {
      const next: Record<string, string> = { A: '', B: '', C: '', D: '' };
      for (const r of rows) {
        next[r.nilai] = r.deskripsi || '';
      }
      setDrafts(next);
    });
  }, [selectedEkskulId]);

  const selectedEkskul = useMemo(
    () => ekskulList.find((e) => e._id === selectedEkskulId) || null,
    [ekskulList, selectedEkskulId]
  );

  const handleGenerateBulkAi = async () => {
    if (!selectedEkskul) return;
    setLoadingBulkAi(true);
    try {
      const res = await apiRequest<{ suggestions: Record<'A' | 'B' | 'C' | 'D', string> }>(
        '/api/ekskul/ai-suggest-bulk',
        {
          method: 'POST',
          body: JSON.stringify({
            nama_ekskul: selectedEkskul.nama_ekskul,
            konteks: konteks || selectedEkskul.deskripsi_umum || '',
          }),
        }
      );
      setSuggestions(res.suggestions || {});
      onNotify(
        `Saran Gemini 3.5 untuk seluruh predikat (A–D) pada ${selectedEkskul.nama_ekskul} berhasil disusun. Pilih Terima atau Tolak di tiap kartu.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal meminta saran massal Gemini 3.5.', true);
    } finally {
      setLoadingBulkAi(false);
    }
  };

  const handleAcceptSuggestion = (nilai: string) => {
    const sug = suggestions[nilai];
    if (!sug) return;
    setDrafts((prev) => ({ ...prev, [nilai]: sug.slice(0, 120) }));
    setSuggestions((prev) => {
      const next = { ...prev };
      delete next[nilai];
      return next;
    });
    onNotify(`Saran untuk predikat ${nilai} diterapkan ke editor (maks. 120 karakter). Anda masih dapat mengeditnya sebelum disimpan.`);
  };

  const handleRejectSuggestion = (nilai: string) => {
    setSuggestions((prev) => {
      const next = { ...prev };
      delete next[nilai];
      return next;
    });
  };

  const handleSave = async (nilai: 'A' | 'B' | 'C' | 'D') => {
    if (!selectedEkskulId) return;
    setSavingNilai((prev) => ({ ...prev, [nilai]: true }));
    try {
      await apiRequest('/api/ekskul/descriptions', {
        method: 'PUT',
        body: JSON.stringify({
          ekskul_id: selectedEkskulId,
          nilai,
          deskripsi: (drafts[nilai] || '').slice(0, 120),
        }),
      });
      onNotify(`Deskripsi nilai ${nilai} untuk ${selectedEkskul?.nama_ekskul} berhasil disimpan.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan deskripsi.', true);
    } finally {
      setSavingNilai((prev) => ({ ...prev, [nilai]: false }));
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Template Deskripsi Nilai per Ekstrakurikuler</h2>
            <p className="text-xs text-slate-500 mt-1">
              Atur deskripsi otomatis untuk predikat A, B, C, dan D (<strong>maksimal 120 karakter</strong> per deskripsi). Gunakan tombol saran massal untuk menyusun keempat predikat sekaligus lalu pilih Terima atau Tolak di masing-masing kartu.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingBulkAi || !selectedEkskul}
            onClick={handleGenerateBulkAi}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {loadingBulkAi ? 'Menyusun Saran A–D...' : 'Saran Gemini 3.5 (Semua Predikat A–D)'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Pilih Ekstrakurikuler</label>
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
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Konteks Tambahan untuk Saran Gemini 3.5 (Opsional)
            </label>
            <input
              type="text"
              value={konteks}
              onChange={(e) => setKonteks(e.target.value)}
              placeholder="Contoh: Fokus baris-berbaris, tali-temali, dan kedisiplinan"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {GRADE_LEVELS.map(({ nilai, label }) => {
          const suggestion = suggestions[nilai];
          const isSaving = Boolean(savingNilai[nilai]);
          const draftText = drafts[nilai] || '';

          return (
            <div key={nilai} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">{label}</h3>
              </div>

              {suggestion && (
                <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-lg space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-amber-900">
                    <span>Saran Gemini 3.5 (Tinjau sebelum digunakan)</span>
                    <span className="font-mono-tabular">{suggestion.length}/120</span>
                  </div>
                  <p className="text-xs text-slate-800 leading-relaxed">{suggestion}</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAcceptSuggestion(nilai)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0c4a36] hover:bg-[#065f46] text-white text-xs font-semibold rounded-md"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Terima Saran
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRejectSuggestion(nilai)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-md"
                    >
                      <X className="w-3.5 h-3.5" />
                      Tolak
                    </button>
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-600">
                    Deskripsi Rapor (Maks. 120 Karakter)
                  </label>
                  <span
                    className={`text-[11px] font-mono-tabular ${
                      draftText.length >= 120 ? 'text-amber-700 font-semibold' : 'text-slate-500'
                    }`}
                  >
                    {draftText.length}/120 karakter
                  </span>
                </div>
                <textarea
                  rows={3}
                  maxLength={120}
                  value={draftText}
                  onChange={(e) => setDrafts((prev) => ({ ...prev, [nilai]: e.target.value.slice(0, 120) }))}
                  placeholder={`Tuliskan deskripsi capaian predikat ${nilai} (maks. 120 karakter)...`}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleSave(nilai)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-xs font-semibold rounded-lg"
                >
                  <Save className="w-3.5 h-3.5" />
                  {isSaving ? 'Menyimpan...' : `Simpan Deskripsi ${nilai}`}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

