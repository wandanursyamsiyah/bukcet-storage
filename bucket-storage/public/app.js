const $ = (id) => document.getElementById(id);
const st = { buckets: [], bucket: null, path: [], q: '' };

const fmt = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  kids.forEach(k => e.append(k));
  return e;
};
const pathStr = () => st.path.join('/');
const fileUrl = (b, p) => `/files/${encodeURIComponent(b)}/` + p.split('/').map(encodeURIComponent).join('/');

function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}
async function api(url, opt) {
  const r = await fetch(url, opt);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { toast(d.error || 'Terjadi kesalahan'); throw new Error(d.error); }
  return d;
}

async function loadBuckets() {
  st.buckets = await api('/api/buckets');
  if (!st.buckets.find(b => b.name === st.bucket)) { st.bucket = st.buckets[0]?.name || null; st.path = []; }
  const ul = $('bucketList'); ul.replaceChildren();
  st.buckets.forEach(b => {
    const li = el('li', { className: b.name === st.bucket ? 'on' : '' }, el('div', { textContent: b.name }), el('span', { textContent: b.count }));
    li.onclick = () => { st.bucket = b.name; st.path = []; $('search').value = ''; st.q = ''; refresh(); };
    ul.append(li);
  });
  const size = st.buckets.reduce((s, b) => s + b.size, 0);
  $('total').textContent = `Total terpakai: ${fmt(size)} di ${st.buckets.length} bucket`;
}

function renderCrumb() {
  const c = $('crumb'); c.replaceChildren();
  if (!st.bucket) return;
  const root = el('a', { textContent: st.bucket }); root.onclick = () => { st.path = []; refresh(); };
  c.append(root);
  st.path.forEach((p, i) => {
    const a = el('a', { textContent: p }); a.onclick = () => { st.path = st.path.slice(0, i + 1); refresh(); };
    c.append(el('i', { textContent: '/' }), a);
  });
}

async function renderContent() {
  const box = $('content'); box.replaceChildren();
  if (!st.bucket) { box.append(el('div', { className: 'empty', textContent: 'Belum ada bucket. Klik "Buat bucket".' })); return; }
  const head = ['Nama', 'Ukuran', 'Diubah', ''];
  const table = el('table', {}, el('thead', {}, el('tr', {}, ...head.map(h => el('th', { textContent: h })))));
  const body = el('tbody');

  if (st.q) {
    const res = await api(`/api/search?bucket=${encodeURIComponent(st.bucket)}&q=${encodeURIComponent(st.q)}`);
    $('drop').textContent = `Hasil pencarian "${st.q}": ${res.length} file ditemukan`;
    if (!res.length) { box.append(el('div', { className: 'empty', textContent: 'Tidak ada file yang cocok.' })); return; }
    res.forEach(f => {
      const a = el('a', { textContent: '📄 ' + f.name, href: fileUrl(f.bucket, f.path), target: '_blank' });
      const dir = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : '(root)';
      body.append(el('tr', {}, el('td', {}, a, el('span', { className: 'hint', textContent: dir })), el('td', { textContent: fmt(f.size) }), el('td', { textContent: new Date(f.modified).toLocaleString('id-ID') }), el('td')));
    });
    table.append(body); box.append(table); return;
  }

  $('drop').textContent = `Seret file ke sini untuk mengunggah ke ${st.bucket}/${pathStr() ? pathStr() + '/' : ''}`;
  const items = await api(`/api/list?bucket=${encodeURIComponent(st.bucket)}&path=${encodeURIComponent(pathStr())}`);
  if (!items.length) { box.append(el('div', { className: 'empty', textContent: 'Folder ini kosong. Unggah file atau buat folder baru.' })); return; }
  items.forEach(it => {
    const rel = [...st.path, it.name].join('/');
    const a = el('a', { textContent: (it.type === 'folder' ? '📁 ' : '📄 ') + it.name });
    if (it.type === 'folder') a.onclick = () => { st.path.push(it.name); refresh(); };
    else { a.href = fileUrl(st.bucket, rel); a.target = '_blank'; }
    const del = el('button', { className: 'x', textContent: 'Hapus' });
    del.onclick = async () => {
      if (!confirm(`Hapus ${it.type} "${it.name}"?`)) return;
      await api(`/api/item?bucket=${encodeURIComponent(st.bucket)}&path=${encodeURIComponent(rel)}`, { method: 'DELETE' });
      toast('Dihapus'); refresh();
    };
    body.append(el('tr', {}, el('td', {}, a), el('td', { textContent: fmt(it.size) }), el('td', { textContent: new Date(it.modified).toLocaleString('id-ID') }), el('td', {}, del)));
  });
  table.append(body); box.append(table);
}

async function refresh() {
  await loadBuckets(); renderCrumb(); await renderContent();
}

async function upload(files) {
  if (!st.bucket || !files.length) return;
  const fd = new FormData();
  [...files].forEach(f => fd.append('files', f));
  try {
    const r = await api(`/api/upload?bucket=${encodeURIComponent(st.bucket)}&path=${encodeURIComponent(pathStr())}`, { method: 'POST', body: fd });
    toast(`${r.saved.length} file terunggah` + (r.rejected.length ? `, ${r.rejected.length} ditolak (format)` : ''));
  } catch (e) { /* pesan sudah ditampilkan */ }
  refresh();
}

$('btnNewBucket').onclick = async () => {
  const name = prompt('Nama bucket (huruf kecil, angka, tanda hubung):', 'bucket-');
  if (!name) return;
  try { await api('/api/buckets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }); st.bucket = name.trim(); st.path = []; toast('Bucket dibuat'); refresh(); } catch (e) {}
};
$('btnDelBucket').onclick = async () => {
  if (!st.bucket || !confirm(`Hapus bucket "${st.bucket}" beserta seluruh isinya?`)) return;
  await api(`/api/buckets/${encodeURIComponent(st.bucket)}`, { method: 'DELETE' });
  toast('Bucket dihapus'); st.bucket = null; refresh();
};
$('btnFolder').onclick = async () => {
  if (!st.bucket) return;
  const name = prompt('Nama folder baru:');
  if (!name) return;
  try { await api('/api/folder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bucket: st.bucket, path: pathStr(), name: name.trim() }) }); toast('Folder dibuat'); refresh(); } catch (e) {}
};
$('btnUpload').onclick = () => $('fileInput').click();
$('fileInput').onchange = (e) => { upload(e.target.files); e.target.value = ''; };
let timer;
$('search').oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => { st.q = e.target.value.trim(); renderContent(); }, 250); };

const drop = $('main');
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); $('drop').classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); $('drop').classList.remove('over'); }));
drop.addEventListener('drop', e => upload(e.dataTransfer.files));

refresh();
