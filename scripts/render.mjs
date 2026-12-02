// Render sunucu yayını (kurucu 2 Aralık: Sticky Ten autoDeploy kapalı, sunucu yalnız yayinla.mjs'den, kapıdan geçen commit).
// Render API (https://api-docs.render.com, 2 Aralık doğrulandı): taban https://api.render.com/v1, Bearer anahtar.
//   GET  /services?name=<ad>                    → [{ service: { id: 'srv-…', name, autoDeploy, autoDeployTrigger } }]
//   POST /services/{id}/deploys {commitId}      → 201 deploy nesnesi | 202 (kuyrukta, gövde belgelenmemiş: listeden bulunur)
//   GET  /services/{id}/deploys?limit=N         → [{ deploy: { id, status, commit: { id }, createdAt, finishedAt } }]
//   GET  /services/{id}/deploys/{deployId}      → deploy nesnesi
// Durumlar: created, queued, build_in_progress, update_in_progress, pre_deploy_in_progress (sürüyor); live (bitti);
//   build_failed, update_failed, pre_deploy_failed, canceled, deactivated (başarısız: canlıya geçmedi ya da yerini başkası aldı).
// Bütün ağ çağrıları fetchFn ile enjekte edilir (testlerde sahte HTTP). Anahtar hiçbir iletide geçmez.
const TABAN = 'https://api.render.com/v1';
export const RENDER_BASARISIZ = ['build_failed', 'update_failed', 'pre_deploy_failed', 'canceled', 'deactivated'];

async function istek(fetchFn, anahtar, yol, govde) {
  const r = await fetchFn(TABAN + yol, {
    method: govde ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${anahtar}`, Accept: 'application/json', ...(govde ? { 'Content-Type': 'application/json' } : {}) },
    ...(govde ? { body: JSON.stringify(govde) } : {}),
  });
  if (!r.ok) throw new Error(`Render ${govde ? 'POST' : 'GET'} ${yol}: HTTP ${r.status}`);
  return r.status === 202 ? null : r.json().catch(() => null);
}

/** Servis kimliği: "srv-…" olduğu gibi, değilse adla aranır (birebir ad). Bulunamazsa hata. */
export async function renderServisId(servis, { anahtar, fetchFn = fetch }) {
  if (/^srv-[a-z0-9]+$/.test(servis)) return servis;
  const l = await istek(fetchFn, anahtar, `/services?name=${encodeURIComponent(servis)}&limit=20`);
  const s = (l ?? []).map((x) => x.service).find((x) => x?.name === servis);
  if (!s?.id) throw new Error(`Render servisi bulunamadı: ${servis}`);
  return s.id;
}

const deploylar = async (o, id, limit = 20) => ((await istek(o.fetchFn ?? fetch, o.anahtar, `/services/${id}/deploys?limit=${limit}`)) ?? []).map((x) => x.deploy).filter(Boolean);

/** Commit'i yayınlar ve live olana kadar yoklar. Başarısız durum ya da zaman aşımı → hata (iletide deploy kimliği ve durum).
 *  Döner { id, status, commit, finishedAt }. */
export async function renderYayinla({ id, commit, anahtar, fetchFn = fetch, aralik = 10e3, zamanAsimi = 15 * 60e3, bekle = (ms) => new Promise((s) => setTimeout(s, ms)), simdi = Date.now }) {
  const o = { anahtar, fetchFn };
  const bas = simdi();
  let d = await istek(fetchFn, anahtar, `/services/${id}/deploys`, { commitId: commit, clearCache: 'do_not_clear' });
  // 202: kuyrukta, gövde yok → en yeni, bu commit'li deploy
  if (!d?.id) d = (await deploylar(o, id)).find((x) => x.commit?.id === commit);
  if (!d?.id) throw new Error(`Render: ${commit.slice(0, 7)} için deploy oluşturulmadı`);
  for (;;) {
    if (d.status === 'live') return { id: d.id, status: d.status, commit: d.commit?.id ?? commit, finishedAt: d.finishedAt ?? null };
    if (RENDER_BASARISIZ.includes(d.status)) throw new Error(`Render deploy ${d.id} ${d.status} (commit ${commit.slice(0, 7)})`);
    if (simdi() - bas > zamanAsimi) throw new Error(`Render deploy ${d.id} ${Math.round(zamanAsimi / 6e4)} dk içinde live olmadı (son durum ${d.status})`);
    await bekle(aralik);
    d = await istek(fetchFn, anahtar, `/services/${id}/deploys/${d.id}`);
  }
}

/** Yarım işlemde Render'ın canlı durumu: 'hedef' (live deploy'un commit'i hedef) | 'basladi-degil' (live hedef değil ve işlemden
 *  sonra hedef commit için sürmekte olan deploy yok; başarısız biten deploy canlıya geçmediği için yeniden denenebilir) |
 *  'suruyor' (hedef deploy hâlâ sürüyor: belirsiz) | 'okunamadi'. */
export async function renderDurum({ servis, commit, baslangic, anahtar, fetchFn = fetch }) {
  try {
    const id = await renderServisId(servis, { anahtar, fetchFn });
    const l = await deploylar({ anahtar, fetchFn }, id);
    if (l.find((x) => x.status === 'live')?.commit?.id === commit) return 'hedef';
    const bas = Date.parse(baslangic);
    const sonra = l.filter((x) => x.commit?.id === commit && !(Date.parse(x.createdAt) < bas));
    return sonra.some((x) => x.status !== 'live' && !RENDER_BASARISIZ.includes(x.status)) ? 'suruyor' : 'basladi-degil';
  } catch { return 'okunamadi'; }
}
