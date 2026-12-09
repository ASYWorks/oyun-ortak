-- BG-32 (kurucu 9 Aralık, harness üzerinden; sezgi GD-46 a): Beat Greedy Keşif'te (daily) eşit puan eşit sıra (RANK,
-- esitlik "ortak"); süre (ayrinti.lt toplamı) eşitlik bozucu değil, yalnız gösterim (ikincil sütunu yerinde kalır).
-- Gerekçe: puan sürüm 4'te Keşif'te 100 alan %26 > %15 (ADIL_PUAN §0.5a); süre eşitlik bozucuyken hileci günlerin %39'unda
-- tek başına 1. (§0.5b). Yarış (race) görünümleri değişmez (süre kipi). yeni_puan kapısından (16 Kasım) önceki eski
-- puanlı günler eski kuralda; kapıdan sonraki geçmiş günler de geriye dönük ortak sıraya geçer (saklanan ödül/terfi yok,
-- puan-hakemi 9 Ara ONAY). Materyalize board_week.rank / board_all_time.rank 8910'dan beri bayat (eski eşitlik bozucu):
-- API'ye kapalı (8170), kimse okumuyor; tablo yeniden kurulunca kaldırılır.
-- Paket Keşif ligi (ortak.alt_lig, ikincilli 'kesif' → false) ve 'gunluk' satırı (8890) zaten ortak sıra.
-- Gövdeler 8890 ile aynı, yalnız ikinci sıralama anahtarı. board_week_v/board_all_time_v sırayı materyalize tablodan
-- almak yerine yeniden hesaplar (materyalize tabloyu yeniden kurmamak için; sütunlar ve yetkiler değişmez).
-- Oyun sekmesi (board_game_day, league_board_game_day; sezgi istemcisi league_board_game_day.rank kullanır): sıra değeri
-- (value) aynı kalır; kapıdan sonraki günde süre ve teslim zamanı eşitlik bozucu değil (eşit değer eşit sıra).

create or replace view sezgi.board_day as
  select * from (
SELECT p.day,
    a.user_id,
    pr.username,
    pr.avatar,
    sum(a.score)::integer AS total,
    sum(a.duration_ms) AS total_ms,
    count(*)::integer AS games,
    rank() OVER (PARTITION BY p.day ORDER BY (
        CASE
            WHEN sezgi.yeni_puan(p.day) THEN sum(a.puan)
            ELSE sum(a.score)::numeric
        END) DESC NULLS LAST, (
        CASE
            WHEN sezgi.yeni_puan(p.day) THEN NULL::numeric
            ELSE sum(a.duration_ms)::numeric
        END)) AS rank,
    sum(a.puan) AS puan,
    sum((a.ayrinti ->> 'lt'::text)::numeric) AS ikincil,
    a.user_id = (( SELECT auth.uid() AS uid)) AS ben
   FROM sezgi.attempts a
     JOIN sezgi.daily_puzzles p ON p.id = a.puzzle_id
     JOIN sezgi.profiles pr ON pr.id = a.user_id
  WHERE p.kind = 'daily'::text AND (a.status = ANY (ARRAY['submitted'::text, 'timeout'::text])) AND NOT ('kurulum'::text = ANY (a.flags)) AND NOT ('nabiz_boslugu'::text = ANY (a.flags))
  GROUP BY p.day, a.user_id, pr.username, pr.avatar
  ) q where sezgi.tablo_acik();

create or replace view sezgi.league_board_day as
  select * from (
SELECT m.league_id,
    p.day,
    a.user_id,
    pr.username,
    pr.avatar,
    sum(a.score)::integer AS total,
    sum(a.duration_ms) AS total_ms,
    count(*)::integer AS games,
    rank() OVER (PARTITION BY m.league_id, p.day ORDER BY (
        CASE
            WHEN sezgi.yeni_puan(p.day) THEN sum(a.puan)
            ELSE sum(a.score)::numeric
        END) DESC NULLS LAST, (
        CASE
            WHEN sezgi.yeni_puan(p.day) THEN NULL::numeric
            ELSE sum(a.duration_ms)::numeric
        END)) AS rank,
    sum(a.puan) AS puan,
    sum((a.ayrinti ->> 'lt'::text)::numeric) AS ikincil,
    a.user_id = (( SELECT auth.uid() AS uid)) AS ben
   FROM sezgi.league_members me
     JOIN sezgi.league_members m ON m.league_id = me.league_id
     JOIN sezgi.attempts a ON a.user_id = m.user_id
     JOIN sezgi.daily_puzzles p ON p.id = a.puzzle_id
     JOIN sezgi.profiles pr ON pr.id = a.user_id
  WHERE me.user_id = auth.uid() AND p.kind = 'daily'::text AND (a.status = ANY (ARRAY['submitted'::text, 'timeout'::text])) AND NOT ('kurulum'::text = ANY (a.flags)) AND NOT ('nabiz_boslugu'::text = ANY (a.flags))
  GROUP BY m.league_id, p.day, a.user_id, pr.username, pr.avatar
  ) q where sezgi.tablo_acik();

create or replace view sezgi.league_board_week as
  select * from (
SELECT m.league_id,
    b.week_start,
    b.user_id,
    b.username,
    b.avatar,
    b.total,
    b.total_ms,
    b.days,
    rank() OVER (PARTITION BY m.league_id, b.week_start ORDER BY (
        CASE
            WHEN sezgi.yeni_puan(b.week_start) THEN b.puan
            ELSE b.total::numeric
        END) DESC NULLS LAST, (
        CASE
            WHEN sezgi.yeni_puan(b.week_start) THEN NULL::numeric
            ELSE b.total_ms::numeric
        END)) AS rank,
    b.puan,
    b.ikincil,
    b.user_id = (( SELECT auth.uid() AS uid)) AS ben
   FROM sezgi.league_members me
     JOIN sezgi.league_members m ON m.league_id = me.league_id
     JOIN sezgi.board_week b ON b.user_id = m.user_id
  WHERE me.user_id = auth.uid()
  ) q where sezgi.tablo_acik();

create or replace view sezgi.league_board_all_time as
  select * from (
SELECT m.league_id,
    b.user_id,
    b.username,
    b.avatar,
    b.total,
    b.total_ms,
    b.days,
    rank() OVER (PARTITION BY m.league_id ORDER BY (
        CASE
            WHEN sezgi.yeni_puan(sezgi.istanbul_today()) THEN b.puan
            ELSE b.total::numeric
        END) DESC NULLS LAST, (
        CASE
            WHEN sezgi.yeni_puan(sezgi.istanbul_today()) THEN NULL::numeric
            ELSE b.total_ms::numeric
        END)) AS rank,
    b.puan,
    b.ikincil,
    b.user_id = (( SELECT auth.uid() AS uid)) AS ben
   FROM sezgi.league_members me
     JOIN sezgi.league_members m ON m.league_id = me.league_id
     JOIN sezgi.board_all_time b ON b.user_id = m.user_id
  WHERE me.user_id = auth.uid()
  ) q where sezgi.tablo_acik();

create or replace view sezgi.board_week_v as
  select week_start, username, avatar, total, total_ms, days,
         rank() over (partition by week_start order by case when sezgi.yeni_puan(week_start) then puan else total::numeric end desc nulls last,
                                                  case when sezgi.yeni_puan(week_start) then null::numeric else total_ms::numeric end asc nulls last) as rank,
         puan, ikincil, user_id = (select auth.uid()) as ben
  from sezgi.board_week b where sezgi.tablo_acik();

create or replace view sezgi.board_all_time_v as
  select username, avatar, total, total_ms, days,
         rank() over (order by case when sezgi.yeni_puan(sezgi.istanbul_today()) then puan else total::numeric end desc nulls last,
                               case when sezgi.yeni_puan(sezgi.istanbul_today()) then null::numeric else total_ms::numeric end asc nulls last) as rank,
         puan, ikincil, user_id = (select auth.uid()) as ben
  from sezgi.board_all_time b where sezgi.tablo_acik();

create or replace view sezgi.board_game_day as
  select * from (
SELECT p.game,
    p.day,
    a.user_id,
    pr.username,
    pr.avatar,
        CASE
            WHEN now() >= (((p.day + 1)::timestamp without time zone AT TIME ZONE 'Europe/Istanbul'::text) + '01:00:00'::interval) OR (EXISTS ( SELECT 1
               FROM sezgi.attempts mine
              WHERE mine.puzzle_id = a.puzzle_id AND mine.user_id = auth.uid() AND (mine.status = ANY (ARRAY['submitted'::text, 'timeout'::text])))) THEN a.score
            ELSE NULL::integer
        END AS score,
    a.duration_ms,
    a.submitted_at,
    rank() OVER (PARTITION BY a.puzzle_id ORDER BY (round((a.value * sezgi.game_sign(p.game)::double precision)::numeric, 6)) DESC NULLS LAST,
        CASE WHEN sezgi.yeni_puan(p.day) THEN NULL::integer ELSE a.duration_ms END,
        CASE WHEN sezgi.yeni_puan(p.day) THEN NULL::timestamptz ELSE a.submitted_at END) AS rank,
        CASE
            WHEN now() >= (((p.day + 1)::timestamp without time zone AT TIME ZONE 'Europe/Istanbul'::text) + '01:00:00'::interval) OR (EXISTS ( SELECT 1
               FROM sezgi.attempts mine
              WHERE mine.puzzle_id = a.puzzle_id AND mine.user_id = auth.uid() AND (mine.status = ANY (ARRAY['submitted'::text, 'timeout'::text])))) THEN a.value
            ELSE NULL::double precision
        END AS value,
        CASE
            WHEN now() >= (((p.day + 1)::timestamp without time zone AT TIME ZONE 'Europe/Istanbul'::text) + '01:00:00'::interval) OR (EXISTS ( SELECT 1
               FROM sezgi.attempts mine
              WHERE mine.puzzle_id = a.puzzle_id AND mine.user_id = auth.uid() AND (mine.status = ANY (ARRAY['submitted'::text, 'timeout'::text])))) THEN a.puan
            ELSE NULL::numeric
        END AS puan,
    a.user_id = (( SELECT auth.uid() AS uid)) AS ben
   FROM sezgi.attempts a
     JOIN sezgi.daily_puzzles p ON p.id = a.puzzle_id
     JOIN sezgi.profiles pr ON pr.id = a.user_id
  WHERE p.kind = 'daily'::text AND (a.status = ANY (ARRAY['submitted'::text, 'timeout'::text])) AND NOT ('kurulum'::text = ANY (a.flags)) AND NOT ('nabiz_boslugu'::text = ANY (a.flags))
  ) q where sezgi.tablo_acik();

create or replace view sezgi.league_board_game_day as
  select * from (
SELECT m.league_id,
    p.game,
    p.day,
    a.user_id,
    pr.username,
    pr.avatar,
        CASE
            WHEN now() >= (((p.day + 1)::timestamp without time zone AT TIME ZONE 'Europe/Istanbul'::text) + '01:00:00'::interval) OR (EXISTS ( SELECT 1
               FROM sezgi.attempts mine
              WHERE mine.puzzle_id = a.puzzle_id AND mine.user_id = auth.uid() AND (mine.status = ANY (ARRAY['submitted'::text, 'timeout'::text])))) THEN a.score
            ELSE NULL::integer
        END AS score,
    a.duration_ms,
    a.submitted_at,
    rank() OVER (PARTITION BY m.league_id, a.puzzle_id ORDER BY (round((a.value * sezgi.game_sign(p.game)::double precision)::numeric, 6)) DESC NULLS LAST,
        CASE WHEN sezgi.yeni_puan(p.day) THEN NULL::integer ELSE a.duration_ms END,
        CASE WHEN sezgi.yeni_puan(p.day) THEN NULL::timestamptz ELSE a.submitted_at END) AS rank,
        CASE
            WHEN now() >= (((p.day + 1)::timestamp without time zone AT TIME ZONE 'Europe/Istanbul'::text) + '01:00:00'::interval) OR (EXISTS ( SELECT 1
               FROM sezgi.attempts mine
              WHERE mine.puzzle_id = a.puzzle_id AND mine.user_id = auth.uid() AND (mine.status = ANY (ARRAY['submitted'::text, 'timeout'::text])))) THEN a.value
            ELSE NULL::double precision
        END AS value,
        CASE
            WHEN now() >= (((p.day + 1)::timestamp without time zone AT TIME ZONE 'Europe/Istanbul'::text) + '01:00:00'::interval) OR (EXISTS ( SELECT 1
               FROM sezgi.attempts mine
              WHERE mine.puzzle_id = a.puzzle_id AND mine.user_id = auth.uid() AND (mine.status = ANY (ARRAY['submitted'::text, 'timeout'::text])))) THEN a.puan
            ELSE NULL::numeric
        END AS puan,
    a.user_id = (( SELECT auth.uid() AS uid)) AS ben
   FROM sezgi.league_members me
     JOIN sezgi.league_members m ON m.league_id = me.league_id
     JOIN sezgi.attempts a ON a.user_id = m.user_id
     JOIN sezgi.daily_puzzles p ON p.id = a.puzzle_id
     JOIN sezgi.profiles pr ON pr.id = a.user_id
  WHERE me.user_id = auth.uid() AND p.kind = 'daily'::text AND (a.status = ANY (ARRAY['submitted'::text, 'timeout'::text])) AND NOT ('kurulum'::text = ANY (a.flags)) AND NOT ('nabiz_boslugu'::text = ANY (a.flags))
  ) q where sezgi.tablo_acik();
