import React from 'react';
import { AdminDapodikSection } from './admin/AdminDapodikSection';
import { AdminSekolahSection } from './admin/AdminSekolahSection';
import { AdminAkunSection } from './admin/AdminAkunSection';
import { AdminAsetSection } from './admin/AdminAsetSection';
import { AdminBackupSection } from './admin/AdminBackupSection';

interface AdminPagesProps {
  section: 'admin-dapodik' | 'admin-sekolah' | 'admin-akun' | 'admin-aset' | 'admin-backup';
  onNotify: (msg: string, isError?: boolean) => void;
  onSettingsUpdated?: () => void;
  isProduction?: boolean;
}

export const AdminPages: React.FC<AdminPagesProps> = ({
  section,
  onNotify,
  onSettingsUpdated,
  isProduction = false,
}) => {
  if (section === 'admin-dapodik') {
    return <AdminDapodikSection onNotify={onNotify} onSettingsUpdated={onSettingsUpdated} isProduction={isProduction} />;
  }
  if (section === 'admin-sekolah') return <AdminSekolahSection onNotify={onNotify} onSettingsUpdated={onSettingsUpdated} />;
  if (section === 'admin-akun') return <AdminAkunSection onNotify={onNotify} isProduction={isProduction} />;
  if (section === 'admin-backup') return <AdminBackupSection onNotify={onNotify} />;
  return <AdminAsetSection onNotify={onNotify} onSettingsUpdated={onSettingsUpdated} />;
};
