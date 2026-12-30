import fs from 'fs';
import path from 'path';
import puppeteer, { type Page } from 'puppeteer-core';

const BASE_URL = 'http://127.0.0.1:3000';
const OUTPUT_DIR = path.resolve(process.cwd(), 'public', 'panduan');
const DEFAULT_PASS = process.env.DEFAULT_USER_PASSWORD?.trim() || 'erapor123';
const LOGO_PATH = path.resolve(process.cwd(), 'public', 'assets', 'aistudio', 'Logo_SMP_19759808.png');

interface GuideStep {
  title: string;
  pageId?: string;
  useLoginPage?: boolean;
  requiresAsas?: boolean;
  caption: string;
  instructions: string[];
  tip?: string;
}

interface PeriodTaskGuide {
  astsTitle: string;
  astsSubtitle: string;
  astsTasks: Array<{ menu: string; task: string; howTo: string }>;
  asasTitle: string;
  asasSubtitle: string;
  asasTasks: Array<{ menu: string; task: string; howTo: string }>;
  note?: string;
}

interface RoleGuideConfig {
  role: 'admin' | 'kurikulum' | 'wali_kelas' | 'guru' | 'koordinator_ekskul';
  filename: string;
  roleTitle: string;
  subtitle: string;
  username: string;
  summary: string;
  responsibilities: string[];
  periodGuide?: PeriodTaskGuide;
  steps: GuideStep[];
}

const ROLE_GUIDES: RoleGuideConfig[] = [
  {
    role: 'admin',
    filename: 'Panduan_eRapor_Admin_Teknis.pdf',
    roleTitle: 'Admin Teknis',
    subtitle: 'Panduan Konfigurasi Sistem, Sinkronisasi Dapodik & Manajemen Akun',
    username: 'administrator',
    summary:
      'Buku panduan ini menjelaskan langkah-langkah operasional bagi Admin Teknis untuk mengelola koneksi WebService Dapodik, menarik data awal beserta periode otomatis, mengatur identitas & aset sekolah, mengelola akun guru, mengatur tanggal rapor, hingga pencadangan (backup) dan pemulihan (restore) database.',
    responsibilities: [
      'Menghubungkan aplikasi ke WebService Dapodik dan menjalankan Tarik Data Awal / Sinkronisasi.',
      'Memastikan 4 periode otomatis (STS Ganjil, ASAS Ganjil, STS Genap, ASAS Genap) terbentuk dan mengatur tanggal rapornya.',
      'Mengelola data sekolah, logo, kop surat, serta tanda tangan kepala sekolah.',
      'Mengelola akun pengguna (guru, wali kelas, kurikulum, koordinator ekskul) dan kata sandi default.',
      'Melakukan backup berkala dan restore database apabila diperlukan.',
    ],
    steps: [
      {
        title: 'Halaman Login & Unduh Panduan',
        useLoginPage: true,
        caption: 'Tampilan halaman masuk portal e-Rapor beserta tombol unduh panduan setiap peran.',
        instructions: [
          'Buka alamat portal e-Rapor pada browser (disarankan Google Chrome atau Microsoft Edge versi terbaru).',
          'Masukkan username (contoh: administrator) dan kata sandi Anda, lalu klik tombol Masuk.',
          'Di bawah kartu login tersedia tombol unduh panduan PDF untuk masing-masing peran agar pengguna dapat membaca petunjuk sebelum masuk.',
        ],
      },
      {
        title: 'Beranda Admin & Navigasi Portal',
        pageId: 'beranda',
        caption: 'Halaman Beranda menampilkan ringkasan sistem, periode aktif, serta akses cepat menu.',
        instructions: [
          'Periksa bagian kanan atas header untuk memastikan Tahun Ajaran, Semester, dan Jenis Rapor aktif (STS/ASAS).',
          'Gunakan sidebar di sebelah kiri untuk membuka kelompok Menu Admin, Kurikulum, Perwalian Kelas, atau Pengajaran.',
          'Tombol Unduh Panduan (PDF) selalu tersedia di bagian bawah sidebar di atas tombol Keluar.',
        ],
      },
      {
        title: 'Koneksi WebService & Tarik Data Dapodik',
        pageId: 'admin-dapodik',
        caption: 'Halaman pengaturan URL/IP Dapodik, NPSN, Token Bearer, dan daftar modul sinkronisasi.',
        instructions: [
          'Isi URL/IP WebService Dapodik (contoh: http://192.168.30.20:5774), NPSN Sekolah, dan Token Bearer yang terdaftar di menu Pengaturan WebService Dapodik.',
          'Klik Simpan Konfigurasi agar parameter tersimpan di database.',
          'Klik Tarik Data Awal (untuk inisialisasi bersih) atau Sinkronkan Semua Modul / Mulai Sync per modul.',
          'Saat modul getSekolah selesai ditarik, sistem otomatis mengambil Tahun Ajaran & Semester aktif serta menyiapkan 4 periode: STS Ganjil, ASAS Ganjil, STS Genap, dan ASAS Genap.',
        ],
        tip: 'Pada mode produksi (aaPanel), pastikan IP server Ubuntu/Proxmox telah didaftarkan pada daftar IP yang diizinkan di aplikasi Dapodik.',
      },
      {
        title: 'Manajemen Periode & Tanggal Rapor',
        pageId: 'tanggal',
        caption: 'Pengaturan titimangsa cetak, identitas kepala sekolah, serta daftar periode dengan tombol aksi inline.',
        instructions: [
          'Isi Tempat Cetak, Tanggal Titimangsa Default, serta Nama, Gelar, NIP, dan NUPTK Kepala Sekolah, lalu klik Simpan Pengaturan Cetak.',
          'Pada tabel Manajemen Periode, gunakan tombol inline Edit untuk mengisi tanggal rapor atau mengubah Tahun Ajaran, Semester, dan Jenis Rapor.',
          'Klik tombol Aktifkan pada baris periode untuk berpindah antar periode STS atau ASAS (misalnya mengaktifkan ASAS untuk membuka menu Mulok dan Ekstrakurikuler).',
          'Periode non-aktif dapat dihapus menggunakan tombol ikon tempat sampah bila tidak lagi diperlukan.',
        ],
      },
      {
        title: 'Data Sekolah, Logo & Tanda Tangan Kepsek',
        pageId: 'admin-aset',
        caption: 'Halaman unggah Logo Sekolah, Kop Surat Utuh (3 × 20 cm), dan TTD Kepala Sekolah transparan.',
        instructions: [
          'Lengkapi informasi identitas sekolah di menu Data Sekolah bila diperlukan.',
          'Unggah Logo Sekolah (PNG/JPG/WEBP) untuk ditampilkan pada halaman login, sidebar, dan kop rapor otomatis.',
          'Jika memiliki gambar kop surat utuh, unggah pada kolom Kop Surat; jika dikosongkan, sistem membuat kop otomatis.',
          'Unggah foto TTD Kepala Sekolah berlatar putih polos—sistem otomatis menghapus latar belakang menjadi PNG transparan.',
        ],
      },
      {
        title: 'Data Guru & Manajemen Akun',
        pageId: 'admin-akun',
        caption: 'Pengaturan kata sandi default, generate akun otomatis, dan pengelolaan hak akses pengguna.',
        instructions: [
          'Atur Kata Sandi Default (minimal 6 karakter) lalu klik Simpan Password Default.',
          'Gunakan tombol Tambah Akun untuk membuat akun manual, atau centang baris lalu klik Edit, Reset Sandi, Aktifkan/Nonaktifkan, atau Hapus.',
          'Username selalu menggunakan huruf kecil tanpa spasi agar seragam dan mudah diingat guru.',
        ],
      },
      {
        title: 'Backup & Restore Database',
        pageId: 'admin-backup',
        caption: 'Tiga cakupan backup database (.json) serta panel pemulihan (restore) data.',
        instructions: [
          'Pilih cakupan cadangan sesuai kebutuhan: Full Backup, Backup Semester Aktif, atau Backup Periode Aktif.',
          'Simpan file backup (.json) di media penyimpanan aman sebelum melakukan perubahan data besar atau pergantian tahun ajaran.',
          'Untuk memulihkan data, pilih file .json pada bagian Restore lalu klik Restore Database Sekarang.',
        ],
      },
    ],
  },
  {
    role: 'kurikulum',
    filename: 'Panduan_eRapor_Kurikulum.pdf',
    roleTitle: 'Kurikulum',
    subtitle: 'Panduan Pengelolaan Kelas, Siswa, Guru, Mapel, Mapping & Tanggal Rapor',
    username: 'sitirahmawati',
    summary:
      'Panduan ini ditujukan bagi Wakasek/Tim Kurikulum untuk memvalidasi data kelas, siswa, guru, mata pelajaran, penugasan pembelajaran, mapping urutan & kelompok rapor, rentang predikat capaian kompetensi, lebar kolom PDF, serta pengaturan periode dan tanggal rapor.',
    responsibilities: [
      'Menetapkan Wali Kelas dan memeriksa anggota rombongan belajar.',
      'Melengkapi gelar sarjana, NIP, dan NUPTK guru untuk pengesahan rapor.',
      'Mengatur mata pelajaran (Nasional/Mulok), format nilai, KKM, serta sub-mapel bila ada.',
      'Mengelola penugasan guru pada kelas & mata pelajaran (Data Pembelajaran).',
      'Mengatur urutan mapel pada rapor, predikat capaian kompetensi, lebar kolom PDF, dan tanggal rapor.',
    ],
    steps: [
      {
        title: 'Masuk & Beranda Kurikulum',
        pageId: 'beranda',
        caption: 'Dashboard utama Kurikulum menampilkan ringkasan progres pengisian nilai dan periode aktif.',
        instructions: [
          'Masuk menggunakan akun Kurikulum melalui halaman login.',
          'Periksa Tahun Ajaran dan periode aktif di pojok kanan atas layar.',
          'Buka kelompok menu Kurikulum pada sidebar untuk mulai memvalidasi data akademik.',
        ],
      },
      {
        title: 'Data Kelas & Penetapan Wali Kelas',
        pageId: 'kelas',
        caption: 'Daftar kelas/rombel beserta jumlah murid dan penetapan Wali Kelas.',
        instructions: [
          'Centang satu baris kelas lalu klik Edit untuk memilih atau mengganti Wali Kelas.',
          'Klik tombol Lihat Anggota pada baris kelas untuk mengelola murid yang masuk atau keluar dari rombel tanpa menghapus data murid dari database.',
          'Gunakan tombol Tambah Kelas apabila terdapat rombel tambahan di luar hasil tarik data Dapodik.',
        ],
      },
      {
        title: 'Data Siswa & Data Guru',
        pageId: 'guru',
        caption: 'Daftar guru aktif lengkap dengan kolom NIP, NUPTK, dan gelar sarjana.',
        instructions: [
          'Pastikan nama lengkap dan gelar sarjana setiap guru sudah sesuai karena akan tampil di blok tanda tangan rapor PDF.',
          'Jika guru belum memiliki NIP, isi NUPTK agar sistem menampilkannya secara otomatis pada pengesahan rapor.',
          'Pada menu Data Siswa, pastikan seluruh murid memiliki NISN, NIS, jenis kelamin (L/P), dan kelas yang sesuai.',
        ],
      },
      {
        title: 'Mata Pelajaran & Data Pembelajaran',
        pageId: 'mapel',
        caption: 'Pengaturan daftar mata pelajaran, kelompok, KKM, status Mulok, dan format penilaian.',
        instructions: [
          'Periksa status setiap mapel (apakah termasuk Muatan Lokal/Mulok atau mata pelajaran reguler STS).',
          'Atur KKM dan format nilai (Angka, Huruf, atau Level) sesuai kurikulum sekolah.',
          'Gunakan menu Data Pembelajaran untuk memastikan setiap kombinasi guru, mapel, dan kelas telah terhubung dengan benar.',
        ],
      },
      {
        title: 'Data Mapping Rapor',
        pageId: 'mapping',
        caption: 'Pengaturan urutan tampil dan pengelompokan mata pelajaran pada lembar rapor PDF.',
        instructions: [
          'Atur urutan mata pelajaran agar rapi dan konsisten saat dicetak pada rapor STS maupun Mulok.',
          'Kelompokkan mapel ke Kelompok A, B, C, atau Mulok sesuai struktur rapor sekolah.',
          'Klik Simpan Mapping Rapor setelah melakukan penyesuaian.',
        ],
      },
      {
        title: 'Predikat & Lebar Kolom Rapor STS',
        pageId: 'predikat-kolom',
        caption: 'Kustomisasi rentang nilai predikat Capaian Kompetensi serta proporsi kolom tabel rapor STS.',
        instructions: [
          'Sesuaikan batas minimum, maksimum, dan label predikat Capaian Kompetensi (minimal 2 baris, maksimal 8 baris).',
          'Gunakan kotak Uji Nilai di bagian bawah tabel untuk memastikan hasil predikat sudah akurat.',
          'Atur persentase lebar kolom Terbilang dan Capaian Kompetensi; lebar kolom Mata Pelajaran akan dihitung otomatis agar total tetap 100%.',
        ],
      },
      {
        title: 'Tanggal Rapor & Aktivasi Periode',
        pageId: 'tanggal',
        caption: 'Halaman pengaturan titimangsa, kepala sekolah, dan aksi inline setiap periode rapor.',
        instructions: [
          'Isi Tempat Cetak, Tanggal Titimangsa Default, dan identitas Kepala Sekolah lalu simpan.',
          'Pada tabel periode, klik Edit di baris STS Ganjil/Genap atau ASAS Ganjil/Genap untuk menentukan tanggal rapor masing-masing.',
          'Klik tombol Aktifkan untuk mengganti periode rapor aktif antara STS dan ASAS sesuai jadwal sekolah.',
        ],
      },
    ],
  },
  {
    role: 'wali_kelas',
    filename: 'Panduan_eRapor_Wali_Kelas.pdf',
    roleTitle: 'Wali Kelas',
    subtitle: 'Panduan Kerja ASTS & ASAT: Kehadiran, Ekskul, Catatan, Leger & Cetak Rapor',
    username: 'agamabdilahsaputra',
    summary:
      'Panduan ini memandu Wali Kelas dalam menyelesaikan seluruh tugas perwalian kelas pada periode ASTS (Sumatif Tengah Semester / periode STS) maupun ASAT/ASAS (Akhir Semester / periode ASAS). Seluruh menu ditampilkan otomatis sesuai periode aktif agar alur kerja lebih fokus dan minim kesalahan.',
    responsibilities: [
      'Mengisi rekap ketidakhadiran murid (Sakit, Izin, Tanpa Keterangan) pada periode ASTS maupun ASAT/ASAS.',
      'Menyusun catatan wali kelas yang membangun untuk setiap murid pada kedua periode.',
      'Khusus ASAT/ASAS: memverifikasi/mengisi Ekstrakurikuler kelas dan mengunggah Leger eRapor Resmi (.xlsx/.csv).',
      'Memantau kelengkapan nilai guru mapel melalui menu Rekap Nilai Kelas (dan Leger Gabungan otomatis saat ASAT/ASAS).',
      'Mencetak rapor PDF (STS atau Mulok) serta melengkapi tanda tangan digital di Profil & Tanda Tangan.',
    ],
    periodGuide: {
      astsTitle: 'Tugas Saat ASTS (Periode STS)',
      astsSubtitle: 'Fokus penyelesaian Rapor Tengah Semester (STS)',
      astsTasks: [
        {
          menu: 'Input Nilai STS (jika mengajar)',
          task: 'Mengisi nilai STS untuk mapel yang Anda ampu.',
          howTo: 'Buka Penilaian → Input Nilai STS, pilih kelas & mapel, isi nilai 0–100 atau unggah template .xlsx/.csv, lalu klik Simpan Nilai.',
        },
        {
          menu: 'Kehadiran Murid',
          task: 'Mendata Sakit (S), Izin (I), dan Tanpa Keterangan (A).',
          howTo: 'Buka Pengelolaan Kelas → Kehadiran Murid, isi langsung di tabel atau gunakan template .xlsx/.csv, lalu klik Simpan Kehadiran.',
        },
        {
          menu: 'Catatan Wali Kelas',
          task: 'Menulis catatan motivasi & perkembangan tiap murid.',
          howTo: 'Buka Pengelolaan Kelas → Catatan Wali Kelas, ketik manual atau gunakan saran draf otomatis, sesuaikan bahasanya, lalu klik Simpan Catatan.',
        },
        {
          menu: 'Rekap Nilai Kelas',
          task: 'Memastikan seluruh nilai mapel kelas sudah lengkap.',
          howTo: 'Buka Pengelolaan Kelas → Rekap Nilai Kelas, periksa kolom kosong, lalu unduh Excel atau cetak PDF bila diperlukan.',
        },
        {
          menu: 'Cetak Rapor (STS)',
          task: 'Mencetak dan mengunduh rapor STS siswa.',
          howTo: 'Buka Pengelolaan Kelas → Cetak Rapor, atur margin kertas, lalu buat dan unduh PDF per murid atau satu kelas sekaligus.',
        },
      ],
      asasTitle: 'Tugas Saat ASAT / ASAS (Periode ASAS)',
      asasSubtitle: 'Fokus Rapor Mulok, Ekstrakurikuler & Leger eRapor',
      asasTasks: [
        {
          menu: 'Input Nilai Mulok (jika mengampu)',
          task: 'Mengisi nilai Muatan Lokal kelas yang diampu.',
          howTo: 'Buka Penilaian → Input Nilai Mulok, pilih kelas, mapel Mulok & sub-mapel (bila ada), isi/import .xlsx/.csv, lalu klik Simpan Nilai.',
        },
        {
          menu: 'Ekstrakurikuler',
          task: 'Melengkapi predikat & deskripsi ekskul murid perwalian.',
          howTo: 'Buka Pengelolaan Kelas → Ekstrakurikuler, pilih kegiatan & predikat (A/B/C/D) atau impor .xlsx/.csv, lalu simpan.',
        },
        {
          menu: 'Leger & Rekap Semester',
          task: 'Mengunggah Leger eRapor Resmi semester aktif.',
          howTo: 'Buka Pengelolaan Kelas → Leger & Rekap Semester, klik Upload pada kartu Upload Leger eRapor Resmi (.xlsx/.csv), cocokkan kolom mapel, lalu konfirmasi simpan.',
        },
        {
          menu: 'Kehadiran & Catatan Wali Kelas',
          task: 'Memperbarui rekap absensi dan catatan akhir semester.',
          howTo: 'Isi ulang data periode ASAS pada menu Kehadiran Murid dan Catatan Wali Kelas, lalu klik tombol Simpan.',
        },
        {
          menu: 'Rekap Nilai Kelas & Cetak Rapor',
          task: 'Cek Leger Gabungan otomatis dan cetak Rapor Mulok.',
          howTo: 'Periksa tab Leger Gabungan (otomatis menarik nilai eRapor tersimpan), lalu cetak Rapor Mulok di menu Cetak Rapor.',
        },
      ],
      note: 'Selama periode ASTS/STS, menu Ekstrakurikuler dan kartu Upload Leger eRapor Resmi disembunyikan secara otomatis. Pada menu Leger & Rekap Semester saat ASTS, Anda tetap dapat melihat dan mengunduh arsip rekap semester yang sudah tersimpan.',
    },
    steps: [
      {
        title: 'Beranda & Memahami Periode Aktif',
        pageId: 'beranda',
        caption: 'Dashboard Wali Kelas menampilkan periode aktif di kanan atas serta menu Pengelolaan Kelas sesuai periode.',
        instructions: [
          'Masuk menggunakan akun Wali Kelas yang diberikan Admin/Kurikulum.',
          'Selalu periksa label periode aktif (STS untuk ASTS atau ASAS untuk ASAT/Akhir Semester) di bagian atas layar sebelum mulai mengisi data.',
          'Kelompok menu Pengelolaan Kelas berisi: Kehadiran Murid, Catatan Wali Kelas, Rekap Nilai Kelas, Leger & Rekap Semester, dan Cetak Rapor. Menu Ekstrakurikuler hanya muncul saat periode ASAS/ASAT aktif.',
        ],
      },
      {
        title: 'Input Kehadiran Murid (ASTS & ASAT)',
        pageId: 'kehadiran',
        caption: 'Formulir pengisian Sakit (S), Izin (I), dan Tanpa Keterangan (A) per murid.',
        instructions: [
          'Buka Pengelolaan Kelas → Kehadiran Murid, lalu pastikan kelas binaan dan periode aktif sudah sesuai.',
          'Masukkan jumlah hari Sakit, Izin, dan Tanpa Keterangan pada masing-masing baris murid.',
          'Untuk pengisian massal, gunakan tombol unduh template, lengkapi di spreadsheet (.xlsx atau .csv), lalu unggah kembali.',
          'Klik Simpan Kehadiran sebelum berpindah ke menu lain.',
        ],
      },
      {
        title: 'Ekstrakurikuler Kelas (Khusus ASAT/ASAS)',
        pageId: 'ekskul-wali',
        requiresAsas: true,
        caption: 'Halaman pengelolaan dan verifikasi nilai ekstrakurikuler siswa khusus pada periode ASAS/ASAT.',
        instructions: [
          'Menu ini tampil otomatis hanya ketika Admin/Kurikulum mengaktifkan periode ASAS/ASAT.',
          'Pilih kegiatan ekstrakurikuler murid, tetapkan predikat (A/B/C/D), dan pastikan deskripsi sesuai.',
          'Tersedia juga fitur unduh template dan unggah file .xlsx/.csv untuk pembaruan cepat.',
          'Klik Simpan agar nilai ekskul masuk ke laporan kelas.',
        ],
        tip: 'Jika nilai ekskul sudah diinput oleh Koordinator Ekskul, cukup periksa kesesuaian nama kegiatan dan predikatnya.',
      },
      {
        title: 'Catatan Wali Kelas (ASTS & ASAT)',
        pageId: 'catatan-wali',
        caption: 'Halaman penyusunan catatan motivasi dan perkembangan murid per periode.',
        instructions: [
          'Buka Pengelolaan Kelas → Catatan Wali Kelas dan pastikan periode aktif benar.',
          'Tuliskan catatan singkat yang positif dan membangun untuk setiap murid.',
          'Gunakan tombol saran draf otomatis jika ingin mempercepat penyusunan, lalu sunting agar sesuai kondisi masing-masing murid.',
          'Klik Simpan Catatan agar tampil pada lembar rapor PDF.',
        ],
      },
      {
        title: 'Rekap Nilai Kelas & Leger Gabungan',
        pageId: 'rekap-nilai',
        caption: 'Tabel pantauan seluruh nilai mapel, jumlah, rata-rata (dibulatkan ke atas), dan peringkat kelas.',
        instructions: [
          'Buka Pengelolaan Kelas → Rekap Nilai Kelas untuk mengecek kelengkapan nilai dari seluruh guru pengampu.',
          'Saat ASTS/STS, verifikasi tidak ada mapel wajib yang masih kosong sebelum rapor dicetak.',
          'Saat ASAT/ASAS, Leger Gabungan akan otomatis menggabungkan nilai eRapor resmi yang sudah tersimpan tanpa input ulang.',
          'Gunakan tombol Unduh Excel atau Cetak Leger PDF untuk arsip perwalian kelas.',
        ],
      },
      {
        title: 'Leger & Rekap Semester (Upload Khusus ASAT/ASAS)',
        pageId: 'leger-semester',
        requiresAsas: true,
        caption: 'Kartu Upload Leger eRapor Resmi tampil hanya saat periode ASAS/ASAT aktif; di luar itu hanya rekap & unduh Excel.',
        instructions: [
          'Buka Pengelolaan Kelas → Leger & Rekap Semester dan pilih kelas perwalian Anda.',
          'Saat periode ASAS/ASAT aktif, kartu Upload Leger eRapor Resmi — Semester Aktif akan muncul. Siapkan file leger resmi berformat .xlsx atau .csv (format lama .xls wajib disimpan ulang menjadi .xlsx terlebih dahulu).',
          'Klik tombol unggah file (isi nama sheet jika diperlukan), periksa hasil pemetaan kolom mapel pada jendela pratinjau, lalu simpan.',
          'Baris murid dari kelas lain pada file Excel akan diabaikan otomatis sehingga aman untuk kelas perwalian Anda.',
          'Saat periode ASTS/STS, kartu unggah disembunyikan sepenuhnya — Anda tetap dapat melihat dan mengunduh rekap lintas semester yang sudah tersimpan.',
        ],
        tip: 'Gunakan format .xlsx atau .csv agar seluruh kolom dan angka 0 di depan NISN/NIS terbaca utuh tanpa terpotong.',
      },
      {
        title: 'Cetak Rapor PDF (STS & Mulok)',
        pageId: 'cetak-pdf',
        caption: 'Pengaturan margin kertas serta pembuatan dan pengunduhan rapor PDF per murid atau massal.',
        instructions: [
          'Buka Pengelolaan Kelas → Cetak Rapor dan sesuaikan margin PDF (atas, kanan, bawah, kiri dalam mm).',
          'Pilih buat/generate rapor per murid atau seluruh kelas sekaligus sesuai periode aktif (STS saat ASTS, Mulok saat ASAT/ASAS).',
          'Unduh berkas PDF hasil cetak dan periksa kembali ejaan nama, nilai, kehadiran, catatan, dan tanda tangan.',
        ],
        tip: 'Pastikan Tanda Tangan Wali Kelas sudah diunggah di menu Profil & Tanda Tangan sebelum mencetak rapor final.',
      },
      {
        title: 'Profil & Tanda Tangan Digital',
        pageId: 'profil',
        caption: 'Pembaruan data identitas, penggantian kata sandi, dan unggah tanda tangan transparan.',
        instructions: [
          'Buka Akun → Profil & Tanda Tangan untuk memastikan nama lengkap, gelar, serta NIP/NUPTK Anda sudah benar.',
          'Unggah foto tanda tangan berlatar putih polos (PNG/JPG/WEBP); sistem otomatis membersihkannya menjadi PNG transparan.',
          'Ganti kata sandi default menjadi kata sandi pribadi demi keamanan akun.',
        ],
      },
    ],
  },
  {
    role: 'guru',
    filename: 'Panduan_eRapor_Guru_Pengampu.pdf',
    roleTitle: 'Guru Pengampu',
    subtitle: 'Panduan Kerja ASTS & ASAT: Input Nilai STS, Input Nilai Mulok & Profil Guru',
    username: 'nurulhidayah',
    summary:
      'Panduan praktis ini menjelaskan tugas yang wajib diselesaikan Guru Pengampu pada periode ASTS (periode STS) dan ASAT/ASAS (periode ASAS), termasuk cara mengisi nilai manual maupun impor spreadsheet (.xlsx/.csv), memeriksa predikat/capaian kompetensi, hingga memperbarui profil akun.',
    responsibilities: [
      'Memastikan seluruh kelas dan mata pelajaran yang diampu tampil pada kelompok menu Penilaian.',
      'Pada ASTS (periode STS): menyelesaikan input nilai STS seluruh kelas dan mapel yang diampu hingga tersimpan.',
      'Pada ASAT/ASAS (periode ASAS): menyelesaikan input nilai Muatan Lokal (Mulok) bagi guru pengampu Mulok.',
      'Memastikan tidak ada nilai kosong dan seluruh perubahan telah disimpan sebelum batas akhir pengisian.',
      'Memperbarui kata sandi default dan memeriksa nama/gelar pada menu Profil & Tanda Tangan.',
    ],
    periodGuide: {
      astsTitle: 'Tugas Saat ASTS (Periode STS)',
      astsSubtitle: 'Wajib bagi seluruh Guru Pengampu mapel STS',
      astsTasks: [
        {
          menu: 'Cek Periode & Daftar Kelas',
          task: 'Pastikan periode aktif adalah STS dan penugasan kelas lengkap.',
          howTo: 'Lihat badge periode di kanan atas header. Jika ada kelas/mapel yang belum muncul, hubungi Admin/Kurikulum.',
        },
        {
          menu: 'Input Nilai STS',
          task: 'Mengisi nilai angka 0–100 untuk semua murid di tiap kelas ajar.',
          howTo: 'Buka Penilaian → Input Nilai STS, pilih Kelas & Mapel, ketik nilai langsung atau unduh template & unggah file .xlsx/.csv.',
        },
        {
          menu: 'Verifikasi & Simpan Nilai',
          task: 'Memastikan Terbilang, Predikat & Capaian sudah tepat lalu simpan.',
          howTo: 'Periksa baris siswa yang masih kosong, pastikan nilai desimal sudah dibulatkan ke atas otomatis, lalu klik Simpan Nilai.',
        },
      ],
      asasTitle: 'Tugas Saat ASAT / ASAS (Periode ASAS)',
      asasSubtitle: 'Berlaku khusus bagi Guru Pengampu Muatan Lokal (Mulok)',
      asasTasks: [
        {
          menu: 'Cek Akses Menu Mulok',
          task: 'Pastikan periode aktif adalah ASAS dan menu Input Nilai Mulok tampil.',
          howTo: 'Menu Input Nilai STS otomatis disembunyikan saat ASAS dan diganti Input Nilai Mulok (bagi pengampu Mulok).',
        },
        {
          menu: 'Input Nilai Mulok',
          task: 'Mengisi nilai Mulok sesuai format (Angka, Huruf, atau Level).',
          howTo: 'Buka Penilaian → Input Nilai Mulok, pilih Kelas, Mapel Mulok & sub-mapel (jika ada), lalu isi manual atau unggah .xlsx/.csv.',
        },
        {
          menu: 'Konfirmasi & Koordinasi',
          task: 'Simpan seluruh nilai Mulok sebelum Wali Kelas mencetak rapor.',
          howTo: 'Klik Simpan Nilai di tiap kelas ajar. Guru yang tidak mengampu Mulok cukup memastikan profil & sandi sudah aman.',
        },
      ],
      note: 'Untuk unggah/impor nilai dari spreadsheet, gunakan format .xlsx atau .csv. Apabila file lama masih berformat .xls, silakan buka di Excel lalu Save As → Excel Workbook (.xlsx) terlebih dahulu.',
    },
    steps: [
      {
        title: 'Masuk & Cek Beranda Guru Pengampu',
        pageId: 'beranda',
        caption: 'Beranda menampilkan periode rapor aktif dan akses cepat kelompok menu Penilaian.',
        instructions: [
          'Masuk menggunakan username (huruf kecil tanpa spasi) dan kata sandi yang diberikan Admin.',
          'Periksa periode aktif di kanan atas layar: pada ASTS menu yang tampil adalah Input Nilai STS; pada ASAT/ASAS menu berganti menjadi Input Nilai Mulok (khusus guru pengampu Mulok).',
          'Segera laporkan ke Admin/Kurikulum apabila ada kelas atau mata pelajaran yang belum muncul pada pilihan filter.',
        ],
      },
      {
        title: 'Input Nilai STS (Saat Periode ASTS Aktif)',
        pageId: 'nilai-sts',
        caption: 'Tabel pengisian nilai STS per kelas & mapel dengan Terbilang, Predikat, dan Capaian otomatis.',
        instructions: [
          'Buka Penilaian → Input Nilai STS, lalu pilih Kelas dan Mata Pelajaran pada bagian filter atas.',
          'Masukkan nilai angka (0–100) untuk setiap siswa. Nilai desimal otomatis dibulatkan ke atas (ceiling) agar rapor rapi tanpa angka koma.',
          'Untuk pengisian massal dari spreadsheet: klik Unduh Template Excel, lengkapi nilai di file tersebut, simpan dalam format .xlsx atau .csv, lalu unggah kembali lewat tombol Import.',
          'Periksa pratinjau Terbilang dan Capaian Kompetensi, pastikan tidak ada siswa yang terlewat, lalu klik Simpan Nilai.',
        ],
        tip: 'Jika mengajar di beberapa kelas, ulangi langkah pilih Kelas → isi/import nilai → Simpan Nilai pada setiap kelas.',
      },
      {
        title: 'Input Nilai Mulok (Saat Periode ASAT/ASAS Aktif)',
        pageId: 'nilai-mulok',
        requiresAsas: true,
        caption: 'Halaman pengisian nilai Muatan Lokal (mis. PKKA, Tahfiz, atau IQRO) yang tampil otomatis saat periode ASAS aktif.',
        instructions: [
          'Saat Admin/Kurikulum mengaktifkan periode ASAS/ASAT, buka Penilaian → Input Nilai Mulok.',
          'Pilih Kelas, Mata Pelajaran Mulok, serta sub-mapel bila mata pelajaran tersebut memiliki cabang penilaian.',
          'Masukkan nilai sesuai format yang ditetapkan sekolah (Angka, Huruf, atau Level), atau gunakan Unduh Template & Import (.xlsx/.csv).',
          'Periksa kembali kelengkapan setiap baris siswa, lalu klik Simpan Nilai untuk menyimpan ke database.',
        ],
        tip: 'Guru yang hanya mengajar mapel nasional reguler (non-Mulok) tidak perlu mengisi nilai di menu ini saat ASAT/ASAS.',
      },
      {
        title: 'Profil & Kata Sandi',
        pageId: 'profil',
        caption: 'Halaman pembaruan informasi pribadi, unggah tanda tangan, dan penggantian kata sandi akun.',
        instructions: [
          'Buka Akun → Profil & Tanda Tangan.',
          'Segera ubah kata sandi default menjadi kata sandi pribadi demi keamanan akun Anda.',
          'Pastikan penulisan nama lengkap, gelar, dan NIP/NUPTK sudah sesuai untuk kebutuhan administrasi rapor.',
        ],
      },
    ],
  },
  {
    role: 'koordinator_ekskul',
    filename: 'Panduan_eRapor_Koordinator_Ekskul.pdf',
    roleTitle: 'Koordinator Ekskul',
    subtitle: 'Panduan Manajemen Ekstrakurikuler, Deskripsi Nilai & Input Nilai Ekskul (ASAS)',
    username: 'koordinatorekskul',
    summary:
      'Panduan ini menjelaskan penggunaan modul Koordinator Ekstrakurikuler yang aktif pada periode ASAS (Akhir Semester), mencakup pemantauan dashboard, pendataan daftar ekskul & pembina, pembuatan deskripsi predikat nilai, hingga input nilai ekskul siswa.',
    responsibilities: [
      'Memantau keterisian nilai seluruh cabang ekstrakurikuler pada periode ASAS.',
      'Mengelola daftar kegiatan ekstrakurikuler beserta nama pembina.',
      'Menyusun deskripsi standar untuk masing-masing predikat (A, B, C, D).',
      'Menginput dan menyimpan nilai serta keterangan ekstrakurikuler siswa.',
    ],
    steps: [
      {
        title: 'Dashboard Ekstrakurikuler',
        pageId: 'ekskul-dashboard',
        requiresAsas: true,
        caption: 'Ringkasan jumlah cabang ekskul, peserta terdaftar, dan progres pengisian nilai.',
        instructions: [
          'Pastikan periode aktif adalah ASAS (Ganjil atau Genap) agar menu Koordinator Ekskul muncul di sidebar.',
          'Tinjau ringkasan progres penilaian setiap kegiatan ekstrakurikuler pada Dashboard Ekskul.',
        ],
        tip: 'Jika kelompok menu Koordinator Ekskul belum tampil di sidebar, hubungi Admin/Kurikulum untuk mengaktifkan periode ASAS pada menu Tanggal Rapor.',
      },
      {
        title: 'Manajemen Daftar Ekskul',
        pageId: 'ekskul-daftar',
        requiresAsas: true,
        caption: 'Daftar master kegiatan ekstrakurikuler beserta nama pembina dan deskripsi umum.',
        instructions: [
          'Klik Tambah Ekskul untuk mendaftarkan cabang kegiatan baru (misalnya Pramuka, Futsal, Hadroh, atau PMR).',
          'Lengkapi nama pembina dan deskripsi singkat kegiatan sebagai acuan deskripsi rapor.',
          'Gunakan tombol Edit atau Nonaktifkan untuk memperbarui data kegiatan.',
        ],
      },
      {
        title: 'Deskripsi Nilai Ekskul',
        pageId: 'ekskul-deskripsi',
        requiresAsas: true,
        caption: 'Template deskripsi otomatis untuk predikat A, B, C, dan D pada setiap cabang ekskul.',
        instructions: [
          'Pilih cabang ekstrakurikuler yang akan diatur.',
          'Lengkapi teks deskripsi untuk predikat A (Sangat Baik), B (Baik), C (Cukup), dan D (Kurang).',
          'Anda juga dapat memakai bantuan pembuatan draf deskripsi otomatis lalu menyunting bahasanya sesuai kegiatan sekolah.',
          'Klik Simpan Deskripsi agar otomatis terisi ketika penilaian diinput.',
        ],
      },
      {
        title: 'Input Nilai Ekskul',
        pageId: 'ekskul-nilai',
        requiresAsas: true,
        caption: 'Halaman penilaian ekskul siswa per kelas maupun per kegiatan, lengkap dengan import Excel.',
        instructions: [
          'Pilih kegiatan ekstrakurikuler dan kelas yang akan dinilai.',
          'Pilih predikat (A/B/C/D) untuk masing-masing peserta; keterangan akan terisi otomatis mengikuti template deskripsi.',
          'Tersedia fitur Unduh Template & Import Excel untuk pengisian nilai cepat.',
          'Klik Simpan Nilai Ekskul setelah selesai.',
        ],
      },
      {
        title: 'Profil Akun',
        pageId: 'profil',
        caption: 'Pembaruan data profil dan penggantian kata sandi akun Koordinator Ekskul.',
        instructions: [
          'Ganti kata sandi default menjadi kata sandi yang aman.',
          'Simpan perubahan profil jika terdapat pembaruan nama atau gelar.',
        ],
      },
    ],
  },
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function loginApi(username: string): Promise<string> {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: DEFAULT_PASS }),
  });
  const data = (await res.json()) as { token?: string; error?: string };
  if (!res.ok || !data.token) {
    throw new Error(`Login gagal untuk ${username}: ${data.error || res.status}`);
  }
  return data.token;
}

async function capturePageScreenshot(
  page: Page,
  token: string | null,
  activePageId: string | undefined,
  useLoginPage?: boolean
): Promise<string> {
  const client = await page.createCDPSession();
  try {
    if (useLoginPage) {
      await client.send('Network.clearBrowserCookies');
      await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
      await page.evaluate(() => {
        window.localStorage.clear();
      });
      await page.reload({ waitUntil: 'networkidle0' });
      await new Promise((r) => setTimeout(r, 450));
      const buf = await page.screenshot({ type: 'jpeg', quality: 82, fullPage: true });
      return `data:image/jpeg;base64,${Buffer.from(buf).toString('base64')}`;
    }

    await client.send('Network.clearBrowserCookies');
    if (token) {
      await page.setCookie({
        name: 'erapor_session',
        value: token,
        domain: '127.0.0.1',
        path: '/',
        httpOnly: true,
        secure: false,
        sameSite: 'Lax',
      });
    }
    await page.evaluate((pageId) => {
      window.localStorage.clear();
      if (pageId) window.localStorage.setItem('erapor_active_page', pageId);
    }, activePageId);
    const targetUrl = activePageId ? `${BASE_URL}/#/${activePageId}` : BASE_URL;
    await page.goto('about:blank');
    await page.goto(targetUrl, { waitUntil: 'networkidle0' });
    await page.waitForSelector('aside nav', { timeout: 15000 });
    await new Promise((r) => setTimeout(r, 1200));
    const buf = await page.screenshot({ type: 'jpeg', quality: 82, fullPage: false });
    return `data:image/jpeg;base64,${Buffer.from(buf).toString('base64')}`;
  } finally {
    await client.detach().catch(() => {});
  }
}

function buildManualHtml(
  guide: RoleGuideConfig,
  screenshots: Array<string | null>,
  logoDataUri: string,
  schoolName: string,
  schoolAddress: string,
  npsn: string
): string {
  const year = new Date().getFullYear();
  const stepPages = guide.steps
    .map((st, idx) => {
      const img = screenshots[idx];
      const instructionsHtml = st.instructions
        .map((line, li) => `<li><span class="li-num">${li + 1}</span><span>${escapeHtml(line)}</span></li>`)
        .join('');
      const tipHtml = st.tip
        ? `<div class="tip-box"><strong>Catatan Penting:</strong> ${escapeHtml(st.tip)}</div>`
        : '';
      const imgHtml = img
        ? `<figure class="shot-wrap">
            <img src="${img}" alt="${escapeHtml(st.title)}" />
            <figcaption>Gambar ${idx + 1}. ${escapeHtml(st.caption)}</figcaption>
          </figure>`
        : '';
      return `
        <section class="step-section">
          <div class="step-head">
            <div class="step-num">${String(idx + 1).padStart(2, '0')}</div>
            <h2>${escapeHtml(st.title)}</h2>
          </div>
          ${imgHtml}
          <ol class="inst-list">${instructionsHtml}</ol>
          ${tipHtml}
        </section>
      `;
    })
    .join('\n');

  const respHtml = guide.responsibilities.map((r) => `<li>${escapeHtml(r)}</li>`).join('');
  const tocHtml = guide.steps
    .map(
      (s, i) => `<li><span class="toc-num">${String(i + 1).padStart(2, '0')}</span><span>${escapeHtml(s.title)}</span></li>`
    )
    .join('');

  const periodGuideHtml = guide.periodGuide
    ? `<section class="period-page">
        <div class="period-header">
          <div class="period-kicker">Ringkasan Tugas per Periode</div>
          <h2>Perbedaan Tugas &amp; Cara Penyelesaian: ASTS vs ASAT (ASAS)</h2>
          <p>Gunakan daftar periksa di bawah ini agar seluruh kewajiban pada masing-masing periode selesai tepat waktu.</p>
        </div>
        <div class="period-grid">
          <div class="period-card period-card-sts">
            <div class="period-card-head">
              <h3>${escapeHtml(guide.periodGuide.astsTitle)}</h3>
              <p>${escapeHtml(guide.periodGuide.astsSubtitle)}</p>
            </div>
            <div class="period-card-body">
              ${guide.periodGuide.astsTasks
                .map(
                  (t, idx) => `<div class="task-item">
                    <div class="task-title"><span class="task-check">${idx + 1}</span><span>${escapeHtml(t.menu)}</span></div>
                    <div class="task-desc"><strong>Tugas:</strong> ${escapeHtml(t.task)}</div>
                    <div class="task-how"><strong>Cara:</strong> ${escapeHtml(t.howTo)}</div>
                  </div>`
                )
                .join('')}
            </div>
          </div>
          <div class="period-card period-card-asas">
            <div class="period-card-head">
              <h3>${escapeHtml(guide.periodGuide.asasTitle)}</h3>
              <p>${escapeHtml(guide.periodGuide.asasSubtitle)}</p>
            </div>
            <div class="period-card-body">
              ${guide.periodGuide.asasTasks
                .map(
                  (t, idx) => `<div class="task-item">
                    <div class="task-title"><span class="task-check task-check-asas">${idx + 1}</span><span>${escapeHtml(t.menu)}</span></div>
                    <div class="task-desc"><strong>Tugas:</strong> ${escapeHtml(t.task)}</div>
                    <div class="task-how"><strong>Cara:</strong> ${escapeHtml(t.howTo)}</div>
                  </div>`
                )
                .join('')}
            </div>
          </div>
        </div>
        ${
          guide.periodGuide.note
            ? `<div class="tip-box period-note"><strong>Catatan Periode &amp; Format File:</strong> ${escapeHtml(guide.periodGuide.note)}</div>`
            : ''
        }
      </section>`
    : '';

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Panduan e-Rapor — ${escapeHtml(guide.roleTitle)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 14mm 14mm 16mm 14mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: 'Segoe UI', system-ui, -apple-system, Roboto, sans-serif;
      color: #1e293b;
      line-height: 1.5;
      font-size: 10pt;
      background: #fff;
    }
    .cover {
      min-height: 256mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      overflow: hidden;
      page-break-after: always;
    }
    .cover-top {
      background: linear-gradient(135deg, #0c4a36 0%, #065f46 65%, #052e21 100%);
      color: #fff;
      padding: 28px 32px 34px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 14px;
      margin-bottom: 34px;
    }
    .brand img {
      width: 58px;
      height: 58px;
      object-fit: contain;
      background: #fff;
      border-radius: 10px;
      padding: 5px;
    }
    .brand-name {
      font-size: 14pt;
      font-weight: 700;
      letter-spacing: 0.2px;
    }
    .brand-sub {
      font-size: 9.5pt;
      color: #fcd34d;
      margin-top: 2px;
    }
    .cover-kicker {
      font-size: 9pt;
      font-weight: 600;
      letter-spacing: 1.4px;
      text-transform: uppercase;
      color: #fcd34d;
      margin-bottom: 8px;
    }
    .cover h1 {
      font-size: 28pt;
      line-height: 1.15;
      margin: 0 0 10px;
      font-weight: 800;
    }
    .cover-subtitle {
      font-size: 12pt;
      color: #d1fae5;
      margin: 0;
      max-width: 92%;
    }
    .cover-body {
      padding: 26px 32px;
      flex: 1;
    }
    .cover-body h3 {
      font-size: 11pt;
      color: #0c4a36;
      margin: 0 0 8px;
      border-bottom: 1px solid #d1fae5;
      padding-bottom: 4px;
    }
    .cover-body p {
      margin: 0 0 18px;
      color: #334155;
      font-size: 9.8pt;
    }
    .resp-list {
      margin: 0 0 18px;
      padding-left: 18px;
      color: #334155;
      font-size: 9.5pt;
    }
    .resp-list li { margin-bottom: 5px; }
    .toc-list {
      list-style: none;
      margin: 8px 0 0;
      padding: 0;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px 14px;
    }
    .toc-list li {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 9.3pt;
      color: #1e293b;
      padding: 5px 8px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
    }
    .toc-num {
      font-family: ui-monospace, SFMono-Regular, monospace;
      font-weight: 700;
      color: #0c4a36;
      font-size: 8.8pt;
    }
    .cover-foot {
      background: #f1f5f9;
      border-top: 1px solid #e2e8f0;
      padding: 12px 24px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      font-size: 7.8pt;
      color: #475569;
    }
    .cover-foot span:last-child {
      white-space: nowrap;
      flex-shrink: 0;
    }
    .step-section {
      page-break-inside: avoid;
      break-inside: avoid;
      margin-bottom: 22px;
      padding-bottom: 14px;
      border-bottom: 1px solid #e2e8f0;
    }
    .step-section:last-of-type {
      border-bottom: none;
    }
    .step-head {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 10px;
    }
    .step-num {
      background: #0c4a36;
      color: #fff;
      font-family: ui-monospace, SFMono-Regular, monospace;
      font-weight: 700;
      font-size: 9.5pt;
      padding: 4px 8px;
      border-radius: 6px;
    }
    .step-head h2 {
      margin: 0;
      font-size: 13pt;
      color: #0f172a;
    }
    .shot-wrap {
      margin: 0 0 12px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      overflow: hidden;
      background: #f8fafc;
    }
    .shot-wrap img {
      width: 100%;
      height: auto;
      display: block;
    }
    .shot-wrap figcaption {
      padding: 6px 10px;
      font-size: 8.4pt;
      color: #475569;
      background: #f1f5f9;
      border-top: 1px solid #e2e8f0;
    }
    .inst-list {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .inst-list li {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      margin-bottom: 6px;
      font-size: 9.5pt;
      color: #334155;
    }
    .li-num {
      flex-shrink: 0;
      width: 19px;
      height: 19px;
      border-radius: 50%;
      background: #ecfdf5;
      color: #0c4a36;
      border: 1px solid #a7f3d0;
      font-size: 8pt;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-top: 1px;
    }
    .tip-box {
      margin-top: 10px;
      padding: 8px 12px;
      background: #fffbeb;
      border: 1px solid #fde68a;
      border-radius: 6px;
      font-size: 8.9pt;
      color: #92400e;
    }
    .period-page {
      page-break-after: always;
      break-after: page;
      padding: 6px 0 8px;
    }
    .period-header {
      margin-bottom: 14px;
      border-bottom: 2px solid #0c4a36;
      padding-bottom: 8px;
    }
    .period-kicker {
      font-size: 8.2pt;
      font-weight: 700;
      letter-spacing: 1px;
      text-transform: uppercase;
      color: #0c4a36;
      margin-bottom: 3px;
    }
    .period-header h2 {
      margin: 0 0 4px;
      font-size: 14.5pt;
      color: #0f172a;
    }
    .period-header p {
      margin: 0;
      font-size: 9pt;
      color: #475569;
    }
    .period-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      align-items: stretch;
    }
    .period-card {
      border-radius: 8px;
      overflow: hidden;
      border: 1px solid #cbd5e1;
      background: #fff;
      display: flex;
      flex-direction: column;
    }
    .period-card-head {
      padding: 10px 12px;
      color: #fff;
    }
    .period-card-sts .period-card-head {
      background: #0c4a36;
    }
    .period-card-asas .period-card-head {
      background: #1e3a8a;
    }
    .period-card-head h3 {
      margin: 0 0 2px;
      font-size: 10.6pt;
    }
    .period-card-head p {
      margin: 0;
      font-size: 8pt;
      opacity: 0.9;
    }
    .period-card-body {
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 9px;
      flex: 1;
    }
    .task-item {
      padding: 8px 9px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      font-size: 8.2pt;
      line-height: 1.42;
    }
    .task-title {
      display: flex;
      align-items: center;
      gap: 6px;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 3px;
      font-size: 8.6pt;
    }
    .task-check {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 17px;
      height: 17px;
      border-radius: 4px;
      background: #ecfdf5;
      color: #0c4a36;
      border: 1px solid #6ee7b7;
      font-size: 7.4pt;
      font-weight: 700;
      flex-shrink: 0;
    }
    .task-check-asas {
      background: #eff6ff;
      color: #1e3a8a;
      border-color: #93c5fd;
    }
    .task-desc { color: #1e293b; margin-bottom: 2px; }
    .task-how { color: #475569; }
    .period-note { margin-top: 12px; font-size: 8.4pt; }
    .doc-footer {
      margin-top: 16px;
      padding-top: 10px;
      border-top: 1px solid #cbd5e1;
      text-align: center;
      font-size: 7.8pt;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="cover">
    <div class="cover-top">
      <div class="brand">
        ${logoDataUri ? `<img src="${logoDataUri}" alt="Logo Sekolah" />` : ''}
        <div>
          <div class="brand-name">${escapeHtml(schoolName)}</div>
          <div class="brand-sub">NPSN ${escapeHtml(npsn)} · Portal e-Rapor STS &amp; Muatan Lokal</div>
        </div>
      </div>
      <div class="cover-kicker">Buku Panduan Pengguna</div>
      <h1>Peran: ${escapeHtml(guide.roleTitle)}</h1>
      <p class="cover-subtitle">${escapeHtml(guide.subtitle)}</p>
    </div>

    <div class="cover-body">
      <h3>Ringkasan Panduan</h3>
      <p>${escapeHtml(guide.summary)}</p>

      <h3>Tugas &amp; Tanggung Jawab Utama</h3>
      <ul class="resp-list">${respHtml}</ul>

      <h3>Daftar Isi</h3>
      <ul class="toc-list">${tocHtml}</ul>
    </div>

    <div class="cover-foot">
      <span>${escapeHtml(schoolAddress)}</span>
      <span>© ${year} ${escapeHtml(schoolName)} · Portal e-Rapor Sekolah</span>
    </div>
  </div>

  ${periodGuideHtml}

  ${stepPages}

  <div class="doc-footer">
    &copy; ${year} ${escapeHtml(schoolName)} · Dokumen Panduan Resmi Pengguna Portal e-Rapor
  </div>
</body>
</html>`;
}

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const executablePath = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ].find((p) => p && fs.existsSync(p));

  if (!executablePath) {
    throw new Error('Chromium executable tidak ditemukan untuk membuat PDF panduan.');
  }

  const schoolRes = await fetch(`${BASE_URL}/api/public/school`);
  const schoolInfo = (await schoolRes.json()) as {
    nama_sekolah: string;
    alamat: string;
    npsn: string;
  };

  const logoDataUri = fs.existsSync(LOGO_PATH)
    ? `data:image/png;base64,${fs.readFileSync(LOGO_PATH).toString('base64')}`
    : '';

  const adminToken = await loginApi('administrator');
  const periodsRes = await fetch(`${BASE_URL}/api/periods`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const periods = (await periodsRes.json()) as Array<{
    _id: string;
    type: 'STS' | 'ASAS';
    is_active: boolean;
  }>;

  const originalActivePeriod = periods.find((p) => p.is_active) || periods[0];
  const stsPeriod = periods.find((p) => p.type === 'STS') || originalActivePeriod;
  const asasPeriod = periods.find((p) => p.type === 'ASAS') || originalActivePeriod;

  const activatePeriod = async (periodId: string) => {
    await fetch(`${BASE_URL}/api/periods/${periodId}/activate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
  };

  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    const shotPage = await browser.newPage();
    await shotPage.setViewport({ width: 1366, height: 860, deviceScaleFactor: 1 });
    await shotPage.goto(BASE_URL, { waitUntil: 'networkidle0' });

    const pdfPage = await browser.newPage();
    await pdfPage.setViewport({ width: 1200, height: 1600 });

    let currentMode: 'STS' | 'ASAS' = originalActivePeriod?.type || 'STS';

    const onlyArg = process.argv.find((a) => a.startsWith('--only='));
    const roleFilter = onlyArg
      ? new Set(
          onlyArg
            .slice('--only='.length)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        )
      : null;
    const guidesToBuild = roleFilter
      ? ROLE_GUIDES.filter((g) => roleFilter.has(g.role))
      : ROLE_GUIDES;

    if (guidesToBuild.length === 0) {
      throw new Error(`Tidak ada panduan yang cocok dengan filter: ${onlyArg}`);
    }

    for (const guide of guidesToBuild) {
      console.log(`[MANUAL] Memproses ${guide.filename}...`);
      const token = await loginApi(guide.username);
      const screenshots: Array<string | null> = [];

      for (const step of guide.steps) {
        const desiredMode: 'STS' | 'ASAS' = step.requiresAsas ? 'ASAS' : 'STS';
        const targetPeriod = desiredMode === 'ASAS' ? asasPeriod : stsPeriod;
        if (targetPeriod && currentMode !== desiredMode) {
          await activatePeriod(targetPeriod._id);
          currentMode = desiredMode;
        }
        const shot = await capturePageScreenshot(
          shotPage,
          step.useLoginPage ? null : token,
          step.pageId,
          step.useLoginPage
        );
        screenshots.push(shot);
      }

      const html = buildManualHtml(
        guide,
        screenshots,
        logoDataUri,
        schoolInfo.nama_sekolah || 'SMP IBNU AQIL',
        schoolInfo.alamat || 'Kabupaten Bogor, Jawa Barat',
        schoolInfo.npsn || '20231072'
      );

      await pdfPage.setContent(html, { waitUntil: 'load' });
      const outFile = path.resolve(OUTPUT_DIR, guide.filename);
      await pdfPage.pdf({
        path: outFile,
        format: 'A4',
        printBackground: true,
        margin: { top: '12mm', right: '12mm', bottom: '14mm', left: '12mm' },
      });
      const stats = fs.statSync(outFile);
      console.log(`[MANUAL DONE] ${guide.filename} (${Math.round(stats.size / 1024)} KB)`);
    }
  } finally {
    if (originalActivePeriod) {
      await activatePeriod(originalActivePeriod._id).catch(() => {});
    }
    await browser.close();
  }
}

main().catch((err) => {
  console.error('[MANUAL ERROR]', err);
  process.exit(1);
});
