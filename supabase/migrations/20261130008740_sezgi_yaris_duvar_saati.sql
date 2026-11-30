-- BG Yarış duraklatmasız (kurucu 30 Kasım, ADIL_PUAN §0b.9): 7 Aralık'tan kind='race' denemesinin süresi started_at → teslim
-- duvar saati. aktif_ms ve istemcinin durdur nabzı (p_durdur) Yarış süresini dondurmaz; nabız boşluğu yalnız bayrak kalır.

create or replace function sezgi.finish_attempt_tx(
  p_attempt bigint, p_user uuid, p_value double precision, p_score int, p_solution jsonb,
  p_client_ms int, p_min_ms int, p_beaten boolean, p_retried boolean, p_reached boolean
) returns jsonb language plpgsql set search_path = sezgi set extra_float_digits = 1 as $$
declare
  a attempts;
  p daily_puzzles;
  already boolean;
  ms int;
  fl text[] := '{}';
begin
  select * into a from attempts where id = p_attempt and user_id = p_user for update;
  if not found then return jsonb_build_object('error', 'attempt_not_found'); end if;
  select * into p from daily_puzzles where id = a.puzzle_id;
  already := a.status <> 'started';
  if not already then
    if now() >= attempt_deadline(p.day) then
      update attempts set status = 'timeout', score = 0,
        duration_ms = round(extract(epoch from attempt_deadline(p.day) - a.started_at) * 1000)::int
      where id = a.id returning * into a;
    else
      -- Nabız geldiyse ekranda geçen süre (duraklatma sayılmaz), gelmediyse duvar saati.
      -- Teslimde durdu yok sayılır; son aralık tam sayılır (19 Kasım B1). Duraklatma etkin süreyi ve 2 dk'yı aşarsa bayrak.
      -- 7 Aralık'tan Yarış'ta duraklatma yok (ADIL_PUAN §0b.9): süre duvar saati, nabız/durdur süreyi değiştirmez.
      ms := case when p.kind = 'race' and p.day >= date '2026-12-07'
                   then round(extract(epoch from now() - a.started_at) * 1000)::int
                 when a.son_nabiz is null then round(extract(epoch from now() - a.started_at) * 1000)::int
                 else a.aktif_ms + greatest(0, round(extract(epoch from now() - a.son_nabiz) * 1000)::int) end;
      if ms < p_min_ms then fl := array_append(fl, 'too_fast'); end if;
      if p_client_ms is not null and abs(ms - p_client_ms) > 10000 then fl := array_append(fl, 'clock_mismatch'); end if;
      if p_retried then fl := array_append(fl, 'connection_lost'); end if;
      if a.son_nabiz is not null and a.durak_ms > greatest(ms, 120000) then fl := array_append(fl, 'nabiz_boslugu'); end if;
      if p.day < istanbul_today() then fl := array_append(fl, 'after_day_end'); end if;
      update attempts set status = 'submitted', submitted_at = now(), duration_ms = ms, client_ms = p_client_ms,
        value = p_value, score = p_score, solution = p_solution, flags = fl,
        reached = case when p.kind = 'race' then coalesce(p_reached, false) end
      where id = a.id returning * into a;
      if p_beaten then
        update daily_puzzles set target_beaten = true where id = p.id returning * into p;
      end if;
    end if;
  end if;
  return jsonb_build_object(
    'attempt_id', a.id, 'kind', p.kind, 'status', a.status, 'value', a.value, 'score', a.score,
    'duration_ms', a.duration_ms, 'submitted_at', a.submitted_at, 'flags', a.flags,
    'hints', a.hints, 'reached', a.reached,
    'target_value', p.target_value, 'greedy_value', p.greedy_value, 'target_beaten', p.target_beaten,
    'already_final', already);
end $$;
