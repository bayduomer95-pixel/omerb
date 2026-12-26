{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (t, ms = 2600) => { const e = $('#toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(e._t); e._t = setTimeout(() => e.style.display = 'none', ms); };
const m2 = m => m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km';
const saatStr = t => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
function mesafe(a, b) { const k = Math.PI / 180, x = (b.lng - a.lng) * k * Math.cos((a.lat + b.lat) / 2 * k), y = (b.lat - a.lat) * k; return Math.sqrt(x * x + y * y) * 6371000; }

/* ---------- kalıcı durum ---------- */
const KEY = 'teslimat.v1';
let S = {};
try { S = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { S = {}; }
S.yerel = S.yerel || {}; S.atlanan = S.atlanan || [];
const kaydet = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } };

// kurulum linki: …/#api=…&key=…
if (location.hash.length > 5) {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('api') && h.get('key')) { S.api = h.get('api'); S.key = h.get('key'); kaydet(); }
  history.replaceState(null, '', location.pathname);
}
const demo = S.api === 'demo';

/* ---------- gönderilmeyi bekleyenler (internet yokken) ---------- */
const dbp = new Promise((res, rej) => { const r = indexedDB.open('teslimat', 1); r.onupgradeneeded = () => r.result.createObjectStore('k', { keyPath: 'uid' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const kTx = async (m, f) => { const db = await dbp; return new Promise((res, rej) => { const t = db.transaction('k', m), o = f(t.objectStore('k')); t.oncomplete = () => res(o && o.result); t.onerror = () => rej(t.error); }); };
const kuyrukEkle = x => kTx('readwrite', s => s.put(x));
const kuyrukHepsi = () => kTx('readonly', s => s.getAll());
const kuyrukSil = uid => kTx('readwrite', s => s.delete(uid));
let gonderiliyor = false;
async function kuyruguGonder() {
  if (gonderiliyor || demo) return; gonderiliyor = true;
  try {
    const hepsi = (await kuyrukHepsi()).sort((a, b) => a.zaman - b.zaman);
    for (const x of hepsi) {
      const r = await fetch(S.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: S.key, sonuc: x }) });
      const j = await r.json();
      if (!j.ok) { if (j.hata === 'anahtar') { toast('Link geçersiz. İşletmeden yeni link isteyin.', 6000); } break; }
      await kuyrukSil(x.uid);
      const y = S.yerel[x.id]; if (y) { y.bekliyor = false; if (j.gps) y.gps = j.gps; kaydet(); }
    }
  } catch (e) { /* internet yok: sonra tekrar */ }
  gonderiliyor = false; kuyrukGoster();
}
async function kuyrukGoster() {
  const n = demo ? 0 : (await kuyrukHepsi()).length, e = $('#kuyruk');
  e.classList.toggle('on', n > 0); e.textContent = n + ' gönderilmedi';
}
setInterval(kuyruguGonder, 15000);
addEventListener('online', kuyruguGonder);

/* ---------- GPS ---------- */
let konum = null;
const gpsEl = $('#gps');
if ('geolocation' in navigator) {
  navigator.geolocation.watchPosition(p => {
    konum = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() };
    gpsEl.className = 'pill ' + (konum.acc <= 40 ? 'ok' : 'warn'); gpsEl.textContent = 'GPS ±' + Math.round(konum.acc) + ' m';
    uzakGuncelle(); haritaKonum();
  }, e => { gpsEl.className = 'pill warn'; gpsEl.textContent = e.code === 1 ? 'Konum izni yok' : 'GPS aranıyor'; },
  { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
} else gpsEl.textContent = 'GPS yok';
function tazeKonum() {
  if (konum && Date.now() - konum.t < 20000) return Promise.resolve(konum);
  return new Promise(res => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => {
    konum = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() }; res(konum);
  }, () => res(konum), { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }) : res(null));
}

/* ---------- rota ---------- */
async function rotaYukle(sessiz) {
  if (!S.api) return;
  try {
    const url = demo ? 'demo.json' : S.api + '?a=rota&key=' + encodeURIComponent(S.key) + '&t=' + Date.now();
    const j = await (await fetch(url)).json();
    if (!j.ok) { toast(j.hata === 'anahtar' ? 'Link geçersiz. İşletmeden yeni link isteyin.' : 'Rota alınamadı', 6000); return; }
    if (S.rota && S.rota.rotaId !== j.rotaId) { S.yerel = {}; S.atlanan = []; S.secili = null; sifirla(); }
    S.rota = j; kaydet(); ciz();
    if (!sessiz) toast('Rota güncellendi: ' + j.duraklar.length + ' durak');
  } catch (e) { if (!sessiz) toast('İnternet yok, kayıtlı rota gösteriliyor'); }
}
$('#yenile').onclick = () => { rotaYukle(); kuyruguGonder(); };

const durumOf = d => (S.yerel[d.id] && S.yerel[d.id].durum) || d.durum || 'Bekliyor';
const bekliyor = d => durumOf(d) === 'Bekliyor';
function siradaki() {
  const ds = (S.rota && S.rota.duraklar) || [];
  if (S.secili) { const s = ds.find(d => d.id === S.secili && bekliyor(d)); if (s) return s; }
  return ds.find(d => bekliyor(d) && !S.atlanan.includes(d.id)) || ds.find(d => bekliyor(d)) || null;
}
function sonrakiOf(d) {
  const ds = S.rota.duraklar, i = ds.indexOf(d);
  return ds.slice(i + 1).find(x => bekliyor(x) && !S.atlanan.includes(x.id)) || ds.find(x => x !== d && bekliyor(x)) || null;
}

/* ---------- Sıradaki ekranı ---------- */
let foto = null; // {b64, url}
let fotoHedef = null; // kamera hangi durak için açıldı
let secimDurum = null; // 'Teslim edilemedi: …'
function ciz() { sayac(); siraCiz(); listeCiz(); if (haritaAcik) haritaCiz(); }
function sayac() {
  const ds = (S.rota && S.rota.duraklar) || [], yap = ds.filter(d => !bekliyor(d)).length;
  $('#sayac').textContent = ds.length ? yap + ' / ' + ds.length + ' durak tamam' : 'Rota yok';
  $('#ilerle').style.width = ds.length ? (100 * yap / ds.length) + '%' : 0;
}
function siraCiz() {
  const v = $('#vSira');
  if (!S.api) {
    v.innerHTML = `<div class="kurulum"><h2>Hoş geldiniz</h2><p>Bu uygulamayı kullanmak için işletmenin size gönderdiği <b>linki</b> bu telefonda açın. Link açıldığında uygulama kendiliğinden ayarlanır.</p>
      <p>Sonra tarayıcı menüsünden <b>“Ana ekrana ekle”</b> deyin.</p></div>`; return;
  }
  if (!S.rota) { v.innerHTML = '<div class="bitti"><p>Rota yükleniyor…</p></div>'; return; }
  const d = siradaki();
  if (!d) {
    v.innerHTML = `<div class="kart bitti"><h2>Bütün duraklar tamam</h2><p>${S.rota.duraklar.length} durağın hepsi işaretlendi. Gönderilmeyen kayıt varsa internet gelince kendiliğinden gider.</p></div>`; return;
  }
  const s = sonrakiOf(d);
  const g = `https://www.google.com/maps/dir/?api=1&destination=${d.lat},${d.lng}&travelmode=bicycling`;
  v.innerHTML = `<div class="kart">
      <div class="no">Sıradaki <b>${d.sira}</b>${S.atlanan.includes(d.id) ? ' · daha önce atlandı' : ''}</div>
      <div class="adr">${esc(d.adres)}</div>
      <div class="yer">${esc(d.pk)} ${esc(d.komun)}</div>
      <div class="chips">${d.adet > 1 ? `<span class="chip adet">${d.adet} teslimat</span>` : ''}${d.tip ? `<span class="chip">${esc(d.tip)}</span>` : ''}${d.konum === 'yaklaşık' ? '<span class="chip uyari">Konum yaklaşık</span>' : ''}</div>
      <div class="uzak" id="uzak"></div>
      <a class="btn yol" href="${g}" target="_blank" rel="noopener">Yol tarifi (Google Maps)</a>
      <div class="foto" id="fotoOn">${foto ? `<img src="${foto.url}" alt="Çekilen fotoğraf">` : ''}</div>
      <div class="ikili">
        <button class="btn" id="bFoto">${foto ? 'Fotoğrafı değiştir' : 'Fotoğraf çek (zorunlu)'}</button>
        <button class="btn ${secimDurum ? 'var' : ''}" id="bYok">${secimDurum ? esc(secimDurum.replace('Teslim edilemedi: ', '')) : 'Teslim edilemedi…'}</button>
      </div>
      <input class="notlar" id="not" placeholder="Not (isteğe bağlı)" value="${esc(S.taslakNot || '')}">
      <button class="btn tes" id="bTes"${foto ? '' : ' style="opacity:.5"'}>${secimDurum ? 'Kaydet: teslim edilemedi' : '✓ Teslim edildi'}</button>
      <button class="atla" id="bAtla">Bunu sonraya bırak</button>
    </div>
    ${s ? `<div class="sonraki">Sonraki: <b>${s.sira}. ${esc(s.adres)}</b> · ${m2(mesafe(d, s))}</div>` : ''}`;
  uzakGuncelle();
  $('#not').oninput = e => { S.taslakNot = e.target.value; kaydet(); };
  $('#bFoto').onclick = () => fotoCek(d);
  $('#bYok').onclick = () => yokSec();
  $('#bTes').onclick = () => { if (foto) return isaretle(d); toast('Önce kapının fotoğrafını çekin'); fotoCek(d); };
  $('#bAtla').onclick = () => { if (!S.atlanan.includes(d.id)) S.atlanan.push(d.id); S.secili = null; sifirla(); kaydet(); ciz(); toast('Sonraya bırakıldı. Listenin sonunda tekrar çıkacak.'); };
}
function uzakGuncelle() {
  const e = $('#uzak'), d = siradaki(); if (!e || !d) return;
  e.textContent = konum ? 'Buradan uzaklık: ' + m2(mesafe(konum, d)) : 'Konum bekleniyor…';
}
function sifirla() { foto = null; secimDurum = null; S.taslakNot = ''; }

// Kamera açıkken rota yenilenirse fotoğraf başka adrese yazılmasın diye durak sabitlenir.
function fotoCek(d) { fotoHedef = d.id; S.secili = d.id; kaydet(); $('#dosya').value = ''; $('#dosya').click(); }

function yokSec() {
  const ss = ['Adres bulunamadı', 'Kapıya erişilemedi', 'Müşteri reddetti'];
  $('#box').innerHTML = `<h3>Neden teslim edilemedi?</h3>${ss.map(x => `<button class="btn iptal" data-s="${x}">${x}</button>`).join('')}<button class="btn" id="vaz" style="background:none;color:var(--mute)">Vazgeç</button>`;
  $('#sheet').classList.add('on');
  $('#box').onclick = e => {
    const b = e.target.closest('[data-s]'); if (b) { secimDurum = 'Teslim edilemedi: ' + b.dataset.s; $('#sheet').classList.remove('on'); siraCiz(); }
    if (e.target.id === 'vaz') { secimDurum = null; $('#sheet').classList.remove('on'); siraCiz(); }
  };
}

$('#dosya').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
    const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.72);
    const s = siradaki(); if (!s || s.id !== fotoHedef) { toast('Rota değişti, fotoğrafı tekrar çekin', 5000); return; }
    foto = { url, b64: url.split(',')[1] }; siraCiz();
  } catch (x) { toast('Fotoğraf okunamadı'); }
};

async function isaretle(d) {
  const btn = $('#bTes'); btn.disabled = true; btn.textContent = 'Konum alınıyor…';
  const k = await tazeKonum();
  const sinir = Math.max((S.rota && S.rota.yakinMetre) || 75, Math.min(k ? k.acc : 0, 150));
  const mes = k ? mesafe(k, d) : null;
  const kaydetVeGec = () => kayit(d, k, mes, sinir);
  if (mes == null || mes > sinir) {
    $('#box').innerHTML = mes == null
      ? `<h3>Konum alınamadı</h3><p>GPS çalışmıyor. Kayıt yine de yapılabilir ama işletme “GPS yok” olarak görecek.</p>`
      : `<h3>Adrese ${m2(mes)} uzaktasınız</h3><p>Yine de kaydederseniz işletme bunu “⚠ uzakta” olarak görecek.</p>`;
    $('#box').innerHTML += `<button class="btn uy" id="evet">Yine de kaydet</button><button class="btn iptal" id="hayir">Vazgeç</button>`;
    $('#sheet').classList.add('on');
    $('#evet').onclick = () => { $('#sheet').classList.remove('on'); kaydetVeGec(); };
    $('#hayir').onclick = () => { $('#sheet').classList.remove('on'); siraCiz(); };
    return;
  }
  kaydetVeGec();
}
async function kayit(d, k, mes, sinir) {
  const sonuc = {
    uid: d.id + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), id: d.id,
    durum: secimDurum || 'Teslim edildi', zaman: Date.now(), not: ($('#not') && $('#not').value.trim()) || '',
    lat: k ? k.lat : null, lng: k ? k.lng : null, acc: k ? Math.round(k.acc) : null, foto: foto ? foto.b64 : null
  };
  S.yerel[d.id] = { durum: sonuc.durum, saat: saatStr(sonuc.zaman), not: sonuc.not, bekliyor: !demo,
    gps: mes == null ? 'GPS yok' : mes <= sinir ? '✓ adreste' : '⚠ ' + Math.round(mes) + ' m uzakta' };
  S.atlanan = S.atlanan.filter(x => x !== d.id); S.secili = null; sifirla(); kaydet();
  if (!demo) { await kuyrukEkle(sonuc); kuyrukGoster(); kuyruguGonder(); }
  toast((sonuc.durum === 'Teslim edildi' ? '✓ Kaydedildi' : 'Kaydedildi: ' + sonuc.durum.replace('Teslim edilemedi: ', '')) + (mes != null ? ' · adrese ' + m2(mes) : ''));
  ciz(); $('#vSira').scrollTop = 0;
}

/* ---------- Liste ---------- */
function rozet(d) {
  const s = durumOf(d), y = S.yerel[d.id];
  if (s === 'Teslim edildi') return `<span class="dur d-ok">✓ ${esc((y && y.saat) || d.saat || '')}</span>`;
  if (s.startsWith('Teslim edilemedi')) return `<span class="dur d-yok">${esc(s.replace('Teslim edilemedi: ', ''))}</span>`;
  if (siradaki() === d) return '<span class="dur d-sira">Sıradaki</span>';
  return S.atlanan.includes(d.id) ? '<span class="dur d-bek">Sonraya</span>' : '';
}
function listeCiz() {
  const ds = (S.rota && S.rota.duraklar) || [], q = $('#ara').value.trim().toLowerCase();
  const f = q ? ds.filter(d => (d.adres + ' ' + d.pk + ' ' + d.komun).toLowerCase().includes(q)) : ds;
  $('#liste').innerHTML = f.map(d => `<button class="sat" data-id="${esc(d.id)}"><span class="n">${d.sira}</span><span class="t">${esc(d.adres)}<small>${esc(d.pk)} ${esc(d.komun)}${d.adet > 1 ? ' · ' + d.adet + ' teslimat' : ''}</small></span>${rozet(d)}</button>`).join('')
    || '<p style="padding:20px;color:var(--mute)">Sonuç yok.</p>';
}
$('#ara').oninput = listeCiz;
$('#liste').onclick = e => {
  const b = e.target.closest('.sat'); if (!b) return;
  const d = S.rota.duraklar.find(x => x.id === b.dataset.id);
  if (!bekliyor(d)) {
    const y = S.yerel[d.id] || {};
    $('#box').innerHTML = `<h3>${d.sira}. ${esc(d.adres)}</h3><p>${esc(durumOf(d))} ${esc(y.saat || d.saat || '')}${y.gps ? ' · ' + esc(y.gps) : ''}${y.bekliyor ? ' · henüz gönderilmedi' : ''}</p>
      <button class="btn iptal" id="geri">Bu durağı tekrar aç</button><button class="btn" id="kap" style="background:none;color:var(--mute)">Kapat</button>`;
    $('#sheet').classList.add('on');
    $('#geri').onclick = () => { S.yerel[d.id] = { durum: 'Bekliyor' }; d.durum = 'Bekliyor'; S.secili = d.id; kaydet(); $('#sheet').classList.remove('on'); git('vSira'); ciz(); };
    $('#kap').onclick = () => $('#sheet').classList.remove('on');
    return;
  }
  S.secili = d.id; sifirla(); kaydet(); git('vSira'); ciz();
};
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') $('#sheet').classList.remove('on'); });

/* ---------- Harita ---------- */
let harita = null, katman = null, benim = null, haritaAcik = false;
function haritaCiz() {
  if (typeof L === 'undefined' || !S.rota) return;
  if (!harita) {
    harita = L.map('harita', { zoomControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(harita);
    katman = L.layerGroup().addTo(harita);
    const i0 = S.rota.isletme, s0 = siradaki() || i0;
    harita.setView([s0.lat, s0.lng], 16);
  }
  katman.clearLayers();
  const ds = S.rota.duraklar, sira = siradaki(), kalan = ds.filter(bekliyor);
  if (kalan.length) L.polyline(kalan.map(d => [d.lat, d.lng]), { color: '#0b1f4b', weight: 3, opacity: .5 }).addTo(katman);
  const ist = S.rota.isletme;
  L.circleMarker([ist.lat, ist.lng], { radius: 9, color: '#fff', weight: 3, fillColor: '#0b1f4b', fillOpacity: 1 }).bindTooltip('İşletme').addTo(katman);
  ds.forEach(d => {
    const s = durumOf(d), renk = s === 'Teslim edildi' ? '#16a34a' : s.startsWith('Teslim edilemedi') ? '#d97706' : '#64748b';
    const m = L.circleMarker([d.lat, d.lng], { radius: d === sira ? 11 : 7, color: '#fff', weight: 2, fillColor: d === sira ? '#dc2626' : renk, fillOpacity: 1 }).addTo(katman);
    m.bindPopup(`<b>${d.sira}. ${esc(d.adres)}</b><br>${esc(d.pk)} ${esc(d.komun)}<br>${esc(s)}<br><a href="#" data-sec="${esc(d.id)}">Bunu seç</a>`);
  });
  haritaKonum();
  setTimeout(() => harita.invalidateSize(), 60);
}
function haritaKonum() {
  if (!harita || !konum) return;
  if (!benim) benim = L.circleMarker([konum.lat, konum.lng], { radius: 8, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).bindTooltip('Siz').addTo(harita);
  else benim.setLatLng([konum.lat, konum.lng]);
}
$('#harita').addEventListener('click', e => {
  const a = e.target.closest('[data-sec]'); if (!a) return; e.preventDefault();
  S.secili = a.dataset.sec; sifirla(); kaydet(); git('vSira'); ciz();
});

/* ---------- sekmeler ---------- */
function git(v) {
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  document.querySelectorAll('.view').forEach(x => x.classList.toggle('on', x.id === v));
  haritaAcik = v === 'vHarita'; if (haritaAcik) haritaCiz();
}
document.querySelector('nav').onclick = e => { const b = e.target.closest('button'); if (b) git(b.dataset.v); };

ciz(); kuyrukGoster(); rotaYukle(true); kuyruguGonder();
if ('serviceWorker' in navigator && !demo) navigator.serviceWorker.register('sw.js').catch(() => { });
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
document.addEventListener('visibilitychange', () => { if (!document.hidden) { rotaYukle(true); kuyruguGonder(); } });
}
