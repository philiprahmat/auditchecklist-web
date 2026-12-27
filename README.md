# AuditChecklist — Evaluasi Kesiapan Berbobot & Aturan Kritis

Aplikasi web statis tanpa backend, tanpa login, dan tanpa dependensi eksternal/build step untuk menyusun *checklist* pemeriksaan berbobot dengan aturan item kritis (*hard-fail*), simulasi target kesiapan (*What-If*), *template* siap pakai, riwayat evaluasi lokal, cetak laporan rapi, serta portabilitas data melalui ringkasan teks, tautan URL hash, dan JSON.

## Live Demo
`https://philiprahmat.github.io/auditchecklist-web/`

## Fitur Utama
- **Mesin Skor Berbobot & Aturan Kritis (*Hard-Fail*):**
  - Setiap item memiliki `id`, `title`, `category`, `weight` (angka positif), `status` (`pass` / Lolos, `fail` / Belum, `na` / Diabaikan), flag `isCritical`, dan `note` opsional.
  - Item `N/A` dikecualikan dari total bobot aktif; kondisi total bobot aktif = 0 ditangani aman tanpa `NaN`/`Infinity`.
  - Jika ada minimal satu item kritis berstatus Belum/Gagal, status otomatis menjadi **"Tertahan Item Kritis"** meskipun persentase skor tinggi.
  - Menampilkan metrik kesiapan utama, skor per kategori, dan **Daftar Prioritas Perbaikan** (kritis gagal dahulu, lalu bobot terbesar).
- **Simulasi Target Kesiapan ("What-If"):**
  - Masukkan target persentase kustom atau pilih preset (`75%`, `85%`, `95%`) untuk melihat proyeksi skor serta daftar item tercepat yang perlu diloloskan (tetap mematuhi aturan *hard-fail* kritis), lengkap dengan aksi terapkan langsung.
- **Manajemen Item, Pencarian/Filter & Template:**
  - Tambah, edit, **duplikasi item**, **pindah kategori cepat**, hapus, dan ubah status item secara langsung dengan **validasi inline spesifik per-field** (cegah judul kosong, bobot ≤ 0/NaN, dan duplikasi ID).
  - Filter cepat berdasarkan kategori, status (`Semua`, `Lolos`, `Belum / Gagal`, `Kritis`, `N/A`), dan pencarian kata kunci.
  - 3 *template* bawaan siap pakai (**Kesiapan Rilis Proyek Web**, **Persiapan Presentasi / Demo**, dan **Audit Keamanan & Dokumentasi Dasar**), buat *template* dari checklist aktif, ubah nama/hapus *template* kustom (dengan penjelasan jelas saat *template* bawaan terkunci), serta reset bawaan.
- **Riwayat Evaluasi, Cetak Laporan & Portabilitas Data:**
  - Simpan snapshot evaluasi lengkap dengan **catatan opsional** ke `localStorage` (dengan penanganan aman jika penyimpanan penuh/tidak tersedia), lihat selisih skor (*delta*) antar-evaluasi, hapus per entri, atau bersihkan riwayat dengan konfirmasi.
  - **Cetak Laporan** (*print-friendly* `@media print` dengan header ringkasan laporan), **Salin Ringkasan** (teks rapi siap kirim), **Salin Link** (`#data=...` Base64 UTF-8 dengan batas ukuran aman & penanganan hash rusak), **Salin JSON**, dan **Impor JSON** (file/teks dengan validasi struktur ketat).

## Struktur Modul
```
.
├── index.html               # Shell HTML semantik & aksesibel
├── .nojekyll                # Konfigurasi statis GitHub Pages
├── css/
│   └── styles.css           # Tema responsif mobile-first & print-friendly
├── js/
│   ├── main.js              # Entry point aplikasi
│   ├── core/
│   │   ├── constants.js     # Enum status, ambang skor, batas validasi & ukuran hash/JSON
│   │   ├── validation.js    # Validasi input & skema item/ID unik (error spesifik per field)
│   │   ├── scoring.js       # Mesin skor berbobot, hard-fail, prioritas, delta, simulasi What-If
│   │   ├── templates.js     # 3 template bawaan & helper kloning
│   │   └── portability.js   # Ringkasan teks, ekspor/impor JSON, hash UTF-8 aman
│   ├── state/
│   │   ├── storage.js       # Adaptor localStorage aman + fallback memori
│   │   └── store.js         # State store terpusat dengan revision counter selektif
│   └── ui/
│       ├── dom.js           # Helper DOM aman (textContent), toast, modal, clipboard
│       ├── render.js        # Renderer UI selektif berbasis DOM API
│       └── app.js           # Pengendali event, validasi inline, dan interaksi pengguna
└── tests/
    └── core.test.js         # Unit test mesin skor, What-If, validasi, store, & portabilitas
```

## Menjalankan & Pengujian Lokal
Karena menggunakan **ES Modules** murni tanpa dependensi eksternal, aplikasi dapat dijalankan langsung lewat server statis lokal:

```bash
# 1. Jalankan unit test modul inti & state (Node.js)
node --test tests/core.test.js

# 2. Cek sintaks seluruh modul JavaScript
node --check js/main.js

# 3. Jalankan server statis lokal (contoh Python)
python -m http.server 8080
```
Buka `http://localhost:8080` di browser (atau gunakan Apache XAMPP jika folder berada di `htdocs`).

## Deploy ke GitHub Pages
1. Pastikan seluruh perubahan sudah di-*commit* ke cabang `main` (termasuk file `.nojekyll` agar GitHub Pages menyajikan seluruh file statis apa adanya).
2. Push ke repositori GitHub:
   ```bash
   git add .
   git commit -m "Finalize AuditChecklist v1"
   git push origin main
   ```
3. Di repositori GitHub, buka **Settings → Pages**.
4. Pada bagian **Build and deployment**, pilih **Source: Deploy from a branch**, lalu pilih branch `main` dan folder `/ (root)`, kemudian klik **Save**.
5. Tunggu ±1–2 menit hingga situs aktif di `https://<username>.github.io/auditchecklist-web/`.

## Lisensi
Proyek ini menggunakan lisensi MIT.
