import React, { useEffect, useState } from 'react';
import { BookOpen, Download, Lock, LogIn, User as UserIcon } from 'lucide-react';
import { apiRequest } from '../api';
import { AuthUser } from '../types';
import { hideLoading, notifySuccess, reportError, showLoading } from '../utils/notify';

const ROLE_GUIDES = [
  { role: 'admin', label: 'Admin Teknis', file: 'Panduan_eRapor_Admin_Teknis.pdf' },
  { role: 'kurikulum', label: 'Kurikulum', file: 'Panduan_eRapor_Kurikulum.pdf' },
  { role: 'wali_kelas', label: 'Wali Kelas', file: 'Panduan_eRapor_Wali_Kelas.pdf' },
  { role: 'guru', label: 'Guru Pengampu', file: 'Panduan_eRapor_Guru_Pengampu.pdf' },
  { role: 'koordinator_ekskul', label: 'Koordinator Ekskul', file: 'Panduan_eRapor_Koordinator_Ekskul.pdf' },
];

const DEFAULT_SCHOOL_LOGO = '/assets/aistudio/Logo_SMP_19759808.png';

interface LoginViewProps {
  onLoginSuccess: (user: AuthUser) => void;
}

const DEMO_ACCOUNTS = [
  { label: 'Admin Teknis', username: 'administrator', desc: 'Web Service Dapodik, Tarik Data & Akun', accent: 'border-emerald-200/80 hover:border-emerald-500 hover:bg-emerald-50/70' },
  { label: 'Kurikulum', username: 'sitirahmawati', desc: 'Pembelajaran, Mapel, Mapping & Tanggal Rapor', accent: 'border-emerald-200/80 hover:border-emerald-500 hover:bg-emerald-50/70' },
  { label: 'Koordinator Ekskul', username: 'koordinatorekskul', desc: 'Ekskul, Pembina & Deskripsi Nilai AI', accent: 'border-emerald-200/80 hover:border-emerald-500 hover:bg-emerald-50/70' },
  { label: 'Wali Kelas 7A', username: 'agamabdilahsaputra', desc: 'Kehadiran, Catatan, Rekap & Cetak Rapor', accent: 'border-emerald-200/80 hover:border-emerald-500 hover:bg-emerald-50/70' },
  { label: 'Guru Pengampu', username: 'nurulhidayah', desc: 'Input Nilai STS & Mulok (PKKA / IQRO)', accent: 'border-emerald-200/80 hover:border-emerald-500 hover:bg-emerald-50/70' },
];

export const LoginView: React.FC<LoginViewProps> = ({ onLoginSuccess }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [downloadingGuide, setDownloadingGuide] = useState<string | null>(null);
  const [schoolInfo, setSchoolInfo] = useState<{
    nama_sekolah: string;
    alamat: string;
    npsn: string;
    logo_path: string;
    activePeriodType?: 'STS' | 'ASAS' | null;
    isProduction?: boolean;
  }>({
    nama_sekolah: 'e-Rapor Sekolah',
    alamat: 'Jl. Lingkar Laladon No. 256, Laladon, Kec. Ciomas, Kab. Bogor, Jawa Barat 16610',
    npsn: '',
    logo_path: '',
    activePeriodType: null,
    isProduction: true,
  });

  useEffect(() => {
    apiRequest<typeof schoolInfo>('/api/public/school')
      .then(setSchoolInfo)
      .catch(() => {});
  }, []);

  const loginAppTitle =
    schoolInfo.activePeriodType === 'ASAS'
      ? 'e-Rapor Mulok'
      : schoolInfo.activePeriodType === 'STS'
      ? 'e-Rapor STS'
      : 'e-Rapor STS & Muatan Lokal';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    showLoading('Memeriksa akun...');
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      notifySuccess(`Selamat datang, ${res.user.nama_lengkap}!`);
      onLoginSuccess(res.user);
    } catch (err) {
      reportError('Gagal Masuk', err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      hideLoading();
      setLoading(false);
    }
  };

  const fillDemo = (uname: string) => {
    setUsername(uname);
    setPassword('erapor123');
  };

  const handleDownloadGuide = async (role: string, filename: string) => {
    setDownloadingGuide(role);
    showLoading('Menyiapkan panduan PDF...');
    try {
      const res = await fetch(`/api/public/panduan/${encodeURIComponent(role)}`, {
        method: 'GET',
        cache: 'no-store',
      });
      if (!res.ok) {
        let msg = 'Gagal mengunduh file panduan PDF.';
        try {
          const j = (await res.json()) as { error?: string };
          if (j?.error) msg = j.error;
        } catch {
          // ignore json parse error
        }
        throw new Error(msg);
      }
      const blob = await res.blob();
      if (blob.size < 100) {
        throw new Error('File panduan PDF yang diterima kosong. Hubungi Admin untuk memastikan file panduan sudah tersedia di server.');
      }
      const headerText = await blob.slice(0, 4).text();
      if (headerText !== '%PDF') {
        throw new Error('Respon server bukan file PDF yang valid. Muat ulang halaman lalu coba kembali.');
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      notifySuccess(`Panduan ${filename} berhasil diunduh.`);
    } catch (err) {
      reportError('Gagal Mengunduh Panduan', err instanceof Error ? err.message : 'Gagal mengunduh panduan PDF.');
    } finally {
      hideLoading();
      setDownloadingGuide(null);
    }
  };

  const logoSrc = schoolInfo.logo_path ? `/uploads/${schoolInfo.logo_path}` : DEFAULT_SCHOOL_LOGO;

  return (
    <div className="min-h-screen bg-[#f3f7f5] flex flex-col justify-center py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl w-full mx-auto bg-white border border-emerald-200/80 rounded-2xl shadow-md overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left School Emerald-Gold Gradient Panel */}
        <div className="lg:col-span-5 relative min-h-[340px] lg:min-h-[580px] bg-gradient-to-br from-[#0c4a36] via-[#065f46] to-[#052e21] text-white flex flex-col justify-between overflow-hidden">
          <div className="pointer-events-none absolute -top-20 -right-16 w-64 h-64 rounded-full bg-amber-400/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -left-16 w-72 h-72 rounded-full bg-emerald-400/15 blur-3xl" />

          {/* Top Identity */}
          <div className="relative z-10 p-6 sm:p-8 flex items-center gap-3.5">
            <img
              src={logoSrc}
              alt="Logo Sekolah"
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-2xl bg-white object-contain p-1.5 shadow-md shrink-0"
            />
            <div>
              <div className="text-base font-bold tracking-tight text-white">{schoolInfo.nama_sekolah}</div>
              <div className="text-xs text-amber-300 font-semibold font-mono-tabular">
                NPSN {schoolInfo.npsn || '20231072'}
              </div>
            </div>
          </div>

          {/* Center-Bottom Headline */}
          <div className="relative z-10 p-6 sm:p-8 space-y-3">
            <div className="inline-block text-xs font-semibold uppercase tracking-wider text-amber-300">
              Sistem Penilaian Akademik Sekolah
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold leading-snug text-balance text-white">
              {loginAppTitle}
            </h1>
            <p className="text-xs sm:text-sm text-emerald-50/90 leading-relaxed">
              Pengelolaan nilai Tengah Semester, Muatan Lokal, perwalian kelas, leger nilai, dan cetak rapor PDF yang terintegrasi dengan data Dapodik.
            </p>
            <div className="pt-3 border-t border-amber-400/30 text-xs text-emerald-100/90">
              {schoolInfo.alamat}
            </div>
          </div>
        </div>

        {/* Right Login Form */}
        <div className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-center bg-white">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900">Masuk ke Akun Anda</h2>
            <p className="text-sm text-slate-500 mt-1">
              {schoolInfo.isProduction
                ? 'Silakan masukkan username dan kata sandi akun Anda.'
                : 'Gunakan username huruf kecil tanpa spasi.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-username" className="block text-sm font-medium text-slate-700 mb-1.5">
                Username
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={schoolInfo.isProduction ? 'Masukkan username' : 'Contoh: agamabdilahsaputra'}
                  required
                  className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  required
                  className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[#0c4a36] hover:bg-[#065f46] disabled:bg-emerald-300 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shadow-xs"
            >
              <LogIn className="w-4 h-4" />
              {loading ? 'Memeriksa akun...' : 'Masuk'}
            </button>
          </form>

          {/* Download Panduan Pengguna per Role (PDF) di dalam card login */}
          <div className="mt-7 pt-6 border-t border-slate-200 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-emerald-50 text-[#0c4a36] shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-slate-900">Panduan Penggunaan Aplikasi (PDF)</h3>
                <p className="text-xs text-slate-500">
                  Unduh buku panduan lengkap dengan tampilan layar sesuai peran Anda.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {ROLE_GUIDES.map((g) => {
                const isDownloading = downloadingGuide === g.role;
                return (
                  <button
                    key={g.role}
                    type="button"
                    disabled={downloadingGuide !== null}
                    onClick={() => handleDownloadGuide(g.role, g.file)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0c4a36] bg-emerald-50/70 hover:bg-emerald-100 disabled:opacity-60 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{isDownloading ? 'Mengunduh...' : g.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Quick Test Accounts Helper (Di bawah card login, hanya tampil jika NODE_ENV !== 'production') */}
      {!schoolInfo.isProduction && (
        <div className="max-w-5xl w-full mx-auto mt-5 bg-white border border-emerald-200/80 rounded-2xl px-6 py-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700">Akun Simulasi Cepat (Kata sandi: erapor123)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.username}
                type="button"
                onClick={() => fillDemo(acc.username)}
                className={`text-left p-3 rounded-lg border bg-emerald-50/40 transition-colors ${acc.accent}`}
              >
                <div className="text-xs font-semibold text-slate-900">{acc.label}</div>
                <div className="text-xs font-mono-tabular text-[#0c4a36] font-semibold mt-0.5">{acc.username}</div>
                <div className="text-xs text-slate-500 mt-0.5 truncate">{acc.desc}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Bottom Page Footer */}
      <footer className="max-w-5xl w-full mx-auto mt-6 text-center text-xs text-slate-500">
        <span>&copy; {new Date().getFullYear()} {schoolInfo.nama_sekolah}</span>
        <span className="mx-2" aria-hidden="true">·</span>
        <span>
          Dikembangkan oleh <strong className="font-semibold text-slate-700">Zainul Ulum</strong>{' '}
          (IG:{' '}
          <a
            href="https://instagram.com/ziieekun"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[#0c4a36] hover:underline"
          >
            @ziieekun
          </a>
          )
        </span>
        <span className="mx-2" aria-hidden="true">·</span>
        <span>Dibantu AI Coding Assistant</span>
      </footer>
    </div>
  );
};
