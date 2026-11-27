import L from 'leaflet';
import { Share } from '@capacitor/share';
import { Filesystem, Directory } from '@capacitor/filesystem';

const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const toast=(t,ms=2500)=>{const e=$('#toast');e.textContent=t;e.style.display='block';clearTimeout(e._t);e._t=setTimeout(()=>e.style.display='none',ms)};
const fmtDate=t=>new Date(t).toLocaleString('tr-TR',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});

/* ---- Veritabanı (IndexedDB, telefonda kalır) ---- */
let dbp=new Promise((res,rej)=>{const r=indexedDB.open('fotokonum',1);r.onupgradeneeded=()=>r.result.createObjectStore('p',{keyPath:'id'});r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const tx=async(mode,fn)=>{const db=await dbp;return new Promise((res,rej)=>{const t=db.transaction('p',mode);const st=t.objectStore('p');const out=fn(st);t.oncomplete=()=>res(out&&out.result);t.onerror=()=>rej(t.error)})};
const allPhotos=()=>tx('readonly',s=>s.getAll());
const savePhoto=p=>tx('readwrite',s=>s.put(p));
const delPhoto=id=>tx('readwrite',s=>s.delete(id));

/* ---- GPS ---- */
let last=null;
const gpsEl=$('#gps');
function setGps(){ if(!last){return}
  const age=(Date.now()-last.t)/1000;
  gpsEl.className=last.acc<=50&&age<120?'ok':'warn';
  gpsEl.textContent='GPS ±'+Math.round(last.acc)+' m';
}
if('geolocation' in navigator){
  navigator.geolocation.watchPosition(p=>{last={lat:p.coords.latitude,lng:p.coords.longitude,acc:p.coords.accuracy,t:Date.now()};setGps()},
    e=>{gpsEl.className='warn';gpsEl.textContent=e.code===1?'Konum izni yok':'GPS yok'},
    {enableHighAccuracy:true,maximumAge:10000,timeout:30000});
}else{gpsEl.textContent='GPS desteklenmiyor'}
function freshFix(){
  if(last&&Date.now()-last.t<60000) return Promise.resolve(last);
  return new Promise(res=>{
    if(!('geolocation' in navigator)) return res(last);
    navigator.geolocation.getCurrentPosition(p=>{last={lat:p.coords.latitude,lng:p.coords.longitude,acc:p.coords.accuracy,t:Date.now()};setGps();res(last)},()=>res(last),{enableHighAccuracy:true,timeout:15000,maximumAge:0});
  });
}

/* ---- Fotoğraf küçültme ---- */
async function shrink(file,max,q){
  const bmp=await createImageBitmap(file,{imageOrientation:'from-image'}).catch(()=>null);
  let src=bmp,w,h;
  if(!bmp){src=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=URL.createObjectURL(file)})}
  w=src.width;h=src.height;const k=Math.min(1,max/Math.max(w,h));
  const c=document.createElement('canvas');c.width=Math.round(w*k);c.height=Math.round(h*k);
  c.getContext('2d').drawImage(src,0,0,c.width,c.height);
  return new Promise(r=>c.toBlob(r,'image/jpeg',q));
}

/* ---- Çekim ---- */
let pending=null;
$('#shoot').onclick=()=>{pending=freshFix();$('#file').value='';$('#file').click()};
$('#file').onchange=async e=>{
  const f=e.target.files[0]; if(!f) return;
  toast('Kaydediliyor…',8000);
  const [pos,img,thumb]=await Promise.all([pending||freshFix(),shrink(f,1600,.82),shrink(f,400,.7)]);
  const p={id:Date.now()+'-'+Math.random().toString(36).slice(2,7),t:Date.now(),img,thumb,note:'',
    lat:pos?pos.lat:null,lng:pos?pos.lng:null,acc:pos?pos.acc:null};
  await savePhoto(p);
  toast(pos?'Kaydedildi ✓ (±'+Math.round(pos.acc)+' m)':'Kaydedildi, ama konum alınamadı');
  await render(); openSheet(p.id);
};

/* ---- Liste + Harita ---- */
let urls=[],map=null,layer=null,photos=[];
async function render(){
  urls.forEach(u=>URL.revokeObjectURL(u));urls=[];
  photos=(await allPhotos()).sort((a,b)=>b.t-a.t);
  const L_=$('#list');
  if(!photos.length){L_.innerHTML='<div class="empty"><b>Henüz fotoğraf yok.</b><br>Aşağıdaki düğmeye basın; fotoğraf çekildiği yerle birlikte kaydedilir.</div>'}
  else L_.innerHTML=photos.map(p=>{const u=URL.createObjectURL(p.thumb);urls.push(u);p._u=u;
    return `<button class="it" data-id="${esc(p.id)}"><img src="${u}" alt=""><div><b>${esc(p.note||fmtDate(p.t))}</b>${p.lat!=null?'📍 '+p.lat.toFixed(5)+', '+p.lng.toFixed(5):'Konum yok'}</div></button>`}).join('');
  if(map) drawMap();
}
$('#list').onclick=e=>{const b=e.target.closest('.it');if(b)openSheet(b.dataset.id)};

function drawMap(){
  if(!map){map=L.map('map').setView([39,35],5);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);
    layer=L.layerGroup().addTo(map)}
  layer.clearLayers();const pts=[];
  photos.filter(p=>p.lat!=null).forEach(p=>{
    const m=L.marker([p.lat,p.lng]).addTo(layer);pts.push([p.lat,p.lng]);
    m.bindPopup(`<img src="${p._u}"><b>${esc(p.note||'')}</b><br>${fmtDate(p.t)}<br><a href="#" data-open="${esc(p.id)}">Aç</a>`);
  });
  if(pts.length) map.fitBounds(pts,{padding:[40,40],maxZoom:16});
  else if(last) map.setView([last.lat,last.lng],15);
  setTimeout(()=>map.invalidateSize(),50);
}
$('#map').addEventListener('click',e=>{const a=e.target.closest('[data-open]');if(a){e.preventDefault();openSheet(a.dataset.open)}});

function tab(which){
  $('#tabList').classList.toggle('on',which==='list');$('#tabMap').classList.toggle('on',which==='map');
  $('#vList').classList.toggle('on',which==='list');$('#vMap').classList.toggle('on',which==='map');
  if(which==='map'){if(typeof L==='undefined'){toast('Harita için internet gerekli');return}drawMap()}
}
$('#tabList').onclick=()=>tab('list');$('#tabMap').onclick=()=>tab('map');

/* ---- Detay ---- */
let bigUrl=null;
function openSheet(id){
  const p=photos.find(x=>x.id===id);if(!p)return;
  if(bigUrl)URL.revokeObjectURL(bigUrl);bigUrl=URL.createObjectURL(p.img);
  const g=p.lat!=null?`https://www.google.com/maps?q=${p.lat},${p.lng}`:null;
  $('#box').innerHTML=`<img src="${bigUrl}" alt="">
    <p>${fmtDate(p.t)} · ${p.lat!=null?`📍 ${p.lat.toFixed(6)}, ${p.lng.toFixed(6)} (±${Math.round(p.acc)} m)`:'Konum alınamadı'}</p>
    <input id="note" placeholder="Not ekle (isteğe bağlı)" value="${esc(p.note)}">
    <div class="row">
      ${g?`<a href="${g}" target="_blank" rel="noopener" class="pri">Google Haritalar'da aç</a>`:''}
      <button id="shr">Paylaş / Galeriye kaydet</button>
    </div>
    <div class="row"><button id="close" class="pri">Kapat</button><button id="del" class="del">Sil</button></div>`;
  $('#sheet').classList.add('on');
  const close=async()=>{const n=$('#note').value.trim();if(n!==p.note){p.note=n;const {_u,...rest}=p;await savePhoto(rest);await render()}$('#sheet').classList.remove('on')};
  $('#close').onclick=close;
  $('#sheet').onclick=e=>{if(e.target.id==='sheet')close()};
  $('#del').onclick=async()=>{const b=$('#del');if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Emin misiniz? Tekrar basın';return}
    await delPhoto(p.id);$('#sheet').classList.remove('on');await render();toast('Silindi')};
  $('#shr').onclick=async()=>{try{
    const name='foto-'+new Date(p.t).toISOString().slice(0,16).replace(/[:T]/g,'-')+'.jpg';
    const b64=await new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(String(fr.result).split(',')[1]);fr.readAsDataURL(p.img)});
    const w=await Filesystem.writeFile({path:name,data:b64,directory:Directory.Cache});
    await Share.share({title:'FotoKonum',text:(p.note?p.note+'\n':'')+(g||''),files:[w.uri]});
  }catch(err){if(!String(err&&err.message||err).toLowerCase().includes('cancel'))toast('Paylaşılamadı')}};
}

render();
if(navigator.storage&&navigator.storage.persist) navigator.storage.persist();
