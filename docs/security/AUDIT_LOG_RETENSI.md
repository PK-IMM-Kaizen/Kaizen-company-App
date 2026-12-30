# Audit Log: Retensi dan Ekspor

Prosedur untuk tabel `public.system_logs` setelah migrasi `20261230000100_audit_log_protection`.

## Kebijakan

| Hal | Ketentuan |
|---|---|
| Masa simpan | 12 bulan sejak `created_at` |
| Ekspor | CSV bulanan, oleh superadmin, setiap awal bulan untuk bulan sebelumnya |
| Lokasi arsip | Penyimpanan internal pengurus (bukan repository, bukan folder publik) |
| Isi arsip | Waktu (UTC), aksi, modul, tipe, email aktor, target, keterangan |
| Tidak boleh ada di arsip | Kata sandi, token, secret, cookie, IP mentah, user-agent lengkap |
| Penghapusan | Hanya baris yang sudah lewat 12 bulan, hanya lewat fungsi retensi, hanya setelah ekspornya tersedia |

## Perlindungan yang berlaku

- Baris log tidak bisa diubah, dihapus, atau di-TRUNCATE oleh siapa pun lewat API, termasuk service role.
- Pemilik database pun ditolak trigger, kecuali lewat `private.purge_expired_system_logs()`.
- Fungsi itu hanya menghapus baris yang lebih tua dari 12 bulan.
- Fungsi itu tidak bisa dipanggil `anon`, `authenticated`, atau `service_role`. Jalankan dari SQL Editor oleh pemilik project.

## Ekspor bulanan

1. Masuk dashboard sebagai superadmin.
2. Buka `https://www.imm-kaizen.org/api/system-logs/export?bulan=YYYY-MM`. Contoh: `bulan=2026-12`.
3. File `system-logs-YYYY-MM.csv` terunduh.
4. Simpan di arsip internal. Catat jumlah baris dan tanggal ekspor di catatan arsip.

Saat ekspor, server menyamarkan IP, user-agent lengkap, dan pola token atau secret. Penyamaran ini juga berlaku untuk log login lama, yang dulu menyimpan IP mentah. Sel yang diawali `=`, `+`, `-`, atau `@` diberi awalan `'` agar tidak dijalankan sebagai formula di spreadsheet.

Admin biasa tidak bisa mengekspor (403).

## Penghapusan retensi

Jalankan hanya bila keempat syarat terpenuhi:

1. **Inventaris.** Jalankan di SQL Editor:

   ```sql
   select date_trunc('month', created_at) as bulan, count(*)
   from public.system_logs
   group by 1
   order by 1;
   ```

2. **Periode terverifikasi.** Hanya bulan yang seluruhnya lebih tua dari 12 bulan yang akan terhapus:

   ```sql
   select count(*), max(created_at)
   from public.system_logs
   where created_at < now() - interval '12 months';
   ```

3. **Ekspor tersedia.** File CSV untuk setiap bulan pada langkah 2 sudah ada di arsip, dan jumlah barisnya cocok dengan inventaris.

4. **Hapus**, lalu catat jumlahnya di catatan arsip:

   ```sql
   select private.purge_expired_system_logs();
   ```

   Hasilnya adalah jumlah baris yang terhapus, dan harus sama dengan hasil langkah 2.

## Identitas sumber

- **IP:** log login dan log pengelolaan akun tidak menyimpan IP mentah. Yang disimpan adalah `ip_` ditambah 16 karakter HMAC-SHA256.
  - Kuncinya diturunkan dari `LOGIN_GUARD_SECRET` dengan label `kaizen-audit-ip-v1`.
  - IP yang sama menghasilkan nilai yang sama, jadi beberapa kejadian bisa dicocokkan tanpa membuka IP aslinya.
- **Perangkat:** hanya keluarga browser dan sistem operasi, misalnya `Chrome/Windows`.
- **Aktor:** tetap diambil dari sesi terverifikasi. IP bukan penanda aktor.
- **Rotasi `LOGIN_GUARD_SECRET`:** nilai HMAC lama tidak bisa lagi dicocokkan dengan yang baru. Catat tanggal rotasi di catatan arsip.

## Rollback

`supabase/rollback/20261230000100_down.sql` mengembalikan policy dan grant ke kondisi sebelum Fase 2. Data tidak disentuh. Setelah rollback, log kembali bisa diubah service role. Pakai rollback hanya untuk pemulihan darurat.

## Pengujian

```bash
bash supabase/tests/audit_log/run.sh
# tanpa Docker, memakai Postgres lokal sekali pakai:
LOCAL_PG_BIN="/c/Program Files/PostgreSQL/18/bin" bash supabase/tests/audit_log/run.sh
```
