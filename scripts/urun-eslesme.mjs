#!/usr/bin/env node
// Kaçak → betik (harness F3/Y1, 3a; kaçak: 0.31.1 adayı 80592f8). Yeni göç `ortak.urunler`'e `on conflict ... do nothing`
// ile ürün yazar, ama aynı ürün önceki bir göçte BAŞKA hakka eşlenmişse eski eşleme sessizce kalır (BG: 8540 alt_<id>,
// istemci oyun_<id> bekliyordu; ödeme yapan içeriğe erişemezdi). Yeni göç `do update` kullanmalı.
//   node scripts/urun-eslesme.mjs [--taban <ref>]   (varsayılan taban: son v* etiketi; taban yoksa bütün göçler "yeni")
// Çıkış: 0 temiz, 1 çelişki (engel), 2 kullanım. Çözülemeyen insert biçimi uyarıdır. Deneme statüsü (F3): kapıda yalnız uyarı.
import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';

/** Bir göç metnindeki `insert into ortak.urunler` ifadeleri: [{ satirlar: [[urun, oyun, hak]], doNothing, cozulemedi }]. */
export function urunEklemeleri(metin) {
  const out = [];
  const temiz = metin.replace(/--[^\n]*/g, '');
  for (const m of temiz.matchAll(/insert\s+into\s+ortak\.urunler\b([\s\S]*?);/gi)) {
    const g = m[1];
    const doNothing = /on\s+conflict[^;]*do\s+nothing/i.test(g);
    const satirlar = [];
    // values ('a', 'b', 'c'), (...)
    const v = g.match(/\bvalues\b([\s\S]*?)(?:\bon\s+conflict\b|$)/i);
    if (v) for (const t of v[1].matchAll(/\(\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*\)/g)) satirlar.push([t[1], t[2], t[3]]);
    // select 'onek' || id, 'oyun', 'onek' || id from unnest(array['x', ...]) as id
    const s = g.match(/select\s+'([^']*)'\s*\|\|\s*(\w+)\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*\|\|\s*\2\s+from\s+unnest\s*\(\s*array\s*\[([^\]]*)\]\s*\)\s*(?:as\s+)?\2\b/i);
    if (s) for (const id of s[5].matchAll(/'([^']*)'/g)) satirlar.push([s[1] + id[1], s[3], s[4] + id[1]]);
    out.push({ satirlar, doNothing, cozulemedi: !satirlar.length });
  }
  return out;
}

/** goc: [{ ad, metin, yeni }] ad sırasıyla. Döner { hata: [], uyari: [] }. */
export function eslesmeDenetle(goc) {
  const eslem = new Map(); // urun -> { hak, ad }
  const hata = [], uyari = [];
  for (const { ad, metin, yeni } of [...goc].sort((a, b) => a.ad.localeCompare(b.ad))) {
    for (const e of urunEklemeleri(metin)) {
      if (e.cozulemedi) { if (yeni) uyari.push(`${ad}: ortak.urunler eklemesi çözülemedi, elle incele`); continue; }
      for (const [urun, , hak] of e.satirlar) {
        const once = eslem.get(urun);
        if (yeni && e.doNothing && once && once.hak !== hak)
          hata.push(`${ad}: '${urun}' → '${hak}' do nothing ile yazılıyor ama ${once.ad} '${once.hak}' eşlemişti; eski eşleme kalır (do update kullan)`);
        if (!once || !e.doNothing) eslem.set(urun, { hak, ad });
      }
    }
  }
  return { hata, uyari };
}

if (process.argv[1]?.endsWith('urun-eslesme.mjs')) {
  const kok = resolve(import.meta.dirname, '..');
  const a = process.argv.slice(2);
  const git = (...x) => spawnSync('git', ['-C', kok, ...x], { encoding: 'utf8' });
  const taban = a.includes('--taban') ? a[a.indexOf('--taban') + 1] : git('describe', '--tags', '--abbrev=0', '--match', 'v*').stdout.trim();
  if (a.includes('--taban') && !taban) { console.error('kullanım: urun-eslesme.mjs [--taban <ref>]'); process.exit(2); }
  const dizin = join(kok, 'supabase', 'migrations');
  const tabandaki = new Set(taban ? git('ls-tree', '--name-only', taban, 'supabase/migrations/').stdout.split('\n').filter(Boolean).map((y) => y.split('/').pop()) : []);
  const goc = readdirSync(dizin).filter((f) => f.endsWith('.sql')).map((ad) => ({ ad, metin: readFileSync(join(dizin, ad), 'utf8'), yeni: !tabandaki.has(ad) }));
  const { hata, uyari } = eslesmeDenetle(goc);
  for (const u of uyari) console.log(`uyarı: ${u}`);
  for (const h of hata) console.error(`HATA: ${h}`);
  console.log(`urun-eslesme: taban ${taban || '(yok)'}, yeni göç ${goc.filter((g) => g.yeni).length}, ${hata.length ? hata.length + ' çelişki' : 'temiz'}`);
  process.exit(hata.length ? 1 : 0);
}
