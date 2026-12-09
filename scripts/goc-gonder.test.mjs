import { test } from 'node:test';
import { harnessYok } from './kardes.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { bekleyenler, gerekenAjanlar, gocKapisi } from './goc-gonder.mjs';
import { canliyaKirli, kirliYollar } from './ajan-kapisi.mjs';

test('gereken ajanlar: her göçte güvenlik, puan/lig/sıralama göçünde puan-hakemi', () => {
  assert.deepEqual(gerekenAjanlar([{ ad: '8800_hesap.sql', icerik: 'alter table hesap add column x int;' }]), ['guvenlik-denetcisi']);
  assert.deepEqual(gerekenAjanlar([{ ad: '8800_x.sql', icerik: 'create function submit_score()' }]), ['guvenlik-denetcisi', 'puan-hakemi']);
  assert.deepEqual(gerekenAjanlar([{ ad: '8810_lig_kapisi.sql', icerik: '' }]), ['guvenlik-denetcisi', 'puan-hakemi']);
  assert.deepEqual(gerekenAjanlar([{ ad: '8800_x.sql', icerik: 'eligible religion' }]), ['guvenlik-denetcisi']);
});

test('dry-run çıktısından bekleyen göçler', () => {
  assert.deepEqual(bekleyenler('Would push these migrations:\n • 20261130080000_puan.sql\n • 8800_lig.sql\n'), ['20261130080000_puan.sql', '8800_lig.sql']);
  assert.deepEqual(bekleyenler('Remote database is up to date.'), []);
});

test('göç kapısı: engelleyici.json yok/bozuk → engel (fail-closed, v0.30.0); ONAY ağacından sonra göç değişirse geçersiz', { skip: harnessYok }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'goc-'));
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  mkdirSync(join(d, 'supabase/migrations'), { recursive: true });
  writeFileSync(join(d, 'supabase/migrations/8800_hesap.sql'), 'select 1;'); git('add', '.'); git('commit', '-qm', '1');
  const l = join(d, 'liste.json'); writeFileSync(l, JSON.stringify({ oyunlar: [{ oyun: 'x', klasor: d, koruma: 'gecis-bekliyor' }] }));
  const gk = (dosyalar) => gocKapisi(d, dosyalar, { liste: l });
  let k = await gk(['8800_hesap.sql']);
  assert.equal(k.kurulumEksik, true); assert.match(k.engel[0], /engelleyici\.json yok ya da bozuk/);
  mkdirSync(join(d, '.harness'));
  writeFileSync(join(d, '.harness/engelleyici.json'), '{bozuk');
  assert.equal((await gk(['8800_hesap.sql'])).kurulumEksik, true);
  writeFileSync(join(d, '.harness/engelleyici.json'), JSON.stringify({ engelleyici: ['guvenlik-denetcisi', 'puan-hakemi'] }));
  k = await gk(['8800_hesap.sql']);
  assert.equal(k.kurulumEksik, undefined);
  assert.deepEqual(k.engel, ['guvenlik-denetcisi: kayıt yok']);
  const agac = git('rev-parse', 'HEAD^{tree}').stdout.trim();
  const kayit = (o) => writeFileSync(join(d, '.harness/onaylar.jsonl'), JSON.stringify({ zaman: '2026-11-30T03:00:00Z', ajan: 'guvenlik-denetcisi', head: 'x', agac, kip: 'is', ...o }) + '\n');
  kayit({ karar: 'ONAY' });
  k = await gk(['8800_hesap.sql']);
  assert.deepEqual(k.engel, []);
  kayit({ karar: 'ONAY', kip: 'genel' });
  assert.deepEqual((await gk(['8800_hesap.sql'])).engel, ['guvenlik-denetcisi: kayıt yok']);
  kayit({ karar: 'ONAY' });
  writeFileSync(join(d, 'supabase/migrations/8800_hesap.sql'), 'select 2;');
  k = await gk(['8800_hesap.sql']);
  assert.match(k.engel[0], /ONAY sonrasında/);
});

test('göç değişmezliği: gönderilmiş göçün içeriği değiştiyse yakalanır', async () => {
  const { degisenGocler } = await import('./goc-gonder.mjs');
  const satirlar = [
    { tur: 'goc', sonuc: 'gonderildi', dosyaOzet: { '8800_a.sql': 'h1', '8810_b.sql': 'h2' } },
    { sonuc: 'yayinda', dosyaOzet: { '8820_c.sql': 'x' } }, // göç satırı değil
    { tur: 'goc', sonuc: 'hata', dosyaOzet: { '8830_d.sql': 'h4' } }, // hata satırında yalnız uygulanmış göçler
  ];
  assert.deepEqual(degisenGocler(satirlar, { '8800_a.sql': 'h1', '8810_b.sql': 'h2', '8820_c.sql': 'y', '8840_yeni.sql': 'z' }), []);
  assert.deepEqual(degisenGocler(satirlar, { '8800_a.sql': 'h1', '8810_b.sql': 'DEGISTI', '8830_d.sql': 'h5' }), ['8810_b.sql', '8830_d.sql']);
});

test('yıkıcı tarama: yorum ve COMMENT ON dizesi hariç; üst düzey ve DO gövdesi yıkıcı; işlev gövdesi ve cron argümanı uyarı', async () => {
  const { yikiciTara } = await import('./goc-gonder.mjs');
  const satir = (s) => yikiciTara(s).yikici.map((b) => b.satir);
  const govde = (s) => yikiciTara(s).govde.map((b) => b.satir);
  assert.deepEqual(satir("-- drop table x;\n/* truncate y; /* iç */ delete from z */\ncomment on table a is 'drop table b';\nselect 1;"), []);
  assert.deepEqual(satir("select 1;\nDROP TABLE x;\nalter table y drop column c;\ntruncate z;\ndelete from w where id = 1;\nalter table q rename to r;"), [2, 3, 4, 5, 6]);
  assert.deepEqual(satir("do $$ begin\n  execute format('drop table %I', t);\nend $$;"), [2]);
  const cron = "select cron.schedule('j', '* * * * *',\n  'delete from ortak.x');\nselect cron.schedule('k', '* * * * *', $$\ntruncate t$$);";
  assert.deepEqual([satir(cron), govde(cron)], [[], [2, 4]]);
  const fn = "create function f() returns void language plpgsql as $f$\nbegin delete from t; end $f$;";
  assert.deepEqual([satir(fn), govde(fn)], [[], [2]]);
  // Tek tırnaklı işlev gövdesi gövdedir; üst düzey başka çağrı argümanındaki dize göç anında çalışabilir: yıkıcı.
  const tek = "create or replace function f() returns void as\n'delete from t' language sql;\nselect calistir('drop table x');";
  assert.deepEqual([satir(tek), govde(tek)], [[3], [2]]);
  // DO içinde iç içe etiket de göç anında çalışır.
  assert.deepEqual(satir("DO $d$ begin\n  execute $q$truncate t$q$;\nend $d$;"), [2]);
  assert.deepEqual(satir("comment on column t.c is E'it\\'s drop table x';\nselect drop_rate, renamed from t;"), []);
});

test('yıkıcı tarama: aynı dosyada yeniden yaratılan DROP FUNCTION/POLICY uyarı; CASCADE ve yeniden yaratılmayan yıkıcı', async () => {
  const { yikiciTara } = await import('./goc-gonder.mjs');
  const f = "drop function if exists public.f(int);\ncreate or replace function public.f(int, text) returns int as $$ select 1 $$ language sql;";
  assert.deepEqual(yikiciTara(f), { yikici: [], yenidenTanim: [{ satir: 1, ifade: 'drop function if exists public.f(int);' }], govde: [], ustune: [] });
  assert.equal(yikiciTara('drop policy if exists "skor oku" on t;\ncreate policy "skor oku" on t for select using (true);').yenidenTanim.length, 1);
  assert.equal(yikiciTara('drop function f() cascade;\ncreate function f() returns int as $$ select 1 $$ language sql;').yikici.length, 1);
  assert.equal(yikiciTara('create function f() returns int as $$ select 1 $$ language sql;\ndrop function f();').yikici.length, 1); // önce yaratılıp sonra düşürülen
  assert.equal(yikiciTara('drop function a(), b();\ncreate function a() returns int as $$ select 1 $$ language sql;').yikici.length, 1); // b yeniden yaratılmıyor
});

test('fail-closed gövde sınıflaması: DO LANGUAGE, yorumla/tanımlayıcıyla kandırma, cron dışı argüman, tanımla+çağır', async () => {
  const { yikiciTara } = await import('./goc-gonder.mjs');
  const yg = (s) => { const r = yikiciTara(s); return [r.yikici.map((b) => b.satir), r.govde.map((b) => b.satir)]; };
  assert.deepEqual(yg('DO LANGUAGE plpgsql $$\nbegin truncate t; end $$;'), [[2], []]); // LANGUAGE önce
  assert.deepEqual(yg('DO $$\nbegin truncate t; end $$ LANGUAGE plpgsql;'), [[2], []]); // LANGUAGE sonra
  assert.deepEqual(yg('/* create function x() as */ select $$\ndrop table t$$;'), [[2], []]); // yorumda sahte bağlam
  assert.deepEqual(yg("select 'x;create function f() as', $$\ndrop table t$$;"), [[2], []]); // dizede sahte bağlam ve ;
  assert.deepEqual(yg('select x from "create function f() as" where y = $$\ndrop table t$$;'), [[2], []]); // tanımlayıcıda
  assert.deepEqual(yg('select "cron.schedule("(\'\ndrop table t\');'), [[2], []]);
  // cron: yalnız tek, ifade başındaki select cron.schedule( çağrısının doğrudan argümanı gövdedir.
  assert.deepEqual(yg("select cron.schedule('a', '* * * * *', '\ndelete from t');"), [[], [2]]);
  assert.deepEqual(yg("select cron.schedule('a', '* * * * *', calistir($$\ndrop table t$$));"), [[2], []]); // iç içe çağrı
  assert.deepEqual(yg("select cron.schedule('a', '* * * * *', 'x'), calistir('\ndrop table t');"), [[2], []]); // kapandıktan sonra
  assert.deepEqual(yg("select cron.schedule('a', '* * * * *', 'x'), cron.schedule('b', '* * * * *', '\ndrop table t');"), [[2], []]); // birden çok
  // Tanımla+çağır: aynı göçte doğrudan çağrılan işlevin gövdesi yıkıcı; grant/trigger bağlama çağrı değil.
  const f = 'create function ortak.f() returns void as $$\ndelete from t $$ language sql;\n';
  assert.deepEqual(yg(f + 'select ortak.f();'), [[2], []]);
  assert.deepEqual(yg(f + 'do $$ begin perform ortak.f(); end $$;'), [[2], []]);
  assert.deepEqual(yg(f + 'alter table a alter column c set default ortak.f();'), [[2], []]); // ALTER TABLE içinde çağrı
  assert.deepEqual(yg(f + 'grant execute on function x.g(), ortak.f() to y;\nalter function ortak.f() owner to z;\n'
    + 'create trigger tr after insert on a for each row execute function ortak.f();'), [[], [2]]);
  assert.match(yikiciTara(f + 'select ortak.f();').yikici[0].ifade, /gövdesi bu göçte çağrılan ortak\.f/);
});

test('yeniden tanım: dize ya da gövdedeki CREATE sayılmaz; İ içeren gövdeden sonra indeksler kaymaz', async () => {
  const { yikiciTara } = await import('./goc-gonder.mjs');
  assert.equal(yikiciTara("drop function f();\nselect 'create function f() returns int';").yikici.length, 1);
  assert.equal(yikiciTara('drop function f();\ndo $$ begin execute $q$create function f() returns int as $b$ select 1 $b$ language sql$q$; end $$;').yikici.length, 1);
  const s = "create function k(n text) returns text language sql as $$ select translate(n, 'İIı', 'iii') $$;\n"
    + 'drop policy if exists "p" on a.t;\ncreate policy "p" on a.t for select using (true);';
  assert.deepEqual([yikiciTara(s).yikici.length, yikiciTara(s).yenidenTanim.length], [0, 1]);
});

test('yeniden tanım: POLICY/TRIGGER ad ve hedef tablo (nitelik dahil) eşleşmeli', async () => {
  const { yikiciTara } = await import('./goc-gonder.mjs');
  const yt = (s) => [yikiciTara(s).yikici.length, yikiciTara(s).yenidenTanim.length];
  assert.deepEqual(yt('drop policy if exists "p" on a.t;\ncreate policy "p" on a.t for select using (true);'), [0, 1]);
  assert.deepEqual(yt('drop policy if exists "p" on a.t;\ncreate policy "p" on b.t for select using (true);'), [1, 0]); // başka tablo
  assert.deepEqual(yt('drop policy if exists "p" on a.t;\ncreate policy "p" on t for select using (true);'), [1, 0]); // nitelik uyuşmuyor
  assert.deepEqual(yt('drop trigger if exists tr on a.t;\ncreate trigger tr before insert on a.t for each row execute function f();'), [0, 1]);
  assert.deepEqual(yt('drop trigger if exists tr on a.t;\ncreate trigger tr before update of c on a.u for each row execute function f();'), [1, 0]);
});

test('TOCTOU: taranan bekleyen liste ve özetler push öncesiyle aynı olmalı', async () => {
  const { gocFarki } = await import('./goc-gonder.mjs');
  const t = { dosyalar: ['8900_a.sql'], ozet: { '8900_a.sql': 'h1' } };
  assert.deepEqual(gocFarki(t, { dosyalar: ['8900_a.sql'], ozet: { '8900_a.sql': 'h1', '8800_eski.sql': 'x' } }), []);
  assert.deepEqual(gocFarki(t, { dosyalar: ['8900_a.sql'], ozet: { '8900_a.sql': 'h2' } }), ['8900_a.sql içeriği değişti']);
  assert.match(gocFarki(t, { dosyalar: ['8900_a.sql', '8910_b.sql'], ozet: { '8900_a.sql': 'h1' } })[0], /bekleyen liste değişti/);
});

test('yıkıcı tarama gerçek göçlerde: tablo düşürme, RENAME, dinamik DELETE yakalanır; sezgi DROP+CREATE yeniden tanım', async () => {
  const { yikiciTara } = await import('./goc-gonder.mjs');
  const { readFileSync } = await import('node:fs');
  const oku = (ad) => yikiciTara(readFileSync(new URL(`../supabase/migrations/${ad}`, import.meta.url), 'utf8'));
  assert.deepEqual(oku('20261123008390_bg_level_puzzles_dusur.sql').yikici.map((b) => b.satir), [4, 5]);
  assert.match(oku('20261125008460_devir_makbuzu.sql').yenidenTanim[0].ifade, /rename to hesap_devral_ic/); // v0.30.4: aynı adla yeniden yaratılıyor
  const halka = oku('20261113000200_halka_baslangic.sql');
  assert.ok(halka.govde.some((b) => b.satir === 283 && /execute format\('delete/.test(b.ifade))); // tetik işlevi gövdesi
  assert.deepEqual(oku('20261120001800_gunluk_hesapla.sql').yikici.map((b) => b.satir), [74, 75]); // üst düzey DELETE
  assert.ok(oku('20261113000100_ortak_siralama.sql').govde.some((b) => /delete from ortak\.hiz_sinirlari/.test(b.ifade))); // cron
  assert.ok(halka.yenidenTanim.some((b) => /drop policy if exists "profil oku"/.test(b.ifade)));
  const sezgi = oku('20261114000100_sezgi.sql');
  assert.ok(sezgi.yenidenTanim.some((b) => b.satir === 926));
  assert.ok(sezgi.yikici.some((b) => /drop index sezgi\.daily_puzzles_race_day/.test(b.ifade)));
});

test('yıkıcı kapı: canlıda durur, yalnız yikici-goc geçer; testte uyarı; yedek yaşı', async () => {
  const { yikiciKapisi, yedekYasi } = await import('./goc-gonder.mjs');
  const g = [{ ad: '8900_x.sql', icerik: 'drop table t;' }];
  assert.match(yikiciKapisi(g, 'canli', null).dur, /8900_x\.sql:1 drop table t;[^]*--tur yikici-goc/);
  assert.match(yikiciKapisi(g, 'canli', { tur: 'risk-kabul', gerekce: 'x' }).dur, /yikici-goc/);
  assert.deepEqual([yikiciKapisi(g, 'canli', { tur: 'yikici-goc', gerekce: 'x' })].map((k) => [k.dur, k.gecildi]), [[null, true]]);
  const t = yikiciKapisi(g, 'test', null);
  assert.equal(t.dur, null); assert.match(t.uyari[0], /test: yalnız uyarı/);
  assert.deepEqual(yikiciKapisi([{ ad: 'a.sql', icerik: 'select 1;' }], 'canli', null), { yikici: [], yikiciGovde: [], uyari: [], dur: null, gecildi: false });
  const gv = yikiciKapisi([{ ad: 'b.sql', icerik: 'create function f() returns void as $$ delete from t $$ language sql;' }], 'canli', null);
  assert.deepEqual([gv.dur, gv.yikiciGovde.length], [null, 1]); assert.match(gv.uyari[0], /gövdede silme/);
  const simdi = Date.UTC(2026, 11, 2, 10, 0, 0);
  assert.equal(yedekYasi('/c/Users/u/.oyun-ortak/yedek/canli/20261202T093000Z\n', simdi), 30);
  assert.equal(yedekYasi('', simdi), Infinity);
});

test("v0.30.4 WHERE'siz UPDATE ve ALTER COLUMN TYPE yıkıcı; on/for/grant/do update değil", async () => {
  const { yikiciTara } = await import('./goc-gonder.mjs');
  const y = (s) => yikiciTara(s).yikici.map((b) => b.satir);
  assert.deepEqual(y('select 1;\nupdate t set a = 1;\nupdate t set a = 2 where id = 3;\nUPDATE "T" SET a = 1\n;'), [2, 4]);
  assert.deepEqual(y('do $$ begin\n  update t set a = 1;\nend $$;'), [2]);
  assert.deepEqual(y('with x as (select 1)\nupdate t set a = 1;'), [2]);
  assert.deepEqual(y('create policy p on t for update using (true);\ngrant select, update on t to r;\n'
    + 'alter table a add constraint f foreign key (b) references c(d) on update cascade;\n'
    + 'insert into t values (1) on conflict (id) do update set a = 1;\nselect * from t for update;\n'
    + 'create trigger tr before insert or update on t for each row execute function f();'), []);
  assert.deepEqual(yikiciTara('create function f() returns void as $$\nupdate t set a = 1 $$ language sql;').govde.map((b) => b.satir), [2]);
  assert.deepEqual(y("alter table t alter column c type bigint;\nalter table t alter c set data type text;\nalter type e add value 'x';\nalter table t alter column c set not null;"), [1, 2]);
});

test('v0.30.4 yeniden tanım: DROP/ADD CONSTRAINT aynı tablo+ad, MATERIALIZED VIEW, ALTER FUNCTION RENAME + CREATE uyarı', async () => {
  const { yikiciTara } = await import('./goc-gonder.mjs');
  const yt = (s) => [yikiciTara(s).yikici.length, yikiciTara(s).yenidenTanim.length];
  assert.deepEqual(yt('alter table a.t drop constraint if exists c;\nalter table a.t add constraint c check (x > 0);'), [0, 1]);
  assert.deepEqual(yt('alter table a.t drop constraint c, add constraint c check (x > 0);'), [0, 1]); // aynı ifade
  assert.deepEqual(yt('alter table a.t drop constraint c;\nalter table a.u add constraint c check (x > 0);'), [1, 0]); // başka tablo
  assert.deepEqual(yt('alter table a.t drop constraint c;\nalter table a.t add constraint d check (x > 0);'), [1, 0]); // başka ad
  assert.deepEqual(yt('alter table a.t drop constraint c cascade;\nalter table a.t add constraint c check (x > 0);'), [1, 0]);
  assert.deepEqual(yt("alter table a.t drop constraint c;\nselect 'alter table a.t add constraint c';"), [1, 0]); // dizede sayılmaz
  assert.deepEqual(yt('drop materialized view s.v, s.w;\ncreate materialized view s.v as select 1;\ncreate materialized view s.w as select 2;'), [0, 1]);
  assert.deepEqual(yt('drop materialized view s.v;\ncreate view s.v as select 1;'), [1, 0]); // tür farklı
  assert.deepEqual(yt('alter function o.f(text) rename to f_ic;\ncreate function o.f(p text) returns int as $$ select 1 $$ language sql;'), [0, 1]);
  assert.deepEqual(yt('alter function o.f(text) rename to f_ic;'), [1, 0]); // yeniden yaratılmıyor
  assert.deepEqual(yt('alter table o.t rename to u;\ncreate table o.t (id int);'), [1, 0]); // tablo adı değişikliği yıkıcı kalır
});

test('yikiciTara: MERGE ve ON CONFLICT DO UPDATE üzerine yazma uyarısı (yıkıcı değil); DO NOTHING ve gövde içi sayılmaz', async () => {
  const { yikiciTara } = await import('./goc-gonder.mjs');
  const t = yikiciTara("insert into a values (1) on conflict (id) do update set x = 1;\nmerge into b using c on b.id = c.id when matched then update set y = 1;\ninsert into d values (2) on conflict do nothing;\ncreate function f() returns void language sql as $$ insert into e values (1) on conflict (id) do update set z = 1 $$;");
  assert.deepEqual(t.ustune.map((x) => x.satir), [1, 2]);
  assert.equal(t.yikici.length, 0);
});

test('OO-2: commit edilmemiş göç canlıya gitmez, teste gider; göç dışı kirlilik sayılmaz; git hatası kirli sayılır', () => {
  const d = mkdtempSync(join(tmpdir(), 'gk-')), yok = mkdtempSync(join(tmpdir(), 'gk-yok-'));
  const kirliGoc = (k) => kirliYollar(k, ['supabase/migrations']);
  try {
    const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
    git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't'); git('config', 'commit.gpgsign', 'false');
    mkdirSync(join(d, 'supabase/migrations'), { recursive: true });
    writeFileSync(join(d, 'supabase/migrations/8800_a.sql'), 'select 1;'); git('add', '.'); git('commit', '-qm', '1');
    assert.equal(kirliGoc(d), false);
    writeFileSync(join(d, 'README.md'), 'x');
    assert.equal(kirliGoc(d), false);
    writeFileSync(join(d, 'supabase/migrations/8800_a.sql'), 'select 2;');
    assert.equal(kirliGoc(d), true);
    git('checkout', '--', 'supabase/migrations/8800_a.sql');
    writeFileSync(join(d, 'supabase/migrations/8810_yeni.sql'), 'select 3;');
    assert.equal(kirliGoc(d), true);
    assert.equal(kirliGoc(yok), true); // git deposu değil: fail-closed
    assert.equal(canliyaKirli('canli', true), true);
    assert.equal(canliyaKirli('test', true), false);
    assert.equal(canliyaKirli('canli', false), false);
  } finally { rmSync(d, { recursive: true, force: true }); rmSync(yok, { recursive: true, force: true }); }
});
