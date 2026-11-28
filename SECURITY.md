# Kebijakan Keamanan (Security Policy)

`moneytor` adalah aplikasi pencatatan keuangan pribadi satu pemilik (tanpa pendaftaran publik), menggunakan autentikasi passkey WebAuthn dan PostgreSQL.

## Versi yang Didukung
Hanya cabang `main` terbaru yang secara aktif menerima perbaikan keamanan dan pembaruan dependensi.

## Melaporkan Kerentanan Keamanan
Jika Anda menemukan celah keamanan (misalnya bypass autentikasi/origin, kebocoran data, atau kerentanan dependensi):

1. **Jangan** membuka Issue publik yang memuat detail eksploitasi, kredensial, atau data pribadi.
2. Laporkan secara privat melalui fitur **GitHub Security Advisories** (*Security → Advisories → Report a vulnerability*) di repositori ini atau hubungi langsung pemilik repositori.
3. Sertakan deskripsi singkat, langkah reproduksi, dan potensi dampaknya agar dapat segera ditindaklanjuti.

## Praktik Keamanan Repositori
- Dilarang melakukan commit rahasia (`DATABASE_URL`, `MONETA_BOOTSTRAP_SECRET`, `CRON_SECRET`, kunci API harga) maupun data keuangan pribadi (`local-data/`, UUID, nama akun nyata).
- Seluruh route API wajib memeriksa sesi pemilik dan validasi origin/CSRF (kecuali pengecualian eksplisit yang dijaga `tests/architecture-guard.test.mjs`).
- Pembaruan celah dependensi rutin mengikuti [docs/MAINTENANCE.md](docs/MAINTENANCE.md).
