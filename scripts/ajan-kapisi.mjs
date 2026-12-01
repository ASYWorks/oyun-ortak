// Yayın ajan kapısı (kurucu 30 Kasım; harness Fable incelemesi). yayinla.mjs çağırır.
// Yalnız harness kurulu oyunda açık: <oyun>/.harness/engelleyici.json varsa. Gereken ajanlar son yayından (yayın günlüğü)
// bu commit'e değişen dosyalardan hangi-ajan --yayin kuralıyla çıkar. Her ajan için .harness/onaylar.jsonl'de (SubagentStop
// kancası) zamanı son yayından sonra olan ve HEAD'i yayınlanan commit'in atası (ya da kendisi) olan son kayıt aranır.
// Engelleyici listedeki ajanın ONAY'ı yoksa ya da son kaydı RED ise yayın durur; öbürleri yalnız uyarı.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const HANGI = resolve(import.meta.dirname, '../../harness/sablon/bin/hangi-ajan.mjs');

// ONAY'dan sonra değişmesi ONAY'ı bozmayan defter dosyaları (iş kaydı, raporlar).
const DEFTER = /^(\.harness\/|docs\/(YAPILACAK\.md|qa\/|denetim\/|uzun-is\/)|claude-progress\.md$)/;
const satirlar = (yol) => (existsSync(yol) ? readFileSync(yol, 'utf8').split('\n').filter(Boolean).flatMap((s) => { try { return [JSON.parse(s)]; } catch { return []; } }) : []);

/** Saf karar: kayitlar = onaylar.jsonl satırları, ataMi(head) = head yayınlanan commit'in atası mı,
 *  sonraTetikler(kayit) = kayıttan (ONAY anındaki ağaç) yayınlanan commit'e değişiklik bu ajanı yeniden tetikliyor mu.
 *  Yalnız iş kipi ve kararı okunan kayıtlar sayılır (genel/plan denetimi ve karar:null kapıya girmez; incelemeler 30 Kasım). */
export function denetle({ gerekenler, engelleyici, kayitlar, tabanZaman, ataMi, sonraTetikler = () => false }) {
  const engel = [], uyari = [];
  for (const ajan of gerekenler) {
    const gecerli = kayitlar.filter((k) => k.ajan === ajan && k.head && k.karar && (k.kip ?? 'is') === 'is'
      && (!tabanZaman || k.zaman > tabanZaman) && ataMi(k.head));
    const son = gecerli.at(-1);
    const sorun = !son ? 'kayıt yok' : son.karar === 'RED' ? 'son karar RED'
      : sonraTetikler(son) ? 'ONAY sonrasında bu ajanın alanında değişiklik var (yeniden çağır)' : null;
    if (!sorun) continue;
    (engelleyici.includes(ajan) ? engel : uyari).push(`${ajan}: ${sorun}`);
  }
  return { engel, uyari };
}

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

/** yayinla.mjs için: kapı kapalıysa null; açıksa { gerekenler, engel, uyari, taban }.
 *  yalniz: gereken ajanlar değişiklikten çıkmaz, bu liste olur ve son yayın tabanı aranmaz (içerik yüklemesi: ['icerik-denetci'];
 *  ONAY yüklenen commit'in atasında olmalı ve sonrasında ajanın alanı değişmemiş olmalı). */
export async function kapi(klasor, commitTam, gunlukYolu, { yalniz } = {}) {
  const engYolu = join(klasor, '.harness/engelleyici.json');
  // Kurulu işareti engelleyici.json'dan bağımsız: harness_checklist.json ya da .claude/ajan-tetik.json (kur.mjs bırakır).
  // Kuruluyken engelleyici.json yoksa ya da bozuksa kapı kapanmaz, yayını durdurur (güvenlik incelemesi 30 Kasım).
  const kurulu = existsSync(engYolu) || existsSync(join(klasor, 'harness_checklist.json')) || existsSync(join(klasor, '.claude/ajan-tetik.json'));
  if (!kurulu) return null;
  let engelleyici;
  try { engelleyici = JSON.parse(readFileSync(engYolu, 'utf8')).engelleyici; } catch { engelleyici = null; }
  if (!Array.isArray(engelleyici)) return { gerekenler: [], taban: null, engel: ['.harness/engelleyici.json yok ya da bozuk (harness kurulu): kurulumu onar'], uyari: [] };
  const git = (...a) => spawnSync('git', ['-C', klasor, ...a], { encoding: 'utf8' });
  const kl = resolve(klasor).toLowerCase();
  const onceki = satirlar(gunlukYolu).filter((g) => g.sonuc === 'yayinda' && String(g.klasor ?? '').toLowerCase() === kl && !g.kuru).at(-1);
  const tabanCommit = onceki && (onceki.commitTam ?? onceki.commit);
  const taban = tabanCommit && git('cat-file', '-e', `${tabanCommit}^{commit}`).status === 0 ? tabanCommit : `${commitTam}~20`;
  // --no-renames (ST-23): yeniden adlandırmada eski yol da değerlendirilsin (sonraTetikler ile aynı).
  let dosyalar = git('diff', '--name-only', '--no-renames', taban, commitTam).stdout.split('\n').filter(Boolean);
  if (git('rev-parse', '--verify', '-q', taban).status !== 0) dosyalar = git('ls-tree', '-r', '--name-only', commitTam).stdout.split('\n').filter(Boolean);
  const { ajanlar, ayarOku } = await import(pathToFileURL(HANGI).href);
  const gerekenler = yalniz ?? ajanlar(dosyalar, ayarOku(klasor), true);
  const kayitlar = satirlar(join(klasor, '.harness/onaylar.jsonl'));
  const ataMi = (h) => git('merge-base', '--is-ancestor', h, commitTam).status === 0;
  const ayar = ayarOku(klasor);
  const sonraTetikler = (k) => {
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
    return sonra.length > 0 && ajanlar(sonra, ayar, true).includes(k.ajan);
  };
  const kayip = git('rev-parse', '--verify', '-q', taban).status === 0 ? kapsamKaybi(git, taban, commitTam) : { silinen: [], atlanan: [] };
  return { gerekenler, taban, kapsamKaybi: kayip, ...denetle({ gerekenler, engelleyici, kayitlar, tabanZaman: yalniz ? undefined : onceki?.zaman, ataMi, sonraTetikler }) };
}
