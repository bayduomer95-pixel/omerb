# omerb

## FotoKonum (Android uygulaması)

Fotoğraf çekin, uygulama çekildiği yerin GPS konumunu kaydetsin, hepsini haritada görün.
Fotoğraflar ve konumlar yalnızca telefonda saklanır, hiçbir yere gönderilmez.
İnternet sadece harita zemini için gerekir; kamera ve GPS internetsiz çalışır.

### Telefona kurmak

1. Telefondan şu linki açın:
   **https://github.com/bayduomer95-pixel/omerb/releases/latest/download/FotoKonum.apk**
2. İnen `FotoKonum.apk` dosyasına dokunun.
3. Android "bilinmeyen uygulamaları yükle" izni sorarsa, tarayıcınıza (Chrome vb.) izin verin.
4. **Yükle**'ye basın. İlk açılışta kamera ve konum iznine "İzin ver" deyin.

Yeni sürüm çıktığında aynı linkten indirip kurmanız yeterli; eski fotoğraflar silinmez.

### Nasıl derleniyor

`fotokonum` dalına her yükleme yapıldığında GitHub Actions APK'yı otomatik derler
ve [Releases](https://github.com/bayduomer95-pixel/omerb/releases) sayfasına koyar.

- `src/` – uygulamanın kendisi (HTML + JavaScript)
- `android/` – Android kabuğu (Capacitor)
- `build.mjs` – `src/`'den `www/` klasörünü üretir
