// CI'da (GitHub Actions) kardeş depolar yok: bunlara bağlı testler atlanır; yerelde hepsi koşar.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const var_ = (...y) => y.every((p) => existsSync(resolve(import.meta.dirname, '../..', p)));
const NEDEN = 'kardeş depo yok (CI)';
export const harnessYok = !var_('harness/sablon/bin/hangi-ajan.mjs', 'harness/sablon/hooks/onay-kaydi.mjs', 'harness/cekirdek/hooks/onay-kaydi.mjs', 'harness-surum/v0.9.0/cekirdek/bin/hangi-ajan.mjs') && NEDEN;
export const kelimeYok = !var_('kelime/normal.mjs') && NEDEN;
