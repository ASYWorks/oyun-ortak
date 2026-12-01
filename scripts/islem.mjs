// Tek etkin işlem ve kaldığı yer (kurucu 1 Aralık, GPT incelemesi madde 4). yayinla, goc-gonder, icerik-yukle, korumali-yukle kullanır.
//   - Kilit: oyun+ortam başına ~/.oyun-ortak/kilit/<oyun>-<ortam>.lock ({pid, zaman}). Ölü pid ya da 2 saatten eski kilit uyarıyla alınır.
//   - Yarım işlem: yayın günlüğündeki işlem satırlarından (islem, adimlar, basliyor) canlı adıma girmiş ama "yayinda" bitmemiş son işlem.
//   - Canlı kanıt: index.html'deki yerel betikler (yoksa düzleştirilmiş HTML özeti); canlı sayfa bu kanıtı taşıyor mu.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const KILIT_DIZIN = join(homedir(), '.oyun-ortak', 'kilit');
export const KILIT_OMRU = 2 * 3600e3;
/** Canlıda iz bırakan yayın adımları. */
export const CANLI_ADIMLAR = ['islev-canli', 'pages'];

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
  try { writeFileSync(yol, icerik, { flag: 'wx' }); } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    let eski = null;
    try { eski = JSON.parse(readFileSync(yol, 'utf8')); } catch { /* bozuk kilit: alınır */ }
    const yas = eski ? simdi() - Date.parse(eski.zaman) : NaN;
    if (eski && canliMi(eski.pid) && yas < omur) throw new Error(`${ad} için başka bir işlem sürüyor (pid ${eski.pid}, ${eski.zaman}); bitince yeniden dene`);
    uyari = `eski kilit alındı: ${ad} (${!eski ? 'bozuk kilit' : !canliMi(eski.pid) ? `pid ${eski.pid} yaşamıyor` : `${Math.round(yas / 6e4)} dk eski`}, ${eski?.zaman ?? '?'})`;
    rmSync(yol, { force: true });
    writeFileSync(yol, icerik, { flag: 'wx' }); // arada başkası aldıysa EEXIST ile durur
  }
  const birak = () => { try { if (JSON.parse(readFileSync(yol, 'utf8')).pid === process.pid) rmSync(yol, { force: true }); } catch { /* yok */ } };
  return { yol, uyari, birak };
}

export const jsonl = (yol) => (existsSync(yol) ? readFileSync(yol, 'utf8').split('\n').filter(Boolean)
  .flatMap((s) => { try { const o = JSON.parse(s); return o && typeof o === 'object' ? [o] : []; } catch { return []; } }) : []);

/** Saf: klasörün yarım kalmış son yayın işlemi (canlı adıma girmiş, "yayinda" bitmemiş) ya da null.
 *  Sonra "yayinda" biten bir işlem varsa önceki yarım işlem çözülmüş sayılır. */
export function yarimIslem(satirlar, klasor) {
  const kl = String(klasor).toLowerCase();
  const islemler = new Map();
  for (const s of satirlar) {
    if (!s?.islem || s.kuru || String(s.klasor ?? '').toLowerCase() !== kl || (s.tur && s.tur !== 'yayin-ilerleme')) continue;
    if (!islemler.has(s.islem)) islemler.set(s.islem, []);
    islemler.get(s.islem).push(s);
  }
  let yarim = null;
  for (const ss of islemler.values()) {
    const son = ss.at(-1);
    if (!son.tur && son.sonuc === 'yayinda') { yarim = null; continue; }
    if (ss.some((s) => CANLI_ADIMLAR.includes(s.basliyor) || (s.adimlar ?? []).some((a) => CANLI_ADIMLAR.includes(a)))) yarim = son;
  }
  return yarim;
}

const duz = (h) => h.replace(/\r\n/g, '\n').trim();
const harici = (u) => /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(u);
/** index.html'den canlı kanıt: yerel betikler (src/href .js, sorgu dizgisi dahil, harici olmayan); yoksa HTML özeti. */
export function canliKanit(indexHtml) {
  const betikler = [...new Set([...String(indexHtml).matchAll(/\b(?:src|href)\s*=\s*["']([^"']+?\.js(?:\?[^"']*)?)["']/gi)]
    .map((m) => m[1]).filter((u) => !harici(u)))];
  if (betikler.length) return { tur: 'betik', betikler };
  return { tur: 'html', html_sha256: indexHtml ? createHash('sha256').update(duz(indexHtml)).digest('hex') : null };
}
/** Canlı HTML kanıtı taşıyor mu. */
export const kanitUyar = (html, kanit) => (kanit.tur === 'betik'
  ? kanit.betikler.every((b) => html.includes(b))
  : !!kanit.html_sha256 && createHash('sha256').update(duz(html)).digest('hex') === kanit.html_sha256);

/** Yarım işlemin canlıdaki gerçek durumu (ağ çağrıları enjekte edilir; testlerde sahte).
 *  pages: 'hedef' (canlı sayfa yarım işlemin paketini gösteriyor) | 'hedef-degil' | 'okunamadi' | null (kanıt yok).
 *  islevler: [{ ad, surum, guncelleme, islemden_sonra }] (`supabase functions list -o json`) | 'okunamadi' | null. */
export async function yarimDurum({ yarim, adres, islevler = [], fetchFn = fetch, islevListesi }) {
  const baslangic = Date.parse(yarim.baslangic ?? yarim.zaman);
  const d = { islem: yarim.islem, baslangic: yarim.baslangic ?? yarim.zaman, adimlar: yarim.adimlar ?? [], basliyor: yarim.basliyor ?? null,
    sonuc: yarim.tur ? 'tamamlanmadi' : yarim.sonuc, hedef: yarim.hedef ?? null, pages: null, islevler: null };
  const kanit = yarim.hedef?.kanit;
  if (kanit && adres) {
    try { const r = await fetchFn(adres + '/', { headers: { 'cache-control': 'no-cache' } }); d.pages = r.ok && kanitUyar(await r.text(), kanit) ? 'hedef' : 'hedef-degil'; }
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
