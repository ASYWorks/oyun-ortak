// Kurucu katalog kararlarının kaydı (F4, kurucu 6 Aralık; harness PLAN-1.2 §F4). Katalog yapıtının `degerlendirme`
// koleksiyonundaki kararlar (ArtifactData ile okunur) oyun deposunda ekle-yalnız tek dosyaya satır satır yazılır:
// `<oyun>/docs/katalog-kararlari.jsonl`. Aynı öğenin aynı tarihli kararı ikinci kez yazılmaz; eski satırlara dokunulmaz.
// Satır: { tarih, oge, karar: uygun|degissin|uygun-degil, not, katalog, kaynak }. Gölge kurucu pilotunun (F8) verisi.
//   node scripts/katalog-karar.mjs <oyun-klasoru> <kararlar.json> [--katalog <sürüm>]
//   kararlar.json: [{ "id": "<öğe kimliği>", "uygun": "uygun|degissin|uygun-degil", "not": "...", "tarih": "ISO" }, ...]
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const KARARLAR = new Set(['uygun', 'degissin', 'uygun-degil']);

/** Yeni satırlar: geçersizleri atlar (gerekçesiyle), dosyada aynı (oge, tarih) varsa yazmaz. */
export function yeniSatirlar(mevcutMetin, kararlar, katalog = null) {
  const var_ = new Set(mevcutMetin.split('\n').filter(Boolean).map((l) => { try { const j = JSON.parse(l); return `${j.oge}|${j.tarih}`; } catch { return null; } }));
  const yeni = [], atla = [];
  for (const k of kararlar) {
    const oge = typeof k?.id === 'string' ? k.id.trim().slice(0, 200) : ''; // KK-S: güvenilmeyen kaynak, uzunluk sınırı
    const karar = String(k?.uygun ?? '').trim();
    const tarih = typeof k?.tarih === 'string' && !Number.isNaN(Date.parse(k.tarih)) ? new Date(k.tarih).toISOString() : null;
    if (!oge || !KARARLAR.has(karar) || !tarih) { atla.push(`${oge || '?'}: öğe, karar ya da tarih geçersiz`); continue; }
    if (var_.has(`${oge}|${tarih}`)) continue;
    var_.add(`${oge}|${tarih}`);
    yeni.push({ tarih, oge, karar, not: typeof k.not === 'string' ? k.not.slice(0, 2000) : '', katalog, kaynak: 'katalog-degerlendirme' });
  }
  return { yeni, atla };
}

if (process.argv[1]?.endsWith('katalog-karar.mjs')) {
  const [klasor, dosya] = process.argv.slice(2).filter((a, i, d) => !a.startsWith('--') && d[i - 1] !== '--katalog');
  const ki = process.argv.indexOf('--katalog');
  if (!klasor || !dosya) { console.error('kullanım: katalog-karar.mjs <oyun-klasoru> <kararlar.json> [--katalog <sürüm>]'); process.exit(2); }
  const hedef = join(klasor, 'docs', 'katalog-kararlari.jsonl');
  let kararlar;
  try { kararlar = JSON.parse(readFileSync(dosya, 'utf8')); } catch (e) { console.error(`kararlar okunamadı: ${e.message}`); process.exit(2); }
  if (!Array.isArray(kararlar)) { console.error('kararlar dosyası bir dizi olmalı: [{ id, uygun, not, tarih }, ...]'); process.exit(2); }
  mkdirSync(join(klasor, 'docs'), { recursive: true });
  const { yeni, atla } = yeniSatirlar(existsSync(hedef) ? readFileSync(hedef, 'utf8') : '', kararlar, ki > 0 ? process.argv[ki + 1] : null);
  if (yeni.length) appendFileSync(hedef, yeni.map((s) => JSON.stringify(s)).join('\n') + '\n');
  for (const a of atla) console.error(`atlandı: ${a}`);
  console.log(`${yeni.length} yeni karar → ${hedef}`);
}
