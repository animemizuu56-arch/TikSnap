# TikSnap.io (versi Vercel)

## Deploy
1. Masuk ke akun Vercel, buka https://vercel.com/drop
2. Pilih file ZIP ini, pilih tim, beri nama proyek `tiksnap`, lalu Deploy.

`TIKSNAP_SECRET` dipakai untuk mengenkripsi token. Atur sebagai environment variable terenkripsi di Vercel; jangan commit file rahasia.
Paket Hobby hanya untuk pemakaian non-komersial.

## PWA
TikSnap dapat dipasang dari browser yang mendukung instalasi PWA. Service worker menyimpan shell aplikasi untuk akses antarmuka saat offline; endpoint API dan proses unduhan tetap memerlukan koneksi internet.

## Perbedaan dari versi server
- Tanpa penyimpanan di memori: data unduhan ada di token terenkripsi (berlaku 30 menit).
- Nama file memakai jam dan angka acak sebagai pengganti nomor urut.
- Batas file 200 MB, waktu proses 300 detik, rate limit berlaku per instance.
- Progres tampil saat file dikirim dari server ke browser.

## Lokal
1. Salin `.env.example` menjadi `.env`, lalu isi `TIKSNAP_SECRET` dengan nilai rahasia milikmu.
2. `pip install -r requirements.txt`
3. `uvicorn app.main:app --port 8000`

File `app/secret.key` tidak disertakan dalam arsip hasil pembaruan. Di Vercel, variabel `TIKSNAP_SECRET` sudah disiapkan secara terenkripsi untuk project ini.
