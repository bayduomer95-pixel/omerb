/**
 * TESLİMAT – Google E-Tablo programı
 *
 * Ne yapar:
 *  - "Liste" sekmesine yapıştırdığınız adresleri birleştirir (aynı bina = tek durak),
 *    Google Haritalar ile yerini bulur (bulunanları "Adresler" sekmesinde saklar),
 *    işletmeden başlayan en kısa sırayı hesaplar ve "Rota" sekmesine yazar.
 *  - Elemanın telefon uygulamasına rotayı verir, teslimat sonuçlarını
 *    (saat, GPS kontrolü, not, fotoğraf) "Rota" sekmesine yazar.
 *  - Fotoğrafları Drive'da "Teslimat Fotoğrafları" klasörüne koyar, 30 günden eskileri siler.
 */

const AYAR = {
  ISLETME_ADRESI: 'Rue Théodore Verhaegen 120, 1060 Saint-Gilles, Belgique',
  UYGULAMA_LINKI: 'https://bayduomer95-pixel.github.io/omerb/',
  YAKIN_METRE: 75,        // adrese bu kadar yakınsa ✓
  FOTO_GUN: 30,           // fotoğraflar kaç gün saklansın
  KLASOR_ADI: 'Teslimat Fotoğrafları',
  SAAT_DILIMI: 'Europe/Brussels'
};

const SEKME = { LISTE: 'Liste', ROTA: 'Rota', GECMIS: 'Geçmiş', ADRESLER: 'Adresler' };
const LISTE_BASLIK = ['Tip', 'Adres', 'Posta kodu', 'Komün', 'Sonuç (otomatik)'];
const ROTA_BASLIK = ['Sıra', 'Adres', 'Posta kodu', 'Komün', 'Tip', 'Adet', 'Durum', 'Saat',
  'GPS kontrolü', 'Mesafe (m)', 'Not', 'Fotoğraf', 'Enlem', 'Boylam', 'Konum', 'ID', 'Anahtar'];
const R = {}; ROTA_BASLIK.forEach((h, i) => R[h] = i);          // sütun numaraları (0'dan)
const ADRES_BASLIK = ['Anahtar', 'Enlem', 'Boylam', 'Konum', 'Google adresi'];

/* ================= MENÜ ================= */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Teslimat')
    .addItem('Rotayı hazırla', 'rotayiHazirla')
    .addItem('Kalanları yeniden sırala', 'kalanlariSirala')
    .addItem('Adres arama durumu', 'aramaDurumu')
    .addItem('Eleman linkini göster', 'linkiGoster')
    .addSeparator()
    .addItem('Liste sekmesini temizle', 'listeyiTemizle')
    .addItem('İlk kurulum', 'kurulum')
    .addItem('Yeni anahtar oluştur (eski link çalışmaz)', 'yeniAnahtar')
    .addToUi();
}

function kurulum() {
  const ss = SpreadsheetApp.getActive();
  sekmeHazirla_(ss, SEKME.LISTE, LISTE_BASLIK);
  sekmeHazirla_(ss, SEKME.ROTA, ROTA_BASLIK);
  sekmeHazirla_(ss, SEKME.GECMIS, ['Tarih'].concat(ROTA_BASLIK));
  const ad = sekmeHazirla_(ss, SEKME.ADRESLER, ADRES_BASLIK);
  ad.hideSheet();
  const sil = ss.getSheetByName('Sayfa1') || ss.getSheetByName('Sheet1') || ss.getSheetByName('Feuille 1');
  if (sil && ss.getSheets().length > 1 && sil.getLastRow() === 0) ss.deleteSheet(sil);

  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('KEY')) p.setProperty('KEY', Utilities.getUuid().replace(/-/g, ''));
  klasor_();

  const isletme = adresBul_(AYAR.ISLETME_ADRESI, '1060');
  if (isletme) { p.setProperty('ISLETME_LAT', isletme.lat); p.setProperty('ISLETME_LNG', isletme.lng); }

  tetikleyicileriKur_();

  ss.setActiveSheet(ss.getSheetByName(SEKME.LISTE));
  SpreadsheetApp.getUi().alert('Kurulum tamam ✓',
    (isletme ? 'İşletme adresi haritada bulundu.\n\n' : '⚠ İşletme adresi bulunamadı, rota Brüksel merkezinden başlayacak.\n\n') +
    'Sıradaki adım: sağ üstteki "Dağıt" (Deploy) → "Yeni dağıtım" ile web uygulaması olarak yayınlayın.',
    SpreadsheetApp.getUi().ButtonSet.OK);
}

function yeniAnahtar() {
  const ui = SpreadsheetApp.getUi();
  if (ui.alert('Yeni anahtar', 'Elemanın şu anki linki çalışmayı bırakacak, ona yeni link göndermeniz gerekecek. Devam edilsin mi?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  PropertiesService.getScriptProperties().setProperty('KEY', Utilities.getUuid().replace(/-/g, ''));
  linkiGoster();
}

function listeyiTemizle() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SEKME.LISTE);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getMaxColumns()).clearContent().setBackground(null);
  otoDurdur_();   // liste boşaldıysa arka planda aranacak adres de kalmadı
}

function linkiGoster() {
  const p = PropertiesService.getScriptProperties();
  let api = p.getProperty('WEBAPP_URL');
  // getUrl() yanlış /exec linki verebiliyor; link ilk seferde elle sorulup WEBAPP_URL'de saklanır.
  if (!api) {
    const ui = SpreadsheetApp.getUi();
    const c = ui.prompt('Web uygulaması linki', '"Dağıt → Yeni dağıtım" adımının sonunda Google\'ın verdiği linki (…/exec ile biten) buraya yapıştırın:', ui.ButtonSet.OK_CANCEL);
    if (c.getSelectedButton() !== ui.Button.OK) return;
    api = c.getResponseText().trim();
    if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(api)) { ui.alert('Bu link doğru görünmüyor. …/exec ile bitmeli.'); return; }
  }
  p.setProperty('WEBAPP_URL', api);
  const link = AYAR.UYGULAMA_LINKI + '#api=' + encodeURIComponent(api) + '&key=' + p.getProperty('KEY');
  const html = HtmlService.createHtmlOutput(
    '<div style="font:15px system-ui;line-height:1.5">' +
    '<p>Bu linki elemanınızın telefonuna gönderin (WhatsApp, SMS…) ya da kodu telefonun kamerasıyla okutun. Linki başka kimseyle paylaşmayın.</p>' +
    '<div id="qr" style="margin:10px 0"></div>' +
    '<textarea id="l" readonly style="width:100%;height:90px;font:12px monospace">' + link + '</textarea>' +
    '<button onclick="var t=document.getElementById(\'l\');t.select();document.execCommand(\'copy\');this.textContent=\'Kopyalandı ✓\'" ' +
    'style="margin-top:8px;padding:10px 16px;font-size:15px">Linki kopyala</button></div>' +
    '<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>' +
    '<script>try{new QRCode(document.getElementById("qr"),{text:' + JSON.stringify(link) + ',width:220,height:220})}catch(e){}</script>'
  ).setWidth(460).setHeight(480);
  SpreadsheetApp.getUi().showModalDialog(html, 'Eleman linki');
}

/* ================= ROTAYI HAZIRLA ================= */

function rotayiHazirla() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActive();
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('KEY')) { ui.alert('Önce menüden "Teslimat → İlk kurulum"u çalıştırın.'); return; }
  const liste = ss.getSheetByName(SEKME.LISTE);
  const veri = liste.getDataRange().getValues();
  if (veri.length < 2) { ui.alert('Liste sekmesi boş. Excel\'den satırları (başlıklarıyla birlikte) A1 hücresine yapıştırın.'); return; }
  const g = listeyiGrupla(veri);

  const rota = ss.getSheetByName(SEKME.ROTA);
  if (rota.getLastRow() > 1) {
    const eski = rota.getRange(2, 1, rota.getLastRow() - 1, ROTA_BASLIK.length).getValues();
    const yapilan = eski.filter(r => r[R['Durum']] && r[R['Durum']] !== 'Bekliyor').length;
    if (ui.alert('Mevcut rota', 'Şu anki rotada ' + eski.length + ' durak var (' + yapilan + ' tanesi işaretlenmiş). Bu rota "Geçmiş" sekmesine taşınıp yenisi hazırlanacak. Devam edilsin mi?\n\n(Sadece kalanları yeniden sıralamak istiyorsanız "Hayır" deyip "Kalanları yeniden sırala"yı kullanın.)', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  }

  // Adresleri bul: en fazla 3,5 dk; kalanlar arka planda kendiliğinden aranır.
  // (Arama sırasında kilit tutulmaz: eleman bu arada teslimat kaydedebilsin.)
  const s = adresleriBul_(g.duraklar, 3.5 * 60 * 1000);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(60000)) { ui.alert('Program şu an meşgul. Bir dakika sonra tekrar deneyin (bulunan adresler kaydedildi).'); return; }
  try {
    const yerli = g.duraklar.filter(d => d.lat);
    rotaKur_(ss, yerli);
    listeSonucYaz_(liste, veri, g);
    tetikleyicileriKur_();
    if (s.kalan) otoBaslat_(); else otoDurdur_();

    const bulunmayan = g.duraklar.filter(d => d.yok).length;
    ss.setActiveSheet(rota);
    ui.alert('Rota hazır ✓',
      yerli.length + ' durak sıralandı (' + g.adresli + ' satırdan; ' + g.birlesen + ' tanesi aynı adres olduğu için birleştirildi).\n' +
      (g.adressiz ? g.adressiz + ' satırda adres yok, atlandı.\n' : '') +
      (g.gizli ? g.gizli + ' satırda "adres gizli" yazıyor, atlandı.\n' : '') +
      (bulunmayan ? '⚠ ' + bulunmayan + ' adres haritada bulunamadı (Liste sekmesinde kırmızı).\n' : '') +
      (s.kalan ? '\n⏳ ' + s.kalan + ' adres daha aranacak. Bunu program arka planda kendisi yapar' +
        (s.kota ? ' (Google\'ın günlük arama sınırı doldu, birkaç saat sonra devam edecek)' : '') +
        '; bulunan adresler rotaya kendiliğinden eklenir. Tekrar basmanıza gerek yok.\n' : '') +
      '\nHer sabah 05:00\'te kalan duraklar işletmeden başlayarak yeniden sıralanır.' +
      '\nEleman uygulamayı açtığında güncel rotayı görür.',
      ui.ButtonSet.OK);
  } finally { lock.releaseLock(); }
}

/** Yeni rota: eskisini Geçmiş'e taşır, bulunan durakları işletmeden başlayarak sıralar. */
function rotaKur_(ss, yerli) {
  const p = PropertiesService.getScriptProperties();
  const rota = ss.getSheetByName(SEKME.ROTA);
  if (rota.getLastRow() > 1) arsivle_(ss, rota);
  rota.getRange(1, 1, 1, ROTA_BASLIK.length).setValues([ROTA_BASLIK]);
  const sira = rotaSirala(isletme_(), yerli);
  const rotaId = Utilities.formatDate(new Date(), AYAR.SAAT_DILIMI, 'yyMMddHHmm');
  p.setProperty('ROTA_ID', rotaId);
  const satirlar = sira.map((ix, k) => durakSatiri_(yerli[ix], k + 1, rotaId + '-' + (k + 1)));
  if (satirlar.length) rota.getRange(2, 1, satirlar.length, ROTA_BASLIK.length).setValues(satirlar);
  rotaBicimle_(rota, satirlar.length);
}

function durakSatiri_(d, sira, id) {
  const r = new Array(ROTA_BASLIK.length).fill('');
  r[R['Sıra']] = sira; r[R['Adres']] = d.gorunen; r[R['Posta kodu']] = d.pk; r[R['Komün']] = d.komun;
  r[R['Tip']] = d.tipler.join(', '); r[R['Adet']] = d.adet; r[R['Durum']] = 'Bekliyor';
  r[R['Enlem']] = d.lat; r[R['Boylam']] = d.lng; r[R['Konum']] = d.q; r[R['ID']] = id; r[R['Anahtar']] = d.anahtar;
  return r;
}

function arsivle_(ss, rota) {
  const n = rota.getLastRow() - 1;
  const eski = rota.getRange(2, 1, n, ROTA_BASLIK.length).getValues();
  const tarih = Utilities.formatDate(new Date(), AYAR.SAAT_DILIMI, 'dd.MM.yyyy');
  const gec = ss.getSheetByName(SEKME.GECMIS);
  gec.getRange(1, 1, 1, ROTA_BASLIK.length + 1).setValues([['Tarih'].concat(ROTA_BASLIK)]);
  const bas = gec.getLastRow() + 1;
  gec.getRange(bas, 1, n, ROTA_BASLIK.length + 1).setValues(eski.map(r => [tarih].concat(r)));
  rota.getRange(2, R['Fotoğraf'] + 1, n, 1).copyTo(gec.getRange(bas, R['Fotoğraf'] + 2, n, 1)); // foto linkleri korunsun
  rota.getRange(2, 1, rota.getMaxRows() - 1, rota.getMaxColumns()).clearContent();
}

function isletme_() {
  const p = PropertiesService.getScriptProperties();
  return { lat: +(p.getProperty('ISLETME_LAT') || 50.8466), lng: +(p.getProperty('ISLETME_LNG') || 4.3528) };
}

/** Liste sekmesinin "Sonuç" sütununu yazar. */
function listeSonucYaz_(liste, veri, g) {
  const sonucSutun = g.sutun.sonuc + 1;
  liste.getRange(1, sonucSutun).setValue('Sonuç (otomatik)').setFontWeight('bold');
  const sonuc = veri.slice(1).map((_, i) => {
    const s = g.satirDurum[i];
    if (s.durak) {
      if (s.durak.yok) return ['⚠ Adres haritada bulunamadı'];
      if (!s.durak.lat) return ['⏳ Adres aranıyor (otomatik)'];
      return [(s.tekrar ? '✓ Birleştirildi (aynı adres)' : '✓ Rotada') + (s.durak.q === 'yaklaşık' ? ' (konum yaklaşık)' : '')];
    }
    return [s.not];
  });
  if (sonuc.length) {
    const rng = liste.getRange(2, sonucSutun, sonuc.length, 1).setValues(sonuc);
    rng.setBackgrounds(sonuc.map(s => [/^⚠/.test(s[0]) ? '#fde2e2' : /^⏳/.test(s[0]) ? '#fff4d6' : /^Atlandı/.test(s[0]) ? '#f1f3f4' : '#e6f4ea']));
  }
}

/* ================= ADRES BULMA (kayıplı olmayan, arka planda devam eden) ================= */

function sakliAdresler_(adSh) {
  const sakli = {};
  adSh.getDataRange().getValues().slice(1).forEach(r => {
    if (r[0]) sakli[r[0]] = (r[1] === '' || r[1] === null) ? { yok: true } : { lat: +r[1], lng: +r[2], q: r[3] };
  });
  return sakli;
}

/** Bulunmamış adresleri arar; her 20 sonuçta kaydeder. Google durdurursa (sınır) bekleme zamanı koyar. */
function adresleriBul_(duraklar, sureMs) {
  const ss = SpreadsheetApp.getActive(), adSh = ss.getSheetByName(SEKME.ADRESLER), p = PropertiesService.getScriptProperties();
  const sakli = sakliAdresler_(adSh), basla = Date.now();
  let tampon = [], yeni = 0, kota = Date.now() < +(p.getProperty('BEKLE_TS') || 0), zaman = false, hataUst = 0;
  const kaydet = () => {
    if (!tampon.length) return;
    adSh.getRange(adSh.getLastRow() + 1, 1, tampon.length, 5).setValues(tampon);
    yeni += tampon.length; tampon = [];
  };
  for (const d of duraklar) {
    const s = sakli[d.anahtar];
    if (s) { if (s.yok) d.yok = true; else Object.assign(d, s); continue; }
    if (kota || zaman) continue;
    if (Date.now() - basla > sureMs) { zaman = true; continue; }
    try {
      const b = adresBul_(d.sokak + ', ' + d.pk + ' ' + d.komunSade + ', Belgique', d.pk, d.sokak + ', ' + d.pk + ', Belgique');
      hataUst = 0;
      if (b) {
        if (!d.numarali) b.q = 'yaklaşık';
        Object.assign(d, b); sakli[d.anahtar] = b;
        tampon.push([d.anahtar, b.lat, b.lng, b.q, b.f || '']);
      } else {
        d.yok = true; sakli[d.anahtar] = { yok: true };
        tampon.push([d.anahtar, '', '', 'bulunamadı', '']);
      }
    } catch (err) {
      console.warn('Google Maps hatası: ' + err);
      if (++hataUst >= 3 || /OVER_QUERY_LIMIT|too many|trop de fois|quota/i.test(String(err))) {
        kota = true;   // muhtemelen günlük sınır: 2 saat sonra tekrar denenecek
        p.setProperty('BEKLE_TS', String(Date.now() + 2 * 3600 * 1000));
      } else Utilities.sleep(2000);
    }
    if (tampon.length >= 20) kaydet();
    Utilities.sleep(100);
  }
  kaydet();
  if (!kota) p.deleteProperty('BEKLE_TS');
  const kalan = duraklar.filter(d => !d.lat && !d.yok).length;
  return { yeni, kalan, kota, zaman };
}

/** Tetikleyici (10 dakikada bir): kalan adresleri arar, bulunanları rotaya ekler. Bitince kendini kapatır. */
function otomatikDevam() {
  const p = PropertiesService.getScriptProperties();
  if (p.getProperty('OTO_AKTIF') !== '1') { otoDurdur_(); return; }
  if (Date.now() < +(p.getProperty('BEKLE_TS') || 0)) return;
  if (Date.now() - +(p.getProperty('OTO_CALISIYOR') || 0) < 8 * 60 * 1000) return;   // önceki tur hâlâ çalışıyor
  p.setProperty('OTO_CALISIYOR', String(Date.now()));
  try {
    const ss = SpreadsheetApp.getActive(), liste = ss.getSheetByName(SEKME.LISTE);
    const veri = liste.getDataRange().getValues();
    if (veri.length < 2) { otoDurdur_(); return; }
    const g = listeyiGrupla(veri);
    const s = adresleriBul_(g.duraklar, 4 * 60 * 1000);
    if (s.yeni) {
      const lock = LockService.getScriptLock();
      if (lock.tryLock(60000)) {
        try { eksikleriEkle_(ss, g); listeSonucYaz_(liste, veri, g); } finally { lock.releaseLock(); }
      }
    }
    if (!s.kalan) otoDurdur_();
  } finally { p.deleteProperty('OTO_CALISIYOR'); }
}

/** Yeri yeni bulunan durakları mevcut rotaya ekler ve bekleyenleri yeniden sıralar. */
function eksikleriEkle_(ss, g) {
  const rota = ss.getSheetByName(SEKME.ROTA), n = rota.getLastRow() - 1;
  if (n < 1) { rotaKur_(ss, g.duraklar.filter(d => d.lat)); return; }
  const var_ = {};
  rota.getRange(2, R['Anahtar'] + 1, n, 1).getValues().forEach(r => { if (r[0]) var_[r[0]] = 1; });
  const yeniler = g.duraklar.filter(d => d.lat && !var_[d.anahtar]);
  if (!yeniler.length) return;
  const rotaId = PropertiesService.getScriptProperties().getProperty('ROTA_ID') || 'r';
  const satirlar = yeniler.map((d, k) => durakSatiri_(d, n + k + 1, rotaId + '-' + (n + k + 1)));
  rota.getRange(n + 2, 1, satirlar.length, ROTA_BASLIK.length).setValues(satirlar);
  rotaBicimle_(rota, n + satirlar.length);
  kalanlariSirala_(ss);
}

function otoBaslat_() {
  PropertiesService.getScriptProperties().setProperty('OTO_AKTIF', '1');
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'otomatikDevam'))
    ScriptApp.newTrigger('otomatikDevam').timeBased().everyMinutes(10).create();
}

function otoDurdur_() {
  PropertiesService.getScriptProperties().deleteProperty('OTO_AKTIF');
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'otomatikDevam').forEach(t => ScriptApp.deleteTrigger(t));
}

/** Gece fotoğraf temizliği ve sabah 05:00 yeniden sıralama tetikleyicileri (birer tane). */
function tetikleyicileriKur_() {
  const var_ = ScriptApp.getProjectTriggers().map(t => t.getHandlerFunction());
  if (var_.indexOf('eskiFotolariSil') < 0) ScriptApp.newTrigger('eskiFotolariSil').timeBased().everyDays(1).atHour(3).create();
  if (var_.indexOf('sabahSirala') < 0) ScriptApp.newTrigger('sabahSirala').timeBased().everyDays(1).atHour(5).create();
}

/* ================= KALANLARI YENİDEN SIRALA ================= */

/** Menü: teslim edilenler başta kalır, bekleyenler işletmeden başlayarak yeniden sıralanır. */
function kalanlariSirala() {
  const ui = SpreadsheetApp.getUi();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(60000)) { ui.alert('Program şu an meşgul. Bir dakika sonra tekrar deneyin.'); return; }
  try {
    const k = kalanlariSirala_(SpreadsheetApp.getActive());
    ui.alert(k ? 'Tamam ✓' : 'Sıralanacak durak yok',
      k ? k + ' bekleyen durak işletmeden başlayarak yeniden sıralandı. Eleman uygulamayı açınca (ya da "Yenile"ye basınca) yeni sırayı görür.' : 'Rotada bekleyen durak kalmamış.', ui.ButtonSet.OK);
  } finally { lock.releaseLock(); }
}

/** Tetikleyici: her sabah 05:00. */
function sabahSirala() {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(60000)) return;
  try { kalanlariSirala_(SpreadsheetApp.getActive()); } finally { lock.releaseLock(); }
}

function kalanlariSirala_(ss) {
  const rota = ss.getSheetByName(SEKME.ROTA), n = rota.getLastRow() - 1;
  if (n < 1) return 0;
  const rng = rota.getRange(2, 1, n, ROTA_BASLIK.length), satirlar = rng.getValues();
  const fotoRng = rota.getRange(2, R['Fotoğraf'] + 1, n, 1), fotolar = fotoRng.getRichTextValues();
  const yapilan = [], bekleyen = [];
  satirlar.forEach((r, i) => {
    if (!r[R['ID']]) return;
    const o = { r, f: fotolar[i][0] };
    (r[R['Durum']] && r[R['Durum']] !== 'Bekliyor' ? yapilan : bekleyen).push(o);
  });
  if (!bekleyen.length) return 0;
  const sira = rotaSirala(isletme_(), bekleyen.map(o => ({ lat: +o.r[R['Enlem']], lng: +o.r[R['Boylam']] })));
  const yeni = yapilan.concat(sira.map(i => bekleyen[i]));
  yeni.forEach((o, k) => o.r[R['Sıra']] = k + 1);
  rota.getRange(2, 1, yeni.length, ROTA_BASLIK.length).setValues(yeni.map(o => o.r));
  rota.getRange(2, R['Fotoğraf'] + 1, yeni.length, 1).setRichTextValues(yeni.map(o => [o.f]));
  return bekleyen.length;
}

/** Menü: kaç adres bulundu, kaç tane kaldı. */
function aramaDurumu() {
  const ss = SpreadsheetApp.getActive(), p = PropertiesService.getScriptProperties();
  const veri = ss.getSheetByName(SEKME.LISTE).getDataRange().getValues();
  const g = listeyiGrupla(veri), sakli = sakliAdresler_(ss.getSheetByName(SEKME.ADRESLER));
  let bulundu = 0, yok = 0, kalan = 0;
  g.duraklar.forEach(d => { const s = sakli[d.anahtar]; if (!s) kalan++; else if (s.yok) yok++; else bulundu++; });
  const bekle = +(p.getProperty('BEKLE_TS') || 0);
  SpreadsheetApp.getUi().alert('Adres arama durumu',
    'Farklı adres: ' + g.duraklar.length + '\n✓ Yeri bulundu: ' + bulundu + '\n⚠ Bulunamadı: ' + yok + '\n⏳ Aranacak: ' + kalan + '\n\n' +
    (kalan ? (p.getProperty('OTO_AKTIF') === '1'
      ? 'Arka planda otomatik aranıyor' + (bekle > Date.now() ? ' (Google sınırı doldu; ' + Utilities.formatDate(new Date(bekle), AYAR.SAAT_DILIMI, 'HH:mm') + ' sonra devam edecek)' : '') + '.'
      : 'Otomatik arama kapalı. "Rotayı hazırla"ya basınca başlar.') : 'Hepsi tamam.'),
    SpreadsheetApp.getUi().ButtonSet.OK);
}

/** Liste sekmesindeki satırları duraklara çevirir (aynı adres = tek durak). Saf fonksiyon, test edilebilir. */
function listeyiGrupla(veri) {
  const bas = veri[0].map(h => String(h || '').toLowerCase().trim());
  const bul = (re, yedek) => { const i = bas.findIndex(h => re.test(h)); return i >= 0 ? i : yedek; };
  const sutun = {
    tip: bul(/^tip|^type/, -1),
    adres: bul(/^adres|^adresse|^address|^straat|^rue/, 1),
    pk: bul(/posta|postal|code|postcode/, 2),
    komun: bul(/kom[uü]n|commune|gemeente|belediye/, 3)
  };
  sutun.sonuc = bul(/^sonuç/, Math.max(sutun.tip, sutun.adres, sutun.pk, sutun.komun) + 1);
  const map = {}, duraklar = [], satirDurum = [];
  let adressiz = 0, gizli = 0, adresli = 0, birlesen = 0;
  veri.slice(1).forEach(r => {
    const adres = String(r[sutun.adres] || '').replace(/\s+/g, ' ').trim();
    const pk = String(r[sutun.pk] || '').trim();
    const komun = String(r[sutun.komun] || '').trim();
    const tip = sutun.tip >= 0 ? String(r[sutun.tip] || '').trim() : '';
    if (!adres) { adressiz++; satirDurum.push({ not: r.join('') ? 'Atlandı: adres yok' : '' }); return; }
    if (/gizli|cach[ée]|hidden|verborgen/i.test(adres)) { gizli++; satirDurum.push({ not: 'Atlandı: adres gizli' }); return; }
    adresli++;
    const sokak = kutusuz(adres);
    const k = adresAnahtari(sokak, pk);
    let d = map[k], tekrar = false;
    if (!d) {
      d = map[k] = { anahtar: k, sokak, pk, komun, komunSade: komun.replace(/\(.*?\)/g, '').trim(),
        numarali: /\d/.test(sokak), satirlar: [], kutular: [], tipler: [], adet: 0 };
      duraklar.push(d);
    } else { tekrar = true; birlesen++; }
    d.adet++;
    const kutu = adres.slice(sokak.length).replace(/^[\s,]+/, '');
    if (kutu && d.kutular.indexOf(kutu) < 0) d.kutular.push(kutu);
    if (tip && d.tipler.indexOf(tip) < 0) d.tipler.push(tip);
    satirDurum.push({ durak: d, tekrar });
  });
  duraklar.forEach(d => d.gorunen = d.sokak + (d.kutular.length ? ' (' + d.kutular.join(', ') + ')' : ''));
  return { sutun, duraklar, satirDurum, adressiz, gizli, adresli, birlesen };
}

/** "Rue X 20 Boîte 1D" → "Rue X 20" */
function kutusuz(adres) {
  return String(adres).replace(/\s+/g, ' ').trim()
    .replace(/[\s,]+(bo[iî]te|bte|bt|bus|box)\b\.?.*$/i, '').trim();
}

/** Aynı adresi farklı yazımlarda da yakalamak için anahtar */
function adresAnahtari(sokak, pk) {
  let s = String(sokak).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  s = s.replace(/\bav\.?\s/g, 'avenue ').replace(/\bbd\.?\s/g, 'boulevard ').replace(/\bchee\.?\s/g, 'chaussee ')
       .replace(/\bpl\.\s/g, 'place ').replace(/\bdr\.?\s?/g, 'docteur ')
       .replace(/[^a-z0-9]+/g, ' ').trim();
  return s + '|' + String(pk).trim();
}

/** Google Haritalar ile adres bulur. Posta kodu tutmayan sonuçları kabul etmez. */
function adresBul_(sorgu, pk, yedekSorgu) {
  const geo = Maps.newGeocoder().setRegion('be').setLanguage('fr');
  for (const q of [sorgu, yedekSorgu].filter(Boolean)) {
    const res = geo.geocode(q);
    if (res.status === 'OVER_QUERY_LIMIT' || res.status === 'REQUEST_DENIED') throw new Error(res.status);
    if (res.status !== 'OK' || !res.results || !res.results.length) continue;
    const uygun = res.results.find(x => (x.address_components || []).some(c => c.types.indexOf('postal_code') >= 0 && String(c.long_name) === String(pk)));
    if (!uygun) continue;
    const lt = uygun.geometry.location_type;
    const tam = (lt === 'ROOFTOP' || lt === 'RANGE_INTERPOLATED') && !uygun.partial_match;
    return { lat: uygun.geometry.location.lat, lng: uygun.geometry.location.lng, q: tam ? 'tam' : 'yaklaşık', f: uygun.formatted_address };
  }
  return null;
}

/* ================= ROTA SIRALAMA ================= */

function mesafe(a, b) {
  const k = Math.PI / 180;
  const x = (b.lng - a.lng) * k * Math.cos((a.lat + b.lat) / 2 * k), y = (b.lat - a.lat) * k;
  return Math.sqrt(x * x + y * y) * 6371000;
}

/** İşletmeden başlayan, zikzaksız sıra: en yakın komşu + 2-opt + or-opt iyileştirmesi. Durak indekslerini döndürür. */
function rotaSirala(baslangic, duraklar, sureMs) {
  const n = duraklar.length;
  if (n < 2) return duraklar.map((_, i) => i);
  const P = [baslangic].concat(duraklar), N = P.length, D = new Float32Array(N * N);   // 2.500 durakta ~25 MB
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) { const m = mesafe(P[i], P[j]); D[i * N + j] = m; D[j * N + i] = m; }
  const d = (a, b) => (a < 0 || b < 0) ? 0 : D[a * N + b];
  // en yakın komşu
  const yol = [0], kul = new Uint8Array(N); kul[0] = 1;
  for (let s = 1; s < N; s++) {
    const son = yol[yol.length - 1]; let en = -1, em = Infinity;
    for (let j = 1; j < N; j++) if (!kul[j] && D[son * N + j] < em) { em = D[son * N + j]; en = j; }
    yol.push(en); kul[en] = 1;
  }
  const bitis = Date.now() + (sureMs || 20000);
  let degisti = true;
  while (degisti && Date.now() < bitis) {
    degisti = false;
    // 2-opt (açık uçlu yol: son durak serbest)
    for (let i = 1; i < N - 1; i++) {
      const a = yol[i - 1], b = yol[i];
      for (let k = i + 1; k < N; k++) {
        const c = yol[k], e = k + 1 < N ? yol[k + 1] : -1;
        if (d(a, c) + d(b, e) - d(a, b) - d(c, e) < -0.5) {
          for (let x = i, y = k; x < y; x++, y--) { const t = yol[x]; yol[x] = yol[y]; yol[y] = t; }
          degisti = true; break;
        }
      }
    }
    // or-opt: 1-3 duraklık parçayı daha iyi bir yere taşı
    for (let L = 1; L <= 3; L++) {
      for (let i = 1; i + L - 1 < N; i++) {
        const s0 = yol[i], sL = yol[i + L - 1], once = yol[i - 1], sonra = i + L < N ? yol[i + L] : -1;
        const kazanc = d(once, s0) + d(sL, sonra) - d(once, sonra);
        let enJ = -1, enM = kazanc - 0.5, ters = false;
        for (let j = 0; j < N; j++) {
          if (j >= i - 1 && j <= i + L - 1) continue;
          const pj = yol[j], pj1 = j + 1 < N ? yol[j + 1] : -1;
          const ek1 = d(pj, s0) + d(sL, pj1) - d(pj, pj1);
          const ek2 = d(pj, sL) + d(s0, pj1) - d(pj, pj1);
          if (ek1 < enM) { enM = ek1; enJ = j; ters = false; }
          if (ek2 < enM) { enM = ek2; enJ = j; ters = true; }
        }
        if (enJ >= 0) {
          let parca = yol.splice(i, L); if (ters) parca.reverse();
          const yer = enJ < i ? enJ + 1 : enJ + 1 - L;
          yol.splice(yer, 0, ...parca); degisti = true;
        }
      }
    }
  }
  return yol.slice(1).map(x => x - 1);
}

/* ================= TELEFON UYGULAMASI İÇİN ================= */

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (!anahtarDogru_(p.key)) return json_({ ok: false, hata: 'anahtar' });
  if (p.a === 'rota') return json_(rotaVer_());
  return json_({ ok: true });
}

function doPost(e) {
  let b; try { b = JSON.parse(e.postData.contents); } catch (x) { return json_({ ok: false, hata: 'veri' }); }
  if (!anahtarDogru_(b.key)) return json_({ ok: false, hata: 'anahtar' });
  const r = b.sonuc || {};
  const cache = CacheService.getScriptCache();
  if (r.uid && cache.get(r.uid)) return json_(JSON.parse(cache.get(r.uid)));
  const lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    const ss = SpreadsheetApp.getActive();
    let sh = ss.getSheetByName(SEKME.ROTA), kayma = 0;
    let satir = idBul_(sh, R['ID'] + 1, r.id);
    if (!satir) { sh = ss.getSheetByName(SEKME.GECMIS); kayma = 1; satir = idBul_(sh, R['ID'] + 2, r.id); }
    if (!satir) return json_({ ok: true, bulunamadi: true });
    const deger = sh.getRange(satir, 1, 1, ROTA_BASLIK.length + kayma).getValues()[0];
    const hedef = { lat: +deger[R['Enlem'] + kayma], lng: +deger[R['Boylam'] + kayma] };
    let mes = '', gps = 'GPS yok';
    if (r.lat != null && hedef.lat) {
      mes = Math.round(mesafe({ lat: +r.lat, lng: +r.lng }, hedef));
      const sinir = Math.max(AYAR.YAKIN_METRE, Math.min(+r.acc || 0, 150));
      gps = mes <= sinir ? '✓ adreste' : '⚠ ' + mes + ' m uzakta';
      if (deger[R['Konum'] + kayma] === 'yaklaşık') gps += ' (adres konumu yaklaşık)';
    }
    let foto = deger[R['Fotoğraf'] + kayma];
    if (r.foto) {
      const ad = 'sira' + deger[R['Sıra'] + kayma] + '_' + String(deger[R['Adres'] + kayma]).slice(0, 40) + '.jpg';
      const dosya = gunKlasoru_().createFile(Utilities.newBlob(Utilities.base64Decode(r.foto), 'image/jpeg', ad));
      foto = dosya.getUrl();
    }
    const zaman = Utilities.formatDate(new Date(r.zaman || Date.now()), AYAR.SAAT_DILIMI, 'dd.MM HH:mm');
    const yaz = [r.durum || 'Teslim edildi', zaman, gps, mes, r.not || ''];
    sh.getRange(satir, R['Durum'] + 1 + kayma, 1, 5).setValues([yaz]);
    if (r.foto) sh.getRange(satir, R['Fotoğraf'] + 1 + kayma).setRichTextValue(SpreadsheetApp.newRichTextValue().setText('Fotoğrafı aç').setLinkUrl(foto).build());
    const cevap = { ok: true, mesafe: mes, gps };
    if (r.uid) cache.put(r.uid, JSON.stringify(cevap), 21600);
    return json_(cevap);
  } finally { lock.releaseLock(); }
}

function rotaVer_() {
  const p = PropertiesService.getScriptProperties();
  const sh = SpreadsheetApp.getActive().getSheetByName(SEKME.ROTA);
  const n = sh.getLastRow() - 1;
  const satirlar = n > 0 ? sh.getRange(2, 1, n, ROTA_BASLIK.length).getValues() : [];
  return {
    ok: true, rotaId: p.getProperty('ROTA_ID') || '',
    isletme: { lat: +(p.getProperty('ISLETME_LAT') || 50.8466), lng: +(p.getProperty('ISLETME_LNG') || 4.3528) },
    yakinMetre: AYAR.YAKIN_METRE,
    duraklar: satirlar.filter(r => r[R['ID']]).map(r => ({
      id: r[R['ID']], sira: r[R['Sıra']], adres: r[R['Adres']], pk: String(r[R['Posta kodu']]), komun: r[R['Komün']],
      tip: r[R['Tip']], adet: r[R['Adet']], durum: r[R['Durum']], saat: r[R['Saat']] ? String(r[R['Saat']]) : '',
      not: r[R['Not']], lat: +r[R['Enlem']], lng: +r[R['Boylam']], konum: r[R['Konum']]
    }))
  };
}

/* ================= YARDIMCILAR ================= */

function anahtarDogru_(k) { const s = PropertiesService.getScriptProperties().getProperty('KEY'); return !!s && k === s; }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function idBul_(sh, sutun, id) {
  if (!id || sh.getLastRow() < 2) return 0;
  const f = sh.getRange(2, sutun, sh.getLastRow() - 1, 1).createTextFinder(String(id)).matchEntireCell(true).findNext();
  return f ? f.getRow() : 0;
}

function sekmeHazirla_(ss, ad, baslik) {
  let sh = ss.getSheetByName(ad);
  if (!sh) sh = ss.insertSheet(ad);
  if (!sh.getRange(1, 1).getValue()) sh.getRange(1, 1, 1, baslik.length).setValues([baslik]);
  sh.getRange(1, 1, 1, baslik.length).setFontWeight('bold').setBackground('#0b1f4b').setFontColor('#ffffff');
  sh.setFrozenRows(1);
  return sh;
}

function rotaBicimle_(sh, n) {
  sh.getRange(1, 1, 1, ROTA_BASLIK.length).setFontWeight('bold').setBackground('#0b1f4b').setFontColor('#ffffff');
  sh.setFrozenRows(1);
  [50, 300, 80, 170, 170, 50, 120, 90, 190, 80, 200, 110, 80, 80, 80, 110, 110].forEach((w, i) => sh.setColumnWidth(i + 1, w));
  const durum = sh.getRange(2, R['Durum'] + 1, Math.max(n, 1), 1), gps = sh.getRange(2, R['GPS kontrolü'] + 1, Math.max(n, 1), 1);
  sh.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Teslim edildi').setBackground('#d1f2dd').setRanges([durum]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('Teslim edilemedi').setBackground('#fde7c7').setRanges([durum]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('✓').setFontColor('#0a7a3d').setRanges([gps]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('⚠').setBackground('#fde2e2').setFontColor('#b3261e').setRanges([gps]).build()
  ]);
  sh.hideColumns(R['ID'] + 1, 2);   // ID ve Anahtar (programın iç kullanımı)
}

function klasor_() {
  const p = PropertiesService.getScriptProperties();
  const id = p.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { } }
  const it = DriveApp.getFoldersByName(AYAR.KLASOR_ADI);
  const k = it.hasNext() ? it.next() : DriveApp.createFolder(AYAR.KLASOR_ADI);
  p.setProperty('FOLDER_ID', k.getId());
  return k;
}

function gunKlasoru_() {
  const ana = klasor_(), ad = Utilities.formatDate(new Date(), AYAR.SAAT_DILIMI, 'yyyy-MM-dd');
  const it = ana.getFoldersByName(ad);
  return it.hasNext() ? it.next() : ana.createFolder(ad);
}

/** Her gece çalışır: 30 günden eski fotoğrafları çöp kutusuna atar. */
function eskiFotolariSil() {
  const sinir = Date.now() - AYAR.FOTO_GUN * 86400000;
  const ana = klasor_(), kl = ana.getFolders();
  while (kl.hasNext()) {
    const f = kl.next(), dosyalar = f.getFiles(); let kalan = 0;
    while (dosyalar.hasNext()) { const d = dosyalar.next(); if (d.getDateCreated().getTime() < sinir) d.setTrashed(true); else kalan++; }
    if (!kalan && f.getDateCreated().getTime() < sinir) f.setTrashed(true);
  }
}
