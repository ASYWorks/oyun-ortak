-- Google/Apple girişinde sağlayıcının gönderdiği ad ve profil fotoğrafı saklanmaz (kurucu 30 Kasım: "1 kırpılsın").
-- Oyunlar bu alanları kullanmıyor (kişisel ad hiçbir yerde, A16); yalnız 'dil' ve kimlik/doğrulama anahtarları kalır.
-- auth.users.raw_user_meta_data ve auth.identities.identity_data'dan, ekleme ve güncellemede (her girişte sağlayıcı
-- yeniden yazar) kırpılır; mevcut kayıtlar bir kez temizlenir. Veri envanteri: "Ad ve profil fotoğrafı" satırı kalkar.

create or replace function ortak.saglayici_ad_kirp(m jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(m, '{}'::jsonb) - array['name','full_name','given_name','family_name','middle_name','nickname',
    'preferred_username','user_name','picture','avatar_url','slug','custom_claims']
$$;

create or replace function ortak.auth_ad_kirp_kullanici() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.raw_user_meta_data := ortak.saglayici_ad_kirp(new.raw_user_meta_data);
  return new;
end $$;

create or replace function ortak.auth_ad_kirp_kimlik() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.identity_data := ortak.saglayici_ad_kirp(new.identity_data);
  return new;
end $$;

revoke all on function ortak.saglayici_ad_kirp(jsonb), ortak.auth_ad_kirp_kullanici(), ortak.auth_ad_kirp_kimlik() from public, anon, authenticated;
grant execute on function ortak.saglayici_ad_kirp(jsonb), ortak.auth_ad_kirp_kullanici(), ortak.auth_ad_kirp_kimlik() to supabase_auth_admin;
grant usage on schema ortak to supabase_auth_admin;

drop trigger if exists ortak_ad_kirp on auth.users;
create trigger ortak_ad_kirp before insert or update of raw_user_meta_data on auth.users
  for each row execute function ortak.auth_ad_kirp_kullanici();

drop trigger if exists ortak_ad_kirp on auth.identities;
create trigger ortak_ad_kirp before insert or update of identity_data on auth.identities
  for each row execute function ortak.auth_ad_kirp_kimlik();

-- Mevcut kayıtlar (canlıda 3, testte 1 hesap; kurucu onayı 30 Kasım).
update auth.users set raw_user_meta_data = ortak.saglayici_ad_kirp(raw_user_meta_data)
  where raw_user_meta_data ?| array['name','full_name','given_name','family_name','middle_name','nickname','preferred_username','user_name','picture','avatar_url','slug','custom_claims'];
update auth.identities set identity_data = ortak.saglayici_ad_kirp(identity_data)
  where identity_data ?| array['name','full_name','given_name','family_name','middle_name','nickname','preferred_username','user_name','picture','avatar_url','slug','custom_claims'];
