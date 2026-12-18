# Bucket Storage - UAS Cloud Computing (Universitas Pamulang)

Simulasi layanan object storage berbasis web. Bucket = direktori, folder = subdirektori, file = berkas di disk server.

## Struktur
- `server.js`  : backend Node.js + Express (REST API, upload via multer)
- `public/`    : frontend (index.html, style.css, app.js)
- `Dockerfile`, `docker-compose.yml`, `nginx.conf`, `.env.example` : konfigurasi deploy
- `sample_files/` : 16 file contoh (PDF/DOCX/XLSX/JPG) tersusun per bucket/folder, untuk diunggah lewat UI

## Menjalankan lokal
    npm install
    npm start        # http://localhost:3000
Saat pertama dijalankan, 5 bucket + struktur foldernya dibuat otomatis (bucket-akademik, bucket-dosen, bucket-materi, bucket-administrasi, bucket-arsip).

## Deploy ke VPS (Google Compute Engine / Sumopod / Alibaba ECS / Cloudways)
Opsi A - Docker:
    sudo apt update && sudo apt install -y docker.io docker-compose-v2
    # upload/unzip project ke server, lalu:
    sudo docker compose up -d --build        # aplikasi di port 80

Opsi B - Node + Nginx:
    sudo apt install -y nodejs npm nginx
    cd /var/www/bucket-storage && npm install
    sudo npm i -g pm2 && pm2 start server.js --name bucket && pm2 save && pm2 startup
    sudo cp nginx.conf /etc/nginx/sites-available/bucket && sudo ln -s /etc/nginx/sites-available/bucket /etc/nginx/sites-enabled/
    sudo nginx -t && sudo systemctl reload nginx
Buka port 80 (HTTP) pada firewall/security group agar bisa diakses publik.

Catatan: Vercel/Cloudflare Pages bersifat serverless dengan disk sementara, sehingga file unggahan tidak persisten. Gunakan VPS/PaaS dengan disk persisten.

## API
| Method | Endpoint | Fungsi |
|---|---|---|
| GET/POST | /api/buckets | daftar / buat bucket |
| DELETE | /api/buckets/:name | hapus bucket |
| GET | /api/list?bucket=&path= | isi folder |
| POST | /api/folder | buat folder |
| POST | /api/upload?bucket=&path= | unggah file (multipart `files`) |
| DELETE | /api/item?bucket=&path= | hapus file/folder |
| GET | /api/search?bucket=&q= | cari file berdasarkan nama |
| GET | /files/:bucket/* | akses/unduh file publik |
