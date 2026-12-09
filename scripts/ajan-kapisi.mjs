// Yayın ajan kapısı (kurucu 30 Kasım; harness Fable incelemesi). yayinla.mjs çağırır.
// Yalnız harness kurulu oyunda açık: <oyun>/.harness/engelleyici.json varsa. Gereken ajanlar son yayından (yayın günlüğü)
// bu commit'e değişen dosyalardan hangi-ajan --yayin kuralıyla çıkar. Her ajan için .harness/onaylar.jsonl'de (SubagentStop
// kancası) zamanı son yayından sonra olan ve HEAD'i yayınlanan commit'in atası (ya da kendisi) olan son kayıt aranır.
// Engelleyici listedeki ajanın ONAY'ı yoksa ya da son kaydı RED ise yayın durur; öbürleri yalnız uyarı. Engelleyici liste
// (v0.30.4) = harness paket listesi (paketler/oyun/paket.json → engelleyici.json) ∪ oyunun .harness/engelleyici.json'u.
// Korunan oyun listesi (korunan-oyunlar.json, kurucu 1 Aralık): "zorunlu" oyunda harness kurulumu eksik/bozuksa kapı `kesin`
// döner (kurucu onayıyla geçilmez); "gecis-bekliyor" oyunda bugünkü davranış.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, posix, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const HARNESS = resolve(import.meta.dirname, '../../harness');
const OYUNLAR = resolve(import.meta.dirname, '../../..');
const ORTAK_KOK = resolve(import.meta.dirname, '..');
export const LISTE = resolve(import.meta.dirname, '../korunan-oyunlar.json');
const EKLENTI = 'oyun-harness@asyworks-harness';
// Ajan tanımının arandığı yerler (ilk bulunan; eski sablon/agents köprü süresince).
const TANIM_KLASORLERI = ['cekirdek/agents', 'paketler/oyun/agents', 'sablon/agents'];

// Açık izin listeleri (kökten sabitlenmiş yol desenleri; v0.30.0):
//   DEFTER: ONAY'dan sonra değişmesi hiçbir ONAY'ı bozmayan defter dosyaları (iş kaydı, raporlar).
//   BELGE_IZIN: yalnız değiştiyse her_iste/yayin_oncesi ajanlarını yeniden istemeyen belgeler (güvenlik incelemesi): kökteki docs/
//   altındaki .md/.txt ve kökteki *.md; başka hiçbir yol belge değil. Kod uzantıları (.html .js .ts .tsx .css .json ...) hiçbir
//   dizinde belge değildir; derleme dizinleri (DERLEME_DIZINLERI + yayin.json cikti) altındaki hiçbir dosya belge sayılmaz.
const BELGE_IZIN = [/^docs\/[^]*\.(md|txt)$/i, /^[^/]*\.md$/i];
const DERLEME_DIZINLERI = ['public', 'src', 'app', 'assets', 'supabase'];
/** Dosya belge mi (her_iste yükü için). derleme: ek derleme dizinleri (yayin.json cikti'nin ilk parçası).
 *  Yedek kopya (v0.30.5): kapı harness hangi-ajan.mjs'in belgeMi'sini kullanır; bu yalnız eski harness'te (belgeMi dışa
 *  aktarılmamışsa) devreye girer. Eşitlik harness v0107b testinde. */
export const belgeMi = (f, derleme = []) => {
  const y = f.replaceAll('\\', '/').replace(/^\.\//, '');
  const altinda = (d) => y.toLowerCase().startsWith(String(d).replaceAll('\\', '/').replace(/^\.?\/+|\/+$/g, '').toLowerCase() + '/');
  if ([...DERLEME_DIZINLERI, ...derleme].some((d) => d && altinda(d))) return false;
  return BELGE_IZIN.some((re) => re.test(y));
};
const DEFTER = /^(\.harness\/|docs\/(YAPILACAK\.md|qa\/|denetim\/|uzun-is\/)|claude-progress\.md$)/;
const satirlar = (yol) => (existsSync(yol) ? readFileSync(yol, 'utf8').split('\n').filter(Boolean).flatMap((s) => { try { return [JSON.parse(s)]; } catch { return []; } }) : []);
const jsonOku = (yol) => { try { return JSON.parse(readFileSync(yol, 'utf8')); } catch { return undefined; } };

const KARARLAR = new Set(['ONAY', 'RED', 'GEÇERSİZ']);
/** Bozuk/yarım satır karar üretmez: nesne, ajan, head, okunur zaman ve bilinen karar şart. */
export const kayitGecerli = (k) => !!k && typeof k === 'object' && typeof k.ajan === 'string' && typeof k.head === 'string' && !!k.head
  && typeof k.zaman === 'string' && !Number.isNaN(Date.parse(k.zaman)) && KARARLAR.has(k.karar);

/** Saf karar: kayitlar = onaylar.jsonl satırları, ataMi(head) = head yayınlanan commit'in atası mı,
 *  sonraTetikler(kayit) = kayıttan (ONAY anındaki ağaç) yayınlanan commit'e değişiklik bu ajanı yeniden tetikliyor mu.
 *  Yalnız iş kipi ve kararı okunan kayıtlar sayılır (genel/plan denetimi ve karar:null kapıya girmez; incelemeler 30 Kasım).
 *  ONAY eskimesi (1 Aralık): kaydın `oyun`u varsa bu oyun olmalı; `tanim_sha` varsa tanimSha(ajan) ile aynı olmalı
 *  (null: tanım bulunamadı → engelleyicide engel, öbüründe uyarı); onceMi(a, b) = a, b'nin katı atası: ağacı daha yeni bir kayıt varken eski ağaçtaki
 *  (zamanı daha geç de olsa) kayıt seçilmez. `harness`/`oyun`/`tanim_sha` alanlarından biri olmayan eski biçim kayıt:
 *  zorunlu oyunda geçersiz, öbüründe uyarıyla geçerli (v0.30.0).
 *  GEÇERSİZ (v0.30.0; neden ne olursa olsun: yer_yok, rapor_eksik, agac_degisti ya da gerekçesiz) karar değildir: önceki RED'i
 *  ezmez, sonra geldiği ONAY'ı askıya alır, tek başına "kayıt yok" sayılır (yayın ajanın yeni kararını bekler). */
/** Aynı kodda RED → ONAY (v0.30.4, son inceleme 2 Aralık): gerçek RED'den (GEÇERSİZ ve ortam/kota RED'i değil) sonra gelen ONAY,
 *  ağacı RED'inkiyle aynı kodu gösteriyorsa (ayniKod) geçmez; yalnız kod değişince ya da kurucu --tur yanlis-red ile.
 *  ayniKod(a, b): iki ağaç/commit arasında defter dışı fark yok mu (varsayılan eşitlik; kapı git ile verir).
 *  Claude sürümü (v0.30.4): zorunlu oyunda ONAY'ın claude_surum'u dumanSurumleri'nde (harness surum-duman başarılı sürümleri) yoksa
 *  uyarı (engel değil; kurucu: gece işi durmasın). Alan yoksa ya da dumanSurumleri verilmediyse sessiz.
 *  kuralSha (v0.30.5): güncel ortak kural özeti (harness kuralSha); ONAY'ın kural_sha'sı farklıysa uyarı. undefined: denetlenmez. */
export const AYNI_KOD_RED = 'aynı kodda RED sonrası ONAY';
export const KURULUM_EKSIK = 'harness kurulumu eksik (kurulum-eksik)';
export function denetle({ gerekenler, engelleyici, kayitlar, tabanZaman, ataMi, sonraTetikler = () => false,
  oyun, tanimSha = () => undefined, onceMi = () => false, zorunlu = false, ayniKod = (a, b) => a === b, dumanSurumleri, tanimModel = () => null, kuralSha }) {
  const engel = [], uyari = [];
  const ayniOyun = (k) => k.oyun == null || oyun == null || String(k.oyun).toLowerCase() === String(oyun).toLowerCase();
  for (const ajan of gerekenler) {
    const aday = kayitlar.filter((k) => kayitGecerli(k) && k.ajan === ajan && (k.kip ?? 'is') === 'is' && ayniOyun(k)
      && (!tabanZaman || k.zaman > tabanZaman) && ataMi(k.head));
    const zaman = (k) => Date.parse(k.zaman);
    const kararli = aday.filter((k) => k.karar !== 'GEÇERSİZ');
    const ust = kararli.filter((k) => !kararli.some((b) => b.head !== k.head && onceMi(k.head, b.head)));
    const son = ust.sort((a, b) => zaman(a) - zaman(b)).at(-1);
    // Son karardan sonra gelen (eski ağaçta olmayan) GEÇERSİZ: denetim tamamlanmadı.
    const gecersiz = aday.filter((k) => k.karar === 'GEÇERSİZ' && (!son || (zaman(k) > zaman(son) && !onceMi(k.head, son.head))))
      .sort((a, b) => zaman(a) - zaman(b)).at(-1);
    let sorun = son?.karar === 'RED' ? 'son karar RED'
      // yer_yok (harness onay-kaydi, kurucu 1 Aralık): RED yer göstermedi.
      : gecersiz?.neden === 'yer_yok' ? 'son kayıt GEÇERSİZ (RED yer göstermedi); denetimi yerle birlikte yeniden iste'
      : gecersiz ? `kayıt yok (son kayıt GEÇERSİZ${gecersiz.neden ? `: ${gecersiz.neden}` : ', gerekçesiz'}); denetimi yeniden iste`
      : !son ? 'kayıt yok' : null;
    if (!sorun && son.karar === 'ONAY') {
      const anahtar = (k) => k.agac || k.head;
      // RED soydan bağımsız aranır (güvenlik incelemesi 1e015d7): amend/rebase/başka dal RED'i gizlemesin; eşleşme ağaçla.
      const tumu = kayitlar.filter((k) => kayitGecerli(k) && k.ajan === ajan && (k.kip ?? 'is') === 'is' && ayniOyun(k)
        && (!tabanZaman || k.zaman > tabanZaman));
      const red = tumu.find((k) => k.karar === 'RED' && !k.ortam && zaman(k) < zaman(son) && ayniKod(anahtar(k), anahtar(son)));
      if (red) sorun = `${AYNI_KOD_RED} (${String(anahtar(son)).slice(0, 7)}): yeniden çağırarak geçilemez; kodu düzelt ya da kurucu --kurucu-onayi "<neden>" --tur yanlis-red`;
    }
    if (!sorun && zorunlu && son.karar === 'ONAY' && son.claude_surum && Array.isArray(dumanSurumleri) && !dumanSurumleri.includes(son.claude_surum))
      uyari.push(`${ajan}: ONAY Claude Code ${son.claude_surum} ile alındı; duman testinden geçmiş sürüm değil (${dumanSurumleri.join(', ') || 'duman kaydı yok'}); harness cekirdek/bin/surum-duman.mjs koş`);
    // Tanım ↔ kayıt modeli (2 Aralık): zorunlu oyunda ONAY'ı veren model tanımdakinden farklıysa uyarı (tanım özeti ayrıca bağlı).
    if (!sorun && zorunlu && son.karar === 'ONAY' && typeof son.model === 'string' && son.model && !modelUyumlu(son.model, tanimModel(ajan)))
      uyari.push(`${ajan}: ONAY ${son.model} modeliyle alındı; tanımdaki model ${tanimModel(ajan)}`);
    // Ortak kural özeti (kurucu 2 Aralık): ONAY'ın kural_sha'sı kapının hesapladığından farklıysa uyarı; alan ya da hesap yoksa sessiz.
    if (!sorun && son.karar === 'ONAY' && son.kural_sha && kuralSha !== undefined && son.kural_sha !== kuralSha)
      uyari.push(`ortak kurallar ONAY'dan sonra değişti: ${ajan} (${son.kural_sha} → ${kuralSha ?? 'yok'})`);
    if (son && !sorun) {
      const simdiki = son.tanim_sha ? tanimSha(ajan) : undefined;
      // Tanım bulunamazsa: engelleyici ajanda engel, öbürlerinde uyarı (güvenlik incelemesi 1 Aralık).
      if (simdiki === null) sorun = 'tanım dosyası bulunamadı; tanim_sha denetlenemedi';
      else if (simdiki && simdiki !== son.tanim_sha) sorun = `ONAY eskimiş: ajan tanımı değişti (${son.tanim_sha} → ${simdiki}); yeniden çağır`;
      else if (sonraTetikler(son)) sorun = 'ONAY sonrasında bu ajanın alanında değişiklik var (yeniden çağır)';
      else {
        const eksik = ['harness', 'oyun', 'tanim_sha'].filter((a) => !son[a]);
        if (eksik.length && zorunlu) sorun = `ONAY eski biçimde (${eksik.join('/')} yok); zorunlu oyunda geçersiz, harness 1.0 ile yeniden çağır`;
        // Başlangıç bağı (Fable doğrulaması 2 Aralık): zorunlu oyunda SubagentStart ağacı olmayan ONAY (baslangic yok/"yok") eksik sayılır.
        else if (zorunlu && (!son.baslangic || son.baslangic === 'yok')) sorun = 'kayıt yok (ONAY başlangıç ağacına bağlı değil: baslangic yok); zorunlu oyunda denetimi yeniden iste';
        else if (eksik.length) uyari.push(`${ajan}: ONAY eski biçimde (${eksik.join('/')} yok); geçerli sayıldı`);
      }
    }
    if (!sorun) continue;
    (engelleyici.includes(ajan) ? engel : uyari).push(`${ajan}: ${sorun}`);
  }
  return { engel, uyari };
}

/** Güvenilir harness kökleri (güvenlik incelemesi 1 Aralık): ana depo ve harness-surum/<etiket>. Testler geçici kök ekleyebilir. */
export const IZINLI_KOKLER = [HARNESS];
const SURUM_DIZINI = resolve(HARNESS, '../harness-surum');
// Kanonik yol: native realpath 8.3 kısa adı ve bağlantıyı (junction/symlink) çözer.
const gercek = (p) => { try { return realpathSync.native(p).toLowerCase(); } catch { return null; } };
const izinliMi = (p) => {
  const g = gercek(p); if (!g) return false;
  const s = gercek(SURUM_DIZINI);
  return IZINLI_KOKLER.some((k) => gercek(k) === g) || (!!s && g.startsWith(s + sep) && !g.slice(s.length + 1).includes(sep));
};
/** Oyunun kullandığı harness kökü: oyunun .claude/settings.json pazar yolu, yoksa kullanıcının pazar kaydı
 *  (~/.claude/plugins/known_marketplaces.json), yoksa ana depo. İzin listesinde olmayan yol yok sayılır (uyarı):
 *  oyun deposu kapıyı kendi sahte harness'ine yönlendiremez. Döner { kok, kaynak, uyari: [] }; kaynak null = varsayılan (çözülemedi). */
export const PAZAR_KAYDI = join(homedir(), '.claude/plugins/known_marketplaces.json');
export function harnessKokuBul(klasor, kayitYolu = PAZAR_KAYDI) {
  const uyari = [];
  const adaylar = [
    ['oyun ayarı', jsonOku(join(klasor, '.claude/settings.json'))?.extraKnownMarketplaces?.['asyworks-harness']?.source],
    ['pazar kaydı', jsonOku(kayitYolu)?.['asyworks-harness']],
  ];
  for (const [ad, a] of adaylar) {
    const p = a?.path ?? a?.installLocation ?? a?.source?.path;
    if (typeof p !== 'string' || !p) continue;
    if (izinliMi(p)) return { kok: resolve(p), kaynak: ad, uyari };
    uyari.push(`harness yolu izin listesinde değil, yok sayıldı (${ad}: ${p})`);
  }
  return { kok: HARNESS, kaynak: null, uyari };
}

// Kapının harness'ten aldığı modüller (yeni yol önce, eski sablon köprüsü sonra).
const MODULLER = { hangi: ['cekirdek/bin/hangi-ajan.mjs', 'sablon/bin/hangi-ajan.mjs'], onay: ['cekirdek/hooks/onay-kaydi.mjs', 'sablon/hooks/onay-kaydi.mjs'] };
/** Tek kök (v0.30.0): hangi-ajan, agacOzeti ve tanım özeti aynı harness kökünden (harnessKokuBul; pazar kaydı genelde sabit
 *  kopya harness-surum/<etiket>). Ana depo köprüsü yalnız kök çözülemezse ve oyun zorunlu değilse yedek.
 *  Döner { mod } ya da { sorun } (çağıran engel yapar). ad: 'hangi' | 'onay'. */
export async function harnessModulu(hk, ad, zorunlu = false) {
  if (!hk.kaynak && zorunlu) return { sorun: 'harness kökü çözülemedi; zorunlu oyunda ana depo köprüsü kullanılmaz' };
  const y = hk.kaynak ? MODULLER[ad].map((p) => join(hk.kok, p)).find((p) => existsSync(p)) : join(HARNESS, MODULLER[ad][1]);
  if (!y) return { sorun: `harness kökünde ${MODULLER[ad][0]} yok (${hk.kok})` };
  return { mod: await import(pathToFileURL(y).href) };
}

/** Ajan tanım dosyasının sha256'sı, ilk 12 hane (harness cekirdek/paket.mjs tanimSha ile aynı); bulunamazsa null. */
const tanimYolu = (ajan, kok) => TANIM_KLASORLERI.map((k) => join(kok, k, `${ajan}.md`)).find((y) => existsSync(y));
// K-7 (harness 35bf643): CRLF→LF normalleştirmesi; Windows'ta çekilen sabit sürüm kopyası ile ana depo aynı özeti verir.
export function tanimShaBul(ajan, kok = HARNESS) {
  const y = tanimYolu(ajan, kok);
  return y ? createHash('sha256').update(readFileSync(y, 'utf8').replace(/\r\n/g, '\n')).digest('hex').slice(0, 12) : null;
}
/** Ajan tanımının ön bilgisindeki `model:` değeri; tanım ya da alan yoksa null. */
export function tanimModelBul(ajan, kok = HARNESS) {
  const y = tanimYolu(ajan, kok);
  const on = y && /^---\r?\n([^]*?)\r?\n---/.exec(readFileSync(y, 'utf8'))?.[1];
  return (on && /^model:\s*['"]?([^'"\s#]+)/m.exec(on)?.[1]) || null;
}
/** Kayıt modeli tanımdakiyle uyuşuyor mu (saf): `[1m]` gibi ek ve büyük/küçük harf yok sayılır; tanımdaki ad (kısaltma `opus`
 *  ya da tam ad) kayıt adının içinde geçerse uyuşur (tarihli ek kabul). inherit ya da boş tanım denetlenmez. */
export const modelUyumlu = (kayit, tanim) => {
  const n = (x) => String(x).toLowerCase().replace(/\[.*?\]/g, '').trim();
  return !tanim || n(tanim) === 'inherit' || n(kayit).includes(n(tanim));
};

const surumParca = (s) => String(s).split(/[-+]/)[0].split('.').map((x) => Number(x) || 0);
const surumKarsilastir = (a, b) => { const x = surumParca(a), y = surumParca(b); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0); return 0; };
/** Sürüm [en_az, ust_haric) aralığında mı (ust_haric isteğe bağlı). */
export const surumUyar = (s, aralik) => !!aralik?.en_az && surumKarsilastir(s, aralik.en_az) >= 0 && (!aralik.ust_haric || surumKarsilastir(s, aralik.ust_haric) < 0);

/** Zorunlu oyunun kurulum sorunları (boşsa sağlam). Harness kökü oyun ayarından ya da kullanıcı pazar kaydından izinli bir
 *  köke çözülmeli; izin dışı yol ya da çözülemeyen kök sorundur, sürüm ana depoya geri düşmez (güvenlik incelemesi 1 Aralık). */
export function kurulumSorunlari(klasor, aralik, kayitYolu = PAZAR_KAYDI) {
  const s = [];
  if (!Array.isArray(jsonOku(join(klasor, '.harness/engelleyici.json'))?.engelleyici)) s.push('.harness/engelleyici.json yok ya da bozuk');
  const tetik = jsonOku(join(klasor, '.claude/ajan-tetik.json'));
  if (!tetik || typeof tetik !== 'object') s.push('.claude/ajan-tetik.json yok ya da bozuk');
  if (jsonOku(join(klasor, '.claude/settings.json'))?.enabledPlugins?.[EKLENTI] !== true) s.push(`harness eklentisi (${EKLENTI}) .claude/settings.json'da etkin değil`);
  const hk = harnessKokuBul(klasor, kayitYolu);
  s.push(...hk.uyari);
  if (!hk.kaynak) s.push('harness kökü çözülemedi (oyun ayarında ya da pazar kaydında izinli asyworks-harness yolu yok)');
  else {
    const surum = jsonOku(join(hk.kok, '.claude-plugin/plugin.json'))?.version;
    if (!surum) s.push(`harness sürümü okunamadı (${hk.kok})`);
    else if (!surumUyar(surum, aralik)) s.push(`harness ${surum} uyumlu aralıkta değil (${aralik?.en_az ?? '?'} ≤ s${aralik?.ust_haric ? ` < ${aralik.ust_haric}` : ''})`);
  }
  return s.map((x) => `koruma (zorunlu): ${x}`);
}

/** Oyunun korunan listedeki durumu. engel: kurucu onayıyla geçilebilir; kesin: geçilmez (zorunlu oyunda kurulum).
 *  Eşleme (güvenlik incelemeleri 1 Aralık): kimlik (ops.commit, yoksa HEAD'deki yayin.json `oyun`) ve kanonik klasör (native
 *  realpath: 8.3 kısa ad, bağlantı) birlikte tutmalı. Kimlik listede yok, kimliğin girdisi bu klasöre çözülmüyor ya da kimlik ve
 *  klasör farklı girdileri gösteriyorsa engel ve daha sıkı koruma (zorunlu > gecis-bekliyor). Kimlik yoksa klasör eşleşmesi
 *  geçerli; ikisi de yoksa uyarıyla "gecis-bekliyor". Bilinmeyen koruma değeri "zorunlu". ops.pazarKaydi: test için. */
export function korumaDurumu(klasor, liste = LISTE, ops = {}) {
  const bos = { engel: [], kesin: [], uyari: [] };
  let oyunlar;
  try { oyunlar = JSON.parse(readFileSync(liste, 'utf8')).oyunlar; } catch (e) {
    return { ...bos, oyun: basename(klasor), koruma: null, engel: [`korunan oyun listesi okunamadı (${liste}: ${e.code ?? 'geçersiz JSON'}): listeyi onar`] };
  }
  if (!Array.isArray(oyunlar)) return { ...bos, oyun: basename(klasor), koruma: null, engel: [`korunan oyun listesi bozuk (${liste}): "oyunlar" dizisi yok`] };
  // Kimlik yayınlanan commit'teki yayin.json'dan (çalışma ağacı değil; v0.29.2). Okunamazsa kimlik yok.
  const ys = spawnSync('git', ['-C', klasor, 'show', `${ops.commit ?? 'HEAD'}:yayin.json`], { encoding: 'utf8' });
  let kimlik; try { if (ys.status === 0) kimlik = JSON.parse(ys.stdout)?.oyun; } catch { /* bozuk: kimlik yok */ }
  if (typeof kimlik !== 'string' || !kimlik) kimlik = null;
  const kl = gercek(klasor) ?? resolve(klasor).toLowerCase();
  const klasorle = oyunlar.find((o) => typeof o?.klasor === 'string' && (gercek(resolve(OYUNLAR, o.klasor)) ?? resolve(OYUNLAR, o.klasor).toLowerCase()) === kl);
  const kimlikle = kimlik ? oyunlar.find((o) => o?.oyun === kimlik) : null;
  const engel = [];
  if (kimlik && !kimlikle) engel.push(`${kimlik} (yayin.json) korunan oyun listesinde yok: korunan-oyunlar.json'a ekle`);
  else if (kimlikle && !klasorle) engel.push(`yayin.json oyun kimliği klasörle eşleşmiyor: ${kimlik} listede ${kimlikle.klasor}, bu klasör ${klasor}`);
  else if (kimlikle && klasorle !== kimlikle) engel.push(`yayin.json oyun kimliği (${kimlik}) ile klasör (${klasorle.oyun}) farklı oyunları gösteriyor; sıkı koruma uygulandı`);
  const adaylar = [kimlikle, klasorle].filter(Boolean);
  if (!adaylar.length && !kimlik) {
    // Kimliksiz ve listede olmayan klasör (v0.30.0): oyun-ortak dışında engel (kurucu onayıyla geçilebilir).
    const m = `${basename(klasor)} korunan oyun listesinde yok (korunan-oyunlar.json)`;
    if (kl === (gercek(ORTAK_KOK) ?? ORTAK_KOK.toLowerCase())) return { ...bos, oyun: basename(klasor), koruma: 'gecis-bekliyor', uyari: [`${m}: geçiş bekliyor sayıldı, listeye ekle`] };
    return { ...bos, oyun: basename(klasor), koruma: 'gecis-bekliyor', engel: [`${m}: listeye ekle`] };
  }
  if (!adaylar.length) return { ...bos, oyun: kimlik, koruma: null, engel };
  // Daha sıkı koruma kazanır: zorunlu > gecis-bekliyor (bilinmeyen değer zorunlu).
  const g = adaylar.find((o) => o.koruma !== 'gecis-bekliyor') ?? adaylar[0];
  if (g.koruma === 'gecis-bekliyor') return { ...bos, oyun: g.oyun, koruma: g.koruma, engel,
    uyari: ops.acilYol === false ? [] : acilYolUyarisi({ liste, oyun: g.oyun, gunlukYolu: ops.gunluk }) };
  return { ...bos, oyun: g.oyun, koruma: 'zorunlu', engel, kesin: kurulumSorunlari(klasor, g.harness, ops.pazarKaydi) };
}

/** Kilit ve günlük için oyun kimliği: listedeki `oyun`, yoksa klasör adı. */
export const oyunKimligi = (klasor, liste = LISTE) => korumaDurumu(klasor, liste, { acilYol: false }).oyun ?? basename(klasor);

/** Acil yol geri dönüş uyarısı (2 Aralık): korunan listede oyunun koruması son n commit içinde zorunlu→gecis-bekliyor yapıldıysa
 *  (ve bu, o oyunun koruma alanındaki en son değişiklikse) ve o commit'ten sonra oyunun bir yayını/göçü/yüklemesi geçtiyse uyarı.
 *  Liste git'te değilse ya da günlük yoksa sessiz. ponytail: `-U0` farkında satır başına bir oyun biçimine dayanır
 *  (korunan-oyunlar.json böyle); liste biçimi değişirse `git show <c>:liste` ile JSON karşılaştırmasına geçilir. */
export const GUNLUK_YOLU = join(homedir(), '.oyun-ortak', 'yayin-gunlugu.jsonl');
export function acilYolUyarisi({ liste = LISTE, oyun, gunlukYolu = GUNLUK_YOLU, n = 20 }) {
  if (!oyun) return [];
  const lg = spawnSync('git', ['-C', dirname(liste), 'log', `-n${n}`, '--format=%x01%H %cI', '-p', '-U0', '--no-color', '--', basename(liste)], { encoding: 'utf8' });
  if (lg.status !== 0) return [];
  const bu = new RegExp(`"oyun"\\s*:\\s*"${String(oyun).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`);
  const koruma = (l) => /"koruma"\s*:\s*"([^"]+)"/.exec(l)?.[1];
  for (const blok of lg.stdout.split('\x01').slice(1)) { // en yeni commit önce
    const [bas, ...sat] = blok.split('\n');
    const [hash, zaman] = bas.split(' ');
    const a = koruma(sat.find((l) => /^-(?!--)/.test(l) && bu.test(l)) ?? ''), b = koruma(sat.find((l) => /^\+(?!\+\+)/.test(l) && bu.test(l)) ?? '');
    if (!a || !b || a === b) continue;
    if (a !== 'zorunlu' || b !== 'gecis-bekliyor') return [];
    const sonra = satirlar(gunlukYolu).filter((g) => !g.kuru && ['yayinda', 'gonderildi', 'yuklendi'].includes(g.sonuc)
      && String(g.oyun ?? '').toLowerCase() === String(oyun).toLowerCase() && Date.parse(g.zaman) > Date.parse(zaman)).at(-1);
    return sonra ? [`acil yoldan sonra zorunlu'ya dönülmedi: ${oyun} ${hash.slice(0, 7)} (${zaman}) ile zorunlu→gecis-bekliyor yapıldı, sonra ${sonra.zaman} yayın geçti; korunan-oyunlar.json'da zorunlu'ya döndür`] : [];
  }
  return [];
}

/** Önceki pakete dönüş (yayinla --geri, 2 Aralık): hedef commit'in bu oyunda daha önce `yayinda` olmuş, paket özetli son satırı
 *  (saf) ya da null. Olumlu kanıt (güvenlik incelemesi 958f10b, fail-closed): satırda ajanKapisi var, gerekenler dolu dizi,
 *  koruma 'zorunlu', engel ve kesin boş dizi; kurucu onayı, geri dönüş ve belge istisnası yok. Değilse null (normal kapı). */
export function geriKaynak(gunlukSatirlari, { oyun, klasor, commitTam }) {
  const kl = resolve(klasor).toLowerCase();
  const L = gunlukSatirlari.filter((g) => g?.sonuc === 'yayinda' && !g.kuru && !g.tur && g.commitTam === commitTam && typeof g.paket?.sha256 === 'string'
    && (g.oyun && oyun ? String(g.oyun).toLowerCase() === String(oyun).toLowerCase() : String(g.klasor ?? '').toLowerCase() === kl)).at(-1);
  const ak = L?.ajanKapisi, bos = (x) => Array.isArray(x) && x.length === 0;
  return ak && Array.isArray(ak.gerekenler) && ak.gerekenler.length > 0 && ak.koruma === 'zorunlu' && bos(ak.engel) && bos(ak.kesin)
    && !L.kurucuOnayi && !L.kurucuOnayiTur && !L.geri_donus && !L.belge_istisnasi ? L : null;
}
/** Geri dönüşte derlenen paket önceki yayınınkiyle aynı mı (saf): sorun iletisi ya da null. */
export const geriPaketDenetle = (L, paket) => (L?.paket?.sha256 === paket ? null
  : `--geri: derlenen paket (${String(paket).slice(0, 12)}) önceki yayının paketiyle (${String(L?.paket?.sha256).slice(0, 12)}) aynı değil; --geri olmadan normal kapıyla yayınla`);

// Test kapsamı kaybı (71 parça raporu, kurucu 1 Aralık): silinen test dosyası ve yeni eklenen atlama/yalnızlama satırı.
const TEST_DOSYA = /(^|\/)(tests?|e2e|__tests__)\/|\.(test|spec|e2e)\.[cm]?[jt]sx?$/i;
const ATLAMA = /\.(skip|only)\s*\(|\btest\.fixme\b/;
/** Saf: name-status (NUL ayraçlı, --no-renames) ve -U0 diff çıktısından { silinen, atlanan }. */
export function kapsamCoz(nameStatus, yama) {
  const p = nameStatus.split('\0'), silinen = [];
  for (let i = 0; i + 1 < p.length; i += 2) if (p[i] === 'D' && TEST_DOSYA.test(p[i + 1].replace(/\\/g, '/'))) silinen.push(p[i + 1]);
  const atlanan = []; let dosya = '';
  for (const l of yama.split('\n')) {
    if (l.startsWith('+++ ')) dosya = l.slice(4).replace(/^b\//, '');
    else if (l.startsWith('+') && ATLAMA.test(l)) atlanan.push(`${dosya}: ${l.slice(1).trim().slice(0, 120)}`);
  }
  return { silinen, atlanan };
}
export const kapsamKaybi = (git, taban, commit) =>
  kapsamCoz(git('diff', '--name-status', '--no-renames', '-z', taban, commit).stdout, git('diff', '-U0', '--no-renames', '--no-color', taban, commit).stdout);

/** yayinla.mjs için: kapı kapalıysa null; açıksa { gerekenler, engel, kesin, uyari, taban, koruma }.
 *  kesin: korunan listede "zorunlu" oyunun kurulum sorunu; kurucu onayıyla geçilmez, ilk canlı yan etkiden önce durur.
 *  yalniz: gereken ajanlar değişiklikten çıkmaz, bu liste olur ve son yayın tabanı aranmaz (içerik yüklemesi: ['icerik-denetci'];
 *  ONAY yüklenen commit'in atasında olmalı ve sonrasında ajanın alanı değişmemiş olmalı). liste: korunan-oyunlar.json yolu (test). */
/** geri: geriKaynak satırı (yayinla --geri). Verilirse son yayın tabanı aranmaz (o commit'in eski ONAY'ları sayılır) ve yalnız
 *  tanım özeti kayması (tanim_sha farkı ya da tanım bulunamadı) affedilir; RED (aynı kodda sonradan kaydedilen dahil), kayıt yok,
 *  ONAY sonrası değişiklik, kurulum ve liste engelleri olduğu gibi kalır. */
/** islev (kurucu 3 Aralık, 1.0): yayinla --islev. Harness kurulu oyunda koruma politikası ne olursa olsun GUVENLIK gereken ve
 *  engelleyici; ONAY izlenen bütün ağaca bağlı: ONAY ağacından yayınlanan commit'e defter ve belge (belgeMi) dışında herhangi bir
 *  dosya değiştiyse ONAY geçersiz (içe aktarma grafiği gerekmez; güvenlik taraması 3 Aralık). islev.taban: son işlev yayını
 *  (yayinda satırında islevYuklenen.canli dolu), islev.dosyalar: o yayından beri değişen dosya sayısı (bilgi). Harness kurulu
 *  değilse uyarı (kurucu 3 Aralık: kurulum dalgasında kapanır). config.toml ayar engeli (ISLEV_AYAR; yalnız --tur risk-kabul)
 *  her durumda. */
export const GUVENLIK = 'guvenlik-denetcisi';
export const ISLEV_AYAR = 'işlev ayarı (config.toml)';
/** config.toml metninden (saf) işlev ayarı sorunları ve import_map dosyaları. Gerçek ayrıştırıcı (smol-toml); ayrıştırma hatası
 *  sorun. Ağacın TAMAMI dolaşılır, anahtar adları büyük/küçük harfe duyarsız (harf farkıyla yinelenen anahtar sorun): `verify_jwt` tam
 *  `true` olmalı; `entrypoint`/`import_map` (dize) ve `static_files` (dize dizisi) mutlak/URL olmamalı ve config.toml'e (supabase/)
 *  göre supabase/functions altında kalmalı; dize olmayan değer sorun. haritalar: import_map ile adı verilen dosyalar (depo köküne
 *  göre; adı ne olursa olsun import map denetimine girer). */
const YOL_ANAHTARLARI = new Set(['entrypoint', 'import_map', 'static_files']);
export function islevAyari(toml, parse) {
  const sorun = [], haritalar = [];
  let agac;
  try { agac = parse(String(toml ?? '')); } catch (e) { return { sorun: [`config.toml okunamadı (${String(e?.message ?? e).split('\n')[0]})`], haritalar }; }
  const yolDenetle = (a, v) => {
    if (typeof v !== 'string') return sorun.push(`${a} dize değil (${JSON.stringify(v)})`);
    // Mutlak yol (/, \, UNC), sürücü harfi ve URL şeması: CLI depo dışından okur; birleştirmeden önce reddedilir.
    if (/^[\\/]|^[a-z][a-z0-9+.-]*:/i.test(v)) return sorun.push(`${a} mutlak yol ya da URL (${v})`);
    const y = posix.normalize(posix.join('supabase', v.replaceAll('\\', '/')));
    if (!y.startsWith('supabase/functions/')) sorun.push(`${a} supabase/functions dışında (${v})`);
    if (a.toLowerCase() === 'import_map' && !y.startsWith('..')) haritalar.push(y);
  };
  const gez = (d) => {
    if (Array.isArray(d)) return d.forEach(gez);
    if (!d || typeof d !== 'object' || d instanceof Date) return;
    const adlar = Object.keys(d).map((a) => a.toLowerCase());
    for (const a of new Set(adlar.filter((a, i) => adlar.indexOf(a) !== i))) sorun.push(`config.toml: harf farkıyla yinelenen anahtar (${a})`);
    for (const [a, v] of Object.entries(d)) {
      const k = a.toLowerCase();
      if (k === 'verify_jwt') { if (v !== true) sorun.push(`${a} = ${JSON.stringify(v)}`); }
      else if (k === 'static_files' && Array.isArray(v)) v.forEach((x) => yolDenetle(a, x));
      else if (YOL_ANAHTARLARI.has(k)) yolDenetle(a, v);
      else gez(v);
    }
  };
  gez(agac);
  return { sorun, haritalar };
}

/** İşlev kodu ve import map'lerinde depo dışını gösterebilecek belirteçler (saf, kapalı hata; güvenlik incelemesi 3 Aralık). Yalnız
 *  denetim: ONAY kapsamı zaten bütün ağaç. dosyalar: ISLEV_KOD_YOLLARI altındaki izlenen dosyalar; haritalar: config.toml import_map
 *  dosyaları; oku(yol): metin ya da null (okunamaz: sorun). Kod (ts/js…): from / import "…" / import("…") belirteci `file:`, `/` ya
 *  da `\` ile başlayan, sürücü harfli ya da depo dışına çıkan → sorun; dize sabiti olmayan dinamik import( → sorun; depo içi göreli
 *  hedefler kuyrukla geçişli okunur (kod ise aynı denetim, okunamazsa sorun). deno.json(c), import_map*.json ve importMap ile adı
 *  verilen dosya: JSON(C) olmalı; imports, scopes ve importMap değerlerinde aynı biçimler sorun (URL, npm:, jsr: serbest).
 *  ponytail: düzenli ifade, yanlış pozitif kabul. */
export const ISLEV_KOD_YOLLARI = ['supabase/functions', 'deno.json', 'deno.jsonc', 'import_map.json', 'supabase/deno.json', 'supabase/deno.jsonc', 'supabase/import_map.json'];
const KOD = /\.(ts|tsx|js|jsx|mjs|mts|cjs|cts)$/i;
const ESLEME = /(^|\/)(deno\.jsonc?|import_map[^/]*\.json)$/i;
const VERI_UZANTI = /\.(md|txt|jsonl|log|csv|png|jpe?g|webp|gif)$/i;
/** JSONC → JSON (Deno deno.json yorum ve sondaki virgülü kabul eder): dize dışındaki // ve /* *\/ yorumları ve } ] öncesi virgül. */
const jsoncTemizle = (t) => {
  let o = '', dize = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (dize) { o += c; if (c === '\\') o += t[++i] ?? ''; else if (c === '"') dize = false; continue; }
    if (c === '"') { dize = true; o += c; }
    else if (c === '/' && t[i + 1] === '/') { while (i < t.length && t[i] !== '\n') i++; o += '\n'; }
    else if (c === '/' && t[i + 1] === '*') { i = t.indexOf('*/', i + 2); if (i < 0) return '\u0000'; i++; }
    else if (c === ',' && /^\s*[}\]]/.test(t.slice(i + 1))) continue;
    else o += c;
  }
  return o;
};
/** Uzak içe aktarımlardan sürümü sabit olmayanlar: npm:/jsr: belirtecinde `@<sürüm>` yok, https: adresinde `@<rakam>` yok. */
const ICE_AKTARIM = /(?:\bfrom\s*|\bimport\s*\(?\s*)(["'])([^"'\n]*)\1/g;
/** Uzak belirteç (npm:/jsr:/https:) ve sürümü sabit değilse true (KAPI-I: kod ve import map aynı kuraldan). */
const surumsuzMu = (v) => /^(npm|jsr):/.test(v) ? !/@v?\d/.test(v.replace(/^(npm|jsr):/, '').replace(/^@/, '')) : /^https:\/\//.test(v) && !/@v?\d/.test(v);
export function surumsuzIceAktarim(metin) {
  return [...metin.matchAll(ICE_AKTARIM)].map((m) => m[2]).filter(surumsuzMu);
}

/** uyarilar verilirse sürümü sabit olmayan uzak içe aktarımlar (kod ve import map) oraya eklenir (engel değil). */
export function islevKodSorunlari(dosyalar, oku, haritalar = [], uyarilar = []) {
  const surumUyar = (f, v) => { if (surumsuzMu(v)) uyarilar.push(`işlev ${f}: sürümü sabit olmayan içe aktarım (${v})`); };
  const sorun = [];
  const coz = (f, v) => posix.normalize(posix.join(posix.dirname(f), v.replaceAll('\\', '/')));
  const disarida = (f, v) => /^file:|^[\\/]|^[a-z]:/i.test(v) || (/^\.\.?[\\/]/.test(v) && coz(f, v).startsWith('..'));
  const kuyruk = [], gorulen = new Set();
  const ekle = (f, tur) => { if (!gorulen.has(f)) { gorulen.add(f); kuyruk.push([f, tur]); } };
  for (const f of dosyalar) if (ESLEME.test(f)) ekle(f, 'harita'); else if (KOD.test(f)) ekle(f, 'kod');
  for (const f of haritalar) ekle(f, 'harita');
  while (kuyruk.length) {
    const [f, tur] = kuyruk.shift();
    const metin = oku(f);
    if (metin == null) { sorun.push(`${f}: okunamadı`); continue; }
    if (tur === 'kod') {
      for (const m of metin.matchAll(ICE_AKTARIM)) {
        surumUyar(f, m[2]);
        if (disarida(f, m[2])) sorun.push(`${f}: depo dışını gösteren içe aktarım (${m[2]})`);
        else if (/^\.\.?[\\/]/.test(m[2])) { const y = coz(f, m[2]); ekle(y, KOD.test(y) ? 'kod' : 'veri'); }
      }
      if (/\bimport\s*\(\s*(?!["'][^"'\n]*["']\s*[,)])/.test(metin)) sorun.push(`${f}: dinamik içe aktarma, elle incele`);
      continue;
    }
    if (tur === 'veri') continue; // okunabilmesi yeter (ör. içe aktarılan .json)
    let j;
    try { j = JSON.parse(jsoncTemizle(metin)); } catch { sorun.push(`${f}: JSON okunamadı, elle incele`); continue; }
    const eslemeler = [...Object.values(j?.imports ?? {}), ...Object.values(j?.scopes ?? {}).flatMap((x) => Object.values(x ?? {}))];
    for (const v of eslemeler) if (typeof v === 'string') surumUyar(f, v);
    for (const v of [j?.importMap, ...eslemeler]) if (v !== undefined && (typeof v !== 'string' || disarida(f, v))) sorun.push(`${f}: import map depo dışını gösteriyor (${JSON.stringify(v)})`);
    // Göreli takma ad hedefi geçişli taramaya girmez (dizin öneki çözülemez): kapalı hata (güvenlik incelemesi 6df1d14).
    for (const v of eslemeler) if (typeof v === 'string' && /^\.\.?[\\/]/.test(v) && !disarida(f, v)) sorun.push(`${f}: import map göreli değer, elle incele (${v})`);
    // importMap ile adı verilen dosya (adı ne olursa olsun) import map olarak denetlenir; URL ise uzak harita, yerel dosya değil.
    if (typeof j?.importMap === 'string' && !disarida(f, j.importMap) && !/^[a-z][a-z0-9+.-]*:/i.test(j.importMap)) ekle(coz(f, j.importMap), 'harita');
  }
  return sorun;
}

/** islev'de: config.toml ve işlev kodu (yayınlanan commit'ten) okunur, sorunlar engele eklenir (yalnız --tur risk-kabul).
 *  smol-toml yalnız burada yüklenir: eski node_modules'lü kopyada --islev'siz yayın, göç ve içerik betikleri etkilenmez. */
export async function kapi(klasor, commitTam, gunlukYolu, ops = {}) {
  if (!ops.islev) return kapiIc(klasor, commitTam, gunlukYolu, ops);
  const git = (...a) => spawnSync('git', ['-C', klasor, ...a], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const toml = git('show', `${commitTam}:supabase/config.toml`);
  let parse = null;
  try { ({ parse } = await import('smol-toml')); } catch { /* aşağıda engel */ }
  const ia = parse ? islevAyari(toml.status === 0 ? toml.stdout : '', parse) : { sorun: ['smol-toml yok: oyun-ortak kopyasında npm ci'], haritalar: [] };
  const ls = git('ls-tree', '-r', '--name-only', '-z', commitTam, '--', ...ISLEV_KOD_YOLLARI);
  const surumUyari = []; // 0.30.6 denetimi: sürümü sabit olmayan uzak içe aktarım uyarı (engel değil); KAPI-I: tek okuma, import map dahil
  ia.sorun.push(...(ls.status !== 0 ? ['işlev dosyaları listelenemedi']
    : islevKodSorunlari(ls.stdout.split('\0').filter(Boolean), (f) => { const r = git('show', `${commitTam}:${f}`); return r.status === 0 ? r.stdout : null; }, ia.haritalar, surumUyari)));
  const s = await kapiIc(klasor, commitTam, gunlukYolu, ops);
  const ayarEngel = ia.sorun.map((x) => `${ISLEV_AYAR}: ${x}; düzelt ya da --kurucu-onayi "<neden>" --tur risk-kabul`);
  return { ...s, engel: [...s.engel, ...ayarEngel], uyari: [...(s.uyari ?? []), ...surumUyari], islev: { taban: null, dosyalar: null, ...s.islev, ayar: ia.sorun } };
}

async function kapiIc(klasor, commitTam, gunlukYolu, { yalniz, liste, paketKok: paketKokOps, dumanDosya, geri, islev = false } = {}) {
  const kd = korumaDurumu(klasor, liste, { commit: commitTam });
  const bosKayip = { silinen: [], atlanan: [] };
  if (kd.kesin.length || kd.engel.length) return { gerekenler: [], taban: null, kapsamKaybi: bosKayip, koruma: kd.koruma, engel: kd.engel, kesin: kd.kesin, uyari: kd.uyari };
  const engYolu = join(klasor, '.harness/engelleyici.json');
  // Kurulu işareti engelleyici.json'dan bağımsız: harness_checklist.json ya da .claude/ajan-tetik.json (kur.mjs bırakır).
  // Kuruluyken engelleyici.json yoksa ya da bozuksa kapı kapanmaz, yayını durdurur (güvenlik incelemesi 30 Kasım).
  // `.harness/` klasörü de kurulu sayılır (güvenlik incelemesi 2 Aralık: işaret dosyaları silinince kapı kapanmasın).
  const kurulu = existsSync(join(klasor, '.harness')) || existsSync(engYolu) || existsSync(join(klasor, 'harness_checklist.json')) || existsSync(join(klasor, '.claude/ajan-tetik.json'));
  if (!kurulu && !islev) return null;
  // Kurucu 3 Aralık: harness'siz oyunda işlev yayını uyarıyla geçer (ONAY kaydı tutulamaz); config.toml ayar engeli kapi()'de kalır.
  if (!kurulu) return { gerekenler: [], taban: null, kapsamKaybi: bosKayip, koruma: kd.koruma, kesin: [], engel: [],
    uyari: [...kd.uyari, `${GUVENLIK}: harness kurulu değil, işlev yayını denetimsiz (kurulum dalgasında kapanır)`] };
  const zorunlu = kd.koruma === 'zorunlu';
  const hk = harnessKokuBul(klasor);
  // Etkin engelleyici (v0.30.4, son inceleme 2 Aralık): paket listesi ∪ proje listesi; oyun deposu listeyi daraltamaz.
  // Proje listesi yok/bozuk → paket listesi. Paket listesi okunamazsa zorunlu oyunda kesin, geçişte uyarı (proje listesiyle).
  let proje, projeKosullu = null;
  try { const pj = JSON.parse(readFileSync(engYolu, 'utf8')); proje = pj.engelleyici; projeKosullu = pj.kosullu ?? null; } catch { proje = null; }
  if (!Array.isArray(proje) || !proje.every((x) => typeof x === 'string')) proje = null;
  const paketKok = paketKokOps ?? hk.kok;
  const paket = paketEngelleyici(paketKok);
  const pyol = join(paketKok, 'paketler/oyun/paket.json');
  const kapali = (o) => ({ gerekenler: [], taban: null, kapsamKaybi: bosKayip, koruma: kd.koruma, kesin: [], engel: [], uyari: [...kd.uyari, ...hk.uyari], ...o });
  if (!paket && zorunlu) return kapali({ kesin: [`koruma (zorunlu): harness paket engelleyici listesi okunamadı (${pyol}); kapı daraltılamaz, harness kurulumunu onar`] });
  if (!paket && !proje) return kapali({ engel: [`.harness/engelleyici.json yok ya da bozuk ve harness paket listesi okunamadı (${pyol}): kurulumu onar`] });
  const engelleyici = [...new Set([...(paket ?? []), ...(proje ?? []), ...(islev ? [GUVENLIK] : [])])];
  const engelleyiciKaynak = { paket, proje, etkin: engelleyici };
  // Kurulu oyunda proje listesi yok/bozuk (güvenlik incelemesi 2 Aralık): geçişte kurulum-eksik engeli (kurucu onayıyla geçilir);
  // zorunluda kurulumSorunlari zaten kesin verir, buraya gelinmez.
  const kaynakUyari = !paket ? [`harness paket engelleyici listesi okunamadı (${pyol}); yalnız proje listesi (geçiş)`] : [];
  // PAKET-1 (kod 0.31.0): nesne olmayan `kosullu` sessizce yok sayılmasın.
  if (projeKosullu !== null && (typeof projeKosullu !== 'object' || Array.isArray(projeKosullu))) kaynakUyari.push('.harness/engelleyici.json: kosullu nesne değil, yok sayıldı ({ "<ajan>": ["<desen>"] } olmalı)');
  const kurulumEngel = !proje ? [`${KURULUM_EKSIK}: .harness/engelleyici.json yok ya da bozuk (paket listesi kullanıldı); kurulumu onar ya da --kurucu-onayi "<neden>" --tur kurulum-eksik`] : [];
  const git = (...a) => spawnSync('git', ['-C', klasor, ...a], { encoding: 'utf8' });
  const kl = resolve(klasor).toLowerCase();
  // Önceki yayın oyun kimliğiyle eşlenir (satırda oyun yoksa klasörle; v0.30.0). Bulunamazsa ya da commit'i depoda yoksa
  // taban yok: bütün izlenen dosyalar değerlendirilir (eski "~20 commit" yedeği kapsam kaçırıyordu).
  const kimlik = String(kd.oyun ?? basename(klasor)).toLowerCase();
  const yayinlar = satirlar(gunlukYolu).filter((g) => g.sonuc === 'yayinda' && !g.kuru && !g.tur
    && (g.oyun ? String(g.oyun).toLowerCase() === kimlik : String(g.klasor ?? '').toLowerCase() === kl));
  const tabanBul = (g) => { const c = g && (g.commitTam ?? g.commit); return c && git('cat-file', '-e', `${c}^{commit}`).status === 0 ? c : null; };
  const onceki = yayinlar.at(-1);
  const taban = tabanBul(onceki);
  // --no-renames (ST-23): yeniden adlandırmada eski yol da değerlendirilsin (sonraTetikler ile aynı).
  // -z (0.31.0 güvenlik incelemesi): Türkçe karakterli yol tırnaklı/kaçışlı gelmesin; desenler ham yolla eşleşsin.
  const degisen = (bas) => (bas ? git('diff', '--name-only', '--no-renames', '-z', bas, commitTam) : git('ls-tree', '-r', '--name-only', '-z', commitTam))
    .stdout.split('\0').filter(Boolean);
  const dosyalar = degisen(taban);
  // TERFI-G: koşullu engelleyiciler (ör. güvenlik yalnız hesap/ödeme/göç/gizli dosyası değişince).
  const kosulluAjan = yalniz ? [] : kosulluEngelleyici([paketKosullu(paketKok), projeKosullu], dosyalar);
  for (const a of kosulluAjan) if (!engelleyici.includes(a)) engelleyici.push(a);
  // İşlev yayını (bilgi): son işlev yayını ve o yayından (yoksa baştan) beri değişen dosya sayısı.
  const islevTaban = islev ? tabanBul(yayinlar.filter((g) => g.islevYuklenen?.canli?.length).at(-1)) : null;
  const islevDosyalar = islev ? degisen(islevTaban) : [];
  const hm = await harnessModulu(hk, 'hangi', zorunlu);
  if (hm.sorun) return { gerekenler: [], taban, kapsamKaybi: bosKayip, koruma: kd.koruma, kesin: [], engel: [...kurulumEngel, `harness: ${hm.sorun}`], uyari: [...kd.uyari, ...hk.uyari] };
  const { ajanlar, ayarOku, farkOkuyucu } = hm.mod;
  // Belge tanımı tek kaynak (v0.30.5): harness belgeMi; eski harness'te yoksa yerel kopya (geri uyum).
  const belge = typeof hm.mod.belgeMi === 'function' ? hm.mod.belgeMi : belgeMi;
  // İçerik kuralları (harness v0.10.5 `fark`: ör. package.json'da yalnız oyun-ortak sürüm satırı puan-hakemi'ni çağırır) için
  // değişen satırlar; eski harness'te farkOkuyucu yoksa ya da taban yoksa fark bilinmez, kural her durumda tetiklenir.
  const fark = (bas) => (farkOkuyucu && bas ? farkOkuyucu(bas, commitTam, klasor) : undefined);
  const kayitlar = satirlar(join(klasor, '.harness/onaylar.jsonl'));
  const ataMi = (h) => git('merge-base', '--is-ancestor', h, commitTam).status === 0;
  const ayar = ayarOku(klasor);
  let derleme = [];
  try { const y = JSON.parse(git('show', `${commitTam}:yayin.json`).stdout); derleme = [y.cikti].filter((x) => typeof x === 'string').map((x) => x.split(/[\\/]/).find((p) => p && p !== '.')); } catch { /* yayin.json yok */ }
  // derleme (v0.30.5): harness ≥0.10.7 ajanlar'ı yalnız belge değişiminde her_iste'yi düşürür; yayin.json cikti dizini belge sayılmasın.
  const gerekenler = [...(yalniz ?? ajanlar(dosyalar, ayar, true, fark(taban), derleme))];
  if (islev && !gerekenler.includes(GUVENLIK)) gerekenler.push(GUVENLIK);
  for (const a of kosulluAjan) if (!gerekenler.includes(a)) gerekenler.push(a);
  const sonraTetikler = (k) => {
    // İşlev yayınında güvenlik ONAY'ı izlenen bütün ağaca bağlı: ONAY ağacından bu commit'e herhangi bir dosya değiştiyse (ya da fark
    // okunamazsa) geçersiz. İstisna yalnız kod olmayan uzantılı (VERI_UZANTI) defter ve belge dosyası: .harness/x.ts gibi içe
    // aktarılabilir dosya istisna değil (güvenlik taraması 3 Aralık).
    if (islev && k.ajan === GUVENLIK) {
      const f = git('diff', '--name-only', '--no-renames', '-z', k.agac || k.head, commitTam);
      const istisna = (x) => VERI_UZANTI.test(x) && (DEFTER.test(x.replaceAll('\\', '/')) || belge(x, derleme));
      if (f.status !== 0 || f.stdout.split('\0').some((x) => x && !istisna(x))) return true;
    }
    // Silmeler de sayılır; yalnız ONAY anında HEAD'de izlenmeyen (commit'lenmemiş çöp) dosyanın silinmesi yok sayılır
    // (güvenlik incelemesi 30 Kasım: gerçek silme kapıdan kaçmasın).
    // Yeniden adlandırma algılaması kapalı (eski yol da değerlendirilsin), NUL ayraçlı çıktı.
    const d = git('diff', '--name-status', '--no-renames', '-z', k.agac || k.head, commitTam);
    if (d.status !== 0) return true; // ağaç nesnesi yoksa güvenli taraf: yeniden çağrılsın
    const parca = d.stdout.split('\0'); const sonra = [];
    for (let i = 0; i + 1 < parca.length; i += 2) {
      const dur = parca[i], f = parca[i + 1];
      if (!f || DEFTER.test(f.replace(/\\/g, '/'))) continue;
      if (dur === 'D' && k.head && git('cat-file', '-e', `${k.head}:${f}`).status !== 0) continue; // izlenmeyen çöp
      sonra.push(f);
    }
    // Yalnız belge (*.md, docs/) değiştiyse her_iste/yayin_oncesi (oyun-qa, kod-gozden-gecirici) yeniden istenmez; kurallı ajanlar istenir (v0.30.0).
    // Belge derlemeye gömülebilir (`?raw`): istisnayla atlanan ajan işaretlenir, yayinla paket özetiyle doğrular (v0.30.1).
    const tetikAyar = sonra.every((f) => belge(f, derleme)) ? { ...ayar, her_iste: [], yayin_oncesi: [] } : ayar;
    const fk = fark(k.agac || k.head);
    const sonuc = sonra.length > 0 && ajanlar(sonra, tetikAyar, true, fk, derleme).includes(k.ajan);
    // Harness ≥0.10.7 ajanlar'ı yalnız belge değişiminde her_iste'yi kendisi düşürür (ayar.belge): istisna tespiti belge süzgeci
    // kapalı ayarla yapılır, yoksa istisna işaretlenmez ve paket doğrulaması (v0.30.1) atlanırdı.
    if (!sonuc && sonra.length && tetikAyar !== ayar && ajanlar(sonra, { ...ayar, belge: undefined }, true, fk).includes(k.ajan)) istisna.add(k.ajan);
    return sonuc;
  };
  const istisna = new Set();
  // Paket bağı (hub kararı 2 Aralık): son yayından bu yana değişen dosyaların hepsi belgeyse, harness hangi ajanı düşürürse
  // düşürsün her_iste/yayin_oncesi ajanları belge istisnası sayılır; yayinla paket özetini son yayınınkiyle her zaman karşılaştırır.
  // Kod gözden geçirme 2 Aralık: güncel ağaçta istisnasız geçerli ONAY'ı olan ajan işaretlenmez (aşağıda denetlenir).
  const belgeAdaylari = !yalniz && taban && dosyalar.length && dosyalar.every((f) => belge(f, derleme)) ? [...(ayar.her_iste ?? []), ...(ayar.yayin_oncesi ?? [])] : [];
  const kayip = taban ? kapsamKaybi(git, taban, commitTam) : bosKayip;
  const dArg = { kayitlar, tabanZaman: yalniz || geri ? undefined : onceki?.zaman, ataMi, sonraTetikler,
    oyun: basename(resolve(klasor)), tanimSha: (a) => (geri ? undefined : tanimShaBul(a, hk.kok)), onceMi: onceMiGit(git), zorunlu,
    ayniKod: ayniKodGit(git), dumanSurumleri: dumanSurumleri(dumanDosya), tanimModel: (a) => tanimModelBul(a, hk.kok),
    kuralSha: typeof hm.mod.kuralSha === 'function' ? hm.mod.kuralSha() : undefined };
  const d = denetle({ ...dArg, gerekenler, engelleyici });
  // İstisna yalnız ONAY'ı gerçekten atlanan ajana: ONAY'ı yoksa/geçersizse ya da geçerliliği belge istisnasına dayanıyorsa
  // (sonraTetikler işaretler) işaretlenir; istisnasız geçerli ONAY'ı varsa paket karşılaştırması gerekmez.
  for (const a of belgeAdaylari) if (!istisna.has(a) && denetle({ ...dArg, gerekenler: [a], engelleyici: [a] }).engel.length) istisna.add(a);
  return { gerekenler, taban, kapsamKaybi: kayip, koruma: kd.koruma, kesin: [], engel: [...kurulumEngel, ...d.engel], uyari: [...kd.uyari, ...hk.uyari, ...kaynakUyari, ...d.uyari], engelleyiciKaynak,
    belge_istisnasi: istisna.size > 0, belge_istisnasi_ajanlar: [...istisna].map((ajan) => ({ ajan, engelleyici: engelleyici.includes(ajan) })),
    onceki_paket: onceki?.paket?.sha256 ?? null, ...(islev ? { islev: { taban: islevTaban, dosyalar: islevDosyalar.length } } : {}) };
}

/** Belge istisnasının derleme çıktısıyla doğrulanması (saf, v0.30.1): istisna kullanıldıysa yeni paket özeti aynı oyunun son
 *  yayınlanan paket özetiyle aynı olmalı; farklıysa ya da önceki özet yoksa istisna geçersiz (engelleyici ajanda engel, öbüründe uyarı). */
export function belgeIstisnasiDenetle(k, paket) {
  const sonuc = { engel: [], uyari: [] };
  if (!k?.belge_istisnasi) return sonuc;
  const neden = !k.onceki_paket ? 'önceki paket özeti yok' : k.onceki_paket !== paket ? 'derleme çıktısı değişti' : null;
  if (neden) for (const a of k.belge_istisnasi_ajanlar) (a.engelleyici ? sonuc.engel : sonuc.uyari).push(`${a.ajan}: belge istisnası geçersiz: ${neden}; ${a.ajan} ONAY'ı gerekir`);
  return sonuc;
}

/** a, b'nin katı atası mı (git; önbellekli). */
export const onceMiGit = (git) => {
  const o = new Map();
  return (a, b) => {
    if (a === b) return false;
    if (!o.has(a + b)) o.set(a + b, git('merge-base', '--is-ancestor', a, b).status === 0);
    return o.get(a + b);
  };
};

/** İki ağaç/commit aynı kodu mu gösteriyor (git; defter dosyaları sayılmaz). Fark okunamazsa aynı (güvenli taraf: engel). */
export const ayniKodGit = (git) => (a, b) => {
  if (a === b) return true;
  const d = git('diff', '--name-only', '--no-renames', '-z', a, b);
  return d.status !== 0 || d.stdout.split('\0').filter(Boolean).every((f) => DEFTER.test(f.replaceAll('\\', '/')));
};

/** Kurucu onayı bu engeli geçer mi (saf): aynı kodda RED → ONAY engeli yalnız --tur yanlis-red ile; işlev ayarı engeli
 *  (verify_jwt=false, kapsam dışı entrypoint/import_map) yalnız --tur risk-kabul ile. İkisi birlikteyse geçilmez. Sorun iletisi ya da null. */
export const kurucuTurSorunu = (engel, tur) => (engel.some((e) => e.includes(AYNI_KOD_RED)) && tur !== 'yanlis-red'
  ? `${AYNI_KOD_RED} engeli yalnız --tur yanlis-red ile geçilir (verilen: ${tur})`
  : engel.some((e) => e.startsWith(ISLEV_AYAR)) && tur !== 'risk-kabul'
    ? `${ISLEV_AYAR} engeli yalnız --tur risk-kabul ile geçilir (verilen: ${tur})` : null);
/** --geri'de engel kalırsa (saf; kurucu 2 Aralık): yalnız --kurucu-onayi … --tur risk-kabul geçer, kurucuTurSorunu da geçerli
 *  (aynı kodda RED → yanlis-red istediği için --geri'de geçilemez). Sorun iletisi ya da null; engel yoksa null. */
export const geriTurSorunu = (engel, tur) => (!engel.length ? null
  : tur !== 'risk-kabul' ? `--geri: kapı engeli kaldı (${engel.join('; ')}); yalnız --kurucu-onayi "<neden>" --tur risk-kabul ile geçilir (verilen: ${tur ?? 'yok'})`
    : kurucuTurSorunu(engel, tur));

/** Harness surum-duman'ın başarılı Claude Code sürümleri (duman.json: surum, kayit_surum, varsa gecmis/surumler). Dosya yoksa []. */
export const dumanYolu = () => process.env.HARNESS_DUMAN_DOSYA || join(process.env.LOCALAPPDATA || homedir(), 'oyun-harness', 'duman.json');
export function dumanSurumleri(dosya = dumanYolu()) {
  const j = jsonOku(dosya);
  if (!j || typeof j !== 'object') return [];
  const ek = [j.gecmis, j.surumler].flatMap((x) => (Array.isArray(x) ? x : [])).map((x) => (typeof x === 'string' ? x : x?.surum));
  return [...new Set([j.surum, j.kayit_surum, ...ek].filter((x) => typeof x === 'string' && x))];
}

/** Harness paketinin engelleyici listesi (v0.30.4): <kök>/paketler/oyun/paket.json `engelleyici` alanındaki dosya. Okunamazsa null. */
export function paketEngelleyici(kok) {
  const ad = jsonOku(join(kok, 'paketler/oyun/paket.json'))?.engelleyici;
  if (typeof ad !== 'string' || !ad || /[\\/]|\.\./.test(ad)) return null;
  const l = jsonOku(join(kok, 'paketler/oyun', ad))?.engelleyici;
  return Array.isArray(l) && l.every((x) => typeof x === 'string') ? l : null;
}

/** Koşullu engelleyici (TERFI-G, kurucu 5 Aralık): engelleyici.json `kosullu: { <ajan>: [<JS regex, / ayraçlı, depo köküne göre>] }`.
 *  Değişen dosyalardan biri ajanın desenlerinden birine uyarsa o ajan bu yayında engelleyici sayılır. Paket ve proje listeleri
 *  birleşir (proje daraltamaz). Bozuk desen fail-closed: eşleşmiş sayılır. */
export function kosulluEngelleyici(kaynaklar, dosyalar) {
  const desen = new Map(); // düz nesne değil: '__proto__' gibi anahtarlar kapıyı bozmasın
  for (const k of kaynaklar) {
    if (!k || typeof k !== 'object' || Array.isArray(k)) continue;
    for (const [ajan, l] of Object.entries(k)) {
      if (!/^[a-z][a-z0-9-]{1,40}$/.test(ajan)) continue;
      // Bozuk liste ya da dize olmayan desen fail-closed: ajan her dosyada engelleyici ('' her yola uyar).
      const iyi = Array.isArray(l) && l.every((x) => typeof x === 'string');
      desen.set(ajan, [...(desen.get(ajan) ?? []), ...(iyi ? l : [''])]);
    }
  }
  // 200 karakterden uzun desen derlenmez, fail-closed (GUV-W: aşırı geri izlemeli desen kapıyı kilitlemesin).
  const uyar = (r, d) => { if (r.length > 200) return true; try { return new RegExp(r).test(d.replaceAll('\\', '/')); } catch { return true; } };
  return [...desen.keys()].filter((ajan) => dosyalar.some((d) => desen.get(ajan).some((r) => uyar(r, d))));
}

/** Paketin engelleyici dosyasındaki `kosullu` alanı (paketEngelleyici ile aynı dosya). */
export function paketKosullu(kok) {
  const ad = jsonOku(join(kok, 'paketler/oyun/paket.json'))?.engelleyici;
  if (typeof ad !== 'string' || !ad || /[\\/]|\.\./.test(ad)) return null;
  return jsonOku(join(kok, 'paketler/oyun', ad))?.kosullu ?? null;
}

/** oyun-ortak Supabase projeleri (goc-gonder, islev-gonder). */
export const REF = Object.freeze({ test: 'vbygbyurswjjmiqrhvmo', canli: 'qzxchutjzhyzzaoxzroh' });
/** Gizli değer taşıyabilecek yol (herhangi bir parçası, büyük/küçük harf duyarsız): .env*, *.env, .dev.vars, *.pem, *.key,
 *  *.p12, *.pfx, *.jks, secrets.*, credentials*.json, service-account*.json, .npmrc, id_rsa*. Bugün islev-gonder kullanır
 *  (işlev taraması ve içe aktarım; güvenlik + harness iç denetim 9 Ara, OO-10 K-2). */
export const GIZLI_YOL = /(^|\/)(\.env[^/]*|[^/]*\.env|\.dev\.vars|[^/]*\.(pem|key|p12|pfx|jks)|secrets\.[^/]*|[^/]*credentials[^/]*\.json|service-account[^/]*\.json|\.npmrc|id_rsa[^/]*)(\/|$)/i;
/** Hedef adından proje kimliği; yalnız test|canli (prototip anahtarı değil). */
export const refOf = (hedef) => (Object.hasOwn(REF, hedef) ? REF[hedef] : undefined);

/** oyun-ortak'ın kendi kapısı (goc-gonder ve islev-gonder ortak akışı; kod-gozden-gecirici 9 Ara bulgu 3). Fail-closed:
 *  korunan liste → .harness/engelleyici.json varlığı (kurulum işareti; içerik okunmaz, gereken her ajan engelleyicidir) →
 *  onaylar.jsonl → harness onay modülü → denetle. tetik({ simdi, git }) → (kayit) => ONAY sonrası ilgili değişiklik var mı.
 *  ad: iletilerde "göç" / "işlev". Döner { gerekenler, engel, kesin, uyari, kurulumEksik? }. */
// Canlıya yalnız commit edilmiş içerik gider (göç ve işlev ortak kuralı; OO-2, güvenlik 9 Ara): yollarda değişmiş ya da izlenmeyen
// dosya varsa kirli. git hata verirse (depo değil, kilit, güvenli dizin) kirli sayılır: kapı açık kalmaz.
export const kirliYollar = (kok, yollar) => {
  const r = spawnSync('git', ['-C', kok, 'status', '--porcelain', '--', ...yollar], { encoding: 'utf8' });
  return r.status !== 0 || (r.stdout ?? '').trim() !== '';
};
export const canliyaKirli = (hedef, kirli) => kirli && hedef === 'canli';

export async function ortakKapi(kok, { liste, gerekenler, tetik, ad }) {
  const kd = korumaDurumu(kok, liste);
  if (kd.kesin.length || kd.engel.length) return { gerekenler: [], engel: kd.engel, kesin: kd.kesin, uyari: kd.uyari };
  let eng; try { eng = JSON.parse(readFileSync(join(kok, '.harness/engelleyici.json'), 'utf8')).engelleyici; } catch { eng = null; }
  if (!Array.isArray(eng)) return { gerekenler: [], kesin: [], kurulumEksik: true, uyari: kd.uyari,
    engel: [`.harness/engelleyici.json yok ya da bozuk: ${ad} kapısı kurulmadan ${ad} gönderilmez (kurulumu onar ya da --tur kurulum-eksik)`] };
  const yol = join(kok, '.harness/onaylar.jsonl');
  const kayitlar = existsSync(yol) ? readFileSync(yol, 'utf8').split('\n').filter(Boolean).flatMap((s) => { try { return [JSON.parse(s)]; } catch { return []; } }) : [];
  const zorunlu = kd.koruma === 'zorunlu';
  const hk = harnessKokuBul(kok);
  const hm = await harnessModulu(hk, 'onay', zorunlu);
  if (hm.sorun) return { gerekenler, kesin: [], engel: [`harness: ${hm.sorun}`], uyari: [...kd.uyari, ...hk.uyari] };
  const git = (...a) => spawnSync('git', ['-C', kok, ...a], { encoding: 'utf8' });
  const sonraTetikler = tetik({ simdi: hm.mod.agacOzeti(kok), git });
  const d = denetle({ gerekenler, engelleyici: gerekenler, kayitlar, ataMi: () => true, sonraTetikler,
    oyun: basename(resolve(kok)), tanimSha: (a) => tanimShaBul(a, hk.kok), onceMi: onceMiGit(git), zorunlu,
    ayniKod: ayniKodGit(git), dumanSurumleri: dumanSurumleri(), tanimModel: (a) => tanimModelBul(a, hk.kok) });
  return { gerekenler, kesin: [], engel: d.engel, uyari: [...kd.uyari, ...hk.uyari, ...d.uyari] };
}
