import bcrypt from 'bcryptjs';
import { ClassModel, Period, SemesterType, Student, Subject, TeacherSubject, User, Setting } from './models.js';
import { generateUsername } from './utils.js';

interface DapodikStudentPayload {
  registrasi_id?: string;
  peserta_didik_id: string;
  nisn?: string | null;
  nipd?: string | null;
  nama: string;
  jenis_kelamin?: string;
  rombongan_belajar_id?: string;
  nama_rombel?: string;
  tingkat_pendidikan_id?: string | number;
  tempat_lahir?: string | null;
  tanggal_lahir?: string | null;
}

interface DapodikAnggotaRombelPayload {
  anggota_rombel_id?: string;
  peserta_didik_id: string;
}

interface DapodikPembelajaranRowPayload {
  pembelajaran_id?: string;
  mata_pelajaran_id?: string | number;
  mata_pelajaran_id_str?: string;
  nama_mata_pelajaran?: string;
  ptk_terdaftar_id?: string;
  ptk_id?: string;
  induk_pembelajaran_id?: string | null;
  status_di_kurikulum?: string;
  status_di_kurikulum_str?: string;
}

interface DapodikClassPayload {
  rombongan_belajar_id: string;
  nama: string;
  tingkat_pendidikan_id: string | number;
  semester_id?: string | number;
  jenis_rombel?: string | number;
  jenis_rombel_str?: string;
  ptk_id?: string;
  ptk_id_str?: string;
  anggota_rombel?: DapodikAnggotaRombelPayload[];
  pembelajaran?: DapodikPembelajaranRowPayload[];
}

interface DapodikGtkPayload {
  ptk_id: string;
  ptk_terdaftar_id?: string;
  nama: string;
  nip?: string | null;
  nuptk?: string | null;
  jenis_ptk?: string;
  jenis_ptk_id_str?: string;
  jabatan_ptk_id_str?: string;
}

interface DapodikSekolahPayload {
  sekolah_id?: string;
  nama?: string;
  npsn?: string;
  alamat_jalan?: string;
  rt?: string;
  rw?: string;
  dusun?: string | null;
  desa_kelurahan?: string;
  kecamatan?: string;
  kabupaten_kota?: string;
  provinsi?: string;
  kode_pos?: string;
  nomor_telepon?: string;
  email?: string;
  tahun_ajaran?: string | number;
  tahun_ajaran_id?: string | number;
  tahun_ajaran_id_str?: string;
  semester_id?: string | number;
  semester_id_str?: string;
  semester?: string | number;
  semester_str?: string;
  nama_semester?: string;
}

interface DapodikSubjectPayload {
  kode: string;
  nama: string;
  kelompok: 'A' | 'B' | 'C' | 'Mulok' | '';
  is_mulok?: boolean;
}

interface DapodikPembelajaranPayload {
  ptk_id: string;
  ptk_terdaftar_id?: string;
  kode: string;
  nama?: string;
  rombongan_belajar_id: string;
}

export const SIMULATED_DAPODIK_DATA: {
  classes: DapodikClassPayload[];
  gtk: DapodikGtkPayload[];
  students: DapodikStudentPayload[];
  subjects: DapodikSubjectPayload[];
  pembelajaran: DapodikPembelajaranPayload[];
} = {
  classes: [
    { rombongan_belajar_id: 'dapodik-rombel-7a', nama: 'Kelas 7A', tingkat_pendidikan_id: 7, ptk_id: 'dap-gtk-1' },
    { rombongan_belajar_id: 'dapodik-rombel-7b', nama: 'Kelas 7B', tingkat_pendidikan_id: 7, ptk_id: 'dap-gtk-2' },
    { rombongan_belajar_id: 'dapodik-rombel-8a', nama: 'Kelas 8A', tingkat_pendidikan_id: 8, ptk_id: 'dap-gtk-4' },
  ],
  gtk: [
    { ptk_id: 'dap-gtk-1', nama: 'AGAM ABDILAH SAPUTRA', nip: '199108172019031008', nuptk: '7149769670130043', jenis_ptk: 'Guru Mapel' },
    { ptk_id: 'dap-gtk-2', nama: 'DEWI LESTARI', nip: '198911222014022003', nuptk: '6454767668230022', jenis_ptk: 'Guru Mapel' },
    { ptk_id: 'dap-gtk-3', nama: 'NURUL HIDAYAH', nip: '199003102020122011', nuptk: '3642768669230051', jenis_ptk: 'Guru Mapel' },
    { ptk_id: 'dap-gtk-4', nama: 'HENDRA WIJAYA', nip: '198706152015031002', nuptk: '5947765666130019', jenis_ptk: 'Guru Mapel' },
  ],
  students: [
    { peserta_didik_id: 'dap-s-01', nisn: '0124829101', nipd: '252607001', nama: 'ADITYA PRATAMA', jenis_kelamin: 'L', rombongan_belajar_id: 'dapodik-rombel-7a', nama_rombel: 'Kelas 7A', tingkat_pendidikan_id: 7 },
    { peserta_didik_id: 'dap-s-02', nisn: '0124829102', nipd: '252607002', nama: 'AISYAH PUTRI RAMADHANI', jenis_kelamin: 'P', rombongan_belajar_id: 'dapodik-rombel-7a', nama_rombel: 'Kelas 7A', tingkat_pendidikan_id: 7 },
    { peserta_didik_id: 'dap-s-03', nisn: '0124829103', nipd: '252607003', nama: 'BAGAS KURNIAWAN', jenis_kelamin: 'L', rombongan_belajar_id: 'dapodik-rombel-7a', nama_rombel: 'Kelas 7A', tingkat_pendidikan_id: 7 },
    { peserta_didik_id: 'dap-s-04', nisn: '0124829104', nipd: '252607004', nama: 'CHELSEA ANINDYA', jenis_kelamin: 'P', rombongan_belajar_id: 'dapodik-rombel-7a', nama_rombel: 'Kelas 7A', tingkat_pendidikan_id: 7 },
    { peserta_didik_id: 'dap-s-05', nisn: '0124829105', nipd: '252607005', nama: 'DANISH ARKANANTA', jenis_kelamin: 'L', rombongan_belajar_id: 'dapodik-rombel-7a', nama_rombel: 'Kelas 7A', tingkat_pendidikan_id: 7 },
    { peserta_didik_id: 'dap-s-06', nisn: '0124829106', nipd: '252607006', nama: 'FATIMAH AZZAHRA', jenis_kelamin: 'P', rombongan_belajar_id: 'dapodik-rombel-7a', nama_rombel: 'Kelas 7A', tingkat_pendidikan_id: 7 },
    { peserta_didik_id: 'dap-s-07', nisn: '0124829201', nipd: '252607007', nama: 'GILANG RAMADHAN', jenis_kelamin: 'L', rombongan_belajar_id: 'dapodik-rombel-7b', nama_rombel: 'Kelas 7B', tingkat_pendidikan_id: 7 },
    { peserta_didik_id: 'dap-s-08', nisn: '0124829202', nipd: '252607008', nama: 'HANIFAH ZAHRA', jenis_kelamin: 'P', rombongan_belajar_id: 'dapodik-rombel-7b', nama_rombel: 'Kelas 7B', tingkat_pendidikan_id: 7 },
    { peserta_didik_id: 'dap-s-09', nisn: '0124829203', nipd: '252607009', nama: 'IQBAL MAULANA', jenis_kelamin: 'L', rombongan_belajar_id: 'dapodik-rombel-7b', nama_rombel: 'Kelas 7B', tingkat_pendidikan_id: 7 },
    { peserta_didik_id: 'dap-s-10', nisn: '0124829204', nipd: '252607010', nama: 'KEYSHA SALSABILA', jenis_kelamin: 'P', rombongan_belajar_id: 'dapodik-rombel-7b', nama_rombel: 'Kelas 7B', tingkat_pendidikan_id: 7 },
    { peserta_didik_id: 'dap-s-11', nisn: '0113901001', nipd: '242508001', nama: 'MUHAMMAD RIZKY FAUZAN', jenis_kelamin: 'L', rombongan_belajar_id: 'dapodik-rombel-8a', nama_rombel: 'Kelas 8A', tingkat_pendidikan_id: 8 },
    { peserta_didik_id: 'dap-s-12', nisn: '0113901002', nipd: '242508002', nama: 'NADIRA KHAIRUNNISA', jenis_kelamin: 'P', rombongan_belajar_id: 'dapodik-rombel-8a', nama_rombel: 'Kelas 8A', tingkat_pendidikan_id: 8 },
    { peserta_didik_id: 'dap-s-13', nisn: '0113901003', nipd: '242508003', nama: 'RAFAEL ADRIANSYAH', jenis_kelamin: 'L', rombongan_belajar_id: 'dapodik-rombel-8a', nama_rombel: 'Kelas 8A', tingkat_pendidikan_id: 8 },
    { peserta_didik_id: 'dap-s-14', nisn: '0113901004', nipd: '242508004', nama: 'ZAHIRA PUTRI AULIA', jenis_kelamin: 'P', rombongan_belajar_id: 'dapodik-rombel-8a', nama_rombel: 'Kelas 8A', tingkat_pendidikan_id: 8 },
  ],
  subjects: [
    { kode: 'PAI', nama: 'Pendidikan Agama Islam dan Budi Pekerti', kelompok: '' },
    { kode: 'PPKN', nama: 'Pendidikan Pancasila', kelompok: '' },
    { kode: 'BIND', nama: 'Bahasa Indonesia', kelompok: '' },
    { kode: 'MTK', nama: 'Matematika', kelompok: '' },
    { kode: 'IPA', nama: 'Ilmu Pengetahuan Alam (IPA)', kelompok: '' },
    { kode: 'IPS', nama: 'Ilmu Pengetahuan Sosial (IPS)', kelompok: '' },
    { kode: 'BING', nama: 'Bahasa Inggris', kelompok: '' },
    { kode: 'PJOK', nama: 'Pendidikan Jasmani, Olahraga, dan Kesehatan', kelompok: '' },
    { kode: 'SENI', nama: 'Seni Budaya', kelompok: '' },
    { kode: 'INF', nama: 'Informatika', kelompok: '' },
  ],
  pembelajaran: [
    { ptk_id: 'dap-gtk-1', kode: 'PPKN', rombongan_belajar_id: 'dapodik-rombel-7a' },
    { ptk_id: 'dap-gtk-1', kode: 'BIND', rombongan_belajar_id: 'dapodik-rombel-7a' },
    { ptk_id: 'dap-gtk-1', kode: 'MTK', rombongan_belajar_id: 'dapodik-rombel-7a' },
    { ptk_id: 'dap-gtk-1', kode: 'IPA', rombongan_belajar_id: 'dapodik-rombel-7a' },
    { ptk_id: 'dap-gtk-1', kode: 'IPS', rombongan_belajar_id: 'dapodik-rombel-7a' },
    { ptk_id: 'dap-gtk-1', kode: 'SENI', rombongan_belajar_id: 'dapodik-rombel-7a' },
    { ptk_id: 'dap-gtk-2', kode: 'PPKN', rombongan_belajar_id: 'dapodik-rombel-7b' },
    { ptk_id: 'dap-gtk-2', kode: 'BIND', rombongan_belajar_id: 'dapodik-rombel-7b' },
    { ptk_id: 'dap-gtk-2', kode: 'MTK', rombongan_belajar_id: 'dapodik-rombel-7b' },
    { ptk_id: 'dap-gtk-3', kode: 'PAI', rombongan_belajar_id: 'dapodik-rombel-7a' },
    { ptk_id: 'dap-gtk-3', kode: 'PAI', rombongan_belajar_id: 'dapodik-rombel-7b' },
    { ptk_id: 'dap-gtk-3', kode: 'PAI', rombongan_belajar_id: 'dapodik-rombel-8a' },
    { ptk_id: 'dap-gtk-4', kode: 'PPKN', rombongan_belajar_id: 'dapodik-rombel-8a' },
    { ptk_id: 'dap-gtk-4', kode: 'BIND', rombongan_belajar_id: 'dapodik-rombel-8a' },
    { ptk_id: 'dap-gtk-4', kode: 'MTK', rombongan_belajar_id: 'dapodik-rombel-8a' },
    { ptk_id: 'dap-gtk-4', kode: 'IPA', rombongan_belajar_id: 'dapodik-rombel-8a' },
  ],
};

function cleanStr(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildDapodikBaseUrl(ip: string, port: string): string {
  const raw = cleanStr(ip);
  if (!raw) {
    throw new Error('URL / IP Address Dapodik wajib diisi.');
  }
  const hasExplicitProto = /^https?:\/\//i.test(raw);
  const candidate = hasExplicitProto ? raw : `http://${raw}`;
  try {
    const parsed = new URL(candidate);
    const hostname = parsed.hostname;
    if (!hostname || !/^[a-zA-Z0-9.-]+$/.test(hostname)) {
      throw new Error('Alamat IP/Host Dapodik tidak valid.');
    }
    const effectivePort = parsed.port || cleanStr(port) || '5774';
    const portNum = Number(effectivePort);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      throw new Error('Port Web Service Dapodik tidak valid (1-65535).');
    }
    const proto = parsed.protocol === 'https:' ? 'https' : 'http';
    return `${proto}://${hostname}:${portNum}`;
  } catch (err) {
    if (err instanceof Error && err.message.includes('Dapodik')) throw err;
    throw new Error('Format URL / IP Address Dapodik tidak valid (contoh: http://127.0.0.1:5774).');
  }
}

async function fetchWithLocalhostFallback(url: URL, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url.toString(), init);
  } catch (err) {
    if (url.hostname.toLowerCase() === 'localhost') {
      const ipv4Url = new URL(url.toString());
      ipv4Url.hostname = '127.0.0.1';
      return await fetch(ipv4Url.toString(), init);
    }
    throw err;
  }
}

function parseDapodikJsonSafe(rawText: string): unknown {
  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned);
  } catch {
    const firstObj = cleaned.indexOf('{');
    const firstArr = cleaned.indexOf('[');
    const startIdx =
      firstObj === -1 ? firstArr : firstArr === -1 ? firstObj : Math.min(firstObj, firstArr);
    const lastObj = cleaned.lastIndexOf('}');
    const lastArr = cleaned.lastIndexOf(']');
    const endIdx = Math.max(lastObj, lastArr);
    if (startIdx !== -1 && endIdx > startIdx) {
      try {
        return JSON.parse(cleaned.slice(startIdx, endIdx + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function fetchDapodikRaw(
  baseUrl: string,
  endpoint: string,
  token: string,
  npsn: string,
  params?: { start?: number; limit?: number }
): Promise<unknown> {
  const url = new URL(`/WebService/${endpoint}`, baseUrl);
  if (npsn) url.searchParams.set('npsn', npsn);
  if (typeof params?.start === 'number') url.searchParams.set('start', String(params.start));
  if (typeof params?.limit === 'number') url.searchParams.set('limit', String(params.limit));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token.trim()) {
      headers.Authorization = `Bearer ${token.trim()}`;
    }
    const response = await fetchWithLocalhostFallback(url, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    const rawText = await response.text();
    const parsed = parseDapodikJsonSafe(rawText);

    if (!response.ok) {
      const remoteMsg =
        parsed && typeof parsed === 'object' && 'message' in parsed && typeof (parsed as { message?: unknown }).message === 'string'
          ? (parsed as { message: string }).message.trim()
          : '';
      console.error(`[DAPODIK HTTP ${response.status}] ${url.toString()} -> ${rawText.slice(0, 400)}`);
      if (response.status === 500) {
        throw new Error(
          `Server Dapodik (${url.host}) mengembalikan status 500 pada ${endpoint}${remoteMsg ? `: ${remoteMsg}` : ''}. Pastikan NPSN (${npsn || '-'}) & Token benar, aplikasi Dapodik terbuka/tidak sedang sinkronisasi, dan coba restart layanan Dapodik.`
        );
      }
      throw new Error(
        `Dapodik merespons status ${response.status} pada ${endpoint}${remoteMsg ? `: ${remoteMsg}` : ''}.`
      );
    }

    if (parsed === null) {
      console.error(`[DAPODIK INVALID JSON] ${url.toString()} -> ${rawText.slice(0, 400)}`);
      throw new Error(`Respons Dapodik pada ${endpoint} bukan format JSON yang valid.`);
    }

    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      'success' in parsed &&
      (parsed as { success?: unknown }).success === false
    ) {
      const remoteMsg =
        'message' in parsed && typeof (parsed as { message?: unknown }).message === 'string'
          ? (parsed as { message: string }).message.trim()
          : 'Permintaan ditolak oleh Web Service Dapodik.';
      throw new Error(`Dapodik (${endpoint}): ${remoteMsg}`);
    }

    return parsed;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Koneksi ke Dapodik pada ${endpoint} timeout (melebihi 60 detik).`);
    }
    const cause = (err as { cause?: { code?: string; message?: string } } | null)?.cause;
    if (err instanceof Error && cause && (cause.code || cause.message)) {
      const detail = [cause.code, cause.message].filter(Boolean).join(' - ');
      throw new Error(`Gagal menghubungi ${url.origin} (${endpoint}): ${detail}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchDapodikSingleObjectWithMeta<T>(
  baseUrl: string,
  endpoint: string,
  token: string,
  npsn: string
): Promise<{ item: T | null; meta: Record<string, unknown> | null }> {
  const data = (await fetchDapodikRaw(baseUrl, endpoint, token, npsn)) as
    | ({ rows?: T | T[] } & Record<string, unknown>)
    | T[]
    | T
    | null;
  if (!data) return { item: null, meta: null };
  if (Array.isArray(data)) return { item: data[0] ?? null, meta: null };
  if (typeof data === 'object' && 'rows' in data && data.rows) {
    const item = Array.isArray(data.rows) ? data.rows[0] ?? null : data.rows;
    return { item, meta: data as Record<string, unknown> };
  }
  return { item: data as T, meta: data as Record<string, unknown> };
}

function parseAcademicYearValue(raw: unknown): string | null {
  const str = cleanStr(raw);
  if (!str) return null;
  const slashMatch = str.match(/(\d{4})\s*\/\s*(\d{4})/);
  if (slashMatch) {
    return `${slashMatch[1]}/${slashMatch[2]}`;
  }
  const semIdMatch = str.match(/^(\d{4})[12]$/);
  if (semIdMatch) {
    const startYear = Number(semIdMatch[1]);
    if (startYear >= 2000 && startYear <= 2100) {
      return `${startYear}/${startYear + 1}`;
    }
  }
  const yearOnlyMatch = str.match(/^(\d{4})$/);
  if (yearOnlyMatch) {
    const startYear = Number(yearOnlyMatch[1]);
    if (startYear >= 2000 && startYear <= 2100) {
      return `${startYear}/${startYear + 1}`;
    }
  }
  return null;
}

function parseSemesterValue(raw: unknown): SemesterType | null {
  const str = cleanStr(raw).toLowerCase();
  if (!str) return null;
  if (str.includes('genap')) return 'Genap';
  if (str.includes('ganjil')) return 'Ganjil';
  const semIdMatch = str.match(/^\d{4}([12])$/);
  if (semIdMatch) {
    return semIdMatch[1] === '2' ? 'Genap' : 'Ganjil';
  }
  if (str === '2') return 'Genap';
  if (str === '1') return 'Ganjil';
  return null;
}

function getDefaultCurrentAcademicPeriod(): { tahunAjaran: string; semester: SemesterType } {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  if (month >= 7) {
    return { tahunAjaran: `${year}/${year + 1}`, semester: 'Ganjil' };
  }
  return { tahunAjaran: `${year - 1}/${year}`, semester: 'Genap' };
}

function extractDapodikAcademicPeriod(
  sources: Array<Record<string, unknown> | null | undefined>
): { tahunAjaran: string; semester: SemesterType; detectedFromDapodik: boolean } {
  let detectedYear: string | null = null;
  let detectedSemester: SemesterType | null = null;

  const yearKeys = [
    'tahun_ajaran',
    'tahun_ajaran_id_str',
    'semester_id_str',
    'nama_semester',
    'tahun_ajaran_id',
    'semester_id',
  ];
  const semKeys = [
    'semester_str',
    'semester',
    'semester_id_str',
    'nama_semester',
    'semester_id',
  ];

  for (const src of sources) {
    if (!src || typeof src !== 'object') continue;
    if (!detectedYear) {
      for (const k of yearKeys) {
        const parsed = parseAcademicYearValue(src[k]);
        if (parsed) {
          detectedYear = parsed;
          break;
        }
      }
    }
    if (!detectedSemester) {
      for (const k of semKeys) {
        const parsed = parseSemesterValue(src[k]);
        if (parsed) {
          detectedSemester = parsed;
          break;
        }
      }
    }
  }

  const fallback = getDefaultCurrentAcademicPeriod();
  return {
    tahunAjaran: detectedYear || fallback.tahunAjaran,
    semester: detectedSemester || fallback.semester,
    detectedFromDapodik: Boolean(detectedYear || detectedSemester),
  };
}

async function ensureFourPeriodsFromDapodik(
  tahunAjaran: string,
  activeSemester: SemesterType,
  isFreshSync: boolean
): Promise<void> {
  if (isFreshSync) {
    await Period.deleteMany({});
  }

  const combos: Array<{ semester: SemesterType; type: 'STS' | 'ASAS' }> = [
    { semester: 'Ganjil', type: 'STS' },
    { semester: 'Ganjil', type: 'ASAS' },
    { semester: 'Genap', type: 'STS' },
    { semester: 'Genap', type: 'ASAS' },
  ];

  const existingForYear = await Period.find({ tahun_ajaran: tahunAjaran });
  const currentlyActiveInTargetSemester = existingForYear.find(
    (p) => p.semester === activeSemester && p.is_active
  );
  const preferredType: 'STS' | 'ASAS' = currentlyActiveInTargetSemester?.type === 'ASAS' ? 'ASAS' : 'STS';

  await Period.updateMany({}, { $set: { is_active: false } });

  for (const combo of combos) {
    const shouldBeActive = combo.semester === activeSemester && combo.type === preferredType;
    const found = await Period.findOne({
      tahun_ajaran: tahunAjaran,
      semester: combo.semester,
      type: combo.type,
    });
    if (found) {
      if (found.is_active !== shouldBeActive) {
        found.is_active = shouldBeActive;
        await found.save();
      }
    } else {
      await Period.create({
        tahun_ajaran: tahunAjaran,
        semester: combo.semester,
        type: combo.type,
        titimangsa: '',
        is_active: shouldBeActive,
      });
    }
  }
}

async function fetchDapodikPaginated<T>(
  baseUrl: string,
  endpoint: string,
  token: string,
  npsn: string,
  getKey: (item: T) => string,
  onPageProgress?: (loaded: number, total: number) => void
): Promise<T[]> {
  const collected: T[] = [];
  const seenKeys = new Set<string>();
  let start = 0;
  let pageLimit: number | undefined = undefined;
  const maxPages = 200;

  for (let page = 0; page < maxPages; page++) {
    let rawData: unknown;
    const queryParams =
      page === 0
        ? undefined
        : pageLimit
          ? { start, limit: pageLimit }
          : { start };

    try {
      rawData = await fetchDapodikRaw(baseUrl, endpoint, token, npsn, queryParams);
    } catch (err) {
      // Beberapa versi Web Service Dapodik error 500 jika diberi parameter limit; coba ulang hanya dengan start
      if (page > 0 && pageLimit) {
        pageLimit = undefined;
        rawData = await fetchDapodikRaw(baseUrl, endpoint, token, npsn, { start });
      } else {
        throw err;
      }
    }

    const data = rawData as { results?: number; limit?: number; rows?: T[] } | T[];

    if (Array.isArray(data)) {
      onPageProgress?.(data.length, data.length);
      return data;
    }

    const pageRows = Array.isArray(data?.rows) ? data.rows : [];
    const totalResults = typeof data?.results === 'number' ? data.results : pageRows.length;
    if (page === 0 && typeof data?.limit === 'number' && data.limit > 0) {
      pageLimit = data.limit;
    } else if (page === 0 && pageRows.length > 0) {
      pageLimit = pageRows.length;
    }

    let addedThisPage = 0;
    for (const row of pageRows) {
      const key = getKey(row);
      if (key) {
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
      }
      collected.push(row);
      addedThisPage++;
    }

    onPageProgress?.(collected.length, totalResults);

    if (pageRows.length === 0 || addedThisPage === 0 || collected.length >= totalResults) {
      break;
    }
    start += pageRows.length;
    await sleep(75);
  }

  return collected;
}

function formatDapodikSchoolAddress(s: DapodikSekolahPayload): string {
  const parts: string[] = [];
  if (cleanStr(s.alamat_jalan)) parts.push(cleanStr(s.alamat_jalan));
  const rt = cleanStr(s.rt);
  const rw = cleanStr(s.rw);
  if (rt || rw) parts.push(`RT ${rt || '-'}/RW ${rw || '-'}`);
  if (cleanStr(s.desa_kelurahan)) parts.push(cleanStr(s.desa_kelurahan));
  if (cleanStr(s.kecamatan)) parts.push(cleanStr(s.kecamatan));
  if (cleanStr(s.kabupaten_kota)) parts.push(cleanStr(s.kabupaten_kota));
  if (cleanStr(s.provinsi)) parts.push(cleanStr(s.provinsi));
  if (cleanStr(s.kode_pos)) parts.push(cleanStr(s.kode_pos));
  return parts.join(', ');
}

export type DapodikPullMode = 'fresh' | 'sync';
export type DapodikModuleId = 'getSekolah' | 'getGtk' | 'getPesertaDidik' | 'getRombonganBelajar';

export interface DapodikProgressUpdate {
  stepId: 'clear' | DapodikModuleId | 'save';
  status: 'pending' | 'running' | 'done' | 'error';
  progress?: number;
  detail?: string;
}

export interface DapodikSyncResult {
  mode: 'live' | 'simulator';
  syncType: DapodikPullMode;
  modules: DapodikModuleId[];
  tahunAjaran?: string;
  semesterAktif?: SemesterType;
  guruDitambah: number;
  guruDiperbarui: number;
  kelasDitambah: number;
  kelasDiperbarui: number;
  muridDitambah: number;
  muridDiperbarui: number;
  mapelDitambah: number;
  pembelajaranDitambah: number;
  pesan: string;
}

export async function pullFromDapodik(options?: {
  forceSimulator?: boolean;
  syncType?: DapodikPullMode;
  modules?: DapodikModuleId[];
  onProgress?: (update: DapodikProgressUpdate) => void;
}): Promise<DapodikSyncResult> {
  const isProd = process.env.NODE_ENV === 'production';
  const syncType: DapodikPullMode = options?.syncType === 'fresh' ? 'fresh' : 'sync';
  const defaultOrder: DapodikModuleId[] = [
    'getSekolah',
    'getGtk',
    'getPesertaDidik',
    'getRombonganBelajar',
  ];
  const targetModules: DapodikModuleId[] =
    Array.isArray(options?.modules) && options.modules.length > 0
      ? options.modules
      : defaultOrder;
  const emit = options?.onProgress;

  const settings = await Setting.findOne();
  if (!settings) {
    throw new Error('Pengaturan sekolah belum diinisialisasi.');
  }

  const useSim = isProd
    ? false
    : typeof options?.forceSimulator === 'boolean'
      ? options.forceSimulator
      : Boolean(settings.dapodik_use_simulator);

  let baseUrl = '';
  let token = '';
  let npsn = '';

  if (!useSim) {
    const rawIp = cleanStr(settings.dapodik_ip);
    token = cleanStr(settings.dapodik_token);
    npsn = cleanStr(settings.npsn);
    if (!rawIp || !token) {
      const msg = 'Gagal: URL Dapodik atau Token Bearer wajib diisi!';
      emit?.({ stepId: targetModules[0], status: 'error', progress: 100, detail: msg });
      throw new Error(msg);
    }
    if (!npsn) {
      const msg = 'Gagal: NPSN Sekolah wajib diisi sebelum sinkronisasi!';
      emit?.({ stepId: targetModules[0], status: 'error', progress: 100, detail: msg });
      throw new Error(msg);
    }
    try {
      baseUrl = buildDapodikBaseUrl(rawIp, settings.dapodik_port);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'URL Dapodik tidak valid.';
      emit?.({ stepId: targetModules[0], status: 'error', progress: 100, detail: msg });
      throw new Error(msg);
    }
  }

  console.log('[DAPODIK SYNC START]', {
    mode: useSim ? 'simulator' : 'live',
    syncType,
    modules: targetModules,
    baseUrl: useSim ? 'simulator' : baseUrl,
    npsn: useSim ? 'simulator' : npsn,
  });

  const defaultPass = settings.default_password || 'erapor123';
  const defaultHash = await bcrypt.hash(defaultPass, 10);

  if (syncType === 'fresh') {
    emit?.({
      stepId: 'clear',
      status: 'running',
      progress: 35,
      detail: 'Mengosongkan data awal (Murid, Guru & Akun, Kelas, Mapel, Pembelajaran)...',
    });
    await Promise.all([
      Student.deleteMany({}),
      TeacherSubject.deleteMany({}),
      Subject.deleteMany({}),
      ClassModel.deleteMany({}),
      User.deleteMany({ role: { $ne: 'admin' } }),
    ]);
    emit?.({ stepId: 'clear', status: 'done', progress: 100, detail: 'Database awal dikosongkan' });
  }

  let guruDitambah = 0;
  let guruDiperbarui = 0;
  let kelasDitambah = 0;
  let kelasDiperbarui = 0;
  let muridDitambah = 0;
  let muridDiperbarui = 0;
  let mapelDitambah = 0;
  let pembelajaranDitambah = 0;
  let syncedTahunAjaran: string | undefined;
  let syncedSemesterAktif: SemesterType | undefined;
  let periodDetectedFromDapodik = false;

  // Lookup maps maintained across modules & enriched from DB
  const ptkToUserId = new Map<string, string>();
  const nameToUserId = new Map<string, string>();
  const dapodikClassMap = new Map<string, string>();
  const namaRombelToClassId = new Map<string, string>();
  const studentToRombelMap = new Map<string, string>();

  // Pre-seed maps from existing DB so partial module sync works standalone
  const [existingUsers, existingClasses] = await Promise.all([
    User.find({}).select('_id username nama_lengkap'),
    ClassModel.find({}).select('_id nama_kelas dapodik_id'),
  ]);
  for (const u of existingUsers) {
    if (u.username) nameToUserId.set(u.username, String(u._id));
    if (u.nama_lengkap) nameToUserId.set(generateUsername(u.nama_lengkap), String(u._id));
  }
  for (const c of existingClasses) {
    if (c.dapodik_id) dapodikClassMap.set(c.dapodik_id, String(c._id));
    if (c.nama_kelas) namaRombelToClassId.set(c.nama_kelas.toLowerCase(), String(c._id));
  }

  // Helper: save GTK rows
  const syncGtkRows = async (gtkRows: DapodikGtkPayload[]) => {
    for (const g of gtkRows) {
      const namaGtk = cleanStr(g.nama);
      if (!namaGtk) continue;
      const username = generateUsername(namaGtk);
      if (!username) continue;
      const nipStr = cleanStr(g.nip);
      const nuptkStr = cleanStr(g.nuptk);
      const ptkId = cleanStr(g.ptk_id);
      const ptkTerdaftarId = cleanStr(g.ptk_terdaftar_id);

      const existing = await User.findOne({ username });
      if (existing) {
        if (!existing.nip && nipStr) existing.nip = nipStr;
        if (!existing.nuptk && nuptkStr) existing.nuptk = nuptkStr;
        existing.is_dapodik = true;
        await existing.save();
        if (ptkId) ptkToUserId.set(ptkId, String(existing._id));
        if (ptkTerdaftarId) ptkToUserId.set(ptkTerdaftarId, String(existing._id));
        nameToUserId.set(username, String(existing._id));
        guruDiperbarui++;
      } else {
        const jenisStr = (
          cleanStr(g.jenis_ptk_id_str) ||
          cleanStr(g.jenis_ptk) ||
          cleanStr(g.jabatan_ptk_id_str)
        ).toLowerCase();
        const role = jenisStr.includes('kelas') ? 'wali_kelas' : 'guru';
        const created = await User.create({
          username,
          password: defaultHash,
          role,
          nama_lengkap: namaGtk.toUpperCase(),
          nip: nipStr,
          nuptk: nuptkStr,
          gelar: '',
          is_dapodik: true,
          is_active: true,
        });
        if (ptkId) ptkToUserId.set(ptkId, String(created._id));
        if (ptkTerdaftarId) ptkToUserId.set(ptkTerdaftarId, String(created._id));
        nameToUserId.set(username, String(created._id));
        guruDitambah++;
      }
    }
  };

  // Helper: save Student rows (auto-creating missing ClassModel from nama_rombel if getPesertaDidik runs before getRombonganBelajar)
  const syncStudentRows = async (studentRows: DapodikStudentPayload[]) => {
    for (const s of studentRows) {
      const namaStudent = cleanStr(s.nama);
      if (!namaStudent) continue;
      const pdId = cleanStr(s.peserta_didik_id) || cleanStr(s.registrasi_id);
      const rombelId =
        cleanStr(s.rombongan_belajar_id) ||
        (pdId ? studentToRombelMap.get(pdId) || '' : '');
      const namaRombel = cleanStr(s.nama_rombel);

      let kelasId =
        (rombelId ? dapodikClassMap.get(rombelId) : undefined) ||
        (namaRombel ? namaRombelToClassId.get(namaRombel.toLowerCase()) : undefined);

      if (!kelasId && (rombelId || namaRombel)) {
        const createdCls = await ClassModel.create({
          nama_kelas: namaRombel || `Rombel ${rombelId.slice(0, 6)}`,
          tingkat: Number(s.tingkat_pendidikan_id) || 7,
          wali_kelas_id: null,
          dapodik_id: rombelId || '',
          is_active: true,
        });
        kelasId = String(createdCls._id);
        if (rombelId) dapodikClassMap.set(rombelId, kelasId);
        if (createdCls.nama_kelas) {
          namaRombelToClassId.set(createdCls.nama_kelas.toLowerCase(), kelasId);
        }
        kelasDitambah++;
      }
      if (!kelasId) continue;

      const cleanNisn = cleanStr(s.nisn);
      const cleanNis = cleanStr(s.nipd);
      const studentOrFilter: Array<Record<string, unknown>> = [];
      if (pdId) studentOrFilter.push({ dapodik_id: pdId });
      if (cleanNisn) studentOrFilter.push({ nisn: cleanNisn });
      if (cleanNis) studentOrFilter.push({ nis: cleanNis });

      const existing =
        studentOrFilter.length > 0 ? await Student.findOne({ $or: studentOrFilter }) : null;

      const rawTempatLahir = cleanStr(s.tempat_lahir);
      const rawTanggalLahir = cleanStr(s.tanggal_lahir);
      const formatBirthDateId = (raw: string): string => {
        if (!raw) return '';
        const m = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (!m) return raw;
        const months = [
          'JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI',
          'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER',
        ];
        const day = m[3].padStart(2, '0');
        const monthIdx = Number(m[2]) - 1;
        const monthName = months[monthIdx] || m[2];
        return `${day} ${monthName} ${m[1]}`;
      };
      const formattedTglLahir = formatBirthDateId(rawTanggalLahir);

      if (existing) {
        if (!existing.dapodik_id && pdId) existing.dapodik_id = pdId;
        if (!existing.nis && cleanNis) existing.nis = cleanNis;
        if (!existing.nisn && cleanNisn) existing.nisn = cleanNisn;
        if (!String(existing.tempat_lahir || '').trim() && rawTempatLahir) {
          existing.tempat_lahir = rawTempatLahir.toUpperCase();
        }
        if (!String(existing.tanggal_lahir || '').trim() && formattedTglLahir) {
          existing.tanggal_lahir = formattedTglLahir;
        }
        if (String(existing.kelas_id) !== kelasId) {
          existing.kelas_id = kelasId as unknown as typeof existing.kelas_id;
        }
        await existing.save();
        muridDiperbarui++;
      } else {
        await Student.create({
          nisn: cleanNisn,
          nis: cleanNis,
          nama: namaStudent.toUpperCase(),
          jk: cleanStr(s.jenis_kelamin).toUpperCase() === 'P' ? 'P' : 'L',
          tempat_lahir: rawTempatLahir.toUpperCase(),
          tanggal_lahir: formattedTglLahir,
          kelas_id: kelasId,
          dapodik_id: pdId,
          is_active: true,
        });
        muridDitambah++;
      }
    }
  };

  // Helper: save Rombel, Subjects, and Pembelajaran
  const syncRombelRows = async (
    classRows: DapodikClassPayload[],
    subjectRows: DapodikSubjectPayload[],
    pembelajaranRows: DapodikPembelajaranPayload[]
  ) => {
    for (const c of classRows) {
      const namaKelas = cleanStr(c.nama);
      if (!namaKelas) continue;
      const rombelId = cleanStr(c.rombongan_belajar_id);
      const classOrFilter: Array<Record<string, unknown>> = [{ nama_kelas: namaKelas }];
      if (rombelId) classOrFilter.unshift({ dapodik_id: rombelId });
      let cls = await ClassModel.findOne({ $or: classOrFilter });

      const ptkId = cleanStr(c.ptk_id);
      const ptkName = cleanStr(c.ptk_id_str);
      const waliId =
        (ptkId ? ptkToUserId.get(ptkId) : undefined) ||
        (ptkName ? nameToUserId.get(generateUsername(ptkName)) : undefined) ||
        null;
      const tingkatNum = Number(c.tingkat_pendidikan_id) || 7;

      if (cls) {
        if (!cls.dapodik_id && rombelId) cls.dapodik_id = rombelId;
        if (!cls.wali_kelas_id && waliId) cls.wali_kelas_id = waliId as unknown as typeof cls.wali_kelas_id;
        await cls.save();
        if (rombelId) dapodikClassMap.set(rombelId, String(cls._id));
        namaRombelToClassId.set(namaKelas.toLowerCase(), String(cls._id));
        kelasDiperbarui++;
      } else {
        cls = await ClassModel.create({
          nama_kelas: namaKelas,
          tingkat: tingkatNum,
          wali_kelas_id: waliId,
          dapodik_id: rombelId,
          is_active: true,
        });
        if (rombelId) dapodikClassMap.set(rombelId, String(cls._id));
        namaRombelToClassId.set(namaKelas.toLowerCase(), String(cls._id));
        kelasDitambah++;
      }

      if (rombelId && Array.isArray(c.anggota_rombel)) {
        for (const ang of c.anggota_rombel) {
          const angPdId = cleanStr(ang?.peserta_didik_id);
          if (angPdId) {
            studentToRombelMap.set(angPdId, rombelId);
          }
        }
      }
    }

    const kodeToSubjectId = new Map<string, string>();
    const existingCount = await Subject.countDocuments();
    for (const [idx, sub] of subjectRows.entries()) {
      const escapedNama = sub.nama.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      let subjDoc = await Subject.findOne({
        $or: [
          { kode_mapel: sub.kode },
          { nama_mapel: new RegExp(`^${escapedNama}$`, 'i') },
        ],
      });
      if (!subjDoc) {
        subjDoc = await Subject.create({
          nama_mapel: sub.nama,
          kode_mapel: sub.kode,
          kelompok: sub.kelompok,
          is_mulok: Boolean(sub.is_mulok),
          kkm: 75,
          format_nilai: 'angka',
          urutan: existingCount + idx + 1,
          is_dapodik: true,
          is_active: true,
        });
        mapelDitambah++;
      }
      kodeToSubjectId.set(sub.kode, String(subjDoc._id));
    }

    for (const pem of pembelajaranRows) {
      const guruId =
        ptkToUserId.get(pem.ptk_id) ||
        (pem.ptk_terdaftar_id ? ptkToUserId.get(pem.ptk_terdaftar_id) : undefined) ||
        (pem.nama ? nameToUserId.get(generateUsername(pem.nama)) : undefined);
      const mapelId = kodeToSubjectId.get(pem.kode);
      const kelasId = dapodikClassMap.get(pem.rombongan_belajar_id);
      if (!guruId || !mapelId || !kelasId) continue;

      const existing = await TeacherSubject.findOne({
        guru_id: guruId,
        mapel_id: mapelId,
        kelas_id: kelasId,
      });
      if (!existing) {
        await TeacherSubject.create({
          guru_id: guruId,
          mapel_id: mapelId,
          kelas_id: kelasId,
          is_dapodik: true,
        });
        pembelajaranDitambah++;
      }
    }
  };

  for (const mod of targetModules) {
    if (mod === 'getSekolah') {
      emit?.({
        stepId: 'getSekolah',
        status: 'running',
        progress: 20,
        detail: useSim ? 'Menghubungi Simulator Profil Sekolah...' : `Menghubungi ${baseUrl}/WebService/getSekolah...`,
      });
      if (useSim) {
        await sleep(160);
        emit?.({ stepId: 'getSekolah', status: 'running', progress: 75, detail: 'Memverifikasi profil sekolah & tahun ajaran...' });
        const simPeriod = getDefaultCurrentAcademicPeriod();
        syncedTahunAjaran = simPeriod.tahunAjaran;
        syncedSemesterAktif = simPeriod.semester;
        periodDetectedFromDapodik = true;
        await ensureFourPeriodsFromDapodik(simPeriod.tahunAjaran, simPeriod.semester, syncType === 'fresh');
        await sleep(140);
        emit?.({
          stepId: 'getSekolah',
          status: 'done',
          progress: 100,
          detail: `Berhasil: ${settings.nama_sekolah || 'Profil Sekolah'} · TA ${simPeriod.tahunAjaran} (${simPeriod.semester})`,
        });
      } else {
        try {
          const { item: sekolahResult, meta: sekolahMeta } =
            await fetchDapodikSingleObjectWithMeta<DapodikSekolahPayload>(
              baseUrl,
              'getSekolah',
              token,
              npsn
            );
          emit?.({ stepId: 'getSekolah', status: 'running', progress: 80, detail: 'Menyimpan profil sekolah & periode aktif...' });
          if (sekolahResult) {
            if (cleanStr(sekolahResult.nama)) settings.nama_sekolah = cleanStr(sekolahResult.nama);
            if (cleanStr(sekolahResult.npsn)) settings.npsn = cleanStr(sekolahResult.npsn);
            const formattedAddr = formatDapodikSchoolAddress(sekolahResult);
            if (formattedAddr) settings.alamat = formattedAddr;
            if (cleanStr(sekolahResult.nomor_telepon)) settings.kontak = cleanStr(sekolahResult.nomor_telepon);
            if (cleanStr(sekolahResult.email)) settings.email_sekolah = cleanStr(sekolahResult.email);
            await settings.save();
          }

          const extracted = extractDapodikAcademicPeriod([
            sekolahResult as unknown as Record<string, unknown> | null,
            sekolahMeta,
          ]);
          syncedTahunAjaran = extracted.tahunAjaran;
          syncedSemesterAktif = extracted.semester;
          periodDetectedFromDapodik = extracted.detectedFromDapodik;

          console.log('[DAPODIK SEKOLAH PERIOD]', {
            rawTahunAjaran: sekolahResult?.tahun_ajaran ?? sekolahResult?.tahun_ajaran_id ?? sekolahMeta?.tahun_ajaran_id,
            rawSemesterId: sekolahResult?.semester_id ?? sekolahResult?.semester ?? sekolahMeta?.semester_id,
            resolvedTahunAjaran: syncedTahunAjaran,
            resolvedSemester: syncedSemesterAktif,
            detectedFromDapodik: periodDetectedFromDapodik,
          });

          await ensureFourPeriodsFromDapodik(
            syncedTahunAjaran,
            syncedSemesterAktif,
            syncType === 'fresh'
          );

          emit?.({
            stepId: 'getSekolah',
            status: 'done',
            progress: 100,
            detail: `${sekolahResult?.nama ? `Berhasil: ${cleanStr(sekolahResult.nama)}` : 'Profil sekolah disinkronkan'} · TA ${syncedTahunAjaran} (${syncedSemesterAktif})`,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Gagal menarik profil sekolah';
          emit?.({ stepId: 'getSekolah', status: 'error', progress: 100, detail: msg });
          throw err;
        }
      }
    }

    if (mod === 'getGtk') {
      emit?.({ stepId: 'getGtk', status: 'running', progress: 10, detail: 'Mengambil data GTK...' });
      if (useSim) {
        await sleep(140);
        emit?.({ stepId: 'getGtk', status: 'running', progress: 55, detail: `${SIMULATED_DAPODIK_DATA.gtk.length} data GTK ditemukan...` });
        await syncGtkRows(SIMULATED_DAPODIK_DATA.gtk);
        await sleep(120);
        emit?.({
          stepId: 'getGtk',
          status: 'done',
          progress: 100,
          detail: `Berhasil: ${SIMULATED_DAPODIK_DATA.gtk.length} data GTK disinkronkan`,
        });
      } else {
        try {
          const gtkRes = await fetchDapodikPaginated<DapodikGtkPayload>(
            baseUrl,
            'getGtk',
            token,
            npsn,
            (g) => cleanStr(g.ptk_id) || cleanStr(g.ptk_terdaftar_id) || cleanStr(g.nama),
            (loaded, total) => {
              const pct = Math.min(90, Math.max(15, Math.round((loaded / Math.max(total, 1)) * 85) + 10));
              emit?.({
                stepId: 'getGtk',
                status: 'running',
                progress: pct,
                detail: `Mengambil data GTK (${loaded} / ${total})...`,
              });
            }
          );
          emit?.({ stepId: 'getGtk', status: 'running', progress: 94, detail: 'Menyimpan data GTK & akun...' });
          await syncGtkRows(gtkRes);
          emit?.({
            stepId: 'getGtk',
            status: 'done',
            progress: 100,
            detail: `Berhasil: ${gtkRes.length} data GTK disinkronkan`,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Gagal menarik data GTK';
          emit?.({ stepId: 'getGtk', status: 'error', progress: 100, detail: msg });
          throw err;
        }
      }
    }

    if (mod === 'getPesertaDidik') {
      emit?.({ stepId: 'getPesertaDidik', status: 'running', progress: 10, detail: 'Mengambil data murid...' });
      if (useSim) {
        await sleep(160);
        emit?.({
          stepId: 'getPesertaDidik',
          status: 'running',
          progress: 60,
          detail: `${SIMULATED_DAPODIK_DATA.students.length} data murid ditemukan...`,
        });
        await syncStudentRows(SIMULATED_DAPODIK_DATA.students);
        await sleep(120);
        emit?.({
          stepId: 'getPesertaDidik',
          status: 'done',
          progress: 100,
          detail: `Berhasil: ${SIMULATED_DAPODIK_DATA.students.length} data murid disinkronkan`,
        });
      } else {
        try {
          const pdRes = await fetchDapodikPaginated<DapodikStudentPayload>(
            baseUrl,
            'getPesertaDidik',
            token,
            npsn,
            (s) => cleanStr(s.peserta_didik_id) || cleanStr(s.registrasi_id) || cleanStr(s.nisn),
            (loaded, total) => {
              const pct = Math.min(90, Math.max(15, Math.round((loaded / Math.max(total, 1)) * 85) + 10));
              emit?.({
                stepId: 'getPesertaDidik',
                status: 'running',
                progress: pct,
                detail: `Mengambil data murid (${loaded} / ${total})...`,
              });
            }
          );
          emit?.({ stepId: 'getPesertaDidik', status: 'running', progress: 94, detail: 'Menyimpan data murid...' });
          await syncStudentRows(pdRes);
          emit?.({
            stepId: 'getPesertaDidik',
            status: 'done',
            progress: 100,
            detail: `Berhasil: ${pdRes.length} data murid disinkronkan`,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Gagal menarik data murid';
          emit?.({ stepId: 'getPesertaDidik', status: 'error', progress: 100, detail: msg });
          throw err;
        }
      }
    }

    if (mod === 'getRombonganBelajar') {
      emit?.({
        stepId: 'getRombonganBelajar',
        status: 'running',
        progress: 10,
        detail: 'Mengambil data rombel & pembelajaran...',
      });
      if (useSim) {
        await sleep(160);
        emit?.({
          stepId: 'getRombonganBelajar',
          status: 'running',
          progress: 65,
          detail: `${SIMULATED_DAPODIK_DATA.classes.length} rombel & ${SIMULATED_DAPODIK_DATA.pembelajaran.length} pembelajaran...`,
        });
        await syncRombelRows(
          SIMULATED_DAPODIK_DATA.classes,
          SIMULATED_DAPODIK_DATA.subjects,
          SIMULATED_DAPODIK_DATA.pembelajaran
        );
        await sleep(120);
        emit?.({
          stepId: 'getRombonganBelajar',
          status: 'done',
          progress: 100,
          detail: `Berhasil: ${SIMULATED_DAPODIK_DATA.classes.length} rombel & ${SIMULATED_DAPODIK_DATA.pembelajaran.length} pembelajaran`,
        });
      } else {
        try {
          const rombelRes = await fetchDapodikPaginated<DapodikClassPayload>(
            baseUrl,
            'getRombonganBelajar',
            token,
            npsn,
            (r) => cleanStr(r.rombongan_belajar_id) || cleanStr(r.nama),
            (loaded, total) => {
              const pct = Math.min(88, Math.max(15, Math.round((loaded / Math.max(total, 1)) * 80) + 10));
              emit?.({
                stepId: 'getRombonganBelajar',
                status: 'running',
                progress: pct,
                detail: `Mengambil rombel (${loaded} / ${total})...`,
              });
            }
          );

          const classRows = rombelRes.filter(
            (r) =>
              !r.jenis_rombel ||
              cleanStr(r.jenis_rombel) === '1' ||
              cleanStr(r.jenis_rombel_str).toLowerCase() === 'kelas'
          );

          const subjectMap = new Map<string, DapodikSubjectPayload>();
          const pemSet = new Set<string>();
          const pembelajaranRows: DapodikPembelajaranPayload[] = [];

          for (const rombel of classRows) {
            const pemList = Array.isArray(rombel.pembelajaran) ? rombel.pembelajaran : [];
            for (const pem of pemList) {
              const namaMapel = cleanStr(pem.nama_mata_pelajaran) || cleanStr(pem.mata_pelajaran_id_str);
              if (!namaMapel) continue;
              const kodeMapel = cleanStr(pem.mata_pelajaran_id) || namaMapel.toUpperCase();
              const statusStr = cleanStr(pem.status_di_kurikulum_str).toLowerCase();
              const isMulok =
                statusStr.includes('mulok') ||
                statusStr.includes('muatan lokal') ||
                namaMapel.toLowerCase().includes('muatan lokal');

              if (!subjectMap.has(kodeMapel)) {
                subjectMap.set(kodeMapel, {
                  kode: kodeMapel,
                  nama: namaMapel,
                  kelompok: isMulok ? 'Mulok' : '',
                  is_mulok: isMulok,
                });
              }

              const ptkKey = cleanStr(pem.ptk_id) || cleanStr(pem.ptk_terdaftar_id);
              const rombelKey = cleanStr(rombel.rombongan_belajar_id);
              if (ptkKey && rombelKey) {
                const dedupeKey = `${ptkKey}|${kodeMapel}|${rombelKey}`;
                if (!pemSet.has(dedupeKey)) {
                  pemSet.add(dedupeKey);
                  pembelajaranRows.push({
                    ptk_id: cleanStr(pem.ptk_id) || ptkKey,
                    ptk_terdaftar_id: cleanStr(pem.ptk_terdaftar_id) || undefined,
                    kode: kodeMapel,
                    nama: namaMapel,
                    rombongan_belajar_id: rombelKey,
                  });
                }
              }
            }
          }

          emit?.({
            stepId: 'getRombonganBelajar',
            status: 'running',
            progress: 94,
            detail: 'Menyimpan kelas, mapel & pembelajaran...',
          });
          await syncRombelRows(classRows, Array.from(subjectMap.values()), pembelajaranRows);

          // Jika getSekolah tidak menyertakan semester_id/tahun_ajaran, cek dari rombel pertama
          if (!periodDetectedFromDapodik && rombelRes.length > 0) {
            const rombelPeriod = extractDapodikAcademicPeriod(
              rombelRes.slice(0, 3) as unknown as Array<Record<string, unknown>>
            );
            if (rombelPeriod.detectedFromDapodik) {
              syncedTahunAjaran = rombelPeriod.tahunAjaran;
              syncedSemesterAktif = rombelPeriod.semester;
              periodDetectedFromDapodik = true;
              await ensureFourPeriodsFromDapodik(
                syncedTahunAjaran,
                syncedSemesterAktif,
                syncType === 'fresh'
              );
            }
          }

          emit?.({
            stepId: 'getRombonganBelajar',
            status: 'done',
            progress: 100,
            detail: `Berhasil: ${classRows.length} rombel & ${pembelajaranRows.length} pembelajaran`,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Gagal menarik data rombongan belajar';
          emit?.({ stepId: 'getRombonganBelajar', status: 'error', progress: 100, detail: msg });
          throw err;
        }
      }
    }
  }

  // Pastikan 4 periode selalu tersedia jika getSekolah tidak dipilih dalam sinkronisasi
  if (!syncedTahunAjaran) {
    const existingPeriodCount = await Period.countDocuments();
    if (existingPeriodCount === 0) {
      const def = getDefaultCurrentAcademicPeriod();
      syncedTahunAjaran = def.tahunAjaran;
      syncedSemesterAktif = def.semester;
      await ensureFourPeriodsFromDapodik(def.tahunAjaran, def.semester, false);
    }
  }

  const periodNote = syncedTahunAjaran
    ? ` Periode ${syncedTahunAjaran} (STS Ganjil, ASAS Ganjil, STS Genap, ASAS Genap) otomatis disiapkan dengan semester aktif ${syncedSemesterAktif}.`
    : '';

  return {
    mode: useSim ? 'simulator' : 'live',
    syncType,
    modules: targetModules,
    tahunAjaran: syncedTahunAjaran,
    semesterAktif: syncedSemesterAktif,
    guruDitambah,
    guruDiperbarui,
    kelasDitambah,
    kelasDiperbarui,
    muridDitambah,
    muridDiperbarui,
    mapelDitambah,
    pembelajaranDitambah,
    pesan:
      (syncType === 'fresh'
        ? 'Tarik Data Dapodik awal selesai setelah mengosongkan data murid, guru & akun, kelas, mapel, dan pembelajaran.'
        : targetModules.length === 1
          ? `Sinkronisasi parsial modul berhasil diselesaikan.`
          : useSim
            ? 'Sinkronisasi semua modul dari Simulator Dapodik selesai.'
            : 'Sinkronisasi semua modul dari Web Service Dapodik selesai.') + periodNote,
  };
}
