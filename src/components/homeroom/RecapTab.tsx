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
import { apiRequest, downloadAuthenticatedPdf, downloadWithAuth, postDownloadWithAuth, uploadWithAuth } from '../../api';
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
import type { HomeroomController } from './useHomeroomController';

export const RecapTab: React.FC<{ c: HomeroomController }> = ({ c }) => {
  const {
    computedLegerRows,
    currentPage,
    effectiveLegerMode,
    eraporData,
    exportingLeger,
    handleExportLegerExcel,
    handleExportLegerPdf,
    isAsasActive,
    isGabunganReady,
    legerColumns,
    legerMode,
    loadSavedEraporLeger,
    mode,
    mulokWeightPct,
    nasionalWeightPct,
    pageSize,
    pagedLegerRows,
    parsingErapor,
    safePage,
    setCurrentPage,
    setLegerMode,
    setMulokWeightPct,
    setPageSize,
    setSortBy,
    setSortDir,
    sortBy,
    sortDir,
    students,
    totalItems,
  } = c;

  return (
        /* REKAP & GENERATOR LEGER NILAI KELAS */
        <div className="space-y-5">
          {/* Control Panel Leger Nilai */}
          <div className="bg-white border border-emerald-200/80 rounded-xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Generator Leger Nilai &amp; Rekapitulasi Kelas</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Atur urutan peringkat, persentase gabungan (saat ASAS), lalu ekspor Leger Nilai berformat Tahoma ke Excel atau PDF.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleExportLegerExcel}
                  disabled={
                    exportingLeger !== null ||
                    students.length === 0 ||
                    (effectiveLegerMode === 'gabungan' && !isGabunganReady)
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#059669] hover:bg-[#047857] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  {exportingLeger === 'excel' ? 'Membuat Excel...' : 'Download Leger Excel'}
                </button>
                <button
                  type="button"
                  onClick={handleExportLegerPdf}
                  disabled={
                    exportingLeger !== null ||
                    students.length === 0 ||
                    (effectiveLegerMode === 'gabungan' && !isGabunganReady)
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileText className="w-4 h-4" />
                  {exportingLeger === 'pdf' ? 'Membuat PDF...' : 'Download Leger PDF'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-3 border-t border-slate-100 items-end">
              {isAsasActive && (
                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Pilihan Jenis Leger (ASAS)</label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setLegerMode('mulok')}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        legerMode === 'mulok'
                          ? 'bg-[#0c4a36] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Leger Mulok Saja
                    </button>
                    <button
                      type="button"
                      onClick={() => setLegerMode('gabungan')}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        legerMode === 'gabungan'
                          ? 'bg-[#0c4a36] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Gabungan + eRapor
                    </button>
                  </div>
                </div>
              )}

              <div className={isAsasActive ? 'md:col-span-4' : 'md:col-span-6'}>
                <label className="block text-xs font-medium text-slate-600 mb-1">Urutkan Berdasarkan</label>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'nama' | 'jumlah')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="nama">Abjad Nama Murid</option>
                  <option value="jumlah">Jumlah Nilai / Skor Tertinggi</option>
                </select>
              </div>

              <div className={isAsasActive ? 'md:col-span-4' : 'md:col-span-6'}>
                <label className="block text-xs font-medium text-slate-600 mb-1">Arah Urutan</label>
                <button
                  type="button"
                  onClick={() => setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                  className="w-full inline-flex items-center justify-between px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white hover:bg-emerald-50/60 text-slate-800 font-medium"
                >
                  <span>{sortDir === 'asc' ? 'Ascending (Naik / A → Z)' : 'Descending (Turun / Besar → Kecil)'}</span>
                  <ArrowDownUp className="w-4 h-4 text-[#0c4a36]" />
                </button>
              </div>
            </div>

            {/* Pengambilan Otomatis Nilai eRapor Resmi Tersimpan & Pengaturan Persentase Gabungan saat ASAS */}
            {isAsasActive && legerMode === 'gabungan' && (
              <div className="mt-2 p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-[#0c4a36]">
                      Data Nilai eRapor Resmi (Otomatis dari Database)
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Nilai eRapor resmi diambil langsung dari data yang sudah tersimpan untuk kelas &amp; semester aktif — tidak perlu upload ulang Excel. Jika data belum ada atau diperbarui, unggah melalui menu <strong>Pengelolaan Kelas → Leger &amp; Rekap Semester</strong>.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => loadSavedEraporLeger(true)}
                      disabled={parsingErapor}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0c4a36] hover:bg-[#083828] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                    >
                      <RefreshCw className={`w-4 h-4 ${parsingErapor ? 'animate-spin' : ''}`} />
                      {parsingErapor ? 'Memuat Data...' : 'Muat Ulang Nilai eRapor'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end pt-2 border-t border-emerald-200/70">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Bobot Nilai Mulok (%)</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={mulokWeightPct}
                      onChange={(e) => setMulokWeightPct(Math.max(0, Math.min(100, Number(e.target.value || 0))))}
                      className="w-full px-3 py-2 text-sm font-mono-tabular font-semibold border border-emerald-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Bobot eRapor Resmi (%)</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={nasionalWeightPct}
                      onChange={(e) =>
                        setMulokWeightPct(100 - Math.max(0, Math.min(100, Number(e.target.value || 0))))
                      }
                      className="w-full px-3 py-2 text-sm font-mono-tabular font-semibold border border-emerald-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  <div className="text-xs">
                    {eraporData ? (
                      <div className="p-2.5 rounded-lg bg-white border border-emerald-200 text-emerald-900">
                        <div className="font-semibold truncate">{eraporData.fileName}</div>
                        <div className="text-slate-600 mt-0.5">
                          Sumber: <strong>{eraporData.sheetName}</strong>
                          {eraporData.detectedClass ? (
                            <> · Kelas: <strong>{eraporData.detectedClass}</strong></>
                          ) : null}{' '}
                          · {eraporData.matchedCount}/{eraporData.totalRows} murid · {eraporData.nationalSubjects.length} mapel
                        </div>
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-medium">
                        {parsingErapor
                          ? 'Mengambil nilai eRapor resmi tersimpan...'
                          : 'Belum ada nilai eRapor resmi tersimpan untuk kelas & semester aktif ini. Unggah dulu di menu Leger & Rekap Semester.'}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Tabel Pratinjau Leger (Font Tahoma, Header Berwarna Bold Center) */}
          <div className="bg-white border border-emerald-200/80 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {effectiveLegerMode === 'gabungan'
                    ? `Pratinjau Leger Gabungan (${mulokWeightPct}% Mulok + ${nasionalWeightPct}% eRapor Resmi)`
                    : isAsasActive
                    ? 'Pratinjau Leger Nilai Muatan Lokal (Mulok)'
                    : 'Pratinjau Leger Nilai STS'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tabel menggunakan font Tahoma lengkap dengan kolom Jumlah, Rata-rata, dan Rank.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto" style={{ fontFamily: 'Tahoma, Geneva, Verdana, sans-serif' }}>
              <table className="w-full text-xs border-collapse">
                <thead>
                  {isGabunganReady && eraporData ? (
                    <>
                      <tr>
                        <th
                          rowSpan={2}
                          className="px-3 py-2.5 text-center font-bold text-white bg-[#0c4a36] border border-emerald-900 w-10 sticky left-0 z-20"
                        >
                          No
                        </th>
                        <th
                          rowSpan={2}
                          className="px-3 py-2.5 text-center font-bold text-white bg-[#0c4a36] border border-emerald-900 min-w-[96px]"
                        >
                          NIS
                        </th>
                        <th
                          rowSpan={2}
                          className="px-3 py-2.5 text-center font-bold text-white bg-[#0c4a36] border border-emerald-900 min-w-[106px]"
                        >
                          NISN
                        </th>
                        <th
                          rowSpan={2}
                          className="px-3 py-2.5 text-center font-bold text-white bg-[#0c4a36] border border-emerald-900 min-w-[180px]"
                        >
                          Nama Murid
                        </th>
                        <th
                          colSpan={3}
                          className="px-3 py-2 text-center font-bold text-white bg-[#b45309] border border-amber-800"
                        >
                          Rekapitulasi Gabungan
                        </th>
                        <th
                          colSpan={eraporData.nationalSubjects.length + 1}
                          className="px-3 py-2 text-center font-bold text-white bg-[#1e3a8a] border border-blue-900"
                        >
                          Muatan Nasional eRapor Resmi (Bobot {nasionalWeightPct}%)
                        </th>
                        <th
                          colSpan={legerColumns.length + 1}
                          className="px-3 py-2 text-center font-bold text-white bg-[#065f46] border border-emerald-800"
                        >
                          Muatan Lokal (Bobot {mulokWeightPct}%)
                        </th>
                      </tr>
                      <tr>
                        <th className="px-2 py-2 text-center font-bold text-white bg-[#d97706] border border-amber-700 min-w-[68px]">
                          Jumlah
                        </th>
                        <th className="px-2 py-2 text-center font-bold text-white bg-[#d97706] border border-amber-700 min-w-[70px]">
                          Rata-rata
                        </th>
                        <th className="px-2 py-2 text-center font-bold text-white bg-[#b45309] border border-amber-800 min-w-[54px]">
                          Rank
                        </th>
                        {eraporData.nationalSubjects.map((subjLabel) => (
                          <th
                            key={subjLabel}
                            className="px-1.5 py-2 text-center font-bold text-white bg-[#1d4ed8] border border-blue-800 w-[44px] min-w-[44px] align-bottom"
                            title={subjLabel}
                          >
                            <div className="mx-auto flex items-end justify-center h-32">
                              <span className="whitespace-nowrap text-[11px] leading-tight [writing-mode:vertical-rl] rotate-180 max-h-32 overflow-hidden text-ellipsis">
                                {subjLabel}
                              </span>
                            </div>
                          </th>
                        ))}
                        <th className="px-2 py-2 text-center font-bold text-white bg-[#1e40af] border border-blue-900 min-w-[58px] align-bottom">
                          <div className="mx-auto flex items-end justify-center h-32">
                            <span className="whitespace-nowrap text-[11px] leading-tight [writing-mode:vertical-rl] rotate-180">
                              Rata Nas.
                            </span>
                          </div>
                        </th>
                        {legerColumns.map((col) => (
                          <th
                            key={col.key}
                            className="px-1.5 py-2 text-center font-bold text-white bg-[#047857] border border-emerald-800 w-[46px] min-w-[46px] align-bottom"
                            title={col.label}
                          >
                            <div className="mx-auto flex items-end justify-center h-32">
                              <div className="whitespace-nowrap text-[11px] leading-tight [writing-mode:vertical-rl] rotate-180 max-h-32 overflow-hidden text-ellipsis">
                                <span>{col.shortTitle}</span>
                                <span className="ml-1 text-[10px] font-normal text-amber-200">
                                  ({col.isSubMapel ? col.parentLabel : `KKM ${col.kkm}`})
                                </span>
                              </div>
                            </div>
                          </th>
                        ))}
                        <th className="px-2 py-2 text-center font-bold text-white bg-[#064e3b] border border-emerald-900 min-w-[58px] align-bottom">
                          <div className="mx-auto flex items-end justify-center h-32">
                            <span className="whitespace-nowrap text-[11px] leading-tight [writing-mode:vertical-rl] rotate-180">
                              Rata Mulok
                            </span>
                          </div>
                        </th>
                      </tr>
                    </>
                  ) : (
                    <tr>
                      <th className="px-3 py-2.5 text-center font-bold text-white bg-[#0c4a36] border border-emerald-900 w-10 sticky left-0 z-20">
                        No
                      </th>
                      <th className="px-3 py-2.5 text-center font-bold text-white bg-[#0c4a36] border border-emerald-900 min-w-[96px]">
                        NIS
                      </th>
                      <th className="px-3 py-2.5 text-center font-bold text-white bg-[#0c4a36] border border-emerald-900 min-w-[106px]">
                        NISN
                      </th>
                      <th className="px-3 py-2.5 text-center font-bold text-white bg-[#0c4a36] border border-emerald-900 min-w-[180px]">
                        Nama Murid
                      </th>
                      {legerColumns.map((col) => (
                        <th
                          key={col.key}
                          className="px-1.5 py-2.5 text-center font-bold text-white bg-[#065f46] border border-emerald-800 w-[46px] min-w-[46px] align-bottom"
                          title={col.label}
                        >
                          <div className="mx-auto flex items-end justify-center h-32">
                            <div className="whitespace-nowrap text-[11px] leading-tight [writing-mode:vertical-rl] rotate-180 max-h-32 overflow-hidden text-ellipsis">
                              <span>{col.shortTitle}</span>
                              <span className="ml-1 text-[10px] font-normal text-amber-200">
                                ({col.isSubMapel ? col.parentLabel : `KKM ${col.kkm}`})
                              </span>
                            </div>
                          </div>
                        </th>
                      ))}
                      <th className="px-2.5 py-2.5 text-center font-bold text-white bg-[#b45309] border border-amber-800 min-w-[76px]">
                        Jumlah
                      </th>
                      <th className="px-2.5 py-2.5 text-center font-bold text-white bg-[#b45309] border border-amber-800 min-w-[80px]">
                        Rata-rata
                      </th>
                      <th className="px-2.5 py-2.5 text-center font-bold text-white bg-[#d97706] border border-amber-800 min-w-[60px]">
                        Rank
                      </th>
                    </tr>
                  )}
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {pagedLegerRows.map((row) => (
                    <tr key={row.studentId} className="group odd:bg-white even:bg-emerald-50/35 hover:bg-emerald-50/80">
                      <td className="px-3 py-2 text-center font-mono-tabular text-slate-600 border border-slate-200 sticky left-0 group-odd:bg-white group-even:bg-emerald-50/95">
                        {row.no}
                      </td>
                      <td className="px-3 py-2 text-center font-mono-tabular text-slate-600 border border-slate-200 whitespace-nowrap">
                        {row.nis}
                      </td>
                      <td className="px-3 py-2 text-center font-mono-tabular text-slate-600 border border-slate-200 whitespace-nowrap">
                        {row.nisn}
                      </td>
                      <td className="px-3 py-2 font-bold text-slate-900 border border-slate-200 whitespace-nowrap">
                        {row.nama}
                      </td>
                      {isGabunganReady && eraporData ? (
                        <>
                          <td className="px-2.5 py-2 text-center font-mono-tabular font-bold text-slate-900 bg-amber-50/30 border border-slate-200">
                            {row.jumlah}
                          </td>
                          <td className="px-2.5 py-2 text-center font-mono-tabular font-bold text-slate-900 bg-amber-50/30 border border-slate-200">
                            {row.rataRata !== null ? row.rataRata : '-'}
                          </td>
                          <td className="px-2.5 py-2 text-center font-mono-tabular font-bold text-amber-900 bg-amber-50 border border-slate-200">
                            {row.rank}
                          </td>
                          {eraporData.nationalSubjects.map((subjLabel) => {
                            const val = row.nasionalValues[subjLabel] ?? '-';
                            return (
                              <td
                                key={subjLabel}
                                className="px-2 py-2 text-center font-mono-tabular text-slate-700 border border-slate-200"
                              >
                                {val}
                              </td>
                            );
                          })}
                          <td className="px-2 py-2 text-center font-mono-tabular font-bold text-blue-800 bg-blue-50/40 border border-slate-200">
                            {row.rataNasional !== null ? row.rataNasional : '-'}
                          </td>
                          {legerColumns.map((col) => {
                            const val = row.mulokValues[col.key] ?? '-';
                            const below = val !== '-' && !Number.isNaN(Number(val)) && Number(val) < col.kkm;
                            return (
                              <td
                                key={col.key}
                                className={`px-2 py-2 text-center font-mono-tabular border border-slate-200 ${
                                  below ? 'text-amber-700 font-bold bg-amber-50/60' : 'text-slate-700'
                                }`}
                              >
                                {val}
                              </td>
                            );
                          })}
                          <td className="px-2 py-2 text-center font-mono-tabular font-bold text-[#0c4a36] bg-emerald-50/50 border border-slate-200">
                            {row.rataMulok !== null ? row.rataMulok : '-'}
                          </td>
                        </>
                      ) : (
                        <>
                          {legerColumns.map((col) => {
                            const val = row.mulokValues[col.key] ?? '-';
                            const below = val !== '-' && !Number.isNaN(Number(val)) && Number(val) < col.kkm;
                            return (
                              <td
                                key={col.key}
                                className={`px-2 py-2 text-center font-mono-tabular border border-slate-200 ${
                                  below ? 'text-amber-700 font-bold bg-amber-50/60' : 'text-slate-700'
                                }`}
                              >
                                {val}
                              </td>
                            );
                          })}
                          <td className="px-2.5 py-2 text-center font-mono-tabular font-bold text-slate-900 border border-slate-200">
                            {row.jumlah}
                          </td>
                          <td className="px-2.5 py-2 text-center font-mono-tabular font-bold text-slate-900 border border-slate-200">
                            {row.rataRata !== null ? row.rataRata : '-'}
                          </td>
                          <td className="px-2.5 py-2 text-center font-mono-tabular font-bold text-amber-900 bg-amber-50 border border-slate-200">
                            {row.rank}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TablePagination
              totalItems={computedLegerRows.length}
              currentPage={safePage}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
              itemLabel="murid"
            />
          </div>
        </div>
  );
};
