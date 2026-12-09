import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
// Windows cmd.exe için tek argüman tırnaklayıcı (BET-T, 0.31.2): gizli-ile ve goc-gonder ortak kullanır.
// cmd.exe tırnak içinde de "%&|^<>! ve satır sonunu yorumlar; bunlar reddedilir (node betiğiyle çağır).
export const KABUK_YASAK = /["%&|^<>!\r\n]/;

/** Güvenli argümanı olduğu gibi, boşluklu/özel olanı tırnaklı döndürür; sondaki ters bölüler kapanış tırnağını kaçırmasın
 *  diye ikilenir ("C:\klasor\" → "C:\klasor\\"). Yasak karakterde hata atar. */
export function kabukTirnak(a) {
  if (KABUK_YASAK.test(a)) throw new Error(`kabukla koşan komutta "%&|^<>! ve satır sonu kullanılamaz: ${JSON.stringify(a).slice(0, 80)}`);
  return /^[\w@+=:,./\\-]+$/.test(a) ? a : `"${a.replace(/(\\+)$/, '$1$1')}"`;
}

/** `npx supabase …` çalıştırıcı (goc-gonder, islev-gonder): config.toml env() isteyen sahte SEND_EMAIL_HOOK_SECRET (işlev ve göç
 *  yayını config göndermez), Windows'ta shell:true argümanları tırnaklamadığı için kabukTirnak (yasak karakterde hata). */
export function supabaseCalistir(kok, opts = {}) {
  const env = { ...process.env, SEND_EMAIL_HOOK_SECRET: `v1,whsec_${randomBytes(32).toString('base64')}` };
  const win = process.platform === 'win32';
  return (...a) => spawnSync('npx', ['supabase', ...a.map((x) => (win ? kabukTirnak(x) : x))], { cwd: kok, env, shell: win, ...opts });
}
