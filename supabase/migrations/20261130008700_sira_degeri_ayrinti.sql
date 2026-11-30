-- BG K144 (30 Kasım): Yarış'ta sıra değeri puandan ayrı olabilir (yardımsız 100, yardımlı 90; gösterilen puan değişmez).
-- skor_yaz'ı yalnız sunucu çağırır (istemciye kapalı); ayrinti.sira_degeri sayısal ise sıralama onu kullanır, yoksa puan.
-- Yön (siralama.yon) her iki durumda da uygulanır. Tetikleyici ayrinti değişikliğinde de çalışır.

create or replace function ortak.sira_degeri_yaz() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- 90 günlük ayrinti boşaltması sırayı değiştirmesin (eski günler yeniden sıralanmaz).
  if tg_op = 'UPDATE' and new.ayrinti is null and old.ayrinti is not null
     and new.puan is not distinct from old.puan and new.oyun_id = old.oyun_id then
    return new;
  end if;
  new.sira_degeri := (case when jsonb_typeof(new.ayrinti -> 'sira_degeri') = 'number'
                           then (new.ayrinti ->> 'sira_degeri')::numeric else new.puan end)
                     * ortak.oyun_yonu(new.oyun_id);
  return new;
end $$;

drop trigger if exists skorlar_sira_degeri on ortak.skorlar;
create trigger skorlar_sira_degeri before insert or update of puan, oyun_id, ayrinti on ortak.skorlar
  for each row execute function ortak.sira_degeri_yaz();

create or replace function ortak.oyun_yonu_degisti() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (old.ayarlar -> 'siralama' ->> 'yon') is distinct from (new.ayarlar -> 'siralama' ->> 'yon') then
    update ortak.skorlar set sira_degeri =
      (case when jsonb_typeof(ayrinti -> 'sira_degeri') = 'number' then (ayrinti ->> 'sira_degeri')::numeric else puan end)
      * ortak.oyun_yonu(new.id)
    where oyun_id = new.id;
  end if;
  return new;
end $$;
