import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { rastgeleEposta, sql } from "./yardimci.ts";

after(() => sql.end());

// Kurucu 30 Kasım: sağlayıcının gönderdiği ad ve profil fotoğrafı saklanmaz; 'dil' ve kimlik anahtarları kalır.
// Yalnız veritabanı: tetikleyici GoTrue'dan bağımsız, her ekleme ve güncellemede çalışır.
test("giriş meta verisinde ad ve fotoğraf kırpılır, dil kalır (ekleme ve güncelleme)", async () => {
  const id = randomUUID();
  const meta = { dil: "en", name: "Ad Soyad", full_name: "Ad Soyad", picture: "https://ornek/p.png", avatar_url: "https://ornek/a.png", sub: "g-1" };
  await sql`insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
            values (${id}, 'authenticated', 'authenticated', ${rastgeleEposta()}, ${sql.json(meta)}, now(), now())`;
  const [u] = await sql`select raw_user_meta_data m from auth.users where id = ${id}`;
  assert.equal(u.m.dil, "en");
  assert.equal(u.m.sub, "g-1");
  for (const k of ["name", "full_name", "picture", "avatar_url"]) assert.ok(!(k in u.m), `${k} kaldı`);

  await sql`update auth.users set raw_user_meta_data = raw_user_meta_data || '{"given_name":"Ad","dil":"tr"}'::jsonb where id = ${id}`;
  const [u2] = await sql`select raw_user_meta_data m from auth.users where id = ${id}`;
  assert.equal(u2.m.dil, "tr");
  assert.ok(!("given_name" in u2.m));

  await sql`insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
            values ('g-1', ${id}, ${sql.json({ sub: "g-1", email: "x@test.local", name: "Ad", picture: "x" })}, 'google', now(), now())`;
  const [k] = await sql`select identity_data d from auth.identities where user_id = ${id}`;
  assert.ok(!("name" in k.d) && !("picture" in k.d));
  assert.equal(k.d.sub, "g-1");
  await sql`delete from auth.users where id = ${id}`;
});
