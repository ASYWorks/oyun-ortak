import { test } from 'node:test';
import assert from 'node:assert/strict';
import { denetle, ASGARI_HEDEF_API } from './mobil-kontrol.mjs';

const IZ = Array(32).fill('AB').join(':');
const temel = {
  'android/app/build.gradle': `applicationId "com.asyworks.x"\ntargetSdkVersion rootProject.ext.targetSdkVersion\nversionCode((System.getenv("VERSION_CODE") ?: "1") as Integer)\nsigningConfig signingConfigs.release`,
  'android/variables.gradle': `targetSdkVersion = ${ASGARI_HEDEF_API}`,
  'codemagic.yaml': 'android_signing:\nLAST=$(google-play get-latest-build-number)\nexport VERSION_CODE=$((LAST + 1))\nios_signing:\n distribution_type: app_store\nget-latest-testflight-build-number',
  'twa/twa-manifest.json': JSON.stringify({ packageId: 'com.asyworks.x', appVersionCode: 2, signingKey: { path: 'C:/k/x-imza/upload.jks' }, fingerprints: [] }),
  'public/.well-known/assetlinks.json': JSON.stringify([{ target: { namespace: 'android_app', package_name: 'com.asyworks.x', sha256_cert_fingerprints: [IZ] } }]),
};
const kos = (deg = {}, ek = {}) => denetle({ dosya: (y) => ({ ...temel, ...deg })[y] ?? null, varMi: () => true, yedekBetigi: '# IMZA_YEDEGI', ...ek });
const durdu = (s) => s.filter((x) => x.durum === 'durdu').map((x) => x.ne);

test('temiz yapılandırma: durdu yok', () => {
  assert.deepEqual(durdu(kos()), []);
});

test('hedef API asgarinin altında: durdu', () => {
  assert.match(durdu(kos({ 'android/variables.gradle': 'targetSdkVersion = 34' }))[0], /hedef API 34/);
});

test('elle versionCode önceki etiketten büyük değilse durdu; otomatik değilse codemagic denetlenir', () => {
  const g = temel['android/app/build.gradle'].replace(/versionCode\(.*\n/, 'versionCode 5\n');
  assert.match(durdu(kos({ 'android/app/build.gradle': g }, { etiketteki: (o) => (o === 'android-' ? 'versionCode 5' : null) }))[0], /versionCode 5/);
  assert.deepEqual(durdu(kos({ 'android/app/build.gradle': g }, { etiketteki: (o) => (o === 'android-' ? 'versionCode 4' : null) })), []);
  assert.match(durdu(kos({ 'codemagic.yaml': 'android_signing:' }))[0], /son numara/);
});

test('TWA appVersionCode artmamışsa durdu', () => {
  const s = kos({}, { etiketteki: (o) => (o === 'twa-' ? JSON.stringify({ appVersionCode: 2 }) : null) });
  assert.match(durdu(s)[0], /TWA appVersionCode 2/);
});

test('assetlinks: paket yok ya da parmak izi bozuksa durdu', () => {
  const bozuk = JSON.stringify([{ target: { namespace: 'android_app', package_name: 'com.asyworks.x', sha256_cert_fingerprints: ['xx'] } }]);
  assert.match(durdu(kos({ 'public/.well-known/assetlinks.json': bozuk }))[0], /parmak izi/);
  const baska = JSON.stringify([{ target: { namespace: 'android_app', package_name: 'com.baska', sha256_cert_fingerprints: [IZ] } }]);
  assert.match(durdu(kos({ 'public/.well-known/assetlinks.json': baska }))[0], /com\.asyworks\.x/);
});

test('imza anahtarı makine dışı yedekte değilse ya da yoksa uyarı (durdurmaz, içerik okunmaz)', () => {
  const s = kos({}, { yedekBetigi: 'yalniz veritabani', varMi: () => false });
  const u = s.filter((x) => x.durum === 'uyari').map((x) => x.ne).join('\n');
  assert.match(u, /yerinde yok/);
  assert.match(u, /makine dışı yedekte değil/);
  assert.deepEqual(durdu(s), []);
});
