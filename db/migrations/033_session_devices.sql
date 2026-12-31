-- 033: daftar perangkat di halaman Sesi. Hanya menambah dua kolom di tabel sesi; data keuangan tidak berubah.
-- public_id dipakai tampilan untuk menunjuk satu sesi, supaya hash token tidak pernah dikirim ke browser.
-- device hanya nama browser dan sistem ("Chrome · Windows"), tanpa alamat IP. NULL: belum dikenal.
ALTER TABLE owner_sessions
  ADD COLUMN public_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  ADD COLUMN device text CHECK (char_length(device) BETWEEN 1 AND 60);
