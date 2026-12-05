-- Göç 8800 (genel güvenlik denetimi 5 Aralık, GUV-1): sezgi.profiles herkese açıktı (anon dahil bütün satırlar). BG istemcisi
-- yalnız kendi satırını okur; başka oyuncuların adı görünümlerden ve security definer işlevlerden (sahip yetkisi) gelir.
-- Okuma yalnız girişli oyuncunun kendi satırına daralır; insert/update politikaları ve yetkileri değişmez.
-- Ad benzersizliği `username unique` kısıtıyla korunur (RLS kısıtı etkilemez), profil açma akışı bozulmaz.
revoke select on sezgi.profiles from anon;
alter policy profiles_read on sezgi.profiles to authenticated using (id = (select auth.uid()));
