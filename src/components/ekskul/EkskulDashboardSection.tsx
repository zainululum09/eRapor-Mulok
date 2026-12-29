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

/* 1. DASHBOARD KOORDINATOR EKSKUL + PENGATURAN PENILAI */
interface EkskulDashboardData {
  activePeriod: PeriodRecord | null;
  ekskulInputBy: 'walikelas' | 'pembina';
  totalStudents: number;
  perEkskul: Array<{
    _id: string;
    nama_ekskul: string;
    pembina: string;
    jumlahPeserta: number;
    jumlahDinilai: number;
    distribusi: { A: number; B: number; C: number; D: number };
    templateCount: number;
  }>;
}

export const EkskulDashboardSection: React.FC<{ onNotify: (m: string, e?: boolean) => void }> = ({ onNotify }) => {
  const [data, setData] = useState<EkskulDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingSetting, setSavingSetting] = useState(false);

  const loadData = () => {
    setLoading(true);
    apiRequest<EkskulDashboardData>('/api/ekskul/dashboard')
      .then(setData)
      .catch((err) => onNotify(err instanceof Error ? err.message : 'Gagal memuat dashboard ekskul.', true))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleChangeInputBy = async (mode: 'walikelas' | 'pembina') => {
    setSavingSetting(true);
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ ekskul_input_by: mode }),
      });
      setData((prev) => (prev ? { ...prev, ekskulInputBy: mode } : prev));
      onNotify(
        mode === 'pembina'
          ? 'Penilaian ekskul sekarang diinput oleh Pembina / Koordinator Ekskul.'
          : 'Penilaian ekskul sekarang diinput oleh Wali Kelas masing-masing.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah pengaturan penilai.', true);
    } finally {
      setSavingSetting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
        Memuat statistik ekstrakurikuler...
      </div>
    );
  }

  const totalEkskul = data?.perEkskul.length ?? 0;
  const totalPeserta = data?.perEkskul.reduce((acc, row) => acc + row.jumlahPeserta, 0) ?? 0;
  const totalDinilai = data?.perEkskul.reduce((acc, row) => acc + row.jumlahDinilai, 0) ?? 0;

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Ekskul Aktif</div>
          <div className="text-2xl font-bold text-slate-900 font-mono-tabular mt-2">{totalEkskul}</div>
          <div className="text-xs text-slate-500 mt-1">Program ekstrakurikuler sekolah</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Peserta Ekskul</div>
          <div className="text-2xl font-bold text-slate-900 font-mono-tabular mt-2">{totalPeserta}</div>
          <div className="text-xs text-slate-500 mt-1">
            Dari {data?.totalStudents ?? 0} murid aktif
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Penilaian Terkirim</div>
          <div className="text-2xl font-bold text-slate-900 font-mono-tabular mt-2">
            {totalDinilai} / {totalPeserta}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {data?.activePeriod
              ? `${data.activePeriod.tahun_ajaran} · ${data.activePeriod.semester}`
              : 'Belum ada periode aktif'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Penilai Ekskul Aktif</div>
          <div className="text-base font-bold text-emerald-700 mt-2">
            {data?.ekskulInputBy === 'pembina' ? 'Pembina / Koordinator Ekskul' : 'Wali Kelas'}
          </div>
          <div className="text-xs text-slate-500 mt-1">Dapat diubah di bawah ini</div>
        </div>
      </div>

      {/* Pengaturan Penilai Ekskul */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Pengaturan Kewenangan Input Nilai Ekskul</h2>
            <p className="text-xs text-slate-500 mt-1">
              Tentukan siapa yang menginput nilai &amp; deskripsi ekstrakurikuler murid sebelum dicetak ke rapor.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={savingSetting}
              onClick={() => handleChangeInputBy('walikelas')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                data?.ekskulInputBy === 'walikelas'
                  ? 'bg-[#0c4a36] border-[#0c4a36] text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              Diinput oleh Wali Kelas
            </button>
            <button
              type="button"
              disabled={savingSetting}
              onClick={() => handleChangeInputBy('pembina')}
              className={`px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                data?.ekskulInputBy === 'pembina'
                  ? 'bg-[#0c4a36] border-[#0c4a36] text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              Diinput oleh Pembina / Koordinator Ekskul
            </button>
          </div>
        </div>
      </div>

      {/* Statistik per Ekskul */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-base font-bold text-slate-900">Statistik Penilaian per Ekstrakurikuler</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Rekap jumlah peserta, status kelengkapan deskripsi, sebaran predikat nilai, dan kesiapan template deskripsi.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-[#0c4a36] to-[#065f46] text-white text-xs font-semibold text-left">
                <th className="px-4 py-3">Ekstrakurikuler</th>
                <th className="px-4 py-3">Pembina</th>
                <th className="px-4 py-3 text-center">Peserta</th>
                <th className="px-4 py-3 text-center">Sudah Dinilai</th>
                <th className="px-4 py-3 text-center">Sebaran Nilai (A / B / C / D)</th>
                <th className="px-4 py-3 text-center">Template Deskripsi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {data?.perEkskul.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Belum ada ekstrakurikuler terdaftar.
                  </td>
                </tr>
              ) : (
                data?.perEkskul.map((row) => {
                  const pct = row.jumlahPeserta > 0 ? Math.round((row.jumlahDinilai / row.jumlahPeserta) * 100) : 0;
                  return (
                    <tr key={row._id} className="odd:bg-white even:bg-slate-50/80 hover:bg-emerald-50/75 transition-colors">
                      <td className="px-4 py-3 font-semibold text-slate-900">{row.nama_ekskul}</td>
                      <td className="px-4 py-3 text-slate-700">{row.pembina || '-'}</td>
                      <td className="px-4 py-3 text-center font-mono-tabular text-slate-900">{row.jumlahPeserta}</td>
                      <td className="px-4 py-3 text-center font-mono-tabular">
                        <span className={pct === 100 && row.jumlahPeserta > 0 ? 'text-emerald-700 font-semibold' : 'text-slate-700'}>
                          {row.jumlahDinilai} ({pct}%)
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center font-mono-tabular text-xs text-slate-700">
                        {row.distribusi.A} / {row.distribusi.B} / {row.distribusi.C} / {row.distribusi.D}
                      </td>
                      <td className="px-4 py-3 text-center font-mono-tabular text-xs">
                        <span className={row.templateCount >= 4 ? 'text-emerald-700 font-semibold' : 'text-amber-700'}>
                          {row.templateCount} / 4 predikat
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

