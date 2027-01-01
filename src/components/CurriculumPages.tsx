import React from 'react';
import { DataGuruSection } from './curriculum/DataGuruSection';
import { DataSiswaSection } from './curriculum/DataSiswaSection';
import { DataKelasSection } from './curriculum/DataKelasSection';
import { DataPembelajaranSection } from './curriculum/DataPembelajaranSection';
import { MataPelajaranSection } from './curriculum/MataPelajaranSection';
import { MappingRaporSection } from './curriculum/MappingRaporSection';
import { TanggalRaporSection } from './curriculum/TanggalRaporSection';
import { PredikatKolomSection } from './curriculum/PredikatKolomSection';
import { PengaturanCetakSection } from './curriculum/PengaturanCetakSection';

export type CurriculumSection =
  | 'guru'
  | 'siswa'
  | 'kelas'
  | 'pembelajaran'
  | 'mapel'
  | 'mapping'
  | 'predikat-kolom'
  | 'tanggal'
  | 'pengaturan-cetak';

interface PageProps {
  section: CurriculumSection;
  onNotify: (msg: string, isError?: boolean) => void;
  onPeriodActivated?: () => void;
}

export const CurriculumPages: React.FC<PageProps> = ({ section, onNotify, onPeriodActivated }) => {
  switch (section) {
    case 'guru':
      return <DataGuruSection onNotify={onNotify} />;
    case 'siswa':
      return <DataSiswaSection onNotify={onNotify} />;
    case 'kelas':
      return <DataKelasSection onNotify={onNotify} />;
    case 'pembelajaran':
      return <DataPembelajaranSection onNotify={onNotify} />;
    case 'mapel':
      return <MataPelajaranSection onNotify={onNotify} />;
    case 'mapping':
      return <MappingRaporSection onNotify={onNotify} />;
    case 'predikat-kolom':
      return <PredikatKolomSection onNotify={onNotify} />;
    case 'tanggal':
      return <TanggalRaporSection onNotify={onNotify} onPeriodActivated={onPeriodActivated} />;
    case 'pengaturan-cetak':
      return <PengaturanCetakSection onNotify={onNotify} />;
  }
};
