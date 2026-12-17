import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  CalendarCheck,
  ClipboardCheck,
  Database,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  HardDrive,
  Home,
  Image,
  Layers,
  ListChecks,
  LogOut,
  Menu,
  MessageSquareText,
  Shield,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, setAuthToken } from './api';
import { AuthUser, PeriodRecord } from './types';
import { formatNamaGelar, roleLabel } from './utils/terbilang';
import { LoginView } from './components/LoginView';
import { DashboardHome } from './components/DashboardHome';
import { GradeInputPage } from './components/GradeInputPage';
import { HomeroomPage } from './components/HomeroomPage';
import { PrintReportPage } from './components/PrintReportPage';
import { CurriculumPages, CurriculumSection } from './components/CurriculumPages';
import { AdminPages } from './components/AdminPages';
import { EkskulPages } from './components/EkskulPages';
import { ProfilePage } from './components/ProfilePage';

const DEFAULT_SCHOOL_LOGO = '/assets/aistudio/Logo_SMP_19759808.png';

interface NavItem {
  id: string;
  label: string;
  section: string;
  icon: React.FC<{ className?: string }>;
  visible: boolean;
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activePage, setActivePage] = useState('beranda');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; isError: boolean } | null>(null);
  const [schoolHeader, setSchoolHeader] = useState<{
    nama_sekolah: string;
    npsn: string;
    logo_path: string;
    isProduction?: boolean;
  }>({
    nama_sekolah: 'SMP IBNU AQIL',
    npsn: '20231072',
    logo_path: '',
    isProduction: true,
  });
  const [activePeriod, setActivePeriod] = useState<PeriodRecord | null>(null);

  const notify = useCallback((msg: string, isError = false) => {
    setToast({ msg, isError });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4500);
  }, []);

  const refreshGlobalHeader = useCallback(() => {
    apiRequest<{ nama_sekolah: string; npsn: string; logo_path: string; isProduction?: boolean }>('/api/public/school')
      .then(setSchoolHeader)
      .catch(() => {});
    apiRequest<PeriodRecord[]>('/api/periods')
      .then((list) => setActivePeriod(list.find((p) => p.is_active) || list[0] || null))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    refreshGlobalHeader();
  }, [user, activePage, refreshGlobalHeader]);

  const isStsActive = activePeriod?.type === 'STS';
  const isAsasActive = activePeriod?.type === 'ASAS';
  const appTitle = isAsasActive ? 'e-Rapor Mulok' : isStsActive ? 'e-Rapor STS' : 'e-Rapor STS & Mulok';

  useEffect(() => {
    document.title = `${appTitle} — ${schoolHeader.nama_sekolah}`;
  }, [appTitle, schoolHeader.nama_sekolah]);

  // Alihkan otomatis bila pengguna berada di menu yang tidak aktif pada periode berjalan
  useEffect(() => {
    if (!user || !activePeriod) return;
    if (isStsActive && (activePage === 'nilai-mulok' || activePage.startsWith('ekskul-') || activePage === 'ekskul-wali')) {
      setActivePage('beranda');
    } else if (isAsasActive && activePage === 'nilai-sts') {
      setActivePage('beranda');
    }
  }, [user, activePeriod, isStsActive, isAsasActive, activePage]);

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setActivePage('beranda');
  };

  const navItems: NavItem[] = useMemo(() => {
    if (!user) return [];
    const isAdmin = user.role === 'admin';
    const isKurikulum = user.role === 'kurikulum' || isAdmin;
    const isKoordinatorEkskul = (user.role === 'koordinator_ekskul' || isAdmin) && isAsasActive;
    const isTeacher = user.role !== 'koordinator_ekskul';
    const isWali = user.role === 'wali_kelas' || user.homeroomClassIds.length > 0 || isKurikulum;

    return [
      { id: 'beranda', label: 'Beranda', section: 'Utama', icon: Home, visible: true },
      { id: 'nilai-sts', label: 'Input Nilai STS', section: 'Pengajaran', icon: ClipboardCheck, visible: isTeacher && !isAsasActive },
      { id: 'nilai-mulok', label: 'Input Nilai Mulok', section: 'Pengajaran', icon: BookOpen, visible: isTeacher && !isStsActive },

      // Menu Perwalian Kelas (ekskul hanya aktif pada periode ASAS)
      { id: 'kehadiran', label: 'Kehadiran Murid', section: 'Perwalian Kelas', icon: CalendarCheck, visible: isWali },
      {
        id: 'ekskul-wali',
        label: 'Ekstrakurikuler',
        section: 'Perwalian Kelas',
        icon: Award,
        visible: isWali && isAsasActive,
      },
      { id: 'catatan-wali', label: 'Catatan Wali Kelas', section: 'Perwalian Kelas', icon: MessageSquareText, visible: isWali },
      { id: 'rekap-nilai', label: 'Rekap Nilai Kelas', section: 'Perwalian Kelas', icon: FileSpreadsheet, visible: isWali },
      { id: 'cetak-pdf', label: 'Cetak Rapor', section: 'Perwalian Kelas', icon: FileText, visible: isWali },

      // Menu Koordinator Ekskul (hanya aktif saat periode ASAS aktif)
      { id: 'ekskul-dashboard', label: 'Dashboard Ekskul', section: 'Koordinator Ekskul', icon: BarChart3, visible: isKoordinatorEkskul },
      { id: 'ekskul-daftar', label: 'Daftar Ekskul', section: 'Koordinator Ekskul', icon: Award, visible: isKoordinatorEkskul },
      { id: 'ekskul-pembina', label: 'Pembina Ekskul', section: 'Koordinator Ekskul', icon: UserCheck, visible: isKoordinatorEkskul },
      { id: 'ekskul-deskripsi', label: 'Deskripsi Nilai Ekskul', section: 'Koordinator Ekskul', icon: Sparkles, visible: isKoordinatorEkskul },
      { id: 'ekskul-nilai', label: 'Input Nilai Ekskul', section: 'Koordinator Ekskul', icon: ListChecks, visible: isKoordinatorEkskul },

      // Menu Kurikulum (alur berurutan: Kelas -> Siswa -> Guru -> Mapel -> Pembelajaran -> Mapping -> Pengaturan Rapor)
      { id: 'kelas', label: 'Data Kelas', section: 'Kurikulum', icon: Users, visible: isKurikulum },
      { id: 'siswa', label: 'Data Siswa', section: 'Kurikulum', icon: GraduationCap, visible: isKurikulum },
      { id: 'guru', label: 'Data Guru', section: 'Kurikulum', icon: UserCheck, visible: isKurikulum },
      { id: 'mapel', label: 'Mata Pelajaran', section: 'Kurikulum', icon: BookOpen, visible: isKurikulum },
      { id: 'pembelajaran', label: 'Data Pembelajaran', section: 'Kurikulum', icon: ClipboardCheck, visible: isKurikulum },
      { id: 'mapping', label: 'Data Mapping Rapor', section: 'Kurikulum', icon: Layers, visible: isKurikulum },
      { id: 'predikat-kolom', label: 'Predikat & Kolom Rapor', section: 'Kurikulum', icon: SlidersHorizontal, visible: isKurikulum },
      { id: 'tanggal', label: 'Tanggal Rapor', section: 'Kurikulum', icon: Calendar, visible: isKurikulum },

      // Menu Admin Teknis (alur berurutan: Identitas -> Logo/TTD -> WS Dapodik -> Akun -> Backup)
      { id: 'admin-sekolah', label: 'Data Sekolah', section: 'Menu Admin', icon: Building2, visible: isAdmin },
      { id: 'admin-aset', label: 'Data Logo & TTD Kepsek', section: 'Menu Admin', icon: Image, visible: isAdmin },
      { id: 'admin-dapodik', label: 'Koneksi WS & Tarik Data', section: 'Menu Admin', icon: Database, visible: isAdmin },
      { id: 'admin-akun', label: 'Data Guru & Akun', section: 'Menu Admin', icon: Shield, visible: isAdmin },
      { id: 'admin-backup', label: 'Backup & Restore DB', section: 'Menu Admin', icon: HardDrive, visible: isAdmin },

      { id: 'profil', label: 'Profil & Tanda Tangan', section: 'Akun', icon: UserCheck, visible: true },
    ].filter((item) => item.visible);
  }, [user, isStsActive, isAsasActive]);

  if (!user) {
    return (
      <LoginView
        onLoginSuccess={(u) => {
          setUser(u);
          setActivePage('beranda');
        }}
      />
    );
  }

  const currentNav = navItems.find((n) => n.id === activePage) || navItems[0];
  const sections = Array.from(new Set(navItems.map((i) => i.section)));

  const renderPage = () => {
    switch (activePage) {
      case 'beranda':
        return <DashboardHome user={user} onNavigate={setActivePage} />;
      case 'nilai-sts':
        return <GradeInputPage mode="STS" user={user} onNotify={notify} />;
      case 'nilai-mulok':
        return <GradeInputPage mode="MULOK" user={user} onNotify={notify} />;
      case 'kehadiran':
        return <HomeroomPage mode="kehadiran" user={user} onNotify={notify} />;
      case 'ekskul-wali':
        return <HomeroomPage mode="ekskul" user={user} onNotify={notify} />;
      case 'catatan-wali':
        return <HomeroomPage mode="catatan" user={user} onNotify={notify} />;
      case 'rekap-nilai':
        return <HomeroomPage mode="recap" user={user} onNotify={notify} />;
      case 'cetak-pdf':
        return <PrintReportPage user={user} onNotify={notify} />;
      case 'ekskul-dashboard':
      case 'ekskul-daftar':
      case 'ekskul-pembina':
      case 'ekskul-deskripsi':
      case 'ekskul-nilai':
        return (
          <EkskulPages
            section={
              activePage as
                | 'ekskul-dashboard'
                | 'ekskul-daftar'
                | 'ekskul-pembina'
                | 'ekskul-deskripsi'
                | 'ekskul-nilai'
            }
            onNotify={notify}
          />
        );
      case 'guru':
      case 'siswa':
      case 'kelas':
      case 'pembelajaran':
      case 'mapel':
      case 'mapping':
      case 'predikat-kolom':
      case 'tanggal':
        return (
          <CurriculumPages
            section={activePage as CurriculumSection}
            onNotify={notify}
            onPeriodActivated={refreshGlobalHeader}
          />
        );
      case 'admin-dapodik':
      case 'admin-sekolah':
      case 'admin-akun':
      case 'admin-aset':
      case 'admin-backup':
        return (
          <AdminPages
            section={activePage as 'admin-dapodik' | 'admin-sekolah' | 'admin-akun' | 'admin-aset' | 'admin-backup'}
            onNotify={notify}
            onSettingsUpdated={refreshGlobalHeader}
            isProduction={Boolean(schoolHeader.isProduction)}
          />
        );
      case 'profil':
        return <ProfilePage user={user} onUserUpdate={setUser} onNotify={notify} />;
      default:
        return <DashboardHome user={user} onNavigate={setActivePage} />;
    }
  };

  const logoSrc = schoolHeader.logo_path ? `/uploads/${schoolHeader.logo_path}` : DEFAULT_SCHOOL_LOGO;

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-sky-100 text-slate-800">
      <div className="px-5 py-4 bg-gradient-to-r from-[#0088ff] to-indigo-600 text-white flex items-center gap-3">
        <img
          src={logoSrc}
          alt="Logo Sekolah"
          referrerPolicy="no-referrer"
          className="w-10 h-10 rounded-lg bg-white object-contain p-1 shadow-sm shrink-0"
        />
        <div className="min-w-0">
          <div className="text-sm font-bold truncate text-white">{appTitle}</div>
          <div className="text-xs text-sky-100 truncate">{schoolHeader.nama_sekolah}</div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {sections.map((sec) => (
          <div key={sec}>
            <div className="px-3 mb-1.5 text-[11px] font-semibold tracking-wide text-sky-600/80">
              {sec}
            </div>
            <div className="space-y-0.5">
              {navItems
                .filter((i) => i.section === sec)
                .map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActivePage(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors text-left whitespace-nowrap ${
                        active
                          ? 'bg-gradient-to-r from-[#0088ff] to-blue-600 text-white font-semibold shadow-sm'
                          : 'text-slate-600 hover:bg-sky-50/80 hover:text-sky-800'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-sky-500/80'}`} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-sky-100 bg-sky-50/50">
        <div className="text-xs font-semibold text-slate-900 truncate">
          {formatNamaGelar(user.nama_lengkap, user.gelar)}
        </div>
        <div className="text-[11px] text-sky-700 truncate mt-0.5">{roleLabel(user.role)}</div>
        <button
          type="button"
          onClick={handleLogout}
          className="mt-3 w-full inline-flex items-center justify-center gap-2 px-3 py-2 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-xs font-semibold text-rose-700 rounded-lg transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5 text-rose-600" />
          Keluar
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 sticky top-0 h-screen">{SidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
              aria-label="Buka Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="min-w-0">
              <div className="text-xs font-medium text-sky-600 truncate">
                {currentNav.section} / {currentNav.label}
              </div>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">{currentNav.label}</h1>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-4 text-xs text-slate-600 shrink-0">
            {activePeriod && (
              <span>
                Tahun Ajaran <strong className="font-mono-tabular text-slate-900">{activePeriod.tahun_ajaran}</strong> ·{' '}
                {activePeriod.semester} ({activePeriod.type})
              </span>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto">
          {toast && (
            <div
              role="status"
              className={`mb-5 px-4 py-3 rounded-lg border text-sm flex items-center justify-between gap-3 ${
                toast.isError
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-sky-50 border-sky-200 text-sky-800'
              }`}
            >
              <span>{toast.msg}</span>
              <button type="button" onClick={() => setToast(null)} className="text-xs font-semibold hover:underline">
                Tutup
              </button>
            </div>
          )}

          {renderPage()}
        </main>
      </div>
    </div>
  );
}
