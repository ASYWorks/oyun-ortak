// Tek etkin işlem ve kaldığı yer (kurucu 1 Aralık, GPT incelemesi madde 4). yayinla, goc-gonder, icerik-yukle, korumali-yukle kullanır.
//   - Kilit: oyun+ortam başına ~/.oyun-ortak/kilit/<oyun>-<ortam>.lock ({pid, zaman}). Ölü pid ya da 2 saatten eski kilit uyarıyla alınır;
//     devir atomik (v0.30.0): bayat dosya renameSync ile benzersiz ada taşınır, aynı dosyayı yalnız bir süreç taşıyabilir.
//   - Yarım işlem karar tablosu (v0.30.0, yarimKarar): tamam (hedef canlıda) | yeniden (hiçbir bileşen uygulanmamış) | dur (kısmi ya da sorgulanamıyor).
//   - Yarım işlem: yayın günlüğündeki işlem satırlarından (islem, adimlar, basliyor) canlı adıma girmiş ama "yayinda" bitmemiş son işlem.
//   - Canlı kanıt: index.html'deki yerel betik ve stiller (yoksa düzleştirilmiş HTML özeti) ve v0.30.2'den beri yayın kökündeki
//     paket özeti dosyası (PAKET_DOSYASI; Fable doğrulaması 2 Aralık: CSS/içerik değişikliğinde betik adları aynı kalıyordu).
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const KILIT_DIZIN = join(homedir(), '.oyun-ortak', 'kilit');
export const KILIT_OMRU = 2 * 3600e3;
/** Canlıda iz bırakan yayın adımları. */
export const CANLI_ADIMLAR = ['islev-canli', 'pages', 'render'];

export const islemKimligi = () => randomBytes(6).toString('hex');

/** pid yaşıyor mu (sinyal 0; EPERM = yaşıyor ama başkasının). */
export function pidCanli(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/** Kilidi alır ya da Error fırlatır (başka canlı işlem). Döner { yol, uyari, birak }. */
export function kilitAl(ad, { dizin = KILIT_DIZIN, omur = KILIT_OMRU, canliMi = pidCanli, simdi = Date.now } = {}) {
  if (!/^[a-z0-9_.-]+$/i.test(ad)) throw new Error(`kilit adı geçersiz: ${ad}`);
  mkdirSync(dizin, { recursive: true });
  const yol = join(dizin, `${ad}.lock`);
  const icerik = JSON.stringify({ pid: process.pid, zaman: new Date(simdi()).toISOString() });
  let uyari = null;
  const yaris = () => new Error(`${ad} kilidi devralınırken başka işlem aldı; bitince yeniden dene`);
  const al = () => { try { writeFileSync(yol, icerik, { flag: 'wx' }); } catch (e) { throw e.code === 'EEXIST' ? yaris() : e; } };
  try { writeFileSync(yol, icerik, { flag: 'wx' }); } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    let ham = null, eski = null;
    try { ham = readFileSync(yol, 'utf8'); } catch { /* arada silindi */ }
    if (ham === null) { al(); return { yol, uyari, birak: birakici(yol) }; }
    try { eski = JSON.parse(ham); } catch { /* bozuk kilit: alınır */ }
    const yas = eski ? simdi() - Date.parse(eski.zaman) : NaN;
    if (eski && canliMi(eski.pid) && yas < omur) throw new Error(`${ad} için başka bir işlem sürüyor (pid ${eski.pid}, ${eski.zaman}); bitince yeniden dene`);
    uyari = `eski kilit alındı: ${ad} (${!eski ? 'bozuk kilit' : !canliMi(eski.pid) ? `pid ${eski.pid} yaşamıyor` : `${Math.round(yas / 6e4)} dk eski`}, ${eski?.zaman ?? '?'})`;
    // Atomik devir: bayat dosyayı benzersiz ada taşı. İki süreç aynı dosyayı taşıyamaz; kaybeden ENOENT alır.
    const mezar = `${yol}.${process.pid}.${randomBytes(4).toString('hex')}.bayat`;
    try { renameSync(yol, mezar); } catch (e2) { if (e2.code === 'ENOENT') throw yaris(); throw e2; }
    const tasinan = readFileSync(mezar, 'utf8');
    rmSync(mezar, { force: true });
    if (tasinan !== ham) { // arada başkası tazeledi ve biz onun kilidini taşıdık: geri koy, dur
      try { writeFileSync(yol, tasinan, { flag: 'wx' }); } catch { /* yeniden alınmış */ }
      throw yaris();
    }
    al(); // arada başkası boş yere yazdıysa EEXIST → yarış
  }
  return { yol, uyari, birak: birakici(yol) };
}

const birakici = (yol) => () => { try { if (JSON.parse(readFileSync(yol, 'utf8')).pid === process.pid) rmSync(yol, { force: true }); } catch { /* yok */ } };

export const jsonl = (yol) => (existsSync(yol) ? readFileSync(yol, 'utf8').split('\n').filter(Boolean)
  .flatMap((s) => { try { const o = JSON.parse(s); return o && typeof o === 'object' ? [o] : []; } catch { return []; } }) : []);

/** Saf: klasörün yarım kalmış son yayın işlemi (canlı adıma girmiş, "yayinda" bitmemiş) ya da null.
 *  Sonra "yayinda" biten bir işlem varsa önceki yarım işlem çözülmüş sayılır. */
export function yarimIslem(satirlar, klasor) {
  const kl = String(klasor).toLowerCase();
  const islemler = new Map();
  for (const s of satirlar) {
    if (!s?.islem || s.kuru || String(s.klasor ?? '').toLowerCase() !== kl || (s.tur && s.tur !== 'yayin-ilerleme' && s.tur !== 'yayin-toparlama')) continue;
    if (!islemler.has(s.islem)) islemler.set(s.islem, []);
    islemler.get(s.islem).push(s);
  }
  let yarim = null;
  for (const ss of islemler.values()) {
    const son = ss.at(-1);
    // Başarılı yayın ya da toparlama satırı (tur:"yayin-toparlama", --toparlandi) yarım işlemi kapatır.
    if ((!son.tur && son.sonuc === 'yayinda') || son.tur === 'yayin-toparlama') { yarim = null; continue; }
    if (ss.some((s) => CANLI_ADIMLAR.includes(s.basliyor) || (s.adimlar ?? []).some((a) => CANLI_ADIMLAR.includes(a)))) yarim = son;
  }
  return yarim;
}

/** Yayın kökünde paket özetini taşıyan dosya (paket özeti hesaplandıktan sonra yazılır, özete girmez). */
export const PAKET_DOSYASI = 'asyworks-paket.txt';
const duz = (h) => h.replace(/\r\n/g, '\n').trim();
const harici = (u) => /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(u);
/** index.html'den canlı kanıt: yerel betik ve stiller (src/href .js/.css, sorgu dizgisi dahil, harici olmayan); yoksa HTML özeti.
 *  paket verilirse kanıta eklenir: canlıda PAKET_DOSYASI bu özeti taşımalı (v0.30.2). */
export function canliKanit(indexHtml, paket) {
  const ek = paket ? { paket } : {};
  const betikler = [...new Set([...String(indexHtml).matchAll(/\b(?:src|href)\s*=\s*["']([^"']+?\.(?:js|css)(?:\?[^"']*)?)["']/gi)]
    .map((m) => m[1]).filter((u) => !harici(u)))];
  if (betikler.length) return { tur: 'betik', betikler, ...ek };
  return { tur: 'html', html_sha256: indexHtml ? createHash('sha256').update(duz(indexHtml)).digest('hex') : null, ...ek };
}
/** Canlı HTML kanıtı taşıyor mu. */
export const kanitUyar = (html, kanit) => (kanit.tur === 'betik'
  ? kanit.betikler.every((b) => html.includes(b))
  : !!kanit.html_sha256 && createHash('sha256').update(duz(html)).digest('hex') === kanit.html_sha256);

/** Canlı sayfa kanıtı taşıyor mu (ağ): index.html kanıtı ve kanıtta paket varsa PAKET_DOSYASI'nın içeriği. Ağ hatası fırlatır. */
export async function canliDogrula(adres, kanit, fetchFn = fetch) {
  const r = await fetchFn(adres + '/', { headers: { 'cache-control': 'no-cache' } });
  if (!r.ok || !kanitUyar(await r.text(), kanit)) return false;
  if (!kanit.paket) return true;
  const p = await fetchFn(`${adres}/${PAKET_DOSYASI}`, { headers: { 'cache-control': 'no-cache' } });
  return p.ok && (await p.text()).trim() === kanit.paket;
}

/** Hedef önceki yayından ayırt edilebilir mi: hedef paket özeti (ya da kanıtı) önceki yayınınkiyle aynıysa canlı sayfa
 *  hangisinin yüklü olduğunu söyleyemez (v0.30.2). */
export const ayirtEdilemez = (yarim) => {
  const h = yarim.hedef, o = yarim.onceki;
  if (!h || !o) return false;
  if (h.paket && o.paket) return h.paket === o.paket;
  return !!h.kanit && !!o.kanit && JSON.stringify(h.kanit) === JSON.stringify(o.kanit);
};

/** Yarım işlemin canlıdaki gerçek durumu (ağ çağrıları enjekte edilir; testlerde sahte).
 *  pages: 'hedef' (canlı sayfa yarım işlemin paketini gösteriyor) | 'hedef-degil' | 'ayirt-edilemez' (hedef paket önceki yayınla
 *  aynı) | 'okunamadi' | null (kanıt yok).
 *  islevler: [{ ad, surum, guncelleme, islemden_sonra }] (`supabase functions list -o json`) | 'okunamadi' | null.
 *  render (yayin.json'da render varsa, renderSorgu verilir; render.mjs renderDurum): 'hedef' | 'basladi-degil' | 'suruyor' |
 *  'okunamadi' | 'ayirt-edilemez' (hedef commit önceki yayınınkiyle aynı) | null (Render yok). */
export async function yarimDurum({ yarim, adres, islevler = [], fetchFn = fetch, islevListesi, renderSorgu }) {
  const baslangic = Date.parse(yarim.baslangic ?? yarim.zaman);
  const d = { islem: yarim.islem, baslangic: yarim.baslangic ?? yarim.zaman, adimlar: yarim.adimlar ?? [], basliyor: yarim.basliyor ?? null,
    sonuc: yarim.tur ? 'tamamlanmadi' : yarim.sonuc, hedef: yarim.hedef ?? null, pages: null, islevler: null, render: null };
  if (renderSorgu) {
    const c = yarim.hedef?.commit;
    d.render = !c ? 'okunamadi' : yarim.onceki?.commit === c ? 'ayirt-edilemez' : await renderSorgu({ commit: c, baslangic: d.baslangic });
  }
  const kanit = yarim.hedef?.kanit;
  if (kanit && adres) {
    if (ayirtEdilemez(yarim)) d.pages = 'ayirt-edilemez';
    else try { d.pages = (await canliDogrula(adres, kanit, fetchFn)) ? 'hedef' : 'hedef-degil'; }
    catch { d.pages = 'okunamadi'; }
  }
  if (islevListesi && islevler.length) {
    try {
      const ham = String(await islevListesi());
      const liste = JSON.parse(ham.slice(ham.indexOf('[')));
      d.islevler = islevler.map((ad) => {
        const f = liste.find((x) => x.slug === ad || x.name === ad);
        const g = f ? new Date(f.updated_at).getTime() : NaN;
        return { ad, surum: f?.version ?? null, guncelleme: Number.isNaN(g) ? null : new Date(g).toISOString(), islemden_sonra: Number.isNaN(g) ? null : g >= baslangic };
      });
    } catch { d.islevler = 'okunamadi'; }
  }
  return d;
}

/** Yarım işlem karar tablosu (saf, v0.30.0). d: yarimDurum çıktısı. Bileşen başına durum: uygulandi | uygulanmadi | bilinmiyor.
 *  Pages: canlı sayfa hedef kanıtını taşıyor mu (adım hiç başlamadıysa uygulanmadı); işlev: islev-canli başladıysa
 *  functions list'te yarım işlemden sonra güncellenmiş mi. Karar:
 *    tamam   : hepsi uygulandı → kanıt kaydedilir, yinelenmez (aynı hedefse yayın biter);
 *    yeniden : hiçbiri uygulanmadı (kesin) → aynı işlem kimliğiyle yeniden denenir; Pages "ayirt-edilemez" (hedef paket önceki
 *              yayınla aynı) ise tamam sayılmaz: öbür bileşenler hep uygulandı ya da hep uygulanmadıysa yeniden (Pages yinelenebilir);
 *    dur     : kısmi (ör. işlev yeni, Pages eski) ya da sorgulanamıyor → canlı yazma durur, tablo ve toparlanma adımı yazılır.
 *  Döner { karar, tablo: [{ bilesen, durum, canli }] }. */
export function yarimKarar(d) {
  const basladi = (a) => (d.adimlar ?? []).includes(a) || d.basliyor === a;
  const tablo = [];
  const pd = d.pages === 'hedef' ? 'uygulandi' : d.pages === 'hedef-degil' ? 'uygulanmadi' : d.pages === 'ayirt-edilemez' ? 'ayirt-edilemez'
    : !basladi('pages') && d.pages == null ? 'uygulanmadi' : 'bilinmiyor';
  tablo.push({ bilesen: 'pages', durum: pd, canli: d.pages ?? (basladi('pages') ? 'kanıt yok' : 'dokunulmadı') });
  if (basladi('islev-canli')) {
    if (!Array.isArray(d.islevler)) tablo.push({ bilesen: 'islev', durum: 'bilinmiyor', canli: d.islevler ?? 'sorgulanmadı' });
    else for (const f of d.islevler) tablo.push({ bilesen: `islev ${f.ad}`, durum: f.islemden_sonra === true ? 'uygulandi' : f.islemden_sonra === false ? 'uygulanmadi' : 'bilinmiyor',
      canli: `sürüm ${f.surum ?? '?'}, ${f.guncelleme ?? '?'}` });
  }
  // Render (2 Aralık): yayin.json'da varsa her zaman bileşendir (Pages'ten sonra koşar; Pages hedefte, Render değilse kısmi).
  if (d.render) tablo.push({ bilesen: 'render', durum: d.render === 'hedef' ? 'uygulandi' : d.render === 'basladi-degil' ? 'uygulanmadi'
    : d.render === 'ayirt-edilemez' ? 'ayirt-edilemez' : 'bilinmiyor', canli: d.render });
  const hepsi = (x) => tablo.every((t) => t.durum === x || t.durum === 'ayirt-edilemez');
  const ayirt = tablo.some((t) => t.durum === 'ayirt-edilemez');
  return { karar: hepsi('uygulandi') && !ayirt ? 'tamam' : hepsi('uygulanmadi') || hepsi('uygulandi') ? 'yeniden' : 'dur', tablo };
}
