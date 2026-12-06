// Windows cmd.exe için tek argüman tırnaklayıcı (BET-T, 0.31.2): gizli-ile ve goc-gonder ortak kullanır.
// cmd.exe tırnak içinde de "%&|^<>! ve satır sonunu yorumlar; bunlar reddedilir (node betiğiyle çağır).
export const KABUK_YASAK = /["%&|^<>!\r\n]/;

/** Güvenli argümanı olduğu gibi, boşluklu/özel olanı tırnaklı döndürür; sondaki ters bölüler kapanış tırnağını kaçırmasın
 *  diye ikilenir ("C:\klasor\" → "C:\klasor\\"). Yasak karakterde hata atar. */
export function kabukTirnak(a) {
  if (KABUK_YASAK.test(a)) throw new Error(`kabukla koşan komutta "%&|^<>! ve satır sonu kullanılamaz: ${JSON.stringify(a).slice(0, 80)}`);
  return /^[\w@+=:,./\\-]+$/.test(a) ? a : `"${a.replace(/(\\+)$/, '$1$1')}"`;
}
