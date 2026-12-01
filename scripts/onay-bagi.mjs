// Onay–paket bağı (harness 1.0, kurucu 1 Aralık; şablon değerlendirmesi madde 2 ve "onay–paket bağı").
// yayinla.mjs, goc-gonder.mjs, korumali-yukle.mjs ve icerik-yukle.mjs ortak kullanır:
//   - `--kurucu-onayi "<neden>"` yanında zorunlu `--tur` (olay türü),
//   - kurucu onayı olayı: oyunun `.harness/olaylar.jsonl`'ine (yalnız ekleme); `.harness` yoksa yayın günlüğüne,
//   - içerik özeti (göreli yol sırasıyla `yol\0sha256(içerik)\n` satırlarının SHA-256'sı; yayinla.mjs paket özetiyle aynı).
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';

export const GUNLUK = join(homedir(), '.oyun-ortak', 'yayin-gunlugu.jsonl');
export const TURLER = ['yanlis-red', 'risk-kabul', 'cita-degisikligi', 'kurulum-eksik'];

/** argv'den kurucu onayı: yoksa null; tür eksik/yanlışsa Error (seçenekleri söyler). */
export function kurucuOnayiOku(arg) {
  const i = arg.indexOf('--kurucu-onayi');
  if (i < 0) return null;
  const gerekce = arg[i + 1];
  if (!gerekce || gerekce.startsWith('--')) throw new Error('--kurucu-onayi bir neden ister: --kurucu-onayi "<neden>" --tur <tür>');
  const t = arg.indexOf('--tur');
  const tur = t >= 0 ? arg[t + 1] : undefined;
  if (!TURLER.includes(tur)) throw new Error(`--kurucu-onayi için --tur gerekli: ${TURLER.join(' | ')}` +
    '\n  yanlis-red: ajan haksız RED verdi · risk-kabul: bulgu doğru, kurucu riski kabul etti' +
    '\n  cita-degisikligi: kural/çıta değişti, ajan eskisine göre bakıyor · kurulum-eksik: harness kurulumu/kaydı eksik');
  return { gerekce, tur };
}

/** Engel iletilerinden ("ajan: sorun") ajan adları. */
export const engeldekiAjanlar = (engel) => [...new Set(engel.map((e) => e.split(':')[0]).filter((a) => /^[a-z-]+$/.test(a)))];

const jsonl = (y) => (existsSync(y) ? readFileSync(y, 'utf8').split('\n').filter(Boolean)
  .flatMap((s) => { try { const o = JSON.parse(s); return o && typeof o === 'object' ? [o] : []; } catch { return []; } }) : []);

/** Kurucu onayı tek işlem ve tek oyunla sınırlı (kurucu 1 Aralık): aynı gerekçe daha önce başka oyun (klasör) ya da başka
 *  commit için kullanıldıysa ileti döner, yoksa null. Aynı oyun + aynı commit (durup yeniden deneme, test→canlı) serbest.
 *  Kaynak: yayın günlüğü (kurucuOnayi / gerekce) ve oyunun .harness/olaylar.jsonl'i. */
export function kurucuOnayiKullanimi({ gerekce, klasor, commit, gunlukYolu = GUNLUK }) {
  const kl = resolve(klasor).toLowerCase();
  const satir = [...jsonl(gunlukYolu), ...jsonl(join(klasor, '.harness/olaylar.jsonl')).map((o) => ({ ...o, klasor }))];
  const s = satir.find((x) => (x.kurucuOnayi ?? x.gerekce) === gerekce && ((x.klasor && resolve(x.klasor).toLowerCase() !== kl)
    || ((x.commitTam ?? x.commit) && !String(commit).startsWith(x.commitTam ?? x.commit))));
  return s ? `bu kurucu onayı daha önce başka işlemde kullanıldı (${s.oyun ?? basename(s.klasor ?? '?')} ${String(s.commitTam ?? s.commit ?? '?').slice(0, 7)}, ${s.zaman ?? '?'}); her işlem yeni kurucu onayı ister` : null;
}

/** Kurucu onayı olayını yazar; nereye yazdığını döner. Klasör yaratılmaz. paket, islem: varsa olaya eklenir. */
export function olayYaz({ klasor, gunlukYolu = GUNLUK, kanal, onay, engel, commit, oyun, paket, islem }) {
  const olay = { zaman: new Date().toISOString(), tur: onay.tur, ajan: engeldekiAjanlar(engel), commit, gerekce: onay.gerekce, oyun, kanal,
    ...(paket ? { paket } : {}), ...(islem ? { islem } : {}) };
  const harness = join(klasor, '.harness');
  if (existsSync(harness)) { appendFileSync(join(harness, 'olaylar.jsonl'), JSON.stringify(olay) + '\n'); return join(harness, 'olaylar.jsonl'); }
  appendFileSync(gunlukYolu, JSON.stringify({ ...olay, klasor, sonuc: 'olay' }) + '\n');
  return gunlukYolu;
}

/** [[yol, içerik]] çiftlerinden belirlenimci özet. */
export function ozet(ciftler) {
  const h = ciftler.map(([y, b]) => [y, createHash('sha256').update(b).digest('hex')])
    .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)).map(([y, s]) => `${y}\0${s}\n`).join('');
  return { dosya: ciftler.length, bayt: ciftler.reduce((a, [, b]) => a + Buffer.byteLength(b), 0), sha256: createHash('sha256').update(h).digest('hex') };
}

/** Dizindeki bütün dosyaların özeti (yollar dizine göre, / ayraçlı). */
export function dizinOzeti(kok) {
  const ciftler = [];
  (function gez(d) { for (const a of readdirSync(d)) { const p = join(d, a); statSync(p).isDirectory() ? gez(p) : ciftler.push([relative(kok, p).replaceAll('\\', '/'), readFileSync(p)]); } })(kok);
  return ozet(ciftler);
}

/** Kapı dışı içerik yüklemesinin kapısı (korumali-yukle.mjs, icerik-yukle.mjs). Harness kurulu değilse geçer (ajanKapisi null).
 *  Kuruluysa icerik-denetci'nin ONAY'ı aranır (kapi(..., { yalniz })); engelleyiciyse ve yoksa kurucu onayı + tür ister.
 *  Döner: { commitTam, ajanKapisi, kurucuOnayi, uyari } ya da Error fırlatır. Olay yazmak çağıranın işi (gecildi doğruysa). */
export async function icerikKapisi({ klasor, commit, arg, gunlukYolu = GUNLUK, liste }) {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync('git', ['-C', klasor, 'rev-parse', '--verify', `${commit}^{commit}`], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`commit bulunamadı: ${commit} (${klasor})`);
  const commitTam = r.stdout.trim();
  const kurucuOnayi = kurucuOnayiOku(arg);
  const { kapi } = await import('./ajan-kapisi.mjs');
  const k = await kapi(klasor, commitTam, gunlukYolu, { yalniz: ['icerik-denetci'], liste });
  if (k?.kesin?.length) throw new Error(`${k.kesin.join('; ')}. Kurucu onayıyla geçilmez: harness kurulumunu onar`);
  if (k?.engel.length && !kurucuOnayi) throw new Error(`ajan kapısı: ${k.engel.join('; ')}. icerik-denetci'yi çağırıp ONAY al; kurucu geçirirse --kurucu-onayi "<neden>" --tur <tür>`);
  if (k?.engel.length) { const m = kurucuOnayiKullanimi({ gerekce: kurucuOnayi.gerekce, klasor, commit: commitTam, gunlukYolu }); if (m) throw new Error(m); }
  return { commitTam, ajanKapisi: k && { gerekenler: k.gerekenler, engel: k.engel, uyari: k.uyari }, kurucuOnayi: k?.engel.length ? kurucuOnayi : null };
}

/** İçerik yüklemesinin yayın günlüğü satırı (tur:"icerik"). */
export function icerikGunlugu({ klasor, commitTam, kanal, hedef, ref, paket, uretilmis = false, kapi: g, sonuc, gunlukYolu = GUNLUK }) {
  const satir = { zaman: new Date().toISOString(), klasor, oyun: basename(klasor), tur: 'icerik', kanal, hedef, ref,
    commit: commitTam.slice(0, 7), commitTam, paket, uretilmis, ajanKapisi: g.ajanKapisi,
    ...(g.kurucuOnayi ? { kurucuOnayi: g.kurucuOnayi.gerekce, kurucuOnayiTur: g.kurucuOnayi.tur } : {}), sonuc };
  appendFileSync(gunlukYolu, JSON.stringify(satir) + '\n');
  return satir;
}

/** Yüklenecek içeriği onaylı commit'e bağlar (güvenlik incelemesi 1 Aralık): yollar oyun deposunun içinde olmalı, commit
 *  HEAD olmalı, izlenen dosyalarda çalışma ağacı temiz olmalı. İzlenen dosya `git show <commit>:<yol>` ile okunur;
 *  izlenmeyen (üretilmiş çıktı) çalışma ağacından okunur ve uretilmis:true döner. Döner { ciftler: [[yol, Buffer]], uretilmis }. */
export async function icerikOku({ klasor, commitTam, yollar }) {
  const { spawnSync } = await import('node:child_process');
  const { isAbsolute, resolve } = await import('node:path');
  const git = (...a) => spawnSync('git', ['-C', klasor, ...a], { encoding: 'buffer', maxBuffer: 1 << 30 });
  const metin = (r) => r.stdout.toString('utf8').trim();
  if (metin(git('rev-parse', 'HEAD')) !== commitTam) throw new Error(`commit HEAD değil (${commitTam.slice(0, 7)}); önce o commit'e geç`);
  if (metin(git('status', '--porcelain', '--untracked-files=no'))) throw new Error('çalışma ağacı temiz değil (izlenen dosyalarda değişiklik var); önce commit et');
  const ciftler = []; let uretilmis = false;
  for (const y of yollar) {
    const rel = relative(resolve(klasor), resolve(klasor, y));
    if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw new Error(`yol oyun deposunun dışında: ${y}`);
    const g = rel.replaceAll('\\', '/');
    if (git('ls-files', '--error-unmatch', '--', g).status === 0) {
      const r = git('show', `${commitTam}:./${g}`);
      if (r.status !== 0) throw new Error(`commit'ten okunamadı: ${g}`);
      ciftler.push([g, r.stdout]);
    } else {
      const gercek = relative(realpathSync(klasor), realpathSync(resolve(klasor, g))); // bağlantıyla dışarı çıkmasın
      if (!gercek || gercek.startsWith('..') || isAbsolute(gercek)) throw new Error(`yol oyun deposunun dışında: ${y}`);
      uretilmis = true; ciftler.push([g, readFileSync(resolve(klasor, g))]);
    }
  }
  return { ciftler, uretilmis };
}
