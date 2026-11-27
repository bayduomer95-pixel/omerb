// www/ klasörünü üretir: src/ + paketlenmiş JS + Leaflet dosyaları
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
rmSync('www', { recursive: true, force: true });
mkdirSync('www/vendor', { recursive: true });
cpSync('src/index.html', 'www/index.html');
cpSync('node_modules/leaflet/dist/leaflet.css', 'www/vendor/leaflet.css');
cpSync('node_modules/leaflet/dist/images', 'www/vendor/images', { recursive: true });
await build({ entryPoints: ['src/app.js'], bundle: true, format: 'iife', target: 'chrome90', minify: true, outfile: 'www/app.js' });
console.log('www hazır');
