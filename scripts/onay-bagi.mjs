// Onay–paket bağı (harness 1.0, kurucu 1 Aralık; şablon değerlendirmesi madde 2 ve "onay–paket bağı").
// yayinla.mjs, goc-gonder.mjs, korumali-yukle.mjs ve icerik-yukle.mjs ortak kullanır:
//   - `--kurucu-onayi "<neden>"` yanında zorunlu `--tur` (olay türü),
//   - kurucu onayı olayı: oyunun `.harness/olaylar.jsonl`'ine (yalnız ekleme); `.harness` yoksa yayın günlüğüne,
//   - içerik özeti (göreli yol sırasıyla `yol\0sha256(içerik)\n` satırlarının SHA-256'sı; yayinla.mjs paket özetiyle aynı).
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';

export const GUNLUK = join(homedir(), '.oyun-ortak', 'yayin-gunlugu.jsonl');
export const TURLER = ['yanlis-red', 'risk-kabul', 'cita-degisikligi', 'kurulum-eksik'];
// Yalnız goc-gonder: canlıda yıkıcı ifadeli göç (kurucu 2 Aralık). Ajan engelini geçmez; öbür betikler kabul etmez.
export const GOC_TURLERI = [...TURLER, 'yikici-goc'];

/** argv'den kurucu onayı: yoksa null; tür eksik/yanlışsa Error (seçenekleri söyler). turler: kabul edilen türler. */
export function kurucuOnayiOku(arg, turler = TURLER) {
  const i = arg.indexOf('--kurucu-onayi');
  if (i < 0) return null;
  const gerekce = arg[i + 1];
  if (!gerekce || gerekce.startsWith('--')) throw new Error('--kurucu-onayi bir neden ister: --kurucu-onayi "<neden>" --tur <tür>');
  const t = arg.indexOf('--tur');
  const tur = t >= 0 ? arg[t + 1] : undefined;
  if (!turler.includes(tur)) throw new Error(`--kurucu-onayi için --tur gerekli: ${turler.join(' | ')}` +
    '\n  yanlis-red: ajan haksız RED verdi · risk-kabul: bulgu doğru, kurucu riski kabul etti' +
    '\n  cita-degisikligi: kural/çıta değişti, ajan eskisine göre bakıyor · kurulum-eksik: harness kurulumu/kaydı eksik' +
    (turler.includes('yikici-goc') ? '\n  yikici-goc: canlı göçteki DROP/TRUNCATE/DELETE/RENAME bilerek gönderiliyor' : ''));
  return { gerekce, tur };
}

/** Engel iletilerinden ("ajan: sorun") ajan adları. */
export const engeldekiAjanlar = (engel) => [...new Set(engel.map((e) => e.split(':')[0]).filter((a) => /^[a-z-]+$/.test(a)))];

const jsonl = (y) => (existsSync(y) ? readFileSync(y, 'utf8').split('\n').filter(Boolean)
  .flatMap((s) => { try { const o = JSON.parse(s); return o && typeof o === 'object' ? [o] : []; } catch { return []; } }) : []);

/** Kurucu onayı tek kullanımlık karar kaydıdır (v0.30.0, kurucu 1 Aralık): karar_id = oyun + kanal + işlem kimliği + commit + tür
 *  (paket commit'ten derlenir; özeti olayda). Metin (gerekçe) kimliğe girmez: aynı metin yeni işlemde yeni karardır (eski
 *  metin-tekrar reddi kalktı). Aynı karar_id başka işlemde görülürse (elle kopyalanmış satır) reddedilir. */
export const kararId = ({ oyun, kanal, islem, commit, tur }) =>
  createHash('sha256').update(JSON.stringify([String(oyun ?? '').toLowerCase(), kanal, islem, commit, tur])).digest('hex').slice(0, 16);

/** Kurucu onayı olayını yazar; nereye yazdığını döner. Klasör yaratılmaz. paket: varsa olaya eklenir. islem zorunlu (karar_id).
 *  Aynı işlem aynı kararı ikinci kez yazmaz (yeniden deneme); karar_id başka işlemde kullanılmışsa Error. */
export function olayYaz({ klasor, gunlukYolu = GUNLUK, kanal, onay, engel, commit, oyun, paket, islem }) {
  if (!islem) throw new Error('olayYaz: işlem kimliği gerekli (karar_id)');
  const karar_id = kararId({ oyun, kanal, islem, commit, tur: onay.tur });
  const olay = { zaman: new Date().toISOString(), tur: onay.tur, ajan: engeldekiAjanlar(engel), commit, gerekce: onay.gerekce, oyun, kanal,
    islem, karar_id, ...(paket ? { paket } : {}) };
  const harness = join(klasor, '.harness');
  const hedef = existsSync(harness) ? join(harness, 'olaylar.jsonl') : gunlukYolu;
  const onceki = [...jsonl(hedef), ...(hedef === gunlukYolu ? [] : jsonl(gunlukYolu))].filter((x) => x.karar_id === karar_id);
  if (onceki.some((x) => x.islem !== islem)) throw new Error(`karar ${karar_id} başka işlemde kullanılmış; her işlem yeni kurucu kararı ister`);
  if (onceki.length) return hedef;
  appendFileSync(hedef, JSON.stringify(hedef === gunlukYolu ? { ...olay, klasor, sonuc: 'olay' } : olay) + '\n');
  return hedef;
}

/** Harness onay-kaydi'nin `icerik_ozet`'i: `{göreli yol: sha256}` nesnesi (harness 1.0); eski biçim düz dize. Değer listesi. */
export const icerikOzetDegerleri = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' && !Array.isArray(v)
  ? Object.values(v).filter((x) => typeof x === 'string') : []);

/** Kaydın `oyun` alanı için kabul edilen adlar: klasör adı (harness kaydı basename yazar), oyun kimliği ve korunan listede o
 *  kimliğin klasörünün adı (Fable doğrulaması 2 Aralık: kayıt `koku-izi`, kapı kimliği `koku`). Küçük harf. */
export function oyunAdlari(klasor, oyun, liste = resolve(import.meta.dirname, '../korunan-oyunlar.json')) {
  const adlar = new Set([basename(resolve(klasor)), oyun].filter(Boolean).map((x) => String(x).toLowerCase()));
  try {
    for (const o of JSON.parse(readFileSync(liste, 'utf8')).oyunlar ?? [])
      if (typeof o?.klasor === 'string' && String(o.oyun).toLowerCase() === String(oyun).toLowerCase()) adlar.add(basename(o.klasor).toLowerCase());
  } catch { /* liste okunamazsa klasör adı ve kimlik yeter */ }
  return adlar;
}

/** Üretilmiş içerik bağı (v0.30.0; v0.30.2 harness biçimi): uretilmis:true içerikte icerik-denetci'nin bu oyundaki son "iş"
 *  kaydı, yüklenen içeriğin özetini taşıyan ONAY olmalı. `icerik_ozet`: harness nesnesi `{yol: sha256}` (değerlerinden biri
 *  `ozetler`'den biri: paket özeti ya da dosyanın düz sha256'sı; çok dosyada her dosyanın sha'sı) ya da eski düz dize.
 *  dosyaOzetleri: yüklenen her dosyanın düz sha256'sı; verilirse hepsi kaydın değerlerinde olmalı. Sorun iletisi ya da null. */
export function uretilmisDenetle({ klasor, oyun, ozetler, dosyaOzetleri, liste }) {
  const adlar = oyunAdlari(klasor, oyun, liste);
  const eslesir = (x) => {
    const d = icerikOzetDegerleri(x.icerik_ozet);
    if (d.some((s) => ozetler.includes(s))) return true;
    return !!dosyaOzetleri?.length && dosyaOzetleri.every((s) => d.includes(s));
  };
  const k = jsonl(join(klasor, '.harness/onaylar.jsonl')).filter((x) => x.ajan === 'icerik-denetci' && (x.kip ?? 'is') === 'is'
    && eslesir(x) && (x.oyun == null || adlar.has(String(x.oyun).toLowerCase()))).at(-1);
  if (!k) return `icerik-denetci: üretilmiş içerik (${ozetler[0].slice(0, 12)}) için icerik_ozet eşleşen ONAY yok`;
  return k.karar === 'ONAY' ? null : `icerik-denetci: üretilmiş içerik (${ozetler[0].slice(0, 12)}) için son karar ${k.karar}`;
}

/** icerikKapisi sonucuna üretilmiş içerik bağını ekler: sorun yoksa g aynen; varsa kurucu onayı (yoksa Error) ve engel eklenir. */
export function uretilmisKapisi(g, { klasor, oyun, uretilmis, ozetler, dosyaOzetleri, arg, liste }) {
  const m = uretilmis && uretilmisDenetle({ klasor, oyun, ozetler, dosyaOzetleri, liste });
  if (!m) return g;
  const kurucuOnayi = g.kurucuOnayi ?? kurucuOnayiOku(arg);
  if (!kurucuOnayi) throw new Error(`${m}. icerik-denetci'yi içerik özetiyle çağırıp ONAY al; kurucu geçirirse --kurucu-onayi "<neden>" --tur <tür>`);
  const ak = g.ajanKapisi ?? { gerekenler: ['icerik-denetci'], engel: [], uyari: [] };
  return { ...g, kurucuOnayi, ajanKapisi: { ...ak, engel: [...ak.engel, m] } };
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
export async function icerikKapisi({ klasor, commit, arg, gunlukYolu = GUNLUK, liste, paketKok }) {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync('git', ['-C', klasor, 'rev-parse', '--verify', `${commit}^{commit}`], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`commit bulunamadı: ${commit} (${klasor})`);
  const commitTam = r.stdout.trim();
  const kurucuOnayi = kurucuOnayiOku(arg);
  const { kapi, kurucuTurSorunu } = await import('./ajan-kapisi.mjs');
  const k = await kapi(klasor, commitTam, gunlukYolu, { yalniz: ['icerik-denetci'], liste, paketKok });
  if (k?.kesin?.length) throw new Error(`${k.kesin.join('; ')}. Kurucu onayıyla geçilmez: harness kurulumunu onar`);
  const ts = k?.engel.length && kurucuOnayi && kurucuTurSorunu(k.engel, kurucuOnayi.tur);
  if (ts) throw new Error(ts);
  if (k?.engel.length && !kurucuOnayi) throw new Error(`ajan kapısı: ${k.engel.join('; ')}. icerik-denetci'yi çağırıp ONAY al; kurucu geçirirse --kurucu-onayi "<neden>" --tur <tür>`);
  return { commitTam, ajanKapisi: k && { gerekenler: k.gerekenler, engel: k.engel, uyari: k.uyari }, kurucuOnayi: k?.engel.length ? kurucuOnayi : null };
}

/** İçerik yüklemesinin yayın günlüğü satırı (tur:"icerik"). */
export function icerikGunlugu({ klasor, commitTam, islem, oyun, kanal, hedef, ref, paket, uretilmis = false, kapi: g, sonuc, gunlukYolu = GUNLUK }) {
  // islem ve oyun (kimlik) yayinla satırıyla aynı (v0.30.4): kurucu onayı olayının islem/karar_id'si bu satırdan izlenir.
  const satir = { zaman: new Date().toISOString(), klasor, oyun: oyun ?? basename(klasor), tur: 'icerik', ...(islem ? { islem } : {}), kanal, hedef, ref,
    commit: commitTam.slice(0, 7), commitTam, paket, uretilmis, ajanKapisi: g.ajanKapisi,
    ...(g.kurucuOnayi ? { kurucuOnayi: g.kurucuOnayi.gerekce, kurucuOnayiTur: g.kurucuOnayi.tur } : {}),
    ...(g.icerikDogrula ? { icerik_dogrula: g.icerikDogrula } : {}), sonuc };
  appendFileSync(gunlukYolu, JSON.stringify(satir) + '\n');
  return satir;
}

/** Yüklenecek içeriği onaylı commit'e bağlar (güvenlik incelemesi 1 Aralık): yollar oyun deposunun içinde olmalı, commit
 *  HEAD olmalı, izlenen dosyalarda çalışma ağacı temiz olmalı. İzlenen dosya `git show <commit>:<yol>` ile okunur;
 *  izlenmeyen (üretilmiş çıktı) çalışma ağacından okunur ve uretilmis:true döner. Döner { ciftler: [[yol, Buffer]], uretilmis, uretilenler: [yol] }. */
export async function icerikOku({ klasor, commitTam, yollar }) {
  const { spawnSync } = await import('node:child_process');
  const { isAbsolute, resolve } = await import('node:path');
  const git = (...a) => spawnSync('git', ['-C', klasor, ...a], { encoding: 'buffer', maxBuffer: 1 << 30 });
  const metin = (r) => r.stdout.toString('utf8').trim();
  if (metin(git('rev-parse', 'HEAD')) !== commitTam) throw new Error(`commit HEAD değil (${commitTam.slice(0, 7)}); önce o commit'e geç`);
  if (metin(git('status', '--porcelain', '--untracked-files=no'))) throw new Error('çalışma ağacı temiz değil (izlenen dosyalarda değişiklik var); önce commit et');
  const ciftler = [], uretilenler = []; let uretilmis = false;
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
      uretilmis = true; uretilenler.push(g); ciftler.push([g, readFileSync(resolve(klasor, g))]);
    }
  }
  return { ciftler, uretilmis, uretilenler };
}

// ---------------------------------------------------------------- İçerik doğrulama (SK-1, kurucu 2 Aralık)
/** Harness `paketler/oyun/bin/icerik-dogrula.mjs`'i (verilen harness kökünden) oyun klasöründe koşar.
 *  Döner { durum: 'temiz'|'engel'|'atlandi', engel: [ileti], uyari: [ileti], not? }. Tür tanımı yoksa (ya da tür için ek yoksa,
 *  ya da eski harness'te betik yoksa) adım atlanır; öbür yapılandırma hatası ve okunamayan çıktı fail-closed engeldir. */
/** Oyun komutuna geçen ortam (güvenlik incelemesi 2 Aralık): yalnız bu adlar; gizli değerler (SUPABASE_*, servis anahtarı),
 *  NODE_OPTIONS ve öbürleri geçmez. Harness icerik-dogrula `kabuk` aynı listeyi kullanır. Windows'ta ad büyük/küçük harf duyarsız. */
export const ORTAM_IZIN = ['PATH', 'PATHEXT', 'SYSTEMROOT', 'COMSPEC', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'OYUNLAR_KOK'];
export const beyazOrtam = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([k]) => ORTAM_IZIN.includes(k.toUpperCase())));

/** zorunlu: korunan listede zorunlu oyun. Betik ya da tür tanımı yoksa zorunluda engel, geçişte atlanır (uyarı; güvenlik 2 Aralık). */
export function icerikDogrula(klasor, harnessKok, { kos, zorunlu = false } = {}) {
  const atla = (not) => (zorunlu ? { durum: 'engel', not, engel: [`${not}; zorunlu oyunda içerik doğrulaması atlanamaz`], uyari: [] }
    : { durum: 'atlandi', not, engel: [], uyari: [] });
  const betik = join(harnessKok, 'paketler/oyun/bin/icerik-dogrula.mjs');
  if (!existsSync(betik)) return atla(`icerik-dogrula: betik yok (${harnessKok})`);
  const r = (kos ?? ((b, k) => spawnSync(process.execPath, [b, k, '--json'], { encoding: 'utf8', timeout: 10 * 60 * 1000, maxBuffer: 1 << 26, env: beyazOrtam() })))(betik, klasor);
  const hata = String(r.stderr ?? '').trim();
  if (r.status === 2 && /tür bilinmiyor|türü için ek yok/.test(hata)) return atla(`icerik-dogrula: tür yok (${hata.slice(0, 120)})`);
  let s = null; try { s = JSON.parse(r.stdout); } catch { /* aşağıda engel */ }
  if (!Array.isArray(s?.bulgular) || (r.status !== 0 && r.status !== 1))
    return { durum: 'engel', engel: [`icerik-dogrula: çalışmadı (çıkış ${r.status ?? 'zaman aşımı'}): ${hata.slice(0, 300) || 'çıktı okunamadı'}`], uyari: [] };
  const yaz = (x) => `icerik-dogrula [${x.derece}] ${x.seviye ? `${x.seviye}: ` : ''}${x.mesaj}`;
  const engel = s.bulgular.filter((x) => x.derece === 'engel').map(yaz);
  if (r.status === 1 && !engel.length) engel.push('icerik-dogrula: çıkış 1 ama [engel] bulgusu yok');
  return { durum: engel.length ? 'engel' : 'temiz', tur: s.tur, engel, uyari: s.bulgular.filter((x) => x.derece !== 'engel').map(yaz) };
}
/** Doğrulama sonucunu geçit kararına çevirir (saf): engel yoksa null; varsa yalnız --kurucu-onayi … --tur risk-kabul geçer.
 *  Döner { sorun } (durdur) ya da { gecildi: true } ya da null. */
export function icerikDogrulaKarar(sonuc, kurucuOnayi) {
  if (!sonuc?.engel.length) return null;
  if (kurucuOnayi?.tur === 'risk-kabul') return { gecildi: true };
  return { sorun: `içerik doğrulama: ${sonuc.engel.slice(0, 10).join('; ')}${sonuc.engel.length > 10 ? ` (+${sonuc.engel.length - 10})` : ''}. İçeriği düzelt; kurucu riski kabul ederse --kurucu-onayi "<neden>" --tur risk-kabul` };
}
/** icerik-yukle / korumali-yukle için: doğrulamayı koşar, sonucu g'ye işler (g.icerikDogrula günlüğe girer). Engel varsa ve
 *  kurucu risk-kabul vermediyse Error; verdiyse engel ajanKapisi.engel'e eklenir (olay ve günlük onu taşır). */
export function icerikDogrulaKapisi(g, { klasor, harnessKok, arg, kos }) {
  const d = icerikDogrula(klasor, harnessKok, { kos });
  g = { ...g, icerikDogrula: { durum: d.durum, ...(d.tur ? { tur: d.tur } : {}), ...(d.not ? { not: d.not } : {}), engel: d.engel.length, uyari: d.uyari.length } };
  const karar = icerikDogrulaKarar(d, g.kurucuOnayi ?? kurucuOnayiOku(arg));
  if (karar?.sorun) throw new Error(karar.sorun);
  if (karar?.gecildi) {
    const ak = g.ajanKapisi ?? { gerekenler: [], engel: [], uyari: [] };
    g = { ...g, kurucuOnayi: g.kurucuOnayi ?? kurucuOnayiOku(arg), ajanKapisi: { ...ak, engel: [...ak.engel, ...d.engel] } };
  }
  return { g, sonuc: d };
}
