-- BG puan-hakemi önerisi (30 Kasım): 1 Aralık'tan Yarış'ta duraklatma yok ve süre duvar saati (8750); "duraklatildi" reddi
-- arka plandan dönen oyuncuyu ipucusuz bırakıyordu. Yarış denemesinde (gün ≥ 2026-12-01) duraklatma denetimi atlanır.
create or replace function sezgi.count_hint(p_attempt bigint, p_user uuid) returns int
language plpgsql set search_path = sezgi as $$
declare n int;
begin
  if exists (select 1 from attempts a join daily_puzzles p on p.id = a.puzzle_id
             where a.id = p_attempt and a.user_id = p_user and a.status = 'started'
               and not (p.kind = 'race' and p.day >= date '2026-12-01')
               and (a.durdu or (a.son_nabiz is not null and a.son_nabiz < now() - interval '15 seconds'))) then
    raise exception 'duraklatildi' using errcode = 'P0001';
  end if;
  update attempts a set hints = a.hints + 1
  from daily_puzzles p
  where a.id = p_attempt and a.user_id = p_user and p.id = a.puzzle_id and p.kind = 'race'
    and a.status = 'started' and now() < attempt_deadline(p.day) and a.hints < 3
  returning a.hints into n;
  if n is null and exists (select 1 from attempts where id = p_attempt and user_id = p_user and hints >= 3 and status = 'started') then
    raise exception 'ipucu_hakki_bitti' using errcode = 'P0001';
  end if;
  return n;
end $$;
