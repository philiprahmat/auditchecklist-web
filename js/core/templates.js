/**
 * Template bawaan AuditChecklist dan helper kloning template.
 */

import { ITEM_STATUS } from "./constants.js";

const BUILT_IN_TEMPLATE_DATA = [
  {
    id: "builtin-web-release",
    name: "Kesiapan Rilis Proyek Web",
    description: "Pemeriksaan menyeluruh sebelum deploy aplikasi web ke produksi.",
    builtIn: true,
    items: [
      {
        id: "web-build",
        title: "Build produksi sukses tanpa error & peringatan fatal",
        category: "Fungsionalitas",
        weight: 5,
        status: ITEM_STATUS.PASS,
        isCritical: true,
        note: "Pastikan tidak ada error di console browser dan seluruh aset dimuat.",
      },
      {
        id: "web-core-flow",
        title: "Alur pengguna utama sudah diuji end-to-end",
        category: "Fungsionalitas",
        weight: 5,
        status: ITEM_STATUS.PASS,
        isCritical: true,
        note: "Uji tambah, edit, hapus, filter, serta kondisi data kosong.",
      },
      {
        id: "web-mobile",
        title: "Tampilan responsif nyaman di HP tanpa horizontal overflow",
        category: "Performa & UX",
        weight: 4,
        status: ITEM_STATUS.PASS,
        isCritical: false,
        note: "Periksa pada lebar layar 360px, 768px, dan 1280px.",
      },
      {
        id: "web-a11y",
        title: "Kontras warna, label form, dan navigasi keyboard memadai",
        category: "Performa & UX",
        weight: 3,
        status: ITEM_STATUS.FAIL,
        isCritical: false,
        note: "Cek fokus tombol dan atribut aria pada komponen interaktif.",
      },
      {
        id: "web-xss",
        title: "Tidak ada kredensial sensitif & input pengguna dirender aman",
        category: "Keamanan",
        weight: 5,
        status: ITEM_STATUS.FAIL,
        isCritical: true,
        note: "Gunakan textContent, hindari innerHTML dari data eksternal.",
      },
      {
        id: "web-https",
        title: "Seluruh aset & tautan eksternal menggunakan HTTPS",
        category: "Keamanan",
        weight: 3,
        status: ITEM_STATUS.PASS,
        isCritical: false,
        note: "",
      },
      {
        id: "web-seo",
        title: "Meta description, judul halaman, dan README sudah diperbarui",
        category: "Deployment",
        weight: 2,
        status: ITEM_STATUS.PASS,
        isCritical: false,
        note: "",
      },
      {
        id: "web-rollback",
        title: "Rencana rollback atau commit stabil terakhir sudah siap",
        category: "Deployment",
        weight: 4,
        status: ITEM_STATUS.FAIL,
        isCritical: false,
        note: "Tandai tag versi sebelum rilis ke cabang utama.",
      },
    ],
  },
  {
    id: "builtin-presentation",
    name: "Persiapan Presentasi / Demo",
    description: "Checklist sebelum presentasi proyek, sidang, atau demo ke klien.",
    builtIn: true,
    items: [
      {
        id: "demo-flow",
        title: "Alur cerita masalah → solusi → demo → dampak sudah jelas",
        category: "Materi & Alur",
        weight: 4,
        status: ITEM_STATUS.PASS,
        isCritical: false,
        note: "Pastikan durasi sesuai alokasi waktu.",
      },
      {
        id: "demo-data",
        title: "Data contoh demo realistis, bersih, dan bebas info sensitif",
        category: "Materi & Alur",
        weight: 5,
        status: ITEM_STATUS.FAIL,
        isCritical: true,
        note: "Ganti data uji coba yang mengandung nama/email pribadi.",
      },
      {
        id: "demo-env",
        title: "Aplikasi & slide berjalan lancar di perangkat presentasi",
        category: "Teknis & Perangkat",
        weight: 5,
        status: ITEM_STATUS.PASS,
        isCritical: true,
        note: "Uji resolusi proyektor dan mode layar penuh.",
      },
      {
        id: "demo-backup",
        title: "Tersedia cadangan offline (PDF slide / video rekaman demo)",
        category: "Teknis & Perangkat",
        weight: 4,
        status: ITEM_STATUS.FAIL,
        isCritical: false,
        note: "Antisipasi koneksi internet lambat di lokasi.",
      },
      {
        id: "demo-battery",
        title: "Baterai laptop penuh, charger siap, notifikasi dimatikan",
        category: "Teknis & Perangkat",
        weight: 3,
        status: ITEM_STATUS.PASS,
        isCritical: false,
        note: "Aktifkan mode Do Not Disturb.",
      },
      {
        id: "demo-rehearsal",
        title: "Gladi resik sudah dilakukan minimal satu kali dengan timer",
        category: "Komunikasi & Q&A",
        weight: 3,
        status: ITEM_STATUS.FAIL,
        isCritical: false,
        note: "",
      },
      {
        id: "demo-qa",
        title: "Daftar antisipasi pertanyaan sulit & poin jawaban sudah disiapkan",
        category: "Komunikasi & Q&A",
        weight: 3,
        status: ITEM_STATUS.PASS,
        isCritical: false,
        note: "",
      },
    ],
  },
  {
    id: "builtin-security-docs",
    name: "Audit Keamanan & Dokumentasi Dasar",
    description: "Pemeriksaan fondasi keamanan aplikasi, cadangan data, dan kerapian dokumen.",
    builtIn: true,
    items: [
      {
        id: "sec-secrets",
        title: "Tidak ada API key, password, atau token tersimpan di repositori",
        category: "Keamanan & Akses",
        weight: 5,
        status: ITEM_STATUS.FAIL,
        isCritical: true,
        note: "Periksa riwayat git dan file konfigurasi lokal.",
      },
      {
        id: "sec-validation",
        title: "Input pengguna dan impor JSON divalidasi dengan ketat",
        category: "Keamanan & Akses",
        weight: 5,
        status: ITEM_STATUS.PASS,
        isCritical: true,
        note: "Tolak nilai NaN, bobot negatif, dan tipe data tidak sesuai.",
      },
      {
        id: "sec-deps",
        title: "Tidak ada pustaka/dependensi usang dengan kerentanan diketahui",
        category: "Keamanan & Akses",
        weight: 4,
        status: ITEM_STATUS.NA,
        isCritical: false,
        note: "Proyek ini murni statis tanpa dependensi pihak ketiga.",
      },
      {
        id: "sec-backup",
        title: "Mekanisme ekspor/backup data lokal tersedia dan diuji",
        category: "Data & Backup",
        weight: 4,
        status: ITEM_STATUS.PASS,
        isCritical: false,
        note: "Uji ekspor lalu impor ulang ke sesi baru.",
      },
      {
        id: "sec-storage-err",
        title: "Penanganan error penyimpanan lokal (penuh/diblokir) aman",
        category: "Data & Backup",
        weight: 3,
        status: ITEM_STATUS.PASS,
        isCritical: false,
        note: "",
      },
      {
        id: "doc-readme",
        title: "README menjelaskan cara menjalankan, fitur utama, dan struktur proyek",
        category: "Dokumentasi",
        weight: 3,
        status: ITEM_STATUS.PASS,
        isCritical: false,
        note: "",
      },
      {
        id: "doc-license",
        title: "Lisensi proyek dan catatan batasan aplikasi tertulis jelas",
        category: "Dokumentasi",
        weight: 2,
        status: ITEM_STATUS.PASS,
        isCritical: false,
        note: "",
      },
    ],
  },
];

/**
 * Kloning mendalam daftar item agar mutasi UI tidak merusak data template asli.
 * @param {Array<object>} items
 * @returns {Array<object>}
 */
export function cloneItems(items = []) {
  return (Array.isArray(items) ? items : []).map((item) => ({
    id: String(item.id || ""),
    title: String(item.title || ""),
    category: String(item.category || "Umum"),
    weight: Number(item.weight) || 1,
    status: item.status === ITEM_STATUS.PASS || item.status === ITEM_STATUS.NA
      ? item.status
      : ITEM_STATUS.FAIL,
    isCritical: Boolean(item.isCritical),
    note: String(item.note || ""),
  }));
}

/**
 * Ambil salinan segar dari semua template bawaan.
 * @returns {Array<object>}
 */
export function getBuiltInTemplates() {
  return BUILT_IN_TEMPLATE_DATA.map((tpl) => ({
    id: tpl.id,
    name: tpl.name,
    description: tpl.description,
    builtIn: true,
    items: cloneItems(tpl.items),
  }));
}

/**
 * Ambil template bawaan default pertama.
 * @returns {object}
 */
export function getDefaultTemplate() {
  return getBuiltInTemplates()[0];
}
