import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  Award,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  CalendarCheck,
  ChevronDown,
  ClipboardCheck,
  Database,
  Download,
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
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  Settings,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, setUnauthorizedHandler } from './api';
import { AuthUser, PeriodRecord } from './types';
import { formatNamaGelar, formatUserRolesLabel, hasRoleClient } from './utils/terbilang';
import { LoginView } from './components/LoginView';
import { DashboardHome } from './components/DashboardHome';
import { GradeInputPage } from './components/GradeInputPage';
import { HomeroomPage } from './components/HomeroomPage';
import { HomeroomSemesterLegerPage } from './components/HomeroomSemesterLegerPage';
import { PrintReportPage } from './components/PrintReportPage';
import { CurriculumPages, CurriculumSection } from './components/CurriculumPages';
import { AdminPages } from './components/AdminPages';
import { EkskulPages } from './components/EkskulPages';
import { ProfilePage } from './components/ProfilePage';
import { TranskripPage, TranskripTabId } from './components/TranskripPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { toastNotify } from './utils/notify';

const DEFAULT_SCHOOL_LOGO = '/assets/aistudio/Logo_SMP_19759808.png';
const ACTIVE_PAGE_STORAGE_KEY = 'erapor_active_page';
const SIDEBAR_OPEN_STORAGE_KEY = 'erapor_sidebar_open';

function readPageFromPathname(pathname: string): string | null {
  const raw = pathname.replace(/^\/+/, '').split('/')[0].trim();
  return /^[a-z0-9-]+$/i.test(raw) ? raw : null;
}

interface NavItem {
  id: string;
  label: string;
  section: string;
  icon: React.FC<{ className?: string }>;
  visible: boolean;
}

const SECTION_ICONS: Record<string, React.FC<{ className?: string }>> = {
  'Penilaian': ClipboardCheck,
  'Pengelolaan Kelas': Users,
  'Transkrip Nilai': GraduationCap,
  'Ekstrakurikuler': Award,
  'Data Induk & Akademik': BookOpen,
  'Pengaturan Sistem': Shield,
  Akun: UserCheck,
};

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();

  const [user, setUser] = useState<AuthUser | null>(null);
  const [authRestoring, setAuthRestoring] = useState<boolean>(true);
  const [routeLoading, setRouteLoading] = useState<boolean>(false);
  const routeTimerRef = useRef<number | null>(null);
  const activePage = readPageFromPathname(location.pathname) || 'beranda';

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_OPEN_STORAGE_KEY);
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_OPEN_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);
  const [schoolHeader, setSchoolHeader] = useState<{
    nama_sekolah: string;
    npsn: string;
    logo_path: string;
    isProduction?: boolean;
  }>({
    nama_sekolah: 'e-Rapor Sekolah',
    npsn: '',
    logo_path: '',
    isProduction: true,
  });
  const [activePeriod, setActivePeriod] = useState<PeriodRecord | null>(null);
  const [allowWaliSts, setAllowWaliSts] = useState(true);
  const [allowWaliMulok, setAllowWaliMulok] = useState(true);

  const notify = useCallback((msg: string, isError = false) => {
    toastNotify(msg, isError);
  }, []);

  const refreshGlobalHeader = useCallback(() => {
    apiRequest<{ nama_sekolah: string; npsn: string; logo_path: string; isProduction?: boolean }>('/api/public/school')
      .then(setSchoolHeader)
      .catch(() => {});
    apiRequest<PeriodRecord[]>('/api/periods')
      .then((list) => setActivePeriod(list.find((p) => p.is_active) || list[0] || null))
      .catch(() => {});
    apiRequest<{ allow_wali_kelas_input_sts?: boolean; allow_wali_kelas_input_mulok?: boolean }>('/api/settings')
      .then((s) => {
        setAllowWaliSts(s?.allow_wali_kelas_input_sts !== false);
        setAllowWaliMulok(s?.allow_wali_kelas_input_mulok !== false);
      })
      .catch(() => {});
  }, []);

  const triggerRouteOverlay = useCallback(() => {
    setRouteLoading(true);
    if (routeTimerRef.current !== null) {
      window.clearTimeout(routeTimerRef.current);
    }
    routeTimerRef.current = window.setTimeout(() => {
      setRouteLoading(false);
      routeTimerRef.current = null;
    }, 300);
  }, []);

  useEffect(() => {
    return () => {
      if (routeTimerRef.current !== null) {
        window.clearTimeout(routeTimerRef.current);
      }
    };
  }, []);

  const setActivePage = useCallback(
    (pageId: string) => {
      const normalized = pageId.replace(/^\/+/, '').trim() || 'beranda';
      if (normalized !== activePage) {
        triggerRouteOverlay();
      }
      navigate(`/${normalized}`);
    },
    [activePage, navigate, triggerRouteOverlay]
  );

  const lastUnauthorizedAtRef = useRef<number>(0);
  useEffect(() => {
    setUnauthorizedHandler((msg) => {
      const now = Date.now();
      setUser(null);
      try {
        window.localStorage.removeItem(ACTIVE_PAGE_STORAGE_KEY);
      } catch {
        // ignore
      }
      navigate('/beranda', { replace: true });
      if (now - lastUnauthorizedAtRef.current > 2500) {
        lastUnauthorizedAtRef.current = now;
        toastNotify(msg || 'Sesi login Anda telah berakhir. Silakan masuk kembali.', true);
      }
    });
    return () => setUnauthorizedHandler(null);
  }, [navigate]);

  // Pulihkan sesi login dari cookie HttpOnly saat halaman di-reload
  useEffect(() => {
    let cancelled = false;
    apiRequest<{ user: AuthUser }>('/api/auth/me')
      .then((res) => {
        if (cancelled) return;
        setUser(res.user);
        try {
          const fromPath = readPageFromPathname(location.pathname);
          const savedPage = window.localStorage.getItem(ACTIVE_PAGE_STORAGE_KEY);
          const targetPage = fromPath || savedPage || 'beranda';
          if (location.pathname !== `/${targetPage}`) {
            navigate(`/${targetPage}`, { replace: true });
          }
        } catch {
          // ignore
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const status =
          err && typeof err === 'object' && 'status' in err
            ? Number((err as { status?: unknown }).status)
            : undefined;
        if (status === 401) {
          setUser(null);
          try {
            window.localStorage.removeItem(ACTIVE_PAGE_STORAGE_KEY);
          } catch {
            // ignore
          }
        }
      })
      .finally(() => {
        if (!cancelled) setAuthRestoring(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!user) return;
    refreshGlobalHeader();
  }, [user, activePage, refreshGlobalHeader]);

  useEffect(() => {
    if (!user) return;
    try {
      window.localStorage.setItem(ACTIVE_PAGE_STORAGE_KEY, activePage);
    } catch {
      // ignore
    }
  }, [user, activePage]);

  // Tampilkan overlay spin loading singkat saat rute berpindah lewat browser back/forward
  const prevPathRef = useRef<string>(location.pathname);
  useEffect(() => {
    if (!user) {
      prevPathRef.current = location.pathname;
      return;
    }
    if (prevPathRef.current !== location.pathname) {
      prevPathRef.current = location.pathname;
      triggerRouteOverlay();
    }
  }, [user, location.pathname, triggerRouteOverlay]);

  const isStsActive = activePeriod?.type === 'STS';
  const isAsasActive = activePeriod?.type === 'ASAS';
  const appTitle = isAsasActive ? 'e-Rapor Mulok' : isStsActive ? 'e-Rapor STS' : 'e-Rapor STS & Mulok';

  useEffect(() => {
    document.title = `${appTitle} — ${schoolHeader.nama_sekolah}`;
  }, [appTitle, schoolHeader.nama_sekolah]);

  // Alihkan otomatis bila pengguna berada di menu yang tidak aktif pada periode berjalan
  useEffect(() => {
    if (!user || !activePeriod) return;
    const isKurikulum = hasRoleClient(user, 'kurikulum', 'admin');
    const isKoordinatorEkskul = hasRoleClient(user, 'koordinator_ekskul', 'admin');
    const isPembinaEkskul =
      hasRoleClient(user, 'pembina_ekskul') || (user.supervisedEkskulIds?.length || 0) > 0;
    const hasMulokTeaching = Boolean(user.hasMulokAssignment);
    const isHomeroomWali = hasRoleClient(user, 'wali_kelas') || user.homeroomClassIds.length > 0;
    const canSeeMulok = isKurikulum || hasMulokTeaching || (isHomeroomWali && allowWaliMulok);
    if (
      isStsActive &&
      (activePage === 'nilai-mulok' ||
        activePage.startsWith('ekskul-') ||
        activePage === 'ekskul-wali' ||
        activePage === 'transkrip-nilai' ||
        activePage.startsWith('transkrip-'))
    ) {
      setActivePage('beranda');
    } else if (!isKurikulum && (activePage === 'transkrip-nilai' || activePage.startsWith('transkrip-'))) {
      setActivePage('beranda');
    } else if (activePage === 'transkrip-nilai') {
      setActivePage('transkrip-cetak');
    } else if (activePage === 'ekskul-pembina') {
      setActivePage('ekskul-daftar');
    } else if (
      isAsasActive &&
      ['ekskul-dashboard', 'ekskul-daftar', 'ekskul-deskripsi'].includes(activePage) &&
      !isKoordinatorEkskul
    ) {
      setActivePage(isPembinaEkskul ? 'ekskul-nilai' : 'beranda');
    } else if (
      isAsasActive &&
      (activePage === 'ekskul-peserta' || activePage === 'ekskul-nilai') &&
      !isKoordinatorEkskul &&
      !isPembinaEkskul
    ) {
      setActivePage('beranda');
    } else if (isAsasActive && activePage === 'nilai-sts') {
      setActivePage('beranda');
    } else if (isAsasActive && activePage === 'nilai-mulok' && !canSeeMulok) {
      setActivePage('beranda');
    }
  }, [user, activePeriod, isStsActive, isAsasActive, activePage, allowWaliMulok]);

  const handleLogout = () => {
    void apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
    navigate('/beranda', { replace: true });
    try {
      window.localStorage.removeItem(ACTIVE_PAGE_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const navItems: NavItem[] = useMemo(() => {
    if (!user) return [];
    const isAdmin = hasRoleClient(user, 'admin');
    const isKurikulum = hasRoleClient(user, 'kurikulum', 'admin');
    const isKoordinatorEkskul = hasRoleClient(user, 'koordinator_ekskul', 'admin') && isAsasActive;
    const isPembinaEkskul =
      (hasRoleClient(user, 'pembina_ekskul') || (user.supervisedEkskulIds?.length || 0) > 0) && isAsasActive;
    // Semua peran selain guru pengampu bertindak sebagai tugas tambahan: tetap dapat input nilai akademik
    const isTeacher = true;
    const hasMulokTeaching = Boolean(user.hasMulokAssignment);
    const isHomeroomWali = hasRoleClient(user, 'wali_kelas') || user.homeroomClassIds.length > 0;
    const isWali = isHomeroomWali || isKurikulum;
    const canSeeMulok = isKurikulum || hasMulokTeaching || (isHomeroomWali && allowWaliMulok);
    const canSeeSts =
      isTeacher && (!isHomeroomWali || isKurikulum || allowWaliSts || user.homeroomClassIds.length > 0);

    const canSeeTranskrip = isAsasActive && isKurikulum;

    return [
      { id: 'beranda', label: 'Beranda', section: 'Utama', icon: Home, visible: true },

      // Penilaian
      { id: 'nilai-sts', label: 'Input Nilai STS', section: 'Penilaian', icon: ClipboardCheck, visible: canSeeSts && !isAsasActive },
      {
        id: 'nilai-mulok',
        label: 'Input Nilai Mulok',
        section: 'Penilaian',
        icon: BookOpen,
        visible: isTeacher && !isStsActive && (!isAsasActive || canSeeMulok),
      },

      // Pengelolaan Kelas (ekskul hanya aktif pada periode ASAS)
      { id: 'kehadiran', label: 'Kehadiran Murid', section: 'Pengelolaan Kelas', icon: CalendarCheck, visible: isWali },
      {
        id: 'ekskul-wali',
        label: 'Ekstrakurikuler',
        section: 'Pengelolaan Kelas',
        icon: Award,
        visible: isWali && isAsasActive,
      },
      { id: 'catatan-wali', label: 'Catatan Wali Kelas', section: 'Pengelolaan Kelas', icon: MessageSquareText, visible: isWali },
      { id: 'rekap-nilai', label: 'Rekap Nilai Kelas', section: 'Pengelolaan Kelas', icon: FileSpreadsheet, visible: isWali },
      {
        id: 'leger-semester',
        label: isAsasActive ? 'Leger & Rekap Semester' : 'Rekap Nilai Semester',
        section: 'Pengelolaan Kelas',
        icon: isAsasActive ? Upload : FileSpreadsheet,
        visible: isWali,
      },
      { id: 'cetak-pdf', label: 'Cetak Rapor', section: 'Pengelolaan Kelas', icon: FileText, visible: isWali },

      // Transkrip Nilai (khusus Admin & Kurikulum saat periode ASAS aktif)
      { id: 'transkrip-cetak', label: 'Cetak Transkrip', section: 'Transkrip Nilai', icon: FileText, visible: canSeeTranskrip },
      { id: 'transkrip-cetak-detail', label: 'Cetak Transkrip Detail', section: 'Transkrip Nilai', icon: Layers, visible: canSeeTranskrip },
      { id: 'transkrip-rekap', label: 'Rekap Nilai Semester', section: 'Transkrip Nilai', icon: FileSpreadsheet, visible: canSeeTranskrip },
      { id: 'transkrip-input', label: 'Input Nilai Manual', section: 'Transkrip Nilai', icon: ClipboardCheck, visible: canSeeTranskrip },
      { id: 'transkrip-upload', label: 'Upload Leger Semester', section: 'Transkrip Nilai', icon: Upload, visible: canSeeTranskrip },
      { id: 'transkrip-ijazah', label: 'Nomor Ijazah & TTL', section: 'Transkrip Nilai', icon: BookOpen, visible: canSeeTranskrip },
      { id: 'transkrip-mapping', label: 'Mapping & Pengaturan', section: 'Transkrip Nilai', icon: Settings, visible: canSeeTranskrip },

      // Ekstrakurikuler (hanya aktif saat periode ASAS aktif)
      { id: 'ekskul-dashboard', label: 'Dashboard Ekskul', section: 'Ekstrakurikuler', icon: BarChart3, visible: isKoordinatorEkskul },
      { id: 'ekskul-daftar', label: 'Daftar Ekskul', section: 'Ekstrakurikuler', icon: Award, visible: isKoordinatorEkskul },
      { id: 'ekskul-deskripsi', label: 'Deskripsi Nilai Ekskul', section: 'Ekstrakurikuler', icon: Sparkles, visible: isKoordinatorEkskul },
      {
        id: 'ekskul-peserta',
        label: 'Peserta Ekskul',
        section: 'Ekstrakurikuler',
        icon: Users,
        visible: isKoordinatorEkskul || isPembinaEkskul,
      },
      {
        id: 'ekskul-nilai',
        label: 'Input Nilai Ekskul',
        section: 'Ekstrakurikuler',
        icon: ListChecks,
        visible: isKoordinatorEkskul || isPembinaEkskul,
      },

      // Data Induk & Akademik
      { id: 'kelas', label: 'Data Kelas', section: 'Data Induk & Akademik', icon: Users, visible: isKurikulum },
      { id: 'siswa', label: 'Data Siswa', section: 'Data Induk & Akademik', icon: GraduationCap, visible: isKurikulum },
      { id: 'guru', label: 'Data Guru', section: 'Data Induk & Akademik', icon: UserCheck, visible: isKurikulum },
      { id: 'mapel', label: 'Mata Pelajaran', section: 'Data Induk & Akademik', icon: BookOpen, visible: isKurikulum },
      { id: 'pembelajaran', label: 'Data Pembelajaran', section: 'Data Induk & Akademik', icon: ClipboardCheck, visible: isKurikulum },
      { id: 'mapping', label: 'Data Mapping Rapor', section: 'Data Induk & Akademik', icon: Layers, visible: isKurikulum },
      { id: 'predikat-kolom', label: 'Predikat & Daftar Nilai', section: 'Data Induk & Akademik', icon: SlidersHorizontal, visible: isKurikulum },
      { id: 'tanggal', label: 'Tanggal Rapor', section: 'Data Induk & Akademik', icon: Calendar, visible: isKurikulum },
      { id: 'pengaturan-cetak', label: 'Pengaturan Cetak', section: 'Data Induk & Akademik', icon: Printer, visible: isKurikulum },

      // Pengaturan Sistem
      { id: 'admin-sekolah', label: 'Data Sekolah', section: 'Pengaturan Sistem', icon: Building2, visible: isAdmin },
      { id: 'admin-aset', label: 'Data Logo & TTD Kepsek', section: 'Pengaturan Sistem', icon: Image, visible: isAdmin },
      { id: 'admin-dapodik', label: 'Koneksi WS & Tarik Data', section: 'Pengaturan Sistem', icon: Database, visible: isAdmin },
      { id: 'admin-akun', label: 'Data Guru & Akun', section: 'Pengaturan Sistem', icon: Shield, visible: isAdmin },
      { id: 'admin-backup', label: 'Backup & Restore DB', section: 'Pengaturan Sistem', icon: HardDrive, visible: isAdmin },

      { id: 'profil', label: 'Profil & Tanda Tangan', section: 'Akun', icon: UserCheck, visible: true },
    ].filter((item) => item.visible);
  }, [user, isStsActive, isAsasActive, allowWaliSts, allowWaliMulok]);

  const currentNav = navItems.find((n) => n.id === activePage) || navItems[0];

  // Otomatis hanya buka accordion induk dari halaman aktif; tutup semua grup lainnya
  useEffect(() => {
    if (!currentNav) return;
    if (currentNav.section === 'Utama') {
      setExpandedGroups({});
      return;
    }
    setExpandedGroups({ [currentNav.section]: true });
  }, [activePage, currentNav?.section]);

  if (authRestoring) {
    return (
      <div className="fixed inset-0 z-[100] bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-6 route-overlay-fade">
        <div className="bg-white border border-emerald-200 rounded-2xl px-8 py-7 shadow-xl flex flex-col items-center gap-3.5">
          <div className="w-11 h-11 rounded-full border-4 border-emerald-100 border-t-[#0c4a36] animate-spin" />
          <div className="text-sm font-semibold text-[#0c4a36]">Memuat aplikasi &amp; memulihkan sesi...</div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        onLoginSuccess={(u) => {
          setUser(u);
          triggerRouteOverlay();
          navigate('/beranda', { replace: true });
        }}
      />
    );
  }

  const sections = Array.from(new Set(navItems.map((i) => i.section)));

  const toggleGroup = (sec: string) => {
    setExpandedGroups((prev) => (prev[sec] ? {} : { [sec]: true }));
  };

  const renderPageElement = (pageId: string) => {
    switch (pageId) {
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
      case 'leger-semester':
        return <HomeroomSemesterLegerPage user={user} onNotify={notify} />;
      case 'cetak-pdf':
        return <PrintReportPage user={user} onNotify={notify} />;
      case 'transkrip-nilai':
      case 'transkrip-cetak':
      case 'transkrip-cetak-detail':
      case 'transkrip-rekap':
      case 'transkrip-input':
      case 'transkrip-upload':
      case 'transkrip-ijazah':
      case 'transkrip-mapping': {
        if (!hasRoleClient(user, 'admin', 'kurikulum')) {
          return <DashboardHome user={user} onNavigate={setActivePage} />;
        }
        const tabMap: Record<string, TranskripTabId> = {
          'transkrip-nilai': 'cetak',
          'transkrip-cetak': 'cetak',
          'transkrip-cetak-detail': 'cetak-detail',
          'transkrip-rekap': 'rekap',
          'transkrip-input': 'input',
          'transkrip-upload': 'upload',
          'transkrip-ijazah': 'ijazah',
          'transkrip-mapping': 'mapping',
        };
        return (
          <TranskripPage
            user={user}
            activeTab={tabMap[pageId] || 'cetak'}
            onNotify={notify}
            onNavigate={setActivePage}
          />
        );
      }
      case 'ekskul-dashboard':
      case 'ekskul-daftar':
      case 'ekskul-deskripsi':
      case 'ekskul-peserta':
      case 'ekskul-nilai':
        return (
          <EkskulPages
            user={user}
            section={
              pageId as
                | 'ekskul-dashboard'
                | 'ekskul-daftar'
                | 'ekskul-deskripsi'
                | 'ekskul-peserta'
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
      case 'pengaturan-cetak':
        return (
          <CurriculumPages
            section={pageId as CurriculumSection}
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
            section={pageId as 'admin-dapodik' | 'admin-sekolah' | 'admin-akun' | 'admin-aset' | 'admin-backup'}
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

  const ROUTE_IDS = [
    'beranda',
    'nilai-sts',
    'nilai-mulok',
    'kehadiran',
    'ekskul-wali',
    'catatan-wali',
    'rekap-nilai',
    'leger-semester',
    'cetak-pdf',
    'transkrip-nilai',
    'transkrip-cetak',
    'transkrip-cetak-detail',
    'transkrip-rekap',
    'transkrip-input',
    'transkrip-upload',
    'transkrip-ijazah',
    'transkrip-mapping',
    'ekskul-dashboard',
    'ekskul-daftar',
    'ekskul-deskripsi',
    'ekskul-peserta',
    'ekskul-nilai',
    'guru',
    'siswa',
    'kelas',
    'pembelajaran',
    'mapel',
    'mapping',
    'predikat-kolom',
    'tanggal',
    'pengaturan-cetak',
    'admin-dapodik',
    'admin-sekolah',
    'admin-akun',
    'admin-aset',
    'admin-backup',
    'profil',
  ];

  const logoSrc = schoolHeader.logo_path ? `/uploads/${schoolHeader.logo_path}` : DEFAULT_SCHOOL_LOGO;

  const SidebarContent = (
    <div className="flex flex-col h-full bg-gradient-to-b from-[#0c4a36] via-[#064e3b] to-[#052e21] border-r border-emerald-950/50 text-emerald-50">
      <div className="px-5 py-4 border-b border-emerald-800/70 bg-[#083828]/80 flex items-center gap-3">
        <img
          src={logoSrc}
          alt="Logo Sekolah"
          referrerPolicy="no-referrer"
          className="w-11 h-11 rounded-lg bg-white object-contain p-1 shadow-sm shrink-0"
        />
        <div className="min-w-0">
          <div className="text-base font-bold truncate text-white">{appTitle}</div>
          <div className="text-[13px] text-amber-300 font-medium truncate">{schoolHeader.nama_sekolah}</div>
        </div>
      </div>

      <nav className="sidebar-scroll flex-1 overflow-y-auto px-3 py-4 space-y-1.5">
        {sections.map((sec) => {
          const groupItems = navItems.filter((i) => i.section === sec);
          if (sec === 'Utama') {
            return (
              <div key={sec} className="space-y-1 pb-2.5 mb-2.5 border-b border-emerald-800/60">
                {groupItems.map((item) => {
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
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-[15px] rounded-lg transition-colors text-left whitespace-nowrap ${
                        active
                          ? 'bg-gradient-to-r from-[#059669] to-[#10b981] text-white font-semibold shadow-sm'
                          : 'text-emerald-100/95 hover:bg-emerald-800/50 hover:text-white'
                      }`}
                    >
                      <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-white' : 'text-amber-300'}`} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            );
          }

          const isExpanded = Boolean(expandedGroups[sec]);
          const hasActiveChild = groupItems.some((item) => item.id === activePage);
          const SectionIcon = SECTION_ICONS[sec] || Layers;

          return (
            <div key={sec} className="pt-0.5">
              <button
                type="button"
                onClick={() => toggleGroup(sec)}
                aria-expanded={isExpanded}
                className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-[14px] font-semibold tracking-wide rounded-lg transition-colors ${
                  hasActiveChild
                    ? 'bg-emerald-800/75 text-amber-300'
                    : 'text-emerald-100/95 hover:bg-emerald-800/45 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <SectionIcon className={`w-[18px] h-[18px] shrink-0 ${hasActiveChild ? 'text-amber-300' : 'text-emerald-300'}`} />
                  <span className="truncate">{sec}</span>
                </span>
                <ChevronDown
                  className={`w-4 h-4 shrink-0 opacity-85 transition-transform duration-300 ease-in-out ${
                    isExpanded ? 'rotate-0' : '-rotate-90'
                  }`}
                />
              </button>

              <div
                className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out ${
                  isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                }`}
              >
                <div className="overflow-hidden">
                  <div className="mt-1 ml-3.5 pl-2.5 border-l border-emerald-700/70 space-y-1 pb-1">
                    {groupItems.map((item) => {
                      const Icon = item.icon;
                      const active = activePage === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          tabIndex={isExpanded ? 0 : -1}
                          onClick={() => {
                            setActivePage(item.id);
                            setMobileMenuOpen(false);
                          }}
                          className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-[14px] rounded-lg transition-colors text-left whitespace-nowrap ${
                            active
                              ? 'bg-gradient-to-r from-[#059669] to-[#10b981] text-white font-semibold shadow-sm'
                              : 'text-emerald-100/90 hover:bg-emerald-800/50 hover:text-white'
                          }`}
                        >
                          <Icon className={`w-[17px] h-[17px] shrink-0 ${active ? 'text-white' : 'text-emerald-300/90'}`} />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </nav>

      <div className="p-4 border-t border-emerald-800/70 bg-[#052e21]/90 space-y-2.5">
        <div>
          <div className="text-[13.5px] font-semibold text-white truncate">
            {formatNamaGelar(user.nama_lengkap, user.gelar)}
          </div>
          <div className="text-xs text-amber-300 font-medium truncate mt-0.5" title={formatUserRolesLabel(user)}>
            {formatUserRolesLabel(user)}
          </div>
        </div>
        <a
          href={`/api/public/panduan/${user.role}`}
          download
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 bg-emerald-800/80 hover:bg-emerald-700 border border-emerald-600/60 text-[13px] font-semibold text-emerald-50 rounded-lg transition-colors whitespace-nowrap"
        >
          <Download className="w-4 h-4 text-amber-300" />
          Unduh Panduan (PDF)
        </a>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 bg-[#dc2626] hover:bg-red-700 text-[13px] font-semibold text-white rounded-lg transition-colors shadow-xs whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 text-white" />
          Keluar
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f3f7f5]">
      {/* Global Route Transition Loading Overlay */}
      {routeLoading && (
        <div
          className="fixed inset-0 z-[90] bg-slate-900/25 backdrop-blur-[1.5px] flex items-center justify-center pointer-events-auto route-overlay-fade"
          aria-live="polite"
          aria-busy="true"
        >
          <div className="bg-white/95 border border-emerald-200 rounded-2xl px-7 py-5 shadow-xl flex flex-col items-center gap-3">
            <div className="w-10 h-10 rounded-full border-4 border-emerald-100 border-t-[#0c4a36] animate-spin" />
            <div className="text-sm font-semibold text-[#0c4a36]">Memuat halaman...</div>
          </div>
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen overflow-hidden transition-[width] duration-200 ease-in-out ${
          sidebarOpen ? 'w-[284px]' : 'w-0'
        }`}
        aria-hidden={!sidebarOpen}
      >
        <div className="w-[284px] h-full">{SidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-[284px] max-w-[85vw] h-full z-10">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b-2 border-[#0c4a36]/15 px-3 sm:px-4 lg:px-5 py-3 flex items-center justify-between gap-4 sticky top-0 z-30 shadow-2xs">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-emerald-200 text-[#0c4a36] hover:bg-emerald-50"
              aria-label="Buka Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={toggleSidebar}
              className="hidden lg:inline-flex items-center justify-center p-2 rounded-lg border border-emerald-200 text-[#0c4a36] hover:bg-emerald-50 transition-colors"
              title={sidebarOpen ? 'Tutup Sidebar' : 'Buka Sidebar'}
              aria-label={sidebarOpen ? 'Tutup Sidebar' : 'Buka Sidebar'}
              aria-expanded={sidebarOpen}
            >
              {sidebarOpen ? <PanelLeftClose className="w-5 h-5" /> : <PanelLeftOpen className="w-5 h-5" />}
            </button>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#059669] truncate">
                {currentNav.section} / {currentNav.label}
              </div>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">{currentNav.label}</h1>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-4 text-xs text-slate-600 shrink-0">
            {activePeriod && (
              <span className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-900">
                Tahun Ajaran <strong className="font-mono-tabular text-[#0c4a36]">{activePeriod.tahun_ajaran}</strong> ·{' '}
                {activePeriod.semester} (<strong className="text-amber-700">{activePeriod.type}</strong>)
              </span>
            )}
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-4 lg:px-4 w-full max-w-full mx-auto">
          <ErrorBoundary key={activePage}>
            <Routes>
              {ROUTE_IDS.map((id) => (
                <Route key={id} path={`/${id}`} element={renderPageElement(id)} />
              ))}
              <Route path="/" element={<Navigate to="/beranda" replace />} />
              <Route path="*" element={<Navigate to="/beranda" replace />} />
            </Routes>
          </ErrorBoundary>
        </main>

        <footer className="px-4 sm:px-6 py-4 border-t border-emerald-200/70 bg-white/70 text-center text-xs text-slate-500">
          <span>&copy; {new Date().getFullYear()} {schoolHeader.nama_sekolah}</span>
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
    </div>
  );
}
