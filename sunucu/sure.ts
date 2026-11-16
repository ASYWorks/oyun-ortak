/**
 * Duraklatılabilir sıralama süresi (ms): aktif_ms + son nabızdan bu yana geçen (en çok 15 sn).
 * Durdur nabzı geldiyse (durdu) sayaç durmuştur: yalnız aktif_ms.
 * Nabız hiç gelmediyse null: oyun duvar saatini (şimdi − olusturma) yedek kullanır. Bağımlılıksız (Node testleri de yükler).
 */
export function aktifSureMs(d: { aktif_ms?: number; son_nabiz?: string | null; durdu?: boolean }, simdi: Date): number | null {
  if (!d.son_nabiz) return null;
  if (d.durdu) return Number(d.aktif_ms ?? 0);
  const ara = Math.max(0, simdi.getTime() - Date.parse(d.son_nabiz));
  return Number(d.aktif_ms ?? 0) + Math.min(15_000, ara);
}
