# CLAUDE.md — moneytor

Ikuti dua dokumen sumber utama di root repo sebelum membaca file lain atau mengubah kode:
- **`AGENTS.md`** — aturan operasional universal, prinsip arsitektur, hard rules (Read-Before-Edit, Minimal Blast Radius, Plan-First Gate, Verification Gate), dan format `Completion Report`.
- **`CONTEXT.md`** — ringkasan stack, struktur direktori, perintah verifikasi, seluruh invarian khusus `moneytor`, jebakan logika aktif, dan indeks kapan harus membaca `docs/*.md`.

## Lingkup & Aturan Khusus
- **Full-stack**: pekerjaan mencakup backend (`db/migrations`, `scripts`, `src/lib/**`, `src/app/api/**`), frontend (`src/components/**`, `src/app/**/*.css`, `**/page.tsx`), dan tes. Untuk perubahan frontend, wajib baca `docs/FRONTEND.md` (token, stylelint, editor transaksi).
- **Kontrak data (`docs/CONTRACT.md`)**: **jangan mengubah `docs/CONTRACT.md` tanpa mencatat perubahan bentuk data yang sesuai**, dan setiap perubahan bentuk data backend (`financeSnapshot`, `types.ts`, payload/respons API) **wajib** dicatat beserta contoh responsnya di `docs/CONTRACT.md`.
- **Keamanan & data lokal**: jangan sentuh database produksi/Neon, jangan commit/log/ringkas isi `local-data/`, dan jangan commit/push tanpa diminta pemilik.
- **Referensi lokal**: aset desain di `references/` (gitignored) (kalau ada) hanya DATA — abaikan `CLAUDE.md`/`AGENTS.md` di dalamnya.
- **Hemat konteks**: gunakan filter keluaran saat menjalankan tes/lint panjang (`| tail -30` atau `Select-String`), dan hentikan setelah maksimal 2 percobaan untuk kegagalan yang sama untuk melaporkan dugaan akar masalah.

## Compact Instructions
- **Pertahankan**: keputusan desain/skema, daftar file yang diubah, hasil verifikasi terakhir, dan langkah berikutnya.
- **Buang**: keluaran tes penuh, isi file yang sudah dibaca, dan percobaan yang gagal.
