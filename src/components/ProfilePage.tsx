import React, { useState } from 'react';
import { KeyRound, Upload } from 'lucide-react';
import { apiRequest } from '../api';
import { AuthUser } from '../types';
import { formatNamaGelar, formatUserRolesLabel } from '../utils/terbilang';

interface ProfilePageProps {
  user: AuthUser;
  onUserUpdate: (updated: AuthUser) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({ user, onUserUpdate, onNotify }) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPass(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah kata sandi.', true);
    } finally {
      setSavingPass(false);
    }
  };

  const handleUploadTtd = async (file?: File) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await apiRequest<{ ttd_path: string }>('/api/auth/upload-ttd', {
        method: 'POST',
        body: fd,
      });
      onUserUpdate({ ...user, ttd_path: res.ttd_path });
      onNotify('Gambar tanda tangan berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengunggah tanda tangan.', true);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">Informasi Akun &amp; Tanda Tangan Digital</h2>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between py-2 border-b border-slate-100">
            <span className="text-slate-500">Nama Lengkap</span>
            <span className="font-medium text-slate-900">{formatNamaGelar(user.nama_lengkap, user.gelar)}</span>
          </div>
          <div className="flex justify-between py-2 border-b border-slate-100">
            <span className="text-slate-500">Username</span>
            <span className="font-mono-tabular text-slate-900">{user.username}</span>
          </div>
          <div className="flex justify-between gap-4 py-2 border-b border-slate-100">
            <span className="text-slate-500 shrink-0">Peran &amp; Tugas Tambahan</span>
            <span className="text-slate-900 text-right">{formatUserRolesLabel(user)}</span>
          </div>
          {(user.supervisedEkskulNames?.length || 0) > 0 && (
            <div className="flex justify-between gap-4 py-2 border-b border-slate-100">
              <span className="text-slate-500 shrink-0">Ekskul Binaan</span>
              <span className="text-emerald-700 font-medium text-right">
                {user.supervisedEkskulNames!.join(', ')}
              </span>
            </div>
          )}
          <div className="flex justify-between py-2 border-b border-slate-100">
            <span className="text-slate-500">NIP</span>
            <span className="font-mono-tabular text-slate-900">{user.nip || '-'}</span>
          </div>
        </div>

        <div className="pt-2 space-y-3">
          <div className="text-xs font-semibold text-slate-700">Gambar Tanda Tangan (Opsional untuk Wali Kelas · latar belakang otomatis dihapus)</div>
          {user.ttd_path ? (
            <img
              src={`/uploads/${user.ttd_path}`}
              alt="Tanda tangan"
              referrerPolicy="no-referrer"
              className="h-24 w-48 object-contain bg-slate-50 border border-slate-200 rounded p-2"
            />
          ) : (
            <div className="h-24 w-48 flex items-center justify-center bg-slate-50 border border-dashed border-slate-300 rounded text-xs text-slate-400">
              Kosong (pakai TTD basah)
            </div>
          )}
          <label className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-xs font-medium text-slate-700 rounded-lg cursor-pointer">
            <Upload className="w-4 h-4" />
            Unggah Tanda Tangan (PNG/JPG)
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => handleUploadTtd(e.target.files?.[0])}
            />
          </label>
        </div>
      </div>

      <form onSubmit={handleChangePassword} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4 h-fit">
        <h2 className="text-base font-bold text-slate-900">Ubah Kata Sandi</h2>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Kata Sandi Saat Ini</label>
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Kata Sandi Baru (minimal 6 karakter)</label>
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            minLength={6}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <button
          type="submit"
          disabled={savingPass}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#0c4a36] hover:bg-[#065f46] text-white text-sm font-semibold rounded-lg"
        >
          <KeyRound className="w-4 h-4" />
          {savingPass ? 'Menyimpan...' : 'Perbarui Kata Sandi'}
        </button>
      </form>
    </div>
  );
};
