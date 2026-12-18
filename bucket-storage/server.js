// Backend Bucket Storage: bucket = direktori, folder = subdirektori, file = berkas.
const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const ROOT = path.resolve(process.env.STORAGE_DIR || path.join(__dirname, 'storage'));
const MAX_MB = Number(process.env.MAX_FILE_MB || 20);
const ALLOWED = ['.pdf', '.docx', '.xlsx', '.jpg', '.jpeg', '.png', '.pptx', '.txt', '.csv'];

const SEED = {
  'bucket-akademik': ['Data_Mahasiswa', 'Data_Nilai', 'Kartu_Rencana_Studi', 'Transkrip_Nilai'],
  'bucket-dosen': ['Data_Dosen', 'RPS', 'Materi_Pengajaran'],
  'bucket-materi': ['Modul_Kuliah', 'Slide_Presentasi', 'Latihan_Soal'],
  'bucket-administrasi': ['Surat_Masuk', 'Surat_Keluar', 'Keuangan'],
  'bucket-arsip': ['Arsip_2024', 'Arsip_2025', 'Arsip_Lama'],
};

fs.mkdirSync(ROOT, { recursive: true });
if (fs.readdirSync(ROOT).length === 0) {
  for (const [b, folders] of Object.entries(SEED)) {
    for (const f of folders) fs.mkdirSync(path.join(ROOT, b, f), { recursive: true });
  }
}

const httpErr = (status, msg) => Object.assign(new Error(msg), { status });
const BUCKET_RE = /^[a-z0-9][a-z0-9-]{2,62}$/;
const NAME_RE = /^[A-Za-z0-9_\-][A-Za-z0-9_\-. ()]{0,63}$/;

// Menolak path traversal: hasil resolve harus tetap berada di dalam bucket.
function safe(bucket, rel = '') {
  if (!BUCKET_RE.test(bucket || '')) throw httpErr(400, 'Nama bucket tidak valid');
  const base = path.join(ROOT, bucket);
  const full = path.resolve(base, rel);
  if (full !== base && !full.startsWith(base + path.sep)) throw httpErr(400, 'Path tidak valid');
  return { base, full };
}

function walk(dir, out = { count: 0, size: 0, files: [] }, base = dir) {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) walk(p, out, base);
    else {
      const s = fs.statSync(p);
      out.count++; out.size += s.size;
      out.files.push({ name: d.name, path: path.relative(base, p).split(path.sep).join('/'), size: s.size, modified: s.mtime });
    }
  }
  return out;
}

const h = (fn) => (req, res) => {
  try { fn(req, res); } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
};

const app = express();
app.use(express.json());
app.use((req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); });
app.use(express.static(path.join(__dirname, 'public')));

// ---- Bucket ----
app.get('/api/buckets', h((req, res) => {
  const list = fs.readdirSync(ROOT, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => {
    const w = walk(path.join(ROOT, d.name));
    return { name: d.name, count: w.count, size: w.size };
  }).sort((a, b) => a.name.localeCompare(b.name));
  res.json(list);
}));

app.post('/api/buckets', h((req, res) => {
  const name = String(req.body.name || '').trim();
  if (!BUCKET_RE.test(name)) throw httpErr(400, 'Nama bucket: 3-63 karakter, huruf kecil, angka, atau tanda hubung');
  const { base } = safe(name);
  if (fs.existsSync(base)) throw httpErr(409, 'Bucket sudah ada');
  fs.mkdirSync(base);
  res.status(201).json({ name });
}));

app.delete('/api/buckets/:name', h((req, res) => {
  const { base } = safe(req.params.name);
  if (!fs.existsSync(base)) throw httpErr(404, 'Bucket tidak ditemukan');
  fs.rmSync(base, { recursive: true, force: true });
  res.json({ ok: true });
}));

// ---- Folder & file ----
app.get('/api/list', h((req, res) => {
  const { full } = safe(req.query.bucket, req.query.path || '');
  if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) throw httpErr(404, 'Folder tidak ditemukan');
  const items = fs.readdirSync(full, { withFileTypes: true }).map(d => {
    const p = path.join(full, d.name);
    const s = fs.statSync(p);
    const isDir = d.isDirectory();
    return { name: d.name, type: isDir ? 'folder' : 'file', size: isDir ? walk(p).size : s.size, modified: s.mtime };
  }).sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'folder' ? -1 : 1));
  res.json(items);
}));

app.post('/api/folder', h((req, res) => {
  const { bucket, path: rel = '', name } = req.body;
  if (!NAME_RE.test(name || '')) throw httpErr(400, 'Nama folder tidak valid');
  const { full } = safe(bucket, path.join(rel, name));
  if (fs.existsSync(full)) throw httpErr(409, 'Folder sudah ada');
  fs.mkdirSync(full, { recursive: true });
  res.status(201).json({ ok: true });
}));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_MB * 1024 * 1024 } });
app.post('/api/upload', upload.array('files'), h((req, res) => {
  const { full } = safe(req.query.bucket, req.query.path || '');
  if (!fs.existsSync(full)) throw httpErr(404, 'Folder tujuan tidak ditemukan');
  if (!req.files || !req.files.length) throw httpErr(400, 'Tidak ada file');
  const saved = [], rejected = [];
  for (const f of req.files) {
    const orig = Buffer.from(f.originalname, 'latin1').toString('utf8');
    const name = path.basename(orig).replace(/[^A-Za-z0-9_\-. ()]/g, '_');
    if (!ALLOWED.includes(path.extname(name).toLowerCase())) { rejected.push(orig); continue; }
    fs.writeFileSync(path.join(full, name), f.buffer);
    saved.push(name);
  }
  res.status(rejected.length && !saved.length ? 415 : 201).json({ saved, rejected });
}));

app.delete('/api/item', h((req, res) => {
  const { base, full } = safe(req.query.bucket, req.query.path || '');
  if (full === base || !fs.existsSync(full)) throw httpErr(404, 'Item tidak ditemukan');
  fs.rmSync(full, { recursive: true, force: true });
  res.json({ ok: true });
}));

// ---- Pencarian berdasarkan nama (tanpa membedakan huruf besar/kecil) ----
app.get('/api/search', h((req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) return res.json([]);
  const buckets = req.query.bucket ? [req.query.bucket] : fs.readdirSync(ROOT);
  const results = [];
  for (const b of buckets) {
    const { base } = safe(b);
    if (!fs.existsSync(base)) continue;
    for (const f of walk(base).files) {
      if (f.name.toLowerCase().includes(q)) results.push({ bucket: b, ...f });
    }
  }
  res.json(results);
}));

// ---- Akses publik / unduh ----
app.get('/files/:bucket/*', h((req, res) => {
  const { full } = safe(req.params.bucket, req.params[0]);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) throw httpErr(404, 'File tidak ditemukan');
  res.sendFile(full);
}));

app.use((err, req, res, next) => {
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: `Ukuran file maksimal ${MAX_MB} MB` });
  res.status(err.status || 500).json({ error: err.message });
});

app.listen(PORT, '0.0.0.0', () => console.log(`Bucket Storage berjalan di http://0.0.0.0:${PORT}`));
