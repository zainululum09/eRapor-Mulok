# e-Rapor STS & Mulok — Sistem Manajemen Rapor Sekolah

Aplikasi web full-stack untuk manajemen **Rapor Tengah Semester (STS)** dan **Rapor Muatan Lokal (Mulok)** yang fleksibel, ramah pengguna non-teknis, dan terintegrasi Web Service Dapodik (tarik data satu arah).

## Fitur Utama

1. **Integrasi Dapodik (Tarik Data Satu Arah — Khusus Admin)**:
   - Pengaturan IP, Port (`5774`), dan Token Web Service Dapodik oleh Admin.
   - Tarik data Murid, Kelas, Guru, Mapel Reguler, serta Pembelajaran awal beserta fitur **Tarik Ulang** tanpa menghapus nilai yang sudah diinput.
   - Data Murid hasil tarikan tetap fleksibel untuk diedit, ditambah, atau dinonaktifkan (*soft delete*) secara manual.
   - Mendukung mode **Simulator Dapodik Lokal** untuk uji coba tanpa jaringan lokal Dapodik.
2. **Manajemen Akun & RBAC (JWT)**:
   - Format username otomatis huruf kecil tanpa spasi (contoh: `AGAM ABDILAH SAPUTRA` → `agamabdilahsaputra`).
   - Lima peran: **Admin**, **Kurikulum**, **Koordinator Ekskul**, **Guru Pengampu**, dan **Wali Kelas**.
3. **Menu Kurikulum Terstruktur**:
   - **Data Guru**, **Data Siswa**, **Data Kelas**, **Data Pembelajaran** (tabel guru dengan modal penugasan mapel dropdown + kelas checkbox & reset), **Mata Pelajaran** (Reguler & Mulok sub-mapel), **Data Mapping Rapor** (urutan & kelompok opsional/tanpa kelompok), dan **Tanggal Rapor**.
4. **Koordinator Ekskul & Saran Gemini 3.5**:
   - Dashboard statistik per ekskul, Daftar Ekskul, Penetapan Pembina Ekskul, Penentuan penilai ekskul (**Wali Kelas** vs **Pembina / Koordinator Ekskul**), dan Template Deskripsi Nilai dengan saran **Gemini 3.5** (Terima / Tolak / Edit).
5. **Input Nilai STS & Mulok + Perwalian & Cetak PDF (Puppeteer)**:
   - **STS (2 Halaman)** & **Mulok (1 Halaman)** cetak massal 1 kelas atau per murid, ditambah opsi cetak langsung via browser.
   - Folder `temp_pdf/` dibersihkan otomatis setelah diunduh atau setelah 30 menit.

---

## Instalasi & Menjalankan Secara Lokal

### Prasyarat
- **Node.js** v20+
- **MongoDB** (opsional di mode pengembangan; jika `MONGODB_URI` tidak aktif, server otomatis menjalankan MongoDB lokal untuk pengujian)
- **Chromium / Google Chrome** (untuk Puppeteer PDF)
- **GEMINI_API_KEY** (opsional, untuk fitur saran deskripsi ekskul dengan Gemini 3.5 di server)

### Langkah Instalasi

```bash
npm install
cp .env.example .env
```

Atur `.env` sesuai lingkungan sekolah Anda:
```env
MONGODB_URI="mongodb://127.0.0.1:27017/erapor_sts_mulok"
JWT_SECRET="ganti-dengan-kunci-rahasia-panjang"
DEFAULT_USER_PASSWORD="erapor123"
PUPPETEER_EXECUTABLE_PATH="/usr/bin/chromium"
```

Menjalankan mode pengembangan:
```bash
npm run dev
```

Build & jalankan mode produksi:
```bash
npm run build
npm start
```

Aplikasi berjalan di `http://localhost:3000`.

---

## Contoh Konfigurasi Web Service Dapodik

1. Buka aplikasi **Dapodik** sekolah sebagai Operator Sekolah → menu **Pengaturan** → **Web Service**.
2. Tambahkan aplikasi baru, salin **Token / Key** yang dihasilkan, dan catat **IP Server Dapodik** (misalnya `192.168.1.10`) beserta port default `5774`.
3. Masuk sebagai **Admin** di e-Rapor → buka menu **Koneksi WS & Tarik Data**.
4. Isi IP, Port (`5774`), Token Web Service Dapodik, simpan pengaturan, lalu klik **Tarik Data Sesuai Pengaturan**.

Endpoint Dapodik yang diakses (Read-Only):
- `GET http://<IP>:<PORT>/WebService/getGtk?npsn=<NPSN>`
- `GET http://<IP>:<PORT>/WebService/getRombonganBelajar?npsn=<NPSN>`
- `GET http://<IP>:<PORT>/WebService/getPesertaDidik?npsn=<NPSN>`

---

## Akun Bawaan (Seed Data)

Kata sandi bawaan: `erapor123` (dapat diubah oleh Admin di **Data Sekolah**).

| Peran | Username | Keterangan |
| :--- | :--- | :--- |
| **Admin Teknis** | `administrator` | Koneksi Dapodik & Tarik Data, Data Sekolah, Akun, Logo & TTD Kepsek |
| **Kurikulum / Panitia** | `sitirahmawati` | Data Guru, Siswa, Kelas, Pembelajaran, Mapel, Mapping & Tanggal Rapor |
| **Koordinator Ekskul** | `koordinatorekskul` | Dashboard Ekskul, Daftar Ekskul, Pembina, Deskripsi Nilai (Gemini 3.5) |
| **Wali Kelas 4A** | `agamabdilahsaputra` | Input Nilai, Kehadiran, Catatan, Rekap, Cetak PDF |
| **Guru Pengampu** | `nurulhidayah` | Input Nilai PAI, PKKA (sub-mapel), BTQ (IQRO) |
