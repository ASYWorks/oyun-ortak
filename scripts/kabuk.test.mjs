import test from 'node:test';
import assert from 'node:assert/strict';
import { kabukTirnak } from './kabuk.mjs';

const bs = String.fromCharCode(92);
test('kabukTirnak: düz argüman aynen, boşluklu tırnaklı, sondaki ters bölü ikilenir, yasak karakter atar', () => {
  assert.equal(kabukTirnak('--remote=abc'), '--remote=abc');
  assert.equal(kabukTirnak('C:/a b/c'), '"C:/a b/c"');
  assert.equal(kabukTirnak(`C:${bs}a b${bs}`), `"C:${bs}a b${bs}${bs}"`);
  for (const k of ['a"b', 'a%b', 'a&b', 'a|b', 'a^b', 'a<b', 'a>b', 'a!b', 'a\rb', 'a\nb']) assert.throws(() => kabukTirnak(k));
});
