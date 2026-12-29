import bcrypt from 'bcryptjs';
import { appConfig } from './config.js';
import {
  User,
  Period,
  ClassModel,
  Student,
  Subject,
  TeacherSubject,
  Grade,
  Attendance,
  Extracurricular,
  HomeroomNote,
  Setting,
  EkskulList,
  EkskulGradeDesc,
} from './models.js';
import { angkaKeTerbilang, hitungPredikat } from './utils.js';

export async function seedInitialData(): Promise<void> {
  const userCount = await User.countDocuments();
  if (userCount > 0) {
    await Setting.updateMany(
      {
        pdf_margin_top: 15,
        pdf_margin_right: 15,
        pdf_margin_bottom: 15,
        pdf_margin_left: 15,
      },
      {
        $set: {
          pdf_margin_top: 8,
          pdf_margin_right: 8,
          pdf_margin_bottom: 8,
          pdf_margin_left: 8,
        },
      }
    );
    if (appConfig.isProduction) {
      await Setting.updateMany(
        { dapodik_use_simulator: true },
        { $set: { dapodik_use_simulator: false } }
      );
    }
    return;
  }

  const defaultPass = appConfig.defaultUserPassword;
  const passwordHash = await bcrypt.hash(defaultPass, 10);

  if (!appConfig.seedDemoData) {
    const nowYear = new Date().getFullYear();
    const isSecondHalf = new Date().getMonth() >= 6;
    const defaultTa = isSecondHalf ? `${nowYear}/${nowYear + 1}` : `${nowYear - 1}/${nowYear}`;
    const defaultSemester: 'Ganjil' | 'Genap' = isSecondHalf ? 'Ganjil' : 'Genap';

    await Setting.create({
      nama_sekolah: appConfig.defaultSchoolName,
      alamat: appConfig.defaultSchoolAddress,
      npsn: appConfig.defaultSchoolNpsn,
      status_akreditasi: appConfig.defaultSchoolAkreditasi,
      kontak: appConfig.defaultSchoolKontak,
      email_sekolah: appConfig.defaultSchoolEmail,
      nama_kepsek: '',
      nip_kepsek: '',
      gelar_kepsek: '',
      default_password: defaultPass,
      dapodik_ip: '',
      dapodik_port: '5774',
      dapodik_token: '',
      dapodik_use_simulator: false,
      tempat_cetak: '',
      titimangsa: '',
      temp_cleanup_minutes: 30,
      ekskul_input_by: 'walikelas',
      pdf_margin_top: 8,
      pdf_margin_right: 8,
      pdf_margin_bottom: 8,
      pdf_margin_left: 8,
    });

    await User.create({
      username: 'administrator',
      password: passwordHash,
      role: 'admin',
      nama_lengkap: 'ADMINISTRATOR',
      nip: '',
      nuptk: '',
      gelar: '',
      is_dapodik: false,
      is_active: true,
    });

    await Period.create({
      tahun_ajaran: defaultTa,
      semester: defaultSemester,
      type: 'ASAS',
      is_active: true,
    });

    console.log(
      `[SEED] Mode produksi bersih aktif: membuat akun "administrator" dan pengaturan awal untuk "${appConfig.defaultSchoolName}".`
    );
    return;
  }

  await Setting.create({
    nama_sekolah: process.env.DEFAULT_SCHOOL_NAME?.trim() || 'SMP IBNU AQIL',
    alamat:
      process.env.DEFAULT_SCHOOL_ADDRESS?.trim() ||
      'Jl. Lingkar Laladon No. 256, Laladon, Kec. Ciomas, Kab. Bogor, Jawa Barat 16610',
    npsn: process.env.DEFAULT_SCHOOL_NPSN?.trim() || '20231072',
    status_akreditasi: process.env.DEFAULT_SCHOOL_AKREDITASI?.trim() || 'Terakreditasi A',
    kontak: process.env.DEFAULT_SCHOOL_KONTAK?.trim() || '(0251) 8632104 · info@smpibnuaqil.sch.id',
    email_sekolah: process.env.DEFAULT_SCHOOL_EMAIL?.trim() || 'info@smpibnuaqil.sch.id',
    nama_kepsek: 'ADE IRAWAN',
    nip_kepsek: '197504122000031004',
    gelar_kepsek: 'S.Pd.I',
    default_password: defaultPass,
    dapodik_ip: appConfig.isProduction ? '' : '127.0.0.1',
    dapodik_port: '5774',
    dapodik_token: appConfig.isProduction ? '' : 'dapodik-ws-token-2025',
    dapodik_use_simulator: !appConfig.isProduction,
    tempat_cetak: 'Ciomas',
    titimangsa: '20 Oktober 2025',
    temp_cleanup_minutes: 30,
    ekskul_input_by: 'walikelas',
    pdf_margin_top: 8,
    pdf_margin_right: 8,
    pdf_margin_bottom: 8,
    pdf_margin_left: 8,
  });

  const adminUser = await User.create({
    username: 'administrator',
    password: passwordHash,
    role: 'admin',
    nama_lengkap: 'ADMINISTRATOR SISTEM',
    nip: '198801012015021001',
    gelar: 'S.Kom',
    is_dapodik: false,
    is_active: true,
  });

  const kurikulumUser = await User.create({
    username: 'sitirahmawati',
    password: passwordHash,
    role: 'kurikulum',
    nama_lengkap: 'SITI RAHMAWATI',
    nip: '198305142008012005',
    nuptk: '4846761662300012',
    gelar: 'M.Pd',
    is_dapodik: true,
    is_active: true,
  });

  await User.create({
    username: 'koordinatorekskul',
    password: passwordHash,
    role: 'koordinator_ekskul',
    nama_lengkap: 'RAHMAT FAUZI',
    nip: '198702102015021002',
    gelar: 'S.Pd',
    is_dapodik: false,
    is_active: true,
  });

  const wali4A = await User.create({
    username: 'agamabdilahsaputra',
    password: passwordHash,
    role: 'wali_kelas',
    nama_lengkap: 'AGAM ABDILAH SAPUTRA',
    nip: '199108172019031008',
    nuptk: '7149769670130043',
    gelar: 'S.Pd',
    is_dapodik: true,
    is_active: true,
  });

  const wali4B = await User.create({
    username: 'dewilestari',
    password: passwordHash,
    role: 'wali_kelas',
    nama_lengkap: 'DEWI LESTARI',
    nip: '198911222014022003',
    nuptk: '6454767668230022',
    gelar: 'S.Pd',
    is_dapodik: true,
    is_active: true,
  });

  const guruAgama = await User.create({
    username: 'nurulhidayah',
    password: passwordHash,
    role: 'guru',
    nama_lengkap: 'NURUL HIDAYAH',
    nip: '199003102020122011',
    nuptk: '3642768669230051',
    gelar: 'S.Pd.I',
    is_dapodik: true,
    is_active: true,
  });

  const guruPjok = await User.create({
    username: 'budisantoso',
    password: passwordHash,
    role: 'guru',
    nama_lengkap: 'BUDI SANTOSO',
    nip: '',
    nuptk: '',
    gelar: 'S.Pd',
    is_dapodik: false,
    is_active: true,
  });

  // Periods (2x per semester: STS & ASAS)
  const pStsGanjil = await Period.create({
    tahun_ajaran: '2025/2026',
    semester: 'Ganjil',
    type: 'STS',
    titimangsa: '20 Oktober 2025',
    is_active: true,
  });
  const pAsasGanjil = await Period.create({
    tahun_ajaran: '2025/2026',
    semester: 'Ganjil',
    type: 'ASAS',
    titimangsa: '19 Desember 2025',
    is_active: false,
  });
  await Period.create({
    tahun_ajaran: '2025/2026',
    semester: 'Genap',
    type: 'STS',
    titimangsa: '23 Maret 2026',
    is_active: false,
  });
  await Period.create({
    tahun_ajaran: '2025/2026',
    semester: 'Genap',
    type: 'ASAS',
    titimangsa: '19 Juni 2026',
    is_active: false,
  });

  // Classes (SMP Ibnu Aqil)
  const kelas4A = await ClassModel.create({
    nama_kelas: 'Kelas 7A',
    tingkat: 7,
    wali_kelas_id: wali4A._id,
    dapodik_id: 'dapodik-rombel-7a',
  });
  const kelas4B = await ClassModel.create({
    nama_kelas: 'Kelas 7B',
    tingkat: 7,
    wali_kelas_id: wali4B._id,
    dapodik_id: 'dapodik-rombel-7b',
  });

  // Students in 7A & 7B
  const murid4A = await Student.insertMany([
    { nisn: '0124829101', nis: '252607001', nama: 'ADITYA PRATAMA', jk: 'L', kelas_id: kelas4A._id, dapodik_id: 'dap-s-01' },
    { nisn: '0124829102', nis: '252607002', nama: 'AISYAH PUTRI RAMADHANI', jk: 'P', kelas_id: kelas4A._id, dapodik_id: 'dap-s-02' },
    { nisn: '0124829103', nis: '252607003', nama: 'BAGAS KURNIAWAN', jk: 'L', kelas_id: kelas4A._id, dapodik_id: 'dap-s-03' },
    { nisn: '0124829104', nis: '252607004', nama: 'CHELSEA ANINDYA', jk: 'P', kelas_id: kelas4A._id, dapodik_id: 'dap-s-04' },
    { nisn: '0124829105', nis: '252607005', nama: 'DANISH ARKANANTA', jk: 'L', kelas_id: kelas4A._id, dapodik_id: 'dap-s-05' },
    { nisn: '0124829106', nis: '252607006', nama: 'FATIMAH AZZAHRA', jk: 'P', kelas_id: kelas4A._id, dapodik_id: 'dap-s-06' },
  ]);

  await Student.insertMany([
    { nisn: '0124829201', nis: '252607007', nama: 'GILANG RAMADHAN', jk: 'L', kelas_id: kelas4B._id, dapodik_id: 'dap-s-07' },
    { nisn: '0124829202', nis: '252607008', nama: 'HANIFAH ZAHRA', jk: 'P', kelas_id: kelas4B._id, dapodik_id: 'dap-s-08' },
    { nisn: '0124829203', nis: '252607009', nama: 'IQBAL MAULANA', jk: 'L', kelas_id: kelas4B._id, dapodik_id: 'dap-s-09' },
    { nisn: '0124829204', nis: '252607010', nama: 'KEYSHA SALSABILA', jk: 'P', kelas_id: kelas4B._id, dapodik_id: 'dap-s-10' },
  ]);

  // Regular Subjects SMP (Default Tanpa Kelompok)
  const pai = await Subject.create({ nama_mapel: 'Pendidikan Agama Islam dan Budi Pekerti', kode_mapel: 'PAI', kelompok: '', is_mulok: false, kkm: 75, format_nilai: 'angka', urutan: 1, is_dapodik: true });
  const ppkn = await Subject.create({ nama_mapel: 'Pendidikan Pancasila', kode_mapel: 'PPKN', kelompok: '', is_mulok: false, kkm: 75, format_nilai: 'angka', urutan: 2, is_dapodik: true });
  const bindo = await Subject.create({ nama_mapel: 'Bahasa Indonesia', kode_mapel: 'BIND', kelompok: '', is_mulok: false, kkm: 75, format_nilai: 'angka', urutan: 3, is_dapodik: true });
  const mtk = await Subject.create({ nama_mapel: 'Matematika', kode_mapel: 'MTK', kelompok: '', is_mulok: false, kkm: 72, format_nilai: 'angka', urutan: 4, is_dapodik: true });
  const ipas = await Subject.create({ nama_mapel: 'Ilmu Pengetahuan Alam (IPA)', kode_mapel: 'IPA', kelompok: '', is_mulok: false, kkm: 75, format_nilai: 'angka', urutan: 5, is_dapodik: true });
  const ips = await Subject.create({ nama_mapel: 'Ilmu Pengetahuan Sosial (IPS)', kode_mapel: 'IPS', kelompok: '', is_mulok: false, kkm: 75, format_nilai: 'angka', urutan: 6, is_dapodik: true });
  const bing = await Subject.create({ nama_mapel: 'Bahasa Inggris', kode_mapel: 'BING', kelompok: '', is_mulok: false, kkm: 75, format_nilai: 'angka', urutan: 7, is_dapodik: true });
  const pjok = await Subject.create({ nama_mapel: 'Pendidikan Jasmani, Olahraga, dan Kesehatan', kode_mapel: 'PJOK', kelompok: '', is_mulok: false, kkm: 75, format_nilai: 'angka', urutan: 8, is_dapodik: true });
  const seni = await Subject.create({ nama_mapel: 'Seni Budaya', kode_mapel: 'SENI', kelompok: '', is_mulok: false, kkm: 75, format_nilai: 'angka', urutan: 9, is_dapodik: true });
  const inf = await Subject.create({ nama_mapel: 'Informatika', kode_mapel: 'INF', kelompok: '', is_mulok: false, kkm: 75, format_nilai: 'angka', urutan: 10, is_dapodik: true });

  // Mulok Subjects
  const pkka = await Subject.create({
    nama_mapel: 'PKKA (Praktik Ibadah & Akhlak)',
    kode_mapel: 'PKKA',
    kelompok: 'Mulok',
    is_mulok: true,
    kkm: 75,
    format_nilai: 'angka',
    urutan: 9,
    is_dapodik: false,
    sub_mapel: [
      { nama_sub: 'Adzan dan Iqomah', kkm: 75, format_nilai: 'angka' },
      { nama_sub: 'Shalat Dhuha', kkm: 75, format_nilai: 'angka' },
      { nama_sub: "Shalat Jama' Qashar", kkm: 75, format_nilai: 'angka' },
    ],
  });

  const btq = await Subject.create({
    nama_mapel: "Baca Tulis Al-Qur'an (IQRO)",
    kode_mapel: 'BTQ',
    kelompok: 'Mulok',
    is_mulok: true,
    kkm: 75,
    format_nilai: 'level',
    urutan: 10,
    is_dapodik: false,
  });

  const bSunda = await Subject.create({
    nama_mapel: 'Bahasa Sunda',
    kode_mapel: 'BSND',
    kelompok: 'Mulok',
    is_mulok: true,
    kkm: 72,
    format_nilai: 'angka',
    urutan: 11,
    is_dapodik: false,
  });

  // Teacher-Subject assignments
  await TeacherSubject.insertMany([
    { guru_id: guruAgama._id, mapel_id: pai._id, kelas_id: kelas4A._id },
    { guru_id: guruAgama._id, mapel_id: pai._id, kelas_id: kelas4B._id },
    { guru_id: guruAgama._id, mapel_id: pkka._id, kelas_id: kelas4A._id },
    { guru_id: guruAgama._id, mapel_id: pkka._id, kelas_id: kelas4B._id },
    { guru_id: guruAgama._id, mapel_id: btq._id, kelas_id: kelas4A._id },
    { guru_id: wali4A._id, mapel_id: ppkn._id, kelas_id: kelas4A._id },
    { guru_id: wali4A._id, mapel_id: bindo._id, kelas_id: kelas4A._id },
    { guru_id: wali4A._id, mapel_id: mtk._id, kelas_id: kelas4A._id },
    { guru_id: wali4A._id, mapel_id: ipas._id, kelas_id: kelas4A._id },
    { guru_id: wali4A._id, mapel_id: ips._id, kelas_id: kelas4A._id },
    { guru_id: wali4A._id, mapel_id: seni._id, kelas_id: kelas4A._id },
    { guru_id: wali4A._id, mapel_id: bSunda._id, kelas_id: kelas4A._id },
    { guru_id: guruPjok._id, mapel_id: pjok._id, kelas_id: kelas4A._id },
    { guru_id: guruPjok._id, mapel_id: pjok._id, kelas_id: kelas4B._id },
    { guru_id: kurikulumUser._id, mapel_id: bing._id, kelas_id: kelas4A._id },
    { guru_id: kurikulumUser._id, mapel_id: inf._id, kelas_id: kelas4A._id },
    { guru_id: wali4B._id, mapel_id: bindo._id, kelas_id: kelas4B._id },
    { guru_id: wali4B._id, mapel_id: mtk._id, kelas_id: kelas4B._id },
  ]);

  // Ekskul master list
  const seededEkskuls = await EkskulList.insertMany([
    { nama_ekskul: 'Pramuka', pembina: 'Agam Abdilah Saputra, S.Pd', pembina_id: wali4A._id },
    { nama_ekskul: 'Paskibra', pembina: 'Budi Santoso, S.Pd', pembina_id: guruPjok._id },
    { nama_ekskul: 'Marawis / Hadroh', pembina: 'Nurul Hidayah, S.Pd.I', pembina_id: guruAgama._id },
    { nama_ekskul: 'Futsal', pembina: 'Budi Santoso, S.Pd', pembina_id: guruPjok._id },
    { nama_ekskul: 'Seni Tari Tradisional', pembina: 'Dewi Lestari, S.Pd', pembina_id: wali4B._id },
  ]);

  // Ekskul grade description templates
  const pramukaDoc = seededEkskuls[0];
  const marawisDoc = seededEkskuls[2];
  await EkskulGradeDesc.insertMany([
    {
      ekskul_id: pramukaDoc._id,
      nilai: 'A',
      deskripsi: 'Sangat aktif, disiplin, dan mampu memimpin regu dalam kegiatan kepramukaan, PBB, serta tali-temali.',
    },
    {
      ekskul_id: pramukaDoc._id,
      nilai: 'B',
      deskripsi: 'Aktif mengikuti latihan rutin Pramuka serta mampu bekerja sama dengan baik dalam kegiatan kelompok.',
    },
    {
      ekskul_id: marawisDoc._id,
      nilai: 'A',
      deskripsi: 'Sangat terampil memainkan instrumen marawis dengan kekompakan irama yang sangat baik.',
    },
    {
      ekskul_id: marawisDoc._id,
      nilai: 'B',
      deskripsi: 'Disiplin berlatih dan mampu mengikuti irama tabuhan dasar marawis bersama tim.',
    },
  ]);

  // Sample STS & ASAS grades for Kelas 7A so teachers & homeroom can see live data immediately
  const regularMapels = [pai, ppkn, bindo, mtk, ipas, ips, bing, pjok, seni, inf, bSunda];
  const sampleScores = [88, 84, 86, 82, 85, 84, 81, 90, 87, 86, 84];
  const capaianTemplates: Record<string, string> = {
    PAI: 'Ananda menunjukkan pemahaman sangat baik dalam materi adab dan tata cara ibadah harian.',
    PPKN: 'Ananda mampu menerapkan nilai-nilai Pancasila dalam kerja sama kelompok di kelas.',
    BIND: 'Ananda terampil membaca pemahaman dan menulis teks narasi secara runtut.',
    MTK: 'Ananda menguasai operasi hitung bilangan bulat dan aljabar dasar dengan ketelitian baik.',
    IPA: 'Ananda aktif melakukan pengamatan ilmiah dan mampu mempresentasikan hasil percobaan.',
    IPS: 'Ananda memahami interaksi sosial dan keragaman kondisi geografis Indonesia dengan baik.',
    BING: 'Ananda mampu mengenali kosakata dasar dan melakukan percakapan sederhana.',
    PJOK: 'Ananda menunjukkan koordinasi gerak dasar dan sportivitas yang sangat baik saat praktik.',
    SENI: 'Ananda kreatif dalam berkarya seni rupa dan percaya diri saat tampil.',
    INF: 'Ananda terampil menggunakan perangkat lunak perkantoran dan berpikir komputasional.',
    BSND: 'Ananda terampil menggunakan unggah-ungguh basa Sunda dalam percakapan sehari-hari.',
  };

  const gradeDocs: Array<Record<string, unknown>> = [];
  murid4A.forEach((student, sIdx) => {
    regularMapels.forEach((subj, mIdx) => {
      const score = Math.min(98, Math.max(72, sampleScores[mIdx] + ((sIdx % 4) - 1) * 3));
      gradeDocs.push({
        student_id: student._id,
        period_id: pStsGanjil._id,
        subject_id: subj._id,
        sub_subject_id: null,
        nilai_angka: score,
        nilai_huruf: '',
        predikat: hitungPredikat(score, '', subj.kkm, 'angka'),
        terbilang: angkaKeTerbilang(score),
        capaian_kompetensi: capaianTemplates[subj.kode_mapel || 'PAI'] || 'Menunjukkan perkembangan belajar yang baik.',
      });
    });

    // BTQ level for STS & ASAS
    const iqroLevel = sIdx % 2 === 0 ? 'IQRO 5' : 'IQRO 4';
    gradeDocs.push({
      student_id: student._id,
      period_id: pStsGanjil._id,
      subject_id: btq._id,
      sub_subject_id: null,
      nilai_angka: null,
      nilai_huruf: iqroLevel,
      predikat: hitungPredikat(null, iqroLevel, btq.kkm, 'level'),
      terbilang: iqroLevel,
      capaian_kompetensi: `Mampu membaca ${iqroLevel} dengan makhraj dan kelancaran yang baik.`,
    });

    gradeDocs.push({
      student_id: student._id,
      period_id: pAsasGanjil._id,
      subject_id: btq._id,
      sub_subject_id: null,
      nilai_angka: null,
      nilai_huruf: sIdx % 2 === 0 ? 'IQRO 6' : 'IQRO 5',
      predikat: hitungPredikat(null, sIdx % 2 === 0 ? 'IQRO 6' : 'IQRO 5', btq.kkm, 'level'),
      terbilang: sIdx % 2 === 0 ? 'IQRO 6' : 'IQRO 5',
      capaian_kompetensi: 'Lancar membaca dengan tartil.',
    });

    // PKKA sub-subjects for ASAS Mulok
    pkka.sub_mapel.forEach((sub: { _id: unknown; kkm: number }, subIdx: number) => {
      const val = 82 + ((sIdx + subIdx) % 5) * 3;
      gradeDocs.push({
        student_id: student._id,
        period_id: pAsasGanjil._id,
        subject_id: pkka._id,
        sub_subject_id: sub._id,
        nilai_angka: val,
        nilai_huruf: '',
        predikat: hitungPredikat(val, '', sub.kkm, 'angka'),
        terbilang: angkaKeTerbilang(val),
        capaian_kompetensi: 'Terampil mempraktikkan tata cara ibadah sesuai tuntunan.',
      });
    });

    // Bahasa Sunda for ASAS Mulok
    const sundaVal = 80 + (sIdx % 4) * 3;
    gradeDocs.push({
      student_id: student._id,
      period_id: pAsasGanjil._id,
      subject_id: bSunda._id,
      sub_subject_id: null,
      nilai_angka: sundaVal,
      nilai_huruf: '',
      predikat: hitungPredikat(sundaVal, '', bSunda.kkm, 'angka'),
      terbilang: angkaKeTerbilang(sundaVal),
      capaian_kompetensi: 'Memahami kosakata dan aksara Sunda dasar.',
    });
  });

  await Grade.insertMany(gradeDocs);

  // Sample attendance, extracurriculars, homeroom notes for STS & ASAS
  for (const [idx, student] of murid4A.entries()) {
    for (const p of [pStsGanjil, pAsasGanjil]) {
      await Attendance.create({
        student_id: student._id,
        period_id: p._id,
        sakit: idx === 1 ? 1 : 0,
        izin: idx === 2 ? 2 : 0,
        tanpa_keterangan: 0,
      });

      await Extracurricular.create({
        student_id: student._id,
        period_id: p._id,
        nama_ekskul: 'Pramuka',
        keterangan: 'Sangat baik, aktif mengikuti latihan baris-berbaris dan tali-temali.',
      });

      if (idx % 2 === 0) {
        await Extracurricular.create({
          student_id: student._id,
          period_id: p._id,
          nama_ekskul: 'Marawis / Hadroh',
          keterangan: 'Baik, disiplin berlatih kekompakan tabuhan.',
        });
      }

      await HomeroomNote.create({
        student_id: student._id,
        period_id: p._id,
        catatan:
          idx % 2 === 0
            ? 'Pertahankan semangat belajar dan kedisiplinan selama di kelas. Terus asah ketelitian dalam mengerjakan latihan.'
            : 'Perkembangan belajar sudah baik. Tingkatkan kepercayaan diri saat berdiskusi bersama teman sekelas.',
      });
    }
  }

  console.log(
    `[SEED] Data awal berhasil dibuat (Admin: ${adminUser.username}, Kurikulum: ${kurikulumUser.username}, Wali Kelas: ${wali4A.username}, Guru: ${guruAgama.username}).`
  );
}
