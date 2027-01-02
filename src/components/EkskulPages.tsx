import React from 'react';
import { AuthUser } from '../types';
import { EkskulDashboardSection } from './ekskul/EkskulDashboardSection';
import { EkskulDaftarSection } from './ekskul/EkskulDaftarSection';
import { EkskulDeskripsiSection } from './ekskul/EkskulDeskripsiSection';
import { EkskulPesertaSection } from './ekskul/EkskulPesertaSection';
import { EkskulNilaiSection } from './ekskul/EkskulNilaiSection';

export type EkskulSection =
  | 'ekskul-dashboard'
  | 'ekskul-daftar'
  | 'ekskul-deskripsi'
  | 'ekskul-peserta'
  | 'ekskul-nilai';

interface EkskulPagesProps {
  user: AuthUser;
  section: EkskulSection;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const EkskulPages: React.FC<EkskulPagesProps> = ({ user, section, onNotify }) => {
  if (section === 'ekskul-dashboard') return <EkskulDashboardSection onNotify={onNotify} />;
  if (section === 'ekskul-daftar') return <EkskulDaftarSection onNotify={onNotify} />;
  if (section === 'ekskul-deskripsi') return <EkskulDeskripsiSection onNotify={onNotify} />;
  if (section === 'ekskul-peserta') return <EkskulPesertaSection user={user} onNotify={onNotify} />;
  return <EkskulNilaiSection user={user} onNotify={onNotify} />;
};
