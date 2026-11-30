-- Güvenlik incelemesi (30 Kasım, 8700): ayrinti'nin başka anahtarları değişince (ör. ileride anahtar ayıklayan temizlik)
-- sıra değeri puandan yeniden hesaplanıp sessizce kaymasın: puan, oyun ve ayrinti.sira_degeri aynıysa dokunma.
create or replace function ortak.sira_degeri_yaz() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.puan is not distinct from old.puan and new.oyun_id = old.oyun_id
     and ((new.ayrinti -> 'sira_degeri') is not distinct from (old.ayrinti -> 'sira_degeri')
          or new.ayrinti is null) then
    return new;
  end if;
  new.sira_degeri := (case when jsonb_typeof(new.ayrinti -> 'sira_degeri') = 'number'
                           then (new.ayrinti ->> 'sira_degeri')::numeric else new.puan end)
                     * ortak.oyun_yonu(new.oyun_id);
  return new;
end $$;
