// Render yayını ve yarım işlem bileşeni (2 Aralık). Sahte HTTP; gerçek ağ yok.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderDurum, renderServisId, renderYayinla } from './render.mjs';
import { yarimDurum, yarimKarar } from './islem.mjs';

const C = 'a'.repeat(40), ESKI = 'b'.repeat(40);
const yanit = (status, govde) => ({ ok: status < 400, status, json: async () => govde });
/** Yol → yanıt listesi (sırayla tüketilir, son kalır). Çağrılar kaydedilir. */
function sahte(tablo) {
  const cagri = [];
  const f = async (url, o = {}) => {
    const yol = url.replace('https://api.render.com/v1', '');
    cagri.push({ yol, method: o.method, govde: o.body ? JSON.parse(o.body) : null, yetki: o.headers?.Authorization });
    const k = Object.keys(tablo).find((x) => yol.startsWith(x) && (x.endsWith('?') || !yol.slice(x.length).startsWith('/')));
    if (!k) return yanit(404, {});
    const l = tablo[k];
    return l.length > 1 ? l.shift() : l[0];
  };
  return { f, cagri };
}
const dep = (id, status, commit = C, createdAt = '2026-12-02T10:00:00Z') => ({ id, status, commit: { id: commit }, createdAt });

test('renderServisId: srv- olduğu gibi, ad birebir eşleşir, yoksa hata', async () => {
  assert.equal(await renderServisId('srv-abc1', { anahtar: 'k', fetchFn: async () => { throw new Error('ağ'); } }), 'srv-abc1');
  const { f } = sahte({ '/services?': [yanit(200, [{ service: { id: 'srv-x', name: 'sticky-ten-eu-eski' } }, { service: { id: 'srv-y', name: 'sticky-ten-eu' } }])] });
  assert.equal(await renderServisId('sticky-ten-eu', { anahtar: 'k', fetchFn: f }), 'srv-y');
  await assert.rejects(renderServisId('yok', { anahtar: 'k', fetchFn: f }), /bulunamadı/);
});

test('renderYayinla: commitId gönderir, live olana kadar yoklar', async () => {
  const { f, cagri } = sahte({
    '/services/srv-y/deploys': [yanit(201, dep('dep-1', 'created'))],
    '/services/srv-y/deploys/dep-1': [yanit(200, dep('dep-1', 'build_in_progress')), yanit(200, dep('dep-1', 'update_in_progress')), yanit(200, { ...dep('dep-1', 'live'), finishedAt: 'z' })],
  });
  const r = await renderYayinla({ id: 'srv-y', commit: C, anahtar: 'k', fetchFn: f, bekle: async () => {} });
  assert.deepEqual(r, { id: 'dep-1', status: 'live', commit: C, finishedAt: 'z' });
  assert.equal(cagri[0].method, 'POST'); assert.deepEqual(cagri[0].govde, { commitId: C, clearCache: 'do_not_clear' });
  assert.equal(cagri[0].yetki, 'Bearer k'); assert.equal(cagri.length, 4);
});

test('renderYayinla: 202 → listeden bulunur; başarısız durum ve zaman aşımı hata, iletide anahtar yok', async () => {
  let s = sahte({ '/services/srv-y/deploys?': [yanit(200, [{ deploy: dep('dep-0', 'live', ESKI) }, { deploy: dep('dep-2', 'queued') }])],
    '/services/srv-y/deploys': [yanit(202, null)], '/services/srv-y/deploys/dep-2': [yanit(200, dep('dep-2', 'build_failed'))] });
  await assert.rejects(renderYayinla({ id: 'srv-y', commit: C, anahtar: 'GIZLI-ANAHTAR', fetchFn: s.f, bekle: async () => {} }),
    (e) => /dep-2 build_failed/.test(e.message) && !e.message.includes('GIZLI'));
  for (const d of ['update_failed', 'canceled']) {
    s = sahte({ '/services/srv-y/deploys': [yanit(201, dep('dep-3', d))] });
    await assert.rejects(renderYayinla({ id: 'srv-y', commit: C, anahtar: 'k', fetchFn: s.f }), new RegExp(d));
  }
  let t = 0;
  s = sahte({ '/services/srv-y/deploys': [yanit(201, dep('dep-4', 'build_in_progress'))], '/services/srv-y/deploys/dep-4': [yanit(200, dep('dep-4', 'build_in_progress'))] });
  await assert.rejects(renderYayinla({ id: 'srv-y', commit: C, anahtar: 'k', fetchFn: s.f, bekle: async () => {}, simdi: () => (t += 60e3) }), /live olmadı/);
  s = sahte({ '/services/srv-y/deploys': [yanit(409, {})] });
  await assert.rejects(renderYayinla({ id: 'srv-y', commit: C, anahtar: 'k', fetchFn: s.f }), /HTTP 409/);
});

test('renderDurum + yarım işlem tablosu: hedef → tamam, başlamadı → yeniden, sürüyor/okunamadı/kısmi → dur', async () => {
  const durum = (liste) => renderDurum({ servis: 'srv-y', commit: C, baslangic: '2026-12-02T09:00:00Z', anahtar: 'k',
    fetchFn: sahte({ '/services/srv-y/deploys?': [yanit(200, liste.map((deploy) => ({ deploy })))] }).f });
  assert.equal(await durum([dep('d1', 'live')]), 'hedef');
  assert.equal(await durum([dep('d0', 'live', ESKI)]), 'basladi-degil');
  assert.equal(await durum([dep('d1', 'build_failed'), dep('d0', 'live', ESKI)]), 'basladi-degil');
  assert.equal(await durum([dep('d1', 'build_in_progress'), dep('d0', 'live', ESKI)]), 'suruyor');
  // işlemden önce başlamış (ör. eski autoDeploy) hedef deploy bu işlemin sayılmaz
  assert.equal(await durum([dep('d1', 'build_in_progress', C, '2026-12-02T08:00:00Z'), dep('d0', 'live', ESKI)]), 'basladi-degil');
  assert.equal(await renderDurum({ servis: 'srv-y', commit: C, baslangic: 'x', anahtar: 'k', fetchFn: async () => { throw new Error('ağ'); } }), 'okunamadi');

  const yarim = { islem: 'i1', zaman: '2026-12-02T09:00:00Z', tur: 'yayin-ilerleme', adimlar: ['denetim', 'pages', 'dogrulama'], basliyor: 'render',
    hedef: { commit: C }, onceki: { commit: ESKI } };
  const karar = async (r, pages = 'hedef') => yarimKarar({ ...(await yarimDurum({ yarim, renderSorgu: async () => r })), pages }).karar;
  assert.equal(await karar('hedef'), 'tamam');
  assert.equal(await karar('basladi-degil', 'hedef-degil'), 'yeniden');
  assert.equal(await karar('basladi-degil'), 'dur'); // Pages hedefte, sunucu eski: kısmi
  assert.equal(await karar('suruyor'), 'dur');
  assert.equal(await karar('okunamadi'), 'dur');
  // hedef commit önceki yayınla aynı: Render ayırt edilemez, tamam sayılmaz
  const ayni = yarimKarar({ ...(await yarimDurum({ yarim: { ...yarim, onceki: { commit: C } }, renderSorgu: async () => 'hedef' })), pages: 'hedef' });
  assert.equal(ayni.karar, 'yeniden'); assert.equal(ayni.tablo.at(-1).durum, 'ayirt-edilemez');
  // Render yoksa tabloda bileşen yok (eski davranış)
  assert.equal(yarimKarar({ adimlar: ['pages'], pages: 'hedef' }).tablo.length, 1);
});
