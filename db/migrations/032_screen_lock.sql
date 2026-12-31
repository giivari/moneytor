-- 032: kunci layar dengan PIN. Hanya menambah dua tabel; data keuangan dan login passkey tidak berubah.
-- PIN pemilik (satu untuk semua perangkat) disimpan sebagai scrypt(PIN, garam), tidak pernah sebagai teks.
CREATE TABLE owner_screen_pin (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  pin_salt bytea NOT NULL CHECK (octet_length(pin_salt) = 16),
  pin_hash bytea NOT NULL CHECK (octet_length(pin_hash) = 32),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Status kunci per sesi browser. locked_at NULL: sesi terbuka yang hanya menyimpan jumlah PIN salah.
CREATE TABLE owner_session_locks (
  token_hash text PRIMARY KEY REFERENCES owner_sessions(token_hash) ON DELETE CASCADE,
  locked_at timestamptz,
  failed_attempts integer NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 5)
);
