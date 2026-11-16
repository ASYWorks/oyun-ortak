/**
 * Duraklatılabilir sıralama süresi (ms): aktif_ms + son nabızdan bu yana geçen (en çok 15 sn).
 * Nabız hiç gelmediyse null: oyun duvar saatini (şimdi − olusturma) yedek kullanır. Bağımlılıksız (Node testleri de yükler).
 */
export function aktifSureMs(d: { aktif_ms?: number; son_nabiz?: string | null }, simdi: Date): number | null {
  if (!d.son_nabiz) return null;
  const ara = Math.max(0, simdi.getTime() - Date.parse(d.son_nabiz));
  return Number(d.aktif_ms ?? 0) + Math.min(15_000, ara);
}
