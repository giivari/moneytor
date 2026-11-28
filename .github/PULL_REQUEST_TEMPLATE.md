## Ringkasan Perubahan
<!-- Jelaskan secara singkat tujuan dan perubahan utama pada PR ini -->

## Checklist Verifikasi
- [ ] `npm run check` lulus 100% (`typecheck`, `lint` + `stylelint`, `test:unit`, `test:ui`)
- [ ] Tidak ada rahasia (`DATABASE_URL`, token, kunci API) maupun data pribadi (`local-data/`) yang ikut ter-commit
- [ ] Perubahan kontrak data/API sudah dicatat di `docs/CONTRACT.md` (atau N/A)
- [ ] Perubahan struktur/file fitur sudah disinkronkan di `docs/CODEBASE-MAP.md` (atau N/A)
- [ ] Jika ada perubahan skema DB: dibuat sebagai migrasi baru bernomor berikutnya (tanpa mengubah migrasi lama), `REQUIRED_MIGRATION` diperbarui, dan sudah diuji di branch staging Neon (atau N/A)
- [ ] Jika menyentuh UI/CSS: patuh token `src/app/tokens.css` (tanpa hex mentah / `!important` / `:root` baru) (atau N/A)

## Catatan Pengujian
<!-- Sebutkan tes tambahan (mis. npm run test:investments:db, npm run build, atau uji preview Vercel) -->
