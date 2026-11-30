import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isle, envanter } from './veri-envanteri.mjs';

const bos = () => ({ paket: new Set(), bag: new Set(), env: new Set(), tablo: new Set(), rpc: new Set(), olay: new Set(), metin: '' });

test('ortak paket, ortam değişkeni, tablo, RPC ve uzantı olayları bulunur', () => {
  const t = isle(bos(), `import { x } from "@oyun/ortak/hesap"; import "oyun-ortak/src/olcum";
    const k = import.meta.env.VITE_TURNSTILE_SITE_KEY; db.from('leagues'); db.rpc("odullerim");
    olcum({ uzantiOlaylar: ["bulmaca_birak", 'album_card'] })`);
  assert.deepEqual([...t.paket].sort(), ['hesap', 'olcum']);
  assert.ok(t.env.has('VITE_TURNSTILE_SITE_KEY'));
  assert.ok(t.tablo.has('leagues') && t.rpc.has('odullerim'));
  assert.deepEqual([...t.olay].sort(), ['album_card', 'bulmaca_birak']);
});

test('yalnız kullanılan kaynağın satırları yazılır, bilinmeyen değer "kurucuya sor"', () => {
  const t = isle(bos(), 'from "@oyun/ortak/olcum"');
  const md = envanter('deneme', t, '2026-11-30');
  assert.match(md, /PostHog \(eu\.i\.posthog\.com\)/);
  assert.match(md, /evet \(O12/);
  assert.doesNotMatch(md, /RevenueCat/);
  assert.doesNotMatch(md, /Takma ad/);
  assert.match(md, /kurucuya sor/);
});

test('ödeme RevenueCat bağımlılığından da anlaşılır; oyuna özgü tablo silme kapsamı sorulur', () => {
  const t = isle(bos(), "db.from('profiles')");
  t.bag.add('@revenuecat/purchases-capacitor');
  const md = envanter('deneme', t, '2026-11-30');
  assert.match(md, /Satın alma geçmişi/);
  assert.match(md, /\| Tablo \| `profiles` \| kurucuya sor \| kurucuya sor \|/);
});
