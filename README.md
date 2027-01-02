# MotionLyn (App) · v0.5.48 beta

Repo ini membangun APK lewat GitHub Actions (`.github/workflows/build.yml`): file web (`index.html`, `css`, `js`, `img`, `am`, `effects`)
disalin ke `android/app/src/main/assets`, lalu `gradle assembleRelease`. Hasil ada di **Actions → artifact** dan **Releases**.

## Yang baru di v0.5.48

- **Layar "Unggahan selesai":** setelah Unggah & buat link muncul tiga kartu yang bisa digeser: link (Salin / Bagikan), kode QR, dan QR dengan latar gambar proyek (Simpan / Bagikan).

## Yang baru di v0.5.47

- **Link ML:** "Dari link" jadi **Link ML**. Tempel link `hiurakyuu.web.id/#mlproyek/file/<nomor>/<kode>` untuk mengunduh dan mengimpor proyek.
- **Paket Proyek:** Ekspor → Paket Proyek → **Unggah & buat link** (atau simpan file .ml ke HP seperti biasa). Siapa pun yang punya link bisa mengunduh proyeknya.
- "Bagikan via link" yang lama (hanya jalan di claude.ai) diganti dengan Link ML.

## Yang baru di v0.5.46

- **Tombol tidak kepencet sendiri lagi** saat memilih layer (panel yang baru muncul di bawah jari tidak ikut terklik).
- **Dialog "Buang perubahan?" tidak muncul terus** setelah menekan Batal di editor vektor/gambar.
- **Hitbox vektor mengikuti bentuknya**, bagian setipis rambut tidak lagi melebarkan kotak.
- **Tombol play:** tahan lalu geser ke kiri-atas = ulang-ulang, ke kanan-atas = sekali.
- **Preview video** di pemilih media dibuat ulang: tanpa menu Download & ikon play raksasa.
- **Export via Cloud** dan **Unggah ke Cloud** tampil dengan label "Segera".

## Yang baru di v0.5.45

- **Media & Audio HP langsung tampil** di panel tambah layer (tanpa "Pilih file"). Di v0.5.43/44 galeri selalu kosong karena aplikasi memanggil jembatan Android yang salah.
- **Bingkai hitbox tetap terlihat saat diputar**, juga di mode pilih banyak.

## Yang baru di v0.5.44

- **Proyek disalin ke penyimpanan HP** (folder `MotionLyn/Proyek`). Kalau data aplikasi terhapus atau aplikasi dipasang ulang, proyek dipulihkan otomatis. Perlu izin "Akses semua file" (Android 11+).
- **Ekstrak Audio** dari video: suara jadi layer audio sendiri, video dibisukan.
- **Suara layer audio** sekarang diputar lewat Web Audio, supaya tidak bisu saat preview berat.
- **Info Media** untuk lagu yang berasal dari file video sekarang tertulis jelas, dan tulisan "null" dihilangkan.

## Yang baru di v0.5.43

- **Panel tambah layer gaya Alight Motion**: tab Bentuk (45+ bentuk), Media, Audio, Objek/Elemen, dan Template; di kanan Gambar Freehand, Gambar Vektor, dan Teks.
- **Preview sebelum ditambahkan**: foto & video tampil besar (lama tampil foto bisa diatur, bisa pilih banyak), lagu bisa diputar dulu dari daftar Lagu / Album / Artis / Folder.
- **Gambar Freehand** (pensil, kuas halus, isi bebas, penghapus) dan **Gambar Vektor** dengan **Edit Titik**.
- **Sisipkan proyek lain** sebagai grup dari tab Template / Elemen.
- **Tema pink / hijau**: Pengaturan atau pengaturan proyek → Warna tema.

## Yang baru di v0.5.42

- **Update di dalam aplikasi**: APK diunduh dan dipasang langsung (pertama kali Android meminta izin "Izinkan dari sumber ini"). Berlaku untuk update sesudah versi ini.
- **Pre-render / Pre-Export aktif**: layer tetap bisa dipilih untuk melihat hitbox (bingkai oranye), tetapi tidak bisa digeser, digabung, diduplikat, atau dihapus. Layer yang dikunci satu per satu juga tidak ikut digabung.
- Tombol "Buka kunci" kini gembok oranye bulat kecil di kiri preview.
- Pilih banyak layer lebih rapi: bingkai tipis di dalam video (hilang saat diputar), penanda di daftar layer tidak lagi garis pink tebal.
- **Chat global** layar penuh.

## Yang baru di v0.5.41

- **Downloader baru** (API MochiLyn): video (144p - 4K) atau audio (MP3 / M4A / asli), antrean & progres, bisa dibatalkan, proses dilanjutkan kalau layar ditutup; di APK hasil langsung diunduh ke Download/MotionLynApp.
- **AI HD** (tombol bintang di beranda): perbesar dan perjelas gambar 2x / 4x (Real-ESRGAN). Gambar diunggah ke cdn.zass.in. AI Chat tetap ada di menu yang sama.
- Sisa jatah API tampil di Downloader dan AI HD; kunci API bisa diganti lewat tombol "Kunci API".
- **Chat global**: SQL baru di `supabase/chat_global.sql` (batas kecepatan, anti spam, blokir). Selama SQL belum dijalankan, chat memakai tabel lama.

## Yang baru di v0.5.40

- **Editor 3D** untuk layer model .glb (tombol "Editor 3D" di bawah layer): tab Model, Rig, Animasi, Material, Cahaya, Tampilan; putar/perbesar/geser kamera, sumbu X/Y/Z, grid, x-ray, wireframe, mode Hasil.
- Rig: ketuk titik tulang lalu putar, puntir, atau geser langsung di layar; keyframe per tulang atau seluruh pose; koreksi bisa ditumpuk di atas animasi bawaan.
- Material per bagian (warna, kekasaran, logam, pendar, sembunyikan) dan preset cahaya.
- Magnet garis + sekarang juga berlaku saat menggeser lewat panel Move & Transform, dan menempel lebih kuat.
- Hitbox layer punya titik tengah (hijau saat menempel); bingkai layer dengan titik jangkar kini pas di gambarnya.
- Perbaikan: preset pose tidak lagi error pada rig tanpa tulang jari.

## Yang baru di v0.5.39

- APK **universal** ditambahkan, di samping 64bit, 32bit, dan lollipop.
- Notifikasi update menawarkan varian yang sama dengan yang terpasang (berlaku mulai dari versi ini; APK lama belum punya label varian).
- Garis tengah (+) dan bingkai layer dibuat lebih tipis.
- Pengaturan proyek: garis + bisa disembunyikan dan hanya muncul saat layer digeser; magnet diatur terpisah.

## Yang baru di v0.5.38

- Bisa dipasang di **Android 5.0 (Lollipop) ke atas**, sebelumnya hanya Android 10+. Di Android 5 perlu Android System WebView versi baru (aplikasi akan memberi tahu kalau terlalu lama).
- Tiga file unduhan: `64bit`, `32bit`, `lollipop`. Isinya sama (tidak ada kode native), jadi file mana pun bisa dipakai.
- Di Android 5–7 kualitas preview bawaan diturunkan ke 360 supaya lebih ringan (bisa diubah di Pengaturan proyek).

## Yang baru di v0.5.37

- Selesai ekspor (video, GIF, PNG, JPG) hasilnya langsung bisa dilihat di aplikasi.
- **Pre-render** dan **Pre-Export** bisa dipakai di mode Edit, Normal, dan Preview penuh (tombol Mode preview). Selama aktif semua layer terkunci; **Buka kunci** mematikannya, hasil rendernya tetap tersimpan.

## Yang baru di v0.5.36

- Garis **+** di tengah preview (atas–bawah dan kiri–kanan) dengan magnet: tengah layer menempel saat digeser. Bisa dimatikan di Pengaturan proyek (bawaan hidup). Garis tidak ikut diekspor dan disembunyikan saat diputar.

## Yang baru di v0.5.35

- Preview lebih ringan: saat diputar atau digeser dan frame-nya berat, gambar dirender lebih kecil secara otomatis. Begitu berhenti kembali tajam. Hasil ekspor tidak berubah.
- Tombol **Panjangkan** dan **Pindahkan** tidak lagi bergeser menimpa baris di bawahnya.
- Repeat Line: salinan yang berubah sekarang tampil di atas, sehingga efek putaran bertumpuk terlihat.

## Yang baru di v0.5.34

- Ekspor/render video, GIF, dan urutan frame hanya bisa dihentikan lewat tombol **Batalkan** (ketuk di luar dan tombol kembali tidak membatalkan).
- Menu layer jadi ringkas dua kolom.
- Playhead di luar layer: tombol **Panjangkan** dan **Pindahkan** layer ke playhead. Geser dan potong grup sekarang ikut membawa isinya.
- Impor XML Alight Motion: warna grup, kecepatan grup, efek pada objek null, Repeat Line, ukuran bentuk Pie, bayangan/bingkai yang dimatikan, glow pada layer berefek, dan bingkai stiker PNG mengikuti bentuk gambar.
- Ekspor XML kini menyimpan parameter bentuk AM (jari-jari, sudut, dan lain-lain).
- Preset yang sudah terlanjur diimpor perlu **diimpor ulang** dari XML aslinya supaya mendapat perbaikan impor.
- versionName `0.5.48 beta`, versionCode `548`.

## Yang baru di v0.5.33
- **Pinggiran seperti kaca pecah** diperbaiki: efek geser/gelombang/buram pada layer **Lift** (salin latar) sekarang memakai piksel tepi, bukan menyisakan celah yang memperlihatkan gambar di bawahnya.
- Ubin yang sesudahnya digerakkan/dibengkokkan kini ikut mengisi luar layar, jadi sambungannya tidak putus di pinggir.
- Proyek lama tidak perlu diimpor ulang untuk perbaikan ini.
- versionName `0.5.33 beta`, versionCode `533`.

## Yang baru di v0.5.32
- Impor AM: **warna isi beranimasi** (keyframe warna pada bentuk) sekarang terbaca. Pinggiran buram mode Difference di preset jadi berwarna, bukan abu-abu. **XML perlu diimpor ulang.**
- Kurva **Cyclic** dari AM mengikuti periode aslinya (perkiraan, belum dicocokkan dengan Alight Motion).
- versionName `0.5.32 beta`, versionCode `532`.

## Yang baru di v0.5.31
- **Grup/layer jadi bercermin tanpa Ubin**: diperbaiki. Bagian yang keluar layar sekarang diambil dari isi aslinya, bukan pantulan.
- **Browser Efek** tidak macet lagi saat dibuka: gambar contoh dibuat hanya untuk yang tampak, satu per satu, lalu disimpan di perangkat.
- Versi editing **AM**: kategori efek **XML · …** sekarang muncul di Browser Efek (sebelumnya hanya bisa lewat pencarian).
- versionName `0.5.31 beta`, versionCode `531`.

## Yang baru di v0.5.30
- Fitur **Celah** dihapus: efek berjalan apa adanya.
- Efek **Ubin/Tiles** menutup celah: efek gerak/bengkok/buram sesudahnya, juga posisi/putaran layer, disambung pola ubinnya ke arah celah, mengikuti saklar **Mirror** (cermin / ulang).
- Tombol ⛶ sekarang punya 3 **mode preview**: **Edit** (timeline lega), **Normal** (preview besar), dan **Preview penuh**.
- **Pre-render** dan **Pre-Export** ada di Preview penuh. Hasilnya **tersimpan di perangkat**: tetap ada setelah aplikasi ditutup, tidak dipakai kalau layer diubah, dan muncul lagi setelah di-undo.
- Kualitas preview baru: **Ultra rendah**.
- versionName `0.5.30 beta`, versionCode `530`.

## Yang baru di v0.5.29
- Efek **Buram** pada layer **Mask** dan bentuk warna polos sekarang terlihat (tepinya lembut seperti di Alight Motion), tidak lagi dipotong oleh "Celah: Mati".
- Bayangan dari preset AM diimpor lebih pekat (impor ulang presetnya agar ikut berubah).
- versionName `0.5.29 beta`, versionCode `529`.

## Yang baru di v0.5.28
- **Preview penuh** (ikon ⛶ di bawah preview, juga di Editor Template): layar penuh dengan putar, geser posisi, dan ulang.
- **Pre-render**: di preview penuh, render proyek jadi video ringan supaya mulus walau efeknya berat.
- **Pre-Export**: di layar Ekspor, tonton hasil dengan setelan ekspor asli, lalu **Simpan** tanpa render ulang.
- **Font** pindah ke **Editor Template** (ikon film di bar atas; titik merah bila ada font hilang).
- Tombol Mobile/Desktop di bar atas editor dihapus (masih ada di Pengaturan).
- Perbaikan: ekspor MP4 proyek berisi **grup** tidak lagi tertutup pola kotak-kotak abu.
- Progres ekspor GIF / urutan gambar dan notifikasi tidak lagi tersembunyi di belakang layar Ekspor.
- versionName `0.5.28 beta`, versionCode `528`.

## Yang baru di v0.5.27
- **Impor font** (.ttf / .otf): tersimpan di perangkat, bisa dipilih di layer teks (Edit Teks → Font). Proyek dengan font hilang menampilkan daftar untuk mengimpor atau mengganti (kini lewat Editor Template). Font di dalam paket `.zip` AM ikut terpasang.
- Impor AM: **bingkai** (border), **bayangan**, **pivot**, ukuran teks, dan font bernama ikut diimpor; efek **Lift** tidak lagi membuat layar hitam saat ada layer mask.
- **Buram Gerak / Motion Blur** tidak lagi terlalu kuat: kekuatan setengah (setara rana 180°), rata-rata sampel diperbaiki, dan efek Ayun/Guncang tidak lagi membuat blur berlebihan.
- Untuk kekuatan lama/setara AM: Rana 720° (bawaan) atau Tune 2 (XML).
- **Impor Alight Motion**:
  - Induk/objek null jadi **Null object** MotionLyn (keyframe asli, tidak dibakar).
  - Blending `mask` dan `diff` dikenali.
  - Bentuk bebas (`<path>`), ukuran bawaan bentuk, bentuk tanpa isi, warna garis tepi, video pada bentuk, dan Drawing Progress ikut diimpor.
  - Proyek yang sudah terlanjur diimpor perlu **diimpor ulang**.
- **Ekspor XML**: grup, blending, Null/induk, gradasi, garis tepi, bingkai, bayangan, dan pivot tidak lagi hilang.
- versionName `0.5.27 beta`, versionCode `527`.

## Yang baru di v0.5.26
- Efek **Lift** sebelum Tiles kembali menyalin latar (sebelumnya menyalin warna layer sendiri).
- APK mengecek **update** di GitHub Releases setiap dibuka dan menawarkan unduhan (`js/35-update.js`).
- Saat menaikkan versi, samakan `js/01-core.js`, `android/app/build.gradle`, dan `build.yml`.
- versionName `0.5.26 beta`, versionCode `526`.

## Yang baru di v0.5.25
- Impor AM: semua kurva non-bezier disimpan **utuh** (`am:<teks asli>`), dipakai rumus kurva kustom, titik kuning muncul, dan ekspor XML mengembalikan teks aslinya. Jenis kurva yang belum dikenal dilaporkan.
- versionName `0.5.25 beta`, versionCode `525`.

## Yang baru di v0.5.24
- Kurva Elastic dikalibrasi ulang dari kurva AM (puncak pertama, lonjakan, kecuraman redaman).
- versionName `0.5.24 beta`, versionCode `524`.

## Yang baru di v0.5.23
- Kurva lanjutan punya **dua titik kuning** (Elastic: puncak pertama + waktu mereda; Bounce, Cyclic, Steps, Acak juga dua).
- versionName `0.5.23 beta`, versionCode `523`.

## Yang baru di v0.5.22
- Kurva lanjutan punya **titik kuning yang bisa ditarik** langsung di grafik, dan tombol **Balik kurva** untuk semua jenis kurva.
- versionName `0.5.22 beta`, versionCode `522`.

## Yang baru di v0.5.21
- Panel kurva: keluarga kurva parametrik **Elastic, Bounce, Cyclic, Steps, Elastic Steps, Acak** dengan slider parameter dan tombol Balik (reverse).
- versionName `0.5.21 beta`, versionCode `521`.

## Yang baru di v0.5.20
- Timeline menampilkan keyframe **per properti** (Posisi, Skala, Rotasi, dst.) saat panelnya terbuka: kecil, transparan, di tengah klip, dan bisa digeser.
- versionName `0.5.20 beta`, versionCode `520`.

## Yang baru di v0.5.19
- Impor AM: kurva `elastic` / `reverse elastic` kini memakai parameter dari XML (puncak pertama dan besar lonjakan), bukan Elastic bawaan.
- versionName `0.5.19 beta`, versionCode `519`.

## Yang baru di v0.5.18
- Celah **Mati**: efek sebelum Tiles/Ubin (mis. Mirror) dijalankan di ruang-layer, jadi ubin tidak bolong saat layer berputar.
- Impor AM: kurva `reverse elastic` / `reverse bounce` dikenali.
- versionName `0.5.18 beta`, versionCode `518`.

## Yang baru di v0.5.17
- Celah **Mati**: efek Tiles dijalankan lebih dulu di ruang-layer, jadi layer berputar tidak meninggalkan sudut kosong.
- versionName `0.5.17 beta`, versionCode `517`.

## Yang baru di v0.5.16
- Impor AM: efek bayangan internal (`internal.shadow`) kini menjadi pengaturan **Bayangan** layer (aktif).
- versionName `0.5.16 beta`, versionCode `516`.

## Yang baru di v0.5.15
- RandomDisplace (XML): skrip efek kini melihat posisi layer sebenarnya dan noise simplex memakai tabel standar, supaya geraknya mendekati AM.
- versionName `0.5.15 beta`, versionCode `515`.

## Yang baru di v0.5.14
- Kurva lanjutan ala AM: **Cyclic, Steps, Elastic Steps, Acak** (pilihan di editor kurva mode AM). Impor AM membaca `cyclic`, `steps`, `elasticSteps`, `random`, `bounce`, `elastic` (perkiraan).
- versionName `0.5.14 beta`, versionCode `514`.

## Yang baru di v0.5.13
- Color & Fill bentuk: **Gradasi** (linear / radial / putar). Impor AM membaca `<gradient>` dan alfa warna isi.
- Perbaikan tulisan "nullnull" di panel Color & Fill.
- versionName `0.5.13 beta`, versionCode `513`.

## Yang baru di v0.5.12
- Edit Bentuk dibuat ringkas: satu baris tab (Ukuran, Sudut, parameter bentuk AM), hanya parameter terpilih yang tampil.
- Impor AM: nilai dan keyframe parameter bentuk AM (mis. Wideline: start, end, lineWidth) kini terbaca, jadi geraknya ikut.
- versionName `0.5.12 beta`, versionCode `512`.

## Yang baru di v0.5.11
- **Edit Bentuk**: Lebar dan Tinggi bisa di-keyframe dan diberi kurva.
- Impor AM (XML / link): keyframe ukuran beserta kurvanya ikut terbaca.
- versionName `0.5.11 beta`, versionCode `511`.

## Yang baru di v0.5.10
- Impor AM: blending `exclude` kini menjadi **Mask: potong** (sebelumnya salah jadi Exclusion), `include` menjadi **Mask: tampil di dalam**.
- versionName `0.5.10 beta`, versionCode `510`.

## Yang baru di v0.5.9
- Animasi tombol, tab, menu, sheet, dan panel; umpan balik sentuh langsung terlihat.
- versionName `0.5.9 beta`, versionCode `509`.

## Yang baru di v0.5.8
- Mode Rust kini juga menghitung kurva animasi keyframe (easing, bezier, gerakan mulus).
- Masih JS/GPU: gambar, efek (shader GLSL), video, encoder, dan antarmuka.
- versionName `0.5.8 beta`, versionCode `508`.

## Yang baru di v0.5.7
- Menu garis tiga: **Mode engine JS / Rust**. Rust (`rust/engine.rs`, dikompilasi ke WASM saat build) mencampur audio export.
- versionName `0.5.7 beta`, versionCode `507`.

## Yang baru di v0.5.6
- Engine preview video (`js/31-video-engine.js`): suara video diputar lewat Web Audio, klip disiapkan sebelum mulai, maksimal 4 video bergerak bersamaan.
- Export Turbo: pencarian frame video paralel dan encoder perangkat keras bila ada.
- versionName `0.5.6 beta`, versionCode `506`.

## Yang baru di v0.5.5
- Perbaikan: efek Ubin/Ulang tidak lagi terpotong bila digabung dengan gelombang, guncang, atau blur saat Celah **Mati**.
- versionName `0.5.5 beta`, versionCode `505`.

## Yang baru di v0.5.4
- Hitbox foto/video mengikuti visualnya (hasil impor AM, template, dan proyek lama), jadi efek ubin tidak bolong karena area terpotong.
- versionName `0.5.4 beta`, versionCode `504`.

## Yang baru di v0.5.3
- **Color & Fill** untuk foto/video: Kosong, Warna, Gradasi, Media.
- Ganti media beda ukuran: **Isi** (bawaan), **Sesuaikan**, **Regangkan**; ukuran layer tidak berubah.
- versionName `0.5.3 beta`, versionCode `503`.

## Yang baru di v0.5.2
- **Celah: Mati/Hidup** per layer visual (bawaan **Mati**). Tombolnya di samping ikon gerigi (daftar semua layer) dan di bar atas saat layer dipilih.
  Mati = tepi layer tetap penuh saat kena efek gelombang/distorsi, guncang, atau blur. Hidup = seperti versi lama.
- Teks, bentuk tanpa isi, dan layer yang diputar 3D tidak berubah oleh opsi ini.
- versionName `0.5.2 beta`, versionCode `502`.

## Yang baru di v0.5.1
- **Folder simpan APK: `Download/MotionLynApp`** (versi web: `Download/MotionLynWeb`).
- **Nama file baru** (web & app sama): `MotionLynV-NAMA[kode].mp4`, `MotionLynML-…ml`, `MotionLynXML-…xml`, `MotionLynPNG-…png`,
  `MotionLynJPG-…jpg`, `MotionLynGIF-…gif`, `MotionLynUGP-…zip` (urutan gambar PNG), dan downloader AIO: `MotionLyn AIO-NAMA_ATAU_CAPTION[kode].mp3/mp4/png`.
- Jembatan native Mode Hyper (`HyperNative.java`): wake lock CPU + sustained performance, dipanggil dari `engine_hyper_aktif.js`.
- versionName `0.5.1 beta`, versionCode `501`.

## Penting bila kamu punya kode Java yang LEBIH BARU dari zip ini
Java di sini berasal dari repo v3.89 yang kamu kirim (ditambah perubahan v0.5.1). Kalau repo aslimu sudah punya
`MainActivity.java` / `HyperNative.java` yang lebih baru, **jangan menimpanya**; cukup terapkan `PATCH-ANDROID.txt`.
